/**
 * Reference-free topology QA contract helpers.
 *
 * The enhancer may emit an optional fenced JSON contract before the spec
 * sentinel. Only expected topology (Betti b0/b1/b2) is supported; absence or
 * ambiguity means no QA for that request.
 */

export interface ExpectedTopology {
  b0: number;
  b1: number;
  b2: number;
}

export interface ValidationContract {
  schema_version: 1;
  units: 'mm';
  expected_topology: ExpectedTopology | null;
}

export interface QaCheck {
  axis: 'b0' | 'b1' | 'b2';
  expected: number;
  actual: number;
  passed: boolean;
  message: string;
}

export interface QaResult {
  enabled: boolean;
  passed: boolean;
  checks: QaCheck[];
  failures: string[];
}

const CONTRACT_MARKER = /\n*###\s+VALIDATION CONTRACT\s*\n```(?:json)?\s*\n?([\s\S]*?)\n?```\s*/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCount(value: unknown, min: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min;
}

export function parseValidationContract(raw: unknown): ValidationContract | null {
  if (!isPlainObject(raw)) return null;
  if (raw.schema_version !== 1 || raw.units !== 'mm') return null;
  if (!('expected_topology' in raw)) return null;

  const expected = raw.expected_topology;
  if (expected === null) {
    return { schema_version: 1, units: 'mm', expected_topology: null };
  }
  if (!isPlainObject(expected)) return null;
  const { b0, b1, b2 } = expected;
  if (!isCount(b0, 1) || !isCount(b1, 0) || !isCount(b2, 0)) return null;
  return {
    schema_version: 1,
    units: 'mm',
    expected_topology: { b0, b1, b2 },
  };
}

export function extractValidationContract(enhancedSpec: string): {
  spec: string;
  contract: ValidationContract | null;
} {
  const specText = typeof enhancedSpec === 'string' ? enhancedSpec : '';
  const match = CONTRACT_MARKER.exec(specText);
  if (!match) {
    return { spec: specText, contract: null };
  }

  let contract: ValidationContract | null = null;
  try {
    contract = parseValidationContract(JSON.parse(match[1]));
  } catch {
    contract = null;
  }
  const spec = specText.replace(CONTRACT_MARKER, '\n').trim();
  return { spec, contract };
}

export function buildAcceptanceBlock(contract: ValidationContract | null): string {
  const topology = contract?.expected_topology;
  if (!topology) return '';
  return [
    '## MACHINE-CHECKED ACCEPTANCE CRITERIA',
    '',
    'The final model must satisfy these topology checks:',
    `- b0 (connected solid bodies): ${topology.b0}`,
    `- b1 (independent through-holes/through-loops): ${topology.b1}`,
    `- b2 (enclosed internal voids): ${topology.b2}`,
    '',
    'Blind holes and pockets do not count toward b1.',
    'These checks are derived from the spec above and are separate from the CAD validity gate.',
  ].join('\n');
}

function axisMeaning(axis: string): string {
  if (axis === 'b0') return 'connected solid bodies';
  if (axis === 'b1') return 'independent through-holes/through-loops';
  return 'enclosed internal voids';
}

export function buildQaRepairFeedback(qa: QaResult | null | undefined): string {
  if (!qa || qa.enabled !== true || qa.passed !== false) return '';

  const failedChecks = Array.isArray(qa.checks)
    ? qa.checks.filter((check) => check && check.passed === false)
    : [];
  const lines: string[] = [];
  for (const check of failedChecks) {
    const axis = check.axis;
    const message = typeof check.message === 'string' && check.message.length > 0
      ? check.message
      : `Expected ${axis}=${check.expected} (${axisMeaning(axis)}); found ${check.actual}`;
    lines.push(`- ${message}`);
  }
  if (lines.length === 0) {
    for (const failure of qa.failures || []) {
      if (typeof failure === 'string' && failure.length > 0) lines.push(`- ${failure}`);
    }
  }
  if (lines.length === 0) lines.push('- Topology target was not met.');

  return [
    'Topology QA found mismatches (not a validity failure):',
    ...lines,
    'Fix ONLY the geometry needed to match the expected topology while preserving the rest of the design.',
  ].join('\n');
}
