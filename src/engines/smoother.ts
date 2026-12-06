import type { ChordPrediction } from './types';

interface WindowEntry {
  chord: string;
  confidence: number;
}

/**
 * Sliding-window confidence-weighted majority vote smoother with hysteresis
 * so brief transients or room reverb do not flicker the displayed chord.
 */
export class ChordSmoother {
  private readonly windowSize: number;
  private readonly switchMargin: number;
  private readonly history: WindowEntry[] = [];
  private currentChord = 'N';

  constructor(windowSize = 5, switchMargin = 0.15) {
    this.windowSize = Math.max(1, windowSize);
    this.switchMargin = switchMargin;
  }

  push(prediction: ChordPrediction): ChordPrediction {
    this.history.push({
      chord: prediction.chord,
      confidence: Math.max(0.05, prediction.confidence),
    });
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    const scores = new Map<string, { weight: number; count: number; maxConf: number }>();
    let totalWeight = 0;

    for (const entry of this.history) {
      totalWeight += entry.confidence;
      const existing = scores.get(entry.chord);
      if (existing) {
        existing.weight += entry.confidence;
        existing.count += 1;
        existing.maxConf = Math.max(existing.maxConf, entry.confidence);
      } else {
        scores.set(entry.chord, {
          weight: entry.confidence,
          count: 1,
          maxConf: entry.confidence,
        });
      }
    }

    let winnerChord = prediction.chord;
    let winnerWeight = -1;
    for (const [chord, stat] of scores.entries()) {
      if (stat.weight > winnerWeight) {
        winnerWeight = stat.weight;
        winnerChord = chord;
      }
    }

    const currentWeight = scores.get(this.currentChord)?.weight ?? 0;
    const normalizedWinner = totalWeight > 0 ? winnerWeight / totalWeight : 0;
    const normalizedCurrent = totalWeight > 0 ? currentWeight / totalWeight : 0;

    if (
      this.currentChord === 'N' ||
      winnerChord === this.currentChord ||
      normalizedWinner >= normalizedCurrent + this.switchMargin
    ) {
      this.currentChord = winnerChord;
    }

    const activeStat = scores.get(this.currentChord);
    const smoothedConfidence =
      totalWeight > 0 && activeStat
        ? Math.min(1, (activeStat.weight / totalWeight) * 0.5 + activeStat.maxConf * 0.5)
        : prediction.confidence;

    return {
      chord: this.currentChord,
      confidence: this.currentChord === 'N' ? 0 : smoothedConfidence,
      latencyMs: prediction.latencyMs,
    };
  }

  reset(): void {
    this.history.length = 0;
    this.currentChord = 'N';
  }
}
