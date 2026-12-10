import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';

/**
 * Dedicated client for verifying user access tokens. Uses the anon key (the
 * right key for `auth.getUser`); never used for data access. DB writes still go
 * through the service-key client in `services/db.ts`.
 */
const url = process.env.SUPABASE_URL || '';
const anon = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_KEY || '';

export const authClient = createClient(url, anon, {
  // Node 20 has no native WebSocket; without this the Realtime client throws
  // on construction (same transport db.ts uses).
  realtime: { transport: WebSocket as any },
  auth: { persistSession: false, autoRefreshToken: false },
});

export interface VerifiedUser {
  id: string;
  email: string | null;
  walletAddress: string | null;
}

/** Verify a Supabase access token. Returns null when invalid/expired. */
export async function verifyAccessToken(token: string): Promise<VerifiedUser | null> {
  try {
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data.user) return null;
    const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
    const wallet = typeof meta.wallet_address === 'string' ? meta.wallet_address : null;
    return { id: data.user.id, email: data.user.email ?? null, walletAddress: wallet };
  } catch {
    return null;
  }
}
