import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, HelpCircle, Code, Cpu, Ruler, Camera, Eye,
  PackageCheck, ShieldCheck, Check, ChevronDown, Brain, Sparkles, type LucideIcon,
} from 'lucide-react';
import type { WorkflowStep } from '@/types';
import { STEP_RANK } from '@/lib/pipelineSteps';
import { AiStatus, type AiStatusState } from '@/components/chat/AiStatus';
import { cn } from '@/lib/utils';

/** Map a pipeline stage onto one of the animated status states. */
const STATUS_FOR_STEP: Record<string, AiStatusState> = {
  clarify: 'thinking',
  analyze: 'thinking',
  enhance: 'thinking',
  generate: 'writing',
  syntax: 'analyzing',
  execute: 'analyzing',
  inspect: 'analyzing',
  snapshots: 'analyzing',
  dimviews: 'analyzing',
  repair: 'thinking',
  vision: 'researching',
  deliver: 'writing',
};

const ICONS: Record<string, LucideIcon> = {
  search: Search,
  'help-circle': HelpCircle,
  sparkles: Sparkles,
  code: Code,
  cpu: Cpu,
  ruler: Ruler,
  camera: Camera,
  eye: Eye,
  wrench: Ruler,
  'package-check': PackageCheck,
  'shield-check': ShieldCheck,
};

interface WorkflowTimelineProps {
  steps?: WorkflowStep[];
  reasoning?: string;
  provider?: string;
}

export function WorkflowTimeline({ steps, reasoning }: WorkflowTimelineProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [reasoningOpen, setReasoningOpen] = useState(false);
  const seenRef = useRef<Set<string>>(new Set());
  const reasoningScrollRef = useRef<HTMLDivElement>(null);
  const reasoningPinnedRef = useRef(true);

  const handleReasoningScroll = useCallback(() => {
    const el = reasoningScrollRef.current;
    if (!el) return;
    reasoningPinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  }, []);

  // Follow live reasoning chunks while the panel is open, unless the user has
  // scrolled up to read earlier text.
  useEffect(() => {
    if (!reasoningOpen) return;
    const el = reasoningScrollRef.current;
    if (!el || !reasoningPinnedRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [reasoning, steps, reasoningOpen]);

  // Canonical order (safety net against out-of-order SSE arrival), then reveal
  // filter: pending steps are hidden until their turn comes — and once a step
  // is revealed (running/done/error) it never disappears.
  const allSteps = steps ?? [];
  const displaySteps = [...allSteps]
    .sort((a, b) => (STEP_RANK[a.id] ?? 9999) - (STEP_RANK[b.id] ?? 9999))
    .filter(s => s.status !== 'pending');

  // Counter counts only REVEALED stages (done / revealed): it starts at 0/1,
  // grows as steps take their turn, and settles at exactly N/N — it never
  // includes stages that never ran and therefore never shrinks at the end.
  const doneCount = allSteps.filter(s => s.status === 'done').length;
  const revealedCount = allSteps.filter(s => s.status !== 'pending').length;

  if (allSteps.length === 0) return null;

  const syntheticReasoning = allSteps
    .filter(s => s.detail && s.status === 'done')
    .map(s => `${s.label}: ${s.detail}`)
    .join('\n\n');
  const hasRealReasoning = reasoning && reasoning.trim().length > 0;
  const isWorking = displaySteps.some(s => s.status === 'running');

  const runningStep = displaySteps.find(s => s.status === 'running');
  const hasError = allSteps.some(s => s.status === 'error');
  const stepTimes = allSteps
    .map(s => s.timestamp)
    .filter((t): t is number => typeof t === 'number');
  // Completed turns get a "Worked for 12s" summary from the step timestamps.
  const elapsedSeconds =
    stepTimes.length > 1
      ? Math.max(0, Math.round((Math.max(...stepTimes) - Math.min(...stepTimes)) / 1000))
      : undefined;

  const statusState: AiStatusState = runningStep
    ? (STATUS_FOR_STEP[runningStep.id] ?? 'thinking')
    : hasError
      ? 'error'
      : 'done';

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.05] bg-white/[0.02]">
      {/* Animated status row — the same component used while streaming and after a reload */}
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.04] px-3 py-2">
        {/* Stage-level summary only. The specific step, its badge and its
            detail live in the list below, so nothing is repeated. */}
        <AiStatus
          state={statusState}
          elapsed={runningStep ? undefined : elapsedSeconds}
          className="h-7 min-w-0 text-[12.5px]"
        />
        <span className="shrink-0 font-mono text-[10px] tabular-nums text-adam-text-tertiary/60">
          {doneCount}/{revealedCount}
        </span>
      </div>

      {/* Steps */}
      <div className="relative px-2.5 py-2">
        {/* Vertical guide line */}
        <div className="absolute left-[1.125rem] top-4 bottom-4 w-px bg-gradient-to-b from-adam-neutral-700/30 via-adam-neutral-700/20 to-adam-neutral-700/10" />

        <div className="space-y-0.5">
          {displaySteps.map((step) => {
            const Icon = ICONS[step.icon] || Code;
            const isDone = step.status === 'done';
            const isError = step.status === 'error';
            const isRunning = step.status === 'running';
            const isNew = !seenRef.current.has(step.id);

            if (isNew) {
              seenRef.current.add(step.id);
            }

            // Running steps auto-expand (their detail is the live action).
            // Failed steps open too, so the real parser/tool error is visible
            // without a click; done ones collapse unless toggled explicitly.
            const isExpanded = expanded[step.id] ?? (isRunning || isError);

            return (
              <motion.div
                key={step.id}
                initial={isNew ? { opacity: 0, x: -4 } : false}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.15 }}
                className="relative"
              >
                <button
                  onClick={() => setExpanded(prev => ({ ...prev, [step.id]: !prev[step.id] }))}
                  className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/[0.025] transition-colors group/step"
                >
                  {/* Icon badge — ring spinner while running, solid badge when settled */}
                  <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                    {isRunning && (
                      <svg
                        viewBox="0 0 20 20"
                        className="absolute inset-0 h-full w-full"
                        style={{ animation: 'spin 1.1s linear infinite' }}
                      >
                        <circle cx="10" cy="10" r="8.5" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="2" />
                        <circle
                          cx="10" cy="10" r="8.5" fill="none"
                          stroke="#F9B584" strokeWidth="2" strokeLinecap="round"
                          strokeDasharray="15 38.4"
                        />
                      </svg>
                    )}
                    {isDone ? (
                      <span
                        className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-emerald-400/90 text-adam-neutral-950"
                        style={{ animation: 'pop-in 300ms cubic-bezier(0.23,1,0.32,1) both' }}
                      >
                        <Check className="h-2.5 w-2.5" strokeWidth={3.5} />
                      </span>
                    ) : isError ? (
                      <span
                        className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-red-400/90 text-adam-neutral-950"
                        style={{ animation: 'pop-in 300ms cubic-bezier(0.23,1,0.32,1) both' }}
                      >
                        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
                          <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                      </span>
                    ) : (
                      <Icon className={cn('h-3 w-3', isRunning ? 'text-adam-accent' : 'text-adam-text-tertiary')} />
                    )}
                  </div>

                  {/* Label */}
                  <div className="flex-1 text-left min-w-0">
                    <span className={cn(
                      'text-[12px] transition-colors',
                      isRunning ? 'text-adam-accent font-medium' :
                      isDone ? 'text-adam-text-secondary' :
                      isError ? 'text-red-400/90' :
                      'text-adam-text-tertiary'
                    )}>
                      {step.label}
                    </span>
                  </div>

                  {/* Status indicator */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isRunning && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-adam-accent/10 text-adam-accent font-medium tabular-nums">
                        Running
                      </span>
                    )}
                    {isDone && (
                      <Check className="h-3 w-3 text-emerald-400/50" strokeWidth={2.5} />
                    )}
                    {isError && (
                      <span className="text-[9px] text-red-400/80 font-medium">Error</span>
                    )}
                    <ChevronDown className={cn(
                      'h-3 w-3 text-adam-text-tertiary/50 transition-transform duration-200',
                      isExpanded ? 'rotate-180' : ''
                    )} />
                  </div>
                </button>

                {/* Expanded detail */}
                <AnimatePresence initial={false}>
                  {isExpanded && step.detail && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pl-8 pr-2 pb-1.5 pt-0.5">
                        <div
                          className={cn(
                            'text-[11px] leading-relaxed',
                            isError
                              ? 'max-h-48 overflow-y-auto whitespace-pre-wrap break-words font-mono text-red-300/80'
                              : 'truncate text-adam-text-tertiary/80',
                          )}
                          title={isError ? undefined : step.detail}
                        >
                          {step.detail}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Reasoning section */}
      {(hasRealReasoning || syntheticReasoning) && (
        <div className="border-t border-adam-neutral-700/20 px-3 py-2">
          <button
            onClick={() => {
              setReasoningOpen(prev => {
                const next = !prev;
                if (next) reasoningPinnedRef.current = true;
                return next;
              });
            }}
            className="w-full flex items-center gap-1.5 font-title font-bold text-adam-text-secondary hover:text-adam-text-primary transition-colors uppercase tracking-wider"
          >
            <Brain className="h-3 w-3" />
            <span
              className="flex-1 text-left"
              style={isWorking ? {
                backgroundImage: 'linear-gradient(90deg, #676767 35%, #E5E5E5 50%, #676767 65%)',
                backgroundSize: '200% 100%',
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                animation: 'shimmer-text 1.4s linear infinite',
              } : undefined}
            >
              {hasRealReasoning ? 'Model reasoning' : 'Thinking summary'}
            </span>
            <ChevronDown className={cn(
              'h-3 w-3 transition-transform duration-200',
              reasoningOpen ? 'rotate-180' : ''
            )} />
          </button>
          <AnimatePresence initial={false}>
            {reasoningOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}
                className="overflow-hidden"
              >
                <div
                  ref={reasoningScrollRef}
                  onScroll={handleReasoningScroll}
                  className="mt-1.5 text-[10px] text-adam-text-secondary/80 bg-adam-bg-dark/40 rounded-lg p-2.5 max-h-48 overflow-y-auto whitespace-pre-wrap font-mono leading-relaxed ring-1 ring-adam-neutral-700/15"
                >
                  {hasRealReasoning ? reasoning : syntheticReasoning}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
