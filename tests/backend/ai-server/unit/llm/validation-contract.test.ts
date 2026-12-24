import { describe, expect, it } from 'vitest';
import {
  parseValidationContract,
  extractValidationContract,
  buildAcceptanceBlock,
  buildQaRepairFeedback,
} from '../../../../../backend/ai-server/src/services/validation-contract';

const validContract = {
  schema_version: 1,
  units: 'mm',
  expected_topology: { b0: 1, b1: 2, b2: 0 },
};

const specWithContract = [
  'OBJECT & FUNCTION: mounting plate',
  'OVERALL ENVELOPE: 40 x 30 x 5 mm',
  'FEATURES: two through holes',
  'PARAMETERS: none',
  'ASSUMPTIONS: none',
  '### VALIDATION CONTRACT',
  '```json',
  JSON.stringify(validContract),
  '```',
  'Build the model to this exact specification.',
].join('\n');

describe('validation contract helpers', () => {
  it('parses a valid contract and a null-topology contract', () => {
    expect(parseValidationContract(validContract)).toEqual(validContract);
    expect(
      parseValidationContract({ schema_version: 1, units: 'mm', expected_topology: null }),
    ).toEqual({ schema_version: 1, units: 'mm', expected_topology: null });
  });

  it('rejects invalid contracts', () => {
    expect(parseValidationContract(null)).toBeNull();
    expect(parseValidationContract([])).toBeNull();
    expect(parseValidationContract({ units: 'mm', expected_topology: { b0: 1, b1: 0, b2: 0 } })).toBeNull();
    expect(parseValidationContract({ schema_version: 1, expected_topology: { b0: 1, b1: 0, b2: 0 } })).toBeNull();
    expect(parseValidationContract({ schema_version: 1, units: 'inch', expected_topology: { b0: 1, b1: 0, b2: 0 } })).toBeNull();
    expect(parseValidationContract({ schema_version: 1, units: 'mm', expected_topology: { b0: 0, b1: 0, b2: 0 } })).toBeNull();
    expect(parseValidationContract({ schema_version: 1, units: 'mm', expected_topology: { b0: 1, b1: 1.5, b2: 0 } })).toBeNull();
    expect(parseValidationContract({ schema_version: 1, units: 'mm', expected_topology: { b0: 1, b1: -1, b2: 0 } })).toBeNull();
  });

  it('extracts and strips the contract block while preserving the sentinel', () => {
    const { spec, contract } = extractValidationContract(specWithContract);
    expect(contract).toEqual(validContract);
    expect(spec).not.toContain('VALIDATION CONTRACT');
    expect(spec.endsWith('Build the model to this exact specification.')).toBe(true);
    expect(spec).toContain('FEATURES: two through holes');
  });

  it('strips a malformed JSON block and returns a null contract without throwing', () => {
    const bad = specWithContract.replace(JSON.stringify(validContract), '{not json');
    const { spec, contract } = extractValidationContract(bad);
    expect(contract).toBeNull();
    expect(spec).not.toContain('VALIDATION CONTRACT');
    expect(spec.endsWith('Build the model to this exact specification.')).toBe(true);
  });

  it('returns spec unchanged when no block exists', () => {
    const plain = 'OBJECT & FUNCTION: x\nBuild the model to this exact specification.';
    expect(extractValidationContract(plain)).toEqual({ spec: plain, contract: null });
  });

  it('builds an acceptance block with all three Betti values', () => {
    const block = buildAcceptanceBlock(validContract);
    expect(block).toContain('## MACHINE-CHECKED ACCEPTANCE CRITERIA');
    expect(block).toContain('b0 (connected solid bodies): 1');
    expect(block).toContain('b1 (independent through-holes/through-loops): 2');
    expect(block).toContain('b2 (enclosed internal voids): 0');
    expect(block).toContain('Blind holes and pockets do not count toward b1.');
    expect(buildAcceptanceBlock(null)).toBe('');
    expect(buildAcceptanceBlock({ schema_version: 1, units: 'mm', expected_topology: null })).toBe('');
  });

  it('builds QA feedback for failed axes only and returns empty for pass/disabled/missing', () => {
    const qa = {
      enabled: true,
      passed: false,
      checks: [
        { axis: 'b0', expected: 1, actual: 1, passed: true, message: 'b0 ok' },
        { axis: 'b1', expected: 2, actual: 4, passed: false, message: 'Expected b1=2 independent through-holes/through-loops; found 4' },
        { axis: 'b2', expected: 0, actual: 0, passed: true, message: 'b2 ok' },
      ],
      failures: ['Expected b1=2 independent through-holes/through-loops; found 4'],
    };
    const text = buildQaRepairFeedback(qa);
    expect(text).toContain('Topology QA found mismatches (not a validity failure):');
    expect(text).toContain('Expected b1=2');
    expect(text).not.toContain('b0 ok');
    expect(buildQaRepairFeedback({ enabled: true, passed: true, checks: [], failures: [] })).toBe('');
    expect(buildQaRepairFeedback({ enabled: false, passed: true, checks: [], failures: [] })).toBe('');
    expect(buildQaRepairFeedback(null)).toBe('');
    expect(buildQaRepairFeedback(undefined)).toBe('');
  });
});
