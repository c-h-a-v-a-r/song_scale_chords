import { AlertCircle, Download, Mic, MicOff, Music2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { startMicSession, type MicSession } from './audio/micStream';
import { ChordDisplay } from './components/ChordDisplay';
import { ChordHistoryTape, type ChordHistoryItem } from './components/ChordHistoryTape';
import { ChromaBars } from './components/ChromaBars';
import { ControlsDrawer } from './components/ControlsDrawer';
import type {
  ChordPrediction,
  ChordVocabularyMode,
  EngineCapabilities,
  EngineId,
  ScalePrediction,
} from './engines/types';
import { usePwaInstall } from './hooks/usePwaInstall';
import type { WorkerControlMessage, WorkerResponseMessage } from './workers/protocol';

const FRAME_SIZE = 4096;
const HOP_SIZE = 2048;

const DEFAULT_ENGINES: EngineCapabilities[] = [
  {
    id: 'essentia-dsp',
    label: 'Fast DSP (Phase 1)',
    description: 'Essentia.js HPCP + ChordsDetection / Extended Template Matcher',
    supportsExtendedChords: true,
    ready: true,
  },
  {
    id: 'onnx-ml',
    label: 'AI Model (Stage 2)',
    description: 'ONNX Runtime Web (WebGPU / WebGL / WASM) for 7ths & extended chords',
    supportsExtendedChords: true,
    ready: false,
    unavailableReason: 'Stage 2 scaffold ready — add quantized model at /models/chord_model.onnx',
  },
];

export function App() {
  const [isListening, setIsListening] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isSilent, setIsSilent] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sampleRate, setSampleRate] = useState<number | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const [chordMode, setChordMode] = useState<ChordVocabularyMode>('all');
  const [noiseGateDb, setNoiseGateDb] = useState(-45);
  const [tuningOverrideHz, setTuningOverrideHz] = useState<number | null>(null);
  const [liveTuningHz, setLiveTuningHz] = useState(440);

  const [rmsDb, setRmsDb] = useState(-90);
  const [hpcp, setHpcp] = useState<number[]>(() => new Array(12).fill(0));
  const [chord, setChord] = useState<ChordPrediction>({ chord: 'N', confidence: 0, latencyMs: 0 });
  const [scale, setScale] = useState<ScalePrediction | null>(null);
  const [history, setHistory] = useState<ChordHistoryItem[]>([]);

  const [engines, setEngines] = useState<EngineCapabilities[]>(DEFAULT_ENGINES);
  const [activeEngineId, setActiveEngineId] = useState<EngineId>('essentia-dsp');
  const pwa = usePwaInstall();

  const workerRef = useRef<Worker | null>(null);
  const micRef = useRef<MicSession | null>(null);
  const historySeqRef = useRef(0);
  const lastRecordedChordRef = useRef<string>('N');

  const postToWorker = useCallback(
    (msg: WorkerControlMessage, transfer?: Transferable[]) => {
      if (!workerRef.current) return;
      if (transfer) {
        workerRef.current.postMessage(msg, transfer);
      } else {
        workerRef.current.postMessage(msg);
      }
    },
    [],
  );

  const stopSession = useCallback(async () => {
    if (micRef.current) {
      await micRef.current.stop();
      micRef.current = null;
    }
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'dispose' } satisfies WorkerControlMessage);
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setIsListening(false);
    setIsSilent(true);
    setWakeLockActive(false);
    setRmsDb(-90);
    setHpcp(new Array(12).fill(0));
    setChord({ chord: 'N', confidence: 0, latencyMs: 0 });
  }, []);

  useEffect(() => {
    return () => {
      void stopSession();
    };
  }, [stopSession]);

  const handleToggleListening = async () => {
    if (isListening) {
      await stopSession();
      return;
    }

    setError(null);
    setIsStarting(true);

    try {
      const worker = new Worker(new URL('./workers/audioAnalysis.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      worker.onmessage = (event: MessageEvent<WorkerResponseMessage>) => {
        const msg = event.data;
        if (!msg) return;

        if (msg.type === 'ready') {
          setEngines(msg.engines);
          setActiveEngineId(msg.activeEngineId);
        } else if (msg.type === 'error') {
          setError(msg.message);
        } else if (msg.type === 'analysis') {
          const { result } = msg;
          setRmsDb(result.rmsDb);
          setLiveTuningHz(result.tuningHz);
          setScale(result.scale);
          setIsSilent(result.type === 'silence');

          if (result.type === 'silence') {
            setHpcp(new Array(12).fill(0));
            setChord({ chord: 'N', confidence: 0, latencyMs: 0 });
            lastRecordedChordRef.current = 'N';
          } else {
            setHpcp(result.hpcp);
            setChord(result.chord);

            const detected = result.chord.chord;
            if (
              detected !== 'N' &&
              result.chord.confidence >= 0.5 &&
              detected !== lastRecordedChordRef.current
            ) {
              lastRecordedChordRef.current = detected;
              historySeqRef.current += 1;
              const nextId = historySeqRef.current;
              setHistory((prev) => [...prev.slice(-7), { id: nextId, chord: detected }]);
            }
          }
        }
      };

      worker.onerror = (ev) => {
        setError(ev.message || 'Audio analysis worker encountered an error.');
      };

      const channel = new MessageChannel();
      const session = await startMicSession({
        frameSize: FRAME_SIZE,
        hopSize: HOP_SIZE,
        noiseGateDb,
        highPassHz: 65,
        workerPort: channel.port2,
      });
      micRef.current = session;
      setSampleRate(session.sampleRate);
      setWakeLockActive(session.wakeLockActive);

      postToWorker({
        type: 'init',
        sampleRate: session.sampleRate,
        frameSize: FRAME_SIZE,
        hopSize: HOP_SIZE,
        chordMode,
        engineId: activeEngineId,
      });

      postToWorker({ type: 'attachWorkletPort', port: channel.port1 }, [channel.port1]);
      if (tuningOverrideHz !== null) {
        postToWorker({ type: 'setTuningOverride', hz: tuningOverrideHz });
      }

      setIsListening(true);
    } catch (err) {
      await stopSession();
      setError(err instanceof Error ? err.message : 'Unable to start microphone capture.');
    } finally {
      setIsStarting(false);
    }
  };

  const handleChordModeChange = (mode: ChordVocabularyMode) => {
    setChordMode(mode);
    postToWorker({ type: 'setChordMode', mode });
  };

  const handleNoiseGateChange = (db: number) => {
    setNoiseGateDb(db);
    micRef.current?.setNoiseGate(db);
  };

  const handleTuningOverrideChange = (hz: number | null) => {
    setTuningOverrideHz(hz);
    postToWorker({ type: 'setTuningOverride', hz });
  };

  const handleResetScale = () => {
    setScale(null);
    setHistory([]);
    lastRecordedChordRef.current = 'N';
    postToWorker({ type: 'resetScale' });
  };

  const handleEngineChange = (id: EngineId) => {
    postToWorker({ type: 'setEngine', engineId: id });
  };

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-50 px-4 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-5xl space-y-4">
        {/* Header & Primary Start/Stop CTA */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Music2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight">
                Live Chord &amp; Scale Detector
              </h1>
              <p className="text-xs text-zinc-400">
                100% client-side Web Audio + Essentia WASM
                {sampleRate ? ` • ${(sampleRate / 1000).toFixed(1)} kHz` : ''}
                {wakeLockActive ? ' • Screen Awake' : ''}
                {pwa.offlineReady ? ' • Offline Ready' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {pwa.showInstallButton && (
              <button
                type="button"
                onClick={() => void pwa.triggerInstall()}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-3 text-xs sm:text-sm font-semibold text-sky-200 hover:bg-sky-500/25 active:scale-[0.98] transition cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Install App
              </button>
            )}

            <button
              type="button"
              disabled={isStarting}
              onClick={handleToggleListening}
              className={`inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold shadow-lg transition active:scale-[0.98] cursor-pointer disabled:opacity-60 ${
                isListening
                  ? 'bg-rose-500 text-white hover:bg-rose-400'
                  : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
              }`}
            >
              {isListening ? (
                <>
                  <MicOff className="h-4 w-4" />
                  Stop Listening
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  {isStarting ? 'Starting Mic…' : 'Start Listening'}
                </>
              )}
            </button>
          </div>
        </header>

        {pwa.helpOpen && pwa.showInstallButton && (
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-sky-500/40 bg-sky-500/10 p-3.5 text-xs sm:text-sm text-sky-100">
            <div>
              {pwa.installPlatform === 'ios' ? (
                <span>
                  To install on iPhone/iPad: tap the <strong>Share</strong> icon in Safari, then choose{' '}
                  <strong>Add to Home Screen</strong>.
                </span>
              ) : (
                <span>
                  In Chrome menu (<strong>⋮</strong>), tap <strong>Add to home screen</strong> or{' '}
                  <strong>Install app</strong>. Note: 1-tap install &amp; offline caching require a
                  trusted HTTPS certificate or USB <code>adb reverse</code> on <code>localhost</code>.
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={pwa.dismissHelp}
              aria-label="Dismiss install instructions"
              className="rounded-lg p-1 text-sky-300 hover:bg-sky-500/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs sm:text-sm text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Responsive 2-column layout on laptops, stacked single-column on phones */}
        <main className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 space-y-4">
            <ChordDisplay
              isListening={isListening}
              isSilent={isSilent}
              chord={chord}
              scale={scale}
              chordMode={chordMode}
              tuningHz={tuningOverrideHz ?? liveTuningHz}
              rmsDb={rmsDb}
              noiseGateDb={noiseGateDb}
            />
            <ChordHistoryTape items={history} />
            <ChromaBars hpcp={hpcp} isActive={isListening && !isSilent} />
          </div>

          <div className="lg:col-span-5">
            <ControlsDrawer
              chordMode={chordMode}
              onChordModeChange={handleChordModeChange}
              noiseGateDb={noiseGateDb}
              onNoiseGateChange={handleNoiseGateChange}
              tuningOverrideHz={tuningOverrideHz}
              liveTuningHz={liveTuningHz}
              onTuningOverrideChange={handleTuningOverrideChange}
              onResetScale={handleResetScale}
              engines={engines}
              activeEngineId={activeEngineId}
              onEngineChange={handleEngineChange}
            />
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
