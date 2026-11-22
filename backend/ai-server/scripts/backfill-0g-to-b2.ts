import 'dotenv/config';
import { sha256Hex, artifactKey, buildArtifactInputs, type ArtifactReceipts } from '../src/services/artifacts';
import { getArtifactStore } from '../src/services/artifactStore';
import { supabase } from '../src/services/db';
import { planBackfill, type BackfillRow } from '../src/lib/backfill';
import { fetchFrom0G } from '../src/services/zgStorage';

interface Flags {
  dryRun: boolean;
  force: boolean;
  estimateBytes: boolean;
  noBytes: boolean;
  limit: number | null;
  session: string | null;
}

function parseFlags(argv: string[]): Flags {
  const flags: Flags = {
    dryRun: false,
    force: false,
    estimateBytes: false,
    noBytes: false,
    limit: null,
    session: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') flags.dryRun = true;
    else if (arg === '--force') flags.force = true;
    else if (arg === '--estimate-bytes') flags.estimateBytes = true;
    else if (arg === '--no-bytes') flags.noBytes = true;
    else if (arg === '--limit') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value <= 0) {
        throw new Error('--limit must be a positive integer');
      }
      flags.limit = value;
    } else if (arg === '--session') {
      flags.session = argv[++i] ?? null;
      if (!flags.session) throw new Error('--session requires a session id');
    } else {
      throw new Error(`Unknown flag: ${arg}`);
    }
  }

  return flags;
}

async function loadArtifactInputs(row: BackfillRow) {
  if (!row.root_hash_code) throw new Error('Missing code root hash');

  // Code is the minimum needed to call a version usable. The remaining
  // artifacts are optional: 0G may have pruned one of them, and the DB mirror
  // still carries dim views, so migrate what remains instead of losing it all.
  const code = await fetchFrom0G(row.root_hash_code, false);

  const safe = async (
    hash: string | null | undefined,
    isBase64: boolean,
    kind: string,
  ) => {
    if (!hash) return undefined;
    try {
      return await fetchFrom0G(hash, isBase64);
    } catch (err) {
      console.warn(
        `[backfill] optional ${kind} unavailable for ${row.id}:`,
        err instanceof Error ? err.message : err,
      );
      return undefined;
    }
  };

  const stlBase64 = await safe(row.root_hash_stl, true, 'stl');
  const stepBase64 = await safe(row.root_hash_step, true, 'step');
  const glbBase64 = await safe(row.root_hash_glb, true, 'glb');
  const dimViewsJson = await safe(row.root_hash_dim_views, false, 'dimViews');

  let dimViews: Record<string, string> | undefined;
  if (dimViewsJson) {
    try {
      dimViews = JSON.parse(dimViewsJson);
    } catch {
      console.warn(`[backfill] dim views JSON corrupt for ${row.id}; skipping`);
    }
  }

  return buildArtifactInputs({ code, stlBase64, stepBase64, glbBase64, dimViews });
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));

  let query = supabase
    .from('saved_models')
    .select('*')
    .order('created_at', { ascending: true });

  if (!flags.force) query = query.eq('storage_backend', '0g');
  if (flags.session) query = query.eq('chat_session_id', flags.session);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to load saved_models: ${error.message}`);

  const rows = (data ?? []) as BackfillRow[];
  const plan = planBackfill(rows, { force: flags.force });
  const candidates = flags.limit
    ? plan.candidates.slice(0, flags.limit)
    : plan.candidates;

  console.log(
    `[backfill] candidates=${candidates.length} total=${plan.candidates.length} ` +
      `skipped(alreadyB2=${plan.skipped.alreadyB2}, notComplete=${plan.skipped.notComplete}, noCode=${plan.skipped.noCode})`,
  );

  if (flags.dryRun) {
    for (const row of candidates) {
      console.log(`  would migrate ${row.id} v${row.version} session=${row.chat_session_id}`);
    }
    // The plan's gate needs a byte total, so a dry run estimates by default.
    // `--no-bytes` keeps the fast candidate-only listing.
    if (!flags.noBytes || flags.estimateBytes) {
      let bytes = 0;
      let readable = 0;
      const unreadable: Array<{ id: string; error: string }> = [];

      for (const row of candidates) {
        try {
          const inputs = await loadArtifactInputs(row);
          bytes += inputs.reduce((sum, input) => sum + input.body.length, 0);
          readable += 1;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          unreadable.push({ id: row.id, error: message });
          console.error(`[backfill] unreadable ${row.id} v${row.version}: ${message}`);
        }
      }

      console.log(
        `[backfill] readable=${readable}/${candidates.length} ` +
          `estimated bytes=${bytes} (${(bytes / 1024 / 1024).toFixed(2)} MB) ` +
          `unreadable=${unreadable.length}`,
      );
      if (unreadable.length > 0) process.exitCode = 1;
    } else {
      console.log('[backfill] size estimate skipped (--no-bytes)');
    }
    return;
  }

  const store = getArtifactStore();
  let migrated = 0;
  const failed: Array<{ id: string; error: string }> = [];

  for (let i = 0; i < candidates.length; i += 1) {
    const row = candidates[i];
    const label = `${i + 1}/${candidates.length} ${row.id} v${row.version}`;
    try {
      const inputs = await loadArtifactInputs(row);
      const artifacts: ArtifactReceipts = {};

      for (const input of inputs) {
        const key = artifactKey(row.user_wallet, row.chat_session_id, row.version, input.kind);
        artifacts[input.kind] = await store.put({
          key,
          body: input.body,
          contentType: input.contentType,
          metadata: {
            modelId: row.id,
            sessionId: row.chat_session_id,
            version: String(row.version),
            backfilledFrom: '0g',
          },
        });
      }

      const codeReceipt = artifacts.code;
      if (!codeReceipt) throw new Error('Code artifact was not uploaded');
      const readback = await store.get(codeReceipt.key);
      if (sha256Hex(readback) !== codeReceipt.sha256) {
        throw new Error('Readback SHA-256 does not match the uploaded code');
      }

      const { error: updateError } = await supabase
        .from('saved_models')
        .update({
          storage_backend: 'b2',
          artifacts,
          backfill_error: null,
        })
        .eq('id', row.id)
        .eq('user_wallet', row.user_wallet);

      if (updateError) throw new Error(`DB update failed: ${updateError.message}`);

      migrated += 1;
      console.log(`[backfill] ${label} -> b2 (${inputs.length} artifacts)`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failed.push({ id: row.id, error: message });
      console.error(`[backfill] ${label} FAILED: ${message}`);

      await supabase
        .from('saved_models')
        .update({ backfill_error: message })
        .eq('id', row.id)
        .eq('user_wallet', row.user_wallet);
    }
  }

  console.log(`[backfill] complete: migrated=${migrated} failed=${failed.length}`);
  for (const failure of failed) console.error(`  ${failure.id}: ${failure.error}`);

  if (failed.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[backfill] fatal:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
