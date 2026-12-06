import { describe, expect, it } from 'vitest';
import { ChordSmoother } from '../smoother';

describe('ChordSmoother', () => {
  it('suppresses single-frame outlier flickers and switches on sustained changes', () => {
    const smoother = new ChordSmoother(5, 0.14);

    // Establish C major
    expect(smoother.push({ chord: 'C', confidence: 0.9, latencyMs: 1 }).chord).toBe('C');
    expect(smoother.push({ chord: 'C', confidence: 0.9, latencyMs: 1 }).chord).toBe('C');
    expect(smoother.push({ chord: 'C', confidence: 0.9, latencyMs: 1 }).chord).toBe('C');

    // Single transient frame should not break C
    expect(smoother.push({ chord: 'Em', confidence: 0.65, latencyMs: 1 }).chord).toBe('C');

    // Sustained G chord should take over cleanly
    let last = 'C';
    for (let i = 0; i < 5; i++) {
      last = smoother.push({ chord: 'G', confidence: 0.92, latencyMs: 1 }).chord;
    }
    expect(last).toBe('G');

    smoother.reset();
    expect(smoother.push({ chord: 'N', confidence: 0, latencyMs: 0 }).chord).toBe('N');
  });
});
