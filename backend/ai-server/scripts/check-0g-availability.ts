import 'dotenv/config';
import { Indexer } from '@0gfoundation/0g-storage-ts-sdk';
import { supabase } from '../src/services/db';

const INDEXER_RPC =
  process.env.OG_INDEXER_RPC || 'https://indexer-storage-testnet-turbo.0g.ai';

async function main() {
  const indexer = new Indexer(INDEXER_RPC);
  const { data, error } = await supabase
    .from('saved_models')
    .select(
      'id, version, chat_session_id, root_hash_code, root_hash_stl, root_hash_step, root_hash_glb, root_hash_dim_views',
    )
    .eq('storage_backend', '0g')
    .eq('upload_status', 'complete')
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);

  let readable = 0;
  let codeMissing = 0;
  const missing: Array<{ id: string; version: number; missingHashes: number }> = [];
  const missingCode: string[] = [];

  for (const row of data ?? []) {
    const hashes = [
      row.root_hash_code,
      row.root_hash_stl,
      row.root_hash_step,
      row.root_hash_glb,
      row.root_hash_dim_views,
    ].filter(Boolean) as string[];

    let missingHashes = 0;
    for (const hash of hashes) {
      try {
        const locations = await indexer.getFileLocations(hash);
        if (!locations || locations.length === 0) missingHashes += 1;
      } catch {
        missingHashes += 1;
      }
    }

    if (row.root_hash_code) {
      try {
        const locations = await indexer.getFileLocations(row.root_hash_code);
        if (!locations || locations.length === 0) {
          codeMissing += 1;
          missingCode.push(row.id);
        }
      } catch {
        codeMissing += 1;
        missingCode.push(row.id);
      }
    }

    if (missingHashes === 0) readable += 1;
    else missing.push({ id: row.id, version: row.version, missingHashes });
  }

  console.log(
    `[0g-availability] total=${(data ?? []).length} readable=${readable} missing=${missing.length} codeMissing=${codeMissing}`,
  );
  if (missingCode.length > 0) console.log(`  code missing: ${missingCode.join(', ')}`);
  for (const row of missing) {
    console.log(`  missing ${row.id} v${row.version} (${row.missingHashes} hashes unavailable)`);
  }
}

main().catch((err) => {
  console.error('availability check failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
