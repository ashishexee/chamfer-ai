import express from 'express';
import { authMiddleware } from '../middleware/auth';
import { claimWallet, createLinkRequest, isValidAddress } from '../services/walletClaim';

export const router = express.Router();

/** Issue a nonce + message for the signed-in user to sign with their wallet. */
router.post('/link-wallet/nonce', authMiddleware, async (req, res) => {
  const userId = (req as any).userId as string | null;
  if (!userId) {
    res.status(401).json({ error: 'Sign in with Google before linking a wallet' });
    return;
  }
  const address = String(req.body?.address || '').toLowerCase();
  if (!isValidAddress(address)) {
    res.status(400).json({ error: 'Invalid wallet address' });
    return;
  }
  try {
    const { nonce, message } = await createLinkRequest(userId, address);
    res.json({ nonce, message });
  } catch (e: unknown) {
    res.status(500).json({ error: e instanceof Error ? e.message : String(e) });
  }
});

/** Verify the signature and move the wallet's legacy data onto this account. */
router.post('/link-wallet', authMiddleware, async (req, res) => {
  const userId = (req as any).userId as string | null;
  if (!userId) {
    res.status(401).json({ error: 'Sign in with Google before linking a wallet' });
    return;
  }
  const { address, signature, nonce } = req.body as {
    address?: string;
    signature?: string;
    nonce?: string;
  };
  if (!address || !signature || !nonce) {
    res.status(400).json({ error: 'address, signature, and nonce are required' });
    return;
  }

  const result = await claimWallet({
    userId,
    email: (req as any).userEmail ?? null,
    address,
    signature,
    nonce,
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ linked: true, walletAddress: address.toLowerCase(), migrated: result.migrated });
});