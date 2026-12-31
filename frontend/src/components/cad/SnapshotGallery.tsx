import { useState } from 'react';
import { Camera, Eye } from 'lucide-react';

interface SnapshotGalleryProps {
  snapshots: Record<string, string>;
}

export function SnapshotGallery({ snapshots }: SnapshotGalleryProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const entries = Object.entries(snapshots).filter(([_, svg]) => svg && !svg.includes('error'));

  if (entries.length === 0) return null;

  const viewLabels: Record<string, string> = {
    iso: 'Isometric',
    top: 'Top',
    front: 'Front',
    right: 'Right',
    back: 'Back',
    left: 'Left',
  };

  return (
    <div className="px-4 pb-4">
      <div className="grid grid-cols-3 gap-2">
        {entries.map(([view, svg]) => (
          <button
            key={view}
            onClick={() => setSelected(view)}
            className="group relative flex flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.05] text-left transition-colors duration-150 hover:border-[#FA586A]/40"
          >
            <div
              className="flex h-20 w-full items-center justify-center"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            <div className="w-full border-t border-white/10 px-2 py-1.5">
              <span className="block truncate text-[10px] font-medium uppercase leading-none tracking-[0.06em] text-white/60 transition-colors duration-150 group-hover:text-[#FA586A]">
                {viewLabels[view] || view}
              </span>
            </div>
          </button>
        ))}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-8 backdrop-blur-sm"
          onClick={() => setSelected(null)}
        >
          <div className="relative max-h-full max-w-4xl rounded-[14px] bg-page p-4 shadow-[0_12px_40px_var(--dialogShadowColor)]">
            <div className="mb-3 flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 font-display text-[13px] font-semibold text-white">
                <Eye className="h-4 w-4 text-[#FA586A]" /> {viewLabels[selected] || selected} View
              </span>
              <button
                onClick={() => setSelected(null)}
                className="flex h-8 items-center rounded-full px-3 text-[12px] font-medium text-white/60 transition-colors duration-150 hover:bg-white/[0.06] hover:text-white"
              >
                Close
              </button>
            </div>
            <div
              className="max-h-[70vh] overflow-auto rounded-[14px] border border-white/10 bg-page p-4"
              dangerouslySetInnerHTML={{ __html: snapshots[selected] }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
