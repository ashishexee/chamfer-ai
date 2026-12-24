# CAD Validation Hardening + Reference-Free Topology QA — Design

**Date:** 2026-12-24
**Status:** Proposed (awaiting approval before implementation)

## Goal

Close the basic validation gaps in Chamfer AI with a CADGenBench-derived, non-overconstraining gate, and add the smallest safe slice of spec-aware QA that can improve model quality without requiring a ground-truth part.

This design is split into two independently shippable slices:

1. **Level 1 — Validation hardening** (always on): full-shape validity, watertightness, clean manifold tessellation, positive solid volume, Betti facts, compact auto-feedback, iso render on repair for vision-capable providers, honest unresolved-validation reporting, best-candidate retention.
2. **Level 2 — Reference-free topology QA** (opt-in via validation contract): enhancer emits an optional machine-readable expected-topology contract (`b0/b1/b2`), coder sees a compact acceptance block, validator compares actual Betti counts, and mismatches drive repair hints and UI warnings.

## Verified research findings

### CAD validity — what is actually required

Non-negotiable hard gate (aligned with CADGenBench and OCCT):

1. **Well-formed B-rep** — `BRepCheck_Analyzer.IsValid()` over the whole shape (all solids/shells), including topology, wire closure, edge pcurve consistency, orientations.
2. **Watertight** — every shell closed; `BRepCheck_Shell(shell).Closed() == BRepCheck_NoError` (same predicate OCC uses; handles periodic seams). CADGenBench also requires BRepCheck to pass for watertight.
3. **Clean tessellation** — the boundary tessellates into a closed, orientable 2-manifold triangle mesh: every edge shared by exactly two triangles in opposite directions, and no pinched vertices where ≥2 surface sheets meet at one point.
4. **Real solid** — at least one solid (`solid_count >= 1`), finite positive volume.

Additional verified facts:

- **CADGenBench's gate omits the solid/volume check** — a closed box shell with no solid can pass its three checks. Chamfer must add `solid_count >= 1` and positive finite volume.
- **Betti numbers `(b0, b1, b2)`** — connected solid components, independent through-holes/handles, and enclosed internal voids. Computed from the validated mesh using Euler characteristic and containment parity. Blind holes/pockets are topologically trivial; feature position/size are not captured by Betti.
- **Self-interference** — `BRepCheck_Analyzer` does not detect every self-intersection. `BRepAlgoAPI_Check` / `BOPAlgo_ArgumentAnalyzer` can check self-interference and small edges, but OCCT forum guidance says running `BRepAlgoAPI_Check` after every operation is costly and BOP warnings can be false positives. **Decision: advisory only, never part of the hard gate.**
- **Sliver/tolerance diagnostics** — CADGenBench docs list advisory thresholds (min face area `< 0.001 mm²`, face aspect ratio `> 1000`, max BRep tolerance `> 0.1 mm`), but the checked-in `validity.py` does not implement them. **Decision: optional warnings only; not required for the gate.**
- **Safeguards** — CADGenBench uses 50 MB STEP cap, 1,000,000 triangle ceiling, and 180 s mesh timeout. Chamfer already has a 30 s container timeout and 1 GB memory cap; we add a triangle ceiling as a deterministic safety check and rely on the outer timeout for runaway tessellation.
- **Stray closed shells** — CADGenBench's mesh/Betti runs on the whole shape, so extra closed surface shells can inflate topology. Chamfer computes measurements and Betti on **solids only** and emits a warning if non-solid shells exist.
- **Multi-body semantics** — disjoint valid solids are allowed by generic validation and counted by `b0`; a contract may expect one connected solid. Touching solids that create non-manifold edges fail the mesh gate.
- **Positive verification from upstream** — models such as medical/industrial CAD agents count it valid when the exported STEP reopens and `BRepCheck_Analyzer` passes and the shape is watertight. STEP format syntax conformance (e.g. NIST STEP File Analyzer) is a separate concern from geometric validity; Chamfer's generated STEP is re-opened inside the same OCP stack.

### CADGenBench auto-feedback — what the agent actually sees

The CADGenBench baseline agent receives after every successful `output.step` export:

```text
### Auto-validation of output.step
Valid:      true/false
Watertight: true/false
Solids:     <count>
Faces:      <count>
Volume:     <number> mm³
BBox:       X × Y × Z mm
Errors:     [first topology errors]

### Iso render of output.step
(attached image)
```

It also sees stdout/stderr and produced files. It does **not** see CAD Score, ground truth, shape similarity, Betti/GT scores, or interface IoU. CADGenBench's `[DONE]` gate checks artifact exists, last script succeeded, and auto-feedback was shown once; it does not itself require `is_valid == True`. Chamfer's product loop should do better: invalid candidates trigger repair and unresolved invalidity is never silently presented as a verified success.

### CADGenBench code reuse assessment

- **Adapt:** OCP/numpy core of `common/validity.py` (BRepCheck, closed-shell predicate, error collection), `common/mesh.py` (topological tessellation stitching, closed/manifold/pinch checks, robust deflection ladder), `common/measurements.py` (solids-only measurements), and the Betti core of `eval/topo_match.py`.
- **Skip:** `eval/interface_match.py` (requires ground-truth STEP + authored jig sub-volume STEPs + `manifold3d` + GT-derived verification shell; reference-free KOR/KIR can be gamed by removing material), `topo_match_score`/GT comparison, shape similarity/alignment, build123d loaders, the full baseline agent/render pool, and `manifold3d`/`open3d`.
- **License:** CADGenBench is Apache-2.0. Ported files must retain the copyright/license notice and note modifications.
- **Dependency choice:** Remove `trimesh` from the ported mesh validation using numpy edge checks (directed/undirected edge counts). Add `scipy` explicitly in the executor requirements for the pinch-vertex sparse-graph check; the base OCP + numpy stack already exists.

## Scope

### In scope — Level 1

- Full-shape validity + watertight + mesh-manifold + solid/volume gate.
- Full-shape counts (`solid_count`, `shell_count`, faces, edges, vertices), solids-only volume/area/bbox/COM.
- Betti `b0/b1/b2` facts computed from the validated solids-only mesh.
- Advisory diagnostics: stray non-solid shells, sliver/tolerance warnings, optional self-intersection warning (`CHAMFER_ADVISORY_SELF_INTERSECTION`, default off because `BRepAlgoAPI_Check` can be slow/false-positive; warning only).
- Compact auto-validation feedback block and iso image attached to repair/vision feedback when the provider supports vision.
- Honest handling at last attempt/best effort: invalid results are flagged; best valid candidate is retained over a later worse attempt.
- Existing API fields preserved; new fields are additive.
- UI: Inspection panel shows validity pills, Betti counts, warnings; no separate pipeline step required (fold into `inspect`).

### In scope — Level 2

- Optional `ValidationContract` schema with `expected_topology: { b0, b1, b2 } | null` only. No interfaces, no envelope, no feature-position checks yet.
- Enhancer emits contract JSON alongside the spec; invalid/missing/ambiguous contract degrades to `null` (generic validation only).
- Coder sees the enhanced spec plus a compact acceptance-criteria block derived from the contract.
- CAD executor compares actual Betti to expected; mismatch is QA warning + repair hint, **not** a validity-gate failure.
- QA result is surfaced in UI and can drive repair; unresolved QA failures after retry budget are reported as warnings/best-effort, never silently passed as clean.
- No global runtime toggle: if the enhancer emits a valid non-null contract, QA always runs. Contract absence/null (ambiguous topology, edit/follow-up turn, enhancer fallback, malformed JSON) is the per-request opt-out; rollback is a code revert/deploy.
- Best-candidate retention prefers valid candidates with fewer QA failures.

### Out of scope

- Ground-truth/reference scoring: shape similarity, surface-distance F1, volume IoU, ICP alignment, edit no-op renormalization.
- Interface keep-in/keep-out QA (deferred until contract quality is proven; not part of this plan).
- Envelope/dimension QA, DFM/printability/wall-thickness checks, PMI/STEP semantic conformance, assembly handling beyond current CadQuery output.
- Full CADGenBench leaderboard/submission harness (separate plan; useful next to measure this change).
- Any change to auth, billing, storage backend, or model-provider selection.

## Hard constraints / non-overconstraint rules

- Hard gate = exactly: full-shape BRepCheck valid AND every shell closed AND solids-only mesh is a closed orientable manifold AND `solid_count >= 1` AND finite positive volume.
- Self-intersection, sliver/tolerance, stray-shell, and QA topology mismatches are **warnings**, never `validation.is_valid = false`.
- Topology QA only runs when a non-null contract exists; if absent, behavior is unchanged.
- The enhancer contract must not add requirements absent from the spec; if topology counts are ambiguous, it must emit `null`.
- Existing `validation.is_valid` / `inspection` fields remain backward-compatible; new fields are additive.
- Units are millimetres; no ground truth or reference STEP is ever passed to the executor/model.
- If validation computation raises unexpectedly, the runner catches it and records a validation error; it must not turn a successful geometry export into a generic "user code failed" error.
- Execution wall-clock budget stays 30 s; no Betti computation on meshes that exceed the triangle ceiling.

## Architecture / data flow

```
User prompt + answers + images
        ↓
Clarifier → Enhancer (Level 2: spec + optional validation contract JSON)
        ↓
effectivePrompt = spec + compact acceptance block (when contract present)
        ↓
Coder (CadQuery) ↔ repair loop
        ↓
CAD executor:
  execute → export STL/STEP/GLB
  → analyze_shape():
       full-shape BRepCheck
       closed-shell watertight
       solids-only topological mesh gate
       measurements + Betti
       advisory diagnostics
       optional topology QA vs contract
  → validation.json + inspection.json (+ qa fields)
        ↓
AI server:
  compact auto-validation feedback (+ iso image if vision-capable)
  validity/QA failure → targeted repair hints
  best valid candidate retained
  SSE + done payload (additive fields)
        ↓
Frontend InspectionPanel: validity pills, Betti, QA checks
```

## Module boundaries

### CAD executor (Python)

- `executor/src/cadgenbench_mesh.py` — adapted Apache-2.0 mesh/topology core (tessellation, manifold validation, Betti). No build123d loader, no process pool, no trimesh.
- `executor/src/validator.py` — orchestrates full-shape validity, watertightness, measurements, mesh/Betti, advisories, optional topology QA. Returns `(validation, inspection)` dicts compatible with existing runner/API, plus `qa` inside inspection.
- `executor/src/inspector.py` — keep public `inspect_geometry()` / `format_inspection_for_llm()` as thin wrappers/delegates for compatibility; all real checks move to `validator.py`.
- `executor/src/runner.py` — parse `qa_contract` from config, call validator once, write `validation.json` + `inspection.json`; keep export order but validation must be fault-isolated from user-code failure.
- `executor/Dockerfile` — include new modules in COPY; `executor/requirements.txt` — add `scipy` (licence-compatible) and no `trimesh`/`build123d`/`manifold3d`.
- `backend/cad-server/server/src/main.py` — add optional `qa_contract: dict | None` to `ExecuteRequest` / `UpdateRequest`; pass through.
- `backend/cad-server/server/src/executor.py` — pass `qa_contract` in `config.json`; tolerate missing/malformed validation JSON as today.

### AI server (TypeScript)

- `backend/ai-server/src/services/validation-contract.ts` — contract schema, parser/extractor, acceptance block builder, QA feedback builder, candidate ranking helper; pure functions, unit-tested.
- `backend/ai-server/src/services/enhancer-prompt.ts` — add contract JSON instructions + rules (derive counts from feature list; null if ambiguous).
- `backend/ai-server/src/services/llm.ts` — `enhancePrompt` returns `{ prompt, contract }`; `buildAutoValidationFeedback`; `GenerateOptions.feedbackImages` to attach iso render on repair; `buildInspectionFeedback`/`buildValidationFeedback` include compact validation facts and errors even when warnings empty.
- `backend/ai-server/src/routes/generate.ts` — contract extraction, acceptance block, pass `qa_contract` to CAD server, QA/validity feedback, iso feedback image for vision providers, best-candidate retention, unresolved-warning handling, additive `done` fields.
- `backend/ai-server/src/routes/generate.ts::handleUpdateParams` — accept optional `qaContract`, forward as `qa_contract`.

### Frontend

- `frontend/src/types/index.ts` — extend `InspectionData` with watertight/Betti/QA/diagnostics; add `ValidationContract` type; add optional `validationContract` on `Message` (persisted via message metadata JSONB without DB migration).
- `frontend/src/components/cad/InspectionPanel.tsx` — show validity pills (`BRep`, `Watertight`, `Manifold`), Betti `b0/b1/b2`, QA checks/warnings; keep existing stats and error/warning lists.
- `frontend/src/hooks/useGeneration.ts` — store `inspection` / `validation` / QA state from SSE and done; pass `validationContract` into message metadata; pass to update-params path.
- `frontend/src/hooks/useParamUpdate.ts` — send `qaContract`; apply updated inspection/qa; handle validation warnings.
- `frontend/src/hooks/useAppStore.ts` — hold current `validationContract`; hydrate from message on chat restore; pass to `useParamUpdate`.
- No new pipeline step; `inspect` step detail can include watertight/Betti summary.

### Tests

- Python unit: `tests/backend/cad-server/unit/test_mesh_topology.py`, `test_validator.py`, `test_topology_qa.py` (skip cleanly if cadquery is unavailable, matching `test_skill_docs.py`; run in CadQuery env/Docker in CI). Add executor `src` to `sys.path` in `tests/conftest.py`.
- Python integration: update `tests/backend/cad-server/integration/test_cad_server.py` assertions for new fields; add invalid/compound cases where practical.
- TS unit: `tests/backend/ai-server/unit/llm/validation-feedback.test.ts`, `tests/backend/ai-server/unit/llm/validation-contract.test.ts` (Vitest; pure functions).
- Frontend: `npx tsc --noEmit -p tsconfig.app.json && npm run build` (no frontend test runner exists).
- A/B / quality gate before merge: run 20–30 held-out prompts in fixed-model A/B (baseline branch vs Level 1 branch vs Level 1+contract branch) and record validity rate, first-shot vs post-repair, topology mismatch rate, repair attempts, tokens, latency, and false QA failures. Merge Level 2 only if it does not regress validity/shape quality and reduces topology errors; otherwise fix the contract prompt or revert. There is no runtime toggle to fall back on.

## Rollout & rollback

- Level 1 is core; no user-facing toggle, but new fields are additive so older clients ignore them.
- Level 2 is always-on when the enhancer emits a valid non-null contract. There is no global toggle; contract absence/null yields the old generic-validation behavior per request.
- If mesh/Betti validation adds too much latency or false negatives on real parts, raise the deflection/triangle ceiling or revert the Betti computation; the hard validity gate remains.
- Any copied CADGenBench code retains Apache-2.0 notices.

## Review focus — edge cases the plan must test

1. A closed shell with no solid (must fail hard gate; CADGenBench would pass it).
2. Multi-solid compound or Workplane with multiple objects (all solids validated; Betti b0 counts them; no `.val()` truncation).
3. Pinched/non-manifold tessellation at a vertex or edge (must fail mesh gate, not crash).
4. Repair attempt regresses from valid to invalid (best valid candidate is delivered, not later broken attempt).
5. No-vision provider / failed PNG render (repair works with text only; no phantom `visionVerified` claims).
6. Contract absent, malformed, ambiguous, or null (generic validation still works; no QA repair loop).
7. Slider update after a contract-backed generation (QA re-runs against contract; no stale contract/QA state).
8. Last-attempt unresolved validity/QA failure (explicit warning/best-effort, never silent clean success).
