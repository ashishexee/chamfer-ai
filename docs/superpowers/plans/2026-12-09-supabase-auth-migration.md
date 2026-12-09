# Supabase Auth Migration (Google-first, optional wallet link) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace MetaMask-only wallet auth with Supabase Auth (Google for everyone; email OTP optional), keep the wallet as an optional, signature-verified link so existing MetaMask users can claim the models/chat already stored under their address.

**Architecture:** Supabase Auth becomes the identity provider. The server stops trusting a raw `Bearer <wallet>` string and verifies a Supabase JWT (`auth.getUser(token)`) to get `user_id`. Ownership moves from `user_wallet` to `user_id` on `chat_sessions`/`saved_models`; legacy rows stay address-keyed until the owner signs in and proves wallet possession, at which point a claim endpoint reassigns them. The legacy wallet path is kept behind a temporary fallback so nothing breaks mid-migration.

**Tech Stack:** React 19 + Vite, `@supabase/supabase-js` (new in frontend), Express + `@supabase/supabase-js` (already in backend), Postgres/Supabase, `ethers` v6 (already a backend dep) for signature recovery, Google OAuth, optionally Supabase Web3 (EIP-4361).

**Spec:** design discussion in chat (2026-12-09). Decisions: Google-first login; wallet = optional claim/link only; Supabase Auth (not Clerk/self-built); existing wallet data must be claimable; multiple wallet addresses per account must be repeatable.

## Global Constraints

- Do **not** remove the legacy wallet path until existing data is claimed; it is the rollback.
- Never trust a client-supplied identity. Every request must carry a verified Supabase JWT; the wallet claim must verify an EIP-191 signature.
- New users need no wallet and no Web3 provider in the login path.
- Keep all existing features working: generation, params, iterations, export, TEE verify, B2 artifacts.
- Server keeps using the **service key** for DB writes; RLS is defense-in-depth, not the primary gate.
- Exact provider/env names: frontend `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; backend `SUPABASE_URL` (exists), `SUPABASE_SERVICE_KEY` (exists), `SUPABASE_ANON_KEY` (new).
- Jobs and scripts must remain runnable headless (`tsx scripts/...`), so the backend identity helpers stay pure functions.
- Every identity-bearing route must require auth. Today `POST /api/generate`, `/api/clarify`, `/api/update-params`, `GET|DELETE /api/sessions/:id` and `GET /api/models/fetch-from-0g/:rootHash` are **unauthenticated** (`index.ts:20-25`, `models.routes.ts:344`); close them.
- Some hooks send `Bearer ${auth.address}` directly instead of `authHeaders()` (`useChatSessions.ts:87,134,157,251,264`). They must send the JWT.
- B2 object keys embed the wallet (`v1/wallets/<wallet>/...`, `services/artifacts.ts:52`) and the export manifest/filename embed it too. Use `ownerKey = userId ?? walletAddress` for new keys; old rows keep their stored receipt keys.

## Review Focus

1. **Forged identity** — a request with an arbitrary `Bearer 0x…` or a token for user A must never read/write user B's rows. Test: middleware rejects/misroutes forged identity.
2. **Claim without proof** — `/link-wallet` must reject a signature that does not recover to the claimed address, or a reused/expired nonce. Test: bad signature and replayed nonce both 401.
3. **Double-migration** — running the claim twice must not duplicate or steal rows. Test: idempotent reassignment.
4. **Legacy user not locked out** — a wallet-only user (no Supabase session) can still use the app until they claim. Test: legacy `Bearer 0x…` path still resolves.
5. **Mixed identity** — a claimed user querying data must see both migrated wallet rows and new user_id rows. Test: query returns the union.
6. **Unauthenticated app** — clicking send with no session is blocked with a clear prompt, not a 401 loop.
7. **Open endpoints** — an unauthenticated `POST /api/generate` must be rejected (LLM cost/abuse). Test.
8. **Direct address tokens** — no request sends a raw wallet address as the bearer token after the change. Test/grep.
9. **B2 key vs old receipts** — new uploads use the new owner key; old versions still download via their stored receipt keys. Test.

---

### Task 1: Supabase project + providers configuration

**Files:**
- Modify: `backend/ai-server/.env.example` (document new keys)
- Modify: `frontend/.env.example`

**Interfaces:**
- Produces: a configured Supabase project with Google + (optional) Web3 providers and redirect URLs. Values consumed by Tasks 2–5.

- [ ] **Step 1: Google Cloud OAuth client**

In Google Auth Platform → Clients, create a **Web application** client. Authorized JavaScript origins: `http://localhost:3000` and the production origin. Authorized redirect URI: the Supabase callback shown on the provider page, e.g. `https://<project-ref>.supabase.co/auth/v1/callback`.

- [ ] **Step 2: Supabase Dashboard → Authentication → Providers → Google**

Paste Client ID/Secret, enable. Under Authentication → URL Configuration set **Site URL** = production origin and add `http://localhost:3000/**` (and the prod origin) to **Redirect URLs**.

- [ ] **Step 3: (Optional, wallet sign-in later) enable Web3**

Dashboard → Providers → Web3 Wallet → enable Ethereum. This only enables `signInWithWeb3`; the claim flow in Task 8 is independent and must work without it.

- [ ] **Step 4: Add env vars**

`frontend/.env.example`:
```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```
`backend/ai-server/.env.example` (keep existing `SUPABASE_*`):
```
SUPABASE_ANON_KEY=
```
Do not print or commit secrets.

- [ ] **Step 5: Commit**

```bash
git add frontend/.env.example backend/ai-server/.env.example
git commit -m "chore(auth): document Supabase Auth env vars"
```

---

### Task 2: Frontend Supabase client + provider shell

**Files:**
- Modify: `frontend/package.json` (add `@supabase/supabase-js`)
- Create: `frontend/src/lib/supabase.ts`
- Modify: `frontend/src/client.tsx`

**Interfaces:**
- Produces: `export const supabase: SupabaseClient` from `src/lib/supabase.ts`.
- Produces: `client.tsx` mounts `<App />` without Web3Auth/Wagmi providers.

- [ ] **Step 1: Install**

Run: `cd frontend && npm install @supabase/supabase-js`

- [ ] **Step 2: Create the client**

```ts
// frontend/src/lib/supabase.ts
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
if (!url || !anon) throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY');

export const supabase = createClient(url, anon, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
```

- [ ] **Step 3: Simplify the provider tree**

Replace `Web3AuthProvider` + `WagmiProvider` in `client.tsx` with `QueryClientProvider` → `<App />`. (Keep `@tanstack/react-query`.)

- [ ] **Step 4: Verify**

Run: `cd frontend && npx tsc --noEmit -p tsconfig.app.json` → no new errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/src/lib/supabase.ts frontend/src/client.tsx
git commit -m "feat(auth): add Supabase client and drop Web3Auth providers"
```

---

### Task 3: Rewrite `useAuth` around Supabase sessions

**Files:**
- Modify: `frontend/src/hooks/useAuth.ts`
- Modify: `frontend/src/hooks/useAppStore.ts` (auth wiring)

**Interfaces:**
- Produces (same `AuthState` shape so call sites keep working):
  `isConnected`, `isLoading`, `address` (linked wallet or null), `email`, `userId`, `error`, `connectWithGoogle()`, `connectWithEmail(email)`, `connectWalletToLink()`, `disconnect()`, `getAuthHeader()`.
- `getAuthHeader()` returns the **current Supabase access token** (string), not an address.

- [ ] **Step 1: Implement session hook**

On mount: `supabase.auth.getSession()` then `supabase.auth.onAuthStateChange(...)`; unsubscribe on unmount. `isConnected = !!session`. `address` comes from `user.user_metadata.wallet_address` (set by Task 8) or `user.identities` web3 provider. `getAuthHeader = () => session?.access_token ?? ''`.

`connectWithGoogle = () => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })`.

`connectWithEmail = (email) => supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })`.

- [ ] **Step 2: Update `useAppStore` `authHeaders`**

```ts
const authHeaders = useCallback(() => {
  const token = auth.getAuthHeader();
  return token ? { Authorization: `Bearer ${token}` } : {};
}, [auth.getAuthHeader]);
```

- [ ] **Step 3: Guard call sites**

Every `authHeaders()` consumer already sends `Authorization`; confirm none concatenate `'0x…'`. Search: `getAuthHeader`, `authHeaders`.

- [ ] **Step 4: Verify**

`npx tsc --noEmit -p tsconfig.app.json`; `npx eslint src/hooks/useAuth.ts src/hooks/useAppStore.ts`.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/hooks/useAuth.ts frontend/src/hooks/useAppStore.ts
git commit -m "feat(auth): auth state from Supabase session"
```

---

### Task 4: Login UI (Google + email) and account menu

**Files:**
- Modify: `frontend/src/components/layout/Sidebar.tsx`
- Modify: `frontend/src/components/chat/ChatInput.tsx` (copy only)
- Modify: `frontend/src/App.tsx`

**Interfaces:**
- Consumes: `useAuth` from Task 3.
- Produces: a "Sign in with Google" entry point; account menu with email, "Link wallet", "Sign out".

- [ ] **Step 1: Replace wallet connect with account auth**

Sidebar bottom block: if `!isConnected`, show **Sign in with Google** (calls `connectWithGoogle`) and an email OTP option. If connected, show avatar/email, plus menu items **Link wallet** and **Sign out**. Keep the existing dropdown structure; swap labels/actions.

- [ ] **Step 2: Gate generation copy**

`ChatInput` already disables send when `!isConnected`. Change the title/placeholder from "Please connect your wallet first" to "Sign in to start creating".

- [ ] **Step 3: Don't block browsing**

Do not hard-redirect; the app already renders a landing state. Sending/generation stays gated.

- [ ] **Step 4: Verify**

Run the app; confirm the Google button redirects to Google and returns signed in, and the send button unlocks.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/layout/Sidebar.tsx frontend/src/components/chat/ChatInput.tsx frontend/src/App.tsx
git commit -m "feat(auth): Google sign-in and account menu"
```

---

### Task 5: Backend JWT verification middleware

**Files:**
- Modify: `backend/ai-server/src/middleware/auth.ts`
- Modify: `backend/ai-server/src/index.ts`? (no; middleware is per-router)
- Create: `backend/ai-server/src/lib/authClient.ts`

**Interfaces:**
- Produces: `req.userId: string | null`, `req.userEmail: string | null`, `req.walletAddress: string | null` (legacy), and a required `req.identity: { userId?: string; walletAddress?: string }`.
- Produces: `getSupabaseAuthClient()` — a client with the anon key used only for `auth.getUser(token)`.

- [ ] **Step 1: Auth client**

```ts
// lib/authClient.ts
import { createClient } from '@supabase/supabase-js';
export const authClient = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
```

- [ ] **Step 2: Rewrite middleware**

```ts
const WALLET_RE = /^0x[a-fA-F0-9]{40}$/;
export async function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Missing Authorization header' });
  const token = header.slice(7).trim();

  // Legacy path until existing users claim their wallet data.
  if (WALLET_RE.test(token)) {
    (req as any).walletAddress = token.toLowerCase();
    (req as any).userId = null;
    (req as any).identity = { walletAddress: token.toLowerCase() };
    return next();
  }

  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: 'Invalid or expired session' });
  (req as any).userId = data.user.id;
  (req as any).userEmail = data.user.email ?? null;
  (req as any).walletAddress = (data.user.user_metadata as any)?.wallet_address ?? null;
  (req as any).identity = { userId: data.user.id, walletAddress: (req as any).walletAddress ?? undefined };
  next();
}
```

- [ ] **Step 3: Test**

Add `tests/ai-server/auth-middleware.test.ts` with vitest: valid JWT (mock `authClient.auth.getUser`), invalid JWT → 401, legacy wallet → sets wallet identity. Run `cd backend/ai-server && npm test`.

- [ ] **Step 4: Commit**

```bash
git add backend/ai-server/src/middleware/auth.ts backend/ai-server/src/lib/authClient.ts tests/ai-server/auth-middleware.test.ts
git commit -m "feat(auth): verify Supabase JWT, keep legacy wallet fallback"
```

---

### Task 5B: Close open endpoints + migrate direct address tokens

**Files:**
- Modify: `backend/ai-server/src/index.ts`
- Modify: `frontend/src/hooks/useChatSessions.ts`
- Modify: `frontend/src/hooks/useGeneration.ts`, `useModelStorage.ts`, `useIterations.ts`, `useParamUpdate.ts`

**Interfaces:**
- Consumes: Task 5 middleware.
- Produces: every identity-bearing route behind auth; zero raw-address bearer tokens in the frontend.

- [ ] **Step 1: Gate the open Express routes**

In `index.ts`, wrap `POST /api/generate`, `/api/clarify`, `/api/update-params`, and `GET|DELETE /api/sessions/:id` with `authMiddleware`. In `models.routes.ts:344`, gate `GET /api/models/fetch-from-0g/:rootHash` (or remove it as legacy).

- [ ] **Step 2: Replace direct address tokens**

In `useChatSessions.ts` replace the five `Authorization: Bearer ${auth.address}` headers (lines ~87, 134, 157, 251, 264) with `...authHeaders()`. Grep the whole frontend for `Bearer ${` and confirm only `TeeVerifyModal` (already uses `getAuthHeader()`, which becomes the JWT) remains.

- [ ] **Step 3: Test**

Add to `tests/ai-server/auth-middleware.test.ts`: unauthenticated `POST /api/generate` → 401. Grep assertion in CI/review: no `Bearer ${auth.address}`.

- [ ] **Step 4: Commit**

```bash
git add backend/ai-server/src/index.ts backend/ai-server/src/routes frontend/src/hooks tests/ai-server
git commit -m "feat(auth): require auth on open routes; send JWTs everywhere"
```

---

### Task 6: Schema migration — user_id ownership

**Files:**
- Create: `docs/supabase_migration_v9.sql`

**Interfaces:**
- Produces: `profiles.user_id UUID UNIQUE REFERENCES auth.users(id)`, `profiles.email TEXT`, nullable `wallet_address`; `chat_sessions.user_id`, `saved_models.user_id` (nullable during transition), nullable `user_wallet`; indexes on `user_id`.

- [ ] **Step 1: Write the migration**

```sql
-- v9: Supabase Auth identity alongside the legacy wallet owner
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE profiles ALTER COLUMN wallet_address DROP NOT NULL;

ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE chat_sessions ALTER COLUMN user_wallet DROP NOT NULL;

ALTER TABLE saved_models ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE saved_models ALTER COLUMN user_wallet DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_sessions_user ON chat_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_models_user ON saved_models(user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_user ON profiles(user_id);
```

- [ ] **Step 2: Apply** to a staging project first; confirm `chat_sessions.user_wallet` and `saved_models.user_wallet` accept null.

- [ ] **Step 3: Commit**

```bash
git add docs/supabase_migration_v9.sql
git commit -m "feat(db): add user_id ownership columns"
```

---

### Task 7: Owner-aware DB layer + RPC v2

**Files:**
- Modify: `backend/ai-server/src/services/db.ts`
- Create: `docs/supabase_migration_v9_rpc.sql`

**Interfaces:**
- Produces: `type Owner = { userId?: string; walletAddress?: string }`; a `ownerEq(query, owner)` helper.
- Produces RPCs: `replace_chat_messages_v2(p_session_id UUID, p_user_id UUID, p_messages JSONB)`, `rewind_model_version_v2(p_session_id UUID, p_user_id UUID, p_version INT)`.
- Changes: every exported db function takes `owner: Owner` instead of `walletAddress: string`; all `.eq('user_wallet', …)` become owner-aware.

- [ ] **Step 1: Owner helper**

```ts
export type Owner = { userId?: string; walletAddress?: string };
function ownerEq<T>(query: T, owner: Owner): T {
  const q = query as any;
  if (owner.userId) return q.eq('user_id', owner.userId);
  return q.eq('user_wallet', owner.walletAddress!);
}
```

- [ ] **Step 2: Model row writes both keys**

`modelVersionRow` sets `user_id: owner.userId ?? null` and `user_wallet: owner.walletAddress ?? null`.

- [ ] **Step 3: RPC v2 SQL**

Copy `replace_chat_messages`/`rewind_model_version` from `docs/supabase_schema.sql` and replace the wallet predicate/argument with `p_user_id` + `user_id`. Keep the v1 functions for legacy callers.

- [ ] **Step 4: Server chooses RPC by owner**

`owner.userId ? '…_v2' : original`.

- [ ] **Step 5: Update call sites**

All routes (`chat.routes.ts`, `models.routes.ts`, `export.routes.ts`) read `(req as any).identity` and pass it through. Update `backend/ai-server/src/lib/backfill.ts`, `lib/iterations.ts` signatures if they take a wallet.

- [ ] **Step 5B: B2 keys + export manifest**

- `services/artifacts.ts:46` `artifactKey(ownerKey, sessionId, version, kind)`: new uploads use `v1/users/<userId>/…` when `userId` is present, else keep `v1/wallets/<wallet>/…`. Reads use the receipt's stored `key`, so old versions are unaffected.
- `lib/exportManifest.ts:15` and `routes/export.routes.ts:74`: use `userId`/email for new exports; keep the wallet when present.

- [ ] **Step 6: Test** — add DB-shape unit tests for `ownerEq`; run vitest.

- [ ] **Step 7: Commit**

```bash
git add backend/ai-server/src/services/db.ts backend/ai-server/src/routes backend/ai-server/src/lib docs/supabase_migration_v9_rpc.sql
git commit -m "feat(db): owner-aware queries and RPC v2"
```

---

### Task 8: Wallet claim/link endpoint (signature-verified)

**Files:**
- Create: `backend/ai-server/src/routes/link.routes.ts`
- Create: `backend/ai-server/src/services/walletClaim.ts`
- Modify: `backend/ai-server/src/index.ts` (mount `/api/auth` link routes)
- Create: `docs/supabase_migration_v9_links.sql`

**Interfaces:**
- `GET /api/auth/link-wallet/nonce` (JWT) → `{ nonce: string, message: string }`
- `POST /api/auth/link-wallet` (JWT) `{ address, signature, message, nonce }` → `{ linked: true, walletAddress, migrated: { sessions: number; models: number } }`
- Produces: `verifyWalletSignature(message, signature, address): boolean` using `ethers.verifyMessage`.

- [ ] **Step 1: Nonce storage**

```sql
CREATE TABLE IF NOT EXISTS wallet_link_requests (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  address TEXT NOT NULL,
  nonce TEXT NOT NULL,
  message TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

- [ ] **Step 2: Nonce issue**

Server builds a message: `Chamfer AI wants to link wallet <address> to this account.\nNonce: <uuid>\nIssued At: <iso>\nURI: <origin>`. Stores it with `expires_at = now + 10 min`.

- [ ] **Step 3: Verify + claim**

On POST: load the request by nonce + user, reject if `used_at` set or expired; `ethers.verifyMessage(message, signature).toLowerCase() === address.toLowerCase()`; mark used; then in one transaction:
- upsert `profiles` set `user_id = :uid, email = :email, wallet_address = :address`
- `UPDATE chat_sessions SET user_id = :uid WHERE user_wallet = :address`
- `UPDATE saved_models SET user_id = :uid WHERE user_wallet = :address`
- set `user_metadata.wallet_address` via `authClient.auth.admin.updateUserById` (service key) so the frontend shows the linked address.
Return counts. Idempotent (re-running just re-assigns).

- [ ] **Step 4: Guard**

Reject if `address` is already linked to a different `user_id` (409) — prevents stealing.

- [ ] **Step 5: Tests** — vitest: bad signature 401, expired nonce 401, replay 401, already-linked-to-other 409, happy path calls the reassignment with the right counts.

- [ ] **Step 6: Commit**

```bash
git add backend/ai-server/src/routes/link.routes.ts backend/ai-server/src/services/walletClaim.ts backend/ai-server/src/index.ts docs/supabase_migration_v9_links.sql tests/ai-server/*
git commit -m "feat(auth): signature-verified wallet claim and data migration"
```

---

### Task 9: Frontend "Link wallet" flow

**Files:**
- Create: `frontend/src/lib/walletLink.ts`
- Modify: `frontend/src/hooks/useAuth.ts` (`connectWalletToLink`)
- Modify: `frontend/src/components/layout/Sidebar.tsx`

**Interfaces:**
- Consumes: `supabase` session + `/api/auth/link-wallet*` from Task 8.
- Produces: `linkWallet(): Promise<{ migrated: {...} }>`.

- [ ] **Step 1: Connect + sign**

```ts
const eth = (window as any).ethereum;
if (!eth) throw new Error('MetaMask not found');
const [address] = await eth.request({ method: 'eth_requestAccounts' });
const { nonce, message } = await api.getLinkNonce();
const signature = await eth.request({ method: 'personal_sign', params: [message, address] });
await api.postLinkWallet({ address, signature, message, nonce });
```

- [ ] **Step 2: UI**

Account menu → "Link wallet" (only if `address` absent). Show progress and a result toast: "Linked 0x… — moved N chats and M models". After success, `supabase.auth.refreshSession()`.

- [ ] **Step 3: Verify** — Browser: sign in with Google, link MetaMask, confirm old chats/models appear; re-link is a no-op.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/lib/walletLink.ts frontend/src/hooks/useAuth.ts frontend/src/components/layout/Sidebar.tsx
git commit -m "feat(auth): link wallet to claim legacy data"
```

---

### Task 10: Backfill/verify + RLS + cleanup

**Files:**
- Create: `backend/ai-server/scripts/verify-auth-migration.ts`
- Create: `docs/supabase_migration_v9_rls.sql`
- Modify: `frontend/src/config/web3auth.ts` (delete or keep unused), `frontend/package.json` (drop `@web3auth/*`, `wagmi` once Task 9 no longer imports them)

**Interfaces:**
- Produces: a script that prints, per `auth.users` row, linked wallet + counts of owned sessions/models; and a report of orphaned `user_wallet` rows (not yet claimed).

- [ ] **Step 1: Verify script**

Use the service key to count `chat_sessions`/`saved_models` grouped by `user_id` and by unclaimed `user_wallet`. Print unclaimed addresses so you know who still needs to claim.

- [ ] **Step 2: RLS (defense-in-depth)**

```sql
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_sessions ON chat_sessions FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
-- repeat for saved_models; chat_messages via session join
```
Only enable after the server uses the JWT path; the service key still bypasses RLS.

- [ ] **Step 3: Remove unused Web3Auth deps** once the login UI no longer imports them (`npm uninstall @web3auth/modal wagmi`).

- [ ] **Step 3B: Update tests + docs**

- Update wallet-identity tests: `tests/ai-server/backfill.test.ts:7`, `export-manifest.test.ts:21-70`, `artifacts.test.ts:11-13` to the new owner-key scheme.
- Update `README.md:289-291` (auth section) and remove the unused `WEB3AUTH_CLIENT_ID` / `WEB3AUTH_ISSUER` from `.env.example`.

- [ ] **Step 4: Smoke**

`npx tsx scripts/verify-auth-migration.ts`; browser: Google sign-in → generate → save → reload → export.

- [ ] **Step 5: Commit**

```bash
git add backend/ai-server/scripts/verify-auth-migration.ts docs/supabase_migration_v9_rls.sql frontend/package.json frontend/package-lock.json
git commit -m "chore(auth): verify migration, add RLS, drop Web3Auth"
```

---

## Rollout order (safe, reversible)

1. Merge Tasks 1–4 behind nothing (Google login works; wallet still works).
2. Merge Task 5 (JWT verification; legacy wallet token still accepted).
3. Apply Task 6 + 7 (new rows write both `user_id` and `user_wallet`).
4. Merge Task 8 + 9 (claim).
5. Announce: "Sign in with Google to keep your projects; link your wallet once if you have existing models."
6. After all active wallets claim (Task 10 report shows none), remove the legacy path and Web3Auth.

## Manual QA matrix

| Scenario | Expected |
|---|---|
| New user, Google | account created, empty library, generation works |
| Existing user, Google then Link wallet | old chats/models appear; re-link is a no-op |
| Link wallet with wrong signature | 401, nothing moved |
| Replay a used nonce | 401 |
| Wallet linked to another account | 409 |
| Legacy wallet token (no Google) | still works until cutoff |
| Sign out / token expiry | send blocked with a clear prompt |
| Export | includes migrated + new data |

## Open decisions (confirm before Task 7)

- Do we keep the legacy wallet **login** path after all claims, or switch it to "link only"? (Plan assumes final state = Google login; wallet = link.)
- Email OTP: ship it now, or Google-only for v1? (Plan includes the hook; UI optional.)