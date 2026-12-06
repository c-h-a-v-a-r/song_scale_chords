import { EngineRegistry } from '../engines/engineRegistry';
import { EssentiaPipeline } from '../engines/essentiaPipeline';
import type { ChordEngine, ChordVocabularyMode } from '../engines/types';
import type { WorkerControlMessage, WorkerResponseMessage } from './protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

const pipeline = new EssentiaPipeline();
const registry = new EngineRegistry();

let activeEngine: ChordEngine = registry.createEngine('essentia-dsp');
let chordMode: ChordVocabularyMode = 'all';
let sampleRate = 44100;
let hopSize = 2048;
let workletPort: MessagePort | null = null;
let silenceStreak = 0;

// Serialize frame analysis so async ONNX / Essentia calls never interleave out-of-order
let processingQueue: Promise<void> = Promise.resolve();

function post(msg: WorkerResponseMessage): void {
  ctx.postMessage(msg);
}

function handleWorkletMessage(event: MessageEvent): void {
  const msg = event.data as
    | { type: 'frame'; samples: Float32Array; rmsDb: number }
    | { type: 'silence'; rmsDb: number }
    | undefined;

  if (!msg) return;

  if (msg.type === 'silence') {
    silenceStreak++;
    if (silenceStreak === 4) {
      activeEngine.reset();
    }
    post({
      type: 'analysis',
      result: {
        type: 'silence',
        rmsDb: msg.rmsDb,
        tuningHz: pipeline.tuningTracker.getReferenceHz(),
        hpcp: new Array(12).fill(0),
        chord: { chord: 'N', confidence: 0, latencyMs: 0 },
        scale: pipeline.getScale(),
        activeEngineId: activeEngine.capabilities.id,
        chordMode,
      },
    });
    return;
  }

  if (msg.type === 'frame') {
    silenceStreak = 0;
    const samples = msg.samples;
    const rmsDb = msg.rmsDb;

    processingQueue = processingQueue.then(async () => {
      try {
        const result = await pipeline.analyzeFrame(samples, rmsDb, chordMode, activeEngine);
        post({ type: 'analysis', result });
      } catch (err) {
        post({
          type: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }
}

ctx.onmessage = async (event: MessageEvent<WorkerControlMessage>) => {
  const msg = event.data;
  if (!msg) return;

  try {
    switch (msg.type) {
      case 'init': {
        sampleRate = msg.sampleRate;
        hopSize = msg.hopSize;
        chordMode = msg.chordMode;
        pipeline.configure(sampleRate, msg.frameSize, hopSize);

        activeEngine.dispose();
        activeEngine = registry.createEngine(msg.engineId);
        await activeEngine.init(sampleRate, hopSize);

        const engines = await registry.listCapabilities();
        post({
          type: 'ready',
          engines,
          activeEngineId: activeEngine.capabilities.id,
        });
        break;
      }

      case 'attachWorkletPort': {
        if (workletPort) {
          workletPort.onmessage = null;
          workletPort.close();
        }
        workletPort = msg.port;
        workletPort.onmessage = handleWorkletMessage;
        workletPort.start();
        break;
      }

      case 'setChordMode': {
        chordMode = msg.mode;
        break;
      }

      case 'setEngine': {
        const candidate: ChordEngine = registry.createEngine(msg.engineId);
        try {
          await candidate.init(sampleRate, hopSize);
          activeEngine.dispose();
          activeEngine = candidate;
        } catch (err) {
          candidate.dispose();
          post({
            type: 'error',
            message: err instanceof Error ? err.message : String(err),
          });
        }
        const engines = await registry.listCapabilities();
        post({
          type: 'ready',
          engines,
          activeEngineId: activeEngine.capabilities.id,
        });
        break;
      }

      case 'setTuningOverride': {
        pipeline.tuningTracker.setManualOverride(msg.hz);
        break;
      }

      case 'resetScale': {
        pipeline.resetScale();
        activeEngine.reset();
        break;
      }

      case 'dispose': {
        if (workletPort) {
          workletPort.onmessage = null;
          workletPort.close();
          workletPort = null;
        }
        activeEngine.dispose();
        pipeline.resetScale();
        break;
      }
    }
  } catch (err) {
    post({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
