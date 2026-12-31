import { Download, ShieldCheck, SlidersHorizontal, Sparkles } from "lucide-react";
import { NutIcon } from "@/components/hardware/NutIcon";
import { Sidebar } from "@/components/layout/Sidebar";
import { PreviewPanel } from "@/components/layout/PreviewPanel";
import { linkWallet } from "@/lib/walletLink";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { InspectPanel } from "@/components/cad/InspectPanel";
import { ChatInput } from "@/components/chat/ChatInput";
import { LampContainer } from "@/components/ui/lamp";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import { cn } from "@/lib/utils";
import { API_URL, EXPORT_ENDPOINT } from "@/lib/constants";

// Hooks
import { useAppStore } from "@/hooks/useAppStore";
import { useModelStorage } from "@/hooks/useModelStorage";
import { useChatSessions } from "@/hooks/useChatSessions";
import { useGeneration } from "@/hooks/useGeneration";
import { useIterations } from "@/hooks/useIterations";
import { usePanelLayout } from "@/hooks/usePanelLayout";
import { RewindConfirmDialog } from "@/components/chat/RewindConfirmDialog";
import { SettingsDialog } from "@/components/layout/SettingsDialog";
import { useState } from "react";

// Landing-page example prompts — one click fills the composer
const SUGGESTIONS = [
  "Design a mounting bracket",
  "Create a spur gear",
  "Model a flanged bushing",
  "Make an enclosure lid",
];

const FEATURES = [
  {
    icon: SlidersHorizontal,
    color: "var(--keyColor)",
    title: "Parametric by default",
    detail: "Tune any dimension and the model rebuilds instantly.",
  },
  {
    icon: ShieldCheck,
    color: "#30D158",
    title: "Inspected as it builds",
    detail: "Volume, topology, manifold checks and visual QA.",
  },
  {
    icon: Download,
    color: "#0A84FF",
    title: "Exports that ship",
    detail: "STL, STEP and GLB — ready for print or CAD.",
  },
];

export default function App() {
  // ── Central state store ──
  const store = useAppStore();
  const [settingsOpen, setSettingsOpen] = useState(false);

  // ── Sub-hooks ──
  // Iterations must exist before model storage so uploads can refresh history.
  const {
    refreshIterations,
    previewVersion,
    exitPreview,
    requestRewind,
    cancelRewind,
    confirmRewind,
  } = useIterations(store);
  const { uploadModelArtifacts, storeCurrentIteration } = useModelStorage(
    store,
    refreshIterations,
  );
  const { saveCurrentSession, handleLoadSession, renameSession } =
    useChatSessions(store);
  const {
    handleGenerate,
    handleStop,
    handleClarificationSubmit,
    handleEdit,
    handleEditSubmit,
    handleRetry,
    handleNewTask,
  } = useGeneration(store, {
    uploadModelArtifacts,
    saveCurrentSession,
    resetParams: store.resetParams,
  });
  const {
    collapsed,
    setCollapsed,
    panelAnimating,
    rotatingKey,
    chatPanelRef,
    previewPanelRef,
    rightPanelRef,
    togglePanel,
    hasModel,
  } = usePanelLayout(store);

  const handleExportData = async () => {
    try {
      const res = await fetch(`${API_URL}${EXPORT_ENDPOINT}`, {
        headers: store.authHeaders(),
      });
      if (!res.ok) {
        console.error("[export] failed:", res.status);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `vibecad-export-${store.auth.address?.slice(0, 6) ?? "wallet"}.zip`;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (err) {
      console.error("[export] failed:", err);
    }
  };

  // ── Render ──
  return (
    <div className="flex h-dvh overflow-hidden bg-page">
      <Sidebar
        isOpen={store.sidebarOpen}
        onNewTask={handleNewTask}
        onToggleSidebar={() => {
          store.sidebarManuallyToggled.current = true;
          store.setSidebarOpen(!store.sidebarOpen);
        }}
        walletAddress={store.auth.address}
        isConnected={store.auth.isConnected}
        isAuthLoading={store.auth.isLoading}
        onConnect={() => store.auth.connect()}
        onDisconnect={() => store.auth.disconnect()}
        email={store.auth.email}
        onLinkWallet={() => linkWallet()}
        sessions={store.chatSessions}
        activeSessionId={store.chatSessionId}
        onSelectSession={handleLoadSession}
        onRenameSession={renameSession}
        onExportData={handleExportData}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="relative flex-1 overflow-auto bg-page">
        <div className="h-full bg-page overflow-hidden flex relative">
            {!hasModel ? (
              /* ── Landing page — BitChord / Apple Music page header + composer ── */
              <LampContainer className="flex-1 min-h-0">
                <div className="flex w-full flex-1 flex-col overflow-y-auto">
                  {/* Page header — report §1: 34/40 title at the 40px page gutter. */}
                  <div className="shrink-0 px-6 pt-8 md:px-10">
                    <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-key/[0.12] px-3 py-1 type-subhead-emphasized uppercase tracking-[0.12em] text-key ring-1 ring-key/25">
                      <span className="h-1.5 w-1.5 rounded-full bg-key" />
                      AI-powered CAD
                    </span>
                    <h1 className="type-header-emphasized text-[color:var(--systemPrimary)]">
                      New <span className="text-key">Design</span>
                    </h1>
                    <p className="mt-1 max-w-[560px] type-body-reduced text-[color:var(--systemSecondary)]">
                      Describe a part in plain language. Chamfer turns it into a parametric CAD model you can inspect, tune, and export.
                    </p>
                  </div>

                  {/* Composer — centred in the page like BitChord's search field. */}
                  <div className="flex flex-1 items-center justify-center px-6 pb-20 pt-8 md:px-10">
                    <div className="w-full max-w-[720px]">
                      <ChatInput
                        hero
                        prompt={store.prompt}
                        setPrompt={store.setPrompt}
                        onSubmit={() => handleGenerate()}
                        onStop={handleStop}
                        isGenerating={store.isGenerating}
                        isFocused={store.isFocused}
                        setIsFocused={store.setIsFocused}
                        provider={store.provider}
                        setProvider={store.setProvider}
                        placeholder="Describe the part you want to build…"
                        reasoningEffort={store.reasoningEffort}
                        setReasoningEffort={store.setReasoningEffort}
                        showAnimatedPlaceholder
                        images={store.images}
                        onImagesChange={store.setImages}
                        providerSupportsVision={store.providerSupportsVision}
                        isConnected={store.auth.isConnected}
                      />

                      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                        {SUGGESTIONS.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => store.setPrompt(s)}
                            className="inline-flex h-[34px] items-center gap-2 rounded-full bg-white/[0.10] px-4 type-body-reduced font-medium text-[color:var(--systemPrimary)] transition-[background-color,transform] duration-150 hover:bg-key/15 active:scale-[0.98]"
                          >
                            <Sparkles className="h-3.5 w-3.5 text-key" strokeWidth={2} />
                            {s}
                          </button>
                        ))}
                      </div>

                      {/* Three quiet cards, after BitChord's settings groups / shelf lockups */}
                      <div className="mt-10 grid w-full gap-3 sm:grid-cols-3">
                        {FEATURES.map(({ icon: Icon, color, title, detail }) => (
                          <div
                            key={title}
                            className="rounded-[14px] bg-white/[0.05] p-4 text-left shadow-card ring-1 ring-white/10"
                          >
                            <span
                              className="grid size-8 place-items-center rounded-[8px] text-white shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.22)]"
                              style={{ backgroundColor: color }}
                            >
                              <Icon size={17} strokeWidth={2.1} />
                            </span>
                            <p className="mt-3 text-[15px] font-medium leading-5 text-white">
                              {title}
                            </p>
                            <p className="mt-1 type-callout leading-[17px] text-white/60">
                              {detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </LampContainer>
            ) : (
              /* ── Editor layout (3 panels) ── */
              <ResizablePanelGroup
                orientation="horizontal"
                className={cn(
                  "h-full w-full",
                  panelAnimating && "panel-animated",
                )}
              >
                {/* Chat panel */}
                <ResizablePanel
                  panelRef={chatPanelRef}
                  collapsible
                  collapsedSize={0}
                  minSize={27}
                  maxSize={400}
                  defaultSize={30}
                  onResize={(size) => {
                    if (panelAnimating) return;
                    if (size.asPercentage < 0.5)
                      setCollapsed((c) =>
                        c.chat ? c : { ...c, chat: true },
                      );
                  }}
                  >
                  <ChatPanel
                    store={store}
                    onGenerate={() => handleGenerate()}
                    onStop={handleStop}
                    onClarificationSubmit={handleClarificationSubmit}
                    onEdit={handleEdit}
                    onEditSubmit={handleEditSubmit}
                    onRetry={handleRetry}
                    onPreviewIteration={previewVersion}
                    onGoBack={requestRewind}
                    onExitPreview={exitPreview}
                  />
                </ResizablePanel>

                <ResizableHandle>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePanel("chat", chatPanelRef);
                    }}
                    title={collapsed.chat ? "Show chat" : "Hide chat"}
                    className="glass-pill pointer-events-auto absolute top-1/2 left-full flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-white/60 outline-none transition-[color,transform] duration-150 hover:text-key active:scale-95"
                  >
                    <NutIcon
                      className="h-[18px] w-[18px]"
                      spinning={rotatingKey === "chat"}
                    />
                  </button>
                </ResizableHandle>

                {/* Preview panel */}
                <ResizablePanel
                  panelRef={previewPanelRef}
                  collapsible
                  collapsedSize={0}
                  minSize={30}
                  defaultSize={45}
                  onResize={(size) => {
                    if (panelAnimating) return;
                    if (size.asPercentage < 0.5)
                      setCollapsed((c) =>
                        c.preview ? c : { ...c, preview: true },
                      );
                  }}
                >
                  <PreviewPanel
                    store={store}
                    stlUrl={store.stlUrl}
                    paramUpdateKey={store.paramUpdateKey}
                    isParamUpdating={store.isParamUpdating}
                    isCollapsed={collapsed.preview}
                    isModelLoading={store.sessionLoading}
                    previewStlUrl={store.previewStlUrl}
                  />
                </ResizablePanel>

                <ResizableHandle>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePanel("right", rightPanelRef);
                    }}
                    title={collapsed.right ? "Show inspect" : "Hide inspect"}
                    className="glass-pill pointer-events-auto absolute top-1/2 left-0 flex h-8 w-8 -translate-x-full -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-white/60 outline-none transition-[color,transform] duration-150 hover:text-key active:scale-95"
                  >
                    <NutIcon
                      className="h-[18px] w-[18px]"
                      spinning={rotatingKey === "right"}
                    />
                  </button>
                </ResizableHandle>

                {/* Right panel (inspect) */}
                <ResizablePanel
                  panelRef={rightPanelRef}
                  collapsible
                  collapsedSize={0}
                  minSize={300}
                  defaultSize={26}
                  maxSize={400}
                  onResize={(size) => {
                    if (panelAnimating) return;
                    if (size.asPercentage < 0.5)
                      setCollapsed((c) =>
                        c.right ? c : { ...c, right: true },
                      );
                  }}
                  className="glass-material"
                >
                  <InspectPanel
                    store={store}
                    onStoreIteration={storeCurrentIteration}
                  />
                </ResizablePanel>
              </ResizablePanelGroup>
            )}
          </div>
      </div>

      <RewindConfirmDialog
        target={store.rewindTarget}
        iterations={store.iterations}
        messages={store.messages}
        busy={store.rewinding}
        error={store.iterationError}
        onCancel={cancelRewind}
        onConfirm={confirmRewind}
      />

      <SettingsDialog
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        email={store.auth.email}
        walletAddress={store.auth.address}
        isConnected={store.auth.isConnected}
        isAuthLoading={store.auth.isLoading}
        onConnect={() => store.auth.connect()}
        onDisconnect={() => store.auth.disconnect()}
        onLinkWallet={() => linkWallet()}
        onExportData={handleExportData}
        provider={store.provider}
        setProvider={store.setProvider}
        reasoningEffort={store.reasoningEffort}
        setReasoningEffort={store.setReasoningEffort}
      />
    </div>
  );
}
