import type {
  AnalysisFrameResult,
  ChordVocabularyMode,
  EngineCapabilities,
  EngineId,
} from '../engines/types';

export type WorkerControlMessage =
  | {
      type: 'init';
      sampleRate: number;
      frameSize: number;
      hopSize: number;
      chordMode: ChordVocabularyMode;
      engineId: EngineId;
    }
  | { type: 'attachWorkletPort'; port: MessagePort }
  | { type: 'setChordMode'; mode: ChordVocabularyMode }
  | { type: 'setEngine'; engineId: EngineId }
  | { type: 'setTuningOverride'; hz: number | null }
  | { type: 'resetScale' }
  | { type: 'dispose' };

export type WorkerResponseMessage =
  | { type: 'ready'; engines: EngineCapabilities[]; activeEngineId: EngineId }
  | { type: 'analysis'; result: AnalysisFrameResult }
  | { type: 'error'; message: string };
