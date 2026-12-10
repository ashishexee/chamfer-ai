# Tests

All test suites live under this directory, grouped by the app they exercise
(`frontend/` vs `backend/`), then by service and test type. Runners stay with
the package that owns their dependencies, so no test-only `node_modules` or
Python environment is duplicated at the repo root.

```text
tests/
├── conftest.py                 # shared HTTP fixtures (cad_server, ai_server)
└── backend/
    ├── ai-server/
    │   ├── unit/               # Vitest, grouped by area (auth, llm, storage, iterations, tee)
    │   └── integration/        # HTTP tests against the running AI server
    ├── cad-server/
    │   ├── unit/               # params / update-params unit tests + skill-doc checks
    │   └── integration/        # HTTP tests against the running CAD server
    └── integration/            # cross-service end-to-end (AI → CAD → Docker)
```

| Suite | What lives here | How to run |
| :--- | :--- | :--- |
| `backend/ai-server/unit/` | TypeScript unit tests for `backend/ai-server` (Vitest) | `cd backend/ai-server && npm test` |
| `backend/ai-server/integration/` | HTTP tests against the running AI server | `cd backend && docker compose up -d`, then `pytest tests/backend/ai-server` |
| `backend/cad-server/unit/` | Python unit tests (params, `/update-params`) and skill-doc executable checks | `pytest tests/backend/cad-server/unit` (skill-doc checks need a CadQuery env) |
| `backend/cad-server/integration/` | HTTP tests against the running CAD server | `pytest tests/backend/cad-server/integration` |
| `backend/integration/` | Cross-service end-to-end (AI → CAD → Docker) | `cd backend && docker compose up -d`, then `pytest tests/backend/integration` |

Run everything Python from the repo root: `pytest tests/backend` — the
integration suites skip themselves when the Docker stack is down.

The AI server's `vitest.config.ts` points at `tests/backend/ai-server/unit`, so
`npm test` from `backend/ai-server` runs the root-level suite. TypeScript test
imports use the explicit `../../../../../backend/ai-server/src/...` path.

When adding a test:

- Put AI-server TypeScript unit tests under `tests/backend/ai-server/unit/<area>/`
  and import Vitest from the backend package's runner.
- Put service HTTP tests in that service's `integration/` folder; put
  cross-service tests in `tests/backend/integration/`.
- Put pure Python helpers in `tests/backend/cad-server/unit/`.
- Keep test fixtures and temporary files inside the suite that owns them.
