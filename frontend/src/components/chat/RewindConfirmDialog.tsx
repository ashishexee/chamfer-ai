import { AlertTriangle, History, Loader2, X } from "lucide-react";
import type { Message, ModelIteration } from "@/types";

interface RewindConfirmDialogProps {
  target: ModelIteration | null;
  iterations: ModelIteration[];
  messages: Message[];
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Destructive confirmation for "go back". States the exact blast radius before
 * anything is deleted: newer versions and later chat messages.
 */
export function RewindConfirmDialog({
  target,
  iterations,
  messages,
  busy,
  error,
  onCancel,
  onConfirm,
}: RewindConfirmDialogProps) {
  if (!target) return null;

  const newerVersions = iterations.filter((it) => it.version > target.version).length;

  // Count everything after the target turn, including clarification/error
  // entries that never received a messageOrder.
  const targetIndex = messages.findIndex(
    (m) => m.role === "assistant" && m.messageOrder === target.messageOrder,
  );
  const laterMessages =
    targetIndex >= 0
      ? messages.length - targetIndex - 1
      : messages.filter(
          (m) => typeof m.messageOrder === "number" && m.messageOrder > target.messageOrder,
        ).length;

  return (
    <div
      className="animate-modal-fade fixed inset-0 z-50 flex items-center justify-center bg-[#00000073] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewind-title"
    >
      <div className="animate-modal-zoom relative w-[min(420px,calc(100vw-32px))] overflow-hidden rounded-[14px] bg-page p-5 shadow-[0_12px_40px_var(--dialogShadowColor)]">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-white/60 transition-colors duration-150 hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
          aria-label="Cancel"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center px-6 pb-4 pt-6 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#FF453A]/[0.12] text-[#FF453A]">
            <History className="h-5 w-5" />
          </div>
          <h2
            id="rewind-title"
            className="type-title-2-emphasized text-white"
          >
            Go back to version {target.version}?
          </h2>
          <p className="mt-1 type-body text-white/60">
            This rewrites the chat history and cannot be undone.
          </p>
        </div>

        <div className="space-y-3 px-5 pb-5 text-[13px] leading-[19px] text-white/60">
          <p className="text-center">
            The model, code, parameters and files from{" "}
            <span className="font-mono text-[12px] text-white">v{target.version}</span> will be
            restored as the working state.
          </p>
          <ul className="divide-y divide-white/10 overflow-hidden rounded-[12px] bg-white/[0.05] px-3.5 type-body">
            <li className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-white/60">Newer versions deleted</span>
              <span className="font-mono tabular-nums text-[#FF453A]">{newerVersions}</span>
            </li>
            <li className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-white/60">Later messages removed</span>
              <span className="font-mono tabular-nums text-[#FF453A]">{laterMessages}</span>
            </li>
          </ul>
          <p className="text-center text-[12px] leading-[17px] text-white/40">
            Stored artifacts stay in their bucket, but their pointers are removed from this chat.
          </p>
          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-[#FF453A]/10 px-3 py-2.5 text-[12px] leading-[17px] text-[#FF453A] ring-1 ring-[#FF453A]/20">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="mt-1 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-[14px] bg-white/[0.05] px-3.5 py-1.5 type-callout-emphasized text-white transition-colors duration-150 hover:bg-white/[0.10] disabled:cursor-not-allowed disabled:opacity-45"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-[14px] bg-key px-3.5 py-1.5 type-callout-emphasized text-white transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <History className="h-3.5 w-3.5" />}
            {busy ? "Rewinding…" : `Go back to v${target.version}`}
          </button>
        </div>
      </div>
    </div>
  );
}
