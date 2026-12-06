import { describe, expect, it } from 'vitest';
import { computeRmsDb, DEFAULT_A4_HZ, TuningTracker } from '../calibration';

describe('calibration', () => {
  it('computes RMS dBFS for silence and unit sine wave', () => {
    const silence = new Float32Array(1024);
    expect(computeRmsDb(silence)).toBeLessThan(-100);
    expect(computeRmsDb(new Float32Array(0))).toBe(-120);

    const sine = new Float32Array(4096);
    for (let i = 0; i < sine.length; i++) {
      sine[i] = Math.sin((2 * Math.PI * 440 * i) / 44100);
    }
    const db = computeRmsDb(sine);
    expect(db).toBeGreaterThan(-3.5);
    expect(db).toBeLessThan(-2.5);
  });

  it('uses damped median tracking to reject transient spikes and supports manual override', () => {
    const tracker = new TuningTracker(0.05, 15, 0.15);
    expect(tracker.getReferenceHz()).toBe(DEFAULT_A4_HZ);

    // Out-of-bounds value is ignored
    expect(tracker.update(600)).toBe(DEFAULT_A4_HZ);

    // Establish 440 Hz baseline then inject single transient spike (448 Hz)
    for (let i = 0; i < 8; i++) {
      tracker.update(440);
    }
    const afterSpike = tracker.update(448);
    expect(Math.abs(afterSpike - 440)).toBeLessThan(0.2);

    // Sustained shift toward 438 Hz converges smoothly without large jumps
    let prev = tracker.getReferenceHz();
    for (let i = 0; i < 40; i++) {
      const next = tracker.update(438);
      expect(Math.abs(next - prev)).toBeLessThanOrEqual(0.151);
      prev = next;
    }
    expect(tracker.getReferenceHz()).toBeLessThan(439.2);
    expect(tracker.getReferenceHz()).toBeGreaterThan(437.8);

    // Manual override takes precedence without erasing auto estimate
    tracker.setManualOverride(440);
    expect(tracker.getReferenceHz()).toBe(440);
    tracker.setManualOverride(null);
    expect(tracker.getReferenceHz()).toBeLessThan(439.5);
  });
});
