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
    ? { text: 'Invalid geometry', dot: 'bg-red-400', cls: 'text-red-400' }
    : isClean
      ? { text: 'Valid solid', dot: 'bg-emerald-400', cls: 'text-adam-text-primary' }
      : hasErrors
        ? { text: 'Validation errors', dot: 'bg-red-400', cls: 'text-red-400' }
        : { text: 'Needs review', dot: 'bg-yellow-400', cls: 'text-adam-text-primary' };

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
    <div className="flex flex-col gap-3 px-4 pb-4 pt-3">
      {/* Quiet status line */}
      {size && (
        <div className="flex items-center gap-2">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.dot}`} />
          <span className={`text-[11.5px] font-medium tracking-[-0.005em] ${status.cls}`}>
            {status.text}
          </span>
        </div>
      )}

      {/* Geometry summary card */}
      {size && (
        <div className="overflow-hidden rounded-xl border border-white/[0.055] bg-white/[0.018]">
          <div className="flex items-start justify-between gap-3 px-3.5 pb-2.5 pt-3">
            <div>
              <div className="text-[9px] font-medium uppercase tracking-[0.16em] text-adam-text-tertiary">
                Dimensions
              </div>
              <div className="mt-1 font-mono text-[17px] font-medium leading-none tracking-[-0.02em] tabular-nums text-adam-text-primary">
                {size.map((s, i) => (
                  <span key={i}>
                    {i > 0 && (
                      <span className="mx-1.5 text-[11px] font-normal text-adam-text-tertiary">×</span>
                    )}
                    {formatDim(s)}
                  </span>
                ))}
                <span className="ml-1.5 text-[10px] font-normal tracking-normal text-adam-text-tertiary">
                  mm
                </span>
              </div>
            </div>
            {inspection.shape_type && (
              <span className="mt-0.5 rounded-md bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-adam-text-tertiary">
                {inspection.shape_type}
              </span>
            )}
          </div>

          <div className="grid grid-cols-[1.35fr_1fr_1fr] border-t border-white/[0.05]">
            {metrics.map((m, i) => (
              <div
                key={m.label}
                className={`min-w-0 px-3 py-2.5 ${i > 0 ? 'border-l border-white/[0.05]' : ''}`}
              >
                <div className="text-[9px] font-medium uppercase tracking-[0.14em] text-adam-text-tertiary">
                  {m.label}
                </div>
                <div className="mt-0.5 whitespace-nowrap font-mono text-[12.5px] tabular-nums text-adam-text-primary">
                  {m.value}
                  {m.unit && (
                    <span className="ml-1 text-[9.5px] font-normal text-adam-text-tertiary">
                      {m.unit}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {(inspection.solid_count !== undefined ||
            (inspection.is_closed !== undefined && inspection.is_closed !== null)) && (
            <div className="flex items-center gap-4 border-t border-white/[0.05] bg-white/[0.01] px-3.5 py-1.5 text-[10px] text-adam-text-tertiary">
              {inspection.solid_count !== undefined && (
                <span>
                  Solids{' '}
                  <span className="font-mono tabular-nums text-adam-text-secondary">
                    {inspection.solid_count}
                  </span>
                </span>
              )}
              {inspection.is_closed !== undefined && inspection.is_closed !== null && (
                <span>
                  Closed{' '}
                  <span
                    className={`font-mono ${
                      inspection.is_closed ? 'text-adam-text-secondary' : 'text-red-400'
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
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
          {checks.map((c) => (
            <span
              key={c.label}
              className={`inline-flex items-center gap-1 tracking-[-0.005em] ${
                c.ok ? 'text-adam-text-secondary' : 'text-red-400'
              }`}
            >
              {c.ok ? (
                <Check className="h-2.5 w-2.5 text-emerald-400" strokeWidth={2.5} />
              ) : (
                <XCircle className="h-2.5 w-2.5" />
              )}
              {c.label}
            </span>
          ))}
          {betti && (
            <span
              title="Betti numbers: b₀ = connected components, b₁ = through-holes / loops, b₂ = enclosed cavities"
              className="ml-auto font-mono text-[9.5px] tabular-nums text-adam-text-tertiary"
            >
              b₀ {betti.b0} · b₁ {betti.b1} · b₂ {betti.b2}
            </span>
          )}
        </div>
      )}

      {/* Reference-free topology QA (optional contract) */}
      {qa?.enabled && (
        <div
          className={`rounded-lg border px-2.5 py-2 text-[10px] ${
            qa.passed
              ? 'border-white/[0.06] bg-white/[0.015] text-adam-text-secondary'
              : 'border-yellow-400/15 bg-yellow-400/[0.04] text-yellow-400/95'
          }`}
        >
          <div className="mb-1 flex items-center gap-1.5 font-medium">
            {qa.passed ? (
              <CheckCircle className="h-3 w-3 text-emerald-400" />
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
          <div className="space-y-0.5 font-mono text-[9.5px]">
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
        <div className="space-y-1">
          {errors.map((err, i) => (
            <div
              key={i}
              className="flex items-start gap-1.5 rounded-lg border border-red-400/15 bg-red-400/[0.04] px-2.5 py-1.5 text-[10px] text-red-400/95"
            >
              <XCircle className="mt-0.5 h-3 w-3 shrink-0" />
              <span className="leading-snug">{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* Warnings */}
      {hasWarnings && (
        <div className="space-y-1">
          {warnings.map((warn, i) => (
            <div
              key={i}
              className="flex items-start gap-1.5 rounded-lg border border-yellow-400/15 bg-yellow-400/[0.04] px-2.5 py-1.5 text-[10px] text-yellow-400/95"
            >
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span className="leading-snug">{warn}</span>
            </div>
          ))}
        </div>
      )}

      {invalid && !hasVision && size && !hasErrors && (
        <div className="flex items-start gap-1.5 rounded-lg border border-red-400/15 bg-red-400/[0.04] px-2.5 py-1.5 text-[10px] text-red-400/95">
          <XCircle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>Invalid solid — review validation errors before fabrication.</span>
        </div>
      )}
      {inspection.is_valid !== false && (hasWarnings || qaFailed) && !hasVision && (
        <div className="flex items-start gap-1.5 rounded-lg border border-yellow-400/15 bg-yellow-400/[0.04] px-2.5 py-1.5 text-[10px] text-yellow-400/95">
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
            <div className="flex items-center gap-1.5 rounded-lg border border-adam-accent/15 bg-adam-accent/[0.04] px-2.5 py-1.5 text-[10px] text-adam-accent">
              <Eye className="h-3 w-3 animate-pulse" />
              <span>Visually inspecting rendered model...</span>
            </div>
          )}
          {visionVerified && !visionChecking && (
            <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.015] px-2.5 py-1.5 text-[10px] text-adam-text-secondary">
              <Eye className="h-3 w-3 text-emerald-400" />
              <span>Vision-verified — model matches request</span>
            </div>
          )}
          {visionVerified === false && !visionChecking && (
            <div className="flex items-start gap-1.5 rounded-lg border border-yellow-400/15 bg-yellow-400/[0.04] px-2.5 py-1.5 text-[10px] text-yellow-400/95">
              <EyeOff className="mt-0.5 h-3 w-3 shrink-0" />
              <span className="leading-snug">
                {visionFeedback || 'Vision check found issues — self-correcting...'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
