import { beforeEach, describe, expect, it, vi } from 'vitest';

const { verifyMock } = vi.hoisted(() => ({ verifyMock: vi.fn() }));

vi.mock('../../../../../backend/ai-server/src/lib/authClient', () => ({
  verifyAccessToken: (token: string) => verifyMock(token),
}));

import { authMiddleware } from '../../../../../backend/ai-server/src/middleware/auth';

function mockRes() {
  const res: any = { statusCode: 0, body: undefined };
  res.status = vi.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = vi.fn((body: unknown) => {
    res.body = body;
    return res;
  });
  return res;
}

function mockReq(authorization?: string) {
  return { headers: authorization ? { authorization } : {} } as any;
}

describe('authMiddleware', () => {
  beforeEach(() => verifyMock.mockReset());

  it('rejects a missing Authorization header', async () => {
    const res = mockRes();
    const next = vi.fn();
    await authMiddleware(mockReq(), res, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a legacy wallet address (no longer a login)', async () => {
    verifyMock.mockResolvedValue(null);
    const res = mockRes();
    const next = vi.fn();
    await authMiddleware(mockReq(`Bearer 0x${'a'.repeat(40)}`), res, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects an invalid JWT', async () => {
    verifyMock.mockResolvedValue(null);
    const res = mockRes();
    const next = vi.fn();
    await authMiddleware(mockReq('Bearer eyJhbGciOiJIUzI1NiJ9.bogus.sig'), res, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('accepts a valid JWT and sets the identity', async () => {
    verifyMock.mockResolvedValue({ id: 'user-1', email: 'a@b.co', walletAddress: '0xabc' });
    const req = mockReq('Bearer valid-token');
    const res = mockRes();
    const next = vi.fn();

    await authMiddleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.userId).toBe('user-1');
    expect(req.identity).toEqual({ userId: 'user-1', walletAddress: '0xabc' });
  });
});