import { describe, expect, it, vi } from 'vitest';

const { fetch0G } = vi.hoisted(() => ({ fetch0G: vi.fn() }));

vi.mock('../../../../../backend/ai-server/src/services/zgStorage', () => ({
  fetchFrom0G: fetch0G,
  uploadTo0G: vi.fn(),
}));

import { fetchModelContents } from '../../../../../backend/ai-server/src/services/modelContents';

const base = {
  id: 'm1',
  name: 'Iteration 1',
  version: 1,
  message_order: 0,
  upload_status: 'complete',
  source: 'generate',
};

describe('fetchModelContents', () => {
  it('reads a B2 row from the artifact store', async () => {
    const store = { get: vi.fn(async () => Buffer.from('print(1)')) } as any;
    const row = {
      ...base,
      storage_backend: 'b2',
      artifacts: {
        code: { key: 'k-code', sha256: 's', size: 8, contentType: 'text/x-python' },
      },
      dim_views: { front: '<svg/>' },
    };
    const out = await fetchModelContents(row, { store, fetch0G });
    expect(out.code).toBe('print(1)');
    expect(out.dimViews).toEqual({ front: '<svg/>' });
  });

  it('reads and parses the design artifact when present', async () => {
    const design = {
      schema: 1,
      parts: [{ name: 'base', color: '#3366cc', volume: 10 }],
      kinematics: { schema: 1, pairs: [] },
      appearance: { base: '#00ff00' },
    };
    const store = {
      get: vi.fn(async (key: string) =>
        key === 'k-design' ? Buffer.from(JSON.stringify(design)) : Buffer.from('print(1)'),
      ),
    } as any;
    const row = {
      ...base,
      storage_backend: 'b2',
      artifacts: {
        code: { key: 'k-code', sha256: 's', size: 8, contentType: 'text/x-python' },
        design: { key: 'k-design', sha256: 's2', size: 20, contentType: 'application/json' },
      },
    };
    const out = await fetchModelContents(row, { store, fetch0G });
    expect(out.design).toEqual(design);
  });

  it('keeps the 0G path for legacy rows', async () => {
    fetch0G.mockResolvedValue('print(2)');
    const store = { get: vi.fn() } as any;
    const row = {
      ...base,
      storage_backend: '0g',
      root_hash_code: 'rh-code',
    };
    const out = await fetchModelContents(row, { store, fetch0G });
    expect(out.code).toBe('print(2)');
    expect(fetch0G).toHaveBeenCalledWith('rh-code', false);
    expect(store.get).not.toHaveBeenCalled();
  });

  it('treats a missing backend as legacy 0G', async () => {
    fetch0G.mockResolvedValue('print(3)');
    const row = { ...base, storage_backend: null, root_hash_code: 'rh-code' };
    const out = await fetchModelContents(row, {
      store: { get: vi.fn() } as any,
      fetch0G,
    });
    expect(out.code).toBe('print(3)');
  });
});
