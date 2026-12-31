import { useEffect, useRef, useState, type ReactNode } from 'react';

interface GlideMenuProps {
  className?: string;
  /** Classes for the gliding highlight pill (color/radius); position is computed. */
  highlightClassName?: string;
  /** Selector identifying the glidable rows inside this container. */
  rowSelector?: string;
  /** Optional key of the selected row — rendered as a persistent pill that
   *  glides between rows on a soft spring, like BitChord's sidebar selection. */
  activeKey?: string | number | null;
  activeClassName?: string;
  children: ReactNode;
}

/**
 * A single highlight that glides between rows on hover, plus an optional
 * persistent selection pill that springs from the old row to the new one.
 * Rows must be marked with `rowSelector` (and `data-row-key` for selection)
 * and be `relative z-10`.
 */
export function GlideMenu({
  className = '',
  highlightClassName = 'rounded-lg bg-white/[0.05]',
  rowSelector = '[data-row]',
  activeKey = null,
  activeClassName = 'rounded-lg bg-white/[0.08]',
  children,
}: GlideMenuProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  const [activeBox, setActiveBox] = useState<{ top: number; height: number } | null>(null);
  const [engaged, setEngaged] = useState(false);

  const handleOver = (event: React.PointerEvent) => {
    const container = containerRef.current;
    if (!container) return;
    const row = (event.target as Element).closest(rowSelector) as HTMLElement | null;
    if (row && container.contains(row)) {
      setBox({ top: row.offsetTop, height: row.offsetHeight });
      setEngaged(true);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let row: HTMLElement | null = null;
    if (activeKey != null) {
      const selector = `[data-row-key="${String(activeKey).replace(/"/g, '\\"')}"]`;
      row = container.querySelector(selector) as HTMLElement | null;
    }
    const next = row ? { top: row.offsetTop, height: row.offsetHeight } : null;
    setActiveBox((prev) => {
      if (!next && !prev) return prev;
      if (next && prev && next.top === prev.top && next.height === prev.height) return prev;
      return next;
    });
  }, [activeKey, children]);

  return (
    <div
      ref={containerRef}
      className={`relative ${className}`}
      onPointerOver={handleOver}
      onPointerLeave={() => setEngaged(false)}
    >
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-x-1 z-0 ${activeClassName}`}
        style={{
          top: activeBox?.top ?? 0,
          height: activeBox?.height ?? 0,
          opacity: activeBox ? 1 : 0,
          transition:
            'top 0.5s var(--spring-soft), height 0.5s var(--spring-soft), opacity 180ms ease',
        }}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-x-1 z-0 ${highlightClassName}`}
        style={{
          top: box?.top ?? 0,
          height: box?.height ?? 0,
          opacity: box && engaged ? 1 : 0,
          transition:
            'top 260ms cubic-bezier(0.32,0.72,0,1), height 260ms cubic-bezier(0.32,0.72,0,1), opacity 150ms ease',
        }}
      />
      {children}
    </div>
  );
}
