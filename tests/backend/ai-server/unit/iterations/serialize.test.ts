import { describe, expect, it } from 'vitest';
import { toIteration } from '../../../../../backend/ai-server/src/lib/serialize';

const base = {
  id: 'm1',
  name: 'Iteration 1',
  version: 1,
  message_order: 0,
  upload_status: 'complete',
  source: 'generate',
};

describe('toIteration', () => {
  it('returns B2 receipts and backend', () => {
    const row = {
      ...base,
      storage_backend: 'b2',
      artifacts: {
        code: { key: 'k', sha256: 'abc', size: 3, contentType: 'text/plain' },
      },
    };
    const out = toIteration(row);
    expect(out.storageBackend).toBe('b2');
    expect(out.artifacts?.code?.key).toBe('k');
  });

  it('keeps legacy 0G rows readable', () => {
    const row = {
      ...base,
      storage_backend: null,
      root_hash_code: 'rh-code',
      root_hash_stl: 'rh-stl',
    };
    const out = toIteration(row);
    expect(out.storageBackend).toBe('0g');
    expect(out.rootHashes.code).toBe('rh-code');
    expect(out.rootHashes.stl).toBe('rh-stl');
    expect(out.artifacts).toBeNull();
  });
});
