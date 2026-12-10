# Prompt Enhancement Pipeline (Clarifier → Enhancer → Generator) — Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Insert a dedicated **Enhancer** agent between the existing Clarifier and the CadQuery generator so every generation is driven by one long, self-consistent design specification, built from the user's text + reference images + clarification answers.

**Architecture:** Two LLM stages before code: (1) **Clarifier** (exists) audits and asks critical questions; (2) **Enhancer** (new) synthesizes everything into a structured `DESIGN SPECIFICATION`. The generator consumes the spec as its user message and still receives the original images. The rule-based `expandPrompt` demotes to a fallback.

**Tech Stack:** Express/TypeScript backend (`backend/ai-server`), OpenAI-compatible providers, React frontend step timeline.

**Spec:** design discussion 2026-12-10 (chat). Research: ProCAD "Clarify Before You Draw" (clarify→spec→code; −79.9% Chamfer, invalidity 4.8%→0.9%), MUSE benchmark (structured Design Specifications), system-prompt structure guidance.

## Global Constraints

- The enhancer must **never invent** anything that changes size, shape, feature count, or fit; every inferred value goes in an explicit ASSUMPTIONS section.
- Units in **mm** unless the user specified otherwise.
- Keep the existing Clarifier JSON contract (`is_clear`, `questions`) intact — nothing downstream parses a spec from it.
- The **images must still be attached** to the generator's user message alongside the enhanced spec.
- The enhancer must **degrade gracefully**: on provider error/timeout/empty output, fall back to the original (clarified) prompt so generation never blocks.
- Reason about cost/latency: the enhancer is one extra LLM call per generation (skip on edit/follow-up turns).
- No change to CAD execution, storage, or auth.

## Review Focus

1. **Enhancer failure** — provider error/timeout/empty output must fall back to the pre-enhance prompt, not stall the stream. Test.
2. **Vision-needed** — images present but the chosen provider isn't vision-capable: the enhancer must not silently drop image detail; fall back or note it.
3. **Under-specified text** — a vague text-only prompt still yields a usable spec (defaults + assumptions), not a refusal.
4. **Conflicting inputs** — text vs image vs answers: the enhancer resolves to one value and records the choice.
5. **Parameter annotations** — emitted `PARAMETERS` lines use valid `name = value  # [min:step:max]` that the project's parser accepts.
6. **Timeline** — a new "Enhancing the prompt" step appears between clarify and generate, and never sticks in `running`.

---

### Task 1: Enhancer system prompt

**Files:**
- Create: `backend/ai-server/src/services/enhancer-prompt.ts`

**Interfaces:**
- Produces: `export const ENHANCER_SYSTEM_PROMPT: string`.

- [ ] **Step 1:** Add the finalized enhancer prompt (from the authored/critiqued draft) as `ENHANCER_SYSTEM_PROMPT`. Ensure it uses only plain characters (no backticks/`${}`) so it is safe inside a TS template literal; if it contains backticks, escape them.
- [ ] **Step 2:** Verify `cd backend/ai-server && npx tsc --noEmit` is clean.
- [ ] **Step 3:** Commit `feat(ai): add enhancer (design specification) system prompt`.

### Task 2: `enhancePrompt()` in the LLM service

**Files:**
- Modify: `backend/ai-server/src/services/llm.ts`

**Interfaces:**
- Produces: `export async function enhancePrompt(input: { prompt: string; images?: string[]; answers?: string; providerId?: string }): Promise<string>` — returns the enhanced spec, or the input `prompt` unchanged on any failure.
- Consumes: `ENHANCER_SYSTEM_PROMPT`, `buildVisionContent`, `reasoningParams`, `getProviderDispatcher`, `config`.

- [ ] **Step 1:** Implement `enhancePrompt` mirroring `checkClarification`: pick provider (`providerId || '0g'`), build a user message that includes the original request, the clarification Q&A (if any), and (when present) the images via `buildVisionContent`; call the provider non-streaming with a generous `max_tokens`; strip `<think>…</think>`; return `.message.content` (or `reasoning_content` if content is empty).
- [ ] **Step 2:** On error/timeout/empty output, log and `return prompt` (never throw).
- [ ] **Step 3:** Test the fallback path (mock the OpenAI client to throw → returns the prompt).
- [ ] **Step 4:** Commit `feat(ai): enhancePrompt synthesizes a design specification`.

### Task 3: Wire the pipeline in `handleGenerate`

**Files:**
- Modify: `backend/ai-server/src/routes/generate.ts`

**Interfaces:**
- Consumes: `enhancePrompt` from Task 2.
- Produces: the generator receives the enhanced spec as `effectivePrompt`; images unchanged.

- [ ] **Step 1:** After the clarifier branch resolves (clear, or answers merged), emit a new step: `step('enhance', 'sparkles', 'Enhancing the prompt', 'Turning your request into a detailed design specification')`.
- [ ] **Step 2:** Call `const enhanced = await enhancePrompt({ prompt: effectivePrompt, images, answers, providerId: clarificationProvider || providerId })`; set `effectivePrompt = enhanced`; `stepDone('enhance', 'Design specification ready')`. On failure inside `enhancePrompt` the original prompt is returned, so the step still completes.
- [ ] **Step 3:** Keep the `expandPrompt` fallback only for the case where the enhancer returns the prompt unchanged (i.e. it failed).
- [ ] **Step 4:** Ensure the images are still passed to `generateCadCode` (they already are) — the enhanced spec is the text; images remain separate.
- [ ] **Step 5:** Skip the enhancer on `editMode`; for follow-ups, either skip or (optional) run it in "refine" mode.
- [ ] **Step 6:** Commit `feat(ai): run enhancer before generation`.

### Task 4: Improve the clarifier prompt

**Files:**
- Modify: `backend/ai-server/src/services/clarifier-prompt.ts`

**Interfaces:**
- Unchanged output contract: `{is_clear, questions}`.

- [ ] **Step 1:** Replace `CLARIFIER_SYSTEM_PROMPT` with the finalized, vision-aware version (treat visible/labeled image info as PROVIDED; keep the "critical test"; drop any spec/standardized_prompt responsibility).
- [ ] **Step 2:** Verify `extractClarification` still parses (it defaults `standardizedPrompt` to `''`).
- [ ] **Step 3:** Commit `feat(ai): vision-aware clarifier prompt`.

### Task 5: Timeline step (frontend)

**Files:**
- Modify: `frontend/src/lib/pipelineSteps.ts`
- Modify: `frontend/src/components/chat/WorkflowTimeline.tsx`

**Interfaces:**
- Produces: a `enhance` step id the backend emits via `sendSSE(res, 'step', {id:'enhance',...})`.

- [ ] **Step 1:** Add to `PIPELINE_STEPS`, between `generate` and `syntax` (or between `clarify` and `generate` to match the real order): `{ id: 'enhance', icon: 'sparkles', label: 'Enhancing the prompt', detail: 'Turning your request into a detailed design specification' }`. Place it **before** `generate` so the order matches the backend.
- [ ] **Step 2:** Add the stage mapping in `WorkflowTimeline.tsx` (`enhance: 'thinking'`) and ensure the `sparkles` icon is mapped in `ICONS`.
- [ ] **Step 3:** Verify `npx tsc --noEmit -p tsconfig.app.json` clean.
- [ ] **Step 4:** Commit `feat(ui): enhancing-the-prompt timeline step`.

### Task 6: Verification sweep

- [ ] **Step 1:** Backend `tsc` clean; vitest suite green; frontend `tsc` + eslint clean.
- [ ] **Step 2:** Rebuild the backend; e2e by hand: text-only vague prompt → clarify (if any) → "Enhancing the prompt" step → spec → generation; then an image prompt → same, and confirm the image still reaches the generator.
- [ ] **Step 3:** Confirm the timeline shows the enhance step completing, not stuck.
- [ ] **Step 4:** Commit any fixes.

## Open decisions

- **Provider for the enhancer**: user's selected model (default) vs a fixed vision model when images are present.
- **Show the spec in the UI**: feed silently (default) vs render the design specification in the chat for review/edit.

## Critic findings incorporated (2026-12-10)

Authored by an adversarial reviewer; all High/Medium items folded into the prompts and code.

- **H1** `extractClarification` now defaults a missing `questions` to `[]` — the clear case no longer wastes a second LLM call/false error.
- **H2** Clarifier prompt is vision-aware; the enhancer routes to a vision-capable provider (`0g-deepseek`) when images are present and the chosen provider can't see.
- **H3** Enhancer PARAMETERS rules: `[min:step:max]` order, decimal⇒float, integer counts, int/float only (no bool/string/enum/color), forbidden names (`r`,`result`,`code`,`cq`,`math`,`type`,`min`,`max`,`step`), literals-only, `min < default < max`.
- **H4** Value provenance: explicit text > labeled image dims > answers > defaults; estimates tagged `(estimated)`; never invent features; conflicts recorded.
- **H5** Keyed `answerList` passed through to the enhancer; original images still attached to the generator.
- **M1** At most 5 questions, most-shape-defining first. **M2** Multi-image conflict rule. **M3** Enhancer output validated (required sections + sentinel) else fall back to the original prompt. **M5** CadQuery build contract (datum, thru overcut, no modeled threads, fillet edge sets, boolean order, single `result`, no Assembly).
- **M6** Clarifier question sanitizer (default∈options, unique `^[a-z][a-z0-9_]*$` keys, ≥2 options). **L5** Dead `standardizedPrompt` removed end-to-end.

**Status:** implemented. Enhancer live-verified — 6,615-char spec with all 10 sections and the closing sentinel.
