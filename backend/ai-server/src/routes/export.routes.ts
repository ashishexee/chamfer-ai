import express from 'express';
import { createRequire } from 'node:module';
import type { Archiver, ArchiverOptions } from 'archiver';
import { authMiddleware } from '../middleware/auth';
import { getChatSession, ownerEq, supabase, type Owner } from '../services/db';
import { buildExportManifest } from '../lib/exportManifest';
import { getArtifactStore } from '../services/artifactStore';
import {
  ARTIFACT_FILES,
  isArtifactKind,
  type ArtifactKind,
} from '../services/artifacts';
import { fetchFrom0G } from '../services/zgStorage';

export const router = express.Router();

const require = createRequire(import.meta.url);
const archiver = require('archiver') as (
  format: string,
  options?: ArchiverOptions,
) => Archiver;

const LEGACY_COLUMNS: Array<[ArtifactKind, string]> = [
  ['code', 'root_hash_code'],
  ['stl', 'root_hash_stl'],
  ['step', 'root_hash_step'],
  ['glb', 'root_hash_glb'],
  ['dimViews', 'root_hash_dim_views'],
];

function parseReceipts(value: unknown): Record<string, any> {
  if (!value) return {};
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value as Record<string, any>;
}

router.get('/', authMiddleware, async (req, res) => {
  const owner = (req as any).identity as Owner;
  const exportOwner = owner.userId ?? owner.walletAddress ?? 'unknown';

  try {
    const { data: sessions, error: sessionsError } = await ownerEq(
      supabase
        .from('chat_sessions')
        .select('id, title, created_at, updated_at')
        .order('created_at', { ascending: true }),
      owner,
    );

    if (sessionsError) {
      res.status(500).json({ error: `Failed to load sessions: ${sessionsError.message}` });
      return;
    }

    const { data: versions, error: versionsError } = await ownerEq(
      supabase
        .from('saved_models')
        .select('*')
        .order('version', { ascending: true }),
      owner,
    );

    if (versionsError) {
      res.status(500).json({ error: `Failed to load versions: ${versionsError.message}` });
      return;
    }

    const sessionRows = (sessions ?? []) as Array<{ id: string; title: string }>;
    const versionRows = (versions ?? []) as Array<Record<string, any>>;
    const manifest = buildExportManifest(sessionRows, versionRows, exportOwner);
    const errors: Array<Record<string, unknown>> = [];

    const shortWallet = exportOwner.slice(0, 6);
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="vibecad-export-${shortWallet}-${date}.zip"`,
    );

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (err: Error) => {
      console.error('[export] archive error:', err);
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    archive.pipe(res);

    // An all-0G library must remain exportable without B2 configuration.
    let store: ReturnType<typeof getArtifactStore> | null = null;
    const getStore = () => (store ??= getArtifactStore());

    for (const session of sessionRows) {
      const sessionVersions = versionRows.filter(
        (version) => version.chat_session_id === session.id,
      );

      try {
        const history = await getChatSession(session.id, owner);
        archive.append(
          JSON.stringify(
            {
              session: history?.session ?? session,
              messages: history?.messages ?? [],
            },
            null,
            2,
          ),
          { name: `session-${session.id}/session.json` },
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push({ sessionId: session.id, error: message });
        archive.append(message, { name: `session-${session.id}/SESSION_ERROR.txt` });
      }

      for (const version of sessionVersions) {
        const folder = `session-${session.id}/v${version.version}`;
        archive.append(
          JSON.stringify(
            {
              version: version.version,
              modelId: version.id,
              source: version.source,
              createdAt: version.created_at,
              storageBackend: version.storage_backend === 'b2' ? 'b2' : '0g',
              parameters: version.parameters ?? null,
              inspection: version.inspection ?? null,
              boundingBox: version.bounding_box ?? null,
              dimViews: version.dim_views ?? null,
              snapshots: version.snapshots ?? null,
            },
            null,
            2,
          ),
          { name: `${folder}/metadata.json` },
        );

        if (version.upload_status !== 'complete') {
          const message = `Upload status: ${version.upload_status}. ${
            version.upload_error ?? 'No stored artifacts.'
          }`;
          errors.push({
            sessionId: session.id,
            version: version.version,
            error: message,
          });
          archive.append(message, { name: `${folder}/MISSING.txt` });
          continue;
        }

        if (version.storage_backend === 'b2') {
          const receipts = parseReceipts(version.artifacts);
          for (const [kind, receipt] of Object.entries(receipts)) {
            if (!isArtifactKind(kind)) continue;
            try {
              const body = await getStore().get(receipt.key);
              archive.append(body, { name: `${folder}/${ARTIFACT_FILES[kind].filename}` });
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              errors.push({ sessionId: session.id, version: version.version, kind, error: message });
              archive.append(message, { name: `${folder}/MISSING-${kind}.txt` });
            }
          }
          continue;
        }

        for (const [kind, column] of LEGACY_COLUMNS) {
          const rootHash = version[column];
          if (!rootHash) continue;
          try {
            const isBase64 = ARTIFACT_FILES[kind].isBase64;
            const data = await fetchFrom0G(rootHash, isBase64);
            const body = isBase64
              ? Buffer.from(data, 'base64')
              : Buffer.from(data, 'utf-8');
            archive.append(body, { name: `${folder}/${ARTIFACT_FILES[kind].filename}` });
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            errors.push({ sessionId: session.id, version: version.version, kind, error: message });
            archive.append(message, { name: `${folder}/MISSING-${kind}.txt` });
          }
        }
      }
    }

    manifest.errors = errors;
    archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });
    await archive.finalize();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[export] failed:', message);
    if (!res.headersSent) res.status(500).json({ error: message });
    else res.end();
  }
});
