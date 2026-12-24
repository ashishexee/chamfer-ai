# CAD Validation Hardening (Level 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Chamfer's first-subshape / BRepCheck-only inspection with a CADGenBench-derived full-shape validity gate (well-formed B-rep + closed shells + clean closed orientable manifold tessellation + real positive-volume solid), expose Betti topology facts, feed a compact auto-validation block and iso render into repair, and never let a later broken attempt erase a better valid candidate.

**Architecture:** Adapt the OCP/numpy core of CADGenBench's `validity.py`, `mesh.py`, `measurements.py`, and Betti code into executor modules without build123d/trimesh/manifold3d. A single `validator.py` builds the full-shape compound, runs the gate on all solids, computes solids-only measurements and Betti facts, and returns backward-compatible `validation` + enriched `inspection` JSON. The AI server builds a compact auto-validation feedback block from that JSON and passes iso renders to vision-capable repair turns. A small TypeScript helper ranks valid candidates so generation can keep the best one.

**Tech Stack:** Python 3.12, CadQuery/OCP, numpy, scipy, FastAPI, Express/TypeScript, Vitest, pytest, React.

**Spec:** `frontend/docs/superpowers/specs/2026-12-24-cad-validation-qa-design.md`

## Global Constraints

- Hard gate is exactly: full-shape `BRepCheck_Analyzer.IsValid()` AND every shell closed (`BRepCheck_Shell.Closed() == BRepCheck_NoError`) AND solids-only mesh is a closed orientable manifold (edges in 2 triangles, opposite winding, no pinched vertices) AND `solid_count >= 1` AND finite `volume > 0`.
- Advisory checks (self-interference, sliver/tolerance, stray shells) NEVER set `validation.is_valid = false`; they only populate `warnings`.
- No `build123d`, `trimesh`, `manifold3d`, or `open3d` in the executor. Add `scipy>=1.11` to executor requirements; retain CADGenBench Apache-2.0 copyright/license headers in adapted modules and note modifications.
- Existing `validation` keys (`volume`, `surface_area`, `is_valid`, `has_volume`, `bounding_box`, `warnings`) and existing `inspection` keys stay backward-compatible; new fields are additive.
- Units are millimetres. No ground-truth/reference STEP is introduced in this plan.
- Validation must be fault-isolated: a validation exception becomes an invalid result with an error message; it must never make a successful export look like a generic user-code execution failure.
- Keep the 30 s executor wall clock and 1 GB memory limit; add a deterministic triangle ceiling (`CHAMFER_MAX_TRIANGLES`, default `1_000_000`) and never compute Betti on a mesh that failed the gate or exceeded the ceiling.
- Repo working tree currently has unrelated uncommitted doc moves and logging changes. Stage only the files named in each task (`git add -- <paths>`).
- Do not change auth, storage, provider selection, or existing public API routes.

## Review Focus

1. **Closed shell with no solid** — must fail the hard gate (`solid_count == 0`), even though CADGenBench's shell-closure check alone would pass it.
2. **Multi-solid/compound Workplane result** — every solid must be validated, counts must include all subshapes, volume/bbox/Betti must use solids only, and `b0` must count disconnected bodies.
3. **Non-manifold/pinched tessellation** — an edge shared by >2 triangles, open edge, same-winding shared edge, or pinched vertex must fail the mesh gate with a readable error and not crash the runner.
4. **Repair regression / last attempt** — if attempt 2 regresses from valid to invalid, the earlier valid candidate is delivered; unresolved validation on the last attempt must surface a warning, never silent clean success.
5. **No-vision provider or failed PNG render** — repair still works with text-only feedback; no image content block is attached; no `visionVerified: true` is invented.
6. **Malformed/missing validation output** — `/execute` parsing must tolerate missing/malformed `validation.json` / `inspection.json` as before and never crash the AI server.
7. **Wrong/duplicate `is_valid` signal** — `validation.is_valid` and `inspection.is_valid` must agree and both be false when any hard-gate check fails; UI must not claim "valid watertight solid" from empty warnings alone.
8. **Betti edge cases** — assert `chi` is even and `b1 >= 0`; if containment/Betti computation cannot be trusted, report a validation warning and omit/avoid bogus counts rather than emitting negative Betti.

---

### Task 1: Port CADGenBench mesh + topology core into the executor

**Files:**
- Create: `backend/cad-server/executor/src/cadgenbench_mesh.py`
- Modify: `backend/cad-server/executor/requirements.txt`
- Modify: `tests/conftest.py` (add `backend/cad-server/executor/src` to `sys.path`)
- Test: `tests/backend/cad-server/unit/test_mesh_topology.py`

**Interfaces:**
- `class MeshSanityError(RuntimeError)`
- `@dataclass(frozen=True) class Mesh`: `vertices: np.ndarray`, `triangles: np.ndarray`, `linear_deflection_mm: float`, `flaps_cancelled: int = 0`
- `def deflection_for_bbox(bbox_diagonal_mm: float) -> float` — `clamp(0.001 * diagonal, 0.005, 0.5)`
- `def tessellate_shape(wrapped, linear_deflection_mm: float, angular_deflection_rad: float = 0.5, parallel: bool | None = None) -> Mesh`
- `def validate_mesh(mesh: Mesh) -> None` — raises `MeshSanityError` with readable reason
- `def robust_tessellate_shape(wrapped, linear_deflection_mm: float, *, angular_deflection_rad: float = 0.5, parallel: bool | None = None, ladder: tuple[int, ...] = (1, 4, 16, 32)) -> Mesh`
- `def compute_betti_from_mesh(mesh: Mesh) -> dict[str, int]` — returns keys `b0, b1, b2, euler_characteristic, n_components, n_triangles, n_vertices`

**Source to adapt:** `huggingface/cadgenbench` Apache-2.0 files `src/cadgenbench/common/mesh.py` and the Betti core of `src/cadgenbench/eval/topo_match.py` (confirmed locally at `C:\Users\ASUS\AppData\Local\Temp\opencode\cadgenbench-read`). Copy/adapt, do not add build123d/trimesh/profiling.

- [ ] **Step 1: Write failing tests in `tests/backend/cad-server/unit/test_mesh_topology.py`**

Use `pytest.importorskip("cadquery")` so the CI unit job (no CadQuery) skips cleanly. Test cases:

```python
def test_box_mesh_and_betti():
    box = cq.Workplane("XY").box(20, 20, 20)
    mesh = robust_tessellate_shape(box.val().wrapped, deflection_for_bbox(34.64))
    validate_mesh(mesh)
    betti = compute_betti_from_mesh(mesh)
    assert betti["b0"] == 1
    assert betti["b1"] == 0
    assert betti["b2"] == 0
    assert betti["euler_characteristic"] == 2
    assert betti["n_components"] == 1
    assert betti["n_triangles"] > 0
    assert betti["n_vertices"] > 0

def test_plate_with_two_through_holes_betti_1_2_0():
    plate = (
        cq.Workplane("XY").box(40, 30, 5)
        .faces(">Z").workplane()
        .pushPoints([(-10, 0), (10, 0)])
        .hole(5)
    )
    # expect b0 == 1, b1 == 2, b2 == 0

def test_enclosed_cavity_betti_1_0_1():
    part = cq.Workplane("XY").box(30, 30, 30).cut(cq.Workplane("XY").box(10, 10, 10))
    # expect b0 == 1, b1 == 0, b2 == 1 (inner box must be fully enclosed)

def test_two_disconnected_solids_betti_2_0_0():
    a = cq.Workplane("XY").box(10, 10, 10).val()
    b = cq.Workplane("XY").center(30, 0).box(10, 10, 10).val()
    comp = cq.Compound.makeCompound([a, b])
    # expect b0 == 2, b1 == 0, b2 == 0

def test_validate_mesh_rejects_open_nonmanifold_inconsistent_and_pinched():
    # Hand-built small meshes:
    # - 2 triangles sharing one edge => MeshSanityError "mesh not closed"
    # - 3 triangles sharing one edge => MeshSanityError "mesh non-manifold"
    # - tetrahedron with one face winding reversed => MeshSanityError "orientation inconsistent"
    # - two tetrahedra sharing one vertex => MeshSanityError "non-manifold vertex"
```

Also assert adaptive retry: call `robust_tessellate_shape` with ladder `(1, 4)` and confirm returned `linear_deflection_mm` is either requested or finer; no need to force a failure.

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/backend/cad-server/unit/test_mesh_topology.py -v`
Expected: FAIL / collection error because `cadgenbench_mesh` does not exist (or SKIP if CadQuery is absent in the current env; run once in a CadQuery+pytest env to see the real failure).

- [ ] **Step 3: Implement `cadgenbench_mesh.py`**

Rules for the port:
- Keep Apache-2.0 header + `# Adapted from huggingface/cadgenbench ...` modification note.
- Keep CADGenBench's topology-based stitching algorithm in `tessellate_shape` (do not use coordinate welding); preserve `DEFLECTION_LADDER = (1, 4, 16, 32)` and opposite-winding flap cancellation; expose `Mesh.flaps_cancelled`.
- Rewrite `validate_mesh` checks with numpy only:
  - empty mesh error first;
  - build undirected edge keys for each triangle's 3 edges using `np.minimum/maximum`, normalize direction, `np.unique(..., axis=0, return_counts=True)`; `max_count > 2` → non-manifold error; any `count == 1` → not closed error;
  - winding check: directed edge keys `(a,b)` for all triangle edges; every directed edge must appear exactly once and its reverse must also exist; otherwise orientation-inconsistent error;
  - port `_nonmanifold_vertices` using `scipy.sparse.coo_matrix` + `connected_components` (add `scipy>=1.11` to `requirements.txt`).
- Port `compute_betti_from_mesh` and helpers `_euler_characteristic`, `_triangle_components`, `_classify_components_by_containment`, `_component_aabb`, `_interior_point`, `_point_in_mesh`; add guard: if `chi % 2 != 0` or computed `b1 < 0`, raise `MeshSanityError("invalid mesh topology: ...")`.
- Do not port `tessellate_step`, `StepArtifacts`, `topo_match_score`, GT logic, profiling, or subprocess pools.
- `parallel` default: `None` → use `os.environ.get("CHAMFER_OCC_PARALLEL_MESH", "1") != "0"`.

- [ ] **Step 4: Add `_CAD_EXEC_SRC` to `tests/conftest.py`**

```python
_CAD_EXEC_SRC = Path(__file__).resolve().parent.parent / "backend" / "cad-server" / "executor" / "src"
if str(_CAD_EXEC_SRC) not in sys.path:
    sys.path.insert(0, str(_CAD_EXEC_SRC))
```

- [ ] **Step 5: Run tests to verify they pass**

Run in a CadQuery+pytest environment (e.g. create a temp venv with `cadquery`, `numpy`, `scipy`, `pytest`, or install pytest into `backend/cad-server/.venv`):
`pytest tests/backend/cad-server/unit/test_mesh_topology.py -v`
Expected: PASS (or SKIP in the no-CadQuery CI job). Investigate any Betti mismatch before continuing.

- [ ] **Step 6: Commit**

```bash
git add -- backend/cad-server/executor/src/cadgenbench_mesh.py backend/cad-server/executor/requirements.txt tests/conftest.py tests/backend/cad-server/unit/test_mesh_topology.py
git commit -m "feat(cad): port CADGenBench mesh and Betti topology core"
```

---

### Task 2: Implement the full-shape validator

**Files:**
- Create: `backend/cad-server/executor/src/validator.py`
- Test: `tests/backend/cad-server/unit/test_validator.py`

**Interfaces:**
- `def analyze_result_shape(shape) -> tuple[dict, dict]` — returns `(validation, inspection)`
- Uses `cadgenbench_mesh.deflection_for_bbox`, `robust_tessellate_shape`, `compute_betti_from_mesh`, `MeshSanityError`.
- Constants: `MIN_FACE_AREA_MM2 = 0.001`, `MAX_BREP_TOLERANCE_MM = 0.1`, `MAX_TRIANGLES = int(os.environ.get("CHAMFER_MAX_TRIANGLES", "1_000_000"))`, `ADVISORY_SELF_INTERSECTION = os.environ.get("CHAMFER_ADVISORY_SELF_INTERSECTION", "0") != "0"` (default off; warning-only when enabled).

Returned dicts (exact keys):

```python
validation = {
    "is_valid": bool,
    "brep_valid": bool,
    "is_watertight": bool,
    "mesh_manifold": bool,
    "errors": list[str],
    "warnings": list[str],
    "volume": float,
    "surface_area": float,
    "has_volume": bool,
    "bounding_box": {"size": [x, y, z], "min": [...], "max": [...]},
}
inspection = {
    "shape_type": str,            # "Solid", "Compound", ... from full wrapped shape
    "solid_count": int,
    "shell_count": int,
    "face_count": int,
    "edge_count": int,
    "vertex_count": int,
    "volume": float,
    "surface_area": float,
    "has_volume": bool,
    "is_valid": bool,
    "is_solid": bool,             # solid_count == 1 and single solid shape
    "is_closed": bool,            # same as is_watertight
    "is_watertight": bool,
    "bounding_box": {"size": [...], "min": [...], "max": [...], "center": [...]},
    "center_of_mass": [x, y, z] | None,
    "topology": {
        "betti": {"b0": int, "b1": int, "b2": int},
        "euler_characteristic": int,
        "triangles": int,
        "vertices": int,
        "flaps_cancelled": int,
    } | None,
    "diagnostics": {
        "min_face_area_mm2": float | None,
        "max_brep_tolerance_mm": float | None,
        "sliver_flags": list[str],
        "self_intersection_advisory": list[str],   # warnings only, [] when clean/disabled
        "stray_shell_count": int,
    },
    "warnings": list[str],
    "errors": list[str],
    "all_clear": bool,            # no errors and no warnings
}
```

**Hard-gate rules:**
- Build full wrapped shape from CadQuery Workplane (`shape.vals()`, all objects) or Shape (`shape.wrapped`); if multiple objects, wrap in a `TopoDS_Compound` using `TopoDS_Builder.MakeCompound` + `Add(comp, shape.wrapped)` (same pattern as `cq.Compound.makeCompound`; never call `Workplane.combine()`, which fuses geometry).
- `brep_valid = BRepCheck_Analyzer(full).IsValid()`; collect errors by walking faces/edges/vertices once via `TopExp.MapShapes_s` + `TopTools_IndexedMapOfShape` and `analyzer.Result(sub).Status()` (port `_collect_errors` from CADGenBench; wrap status iteration in try/except so OCP 8's broken `.Status()` degrades to a generic B-rep error string instead of crashing).
- `is_watertight`: at least one shell and every shell passes `BRepCheck_Shell(shell).Closed() == BRepCheck_NoError`; if `brep_valid` and not watertight append `"BREP not watertight: at least one shell has open / naked edges"`.
- Build solids-only compound from all `TopAbs_SOLID` subshapes. If `solid_count == 0`: append `"No solid bodies found (closed shells/surfaces are not a valid part)"`, `mesh_manifold=False`; do not mesh.
- `stray_shell_count = shell_count - shells_inside_solids`; if `>0` append warning `"N non-solid shell(s) are ignored for volume and topology"` (not an error).
- Compute solids-only volume, surface area (solids), bbox, COM, and full-shape counts (solids/shells/faces/edges/vertices) with OCP APIs; ensure values are finite (`math.isfinite`).
- `has_volume = solid_count >= 1 and volume > 0 and finite`; if not, append error `"Model has zero or non-finite volume"`.
- Mesh gate only when `brep_valid and is_watertight and solid_count >= 1`: use `deflection_for_bbox(bbox_diagonal)` → `robust_tessellate_shape(solids_wrapped, deflection)`; catch `MeshSanityError` → `mesh_manifold=False`, append error; if `mesh.n_triangles > MAX_TRIANGLES` → `mesh_manifold=False`, append error; else Betti via `compute_betti_from_mesh(mesh)`; catch any Betti/mesh exception → error and no topology.
- Sliver/tolerance advisories (warnings only): for each face (unique map) compute area via `BRepGProp.SurfaceProperties_s(face, GProp_GProps())`; min area < `0.001` → warning; max tolerance from `max(BRep_Tool.MaxTolerance_s(full, TopAbs_VERTEX), BRep_Tool.MaxTolerance_s(full, TopAbs_EDGE), BRep_Tool.MaxTolerance_s(full, TopAbs_FACE))` > `0.1` → warning. Guard exceptions and omit if APIs fail.
- Self-intersection advisory (warnings only): when `ADVISORY_SELF_INTERSECTION` (default false) and basic checks ran, call `BRepAlgoAPI_Check(full)` (construction/Perform is automatic; `IsValid()`); if `not IsValid()`, append one warning `"Self-intersection/boolean-validity advisory flagged the shape (not a hard failure)"`; catch any exception and ignore/append warning only. Never change `is_valid`. Because this check can be slow or false-positive, keep it env-gated and outside the gate.
- `is_valid = brep_valid and is_watertight and mesh_manifold and solid_count >= 1 and has_volume`.
- `inspection.is_valid = validation["is_valid"]`; copy `errors`/`warnings`; `inspection.all_clear = not errors and not warnings`.
- `volume`, `surface_area`, `bounding_box`, `center_of_mass`: compute on solids-only compound; for single box, values match existing inspector (volume 1000, bbox 10×10×10).
- `shape_type`: use full wrapped shape `TopAbs` type name; for single CadQuery solid preserve `"Solid"` so existing tests pass.

- [ ] **Step 1: Write failing tests in `tests/backend/cad-server/unit/test_validator.py`**

Use `pytest.importorskip("cadquery")`. Tests:

```python
def test_valid_box_passes_gate_and_reports_betti():
    validation, inspection = analyze_result_shape(cq.Workplane("XY").box(10, 10, 10))
    assert validation["is_valid"] is True
    assert inspection["is_valid"] is True
    assert inspection["is_solid"] is True
    assert inspection["solid_count"] == 1
    assert inspection["is_watertight"] is True
    assert inspection["topology"]["betti"] == {"b0": 1, "b1": 0, "b2": 0}
    assert validation["volume"] == pytest.approx(1000.0, rel=1e-6)

def test_closed_shell_without_solid_fails_gate():
    shell = cq.Shell.makeShell(cq.Workplane("XY").box(10, 10, 10).faces().vals())
    validation, inspection = analyze_result_shape(shell)
    assert validation["brep_valid"] is True
    assert validation["is_watertight"] is True
    assert validation["is_valid"] is False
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
    wp = cq.Workplane("XY").box(10, 10, 10).add(cq.Workplane("XY").center(30, 0).box(10, 10, 10))
    validation, inspection = analyze_result_shape(wp)
    assert inspection["solid_count"] == 2

def test_plate_with_two_holes_betti():
    # plate 40x30x5 with two through holes => b0=1, b1=2, b2=0

def test_hollow_cavity_betti():
    # box 30^3 cut by centered box 10^3 => b0=1, b1=0, b2=1

def test_overlapping_compound_is_advisory_only(monkeypatch):
    import validator
    monkeypatch.setattr(validator, "ADVISORY_SELF_INTERSECTION", True)
    a = cq.Workplane("XY").box(10, 10, 10).val()
    b = cq.Workplane("XY").center(5, 0).box(10, 10, 10).val()
    validation, inspection = analyze_result_shape(cq.Compound.makeCompound([a, b]))
    assert validation["is_valid"] is True          # advisory never gates
    assert any("Self-intersection" in w for w in validation["warnings"])

def test_result_shape_never_raises_on_weird_input():
    validation, inspection = analyze_result_shape(None)
    assert validation["is_valid"] is False
    assert validation["errors"]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/backend/cad-server/unit/test_validator.py -v`
Expected: FAIL because `validator` does not exist (or SKIP without CadQuery).

- [ ] **Step 3: Implement `validator.py`** per the exact rules above. Import CadQuery only inside the module (`import cadquery as cq`, OCP modules). Keep helper functions private (`_wrap_compound`, `_solids_only`, `_collect_brep_errors`, `_is_watertight`, `_counts`, `_measures`, `_sliver_diagnostics`, `_advisory_self_intersection`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/backend/cad-server/unit/test_validator.py -v`
Expected: PASS. If `test_workplane_objects_not_truncated_by_val` fails because Workplane `.add()` fuses inputs, construct the Workplane with `.newObject([shape1, shape2])` or set `.objects = [shape1, shape2]` so two separate objects exist; adjust the fixture, not the validator.

- [ ] **Step 5: Commit**

```bash
git add -- backend/cad-server/executor/src/validator.py tests/backend/cad-server/unit/test_validator.py
git commit -m "feat(cad): add full-shape validity, watertight and manifold validator"
```

---

### Task 3: Wire the validator into the runner and keep `inspector.py` compatible

**Files:**
- Modify: `backend/cad-server/executor/src/runner.py`
- Modify: `backend/cad-server/executor/src/inspector.py`
- Modify: `backend/cad-server/executor/Dockerfile`
- Test: `tests/backend/cad-server/integration/test_cad_server.py` (assertions only; live stack)

**Interfaces:**
- Runner calls `analyze_result_shape(result_shape)` once after exports; writes `validation.json` and `inspection.json`.
- `inspector.inspect_geometry(shape) -> dict` delegates to `analyze_result_shape(shape)[1]`.
- `inspector.format_inspection_for_llm(inspection)` uses new fields but keeps returning a readable string.

- [ ] **Step 1: Update `runner.py`**

Replace the inline validation block + `from inspector import inspect_geometry` block with a single fault-isolated call:

```python
from validator import analyze_result_shape
try:
    validation, inspection = analyze_result_shape(result_shape)
except Exception as exc:
    validation = {
        "is_valid": False, "brep_valid": False, "is_watertight": False,
        "mesh_manifold": False, "errors": [f"Validation failed: {exc}"],
        "warnings": [], "volume": 0, "surface_area": 0, "has_volume": False,
        "bounding_box": {"size": [0, 0, 0], "min": [0, 0, 0], "max": [0, 0, 0]},
    }
    inspection = {
        "is_valid": False, "is_watertight": False, "solid_count": 0,
        "errors": [f"Validation failed: {exc}"], "warnings": [], "all_clear": False,
    }
(WORK / "validation.json").write_text(json.dumps(validation), encoding="utf-8")
(WORK / "inspection.json").write_text(json.dumps(inspection), encoding="utf-8")
```

Keep exports before validation; keep renders after validation (they use the exported files). Do not swallow Betti/validation errors into a generic exit code.

- [ ] **Step 2: Update `inspector.py`**

Replace its body with thin compatibility wrappers. `format_inspection_for_llm` should include: bbox size, volume, faces/edges, `is_watertight`, `mesh_manifold`, `topology.betti` when present, errors/warnings, and `"All geometry checks passed."` only when `all_clear` is true.

- [ ] **Step 3: Update `Dockerfile` COPY list and rebuild**

Change COPY to include `src/cadgenbench_mesh.py src/validator.py` alongside existing modules. Add `scipy>=1.11` to `executor/requirements.txt`.

Run: `cd backend && docker compose build executor`
Expected: image builds (`chamfer-ai-cad-executor`). If Docker is unavailable, note it and still run Task 1/2 unit tests in a CadQuery env.

- [ ] **Step 4: Update integration assertions**

In `tests/backend/cad-server/integration/test_cad_server.py::TestInspection`, add assertions for a simple valid box:
`inspection["is_watertight"] is True`, `inspection["solid_count"] == 1`, `inspection["topology"]["betti"]["b0"] == 1`, `validation["errors"] == []`. Do not change existing assertions.

- [ ] **Step 5: Run integration test if stack is running**

Run: `cd backend && docker compose up -d --build && pytest tests/backend/cad-server/integration/test_cad_server.py -v` (or `pytest tests/backend/cad-server/integration/test_cad_server.py -v` if server already running).
Expected: PASS or SKIP if Docker stack unavailable.

- [ ] **Step 6: Commit**

```bash
git add -- backend/cad-server/executor/src/runner.py backend/cad-server/executor/src/inspector.py backend/cad-server/executor/Dockerfile backend/cad-server/executor/requirements.txt tests/backend/cad-server/integration/test_cad_server.py
git commit -m "feat(cad): use hardened validator in sandbox runner"
```

---

### Task 4: Build the compact auto-validation feedback in the AI server

**Files:**
- Create: `backend/ai-server/src/services/cad-validation.ts`
- Modify: `backend/ai-server/src/services/llm.ts`
- Test: `tests/backend/ai-server/unit/llm/validation-feedback.test.ts`

**Interfaces:**
- `export function buildAutoValidationFeedback(validation: any, inspection: any): string`
- `export function buildValidationRepairFeedback(validation: any, inspection: any): string` — returns `''` only when there is nothing to report (no errors, no invalid flags, no warnings); otherwise a header + error/warning lines + full compact block.
- `export function hasValidationFailure(validation: any, inspection: any): boolean` — `true` only when `validation?.is_valid === false`, `inspection?.is_valid === false`, or either `errors` array is non-empty. Warnings/advisories alone are NOT failures and must not trigger repair.
- `export function candidateRank(validation: any, inspection: any, qa?: any): number` — `-1` when not valid; otherwise `1000 - 10 * qaFailureCount - warningCount` (qa failure count is `0` when `qa` absent/disabled/passed).
- `llm.ts`: keep exports `buildInspectionFeedback` and `buildValidationFeedback` for compatibility, but make them delegate to the new helpers (fix the `validation.warnings` early-return bug).

Formatting contract for the compact block:

```text
### Auto-validation of output.step
Valid:      true
Watertight: true
Manifold:   true
Solids:     1
Faces:      34
Volume:     18432.0 mm³
BBox:       80.0 × 60.0 × 16.0 mm
Betti:      b0=1, b1=2, b2=0
Errors:     none
Warnings:   none
```

Formatting rules: numbers use one decimal for volume/bbox; booleans lowercase; `Betti` line omitted if `inspection.topology.betti` missing; `Errors`/`Warnings` lists show up to 5 joined by `"; "`, else `none`; never throw on partial/undefined objects.

- [ ] **Step 1: Write failing Vitest tests**

Create `tests/backend/ai-server/unit/llm/validation-feedback.test.ts` using the existing relative import style:

```ts
import { describe, expect, it } from 'vitest';
import {
  buildAutoValidationFeedback,
  buildValidationRepairFeedback,
  hasValidationFailure,
  candidateRank,
} from '../../../../../backend/ai-server/src/services/cad-validation';

const valid = {
  is_valid: true, is_watertight: true, volume: 1000, surface_area: 600,
  bounding_box: { size: [10, 10, 10] },
  errors: [], warnings: [],
};
const validInspection = {
  is_valid: true, is_watertight: true, solid_count: 1, face_count: 6,
  volume: 1000, bounding_box: { size: [10, 10, 10] },
  topology: { betti: { b0: 1, b1: 0, b2: 0 } }, errors: [], warnings: [],
};

it('formats the compact auto-validation block', () => {
  const text = buildAutoValidationFeedback(valid, validInspection);
  expect(text).toContain('Valid:      true');
  expect(text).toContain('Watertight: true');
  expect(text).toContain('Solids:     1');
  expect(text).toContain('Betti:      b0=1, b1=0, b2=0');
});

it('reports is_valid=false even when warnings are empty', () => {
  const badValidation = { ...valid, is_valid: false, errors: ['BREP not watertight'] };
  const badInspection = { ...validInspection, is_valid: false, is_watertight: false, errors: ['BREP not watertight'] };
  expect(hasValidationFailure(badValidation, badInspection)).toBe(true);
  const feedback = buildValidationRepairFeedback(badValidation, badInspection);
  expect(feedback).toContain('BREP not watertight');
  expect(feedback).toContain('Valid:      false');
});

it('does not treat warnings/advisories as validation failures', () => {
  expect(hasValidationFailure(valid, { ...validInspection, warnings: ['sliver'] })).toBe(false);
});

it('treats warnings/advisories as non-fatal for candidate rank', () => {
  expect(candidateRank({ is_valid: true }, { is_valid: true, warnings: ['sliver'] })).toBe(999);
  expect(candidateRank({ is_valid: false }, { is_valid: false })).toBe(-1);
  expect(candidateRank({ is_valid: true }, { is_valid: true, warnings: [] }, { enabled: true, passed: false, checks: [{ passed: false }] })).toBe(990);
});
```

Also add tests for missing/partial objects not throwing and omitting Betti when absent.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend/ai-server && npm test -- --run tests/backend/ai-server/unit/llm/validation-feedback.test.ts`
Expected: FAIL because `cad-validation.ts` does not exist.

- [ ] **Step 3: Implement `cad-validation.ts` and update `llm.ts`**

Implement helpers exactly as above. In `llm.ts`, replace `buildInspectionFeedback` / `buildValidationFeedback` bodies with delegation to `buildValidationRepairFeedback` / `buildAutoValidationFeedback`; avoid changing other exports.

- [ ] **Step 4: Run tests and typecheck**

Run: `cd backend/ai-server && npm test && npx tsc --noEmit`
Expected: PASS and no TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add -- backend/ai-server/src/services/cad-validation.ts backend/ai-server/src/services/llm.ts tests/backend/ai-server/unit/llm/validation-feedback.test.ts
git commit -m "feat(ai): add compact CAD auto-validation feedback"
```

---

### Task 5: Wire feedback, iso images, and unresolved-validation honesty into generation

**Files:**
- Modify: `backend/ai-server/src/services/cad-validation.ts` (add `selectFeedbackImages`)
- Modify: `backend/ai-server/src/services/llm.ts` (add `feedbackImages?: string[]` to `GenerateOptions`)
- Modify: `backend/ai-server/src/routes/generate.ts`
- Test: `tests/backend/ai-server/unit/llm/validation-feedback.test.ts` (extend for `selectFeedbackImages`)

**Interfaces:**
- `export function selectFeedbackImages(input: { supportsVision: boolean; lastErrorCategory: string; iso?: string }): string[] | undefined` — returns `[iso]` only when `supportsVision`, `iso` truthy, and `lastErrorCategory` is `GEOMETRY_FEEDBACK` or `VISION_FIX`; otherwise `undefined`.
- `GenerateOptions.feedbackImages?: string[]`; when `previousCode && errorFeedback` and images are present, the repair user message content is `buildVisionContent(errorFeedback, feedbackImages)`; otherwise existing string behavior.
- `generate.ts` imports `buildValidationRepairFeedback`, `hasValidationFailure`, `candidateRank`, `selectFeedbackImages` from `cad-validation.ts`.
- `CadResult` adds optional `qa?: any` (unused until Level 2) and `inspection` type gains new optional fields as needed.

- [ ] **Step 1: Add failing tests for `selectFeedbackImages`**

```ts
it('attaches iso only for vision-capable geometry/vision repairs', () => {
  expect(selectFeedbackImages({ supportsVision: true, lastErrorCategory: 'GEOMETRY_FEEDBACK', iso: 'abc' })).toEqual(['abc']);
  expect(selectFeedbackImages({ supportsVision: true, lastErrorCategory: 'VISION_FIX', iso: 'abc' })).toEqual(['abc']);
  expect(selectFeedbackImages({ supportsVision: false, lastErrorCategory: 'GEOMETRY_FEEDBACK', iso: 'abc' })).toBeUndefined();
  expect(selectFeedbackImages({ supportsVision: true, lastErrorCategory: 'SYNTAX', iso: 'abc' })).toBeUndefined();
  expect(selectFeedbackImages({ supportsVision: true, lastErrorCategory: 'GEOMETRY_FEEDBACK' })).toBeUndefined();
});
```

- [ ] **Step 2: Update `llm.ts`**

Add `feedbackImages?: string[]` to `GenerateOptions`; destructure it; at the repair message push change:

```ts
const repairContent = feedbackImages && feedbackImages.length > 0
  ? buildVisionContent(errorFeedback, feedbackImages)
  : errorFeedback;
messages.push({ role: 'user', content: repairContent });
```

Do not attach images to non-repair turns. Keep original reference images as they are.

- [ ] **Step 3: Update `generate.ts` validation branch**

Replace separate `buildValidationFeedback`/`buildInspectionFeedback` calls with `const allFeedback = buildValidationRepairFeedback(validation, inspection);` and `const hasGeometryFailure = hasValidationFailure(validation, inspection);` Use `hasGeometryFailure` instead of `hasInspectionErrors || hasValidationWarnings`. On retry set `lastError = allFeedback; lastErrorCategory = 'GEOMETRY_FEEDBACK';`.

Track `let lastIsoImage: string | undefined;` after each successful execution: `lastIsoImage = cadResult.png_snapshots?.iso;` and pass `feedbackImages: selectFeedbackImages({ supportsVision, lastErrorCategory, iso: lastIsoImage })` into `generateCadQueryCodeStream` calls. Clear `lastIsoImage = undefined` before each `generateCadQueryCodeStream` call whose `lastErrorCategory` is not `GEOMETRY_FEEDBACK` or `VISION_FIX` (e.g. syntax retry), and at the start of a new request; never pass an image when `supportsVision` is false.

- [ ] **Step 4: Honest handling of unresolved validation on the last attempt**

Current block only retries when `attempt < MAX_RETRIES - 1`; add:

```ts
let validationUnresolved = false;
// inside failure branch:
if (allFeedback.length > 0 && attempt < MAX_RETRIES - 1) { ...existing retry... }
else if (hasGeometryFailure) {
  validationUnresolved = true;
  step('repair', 'wrench', 'Repairing model', 'Validation still reports issues after the retry budget');
  stepError('repair', allFeedback.slice(0, 300));
  sendSSE(res, 'validation-warning', { warnings: validation?.warnings || [], errors: validation?.errors || [], inspection });
}
```

Include `...(validationUnresolved ? { validationUnresolved: true, warning: 'Geometry validation still reports unresolved issues: ' + allFeedback.replace(/\s+/g, ' ').slice(0, 300) } : {})` in the normal `done` payload (only when no existing warning field; don't overwrite a best-effort warning). Keep vision pass unchanged if time remains.

- [ ] **Step 5: Run tests and typecheck**

Run: `cd backend/ai-server && npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -- backend/ai-server/src/services/cad-validation.ts backend/ai-server/src/services/llm.ts backend/ai-server/src/routes/generate.ts tests/backend/ai-server/unit/llm/validation-feedback.test.ts
git commit -m "feat(ai): feed compact validation errors and iso renders into repair"
```

---

### Task 6: Retain the best valid candidate across repair attempts

**Files:**
- Modify: `backend/ai-server/src/routes/generate.ts`
- Modify: `backend/ai-server/src/services/cad-validation.ts` (if `candidateRank` needs a `CandidateLike` helper)
- Test: `tests/backend/ai-server/unit/llm/validation-feedback.test.ts`

**Interfaces:**
- `candidateRank(validation, inspection, qa?)` from Task 4; higher is better; `-1` invalid; ties keep the earlier candidate.
- `export function selectBestCandidate<T extends { rank: number }>(best: T | null, current: T | null): T | null` in `cad-validation.ts`: returns `best` when `current` is null/`rank < 0`; returns `current` when `best` is null or `current.rank > best.rank`; otherwise keeps `best` (first candidate wins ties).
- `generate.ts` holds `bestCandidate` with `{ code, parameters, description, tags, rawResponse, reasoning, cadResult, validation, inspection, qa, rank }`.

- [ ] **Step 1: Add a failing test for rank ordering**

```ts
it('prefers valid candidates with fewer QA failures and warnings; invalid is always -1', () => {
  expect(candidateRank({ is_valid: true }, { is_valid: true, warnings: [] })).toBe(1000);
  expect(candidateRank({ is_valid: true }, { is_valid: true, warnings: ['a', 'b'] })).toBe(998);
  const qaFail = { enabled: true, passed: false, checks: [{ passed: false }, { passed: true }] };
  expect(candidateRank({ is_valid: true }, { is_valid: true, warnings: [] }, qaFail)).toBe(990);
  expect(candidateRank({ is_valid: true }, { is_valid: true }, { enabled: false, passed: true, checks: [] })).toBe(1000);
});
```

- [ ] **Step 2: Run test to verify it fails/passes as expected**

Run: `cd backend/ai-server && npm test -- --run tests/backend/ai-server/unit/llm/validation-feedback.test.ts`
Expected: FAIL if rank implementation differs; fix `candidateRank` first.

- [ ] **Step 3: Track and deliver best candidate in `generate.ts`**

After each successful `callCadServer('/execute', ...)` and before any retry/continue, compute `const rank = candidateRank(validation, inspection);` when `cadResult.success`; if `rank >= 0`, store a snapshot if `!bestCandidate || rank > bestCandidate.rank`.

Before the normal success block, if `bestCandidate && bestCandidate.rank > candidateRank(current...)`, use `bestCandidate`'s fields for `updateSession`, `addMessageToSession`, and `done` (code, parameters, description, tags, rawResponse, reasoning, cadResult bytes/validation/inspection/snapshots/dimViews). The candidate quality comparison must not use object identity.

On the exhausted path: if `bestCandidate` exists, emit its cached `inspection`, `snapshots`, `dim-views` and use its bytes/fields in the `done` payload with `bestEffort: true` and warning `"Delivered the best valid attempt after later attempts failed."`; otherwise keep the existing last-code best-effort re-execution. Update session with the delivered candidate's code.

- [ ] **Step 4: Add and test `selectBestCandidate`**

Add to `tests/backend/ai-server/unit/llm/validation-feedback.test.ts`:

```ts
import { selectBestCandidate } from '../../../../../backend/ai-server/src/services/cad-validation';

it('keeps the earlier candidate on ties and never lets invalid replace valid', () => {
  const a = { id: 'a', rank: 1000 };
  const b = { id: 'b', rank: 1000 };
  const better = { id: 'c', rank: 1001 };
  const invalid = { id: 'd', rank: -1 };
  expect(selectBestCandidate(null, a)).toBe(a);
  expect(selectBestCandidate(a, b)).toBe(a);
  expect(selectBestCandidate(a, invalid)).toBe(a);
  expect(selectBestCandidate(a, better)).toBe(better);
  expect(selectBestCandidate(a, null)).toBe(a);
  expect(selectBestCandidate(null, invalid)).toBeNull();
});
```

Use `selectBestCandidate(bestCandidate, currentCandidate)` in `generate.ts` whenever storing the current attempt.

- [ ] **Step 5: Run tests and typecheck**

Run: `cd backend/ai-server && npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -- backend/ai-server/src/routes/generate.ts backend/ai-server/src/services/cad-validation.ts tests/backend/ai-server/unit/llm/validation-feedback.test.ts
git commit -m "feat(ai): retain best valid CAD candidate across repair attempts"
```

---

### Task 7: Surface the new validation facts in the frontend

**Files:**
- Modify: `frontend/src/types/index.ts`
- Modify: `frontend/src/components/cad/InspectionPanel.tsx`
- Modify: `frontend/src/hooks/useGeneration.ts` (only if needed to pass new fields through; inspection object already flows)
- Verify: `frontend/src/components/cad/InspectPanel.tsx` (no changes unless type errors)

**Interfaces:**
- Extend `InspectionData` with optional fields:

```ts
solid_count?: number;
shell_count?: number;
is_watertight?: boolean;
mesh_manifold?: boolean;
topology?: {
  betti?: { b0: number; b1: number; b2: number };
  euler_characteristic?: number;
  triangles?: number;
  vertices?: number;
  flaps_cancelled?: number;
};
diagnostics?: {
  min_face_area_mm2?: number | null;
  max_brep_tolerance_mm?: number | null;
  sliver_flags?: string[];
  self_intersection_advisory?: string[];
  stray_shell_count?: number;
};
```

- Extend `Message` with optional `validationUnresolved?: boolean` and (for later Level 2) `validationContract?: import...` not yet required.

- [ ] **Step 1: Update `InspectionData` types** with the optional fields above and keep every existing field.

- [ ] **Step 2: Update `InspectionPanel.tsx`**

- Show stat tiles or compact rows for `Solids` (`solid_count`), `Watertight` (`is_watertight`), `Manifold` (`mesh_manifold` when present), and `Betti` (`b0/b1/b2`) when data exists.
- Change the success message condition from `all_clear || (!errors && !warnings)` to:

```ts
const clean = inspection?.is_valid !== false
  && !(inspection?.errors?.length)
  && !(inspection?.warnings?.length)
  && inspection?.all_clear !== false;
```

  Show `"Valid watertight solid — all geometry checks passed."` only when `clean`; otherwise show an explicit `"Validation warnings — review before fabrication."` or `"Invalid solid — repair failed."` state based on `is_valid` / errors.
- Render `diagnostics.sliver_flags` and `diagnostics.self_intersection_advisory` in the existing warnings list if present (dedupe).
- Do not break when `inspection` is null or has only legacy fields.

- [ ] **Step 3: Typecheck and build frontend**

Run: `cd frontend && npx tsc --noEmit -p tsconfig.app.json && npm run build`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add -- frontend/src/types/index.ts frontend/src/components/cad/InspectionPanel.tsx
git commit -m "feat(ui): surface watertightness, manifold checks and Betti facts"
```

---

### Task 8: Verification sweep and attribution check

- [ ] **Step 1: Run Python unit tests in a CadQuery+pytest environment**

Run: `pytest tests/backend/cad-server/unit/test_mesh_topology.py tests/backend/cad-server/unit/test_validator.py -v`
Expected: PASS (or SKIP only if cadquery is unavailable).

- [ ] **Step 2: Run AI-server tests and typecheck**

Run: `cd backend/ai-server && npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 3: Build frontend**

Run: `cd frontend && npx tsc --noEmit -p tsconfig.app.json && npm run build`
Expected: PASS.

- [ ] **Step 4: Rebuild executor and run live CAD integration if Docker is available**

Run: `cd backend && docker compose up -d --build && pytest tests/backend/cad-server/integration/test_cad_server.py tests/backend/integration/test_pipeline.py -v`
Expected: PASS or SKIP if stack unavailable. Manually inspect `/execute` response for a box: `validation.is_valid === true`, `inspection.is_watertight === true`, `inspection.topology.betti === {b0:1,b1:0,b2:0}`.

- [ ] **Step 5: Verify Apache-2.0 attribution**

Confirm `cadgenbench_mesh.py` retains the CADGenBench copyright/license header and a modification note; confirm no `build123d`, `trimesh`, or `manifold3d` import was added to the executor.

- [ ] **Step 6: Commit any verification fixes**

```bash
git add -- <changed paths>
git commit -m "test: verify CAD validation hardening"
```

## Open decisions (settled in this plan)

- Interface KOR/KIR QA is deferred to a later plan; this plan only includes validity hardening and topology facts (Level 2 contract plan adds expected-topology QA).
- Self-intersection is warning-only and env-gated (`CHAMFER_ADVISORY_SELF_INTERSECTION`, default off); it never gates validity.
- Betti is computed on solids-only shapes; stray non-solid shells produce a warning and are excluded from volume/topology.
- A 30 s wall clock stays; triangle ceiling is deterministic; no subprocess mesh pool inside the already-isolated container.
