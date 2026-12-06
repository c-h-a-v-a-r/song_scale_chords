import { describe, expect, it } from 'vitest';
import { EssentiaChordEngine, EssentiaPipeline } from '../essentiaPipeline';

function synthesizeNotes(
  freqsHz: number[],
  sampleRate: number,
  lengthSamples = 4096,
): Float32Array {
  const buf = new Float32Array(lengthSamples);
  for (let i = 0; i < lengthSamples; i++) {
    const t = i / sampleRate;
    let sum = 0;
    for (const f of freqsHz) {
      // Include gentle 2nd harmonic to mimic acoustic instruments
      sum += Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t);
    }
    buf[i] = (sum / freqsHz.length) * 0.4;
  }
  return buf;
}

describe('EssentiaPipeline & EssentiaChordEngine', () => {
  it('detects triads, extended chords, and key at 44100 Hz and 48000 Hz', async () => {
    for (const sampleRate of [44100, 48000]) {
      const pipeline = new EssentiaPipeline(sampleRate, 4096, 2048);
      const engine = new EssentiaChordEngine(pipeline.essentia);
      await engine.init(sampleRate, 2048);

      // C major (C4, E4, G4)
      const cMajFrame = synthesizeNotes([261.63, 329.63, 392.0], sampleRate);
      let cMajResult = await pipeline.analyzeFrame(cMajFrame, -12, 'major-minor', engine);
      for (let i = 0; i < 6; i++) {
        cMajResult = await pipeline.analyzeFrame(cMajFrame, -12, 'major-minor', engine);
      }
      expect(cMajResult.chord.chord).toBe('C');
      expect(cMajResult.chord.confidence).toBeGreaterThan(0.5);

      // Switch dynamically to 'all' chords mode and feed G7 (G3, B3, D4, F4)
      const g7Frame = synthesizeNotes([196.0, 246.94, 293.66, 349.23], sampleRate);
      let g7Result = await pipeline.analyzeFrame(g7Frame, -12, 'all', engine);
      for (let i = 0; i < 6; i++) {
        g7Result = await pipeline.analyzeFrame(g7Frame, -12, 'all', engine);
      }
      expect(g7Result.chord.chord).toBe('G7');

      // Feed a balanced I - V - vi - IV progression (C - G - Am - F) so the 15s Key buffer converges to C major
      const gMajFrame = synthesizeNotes([196.0, 246.94, 293.66], sampleRate);
      const amFrame = synthesizeNotes([220.0, 261.63, 329.63], sampleRate);
      const fFrame = synthesizeNotes([174.61, 220.0, 261.63], sampleRate);
      for (let i = 0; i < 12; i++) {
        await pipeline.analyzeFrame(cMajFrame, -12, 'all', engine);
        await pipeline.analyzeFrame(gMajFrame, -12, 'all', engine);
        await pipeline.analyzeFrame(amFrame, -12, 'all', engine);
        await pipeline.analyzeFrame(fFrame, -12, 'all', engine);
      }

      const scale = pipeline.getScale();
      expect(scale).not.toBeNull();
      expect(scale?.key).toBe('C');
      expect(scale?.scale).toBe('major');

      engine.dispose();
    }
  });

  it('accurately detects G major, D major, A minor, and E minor with room harmonics at 48000 Hz', async () => {
    const sampleRate = 48000;

    const testKey = async (expectedKey: string, expectedScale: 'major' | 'minor', prog: number[][]) => {
      const pipeline = new EssentiaPipeline(sampleRate, 4096, 2048);
      const engine = new EssentiaChordEngine(pipeline.essentia);
      await engine.init(sampleRate, 2048);

      const frames = prog.map((freqs) => synthesizeNotes(freqs, sampleRate));
      for (let rep = 0; rep < 14; rep++) {
        for (const frame of frames) {
          await pipeline.analyzeFrame(frame, -14, 'all', engine);
        }
      }

      const scale = pipeline.getScale();
      expect(scale?.key).toBe(expectedKey);
      expect(scale?.scale).toBe(expectedScale);
      engine.dispose();
    };

    await testKey('G', 'major', [
      [196.0, 246.94, 293.66],
      [146.83, 185.0, 220.0],
      [164.81, 196.0, 246.94],
      [130.81, 164.81, 196.0],
    ]);

    await testKey('D', 'major', [
      [146.83, 185.0, 220.0],
      [110.0, 138.59, 164.81],
      [123.47, 146.83, 185.0],
      [196.0, 246.94, 293.66],
    ]);

    await testKey('A', 'minor', [
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [130.81, 164.81, 196.0],
      [196.0, 246.94, 293.66],
      [220.0, 261.63, 329.63],
    ]);

    await testKey('E', 'minor', [
      [164.81, 196.0, 246.94],
      [130.81, 164.81, 196.0],
      [146.83, 185.0, 220.0],
      [164.81, 196.0, 246.94],
    ]);
  });

  it('tracks A4=432 Hz detuning smoothly and completes 150 frames without WASM faults', async () => {
    const sampleRate = 48000;
    const pipeline = new EssentiaPipeline(sampleRate, 4096, 2048);
    const engine = new EssentiaChordEngine(pipeline.essentia);
    await engine.init(sampleRate, 2048);

    // 432 Hz reference A minor (A3=216, C4=256.87, E4=323.63)
    const detunedAm = synthesizeNotes([216.0, 256.87, 323.63], sampleRate);
    let lastRes = await pipeline.analyzeFrame(detunedAm, -15, 'all', engine);
    for (let i = 0; i < 200; i++) {
      lastRes = await pipeline.analyzeFrame(detunedAm, -15, 'all', engine);
    }

    expect(lastRes.tuningHz).toBeLessThan(436);
    expect(lastRes.tuningHz).toBeGreaterThan(431);
    expect(lastRes.chord.chord).toBe('Am');

    engine.dispose();
  });
});
