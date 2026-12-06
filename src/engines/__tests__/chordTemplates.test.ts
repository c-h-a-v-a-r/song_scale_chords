import { describe, expect, it } from 'vitest';
import { matchChordFromHpcp, rotateHpcpAToC } from '../chordTemplates';

function makeChroma(activeIndices: number[]): Float32Array {
  const vec = new Float32Array(12);
  for (const idx of activeIndices) vec[idx] = 1;
  return vec;
}

describe('chordTemplates', () => {
  it('rotates Essentia A..G# HPCP into C..B order', () => {
    const essentiaA = new Float32Array(12);
    essentiaA[0] = 0.9; // A
    essentiaA[3] = 1.0; // C
    essentiaA[7] = 0.8; // E
    const cOrder = rotateHpcpAToC(essentiaA);
    expect(cOrder[0]).toBeCloseTo(1.0); // C
    expect(cOrder[4]).toBeCloseTo(0.8); // E
    expect(cOrder[9]).toBeCloseTo(0.9); // A
  });

  it('decodes extended chords in all-chords mode', () => {
    // C=0, D=2, D#=3, E=4, F=5, F#=6, G=7, G#=8, A=9, A#=10, B=11
    expect(matchChordFromHpcp(makeChroma([0, 4, 7]), 'all').chord).toBe('C');
    expect(matchChordFromHpcp(makeChroma([9, 0, 4]), 'all').chord).toBe('Am');
    expect(matchChordFromHpcp(makeChroma([7, 11, 2, 5]), 'all').chord).toBe('G7');
    expect(matchChordFromHpcp(makeChroma([0, 4, 7, 11]), 'all').chord).toBe('Cmaj7');
    expect(matchChordFromHpcp(makeChroma([2, 5, 9, 0]), 'all').chord).toBe('Dm7');
    expect(matchChordFromHpcp(makeChroma([2, 7, 9]), 'all').chord).toBe('Dsus4');
    expect(matchChordFromHpcp(makeChroma([0, 2, 7]), 'all').chord).toBe('Csus2');
    expect(matchChordFromHpcp(makeChroma([11, 2, 5]), 'all').chord).toBe('Bdim');
    expect(matchChordFromHpcp(makeChroma([0, 4, 8]), 'all').chord).toBe('Caug');
  });

  it('restricts output to major/minor triads in major-minor mode', () => {
    const res = matchChordFromHpcp(makeChroma([0, 4, 7, 11]), 'major-minor');
    expect(['C', 'Em']).toContain(res.chord);
    expect(matchChordFromHpcp(new Float32Array(12), 'all').chord).toBe('N');
  });
});
