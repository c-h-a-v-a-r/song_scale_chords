import { NOTE_NAMES_C } from '../engines/chordTemplates';

interface ChromaBarsProps {
  hpcp: number[];
  isActive: boolean;
}

export function ChromaBars({ hpcp, isActive }: ChromaBarsProps) {
  const maxVal = Math.max(0.01, ...hpcp);

  return (
    <section className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Live Chromagram (HPCP)
        </h2>
        <span className="text-[11px] text-zinc-500">12 Pitch Classes</span>
      </div>

      <div className="grid grid-cols-12 gap-1.5 sm:gap-2 items-end h-28 sm:h-32 pt-2">
        {NOTE_NAMES_C.map((note, idx) => {
          const raw = isActive ? (hpcp[idx] ?? 0) : 0;
          const pct = Math.max(4, Math.min(100, (raw / maxVal) * 100));
          const isStrong = isActive && raw / maxVal >= 0.45;
          const isSharp = note.includes('#');

          return (
            <div key={note} className="flex flex-col items-center justify-end h-full gap-1.5">
              <div className="relative flex-1 w-full flex items-end rounded-md bg-zinc-950/80 overflow-hidden p-0.5">
                <div
                  className={`w-full rounded-sm transition-all duration-100 ${
                    isStrong
                      ? 'bg-emerald-400'
                      : isActive && raw > 0.05
                        ? 'bg-sky-400/70'
                        : 'bg-zinc-800'
                  }`}
                  style={{ height: `${isActive ? pct : 4}%` }}
                />
              </div>
              <span
                className={`text-[10px] sm:text-xs font-semibold ${
                  isStrong
                    ? 'text-emerald-300'
                    : isSharp
                      ? 'text-zinc-500'
                      : 'text-zinc-300'
                }`}
              >
                {note}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
