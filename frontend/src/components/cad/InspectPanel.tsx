import { ChevronRight, Save } from "lucide-react";
import { CheckCircle, AlertTriangle, XCircle } from "lucide-react";
import type { ReactNode } from "react";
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

interface InspectPanelProps {
  store: AppStore;
  onStoreIteration: () => void;
}

function SectionHeader({
  label,
  expanded,
  onToggle,
  count,
  right,
  className = "",
}: {
  label: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  count?: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div
      onClick={onToggle}
      className={`group flex cursor-pointer select-none items-center justify-between px-5 py-3 transition-colors duration-150 hover:bg-white/[0.05] ${className}`}
    >
      <div className="flex items-center gap-2">
        <ChevronRight
          className={`h-3.5 w-3.5 transition-[transform,color] duration-200 group-hover:text-[#FA586A] ${
            expanded ? "rotate-90 text-[#FA586A]" : "text-white/40"
          }`}
        />
        {label === "Inspect" ? (
          <span className="type-title-2-emphasized text-[color:var(--systemPrimary)]">{label}</span>
        ) : (
          <span className="type-subhead-emphasized uppercase leading-none tracking-[0.12em] text-white/60 opacity-80">
            {label}
          </span>
        )}
      </div>
      {right ?? (count != null && (
        <span className="text-[11px] font-normal tabular-nums text-white/40">{count}</span>
      ))}
    </div>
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
 * The full right panel — inspect, snapshots, parameters, export, code, and empty state.
 * Extracted from the ~250-line right panel section of App.tsx render.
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

  // While a stored version is previewed, the whole panel mirrors it; otherwise
  // it reflects the live working model.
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

  return (
    <div className="relative flex h-full flex-col bg-surface">
      {/* Inspect header */}
      <div className="border-b border-white/10">
        <SectionHeader
          label="Inspect"
          expanded={inspectExpanded}
          onToggle={() => setInspectExpanded(!inspectExpanded)}
          right={
            hasInspection && (shownInspection!.errors?.length || shownInspection!.warnings?.length) ? (
              <span className="flex items-center gap-1.5">
                {shownInspection!.errors && shownInspection!.errors.length > 0 ? (
                  <>
                    <XCircle className="h-3.5 w-3.5 text-[#FF453A]" />
                    <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#FF453A]">
                      Issues
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-[#E6C15A]" />
                    <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#E6C15A]">
                      Warnings
                    </span>
                  </>
                )}
              </span>
            ) : undefined
          }
        />
      </div>

      <div className="chat-scroll flex-1 overflow-y-auto">
        {/* Inspection */}
        {hasInspection && inspectExpanded && (
          <div className="border-b border-white/10">
            <InspectionPanel inspection={shownInspection!} />
          </div>
        )}

        {/* Parts */}
        {hasParts && (
          <div className="border-b border-white/10">
            <SectionHeader
              label="Parts"
              expanded={partsExpanded}
              onToggle={() => setPartsExpanded(!partsExpanded)}
              count={`${shownParts.length} parts`}
            />
            {partsExpanded && (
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
            )}
          </div>
        )}

        {/* Snapshots */}
        {hasSnapshots && (
          <div className="border-b border-white/10">
            <SectionHeader
              label="Snapshots"
              expanded={snapshotsExpanded}
              onToggle={() => setSnapshotsExpanded(!snapshotsExpanded)}
              count={`${
                Object.keys(shownSnapshots).filter(
                  (k) => shownSnapshots[k] && !shownSnapshots[k].includes("error"),
                ).length
              } views`}
            />
            {snapshotsExpanded && <SnapshotGallery snapshots={shownSnapshots} />}
          </div>
        )}

        {/* Parameters */}
        {hasParameters && (
          <div className="border-b border-white/10">
            <SectionHeader
              label="Parameters"
              expanded={parametersExpanded}
              onToggle={() => setParametersExpanded(!parametersExpanded)}
              count={`${Object.keys(shownParameters).length} params`}
            />
            {parametersExpanded && (
              <div className="px-4 pb-4">
                <div className={isPreviewing ? "pointer-events-none opacity-60" : undefined}>
                  <ParameterPanel
                    parameters={shownParameters}
                    values={shownParamValues}
                    onChange={handleParamChange}
                  />
                </div>
                {isPreviewing && (
                  <p className="mt-2.5 text-[11px] text-white/60">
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
                  <div className="mt-2 flex items-start gap-2 rounded-xl border border-[#FF453A]/20 bg-[#FF453A]/[0.07] px-3 py-2 text-[11px] leading-snug text-[#FF453A]">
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
                    className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-full bg-[#FA586A] px-4 type-body-emphasized text-white transition-colors duration-150 hover:bg-[#FF5F7A] disabled:cursor-not-allowed disabled:opacity-40"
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
                    className={`mt-2 flex items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] ring-1 ${
                      storageOk
                        ? "bg-white/[0.06] text-white/90 ring-white/[0.08]"
                        : "bg-white/[0.05] text-white/60 ring-white/[0.06]"
                    }`}
                  >
                    {storageOk && <CheckCircle className="h-3 w-3 shrink-0" />}
                    <span>{modelStorageStatus}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Export */}
        {hasExport && (
          <div className="border-b border-white/10">
            <SectionHeader
              label="Export"
              expanded={exportExpanded}
              onToggle={() => setExportExpanded(!exportExpanded)}
            />
            {exportExpanded && (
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
            )}
          </div>
        )}

        {/* Generated Code */}
        {hasCode && (
          <div className="border-b border-white/10">
            <SectionHeader
              label="Generated Code"
              expanded={codeExpanded}
              onToggle={() => setCodeExpanded(!codeExpanded)}
              count={shownCode ? `${shownCode.split("\n").length} lines` : undefined}
            />
            {codeExpanded && <CodeSection code={shownCode} />}
          </div>
        )}

        {/* Empty State */}
        {isEmpty && (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="max-w-[220px] text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.05] p-3">
                <svg
                  className="h-full w-full text-white/60"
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
              <p className="text-[13px] leading-[18px] text-white/60">
                Generate a model to see parameters and code
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
