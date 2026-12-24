"""Reference-free topology QA: compare actual Betti counts to an optional contract.

QA is advisory relative to the validity gate: a mismatch never makes the solid
invalid, it only reports which topology axis differs so the repair loop can act.
"""

from __future__ import annotations

AXES = ("b0", "b1", "b2")
MEANING = {
    "b0": "connected solid bodies",
    "b1": "independent through-holes/through-loops",
    "b2": "enclosed internal voids",
}


def _disabled() -> dict:
    return {"enabled": False, "passed": True, "checks": [], "failures": []}


def _expected_topology(contract) -> dict | None:
    """Return validated expected topology, or None when QA should be disabled."""
    if not isinstance(contract, dict):
        return None
    if contract.get("schema_version") != 1 or contract.get("units") != "mm":
        return None
    if "expected_topology" not in contract:
        return None
    expected = contract.get("expected_topology")
    if expected is None:
        return None
    if not isinstance(expected, dict):
        return None

    out: dict[str, int] = {}
    for axis in AXES:
        value = expected.get(axis)
        if isinstance(value, bool) or not isinstance(value, int):
            return None
        if axis == "b0" and value < 1:
            return None
        if value < 0:
            return None
        out[axis] = value
    return out


def evaluate_topology_qa(actual_betti: dict | None, contract: dict | None) -> dict:
    """Compare actual Betti counts to a contract's expected topology.

    Returns {enabled, passed, checks, failures}. Missing/malformed/null
    contracts disable QA. When the contract is enabled but actual Betti is
    unavailable (invalid model), QA reports a failure with one readable reason.
    """
    expected = _expected_topology(contract)
    if expected is None:
        return _disabled()

    if not isinstance(actual_betti, dict):
        return {
            "enabled": True,
            "passed": False,
            "checks": [],
            "failures": ["Topology checks unavailable because the model is not a valid solid."],
        }

    checks = []
    failures = []
    for axis in AXES:
        exp = expected[axis]
        actual = actual_betti.get(axis)
        passed = actual == exp and not isinstance(actual, bool)
        message = (
            f"Expected {axis}={exp} {MEANING[axis]}; found {actual}"
            if not passed
            else f"{axis}={actual} matches expected ({MEANING[axis]})"
        )
        checks.append(
            {
                "axis": axis,
                "expected": exp,
                "actual": actual,
                "passed": passed,
                "message": message,
            }
        )
        if not passed:
            failures.append(message)

    return {
        "enabled": True,
        "passed": len(failures) == 0,
        "checks": checks,
        "failures": failures,
    }
