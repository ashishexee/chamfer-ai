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
    <div className="pointer-events-auto absolute left-4 top-4 z-20 w-[240px] glass-pill rounded-[16px] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="truncate text-[15px] font-medium leading-5 text-white">
          {part.name}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white/60 transition-colors duration-150 hover:bg-key/[0.12] hover:text-key"
          title="Close"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="space-y-2 text-[12px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] leading-[15px] text-white/60">Color</span>
          <div className="flex items-center gap-2">
            {overrideColor && (
              <button
                type="button"
                onClick={() => onColorChange(part.color)}
                className="text-[12px] text-white/60 underline-offset-2 transition-colors duration-150 hover:text-key hover:underline"
              >
                reset
              </button>
            )}
            <input
              type="color"
              value={color}
              onChange={(e) => onColorChange(e.target.value)}
              className="h-5 w-7 cursor-pointer rounded-md border border-white/15 bg-transparent p-0 ring-1 ring-key/25"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] leading-[15px] text-white/60">Volume</span>
          <span className="font-mono text-[12px] tabular-nums text-white/90">
            {fmt(part.volume)} mm³
          </span>
        </div>
        {size && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] leading-[15px] text-white/60">Size</span>
            <span className="font-mono text-[12px] tabular-nums text-white/90">
              {fmt(size[0])} × {fmt(size[1])} × {fmt(size[2])} mm
            </span>
          </div>
        )}
        {part.solids != null && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] leading-[15px] text-white/60">Solids</span>
            <span className="font-mono text-[12px] tabular-nums text-white/90">
              {part.solids}
              {part.valid === false ? ' · invalid' : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
