import Essentia from 'essentia.js/dist/essentia.js-core.es.js';
import {
  EssentiaWASM,
  type EssentiaVectorFloat,
  type EssentiaVectorString,
} from 'essentia.js/dist/essentia-wasm.es.js';
import { TuningTracker } from './calibration';
import { matchChordFromHpcp, rotateHpcpAToC } from './chordTemplates';
import { ChordSmoother } from './smoother';
import type {
  AnalysisFrameResult,
  ChordEngine,
  ChordEngineContext,
  ChordPrediction,
  ChordVocabularyMode,
  EngineCapabilities,
  ScalePrediction,
} from './types';

export interface EssentiaFrameFeatures {
  hpcpA: Float32Array;
  hpcpC: Float32Array;
  tuningHz: number;
  scale: ScalePrediction | null;
}

/**
 * Phase 1 ChordEngine backed by Essentia.js:
 * - 'major-minor' mode: Essentia ChordsDetection over a sliding HPCP sequence.
 * - 'all' mode: Harmonic/complexity-penalized template matching for triads, 7ths, sus, dim, aug.
 */
export class EssentiaChordEngine implements ChordEngine {
  readonly capabilities: EngineCapabilities = {
    id: 'essentia-dsp',
    label: 'Fast DSP (Phase 1)',
    description: 'Essentia.js HPCP + ChordsDetection / Extended Template Matcher',
    supportsExtendedChords: true,
    ready: true,
  };

  private readonly essentia: Essentia;
  private readonly smoother = new ChordSmoother(5, 0.14);
  private sampleRate = 44100;
  private hopSize = 2048;
  private maxBufferFrames = 32;
  private readonly hpcpABuffer: Float32Array[] = [];
  private lastMode: ChordVocabularyMode | null = null;

  constructor(essentiaInstance?: Essentia) {
    this.essentia = essentiaInstance ?? new Essentia(EssentiaWASM);
  }

  async init(sampleRate: number, hopSize = 2048): Promise<void> {
    this.sampleRate = sampleRate;
    this.hopSize = hopSize;
    // ~1.5 seconds of overlapping frames for ChordsDetection temporal context
    this.maxBufferFrames = Math.max(8, Math.round((1.5 * sampleRate) / hopSize));
    this.reset();
  }

  async pushFrame(_audioFrame: Float32Array, context: ChordEngineContext): Promise<ChordPrediction> {
    const t0 = performance.now();

    if (this.lastMode !== null && this.lastMode !== context.chordMode) {
      this.smoother.reset();
    }
    this.lastMode = context.chordMode;

    this.hpcpABuffer.push(new Float32Array(context.hpcpA));
    if (this.hpcpABuffer.length > this.maxBufferFrames) {
      this.hpcpABuffer.shift();
    }

    let rawPrediction: { chord: string; confidence: number };

    if (context.chordMode === 'major-minor') {
      rawPrediction = this.detectTriadWithEssentia();
    } else {
      rawPrediction = matchChordFromHpcp(context.hpcpC, 'all');
    }

    const latencyMs = performance.now() - t0;
    return this.smoother.push({
      chord: rawPrediction.chord,
      confidence: rawPrediction.confidence,
      latencyMs,
    });
  }

  private detectTriadWithEssentia(): { chord: string; confidence: number } {
    const vvf = new EssentiaWASM.VectorVectorFloat();
    const allocatedVectors: EssentiaVectorFloat[] = [];
    let chordsVec: EssentiaVectorString | null = null;
    let strengthVec: EssentiaVectorFloat | null = null;

    try {
      for (const frameHpcp of this.hpcpABuffer) {
        const vec = this.essentia.arrayToVector(frameHpcp) as EssentiaVectorFloat;
        allocatedVectors.push(vec);
        vvf.push_back(vec);
      }

      const res = this.essentia.ChordsDetection(vvf, this.hopSize, this.sampleRate, 1.5) as {
        chords: EssentiaVectorString;
        strength: EssentiaVectorFloat;
      };
      chordsVec = res.chords;
      strengthVec = res.strength;

      const count = chordsVec.size();
      if (count === 0) {
        return { chord: 'N', confidence: 0 };
      }

      const lastIdx = count - 1;
      const rawChord = chordsVec.get(lastIdx) || 'N';
      const rawStrength = strengthVec.get(lastIdx) ?? 0;

      // Normalize Essentia's strength score into [0, 1]
      const confidence = Math.max(0, Math.min(1, rawStrength));
      return {
        chord: confidence < 0.25 ? 'N' : rawChord,
        confidence,
      };
    } finally {
      if (chordsVec) chordsVec.delete();
      if (strengthVec) strengthVec.delete();
      for (const vec of allocatedVectors) {
        vec.delete();
      }
      vvf.delete();
    }
  }

  reset(): void {
    this.hpcpABuffer.length = 0;
    this.smoother.reset();
  }

  dispose(): void {
    this.reset();
  }
}

/**
 * Core Essentia.js DSP pipeline:
 * Windowing -> Spectrum -> SpectralPeaks -> TuningFrequency + SpectralWhitening -> HPCP
 * plus a rolling 15-second active HPCP ring buffer for Key/Scale estimation.
 */
export class EssentiaPipeline {
  readonly essentia: Essentia;
  readonly tuningTracker = new TuningTracker(0.15);

  private sampleRate: number;
  private frameSize: number;

  private readonly scaleHpcpBuffer: Float32Array[] = [];
  private maxScaleFrames: number;
  private keyUpdateIntervalFrames: number;
  private framesSinceKeyUpdate = 0;
  private currentScale: ScalePrediction | null = null;

  constructor(sampleRate = 44100, frameSize = 4096, hopSize = 2048) {
    this.essentia = new Essentia(EssentiaWASM);
    this.sampleRate = sampleRate;
    this.frameSize = frameSize;
    this.maxScaleFrames = Math.max(20, Math.round((15 * sampleRate) / hopSize));
    this.keyUpdateIntervalFrames = Math.max(4, Math.round((2 * sampleRate) / hopSize));
  }

  configure(sampleRate: number, frameSize = 4096, hopSize = 2048): void {
    this.sampleRate = sampleRate;
    this.frameSize = frameSize;
    this.maxScaleFrames = Math.max(20, Math.round((15 * sampleRate) / hopSize));
    this.keyUpdateIntervalFrames = Math.max(4, Math.round((2 * sampleRate) / hopSize));
    this.resetScale();
  }

  extractFeatures(audioFrame: Float32Array, rmsDb = -20): EssentiaFrameFeatures {
    const vecFrame = this.essentia.arrayToVector(audioFrame) as EssentiaVectorFloat;
    let winFrame: EssentiaVectorFloat | null = null;
    let spectrumVec: EssentiaVectorFloat | null = null;
    let peakFreqs: EssentiaVectorFloat | null = null;
    let peakMags: EssentiaVectorFloat | null = null;
    let hpcpVec: EssentiaVectorFloat | null = null;

    try {
      // Zero-pad 2x with Blackman-Harris window for sharper low-end pitch resolution & low sidelobe leakage
      const fftSize = this.frameSize * 2;
      const winRes = this.essentia.Windowing(
        vecFrame,
        true,
        this.frameSize,
        'blackmanharris62',
        this.frameSize,
        true,
      ) as { frame: EssentiaVectorFloat };
      winFrame = winRes.frame;

      const specRes = this.essentia.Spectrum(winFrame, fftSize) as {
        spectrum: EssentiaVectorFloat;
      };
      spectrumVec = specRes.spectrum;

      // Relative peak threshold keeps real musical harmonics while rejecting low-level room noise
      const rmsLinear = Math.pow(10, rmsDb / 20);
      const magThreshold = Math.max(1e-6, rmsLinear * 0.04);

      const peaksRes = this.essentia.SpectralPeaks(
        spectrumVec,
        magThreshold,
        2800,
        30,
        65,
        'frequency',
        this.sampleRate,
      ) as { frequencies: EssentiaVectorFloat; magnitudes: EssentiaVectorFloat };
      peakFreqs = peaksRes.frequencies;
      peakMags = peaksRes.magnitudes;

      let tuningHz = this.tuningTracker.getReferenceHz();
      let hpcpA: Float32Array;

      if (peakFreqs.size() > 0) {
        const hpcpRes = this.essentia.HPCP(
          peakFreqs,
          peakMags,
          false,
          500,
          0,
          2800,
          false,
          65,
          false,
          'unitMax',
          tuningHz,
          this.sampleRate,
          12,
          'squaredCosine',
          1,
        ) as { hpcp: EssentiaVectorFloat };
        hpcpVec = hpcpRes.hpcp;
        hpcpA = new Float32Array(this.essentia.vectorToArray(hpcpVec));

        // Only update tuning tracker on clearly tonal frames (not percussive noise)
        if (peakFreqs.size() >= 2 && this.isTonalHpcp(hpcpA)) {
          const tuneRes = this.essentia.TuningFrequency(peakFreqs, peakMags, 1) as {
            tuningFrequency: number;
          };
          tuningHz = this.tuningTracker.update(tuneRes.tuningFrequency);
        }
      } else {
        hpcpA = new Float32Array(12);
      }

      const hpcpC = rotateHpcpAToC(hpcpA);
      this.pushScaleFrame(hpcpA);

      return {
        hpcpA,
        hpcpC,
        tuningHz,
        scale: this.currentScale,
      };
    } finally {
      if (hpcpVec) hpcpVec.delete();
      if (peakMags) peakMags.delete();
      if (peakFreqs) peakFreqs.delete();
      if (spectrumVec) spectrumVec.delete();
      if (winFrame) winFrame.delete();
      vecFrame.delete();
    }
  }

  private isTonalHpcp(hpcp: Float32Array): boolean {
    let maxVal = 0;
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const v = hpcp[i];
      if (v > maxVal) maxVal = v;
      sum += v;
    }
    const mean = sum / 12;
    return maxVal > 0.1 && mean > 0 && maxVal / mean >= 2.1;
  }

  private pushScaleFrame(hpcpA: Float32Array): void {
    // Gate out broadband/percussive frames so noise doesn't bias the 15s key profile
    if (!this.isTonalHpcp(hpcpA)) return;

    // Zero out weak leakage bins below 0.15 (matching Essentia KeyExtractor pcpThreshold philosophy)
    const cleanHpcp = new Float32Array(12);
    let energy = 0;
    for (let i = 0; i < 12; i++) {
      const v = hpcpA[i] >= 0.15 ? hpcpA[i] : 0;
      cleanHpcp[i] = v;
      energy += v;
    }
    if (energy < 0.2) return;

    this.scaleHpcpBuffer.push(cleanHpcp);
    if (this.scaleHpcpBuffer.length > this.maxScaleFrames) {
      this.scaleHpcpBuffer.shift();
    }

    this.framesSinceKeyUpdate++;
    const shouldBootstrap = this.currentScale === null && this.scaleHpcpBuffer.length >= 6;
    if (shouldBootstrap || this.framesSinceKeyUpdate >= this.keyUpdateIntervalFrames) {
      this.framesSinceKeyUpdate = 0;
      this.updateScaleEstimate();
    }
  }

  private updateScaleEstimate(): void {
    if (this.scaleHpcpBuffer.length === 0) return;

    const meanHpcp = new Float32Array(12);
    for (const frame of this.scaleHpcpBuffer) {
      for (let i = 0; i < 12; i++) {
        meanHpcp[i] += frame[i];
      }
    }
    const count = this.scaleHpcpBuffer.length;
    for (let i = 0; i < 12; i++) {
      meanHpcp[i] /= count;
    }

    const vec = this.essentia.arrayToVector(meanHpcp) as EssentiaVectorFloat;
    try {
      // Krumhansl profile works accurately on 12-bin HPCPs for both major and minor keys
      const keyRes = this.essentia.Key(vec, 1, 12, 'krumhansl', 0.6, false, false, false) as {
        key: string;
        scale: 'major' | 'minor';
        strength: number;
      };
      this.currentScale = {
        key: keyRes.key,
        scale: keyRes.scale,
        strength: Math.max(0, Math.min(1, keyRes.strength)),
      };
    } finally {
      vec.delete();
    }
  }

  async analyzeFrame(
    audioFrame: Float32Array,
    rmsDb: number,
    chordMode: ChordVocabularyMode,
    engine: ChordEngine,
  ): Promise<AnalysisFrameResult> {
    const tStart = performance.now();
    const features = this.extractFeatures(audioFrame, rmsDb);
    const chord = await engine.pushFrame(audioFrame, {
      hpcpA: features.hpcpA,
      hpcpC: features.hpcpC,
      chordMode,
    });
    const totalLatencyMs = performance.now() - tStart;

    return {
      type: 'result',
      rmsDb,
      tuningHz: features.tuningHz,
      hpcp: Array.from(features.hpcpC),
      chord: {
        ...chord,
        latencyMs: Math.max(chord.latencyMs, totalLatencyMs),
      },
      scale: features.scale,
      activeEngineId: engine.capabilities.id,
      chordMode,
    };
  }

  resetScale(): void {
    this.scaleHpcpBuffer.length = 0;
    this.framesSinceKeyUpdate = 0;
    this.currentScale = null;
  }

  getScale(): ScalePrediction | null {
    return this.currentScale;
  }
}
