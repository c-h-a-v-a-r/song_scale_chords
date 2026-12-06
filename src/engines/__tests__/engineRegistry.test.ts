import { describe, expect, it } from 'vitest';
import { EngineRegistry } from '../engineRegistry';
import { resampleLinear } from '../onnxEngine';

describe('EngineRegistry & Stage 2 ONNX scaffolding', () => {
  it('lists Phase 1 DSP as ready and Stage 2 ONNX as unready without model weights', async () => {
    const registry = new EngineRegistry();
    const caps = await registry.listCapabilities();

    const p1 = caps.find((c) => c.id === 'essentia-dsp');
    const p2 = caps.find((c) => c.id === 'onnx-ml');

    expect(p1?.ready).toBe(true);
    expect(p2?.ready).toBe(false);
    expect(p2?.unavailableReason).toContain('/models/chord_model.onnx');
  });

  it('resamples 48000 Hz audio frames to 22050 Hz for Stage 2 input', () => {
    const input = new Float32Array(4096);
    for (let i = 0; i < input.length; i++) {
      input[i] = Math.sin((2 * Math.PI * 440 * i) / 48000);
    }
    const resampled = resampleLinear(input, 48000, 22050);
    expect(resampled.length).toBe(Math.floor(4096 / (48000 / 22050)));
  });
});
