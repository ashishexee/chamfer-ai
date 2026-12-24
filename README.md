<p align="center">
  <img src="frontend/public/chamfer-ai-logo.png" alt="ChamferAI Logo" width="100%"/>
</p>

<h1 align="center">Chamfer AI</h1>

<p align="center">
  Describe a part. Get a parametric CAD model that was executed, inspected, and repaired — not just generated.
</p>

<p align="center">
  <a href="#what-chamfer-ai-does">What it does</a> ·
  <a href="#why-it-exists">Why it exists</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#architecture">Architecture</a>
</p>

---

## What Chamfer AI does

Chamfer AI turns a plain-language part description into a real, parametric CAD model.

It does not stop at a code snippet or a pretty mesh. It writes CadQuery code, runs it in a sandboxed CAD kernel, validates the full shape (B-rep validity, closed shells, manifold tessellation, solid volume, and Betti topology), renders the part from multiple angles, and repairs its own mistakes before handing you the files.

The output is a model you can keep working with:

- **Parametric** — dimensions are exposed as parameters, not baked into a mesh.
- **Executed** — the geometry actually ran; it is not a generated preview.
- **Inspected** — full-shape B-rep validity, watertightness, manifold tessellation, solids, volume, bounding box, and Betti topology facts (`b0/b1/b2`) are checked.
- **Topology-checked** — when the design specification has unambiguous expected topology, an optional contract verifies connected solid bodies, through-holes, and enclosed voids against the generated geometry.
- **Export-ready** — STL, STEP, GLB, dimensional views, and the underlying code.
- **Versioned** — every iteration is attached to its chat turn, with preview and rollback.

Built for brackets, enclosures, adapters, fixtures, replacement parts, and the long tail of mechanical design that should not require a full CAD session to get started.

---

## Why it exists

CAD is where an idea becomes physical, but the path there is expensive and repetitive:

1. An engineer interprets a rough requirement.
2. They rebuild the same families of features in a CAD package.
3. They export, inspect, and repeat when a dimension or constraint is wrong.

Text-to-3D tools skip the engineering. They produce a mesh that looks plausible but cannot be edited parametrically, inspected as a solid, or trusted for fabrication. One-shot code assistants can write CadQuery, but a single syntax or geometry error stops the workflow — and the user is left debugging generated code.

Chamfer closes the loop. The model is not "done" because code was produced; it is done when the code runs, the geometry is a valid watertight solid, optional topology expectations match, and the rendered result matches the request.

---

## What makes it different

| | Chat-only CAD assistant | One-shot code generator | Manual CAD | **Chamfer AI** |
| :--- | :--- | :--- | :--- | :--- |
| **Input** | Text | Text | Manual modeling | Text, answers, reference images |
| **Output** | Advice or snippets | Code | Native model | Executed parametric model + STEP/STL/GLB |
| **Validation** | None | Syntax at best | Human review | Full-shape B-rep gate + watertight/manifold mesh + Betti topology + optional expected-topology QA + multi-view renders |
| **Failure handling** | User fixes it | Regenerate and hope | Manual repair | Classified error, targeted repair, bounded retries, best valid attempt retained |
| **Parameter changes** | Rewrite the prompt | Rewrite the prompt | Edit the feature tree | Sliders re-execute the same model |
| **Iteration history** | Chat log | Prompt history | Undo stack | Versioned iterations with preview and rollback |
| **Deliverables** | Text | Code | Native CAD files | Code, parameters, STL, STEP, GLB, dim views |

The difference is not a bigger model. It is the **verification loop**: geometry is the source of truth, and the agent is allowed to see its own result and fix it.

---

## How it works

```mermaid
flowchart TD
    A["Part description"] --> B{"Enough detail?"}
    B -->|No| C["Ask targeted questions"]
    C --> A
    B -->|Yes| D["Enhance spec (+ optional topology contract)"]
    D --> E["Generate parametric CadQuery"]
    E --> X["Execute in sandbox"]
    X -->|Runtime or geometry error| F["Classify error and repair"]
    F --> X
    X -->|Success| G["Validate full B-rep, watertightness, manifold mesh, volume"]
    G -->|Invalid solid or geometry issue| F
    G -->|Valid| Q["Compare optional expected topology (Betti b0/b1/b2)"]
    Q -->|QA mismatch| F
    Q -->|Match or no contract| H["Render and visually verify"]
    H -->|Mismatch| F
    H -->|Pass| I["Deliver exports and a new iteration"]
```

### 1. Understand the request

Ambiguous prompts are clarified before generation. Chamfer asks for the dimensions, features, tolerances, or constraints that materially change the model, then carries those answers into the CAD context.

### 2. Enhance the spec and generate parametric code

When the prompt is clear, an enhancer turns the request and clarification answers into a complete design specification. If the topology is unambiguous, the enhancer also emits an optional machine-readable contract for the expected connected solid bodies (`b0`), through-holes/through-loops (`b1`), and enclosed internal voids (`b2`). The coder sees the spec plus a compact acceptance-criteria block for that contract.

The model writes CadQuery Python from a structured CAD skill: primitives, booleans, selectors, fillets, patterns, and parameter definitions. The result is code, not a mesh — which is what makes the model editable and reproducible.

### 3. Execute in a sandbox

The code runs inside a locked-down Docker container with no network access, a memory cap, a CPU cap, a timeout, a read-only root filesystem, and dropped capabilities. A failed run is contained; it cannot touch the host.

### 4. Validate the full geometry

The validator inspects the complete result — every solid in a compound/Workplane, not just the first sub-shape — and applies a hard gate:

- full-shape `BRepCheck_Analyzer` validity
- every shell is closed (watertight)
- the solids-only tessellation is a closed, orientable manifold (every edge in exactly two triangles, consistent winding, no pinched vertices)
- at least one solid and finite positive volume

It also reports solid/shell/face/edge/vertex counts, volume, surface area, bounding box, center of mass, and Betti topology facts. Stray non-solid shells, sliver/tolerance diagnostics, and an optional self-intersection advisory are warnings only; they do not fail the gate.

### 5. Check expected topology (optional)

If the enhancer emitted a non-null topology contract, the validator compares actual Betti counts with the contract's `b0/b1/b2`. A mismatch is **not** a validity failure: it surfaces a QA warning and gives the repair loop a targeted hint. If the topology is ambiguous, edits/follow-ups have no fresh spec, or the contract is missing/malformed, QA is skipped and generic validation continues. There is no global toggle — contract presence is the per-request opt-in.

### 6. Verify visually

The model is rendered from multiple angles, including top/front/side dimensional views and PNG snapshots. A vision pass can compare the render against the original request and flag shape-level mistakes that geometry checks alone would miss.

### 7. Repair, don't rewrite

Failures are classified — syntax, imports, sandbox restrictions, fillet/chamfer limits, boolean failures, build order, selectors, timeouts, memory, and more. Geometry failures send a compact auto-validation block; vision-capable providers also receive the iso render on repair turns. Topology QA mismatches add a targeted hint without overriding the validity gate. The model receives the actual error, the failing code, and a targeted hint, and is asked for the smallest change that resolves it. Retries are bounded, and the best valid candidate is retained if a later attempt regresses.

### 8. Deliver and iterate

A successful run produces:

- STL, STEP, and GLB exports
- The underlying CadQuery code
- Model parameters
- Inspection data, including Betti topology and optional topology QA results
- Multi-view and dimensional renders

Unresolved validation or topology QA issues after the retry budget are reported as warnings/best-effort, never as silent clean success. Changing a parameter re-executes the same model and re-runs optional topology QA against the saved contract. Storing that result creates a new version, preserving the previous one.

---

## Product surface

| Area | What the user gets |
| :--- | :--- |
| **Conversational CAD** | Describe a part, answer clarifying questions, and watch the workflow live |
| **3D workspace** | Interactive STL viewer, camera presets, inspection HUD, and dimensional views |
| **Parametric editing** | Sliders re-run the model with new values; the geometry updates in place |
| **Geometry validation** | Full-shape B-rep validity, watertightness, manifold tessellation, solids, volume, faces/edges, bounding box, warnings |
| **Topology QA** | Optional reference-free check of expected `b0/b1/b2` from the spec, shown in the inspection panel and used for repair hints |
| **Visual verification** | Multi-view renders and an optional vision review of the result |
| **Iteration history** | Every version attached to its turn; preview an old version or roll back |
| **Exports** | STL, STEP, GLB, code, parameters, and dimensional views |
| **Workspace continuity** | Sessions, messages, reasoning, workflow state, and iterations restore on reload |

---

## Architecture

```mermaid
flowchart LR
    U["Engineer"] --> F["Chat + 3D workspace"]
    F -->|Prompt and answers| A["AI orchestrator"]
    A -->|Structured CAD context| M["Model provider"]
    A -->|CadQuery code| C["CAD execution service"]
    C --> S["Sandboxed CAD kernel"]
    S -->|Geometry, meshes, views| A
    A -->|SSE progress| F
    F --> D[("Sessions and iterations")]
    A --> P["Artifact persistence and attestation"]
```

**Frontend** — React 19, Vite, TypeScript, Three.js, Tailwind CSS, Framer Motion, Supabase Auth.

**AI orchestrator** — Express and TypeScript. Streams the workflow over SSE, builds CAD context, extracts the optional enhanced-spec topology contract, calls the configured model provider, classifies failures, feeds validation/QA hints back into bounded repairs, and keeps the best valid candidate.

**CAD service** — FastAPI and Python. Launches the sandboxed CadQuery executor, runs parameter updates, and returns geometry, inspection data, snapshots, and dimensional views. The executor contains `validator.py` (full-shape gate + measurements), `cadgenbench_mesh.py` (mesh manifold checks + Betti facts, adapted from CADGenBench under Apache-2.0), and `topology_qa.py` (optional expected-topology comparison).

**Persistence** — Supabase for profiles, chat sessions, messages, and iteration metadata. Completed artifacts can be content-addressed and persisted through the artifact layer.

**Model providers** — OpenAI-compatible endpoints configured in `backend/ai-server/src/config.ts`. The CAD pipeline is not tied to a single model vendor.

---

## Verification and persistence

The product is built around verifiable results, not infrastructure branding.

- **Execution proof** — the model must run in the CAD kernel to be delivered.
- **Geometry proof** — the full shape must pass B-rep validity, watertightness, manifold tessellation, solid-count, and positive-volume checks before it is treated as a valid result.
- **Topology QA** — when the spec provides an unambiguous expected-topology contract, actual Betti counts are compared and mismatches are surfaced as QA warnings and repair hints (not validity failures).
- **Visual proof** — the rendered part is compared against the request when vision is enabled.
- **Artifact persistence** — completed artifacts are stored in a private Backblaze B2 bucket with a SHA-256 receipt per file. Versions whose upload completed on 0G remain readable through the legacy path. Supported compute responses can carry TEE attestations, and the UI surfaces that verification state so a team can see what was generated and how it was checked.
- **Honest failure** — an exhausted run is reported as a best-effort result or an error with unresolved validation/QA warnings, never as a silent success.

Backblaze B2 (with a read-only legacy 0G path) and TEE attestation are supporting infrastructure for persistence and verification. They are not the product surface, and the generation workflow is not tied to a single model vendor.

### Validation and topology QA

| Layer | Behavior |
| :--- | :--- |
| **Hard validity gate** | Full-shape `BRepCheck_Analyzer` validity + every shell closed + solids-only mesh is a closed orientable manifold (2 triangles per edge, opposite winding, no pinched vertices) + at least one solid + finite positive volume. Failure triggers repair and is never marked verified. |
| **Advisory diagnostics** | Stray non-solid shells, sliver/tolerance flags, and an optional env-gated self-intersection advisory are warnings only; they never set `is_valid = false`. |
| **Betti facts** | Reported for every valid solid-only mesh: `b0` connected solid bodies, `b1` independent through-holes/through-loops, `b2` enclosed internal voids. Blind holes/pockets do not count toward `b1`. |
| **Expected-topology QA** | The enhancer emits an optional contract only when `b0/b1/b2` are unambiguous; otherwise `expected_topology: null` and QA is skipped. The coder sees a compact acceptance block; the validator compares actual counts. A mismatch is a QA warning + repair hint, never a validity failure. |
| **Out of scope for now** | Reference shape similarity (surface-distance F1 / volume IoU), interface keep-in/keep-out volumes, and DFM checks. |

### Storage operations

- Apply the Supabase migrations in `docs/` in order, in the SQL editor.
- Legacy 0G reads tolerate a missing optional artifact (STL/STEP/GLB/dim views), but a version whose **code** blob is gone cannot be restored.

---

## Getting started

### Prerequisites

- Node.js 20+
- Python 3.12+
- Docker Desktop or Docker Engine (the CAD sandbox requires it)
- A Supabase project
- Credentials for at least one configured model provider

### 1. Database

In the Supabase SQL Editor, run:

1. `docs/supabase_schema.sql`
2. `docs/supabase_migration_v2.sql` through `docs/supabase_migration_v7.sql`, in order

The v7 migration adds the append-only iteration history and full-fidelity message metadata. Without it, iteration history and restore behavior are incomplete.

### 2. Backend

```bash
cp backend/ai-server/.env.example backend/ai-server/.env
# Fill in Supabase, model-provider, and artifact-storage values.

cd backend
docker compose up -d --build
```

This starts the AI server on `:4000` and the CAD API on `:6001`, and builds the sandbox executor image. The AI server talks to the CAD service at `http://cad-server:5000` inside the Compose network.

If you run the AI server outside Compose:

```bash
cd backend/ai-server
npm install
# Set CAD_SERVER_URL=http://localhost:6001 in .env
npm run dev
```

### 3. Frontend

```bash
cp frontend/.env.example frontend/.env
# Set VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and VITE_API_URL.

cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

### 4. First run

1. Sign in with Google (existing wallet users: use *Link wallet* in the account menu to claim old projects).
2. Describe a part, for example: *"Design a mounting bracket for a 40 mm fan with four M4 holes."*
3. Answer any clarifying questions.
4. Watch the workflow: clarify → enhance → generate → execute → validate → optional topology QA → vision → deliver.
5. Adjust a parameter and confirm the geometry (and optional topology QA) re-executes.
6. Export STEP, STL, or GLB.

Docker must be running before the first generation; the CAD service spawns a sandbox container for every execution.

---

## Configuration

### Frontend (`frontend/.env`)

| Variable | Purpose |
| :--- | :--- |
| `VITE_API_URL` | AI server URL. Leave empty to use the Vite `/api` proxy to `localhost:4000`. |
| `VITE_SUPABASE_URL` | Supabase project URL (Auth). |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable/anon key (safe in the browser). |

### AI server (`backend/ai-server/.env`)

| Variable | Purpose |
| :--- | :--- |
| `PORT` | AI server port (default `4000`) |
| `CAD_SERVER_URL` | CAD service URL. Use `http://cad-server:5000` in Compose; `http://localhost:6001` for bare metal. |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_KEY` | Supabase service role key (server-side only) |
| `OG_API_KEY`, `OG_BASE_URL`, `OG_MODEL` | Compute provider configuration when the 0G provider is enabled |
| `B2_BUCKET`, `B2_REGION`, `B2_ENDPOINT`, `B2_KEY_ID`, `B2_APPLICATION_KEY` | Private Backblaze B2 artifact storage; all new uploads go here |
| `OG_INDEXER_RPC`, `FILE_MASTER_KEY` | Legacy read/decrypt path for versions uploaded to 0G before the B2 migration |
| `OG_PRIVATE_KEY`, `OG_RPC_URL` | Legacy 0G values, no longer used for uploads |
| `FIREWORKS_API_KEY`, `MUSE_API_KEY`, `MUSE_BASE_URL` | Alternate OpenAI-compatible providers |
| `GROQ_API_KEY` | Optional legacy provider; disabled by default in `config.ts` |
| `SSE_HEARTBEAT_MS`, `PROVIDER_*_TIMEOUT_MS`, `MAX_VISION_FIXES` | Streaming and generation tuning |

Only the providers and storage paths you enable need credentials. Secrets belong in `.env` files and are ignored by Git.

Validation hardening and optional topology QA need no new required environment variables and have no global runtime toggle: topology QA runs only when the enhancer emits a valid non-null contract.

### Authentication

Authentication is Supabase Auth (Google, plus email OTP). The server verifies the Supabase access token and keys all data on the Supabase user id. The wallet is **not** a login method — it is an optional, signature-verified link so users who created projects under a wallet before the migration can claim them. Generation is blocked in the UI until you sign in.

---

## Project structure

```text
chamfer-ai/
├── frontend/                  # React workspace, chat, 3D viewport, inspection + topology QA UI
├── backend/
│   ├── ai-server/             # Express orchestrator, SSE, providers, repair loop
│   │   └── src/services/      # cad-validation.ts, validation-contract.ts, enhancer-prompt.ts
│   └── cad-server/            # FastAPI CAD API + sandboxed CadQuery executor
│       └── executor/src/      # validator.py, cadgenbench_mesh.py, topology_qa.py
├── docs/
│   ├── supabase_schema.sql
│   └── supabase_migration_v*.sql
└── tests/                     # Python unit and integration tests + AI-server Vitest
```

---

## Testing

```bash
# AI server
cd backend/ai-server
npm test
npx tsc --noEmit

# Frontend
cd frontend
npm run build

# Python unit tests (mesh/validator tests need CadQuery + pytest and skip cleanly without CadQuery)
pytest tests/backend/cad-server/unit -q

# Integration tests (requires Docker stack)
pytest tests/backend/cad-server/integration tests/backend/ai-server/integration tests/backend/integration -q
```

The AI server test suite covers validation/QA feedback and contract parsing, the effort ladder, syntax-error formatting, iteration planning, and TEE verification. The CAD unit suite covers mesh/manifold/Betti checks, full-shape validation, topology QA, and parameter substitution; integration tests exercise the sandbox through the running Compose stack.

---

## Design principles

- **Geometry is ground truth.** Code that compiles is not a finished model.
- **Verify before delivery.** Validate the full shape, check optional expected topology, render it, and compare it with the request.
- **Advisory checks warn; they do not overconstrain.** Watertightness/manifold validity is the hard gate; sliver, stray-shell, self-intersection, and topology-QA mismatches are warnings or repair hints unless the geometry itself is invalid.
- **Repair the smallest thing.** A targeted fix preserves the design intent better than a rewrite.
- **Keep the history.** Every iteration is reproducible, previewable, and reversible.
- **Never fake success.** Failed runs are surfaced; best-effort results are labeled.
- **Keep infrastructure replaceable.** Model providers and persistence sit behind interfaces, not in the product story.

---

## Limitations

- Chamfer AI is a design assistant, not a substitute for engineering review. Safety-critical or regulated parts still require a qualified engineer.
- The CAD sandbox has CPU, memory, and time limits; extremely large or feature-dense models may need a simpler decomposition.
- Docker is required for execution; the frontend alone cannot generate geometry.
- Vision and geometry checks reduce errors but do not eliminate them. The exported model should be reviewed before fabrication.
- Topology QA depends on the enhancer emitting an unambiguous expected-topology contract; ambiguous, missing, malformed, or null contracts skip QA and fall back to generic validation.
- Reference-based metrics (shape similarity, surface-distance F1, volume IoU), interface keep-in/keep-out checks, DFM/printability checks, and PMI/STEP semantic conformance are not part of validation yet.
- Session restore and iteration history depend on the database migrations being applied.

---

## Contributing

1. Fork the repository and create a focused branch.
2. Keep the CAD sandbox restrictions intact.
3. Add a test for every new failure class or repair path.
4. Run the relevant test and build commands above.
5. Open a pull request with the problem, the approach, and the verification evidence.

For security issues, contact the repository owner privately instead of opening a public issue.

---

## License

No license file is currently included. Contact the repository owner before commercial use.
