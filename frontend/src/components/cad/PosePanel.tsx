import type { Kinematics } from '@/types';
import {
  asValues,
  poseControls,
  poseValues,
} from '@/lib/kinematics';

interface PosePanelProps {
  kin: Kinematics | null;
  values: Record<string, number[]>;
  onChange: (next: Record<string, number[]>) => void;
  activeMotion: string | null;
  onActiveMotion: (name: string | null) => void;
  playing: boolean;
  onPlayingChange: (playing: boolean) => void;
  onReset: () => void;
  disabled?: boolean;
}

/** Floating "Joints" controls over the viewport: sliders, named states, play/pause. */
export function PosePanel({
  kin,
  values,
  onChange,
  activeMotion,
  onActiveMotion,
  playing,
  onPlayingChange,
  onReset,
  disabled,
}: PosePanelProps) {
  if (!kin || !kin.pairs?.length) return null;
  const controls = poseControls(kin);
  const states = Object.keys(kin.configurations || {});
  const motions = Object.keys(kin.motions || {});

  const setControl = (pair: string, index: number, v: number, min: number, max: number) => {
    const clamped = Math.max(min, Math.min(max, v));
    const current = [...(values[pair] || asValues(kin.asBuilt?.[pair] ?? 0))];
    current[index] = clamped;
    onChange({ ...values, [pair]: current });
  };

  return (
    <div
      className={`pointer-events-auto absolute bottom-4 left-4 z-20 w-[250px] max-h-[46%] overflow-y-auto rounded-xl border border-white/[0.07] bg-[#171717]/85 p-3 shadow-xl backdrop-blur-md ${
        disabled ? 'pointer-events-none opacity-60' : ''
      }`}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-adam-text-tertiary">
          Joints
        </span>
        <button
          type="button"
          onClick={onReset}
          className="rounded-md px-1.5 py-0.5 text-[10px] text-adam-text-tertiary transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          Reset
        </button>
      </div>

      {states.length > 0 && (
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {states.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                onActiveMotion(null);
                onChange(poseValues(kin, name));
              }}
              className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] text-adam-text-secondary transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              {name}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-2.5">
        {controls.map((c) => {
          const value = values[c.pair]?.[c.index] ?? asValues(kin.asBuilt?.[c.pair] ?? 0)[c.index] ?? 0;
          const step = c.unit === 'deg' ? 0.25 : 0.05;
          const span = Math.max(1e-6, c.max - c.min);
          const pct = Math.max(0, Math.min(100, ((Number(value) - c.min) / span) * 100));
          return (
            <div key={c.id} className="group">
              <div className="mb-1 flex items-center justify-between text-[10.5px]">
                <span className="text-adam-text-secondary transition-colors group-hover:text-adam-text-primary">
                  {c.label}
                </span>
                <span className="font-mono tabular-nums text-adam-text-tertiary transition-colors group-hover:text-adam-text-secondary">
                  {Number(value).toFixed(c.unit === 'deg' ? 1 : 2)}
                  {c.unit === 'deg' ? '°' : ` ${c.unit}`}
                </span>
              </div>
              <input
                type="range"
                min={c.min}
                max={c.max}
                step={step}
                value={value}
                onChange={(e) => {
                  onActiveMotion(null);
                  setControl(c.pair, c.index, Number(e.target.value), c.min, c.max);
                }}
                style={{
                  background: `linear-gradient(to right, rgba(249,181,132,0.9) 0%, rgba(249,181,132,0.9) ${pct}%, rgba(255,255,255,0.09) ${pct}%, rgba(255,255,255,0.09) 100%)`,
                }}
                className="w-full cursor-pointer touch-none"
              />
            </div>
          );
        })}
      </div>

      {motions.length > 0 && (
        <div className="mt-3 border-t border-white/[0.06] pt-2">
          <div className="flex flex-wrap gap-1.5">
            {motions.map((name) => {
              const selected = activeMotion === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    if (selected) {
                      onPlayingChange(!playing);
                    } else {
                      onActiveMotion(name);
                      onPlayingChange(true);
                    }
                  }}
                  className={`rounded-md border px-2 py-0.5 text-[10px] transition-colors ${
                    selected
                      ? 'border-adam-accent/40 bg-adam-accent/15 text-adam-accent'
                      : 'border-white/[0.08] bg-white/[0.03] text-adam-text-secondary hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  {selected && playing ? `⏸ ${name}` : `▶ ${name}`}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {kin.warnings && kin.warnings.length > 0 && (
        <div className="mt-2 text-[10px] leading-snug text-yellow-400/80">
          {kin.warnings[0]}
        </div>
      )}
    </div>
  );
}
