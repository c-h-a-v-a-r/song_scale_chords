import { EssentiaChordEngine } from './essentiaPipeline';
import { OnnxChordEngine } from './onnxEngine';
import type { ChordEngine, EngineCapabilities, EngineId } from './types';

export interface EngineEntry {
  capabilities: EngineCapabilities;
  create: () => ChordEngine;
}

export class EngineRegistry {
  private readonly essentiaEngine = new EssentiaChordEngine();
  private readonly onnxEngine = new OnnxChordEngine();

  async listCapabilities(): Promise<EngineCapabilities[]> {
    const onnxCaps = await this.onnxEngine.probeAvailability();
    return [{ ...this.essentiaEngine.capabilities }, onnxCaps];
  }

  createEngine(id: EngineId): ChordEngine {
    switch (id) {
      case 'essentia-dsp':
        return new EssentiaChordEngine();
      case 'onnx-ml':
        return new OnnxChordEngine();
      default: {
        const exhaustive: never = id;
        throw new Error(`Unknown engine id: ${String(exhaustive)}`);
      }
    }
  }
}
