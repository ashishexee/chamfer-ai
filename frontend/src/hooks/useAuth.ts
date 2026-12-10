import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

export interface AuthState {
  isConnected: boolean;
  isLoading: boolean;
  /** Linked wallet address, when the account has claimed one. */
  address: string | undefined;
  email: string | null;
  userId: string | null;
  isSupabaseConfigured: boolean;
  error: string | null;
  /** Continue with Google. */
  connect: () => Promise<void>;
  /** Email OTP / magic link. */
  connectWithEmail: (email: string) => Promise<void>;
  disconnect: () => Promise<void>;
  /** Supabase access token used as the Bearer value. */
  getAuthHeader: () => string;
}

/** Auth is Supabase (Google / email). The wallet is a linked attribute only. */
export function useAuth(): AuthState {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(!!supabase);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setIsLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next ?? null);
      setIsLoading(false);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const connect = useCallback(async () => {
    setError(null);
    if (!supabase) {
      setError('Supabase auth is not configured (missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)');
      return;
    }
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (e) setError(e.message);
  }, []);

  const connectWithEmail = useCallback(async (email: string) => {
    setError(null);
    if (!supabase) {
      setError('Supabase auth is not configured');
      return;
    }
    const { error: e } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (e) setError(e.message);
  }, []);

  const disconnect = useCallback(async () => {
    setError(null);
    if (!supabase) return;
    const { error: e } = await supabase.auth.signOut();
    if (e) setError(e.message);
  }, []);

  const meta = (session?.user.user_metadata ?? {}) as Record<string, unknown>;
  const linkedWallet = typeof meta.wallet_address === 'string' ? meta.wallet_address : undefined;

  return {
    isConnected: !!session,
    isLoading,
    address: linkedWallet,
    email: session?.user.email ?? null,
    userId: session?.user.id ?? null,
    isSupabaseConfigured: !!supabase,
    error,
    connect,
    connectWithEmail,
    disconnect,
    getAuthHeader: useCallback(() => session?.access_token ?? '', [session?.access_token]),
  };
}