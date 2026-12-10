import { supabase } from '@/lib/supabase';
import { API_URL } from '@/lib/constants';

async function jsonAuthHeaders(): Promise<Record<string, string>> {
  const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

interface EthereumProvider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

interface LinkResponse {
  linked: boolean;
  walletAddress: string;
  migrated: { sessions: number; models: number };
}

/**
 * Connect MetaMask, sign a server-issued nonce, and ask the server to move the
 * wallet's legacy chats/models onto the signed-in Supabase account.
 */
export async function linkWallet(): Promise<LinkResponse> {
  if (!supabase) throw new Error('Supabase is not configured');
  const eth = (window as unknown as { ethereum?: EthereumProvider }).ethereum;
  if (!eth) throw new Error('MetaMask is not installed');

  const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
  const address = accounts[0];
  if (!address) throw new Error('No wallet account selected');

  const nonceRes = await fetch(`${API_URL}/api/auth/link-wallet/nonce`, {
    method: 'POST',
    headers: await jsonAuthHeaders(),
    body: JSON.stringify({ address }),
  });
  const nonceData = await nonceRes.json().catch(() => ({}));
  if (!nonceRes.ok || !nonceData.nonce) {
    throw new Error(nonceData.error || `Could not start wallet link (${nonceRes.status})`);
  }

  const signature = (await eth.request({
    method: 'personal_sign',
    params: [nonceData.message, address],
  })) as string;

  const res = await fetch(`${API_URL}/api/auth/link-wallet`, {
    method: 'POST',
    headers: await jsonAuthHeaders(),
    body: JSON.stringify({ address, signature, nonce: nonceData.nonce }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.linked) {
    throw new Error(data.error || `Wallet link failed (${res.status})`);
  }

  await supabase.auth.refreshSession();
  return data as LinkResponse;
}