import { ARTIFACT_FILES } from '../services/artifacts';

const KIND_FILES: Record<string, string> = Object.fromEntries(
  Object.entries(ARTIFACT_FILES).map(([kind, meta]) => [kind, meta.filename]),
);

const LEGACY_COLUMNS: Array<[string, string]> = [
  ['code', 'root_hash_code'],
  ['stl', 'root_hash_stl'],
  ['step', 'root_hash_step'],
  ['glb', 'root_hash_glb'],
  ['dimViews', 'root_hash_dim_views'],
];

export function buildExportManifest(
  sessions: Array<{ id: string; title: string }>,
  versions: Array<Record<string, any>>,
  wallet: string,
) {
  return {
    wallet,
    exportedAt: new Date().toISOString(),
    storage: { bucket: 'chamfer-ai-storage' },
    errors: [] as Array<Record<string, unknown>>,
    sessions: sessions.map((session) => ({
      id: session.id,
      name: session.title,
      sessionFile: `session-${session.id}/session.json`,
      versions: versions
        .filter((version) => version.chat_session_id === session.id)
        .map((version) => {
          const uploadStatus = version.upload_status ?? 'complete';
          const complete = uploadStatus === 'complete';
          return {
            version: version.version,
            modelId: version.id,
            createdAt: version.created_at,
            source: version.source,
            uploadStatus,
            storageBackend: version.storage_backend === 'b2' ? 'b2' : '0g',
            metadataFile: `session-${session.id}/v${version.version}/metadata.json`,
            artifacts: !complete
              ? []
              : version.storage_backend === 'b2'
                ? Object.entries(version.artifacts ?? version.artifacts_json ?? {})
                    .map(([kind, receipt]: [string, any]) => ({
                      kind,
                      path: `session-${session.id}/v${version.version}/${KIND_FILES[kind] ?? receipt.key.split('/').pop()}`,
                      sha256: receipt.sha256,
                      size: receipt.size,
                    }))
                : LEGACY_COLUMNS
                    .filter(([, column]) => version[column])
                    .map(([kind, column]) => ({
                      kind,
                      path: `session-${session.id}/v${version.version}/${KIND_FILES[kind]}`,
                      sha256: null,
                      size: null,
                      legacyRootHash: version[column],
                    })),
          };
        }),
    })),
  };
}
