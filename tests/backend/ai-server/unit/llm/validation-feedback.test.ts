import { describe, expect, it } from 'vitest';
import {
  buildAutoValidationFeedback,
  buildValidationRepairFeedback,
  hasValidationFailure,
  candidateRank,
  selectFeedbackImages,
  selectBestCandidate,
} from '../../../../../backend/ai-server/src/services/cad-validation';

const valid = {
  is_valid: true,
  is_watertight: true,
  mesh_manifold: true,
  volume: 1000,
  surface_area: 600,
  bounding_box: { size: [10, 10, 10] },
  errors: [],
  warnings: [],
};

const validInspection = {
  is_valid: true,
  is_watertight: true,
  mesh_manifold: true,
  solid_count: 1,
  face_count: 6,
  volume: 1000,
  bounding_box: { size: [10, 10, 10] },
  topology: { betti: { b0: 1, b1: 0, b2: 0 } },
  errors: [],
  warnings: [],
};

describe('CAD validation feedback helpers', () => {
  it('formats the compact auto-validation block', () => {
    const text = buildAutoValidationFeedback(valid, validInspection);
    expect(text).toContain('### Auto-validation of output.step');
    expect(text).toContain('Valid:      true');
    expect(text).toContain('Watertight: true');
    expect(text).toContain('Manifold:   true');
    expect(text).toContain('Solids:     1');
    expect(text).toContain('Faces:      6');
    expect(text).toContain('Betti:      b0=1, b1=0, b2=0');
  });

  it('omits Betti when topology is absent and does not throw on partial input', () => {
    const text = buildAutoValidationFeedback({}, {});
    expect(text).toContain('### Auto-validation of output.step');
    expect(text).not.toContain('Betti:');
    expect(text).toContain('Errors:     none');
  });

  it('reports is_valid=false even when warnings are empty', () => {
    const badValidation = { ...valid, is_valid: false, is_watertight: false, errors: ['BREP not watertight'] };
    const badInspection = {
      ...validInspection,
      is_valid: false,
      is_watertight: false,
      errors: ['BREP not watertight'],
    };
    expect(hasValidationFailure(badValidation, badInspection)).toBe(true);
    const feedback = buildValidationRepairFeedback(badValidation, badInspection);
    expect(feedback).toContain('BREP not watertight');
    expect(feedback).toContain('Valid:      false');
  });

  it('does not treat warnings/advisories as validation failures', () => {
    expect(hasValidationFailure(valid, { ...validInspection, warnings: ['sliver'] })).toBe(false);
  });

  it('treats warnings as non-fatal for candidate rank', () => {
    expect(candidateRank({ is_valid: true }, { is_valid: true, warnings: ['sliver'] })).toBe(999);
    expect(candidateRank({ is_valid: false }, { is_valid: false })).toBe(-1);
    expect(
      candidateRank(
        { is_valid: true },
        { is_valid: true, warnings: [] },
        { enabled: true, passed: false, checks: [{ passed: false }] },
      ),
    ).toBe(990);
  });

  it('attaches iso only for vision-capable geometry/vision repairs', () => {
    expect(selectFeedbackImages({ supportsVision: true, lastErrorCategory: 'GEOMETRY_FEEDBACK', iso: 'abc' })).toEqual(['data:image/png;base64,abc']);
    expect(selectFeedbackImages({ supportsVision: true, lastErrorCategory: 'VISION_FIX', iso: 'abc' })).toEqual(['data:image/png;base64,abc']);
    expect(selectFeedbackImages({ supportsVision: true, lastErrorCategory: 'GEOMETRY_FEEDBACK', iso: 'data:image/png;base64,xyz' })).toEqual(['data:image/png;base64,xyz']);
    expect(selectFeedbackImages({ supportsVision: false, lastErrorCategory: 'GEOMETRY_FEEDBACK', iso: 'abc' })).toBeUndefined();
    expect(selectFeedbackImages({ supportsVision: true, lastErrorCategory: 'SYNTAX', iso: 'abc' })).toBeUndefined();
    expect(selectFeedbackImages({ supportsVision: true, lastErrorCategory: 'GEOMETRY_FEEDBACK' })).toBeUndefined();
  });

  it('prefers valid candidates with fewer QA failures; disabled QA has no penalty', () => {
    const pass = { enabled: true, passed: true, checks: [{ passed: true }, { passed: true }], failures: [] };
    const failOne = { enabled: true, passed: false, checks: [{ passed: false }, { passed: true }], failures: ['x'] };
    const failTwo = { enabled: true, passed: false, checks: [{ passed: false }, { passed: false }], failures: ['x', 'y'] };
    expect(candidateRank({ is_valid: true }, { is_valid: true }, pass)).toBe(1000);
    expect(candidateRank({ is_valid: true }, { is_valid: true }, failOne)).toBe(990);
    expect(candidateRank({ is_valid: true }, { is_valid: true }, failTwo)).toBe(980);
    expect(candidateRank({ is_valid: true }, { is_valid: true }, { enabled: false, passed: true, checks: [], failures: [] })).toBe(1000);
  });

  it('keeps the earlier candidate on ties and never lets invalid replace valid', () => {
    const a = { id: 'a', rank: 1000 };
    const b = { id: 'b', rank: 1000 };
    const better = { id: 'c', rank: 1001 };
    const invalid = { id: 'd', rank: -1 };
    expect(selectBestCandidate(null, a)).toBe(a);
    expect(selectBestCandidate(a, b)).toBe(a);
    expect(selectBestCandidate(a, invalid)).toBe(a);
    expect(selectBestCandidate(a, better)).toBe(better);
    expect(selectBestCandidate(a, null)).toBe(a);
    expect(selectBestCandidate(null, invalid)).toBeNull();
  });
});
