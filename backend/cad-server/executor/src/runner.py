"""Sandboxed runner for Docker-based CadQuery execution.

Runs inside an air-gapped container. Reads user code from JOB_DIR/user_code.py,
executes it with restricted globals (no os.system, no open(), no __import__
except cadquery + math), exports STL/STEP/GLB, runs validation + inspection,
and optionally renders SVG snapshots, PNG renders, and 2D dimensional views.

Expects config at JOB_DIR/config.json (parsed BEFORE any user-code
execution so malformed config fails fast).

JOB_DIR is set via environment variable (defaults to /work for bare-metal).
"""

import json
import os
import traceback
from pathlib import Path

WORK = Path(os.environ.get("JOB_DIR", "/work"))
CONFIG_PATH = WORK / "config.json"
USER_CODE_PATH = WORK / "user_code.py"

# ──────────────────────────────────────────────────────────────────────
# 1.  Parse config FIRST — fail fast on malformed JSON
# ──────────────────────────────────────────────────────────────────────

with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
    config = json.load(fh)

RENDER_SNAPSHOTS: bool = config.get("render_snapshots", False)
RENDER_PNG: bool = config.get("render_png", False)
RENDER_DIM_VIEWS: bool = config.get("render_dim_views", False)
QA_CONTRACT = config.get("qa_contract")

# ──────────────────────────────────────────────────────────────────────
# 2.  Restricted execution environment
# ──────────────────────────────────────────────────────────────────────

ALLOWED_MODULES = {"cadquery", "math"}


def _safe_import(name, *args, **kwargs):
    if name not in ALLOWED_MODULES:
        raise ImportError(f"module '{name}' is not permitted in the sandbox")
    return __import__(name, *args, **kwargs)


SAFE_BUILTINS = {
    # ── Essential builtins ──
    "True": True,
    "False": False,
    "None": None,
    "print": print,
    "range": range,
    "len": len,
    "int": int,
    "float": float,
    "str": str,
    "bool": bool,
    "list": list,
    "dict": dict,
    "tuple": tuple,
    "set": set,
    "frozenset": frozenset,
    "bytes": bytes,
    "bytearray": bytearray,
    "complex": complex,
    # ── Math-like builtins ──
    "abs": abs,
    "min": min,
    "max": max,
    "round": round,
    "sum": sum,
    "pow": pow,
    "divmod": divmod,
    "hex": hex,
    "oct": oct,
    "bin": bin,
    # ── Sequence / iteration helpers ──
    "enumerate": enumerate,
    "zip": zip,
    "map": map,
    "filter": filter,
    "sorted": sorted,
    "reversed": reversed,
    "any": any,
    "all": all,
    "iter": iter,
    "next": next,
    "slice": slice,
    # ── Type introspection (read‑only) ──
    "isinstance": isinstance,
    "issubclass": issubclass,
    "type": type,
    "object": object,
    "property": property,
    "staticmethod": staticmethod,
    "classmethod": classmethod,
    "hasattr": hasattr,
    # ── Exceptions ──
    "Exception": Exception,
    "RuntimeError": RuntimeError,
    "ValueError": ValueError,
    "TypeError": TypeError,
    "NameError": NameError,
    "IndexError": IndexError,
    "KeyError": KeyError,
    "AttributeError": AttributeError,
    "ZeroDivisionError": ZeroDivisionError,
    "OverflowError": OverflowError,
    "ImportError": ImportError,
    "StopIteration": StopIteration,
    "ArithmeticError": ArithmeticError,
    "LookupError": LookupError,
    # ── The only import allowed ──
    "__import__": _safe_import,
}

RESTRICTED_GLOBALS: dict = {"__builtins__": SAFE_BUILTINS}

# ──────────────────────────────────────────────────────────────────────
# 3.  Read user code
# ──────────────────────────────────────────────────────────────────────

user_code = USER_CODE_PATH.read_text(encoding="utf-8")

# ──────────────────────────────────────────────────────────────────────
# 4.  Execute user code inside restricted namespace
# ──────────────────────────────────────────────────────────────────────

try:
    exec(user_code, RESTRICTED_GLOBALS)
except Exception:
    traceback.print_exc()
    raise RuntimeError("User code execution failed") from None

if "r" not in RESTRICTED_GLOBALS and "result" not in RESTRICTED_GLOBALS:
    raise RuntimeError("Code did not define variable 'r' or 'result'")

raw_result = RESTRICTED_GLOBALS.get("r") or RESTRICTED_GLOBALS.get("result")

# ──────────────────────────────────────────────────────────────────────
# 5.  Export files  (STL, STEP, GLB) + assembly/kinematics design
# ──────────────────────────────────────────────────────────────────────

import cadquery as cq  # noqa: E402  (import after restricted scope is fine)
from assembly import (  # noqa: E402
    AssemblyError,
    apply_color_overrides,
    bake_glb_animations,
    compute_design,
    single_part_design,
)

STL_PATH = WORK / "output.stl"
STEP_PATH = WORK / "output.step"
GLB_PATH = WORK / "output.glb"
DESIGN_PATH = WORK / "design.json"

is_assembly = isinstance(raw_result, cq.Assembly) or (
    isinstance(raw_result, dict) and isinstance(raw_result.get("assembly"), cq.Assembly)
)

design = None
assembly = None
shape_for_inspection = raw_result

if is_assembly:
    if isinstance(raw_result, cq.Assembly):
        assembly = raw_result
        joints = RESTRICTED_GLOBALS.get("JOINTS")
        states = RESTRICTED_GLOBALS.get("STATES")
        motions = RESTRICTED_GLOBALS.get("MOTIONS")
    else:
        assembly = raw_result["assembly"]
        joints = raw_result.get("joints", raw_result.get("JOINTS", RESTRICTED_GLOBALS.get("JOINTS")))
        states = raw_result.get("states", raw_result.get("STATES", RESTRICTED_GLOBALS.get("STATES")))
        motions = raw_result.get("motions", raw_result.get("MOTIONS", RESTRICTED_GLOBALS.get("MOTIONS")))

    try:
        applied = apply_color_overrides(assembly, config.get("color_overrides"))
        design = compute_design(assembly, joints, states, motions)
        if applied:
            design["appearance"] = applied
            by_name = {p["name"]: p for p in design["parts"]}
            for name, hex_color in applied.items():
                if name in by_name:
                    by_name[name]["color"] = hex_color
    except AssemblyError as ae:
        raise RuntimeError(f"Assembly error: {ae}") from None

    try:
        assembly.export(str(STL_PATH), "STL")
        assembly.export(str(STEP_PATH), "STEP")
        assembly.export(str(GLB_PATH), "GLTF")
    except Exception as exc:
        traceback.print_exc()
        raise RuntimeError(f"Assembly export failed: {exc}") from None

    if design.get("kinematics") and design["kinematics"].get("motions"):
        try:
            bake_glb_animations(str(GLB_PATH), design)
        except Exception as exc:
            print(f"GLB animation bake failed: {exc}")

    shape_for_inspection = assembly.toCompound()
    result_shape = shape_for_inspection
else:
    result_shape = raw_result

    cq.exporters.export(result_shape, str(STL_PATH))
    cq.exporters.export(result_shape, str(STEP_PATH))

    try:
        asm = cq.Assembly()
        asm.add(result_shape, name="model")
        asm.export(str(GLB_PATH), "GLTF")
    except Exception:
        pass

# ──────────────────────────────────────────────────────────────────────
# 6.  Validation + detailed inspection (full-shape, fault-isolated)
# ──────────────────────────────────────────────────────────────────────

from validator import analyze_result_shape  # noqa: E402

try:
    validation, inspection = analyze_result_shape(result_shape, qa_contract=QA_CONTRACT)
except Exception as exc:
    msg = f"Validation failed: {exc}"
    validation = {
        "is_valid": False,
        "brep_valid": False,
        "is_watertight": False,
        "mesh_manifold": False,
        "errors": [msg],
        "warnings": [],
        "volume": 0,
        "surface_area": 0,
        "has_volume": False,
        "bounding_box": {"size": [0, 0, 0], "min": [0, 0, 0], "max": [0, 0, 0]},
    }
    inspection = {
        "is_valid": False,
        "brep_valid": False,
        "is_watertight": False,
        "mesh_manifold": False,
        "solid_count": 0,
        "errors": [msg],
        "warnings": [],
        "all_clear": False,
    }

(WORK / "validation.json").write_text(json.dumps(validation), encoding="utf-8")
(WORK / "inspection.json").write_text(json.dumps(inspection), encoding="utf-8")

if design is None:
    design = single_part_design(result_shape, validation)
design["validation_warnings"] = validation.get("warnings", [])
DESIGN_PATH.write_text(json.dumps(design), encoding="utf-8")

# ──────────────────────────────────────────────────────────────────────
# 8.  Optional: SVG snapshots
# ──────────────────────────────────────────────────────────────────────

if RENDER_SNAPSHOTS:
    from snapshot import render_snapshots  # noqa: E402

    snapshot_dir = WORK / "snapshots"
    snapshot_dir.mkdir(parents=True, exist_ok=True)
    try:
        snap_paths = render_snapshots(result_shape, str(snapshot_dir))
        snaps = {}
        for view, path in snap_paths.items():
            snaps[view] = Path(path).read_text(encoding="utf-8")
        (WORK / "snapshots.json").write_text(json.dumps(snaps), encoding="utf-8")
    except Exception as se:
        (WORK / "snapshots.json").write_text(
            json.dumps({"error": str(se)}), encoding="utf-8"
        )

# ──────────────────────────────────────────────────────────────────────
# 9.  Optional: PNG snapshots (for LLM vision inspection)
# ──────────────────────────────────────────────────────────────────────

if RENDER_PNG:
    from png_snapshot import render_png_snapshots  # noqa: E402

    png_dir = WORK / "png_snapshots"
    png_dir.mkdir(parents=True, exist_ok=True)
    try:
        png_snaps = render_png_snapshots(str(STL_PATH), str(png_dir))
        (WORK / "png_snapshots.json").write_text(
            json.dumps(png_snaps), encoding="utf-8"
        )
    except Exception as pse:
        (WORK / "png_snapshots.json").write_text(
            json.dumps({"error": str(pse)}), encoding="utf-8"
        )

# ──────────────────────────────────────────────────────────────────────
# 10. Optional: 2D dimensional views
# ──────────────────────────────────────────────────────────────────────

if RENDER_DIM_VIEWS:
    from dim_views import render_dim_views  # noqa: E402

    dim_dir = WORK / "dim_views"
    dim_dir.mkdir(parents=True, exist_ok=True)
    try:
        dim_views = render_dim_views(str(STL_PATH), str(dim_dir))
        (WORK / "dim_views.json").write_text(
            json.dumps(dim_views), encoding="utf-8"
        )
    except Exception as dve:
        (WORK / "dim_views.json").write_text(
            json.dumps({"error": str(dve)}), encoding="utf-8"
        )

# ──────────────────────────────────────────────────────────────────────
# Done
# ──────────────────────────────────────────────────────────────────────

print("SUCCESS")
