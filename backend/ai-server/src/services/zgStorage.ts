import { Indexer } from '@0gfoundation/0g-storage-ts-sdk';
import crypto from 'crypto';

/**
 * Legacy read-only 0G storage client.
 *
 * New artifacts go to Backblaze B2. This module stays only so versions whose
 * upload completed on 0G remain downloadable during the migration.
 */
const INDEXER_RPC =
  process.env.OG_INDEXER_RPC || 'https://indexer-storage-testnet-turbo.0g.ai';

let indexer: Indexer | null = null;

function init0G() {
  if (indexer) return;
  indexer = new Indexer(INDEXER_RPC);
}

function getMasterKey(): Uint8Array {
  const mk = process.env.FILE_MASTER_KEY;
  if (!mk) {
    throw new Error('FILE_MASTER_KEY not set in environment.');
  }
  // Ensure it's exactly 32 bytes (for AES-256)
  const hash = crypto.createHash('sha256').update(mk).digest();
  return Uint8Array.from(hash);
}

export async function fetchFrom0G(
  rootHash: string,
  asBase64: boolean = false,
): Promise<string> {
  init0G();
  if (!indexer) throw new Error('0G Storage not initialized');

  const key = getMasterKey();

  const [blob, dlErr] = await indexer.downloadToBlob(rootHash, {
    proof: true,
    decryption: { symmetricKey: key },
  });

  if (dlErr !== null) {
    throw new Error(`Download error: ${dlErr}`);
  }

  const arrayBuffer = await blob.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (asBase64) {
    return buffer.toString('base64');
  }
  return buffer.toString('utf-8');
}
