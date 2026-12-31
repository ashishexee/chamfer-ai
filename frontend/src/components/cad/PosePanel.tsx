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
      className={`pointer-events-auto absolute bottom-4 left-4 z-20 max-h-[46%] w-[264px] overflow-y-auto glass-pill rounded-[16px] p-4 ${
        disabled ? 'pointer-events-none opacity-60' : ''
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase leading-none tracking-[0.08em] text-white/60">
          Joints
        </span>
        <button
          type="button"
          onClick={onReset}
          className="flex h-7 items-center rounded-full px-2.5 text-[12px] font-medium text-white/60 transition-colors duration-150 hover:bg-[#FA586A]/[0.12] hover:text-[#FA586A]"
        >
          Reset
        </button>
      </div>

      {states.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {states.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                onActiveMotion(null);
                onChange(poseValues(kin, name));
              }}
              className="h-7 rounded-full bg-white/[0.06] px-3 text-[12px] font-medium text-white/60 transition-colors duration-150 hover:bg-[#FA586A]/[0.12] hover:text-[#FA586A]"
            >
              {name}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {controls.map((c) => {
          const value = values[c.pair]?.[c.index] ?? asValues(kin.asBuilt?.[c.pair] ?? 0)[c.index] ?? 0;
          const step = c.unit === 'deg' ? 0.25 : 0.05;
          const span = Math.max(1e-6, c.max - c.min);
          const pct = Math.max(0, Math.min(100, ((Number(value) - c.min) / span) * 100));
          return (
            <div key={c.id} className="group">
              <div className="mb-1.5 flex items-center justify-between text-[12px]">
                <span className="text-white/60 transition-colors duration-150 group-hover:text-white">
                  {c.label}
                </span>
                <span className="font-mono text-[12px] tabular-nums text-white/40 transition-colors duration-150 group-hover:text-white/60">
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
                  background: `linear-gradient(to right, #FA586A 0%, #FA586A ${pct}%, rgba(255,255,255,0.12) ${pct}%, rgba(255,255,255,0.12) 100%)`,
                }}
                className="w-full cursor-pointer touch-none"
              />
            </div>
          );
        })}
      </div>

      {motions.length > 0 && (
        <div className="mt-3.5 border-t border-white/10 pt-3">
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
                  className={`h-7 rounded-full px-3 text-[12px] font-medium transition-colors duration-150 ${
                    selected
                      ? 'bg-[#FA586A] text-white'
                      : 'bg-white/[0.06] text-white/60 hover:bg-[#FA586A]/[0.12] hover:text-[#FA586A]'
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
        <div className="mt-2.5 text-[11px] leading-snug text-[#E6C15A]/90">
          {kin.warnings[0]}
        </div>
      )}
    </div>
  );
}
