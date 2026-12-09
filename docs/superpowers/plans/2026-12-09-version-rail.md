# Version Rail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the stored-version UI so versions read as a calm, hand-crafted vertical rail with an obvious current version and compact, contextual artifacts.

**Architecture:** Frontend-only, presentational. `IterationHistory` renders the rail (one row per `ModelIteration`, each with its own Preview/Restore actions); `RootHashes` gains a `compact` variant (a 2-column artifact grid) used inside the rail. No props are removed, no API calls or data flow change.

**Tech Stack:** React 19, TypeScript, Tailwind CSS, framer-motion, lucide-react. Existing theme tokens in `frontend/tailwind.config.js`.

**Spec:** `docs/superpowers/specs/2026-12-09-version-rail-design.md`

## Global Constraints

- Frontend-only. No backend, API, or data-model changes.
- Preserve every existing behavior: preview, destructive rollback, upload progress, failed/pending, legacy-unanchored.
- No new dependencies.
- Use existing tokens: accent `adam-accent` (#F9B584), surfaces `#202020`/`#171717`, text `adam-text-primary/secondary/tertiary`.
- Motion: hovers 120ms, selection 160ms, rail stagger 18ms, all `ease-out`; honor `prefers-reduced-motion`.
- Concentric radius: 12px card, 8px inner cells; don't repeat one radius everywhere.
- There is **no frontend test runner** in this repo (only `dev`/`build`/`lint`). Task verification is: `npx tsc --noEmit`, `npx eslint <files>`, and the explicit browser scenario named in the task.

## Review Focus

1. **Many versions in a short panel** — the rail scrolls inside the card; selected and current rows stay reachable. (Task 2)
2. **`uploadStatus: 'failed'`** — row is red-tinted and its actions are disabled with the `uploadError` tooltip. (Task 2)
3. **`uploadStatus: 'pending'` with no artifacts** — muted "Artifacts weren't stored" note; actions disabled. (Task 2)
4. **Legacy version (`messageId` null)** — Restore disabled with its explanatory title; Preview still works. (Task 2)
5. **Narrow chat column / long summary** — summary truncates with ellipsis; actions stay clickable. (Task 2)
6. **Reduced motion** — no stagger, no transform; only opacity. (Task 3)

---

### Task 1: `RootHashes` compact artifact grid

**Files:**
- Modify: `frontend/src/components/chat/RootHashes.tsx`

**Interfaces:**
- Consumes: existing `RootHashesProps`.
- Produces: `RootHashesProps` gains `variant?: 'default' | 'compact'` (default `'default'`). In `compact`, receipt/hash rows render as a 2-column grid of file cards; the `default` path is byte-for-byte unchanged.

- [ ] **Step 1: Add the prop**

Add `variant?: 'default' | 'compact'` to `RootHashesProps` and destructure `variant = 'default'`. Do not change the `default` return.

- [ ] **Step 2: Add a compact card renderer**

Add a `ArtifactCard` component: a `button`-less `div` cell with `icon` (15px, `text-adam-text-tertiary/50`), uppercase `label` (10px, tracking-wide, truncated), and `size` (10px tertiary, mono tabular), plus an action cluster (`Copy`/`Open`/`Save`) that is `opacity-0` until the cell is hovered or focused (`group-hover/card`/`focus-within`, and `max-sm:opacity-100`). Reuse `formatBytes`, `EXPLORER_BASE`, and the existing download/copy logic — factor the shared handlers out of `ReceiptRow`/`ArtifactRow` rather than duplicating.

- [ ] **Step 3: Render the grid for `compact`**

In `RootHashes`, when `variant === 'compact'` and `rows.length > 0`, return a wrapper with the same shell (`overflow-hidden rounded-2xl bg-[#202020] ring-1 ring-white/[0.05]`): a caption row (`Backblaze B2` left, `${receiptCount} files` right, only when `isB2`) and `grid grid-cols-2 gap-px bg-white/[0.045]`, one `ArtifactCard` per row. Keep the existing loading skeleton and `rows.length === 0 → null` behavior.

- [ ] **Step 4: Verify**

Run: `cd frontend && npx tsc --noEmit && npx eslint src/components/chat/RootHashes.tsx`
Expected: no output (clean). The `default` variant is unchanged, so the legacy fallback path in `IterationHistory` still renders the old table.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/chat/RootHashes.tsx
git commit -m "feat(ui): add compact artifact grid variant to RootHashes"
```

---

### Task 2: Version rail in `IterationHistory`

**Files:**
- Modify: `frontend/src/components/chat/IterationHistory.tsx`

**Interfaces:**
- Consumes: `RootHashes` `variant="compact"` from Task 1.
- Produces: no prop changes; `IterationHistoryProps` is unchanged.

- [ ] **Step 1: Replace the tab strip with the rail**

Delete the horizontal `<button>` tab strip (the `iterations.length > 1` block) and the separate single metadata row. Render instead a vertical `<div role="listbox" aria-label="Stored versions">` containing one row per iteration. Keep the `selectedId` state; clicking a row sets it.

- [ ] **Step 2: Row anatomy**

Each row is a `button` (`role="option"`, `aria-selected`, and `aria-current="true"` when `it.id === activeIterationId`):
- left: a 2px active bar — `bg-adam-accent` when current, else transparent;
- `v{version}` chip: `font-mono text-[11px] tabular-nums`, with a peach dot when current;
- change summary: `SOURCE_META[source]` plus dimensions from `it.inspection?.bounding_box?.size ?? it.boundingBox?.size` when present (rounded, joined with `×`, suffix `mm`), truncated with `truncate`;
- far right: `versionTime(it.createdAt)` (`text-[10.5px] tabular-nums`), then the per-row action buttons.
Selected row background `bg-white/[0.035]`; hover `bg-white/[0.03]` at 120ms `ease-out`; selection transition 160ms. Row height ~40px; the rail scrolls (`max-h-[220px] overflow-y-auto`) with hidden scrollbars.

- [ ] **Step 3: Per-row actions on the row, not a shared row**

Move the existing `onPreview` / `onGoBack` buttons into each row, using the iteration for that row. `onClick` on the actions must `e.stopPropagation()` so it does not change selection. Reuse `VERSION_ACTION_LABEL`, `canGoBack`/`isRestorable`/`isAnchored` logic, and the exact existing `title` strings per row. Disabled states unchanged.

- [ ] **Step 4: States per row**

Failed row: `isSelected` text red tint plus, when selected, the existing `storageMessage` line with `selected.uploadError` title. Pending-no-artifacts and legacy rows keep their existing explanatory behavior. Uploading row keeps the `Loader2` + "Storing artifacts…".

- [ ] **Step 5: Artifacts below the rail**

Keep the divider + artifacts block, but pass `variant="compact"` to `RootHashes`. The legacy fallback path (the `iterations.length === 0` early return near the top) must keep calling `RootHashes` **without** `variant`, so it still renders the default table.

- [ ] **Step 6: Verify type + lint**

Run: `cd frontend && npx tsc --noEmit && npx eslint src/components/chat/IterationHistory.tsx`
Expected: clean.

- [ ] **Step 7: Verify scenarios in the browser**

Start/keep the dev server on `localhost:3000`. Confirm: single version (no rail chrome, compact footprint); ≥10 versions (rail scrolls, current reachable); long summary truncates without pushing actions off; failed and pending rows show red/muted states with disabled actions; a legacy row disables Restore only.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/components/chat/IterationHistory.tsx
git commit -m "feat(ui): redesign stored versions as a version rail"
```

---

### Task 3: Craft and accessibility pass

**Files:**
- Modify: `frontend/src/components/chat/IterationHistory.tsx`, `frontend/src/components/chat/RootHashes.tsx`

**Interfaces:**
- Consumes: Task 1 and Task 2 output.
- Produces: no signature changes.

- [ ] **Step 1: Motion restraint**

Add the stagger via framer-motion `motion.div` per rail row: `initial={{ opacity: 0, y: 4 }}`, `animate={{ opacity: 1, y: 0 }}`, `transition={{ duration: 0.18, delay: i * 0.018, ease: 'easeOut' }}`. Exit transitions must be shorter/subtler than enter. Wrap the list in `useReducedMotion()` from framer-motion: when true, skip transform and delay (opacity only).

- [ ] **Step 2: Micro-details**

- Tabular numbers on `vN`, time, and sizes (`tabular-nums`).
- `text-wrap: balance` on the card is not applicable (single lines); apply `truncate` instead. Ensure `min-w-0` on the summary flex child so it truncates.
- Concentric radius: rail rows `rounded-lg` inside the `rounded-xl` card; artifact cells `rounded-md`.
- Grouping via hairlines only between rows (`divide-y divide-white/[0.04]`), no border on the card itself (keep the `ring`).

- [ ] **Step 3: Accessibility**

Rail container `role="listbox"`; rows `role="option"` with `aria-selected` and `aria-current="true"` on the current one. Arrow-key navigation: `onKeyDown` on the container handles `ArrowUp`/`ArrowDown` to move selection and focus the row. Every action keeps `aria-label`/`title`. Add `focus-visible:ring-1 focus-visible:ring-adam-accent/60` to rows.

- [ ] **Step 4: Verify**

Run: `cd frontend && npx tsc --noEmit && npx eslint src/components/chat/IterationHistory.tsx src/components/chat/RootHashes.tsx`
Expected: clean. Browser: enable OS "reduce motion" and confirm rows appear without slide/stagger.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/chat/IterationHistory.tsx frontend/src/components/chat/RootHashes.tsx
git commit -m "feat(ui): craft pass and accessibility for version rail"
```

---

### Task 4: Verification sweep

**Files:**
- No source changes expected.

- [ ] **Step 1: Build**

Run: `cd frontend && npx tsc --noEmit`
Expected: clean.

- [ ] **Step 2: Lint changed files**

Run: `cd frontend && npx eslint src/components/chat/IterationHistory.tsx src/components/chat/RootHashes.tsx`
Expected: clean.

- [ ] **Step 3: Browser sweep**

Against `localhost:3000`, walk the six Review Focus scenarios end to end and confirm no regressions to Preview, Rollback, uploading, failed, and the legacy fallback. Capture a screenshot of the rail for the pull request description.

- [ ] **Step 4: Commit (if any fixes were needed)**

```bash
git add -A
git commit -m "fix(ui): address version rail verification findings"
```
