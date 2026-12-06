import { ChevronDown, ChevronUp, Cpu, RotateCcw, Sliders } from 'lucide-react';
import { useState } from 'react';
import type {
  ChordVocabularyMode,
  EngineCapabilities,
  EngineId,
} from '../engines/types';

interface ControlsDrawerProps {
  chordMode: ChordVocabularyMode;
  onChordModeChange: (mode: ChordVocabularyMode) => void;
  noiseGateDb: number;
  onNoiseGateChange: (db: number) => void;
  tuningOverrideHz: number | null;
  liveTuningHz: number;
  onTuningOverrideChange: (hz: number | null) => void;
  onResetScale: () => void;
  engines: EngineCapabilities[];
  activeEngineId: EngineId;
  onEngineChange: (id: EngineId) => void;
}

export function ControlsDrawer({
  chordMode,
  onChordModeChange,
  noiseGateDb,
  onNoiseGateChange,
  tuningOverrideHz,
  liveTuningHz,
  onTuningOverrideChange,
  onResetScale,
  engines,
  activeEngineId,
  onEngineChange,
}: ControlsDrawerProps) {
  const [openMobile, setOpenMobile] = useState(true);

  return (
    <aside className="rounded-3xl border border-zinc-800/80 bg-zinc-900/70 p-4 sm:p-5">
      <button
        type="button"
        onClick={() => setOpenMobile((v) => !v)}
        className="flex w-full items-center justify-between text-left lg:cursor-default"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Sliders className="h-4 w-4 text-emerald-400" />
          Calibration &amp; Engine Controls
        </span>
        <span className="lg:hidden text-zinc-400">
          {openMobile ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      <div className={`${openMobile ? 'mt-4 block' : 'hidden lg:mt-4 lg:block'} space-y-5`}>
        {/* Chord Decoding Mode */}
        <div>
          <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Chord Decoding Mode
          </label>
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-zinc-950 p-1 border border-zinc-800">
            <button
              type="button"
              onClick={() => onChordModeChange('all')}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                chordMode === 'all'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              All Chords (7th/Sus/Dim)
            </button>
            <button
              type="button"
              onClick={() => onChordModeChange('major-minor')}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                chordMode === 'major-minor'
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              Major / Minor Only
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-zinc-500">
            Switch to Major / Minor Only in noisy or reverberant rooms for steadier triad locking.
          </p>
        </div>

        {/* Noise Gate */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <label htmlFor="noise-gate-slider" className="font-semibold uppercase tracking-wider text-zinc-400">
              Noise Gate
            </label>
            <span className="font-mono text-zinc-200 tabular-nums">{noiseGateDb} dB</span>
          </div>
          <input
            id="noise-gate-slider"
            type="range"
            min={-60}
            max={-20}
            step={1}
            value={noiseGateDb}
            onChange={(e) => onNoiseGateChange(Number(e.target.value))}
            className="w-full accent-emerald-400 cursor-pointer"
          />
          <div className="mt-0.5 flex justify-between text-[10px] text-zinc-500">
            <span>Sensitive (-60 dB)</span>
            <span>Strict (-20 dB)</span>
          </div>
        </div>

        {/* A4 Tuning Calibration */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wider text-zinc-400">
              A4 Reference Pitch
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onTuningOverrideChange(440)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  tuningOverrideHz === 440
                    ? 'bg-sky-500 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                Lock 440
              </button>
              <button
                type="button"
                onClick={() =>
                  onTuningOverrideChange(tuningOverrideHz === null ? Math.round(liveTuningHz) : null)
                }
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  tuningOverrideHz === null
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'bg-zinc-800 text-sky-300 hover:bg-zinc-700'
                }`}
              >
                {tuningOverrideHz === null ? `Auto (${liveTuningHz.toFixed(1)} Hz)` : 'Use Auto'}
              </button>
            </div>
          </div>
          <input
            type="range"
            min={432}
            max={446}
            step={0.5}
            value={tuningOverrideHz ?? liveTuningHz}
            disabled={tuningOverrideHz === null}
            onChange={(e) => onTuningOverrideChange(Number(e.target.value))}
            className="w-full accent-sky-400 disabled:opacity-40 cursor-pointer"
          />
          <div className="mt-0.5 flex justify-between text-[10px] text-zinc-500 tabular-nums">
            <span>432 Hz</span>
            <span>440 Hz</span>
            <span>446 Hz</span>
          </div>
        </div>

        {/* Reset Scale Buffer */}
        <button
          type="button"
          onClick={onResetScale}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800/80 px-4 py-2.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700 active:scale-[0.99] transition"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Scale Buffer (New Song)
        </button>

        {/* Stage 2 Inference Engine Selector */}
        <div className="pt-3 border-t border-zinc-800/80">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <Cpu className="h-3.5 w-3.5 text-sky-400" />
            Inference Engine
          </div>
          <div className="space-y-2">
            {engines.map((engine) => {
              const selected = engine.id === activeEngineId;
              return (
                <button
                  key={engine.id}
                  type="button"
                  disabled={!engine.ready}
                  onClick={() => onEngineChange(engine.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selected
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : engine.ready
                        ? 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                        : 'border-zinc-800/60 bg-zinc-950/30 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-100">{engine.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        selected
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : engine.ready
                            ? 'bg-zinc-800 text-zinc-300'
                            : 'bg-zinc-800/80 text-zinc-400'
                      }`}
                    >
                      {selected ? 'Active' : engine.ready ? 'Ready' : 'Stage 2'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    {engine.ready ? engine.description : engine.unavailableReason}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
