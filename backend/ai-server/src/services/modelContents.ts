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
  const fetch0G = deps.fetch0G ?? fetchFrom0G;
  const backend = row.storage_backend === 'b2' ? 'b2' : '0g';

  if (backend === 'b2') {
    // Only require B2 configuration when a B2 row is actually read.
    const store = deps.store ?? getArtifactStore();
    const receipts = (row.artifacts ?? {}) as ArtifactReceipts;
    const get = async (kind: ArtifactKind) =>
      receipts[kind] ? store.get(receipts[kind]!.key) : undefined;

    const [codeBuf, stlBuf, stepBuf, glbBuf, dimBuf, designBuf] = await Promise.all([
      get('code'),
      get('stl'),
      get('step'),
      get('glb'),
      get('dimViews'),
      get('design'),
    ]);

    let dimViews = row.dim_views ?? undefined;
    if (dimBuf) {
      try {
        dimViews = JSON.parse(dimBuf.toString('utf-8'));
      } catch {
        console.error('[storage] Failed to parse dim views JSON');
      }
    }

    let design: Record<string, unknown> | undefined;
    if (designBuf) {
      try {
        design = JSON.parse(designBuf.toString('utf-8'));
      } catch {
        console.error('[storage] Failed to parse design JSON');
      }
    }

    return {
      ...toIteration(row),
      code: codeBuf?.toString('utf-8'),
      stlBase64: stlBuf?.toString('base64'),
      stepBase64: stepBuf?.toString('base64'),
      glbBase64: glbBuf?.toString('base64'),
      dimViews,
      design,
    };
  }

  const safeFetch = async (
    hash: string | null | undefined,
    isBase64: boolean,
    kind: string,
  ) => {
    if (!hash) return undefined;
    try {
      return await fetch0G(hash, isBase64);
    } catch (err) {
      // 0G prunes data whose endowment expired. A missing optional artifact
      // must not make the whole version unreadable.
      console.error(
        `[storage] 0G ${kind} unavailable:`,
        err instanceof Error ? err.message : err,
      );
      return undefined;
    }
  };

  const [code, stlBase64, stepBase64, glbBase64, dimViewsJson] = await Promise.all([
    safeFetch(row.root_hash_code, false, 'code'),
    safeFetch(row.root_hash_stl, true, 'stl'),
    safeFetch(row.root_hash_step, true, 'step'),
    safeFetch(row.root_hash_glb, true, 'glb'),
    safeFetch(row.root_hash_dim_views, false, 'dimViews'),
  ]);

  if (!code) {
    throw new Error('The code artifact for this version is no longer available on 0G');
  }

  let dimViews: Record<string, string> | undefined;
  if (dimViewsJson) {
    try {
      dimViews = JSON.parse(dimViewsJson);
    } catch {
      console.error('[storage] Failed to parse dim views JSON from 0G');
    }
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

  try {
    const store = deps.store ?? getArtifactStore();
    const receipts = (row.artifacts ?? {}) as ArtifactReceipts;
    const results = await Promise.allSettled(
      Object.values(receipts)
        .filter((receipt): receipt is NonNullable<typeof receipt> => Boolean(receipt))
        .map((receipt) => store.delete(receipt.key)),
    );

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error('[storage] delete failed:', result.reason);
      }
    }
  } catch (err) {
    console.error('[storage] delete cleanup unavailable:', err);
  }
}
