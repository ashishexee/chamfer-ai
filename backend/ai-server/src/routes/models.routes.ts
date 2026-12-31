import express from 'express';
import { authMiddleware } from '../middleware/auth';
import {
  saveModelMetadata,
  getSavedModels,
  getSavedModel,
  deleteSavedModel,
  createModelVersion,
  completeModelVersion,
  failModelVersion,
  listSessionIterations,
  getModelVersion,
  getLatestModelForSession,
  getChatSession,
  rewindToVersion,
  ownerEq,
  supabase,
  type ModelSource,
  type Owner,
} from '../services/db';
import { fetchFrom0G } from '../services/zgStorage';
import {
  ARTIFACT_FILES,
  ARTIFACT_KINDS,
  artifactKey,
  buildArtifactInputs,
  isArtifactKind,
  type ArtifactKind,
  type ArtifactReceipts,
} from '../services/artifacts';
import { getArtifactStore, sanitizeDownloadName } from '../services/artifactStore';
import { deleteArtifacts, fetchModelContents } from '../services/modelContents';
import { toIteration } from '../lib/serialize';

export const router = express.Router();

const ARTIFACT_LABELS: Record<ArtifactKind, string> = {
  code: 'Code',
  stl: 'STL',
  step: 'STEP',
  glb: 'GLB',
  dimViews: 'Dim Views',
  design: 'Design',
};

/**
 * Upload one iteration: create the pending version row first (so the version
 * number is stable), then stream the five B2 uploads, then complete by id.
 */
router.post('/upload-to-0g', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const {
      chatSessionId,
      messageOrder,
      name,
      code,
      stlBase64,
      stepBase64,
      glbBase64,
      dimViews,
      design,
      snapshots,
      parameters,
      inspection,
      boundingBox,
      source,
      restoredFrom,
      messageId,
    } = req.body;

    const msgOrder = Number(messageOrder);
    if (
      !chatSessionId ||
      messageOrder === undefined ||
      messageOrder === null ||
      !Number.isInteger(msgOrder) ||
      msgOrder < 0 ||
      !code
    ) {
      res.status(400).json({
        error: 'chatSessionId, a non-negative integer messageOrder, and code are required',
      });
      return;
    }

    const modelName = name || `Iteration ${msgOrder + 1}`;
    const modelSource: ModelSource =
      source === 'param_tweak' || source === 'restored' ? source : 'generate';

    console.log(`[0G] Upload request received — session ${chatSessionId} turn ${msgOrder} (${modelSource})`);

    // New uploads live under v1/users/<uid>/…; legacy wallets keep
    // v1/wallets/<wallet>/… . Reads use the stored receipt key, so old data
    // is unaffected.
    const ownerKey = owner.userId ?? owner.walletAddress ?? 'unknown';

    // Construct the store before creating the row: a config/client failure
    // must not leave a pending version that no upload will ever resolve.
    const store = getArtifactStore();

    const created = await createModelVersion(owner, {
      name: modelName,
      chatSessionId,
      messageOrder: msgOrder,
      // Optional: the service resolves the assistant message id when omitted.
      messageId: messageId ?? undefined,
      source: modelSource,
      restoredFrom,
      parameters,
      inspection,
      boundingBox,
      snapshots,
      dimViews,
      storageBackend: 'b2',
    });

    if (!created) {
      res.status(500).json({ error: 'Failed to create model version' });
      return;
    }

    // SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendEvent = (data: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent({
      type: 'version',
      modelId: created.id,
      version: created.version,
      messageOrder: msgOrder,
      source: modelSource,
    });

    const artifacts: ArtifactReceipts = {};
    // Cleanup must cover every deterministic key, not only the PUTs whose
    // responses arrived: a committed PUT with a lost response is still an
    // object to hide.
    const allKeys = ARTIFACT_KINDS.map((kind) =>
      artifactKey(ownerKey, chatSessionId, created.version, kind),
    );

    try {
      const inputs = buildArtifactInputs({
        code,
        stlBase64,
        stepBase64,
        glbBase64,
        dimViews,
        design,
      });
      const byKind = new Map(inputs.map((input) => [input.kind, input]));

      for (let index = 0; index < ARTIFACT_KINDS.length; index += 1) {
        const kind = ARTIFACT_KINDS[index];
        const step = index + 1;
        const total = ARTIFACT_KINDS.length;
        const label = ARTIFACT_LABELS[kind];
        const input = byKind.get(kind);

        if (!input) {
          sendEvent({ type: 'progress', file: kind, label, status: 'skipped', step, total });
          continue;
        }

        sendEvent({ type: 'progress', file: kind, label, status: 'uploading', step, total });
        const key = artifactKey(ownerKey, chatSessionId, created.version, kind);
        const receipt = await store.put({
          key,
          body: input.body,
          contentType: input.contentType,
          metadata: {
            modelId: created.id,
            sessionId: chatSessionId,
            version: String(created.version),
          },
        });
        artifacts[kind] = receipt;
        console.log(`[storage] Uploaded ${kind} for v${created.version}: ${receipt.sha256}`);
        sendEvent({
          type: 'progress',
          file: kind,
          label,
          status: 'done',
          artifact: receipt,
          step,
          total,
        });
      }

      const saved = await completeModelVersion(owner, created.id, {
        name: modelName,
        chatSessionId,
        messageOrder: msgOrder,
        source: modelSource,
        restoredFrom,
        storageBackend: 'b2',
        artifacts,
        parameters,
        inspection,
        boundingBox,
        snapshots,
        dimViews,
      });

      if (!saved) {
        // The update response may have been lost even though the row committed.
        // Re-read before deleting anything: never destroy a completed version.
        const latest = await getModelVersion(created.id, owner);
        if (latest?.upload_status === 'complete') {
          sendEvent({
            type: 'done',
            success: true,
            message: 'Upload to B2 complete',
            chatSessionId,
            messageOrder: msgOrder,
            modelId: created.id,
            version: created.version,
            source: modelSource,
            uploadStatus: 'complete',
            storageBackend: 'b2',
            artifacts: (latest.artifacts ?? artifacts) as ArtifactReceipts,
            snapshots: snapshots || null,
            dimViews: dimViews || null,
          });
          res.end();
          return;
        }

        // The pointer row did not commit. Hide the objects and fail the row.
        console.error(`[storage] Failed to save metadata to Supabase for version ${created.version}`);
        await Promise.allSettled(allKeys.map((key) => store.delete(key)));
        await failModelVersion(
          owner,
          created.id,
          'Uploaded to B2 but failed to save version metadata',
        );
        sendEvent({
          type: 'error',
          success: false,
          error: 'Uploaded to B2 but failed to save version metadata',
          modelId: created.id,
          version: created.version,
          storageBackend: 'b2',
        });
        res.end();
        return;
      }

      sendEvent({
        type: 'done',
        success: true,
        message: 'Upload to B2 complete',
        chatSessionId,
        messageOrder: msgOrder,
        modelId: created.id,
        version: created.version,
        source: modelSource,
        uploadStatus: 'complete',
        storageBackend: 'b2',
        artifacts,
        snapshots: snapshots || null,
        dimViews: dimViews || null,
      });
      res.end();
    } catch (uploadErr) {
      const message = uploadErr instanceof Error ? uploadErr.message : String(uploadErr);
      console.error('[storage] Upload failed:', message);
      await Promise.allSettled(allKeys.map((key) => store.delete(key)));
      // Do not persist receipts for objects that were just hidden. A failed
      // row must not advertise downloads that cannot work.
      await failModelVersion(owner, created.id, message);
      sendEvent({
        type: 'error',
        success: false,
        error: message,
        modelId: created.id,
        version: created.version,
        storageBackend: 'b2',
      });
      res.end();
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ type: 'error', error: msg })}\n\n`);
      res.end();
    } else {
      res.status(500).json({ error: msg });
    }
  }
});

/** Every stored iteration for a chat, newest first. */
router.get('/session/:sessionId/iterations', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const rows = await listSessionIterations(req.params.sessionId, owner);
    res.json({ iterations: rows.map(toIteration) });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

/** The newest version for a chat, with its 0G contents (legacy shape + extras). */
router.get('/session/:sessionId/latest', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const model = await getLatestModelForSession(req.params.sessionId, owner);

    if (!model) {
      res.status(404).json({ error: 'No completed model found for this session' });
      return;
    }

    const hasCode =
      model.storage_backend === 'b2'
        ? !!model.artifacts?.code
        : !!model.root_hash_code;

    if (model.upload_status !== 'complete' || !hasCode) {
      res.status(404).json({ error: 'No completed model found for this session' });
      return;
    }

    const contents = await fetchModelContents(model);

    res.json({
      success: true,
      model: {
        ...contents,
        // Backward-compatible aliases used by the existing frontend path.
        messageOrder: model.message_order,
        dimViews: contents.dimViews,
        parameters: model.parameters || [],
        inspection: model.inspection || null,
        boundingBox: model.bounding_box || null,
        uploadStatus: model.upload_status,
        createdAt: model.created_at,
      },
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(502).json({ error: 'Could not load artifacts from storage', detail: msg });
  }
});

router.get('/fetch-from-0g/:rootHash', authMiddleware, async (req, res) => {
  try {
    const isBase64 = req.query.isBase64 === 'true';
    const dataStr = await fetchFrom0G(req.params.rootHash, isBase64);
    res.json({ success: true, data: dataStr });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

/** Full contents of one version — used for preview and restore. */
router.get('/:id/contents', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const model = await getModelVersion(req.params.id, owner);

    if (!model) {
      res.status(404).json({ error: 'Model version not found' });
      return;
    }
    const hasCode =
      model.storage_backend === 'b2'
        ? !!model.artifacts?.code
        : !!model.root_hash_code;

    if (model.upload_status !== 'complete' || !hasCode) {
      res.status(409).json({
        error: 'This iteration has no stored artifacts',
        uploadStatus: model.upload_status,
      });
      return;
    }

    const contents = await fetchModelContents(model);
    res.json({ success: true, model: contents });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(502).json({ error: 'Could not load artifacts from storage', detail: msg });
  }
});

/** Persist user part-colour overrides on a stored version's design artifact. */
router.patch('/:id/appearance', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const appearance = req.body?.appearance as unknown;
    if (!appearance || typeof appearance !== 'object' || Array.isArray(appearance)) {
      res.status(400).json({ error: 'appearance must be an object mapping part names to #rrggbb colours' });
      return;
    }
    const clean: Record<string, string> = {};
    for (const [part, color] of Object.entries(appearance as Record<string, unknown>)) {
      if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) {
        res.status(400).json({ error: `invalid colour for part ${part}` });
        return;
      }
      clean[part] = color.toLowerCase();
    }

    const model = await getModelVersion(req.params.id, owner);
    if (!model) {
      res.status(404).json({ error: 'Model version not found' });
      return;
    }
    const receipt = (model.artifacts ?? {}).design;
    if (model.storage_backend !== 'b2' || !receipt) {
      res.status(409).json({ error: 'This version has no stored design artifact' });
      return;
    }

    const store = getArtifactStore();
    let design: Record<string, any> = {};
    try {
      design = JSON.parse((await store.get(receipt.key)).toString('utf-8'));
    } catch {
      res.status(502).json({ error: 'Could not read stored design artifact' });
      return;
    }
    design.appearance = clean;
    if (Array.isArray(design.parts)) {
      design.parts = design.parts.map((p: any) =>
        p && typeof p.name === 'string' && clean[p.name] ? { ...p, color: clean[p.name] } : p,
      );
    }
    const newReceipt = await store.put({
      key: receipt.key,
      body: Buffer.from(JSON.stringify(design), 'utf-8'),
      contentType: ARTIFACT_FILES.design.contentType,
      metadata: {
        modelId: model.id,
        sessionId: model.chat_session_id
          ? String(model.chat_session_id)
          : '',
        version: String(model.version),
      },
    });
    const artifacts = { ...(model.artifacts ?? {}), design: newReceipt };
    const { error } = await ownerEq(
      supabase.from('saved_models').update({ artifacts }).eq('id', model.id),
      owner,
    );
    if (error) {
      res.status(500).json({ error: `Failed to save appearance: ${error.message}` });
      return;
    }
    res.json({ success: true, design, artifacts });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

/** Short-lived download URL for one artifact of a B2-backed version. */
router.get('/:id/artifacts/:kind/url', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const kind = req.params.kind;

    if (!isArtifactKind(kind)) {
      res.status(400).json({ error: 'Unknown artifact kind' });
      return;
    }

    const model = await getModelVersion(req.params.id, owner);
    if (!model) {
      res.status(404).json({ error: 'Model version not found' });
      return;
    }
    if (model.upload_status !== 'complete') {
      res.status(409).json({
        error: 'This iteration has no stored artifacts',
        uploadStatus: model.upload_status,
      });
      return;
    }
    if (model.storage_backend === '0g') {
      res.status(409).json({
        error: 'This version is stored on 0G',
        storageBackend: '0g',
      });
      return;
    }

    const receipt = (model.artifacts ?? {})[kind];
    if (!receipt) {
      res.status(404).json({ error: `No ${kind} artifact` });
      return;
    }

    const fallback = ARTIFACT_FILES[kind].filename;
    const requested =
      typeof req.query.filename === 'string' ? req.query.filename : undefined;
    const filename = sanitizeDownloadName(requested ?? fallback, fallback);
    const url = await getArtifactStore().signedUrl(receipt.key, 600, filename);
    res.json({
      url,
      sha256: receipt.sha256,
      size: receipt.size,
      contentType: receipt.contentType,
      filename,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

/**
 * Full rewind to a version: removes newer versions and later messages, then
 * returns the restored contents and the trimmed transcript.
 */
router.post('/:id/rewind', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const model = await getModelVersion(req.params.id, owner);

    if (!model) {
      res.status(404).json({ error: 'Model version not found' });
      return;
    }
    if (model.upload_status !== 'complete') {
      res.status(409).json({ error: 'This iteration cannot be restored — its upload did not complete' });
      return;
    }
    if (!model.message_id) {
      res.status(409).json({
        error: 'This version predates message anchoring and cannot be rewound safely. Store a new iteration first.',
      });
      return;
    }

    // Capture the versions the RPC will delete so their B2 objects can be
    // hidden afterward. A failure here must not block the rewind.
    let doomed: Record<string, any>[] = [];
    try {
      const versionsBefore = (await listSessionIterations(
        model.chat_session_id,
        owner,
      )) as Record<string, any>[];
      doomed = versionsBefore.filter((row) => row.version > model.version);
    } catch (err) {
      console.error('[storage] rewind cleanup plan failed:', err);
    }

    // Fetch the target artifacts BEFORE deleting anything. If storage is down,
    // the user keeps their history instead of losing it to a half-applied rewind.
    let contents;
    try {
      contents = await fetchModelContents(model);
    } catch (fetchErr) {
      const detail = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
      console.error('[storage] rewind pre-fetch failed, aborting before any delete:', detail);
      res.status(502).json({
        error: 'Could not load this version from storage. Nothing was deleted.',
        detail,
      });
      return;
    }

    const result = await rewindToVersion(model.chat_session_id, owner, model.version);
    if (result.error === 'not_found') {
      res.status(404).json({ error: 'Version not found' });
      return;
    }
    if (result.error === 'not_restorable') {
      res.status(409).json({ error: 'This iteration cannot be restored' });
      return;
    }
    if (result.error === 'unanchored') {
      res.status(409).json({
        error: 'This version predates message anchoring and cannot be rewound safely.',
      });
      return;
    }
    if (result.error === 'anchor_missing') {
      res.status(409).json({
        error: 'The message this version belongs to no longer exists; rewind aborted.',
      });
      return;
    }
    if (result.error === 'delete_failed') {
      res.status(500).json({ error: result.detail || 'Failed to rewind history' });
      return;
    }

    const target = result.target!;

    // The deletion is committed. Hide the removed versions' B2 objects
    // best-effort; the bucket lifecycle rule reclaims the bytes later.
    await Promise.allSettled(doomed.map((row) => deleteArtifacts(row)));

    // The transcript read is best-effort so a read failure cannot make the
    // client believe the rewind failed.
    let history: Awaited<ReturnType<typeof getChatSession>> = null;
    let transcriptError: string | null = null;
    try {
      history = await getChatSession(target.chat_session_id, owner);
      if (!history) transcriptError = 'Could not read the trimmed transcript';
    } catch (err) {
      transcriptError = err instanceof Error ? err.message : String(err);
    }

    let remaining: Record<string, any>[] = [];
    try {
      remaining = await listSessionIterations(target.chat_session_id, owner);
    } catch (err) {
      console.error('[DB] post-rewind iterations refresh failed:', err);
    }

    // The pre-fetch used the row's stored order; the RPC may have re-synced it
    // to the anchored message's current position.
    contents.messageOrder = target.message_order ?? contents.messageOrder;

    res.json({
      success: true,
      model: contents,
      messages: history?.messages ?? null,
      session: history?.session ?? null,
      iterations: remaining.map(toIteration),
      transcriptError,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

router.post('/save', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const { name, chatSessionId, messageOrder } = req.body ?? {};
    const order = Number(messageOrder);

    if (
      !name ||
      !chatSessionId ||
      messageOrder === undefined ||
      messageOrder === null ||
      !Number.isInteger(order) ||
      order < 0
    ) {
      res.status(400).json({
        error: 'name, chatSessionId and a non-negative integer messageOrder are required',
      });
      return;
    }

    const result = await saveModelMetadata(owner, req.body);
    if (!result) {
      res.status(500).json({ error: 'Failed to save model' });
      return;
    }
    res.json({ success: true, ...result });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

router.get('/', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const models = await getSavedModels(owner);
    res.json({ models: models.map(toIteration) });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const model = await getSavedModel(req.params.id, owner);
    if (!model) {
      res.status(404).json({ error: 'Model not found' });
      return;
    }
    res.json({ model: toIteration(model) });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});

router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const owner = (req as any).identity as Owner;
    const model = await getModelVersion(req.params.id, owner);
    const ok = await deleteSavedModel(req.params.id, owner);
    if (!ok) {
      res.status(404).json({ error: 'Model version not found' });
      return;
    }
    if (model) await deleteArtifacts(model);
    res.json({ success: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    res.status(500).json({ error: msg });
  }
});
