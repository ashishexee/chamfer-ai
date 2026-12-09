import 'dotenv/config';
import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';

function fmt(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(3)} GB`;
}

async function main() {
  const required = ['B2_BUCKET', 'B2_REGION', 'B2_ENDPOINT', 'B2_KEY_ID', 'B2_APPLICATION_KEY'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length > 0) throw new Error(`Missing env: ${missing.join(', ')}`);

  const bucket = process.env.B2_BUCKET!;
  const client = new S3Client({
    region: process.env.B2_REGION!,
    endpoint: process.env.B2_ENDPOINT!,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.B2_KEY_ID!,
      secretAccessKey: process.env.B2_APPLICATION_KEY!,
    },
  });

  let token: string | undefined;
  let count = 0;
  let bytes = 0;
  const byPrefix: Record<string, { count: number; bytes: number }> = {};

  do {
    const res = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token, MaxKeys: 1000 }),
    );
    for (const o of res.Contents ?? []) {
      const size = o.Size ?? 0;
      count += 1;
      bytes += size;
      const top = (o.Key ?? '').split('/')[0] || '(root)';
      const bucketStat = (byPrefix[top] ??= { count: 0, bytes: 0 });
      bucketStat.count += 1;
      bucketStat.bytes += size;
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);

  console.log(`bucket   : ${bucket}`);
  console.log(`objects  : ${count}`);
  console.log(`used     : ${fmt(bytes)}  (${bytes} bytes)`);
  console.log('by prefix:');
  for (const [k, v] of Object.entries(byPrefix).sort((a, b) => b[1].bytes - a[1].bytes)) {
    console.log(`  ${k.padEnd(16)} ${String(v.count).padStart(5)} objs  ${fmt(v.bytes)}`);
  }
  const freeBytes = 10 * 1024 ** 3; // Backblaze B2 free tier: first 10 GB
  console.log(
    bytes <= freeBytes
      ? `free-tier left (10 GiB): ${fmt(freeBytes - bytes)}`
      : `over 10 GiB free tier by: ${fmt(bytes - freeBytes)}`,
  );
}

main().catch((err) => {
  console.error('b2 usage failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
