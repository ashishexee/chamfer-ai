import { useCallback, useEffect, useRef } from "react";
import type { AppStore } from "@/hooks/useAppStore";
import { API_URL, getProviderDisplayName } from "@/lib/constants";
import { seedPipeline, STEP_RANK } from "@/lib/pipelineSteps";
import type {
  Message,
  ClarificationOption,
  WorkflowStep,
  Specification,
  InspectionData,
  ParameterSchema,
} from "@/types";

/**
 * Handles the entire generation pipeline — SSE streaming, clarification,
 * edit, retry, and new-task reset. This was ~480 lines in the original App.tsx.
 */
export function useGeneration(
  store: AppStore,
  helpers: {
    uploadModelArtifacts: (model: any) => Promise<any>;
    saveCurrentSession: () => void;
    resetParams: () => void;
  },
) {
  const {
    auth,
    authHeaders,
    prompt,
    setPrompt,
    images,
    setImages,
    messages,
    setMessages,
    isGenerating,
    setIsGenerating,
    provider,
    streamReasoning,
    setStreamReasoning,
    reasoningEffort,
    sessionId,
    setSessionId,
    chatSessionId,
    chatSessionIdRef,
    setChatSessionId,
    setLatestMessageOrder,
    setCurrentCode,
    setParameters,
    setParamValues,
    setStlUrl,
    setStlObjectUrl,
    setStlBase64,
    setStepBase64,
    replaceGlbBase64,
    applyDesign,
    setSnapshots,
    setDimViews,
    setInspection,
    setValidationContract,
    setExportFilename,
    setHasUnsavedParamIteration,
    setModelStorageStatus,
    setEditingMessageIndex,
    editOriginalPrompt,
    setEditOriginalPrompt,
    stlObjectUrl,
    sidebarManuallyToggled,
    setSidebarOpen,
    reasoningBufferRef,
    reasoningRafRef,
    assistantMessageIdRef,
    setRootHashes,
    setTxSeqs,
    setRootHashesLoading,
    setUploadProgress,
  } = store;

  const { uploadModelArtifacts, saveCurrentSession, resetParams } = helpers;
  const abortControllerRef = useRef<AbortController | null>(null);

  // Check if current provider supports vision
  useEffect(() => {
    fetch(`${API_URL}/api/providers`)
      .then((r) => r.json())
      .then((data) => {
        const p = (data.providers || []).find((p: any) => p.id === provider);
        store.setProviderSupportsVision(p?.supportsVision || false);
      })
      .catch(() => store.setProviderSupportsVision(false));
  }, [provider]);

  // Clear images if provider changed to non-vision
  useEffect(() => {
    if (!store.providerSupportsVision && images.length > 0) {
      setImages([]);
    }
  }, [store.providerSupportsVision]);

  // Cleanup object URLs
  useEffect(() => {
    return () => {
      if (stlObjectUrl) URL.revokeObjectURL(stlObjectUrl);
    };
  }, [stlObjectUrl]);

  const handleGenerate = useCallback(
    async (
      answers?: string,
      overridePrompt?: string,
      answerList?: Specification[],
      editMode?: boolean,
    ) => {
      const activePrompt = overridePrompt ?? prompt;
      const effortUsed = reasoningEffort ?? undefined;
      if ((!activePrompt.trim() && images.length === 0) || isGenerating) return;
      if (!auth.isConnected) {
        setPrompt("");
        return;
      }

      // A new generation must not inherit the previous model's receipts or
      // progress while its own upload has not started yet.
      store.setArtifacts(null);
      store.setStorageBackend(null);
      store.setRootHashes(null);
      store.setTxSeqs(null);
      store.setUploadProgress(null);

      // Edit mode also passes an overridePrompt, but it is a NEW user turn, not
      // a clarification continuation: it must be shown and persisted.
      const isClarificationContinue = !!overridePrompt && !editMode;
      const userMsg: Message = {
        role: "user",
        content: activePrompt,
        images: images.length > 0 ? [...images] : undefined,
        timestamp: Date.now(),
      };
      const answerMsg: Message | null =
        answers && answerList
          ? {
              role: "user",
              content: answers,
              specifications: answerList,
              timestamp: Date.now(),
            }
          : null;
      // Append the user message in edit mode too: the transcript that gets
      // persisted (and restored on reload) must match what is on screen.
      if (!isClarificationContinue) {
        setMessages((prev) => [...prev, userMsg]);
      }

      if (!editMode) {
        setPrompt("");
        // Reference images belong to the submitted turn — clear the composer.
        setImages([]);
      }
      setIsGenerating(true);
      setStreamReasoning("");
      setSnapshots({});
      setDimViews({});
      setInspection(null);
      setEditingMessageIndex(null);
      reasoningBufferRef.current = "";
      if (reasoningRafRef.current) {
        cancelAnimationFrame(reasoningRafRef.current);
        reasoningRafRef.current = null;
      }

      // Declared outside the try so the catch path can attach the timeline to its error message.
      let liveSteps: WorkflowStep[] = seedPipeline({ clarifyDone: !!answers });
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await fetch(`${API_URL}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: userMsg.content,
            provider,
            answers,
            answerList,
            reasoningEffort: reasoningEffort ?? undefined,
            images: userMsg.images,
            sessionId: editMode ? sessionId : undefined,
            editMode: editMode || false,
            enableVision: userMsg.images && userMsg.images.length > 0,
          }),
        });
        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          throw new Error(errorData.error || `Server error: ${res.status}`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error("No response body");

        const decoder = new TextDecoder();
        let buffer = "",
          finalData: any = null,
          currentEvent = "";
        let clarifyQuestions: ClarificationOption[] | null = null;
        let liveInspection: InspectionData | null = null;
        let liveSnapshots: Record<string, string> = {};
        let liveDimViews: Record<string, string> = {};
        let visionFeedback: string | null = null;
        let visionVerified = false;
        let streamWarning: string | undefined;
        // Seed the canonical pipeline so the timeline is stable from frame 1:
        // pending steps stay hidden until their turn, revealed ones never vanish.
        // When answering clarification questions, step 1 starts pre-completed so
        // the checklist flows continuously across the two-request round-trip.
        liveSteps = seedPipeline({ clarifyDone: !!answers });
        assistantMessageIdRef.current = null;

        // Add a placeholder assistant message that will accumulate steps during generation
        setMessages((prev) => {
          assistantMessageIdRef.current = prev.length;
          return [
            ...prev,
            {
              role: "assistant",
              content: "",
              provider,
              steps: liveSteps,
              editMode: editMode || false,
              timestamp: Date.now(),
            },
          ];
        });

        const updateSteps = (steps: WorkflowStep[]) => {
          liveSteps = steps;
          if (assistantMessageIdRef.current !== null) {
            setMessages((prev) => {
              const next = [...prev];
              if (next[assistantMessageIdRef.current!]) {
                next[assistantMessageIdRef.current!] = {
                  ...next[assistantMessageIdRef.current!],
                  steps,
                };
              }
              return next;
            });
          }
        };

        // Minimum on-screen time per step: the backend emits step(running) and
        // stepDone() back-to-back for fast stages, so without this gate several
        // checkmarks would pop in fully done within one network flush. A step
        // that arrives already-done first reveals as running, then flips after
        // the minimum elapses. Purely visual — real work is never delayed.
        const MIN_STEP_MS = 450;
        const revealedAt = new Map<string, number>();
        const flipTimers = new Map<string, ReturnType<typeof setTimeout>>();

        const markRevealed = (id: string) => {
          revealedAt.set(id, Date.now());
        };

        const applyDone = (id: string, detail?: string) => {
          const idx = liveSteps.findIndex((s) => s.id === id);
          if (idx < 0) return;
          const updated = [...liveSteps];
          updated[idx] = {
            ...updated[idx],
            status: "done" as const,
            detail: detail || updated[idx].detail,
          };
          updateSteps(updated);
        };

        const scheduleDone = (id: string, detail?: string) => {
          const elapsed = Date.now() - (revealedAt.get(id) ?? Date.now());
          const wait = Math.max(0, MIN_STEP_MS - elapsed);
          if (wait === 0) {
            applyDone(id, detail);
            return;
          }
          flipTimers.set(
            id,
            setTimeout(() => {
              flipTimers.delete(id);
              applyDone(id, detail);
            }, wait),
          );
        };

        const flushFlips = () => {
          for (const t of flipTimers.values()) clearTimeout(t);
          if (flipTimers.size > 0) {
            const ids = new Set(flipTimers.keys());
            const updated = liveSteps.map((s) =>
              ids.has(s.id) ? { ...s, status: "done" as const } : s,
            );
            updateSteps(updated);
          }
          flipTimers.clear();
          revealedAt.clear();
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (line.startsWith("event: ")) {
              currentEvent = line.slice(7).trim();
              continue;
            }
            if (line.startsWith("data: ")) {
              try {
                const data = JSON.parse(line.slice(6));
                if (currentEvent === "reasoning") {
                  reasoningBufferRef.current += data.chunk || "";
                  if (!reasoningRafRef.current) {
                    reasoningRafRef.current = requestAnimationFrame(() => {
                      setStreamReasoning(reasoningBufferRef.current);
                      reasoningRafRef.current = null;
                    });
                  }
                } else if (currentEvent === "clarify") {
                  clarifyQuestions = data.questions;
                } else if (currentEvent === "inspection") {
                  liveInspection = data.inspection;
                  setInspection(data.inspection);
                } else if (currentEvent === "snapshots") {
                  liveSnapshots = { ...liveSnapshots, ...data.snapshots };
                  setSnapshots((prev) => ({ ...prev, ...data.snapshots }));
                } else if (currentEvent === "dim-views") {
                  liveDimViews = { ...liveDimViews, ...data.dimViews };
                  setDimViews((prev) => ({ ...prev, ...data.dimViews }));
                } else if (currentEvent === "vision-check") {
                  setInspection((prev) =>
                    prev ? ({ ...prev, visionChecking: true } as any) : prev,
                  );
                } else if (currentEvent === "vision-result") {
                  visionFeedback = data.feedback;
                  visionVerified = !data.needsFix;
                  setInspection((prev) =>
                    prev
                      ? ({
                          ...prev,
                          visionChecking: false,
                          visionVerified: !data.needsFix,
                          visionFeedback: data.feedback,
                        } as any)
                      : prev,
                  );
                } else if (currentEvent === "step") {
                  const existingIndex = liveSteps.findIndex(
                    (s) => s.id === data.id,
                  );
                  if (existingIndex >= 0) {
                    const nextStatus = data.status || liveSteps[existingIndex].status;
                    if (nextStatus === "done") {
                      // Respect the minimum on-screen time before flipping to done
                      scheduleDone(data.id, data.detail);
                    } else {
                      const updated = [...liveSteps];
                      updated[existingIndex] = {
                        ...updated[existingIndex],
                        status: nextStatus,
                        detail: data.detail ?? updated[existingIndex].detail,
                        label: data.label || updated[existingIndex].label,
                        icon: data.icon || updated[existingIndex].icon,
                        timestamp: Date.now(),
                      };
                      updateSteps(updated);
                    }
                  } else {
                    const newStep: WorkflowStep = {
                      id: data.id,
                      icon: data.icon || "code",
                      label: data.label || data.id,
                      detail: data.detail || "",
                      status: data.status || "running",
                      timestamp: Date.now(),
                    };
                    markRevealed(newStep.id);
                    // A step that arrives already-done (fast stages emit
                    // running+done in one flush) reveals as running first.
                    const insertStatus =
                      newStep.status === "done" ? "running" : newStep.status;
                    const rank =
                      STEP_RANK[newStep.id] ?? Number.MAX_SAFE_INTEGER;
                    let insertAt = liveSteps.length;
                    for (let i = 0; i < liveSteps.length; i++) {
                      if (
                        (STEP_RANK[liveSteps[i].id] ?? Number.MAX_SAFE_INTEGER) >
                        rank
                      ) {
                        insertAt = i;
                        break;
                      }
                    }
                    const next = [...liveSteps];
                    next.splice(insertAt, 0, {
                      ...newStep,
                      status: insertStatus as WorkflowStep["status"],
                    });
                    updateSteps(next);
                    if (newStep.status === "done") {
                      scheduleDone(newStep.id, newStep.detail);
                    }
                  }
                } else if (currentEvent === "validation-warning") {
                  if (data.inspection) {
                    liveInspection = data.inspection;
                    setInspection(data.inspection);
                  }
                  if (data.message) {
                    streamWarning = data.message;
                  }
                } else if (currentEvent === "done") {
                  finalData = data;
                  // Apply any visually-gated flips now so the final message is
                  // consistent with the completed run.
                  flushFlips();
                  if (data.inspection) {
                    // Merge, don't replace: the done-event inspection carries no
                    // vision fields, and blindly replacing would wipe the vision
                    // verdict badges the earlier events set on the panel.
                    setInspection(
                      visionFeedback !== null
                        ? ({
                            ...data.inspection,
                            visionChecking: false,
                            visionVerified,
                            visionFeedback: visionFeedback || undefined,
                          } as any)
                        : data.inspection,
                    );
                  }
                  if (data.snapshots) setSnapshots(data.snapshots);
                  // Trust the actual vision verdict over the done flag: never
                  // resurrect a recorded FIX back to "verified".
                  if (data.visionVerified && visionFeedback === null) visionVerified = true;
                  if (data.sessionId) setSessionId(data.sessionId);
                  const remainingRunning = liveSteps.filter(
                    (s) => s.status === "running",
                  );
                  if (remainingRunning.length > 0) {
                    const updated = liveSteps.map((s) =>
                      s.status === "running"
                        ? {
                            ...s,
                            status: "done" as const,
                            detail: s.detail || "Complete",
                          }
                        : s,
                    );
                    updateSteps(updated);
                  }
                  // Prune steps whose turn never came (vision without images,
                  // repair without retries) — they were never shown, so
                  // removing them lets the counter settle at N/N.
                  const revealed = liveSteps.filter(
                    (s) => s.status !== "pending",
                  );
                  if (revealed.length !== liveSteps.length) {
                    updateSteps(revealed);
                  }
                } else if (currentEvent === "error") {
                  flushFlips();
                  throw new Error(data.error);
                }
              } catch (e: any) {
                // Re-throw the deliberate SSE `error`/logic throws; only swallow
                // JSON.parse failures — and even those must not die silently on
                // the `done` event (that meant the geometry never arrived).
                if (!(e instanceof SyntaxError)) throw e;
                if (currentEvent === "done") {
                  console.error("[SSE] failed to parse done event:", e);
                  throw new Error(
                    "Response ended unexpectedly — the model finished but the deliverables never arrived. Please retry.",
                  );
                }
                console.warn(`[SSE] ignoring malformed "${currentEvent}" event:`, e?.message);
              }
              currentEvent = "";
            }
          }
        }

        // Handle clarification
        if (clarifyQuestions && clarifyQuestions.length > 0 && !finalData) {
          setMessages((prev) => {
            const next = [...prev];
            if (
              assistantMessageIdRef.current !== null &&
              next[assistantMessageIdRef.current]
            ) {
              next[assistantMessageIdRef.current] = {
                role: "assistant",
                content: "",
                clarification: clarifyQuestions!,
                // Keep the frozen checklist on the clarification card — the
                // timeline is part of the conversation history, not disposable.
                steps: liveSteps,
              };
            } else {
              next.push({
                role: "assistant",
                content: "",
                clarification: clarifyQuestions!,
              });
            }
            return next;
          });
          setIsGenerating(false);
          setStreamReasoning("");
          reasoningBufferRef.current = "";
          if (reasoningRafRef.current) {
            cancelAnimationFrame(reasoningRafRef.current);
            reasoningRafRef.current = null;
          }
          return;
        }

        // Handle success
        if (finalData) {
          // Persist the full model reasoning so the completed card shows the
          // entire chain-of-thought, not just a "Thinking summary" assembled
          // from step.detail strings. reasoningBufferRef accumulated every
          // SSE `reasoning` chunk; finalData.reasoning carries the server's
          // assembled value (preferred when present).
          const finalReasoning =
            (finalData.reasoning && String(finalData.reasoning).trim()) ||
            reasoningBufferRef.current?.trim() ||
            undefined;
          const validationContract = finalData.validationContract ?? null;
          setValidationContract(validationContract);

          const assistantMsg: Message = {
            role: "assistant",
            content: finalData.bestEffort
              ? `Generated (best effort) - ${finalData.warning || "model had issues"}`
              : finalData.visionVerified
                ? `Generated with ${getProviderDisplayName(finalData.provider || provider)} (vision-verified)`
                : `Generated with ${getProviderDisplayName(finalData.provider || provider)}`,
            provider: finalData.provider || provider,
            // Prefer the effort the backend actually used (it may have dropped
            // a rung after the provider rejected the requested level).
            reasoningEffort: finalData.reasoningEffort ?? effortUsed,
            reasoning: finalReasoning,
            dimViews:
              Object.keys(liveDimViews).length > 0
                ? liveDimViews
                : finalData.dimViews || {},
            visionVerified: finalData.visionVerified,
            visionFeedback: visionFeedback || undefined,
            zeroG: finalData.zeroG,
            stats: finalData.stats,
            warning: streamWarning || finalData.warning || undefined,
            validationUnresolved: finalData.validationUnresolved,
            qaUnresolved: finalData.qaUnresolved,
            validationContract,
            sessionId: finalData.sessionId,
            editMode: editMode || false,
            steps: liveSteps,
            // Persist the exact visual state so reopening the chat restores the
            // inline snapshot grid and inspection, not just the text bubble.
            snapshots:
              Object.keys(liveSnapshots).length > 0
                ? liveSnapshots
                : finalData.snapshots || {},
            inspection: finalData.inspection || liveInspection || undefined,
            timestamp: Date.now(),
          };
          setMessages((prev) => {
            const next = [...prev];
            if (
              assistantMessageIdRef.current !== null &&
              next[assistantMessageIdRef.current]
            ) {
              next[assistantMessageIdRef.current] = assistantMsg;
            } else {
              next.push(assistantMsg);
            }
            return next;
          });
          if (finalData.code) setCurrentCode(finalData.code);
          if (finalData.parameters) {
            setParameters(finalData.parameters);
            const vals: Record<string, number> = {};
            Object.entries(finalData.parameters as Record<string, ParameterSchema>).forEach(([name, schema]) => {
              if (typeof schema.default === "number") {
                vals[name] = schema.default;
              }
            });
            setParamValues(vals);
          }
          setStlBase64(finalData.stlBase64);
          setStepBase64(finalData.stepBase64);
          replaceGlbBase64(finalData.glbBase64);
          applyDesign(finalData.design ?? null);
          setHasUnsavedParamIteration(false);
          if (finalData.stlBase64 && finalData.hasStl) {
            const bytes = Uint8Array.from(atob(finalData.stlBase64), (c) =>
              c.charCodeAt(0),
            );
            const blob = new Blob([bytes], {
              type: "application/octet-stream",
            });
            const url = URL.createObjectURL(blob);
            if (stlObjectUrl) URL.revokeObjectURL(stlObjectUrl);
            setStlObjectUrl(url);
            setStlUrl(url);
          }
          if (finalData.inspection) setInspection(finalData.inspection);
          if (finalData.snapshots) setSnapshots(finalData.snapshots);
          setDimViews(
            Object.keys(liveDimViews).length > 0
              ? liveDimViews
              : finalData.dimViews || {},
          );

          // Auto-save chat session
          if (auth.isConnected) {
            try {
              // Mirror the live transcript exactly: on a clarification
              // continue the answered clarification card is no longer on
              // screen, so it must not be persisted either.
              const saveSourceMessages = isClarificationContinue
                ? [
                    ...messages.filter((m) => !m.clarification),
                    ...(answerMsg ? [answerMsg] : []),
                    assistantMsg,
                  ]
                : [...messages, userMsg, assistantMsg];
              // Send the full messages: the server persists reasoning, steps,
              // 0G metadata, snapshots, dim views, inspection and images in
              // `metadata` so a reload reproduces the live chat exactly.
              const allMessages = saveSourceMessages.map((m) => ({ ...m }));
              const saveRes = await fetch(`${API_URL}/api/chat/save`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  ...authHeaders(),
                },
                body: JSON.stringify({
                  sessionId: chatSessionId,
                  messages: allMessages,
                  parameters: finalData.parameters,
                }),
              });
              if (saveRes.ok) {
                const saveData = await saveRes.json();
                const savedSessionId = saveData.sessionId || chatSessionId;
                const savedMessageOrder =
                  typeof saveData.latestMessageOrder === "number"
                    ? saveData.latestMessageOrder
                    : null;

                if (saveData.sessionId) {
                  setChatSessionId(saveData.sessionId);
                  // Sync the ref now so an upload event that arrives before the
                  // next render is not mistaken for a foreign chat.
                  chatSessionIdRef.current = saveData.sessionId;
                }
                setLatestMessageOrder(savedMessageOrder);

                // Stamp the assistant message with its persisted turn index so
                // iteration history can be attached to the right bubble.
                if (savedMessageOrder !== null) {
                  setMessages((prev) => {
                    const next = [...prev];
                    const idx = assistantMessageIdRef.current;
                    if (idx !== null && next[idx]) {
                      next[idx] = { ...next[idx], messageOrder: savedMessageOrder };
                    }
                    return next;
                  });
                }

                if (
                  savedSessionId &&
                  savedMessageOrder !== null &&
                  finalData.code &&
                  !finalData.bestEffort
                ) {
                  setModelStorageStatus("Starting upload...");
                  // Pin the bubble now: assistantMessageIdRef may point at a
                  // newer message by the time the upload resolves.
                  const uploadedMessageIndex = assistantMessageIdRef.current;
                  uploadModelArtifacts({
                    sessionId: savedSessionId,
                    messageOrder: savedMessageOrder,
                    name: `Iteration ${savedMessageOrder + 1}`,
                    code: finalData.code,
                    stlBase64: finalData.stlBase64,
                    stepBase64: finalData.stepBase64,
                    glbBase64: finalData.glbBase64,
                    design: finalData.design ?? null,
                    dimViews:
                      Object.keys(liveDimViews).length > 0
                        ? liveDimViews
                        : finalData.dimViews || {},
                    snapshots:
                      Object.keys(liveSnapshots).length > 0
                        ? liveSnapshots
                        : finalData.snapshots || {},
                    parameters: finalData.parameters,
                    inspection: finalData.inspection,
                    boundingBox: finalData.inspection?.bounding_box,
                    source: "generate",
                  })
                    .then((uploadResult) => {
                      // The user may have switched chats while uploading.
                      if (chatSessionIdRef.current !== savedSessionId) return;
                      setModelStorageStatus("Storage complete");
                      const receipts = uploadResult?.artifacts;
                      if ((receipts || uploadResult?.rootHashes) && uploadedMessageIndex !== null) {
                        setMessages((prev) => {
                          const next = [...prev];
                          if (next[uploadedMessageIndex]) {
                            next[uploadedMessageIndex] = {
                              ...next[uploadedMessageIndex],
                              rootHashes:
                                uploadResult.rootHashes ??
                                next[uploadedMessageIndex].rootHashes,
                              artifacts:
                                receipts ?? next[uploadedMessageIndex].artifacts,
                              storageBackend:
                                uploadResult.storageBackend ??
                                next[uploadedMessageIndex].storageBackend,
                            };
                          }
                          return next;
                        });
                      }
                    })
                    .catch((err) => {
                      if (chatSessionIdRef.current === savedSessionId) {
                        setModelStorageStatus(
                          err instanceof Error ? err.message : String(err),
                        );
                      }
                    });
                }
              } else {
                setModelStorageStatus(
                  saveRes.status === 409
                    ? "This chat changed in another tab — reload before saving."
                    : `Chat save failed (${saveRes.status}); the model was not stored.`,
                );
              }
            } catch {}
          }
        }
      } catch (e: any) {
        if (e?.name === 'AbortError' || controller.signal.aborted) return;
        const errorMsg = e.message?.includes("Failed to fetch")
          ? "Cannot connect to server. Make sure ai-server and cad-server are running."
          : e.message;
        const errorMsgObj: Message = {
          role: "assistant",
          content: `Error: ${errorMsg}`,
          // Identify the attempted model/effort in the hover footer.
          provider,
          reasoningEffort: effortUsed,
          error: errorMsg,
          // Keep the timeline visible on errors — the failed step shows red and
          // everything after it never started, so it was never revealed.
          steps: liveSteps.map((step) =>
            step.status === 'running'
              ? { ...step, status: 'error' as const, detail: 'Generation failed' }
              : step,
          ),
          timestamp: Date.now(),
        };
        setMessages((prev) => {
          const next = [...prev];
          if (
            assistantMessageIdRef.current !== null &&
            next[assistantMessageIdRef.current]
          ) {
            next[assistantMessageIdRef.current] = errorMsgObj;
          } else {
            next.push(errorMsgObj);
          }
          return next;
        });
      } finally {
        abortControllerRef.current = null;
        setIsGenerating(false);
        setStreamReasoning("");
        reasoningBufferRef.current = "";
        if (reasoningRafRef.current) {
          cancelAnimationFrame(reasoningRafRef.current);
          reasoningRafRef.current = null;
        }
      }
    },
    [
      prompt,
      images,
      isGenerating,
      provider,
      messages,
      stlObjectUrl,
      reasoningEffort,
      sessionId,
      setParamValues,
      auth.isConnected,
      authHeaders,
      chatSessionId,
      uploadModelArtifacts,
    ],
  );

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsGenerating(false);
    setStreamReasoning("");
    reasoningBufferRef.current = "";
    if (reasoningRafRef.current) {
      cancelAnimationFrame(reasoningRafRef.current);
      reasoningRafRef.current = null;
    }

    const idx = assistantMessageIdRef.current;
    setMessages((prev) => {
      const next = [...prev];
      if (idx !== null && next[idx]) {
        const msg = next[idx];
        next[idx] = {
          ...msg,
          content: msg.content || 'Generation stopped.',
          warning: 'Generation stopped by you.',
          steps: (msg.steps || []).map((step) =>
            step.status === 'running'
              ? { ...step, status: 'error' as const, detail: 'Stopped by user' }
              : step,
          ),
        };
      } else {
        next.push({
          role: 'assistant',
          content: 'Generation stopped.',
          warning: 'Generation stopped by you.',
          timestamp: Date.now(),
        });
      }
      return next;
    });
  }, [
    setIsGenerating,
    setStreamReasoning,
    setMessages,
    reasoningBufferRef,
    reasoningRafRef,
    assistantMessageIdRef,
  ]);

  const handleClarificationSubmit = useCallback(
    (answers: string, answerList: { question: string; answer: string }[]) => {
      const lastUserMsg = [...messages]
        .reverse()
        .find((m) => m.role === "user");
      if (!lastUserMsg) return;
      setMessages((prev) => [
        ...prev.filter((m) => !m.clarification),
        {
          role: "user",
          content: answers,
          clarificationAnswers: answerList,
          timestamp: Date.now(),
        },
      ]);
      handleGenerate(answers, lastUserMsg.content, answerList);
    },
    [handleGenerate, messages],
  );

  const handleEdit = useCallback(
    (index: number) => {
      const msg = messages[index];
      if (msg.role !== "assistant") return;
      let prevUserMsg: Message | null = null;
      for (let i = index - 1; i >= 0; i--) {
        if (messages[i].role === "user") {
          prevUserMsg = messages[i];
          break;
        }
      }
      setEditingMessageIndex(index);
      setEditOriginalPrompt(prevUserMsg?.content || "previous design");
    },
    [messages],
  );

  const handleEditSubmit = useCallback(
    (editPrompt: string) => {
      setEditingMessageIndex(null);
      handleGenerate(undefined, editPrompt, undefined, true);
    },
    [handleGenerate],
  );

  const handleRetry = useCallback(
    (index: number) => {
      const msg = messages[index];
      if (msg.role !== "assistant") return;
      let prevUserMsg: Message | null = null;
      for (let i = index - 1; i >= 0; i--) {
        if (messages[i].role === "user") {
          prevUserMsg = messages[i];
          break;
        }
      }
      if (prevUserMsg) {
        handleGenerate(undefined, prevUserMsg.content);
      }
    },
    [messages, handleGenerate],
  );

  const handleNewTask = useCallback(() => {
    if (messages.length > 0 && chatSessionId && auth.isConnected) {
      saveCurrentSession();
    }
    setMessages([]);
    setParameters({});
    setCurrentCode("");
    setStlUrl(null);
    setStlBase64(undefined);
    setStepBase64(undefined);
    replaceGlbBase64(undefined);
    applyDesign(null);
    if (stlObjectUrl) URL.revokeObjectURL(stlObjectUrl);
    setStlObjectUrl(null);
    store.setIterations([]);
    store.setActiveIterationId(null);
    store.setPreviewIteration(null);
    store.setPreviewStlUrl(null);
    store.setPreviewLoadingId(null);
    store.setRewindTarget(null);
    store.setIterationError(null);
    setPrompt("");
    setImages([]);
    setStreamReasoning("");
    setExportFilename("model");
    setSnapshots({});
    setDimViews({});
    setInspection(null);
    setValidationContract(null);
    setSessionId(undefined);
    setEditingMessageIndex(null);
    setChatSessionId(null);
    chatSessionIdRef.current = null;
    store.setChatMountKey((k) => k + 1);
    setLatestMessageOrder(null);
    setHasUnsavedParamIteration(false);
    setModelStorageStatus(null);
    setRootHashes(null);
    setTxSeqs(null);
    store.setArtifacts(null);
    store.setStorageBackend(null);
    setRootHashesLoading(false);
    resetParams();
    sidebarManuallyToggled.current = false;
    setSidebarOpen(true);
  }, [
    messages,
    chatSessionId,
    auth.isConnected,
    stlObjectUrl,
    saveCurrentSession,
    resetParams,
  ]);

  return {
    handleGenerate,
    handleStop,
    handleClarificationSubmit,
    handleEdit,
    handleEditSubmit,
    handleRetry,
    handleNewTask,
  };
}
