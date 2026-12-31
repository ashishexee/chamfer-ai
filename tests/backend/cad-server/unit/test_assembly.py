"""Unit tests for the CadQuery assembly / kinematics contract."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import cadquery as cq
import pytest

EXECUTOR_SRC = Path(__file__).resolve().parents[4] / "backend" / "cad-server" / "executor" / "src"
if str(EXECUTOR_SRC) not in sys.path:
    sys.path.insert(0, str(EXECUTOR_SRC))

from assembly import (  # noqa: E402
    AssemblyError,
    apply_color_overrides,
    compute_design,
    joint_values_at,
    link_placements,
    pair_motion,
    posed_link_matrices,
)


def _hinge_assembly():
    asm = cq.Assembly(name="hinge")
    base = cq.Workplane("XY").box(100, 60, 10)
    arm = cq.Workplane("XY").box(120, 20, 10).translate((80, 0, 10))
    asm.add(base, name="base", color=cq.Color("#3366cc"))
    asm.add(arm, name="arm", color=cq.Color(0.85, 0.35, 0.2))
    joints = [
        {
            "name": "elbow",
            "type": "revolute",
            "parent": "base",
            "child": "arm",
            "origin": [40, 0, 10],
            "axis": [0, 0, 1],
            "range": [-10, 120],
            "value": 30,
        }
    ]
    states = {"closed": {"elbow": 0}, "open": {"elbow": 90}}
    motions = {
        "open_close": {
            "duration": 3.0,
            "ease": "cubic",
            "keys": [
                {"t": 0.0, "state": "closed"},
                {"t": 1.5, "state": "open"},
                {"t": 3.0, "state": "closed"},
            ],
        }
    }
    return asm, joints, states, motions


class TestDesign:
    def test_revolute_hinge_kinematics(self):
        asm, joints, states, motions = _hinge_assembly()
        design = compute_design(asm, joints, states, motions)

        assert design["schema"] == 1
        assert [p["name"] for p in design["parts"]] == ["base", "arm"]
        base = design["parts"][0]
        assert base["color"].lower() == "#3366cc"
        assert base["volume"] == pytest.approx(100 * 60 * 10, rel=1e-3)
        assert base["bbox"]["size"] == pytest.approx([100, 60, 10], rel=1e-3)
        assert base["solids"] == 1 and base["valid"] is True

        kin = design["kinematics"]
        assert kin["ground"] == 0
        assert [link["name"] for link in kin["links"]] == ["base", "arm"]
        assert kin["links"][0]["instances"] == ["base"]
        assert kin["links"][1]["instances"] == ["arm"]
        assert len(kin["pairs"]) == 1
        pair = kin["pairs"][0]
        assert pair["label"] == "elbow"
        assert pair["type"] == "revolute"
        assert pair["links"] == [0, 1]
        assert pair["limits"] == [[-10, 120]]
        assert pair["units"] == ["deg"]
        assert len(pair["frames"][0]) == 16 and len(pair["frames"][1]) == 16
        assert kin["asBuilt"] == {"elbow": [30.0]}
        assert kin["configurations"] == {
            "closed": {"elbow": [0.0]},
            "open": {"elbow": [90.0]},
        }
        motion = kin["motions"]["open_close"]
        assert motion["duration"] == 3.0 and motion["ease"] == "cubic"
        assert motion["keys"][0] == {"t": 0.0, "configuration": "closed"}
        assert kin["warnings"] == []

    def test_prismatic_and_states(self):
        asm = cq.Assembly(name="slider")
        rail = cq.Workplane("XY").box(60, 10, 10)
        jaw = cq.Workplane("XY").box(10, 10, 10).translate((20, 0, 0))
        asm.add(rail, name="rail", color=cq.Color("#888888"))
        asm.add(jaw, name="jaw", color=cq.Color("#aa3333"))
        joints = [
            {
                "name": "slide",
                "type": "prismatic",
                "parent": "rail",
                "child": "jaw",
                "origin": [0, 0, 0],
                "axis": [1, 0, 0],
                "range": [0, 20],
                "value": 10,
            }
        ]
        design = compute_design(asm, joints, {"in": {"slide": 0}, "out": {"slide": 20}}, None)
        pair = design["kinematics"]["pairs"][0]
        assert pair["type"] == "prismatic"
        assert pair["units"] == ["mm"]
        assert design["kinematics"]["asBuilt"]["slide"] == [10.0]

    def test_static_assembly_has_parts_without_kinematics(self):
        asm = cq.Assembly(name="static")
        asm.add(cq.Workplane("XY").box(10, 10, 10), name="a")
        asm.add(cq.Workplane("XY").box(5, 5, 5).translate((20, 0, 0)), name="b")
        design = compute_design(asm, None, None, None)
        assert len(design["parts"]) == 2
        assert [p["name"] for p in design["parts"]] == ["a", "b"]
        assert design["parts"][0]["color"] == "#a8a8a8"
        assert design["kinematics"] is None

    def test_missing_child_is_rejected(self):
        asm, joints, _, _ = _hinge_assembly()
        joints[0]["child"] = "nope"
        with pytest.raises(AssemblyError, match="child"):
            compute_design(asm, joints)

    def test_value_out_of_range_is_rejected(self):
        asm, joints, _, _ = _hinge_assembly()
        joints[0]["value"] = 150
        with pytest.raises(AssemblyError, match="range"):
            compute_design(asm, joints)

    def test_cycle_is_rejected(self):
        asm = cq.Assembly(name="loop")
        a = cq.Workplane("XY").box(10, 10, 10)
        b = cq.Workplane("XY").box(10, 10, 10).translate((10, 0, 0))
        asm.add(a, name="a")
        asm.add(b, name="b")
        joints = [
            {"name": "j1", "type": "revolute", "parent": "a", "child": "b",
             "origin": [0, 0, 0], "axis": [0, 0, 1], "range": [-90, 90], "value": 0},
            {"name": "j2", "type": "revolute", "parent": "b", "child": "a",
             "origin": [0, 0, 0], "axis": [0, 0, 1], "range": [-90, 90], "value": 0},
        ]
        with pytest.raises(AssemblyError, match="cycle|loop"):
            compute_design(asm, joints)

    def test_nested_assembly_rejected_in_v1(self):
        asm = cq.Assembly(name="root")
        sub = cq.Assembly(name="sub")
        sub.add(cq.Workplane("XY").box(5, 5, 5), name="pin")
        asm.add(sub, name="subasm")
        with pytest.raises(AssemblyError, match="nested"):
            compute_design(asm)

    def test_unknown_state_joint_rejected(self):
        asm, joints, _, _ = _hinge_assembly()
        with pytest.raises(AssemblyError, match="state"):
            compute_design(asm, joints, {"bad": {"nope": 10}})

    def test_motion_bad_time_rejected(self):
        asm, joints, states, _ = _hinge_assembly()
        bad = {"m": {"duration": 2.0, "ease": "linear", "keys": [
            {"t": 1.0, "state": "closed"}, {"t": 0.5, "state": "open"},
        ]}}
        with pytest.raises(AssemblyError, match="motion|time"):
            compute_design(asm, joints, states, bad)

    def test_pair_motion_math(self):
        import numpy as np

        rev = pair_motion("revolute", [90.0])
        assert rev.shape == (4, 4)
        assert rev[0, 0] == pytest.approx(0.0, abs=1e-9)
        assert rev[1, 0] == pytest.approx(1.0, abs=1e-9)
        prism = pair_motion("prismatic", [5.0])
        assert prism[2, 3] == pytest.approx(5.0)
        cyl = pair_motion("cylindrical", [90.0, 5.0])
        assert cyl[2, 3] == pytest.approx(5.0)
        assert cyl[1, 0] == pytest.approx(1.0, abs=1e-9)

    def test_forward_kinematics_rotates_child_about_hinge_axis(self):
        import numpy as np

        asm, joints, _, _ = _hinge_assembly()
        design = compute_design(asm, joints)
        kin = design["kinematics"]
        built = link_placements(kin, {k: list(v) for k, v in kin["asBuilt"].items()})
        # at as-built 30 deg the arm's link placement equals its built world matrix (identity node)
        assert np.allclose(built[1], np.eye(4), atol=1e-6)
        # 60 degrees further about (40, 0, 10) Z axis: a point on the arm at (80, 0, 10) rotates
        values = {"elbow": [90.0]}
        deltas = posed_link_matrices(kin, values)
        p = deltas[1] @ np.array([80.0, 0.0, 10.0, 1.0])
        # rotating (40,0) by +60 deg CCW about (40,0): (40 + 40cos60, 40sin60)
        assert p[0] == pytest.approx(40 + 40 * 0.5, abs=1e-6)
        assert p[1] == pytest.approx(40 * np.sqrt(3) / 2, abs=1e-6)
        assert p[2] == pytest.approx(10.0, abs=1e-6)

    def test_motion_interpolation_values(self):
        _, _, _, _ = _hinge_assembly()
        asm, joints, states, motions = _hinge_assembly()
        kin = compute_design(asm, joints, states, motions)["kinematics"]
        start = joint_values_at(kin, "open_close", 0.0)
        mid = joint_values_at(kin, "open_close", 0.75)  # 50% of segment 0..1.5 (cubic: u=0.5 -> 0.5)
        end = joint_values_at(kin, "open_close", 1.5)
        assert start["elbow"] == [0.0]
        assert mid["elbow"] == pytest.approx([45.0])
        assert end["elbow"] == [90.0]


class TestColors:
    def test_apply_color_overrides(self):
        asm, joints, _, _ = _hinge_assembly()
        applied = apply_color_overrides(asm, {"arm": "#00ff00"})
        assert applied == {"arm": "#00ff00"}
        design = compute_design(asm, joints)
        colors = {p["name"]: p["color"] for p in design["parts"]}
        assert colors["arm"].lower() == "#00ff00"
        assert colors["base"].lower() == "#3366cc"

    def test_bad_color_rejected(self):
        asm, _, _, _ = _hinge_assembly()
        with pytest.raises(AssemblyError, match="color"):
            apply_color_overrides(asm, {"arm": "not-a-color"})


class TestRunner:
    def test_single_part_runner_still_emits_design(self, tmp_path):
        job = tmp_path / "job"
        job.mkdir()
        (job / "user_code.py").write_text(
            'import cadquery as cq\nw = 10.0\nresult = cq.Workplane("XY").box(w, 20, 30)\n',
            encoding="utf-8",
        )
        (job / "config.json").write_text(json.dumps({}), encoding="utf-8")
        proc = subprocess.run(
            [sys.executable, str(EXECUTOR_SRC / "runner.py")],
            env={**__import__("os").environ, "JOB_DIR": str(job), "XDG_CACHE_HOME": str(tmp_path / "cache")},
            capture_output=True, text=True, timeout=120,
        )
        assert proc.returncode == 0, proc.stderr[-2000:]
        design = json.loads((job / "design.json").read_text(encoding="utf-8"))
        assert design["kinematics"] is None
        assert design["parts"][0]["name"] == "model"
        assert design["parts"][0]["volume"] == pytest.approx(6000.0, rel=1e-3)

    def test_assembly_runner_end_to_end(self, tmp_path):
        code = '''
import cadquery as cq

base = cq.Workplane("XY").box(100, 60, 10)
arm = cq.Workplane("XY").box(120, 20, 10).translate((80, 0, 10))

result = cq.Assembly(name="hinge")
result.add(base, name="base", color=cq.Color("#3366cc"))
result.add(arm, name="arm", color=cq.Color("#d95a33"))

JOINTS = [
    {"name": "elbow", "type": "revolute", "parent": "base", "child": "arm",
     "origin": [40, 0, 10], "axis": [0, 0, 1], "range": [-10, 120], "value": 30}
]
STATES = {"open": {"elbow": 90}}
'''
        job = tmp_path / "job"
        job.mkdir()
        (job / "user_code.py").write_text(code, encoding="utf-8")
        (job / "config.json").write_text(json.dumps({
            "render_snapshots": True,
            "render_png": False,
            "render_dim_views": False,
        }), encoding="utf-8")

        proc = subprocess.run(
            [sys.executable, str(EXECUTOR_SRC / "runner.py")],
            env={**__import__("os").environ, "JOB_DIR": str(job), "XDG_CACHE_HOME": str(tmp_path / "cache")},
            capture_output=True, text=True, timeout=120,
        )
        assert proc.returncode == 0, proc.stderr[-2000:]
        assert "SUCCESS" in proc.stdout

        design = json.loads((job / "design.json").read_text(encoding="utf-8"))
        assert [p["name"] for p in design["parts"]] == ["base", "arm"]
        assert design["kinematics"]["pairs"][0]["label"] == "elbow"
        assert design["kinematics"]["configurations"] == {"open": {"elbow": [90.0]}}
        assert design["appearance"] == {}
        assert (job / "output.glb").exists() and (job / "output.step").exists() and (job / "output.stl").exists()

        # GLB keeps both named part nodes
        raw = (job / "output.glb").read_bytes()
        clen = int.from_bytes(raw[12:16], "little")
        gltf = json.loads(raw[20:20 + clen])
        names = {n.get("name") for n in gltf.get("nodes", [])}
        assert {"base", "arm"} <= names

        step_text = (job / "output.step").read_text(encoding="utf-8", errors="ignore")
        assert "base" in step_text and "arm" in step_text

        validation = json.loads((job / "validation.json").read_text(encoding="utf-8"))
        assert validation["volume"] > 0
        inspection = json.loads((job / "inspection.json").read_text(encoding="utf-8"))
        assert inspection["is_valid"] is True

    def test_motion_glb_animation_baked_and_color_overrides(self, tmp_path):
        code = '''
import cadquery as cq

base = cq.Workplane("XY").box(40, 40, 5)
arm = cq.Workplane("XY").box(30, 5, 5).translate((25, 0, 2.5))

result = cq.Assembly(name="hinge")
result.add(base, name="base", color=cq.Color("#3366cc"))
result.add(arm, name="arm", color=cq.Color("#d95a33"))

JOINTS = [
    {"name": "pivot", "type": "revolute", "parent": "base", "child": "arm",
     "origin": [10, 0, 2.5], "axis": [0, 0, 1], "range": [-10, 90], "value": 0}
]
STATES = {"open": {"pivot": 90}}
MOTIONS = {"swing": {"duration": 1.0, "ease": "linear", "keys": [
    {"t": 0.0, "state": "closed_base"}, {"t": 1.0, "state": "open"}
]}}
'''
        # 'closed_base' is invalid on purpose in the first run; verify repair error path
        job = tmp_path / "job1"
        job.mkdir()
        (job / "user_code.py").write_text(code, encoding="utf-8")
        (job / "config.json").write_text(json.dumps({}), encoding="utf-8")
        proc = subprocess.run(
            [sys.executable, str(EXECUTOR_SRC / "runner.py")],
            env={**__import__("os").environ, "JOB_DIR": str(job), "XDG_CACHE_HOME": str(tmp_path / "cache")},
            capture_output=True, text=True, timeout=120,
        )
        assert proc.returncode != 0
        assert "unknown state" in proc.stderr

        # fix the state key and add an as-built state named closed
        code = code.replace('STATES = {"open": {"pivot": 90}}',
                            'STATES = {"closed": {"pivot": 0}, "open": {"pivot": 90}}')
        code = code.replace('"closed_base"', '"closed"')
        job2 = tmp_path / "job2"
        job2.mkdir()
        (job2 / "user_code.py").write_text(code, encoding="utf-8")
        (job2 / "config.json").write_text(
            json.dumps({"color_overrides": {"arm": "#00ff00"}}), encoding="utf-8"
        )
        proc2 = subprocess.run(
            [sys.executable, str(EXECUTOR_SRC / "runner.py")],
            env={**__import__("os").environ, "JOB_DIR": str(job2), "XDG_CACHE_HOME": str(tmp_path / "cache")},
            capture_output=True, text=True, timeout=120,
        )
        assert proc2.returncode == 0, proc2.stderr[-2000:]

        design = json.loads((job2 / "design.json").read_text(encoding="utf-8"))
        colors = {p["name"]: p["color"] for p in design["parts"]}
        assert colors["arm"].lower() == "#00ff00"
        assert design["appearance"] == {"arm": "#00ff00"}

        raw = (job2 / "output.glb").read_bytes()
        clen = int.from_bytes(raw[12:16], "little")
        gltf = json.loads(raw[20:20 + clen])
        assert "animations" in gltf and gltf["animations"], "GLB should contain baked clip"
        anim = gltf["animations"][0]
        assert anim["name"] == "swing"
        assert len(anim["channels"]) >= 1
        node_names = {i: n.get("name") for i, n in enumerate(gltf["nodes"])}
        targets = {node_names[ch["target"]["node"]] for ch in anim["channels"]}
        assert "arm" in targets
        # input accessor must declare min/max
        sampler = anim["samplers"][0]
        acc = gltf["accessors"][sampler["input"]]
        assert "min" in acc and "max" in acc
        # animated node uses TRS, not matrix
        arm_node = next(n for n in gltf["nodes"] if n.get("name") == "arm")
        assert "matrix" not in arm_node
        assert "rotation" in arm_node and "translation" in arm_node
