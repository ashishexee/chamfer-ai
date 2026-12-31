import type { PartInfo } from '@/types';
import { normalizeHex } from '@/lib/kinematics';

interface PartsPanelProps {
  parts: PartInfo[];
  appearance: Record<string, string>;
  selectedPart: string | null;
  onSelectPart: (name: string | null) => void;
  onColorChange: (name: string, hex: string) => void;
  readOnly?: boolean;
}

function fmt(n: number | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(2);
}

/** Right-panel "Parts" section: swatch/color picker, per-part volume & size, selection. */
export function PartsPanel({
  parts,
  appearance,
  selectedPart,
  onSelectPart,
  onColorChange,
  readOnly,
}: PartsPanelProps) {
  if (!parts.length) return null;
  return (
    <div className="space-y-1 px-4 pb-4 pt-2">
      {parts.map((part) => {
        const color = normalizeHex(appearance[part.name] || part.color);
        const selected = selectedPart === part.name;
        const size = part.bbox?.size;
        return (
          <div
            key={part.name}
            onClick={() => onSelectPart(selected ? null : part.name)}
            className={`flex cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-2 transition-colors duration-150 ${
              selected
                ? 'bg-key/[0.12] text-white ring-1 ring-key/30'
                : 'text-white/90 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <input
              type="color"
              value={color}
              disabled={readOnly}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onColorChange(part.name, e.target.value)}
              title={`Colour for ${part.name}`}
              className="h-6 w-6 shrink-0 cursor-pointer appearance-none rounded-full border-0 bg-transparent p-0 ring-1 ring-white/15 transition-transform duration-150 hover:scale-105 disabled:cursor-not-allowed disabled:opacity-50 [&::-moz-color-swatch]:rounded-full [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium leading-[18px]">
                {part.name}
              </div>
              <div className="mt-0.5 truncate font-mono text-[11px] leading-[15px] tabular-nums text-white/60">
                {fmt(part.volume)} mm³
                {size ? ` · ${fmt(size[0])}×${fmt(size[1])}×${fmt(size[2])} mm` : ''}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
