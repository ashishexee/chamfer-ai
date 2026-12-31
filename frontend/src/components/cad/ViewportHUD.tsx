import { Maximize2, RotateCcw, Eye, EyeOff, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ViewPresetId } from '@/lib/constants';

interface ViewportHUDProps {
  activeView: ViewPresetId;
  onSelectView: (id: ViewPresetId) => void;
  onFit: () => void;
  onReset: () => void;
  axesVisible: boolean;
  onToggleAxes: () => void;
  hasModel: boolean;
  canPeekInside?: boolean;
  insideActive?: boolean;
  onToggleInside?: () => void;
}

export function ViewportHUD({
  activeView,
  onSelectView,
  onFit,
  onReset,
  axesVisible,
  onToggleAxes,
  hasModel,
  canPeekInside = false,
  insideActive = false,
  onToggleInside,
}: ViewportHUDProps) {
  const faceHover =
    'transition-colors duration-150 group-hover/face:fill-white/[0.15] group-hover/face:stroke-white/30';
  const facePathClass = (active: boolean) =>
    cn('transition-colors duration-150', !active && faceHover);
  const faceTextClass = (active: boolean) =>
    cn(
      'pointer-events-none select-none text-[7.5px] font-semibold tracking-[0.04em] transition-colors duration-150',
      active ? 'fill-white' : 'fill-[#98989D] group-hover/face:fill-white',
    );
  const viewButtonClass = (active: boolean) =>
    cn(
      'h-6 rounded-lg text-center text-[10px] font-medium leading-none transition-colors duration-150',
      active
        ? 'bg-key text-white'
        : 'bg-white/[0.05] text-white/60 hover:bg-white/[0.08] hover:text-white',
    );

  return (
    <>
      {/* ─── Top-right: ViewCube + XYZ legend ─── */}
      <div className="pointer-events-none absolute right-4 top-4 flex flex-col items-end gap-2">
        {canPeekInside && onToggleInside && (
          <button
            type="button"
            onClick={onToggleInside}
            aria-pressed={insideActive}
            title={insideActive ? 'Hide outer shell' : 'Show parts inside the housing'}
            className={cn(
              'glass-pill pointer-events-auto flex h-9 w-[112px] items-center justify-center gap-2 rounded-full text-[12px] font-medium transition-[color,background-color] duration-150',
              insideActive
                ? 'bg-key/15 text-key ring-1 ring-key/30'
                : 'text-white/70 hover:text-white',
            )}
          >
            <Layers className="h-4 w-4" />
            {insideActive ? 'Inside on' : 'Inside'}
          </button>
        )}
        <div className="glass-hud pointer-events-auto flex w-[112px] select-none flex-col items-center gap-2 rounded-[14px] p-2">
          {/* SVG 3D Isometric View Cube */}
          <svg viewBox="0 0 96 88" width="96" height="88" className="block select-none">
            {/* TOP face */}
            <g onClick={() => onSelectView('top')} className="cursor-pointer group/face">
              <path
                d="M 48,14 L 78,29 L 48,44 L 18,29 Z"
                fill={activeView === 'top' ? 'var(--keyColor)' : 'rgba(255,255,255,0.04)'}
                stroke={activeView === 'top' ? 'var(--keyColor)' : 'rgba(255,255,255,0.15)'}
                strokeWidth="1.2"
                className={facePathClass(activeView === 'top')}
              />
              <text
                x="48"
                y="31"
                textAnchor="middle"
                className={faceTextClass(activeView === 'top')}
              >
                TOP
              </text>
            </g>

            {/* FRONT face */}
            <g onClick={() => onSelectView('front')} className="cursor-pointer group/face">
              <path
                d="M 18,29 L 48,44 L 48,74 L 18,59 Z"
                fill={activeView === 'front' ? 'var(--keyColor)' : 'rgba(255,255,255,0.04)'}
                stroke={activeView === 'front' ? 'var(--keyColor)' : 'rgba(255,255,255,0.15)'}
                strokeWidth="1.2"
                className={facePathClass(activeView === 'front')}
              />
              <text
                x="31"
                y="54"
                textAnchor="middle"
                className={faceTextClass(activeView === 'front')}
              >
                FRONT
              </text>
            </g>

            {/* RIGHT face */}
            <g onClick={() => onSelectView('right')} className="cursor-pointer group/face">
              <path
                d="M 48,44 L 78,29 L 78,59 L 48,74 Z"
                fill={activeView === 'right' ? 'var(--keyColor)' : 'rgba(255,255,255,0.04)'}
                stroke={activeView === 'right' ? 'var(--keyColor)' : 'rgba(255,255,255,0.15)'}
                strokeWidth="1.2"
                className={facePathClass(activeView === 'right')}
              />
              <text
                x="65"
                y="54"
                textAnchor="middle"
                className={faceTextClass(activeView === 'right')}
              >
                RIGHT
              </text>
            </g>
          </svg>

          {/* Grid buttons for other views */}
          <div className="flex w-full flex-col gap-1.5 border-t border-white/10 px-0.5 pb-0.5 pt-2">
            <div className="grid grid-cols-2 gap-1">
              <button
                onClick={() => onSelectView('left')}
                className={viewButtonClass(activeView === 'left')}
              >
                LEFT
              </button>
              <button
                onClick={() => onSelectView('back')}
                className={viewButtonClass(activeView === 'back')}
              >
                BACK
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                onClick={() => onSelectView('bottom')}
                className={viewButtonClass(activeView === 'bottom')}
              >
                BOTTOM
              </button>
              <button
                onClick={() => onSelectView('iso')}
                className={viewButtonClass(activeView === 'iso')}
              >
                ISO
              </button>
            </div>
          </div>
        </div>

        {/* XYZ legend */}
        <div className="glass-hud pointer-events-auto flex w-[112px] select-none flex-col items-center gap-1 rounded-[14px] px-3 py-2">
          <div className="flex w-full items-center justify-between text-[10px] font-semibold">
            <span style={{ color: '#E34D4D' }} className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-2.5 rounded-full bg-[#E34D4D]" />
              X
            </span>
            <span style={{ color: '#7AB838' }} className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-2.5 rounded-full bg-[#7AB838]" />
              Y
            </span>
            <span style={{ color: '#4D8FE3' }} className="flex items-center gap-1.5 font-bold">
              <span className="inline-block h-0.5 w-2.5 rounded-full bg-[#4D8FE3]" />
              Z
            </span>
          </div>
        </div>
      </div>

      {/* ─── Bottom-right: toolbar ─── */}
      <div className="pointer-events-none absolute bottom-4 right-4 flex flex-col gap-2">
        <ToolbarButton onClick={onFit} disabled={!hasModel} title="Fit to view">
          <Maximize2 className="h-4.5 w-4.5" />
        </ToolbarButton>
        <ToolbarButton onClick={onReset} title="Reset camera">
          <RotateCcw className="h-4.5 w-4.5" />
        </ToolbarButton>
        <ToolbarButton
          onClick={onToggleAxes}
          active={axesVisible}
          title={axesVisible ? 'Hide grid + axes' : 'Show grid + axes'}
        >
          {axesVisible ? <Eye className="h-4.5 w-4.5" /> : <EyeOff className="h-4.5 w-4.5" />}
        </ToolbarButton>
      </div>
    </>
  );
}

function ToolbarButton({
  onClick,
  disabled,
  active,
  title,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        'glass-hud pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full',
        'text-white/60 transition-colors duration-150 hover:text-key',
        active && 'bg-key/15 text-key',
        disabled && 'cursor-not-allowed opacity-40 hover:text-white/60',
      )}
    >
      {children}
    </button>
  );
}
