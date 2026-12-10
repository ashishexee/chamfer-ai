import express from 'express';
import { authMiddleware } from '../middleware/auth';
import { upsertProfileForUser } from '../services/db';

export const router = express.Router();

router.post('/verify', authMiddleware, async (req, res) => {
  try {
    const walletAddress = (req as any).walletAddress as string | null;
    const userId = (req as any).userId as string | null;
    // Legacy wallet users get a profile row now. Supabase users get one when
    // they link a wallet (or on first write) — not here.
    if (userId) {
      const ok = await upsertProfileForUser(userId, (req as any).userEmail ?? null);
      console.log(`[AUTH] profile upsert for user: ${ok ? 'OK' : 'FAILED'}`);
    }
    res.json({ userId: userId ?? null, walletAddress: walletAddress ?? null, verified: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[AUTH] verify error:', msg);
    res.status(500).json({ error: msg });
  }
});
