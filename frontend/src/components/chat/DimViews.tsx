import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X, Download, AlertCircle } from 'lucide-react';

interface DimViewsProps {
  dimViews: Record<string, string>;
}

const VIEW_ORDER = ['top', 'front', 'side'];
const VIEW_LABELS: Record<string, string> = {
  top: 'Top',
  front: 'Front',
  side: 'Side',
};

export function DimViews({ dimViews }: DimViewsProps) {
  const [selected, setSelected] = useState<string | null>(null);

  const entries = VIEW_ORDER
    .filter(v => dimViews[v])
    .map(v => [v, dimViews[v]] as [string, string]);

  const hasError = dimViews.error || dimViews.Error;
  const dataUrl = (b64: string) => `data:image/png;base64,${b64}`;

  // Escape closes the lightbox from anywhere.
  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  if (entries.length === 0 && !hasError) return null;

  return (
    <>
      <div className="mt-3 overflow-hidden rounded-[14px] border border-white/10 bg-white/[0.05]">
        <div className="border-b border-white/10 px-4 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-white/60">
              Dimensional Views
            </span>
            <span className="text-[11px] tabular-nums text-white/40">{entries.length} views</span>
          </div>
        </div>

        {hasError && (
          <div className="flex items-center gap-1.5 px-4 py-2 text-[11px] text-[#FF453A]">
            <AlertCircle className="h-3 w-3 shrink-0" />
            {dimViews.error || dimViews.Error}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 p-2.5">
          {entries.map(([view, b64]) => (
            <button
              key={view}
              type="button"
              onClick={() => setSelected(view)}
              className="group relative overflow-hidden rounded-xl border border-white/10 bg-white/[0.05] transition-colors duration-150 hover:border-white/25"
              aria-label={`Open ${VIEW_LABELS[view] || view} view`}
            >
              <img
                src={dataUrl(b64)}
                alt={`${VIEW_LABELS[view] || view} view`}
                className="h-24 w-full object-contain"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors duration-150 group-hover:bg-black/25">
                <Maximize2 className="h-3.5 w-3.5 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
              </div>
              <div className="border-t border-white/10 bg-white/[0.05] py-1 text-center text-[10px] font-medium uppercase tracking-[0.08em] text-white/60">
                {VIEW_LABELS[view] || view}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Lightbox — portaled to body so it covers the whole window, not the
          transformed/animated chat bubble that owns this component. */}
      {selected && dimViews[selected] && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={`${VIEW_LABELS[selected] || selected} view`}
          onClick={() => setSelected(null)}
        >
          <div
            className="relative max-h-[88vh] w-full max-w-4xl overflow-hidden rounded-[14px] bg-page shadow-[0_12px_40px_var(--dialogShadowColor)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
              <span className="font-display text-[17px] font-semibold text-white">
                {VIEW_LABELS[selected] || selected} View
              </span>
              <div className="flex items-center gap-1">
                <a
                  href={dataUrl(dimViews[selected])}
                  download={`dim_${selected}.png`}
                  aria-label={`Download ${VIEW_LABELS[selected] || selected} view`}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors duration-150 hover:bg-white/[0.08] hover:text-white"
                >
                  <Download className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors duration-150 hover:bg-white/[0.08] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex max-h-[78vh] items-center justify-center p-5">
              <img
                src={dataUrl(dimViews[selected])}
                alt={`${VIEW_LABELS[selected] || selected} view`}
                className="max-h-[74vh] max-w-full rounded-xl object-contain"
              />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
