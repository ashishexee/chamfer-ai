/**
 * Pure helpers for turning CAD validation / inspection JSON into compact
 * model feedback and for ranking repair candidates.
 */

type AnyRecord = Record<string, any>;

function asArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string' && v.length > 0);
}

function uniqueStrings(...lists: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const item of asArray(list)) {
      if (!seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
  }
  return out;
}

function boolText(value: unknown): string {
  if (value === true) return 'true';
  if (value === false) return 'false';
  return 'unknown';
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function formatList(items: string[]): string {
  if (items.length === 0) return 'none';
  const shown = items.slice(0, 5).join('; ');
  return items.length > 5 ? `${shown}; ... (${items.length - 5} more)` : shown;
}

export function buildAutoValidationFeedback(validation: AnyRecord = {}, inspection: AnyRecord = {}): string {
  const v = validation || {};
  const i = inspection || {};
  const errors = uniqueStrings(v.errors, i.errors);
  const warnings = uniqueStrings(v.warnings, i.warnings);
  const valid = v.is_valid ?? i.is_valid;
  const watertight = v.is_watertight ?? i.is_watertight;
  const manifold = v.mesh_manifold ?? i.mesh_manifold ?? (i.topology?.betti ? true : undefined);

  const lines = [
    '### Auto-validation of output.step',
    `Valid:      ${boolText(valid)}`,
    `Watertight: ${boolText(watertight)}`,
    `Manifold:   ${boolText(manifold)}`,
    `Solids:     ${i.solid_count ?? 'unknown'}`,
    `Faces:      ${i.face_count ?? 'unknown'}`,
    `Volume:     ${(finiteNumber(v.volume) ?? finiteNumber(i.volume) ?? 0).toFixed(1)} mm³`,
  ];

  const bboxSize = i.bounding_box?.size ?? v.bounding_box?.size;
  if (Array.isArray(bboxSize) && bboxSize.length === 3) {
    const dimensions = bboxSize.map((dim) => (finiteNumber(dim) ?? 0).toFixed(1));
    lines.push(`BBox:       ${dimensions.join(' × ')} mm`);
  }

  const betti = i.topology?.betti ?? v.topology?.betti;
  if (betti && ['b0', 'b1', 'b2'].every((axis) => Number.isInteger(betti[axis]))) {
    lines.push(`Betti:      b0=${betti.b0}, b1=${betti.b1}, b2=${betti.b2}`);
  }

  lines.push(`Errors:     ${formatList(errors)}`);
  lines.push(`Warnings:   ${formatList(warnings)}`);
  return lines.join('\n');
}

export function hasValidationFailure(validation: AnyRecord = {}, inspection: AnyRecord = {}): boolean {
  const v = validation || {};
  const i = inspection || {};
  if (v.is_valid === false || i.is_valid === false) return true;
  return uniqueStrings(v.errors, i.errors).length > 0;
}

export function buildValidationRepairFeedback(validation: AnyRecord = {}, inspection: AnyRecord = {}): string {
  const v = validation || {};
  const i = inspection || {};
  const errors = uniqueStrings(v.errors, i.errors);
  const warnings = uniqueStrings(v.warnings, i.warnings);
  const failed = hasValidationFailure(v, i);
  if (!failed && errors.length === 0 && warnings.length === 0) return '';

  const parts: string[] = [];
  if (errors.length > 0) {
    parts.push('Geometry validation found errors:');
    for (const err of errors.slice(0, 10)) parts.push(`- ${err}`);
  }
  if (warnings.length > 0) {
    parts.push('Geometry inspection warnings (advisory unless listed above):');
    for (const warning of warnings.slice(0, 10)) parts.push(`- ${warning}`);
  }
  parts.push('', buildAutoValidationFeedback(v, i), '');
  parts.push('Fix the code and return the complete updated JSON.');
  return parts.join('\n');
}

function qaFailureCount(qa: AnyRecord | null | undefined): number {
  if (!qa || qa.enabled !== true || qa.passed !== false) return 0;
  if (Array.isArray(qa.checks)) {
    const failedChecks = qa.checks.filter((check: AnyRecord) => check?.passed === false).length;
    if (failedChecks > 0) return failedChecks;
  }
  if (Array.isArray(qa.failures) && qa.failures.length > 0) return qa.failures.length;
  return 1;
}

export function candidateRank(
  validation: AnyRecord = {},
  inspection: AnyRecord = {},
  qa?: AnyRecord | null,
): number {
  const v = validation || {};
  const i = inspection || {};
  const valid = v.is_valid === true && i.is_valid !== false;
  if (!valid) return -1;
  const warningCount = uniqueStrings(i.warnings, v.warnings).length;
  return 1000 - 10 * qaFailureCount(qa) - warningCount;
}

export function selectFeedbackImages(input: {
  supportsVision: boolean;
  lastErrorCategory: string;
  iso?: string;
}): string[] | undefined {
  if (!input.supportsVision || !input.iso) return undefined;
  if (input.lastErrorCategory !== 'GEOMETRY_FEEDBACK' && input.lastErrorCategory !== 'VISION_FIX') {
    return undefined;
  }
  const url = input.iso.startsWith('data:image/')
    ? input.iso
    : `data:image/png;base64,${input.iso}`;
  return [url];
}

export function selectBestCandidate<T extends { rank: number }>(
  best: T | null,
  current: T | null,
): T | null {
  if (!current || current.rank < 0) return best;
  if (!best || current.rank > best.rank) return current;
  return best;
}


