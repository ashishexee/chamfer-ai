import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import {
  assertB2Config,
  createS3ArtifactStore,
} from '../../../../../backend/ai-server/src/services/artifactStore';

function fakeClient() {
  const send = vi.fn(async (command: any) => {
    if (command instanceof GetObjectCommand) {
      return {
        Body: {
          transformToByteArray: async () => new Uint8Array(Buffer.from('hello')),
        },
      };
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
    const store = createS3ArtifactStore(
      fakeClient() as any,
      'bucket',
      async () => 'https://signed',
    );
    await expect(store.get('v1/x')).resolves.toEqual(Buffer.from('hello'));
  });

  it('deletes an object', async () => {
    const client = fakeClient();
    const store = createS3ArtifactStore(client as any, 'bucket', async () => 'https://signed');
    await store.delete('v1/x');
    expect(client.send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
  });

  it('returns the injected signed URL', async () => {
    const store = createS3ArtifactStore(
      fakeClient() as any,
      'bucket',
      async () => 'https://signed',
    );
    await expect(store.signedUrl('v1/x')).resolves.toBe('https://signed');
  });

  it('sets an attachment filename on the signed URL', async () => {
    let command: any;
    const signer = vi.fn(async (_client: any, cmd: any) => {
      command = cmd;
      return 'https://signed';
    });
    const store = createS3ArtifactStore(fakeClient() as any, 'bucket', signer as any);
    await store.signedUrl('v1/x', 60, 'model.stl');
    expect(command.input.ResponseContentDisposition).toBe(
      'attachment; filename="model.stl"',
    );
  });
});

describe('assertB2Config', () => {
  it('names every missing B2 setting', () => {
    const keys = [
      'B2_BUCKET',
      'B2_REGION',
      'B2_ENDPOINT',
      'B2_KEY_ID',
      'B2_APPLICATION_KEY',
    ];
    const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    for (const key of keys) delete process.env[key];

    try {
      expect(() => assertB2Config()).toThrow(
        /B2_BUCKET, B2_REGION, B2_ENDPOINT, B2_KEY_ID, B2_APPLICATION_KEY/,
      );
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
