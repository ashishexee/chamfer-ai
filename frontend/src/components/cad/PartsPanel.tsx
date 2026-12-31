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
    <div className="space-y-1.5 px-4 pb-4">
      {parts.map((part) => {
        const color = normalizeHex(appearance[part.name] || part.color);
        const selected = selectedPart === part.name;
        const size = part.bbox?.size;
        return (
          <div
            key={part.name}
            onClick={() => onSelectPart(selected ? null : part.name)}
            className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 transition-colors ${
              selected
                ? 'border-adam-accent/35 bg-adam-accent/[0.08]'
                : 'border-white/[0.05] bg-white/[0.02] hover:border-white/[0.12]'
            }`}
          >
            <input
              type="color"
              value={color}
              disabled={readOnly}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => onColorChange(part.name, e.target.value)}
              title={`Colour for ${part.name}`}
              className="h-5 w-5 shrink-0 cursor-pointer rounded border border-white/15 bg-transparent p-0"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12px] font-medium text-adam-text-primary">
                {part.name}
              </div>
              <div className="mt-0.5 font-mono text-[10px] tabular-nums text-adam-text-tertiary">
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
