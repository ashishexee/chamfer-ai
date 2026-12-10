import { describe, expect, it } from 'vitest';
import { buildExportManifest } from '../../../../../backend/ai-server/src/lib/exportManifest';

describe('buildExportManifest', () => {
  it('lists sessions, versions, and artifact hashes', () => {
    const manifest = buildExportManifest(
      [{ id: 's1', title: 'Box' }],
      [
        {
          id: 'm1',
          chat_session_id: 's1',
          version: 1,
          source: 'generate',
          created_at: '2026-11-22T00:00:00Z',
          storage_backend: 'b2',
          artifacts: {
            code: { key: 'k', sha256: 'abc', size: 3, contentType: 'text/plain' },
          },
        },
      ],
      '0xwallet',
    );
    expect(manifest.wallet).toBe('0xwallet');
    expect(manifest.sessions[0].versions[0].artifacts[0]).toMatchObject({
      kind: 'code',
      path: 'session-s1/v1/model.py',
      sha256: 'abc',
      size: 3,
    });
  });

  it('does not list artifacts for a failed version', () => {
    const manifest = buildExportManifest(
      [{ id: 's1', title: 'Box' }],
      [
        {
          id: 'm3',
          chat_session_id: 's1',
          version: 3,
          source: 'generate',
          created_at: '2026-11-22T00:00:00Z',
          upload_status: 'failed',
          storage_backend: 'b2',
          artifacts: {
            code: { key: 'k', sha256: 'abc', size: 3, contentType: 'text/plain' },
          },
        },
      ],
      '0xwallet',
    );
    expect(manifest.sessions[0].versions[0].uploadStatus).toBe('failed');
    expect(manifest.sessions[0].versions[0].artifacts).toEqual([]);
  });

  it('lists legacy 0G root hashes so the ZIP is complete', () => {
    const manifest = buildExportManifest(
      [{ id: 's1', title: 'Box' }],
      [
        {
          id: 'm2',
          chat_session_id: 's1',
          version: 2,
          source: 'generate',
          created_at: '2026-11-22T00:00:00Z',
          storage_backend: '0g',
          root_hash_code: 'rh-code',
          root_hash_stl: 'rh-stl',
        },
      ],
      '0xwallet',
    );
    expect(manifest.sessions[0].versions[0].storageBackend).toBe('0g');
    expect(manifest.sessions[0].versions[0].artifacts).toEqual([
      expect.objectContaining({
        kind: 'code',
        path: 'session-s1/v2/model.py',
        legacyRootHash: 'rh-code',
      }),
      expect.objectContaining({
        kind: 'stl',
        path: 'session-s1/v2/model.stl',
        legacyRootHash: 'rh-stl',
      }),
    ]);
  });
});
