"""Tests for optional expected-topology QA (Betti comparison)."""

from __future__ import annotations

from topology_qa import evaluate_topology_qa

CONTRACT = {
    "schema_version": 1,
    "units": "mm",
    "expected_topology": {"b0": 1, "b1": 2, "b2": 0},
}


def test_exact_match_passes():
    qa = evaluate_topology_qa({"b0": 1, "b1": 2, "b2": 0}, CONTRACT)
    assert qa["enabled"] is True
    assert qa["passed"] is True
    assert qa["failures"] == []
    assert [c["axis"] for c in qa["checks"]] == ["b0", "b1", "b2"]


def test_b1_mismatch_fails_with_readable_message():
    qa = evaluate_topology_qa({"b0": 1, "b1": 4, "b2": 0}, CONTRACT)
    assert qa["passed"] is False
    assert [c["axis"] for c in qa["checks"] if not c["passed"]] == ["b1"]
    assert "Expected b1=2" in qa["failures"][0]
    assert "found 4" in qa["failures"][0]


def test_absent_or_null_contract_disables_qa():
    assert evaluate_topology_qa({"b0": 1, "b1": 0, "b2": 0}, None)["enabled"] is False
    null_topo = {"schema_version": 1, "units": "mm", "expected_topology": None}
    assert evaluate_topology_qa({"b0": 1, "b1": 0, "b2": 0}, null_topo)["enabled"] is False


def test_invalid_contract_disables_qa():
    for bad in [
        {"schema_version": 2},
        {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 0, "b1": 0, "b2": 0}},
        {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 1, "b1": 1.5, "b2": 0}},
        {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 1, "b1": -1, "b2": 0}},
        "not a dict",
    ]:
        assert evaluate_topology_qa({"b0": 1, "b1": 0, "b2": 0}, bad)["enabled"] is False


def test_missing_actual_betti_fails_enabled_contract():
    qa = evaluate_topology_qa(None, CONTRACT)
    assert qa["enabled"] is True
    assert qa["passed"] is False
    assert "not a valid solid" in qa["failures"][0]
