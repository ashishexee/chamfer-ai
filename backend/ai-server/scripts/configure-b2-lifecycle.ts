import 'dotenv/config';
import {
  GetBucketLifecycleConfigurationCommand,
  PutBucketLifecycleConfigurationCommand,
  S3Client,
} from '@aws-sdk/client-s3';

async function main() {
  const required = ['B2_BUCKET', 'B2_REGION', 'B2_ENDPOINT', 'B2_KEY_ID', 'B2_APPLICATION_KEY'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) throw new Error(`Missing: ${missing.join(', ')}`);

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

  await client.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket: bucket,
      LifecycleConfiguration: {
        Rules: [
          {
            ID: 'expire-noncurrent-artifacts',
            Status: 'Enabled',
            Filter: { Prefix: 'v1/' },
            NoncurrentVersionExpiration: { NoncurrentDays: 1 },
          },
        ],
      },
    }),
  );

  const current = await client.send(
    new GetBucketLifecycleConfigurationCommand({ Bucket: bucket }),
  );
  console.log(JSON.stringify(current.Rules ?? [], null, 2));
}

main().catch((err) => {
  console.error('lifecycle config failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
