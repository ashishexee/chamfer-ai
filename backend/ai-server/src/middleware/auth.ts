import express from 'express';
import { verifyAccessToken } from '../lib/authClient';

/**
 * Resolve the caller identity from a Supabase access token. The wallet is no
 * longer a login method — it is only a linked attribute carried in the user's
 * metadata, used for provenance on new rows.
 *
 * Downstream code reads `req.identity` (`{ userId, walletAddress? }`).
 */
export async function authMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): Promise<void> {
  const header = req.headers.authorization;

  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization header. Send: Bearer <supabase_access_token>' });
    return;
  }

  const token = header.slice(7).trim();
  const user = await verifyAccessToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }

  (req as any).userId = user.id;
  (req as any).userEmail = user.email;
  (req as any).walletAddress = user.walletAddress;
  (req as any).identity = { userId: user.id, walletAddress: user.walletAddress ?? undefined };
  next();
}