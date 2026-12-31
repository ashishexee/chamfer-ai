import { AlertTriangle, Box, CheckCircle, ChevronRight, Code2, Download, Images, Save, SlidersHorizontal, XCircle } from "lucide-react";
import type { ElementType } from "react";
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
 * A BitChord-settings-style group: a 52px row with a coloured 24px icon tile,
 * a 15/20 title, a trailing value and a chevron, then the expanded content
 * under a 0.5px hairline inset to the text column (52px).
 */
function SettingsGroup({
  icon: Icon,
  color,
  label,
  value,
  expanded,
  onToggle,
  children,
}: {
  icon: ElementType;
  color: string;
  label: string;
  value?: string;
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[14px] bg-white/[0.05] shadow-card ring-1 ring-white/10">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="group/row flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-white/[0.04]"
      >
        <span
          className="grid size-6 shrink-0 place-items-center rounded-[6px] text-white shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.22)]"
          style={{ backgroundColor: color }}
        >
          <Icon size={15} strokeWidth={2.1} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-medium leading-5 text-white">
          {label}
        </span>
        {value != null && (
          <span className="shrink-0 text-[14px] leading-5 text-[color:var(--systemSecondary)]">
            {value}
          </span>
        )}
        <ChevronRight
          className={`h-4 w-4 shrink-0 transition-[transform,color] duration-200 group-hover/row:text-key ${
            expanded ? "rotate-90 text-key" : "text-white/40"
          }`}
        />
      </button>
      {expanded && (
        <>
          <div className="ml-[52px] h-px bg-white/10" />
          {children}
        </>
      )}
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
 * The full right panel — page title, grouped settings-style sections, and the
 * empty state. Mirrors BitChord's settings sheet: coloured icon tiles,
 * grouped 14px cards, trailing values and inset hairlines.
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

  if (sessionLoading) {
    return (
      <div className="relative flex h-full flex-col" role="status" aria-label="Loading inspection">
        <div className="flex shrink-0 items-center px-5 pb-2 pt-5">
          <h2 className="type-title-2-emphasized text-[color:var(--systemPrimary)]">Inspect</h2>
        </div>
        <div className="chat-scroll flex-1 overflow-y-auto px-4 pb-5 pt-1">
          <div className="space-y-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="rounded-[14px] bg-white/[0.05] p-4 shadow-card ring-1 ring-white/10">
                <div className="flex items-center gap-3">
                  <Shimmer className="h-6 w-6 rounded-[6px]" />
                  <Shimmer className="h-4 w-24" />
                  <Shimmer className="ml-auto h-3 w-12" />
                </div>
                {i < 2 && (
                  <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3">
                    <Shimmer className="h-3 w-[85%]" />
                    <Shimmer className="h-3 w-[60%]" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const issueCount = shownInspection
    ? (shownInspection.errors?.length ?? 0) + (shownInspection.warnings?.length ?? 0)
    : 0;
  const hasErrors = !!shownInspection?.errors?.length;

  return (
    <div className="relative flex h-full flex-col">
      {/* Page title — BitChord settings' 17/22 emphasized header */}
      <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-5">
        <button
          type="button"
          onClick={() => setInspectExpanded(!inspectExpanded)}
          aria-expanded={inspectExpanded}
          className="group/title flex min-w-0 items-center gap-1.5 text-left"
        >
          <h2 className="type-title-2-emphasized text-[color:var(--systemPrimary)]">Inspect</h2>
          <ChevronRight
            className={`h-4 w-4 shrink-0 transition-[transform,color] duration-200 group-hover/title:text-key ${
              inspectExpanded ? "rotate-90 text-key" : "text-white/40"
            }`}
          />
        </button>

        {hasInspection && issueCount > 0 ? (
          <span className="flex shrink-0 items-center gap-1.5 pt-0.5">
            {hasErrors ? (
              <>
                <XCircle className="h-3.5 w-3.5 text-[#FF453A]" />
                <span className="type-callout-emphasized text-[#FF453A]">Issues</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-3.5 w-3.5 text-[#FFD60A]" />
                <span className="type-callout-emphasized text-[#FFD60A]">Warnings</span>
              </>
            )}
          </span>
        ) : hasInspection ? (
          <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#30D158]/[0.12] px-2.5 py-1 ring-1 ring-[#30D158]/20">
            <CheckCircle className="h-3.5 w-3.5 text-[#30D158]" />
            <span className="type-callout-emphasized text-[#30D158]">Valid</span>
          </span>
        ) : null}
      </div>

      <div className="chat-scroll flex-1 overflow-y-auto px-4 pb-5 pt-1">
        <div className="space-y-3">
          {/* Inspection */}
          {hasInspection && inspectExpanded && (
            <section className="overflow-hidden rounded-[14px] bg-white/[0.05] shadow-card ring-1 ring-white/10">
              <InspectionPanel inspection={shownInspection!} />
            </section>
          )}

          {/* Parts */}
          {hasParts && (
            <SettingsGroup
              icon={Box}
              color="#0A84FF"
              label="Parts"
              value={`${shownParts.length} ${shownParts.length === 1 ? "part" : "parts"}`}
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
            </SettingsGroup>
          )}

          {/* Snapshots */}
          {hasSnapshots && (
            <SettingsGroup
              icon={Images}
              color="#BF5AF2"
              label="Snapshots"
              value={`${
                Object.keys(shownSnapshots).filter(
                  (k) => shownSnapshots[k] && !shownSnapshots[k].includes("error"),
                ).length
              } views`}
              expanded={snapshotsExpanded}
              onToggle={() => setSnapshotsExpanded(!snapshotsExpanded)}
            >
              <SnapshotGallery snapshots={shownSnapshots} />
            </SettingsGroup>
          )}

          {/* Parameters */}
          {hasParameters && (
            <SettingsGroup
              icon={SlidersHorizontal}
              color="#FF9F0A"
              label="Parameters"
              value={`${Object.keys(shownParameters).length} params`}
              expanded={parametersExpanded}
              onToggle={() => setParametersExpanded(!parametersExpanded)}
            >
              <div className="px-4 pb-4 pt-1">
                <div className={isPreviewing ? "pointer-events-none opacity-60" : undefined}>
                  <ParameterPanel
                    parameters={shownParameters}
                    values={shownParamValues}
                    onChange={handleParamChange}
                  />
                </div>
                {isPreviewing && (
                  <p className="mt-2.5 type-callout text-white/60">
                    Read-only while previewing v{pv?.version}
                  </p>
                )}
                {isParamUpdating && (
                  <div className="mt-3">
                    <ProgressiveFluxLoader
                      phases={PARAM_PHASES}
                      showLabel={false}
                      barClassName="h-1.5"
                      className="gap-0"
                    />
                  </div>
                )}
                {paramError && (
                  <div className="mt-2 flex items-start gap-2 rounded-[12px] border border-[#FF453A]/20 bg-[#FF453A]/[0.07] px-3 py-2 type-callout leading-snug text-[#FF453A]">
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
                    className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-full bg-key px-4 type-body-emphasized text-white transition-colors duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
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
                    className={`mt-2 flex items-center gap-1.5 rounded-[10px] px-3 py-2 type-callout ring-1 ${
                      storageOk
                        ? "bg-[#30D158]/[0.10] text-[#30D158] ring-[#30D158]/20"
                        : "bg-white/[0.05] text-white/60 ring-white/10"
                    }`}
                  >
                    {storageOk && <CheckCircle className="h-3.5 w-3.5 shrink-0" />}
                    <span>{modelStorageStatus}</span>
                  </div>
                )}
              </div>
            </SettingsGroup>
          )}

          {/* Export */}
          {hasExport && (
            <SettingsGroup
              icon={Download}
              color="#30D158"
              label="Export"
              value="STL · STEP · GLB"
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
            </SettingsGroup>
          )}

          {/* Generated Code */}
          {hasCode && (
            <SettingsGroup
              icon={Code2}
              color="#5E5CE6"
              label="Generated Code"
              value={shownCode ? `${shownCode.split("\n").length} lines` : undefined}
              expanded={codeExpanded}
              onToggle={() => setCodeExpanded(!codeExpanded)}
            >
              <CodeSection code={shownCode} />
            </SettingsGroup>
          )}
        </div>

        {/* Empty State */}
        {isEmpty && (
          <div className="flex flex-1 items-center justify-center px-6 py-12">
            <div className="max-w-[220px] text-center">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-[14px] bg-white/[0.05] p-3 ring-1 ring-white/10">
                <svg
                  className="h-full w-full text-key"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9.75 3.104v5.714a2.25 2.25 0 0 1-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 0 1 4.5 0m0 0v5.714a2.25 2.25 0 0 0 .659 1.591L19 14.5M14.25 3.104c.251.023.501.05.75.082M19 14.5l-2.47 2.47a2.25 2.25 0 0 1-1.59.659H9.06a2.25 2.25 0 0 1-1.591-.659L5 14.5m14 0V17a2.25 2.25 0 0 1-2.25 2.25H7.25A2.25 2.25 0 0 1 5 17v-2.5"
                  />
                </svg>
              </div>
              <p className="type-callout leading-[18px] text-white/60">
                Generate a model to see parameters and code
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
