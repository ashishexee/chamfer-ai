# Tests

All test suites live under this directory. The runner stays with the package
that owns its dependencies, so no test-only `node_modules` or Python
environment is duplicated at the repo root.

| Folder | What lives here | How to run |
| :--- | :--- | :--- |
| `tests/ai-server/` | TypeScript unit tests for `backend/ai-server` (Vitest) | `cd backend/ai-server && npm test` |
| `tests/cad-server/` | Python tests for the CAD/executor skill docs (needs CadQuery) | `pytest tests/cad-server` in a CadQuery environment |
| `tests/unit/` | Python unit tests | `pytest tests/unit` |
| `tests/integration/` | Python cross-service tests; skipped when the Docker stack is down | `cd backend && docker compose up -d`, then `pytest tests/integration` |

The AI server's `vitest.config.ts` points at `tests/ai-server`, so
`npm test` from `backend/ai-server` runs the root-level suite. Test imports use
the explicit `../../backend/ai-server/src/...` path to keep the location
obvious.

When adding a test:

- Put AI-server TypeScript tests in `tests/ai-server/` and import Vitest from
  the backend package's runner.
- Put cross-service or HTTP tests in `tests/integration/`.
- Put pure Python helpers in `tests/unit/`.
- Keep test fixtures and temporary files inside the suite that owns them.
