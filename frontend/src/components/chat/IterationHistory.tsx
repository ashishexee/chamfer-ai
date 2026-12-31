import { useState } from "react";
import { AlertTriangle, History, Loader2 } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import type {
  ArtifactReceipts,
  Message,
  ModelIteration,
  ModelSource,
  RootHashData,
  StorageBackend,
  TxSeqData,
} from "@/types";
import { RootHashes, type UploadProgress } from "@/components/chat/RootHashes";
import { cn } from "@/lib/utils";

interface IterationHistoryProps {
  message: Message;
  iterations: ModelIteration[];
  /** Newest message in the transcript — hosts the live upload progress. */
  isNewest: boolean;
  activeIterationId: string | null;
  loading: boolean;
  progress?: UploadProgress | null;
  fallbackHashes?: RootHashData | null;
  fallbackTxSeqs?: TxSeqData | null;
  fallbackArtifacts?: ArtifactReceipts | null;
  fallbackStorageBackend?: StorageBackend | null;
  authHeaders?: () => Record<string, string>;
  previewId: string | null;
  previewLoadingId: string | null;
  /** Session hydration still in flight — show an artifact skeleton. */
  sessionLoading?: boolean;
  onPreview: (iteration: ModelIteration) => void;
  onGoBack: (iteration: ModelIteration) => void;
  /** Leave the current preview and return the viewport to the working model. */
  onExitPreview?: () => void;
}

const SOURCE_META: Record<ModelSource, string> = {
  generate: "Generated",
  param_tweak: "Param tweak",
  restored: "Restored",
};

// Per-button reveal, label BEFORE the icon: the label grows left while the
// icon stays under the cursor. No shared group hover, so the neighbouring
// action never expands and steals the click.
const VERSION_ACTION_LABEL =
  "max-w-0 overflow-hidden whitespace-nowrap text-right text-[11px] font-medium opacity-0 transition-[margin,max-width,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover/version-action:mr-1.5 group-hover/version-action:max-w-[64px] group-hover/version-action:opacity-100 group-focus/version-action:mr-1.5 group-focus/version-action:max-w-[64px] group-focus/version-action:opacity-100";

/** Relative for recent versions, a short date once it is a week old. */
function versionTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const diff = Date.now() - date.getTime();
  if (diff >= 0 && diff < 7 * 24 * 60 * 60 * 1000) {
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  }

  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(
    undefined,
    sameYear
      ? { month: "short", day: "numeric" }
      : { month: "short", day: "numeric", year: "numeric" },
  );
}

function fullTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

/**
 * Inline iteration history for one assistant turn.
 *
 * A version is a quiet row: version, date, and the two actions that matter.
 * Stored artifacts live underneath; provenance and status only appear when
 * they are actionable (uploading / failed), never as decorative pills.
 */
export function IterationHistory({
  message,
  iterations,
  isNewest,
  activeIterationId,
  loading,
  progress,
  fallbackHashes,
  fallbackTxSeqs,
  fallbackArtifacts,
  fallbackStorageBackend,
  authHeaders,
  previewId,
  previewLoadingId,
  sessionLoading,
  onPreview,
  onGoBack,
  onExitPreview,
}: IterationHistoryProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();

  // No stored version yet (upload still running, or legacy message).
  if (iterations.length === 0) {
    if (sessionLoading && isNewest) {
      return (
        <div className="mr-auto w-full max-w-[92%]">
          <RootHashes hashes={null} loading className="mt-0" />
        </div>
      );
    }
    const hashes = fallbackHashes ?? message.rootHashes ?? null;
    const artifacts = fallbackArtifacts ?? message.artifacts ?? null;
    const backend = fallbackStorageBackend ?? message.storageBackend ?? null;
    const hasLiveData = loading || !!progress || (isNewest && (!!hashes || !!artifacts));
    if (!hasLiveData && !hashes && !artifacts) return null;

    return (
      <div className="mr-auto w-full max-w-[92%]">
        <RootHashes
          hashes={hashes}
          txSeqs={fallbackTxSeqs}
          artifacts={artifacts}
          storageBackend={backend}
          modelId={activeIterationId ?? undefined}
          authHeaders={authHeaders}
          loading={loading}
          progress={progress}
          className="mt-0"
        />
      </div>
    );
  }

  const selected =
    iterations.find((it) => it.id === selectedId) ??
    iterations.find((it) => it.id === activeIterationId) ??
    iterations[0];

  const isUploading = selected.id === activeIterationId && loading;
  const hasProgress =
    isUploading && !!progress && Object.keys(progress).length > 0;

  const storedArtifacts =
    selected.uploadStatus === "complete" ? selected.artifacts : null;
  const artifactCount =
    Object.values(storedArtifacts || {}).filter(Boolean).length +
    Object.values(selected.rootHashes || {}).filter(Boolean).length;
  const showArtifacts = artifactCount > 0 || hasProgress;

  // A pending row that is not actively uploading is a dead upload: say so
  // plainly instead of leaving the user guessing why the actions are disabled.
  const storageMessage =
    selected.uploadStatus === "failed"
      ? "Artifact storage failed"
      : selected.uploadStatus === "pending" && !isUploading && artifactCount === 0
        ? "Artifacts weren't stored"
        : null;

  const handleRailKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const idx = iterations.findIndex((it) => it.id === selected.id);
    if (idx < 0) return;
    const next =
      e.key === "ArrowDown"
        ? Math.min(iterations.length - 1, idx + 1)
        : Math.max(0, idx - 1);
    if (next !== idx) setSelectedId(iterations[next].id);
  };

  return (
    <div className="mr-auto w-full max-w-[92%]">
      <div className="relative overflow-hidden rounded-[14px] border border-white/10 bg-white/[0.05]">
        {/* Version rail — one row per stored version. */}
        <div
          role="listbox"
          aria-label="Stored versions"
          onKeyDown={handleRailKeyDown}
          className="max-h-[220px] divide-y divide-white/10 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {iterations.map((it, i) => {
            const isSelectedRow = it.id === selected.id;
            const isActiveRow = it.id === activeIterationId;
            const rowRestorable = it.uploadStatus === "complete";
            // Legacy versions have no message anchor; refusing beats guessing an index.
            const rowAnchored = !!it.messageId;
            const rowCanGoBack = rowRestorable && rowAnchored && !isActiveRow;
            const rowPreviewing = previewId === it.id;
            const rowPreviewLoading = previewLoadingId === it.id;
            const rowUploading = isActiveRow && loading;
            const failed = it.uploadStatus === "failed";
            // The peach node follows the model actually rendered in the
            // viewport: the previewed version, else the working model.
            const rowHighlighted = rowPreviewing || (isActiveRow && !previewId);

            // Selecting a row IS the preview. Clicking the current version
            // drops back to the working model; clicking another stored version
            // switches the preview to it.
            const selectRow = () => {
              setSelectedId(it.id);
              // Clicking the working model — or the row already previewing —
              // leaves the preview; any other stored version becomes it.
              if (it.id === activeIterationId || it.id === previewId) {
                onExitPreview?.();
              } else if (it.uploadStatus === "complete") {
                onPreview(it);
              }
            };

            return (
              <motion.div
                key={it.id}
                role="option"
                aria-selected={isSelectedRow}
                aria-current={isActiveRow ? "true" : undefined}
                tabIndex={0}
                onClick={selectRow}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectRow();
                  }
                }}
                title={`v${it.version} · ${SOURCE_META[it.source] ?? it.source} · ${fullTime(it.createdAt)}`}
                initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.18,
                  delay: reduceMotion ? 0 : i * 0.018,
                  ease: "easeOut",
                }}
                className={cn(
                  "group/row relative flex min-h-11 w-full cursor-pointer items-center gap-2.5 pl-3 pr-2 text-left outline-none transition-colors duration-150 ease-out focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white/40",
                  rowHighlighted
                    ? "bg-[#FA586A]/15"
                    : isSelectedRow
                      ? "bg-[#FA586A]/10"
                      : "hover:bg-white/[0.06]",
                )}
              >
                  <span
                    aria-hidden
                    className="relative flex w-4 shrink-0 items-center justify-center self-stretch"
                  >
                    <span className="absolute inset-y-0 w-px bg-white/[0.08]" />
                    <span
                      className={cn(
                        "relative rounded-full transition-all duration-150",
                        rowHighlighted
                          ? "h-2 w-2 bg-[#FA586A] ring-[3px] ring-[#FA586A]/20"
                          : "h-1.5 w-1.5 border border-white/25 bg-white/[0.05]",
                      )}
                    />
                  </span>

                  <span
                    className={cn(
                      "w-7 shrink-0 font-mono text-[12px] font-medium tabular-nums",
                      rowHighlighted ? "text-[#FA586A]" : "text-white/40",
                    )}
                  >
                    v{it.version}
                  </span>

                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate text-[13px] text-white/60",
                      rowHighlighted && "text-white",
                      failed && "text-[#FF453A]",
                    )}
                  >
                    {SOURCE_META[it.source] ?? "Generated"}
                  </span>

                  {rowUploading ? (
                    <span className="flex shrink-0 items-center gap-1 text-[11px] text-white">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Storing…
                    </span>
                  ) : rowPreviewLoading ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-white/40" />
                  ) : (
                    <span
                      className={`shrink-0 text-[11px] tabular-nums ${rowPreviewing ? "text-[#FA586A]" : "text-white/40"}`}
                      title={fullTime(it.createdAt)}
                    >
                      {rowPreviewing ? "previewing" : versionTime(it.createdAt)}
                    </span>
                  )}

                  <span className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onGoBack(it);
                      }}
                      disabled={!rowCanGoBack}
                      aria-label={isActiveRow ? "This version is active" : "Rollback to this version"}
                      title={
                        rowCanGoBack
                          ? undefined
                          : isActiveRow
                            ? "This version is already active"
                            : !rowRestorable
                              ? "No stored artifacts"
                              : !rowAnchored
                                ? "Legacy version — cannot be rewound safely"
                                : undefined
                      }
                      className="group/version-action flex h-7 items-center rounded-full px-1.5 text-white/60 transition-colors duration-150 hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <span className={VERSION_ACTION_LABEL}>Rollback</span>
                      <History className="h-3.5 w-3.5" />
                    </button>
                  </span>
              </motion.div>
            );
          })}
        </div>

        {storageMessage && (
          <div
            className={cn(
              "flex items-center gap-1.5 border-t border-white/10 px-3.5 py-2 text-[11px]",
              selected.uploadStatus === "failed" ? "text-[#FF453A]" : "text-white/60",
            )}
            title={selected.uploadError || undefined}
          >
            <AlertTriangle className="h-3 w-3 shrink-0" />
            <span className="min-w-0 truncate">{storageMessage}</span>
          </div>
        )}

        {showArtifacts && (
          <div className="border-t border-white/10">
            <RootHashes
              hashes={selected.rootHashes}
              txSeqs={selected.txSeqs ?? undefined}
              artifacts={storedArtifacts}
              storageBackend={
                selected.uploadStatus === "complete" ? selected.storageBackend ?? null : null
              }
              modelId={selected.id}
              authHeaders={authHeaders}
              loading={isUploading}
              progress={isUploading ? progress : undefined}
              className="mt-0 rounded-none border-0 bg-transparent"
            />
          </div>
        )}
      </div>
    </div>
  );
}
