import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * Supabase Auth is enabled only when both env vars are present. Until then the
 * app keeps using the legacy wallet path (see useAuth), so it never breaks in
 * an environment that has not been configured yet.
 */
export const isSupabaseConfigured = !!url && !!anon;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anon!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;