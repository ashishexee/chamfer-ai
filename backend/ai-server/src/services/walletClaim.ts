import { randomUUID } from 'node:crypto';
import { supabase } from './db';
import { isValidAddress, linkRequestError, verifyWalletSignature } from './walletClaimUtils';

export { isValidAddress, linkRequestError, verifyWalletSignature } from './walletClaimUtils';

const TTL_MS = 10 * 60 * 1000;

/** Issue a one-time, 10-minute nonce + the exact message the wallet must sign. */
export async function createLinkRequest(userId: string, address: string) {
  const nonce = randomUUID();
  const message =
    `Chamfer AI wants to link wallet ${address} to this account.\n\n` +
    `Nonce: ${nonce}\n` +
    `Issued At: ${new Date().toISOString()}`;
  const expires_at = new Date(Date.now() + TTL_MS).toISOString();

  const { error } = await supabase
    .from('wallet_link_requests')
    .insert({ user_id: userId, address, nonce, message, expires_at });

  if (error) throw new Error(error.message);
  return { nonce, message };
}

export interface ClaimInput {
  userId: string;
  email: string | null;
  address: string;
  signature: string;
  nonce: string;
}

export type ClaimResult =
  | { ok: true; migrated: { sessions: number; models: number } }
  | { ok: false; status: number; error: string };

/** Verify the signed message, then move legacy wallet-owned rows to the user. */
export async function claimWallet(input: ClaimInput): Promise<ClaimResult> {
  const { userId, email, address, signature, nonce } = input;

  const { data: request, error } = await supabase
    .from('wallet_link_requests')
    .select('*')
    .eq('nonce', nonce)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) return { ok: false, status: 500, error: error.message };
  const reqErr = linkRequestError(request);
  if (reqErr) return { ok: false, ...reqErr };
  if (address.toLowerCase() !== String(request.address).toLowerCase()) {
    return { ok: false, status: 400, error: 'Address does not match the request' };
  }
  if (!verifyWalletSignature(request.message, signature, request.address)) {
    return { ok: false, status: 401, error: 'Signature does not match the wallet' };
  }

  // Merge profile rows: keep the wallet row (sessions/models FK it) and attach
  // the user id, dropping a duplicate user-only row if one exists.
  const { data: byUser } = await supabase
    .from('profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();
  const { data: byWallet } = await supabase
    .from('profiles')
    .select('id, user_id')
    .eq('wallet_address', address)
    .maybeSingle();

  if (byWallet?.user_id && byWallet.user_id !== userId) {
    return { ok: false, status: 409, error: 'This wallet is already linked to another account' };
  }

  if (byWallet) {
    if (byUser && byUser.id !== byWallet.id) {
      await supabase.from('profiles').delete().eq('id', byUser.id);
    }
    const { error: upErr } = await supabase
      .from('profiles')
      .update({ user_id: userId, email })
      .eq('id', byWallet.id);
    if (upErr) return { ok: false, status: 500, error: upErr.message };
  } else if (byUser) {
    const { error: upErr } = await supabase
      .from('profiles')
      .update({ wallet_address: address })
      .eq('id', byUser.id);
    if (upErr) return { ok: false, status: 500, error: upErr.message };
  } else {
    const { error: insErr } = await supabase
      .from('profiles')
      .insert({ user_id: userId, email, wallet_address: address });
    if (insErr) return { ok: false, status: 500, error: insErr.message };
  }

  // Reassign legacy ownership to the account. Idempotent.
  const { count: sessionCount, error: sErr } = await supabase
    .from('chat_sessions')
    .update({ user_id: userId }, { count: 'exact' })
    .eq('user_wallet', address);
  if (sErr) return { ok: false, status: 500, error: sErr.message };

  const { count: modelCount, error: mErr } = await supabase
    .from('saved_models')
    .update({ user_id: userId }, { count: 'exact' })
    .eq('user_wallet', address);
  if (mErr) return { ok: false, status: 500, error: mErr.message };

  await supabase
    .from('wallet_link_requests')
    .update({ used_at: new Date().toISOString() })
    .eq('id', request.id);

  // Surface the linked address on the auth user so the UI can show it.
  try {
    const { data: userData } = await supabase.auth.admin.getUserById(userId);
    const meta = (userData?.user?.user_metadata ?? {}) as Record<string, unknown>;
    await supabase.auth.admin.updateUserById(userId, {
      user_metadata: { ...meta, wallet_address: address },
    });
  } catch (e) {
    console.error('[link] metadata update failed:', e);
  }

  return { ok: true, migrated: { sessions: sessionCount ?? 0, models: modelCount ?? 0 } };
}