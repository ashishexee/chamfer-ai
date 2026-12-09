# Version Rail — Design

Date: 2026-12-09
Status: Draft (awaiting approval)
Scope: Frontend-only redesign of the stored-version UI (assistant-turn iteration history).

## Intent

The version history currently reads like a settings table: a cramped `v1 v2 v3` tab strip and a single metadata row above a five-row artifact table. We want it to read as a calm, elegant **version rail** where the current version is obvious, versions are scannable, and artifacts are secondary.

## Goals

- Versions become a vertical rail; each version is a row.
- The current/active version is unmistakable.
- Each row carries a human-readable change summary.
- Artifacts are compact and contextual to the selected version.
- Motion feels Linear-grade: fast, restrained, `ease-out`.
- **Zero behavior change**: preview, rollback, upload/progress/failure states unchanged.

## Non-goals

- No non-destructive "restore as new version" (behavior stays destructive).
- No thumbnails / filmstrip.
- No backend or data-model changes.
- No changes to the chat flow or `ChatPanel`.

## Anti-goals (the redesign failed if)

- Artifacts still dominate the card.
- The current version is only a 4px dot.
- More than one level of chrome around the rail.
- Motion feels bouncy, slow, or decorative.

## Considered approaches

- **A. Version rail — chosen.** Vertical rows, active bar, hover actions, compact artifacts. Scales to many versions; most Linear-like.
- **B. Snapshot filmstrip — rejected.** Needs thumbnail rendering and more vertical space; heavier for the payoff.
- **C. One-line + drawer — rejected.** Hides history, weakest discoverability.

## Design

### Layout

Card: `rounded-xl`, `bg #202020/90`, `ring white/[0.05]`. Inside:

1. **Rail** — list of version rows.
2. Divider (only when artifacts follow).
3. **Selected version's artifacts** — compact grid.

Single-version case: skip the rail header; render one row plus artifacts, keeping today's compact footprint.

### Row anatomy (left → right)

- **Active marker**: 2px peach (`#F9B584`) bar on the row's left edge. The current working version also gets a peach dot after `vN` and an optional `current` micro-label.
- `vN` mono chip, 11px tabular.
- **Change summary** (11.5px secondary): source label plus dimensions when available — e.g. `Param tweak · 130×100×120`. Fallback: source label only.
- Right side: relative time (10.5px tertiary) and hover-revealed actions **Preview** / **Restore** (keep the existing label-expand pattern).
- Selected row: brighter background (`white/[0.035]`). Hover row: `white/[0.03]`.

Dimensions come from `iteration.inspection?.bounding_box?.size ?? iteration.boundingBox?.size` (mm, rounded), omitted when absent.

### Artifact grid

Replace the five full-width rows with a compact 2-column grid of file cards: icon + uppercase label + size, with Copy / Open / Save revealed on hover. A `Backblaze B2 · N files` caption sits above.

This is added as a `compact` variant on `RootHashes`; the default rendering is unchanged so the legacy fallback path keeps working.

### Motion

- Row hover: 120ms `ease-out` background.
- Selection: 160ms `ease-out`.
- Initial rail stagger: 18ms/item, opacity + 4px rise, honoring `prefers-reduced-motion`.
- Action label reveal: keep the existing 300ms `cubic-bezier(0.32,0.72,0,1)`.

### States

- active/current, selected, idle.
- uploading: spinner + shimmer.
- failed: red tint + tooltip (`uploadError`).
- pending / no artifacts: muted, actions disabled with explanatory `title`.
- legacy unanchored: rollback disabled with the existing explanatory title.

### Accessibility

- Rail is a vertical `listbox` of buttons; rows expose `aria-selected`; the current row `aria-current="true"`.
- Keyboard: Up/Down move selection; actions remain individually focusable.
- Actions keep `aria-label`/`title`; `focus-visible` rings.

## Files

- `frontend/src/components/chat/IterationHistory.tsx` — rail, layout, states.
- `frontend/src/components/chat/RootHashes.tsx` — `compact` artifact variant.
- `frontend/src/index.css` — only if a keyframe is needed (prefer Tailwind/inline).

## Verification

- `tsc --noEmit` clean.
- Manual/browser checks: single version, many versions, active highlight, preview, rollback dialog, uploading, failed.
- No API calls or data flow changed.

## Calls left to the builder

- Show dimensions when present; otherwise source label only.
- Keep destructive rollback (flagged, unchanged).
- Single-version keeps today's compact footprint.