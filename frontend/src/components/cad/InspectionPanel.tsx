import { Check, CheckCircle, AlertTriangle, XCircle, Eye, EyeOff } from 'lucide-react';
import type { InspectionData } from '@/types';

interface InspectionPanelProps {
  inspection: InspectionData;
}

function formatVolume(v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1000) return Math.round(v).toLocaleString('en-US');
  if (v === 0) return '0';
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

function formatDim(s: number): string {
  if (!Number.isFinite(s)) return '—';
  return String(Number(s.toFixed(2)));
}

export function InspectionPanel({ inspection }: InspectionPanelProps) {
  const diagnosticFlags = [
    ...(inspection.diagnostics?.sliver_flags || []),
    ...(inspection.diagnostics?.self_intersection_advisory || []),
  ];
  const errors = Array.from(new Set(inspection.errors || []));
  const warnings = Array.from(new Set([...(inspection.warnings || []), ...diagnosticFlags]));
  const hasErrors = errors.length > 0;
  const hasWarnings = warnings.length > 0;
  const qa = inspection.qa;
  const qaFailed = qa?.enabled === true && qa.passed === false;
  const isClean =
    inspection.is_valid !== false &&
    inspection.brep_valid !== false &&
    inspection.is_watertight !== false &&
    inspection.mesh_manifold !== false &&
    !hasErrors &&
    !hasWarnings &&
    !qaFailed &&
    inspection.all_clear !== false;

  const invalid = inspection.is_valid === false;
  const status = invalid
    ? { text: 'Invalid geometry', dot: 'bg-[#FF453A]', cls: 'text-[#FF453A]' }
    : isClean
      ? { text: 'Valid solid', dot: 'bg-[#30D158]', cls: 'text-[#30D158]' }
      : hasErrors
        ? { text: 'Validation errors', dot: 'bg-[#FF453A]', cls: 'text-[#FF453A]' }
        : { text: 'Needs review', dot: 'bg-[#FFD60A]', cls: 'text-[#FFD60A]' };

  const visionChecking = inspection.visionChecking;
  const visionVerified = inspection.visionVerified;
  const visionFeedback = inspection.visionFeedback;
  const hasVision = visionVerified !== undefined || visionChecking;

  const size = inspection.bounding_box?.size;
  const betti = inspection.topology?.betti;

  const metrics = [
    { label: 'Volume', value: formatVolume(inspection.volume || 0), unit: 'mm³' },
    { label: 'Faces', value: String(inspection.face_count || 0) },
    { label: 'Edges', value: String(inspection.edge_count || 0) },
  ];

  const checks: Array<{ label: string; ok: boolean }> = [];
  if (inspection.brep_valid !== undefined) checks.push({ label: 'B-rep', ok: inspection.brep_valid });
  if (inspection.is_watertight !== undefined) checks.push({ label: 'Watertight', ok: inspection.is_watertight });
  if (inspection.mesh_manifold !== undefined) checks.push({ label: 'Manifold', ok: inspection.mesh_manifold });
  if (inspection.is_valid !== undefined && inspection.brep_valid === undefined) {
    checks.push({ label: 'Valid', ok: inspection.is_valid });
  }

  return (
    <div className="flex flex-col gap-3 px-4 pb-4 pt-2">
      {/* Quiet status line */}
      {size && (
        <div className="flex items-center gap-2">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.dot}`} />
          <span className={`text-[12px] font-medium ${status.cls}`}>
            {status.text}
          </span>
        </div>
      )}

      {/* Geometry summary card */}
      {size && (
        <div className="overflow-hidden rounded-[12px] bg-white/[0.04] ring-1 ring-white/[0.07]">
          <div className="flex items-start justify-between gap-3 px-3.5 pb-3 pt-3.5">
            <div>
              <div className="text-[11px] font-medium uppercase leading-none tracking-[0.08em] text-white/60">
                Dimensions
              </div>
              <div className="mt-2 font-display text-[20px] font-semibold leading-none tabular-nums text-white">
                {size.map((s, i) => (
                  <span key={i}>
                    {i > 0 && (
                      <span className="mx-1.5 text-[12px] font-normal text-white/40">×</span>
                    )}
                    {formatDim(s)}
                  </span>
                ))}
                <span className="ml-1.5 text-[11px] font-normal tracking-normal text-white/60">
                  mm
                </span>
              </div>
            </div>
            {inspection.shape_type && (
              <span className="mt-0.5 rounded-full bg-white/[0.06] px-2 py-1 font-mono text-[10px] uppercase leading-none tracking-[0.06em] text-white/60">
                {inspection.shape_type}
              </span>
            )}
          </div>

          <div className="grid grid-cols-[1.35fr_1fr_1fr] border-t border-white/10">
            {metrics.map((m, i) => (
              <div
                key={m.label}
                className={`min-w-0 px-3 py-2.5 ${i > 0 ? 'border-l border-white/10' : ''}`}
              >
                <div className="text-[10px] font-medium uppercase leading-none tracking-[0.08em] text-white/60">
                  {m.label}
                </div>
                <div className="mt-1.5 whitespace-nowrap font-display text-[13px] font-semibold tabular-nums leading-none text-white">
                  {m.value}
                  {m.unit && (
                    <span className="ml-1 text-[10px] font-normal tracking-normal text-white/60">
                      {m.unit}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {(inspection.solid_count !== undefined ||
            (inspection.is_closed !== undefined && inspection.is_closed !== null)) && (
            <div className="flex items-center gap-4 border-t border-white/10 px-3.5 py-2 text-[11px] text-white/60">
              {inspection.solid_count !== undefined && (
                <span>
                  Solids{' '}
                  <span className="font-mono tabular-nums text-white/90">
                    {inspection.solid_count}
                  </span>
                </span>
              )}
              {inspection.is_closed !== undefined && inspection.is_closed !== null && (
                <span>
                  Closed{' '}
                  <span
                    className={`font-mono tabular-nums ${
                      inspection.is_closed ? 'text-white/90' : 'text-[#FF453A]'
                    }`}
                  >
                    {inspection.is_closed ? 'Yes' : 'No'}
                  </span>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Verification + topology facts, one quiet row */}
      {(checks.length > 0 || betti) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
          {checks.map((c) => (
            <span
              key={c.label}
              className={`inline-flex items-center gap-1 ${
                c.ok ? 'text-white/80' : 'text-[#FF453A]'
              }`}
            >
              {c.ok ? (
                <Check className="h-3 w-3 text-white" strokeWidth={2.5} />
              ) : (
                <XCircle className="h-3 w-3" />
              )}
              {c.label}
            </span>
          ))}
          {betti && (
            <span
              title="Betti numbers: b₀ = connected components, b₁ = through-holes / loops, b₂ = enclosed cavities"
              className="ml-auto font-mono text-[10px] tabular-nums text-white/40"
            >
              b₀ {betti.b0} · b₁ {betti.b1} · b₂ {betti.b2}
            </span>
          )}
        </div>
      )}

      {/* Reference-free topology QA (optional contract) */}
      {qa?.enabled && (
        <div
          className={`rounded-xl border px-3 py-2.5 text-[11px] ${
            qa.passed
              ? 'border-white/10 bg-white/[0.05] text-white/60'
              : 'border-[#E6C15A]/20 bg-[#E6C15A]/[0.06] text-[#E6C15A]'
          }`}
        >
          <div className="mb-1.5 flex items-center gap-1.5 font-medium">
            {qa.passed ? (
              <CheckCircle className="h-3 w-3 text-white" />
            ) : (
              <AlertTriangle className="h-3 w-3" />
            )}
            <span>
              Topology QA{' '}
              {qa.passed
                ? 'passed'
                : invalid
                  ? 'unavailable — model is not a valid solid'
                  : 'mismatch (valid solid; topology differs)'}
            </span>
          </div>
          <div className="space-y-0.5 font-mono text-[10px]">
            {(qa.checks || []).map((check) => (
              <div key={check.axis} className={check.passed ? 'opacity-65' : 'font-semibold'}>
                {check.axis}: expected {check.expected}, actual {check.actual}
                {check.passed ? ' ✓' : ' ✗'}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Errors */}
      {hasErrors && (
        <div className="space-y-1.5">
          {errors.map((err, i) => (
            <div
              key={i}
              className="flex items-start gap-2 rounded-xl border border-[#FF453A]/20 bg-[#FF453A]/[0.07] px-3 py-2 text-[11px] leading-snug text-[#FF453A]"
            >
              <XCircle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* Warnings */}
      {hasWarnings && (
        <div className="space-y-1.5">
          {warnings.map((warn, i) => (
            <div
              key={i}
              className="flex items-start gap-2 rounded-xl border border-[#E6C15A]/20 bg-[#E6C15A]/[0.06] px-3 py-2 text-[11px] leading-snug text-[#E6C15A]"
            >
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{warn}</span>
            </div>
          ))}
        </div>
      )}

      {invalid && !hasVision && size && !hasErrors && (
        <div className="flex items-start gap-2 rounded-xl border border-[#FF453A]/20 bg-[#FF453A]/[0.07] px-3 py-2 text-[11px] leading-snug text-[#FF453A]">
          <XCircle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>Invalid solid — review validation errors before fabrication.</span>
        </div>
      )}
      {inspection.is_valid !== false && (hasWarnings || qaFailed) && !hasVision && (
        <div className="flex items-start gap-2 rounded-xl border border-[#E6C15A]/20 bg-[#E6C15A]/[0.06] px-3 py-2 text-[11px] leading-snug text-[#E6C15A]">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>
            {qaFailed && !hasWarnings
              ? 'Topology differs from the requested contract — review before fabrication.'
              : 'Validation warnings — review before fabrication.'}
          </span>
        </div>
      )}

      {/* Vision inspection status */}
      {hasVision && (
        <div className="space-y-1.5">
          {visionChecking && (
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-[11px] text-white/85">
              <Eye className="h-3 w-3 animate-pulse text-white" />
              <span>Visually inspecting rendered model...</span>
            </div>
          )}
          {visionVerified && !visionChecking && (
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-[11px] text-white/85">
              <Eye className="h-3 w-3 text-white" />
              <span>Vision-verified — model matches request</span>
            </div>
          )}
          {visionVerified === false && !visionChecking && (
            <div className="flex items-start gap-2 rounded-xl border border-[#E6C15A]/20 bg-[#E6C15A]/[0.06] px-3 py-2 text-[11px] leading-snug text-[#E6C15A]">
              <EyeOff className="mt-0.5 h-3 w-3 shrink-0" />
              <span>
                {visionFeedback || 'Vision check found issues — self-correcting...'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
