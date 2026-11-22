import 'dotenv/config';
import { sha256Hex } from '../src/services/artifacts';
import { getArtifactStore } from '../src/services/artifactStore';

async function main() {
  const store = getArtifactStore();
  const key = `v1/_smoke/storage-check-${Date.now()}.txt`;
  const body = Buffer.from(`chamfer b2 smoke ${new Date().toISOString()}`);

  const receipt = await store.put({ key, body, contentType: 'text/plain' });
  const readback = await store.get(key);
  const signed = await store.signedUrl(key, 60);

  console.log('put ok:', receipt.key, receipt.size, 'bytes');
  console.log('sha256 match:', sha256Hex(readback) === receipt.sha256);
  console.log('signed url generated:', signed.length, 'chars');

  await store.delete(key);
  console.log('delete ok');
}

main().catch((err) => {
  console.error('smoke failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
