"""Tests for the full-shape CAD validator."""

from __future__ import annotations

import pytest

cq = pytest.importorskip("cadquery")

from validator import analyze_result_shape  # noqa: E402


def test_valid_box_passes_gate_and_reports_betti():
    validation, inspection = analyze_result_shape(cq.Workplane("XY").box(10, 10, 10))
    assert validation["is_valid"] is True
    assert validation["brep_valid"] is True
    assert validation["is_watertight"] is True
    assert validation["mesh_manifold"] is True
    assert validation["errors"] == []
    assert inspection["is_valid"] is True
    assert inspection["is_solid"] is True
    assert inspection["solid_count"] == 1
    assert inspection["shell_count"] == 1
    assert inspection["brep_valid"] is True
    assert inspection["mesh_manifold"] is True
    assert inspection["is_watertight"] is True
    assert inspection["topology"]["betti"] == {"b0": 1, "b1": 0, "b2": 0}
    assert validation["volume"] == pytest.approx(1000.0, rel=1e-6)
    assert validation["bounding_box"]["size"] == pytest.approx([10.0, 10.0, 10.0])


def test_closed_shell_without_solid_fails_gate():
    shell = cq.Shell.makeShell(cq.Workplane("XY").box(10, 10, 10).faces().vals())
    validation, inspection = analyze_result_shape(shell)
    assert validation["brep_valid"] is True
    assert validation["is_watertight"] is True
    assert validation["is_valid"] is False
    assert inspection["is_valid"] is False
    assert inspection["solid_count"] == 0
    assert any("No solid bodies" in e for e in validation["errors"])


def test_compound_of_two_boxes_is_valid_and_b0_is_two():
    a = cq.Workplane("XY").box(10, 10, 10).val()
    b = cq.Workplane("XY").center(30, 0).box(10, 10, 10).val()
    validation, inspection = analyze_result_shape(cq.Compound.makeCompound([a, b]))
    assert validation["is_valid"] is True
    assert inspection["solid_count"] == 2
    assert inspection["topology"]["betti"]["b0"] == 2
    assert validation["volume"] == pytest.approx(2000.0, rel=1e-6)


def test_workplane_objects_not_truncated_by_val():
    a = cq.Workplane("XY").box(10, 10, 10).val()
    b = cq.Workplane("XY").center(30, 0).box(10, 10, 10).val()
    wp = cq.Workplane("XY")
    wp.objects = [a, b]
    validation, inspection = analyze_result_shape(wp)
    assert validation["is_valid"] is True
    assert inspection["solid_count"] == 2
    assert validation["volume"] == pytest.approx(2000.0, rel=1e-6)


def test_plate_with_two_holes_betti():
    plate = (
        cq.Workplane("XY")
        .box(40, 30, 5)
        .faces(">Z")
        .workplane()
        .pushPoints([(-10, 0), (10, 0)])
        .hole(5)
    )
    validation, inspection = analyze_result_shape(plate)
    assert validation["is_valid"] is True
    assert inspection["topology"]["betti"] == {"b0": 1, "b1": 2, "b2": 0}


def test_hollow_cavity_betti():
    part = cq.Workplane("XY").box(30, 30, 30).cut(cq.Workplane("XY").box(10, 10, 10))
    validation, inspection = analyze_result_shape(part)
    assert validation["is_valid"] is True
    assert inspection["topology"]["betti"] == {"b0": 1, "b1": 0, "b2": 1}


def test_overlapping_compound_is_advisory_only(monkeypatch):
    import validator

    monkeypatch.setattr(validator, "ADVISORY_SELF_INTERSECTION", True)
    a = cq.Workplane("XY").box(10, 10, 10).val()
    b = cq.Workplane("XY").center(5, 0).box(10, 10, 10).val()
    validation, inspection = analyze_result_shape(cq.Compound.makeCompound([a, b]))
    assert validation["is_valid"] is True  # advisory never gates
    assert any("Self-intersection" in w for w in validation["warnings"])
    assert inspection["is_valid"] is True


def test_result_shape_never_raises_on_weird_input():
    validation, inspection = analyze_result_shape(None)
    assert validation["is_valid"] is False
    assert validation["errors"]
    assert inspection["is_valid"] is False


def test_validator_reports_qa_pass_and_fail():
    plate = (
        cq.Workplane("XY")
        .box(20, 20, 5)
        .faces(">Z")
        .workplane()
        .pushPoints([(-5, 0)])
        .hole(3)
    )
    ok_contract = {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 1, "b1": 1, "b2": 0}}
    bad_contract = {"schema_version": 1, "units": "mm", "expected_topology": {"b0": 1, "b1": 2, "b2": 0}}
    validation_ok, inspection_ok = analyze_result_shape(plate, qa_contract=ok_contract)
    assert validation_ok["is_valid"] is True
    assert inspection_ok["qa"]["passed"] is True
    validation_bad, inspection_bad = analyze_result_shape(plate, qa_contract=bad_contract)
    assert validation_bad["is_valid"] is True  # QA is NOT a validity failure
    assert inspection_bad["qa"]["passed"] is False
    assert "Expected b1=2" in inspection_bad["qa"]["failures"][0]
