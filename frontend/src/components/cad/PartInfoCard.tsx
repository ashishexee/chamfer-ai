import { X } from 'lucide-react';
import type { PartInfo } from '@/types';
import { normalizeHex } from '@/lib/kinematics';

interface PartInfoCardProps {
  part: PartInfo;
  overrideColor?: string;
  onColorChange: (hex: string) => void;
  onClose: () => void;
}

function fmt(n: number | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return Math.abs(n) >= 100 ? n.toFixed(1) : n.toFixed(2);
}

/** Floating card shown in the viewport when a part is clicked. */
export function PartInfoCard({ part, overrideColor, onColorChange, onClose }: PartInfoCardProps) {
  const color = normalizeHex(overrideColor || part.color);
  const size = part.bbox?.size;
  return (
    <div className="pointer-events-auto absolute top-4 left-4 z-20 w-[228px] rounded-xl border border-white/[0.07] bg-[#171717]/85 p-3 shadow-xl backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="truncate text-[12px] font-medium text-adam-text-primary">
          {part.name}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-0.5 text-adam-text-tertiary transition-colors hover:bg-white/[0.06] hover:text-white"
          title="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="space-y-1.5 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-adam-text-tertiary">Color</span>
          <div className="flex items-center gap-1.5">
            {overrideColor && (
              <button
                type="button"
                onClick={() => onColorChange(part.color)}
                className="text-[10px] text-adam-text-tertiary underline-offset-2 hover:underline"
              >
                reset
              </button>
            )}
            <input
              type="color"
              value={color}
              onChange={(e) => onColorChange(e.target.value)}
              className="h-5 w-7 cursor-pointer rounded border border-white/15 bg-transparent p-0"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-adam-text-tertiary">Volume</span>
          <span className="font-mono tabular-nums text-adam-text-secondary">
            {fmt(part.volume)} mm³
          </span>
        </div>
        {size && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-adam-text-tertiary">Size</span>
            <span className="font-mono tabular-nums text-adam-text-secondary">
              {fmt(size[0])} × {fmt(size[1])} × {fmt(size[2])} mm
            </span>
          </div>
        )}
        {part.solids != null && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-adam-text-tertiary">Solids</span>
            <span className="font-mono tabular-nums text-adam-text-secondary">
              {part.solids}
              {part.valid === false ? ' · invalid' : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
