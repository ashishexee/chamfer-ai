import os
import sys
from pathlib import Path

import pytest
import httpx

# Make the cad-server source importable for the pure unit tests
# (test_params, test_update_params) without per-file sys.path hacks.
_CAD_SRC = Path(__file__).resolve().parent.parent / "backend" / "cad-server" / "server" / "src"
if str(_CAD_SRC) not in sys.path:
    sys.path.insert(0, str(_CAD_SRC))

_CAD_EXEC_SRC = Path(__file__).resolve().parent.parent / "backend" / "cad-server" / "executor" / "src"
if str(_CAD_EXEC_SRC) not in sys.path:
    sys.path.insert(0, str(_CAD_EXEC_SRC))

# Docker compose publishes cad-server on host port 6001 (container 5000).
# Override with CAD_SERVER_URL env when running against a bare-metal server on 5000.
CAD_SERVER_URL = os.environ.get("CAD_SERVER_URL", "http://localhost:6001")
AI_SERVER_URL = os.environ.get("AI_SERVER_URL", "http://localhost:4000")


def _load_env_file(path: Path) -> dict:
    values: dict[str, str] = {}
    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()
    except FileNotFoundError:
        pass
    return values


# Supabase creds, used to mint a real access token for the authenticated routes.
_SERVER_ENV = _load_env_file(
    Path(__file__).resolve().parent.parent / "backend" / "ai-server" / ".env"
)
SUPABASE_URL = os.environ.get("SUPABASE_URL") or _SERVER_ENV.get("SUPABASE_URL", "")
SUPABASE_SERVICE_KEY = (
    os.environ.get("SUPABASE_SERVICE_KEY") or _SERVER_ENV.get("SUPABASE_SERVICE_KEY", "")
)
SUPABASE_ANON_KEY = (
    os.environ.get("SUPABASE_ANON_KEY")
    or _SERVER_ENV.get("SUPABASE_ANON_KEY", "")
    or SUPABASE_SERVICE_KEY
)
E2E_EMAIL = os.environ.get("E2E_USER_EMAIL", "e2e-auth-test@chamfer.local")
E2E_PASSWORD = os.environ.get("E2E_USER_PASSWORD", "e2e-auth-test-password")


@pytest.fixture(scope="session")
def cad_server():
    """Check CAD server is running. Skip all tests if not."""
    try:
        r = httpx.get(f"{CAD_SERVER_URL}/health", timeout=5)
        assert r.status_code == 200
    except Exception:
        pytest.skip("CAD server not running — start with: cd backend && docker compose up -d")
    return CAD_SERVER_URL


@pytest.fixture(scope="session")
def ai_server():
    """Check AI server is running. Skip all tests if not."""
    try:
        r = httpx.get(f"{AI_SERVER_URL}/api/health", timeout=5)
        assert r.status_code == 200
    except Exception:
        pytest.skip("AI server not running — start with: cd backend && docker compose up -d")
    return AI_SERVER_URL


@pytest.fixture(scope="session")
def auth_headers():
    """A real Supabase access token for the now-authenticated routes."""
    if not SUPABASE_URL or not SUPABASE_SERVICE_KEY:
        pytest.skip("Supabase not configured — set SUPABASE_URL / SUPABASE_SERVICE_KEY")

    admin = {"apikey": SUPABASE_SERVICE_KEY, "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}"}
    # Create the confirmed test user if it does not exist yet (existing is fine).
    httpx.post(
        f"{SUPABASE_URL}/auth/v1/admin/users",
        headers=admin,
        json={"email": E2E_EMAIL, "password": E2E_PASSWORD, "email_confirm": True},
        timeout=20,
    )
    r = httpx.post(
        f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
        headers={"apikey": SUPABASE_ANON_KEY},
        json={"email": E2E_EMAIL, "password": E2E_PASSWORD},
        timeout=20,
    )
    if r.status_code != 200:
        pytest.skip(f"Could not obtain an auth token ({r.status_code}): {r.text[:200]}")
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
