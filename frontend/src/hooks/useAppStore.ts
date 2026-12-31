import { useState, useRef, useCallback, useEffect } from "react";
import type {
  Parameter,
  ParameterSchema,
  Message,
  InspectionData,
  ClarificationOption,
  WorkflowStep,
  SessionListItem,
  Specification,
  ReasoningEffort,
  ModelIteration,
  IterationContents,
  ValidationContract,
} from "@/types";
import type {
  ArtifactReceipt,
  ArtifactReceipts,
  RootHashData,
  StorageBackend,
  TxSeqData,
} from "@/types";
import type { Design } from "@/types";
import { API_URL, CHAT_ENDPOINTS, MODEL_ENDPOINTS } from "@/lib/constants";
import { base64ToObjectUrl } from "@/lib/objectUrl";
import { initialValues } from "@/lib/kinematics";
import { useAuth } from "@/hooks/useAuth";
import { useAutoScroll } from "@/hooks/useAutoScroll";
import { useParamUpdate } from "@/hooks/useParamUpdate";

/**
 * Central state store for the entire app.
 * Every piece of state that was previously scattered across App.tsx lives here.
 * Sub-hooks receive the store object so they can read/write without prop drilling.
 */
export function useAppStore() {
  const auth = useAuth();

  const authHeaders = useCallback((): Record<string, string> => {
    return auth.isConnected
      ? { Authorization: `Bearer ${auth.getAuthHeader()}` }
      : {};
  }, [auth.isConnected, auth.getAuthHeader]);

  // ── Chat state ──
  const [prompt, setPrompt] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [_provider, _setProvider] = useState("0g-deepseek");
  const setProvider = useCallback((val: string | ((prev: string) => string)) => {
    _setProvider(val);
  }, []);
  const provider = _provider;
  const [streamReasoning, setStreamReasoning] = useState("");
  // null until the user picks one; ReasoningSelector snaps it to the selected
  // model's default (its highest level) as soon as the model list is known.
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort | null>(null);
  const [providerSupportsVision, setProviderSupportsVision] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  // ── Session state ──
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [chatSessions, setChatSessions] = useState<SessionListItem[]>([]);
  const [latestMessageOrder, setLatestMessageOrder] = useState<number | null>(
    null,
  );
  /** Always-current session id for async uploads that outlive a chat switch. */
  const chatSessionIdRef = useRef<string | null>(null);
  useEffect(() => {
    chatSessionIdRef.current = chatSessionId;
  }, [chatSessionId]);

  /**
   * Bumped only when the user actually switches chats / starts a new one.
   * Message component keys use it, so the null→id assignment on the first save
   * does not remount (and re-animate) the whole transcript.
   */
  const [chatMountKey, setChatMountKey] = useState(0);

  // ── Edit state ──
  const [editingMessageIndex, setEditingMessageIndex] = useState<number | null>(
    null,
  );
  const [editOriginalPrompt, setEditOriginalPrompt] = useState("");

  // ── Model state ──
  const [currentCode, setCurrentCode] = useState("");
  const [parameters, setParameters] = useState<Record<string, ParameterSchema>>(
    {},
  );
  const [stlUrl, setStlUrl] = useState<string | null>(null);
  const [stlObjectUrl, setStlObjectUrl] = useState<string | null>(null);
  const [stepBase64, setStepBase64] = useState<string | undefined>(undefined);
  const [stlBase64, setStlBase64] = useState<string | undefined>(undefined);
  const [glbBase64, setGlbBase64] = useState<string | undefined>(undefined);
  const [glbObjectUrl, setGlbObjectUrl] = useState<string | null>(null);
  const [design, setDesign] = useState<Design | null>(null);
  const [appearanceOverrides, setAppearanceOverrides] = useState<Record<string, string>>({});
  const [poseValues, setPoseValues] = useState<Record<string, number[]>>({});
  const [selectedPart, setSelectedPart] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<Record<string, string>>({});
  const [dimViews, setDimViews] = useState<Record<string, string>>({});
  const [inspection, setInspection] = useState<InspectionData | null>(null);
  const [validationContract, setValidationContract] = useState<ValidationContract | null>(null);
  const [exportFilename, setExportFilename] = useState("model");

  const replaceGlbBase64 = useCallback((base64?: string) => {
    setGlbBase64(base64);
    setGlbObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return base64 ? base64ToObjectUrl(base64, "model/gltf-binary") : null;
    });
  }, []);

  const applyDesign = useCallback((next: Design | null | undefined) => {
    setDesign(next ?? null);
    setAppearanceOverrides(next?.appearance ? { ...next.appearance } : {});
    setPoseValues(initialValues(next?.kinematics ?? null));
    setSelectedPart(null);
  }, []);

  // ── Artifact storage state ──
  const [hasUnsavedParamIteration, setHasUnsavedParamIteration] =
    useState(false);
  const [isStoringIteration, setIsStoringIteration] = useState(false);
  /** Artifact uploads in flight, scoped per chat (auto generation + manual stores). */
  const uploadsBySessionRef = useRef<Map<string, number>>(new Map());
  const [isUploading, setIsUploading] = useState(false);
  const beginUpload = useCallback((sessionId: string) => {
    const map = uploadsBySessionRef.current;
    map.set(sessionId, (map.get(sessionId) ?? 0) + 1);
    setIsUploading(true);
  }, []);
  const endUpload = useCallback((sessionId: string) => {
    const map = uploadsBySessionRef.current;
    const next = (map.get(sessionId) ?? 0) - 1;
    if (next <= 0) map.delete(sessionId);
    else map.set(sessionId, next);
    if (map.size === 0) setIsUploading(false);
  }, []);
  /** True only if the given chat has its own upload running. */
  const isSessionUploading = useCallback((sessionId: string | null) => {
    if (!sessionId) return false;
    return (uploadsBySessionRef.current.get(sessionId) ?? 0) > 0;
  }, []);
  const [modelStorageStatus, setModelStorageStatus] = useState<string | null>(
    null,
  );
  const [rootHashes, setRootHashes] = useState<RootHashData | null>(null);
  const [rootHashesLoading, setRootHashesLoading] = useState(false);
  const [txSeqs, setTxSeqs] = useState<TxSeqData | null>(null);
  const [artifacts, setArtifacts] = useState<ArtifactReceipts | null>(null);
  const [storageBackend, setStorageBackend] = useState<StorageBackend | null>(null);
  const [uploadProgress, setUploadProgress] = useState<Record<
    string,
    { status: string; rootHash?: string; txSeq?: number; artifact?: ArtifactReceipt }
  > | null>(null);

  // ── Iteration history (append-only versions) ──
  const [iterations, setIterations] = useState<ModelIteration[]>([]);
  const [iterationsLoading, setIterationsLoading] = useState(false);
  const [activeIterationId, setActiveIterationId] = useState<string | null>(null);
  /** Non-destructive preview loaded into the main viewport. */
  const [previewIteration, setPreviewIteration] = useState<IterationContents | null>(null);
  const [previewStlUrl, setPreviewStlUrl] = useState<string | null>(null);
  const [previewGlbUrl, setPreviewGlbUrl] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  /** Set when the user asks to go back; the confirm dialog reads it. */
  const [rewindTarget, setRewindTarget] = useState<ModelIteration | null>(null);
  const [rewinding, setRewinding] = useState(false);
  const [iterationError, setIterationError] = useState<string | null>(null);
  /** True while a stored chat is being hydrated (history + artifacts). */
  const [sessionLoading, setSessionLoading] = useState(false);
  /** The session currently being hydrated, so the sidebar can mark it. */
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);

  // ── Panel UI state ──
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 900,
  );
  const sidebarManuallyToggled = useRef(false);
  const [inspectExpanded, setInspectExpanded] = useState(false);
  const [snapshotsExpanded, setSnapshotsExpanded] = useState(true);
  const [parametersExpanded, setParametersExpanded] = useState(true);
  const [partsExpanded, setPartsExpanded] = useState(true);
  const [exportExpanded, setExportExpanded] = useState(true);
  const [codeExpanded, setCodeExpanded] = useState(true);

  // ── Streaming refs ──
  const reasoningBufferRef = useRef("");
  const reasoningRafRef = useRef<number | null>(null);
  const assistantMessageIdRef = useRef<number | null>(null);

  // ── Hooks ──
  const { chatEndRef, chatContainerRef, handleScroll } = useAutoScroll([
    messages,
    streamReasoning,
  ]);

  const {
    paramValues,
    setParamValues,
    isParamUpdating,
    paramUpdateKey,
    paramError,
    handleParamChange,
    resetParams,
  } = useParamUpdate({
    currentCode,
    validationContract,
    stlObjectUrl,
    onStlUpdate: setStlUrl,
    onStlObjectUrlUpdate: setStlObjectUrl,
    onStepUpdate: setStepBase64,
    onGlbBase64Update: replaceGlbBase64,
    onStlBase64Update: setStlBase64,
    onRevokeUrl: URL.revokeObjectURL,
    onCodeUpdate: setCurrentCode,
    onParametersUpdate: setParameters,
    onSnapshotsUpdate: setSnapshots,
    onDimViewsUpdate: setDimViews,
    onInspectionUpdate: setInspection,
    onDesignUpdate: applyDesign,
    onUpdateComplete: (data) => {
      if (data.stlBase64) setStlBase64(data.stlBase64);
      if (data.stepBase64) setStepBase64(data.stepBase64);
      if (data.glbBase64) replaceGlbBase64(data.glbBase64);
      if (data.design) applyDesign(data.design);
      setHasUnsavedParamIteration(true);
      setModelStorageStatus(null);
    },
    getAuthHeaders: authHeaders,
  });

  return {
    // Auth
    auth,
    authHeaders,

    // Chat
    prompt,
    setPrompt,
    images,
    setImages,
    messages,
    setMessages,
    isGenerating,
    setIsGenerating,
    provider,
    setProvider,
    streamReasoning,
    setStreamReasoning,
    reasoningEffort,
    setReasoningEffort,
    providerSupportsVision,
    setProviderSupportsVision,
    isFocused,
    setIsFocused,

    // Session
    sessionId,
    setSessionId,
    chatSessionId,
    setChatSessionId,
    chatMountKey,
    setChatMountKey,
    chatSessions,
    setChatSessions,
    latestMessageOrder,
    setLatestMessageOrder,
    chatSessionIdRef,

    // Edit
    editingMessageIndex,
    setEditingMessageIndex,
    editOriginalPrompt,
    setEditOriginalPrompt,

    // Model
    currentCode,
    setCurrentCode,
    parameters,
    setParameters,
    stlUrl,
    setStlUrl,
    stlObjectUrl,
    setStlObjectUrl,
    stepBase64,
    setStepBase64,
    stlBase64,
    setStlBase64,
    glbBase64,
    setGlbBase64,
    glbUrl: glbObjectUrl,
    glbObjectUrl,
    setGlbObjectUrl,
    replaceGlbBase64,
    design,
    setDesign,
    applyDesign,
    appearanceOverrides,
    setAppearanceOverrides,
    poseValues,
    setPoseValues,
    selectedPart,
    setSelectedPart,
    snapshots,
    setSnapshots,
    dimViews,
    setDimViews,
    inspection,
    setInspection,
    validationContract,
    setValidationContract,
    exportFilename,
    setExportFilename,

    // Artifact storage
    hasUnsavedParamIteration,
    setHasUnsavedParamIteration,
    isStoringIteration,
    setIsStoringIteration,
    isUploading,
    isSessionUploading,
    beginUpload,
    endUpload,
    modelStorageStatus,
    setModelStorageStatus,
    rootHashes,
    setRootHashes,
    rootHashesLoading,
    setRootHashesLoading,
    txSeqs,
    setTxSeqs,
    artifacts,
    setArtifacts,
    storageBackend,
    setStorageBackend,
    uploadProgress,
    setUploadProgress,

    // Iteration history
    iterations,
    setIterations,
    iterationsLoading,
    setIterationsLoading,
    activeIterationId,
    setActiveIterationId,
    previewIteration,
    setPreviewIteration,
    previewStlUrl,
    setPreviewStlUrl,
    previewGlbUrl,
    setPreviewGlbUrl,
    previewLoadingId,
    setPreviewLoadingId,
    rewindTarget,
    setRewindTarget,
    rewinding,
    setRewinding,
    iterationError,
    setIterationError,
    sessionLoading,
    setSessionLoading,
    loadingSessionId,
    setLoadingSessionId,

    // Panel UI
    sidebarOpen,
    setSidebarOpen,
    sidebarManuallyToggled,
    inspectExpanded,
    setInspectExpanded,
    snapshotsExpanded,
    setSnapshotsExpanded,
    parametersExpanded,
    setParametersExpanded,
    partsExpanded,
    setPartsExpanded,
    exportExpanded,
    setExportExpanded,
    codeExpanded,
    setCodeExpanded,

    // Streaming refs
    reasoningBufferRef,
    reasoningRafRef,
    assistantMessageIdRef,

    // Auto-scroll
    chatEndRef,
    chatContainerRef,
    handleScroll,

    // Param update (from useParamUpdate)
    paramValues,
    setParamValues,
    isParamUpdating,
    paramUpdateKey,
    paramError,
    handleParamChange,
    resetParams,
  };
}

export type AppStore = ReturnType<typeof useAppStore>;
