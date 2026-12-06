export type EngineId = 'essentia-dsp' | 'onnx-ml';

export type ChordVocabularyMode = 'all' | 'major-minor';

export interface ChordPrediction {
  chord: string;        // e.g., "Am", "Cmaj7", "G7", "N"
  confidence: number;   // 0.0 to 1.0
  latencyMs: number;
}

export interface ScalePrediction {
  key: string;          // e.g., "C", "F#"
  scale: 'major' | 'minor';
  strength: number;     // 0.0 to 1.0
}

export interface EngineCapabilities {
  id: EngineId;
  label: string;
  description: string;
  supportsExtendedChords: boolean;
  ready: boolean;
  unavailableReason?: string;
}

export interface AnalysisFrameResult {
  type: 'result' | 'silence';
  rmsDb: number;
  tuningHz: number;
  /** 12-bin normalized chromagram ordered C, C#, D, ..., B */
  hpcp: number[];
  chord: ChordPrediction;
  scale: ScalePrediction | null;
  activeEngineId: EngineId;
  chordMode: ChordVocabularyMode;
}

export interface ChordEngineContext {
  hpcpC: Float32Array;
  hpcpA: Float32Array;
  essentiaHpcpVector?: unknown;
  chordMode: ChordVocabularyMode;
}

export interface ChordEngine {
  readonly capabilities: EngineCapabilities;
  init(sampleRate: number, hopSize: number): Promise<void>;
  pushFrame(audioFrame: Float32Array, context: ChordEngineContext): Promise<ChordPrediction>;
  reset(): void;
  dispose(): void;
}
