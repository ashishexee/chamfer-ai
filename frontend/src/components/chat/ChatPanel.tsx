import { Fragment } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { AppStore } from "@/hooks/useAppStore";
import { ChatInput } from "@/components/chat/ChatInput";
import { StreamingMessage } from "@/components/chat/StreamingMessage";
import { ClarificationMessage } from "@/components/chat/ClarificationMessage";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { EditInput } from "@/components/chat/EditInput";
import { IterationHistory } from "@/components/chat/IterationHistory";
import { ChatSkeleton } from "@/components/chat/ChatSkeleton";
import type { ModelIteration } from "@/types";

interface ChatPanelProps {
  store: AppStore;
  onGenerate: () => void;
  onStop: () => void;
  onClarificationSubmit: (
    answers: string,
    answerList: { question: string; answer: string }[],
  ) => void;
  onEdit: (index: number) => void;
  onEditSubmit: (editPrompt: string) => void;
  onRetry: (index: number) => void;
  onPreviewIteration: (iteration: ModelIteration) => void;
  onGoBack: (iteration: ModelIteration) => void;
  onExitPreview: () => void;
  placeholder?: string;
  showAnimatedPlaceholder?: boolean;
}

/**
 * The full chat panel — message list, streaming indicator, and input dock.
 * Extracted from the ~250-line chat section of App.tsx render.
 */
export function ChatPanel({
  store,
  onGenerate,
  onStop,
  onClarificationSubmit,
  onEdit,
  onEditSubmit,
  onRetry,
  onPreviewIteration,
  onGoBack,
  onExitPreview,
  placeholder = "Modify your model...",
  showAnimatedPlaceholder = false,
}: ChatPanelProps) {
  const {
    messages,
    isGenerating,
    provider,
    setProvider,
    prompt,
    setPrompt,
    isFocused,
    setIsFocused,
    reasoningEffort,
    setReasoningEffort,
    streamReasoning,
    images,
    setImages,
    providerSupportsVision,
    auth,
    editingMessageIndex,
    editOriginalPrompt,
    setEditingMessageIndex,
    rootHashes,
    txSeqs,
    artifacts,
    storageBackend,
    authHeaders,
    rootHashesLoading,
    uploadProgress,
    activeIterationId,
    previewIteration,
    previewLoadingId,
    sessionLoading,
    iterationError,
    setIterationError,
    chatMountKey,
    chatEndRef,
    chatContainerRef,
    handleScroll,
  } = store;

  return (
    <div className="glass-material relative flex h-full min-w-0 flex-col">
      {/* Panel header — BitChord's side-panel title (Up Next header metrics). */}
      <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <h2 className="type-title-2-emphasized text-[color:var(--systemPrimary)]">Conversation</h2>
      </div>
      {sessionLoading ? (
        <ChatSkeleton />
      ) : (
      <>
      {/* Message list */}
      <div
        ref={chatContainerRef}
        onScroll={handleScroll}
        className="chat-scroll animate-content-in flex-1 overflow-y-auto overflow-x-hidden px-4 pb-5 pt-1 space-y-4"
      >
        {messages.map((msg, i) =>
          msg.clarification ? (
            <ClarificationMessage
              key={`${chatMountKey}-${i}`}
              questions={msg.clarification}
              onSubmit={onClarificationSubmit}
              isGenerating={isGenerating}
            />
          ) : isGenerating &&
            i === messages.length - 1 &&
            msg.role === "assistant" &&
            !msg.content ? null : (
            // Chat-scoped key: per-message UI state (expanded prompt,
            // clarification answers) must not leak across chats, and
            // must NOT remount when the new chat's id arrives after its first
            // save (chatMountKey only changes on a real chat switch).
            <Fragment key={`${chatMountKey}-${i}`}>
              <MessageBubble
                message={msg}
                index={i}
                onEdit={onEdit}
                onRetry={onRetry}
              />
              {editingMessageIndex === i && (
                <EditInput
                  originalPrompt={editOriginalPrompt}
                  onSubmit={onEditSubmit}
                  onCancel={() => setEditingMessageIndex(null)}
                />
              )}
              {msg.role === "assistant" && (
                <IterationHistory
                  message={msg}
                  iterations={msg.iterations ?? []}
                  isNewest={i === messages.length - 1}
                  activeIterationId={activeIterationId}
                  loading={i === messages.length - 1 ? rootHashesLoading : false}
                  progress={i === messages.length - 1 ? uploadProgress : undefined}
                  fallbackHashes={
                    msg.rootHashes ?? (i === messages.length - 1 ? rootHashes : null)
                  }
                  fallbackTxSeqs={i === messages.length - 1 ? txSeqs : null}
                  fallbackArtifacts={
                    msg.artifacts ?? (i === messages.length - 1 ? artifacts : null)
                  }
                  fallbackStorageBackend={
                    msg.storageBackend ??
                    (i === messages.length - 1 ? storageBackend : null)
                  }
                  authHeaders={authHeaders}
                  previewId={previewIteration?.id ?? null}
                  previewLoadingId={previewLoadingId}
                  sessionLoading={sessionLoading}
                  onPreview={onPreviewIteration}
                  onGoBack={onGoBack}
                  onExitPreview={onExitPreview}
                />
              )}
            </Fragment>
          ),
        )}
        {isGenerating && (
          <StreamingMessage
            steps={
              messages.length > 0 &&
              messages[messages.length - 1].role === "assistant"
                ? messages[messages.length - 1].steps
                : undefined
            }
            reasoning={streamReasoning}
          />
        )}

        {/* Iteration actions can fail on any turn, including while the newest
            bubble is a streaming placeholder. Sticky at the viewport bottom so
            the feedback is visible even when scrolled up. */}
        {iterationError && (
          <div className="sticky bottom-0 z-10 flex items-start gap-2 rounded-[12px] border border-[#FF453A]/25 bg-[#2A1417]/95 px-3.5 py-2.5 text-[12px] leading-[15px] text-[#FF7A87] backdrop-blur-xl">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">{iterationError}</span>
            <button
              type="button"
              onClick={() => setIterationError(null)}
              aria-label="Dismiss error"
              className="grid size-5 shrink-0 place-items-center rounded-full text-[#FF7A87]/80 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Input dock */}
      <div className="border-t border-white/10 p-3">
        <ChatInput
          prompt={prompt}
          setPrompt={setPrompt}
          onSubmit={onGenerate}
          onStop={onStop}
          isGenerating={isGenerating}
          isFocused={isFocused}
          setIsFocused={setIsFocused}
          provider={provider}
          setProvider={setProvider}
          placeholder={placeholder}
          reasoningEffort={reasoningEffort}
          setReasoningEffort={setReasoningEffort}
          images={images}
          onImagesChange={setImages}
          providerSupportsVision={providerSupportsVision}
          isConnected={auth.isConnected}
          showAnimatedPlaceholder={showAnimatedPlaceholder}
        />
      </div>
      </>
      )}
    </div>
  );
}
