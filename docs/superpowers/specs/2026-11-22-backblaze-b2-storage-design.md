# Backblaze B2 Artifact Storage — Design

- **Date:** 2026-11-22
- **Status:** Draft for approval
- **Scope:** Replace 0G Storage with a private Backblaze B2 bucket for model artifacts, keep the existing chat/iteration UX working, and leave a clean path to IPFS/Arweave later.

## Intent

Model generation currently succeeds, but artifact upload fails because the 0G wallet cannot pay the storage fee. Every new iteration therefore gets a `saved_models` row with `upload_status = 'failed'` and no retrievable blobs. The chat history still renders because snapshots and inspection data are duplicated in Postgres, but preview, export, and rewind are broken.

This change moves the five artifact blobs to a private Backblaze B2 bucket, stores a verifiable receipt for each artifact in Postgres, and keeps the existing UI flow: pending version → five progress steps → complete/failed. It also adds a one-time backfill for 0G rows whose uploads did complete.

## Goals

- New versions upload `code`, `STL`, `STEP`, `GLB`, and `dimViews` to B2 and end in `upload_status = 'complete'`.
- Every artifact has a DB receipt: object key, SHA-256, byte size, content type.
- Chat reload, latest-model hydration, older-version preview, STL/STEP export, and rewind all work with B2-backed rows.
- Legacy 0G `complete` rows can be copied to B2 without changing their version identity or message anchors.
- The storage layer stays behind a small interface so R2, Filebase IPFS, or Arweave can be added later without touching the chat model.
- No binaries in Postgres; no secrets in git; no public bucket.

## Non-goals

- IPFS pinning, CIDs, Arweave, or on-chain receipts in this phase. The design keeps the receipt shape extensible for them.
- Public bucket, CDN, direct browser-to-bucket uploads, multi-region replication.
- Lifecycle rules other than the single noncurrent-version expiry rule required to reclaim deleted bytes.
- Changing generation, clarification, vision verification, TEE, or provider routing.
- Promising permanence or “survives shutdown” behavior. B2 is a private centralized store; export is the durability story for now.
- Storing artifacts in Supabase/Postgres.

## Constraints

- B2 free tier: 10 GB storage, egress up to 3× average monthly stored, 2,500 free Class D calls/day, no card for a private bucket.
- Bucket: `chamfer-ai-storage`, private, SSE-B2 default encryption.
- Endpoint: `https://s3.eu-central-003.backblazeb2.com`, region `eu-central-003`.
- Application key is scoped to the bucket with read/write/delete/list capabilities.
- Node 22, TypeScript, Express, Supabase JS client.
- The existing SSE upload contract and the five-step progress UI should change as little as possible.

## Approaches considered

| Approach | Verdict |
|---|---|
| Keep 0G | Rejected: uploads fail on insufficient funds; reads are fine only for rows that already uploaded. |
| Filebase IPFS (free) | Rejected for now: 500 pinned files ≈ 100 versions at five artifacts each; CIDs are public; 5 GB shared. Good later for an archival/pinning feature. |
| Cloudflare R2 | Rejected for now: requires an R2 subscription checkout with a payment method to enable, even on the free tier. Best option if egress becomes the bottleneck and a card is acceptable. |
| Backblaze B2 | **Chosen:** 10 GB free, no card for a private bucket, S3-compatible, 3× egress, cheap beyond free. |
| Filebase object tier | Runner-up: 5 GB, free object egress, no card, but half the storage and no advantage over B2 for this workload. |

## Decisions

1. **B2, private bucket, five objects per version.** No bundling: B2 has no pin cap, and five objects preserve the current progress UI and per-artifact downloads.
2. **No application-level AES for new B2 uploads.** B2 encrypts at rest with SSE-B2. `FILE_MASTER_KEY` is kept only to decrypt legacy 0G blobs during backfill.
3. **SHA-256 receipts now, CIDs later.** Compute SHA-256 over the plaintext before upload. When IPFS/Arweave is added, add `cid`/`archiveTx` to the same receipt shape.
4. **Private access via authenticated routes and short-lived pre-signed URLs.** Do not add an unauthenticated key-based fetch route. The existing `/fetch-from-0g/:rootHash` route remains legacy-only and should be removed or authenticated after the 0G path is retired.
5. **Keep `root_hash_*` columns for legacy rows.** Add `storage_backend` and one `artifacts` JSONB column. Do not rewrite old rows’ root hashes during backfill; keep them as provenance.
6. **DB is the commit point.** A version is `complete` only after all five puts succeed and the receipt is written. Partial objects are deleted best-effort on failure.
7. **Object deletion is best-effort.** Rewind must not fail because a delete call failed; orphan cleanup can be a later reconciliation script.
8. **One lifecycle rule reclaims deleted bytes.** S3 `DeleteObject` without a `versionId` inserts a hide marker and keeps the previous version. A rule on prefix `v1/` deletes noncurrent versions after one day, so failed-upload and rewind deletions actually free the 10 GB budget.

## Architecture

### Components

- `backend/ai-server/src/services/artifactStore.ts` — small interface and the B2/S3 driver:
  - `putObject({ key, body, contentType, metadata }) → { key, sha256, size }`
  - `getObject(key) → Buffer`
  - `getObjectText(key) → string`
  - `deleteObject(key) → void`
  - `getSignedDownloadUrl(key, expiresIn) → string`
- `backend/ai-server/src/services/artifactKeys.ts` — kind enum, filename mapping, key builder, kind validation.
- `backend/ai-server/src/services/hashing.ts` — `sha256Hex(buffer)` and base64 helpers (or colocate in `artifactStore`).
- `backend/ai-server/src/routes/models.routes.ts` — upload, contents, latest, artifact URL, rewind.
- `backend/ai-server/src/services/db.ts` — schema mapping, completion/failure writes, backfill update.
- `backend/ai-server/scripts/backfill-0g-to-b2.ts` — one-time migration.
- Frontend: `types/index.ts`, `components/chat/IterationHistory.tsx`, `components/chat/RootHashes.tsx`, `components/cad/ExportSection.tsx`, `hooks/useModelStorage.ts`, `hooks/useChatSessions.ts`.

### Data model

New Supabase migration (`docs/supabase_migration_v8.sql`):

```sql
ALTER TABLE saved_models
  ADD COLUMN IF NOT EXISTS storage_backend TEXT NOT NULL DEFAULT '0g',
  ADD COLUMN IF NOT EXISTS artifacts JSONB,
  ADD COLUMN IF NOT EXISTS backfill_error TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'saved_models_storage_backend_check'
  ) THEN
    ALTER TABLE saved_models
      ADD CONSTRAINT saved_models_storage_backend_check
      CHECK (storage_backend IN ('0g', 'b2'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_saved_models_backend
  ON saved_models(storage_backend, upload_status);
```

Existing rows default to `'0g'`. New uploads explicitly write `'b2'`. Backfill flips successful rows to `'b2'` and leaves failed rows alone.

### Artifact receipt shape

`artifacts` is a JSON object keyed by artifact kind:

```json
{
  "code": {
    "key": "v1/wallets/0xabc.../sessions/<uuid>/v3/model.py",
    "sha256": "<64 hex chars>",
    "size": 1234,
    "contentType": "text/x-python; charset=utf-8"
  },
  "stl": { "...": "..." },
  "step": { "...": "..." },
  "glb": { "...": "..." },
  "dimViews": { "...": "..." }
}
```

Missing artifacts are omitted. A version is `complete` only if `code` exists; the other four are optional, matching the current uploader.

### DB/service changes

- `ModelVersionCompleteInput` gains `storageBackend` and `artifacts`; `rootHashCode` becomes optional.
- `completeModelVersion` writes `storage_backend`, `artifacts`, and, when supplied, the legacy `root_hash_*` / `tx_seqs`.
- `PartialArtifacts` gains `artifacts`; `failModelVersion` persists partial receipts only when the row has none, mirroring the current root-hash guard.
- `createModelVersion` writes `storage_backend: 'b2'` for new uploads.
- `toIteration` returns `storageBackend` and `artifacts`.
- Add `updateModelArtifacts(wallet, id, { storageBackend, artifacts })` for the backfill, or reuse `completeModelVersion` with optional root hashes.

### Key layout

```
v1/wallets/{walletLower}/sessions/{sessionId}/v{version}/{filename}
```

| Kind | Filename | Content type |
|---|---|---|
| `code` | `model.py` | `text/x-python; charset=utf-8` |
| `stl` | `model.stl` | `model/stl` |
| `step` | `model.step` | `application/step` |
| `glb` | `model.glb` | `model/gltf-binary` |
| `dimViews` | `dim-views.json` | `application/json` |

Version numbers are monotonic per session and never reused (v7 trigger), so the key is unique. The `v1/` prefix leaves room for a future layout change. Keys are generated server-side; never accept a client-supplied key.

### Upload flow

1. `POST /api/models/upload-to-0g` (keep the route path for compatibility; rename later if desired) validates the payload and creates the pending `saved_models` row with `storage_backend = 'b2'`.
2. It opens SSE and emits the existing `version` event.
3. For each artifact in order (`code`, `stl`, `step`, `glb`, `dimViews`):
   - convert to a `Buffer`;
   - compute SHA-256;
   - `putObject` with `ContentType` and metadata (`sha256`, `modelId`, `sessionId`, `version`);
   - emit `progress` with `{ file, label, status: 'done', artifact: { key, sha256, size }, step, total: 5 }`.
4. After all puts, call `completeModelVersion` with `storageBackend: 'b2'`, the receipts, and the existing metadata (parameters, inspection, bounding box, snapshots, dim views).
5. Emit `done` with `storageBackend: 'b2'`, `artifacts`, and the existing identity fields.
6. On any error, delete the objects written in this attempt best-effort, call `failModelVersion` with the partial receipts, and emit `error`.

Compatibility: keep `rootHash`/`txSeq` fields in the event payloads as optional for legacy readers; new readers use `artifact`. The frontend should prefer `artifact` when present.

### Read flow

`fetchModelContents(row)` branches on `row.storage_backend`:

- `'b2'`: for each receipt key, `getObject`; return `code` as UTF-8, `stlBase64`/`stepBase64`/`glbBase64` as base64, and parse `dimViews` JSON (falling back to `row.dim_views`).
- `'0g'`: existing `fetchFrom0G` with decryption.

The route response shape stays the same so `useChatSessions` can hydrate the viewer without changes. This means every chat load and preview downloads all present artifacts; at the free tier, egress is capped at 3× average stored (~30 GB/month at 10 GB). Monitor it, and add a read-through cache or preview signed URLs if it binds.

### Download flow

Add `GET /api/models/:id/artifacts/:kind/url` with `authMiddleware`:

1. Load the version by id and wallet (ownership check).
2. Validate `kind` against the enum.
3. Return `{ url, sha256, size, contentType, filename }` using a pre-signed `GetObject` URL (10-minute expiry).
4. For legacy `'0g'` rows, return 409 with `storageBackend: '0g'` so the UI can fall back to the existing route.

`ExportSection` should use this endpoint for B2 rows. Preview can stay on the existing base64 hydration path for now; moving preview to a signed GLB URL is a follow-up optimization.

Do not create a public or unauthenticated `/artifact/:key` route. Keys contain wallet and session identifiers and are guessable.

### Delete and rewind

`rewindToVersion` currently deletes newer versions and messages. After the DB delete succeeds, call `deleteArtifacts(row)` for each removed row: iterate the receipt keys and `deleteObject` best-effort. Log failures; do not block or fail the rewind. A later reconciliation script can list bucket prefixes and delete objects with no DB row.

### Failure handling

- Missing `B2_*` env: fail fast at startup with a clear message.
- Put failure: mark the version `failed`, persist partial receipts, delete written objects best-effort.
- DB completion failure: mark failed, delete objects best-effort (the current 0G route already has an analogous branch).
- Read failure: return 502 with the artifact kind and a short error; do not return partial base64 that silently corrupts the viewer.
- Quota/403 from B2: surface a distinct “storage unavailable” error so the UI does not label it a generation failure.

### Backfill

`scripts/backfill-0g-to-b2.ts`:

1. Select `saved_models` where `storage_backend = '0g'`, `upload_status = 'complete'`, and `root_hash_code IS NOT NULL`.
2. For each row, fetch each existing root hash via `fetchFrom0G` (decrypt with `FILE_MASTER_KEY`), compute SHA-256, put to B2 under the row's key prefix, and collect receipts.
3. Verify one artifact per row by reading it back and comparing SHA-256.
4. Update the row: `storage_backend = 'b2'`, `artifacts = receipts`, `backfill_error = null`. Keep `root_hash_*` and `tx_seqs` untouched.
5. On failure, write `backfill_error` and leave the row on `'0g'` so it can be retried.
6. Flags: `--dry-run`, `--limit N`, `--session <uuid>`, `--force` (re-copy even if already b2).
7. Idempotent: skip rows already `'b2'` unless `--force`.

Failed/pending rows are not backfilled; they have no usable blobs. The UI already refuses preview/rewind for them.

Run the backfill before deleting the 0G read path. 0G storage is endowment-funded for a fixed period, so the window is not indefinite.

### Export

Account-menu `GET /api/export` (auth) streams a ZIP. The frontend has no settings page, so the trigger lives in the wallet popover in the sidebar.

```
vibecad-export-{walletShort}-{YYYY-MM-DD}.zip
├── manifest.json
├── session-{id}/
│   ├── session.json          # session row + full transcript
│   ├── v1/
│   │   ├── metadata.json     # parameters, inspection, bbox, snapshots, dim views
│   │   ├── model.py
│   │   ├── model.stl
│   │   ├── model.step
│   │   ├── model.glb
│   │   └── dim-views.json
│   └── v2/...
```

`manifest.json`:

```json
{
  "wallet": "0x...",
  "exportedAt": "2026-11-22T...",
  "storage": { "bucket": "chamfer-ai-storage" },
  "errors": [],
  "sessions": [
    {
      "id": "...",
      "name": "...",
      "sessionFile": "session-.../session.json",
      "versions": [
        {
          "version": 1,
          "modelId": "...",
          "createdAt": "...",
          "source": "generate",
          "storageBackend": "b2",
          "metadataFile": "session-.../v1/metadata.json",
          "artifacts": [
            { "kind": "code", "path": "session-.../v1/model.py", "sha256": "...", "size": 123 }
          ]
        }
      ]
    }
  ]
}
```

Use `archiver` (or an equivalent streaming ZIP library). For legacy rows, list the root hashes in the manifest and fetch/decrypt the bytes from 0G. For failed or missing artifacts, add a `MISSING.txt` note, push an entry to `manifest.errors`, and keep the stream alive — a ZIP cannot switch to a 502 after it has started. Append `manifest.json` last so the error list is complete. No CIDs yet; the manifest schema can add `cid` per artifact later.

### UI changes

- **`IterationHistory.tsx`:** move the `useMemo` above the early `iterations.length === 0` return. This is the cause of the “Rendered more hooks than during the previous render” error in the screenshot. Do not leave conditional hooks.
- **`RootHashes.tsx`:** for B2 rows, show “Backblaze B2” plus a shortened SHA-256, size, and copy action. Keep the legacy 0G hash/explorer display for `storageBackend === '0g'`.
- **`ExportSection.tsx`:** request a signed URL for B2 artifacts; keep the 0G fallback for legacy rows.
- **`useModelStorage.ts`:** rename the upload function to `uploadModelArtifacts` (update its call sites). Parse `artifact` from progress events; keep `rootHash`/`txSeq` parsing for compatibility.
- **Types:** add `StorageBackend = '0g' | 'b2'`, `ArtifactKind`, `ArtifactReceipt`, and `artifacts`/`storageBackend` fields to `ModelIteration`.
- Replace user-facing “0G” labels with “storage” or “B2” where the backend is B2; keep “0G” for legacy rows.

**Receipt propagation (easy to miss).** `rootHashes` is threaded through several layers today. Every place that copies or counts it must also carry `storageBackend` and `artifacts`, otherwise B2 versions will look empty:

- `lib/iterations.ts` — `attachIterationsToMessages` copies `rootHashes` from the active iteration; add `artifacts` and `storageBackend`.
- `components/chat/IterationHistory.tsx` — `artifactCount`, `hasLiveData`, and the fallback card currently derive from `rootHashes`; count `artifacts` too, and pass both to `RootHashes`.
- `components/chat/ChatPanel.tsx` — the fallback props for the newest message need the artifact receipts.
- `hooks/useChatSessions.ts` — hydration sets `rootHashes`/`txSeqs`; also set `artifacts`/`storageBackend`, and stamp the matching message.
- `hooks/useIterations.ts` — preview/restore hydration sets `rootHashes`/`txSeqs`; also set `artifacts`/`storageBackend`.
- `hooks/useGeneration.ts` — after upload, the assistant message is stamped with `uploadResult.rootHashes`; stamp `artifacts`/`storageBackend` too.
- `hooks/useModelStorage.ts` — the `done` handler sets `rootHashes`/`txSeqs`; set `artifacts`/`storageBackend` from the event.
- `components/cad/InspectPanel.tsx` — the export section receives `rootHashes.stl`/`.step`; pass the artifacts or the model id so it can build signed URLs.

A useful rule for the builder: treat `artifacts` as the new source of truth for B2 rows, and `rootHashes` as a legacy fallback. Do not make `rootHashes` a required condition for showing a stored version.

### Config

Already present in `backend/ai-server/.env` (and placeholders in `.env.example`):

```
B2_BUCKET=chamfer-ai-storage
B2_REGION=eu-central-003
B2_ENDPOINT=https://s3.eu-central-003.backblazeb2.com
B2_KEY_ID=...
B2_APPLICATION_KEY=...
```

Add a startup validation that all five are present and non-empty. Add `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`; add `archiver` for export. Do not log the application key or signed URLs.

## Security

- Bucket stays private; no public bucket, no `r2.dev`-style public URL.
- Application key is scoped to the bucket and limited to the capabilities the app uses.
- All model routes use `authMiddleware` and ownership checks.
- Pre-signed URLs expire in 10 minutes and are returned only after ownership validation.
- No client-supplied keys or filenames. `kind` is an enum.
- Sanitize `Content-Disposition` filenames; do not reflect raw user input.
- `.env` is gitignored; verify with `git check-ignore` before committing.
- **Auth limitation:** `authMiddleware` accepts any well-formed wallet address as `Bearer <address>` and does not verify a signature or Web3Auth token. The private bucket and signed URLs are therefore not a cryptographic per-wallet boundary; a caller who knows a wallet address can act as it. This migration does not change that. Hardening auth is a separate pre-launch workstream, and the UI copy should not claim more privacy than the auth layer provides.

## Testing and verification

- Unit: key builder, SHA-256 helper, artifact serialization, `kind` validation, `toIteration` mapping for both backends. Unit tests inject fake stores and clients and never touch B2.
- Manual integration (disposable session/version, cleaned up afterward):
  - upload a version → row complete → read back → SHA-256 matches;
  - force a middle put failure → row failed, written objects hidden;
  - signed URL returns bytes and expires;
  - rewind hides objects for removed versions; the lifecycle rule reclaims them after a day;
  - backfill dry-run reports candidate count and bytes, then one real 0G row, with readback verification.
- Egress check: record B2 egress after a day of normal use; if it approaches 3× stored, add a read-through cache or preview signed URLs.
- Manual: generate a model; reload the chat; preview the latest and an older version; export STL/STEP; rewind; download the settings ZIP and verify the manifest hashes.
- Check the B2 dashboard after the test: storage well under 10 GB, no unexpected Class D spikes.
- Confirm `git status` contains no `.env` and no secrets.

## Rollout phases

1. **Backend core:** artifact store, B2 driver, migration, upload/read flows, completion/failure writes.
2. **Frontend:** receipt display, signed downloads, types, hooks fix, label cleanup.
3. **Backfill:** script, dry-run, migrate complete 0G rows, verify samples.
4. **Export:** settings ZIP + manifest.
5. **Cleanup:** remove the 0G upload path and env vars; keep legacy read only until backfill is verified, then retire.

Phases 1–2 unblock new models. Phase 3 preserves old ones. Phase 4 delivers the “user owns their data” story.

## Open items for the builder

- Exact copy for the B2 receipt card (short hash, size, copy button) is a UI call.
- Whether to use `archiver` or `yazl` for streaming ZIPs is an implementation call.
- Whether to keep the `/upload-to-0g` route name for one release or rename it immediately is an implementation call; the frontend constant can alias either way.
- Whether to add a reconciliation script for orphaned objects in this phase or defer it.
