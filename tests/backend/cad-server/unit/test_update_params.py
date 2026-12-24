from fastapi.testclient import TestClient

import main


def _fake_result(**overrides):
    result = {
        "success": True,
        "code": None,
        "stl": None,
        "step": None,
        "glb": None,
        "validation": {},
        "inspection": {},
        "snapshots": {},
        "png_snapshots": {},
        "dim_views": {},
    }
    result.update(overrides)
    return result


class TestUpdateParamsResponse:
    """The code preview is driven by the response, so the substituted code
    that was actually executed must round-trip back to the client."""

    def test_returns_substituted_code(self, monkeypatch):
        monkeypatch.setattr(
            main,
            "execute_cadquery",
            lambda *a, **k: _fake_result(code="width = 100\nheight = 40\n"),
        )
        client = TestClient(main.app)
        r = client.post(
            "/update-params",
            json={"code": "width = 60\nheight = 40\n", "params": {"width": 100}},
        )
        assert r.status_code == 200
        data = r.json()
        assert data["success"] is True
        assert data["code"] == "width = 100\nheight = 40\n"

    def test_forwards_qa_contract(self, monkeypatch):
        captured = {}
        def fake(*a, **k):
            captured.update(k)
            return _fake_result(code="width = 100\n")
        monkeypatch.setattr(main, "execute_cadquery", fake)
        contract = {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 1, "b1": 1, "b2": 0}}
        client = TestClient(main.app)
        r = client.post(
            "/update-params",
            json={"code": "width = 60\n", "params": {"width": 100}, "qa_contract": contract},
        )
        assert r.status_code == 200
        assert captured["qa_contract"] == contract

    def test_failure_has_no_code(self, monkeypatch):
        monkeypatch.setattr(
            main, "execute_cadquery", lambda *a, **k: {"success": False, "error": "boom"}
        )
        client = TestClient(main.app)
        r = client.post(
            "/update-params", json={"code": "width = 60\n", "params": {"width": 100}}
        )
        assert r.json() == {"success": False, "error": "boom"}
