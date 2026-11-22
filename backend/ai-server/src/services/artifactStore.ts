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
  signedUrl(key: string, expiresInSeconds?: number, downloadName?: string): Promise<string>;
}

/** Keep a user-supplied filename inside the quoted Content-Disposition value. */
export function sanitizeDownloadName(value: string, fallback = 'download'): string {
  const clean = value.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 120);
  return clean || fallback;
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
  'B2_BUCKET',
  'B2_REGION',
  'B2_ENDPOINT',
  'B2_KEY_ID',
  'B2_APPLICATION_KEY',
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
    if (!result.Body?.transformToByteArray) {
      throw new Error(`Empty object body for ${key}`);
    }
    return Buffer.from(await result.Body.transformToByteArray());
  };

  return {
    async put(input: PutArtifactInput): Promise<ArtifactReceipt> {
      const sha256 = sha256Hex(input.body);
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
          Metadata: { ...input.metadata, sha256 },
        }),
      );
      return {
        key: input.key,
        sha256,
        size: input.body.length,
        contentType: input.contentType,
      };
    },
    get,
    getText: async (key: string) => (await get(key)).toString('utf-8'),
    async delete(key: string): Promise<void> {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    async signedUrl(
      key: string,
      expiresInSeconds = 600,
      downloadName?: string,
    ): Promise<string> {
      const command = new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ...(downloadName
          ? {
              ResponseContentDisposition: `attachment; filename="${sanitizeDownloadName(
                downloadName,
              )}"`,
            }
          : {}),
      });
      return signer(client, command, { expiresIn: expiresInSeconds });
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
