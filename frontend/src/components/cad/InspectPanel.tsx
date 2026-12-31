import { Box, CheckCircle, ChevronRight, Code2, Download, Images, Save, ShieldCheck, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { AppStore } from "@/hooks/useAppStore";
import { PARAM_PHASES } from "@/lib/constants";
import { normalizeParameters, parameterDefaults } from "@/lib/iterations";
import { ParameterPanel } from "@/components/cad/ParameterPanel";
import { PartsPanel } from "@/components/cad/PartsPanel";
import { ExportSection } from "@/components/cad/ExportSection";
import { CodeSection } from "@/components/cad/CodeSection";
import { SnapshotGallery } from "@/components/cad/SnapshotGallery";
import { InspectionPanel } from "@/components/cad/InspectionPanel";
import { ProgressiveFluxLoader } from "@/components/ui/progressive-flux-loader";
import { Shimmer } from "@/components/ui/shimmer";

interface InspectPanelProps {
  store: AppStore;
  onStoreIteration: () => void;
}

/**
 * A flat list section in the BitChord sidebar idiom: a quiet monochrome glyph,
 * a 15/20 title, a muted trailing count and a disclosures chevron. The active
 * section gets the sidebar's subtle row wash and key-coloured glyph.
 */
function InspectSection({
  icon: Icon,
  label,
  value,
  expanded,
  onToggle,
  children,
}: {
  icon: LucideIcon;
  label: string;
  value?: string;
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <section className="border-b border-white/[0.06] last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className={`group/row flex h-10 w-full items-center gap-3 rounded-[9px] px-2 text-left transition-colors duration-150 ${
          expanded ? "bg-white/[0.06]" : "hover:bg-white/[0.04]"
        }`}
      >
        <Icon
          size={18}
          strokeWidth={1.8}
          className={`shrink-0 transition-colors duration-150 ${
            expanded ? "text-key" : "text-white/50 group-hover/row:text-white/80"
          }`}
        />
        <span className="min-w-0 flex-1 truncate text-[15px] font-medium leading-5 text-white">
          {label}
        </span>
        {value != null && (
          <span className="shrink-0 text-[12px] leading-[15px] tabular-nums text-white/40">
            {value}
          </span>
        )}
        <ChevronRight
          size={16}
          strokeWidth={1.8}
          className={`shrink-0 transition-[transform,color] duration-200 ${
            expanded ? "rotate-90 text-white/50" : "text-white/25"
          }`}
        />
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="pb-3 pt-1">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/**
 * Numeric top-level assignments in generated code. Stored versions keep their
 * live parameter values in the source (schema defaults are generation-time),
 * so we read the values back out for the preview.
 */
function extractParamValues(code: string): Record<string, number> {
  const values: Record<string, number> = {};
  const re = /^([A-Za-z_]\w*)\s*=\s*(-?\d+(?:\.\d+)?)\s*(?:#.*)?$/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(code)) !== null) {
    const n = Number(match[2]);
    if (Number.isFinite(n)) values[match[1]] = n;
  }
  return values;
}

/**
 * The right rail — a quietly styled inspector list in the BitChord sidebar
 * idiom: plain 17/22 title identical to Conversation, monochrome line icons,
 * flat hairline-separated sections, and content-forward rows.
 */
export function InspectPanel({ store, onStoreIteration }: InspectPanelProps) {
  const {
    inspection,
    previewIteration,
    inspectExpanded,
    setInspectExpanded,
    snapshots,
    snapshotsExpanded,
    setSnapshotsExpanded,
    parameters,
    parametersExpanded,
    setParametersExpanded,
    paramValues,
    handleParamChange,
    isParamUpdating,
    paramError,
    hasUnsavedParamIteration,
    currentCode,
    isStoringIteration,
    chatSessionId,
    latestMessageOrder,
    modelStorageStatus,
    sessionLoading,
    stlBase64,
    stepBase64,
    glbBase64,
    design,
    appearanceOverrides,
    setAppearanceOverrides,
    selectedPart,
    setSelectedPart,
    partsExpanded,
    setPartsExpanded,
    exportFilename,
    setExportFilename,
    rootHashes,
    artifacts,
    activeIterationId,
    authHeaders,
    exportExpanded,
    setExportExpanded,
    codeExpanded,
    setCodeExpanded,
  } = store;

  const pv = previewIteration;
  const isPreviewing = !!pv;

  const shownParameters = pv ? normalizeParameters(pv.parameters) : parameters;
  const shownCode = pv ? pv.code ?? "" : currentCode;
  const shownParamValues = pv
    ? { ...parameterDefaults(shownParameters), ...extractParamValues(shownCode) }
    : paramValues;
  const shownStlBase64 = pv ? pv.stlBase64 : stlBase64;
  const shownStepBase64 = pv ? pv.stepBase64 : stepBase64;
  const shownGlbBase64 = pv ? pv.glbBase64 : glbBase64;
  const shownDesign = pv ? pv.design ?? null : design;
  const shownAppearance: Record<string, string> = pv
    ? shownDesign?.appearance ?? {}
    : appearanceOverrides;
  const shownInspection = pv ? pv.inspection ?? null : inspection;
  const shownSnapshots: Record<string, string> = pv ? pv.snapshots ?? {} : snapshots;
  const shownRootHashes = pv ? pv.rootHashes : rootHashes;
  const shownArtifacts = pv ? pv.artifacts ?? null : artifacts;
  const shownModelId = pv ? pv.id : activeIterationId;

  const hasInspection = shownInspection != null;
  const hasSnapshots = Object.keys(shownSnapshots).length > 0;
  const hasParameters = Object.keys(shownParameters).length > 0;
  const shownParts = shownDesign?.parts ?? [];
  const hasParts = shownParts.length > 0;
  const hasExport = !!(shownStlBase64 || shownStepBase64 || shownGlbBase64 || shownArtifacts?.stl || shownArtifacts?.step || shownArtifacts?.glb);
  const hasCode = !!shownCode;
  const isEmpty = !hasParameters && !hasCode;

  const storageOk = !!modelStorageStatus && /complete|stored|success/i.test(modelStorageStatus);
  const issueCount = shownInspection
    ? (shownInspection.errors?.length ?? 0) + (shownInspection.warnings?.length ?? 0)
    : 0;
  const validationLabel = hasInspection
    ? shownInspection?.errors?.length
      ? "Issues"
      : issueCount > 0
        ? "Warnings"
        : undefined
    : undefined;

  if (sessionLoading) {
    return (
      <div className="relative flex h-full flex-col" role="status" aria-label="Loading inspection">
        <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
          <h2 className="type-title-2-emphasized text-[color:var(--systemPrimary)]">Inspect</h2>
        </div>
        <div className="chat-scroll flex-1 overflow-y-auto px-3 pb-5">
          <div className="space-y-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="rounded-[9px] px-2 py-2">
                <div className="flex h-6 items-center gap-3">
                  <Shimmer className="h-[18px] w-[18px] rounded-[5px]" />
                  <Shimmer className="h-3.5 w-28" />
                  <Shimmer className="ml-auto h-3 w-10" />
                </div>
                {i === 1 && (
                  <div className="mt-2 space-y-2 px-1">
                    {[0, 1, 2].map((j) => (
                      <div key={j} className="flex items-center gap-2.5 py-1">
                        <Shimmer className="h-5 w-5 rounded-full" />
                        <div className="flex-1 space-y-1.5">
                          <Shimmer className="h-3 w-[42%]" />
                          <Shimmer className="h-2.5 w-[64%]" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full flex-col">
      {/* Plain panel title — identical metrics to Conversation. */}
      <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <h2 className="type-title-2-emphasized text-[color:var(--systemPrimary)]">Inspect</h2>
      </div>

      <div className="chat-scroll flex-1 overflow-y-auto px-3 pb-5">
        <div className="flex flex-col">
          {/* Validation / overview */}
          {hasInspection && (
            <InspectSection
              icon={ShieldCheck}
              label="Validation"
              value={validationLabel}
              expanded={inspectExpanded}
              onToggle={() => setInspectExpanded(!inspectExpanded)}
            >
              <InspectionPanel inspection={shownInspection!} />
            </InspectSection>
          )}

          {/* Parts */}
          {hasParts && (
            <InspectSection
              icon={Box}
              label="Parts"
              value={`${shownParts.length}`}
              expanded={partsExpanded}
              onToggle={() => setPartsExpanded(!partsExpanded)}
            >
              <PartsPanel
                parts={shownParts}
                appearance={shownAppearance}
                selectedPart={selectedPart}
                onSelectPart={setSelectedPart}
                onColorChange={(name, hex) => {
                  if (isPreviewing) return;
                  const base = shownParts.find((p) => p.name === name)?.color?.toLowerCase();
                  setAppearanceOverrides((prev) => {
                    const next = { ...prev };
                    if (base && hex.toLowerCase() === base) delete next[name];
                    else next[name] = hex.toLowerCase();
                    return next;
                  });
                }}
                readOnly={isPreviewing}
              />
            </InspectSection>
          )}

          {/* Snapshots */}
          {hasSnapshots && (
            <InspectSection
              icon={Images}
              label="Snapshots"
              value={`${
                Object.keys(shownSnapshots).filter(
                  (k) => shownSnapshots[k] && !shownSnapshots[k].includes("error"),
                ).length
              }`}
              expanded={snapshotsExpanded}
              onToggle={() => setSnapshotsExpanded(!snapshotsExpanded)}
            >
              <SnapshotGallery snapshots={shownSnapshots} />
            </InspectSection>
          )}

          {/* Parameters */}
          {hasParameters && (
            <InspectSection
              icon={SlidersHorizontal}
              label="Parameters"
              value={`${Object.keys(shownParameters).length}`}
              expanded={parametersExpanded}
              onToggle={() => setParametersExpanded(!parametersExpanded)}
            >
              <div className="px-1.5 pb-1 pt-0.5">
                <div className={isPreviewing ? "pointer-events-none opacity-60" : undefined}>
                  <ParameterPanel
                    parameters={shownParameters}
                    values={shownParamValues}
                    onChange={handleParamChange}
                  />
                </div>
                {isPreviewing && (
                  <p className="mt-2.5 px-1 type-callout text-white/40">
                    Read-only while previewing v{pv?.version}
                  </p>
                )}
                {isParamUpdating && (
                  <div className="mt-3 px-1">
                    <ProgressiveFluxLoader
                      phases={PARAM_PHASES}
                      showLabel={false}
                      barClassName="h-1.5"
                      className="gap-0"
                    />
                  </div>
                )}
                {paramError && (
                  <div className="mx-1 mt-2 flex items-start gap-2 rounded-[9px] border border-[#FF453A]/20 bg-[#FF453A]/[0.07] px-3 py-2 type-callout leading-snug text-[#FF453A]">
                    {paramError}
                  </div>
                )}
                {hasUnsavedParamIteration && !isPreviewing && currentCode && (
                  <button
                    type="button"
                    onClick={onStoreIteration}
                    disabled={
                      isStoringIteration ||
                      !chatSessionId ||
                      latestMessageOrder === null
                    }
                    className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-full bg-key px-4 type-body-emphasized text-white transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {isStoringIteration ? (
                      <span>Starting storage...</span>
                    ) : (
                      "Store this iteration"
                    )}
                  </button>
                )}
                {modelStorageStatus && !isPreviewing && (
                  <div
                    className={`mx-1 mt-2 flex items-start gap-1.5 type-callout ${
                      storageOk ? "text-white/55" : "text-white/35"
                    }`}
                  >
                    {storageOk && <CheckCircle className="mt-[1px] h-3.5 w-3.5 shrink-0 text-[#30D158]" />}
                    <span>{modelStorageStatus}</span>
                  </div>
                )}
              </div>
            </InspectSection>
          )}

          {/* Export */}
          {hasExport && (
            <InspectSection
              icon={Download}
              label="Export"
              expanded={exportExpanded}
              onToggle={() => setExportExpanded(!exportExpanded)}
            >
              <ExportSection
                stlBase64={shownStlBase64}
                stepBase64={shownStepBase64}
                glbBase64={shownGlbBase64}
                exportFilename={exportFilename}
                setExportFilename={setExportFilename}
                rootHashStl={shownRootHashes?.stl}
                rootHashStep={shownRootHashes?.step}
                rootHashGlb={shownRootHashes?.glb}
                modelId={shownModelId ?? undefined}
                artifacts={shownArtifacts}
                authHeaders={authHeaders}
                colorOverrides={isPreviewing ? undefined : appearanceOverrides}
                currentCode={shownCode}
                paramValues={shownParamValues}
              />
            </InspectSection>
          )}

          {/* Generated Code */}
          {hasCode && (
            <InspectSection
              icon={Code2}
              label="Generated Code"
              value={`${shownCode.split("\n").length}`}
              expanded={codeExpanded}
              onToggle={() => setCodeExpanded(!codeExpanded)}
            >
              <CodeSection code={shownCode} />
            </InspectSection>
          )}
        </div>

        {/* Empty State */}
        {isEmpty && (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="mb-3 grid h-10 w-10 place-items-center rounded-full bg-white/[0.05] ring-1 ring-white/[0.06]">
              <Box size={18} strokeWidth={1.8} className="text-white/40" />
            </div>
            <p className="type-callout leading-[18px] text-white/40">
              Generate a model to see parameters and code
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
