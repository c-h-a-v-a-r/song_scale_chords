export interface ChordHistoryItem {
  id: number;
  chord: string;
}

interface ChordHistoryTapeProps {
  items: ChordHistoryItem[];
}

export function ChordHistoryTape({ items }: ChordHistoryTapeProps) {
  return (
    <section className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-4">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Recent Chords
        </h2>
        <span className="text-[11px] text-zinc-500">{items.length}/8</span>
      </div>

      {items.length === 0 ? (
        <p className="py-2 text-sm text-zinc-500">
          Play a chord progression to build live chord history.
        </p>
      ) : (
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
          {items.map((item, idx) => {
            const isLatest = idx === items.length - 1;
            return (
              <span
                key={item.id}
                className={`shrink-0 rounded-xl px-3.5 py-2 text-sm sm:text-base font-bold transition-all ${
                  isLatest
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'bg-zinc-800/80 text-zinc-300 border border-zinc-700/60'
                }`}
              >
                {item.chord}
              </span>
            );
          })}
        </div>
      )}
    </section>
  );
}
