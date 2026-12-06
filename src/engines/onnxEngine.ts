import { isModelCached, probeRemoteModel } from './onnxModelCache';
import type {
  ChordEngine,
  ChordEngineContext,
  ChordPrediction,
  EngineCapabilities,
} from './types';

const baseUrl = import.meta.env?.BASE_URL ?? '/';
export const DEFAULT_ONNX_MODEL_URL = `${baseUrl}models/chord_model.onnx`;
export const DEFAULT_ONNX_LABELS_URL = `${baseUrl}models/labels.json`;
export const STAGE2_TARGET_SAMPLE_RATE = 22050;

/**
 * Downsamples mono PCM frames (e.g. 44.1 kHz / 48 kHz) to 22.05 kHz expected by
 * standard MIR chord models (BTC / CRNN) using linear interpolation.
 */
export function resampleLinear(
  input: Float32Array,
  fromRate: number,
  toRate = STAGE2_TARGET_SAMPLE_RATE,
): Float32Array {
  if (fromRate === toRate || input.length === 0) {
    return new Float32Array(input);
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * ratio;
    const idx0 = Math.floor(srcIdx);
    const idx1 = Math.min(input.length - 1, idx0 + 1);
    const frac = srcIdx - idx0;
    out[i] = input[idx0] * (1 - frac) + input[idx1] * frac;
  }
  return out;
}

/**
 * Stage 2 Scaffolding: ONNX Runtime Web chord recognition adapter.
 * Probes whether a quantized `.onnx` model exists in `/public/models/` and provides
 * the multi-frame context buffer and `ChordEngine` contract for Stage 2 integration.
 */
export class OnnxChordEngine implements ChordEngine {
  readonly capabilities: EngineCapabilities = {
    id: 'onnx-ml',
    label: 'AI Model (Stage 2)',
    description: 'ONNX Runtime Web (WebGPU / WebGL / WASM) for 7ths & extended chords',
    supportsExtendedChords: true,
    ready: false,
    unavailableReason: 'Stage 2 ONNX model not yet installed at /models/chord_model.onnx',
  };

  private readonly modelUrl: string;
  private inputSampleRate = 44100;
  private readonly contextFrames22k: Float32Array[] = [];
  private readonly maxContextFrames = 16;

  constructor(modelUrl = DEFAULT_ONNX_MODEL_URL) {
    this.modelUrl = modelUrl;
  }

  async probeAvailability(): Promise<EngineCapabilities> {
    const cached = await isModelCached(this.modelUrl);
    const available = cached || (await probeRemoteModel(this.modelUrl));

    if (!available) {
      this.capabilities.ready = false;
      this.capabilities.unavailableReason =
        `Stage 2 scaffold ready — add quantized model at ${this.modelUrl}`;
    } else {
      this.capabilities.ready = true;
      this.capabilities.unavailableReason = undefined;
    }
    return { ...this.capabilities };
  }

  async init(sampleRate: number): Promise<void> {
    this.inputSampleRate = sampleRate;
    await this.probeAvailability();
    if (!this.capabilities.ready) {
      throw new Error(this.capabilities.unavailableReason);
    }

    // Stage 2 hook:
    // 1. Dynamically import('onnxruntime-web')
    // 2. Load buffer via loadOrCacheModelBuffer(this.modelUrl)
    // 3. Create InferenceSession with executionProviders: ['webgpu', 'webgl', 'wasm']
    // 4. Load chord vocabulary labels from DEFAULT_ONNX_LABELS_URL
    throw new Error(
      'ONNX model file detected, but onnxruntime-web inference session wiring awaits Stage 2 completion.',
    );
  }

  async pushFrame(audioFrame: Float32Array, _context: ChordEngineContext): Promise<ChordPrediction> {
    const resampled = resampleLinear(audioFrame, this.inputSampleRate, STAGE2_TARGET_SAMPLE_RATE);
    this.contextFrames22k.push(resampled);
    if (this.contextFrames22k.length > this.maxContextFrames) {
      this.contextFrames22k.shift();
    }

    return {
      chord: 'N',
      confidence: 0,
      latencyMs: 0,
    };
  }

  reset(): void {
    this.contextFrames22k.length = 0;
  }

  dispose(): void {
    this.reset();
  }
}
