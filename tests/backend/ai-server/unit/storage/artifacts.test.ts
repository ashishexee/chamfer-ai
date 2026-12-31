import { describe, expect, it } from 'vitest';
import {
  artifactKey,
  buildArtifactInputs,
  isArtifactKind,
  sha256Hex,
  toBuffer,
} from '../../../../../backend/ai-server/src/services/artifacts';

describe('artifactKey', () => {
  it('builds the v1 key with a lowercased wallet', () => {
    expect(artifactKey('0xABCdef', 'sess-1', 3, 'glb')).toBe(
      'v1/wallets/0xabcdef/sessions/sess-1/v3/model.glb',
    );
  });
});

describe('sha256Hex', () => {
  it('hashes bytes as hex', () => {
    expect(sha256Hex(Buffer.from('hello'))).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    );
  });
});

describe('toBuffer', () => {
  it('decodes base64 and keeps UTF-8 text', () => {
    expect(toBuffer(Buffer.from('abc').toString('base64'), true).toString()).toBe('abc');
    expect(toBuffer('abc', false).toString()).toBe('abc');
  });
});

describe('isArtifactKind', () => {
  it('accepts known kinds only', () => {
    expect(isArtifactKind('stl')).toBe(true);
    expect(isArtifactKind('design')).toBe(true);
    expect(isArtifactKind('../etc/passwd')).toBe(false);
  });
});

describe('design artifact', () => {
  it('stores design JSON when provided', () => {
    const design = {
      schema: 1,
      parts: [{ name: 'base', color: '#3366cc' }],
      kinematics: { schema: 1, pairs: [] },
      appearance: {},
    };
    const inputs = buildArtifactInputs({ code: 'print(1)', design });
    const found = inputs.find((i) => i.kind === 'design');
    expect(found).toBeTruthy();
    expect(found!.contentType).toBe('application/json');
    expect(JSON.parse(found!.body.toString())).toEqual(design);
  });

  it('omits design when absent', () => {
    const inputs = buildArtifactInputs({ code: 'print(1)' });
    expect(inputs.map((i) => i.kind)).toEqual(['code']);
  });
});

describe('buildArtifactInputs', () => {
  it('always includes code and only present optional artifacts', () => {
    const inputs = buildArtifactInputs({
      code: 'print(1)',
      stlBase64: Buffer.from('stl').toString('base64'),
      dimViews: { front: '<svg/>' },
    });

    expect(inputs.map((input) => input.kind)).toEqual(['code', 'stl', 'dimViews']);
    expect(inputs[0].contentType).toBe('text/x-python; charset=utf-8');
    expect(JSON.parse(inputs[2].body.toString())).toEqual({ front: '<svg/>' });
  });

  it('skips empty optional values', () => {
    expect(buildArtifactInputs({ code: 'x', dimViews: {} }).map((i) => i.kind)).toEqual(['code']);
  });
});
