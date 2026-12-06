import type { ChordVocabularyMode } from './types';

export const NOTE_NAMES_C = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

interface ChordQualitySpec {
  suffix: string;
  intervals: number[];
  weights: number[];
  isTriad: boolean;
}

const CHORD_QUALITIES: ChordQualitySpec[] = [
  { suffix: '', intervals: [0, 4, 7], weights: [1.0, 0.85, 0.9], isTriad: true },
  { suffix: 'm', intervals: [0, 3, 7], weights: [1.0, 0.85, 0.9], isTriad: true },
  { suffix: '7', intervals: [0, 4, 7, 10], weights: [1.0, 0.8, 0.8, 0.85], isTriad: false },
  { suffix: 'maj7', intervals: [0, 4, 7, 11], weights: [1.0, 0.8, 0.8, 0.85], isTriad: false },
  { suffix: 'm7', intervals: [0, 3, 7, 10], weights: [1.0, 0.8, 0.8, 0.85], isTriad: false },
  { suffix: 'sus2', intervals: [0, 2, 7], weights: [1.0, 0.85, 0.9], isTriad: false },
  { suffix: 'sus4', intervals: [0, 5, 7], weights: [1.0, 0.85, 0.9], isTriad: false },
  { suffix: 'dim', intervals: [0, 3, 6], weights: [1.0, 0.88, 0.88], isTriad: false },
  { suffix: 'aug', intervals: [0, 4, 8], weights: [1.0, 0.88, 0.88], isTriad: false },
];

export interface ChordTemplate {
  label: string;
  rootIndex: number;
  isMajorOrMinor: boolean;
  noteCount: number;
  intervals: number[];
  vector: Float32Array; // L2-normalized 12-bin vector (C..B)
}

function buildTemplates(): ChordTemplate[] {
  const templates: ChordTemplate[] = [];
  for (let root = 0; root < 12; root++) {
    for (const quality of CHORD_QUALITIES) {
      const vec = new Float32Array(12);
      let normSq = 0;
      for (let i = 0; i < quality.intervals.length; i++) {
        const pitchClass = (root + quality.intervals[i]) % 12;
        const w = quality.weights[i];
        vec[pitchClass] = w;
        normSq += w * w;
      }
      const norm = Math.sqrt(normSq);
      for (let i = 0; i < 12; i++) {
        vec[i] /= norm;
      }
      templates.push({
        label: `${NOTE_NAMES_C[root]}${quality.suffix}`,
        rootIndex: root,
        isMajorOrMinor: quality.isTriad,
        noteCount: quality.intervals.length,
        intervals: quality.intervals.map((iv) => (root + iv) % 12),
        vector: vec,
      });
    }
  }
  return templates;
}

const ALL_TEMPLATES = buildTemplates();
const MAJ_MIN_TEMPLATES = ALL_TEMPLATES.filter((t) => t.isMajorOrMinor);

/**
 * Essentia's HPCP orders bins A, A#, B, C, C#, ..., G#.
 * Rotate by +3 semitones so index 0 corresponds to C.
 */
export function rotateHpcpAToC(hpcpA: ArrayLike<number>): Float32Array {
  const out = new Float32Array(12);
  for (let cIdx = 0; cIdx < 12; cIdx++) {
    const aIdx = (cIdx + 3) % 12;
    out[cIdx] = hpcpA[aIdx] ?? 0;
  }
  return out;
}

/**
 * Matches a 12-bin C-indexed HPCP vector against chord templates using L2 cosine
 * similarity, with a mild parsimony guard so weak overtones don't falsely turn
 * clean triads into 7th chords.
 */
export function matchChordFromHpcp(
  hpcpC: ArrayLike<number>,
  mode: ChordVocabularyMode,
  minConfidence = 0.52,
): { chord: string; confidence: number } {
  let normSq = 0;
  for (let i = 0; i < 12; i++) {
    const v = hpcpC[i] ?? 0;
    normSq += v * v;
  }
  if (normSq < 1e-8) {
    return { chord: 'N', confidence: 0 };
  }
  const norm = Math.sqrt(normSq);
  const unit = new Float32Array(12);
  let maxVal = 0;
  for (let i = 0; i < 12; i++) {
    const val = (hpcpC[i] ?? 0) / norm;
    unit[i] = val;
    if (val > maxVal) maxVal = val;
  }

  const candidates = mode === 'major-minor' ? MAJ_MIN_TEMPLATES : ALL_TEMPLATES;
  let bestLabel = 'N';
  let bestScore = -1;
  let bestRawSim = 0;

  for (const tpl of candidates) {
    let dot = 0;
    let minTone = 1;
    for (let i = 0; i < 12; i++) {
      dot += unit[i] * tpl.vector[i];
    }
    for (const pc of tpl.intervals) {
      if (unit[pc] < minTone) minTone = unit[pc];
    }

    // Penalize 4-note chords slightly if any required tone (e.g. 7th) is practically absent
    let score = dot;
    if (tpl.noteCount === 4 && minTone < maxVal * 0.2) {
      score -= 0.08;
    }

    if (score > bestScore) {
      bestScore = score;
      bestRawSim = dot;
      bestLabel = tpl.label;
    }
  }

  if (bestRawSim < minConfidence) {
    return { chord: 'N', confidence: Math.max(0, bestRawSim) };
  }

  return {
    chord: bestLabel,
    confidence: Math.min(1, Math.max(0, bestRawSim)),
  };
}
