import type { ChordPrediction, ChordVocabularyMode, ScalePrediction } from '../engines/types';

interface ChordDisplayProps {
  isListening: boolean;
  isSilent: boolean;
  chord: ChordPrediction;
  scale: ScalePrediction | null;
  chordMode: ChordVocabularyMode;
  tuningHz: number;
  rmsDb: number;
  noiseGateDb: number;
}

function splitChordParts(chord: string): { root: string; quality: string } {
  if (!chord || chord === 'N') return { root: '—', quality: '' };
  const match = chord.match(/^([A-G][#b]?)(.*)$/);
  if (!match) return { root: chord, quality: '' };
  return { root: match[1], quality: match[2] };
}

export function ChordDisplay({
  isListening,
  isSilent,
  chord,
  scale,
  chordMode,
  tuningHz,
  rmsDb,
  noiseGateDb,
}: ChordDisplayProps) {
  const activeChord = isListening && !isSilent && chord.chord !== 'N';
  const { root, quality } = activeChord ? splitChordParts(chord.chord) : { root: '—', quality: '' };
  const confidencePct = activeChord ? Math.round(chord.confidence * 100) : 0;

  // Map [-70, 0] dBFS to [0, 100]% for input level indicator
  const levelPct = Math.max(0, Math.min(100, ((rmsDb + 70) / 70) * 100));
  const gatePct = Math.max(0, Math.min(100, ((noiseGateDb + 70) / 70) * 100));

  return (
    <section className="rounded-3xl border border-zinc-800/80 bg-zinc-900/70 p-5 sm:p-7 shadow-xl backdrop-blur">
      {/* Top status row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
              !isListening
                ? 'bg-zinc-800 text-zinc-400'
                : isSilent
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                !isListening
                  ? 'bg-zinc-500'
                  : isSilent
                    ? 'bg-amber-400'
                    : 'bg-emerald-400 animate-pulse'
              }`}
            />
            {!isListening ? 'IDLE' : isSilent ? 'SILENCE GATE' : 'LISTENING'}
          </span>

          <span className="rounded-full bg-zinc-800/80 px-2.5 py-1 text-zinc-300">
            {chordMode === 'all' ? 'All Chords' : 'Maj / Min'}
          </span>
        </div>

        <div className="flex items-center gap-3 text-zinc-400 tabular-nums">
          <span>A4: {tuningHz.toFixed(1)} Hz</span>
          {isListening && chord.latencyMs > 0 && <span>{chord.latencyMs.toFixed(1)} ms</span>}
        </div>
      </div>

      {/* Hero chord readout */}
      <div className="my-6 sm:my-8 flex flex-col items-center justify-center text-center">
        <div className="flex items-baseline justify-center leading-none tracking-tight select-none">
          <span
            className={`text-7xl sm:text-8xl md:text-9xl font-black transition-colors duration-150 ${
              activeChord ? 'text-white' : 'text-zinc-600'
            }`}
          >
            {root}
          </span>
          {quality && (
            <span className="ml-1 text-4xl sm:text-5xl md:text-6xl font-bold text-emerald-400">
              {quality}
            </span>
          )}
        </div>

        {/* Confidence bar */}
        <div className="mt-4 w-full max-w-xs">
          <div className="mb-1 flex justify-between text-[11px] text-zinc-400 tabular-nums">
            <span>Confidence</span>
            <span>{activeChord ? `${confidencePct}%` : '—'}</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-150"
              style={{ width: `${confidencePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Detected Scale + Input Level bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-zinc-800/80">
        <div className="flex items-center justify-between rounded-2xl bg-zinc-950/70 px-4 py-3 border border-zinc-800/60">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-zinc-400">Detected Scale</div>
            <div className="text-lg font-bold text-sky-300">
              {scale ? `${scale.key} ${scale.scale}` : 'Listening for key…'}
            </div>
          </div>
          {scale && (
            <span className="rounded-lg bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-300 tabular-nums">
              {Math.round(scale.strength * 100)}%
            </span>
          )}
        </div>

        <div className="flex flex-col justify-center rounded-2xl bg-zinc-950/70 px-4 py-3 border border-zinc-800/60">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
            <span className="uppercase tracking-wider">Input Level</span>
            <span>
              {isListening ? `${rmsDb.toFixed(0)} dB` : '—'} (Gate {noiseGateDb} dB)
            </span>
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full transition-all duration-75 ${
                isListening && !isSilent ? 'bg-emerald-400' : 'bg-amber-400/70'
              }`}
              style={{ width: `${isListening ? levelPct : 0}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white/80"
              style={{ left: `${gatePct}%` }}
              title={`Noise Gate: ${noiseGateDb} dB`}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
