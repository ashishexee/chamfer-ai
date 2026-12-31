import crypto from 'crypto';

export type StorageBackend = '0g' | 'b2';
export type ArtifactKind = 'code' | 'stl' | 'step' | 'glb' | 'dimViews' | 'design';

export interface ArtifactReceipt {
  key: string;
  sha256: string;
  size: number;
  contentType: string;
}

export type ArtifactReceipts = Partial<Record<ArtifactKind, ArtifactReceipt>>;

export const ARTIFACT_KINDS: readonly ArtifactKind[] = [
  'code',
  'stl',
  'step',
  'glb',
  'dimViews',
  'design',
];

export const ARTIFACT_FILES: Record<
  ArtifactKind,
  { filename: string; contentType: string; isBase64: boolean }
> = {
  code: {
    filename: 'model.py',
    contentType: 'text/x-python; charset=utf-8',
    isBase64: false,
  },
  stl: { filename: 'model.stl', contentType: 'model/stl', isBase64: true },
  step: { filename: 'model.step', contentType: 'application/step', isBase64: true },
  glb: { filename: 'model.glb', contentType: 'model/gltf-binary', isBase64: true },
  dimViews: {
    filename: 'dim-views.json',
    contentType: 'application/json',
    isBase64: false,
  },
  design: {
    filename: 'design.json',
    contentType: 'application/json',
    isBase64: false,
  },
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
  design?: Record<string, unknown> | null;
}): Array<{ kind: ArtifactKind; body: Buffer; contentType: string }> {
  const inputs: Array<{ kind: ArtifactKind; body: Buffer; contentType: string }> = [
    {
      kind: 'code',
      body: toBuffer(payload.code, false),
      contentType: ARTIFACT_FILES.code.contentType,
    },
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

  if (payload.design && typeof payload.design === 'object') {
    inputs.push({
      kind: 'design',
      body: Buffer.from(JSON.stringify(payload.design), 'utf-8'),
      contentType: ARTIFACT_FILES.design.contentType,
    });
  }

  return inputs;
}
