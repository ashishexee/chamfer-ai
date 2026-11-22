# Backblaze B2 Artifact Storage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move new model artifacts to the private Backblaze B2 bucket `chamfer-ai-storage` while keeping every previously upload-complete 0G version readable, and add verifiable receipts, signed downloads, a settings export, and a one-time 0G backfill.

**Architecture:** A small `ArtifactStore` interface wraps S3 Put/Get/Delete/presign. New uploads write five objects under a per-version prefix and store a JSONB receipt on `saved_models`. `fetchModelContents` branches on `saved_models.storage_backend`, so B2 rows read from B2 and legacy rows keep using the existing 0G read/decrypt path. Postgres remains the index and commit point; no binaries go in the database.

**Tech Stack:** TypeScript, Express, Supabase Postgres, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `archiver`, React 19, Vite, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-22-backblaze-b2-storage-design.md`

## Global Constraints

- B2 bucket `chamfer-ai-storage`, region `eu-central-003`, endpoint `https://s3.eu-central-003.backblazeb2.com`. Private bucket, SSE-B2 at rest.
- New uploads always write `storage_backend = 'b2'`. Existing rows with `storage_backend = '0g'` (or null) keep reading from 0G; never change their backend until a backfill PUT and readback both succeed.
- `root_hash_*` and `tx_seqs` stay for legacy provenance. New rows use `storage_backend` + `artifacts` JSONB.
- No binaries in Postgres, no public bucket, no unauthenticated key-based routes.
- Every artifact receipt stores the object `key`, hex `sha256` of the plaintext, byte `size`, and `contentType`.
- `FILE_MASTER_KEY` is used only to decrypt legacy 0G blobs. New B2 uploads are not app-encrypted.
- **B2 deletion is a hide marker, not a byte reclaim.** `DeleteObject` without a `versionId` inserts a delete marker and keeps the bytes. A lifecycle rule on prefix `v1/` must delete noncurrent versions after 1 day; without it the 10 GB math is wrong. `deleteArtifacts` is therefore best-effort hiding, and the rule does the reclamation.
- **Auth is inherited, not strengthened.** `authMiddleware` accepts any well-formed wallet address as `Bearer <address>`; it does not verify a signature or Web3Auth token. The bucket and signed URLs are not a per-wallet cryptographic boundary until auth is hardened. Treat that as a pre-launch follow-up, not part of this migration.
- **Egress is 3× average stored.** At 10 GB stored that is ~30 GB/month. Every chat load and preview downloads all present artifacts; monitor B2 egress and add a read-through cache or preview signed URLs if it binds.
- **Unit tests never touch B2.** They inject fake clients/stores. Manual integration checks use a disposable session/version and delete the row and its `v1/` prefix afterward. The backfill dry-run reports candidate count and bytes before any upload.
- Backend tests: `npx vitest run tests/<file>.test.ts` from `backend/ai-server`.
- Frontend checks: `npm run build` and `npm run lint` from `frontend`.
- Commit after every task.

## Review Focus

1. **Legacy 0G rows still render after the switch.** A row with `storage_backend = '0g'` must return code, STL, STEP, GLB, and dim views through the existing 0G path; preview, export, and rewind must keep working. Tested in Task 5.
2. **Partial B2 uploads never look complete.** A failed middle PUT must leave `upload_status = 'failed'`, not `complete`, and must not silently leave a version whose receipt points at missing objects. Tested by the failure-branch check in Task 4.
3. **B2 rows are not mistaken for empty versions.** The UI currently derives “has artifacts” from `rootHashes`; B2 rows have none. Receipt counting and propagation must include `artifacts`. Tested by the build checks and the manual matrix in Task 7.
4. **Signed downloads enforce ownership and an allow-list.** A request claiming a different wallet, or an unknown `kind`, must not receive a URL. Tested manually in Task 5. This checks route logic, not cryptographic auth: the current Bearer-wallet middleware is spoofable (see Global Constraints).
5. **Missing B2 configuration fails at startup.** An empty `B2_KEY_ID` must not silently fall back to an anonymous client or another bucket. Tested in Task 2.

---

## File Structure

**Backend — new**
- `src/services/artifacts.ts` — artifact kinds, filenames/content types, key builder, SHA-256, payload-to-buffer conversion.
- `src/services/artifactStore.ts` — `ArtifactStore` interface, S3/B2 driver, env validation, lazy singleton.
- `src/services/modelContents.ts` — backend-aware `fetchModelContents` and artifact deletion, kept free of Express/Supabase so it can be unit-tested.
- `src/lib/backfill.ts` — pure candidate selection for the migration script.
- `scripts/backfill-0g-to-b2.ts` — one-time migration runner.
- `src/routes/export.routes.ts` — streaming ZIP export.
- `src/lib/exportManifest.ts` — pure manifest builder.
- `docs/supabase_migration_v8.sql` — schema migration.

**Backend — modified**
- `src/services/db.ts` — new columns, completion/failure writes, column list, backfill update.
- `src/lib/serialize.ts` — `storageBackend` + `artifacts` in the client shape.
- `src/routes/models.routes.ts` — B2 upload, backend-aware read, signed download, rewind cleanup.
- `src/index.ts` — mount `/api/export`.
- `package.json` — AWS SDK, presigner, archiver.

**Frontend — modified**
- `src/types/index.ts` — backend/artifact types on messages and iterations.
- `src/hooks/useAppStore.ts` — `artifacts` / `storageBackend` state.
- `src/lib/iterations.ts` — propagate receipts when attaching versions.
- `src/hooks/useModelStorage.ts` — B2 upload events.
- `src/hooks/useGeneration.ts` — stamp the assistant message with receipts.
- `src/hooks/useChatSessions.ts` — hydrate receipts.
- `src/hooks/useIterations.ts` — apply receipts on preview/rewind.
- `src/components/chat/ChatPanel.tsx` — pass fallback receipts.
- `src/components/chat/IterationHistory.tsx` — hooks fix + receipt-aware counts.
- `src/components/chat/RootHashes.tsx` — B2 receipt card, legacy 0G card.
- `src/components/cad/InspectPanel.tsx` — pass model id/receipts to export.
- `src/components/cad/ExportSection.tsx` — signed-URL downloads for B2.
- `src/lib/constants.ts` — artifact URL endpoint.
- `src/components/layout/Sidebar.tsx` — “Download my data”.
- `src/App.tsx` — export handler.

---

### Task 1: Artifact Primitives

**Files:**
- Create: `backend/ai-server/src/services/artifacts.ts`
- Test: `backend/ai-server/tests/artifacts.test.ts`

**Interfaces:**
- Produces: `StorageBackend`, `ArtifactKind`, `ArtifactReceipt`, `ArtifactReceipts`, `ARTIFACT_KINDS`, `ARTIFACT_FILES`, `isArtifactKind(value)`, `artifactKey(wallet, sessionId, version, kind)`, `sha256Hex(buffer)`, `toBuffer(value, isBase64)`, `buildArtifactInputs(payload)`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import {
  artifactKey,
  buildArtifactInputs,
  isArtifactKind,
  sha256Hex,
  toBuffer,
} from '../src/services/artifacts';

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
    expect(isArtifactKind('../etc/passwd')).toBe(false);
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/artifacts.test.ts`
Expected: FAIL because `../src/services/artifacts` does not exist.

- [ ] **Step 3: Implement `src/services/artifacts.ts`**

```ts
import crypto from 'crypto';

export type StorageBackend = '0g' | 'b2';
export type ArtifactKind = 'code' | 'stl' | 'step' | 'glb' | 'dimViews';

export interface ArtifactReceipt {
  key: string;
  sha256: string;
  size: number;
  contentType: string;
}

export type ArtifactReceipts = Partial<Record<ArtifactKind, ArtifactReceipt>>;

export const ARTIFACT_KINDS: readonly ArtifactKind[] = [
  'code', 'stl', 'step', 'glb', 'dimViews',
];

export const ARTIFACT_FILES: Record<
  ArtifactKind,
  { filename: string; contentType: string; isBase64: boolean }
> = {
  code: { filename: 'model.py', contentType: 'text/x-python; charset=utf-8', isBase64: false },
  stl: { filename: 'model.stl', contentType: 'model/stl', isBase64: true },
  step: { filename: 'model.step', contentType: 'application/step', isBase64: true },
  glb: { filename: 'model.glb', contentType: 'model/gltf-binary', isBase64: true },
  dimViews: { filename: 'dim-views.json', contentType: 'application/json', isBase64: false },
};

export function isArtifactKind(value: string): value is ArtifactKind {
  return (ARTIFACT_KINDS as readonly string[]).includes(value);
}

export function artifactKey(
  wallet: string,
  sessionId: string,
  version: number,
  kind: ArtifactKind,
): string {
  return `v1/wallets/${wallet.toLowerCase()}/sessions/${sessionId}/v${version}/${ARTIFACT_FILES[kind].filename}`;
}

export function sha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function toBuffer(value: string, isBase64: boolean): Buffer {
  return isBase64 ? Buffer.from(value, 'base64') : Buffer.from(value, 'utf-8');
}

export function buildArtifactInputs(payload: {
  code: string;
  stlBase64?: string;
  stepBase64?: string;
  glbBase64?: string;
  dimViews?: Record<string, string>;
}): Array<{ kind: ArtifactKind; body: Buffer; contentType: string }> {
  const inputs: Array<{ kind: ArtifactKind; body: Buffer; contentType: string }> = [
    { kind: 'code', body: toBuffer(payload.code, false), contentType: ARTIFACT_FILES.code.contentType },
  ];
  const optional: Array<[ArtifactKind, string | undefined]> = [
    ['stl', payload.stlBase64],
    ['step', payload.stepBase64],
    ['glb', payload.glbBase64],
  ];
  for (const [kind, value] of optional) {
    if (!value) continue;
    inputs.push({
      kind,
      body: toBuffer(value, true),
      contentType: ARTIFACT_FILES[kind].contentType,
    });
  }
  if (payload.dimViews && Object.keys(payload.dimViews).length > 0) {
    inputs.push({
      kind: 'dimViews',
      body: Buffer.from(JSON.stringify(payload.dimViews), 'utf-8'),
      contentType: ARTIFACT_FILES.dimViews.contentType,
    });
  }
  return inputs;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/artifacts.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add backend/ai-server/src/services/artifacts.ts backend/ai-server/tests/artifacts.test.ts
git commit -m "feat(storage): add artifact kinds, keys, and hashing"
```

---

### Task 2: B2 Artifact Store

**Files:**
- Create: `backend/ai-server/src/services/artifactStore.ts`
- Test: `backend/ai-server/tests/artifact-store.test.ts`
- Modify: `backend/ai-server/package.json`

**Interfaces:**
- Consumes: `ArtifactReceipt`, `sha256Hex` from Task 1.
- Produces: `PutArtifactInput`, `ArtifactStore`, `S3LikeClient`, `Signer`, `createS3ArtifactStore(client, bucket, signer?)`, `assertB2Config()`, `createB2StoreFromEnv()`, `getArtifactStore()`, `resetArtifactStoreForTests()`.

- [ ] **Step 1: Install the AWS SDK packages**

Run from `backend/ai-server`: `npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner`
Expected: both packages appear in `dependencies`.

- [ ] **Step 2: Write the failing test**

```ts
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import { createS3ArtifactStore } from '../src/services/artifactStore';

function fakeClient() {
  const send = vi.fn(async (command: any) => {
    if (command instanceof GetObjectCommand) {
      return { Body: { transformToByteArray: async () => new Uint8Array(Buffer.from('hello')) } };
    }
    return {};
  });
  return { send };
}

describe('createS3ArtifactStore', () => {
  it('puts an object and returns a receipt', async () => {
    const client = fakeClient();
    const store = createS3ArtifactStore(client as any, 'bucket', async () => 'https://signed');
    const receipt = await store.put({
      key: 'v1/x',
      body: Buffer.from('hello'),
      contentType: 'text/plain',
    });

    expect(receipt).toEqual({
      key: 'v1/x',
      sha256: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
      size: 5,
      contentType: 'text/plain',
    });
    expect(client.send.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand);
  });

  it('reads bytes back', async () => {
    const store = createS3ArtifactStore(fakeClient() as any, 'bucket', async () => 'https://signed');
    await expect(store.get('v1/x')).resolves.toEqual(Buffer.from('hello'));
  });

  it('deletes an object', async () => {
    const client = fakeClient();
    const store = createS3ArtifactStore(client as any, 'bucket', async () => 'https://signed');
    await store.delete('v1/x');
    expect(client.send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
  });

  it('returns the injected signed URL', async () => {
    const store = createS3ArtifactStore(fakeClient() as any, 'bucket', async () => 'https://signed');
    await expect(store.signedUrl('v1/x')).resolves.toBe('https://signed');
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run tests/artifact-store.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 4: Implement `src/services/artifactStore.ts`**

```ts
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { sha256Hex, type ArtifactReceipt } from './artifacts';

export interface PutArtifactInput {
  key: string;
  body: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
}

export interface ArtifactStore {
  put(input: PutArtifactInput): Promise<ArtifactReceipt>;
  get(key: string): Promise<Buffer>;
  getText(key: string): Promise<string>;
  delete(key: string): Promise<void>;
  signedUrl(key: string, expiresInSeconds?: number): Promise<string>;
}

export interface S3LikeClient {
  send(command: unknown): Promise<any>;
}

export type Signer = (
  client: any,
  command: any,
  options: { expiresIn: number },
) => Promise<string>;

const REQUIRED_ENV = [
  'B2_BUCKET', 'B2_REGION', 'B2_ENDPOINT', 'B2_KEY_ID', 'B2_APPLICATION_KEY',
] as const;

export function assertB2Config(): void {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing Backblaze B2 configuration: ${missing.join(', ')}`);
  }
}

export function createS3ArtifactStore(
  client: S3LikeClient,
  bucket: string,
  signer: Signer = getSignedUrl as Signer,
): ArtifactStore {
  const get = async (key: string): Promise<Buffer> => {
    const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!result.Body?.transformToByteArray) throw new Error(`Empty object body for ${key}`);
    return Buffer.from(await result.Body.transformToByteArray());
  };

  return {
    async put(input) {
      const sha256 = sha256Hex(input.body);
      await client.send(new PutObjectCommand({
        Bucket: bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
        Metadata: { ...input.metadata, sha256 },
      }));
      return { key: input.key, sha256, size: input.body.length, contentType: input.contentType };
    },
    get,
    getText: async (key) => (await get(key)).toString('utf-8'),
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    async signedUrl(key, expiresInSeconds = 600) {
      return signer(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: expiresInSeconds,
      });
    },
  };
}

let cached: ArtifactStore | null = null;

export function createB2StoreFromEnv(): ArtifactStore {
  assertB2Config();
  const client = new S3Client({
    region: process.env.B2_REGION!,
    endpoint: process.env.B2_ENDPOINT!,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.B2_KEY_ID!,
      secretAccessKey: process.env.B2_APPLICATION_KEY!,
    },
  });
  return createS3ArtifactStore(client, process.env.B2_BUCKET!);
}

export function getArtifactStore(): ArtifactStore {
  if (!cached) cached = createB2StoreFromEnv();
  return cached;
}

export function resetArtifactStoreForTests(): void {
  cached = null;
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run tests/artifact-store.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 6: Add a startup-config test**

Add to the same test file:

```ts
import { assertB2Config } from '../src/services/artifactStore';

it('names every missing B2 setting', () => {
  const saved = { ...process.env };
  for (const key of ['B2_BUCKET', 'B2_REGION', 'B2_ENDPOINT', 'B2_KEY_ID', 'B2_APPLICATION_KEY']) {
    delete process.env[key];
  }
  expect(() => assertB2Config()).toThrow(/B2_BUCKET, B2_REGION, B2_ENDPOINT, B2_KEY_ID, B2_APPLICATION_KEY/);
  process.env = saved;
});
```

Run: `npx vitest run tests/artifact-store.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 7: Configure the noncurrent-version lifecycle rule**

In the B2 console → `chamfer-ai-storage` → **Lifecycle Settings**, add a rule:

- File path prefix: `v1/`
- Delete noncurrent versions after: **1 day**

This is required because S3 `DeleteObject` only inserts a hide marker; the bytes remain. The rule reclaims failed-upload and deleted-version bytes.

If using the S3 API instead, the equivalent configuration is:

```xml
<LifecycleConfiguration>
  <Rule>
    <ID>expire-noncurrent-artifacts</ID>
    <Status>Enabled</Status>
    <Filter><Prefix>v1/</Prefix></Filter>
    <NoncurrentVersionExpiration><NoncurrentDays>1</NoncurrentDays></NoncurrentVersionExpiration>
  </Rule>
</LifecycleConfiguration>
```

Verify it with `aws s3api get-bucket-lifecycle-configuration --bucket chamfer-ai-storage --endpoint-url https://s3.eu-central-003.backblazeb2.com` or the console. Expected: the `expire-noncurrent-artifacts` rule is listed.

- [ ] **Step 8: Commit**

```bash
git add backend/ai-server/package.json backend/ai-server/package-lock.json backend/ai-server/src/services/artifactStore.ts backend/ai-server/tests/artifact-store.test.ts
git commit -m "feat(storage): add B2 S3 artifact store"
```

---

### Task 3: Schema, DB Writes, and Serialization

**Files:**
- Create: `docs/supabase_migration_v8.sql`
- Modify: `backend/ai-server/src/services/db.ts`
- Modify: `backend/ai-server/src/lib/serialize.ts`
- Test: `backend/ai-server/tests/serialize.test.ts`

**Interfaces:**
- Consumes: `ArtifactReceipts`, `StorageBackend` from Task 1.
- Produces: `saved_models.storage_backend`, `saved_models.artifacts`; `toIteration()` returns `storageBackend` and `artifacts`; `completeModelVersion` accepts `storageBackend` + `artifacts`; `failModelVersion` accepts partial receipts.

- [ ] **Step 1: Write the failing serialization test**

```ts
import { describe, expect, it } from 'vitest';
import { toIteration } from '../src/lib/serialize';

const base = {
  id: 'm1', name: 'Iteration 1', version: 1, message_order: 0,
  upload_status: 'complete', source: 'generate',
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/serialize.test.ts`
Expected: FAIL because `storageBackend`/`artifacts` are absent.

- [ ] **Step 3: Create `docs/supabase_migration_v8.sql`**

```sql
-- B2 artifact receipts. Safe to re-run.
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

NOTIFY pgrst, 'reload schema';
```

- [ ] **Step 4: Modify `src/services/db.ts`**

Add `storage_backend` and `artifacts` to `ITERATION_COLUMNS`.

Extend the input types:

```ts
import type { ArtifactReceipts, StorageBackend } from './artifacts';

export interface ModelVersionInput {
  // existing fields...
  storageBackend?: StorageBackend;
}

export interface ModelVersionCompleteInput extends ModelVersionInput {
  rootHashCode?: string;       // was required
  rootHashStl?: string;
  rootHashStep?: string;
  rootHashGlb?: string;
  rootHashDimViews?: string;
  txSeqs?: Record<string, number> | null;
  artifacts?: ArtifactReceipts;
}

export interface PartialArtifacts {
  rootHashes?: { code?: string; stl?: string; step?: string; glb?: string; dimViews?: string };
  txSeqs?: Record<string, number> | null;
  artifacts?: ArtifactReceipts;
}
```

In `modelVersionRow`, add `storage_backend: model.storageBackend ?? '0g'`.

In `completeModelVersion`, add `storage_backend: model.storageBackend ?? '0g'` and `artifacts: model.artifacts ?? null`; keep the root-hash writes but use `?? null`.

In `failModelVersion`, select `artifacts` alongside `root_hash_code`, and persist `partialPayload.artifacts = partial.artifacts` only when the row has no artifacts.

In `createModelVersion`, the upload route will pass `storageBackend: 'b2'`; the legacy `saveModelMetadata` continues to pass `'0g'`.

- [ ] **Step 5: Modify `src/lib/serialize.ts`**

```ts
import type { ArtifactReceipts, StorageBackend } from '../services/artifacts';

// inside the returned object:
storageBackend: (row.storage_backend || '0g') as StorageBackend,
artifacts: (row.artifacts || null) as ArtifactReceipts | null,
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run tests/serialize.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 7: Apply the migration**

Open the Supabase SQL editor for the project and run `docs/supabase_migration_v8.sql`.
Expected: `ALTER TABLE`, `CREATE INDEX`, and `NOTIFY` succeed. If using `psql`, run it with the database connection string; the anon/service key is not a SQL endpoint.

- [ ] **Step 8: Commit**

```bash
git add docs/supabase_migration_v8.sql backend/ai-server/src/services/db.ts backend/ai-server/src/lib/serialize.ts backend/ai-server/tests/serialize.test.ts
git commit -m "feat(storage): add B2 receipts to the model schema"
```

---

### Task 4: Upload New Versions to B2

**Files:**
- Modify: `backend/ai-server/src/routes/models.routes.ts`

**Interfaces:**
- Consumes: `buildArtifactInputs`, `artifactKey`, `ARTIFACT_KINDS`, `ARTIFACT_FILES`, `ArtifactReceipts`, `getArtifactStore`.
- Produces: the same `POST /api/models/upload-to-0g` SSE contract, with `progress.artifact` and `done.artifacts` + `done.storageBackend = 'b2'`.

- [ ] **Step 1: Update imports and the route**

Replace the upload import:

```ts
import { fetchFrom0G } from '../services/zgStorage';
import {
  ARTIFACT_FILES, ARTIFACT_KINDS, artifactKey, buildArtifactInputs,
  type ArtifactKind, type ArtifactReceipts,
} from '../services/artifacts';
import { getArtifactStore } from '../services/artifactStore';
```

In `POST /upload-to-0g`:

- Pass `storageBackend: 'b2'` to `createModelVersion`.
- Build `const inputs = buildArtifactInputs({ code, stlBase64, stepBase64, glbBase64, dimViews });`
- Build `const byKind = new Map(inputs.map((input) => [input.kind, input]));`
- Build `const artifacts: ArtifactReceipts = {}; const written: string[] = [];`
- Iterate `ARTIFACT_KINDS` in order. For each kind:
  - If no input: emit `{ type: 'progress', file: kind, label, status: 'skipped', step, total: 5 }` and continue.
  - Emit `uploading`.
  - Compute `const key = artifactKey(walletAddress, chatSessionId, created.version, kind);`
  - `const receipt = await getArtifactStore().put({ key, body: input.body, contentType: input.contentType, metadata: { modelId: created.id, sessionId: chatSessionId, version: String(created.version) } });`
  - `artifacts[kind] = receipt; written.push(key);`
  - Emit `done` with `artifact: receipt`.
- On success, call `completeModelVersion(walletAddress, created.id, { ...existing fields, storageBackend: 'b2', artifacts })`.
- On failure, `await Promise.allSettled(written.map((key) => getArtifactStore().delete(key)));` then `failModelVersion(..., { artifacts })`.
- The `done` event carries `storageBackend: 'b2'` and `artifacts`; omit `rootHashes`/`txSeqs` or send `null`.
- Keep the route path for one release; the frontend constant still points at `/upload-to-0g`.

- [ ] **Step 2: Type-check**

Run from `backend/ai-server`: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Run the existing tests**

Run: `npm test`
Expected: all backend tests pass.

- [ ] **Step 4: Manual upload check**

Generate one model through the running app with the B2 env loaded. Expected:
- the progress card shows five steps;
- `saved_models` has `storage_backend = 'b2'`, `upload_status = 'complete'`, and `artifacts` with a `code` key;
- the bucket contains `v1/wallets/<wallet>/sessions/<session>/v<version>/model.py` and the other present artifacts;
- the row's `root_hash_code` is null.

- [ ] **Step 5: Commit**

```bash
git add backend/ai-server/src/routes/models.routes.ts
git commit -m "feat(storage): upload new model artifacts to B2"
```

---

### Task 5: Backend-Aware Reads, Signed Downloads, and Rewind Cleanup

**Files:**
- Create: `backend/ai-server/src/services/modelContents.ts`
- Modify: `backend/ai-server/src/routes/models.routes.ts`
- Test: `backend/ai-server/tests/fetch-contents.test.ts`

**Interfaces:**
- Produces: `fetchModelContents(row, deps?)`, `deleteArtifacts(row, deps?)`; `GET /api/models/:id/artifacts/:kind/url` returns `{ url, sha256, size, contentType, filename }`.

- [ ] **Step 1: Write the failing read test**

```ts
import { describe, expect, it, vi } from 'vitest';

const fetch0G = vi.fn();
vi.mock('../src/services/zgStorage', () => ({
  fetchFrom0G: (...args: unknown[]) => fetch0G(...args),
  uploadTo0G: vi.fn(),
}));

import { fetchModelContents } from '../src/services/modelContents';

const base = {
  id: 'm1', name: 'Iteration 1', version: 1, message_order: 0,
  upload_status: 'complete', source: 'generate',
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
    const out = await fetchModelContents(row, { store: { get: vi.fn() } as any, fetch0G });
    expect(out.code).toBe('print(3)');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/fetch-contents.test.ts`
Expected: FAIL because `../src/services/modelContents` does not exist.

- [ ] **Step 3: Implement `src/services/modelContents.ts`**

```ts
import { toIteration } from '../lib/serialize';
import { getArtifactStore, type ArtifactStore } from './artifactStore';
import type { ArtifactKind, ArtifactReceipts } from './artifacts';
import { fetchFrom0G } from './zgStorage';

export interface ModelContentsDeps {
  store?: ArtifactStore;
  fetch0G?: typeof fetchFrom0G;
}

export async function fetchModelContents(
  row: Record<string, any>,
  deps: ModelContentsDeps = {},
) {
  const store = deps.store ?? getArtifactStore();
  const fetch0G = deps.fetch0G ?? fetchFrom0G;
  const backend = row.storage_backend === 'b2' ? 'b2' : '0g';

  if (backend === 'b2') {
    const receipts = (row.artifacts ?? {}) as ArtifactReceipts;
    const get = async (kind: ArtifactKind) =>
      receipts[kind] ? store.get(receipts[kind]!.key) : undefined;

    const [codeBuf, stlBuf, stepBuf, glbBuf, dimBuf] = await Promise.all([
      get('code'), get('stl'), get('step'), get('glb'), get('dimViews'),
    ]);

    let dimViews = row.dim_views ?? undefined;
    if (dimBuf) {
      try { dimViews = JSON.parse(dimBuf.toString('utf-8')); }
      catch { console.error('[storage] Failed to parse dim views JSON'); }
    }

    return {
      ...toIteration(row),
      code: codeBuf?.toString('utf-8'),
      stlBase64: stlBuf?.toString('base64'),
      stepBase64: stepBuf?.toString('base64'),
      glbBase64: glbBuf?.toString('base64'),
      dimViews,
    };
  }

  // Move the existing 0G branch here unchanged: fetch every present root hash
  // with fetch0G, decrypt, parse dim views, and return the same shape.
  const [code, stlBase64, stepBase64, glbBase64, dimViewsJson] = await Promise.all([
    row.root_hash_code ? fetch0G(row.root_hash_code, false) : Promise.resolve(undefined),
    row.root_hash_stl ? fetch0G(row.root_hash_stl, true) : Promise.resolve(undefined),
    row.root_hash_step ? fetch0G(row.root_hash_step, true) : Promise.resolve(undefined),
    row.root_hash_glb ? fetch0G(row.root_hash_glb, true) : Promise.resolve(undefined),
    row.root_hash_dim_views ? fetch0G(row.root_hash_dim_views, false) : Promise.resolve(undefined),
  ]);

  let dimViews: Record<string, string> | undefined;
  if (dimViewsJson) {
    try { dimViews = JSON.parse(dimViewsJson); }
    catch { console.error('[storage] Failed to parse dim views JSON from 0G'); }
  }

  return {
    ...toIteration(row),
    code,
    stlBase64,
    stepBase64,
    glbBase64,
    dimViews: dimViews || (row.dim_views ?? undefined),
  };
}

/** Best-effort removal of a version's B2 objects. Never throws. */
export async function deleteArtifacts(
  row: Record<string, any>,
  deps: { store?: ArtifactStore } = {},
): Promise<void> {
  if (row.storage_backend !== 'b2') return;
  const store = deps.store ?? getArtifactStore();
  const receipts = (row.artifacts ?? {}) as ArtifactReceipts;
  const results = await Promise.allSettled(
    Object.values(receipts).filter(Boolean).map((receipt) => store.delete(receipt!.key)),
  );
  for (const result of results) {
    if (result.status === 'rejected') {
      console.error('[storage] delete failed:', result.reason);
    }
  }
}
```

- [ ] **Step 4: Point the routes at the service**

In `models.routes.ts`, remove the local `fetchModelContents` and import it from `../services/modelContents`. Also import `deleteArtifacts`.

In the rewind route, before the RPC:

```ts
const versionsBefore = await listSessionIterations(model.chat_session_id, walletAddress);
const doomed = versionsBefore.filter((row) => row.version > model.version);
```

After a successful `rewindToVersion`, run `await Promise.allSettled(doomed.map((row) => deleteArtifacts(row)));` and log failures. This is best-effort: the rewind has already committed, so a delete failure must not change the response.

Also fix `DELETE /:id`: fetch the row with `getModelVersion(id, walletAddress)` before `deleteSavedModel`, then call `deleteArtifacts(row)` after the DB delete succeeds. The delete marker is enough; the lifecycle rule reclaims the bytes.

- [ ] **Step 5: Add the signed URL route**

```ts
router.get('/:id/artifacts/:kind/url', authMiddleware, async (req, res) => {
  const walletAddress = (req as any).walletAddress;
  const kind = req.params.kind;
  if (!isArtifactKind(kind)) {
    res.status(400).json({ error: 'Unknown artifact kind' });
    return;
  }
  const model = await getModelVersion(req.params.id, walletAddress);
  if (!model) { res.status(404).json({ error: 'Model version not found' }); return; }
  if (model.upload_status !== 'complete') {
    res.status(409).json({ error: 'This iteration has no stored artifacts', uploadStatus: model.upload_status });
    return;
  }
  if (model.storage_backend === '0g') {
    res.status(409).json({ error: 'This version is stored on 0G', storageBackend: '0g' });
    return;
  }
  const receipt = model.artifacts?.[kind];
  if (!receipt) { res.status(404).json({ error: `No ${kind} artifact` }); return; }

  const url = await getArtifactStore().signedUrl(receipt.key, 600);
  res.json({ url, sha256: receipt.sha256, size: receipt.size, contentType: receipt.contentType, filename: ARTIFACT_FILES[kind].filename });
});
```

Map storage read failures in `/:id/contents` and `/session/:id/latest` to `502` with `{ error: 'Could not load artifacts from storage', detail }` so a B2 outage is not reported as a generic 500.

- [ ] **Step 6: Run the tests**

Run: `npx vitest run tests/fetch-contents.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 7: Manual legacy verification**

With a real 0G row (`storage_backend = '0g'`, `upload_status = 'complete'`), open its chat. Expected: the latest model loads, an older version previews, STL/STEP download, and rewind works. This is the acceptance test for “previous models still render.”

- [ ] **Step 8: Commit**

```bash
git add backend/ai-server/src/services/modelContents.ts backend/ai-server/src/routes/models.routes.ts backend/ai-server/tests/fetch-contents.test.ts
git commit -m "feat(storage): read B2 and legacy 0G artifacts behind one interface"
```

---

### Task 6: Frontend Data Model and Receipt Propagation

**Files:**
- Modify: `frontend/src/types/index.ts`
- Modify: `frontend/src/hooks/useAppStore.ts`
- Modify: `frontend/src/lib/iterations.ts`
- Modify: `frontend/src/hooks/useModelStorage.ts`
- Modify: `frontend/src/hooks/useGeneration.ts`
- Modify: `frontend/src/hooks/useChatSessions.ts`
- Modify: `frontend/src/hooks/useIterations.ts`
- Modify: `frontend/src/components/chat/ChatPanel.tsx`

**Interfaces:**
- Produces: `StorageBackend`, `ArtifactKind`, `ArtifactReceipt`, `ArtifactReceipts`; `ModelIteration.storageBackend`/`.artifacts`; `Message.storageBackend`/`.artifacts`; store fields `artifacts`, `setArtifacts`, `storageBackend`, `setStorageBackend`.

- [ ] **Step 1: Add the types**

In `frontend/src/types/index.ts`:

```ts
export type StorageBackend = '0g' | 'b2';
export type ArtifactKind = 'code' | 'stl' | 'step' | 'glb' | 'dimViews';

export interface ArtifactReceipt {
  key: string;
  sha256: string;
  size: number;
  contentType: string;
}

export type ArtifactReceipts = Partial<Record<ArtifactKind, ArtifactReceipt>>;
```

Add to `ModelIteration`:

```ts
storageBackend?: StorageBackend;
artifacts?: ArtifactReceipts | null;
```

Add to `Message`:

```ts
storageBackend?: StorageBackend;
artifacts?: ArtifactReceipts | null;
```

- [ ] **Step 2: Add store state**

In `useAppStore.ts`, after the root-hash state:

```ts
const [artifacts, setArtifacts] = useState<ArtifactReceipts | null>(null);
const [storageBackend, setStorageBackend] = useState<StorageBackend | null>(null);
```

Add both pairs to the returned store object in the `// 0G storage` section. Import the types.

- [ ] **Step 3: Propagate in `attachIterationsToMessages`**

In `frontend/src/lib/iterations.ts`, add alongside `rootHashes`:

```ts
storageBackend: message.storageBackend ?? active?.storageBackend,
artifacts: message.artifacts ?? active?.artifacts,
```

- [ ] **Step 4: Update the upload hook**

In `useModelStorage.ts`:

- Reset `setArtifacts(null); setStorageBackend(null);` when an upload starts.
- On `done`: `setArtifacts(data.artifacts ?? null); setStorageBackend(data.storageBackend ?? null);` and keep the existing root-hash handling.
- Rename `uploadModelTo0G` to `uploadModelArtifacts` and update `useGeneration`, `App.tsx`, and the returned object.
- Change the status copy from “Starting 0G upload...” / “0G storage complete” to “Starting upload...” / “Storage complete”.

- [ ] **Step 5: Stamp the assistant message in `useGeneration.ts`**

At the upload completion block, accept either shape:

```ts
const receipts = uploadResult?.artifacts;
if ((receipts || uploadResult?.rootHashes) && uploadedMessageIndex !== null) {
  setMessages((prev) => {
    const next = [...prev];
    if (next[uploadedMessageIndex]) {
      next[uploadedMessageIndex] = {
        ...next[uploadedMessageIndex],
        rootHashes: uploadResult.rootHashes ?? next[uploadedMessageIndex].rootHashes,
        artifacts: receipts ?? next[uploadedMessageIndex].artifacts,
        storageBackend: uploadResult.storageBackend ?? next[uploadedMessageIndex].storageBackend,
      };
    }
    return next;
  });
}
```

Also update the failure copy that says “the model was not stored on 0G” to “the model was not stored.”

- [ ] **Step 6: Hydrate receipts in `useChatSessions.ts` and `useIterations.ts`**

In `useChatSessions.ts`, after setting root hashes:

```ts
setArtifacts(model.artifacts ?? null);
setStorageBackend(model.storageBackend ?? null);
```

and stamp `artifacts`/`storageBackend` on the matching message.

In `useIterations.ts` `applyContents`, add:

```ts
setArtifacts(model.artifacts ?? null);
setStorageBackend(model.storageBackend ?? null);
```

and add both setters to the dependency array.

- [ ] **Step 7: Pass fallback receipts through `ChatPanel.tsx`**

Add props `fallbackArtifacts` and `fallbackStorageBackend` to `IterationHistory`, sourced from `msg.artifacts` or the store’s `artifacts`, mirroring the existing root-hash fallback for the newest message.

- [ ] **Step 8: Verify**

Run from `frontend`:
- `npm run build`
- `npm run lint`
Expected: both succeed. Fix any type errors from the renamed hook or new props.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/types/index.ts frontend/src/hooks/useAppStore.ts frontend/src/lib/iterations.ts frontend/src/hooks/useModelStorage.ts frontend/src/hooks/useGeneration.ts frontend/src/hooks/useChatSessions.ts frontend/src/hooks/useIterations.ts frontend/src/components/chat/ChatPanel.tsx frontend/src/App.tsx
git commit -m "feat(ui): propagate B2 artifact receipts"
```

---

### Task 7: Receipt UI, Signed Download Buttons, and the Hooks Fix

**Files:**
- Modify: `frontend/src/components/chat/RootHashes.tsx`
- Modify: `frontend/src/components/chat/IterationHistory.tsx`
- Modify: `frontend/src/components/cad/InspectPanel.tsx`
- Modify: `frontend/src/components/cad/ExportSection.tsx`
- Modify: `frontend/src/lib/constants.ts`

**Interfaces:**
- Consumes: `ArtifactReceipts`, `StorageBackend` from Task 6; `GET /api/models/:id/artifacts/:kind/url` from Task 5.
- Produces: `MODEL_ENDPOINTS.ARTIFACT_URL(modelId, kind)`; B2 receipt rows with copy/download actions; the `useMemo` hook moved above the early return.

- [ ] **Step 1: Add the endpoint**

In `frontend/src/lib/constants.ts`:

```ts
ARTIFACT_URL: (modelId: string, kind: string) =>
  `/api/models/${modelId}/artifacts/${kind}/url`,
```

Add the export endpoint next to the other top-level constants:

```ts
export const EXPORT_ENDPOINT = '/api/export';
```

- [ ] **Step 2: Extend `RootHashes`**

Add props:

```ts
artifacts?: ArtifactReceipts | null;
storageBackend?: StorageBackend | null;
modelId?: string;
authHeaders?: () => Record<string, string>;
```

When `storageBackend === 'b2'` and `artifacts` has entries, render a row per kind:

- label from `FILE_META`;
- `sha256.slice(0, 12)…` with a copy button;
- human-readable size (`B`, `KB`, `MB`);
- a download action that fetches `${API_URL}${MODEL_ENDPOINTS.ARTIFACT_URL(modelId, kind)}` with `authHeaders()`, reads `{ url }`, and navigates to it.

Also extend `UploadProgress` in `RootHashes.tsx` and the store's `uploadProgress` type with `artifact?: ArtifactReceipt`. While an upload is running, a progress row with `artifact` should show the completed SHA-256 immediately; legacy rows keep using `rootHash`/`txSeq`.

Keep the existing 0G rendering when `storageBackend !== 'b2'` (or when `hashes` is present and `artifacts` is empty). Do not show “0G explorer” links for B2 rows.

- [ ] **Step 3: Fix `IterationHistory` hooks and counts**

Move the `artifactCount` `useMemo` **above** the `if (iterations.length === 0)` early return. React requires the same hook order on every render; the current code throws “Rendered more hooks than during the previous render” when a turn gains its first version.

Update the count:

```ts
const artifactCount = useMemo(
  () =>
    Object.values(selected.artifacts || {}).filter(Boolean).length +
    Object.values(selected.rootHashes || {}).filter(Boolean).length,
  [selected.artifacts, selected.rootHashes],
);
```

Update `hasLiveData` and the `RootHashes` props to include `artifacts`, `storageBackend`, `modelId`, and `authHeaders`. Keep the “Artifacts weren't stored” / “Artifact storage failed” messages.

- [ ] **Step 4: Update `ExportSection`**

Add props:

```ts
modelId?: string;
artifacts?: ArtifactReceipts | null;
storageBackend?: StorageBackend | null;
authHeaders?: () => Record<string, string>;
```

`handleDownload(ext)`:

1. If `artifacts?.[ext]` and `modelId`, fetch the signed URL, then `window.location.assign(url)` (or a temporary anchor).
2. Else if `rootHash`, keep the existing `/fetch-from-0g/:rootHash` path.
3. Else if local base64, keep the current blob download.

- [ ] **Step 5: Pass the new props from `InspectPanel` and `IterationHistory`**

`InspectPanel` already has `store`; pass `modelId={store.activeIterationId ?? undefined}`, `artifacts={store.artifacts}`, `storageBackend={store.storageBackend}`, and `authHeaders={store.authHeaders}` to `ExportSection`.

`IterationHistory` passes the same fields to `RootHashes` for the selected version.

- [ ] **Step 6: Replace user-facing “0G” copy where the row is B2**

Keep “0G” for legacy rows. Use “Backblaze B2” or “Storage” for B2. The receipt card should say “Stored on Backblaze B2” and show the bucket name only if useful.

- [ ] **Step 7: Verify**

Run from `frontend`: `npm run build` and `npm run lint`.
Expected: both succeed. Run the manual matrix:
- new B2 version → receipt card shows five rows, download STL/STEP works;
- legacy 0G version → existing hash card and explorer links still work;
- rapid chat switch → no hooks error in the console.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/components/chat/RootHashes.tsx frontend/src/components/chat/IterationHistory.tsx frontend/src/components/cad/InspectPanel.tsx frontend/src/components/cad/ExportSection.tsx frontend/src/lib/constants.ts
git commit -m "feat(ui): show B2 receipts and fix iteration history hooks"
```

---

### Task 8: Backfill Complete 0G Versions

**Files:**
- Create: `backend/ai-server/src/lib/backfill.ts`
- Create: `backend/ai-server/scripts/backfill-0g-to-b2.ts`
- Test: `backend/ai-server/tests/backfill.test.ts`

**Interfaces:**
- Consumes: `ArtifactReceipts`, `artifactKey`, `buildArtifactInputs`, `getArtifactStore`, `fetchFrom0G`, `supabase`.
- Produces: `planBackfill(rows, options)`; a CLI with `--dry-run`, `--limit N`, `--session <uuid>`, `--force`.

- [ ] **Step 1: Write the failing planner test**

```ts
import { describe, expect, it } from 'vitest';
import { planBackfill } from '../src/lib/backfill';

const row = (over: Record<string, unknown>) => ({
  id: 'm1', chat_session_id: 's1', user_wallet: '0xwallet', version: 1,
  upload_status: 'complete', storage_backend: '0g',
  root_hash_code: 'rh-code', ...over,
});

describe('planBackfill', () => {
  it('selects complete 0G rows with a code hash', () => {
    const plan = planBackfill([row({})], { force: false });
    expect(plan.candidates).toHaveLength(1);
  });

  it('skips B2 rows, failed rows, and rows without a code hash', () => {
    const plan = planBackfill([
      row({ id: 'b2', storage_backend: 'b2' }),
      row({ id: 'failed', upload_status: 'failed' }),
      row({ id: 'no-code', root_hash_code: null }),
    ], { force: false });
    expect(plan.candidates).toHaveLength(0);
    expect(plan.skipped).toEqual({ alreadyB2: 1, notComplete: 1, noCode: 1 });
  });

  it('re-selects B2 rows when force is true', () => {
    const plan = planBackfill([row({ storage_backend: 'b2' })], { force: true });
    expect(plan.candidates).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/backfill.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement `src/lib/backfill.ts`**

```ts
export interface BackfillRow {
  id: string;
  chat_session_id: string;
  user_wallet: string;
  version: number;
  upload_status: string;
  storage_backend: string | null;
  root_hash_code: string | null;
  root_hash_stl?: string | null;
  root_hash_step?: string | null;
  root_hash_glb?: string | null;
  root_hash_dim_views?: string | null;
  [key: string]: unknown;
}

export interface BackfillPlan {
  candidates: BackfillRow[];
  skipped: { alreadyB2: number; notComplete: number; noCode: number };
}

export function planBackfill(
  rows: BackfillRow[],
  options: { force: boolean },
): BackfillPlan {
  const skipped = { alreadyB2: 0, notComplete: 0, noCode: 0 };
  const candidates: BackfillRow[] = [];

  for (const row of rows) {
    if (!options.force && row.storage_backend === 'b2') { skipped.alreadyB2 += 1; continue; }
    if (row.upload_status !== 'complete') { skipped.notComplete += 1; continue; }
    if (!row.root_hash_code) { skipped.noCode += 1; continue; }
    candidates.push(row);
  }
  return { candidates, skipped };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/backfill.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 5: Implement the script**

`scripts/backfill-0g-to-b2.ts`:

- `import 'dotenv/config';`
- Parse flags.
- Query `saved_models` selecting `*` (the script needs `user_wallet`, all five `root_hash_*` columns, `version`, `chat_session_id`, `upload_status`, and `storage_backend`) with `.eq('storage_backend', '0g')` unless `--force`; if a session filter is present, add it.
- Run `planBackfill(rows, { force })`.
- For each candidate:
  - `const payload = { code: await fetchFrom0G(row.root_hash_code, false), stlBase64: row.root_hash_stl ? await fetchFrom0G(row.root_hash_stl, true) : undefined, ... dimViews: row.root_hash_dim_views ? JSON.parse(await fetchFrom0G(row.root_hash_dim_views, false)) : undefined };`
  - `buildArtifactInputs(payload)`.
  - For each input: `artifactKey(row.user_wallet, row.chat_session_id, row.version, input.kind)`; `store.put(...)`.
  - Read back one receipt and compare SHA-256.
  - Update the row: `{ storage_backend: 'b2', artifacts, backfill_error: null }`.
  - On error: `{ backfill_error: message }`, leave `storage_backend` unchanged.
- Print a summary: candidates, migrated, failed, skipped.
- `--dry-run` prints the plan and the total estimated bytes without uploading.
- Exit code 1 if any failure.

- [ ] **Step 6: Run a dry run and check the corpus budget**

Run from `backend/ai-server`: `npx tsx scripts/backfill-0g-to-b2.ts --dry-run`
Expected: a list of candidate version ids, total candidate bytes, and a zero-write summary.

If the total exceeds ~8 GB (leaving headroom under the 10 GB free tier), stop and decide before uploading: migrate only the most recent versions, or move to a paid B2 plan. Do not start a full backfill that will hit the storage cap halfway.

`PutObject` is a Class A transaction and is free on B2; the backfill is not limited by the 2,500/day Class D allowance. The real limits are the 10 GB storage cap and the 3× egress allowance.

- [ ] **Step 7: Migrate three rows and verify**

Run: `npx tsx scripts/backfill-0g-to-b2.ts --limit 3`
Expected: 3 migrated, 0 failed. For each, check the DB row has `storage_backend = 'b2'`, `artifacts.code.key`, and that the object exists in the bucket. Open one of those versions in the app and confirm code, STL, STEP, GLB, and dim views load.

- [ ] **Step 8: Migrate the rest**

Run: `npx tsx scripts/backfill-0g-to-b2.ts`
Expected: all complete 0G rows migrated, failures listed with `backfill_error`. Failed/pending rows remain untouched.

- [ ] **Step 9: Commit**

```bash
git add backend/ai-server/src/lib/backfill.ts backend/ai-server/scripts/backfill-0g-to-b2.ts backend/ai-server/tests/backfill.test.ts
git commit -m "feat(storage): backfill complete 0G versions to B2"
```

---

### Task 9: Full-Library Export

**Files:**
- Create: `backend/ai-server/src/lib/exportManifest.ts`
- Create: `backend/ai-server/src/routes/export.routes.ts`
- Modify: `backend/ai-server/src/index.ts`
- Test: `backend/ai-server/tests/export-manifest.test.ts`
- Modify: `frontend/src/components/layout/Sidebar.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/lib/constants.ts`
- Modify: `backend/ai-server/package.json`

**Interfaces:**
- Consumes: sessions, iterations, artifact receipts, `getArtifactStore`, `fetchFrom0G`.
- Produces: `GET /api/export` streaming ZIP; `buildExportManifest(sessions, versions)`; Sidebar “Download my data”.

- [ ] **Step 1: Install `archiver`**

Run from `backend/ai-server`: `npm install archiver && npm install -D @types/archiver`
Expected: dependency and types installed.

- [ ] **Step 2: Write the failing manifest test**

```ts
import { describe, expect, it } from 'vitest';
import { buildExportManifest } from '../src/lib/exportManifest';

describe('buildExportManifest', () => {
  it('lists sessions, versions, and artifact hashes', () => {
    const manifest = buildExportManifest(
      [{ id: 's1', title: 'Box' }],
      [{
        id: 'm1', chat_session_id: 's1', version: 1, source: 'generate',
        created_at: '2026-11-22T00:00:00Z', storage_backend: 'b2',
        artifacts: { code: { key: 'k', sha256: 'abc', size: 3, contentType: 'text/plain' } },
      }],
      '0xwallet',
    );
    expect(manifest.wallet).toBe('0xwallet');
    expect(manifest.sessions[0].versions[0].artifacts[0]).toMatchObject({
      kind: 'code', path: 'session-s1/v1/model.py', sha256: 'abc', size: 3,
    });
  });

  it('lists legacy 0G root hashes so the ZIP is complete', () => {
    const manifest = buildExportManifest(
      [{ id: 's1', title: 'Box' }],
      [{
        id: 'm2', chat_session_id: 's1', version: 2, source: 'generate',
        created_at: '2026-11-22T00:00:00Z', storage_backend: '0g',
        root_hash_code: 'rh-code', root_hash_stl: 'rh-stl',
      }],
      '0xwallet',
    );
    expect(manifest.sessions[0].versions[0].storageBackend).toBe('0g');
    expect(manifest.sessions[0].versions[0].artifacts).toEqual([
      expect.objectContaining({ kind: 'code', path: 'session-s1/v2/model.py', legacyRootHash: 'rh-code' }),
      expect.objectContaining({ kind: 'stl', path: 'session-s1/v2/model.stl', legacyRootHash: 'rh-stl' }),
    ]);
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run tests/export-manifest.test.ts`
Expected: FAIL because the module does not exist.

- [ ] **Step 4: Implement `src/lib/exportManifest.ts`**

```ts
const KIND_FILES: Record<string, string> = {
  code: 'model.py', stl: 'model.stl', step: 'model.step',
  glb: 'model.glb', dimViews: 'dim-views.json',
};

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
    sessions: sessions.map((session) => ({
      id: session.id,
      name: session.title,
      sessionFile: `session-${session.id}/session.json`,
      versions: versions
        .filter((version) => version.chat_session_id === session.id)
        .map((version) => ({
          version: version.version,
          modelId: version.id,
          createdAt: version.created_at,
          source: version.source,
          storageBackend: version.storage_backend === 'b2' ? 'b2' : '0g',
          metadataFile: `session-${session.id}/v${version.version}/metadata.json`,
          artifacts: version.storage_backend === 'b2'
            ? Object.entries(version.artifacts ?? {}).map(([kind, receipt]: [string, any]) => ({
                kind,
                path: `session-${session.id}/v${version.version}/${receipt.key.split('/').pop()}`,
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
        })),
    })),
  };
}
```

- [ ] **Step 5: Implement the export route**

`GET /api/export` (auth):

- Query the wallet's sessions and versions directly without the list-endpoint caps (the UI helpers limit to 20 sessions / 100 models; the export must include everything).
- Build the manifest with `buildExportManifest`.
- `res.setHeader('Content-Type', 'application/zip')` and `Content-Disposition` with `vibecad-export-<walletShort>-<date>.zip`.
- `archiver('zip', { zlib: { level: 9 } }).pipe(res)`.
- For each session, load the full transcript with `getChatSession` and append `session-${session.id}/session.json` (session row + messages).
- For each version:
  - Append `metadata.json` with `parameters`, `inspection`, `boundingBox`, `snapshots`, and `dimViews` so the export is not artifacts-only.
  - B2: read each receipt key and append under `session-<id>/v<version>/<filename>`.
  - 0G: fetch/decrypt each root hash and append.
  - Failed/pending or missing artifact: push `{ sessionId, version, kind, error }` to a local `errors` array and append `MISSING.txt` with the upload status and error. Never abort the stream after it has started.
- Append `manifest.json` **last**, with `manifest.errors = errors`, so a missing artifact does not produce an invalid ZIP or a truncated download.
- On a fatal stream error, log it and `res.end()`; the client sees a failed download rather than a silently truncated one.

- [ ] **Step 6: Mount the route**

In `src/index.ts`:

```ts
import { router as exportRouter } from './routes/export.routes';
app.use('/api/export', exportRouter);
```

- [ ] **Step 7: Add the Sidebar action**

Add `onExportData?: () => void | Promise<void>` to `SidebarProps`. In the wallet popover, add a “Download my data” button with a `Download` icon above Disconnect. In `App.tsx`, implement:

Import `API_URL` and `EXPORT_ENDPOINT` from `@/lib/constants` in `App.tsx`, then:

```ts
const handleExportData = async () => {
  const res = await fetch(`${API_URL}${EXPORT_ENDPOINT}`, { headers: store.authHeaders() });
  if (!res.ok) return;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vibecad-export-${store.auth.address?.slice(0, 6) ?? 'wallet'}.zip`;
  a.click();
  URL.revokeObjectURL(url);
};
```

Pass it to `Sidebar` as `onExportData={handleExportData}`.

- [ ] **Step 8: Run the tests and frontend checks**

Run: `npx vitest run tests/export-manifest.test.ts` (PASS).
Run from `frontend`: `npm run build` and `npm run lint` (both pass).

- [ ] **Step 9: Manual export check**

Click “Download my data”. Expected: a ZIP downloads; `manifest.json` lists the versions and SHA-256 values; legacy 0G versions are included; failed versions have `MISSING.txt`; opening one exported file matches the manifest hash.

- [ ] **Step 10: Commit**

```bash
git add backend/ai-server/src/lib/exportManifest.ts backend/ai-server/src/routes/export.routes.ts backend/ai-server/src/index.ts backend/ai-server/tests/export-manifest.test.ts backend/ai-server/package.json backend/ai-server/package-lock.json frontend/src/components/layout/Sidebar.tsx frontend/src/App.tsx frontend/src/lib/constants.ts
git commit -m "feat(storage): export the full model library"
```

---

### Task 10: Cleanup and Final Verification

**Files:**
- Modify: `backend/ai-server/src/services/zgStorage.ts`
- Modify: `backend/ai-server/src/routes/models.routes.ts`
- Modify: `backend/ai-server/.env.example`
- Modify: `README.md` (storage section)

**Interfaces:**
- Produces: no remaining upload path to 0G; legacy read path preserved until the backfill is verified.

- [ ] **Step 1: Remove the 0G upload function**

Delete `uploadTo0G` from `src/services/zgStorage.ts` and its imports/usages. Keep `fetchFrom0G` and `FILE_MASTER_KEY` for legacy rows.

Run: `grep -rn "uploadTo0G" backend/ai-server/src`
Expected: no matches.

- [ ] **Step 2: Update stale copy**

Replace user-facing “0G” upload labels with “storage” or “B2” where the backend is B2. Keep “0G” on legacy receipt cards. Update the README storage section and `.env.example` comments.

- [ ] **Step 3: Run the full checks**

Backend:
- `npx tsc --noEmit`
- `npm test`

Frontend:
- `npm run build`
- `npm run lint`

Expected: all pass.

- [ ] **Step 4: Run the acceptance matrix**

With the app running:
1. New generation → B2 upload completes → receipt card shows SHA-256 values → reload chat → model still loads.
2. Legacy 0G complete version → preview, STL export, STEP export, rewind all work.
3. Failed version → visible in history, preview/rewind refused with a clear message.
4. Settings → “Download my data” → ZIP contains B2 and legacy files plus `manifest.json`.
5. Wrong wallet request to `GET /:id/artifacts/:kind/url` → 404; unknown kind → 400.
6. B2 dashboard → storage under 10 GB, no unexpected errors.

- [ ] **Step 5: Commit**

```bash
git add backend/ai-server/src/services/zgStorage.ts backend/ai-server/src/routes/models.routes.ts backend/ai-server/.env.example README.md
git commit -m "chore(storage): retire the 0G upload path"
```
