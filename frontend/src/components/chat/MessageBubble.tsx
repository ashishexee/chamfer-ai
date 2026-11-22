import { useState } from 'react';
import {
  Copy,
  Check,
  Eye,
  AlertTriangle,
  Pencil,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Brain,
} from 'lucide-react';
import { motion } from 'framer-motion';
import type { GenerationStats, Message } from '@/types';
import { getProviderDisplayName } from '@/lib/constants';
import { ClarificationAnswers } from './ClarificationAnswers';
import { WorkflowTimeline } from './WorkflowTimeline';
import { DimViews } from './DimViews';
import { CollapsibleText, isLongMessage } from './CollapsibleText';
import { REASONING_LABELS } from './ReasoningSelector';
import { cn } from '@/lib/utils';

interface MessageBubbleProps {
  message: Message;
  index: number;
  onEdit: (index: number) => void;
  onRetry: (index: number) => void;
}

function formatTime(ts?: number) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDuration(ms?: number): string | null {
  if (ms === undefined || !Number.isFinite(ms)) return null;
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}

function tokenCount(value: number, estimated?: boolean): string {
  return `${estimated ? '~' : ''}${value.toLocaleString()}`;
}

/** Old 0G messages predate `stats`; derive a neutral card from what they stored. */
function legacyStats(message: Message): GenerationStats {
  const zeroG = message.zeroG!;
  const prompt = zeroG.tokens.prompt;
  const completion = zeroG.tokens.completion;
  const reasoning =
    zeroG.tokens.reasoning || Math.ceil((message.reasoning?.length ?? 0) / 4);
  const estimated = zeroG.tokens.total === 0;
  const total =
    zeroG.tokens.total ||
    prompt + completion ||
    Math.ceil(((message.content?.length ?? 0) + (message.reasoning?.length ?? 0)) / 4);

  return {
    model: zeroG.model,
    promptTokens: prompt,
    completionTokens: completion,
    reasoningTokens: reasoning,
    totalTokens: total,
    estimated,
  };
}

function StatRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2 transition-all hover:bg-white/[0.01]">
      <span className="w-20 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-adam-text-tertiary">
        {label}
      </span>
      <span className="truncate text-right text-[10.5px] text-adam-text-secondary/90">
        {value}
      </span>
    </div>
  );
}

function GenerationStatsPanel({ stats }: { stats: GenerationStats }) {
  const [copied, setCopied] = useState(false);
  const duration = formatDuration(stats.durationMs);
  const reasoningDuration = formatDuration(stats.reasoningMs);

  const handleCopy = () => {
    const text = [
      `Model: ${stats.model}`,
      `Total tokens: ${tokenCount(stats.totalTokens, stats.estimated)}`,
      `Prompt: ${tokenCount(stats.promptTokens, stats.estimated)} tokens`,
      `Completion: ${tokenCount(stats.completionTokens, stats.estimated)} tokens`,
      `Reasoning: ${tokenCount(stats.reasoningTokens, stats.estimated)} tokens`,
      duration
        ? `Time: ${duration}${reasoningDuration ? ` (reasoning ${reasoningDuration})` : ''}`
        : '',
      stats.estimated
        ? 'Token counts are estimated from text length; the provider did not report usage.'
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.1 }}
      className="mt-3 overflow-hidden rounded-xl border border-white/[0.05] bg-white/[0.015] shadow-lg backdrop-blur-md"
    >
      <div className="grid grid-cols-2 divide-x divide-white/[0.04]">
        <div className="px-3.5 py-3 text-center">
          <div className="font-mono text-[18px] font-bold leading-none text-white">
            {tokenCount(stats.totalTokens, stats.estimated)}
          </div>
          <div className="mt-1.5 text-[9px] uppercase tracking-wider text-adam-text-tertiary">
            Total Tokens
          </div>
        </div>
        <div className="px-3.5 py-3 text-center">
          <div className="font-mono text-[18px] font-bold leading-none text-white">
            {tokenCount(stats.reasoningTokens, stats.estimated)}
          </div>
          <div className="mt-1.5 text-[9px] uppercase tracking-wider text-adam-text-tertiary">
            Reasoning
          </div>
        </div>
      </div>

      <div className="divide-y divide-white/[0.04] border-t border-white/[0.04]">
        <StatRow label="Model" value={stats.model} />
        <StatRow
          label="Prompt"
          value={`${tokenCount(stats.promptTokens, stats.estimated)} tokens`}
        />
        <StatRow
          label="Completion"
          value={`${tokenCount(stats.completionTokens, stats.estimated)} tokens`}
        />
        {duration && (
          <StatRow
            label="Time"
            value={
              reasoningDuration
                ? `${duration} · reasoning ${reasoningDuration}`
                : duration
            }
          />
        )}
      </div>

      <div className="border-t border-white/[0.04] bg-white/[0.02] px-3.5 py-2">
        <button
          onClick={handleCopy}
          className="flex w-full items-center justify-center gap-1.5 rounded-md py-1 text-[10px] text-adam-text-tertiary transition-colors hover:bg-emerald-400/[0.05] hover:text-emerald-400"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-400">Copied to clipboard</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy metadata</span>
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
}


export function MessageBubble({ message, index, onEdit, onRetry }: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [promptExpanded, setPromptExpanded] = useState(false);
  const isUser = message.role === 'user';
  const isError = !!message.error;
  const isAssistant = message.role === 'assistant';
  const isBestEffort = message.bestEffort;
  // The canned "Generated with …" line is now represented by the hover footer.
  const isGeneratedSummary = isAssistant && /^\s*Generated with\b/i.test(message.content || '');
  const stats = message.stats ?? (message.zeroG ? legacyStats(message) : undefined);
  const modelId = stats?.model ?? message.provider;
  const modelName = modelId ? getProviderDisplayName(modelId) : null;
  // Legacy messages predate stored timestamps; the iteration's createdAt is
  // the same generation moment, so use it rather than leaving the footer blank.
  const iterationTimestamp = message.iterations?.[0]?.createdAt
    ? Date.parse(message.iterations[0].createdAt)
    : NaN;
  const metaTimestamp =
    message.timestamp ??
    (Number.isFinite(iterationTimestamp) ? iterationTimestamp : undefined);
  const hasSpecifications =
    (message.clarificationAnswers && message.clarificationAnswers.length > 0) ||
    (message.specifications && message.specifications.length > 0);
  // Only plain user prompts collapse; specification cards keep their layout.
  const canTogglePrompt =
    isUser && !hasSpecifications && isLongMessage(message.content);

  // A successful assistant turn is represented by its Workflow/artifacts, not
  // by a canned "Generated with <model>" sentence. Legacy rows only contain
  // that sentence, so treat them as body-less and skip the empty bubble.
  const hasVisibleAssistantText =
    !!message.content?.trim() && !isGeneratedSummary;
  const hasAssistantBody =
    hasVisibleAssistantText ||
    (message.steps?.length ?? 0) > 0 ||
    (!!message.snapshots && Object.keys(message.snapshots).length > 0) ||
    (!!message.dimViews && Object.keys(message.dimViews).length > 0) ||
    !!stats ||
    !!message.warning ||
    !!message.bestEffort ||
    !!message.error ||
    !!message.visionVerified;

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Specifications must not be rendered inside the "You" bubble. When the
  // user answers clarification questions the stored message has role=user
  // with clarificationAnswers/specifications — render those as a standalone
  // card separate from the You avatar card so the chat reads as:
  //   [You: original prompt] → [Specifications card] → [Assistant result]
  if (isUser && hasSpecifications) {
    const specifications = message.clarificationAnswers || message.specifications || [];
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.25, 1, 0.5, 1] }}
        className="mx-auto w-full max-w-[86%] space-y-1.5"
      >
        {message.images && message.images.length > 0 && (
          <div className="flex gap-2 overflow-x-auto">
            {message.images.map((img, i) => (
              <img
                key={i}
                src={img}
                alt={`Reference ${i + 1}`}
                className="h-10 w-10 rounded-lg object-cover border border-adam-neutral-700/30"
              />
            ))}
          </div>
        )}
        <ClarificationAnswers specifications={specifications} />
      </motion.div>
    );
  }

  // Generated-only legacy turns have no bubble of their own — the iteration
  // card below carries the model. Keep a hover-only edit affordance so the
  // turn remains actionable without rendering an empty box or the model label.
  if (isAssistant && !hasAssistantBody) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.25, 1, 0.5, 1] }}
        className="group/msg flex w-full justify-start"
      >
        <div className="flex h-4 w-full max-w-[92%] items-center justify-end opacity-0 transition-opacity duration-200 group-hover/msg:opacity-100">
          <button
            type="button"
            onClick={() => onEdit(index)}
            className="flex h-4 w-4 items-center justify-center rounded text-adam-text-secondary transition-colors hover:bg-white/[0.06] hover:text-white"
            title="Edit this design"
          >
            <Pencil className="h-3 w-3" />
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.25, 1, 0.5, 1] }}
      className={cn('group flex w-full', isUser ? 'justify-end' : 'justify-start')}
    >
      <div
        className={cn(
          'group/msg relative flex min-w-0 flex-col',
          isUser
            ? canTogglePrompt
              ? 'w-full max-w-[86%]'
              : 'max-w-[86%]'
            : 'w-full max-w-[92%]',
        )}
      >
        <div
          className={cn(
            'relative min-w-0 overflow-hidden rounded-2xl px-3.5 py-3 backdrop-blur-md',
            isUser
              ? 'rounded-2xl bg-[#2A2A2A] text-white transition-transform duration-200 ease-out group-hover/msg:-translate-x-1'
              : isError
                ? 'rounded-bl-md bg-red-500/[0.06] ring-1 ring-red-500/15'
                : 'rounded-bl-md bg-[#202020]/90 ring-1 ring-white/[0.055]',
          )}
        >
          {/* Content */}
          <div className={cn('min-w-0', isUser && 'space-y-2')}>
        {/* User images */}
        {isUser && message.images && message.images.length > 0 && (
          <div className="flex gap-2 mb-2 overflow-x-auto">
            {message.images.map((img, i) => (
              <img
                key={i}
                src={img}
                alt={`Reference ${i + 1}`}
                className="h-10 w-10 rounded-lg object-cover ring-1 ring-white/15"
              />
            ))}
          </div>
        )}

        {/* Assistant message body. For best-effort failures we still get a
            "Generated (best effort)..." content but the *meaningful* signal is
            the Workflow — Executing CadQuery failed — and the yellow warning
            below. Showing the canned best-effort line at the top pushes the
            real error below the fold and reads as success-with-a-note, which
            is exactly the complaint in the screenshot. Hide it when
            bestEffort is set so the Workflow sits at the top. */}
        {!(isAssistant && message.bestEffort) && !isGeneratedSummary && (
          isUser ? (
            <CollapsibleText
              text={message.content}
              className="text-sm leading-relaxed text-white/95"
              fadeClassName="from-[#2A2A2A] via-[#2A2A2A]/85 to-transparent"
              expanded={canTogglePrompt ? promptExpanded : undefined}
              onToggle={canTogglePrompt ? () => setPromptExpanded((v) => !v) : undefined}
            />
          ) : (
            <div className={cn(
              'text-sm leading-relaxed',
              isError ? 'text-red-400/90' : 'text-adam-text-primary/95'
            )}>
              {message.content}
            </div>
          )
        )}

        {/* Workflow Timeline */}
        {message.steps && message.steps.length > 0 && (
          <div className={cn(message.bestEffort ? '' : 'mt-2.5')}>
            <WorkflowTimeline steps={message.steps} reasoning={message.reasoning} />
          </div>
        )}

        {/* Inline snapshots */}
        {message.snapshots && Object.keys(message.snapshots).length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {Object.entries(message.snapshots)
              .filter(([_, svg]) => svg && !svg.includes('error'))
              .map(([view, svg]) => (
                <div key={view} className="rounded-lg overflow-hidden border border-adam-neutral-700/30 bg-adam-bg-dark/40 hover:border-adam-neutral-600/40 transition-colors">
                  <div className="h-20 flex items-center justify-center" dangerouslySetInnerHTML={{ __html: svg }} />
                  <div className="text-center text-[8px] text-adam-text-tertiary/80 py-0.5 uppercase tracking-wider bg-adam-bg-dark/60">
                    {view}
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Dim Views */}
        {message.dimViews && Object.keys(message.dimViews).length > 0 && (
          <DimViews dimViews={message.dimViews} />
        )}

        {/* Badges */}
        <div className="flex flex-wrap gap-2 mt-2.5">
          {message.visionVerified && (
            <span className="inline-flex items-center gap-1.5 text-[10px] text-emerald-400 bg-emerald-400/[0.08] rounded-full px-2.5 py-1 ring-1 ring-emerald-400/15">
              <Eye className="h-3 w-3" /> Vision-verified
            </span>
          )}
          {message.bestEffort && (
            <span className="inline-flex items-center gap-1.5 text-[10px] text-yellow-400 bg-yellow-400/[0.08] rounded-full px-2.5 py-1 ring-1 ring-yellow-400/15">
              Best effort
            </span>
          )}
        </div>

        {/* Provider-neutral generation usage */}
        {stats && <GenerationStatsPanel stats={stats} />}

        {/* Best-effort failure detail — placed *after* the Workflow so the
            timeline (including the red Executing CadQuery / API_ERROR line)
            is the first thing the user sees. Previously the message.content
            banner sat above the Workflow which buried the real error. */}
        {isAssistant && message.bestEffort && message.content && (
          <div className="mt-2.5 flex items-start gap-2 text-[11px] leading-relaxed text-adam-text-secondary bg-white/[0.025] rounded-lg px-3 py-2 ring-1 ring-white/[0.06]">
            <AlertTriangle className="h-3.5 w-3.5 mt-px shrink-0 text-adam-text-tertiary" />
            <span>{message.content}</span>
          </div>
        )}

        {/* Warning — hidden on bestEffort because that muted banner is
            redundant once we render the bestEffort detail above. */}
        {message.warning && !message.bestEffort && (
          <div className="mt-2.5 flex items-start gap-2 text-[11px] text-yellow-400/90 bg-yellow-500/[0.05] rounded-lg px-3 py-2 ring-1 ring-yellow-500/10">
            <AlertTriangle className="h-3.5 w-3.5 mt-px shrink-0" />
            <span className="leading-relaxed">{message.warning}</span>
          </div>
        )}

          </div>
        </div>

        {/* Floating collapse control, outside the bubble so text keeps full width. */}
        {isUser && canTogglePrompt && (
          <button
            type="button"
            onClick={() => setPromptExpanded((v) => !v)}
            aria-expanded={promptExpanded}
            aria-label={promptExpanded ? 'Collapse message' : 'Expand message'}
            title={promptExpanded ? 'Show less' : 'Show full message'}
            className="absolute -top-2 right-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-[#2A2A2A] text-white/70 ring-1 ring-white/[0.10] transition-colors hover:bg-[#353535] hover:text-white"
          >
            {promptExpanded
              ? <ChevronUp className="h-3 w-3" />
              : <ChevronDown className="h-3 w-3" />}
          </button>
        )}

        {/* Assistant metadata — appears at the end of the bubble on hover. */}
        {!isUser && (
          <div className="pointer-events-none mt-1 flex h-4 w-full items-center gap-1.5 px-3 text-[11px] leading-none text-adam-text-secondary/90 opacity-0 transition-all duration-200 group-hover/msg:pointer-events-auto group-hover/msg:opacity-100">
            {metaTimestamp && (
              <>
                <span className="shrink-0 tabular-nums">{formatTime(metaTimestamp)}</span>
                <span className="h-2.5 w-px shrink-0 bg-white/10" />
              </>
            )}
            <span className="min-w-0 truncate">
              {modelName ?? 'Chamfer AI'}
            </span>
            {(message.reasoningEffort || message.reasoning || (message.steps && message.steps.length > 0)) && (
              <>
                <span className="h-2.5 w-px shrink-0 bg-white/10" />
                <span className="inline-flex shrink-0 items-center gap-1">
                  <Brain className="h-3 w-3" />
                  {message.reasoningEffort ? REASONING_LABELS[message.reasoningEffort] : 'Thinking'}
                </span>
              </>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => onEdit(index)}
                className="flex h-4 w-4 items-center justify-center rounded text-adam-text-secondary transition-colors hover:bg-white/[0.06] hover:text-white"
                title="Edit this design"
              >
                <Pencil className="h-3 w-3" />
              </button>
              {isBestEffort && (
                <button
                  type="button"
                  onClick={() => onRetry(index)}
                  className="flex h-4 w-4 items-center justify-center rounded text-adam-text-secondary transition-colors hover:bg-white/[0.06] hover:text-white"
                  title="Retry generation"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                onClick={handleCopy}
                className="flex h-4 w-4 items-center justify-center rounded text-adam-text-secondary transition-colors hover:bg-white/[0.06] hover:text-white"
                title={copied ? 'Copied' : 'Copy message'}
              >
                {copied
                  ? <Check className="h-3 w-3" />
                  : <Copy className="h-3 w-3" />}
              </button>
            </div>
          </div>
        )}

        {/* Timestamp lives outside the bubble and slides in on hover. */}
        {isUser && message.timestamp && (
          <span className="pointer-events-none absolute bottom-2.5 right-full mr-2 translate-x-1.5 whitespace-nowrap text-[9.5px] tabular-nums text-adam-text-tertiary/70 opacity-0 transition-all duration-200 ease-out group-hover/msg:translate-x-0 group-hover/msg:opacity-100">
            {formatTime(message.timestamp)}
          </span>
        )}
      </div>
    </motion.div>
  );
}
