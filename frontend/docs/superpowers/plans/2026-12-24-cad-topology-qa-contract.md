# Reference-Free Topology QA Contract (Level 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the minimal safe slice of CADGenBench's topology metric to Chamfer: the enhancer may emit an optional expected-topology contract `(b0, b1, b2)`, the coder sees a compact acceptance block, the CAD executor compares actual Betti facts to it as a non-gating QA check, and QA mismatches produce targeted repair hints instead of overconstraining validity.

**Architecture:** Level 1 (`2026-12-24-cad-validation-hardening.md`) supplies `inspection.topology.betti` and the best-candidate/feedback infrastructure. This plan adds a strict TypeScript `ValidationContract` schema, enhancer JSON extraction + acceptance block, optional `qa_contract` pass-through to the executor, a Python `topology_qa` evaluator, QA-aware repair/rank logic, and minimal frontend display/state so contract-backed generation and slider updates keep QA consistent.

**Tech Stack:** TypeScript/Express (`backend/ai-server`), FastAPI/Python (`backend/cad-server`), React/TypeScript frontend, Vitest, pytest.

**Spec:** `frontend/docs/superpowers/specs/2026-12-24-cad-validation-qa-design.md`
**Depends on:** `frontend/docs/superpowers/plans/2026-12-24-cad-validation-hardening.md` (complete first).

## Global Constraints

- Contract is **optional**: absent, null, malformed, or ambiguous `expected_topology` means generic validation only; no QA loop, no prompt block, no errors.
- Contract contains only `schema_version`, `units`, `expected_topology: { b0, b1, b2 } | null` in this slice. No interfaces, no envelope, no feature-position checks.
- QA mismatch NEVER changes `validation.is_valid`; it sets `inspection.qa.passed = false`, surfaces warnings, and may drive repair hints. Validity remains the only hard gate.
- Enhancer contract must not add requirements absent from the spec; `b0`, `b1`, `b2` must be integers with `b0 >= 1`, `b1 >= 0`, `b2 >= 0`; scores are not fuzzy/partial — exact equality per axis.
- No global runtime toggle: a valid non-null contract always triggers the acceptance block + QA. Contract absence/null is the per-request opt-out; rollback is a code revert/deploy.
- Coder sees the enhanced spec text + compact acceptance block only; full JSON is for the validator. No ground truth/reference STEP enters the flow.
- Do not modify Plan 1's hard-gate semantics; do not add CADGenBench's `interface_match.py`, GT scoring, or shape similarity.
- Keep additive API fields; preserve existing `validation`, `inspection`, `done`, and `/update-params` clients.
- Backend calls: `qa_contract` field on CAD `/execute` and `/update-params`; frontend request body uses `qaContract` (camelCase) which `handleUpdateParams` forwards as `qa_contract`.
- Repo working tree has unrelated uncommitted changes; stage only named files.

## Review Focus

1. **Ambiguous spec** — enhancer must emit `expected_topology: null`; no QA/repair loop and coder gets no acceptance block.
2. **Malformed contract JSON / wrong types / negative or float Betti counts** — parser returns `null`; spec still works generically; no thrown error.
3. **QA mismatch is not validity failure** — valid model with wrong `b1` keeps `validation.is_valid=true`, reports QA failure, and drives targeted repair only.
4. **Contract/QA survives param slider updates** — updated inspection includes fresh QA; third-axis failures update UI; no stale QA remains.
5. **Edit/follow-up/fallback turns** — there is no fresh enhancer contract, so no acceptance block, no contract forwarded, and QA stays disabled/legacy.
6. **Best candidate with QA** — a valid candidate with fewer QA failures is preferred over a valid candidate with more; invalid still never wins.
7. **No contract after reload** — reloaded chat without contract metadata leaves `validationContract` null; slider updates stay generic.

---

### Task 1: Validation contract schema, parser, acceptance block, QA feedback helpers

**Files:**
- Create: `backend/ai-server/src/services/validation-contract.ts`
- Test: `tests/backend/ai-server/unit/llm/validation-contract.test.ts`

**Interfaces:**

```ts
export interface ExpectedTopology { b0: number; b1: number; b2: number; }
export interface ValidationContract {
  schema_version: 1;
  units: 'mm';
  expected_topology: ExpectedTopology | null;
}
export interface QaCheck {
  axis: 'b0' | 'b1' | 'b2';
  expected: number;
  actual: number;
  passed: boolean;
  message: string;
}
export interface QaResult {
  enabled: boolean;
  passed: boolean;
  checks: QaCheck[];
  failures: string[];
}

export function parseValidationContract(raw: unknown): ValidationContract | null;
export function extractValidationContract(enhancedSpec: string): {
  spec: string;
  contract: ValidationContract | null;
};
export function buildAcceptanceBlock(contract: ValidationContract | null): string;
export function buildQaRepairFeedback(qa: QaResult | null | undefined): string;
```

**Parsing rules:**
- `parseValidationContract`: raw must be a plain object; `schema_version === 1`; `units === 'mm'`; `expected_topology` must be `null` or an object with integer `b0,b1,b2` (`Number.isInteger`, `b0 >= 1`, `b1 >= 0`, `b2 >= 0`). Extra keys are ignored; invalid anything returns `null`.
- `extractValidationContract`: regex-match a block `### VALIDATION CONTRACT` followed by a fenced ```json (or ```) block. If absent → return original `spec` + `null`. If present → remove the marker+block from the spec, trim, parse JSON through `parseValidationContract`, return cleaned spec + contract (even if parse fails → `null`). Preserve the final sentinel line (`Build the model to this exact specification.`).
- `buildAcceptanceBlock(null)` or `expected_topology: null` → `''`. Otherwise:
  - heading `## MACHINE-CHECKED ACCEPTANCE CRITERIA`
  - lines for b0 (connected solid bodies), b1 (independent through-holes/through-loops), b2 (enclosed internal voids)
  - note: `Blind holes and pockets do not count toward b1.`
- `buildQaRepairFeedback`: empty string when `qa` absent / `!qa.enabled` / `qa.passed`; otherwise a header `Topology QA found mismatches (not a validity failure):`, one bullet per failed check with expected/found + human meaning (`b0` connected solid bodies, `b1` independent through-holes/through-loops, `b2` enclosed internal voids), and a closing line to fix only the geometry needed while preserving the rest of the design.

- [ ] **Step 1: Write failing Vitest tests** in `tests/backend/ai-server/unit/llm/validation-contract.test.ts` using the existing relative import style. Cover:
  - valid contract with `{b0:1,b1:2,b2:0}`;
  - valid contract with `expected_topology: null`;
  - rejects missing schema_version/units, non-integer/negative values, `b0:0`, arrays/null raw;
  - extraction from an enhanced-spec string with a JSON block before the sentinel returns cleaned spec still ending with sentinel and correct contract;
  - malformed JSON block is stripped and returns `null` contract without throwing;
  - extraction with no block returns original spec + null;
  - acceptance block has all three Betti values and returns `''` for null;
  - QA feedback includes only failed axes; `''` for pass/disabled/missing.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend/ai-server && npm test -- --run tests/backend/ai-server/unit/llm/validation-contract.test.ts`
Expected: FAIL because `validation-contract.ts` does not exist.

- [ ] **Step 3: Implement `validation-contract.ts`** with the exact interfaces/rules above (pure functions only, no I/O, no config import).

- [ ] **Step 4: Run tests and typecheck**

Run: `cd backend/ai-server && npm test -- --run tests/backend/ai-server/unit/llm/validation-contract.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -- backend/ai-server/src/services/validation-contract.ts tests/backend/ai-server/unit/llm/validation-contract.test.ts
git commit -m "feat(ai): add validation contract parser and QA feedback helpers"
```

---

### Task 2: Enhancer emits an optional contract; `enhancePrompt` returns it

**Files:**
- Modify: `backend/ai-server/src/services/enhancer-prompt.ts`
- Modify: `backend/ai-server/src/services/llm.ts`
- Modify: `backend/ai-server/src/routes/generate.ts` (minimal caller update so the tree compiles; Task 4 wires the contract)
- Test: `tests/backend/ai-server/unit/llm/validation-contract.test.ts` (extend if you add any helper)

**Interfaces:**
- `enhancePrompt` return type changes from `Promise<string>` to `Promise<{ prompt: string; contract: ValidationContract | null }>`.
- Fallback path returns `{ prompt: input.prompt, contract: null }`.
- On success: parse raw spec through `extractValidationContract`; return extracted contract directly; the returned `prompt` is the cleaned spec (contract block stripped; sentinel preserved).

- [ ] **Step 1: Update `ENHANCER_SYSTEM_PROMPT`**

Add to the prompt rules and OUTPUT FORMAT:
- Definitions: `b0` = connected solid bodies (use 1 for the required single fused solid; use `null` if spec explicitly permits a gapped compound/multiple solids); `b1` = independent through-holes/through-loops (count each through-hole, through-slot, threaded through-hole, counterbored through-hole once; do not count blind holes/pockets); `b2` = fully enclosed internal voids/cavities; do not count open shells/pockets.
- Must derive counts strictly from the FEATURES section + CADQUERY BUILD CONTRACT; never invent features to make the contract; if any count is genuinely ambiguous, emit `expected_topology: null`.
- After section 10 `OUT OF SCOPE` and **before** the final sentinel, output exactly:

```text
### VALIDATION CONTRACT
```json
{"schema_version":1,"units":"mm","expected_topology":{"b0":1,"b1":0,"b2":0}}
```
```

with real values, or `"expected_topology":null` when ambiguous. No extra keys, no prose inside the JSON block. Keep the final sentinel exact and last.

- [ ] **Step 2: Update `enhancePrompt`**

Import `extractValidationContract` and type `ValidationContract`; destructure `{ spec: cleanedSpec, contract } = extractValidationContract(rawSpec)` after existing validation of raw spec; return `{ prompt: cleanedSpec, contract }`. Update every early return to the object form. Update the only caller in `generate.ts` minimally so the tree still compiles after this task:

```ts
const enhanced = await enhancePrompt({ ... });
effectivePrompt = enhanced.prompt;   // Task 4 will use enhanced.contract
```

Do not add contract behavior to `generate.ts` in this task.

- [ ] **Step 3: Typecheck and tests**

Run: `cd backend/ai-server && npx tsc --noEmit && npm test -- --run tests/backend/ai-server/unit/llm/validation-contract.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add -- backend/ai-server/src/services/enhancer-prompt.ts backend/ai-server/src/services/llm.ts backend/ai-server/src/routes/generate.ts
git commit -m "feat(ai): enhancer emits optional expected-topology contract"
```

---

### Task 3: Executor topology QA + optional contract pass-through

**Files:**
- Create: `backend/cad-server/executor/src/topology_qa.py`
- Modify: `backend/cad-server/executor/src/validator.py`
- Modify: `backend/cad-server/executor/src/runner.py`
- Modify: `backend/cad-server/executor/Dockerfile`
- Modify: `backend/cad-server/server/src/main.py`
- Modify: `backend/cad-server/server/src/executor.py`
- Test: `tests/backend/cad-server/unit/test_topology_qa.py`
- Test: `tests/backend/cad-server/unit/test_validator.py` (add QA cases)

**Interfaces:**
- Python `evaluate_topology_qa(actual_betti: dict | None, contract: dict | None) -> dict`:
  - returns `{"enabled": False, "passed": True, "checks": [], "failures": []}` if contract is None/not dict, `expected_topology` is None/not dict, or schema invalid.
  - otherwise `enabled: True`; axes `b0,b1,b2`; valid expected integers with `b0>=1,b1>=0,b2>=0`; if actual_betti missing → `passed: False`, `checks: []`, `failures: ["Topology checks unavailable because the model is not a valid solid."]`; else each check `{axis, expected, actual, passed: actual == expected, message}` where message is e.g. `"Expected b1=2 independent through-holes/through-loops; found 4"`; `passed = all(...)`; `failures = [message for failed checks]`.
- `validator.analyze_result_shape(shape, *, qa_contract: dict | None = None) -> tuple[dict, dict]`; always include `inspection["qa"] = evaluate_topology_qa(betti, qa_contract)` (disabled result when no contract).
- `main.ExecuteRequest` / `UpdateRequest`: add `qa_contract: dict | None = None`.
- `executor.execute_cadquery(..., qa_contract: dict | None = None)`: write `"qa_contract": qa_contract` in `config.json`.
- `runner.py`: `QA_CONTRACT = config.get("qa_contract")`; pass to `analyze_result_shape(..., qa_contract=QA_CONTRACT)`.
- `Dockerfile` COPY includes `src/topology_qa.py`.

- [ ] **Step 1: Write failing Python tests**

`tests/backend/cad-server/unit/test_topology_qa.py` (pure Python, no CadQuery needed):
```python
from topology_qa import evaluate_topology_qa

CONTRACT = {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 1, "b1": 2, "b2": 0}}

def test_exact_match_passes():
    qa = evaluate_topology_qa({"b0": 1, "b1": 2, "b2": 0}, CONTRACT)
    assert qa["enabled"] is True and qa["passed"] is True and qa["failures"] == []

def test_b1_mismatch_fails_with_readable_message():
    qa = evaluate_topology_qa({"b0": 1, "b1": 4, "b2": 0}, CONTRACT)
    assert qa["passed"] is False
    assert [c["axis"] for c in qa["checks"] if not c["passed"]] == ["b1"]
    assert "Expected b1=2" in qa["failures"][0] and "found 4" in qa["failures"][0]

def test_absent_or_null_contract_disables_qa():
    assert evaluate_topology_qa({"b0": 1, "b1": 0, "b2": 0}, None)["enabled"] is False
    null_topo = {"schema_version": 1, "units": "mm", "expected_topology": None}
    assert evaluate_topology_qa({"b0": 1, "b1": 0, "b2": 0}, null_topo)["enabled"] is False

def test_invalid_contract_disables_qa():
    for bad in [{"schema_version": 2}, {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 0, "b1": 0, "b2": 0}},
                {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 1, "b1": 1.5, "b2": 0}}]:
        assert evaluate_topology_qa({"b0": 1, "b1": 0, "b2": 0}, bad)["enabled"] is False

def test_missing_actual_betti_fails_enabled_contract():
    qa = evaluate_topology_qa(None, CONTRACT)
    assert qa["enabled"] is True and qa["passed"] is False
    assert "not a valid solid" in qa["failures"][0]
```

In `test_validator.py` add (CadQuery env):
```python
def test_validator_reports_qa_pass_and_fail():
    plate = cq.Workplane("XY").box(20, 20, 5).faces(">Z").workplane().pushPoints([(-5, 0)]).hole(3)
    ok_contract = {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 1, "b1": 1, "b2": 0}}
    bad_contract = {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 1, "b1": 2, "b2": 0}}
    validation_ok, inspection_ok = analyze_result_shape(plate, qa_contract=ok_contract)
    assert validation_ok["is_valid"] is True and inspection_ok["qa"]["passed"] is True
    validation_bad, inspection_bad = analyze_result_shape(plate, qa_contract=bad_contract)
    assert validation_bad["is_valid"] is True          # QA is NOT a validity failure
    assert inspection_bad["qa"]["passed"] is False
    assert "Expected b1=2" in inspection_bad["qa"]["failures"][0]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/backend/cad-server/unit/test_topology_qa.py tests/backend/cad-server/unit/test_validator.py -v`
Expected: FAIL / import error because `topology_qa.py` and `qa_contract` do not exist (or SKIP for validator without CadQuery). If `topology_qa` cannot import without `conftest.py` path update, add `executor/src` is already on sys.path from Plan 1 Task 1.

- [ ] **Step 3: Implement `topology_qa.py` and wire pass-through**

Follow the exact interface/validation rules above. In `validator.py` change signature + attach `qa` after `topology` is computed. In `main.py` add the optional field and pass keyword to both `/execute` and `/update-params` calls (`execute_cadquery(..., qa_contract=req.qa_contract)`); in `/inspect` pass the same if present. In `executor.py` add the parameter and config key; in `runner.py` read config and pass. Update Dockerfile COPY.

- [ ] **Step 4: Run Python tests and type checks**

Run: `pytest tests/backend/cad-server/unit/test_topology_qa.py tests/backend/cad-server/unit/test_validator.py -v`
Expected: PASS (validator tests require CadQuery env; `test_topology_qa` runs without CadQuery in CI).
Run: `python -m py_compile backend/cad-server/executor/src/*.py backend/cad-server/server/src/*.py`
Expected: exit 0. Rebuild executor image if Docker is available: `cd backend && docker compose build executor`.

- [ ] **Step 5: Commit**

```bash
git add -- backend/cad-server/executor/src/topology_qa.py backend/cad-server/executor/src/validator.py backend/cad-server/executor/src/runner.py backend/cad-server/executor/Dockerfile backend/cad-server/server/src/main.py backend/cad-server/server/src/executor.py tests/backend/cad-server/unit/test_topology_qa.py tests/backend/cad-server/unit/test_validator.py
git commit -m "feat(cad): add optional topology QA contract evaluation"
```

---

### Task 4: Wire contract into generation, acceptance block, QA repair and update-params

**Files:**
- Modify: `backend/ai-server/src/routes/generate.ts`
- Modify: `backend/ai-server/src/services/llm.ts` (only if needed for `EnhancedPromptResult` import/export)
- Modify: `backend/ai-server/src/services/cad-validation.ts` (extend `candidateRank` QA failure counting; already accepts optional `qa` from Plan 1)
- Test: `tests/backend/ai-server/unit/llm/validation-contract.test.ts`

**Interfaces:**
- `handleGenerate` body unchanged.
- `let validationContract: ValidationContract | null = null;`
- In enhancer branch:
  ```ts
  const enhanced = await enhancePrompt({...});
  const contract = enhanced.contract;
  validationContract = contract;
  effectivePrompt = [enhanced.prompt, buildAcceptanceBlock(contract)].filter(Boolean).join('\n\n');
  ```
  (On enhancer failure fallback, contract stays null and `effectivePrompt` remains the original/expanded prompt.)
- Every `callCadServer('/execute', ...)` in the generation loop and exhausted path adds `qa_contract: validationContract`.
- `CadResult.inspection` type adds `qa?: QaResult`.
- `TARGETED_RETRY_CATEGORIES` adds `'QA_FEEDBACK'`.
- `handleUpdateParams` body adds optional `qaContract?: ValidationContract | null`; passes `qa_contract: qaContract ?? null` to `/update-params`.

**QA loop behavior (after validity-passed check, before vision):**
1. Read `const qa = inspection?.qa as QaResult | undefined;`.
2. `const qaFailed = qa?.enabled === true && qa.passed === false;`
3. If `qaFailed && attempt < MAX_RETRIES - 1`: `step('repair', 'wrench', 'Repairing model', 'Fixing topology QA mismatches')`; `lastError = buildQaRepairFeedback(qa)`; `lastErrorCategory = 'QA_FEEDBACK'`; `sendSSE(res, 'validation-warning', { warnings: qa.failures || [], inspection })`; `attempt++`; `continue`.
4. If `qaFailed` on final attempt: set `qaUnresolved = true`; emit `validation-warning` with `qa.failures`.
5. QA failure does not alter `validation.is_valid`; never run QA branch before checking validity errors.

**Done payload additions:**
- Always include `validationContract` (or `null`).
- Include `qa: (inspection as any)?.qa ?? null`.
- Include `validationUnresolved: true` / `qaUnresolved: true` when applicable (Plan 1 added `validationUnresolved`; don't duplicate `warning` if best-effort warning already exists; build one unresolved warning string combining messages if needed).

- [ ] **Step 1: Add any pure-helper tests needed** (e.g. `buildQaRepairFeedback` already tested in Task 1; add `candidateRank` QA tests from Plan 1 Task 6 if not already present).

- [ ] **Step 2: Update `generate.ts` per interfaces**; update `CadResult` inspection type and `TARGETED_RETRY_CATEGORIES`; update `handleUpdateParams` signature/forwarding.

- [ ] **Step 3: Update `enhancePrompt` caller** to destructure `{ prompt: specPrompt, contract }`; handle fallback. Ensure `effectivePrompt` is the string sent to coder and stored in session user message; `inspectWithVision` receives the acceptance-block prompt (fine).

- [ ] **Step 4: Run tests and typecheck**

Run: `cd backend/ai-server && npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -- backend/ai-server/src/routes/generate.ts backend/ai-server/src/services/llm.ts backend/ai-server/src/services/cad-validation.ts tests/backend/ai-server/unit/llm/validation-contract.test.ts
git commit -m "feat(ai): run optional topology QA and repair loop"
```

---

### Task 5: Frontend contract state, QA display, slider updates, and reload

**Files:**
- Modify: `frontend/src/types/index.ts`
- Modify: `frontend/src/hooks/useAppStore.ts`
- Modify: `frontend/src/hooks/useGeneration.ts`
- Modify: `frontend/src/hooks/useParamUpdate.ts`
- Modify: `frontend/src/hooks/useChatSessions.ts`
- Modify: `frontend/src/components/cad/InspectionPanel.tsx`

**Interfaces:**
- Types:
  ```ts
  export interface ExpectedTopology { b0: number; b1: number; b2: number; }
  export interface ValidationContract { schema_version: 1; units: 'mm'; expected_topology: ExpectedTopology | null; }
  export interface QaCheck { axis: 'b0' | 'b1' | 'b2'; expected: number; actual: number; passed: boolean; message: string; }
  export interface QaResult { enabled: boolean; passed: boolean; checks: QaCheck[]; failures: string[]; }
  ```
  `InspectionData.qa?: QaResult`; `Message.validationContract?: ValidationContract | null`, `Message.qaUnresolved?: boolean`; keep existing `InspectionData` fields from Plan 1.
- `useAppStore`: add `validationContract: ValidationContract | null` + `setValidationContract`; pass `validationContract` into `useParamUpdate({...})`; return both. Reset on new task/chat switch via existing reset flows or setter called by generation/session hooks.
- `useParamUpdate`: option `validationContract?: ValidationContract | null`; POST body includes `qaContract: validationContract ?? null`; existing `onInspectionUpdate` handles updated QA; no need to consume top-level validation.
- `useGeneration`: destructure `setValidationContract`; on `done`, set from `finalData.validationContract ?? null`; attach `validationContract`, `validationUnresolved`, `qaUnresolved` to the assistant message (persisted via chat metadata). On `handleNewTask` reset contract to null.
- `useChatSessions`: when hydrating a loaded session/latest model, after setting messages/inspection, set `validationContract` from the latest assistant message metadata (`messages[lastAssistant]?.validationContract ?? null`) so slider updates after reload still carry the contract.
- `InspectionPanel`: when `inspection.qa?.enabled`, render a compact `Topology QA` section: pill/list of each check (`b0/b1/b2`, expected/actual, pass/fail), failures in red/amber; keep legacy rendering when `qa` absent/disabled. QA failure never says the solid is invalid; wording `"Valid solid; topology QA mismatch."`.

- [ ] **Step 1: Add types** exactly as above; keep all existing optional/required markers backward compatible.

- [ ] **Step 2: Update hooks** per interfaces; ensure `useParamUpdate` continues to work if `validationContract` is undefined.

- [ ] **Step 3: Update `InspectionPanel.tsx`** to display QA; do not alter Plan 1's validity/watertight/manifold states.

- [ ] **Step 4: Typecheck and build frontend**

Run: `cd frontend && npx tsc --noEmit -p tsconfig.app.json && npm run build`
Expected: PASS.

- [ ] **Step 5: Manual smoke scenario (document result in PR/commit message)**

Run through UI or describe from integration test:
1. Fresh prompt with "plate with two through holes" → enhancer emits contract `{b0:1,b1:2,b2:0}`; coder sees acceptance block; QA passes; UI shows QA checks.
2. Force contract mismatch (e.g. prompt expecting 2 holes but actual code 1) → QA shows failed b1, repair runs, not reported as invalid solid.
3. Drag a parameter slider → `/api/update-params` request includes `qaContract`; inspection.qa refreshes.
4. Reload chat → slider update still includes contract.

- [ ] **Step 6: Commit**

```bash
git add -- frontend/src/types/index.ts frontend/src/hooks/useAppStore.ts frontend/src/hooks/useGeneration.ts frontend/src/hooks/useParamUpdate.ts frontend/src/hooks/useChatSessions.ts frontend/src/components/cad/InspectionPanel.tsx
git commit -m "feat(ui): surface topology QA and persist validation contract"
```

---

### Task 6: QA-aware best-candidate retention + end-to-end verification and A/B gate

**Files:**
- Modify: `backend/ai-server/src/services/cad-validation.ts` (finalize QA failure count: count only `checks.filter(c => !c.passed)`, or `failures.length` if checks empty; never count disabled QA)
- Modify: `backend/ai-server/src/routes/generate.ts` (store `qa` with best candidate if not already; deliver best candidate includes `qa` from inspection)
- Test: `tests/backend/ai-server/unit/llm/validation-feedback.test.ts`

- [ ] **Step 1: Add failing/passing rank tests for QA**

```ts
it('prefers valid candidates with fewer QA failures; disabled QA has no penalty', () => {
  const pass = { enabled: true, passed: true, checks: [{ passed: true }, { passed: true }], failures: [] };
  const failOne = { enabled: true, passed: false, checks: [{ passed: false }, { passed: true }], failures: ['x'] };
  const failTwo = { enabled: true, passed: false, checks: [{ passed: false }, { passed: false }], failures: ['x', 'y'] };
  expect(candidateRank({ is_valid: true }, { is_valid: true }, pass)).toBe(1000);
  expect(candidateRank({ is_valid: true }, { is_valid: true }, failOne)).toBe(990);
  expect(candidateRank({ is_valid: true }, { is_valid: true }, failTwo)).toBe(980);
  expect(candidateRank({ is_valid: true }, { is_valid: true }, { enabled: false, passed: true, checks: [], failures: [] })).toBe(1000);
});
```

- [ ] **Step 2: Implement/fix QA-aware ranking and best candidate snapshot**

Ensure `candidateRank` returns `-1` whenever `validation.is_valid !== true` or `inspection.is_valid === false`; valid score `1000 - 10 * failedQaChecks - warningCount`. In `generate.ts`, when storing `bestCandidate`, include current `validation`, `inspection`, `qa = inspection?.qa ?? null`; when delivering best candidate, use its `inspection` (which contains `qa`) and `validationContract` in `done`. Preserve the Plan 1 selection behavior.

- [ ] **Step 3: Run all tests/typechecks**

Run:
- `cd backend/ai-server && npm test && npx tsc --noEmit`
- `pytest tests/backend/cad-server/unit/test_mesh_topology.py tests/backend/cad-server/unit/test_validator.py tests/backend/cad-server/unit/test_topology_qa.py -v` (CadQuery env for first two; pure QA test runs anywhere)
- `cd frontend && npx tsc --noEmit -p tsconfig.app.json && npm run build`
- If Docker available: `cd backend && docker compose up -d --build && pytest tests/backend/cad-server/integration/test_cad_server.py tests/backend/integration/test_pipeline.py -v`

Expected: all PASS or documented SKIP when CadQuery/Docker unavailable.

- [ ] **Step 4: Quality gate / A/B experiment**

Run a fixed-model A/B on 20–30 held-out prompts (brackets/plates/flanges/enclosures with explicit through-hole/void counts) across:
`A = main baseline`, `B = Level 1 branch`, `C = Level 1 + contract branch`.
Record: hard validity pass rate, first-shot vs post-repair validity, QA topology exact-match rate, repair attempts, token use, latency, false QA failures. Do not merge Level 2 if C reduces validity or increases repair loops without improving topology match; if it regresses, fix the contract prompt or revert before merge. This is a human-reviewed pre-merge gate, not a runtime flag.

- [ ] **Step 5: Commit final fixes**

```bash
git add -- backend/ai-server/src/services/cad-validation.ts backend/ai-server/src/routes/generate.ts tests/backend/ai-server/unit/llm/validation-feedback.test.ts
git commit -m "test: verify QA-aware candidate selection and rollout gate"
```

## Deliberately not in this plan

- CADGenBench `interface_match.py` / KOR-KIR sub-volume IoU (needs authored reference volumes and GT; defer).
- Shape similarity, volume IoU, surface-distance F1, alignment/ICP, edit no-op renormalization (Level 3 reference-based; out of scope).
- Envelope/dimension QA, feature-position checks, DFM/printability, wall thickness, thread checks.
- CADGenBench leaderboard submission harness (separate plan; can measure Level 1/2 externally once stable).
