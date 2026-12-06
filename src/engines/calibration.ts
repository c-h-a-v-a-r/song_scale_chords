/**
 * Pure signal calibration helpers: RMS energy calculation and damped A4 tuning tracking.
 */

export const DEFAULT_A4_HZ = 440;
export const MIN_TUNING_HZ = 430;
export const MAX_TUNING_HZ = 450;
const AUTO_MIN_HZ = 431;
const AUTO_MAX_HZ = 449;

export function computeRmsDb(samples: Float32Array): number {
  if (samples.length === 0) return -120;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  return 20 * Math.log10(rms + 1e-12);
}

export function clampTuningHz(hz: number): number {
  if (!Number.isFinite(hz)) return DEFAULT_A4_HZ;
  return Math.min(MAX_TUNING_HZ, Math.max(MIN_TUNING_HZ, hz));
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Tracks live concert pitch A4 using a rolling median filter + heavily damped
 * slew-limited EMA so transient percussion or vibrato cannot cause 7-8 Hz jumps.
 */
export class TuningTracker {
  private estimatedHz = DEFAULT_A4_HZ;
  private manualOverrideHz: number | null = null;
  private readonly alpha: number;
  private readonly windowSize: number;
  private readonly maxStepHz: number;
  private readonly history: number[] = [];

  constructor(alpha = 0.04, windowSize = 45, maxStepHz = 0.15) {
    this.alpha = alpha;
    this.windowSize = windowSize;
    this.maxStepHz = maxStepHz;
  }

  update(rawTuningHz: number): number {
    if (!Number.isFinite(rawTuningHz) || rawTuningHz < AUTO_MIN_HZ || rawTuningHz > AUTO_MAX_HZ) {
      return this.getReferenceHz();
    }

    this.history.push(rawTuningHz);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    // Wait for a small consensus before moving off 440 Hz
    if (this.history.length < 6) {
      return this.getReferenceHz();
    }

    const medianHz = medianOf(this.history);
    const delta = medianHz - this.estimatedHz;
    const step = Math.max(-this.maxStepHz, Math.min(this.maxStepHz, this.alpha * delta));
    this.estimatedHz = clampTuningHz(this.estimatedHz + step);

    return this.getReferenceHz();
  }

  setManualOverride(hz: number | null): void {
    this.manualOverrideHz = hz === null ? null : clampTuningHz(hz);
  }

  getManualOverride(): number | null {
    return this.manualOverrideHz;
  }

  getEstimatedHz(): number {
    return this.estimatedHz;
  }

  getReferenceHz(): number {
    return this.manualOverrideHz ?? this.estimatedHz;
  }

  reset(): void {
    this.estimatedHz = DEFAULT_A4_HZ;
    this.history.length = 0;
  }
}
