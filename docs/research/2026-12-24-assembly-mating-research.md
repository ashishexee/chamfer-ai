# Assembly & Mating Logic — Research Report

**Date:** 2026-12-24
**Scope:** How earthtojake/text-to-cad implements assemblies, joints and motion; what the open-source ecosystem provides; what Chamfer AI already has; and the concrete work needed to implement mating logic in our CadQuery stack.

---

## 0. TL;DR

- **text-to-cad's moving assemblies are NOT magic from build123d.** build123d supplies *joint classes* (`RevoluteJoint`, `LinearJoint`, `CylindricalJoint`, `BallJoint`, `RigidJoint`) and `connect_to()` for placement. The motion, pose solving and animation come from their own `cadgen` engine (`cad/engine/mechanism.py`, ~2,660 lines, plus `animations.py`, `export/motion.py`, `export/animation.py` and the viewer's `xbfKinematics.js`).
- **Their mechanism model is tree-structured forward kinematics, not a constraint solver.**
  - Parent part holds a *moving joint* (axis + range); child part holds a *RigidJoint* at the matching frame.
  - A pair stores two frames (one in each link's frame) that coincide at value 0; the child's placement at value `v` is `link1 · item_1 · M(v) · item_2⁻¹`.
  - Links are rigidly-connected parts; one is ground; poses are computed by walking the tree from ground down. **Closed loops are not solved — they are kept in the model and refused for posing.**
  - Couplings (`gear_pair`, `rack_and_pinion_pair`, `screw_pair`) are just ratios over joint values with a derived range.
- **STEP / STL carry no motion.** text-to-cad's own docs: OCCT reads AP242 kinematics but cannot write it, so *every STEP, posed or not, is placements only*. Motion lives in their native XBF document and in **baked GLB animations** (glTF animation channels). STL/STEP can at best hold a frozen pose.
- **CadQuery can do the same thing.** It runs on the same OCP/OpenCASCADE kernel, and `cq.Assembly` already:
  - keeps named parts + hierarchy + colors;
  - exports STEP with product names preserved (`base`, `arm`, …);
  - exports GLB/glTF with **named nodes and transforms** (verified in our cad-server venv);
  - gives `toCompound()` for STL/inspection/bounds.
  - What it lacks is joint objects/ranges/FK/animation — that is a thin layer we write.
- **Open-source reuse:**
  - `text-to-cad` / `cadgen` is **MIT** → we can adapt its mechanism math, viewer FK and GLB motion baker with attribution.
  - `build123d` joints are **Apache-2.0** → we can copy the pairing/relative-transform semantics (or port the small math).
  - `CadQuery.Assembly.solve()` (Apache-2.0, already installed) is a **static** constraint solver (CasADi/NLP: Plane/Point/Axis/PointInPlane/PointOnLine/Fixed*) — useful for placing static mates, **not** kinematic joints/ranges and no animation.
  - `FreeCAD 1.0 Assembly` + `OndselSolver` (LGPL-2.1, OndselSolver archived Mar 2025) is a real multibody constraint solver — heavy C++ integration, only needed later for loops/closed chains.
  - `SolveSpace` / `libslvs` (GPL-3.0) — geometric constraint solver; GPL caution.
  - `MuJoCo` (Apache-2.0) / URDF / `kinpy` / `pylinkage` (MIT) — simulation/linkage kinematics, not CAD mates.
- **Our gaps:** runner wraps every result in a single-node assembly (`asm.add(result_shape, name="model")`), forces `r`/`result` to be a Workplane/Shape, the skill explicitly forbids `cq.Assembly`, the viewer loads only STL, and the GLB is never displayed or offered for download. Fixing those + adding joints metadata + FK viewer is the whole project.

---

## 1. How earthtojake/text-to-cad does it

Repo: `https://github.com/earthtojake/text-to-cad` — **MIT**, v0.11.30 (Dec 2026). Python 70%, JS/TS ~29%. Uses **build123d 0.11 + OpenCASCADE 7.9**. `packages/cad` (`cad` / `cadgen`, MIT) is the engine.

### 1.1 Key files (from the cloned repo)

| File | Size | Role |
|---|---|---|
| `packages/cad/src/cad/engine/mechanism.py` | 2,662 lines | Harvest joints → mechanism; pairs/frames/limits/links/ground; couplings; states; motions; AP242-style storage in XBF; `block()` JSON for viewer; `posed()`; `posed_structure()` |
| `packages/cad/src/cad/engine/animations.py` | 625 lines | `animation(assembly, name, duration=)` builder: channels, translate/rotate/scale, explode, stagger, hide, pose |
| `packages/cad/src/cad/engine/export/motion.py` | 299 lines | Bakes configuration sequences via FK into glTF clips; adaptive key splitting; CUBICSPLINE Hermite tangents; tolerance checks |
| `packages/cad/src/cad/engine/export/animation.py` | 586 lines | Bakes `animation()` channels (explode/spin/hide) into GLB tracks |
| `packages/cad/src/cad/engine/export/glb.py` | — | Writes GLB JSON; attaches animation channels/samplers; converts world-frame keys to parent-local rows (`_local_rows`) |
| `packages/core/src/lib/xbf/xbfKinematics.js` | 379 lines | Viewer forward kinematics: pose values, link placements, posed instance matrices, slider controls, couplings |
| `packages/ui/src/renderers/xbf/XbfPositionSection.jsx` | — | "Joints" panel: sliders per pair value, coupling sliders, named state presets, reset |
| `packages/ui/src/renderers/glb/useGlbAnimation.js` | — | Plays baked GLB clips with `THREE.AnimationMixer` |
| `skills/cad/references/kinematics.md` | 479 lines | Agent authoring rules for joints/mechanism states/couplings/motions/loops/simulators |
| `skills/cad/references/animation.md` | 116 lines | Agent rules for GLB-only `animation()` |
| `models/assemblies/src/...` | — | 30+ example assemblies: parallel_jaw_gripper, planetary_gear_assembly, motorcycle_shock_absorber, six_axis_industrial_robot_arm, etc. |

Their `@model` decorator wraps model functions; the result is a build123d part/compound with joints and extra attributes (`CONFIGURATIONS`, `MOTIONS`, `COUPLINGS`).

### 1.2 Authoring convention (how a model declares an assembly)

Real example (`parallel_jaw_gripper.py`): parts are separate solids built where they sit, each with `.label`; then:

```python
import build123d as bd
from cad.build123d import configuration_sequence, mechanism_state

# parent = rail; child = jaw (built at the closed position, X=0)
slide = bd.LinearJoint(
    "jaw_right", rail,
    axis=bd.Axis((0, 0, rail_z), (1, 0, 0)),   # world-space axis
    linear_range=(0, HALF_STROKE),
)
bd.RigidJoint("jaw_right", jaw, bd.Location(axis.position))   # frame marker on child
slide.connect_to(jaw.joints["jaw_right"], position=DISPLAY_HALF_GAP)  # as-built pose

assembly = bd.Compound(children=[plate, rail, jaw_left, jaw_right], label="parallel_jaw_gripper")

mechanism_state(assembly, "open",   jaw_right=HALF_STROKE, jaw_left=HALF_STROKE)
mechanism_state(assembly, "closed", jaw_right=0,           jaw_left=0)
configuration_sequence(assembly, "cycle", [
    (0.0, "open"), (t_close, "grip"), (t_hold, "grip"), (t_open, "open"),
])
return assembly
```

- Joints are **always pairs**: one moving joint on the part that stays, one `RigidJoint` on the part that moves.
- `connect_to` moves the child part to the as-built value; that value becomes the "as-built state".
- For nested assemblies where `connect_to` can't compose, both joints are authored in place and paired **by matching label** (nearest in tree; ties refused).
- Joint value shapes: revolute `angle` (°); linear `position` (mm); cylindrical `(angle, position)`; spherical `(rx, ry, rz)` intrinsic; rigid `()`.

### 1.3 How the engine harvests the mechanism (`mechanism.py`)

`harvest(result, tree, root_path)`:

1. Walks every occurrence in the built tree, collecting `part.joints` and the special attributes (`configurations`, `motions`, `couplings`).
2. **Pairs joints:**
   - Every `connect_to()` call is recorded (monkeypatched `watch()`): the joint called stays, the other joint's part moves.
   - Any joint not joined by `connect_to` is matched **by label** against a joint on another part: moving↔rigid = a pair; rigid↔rigid = a rigid merge.
3. **Links (rigid bodies)**: union-find merges parts joined by rigid↔rigid. Moving pairs then connect links. **Ground** = every link no pair moves (plus parts placed by no joint). Parts below a jointed sub-assembly move with it (`_enclose`).
4. **Pairs**: for a moving joint on link `first` (holder stays) and a rigid joint on link `second` (moves):
   - `_joint_kind`: revolute/prismatic/cylindrical/spherical/rigid.
   - Pair frames are `AXIS2_PLACEMENT_3D` values `(origin, Z, X)` stored in each link's frame, computed so they coincide at value 0:
     - `item_1 = link1⁻¹ · world(holder) · joint_frame_on_holder`
     - `item_2 = link2⁻¹ · world(child) · rigid_frame_on_child`
   - Limits from `angular_range` / `linear_range` per DOF (`units`: `deg`/`mm`).
   - **As-built value** is extracted by decomposing the built relative transform between the frames into the joint's motion within range (`_extract`). If the tree contradicts the joint (frames are not one joint motion apart), the build **fails by name**.
   - Pair labels are the moving joint's label (qualified with part path if duplicated).
5. **Couplings** (optional): `gear_pair(assembly, name, **joints)`, `rack_and_pinion_pair(...)`, `screw_pair(..., joint=...)`. Each is ratios + a range derived from its joints' limits; a "virtual pinion" (revolute joint not connected to a part) can couple two slides (e.g. parallel gripper fingers). Not required for basic hinges/sliders.
6. **Mechanism states**: named `{joint_label: value}` dicts. **Configuration sequences (motions)**: list of `(t, state_name | {joint: value})` waypoints + `ease` (`linear`/`cubic`); stored as definitions, never baked frames.
7. **Warnings** (not fatal): axis far from the part holding it (world vs local axis mistake), unpaired joints, loops, couplings naming wrong kinds, etc.

Storage: mechanism is written into **XBF** (OCCT XCAF binary) as an AP242-shaped subtree under `Main():100` (`mechanism.write/read`). Exports:

- `block(mechanism, instance_paths, world)` builds the JSON served to the viewer as `structure.kinematics`:

```jsonc
{
  "schema": 1,
  "name": "parallel_jaw_gripper",
  "ground": 0,
  "links": [ { "name": "...", "instances": [0, 1], "matrix": [/*16 col-major*/] } ],
  "pairs": [ {
      "label": "jaw_right", "type": "prismatic", "links": [0, 1],
      "frames": [ [/*16 col-major*/], [/*16 col-major*/] ],
      "limits": [ [0, 10] ], "units": ["mm"]
  } ],
  "asBuilt": { "jaw_right": [5] },
  "configurations": { "open": {"jaw_right": [10]}, "closed": {"jaw_right": [0]} },
  "couplings": { "spread": { "range": [...], "terms": [["jaw_left",0,-1], ["jaw_right",0,1]] } },
  "motions": { "cycle": { "duration": 4.0, "ease": "cubic", "keys": [
      {"t": 0, "configuration": "open"}, {"t": 1.5, "values": {"jaw_right": 5}} ] } },
  "loop": [],
  "warnings": []
}
```

### 1.4 The forward-kinematics math

For a pair linking `link1` (holds moving joint, stays) → `link2` (holds rigid joint, moves):

```
link2_placement(v) = link1_placement · item_1 · M(v) · item_2⁻¹
```

`M(v)` (built on Z axis of the frames):
- revolute: rotation about Z by `angle` degrees
- prismatic: translation along Z by `position` mm
- cylindrical: rotation about Z by `angle`, then translation along Z by `position`
- spherical: intrinsic X-Y-Z rotations

Pose algorithm (`xbfKinematics.js` — `xbfLinkPlacements`):
1. Start from ground link's as-built matrix.
2. BFS/pending loop over pairs: if one link is placed, place the other via the formula above (or its inverse if traversing the other way).
3. `xbfPosedMatrices(structure, values)`: for each link, `delta = placementAt(values) · placementAt(asBuilt)⁻¹`, apply to every instance held by that link: `posed = delta · instanceMatrix`.
4. Slider ranges: `limits` if bounded; else defaults spanning 360° / 100 mm from the bounded side (`xbfPoseControls`). Coupled joints get one control over the coupling's derived range (`xbfCouplingControls`).
5. **Loops**: stored (pairs kept) but `xbfUnposable` marks them; posing throws "pairs … close a loop, which has no pose without a solver". No numeric solver exists anywhere in their tree-FK path.

### 1.5 Viewer UI

- `XbfPositionSection.jsx`: "Joints" panel with one slider per pair value (degrees/units formatting, ~1000-step slider), named configuration presets (Pose row), Reset (as built), coupling sliders; writes pose → FK updates instance matrices live.
- `useGlbAnimation.js`: for exported GLB clips — creates one `THREE.AnimationMixer` on the native scene; play/pause/scrub/speed/loop; restores rest pose on dispose.
- No build123d or CAD kernel in the viewer; all motion is matrix math on the JSON + GLB nodes.

### 1.6 Motion -> GLB baking

- `export/motion.py` (`clips`): for each configuration sequence, builds a `Clip` with key times from waypoints + midpoints; samples **true FK** at keys; splits intervals while interpolated placement strays beyond `LINEAR_TOLERANCE·size` or `ANGULAR_TOLERANCE`; rotations as unit quaternions (x,y,z,w); CUBICSPLINE tangents from one-sided derivatives.
- `export/glb.py` (`_animations`): converts world-frame rows to node-parent-local rows (`_local_rows`), writes glTF `animations[]` with shared samplers/accessors; STEP/STL/3MF ignore all of this.
- `export/animation.py`: separate "showcase" animations: `.channel(parts, path, keys, interpolation)`, `.translation`, `.rotation`, `.scale`, `.explode`, `.stagger`, `.hide`, `.pose(at={...})`; baked on GLB write; record kept in XBF for reproducibility.
- **STEP/STL/3MF**: static placements only. Even a posed export (`posed(model(), state)` / `--pose`) writes a frozen pose. Docs explicitly: *"STEP carries none of it: OCCT reads AP242 kinematics but cannot write them, so every STEP, posed or not, is placements only."*
- **Interference**: `cad/_internal/interference.py` + `cad/build123d/_interference.py` check pairwise part overlap (AABB prefilter → mesh separation → exact B-rep `BRepAlgoAPI_Common`/volume > 1e-3 mm³); supports as-built + poses/sweep across joint ranges (max 1441 poses). Useful inspiration for "does anything collide over the motion range".

### 1.7 What this means for "can we copy their implementation?"

- Yes, legally and technically:
  - `cad` (cadgen) package is **MIT** (`packages/cad/pyproject.toml`: `license = "MIT"`; repo `LICENSE` is MIT, Copyright 2026 Thompson Labs Inc.).
  - We can adapt/copy with attribution: mechanism data model + FK (`mechanism.py` subset), viewer FK (`xbfKinematics.js`), motion baking (`export/motion.py` + parts of `export/glb.py`), pose panel patterns (`XbfPositionSection.jsx`), authoring skill guidance (`skills/cad/references/kinematics.md`).
  - Their **build123d API** is not what makes it run — we replace it with a CadQuery-native authoring convention (see §4). We only need their *model* (links, pairs, frames, limits, asBuilt, configurations, motions).

---

## 2. Open-source landscape for assemblies/mates

| Project | License | What it provides | What it does NOT do | Fit for Chamfer |
|---|---|---|---|---|
| **build123d joints** (`gumyr/build123d`, `src/build123d/joints.py`) | Apache-2.0 | `RigidJoint`, `RevoluteJoint`, `LinearJoint`, `CylindricalJoint`, `BallJoint`; `connect_to`/`relative_to` compute placement transforms; labels + `part.joints` | No solver (pairs only), no animation/GLB clips, no constraint solver; still needs custom harvest/FK engine (text-to-cad's 2.6k lines) | Copy the **semantics/math** (joint kind, ranges, `relative_to` = `joint_frame · other.relative_location⁻¹`; `attach` moves the child) into our CadQuery sandbox helper. Switching the whole generator to build123d is unnecessary. |
| **CadQuery `Assembly` + `solve()`** (local: `cadquery/assembly.py`, `cadquery/occ_impl/solver.py`, v2.8.0) | Apache-2.0 | Named parts/sub-assemblies, `add(obj, name=, loc=, color=, material=, metadata=)`, nested hierarchies, `toCompound()`, export STEP/XBF/GLTF/GLB/VRML/STL; static constraints `Plane`, `Point`, `Axis`, `PointInPlane`, `PointOnLine`, `Fixed`, `FixedPoint`, `FixedAxis`, `FixedRotation`; solver is CasADi `ca.Opti` nonlinear optimisation of locations (locks a fixed/first entity) | Constraints are solved **once** for placement — no joint values/ranges, no kinematic pairs, no animation, no AP242 kinematics. No persistent constraint semantics usable by a viewer. | **Use `cq.Assembly` for part hierarchy, colors, STEP/GLB export, bounds.** Implement joints ourselves (thin layer). `solve()` could later back a "static mates" feature if we want declarative mating instead of explicit axis/origin. |
| **text-to-cad / cadgen** (`earthtojake/text-to-cad`) | MIT | Complete reference: joint harvest, frames, FK, couplings, states, motions, GLB baking, viewer sliders, interference checks | Tied to build123d authoring; XBF document format; heavy (engine 36k lines) | **Primary blueprint.** Adapt the subset we need (links/pairs/frames/as-built/configurations/motions + viewer FK + GLB baker) and keep schema compatible so future coupling/interference work is easy. Add MIT notice/LICENSE file. |
| **FreeCAD 1.0 Assembly workbench + OndselSolver** | LGPL-2.1 (FreeCAD LGPL-2.1+; OndselSolver LGPL-2.1, archived Mar 2025) | Full built-in assembly: joints (revolute, slider, cylindrical, ball, …), solves constraints + multibody dynamics (C++ MbD solver); GUI + Python API | Heavy dependency; headless automation is nontrivial; overkill for tree FK; archived upstream (now maintained in FreeCAD ecosystem) | Only if we later need **loop closure / closed kinematic chains / full 3D constraint solving**. Could run FreeCAD headless as an external tool (separate process keeps LGPL boundary clean). Not needed for v1. |
| **SolveSpace / libslvs / `slvs` Python wrapper** | SolveSpace GPL-3.0 (wrapper packaging varies) | Mature geometric constraint solver (2D/3D), used historically by FreeCAD Assembly3 | GPL (viral — avoid linking into our proprietary backend; run as separate process at most); generic constraint solver, not CAD joint/animation layer | Fallback solver for closed loops if ever needed; do not copy code. |
| **MuJoCo / URDF / `kinpy` / `pylinkage` / `yapCAD` / `modeling-tools`** | MuJoCo Apache-2.0; kinpy MIT; pylinkage MIT; others mixed | Kinematics/simulation, linkage design, CAD→MuJoCo conversion | Not CAD assembly mates; visual/simulation only | Later: URDF/MJCF export for robotics/simulation (text-to-cad does this); not for our assembly UI. |
| **OpenCASCADE (OCCT)** | LGPL-2.1 + exception | Geometry kernel, STEPCAF assembly structure, GLTF writer (via XCAF), STEP AP242 **read** support (partial) | **No assembly constraint solver**; **cannot write AP242 kinematics** | Already our kernel via CadQuery/OCP. Accept that STEP is static placement. |

### 2.1 Verified CadQuery facts (run in our `backend/cad-server/.venv`, CadQuery 2.8.0)

Test: 2-part `cq.Assembly(name="demo")` with `base` (box 20×20×5, identity) and `arm` (box 30×5×5, loc translation `(10, 0, 2.5)`, rotation 30° about Z), exported:

- `asm.save("x.glb", "GLTF")` → binary GLB JSON nodes:
  - `demo` (no mesh, rotation `[-0.7071, 0, 0, 0.7071]` = **-90° about X**, Z-up → Y-up conversion), children `[1, 2]`
  - `base` (mesh 0, no transform)
  - `arm` (mesh 1, translation `[10, 0, 2.5]`, quaternion `[0, 0, 0.2588, 0.9659]` = 30° about Z)
  - **Conclusion:** part transforms in the GLB node tree are expressed in CadQuery's Z-up frame under the rotated root; the root carries only the up-axis conversion. FK deltas computed in CadQuery coordinates can be applied to the child nodes directly.
- `asm.save("x.step", "STEP")` → STEP `PRODUCT` names: `arm`, `base`, `demo`; 2 `MANIFOLD_SOLID_BREP` solids → **names + assembly structure preserved**.
- `asm.toCompound()` → `cq.Compound`; it has `.Volume()`, `.Area()`, `.BoundingBox()`, `.isValid()`? (uses Shape methods) but **no `.val()`** (our current runner's `val = result_shape.val()` would crash).
- `Assembly.export(path, exportType)` is the current API (`save()` is deprecated with a FutureWarning in 2.8). Supports `"STEP"`, `"GLTF"`, `"GLB"`, `"STL"`, `"XBF"`.
- `Location` constructor in the venv: `Location(t)` where `t = cq.Vector`, tuple(s); the 3-arg form `Location(cq.Vector(10,0,2.5), cq.Vector(0,0,1), 30)` worked in the test (rotation about axis); check signature when writing skill docs — the inspect output only showed the first overload.

---

## 3. Chamfer AI current state (audit)

### 3.1 Geometry sandbox — `backend/cad-server/executor/`

- **`src/runner.py`** (277 lines):
  - Reads `config.json`, executes `user_code.py` in `RESTRICTED_GLOBALS` (SAFE_BUILTINS whitelist; only `cadquery` and `math` importable; no `open`, no `class` statement support — no `__build_class__`).
  - Result lookup (lines 136-139): `RESTRICTED_GLOBALS.get("r") or RESTRICTED_GLOBALS.get("result")`.
  - Export (147-159): `cq.exporters.export(result_shape, STL)`, `cq.exporters.export(result_shape, STEP)`; then GLB by **wrapping everything into one node**:
    ```python
    asm = cq.Assembly()
    asm.add(result_shape, name="model")
    asm.save(str(GLB_PATH), "GLTF")
    ```
    This flattens any existing structure; an `Assembly` passed to `cq.exporters.export` may fail.
  - Validation (165-198): `val = result_shape.val()`; volume, area, isValid, bbox.
  - Inspection (206-213): `inspect_geometry(result_shape)` (`inspector.py` also calls `shape.val()`, then `shape.faces()/edges()/vertices()`).
  - Snapshots:
    - SVG `render_snapshots(result_shape, dir)` (`snapshot.py`) uses `cq.exporters.export(shape, svg, opt=...)`.
    - PNG snapshots (`png_snapshot.py`) and dim views (`dim_views.py`) parse **STL file** (not the shape), so multi-body works unchanged.
  - Writes `validation.json`, `inspection.json`, `snapshots.json`, `png_snapshots.json`, `dim_views.json`; prints `SUCCESS`.
- **`Dockerfile`**: copies an explicit list: `src/runner.py src/inspector.py src/snapshot.py src/png_snapshot.py src/dim_views.py /app/`. Any new module (e.g. `assembly.py`) must be added here.
- **`requirements.txt`**: `cadquery>=2.7`, `matplotlib>=3.8`, `numpy>=1.26`. (No scipy/trimesh; numpy is available to runner code, not user code.)
- **`server/src/main.py`**: FastAPI `/health`, `/execute`, `/update-params`, `/inspect`. Response fields: `success`, `parameters` (currently always `[]` from stubbed `extract_parameters`), `code` (update-params only), `has_stl/has_step/has_glb`, `stl_base64/step_base64/glb_base64`, `validation`, `inspection`, `snapshots`, `png_snapshots`, `dim_views`. Version string `"0.3.0"` (asserted in integration test).
- **`server/src/executor.py`**: runs `chamfer-ai-cad-executor` container per job: 30 s timeout, 1 GB, 1 CPU, network none, read-only FS, non-root user; collects files + JSON from job dir; returns `code`, `stl/step/glb` bytes.
- **`server/src/params.py`**: `substitute_params` regex-replaces top-level numeric assignments (`name = 12.0 # [..]`) preserving int/float; `extract_parameters` deprecated (returns `[]`; parameters come from LLM JSON instead).
- Tests: `tests/backend/cad-server/unit` (`test_params.py`, `test_update_params.py`, `test_skill_docs.py`), `integration/test_cad_server.py` (asserts version 0.3.0; tests box/cylinder/errors/etc.).
  - **`test_skill_docs.py`** executes every ```` ```python ```` block in the skill docs under the same restricted sandbox and requires `result` to export and `.val()` positive volume — must be updated for assemblies (accept `cq.Assembly`, provide/validate `JOINTS` etc.) if we add assembly python blocks.

### 3.2 AI server — `backend/ai-server/`

- **`src/routes/generate.ts`** (856 lines): pipeline: clarifier → enhancer → `generateCadQueryCodeStream` (returns JSON `{code, parameters, description, tags}`) → AST check (`fastSyntaxCheck`) → `callCadServer('/execute', {code, render_snapshots, render_png, render_dim_views})` → inspect feedback → repair loop (max 3 attempts, plus vision-fix budget) → `inspectWithVision` on PNG snapshots → `updateSession` / `addMessageToSession` → `done` SSE with `code`, `parameters`, `description`, `tags`, `hasStl/hasStep/hasGlb`, `stlBase64`, `stepBase64`, `glbBase64`, `validation`, `inspection`, `snapshots`, `dimViews`, `visionVerified`, optional `zeroG/stats`.
  - Retry/feedback helpers: `buildInspectionFeedback`, `buildValidationFeedback` (in `llm.ts`), `classifyError`.
  - `handleUpdateParams` calls `/update-params` and returns `{success, code, parameters, hasStl..., stlBase64, stepBase64, glbBase64, validation, inspection, snapshots, dimViews}`.
  - `handleGetSession` returns `messages`, `currentCode`, `currentDescription`, `currentTags`.
- **`src/services/llm.ts`** (1,565 lines): `CadQueryResult` = `{code, parameters, description, tags, context_needed?, reason?}`; `extractJSONFromResponse` parses strict-ish JSON; `generateCadQueryCodeStream` builds system prompt = `SKILL.md` + loaded references (`buildPromptWithRefs`) with progressive `context_needed` file loading (max 5 code attempts / 60 model calls; preloaded `references/cadquery-api.md`, plus `references/error-recovery.md` on repair); `inspectWithVision`, clarifier, enhancer.
- **Skill docs** `src/skills/chamfer-cad/`:
  - `SKILL.md`: output JSON schema; **"Sandbox Contract (Hard Limits)"** rule 1: "`result` must be a Workplane (or Shape) — NEVER a `cq.Assembly`… Returning an Assembly crashes the exporter." Rule 7: multi-part designs → union into one result or Compound with gap; references `references/assembly-patterns.md`.
  - `references/assembly-patterns.md`: explicitly says `cq.Assembly` cannot be exported, only used as positioning helper then `.toCompound()`.
  - `examples/assemblies.md`: fusing/compound examples only.
  - `src/lib/loader.ts`: `ALL_REFERENCES` and `ALL_EXAMPLES` arrays (catalog for progressive loading + routing in SKILL.md).
- **Storage/DB**:
  - `src/services/artifacts.ts`: `ArtifactKind = 'code' | 'stl' | 'step' | 'glb' | 'dimViews'`; `ARTIFACT_FILES` (names/content types/isBase64); `ARTIFACT_KINDS`; `artifactKey`; `buildArtifactInputs({code, stlBase64, stepBase64, glbBase64, dimViews})`.
  - `src/routes/models.routes.ts`: `POST /upload-to-0g` reads those fields from body, creates pending version row (`storageBackend: 'b2'`), uploads each artifact to artifact store, completes row with receipts (`artifacts` JSON column) + metadata (`parameters`, `inspection`, `boundingBox`, `snapshots`, `dimViews`). `ARTIFACT_LABELS` map.
  - `src/services/modelContents.ts`: `fetchModelContents(row)` reads B2 receipts / legacy 0G root hashes → returns row fields + `code`, `stlBase64`, `stepBase64`, `glbBase64`, `dimViews`.
  - `src/lib/serialize.ts`: `toIteration(row)` → camelCase iteration (adds `artifacts`, `rootHashes`, `snapshots`, `dimViews`, `parameters`, `inspection`, `boundingBox`, ...).
  - `src/lib/exportManifest.ts`: export bundle manifest (maps artifact kinds → filenames; legacy 0G columns list).
  - `src/routes/export.routes.ts`: zip export of sessions/versions/artifacts using manifest + artifact store.
  - `src/services/db.ts`: `ModelVersionInput` (name, session, messageOrder, messageId, source, restoredFrom, parameters, inspection, boundingBox, snapshots, dimViews, storageBackend), `createModelVersion`, `completeModelVersion` (artifacts/rootHashes/txSeqs), `ITERATION_COLUMNS` (list of columns returned by listSessionIterations).
- Tests: `tests/backend/ai-server/unit/...` (vitest: artifacts, serialize, iterations, storage, etc.); integration python pipeline test.

### 3.3 Frontend — `frontend/src/`

- **`types/index.ts`**: `ArtifactKind = 'code' | 'stl' | 'step' | 'glb' | 'dimViews'`; `IterationContents { code?, stlBase64?, stepBase64?, glbBase64? }`; `Message` has `snapshots`, `dimViews`, `inspection`, `artifacts`, `rootHashes`, etc.; `InspectionData`.
- **`hooks/useGeneration.ts`**: on `done` SSE stores `stlBase64/stepBase64/glbBase64` in app store; builds an **STL** blob URL for viewport (`setStlObjectUrl`, `setStlUrl`); saves chat via `/api/chat/save`; uploads artifacts via `uploadModelArtifacts({code, stlBase64, stepBase64, glbBase64, dimViews, snapshots, ...})`. `glbBase64` is stored/uploaded but never rendered.
- **`hooks/useAppStore.ts`**: state includes `stlBase64`, `stepBase64`, `glbBase64`, `stlUrl`, `inspection`, `snapshots`, `dimViews`, iteration state.
- **`hooks/useModelStorage.ts`**: posts to `/api/models/upload-to-0g` (body incl. `glbBase64`), handles SSE progress.
- **`hooks/useIterations.ts`**: `previewVersion` fetches `/api/models/:id/contents`, makes STL blob URL for preview; `restoreVersion`/rewind applies contents (`code`, `stlBase64`, `glbBase64`, parameters...). Preview/restore is STL-only today.
- **`components/layout/PreviewPanel.tsx`**: R3F `<Canvas>` (camera Z-up? actually camera at [30,30,30], Y-up three.js; STL is exported in CadQuery Z-up? — STL viewer currently shows Z-up geometry in three's Y-up; consistent behavior), `OrbitControls`, `AxisLines` (model-scaled-box extents, long lines), `ViewportHUD`, `<Suspense>` around `<STLModel>`.
- **`components/cad/STLModel.tsx`**: `useLoader(STLLoader, url)`; computes bounds; **translates geometry by -center** (centers model at origin); single `meshLambertMaterial` gray; reports bounding sphere + box size.
- **`components/cad/ExportSection.tsx`**: downloads only **stl/step** (`format` array lacks glb!); uses artifact URL endpoint or local base64 or legacy 0G.
- Other UI: `ParameterPanel` (param sliders), `CodeSection` (code preview/download), `InspectPanel`/`InspectionPanel` (inspection), `SnapshotGallery`, `VersionRail`, `WorkflowTimeline`, `pipelineSteps.ts` (includes analyze→enhance→generate→syntax→execute→inspect→snapshots→dimviews→vision→deliver).

---

## 4. Proposed implementation for Chamfer AI

Strategy: **CadQuery-native assembly contract + our own kinematics JSON + thin FK layer** — modeled closely on text-to-cad's mechanism schema/UI so we can adapt their MIT code with minimal translation and stay compatible with future couplings/interference work. Keep the existing single-solid path untouched for normal parts.

### 4.1 Authoring contract (what the LLM writes)

All parts are built in their as-built (world) CadQuery coordinates as separate solids, added by name to a `cq.Assembly`; joints/states/motions are declared as plain top-level data:

```python
import cadquery as cq

# Parts stay separate solids; build them where they sit when the mechanism is as-built.
base = cq.Workplane("XY").box(100, 60, 10)
arm = cq.Workplane("XY").box(120, 20, 10).translate((80, 0, 10))

result = cq.Assembly(name="hinge")
result.add(base, name="base", color=cq.Color(0.6, 0.6, 0.6))
result.add(arm, name="arm", color=cq.Color(0.8, 0.3, 0.2))

JOINTS = [
    {
        "name": "elbow",
        "type": "revolute",        # revolute | prismatic | cylindrical | fixed (spherical later)
        "parent": "base",          # part that stays (ground side)
        "child": "arm",            # part that moves
        "origin": [40, 0, 10],     # world point on the joint axis
        "axis": [0, 0, 1],         # world axis direction (unit vector not required; we normalise)
        "range": [-10, 120],       # deg for revolute; mm for prismatic; [[a0,a1],[d0,d1]] for cylindrical
        "value": 30,               # as-built joint value (must be inside range)
    },
]

STATES = {
    "closed": {"elbow": 0},
    "open": {"elbow": 90},
}

MOTIONS = {
    "open_close": {
        "duration": 3.0,
        "ease": "cubic",           # linear | cubic
        "keys": [
            {"t": 0.0, "state": "closed"},
            {"t": 1.5, "state": "open"},
            {"t": 3.0, "state": "closed"},
        ],
    },
}
```

- **Part colors are part of the contract**: every part gets a color in code via `result.add(part, name="base", color=cq.Color(...))` (verified `cq.Color` accepts `(r,g,b)` floats, names like `"red"`, or hex like `"#ff8800"`; stored on the assembly object and exported into GLB materials). The skill instructs sensible semantic colors (e.g. neutral gray grounded frame, accent colors for moving parts). User overrides from the UI are stored separately (see §4.7) so code stays canonical.
- Simplicity: parts are direct children of the root assembly (flat) for v1; nested sub-assemblies can come later (CadQuery supports them; FK needs parent-chain composition).
- `JOINTS`/`STATES`/`MOTIONS` are optional; if `result` is a Workplane/Shape or an Assembly with no JOINTS → existing single-part/static behavior (GLB keeps names if assembly).
- Static multi-body designs (no motion) can still use union/Compound as today; only *moving* mechanisms need the assembly contract.
- Part names: snake_case, unique, non-empty; they become GLB node names / STEP product names.
- No loops (cycles) in v1: parent→child must form a forest; a cycle is a warnings/validation error (matches text-to-cad's refusal to pose loops). Fixed parts can either be merged as one link (via `"type": "fixed"` joints) or simply left as un-jointed roots (ground).

**Why world-space origin/axis (not part-local):** matches build123d/text-to-cad practice and today's CadQuery code (parts already modelled in world coordinates); LLM can compute axis coordinates directly (e.g. hinge along the top edge). CadQuery parts are not positioned via separate `loc`s in our convention, so world coords are the natural frame; the runner converts to link-frame pair frames.

### 4.2 Runner / `assembly.py` (backend/cad-server/executor)

New module `executor/src/assembly.py` (add to `Dockerfile` COPY). Responsibilities:

1. **Detect modes** (`runner.py`):
   - `result` is `cq.Assembly` (or dict with `assembly`) → assembly path; `JOINTS = RESTRICTED_GLOBALS.get("JOINTS", [])`, `STATES`, `MOTIONS`.
   - else Workplane/Shape → existing path (but let GLB export keep an Assembly's names if someone passes assembly? handled above).
2. **Read assembly tree**: recursively collect named part occurrences, colors, and as-built world transforms `W_i` (4×4 from `Location` chain; `cq.Location` wraps OCP `gp_Trsf`; convert to numpy/pure-Python matrix). For flat assemblies with identity locs, `W_i = I`; geometry already in world coords. (Use `asm.objects` / `asm.children` — check exact attribute; `Assembly.objects` is dict name→Assembly, `children` list.)
3. **Validate**:
   - each part name unique, matches a declared part; joints reference existing parent/child; parent≠child; no duplicate joint names; type valid; origin/axis 3 finite numbers, axis non-zero; range numeric lo≤hi; value finite & within range; `cylindrical` supports `[[angle lo,hi],[dist lo,hi]]` + value pair or simple pair forms (define once).
   - build graph: each child may have at most one parent moving joint; detect cycles/loops → warning + mark poses unposable (or hard error in v1); multiple roots = ground.
4. **Compute kinematics JSON** (same shape as text-to-cad `block()`):
   - **Links**: one link per rigid group (union-find over `"fixed"` joints / same root); ground link = all roots merged. Each link has `name` (first member's part name), `instances` = list of part names (we use names instead of integer indices; viewer maps GLB node names), `matrix` = as-built world 4×4 column-major of the link's first member.
   - **Joint frame**: `F` = 4×4 with origin `origin`, Z = normalized `axis`, X = deterministic perpendicular (e.g. pick global up unless parallel, then global X), Y = Z×X.
   - For joint parent link `L1` (world matrix `W_p` of parent at built) and child link `L2` (built world `W_c`):
     - `item_1 = inv(W_p) · F`
     - `item_2 = inv(W_c) · F · M(value)` (so at `v = value`, `link2 = link1 · item_1 · M(v) · item_2⁻¹` equals built `W_c`)
     - pair `{label: name, type, links: [idx1, idx2], frames: [col(item_1), col(item_2)], limits: [[lo, hi], ...], units: ["deg"] or ["mm"]}`
     - `asBuilt[name] = [value]` (or pair values for cylindrical)
   - **configurations** = STATES normalized to `{joint: [values]}`; **motions** = MOTIONS normalized `{duration, ease, keys: [{t, configuration}|{t, values}]}`.
   - `loop` list + `warnings` list.
   - **`parts` manifest** (also emitted for single-part models, or at least for assemblies): per named part `{name, color: "#rrggbb", volume, surface_area, bbox: {min, max, size}, center_of_mass, solids, valid}` computed from the part's own solid(s) (`part.obj`/`toCompound`), not the whole assembly. This powers the right-panel part list, click-to-select, and per-part volume/dimension readout without any extra client geometry math. Emitted as `parts.json` (and/or inside `kinematics.json`).
5. **Exports**:
   - STEP: `asm.export(str(STEP_PATH), "STEP")` (names preserved; static placements).
   - STL: `asm.export(str(STL_PATH), "STL")` or `cq.exporters.export(asm.toCompound(), ...)` (single mesh; as-built pose).
   - GLB: `asm.export(str(GLB_PATH), "GLTF")` — preserves named nodes, hierarchy, colors. **Do not wrap in a single "model" node.** If motions exist: bake glTF animation clips (phase 4; adapt `export/motion.py` + JSON/BIN GLB patch; or first ship without clips and let the viewer play states live).
6. **Validation/inspection/snapshots on assemblies**:
   - Work on `compound = asm.toCompound()` (a `cq.Compound`, a Shape): volume = sum solids; `BoundingBox` etc.; `is_valid` per solid; `inspect_geometry` adapted to accept Workplane/Shape/Assembly/Compound and report `parts`: `[{name, volume, valid, bbox}]` plus environment. Avoid `.val()` on Compound.
   - `render_snapshots` SVG: pass compound/shape (verify `cq.exporters.export(compound, svg)` works) or loop parts.
   - PNG/dim views already STL-based → works.
   - Write `kinematics.json` into job dir; executor returns it.
7. **Pose export (optional, later)**: could support `POSES` or export each state as separate snapshot/STEP; not required for v1.

### 4.3 cad-server FastAPI

- `executor.py`: read `kinematics.json` → `result["kinematics"]`.
- `main.py`: include `kinematics` in `/execute` and `/update-params` responses (and maybe `/inspect`). Bump version `0.4.0` and update integration test. Keep `glb_base64` as today (now hierarchical/animated).

### 4.4 AI server / pipeline

- **No LLM JSON schema change needed** if joints/states/motions live in the Python code (`JOINTS`, `STATES`, `MOTIONS`) — parameters/description/tags untouched. `result` may be `cq.Assembly`.
- `generate.ts`:
  - add `kinematics` to `CadResult` and pass it through `done` SSE (and best-effort path), `inspection` SSE optional.
  - include kinematics warnings/errors in repair feedback (`GEOMETRY_FEEDBACK`) so the LLM fixes bad joint declarations (axis zero, child missing, value out of range, cycle).
  - session message metadata can include `kinematics`? Not needed if stored as artifact; but for live state add to done payload.
  - `handleUpdateParams` returns `kinematics` too (parameter changes can affect joint range/value if driven by params).
- **Skill changes** (critical — currently forbids the feature):
  - `SKILL.md`: rule 1/7 → allow `cq.Assembly` for mechanisms; document `JOINTS`/`STATES`/`MOTIONS` schema + part naming + world-space axis/origin + as-built value; keep Workplane/Compound for single/static parts; update "Output Format" example (unchanged JSON) and sandbox contract.
  - `references/assembly-patterns.md`: rewrite: static multi-part → union/compound; moving mechanism → `cq.Assembly` + joints; joint types/ranges; states/motions; loops unsupported; no fusing moving parts.
  - `examples/assemblies.md`: add working examples (hinged lid, sliding drawer, maybe crank) that pass `test_skill_docs.py`.
  - optional new `references/assembly-kinematics.md` (or fold into assembly-patterns) and add to `ALL_REFERENCES` in `lib/loader.ts` + SKILL.md catalog.
  - Update `test_skill_docs.py` sandbox: accept `result` being `cq.Assembly` (export via `export()` + `toCompound()` volume), expose `JOINTS`/`STATES`/`MOTIONS` globals (they are just assignments; no new builtins needed).
- **Persistence**:
  - Add artifact kind `kinematics` (filename `kinematics.json`, contentType `application/json`, isBase64 false) to `services/artifacts.ts` (`ArtifactKind`, `ARTIFACT_FILES`, `ARTIFACT_KINDS`, `buildArtifactInputs` payload `kinematics?: object`), `models.routes.ts` (`ARTIFACT_LABELS`, destructure from body, pass to `buildArtifactInputs`, include in `completeModelVersion` metadata if desired), `modelContents.ts` (`fetchModelContents` returns parsed `kinematics` for B2; legacy 0G branch skip/undefined), `serialize.ts` (if stored as row column; artifact-only approach needs no DB migration because `artifacts` JSON accepts any key) — verify `isArtifactKind`/`exportManifest` work automatically (manifest reads `ARTIFACT_FILES`). Optionally a small `saved_models.kinematics jsonb` column migration if we want it in iteration list metadata — not required for v1.
  - `upload-to-0g` accepts `kinematics` in body (frontend sends it).
  - `/api/models/:id/contents` already calls `fetchModelContents` → returns `kinematics`; `/session/:sessionId/latest` too.
  - `export.routes.ts` zip includes `kinematics.json` + GLB automatically via manifest; export section can list GLB.
- **Frontend**:
  - Types: add `ArtifactKind 'kinematics'`, `KinematicsDoc` types (Link/Pair/AsBuilt/Configuration/Motion), `IterationContents.kinematics`, `Message.kinematics?`, `DoneData` fields.
  - `useGeneration.ts` / `useAppStore.ts`: store `kinematics` and a `glbObjectUrl` (from `glbBase64`) alongside STL; pass `kinematics` to upload; reset on new chat; hydrate on session load (`useChatSessions.ts`).
  - `useModelStorage.ts`: include `kinematics` in upload body.
  - `useIterations.ts`: preview/restore fetch contents incl. `kinematics` + `glbBase64`; build GLB blob URL for preview; set kinematics.
  - **New `src/lib/kinematics.ts`** (port of text-to-cad `xbfKinematics.js` subset, MIT attribution):
    - `poseValues(kin, pose)`: asBuilt defaults; state name or `{joint: value}` override; validate limits.
    - `pairMotion(type, values)`, `linkPlacements(kin, values)` (BFS from ground over pairs), `posedMatrices(kin, values)` / or `linkDeltas(kin, values)` = placementNow · placementAsBuilt⁻¹ per link.
    - `poseControls(kin)`: one slider per value of each pair; min/max from limits, default ±180° / ±50 mm or 360/100 span from bounded side, unit labels.
    - `jointsAtTime(kin, motion, t)`: key interpolation (linear or smoothstep cubic) between resolved key values; wrap time for loop.
  - **Viewer** `components/cad/GLBModel.tsx` + `PreviewPanel.tsx` integration:
    - Use `GLTFLoader` via `useLoader(GLTFLoader, glbUrl)` when `kinematics` exists (or always if GLB available; keep STL fallback). Extract named nodes into a map; store base local matrices; clone scene per URL (avoid mutation of cached loader result).
    - On pose change (sliders/state/motion frame): compute link deltas from `kinematics.ts`; for each link apply `delta` to each instance's node local matrix (v1 flat: delta · baseLocal). Respect root's -90° X rotation — node locals are in CadQuery frame, so delta in CadQuery frame works (verify visually; see §2.1).
    - Center/scale handling like STLModel: compute world bbox of the whole scene at rest and offset a wrapper `<group position={-center}>`; report bounds/box size to `PreviewPanel` for axis lines and camera fit; don't modify geometry.
    - Rendering: use GLB materials/vertex colors (colors come from `cq.Color`); maybe add `flatShading`/DoubleSide as needed; fit camera once.
    - **PosePanel UI** (new component or inside panel): "Joints" section — sliders (value readout + unit), named states buttons/dropdown, Reset, play/pause per motion (duration/ease) + loop, warnings. Keep components small and consistent with existing panel styling (`InspectPanel` etc.).
  - `ExportSection.tsx`: add GLB download (base64 local, artifact URL, legacy root hash 0G) — it's already generated/stored; optionally add `kinematics.json` download; maybe label "GLB (animated)" when motions exist.
  - Motion playback: `useFrame`-driven time state (or `requestAnimationFrame`) applying FK per frame; playback in viewer only; GLB clip baking is backend phase 4 (needed for "download animated GLB" / external viewers).
- **Tests**:
  - Python unit tests for `assembly.py`: frames math (hinge, slider, cylindrical), as-built/limit validation, cycle detection, links/ground, output JSON shape; no docker needed.
  - `tests/backend/cad-server/integration/test_cad_server.py`: execute a 2-part hinge + slider; assert `kinematics.pairs`, links, `has_glb`, GLB node names via tiny GLB JSON parser, STEP PRODUCT names include parts; update version assertion.
  - Update `test_skill_docs.py` for assembly blocks.
  - TS vitest for `artifacts` adding kinematics kind, `serialize`/`fetchModelContents` if changed, and frontend `kinematics.ts` FK math (golden tests mirroring Python).
  - `tests/backend/integration/test_pipeline.py` end-to-end if it mocks SSE.

### 4.5 Colors, per-part selection & per-part inspection (UI + code)

Requirements: colors authored in code, editable from the **right-hand panel** per part, and editable/readable in the **3D viewport** by clicking a part (volume + dimensions for that part only).

**A. Code side (source of truth for base colors)**
- LLM sets part colors on the assembly: `result.add(arm, name="arm", color=cq.Color(0.85, 0.35, 0.2))` (or hex string `"#d95a33"`, or named color).
- Skill doc: add a "Colors" rule — every part in a multi-part model gets a distinct, meaningful color; ground/frame part neutral gray; avoid colors too close to background `#171717`; colors are optional for single-part models (default gray).
- Runner extracts each part's color (`assembly.objects[name].color.toTuple()` → hex `#rrggbb`) into the `parts` manifest; GLB export writes the colors as glTF materials automatically (`exportGLTF` uses XCAF colors — verified nodes carry materials).
- User color overrides never rewrite the code; they are stored as a per-part `appearance` map `{partName: "#rrggbb"}` (design state) and applied on top of base colors. Optional "reset to code color" restores the extracted base color.

**B. Parts manifest (runner → API → frontend)**
- Runner writes `parts.json` (artifact kind `parts`, plus/or included in `kinematics.json`): per part `{name, color, volume, surface_area, bbox{min,max,size}, center_of_mass, solids, valid}`.
- For single-solid models emit one entry (`name: "result"` / part node name) so the Info card still works.
- `cad-server` passes `parts` through in `/execute`, `/update-params`; stored as artifact alongside `kinematics`.

**C. Viewer rendering & picking (`PreviewPanel` / `GLBModel`)**
- GLB materials render the extracted/base colors; if `appearance[partName]` exists, override the material color (keep original material for reset; use `material.color.set(hex)` + maybe `emissive` highlight on select).
- **Click-to-select**: R3F pointer events on GLB meshes (`onClick`, `onPointerMissed` clears). Each mesh maps to its part name via its node name/`userData` (walk up to nearest named part node). Selected part gets a highlight (emissive tint or outline) and its node/material tracked.
- **Viewport info card**: when a part is selected, show a floating glass card (top/bottom-left of viewport, pointer-events auto) with:
  - part name + color picker (`<input type="color">` or swatch popover with a small palette) — editing updates `appearance[partName]` immediately;
  - `Volume: N mm³`, `Bounding box: X × Y × Z mm`, `Surfaces/Solids` / validity;
  - optional "Reset color" button.
  - Clicking background / Esc clears selection.
- Selection state lives in app store (`selectedPart`, `partColors` / overrides) so the right panel and viewport stay in sync; previewed iterations use their own `parts` + `appearance`.

**D. Right panel ("Parts" section in `InspectPanel`)**
- New collapsible `Parts` section (near Inspect/Parameters/Export):
  - list of parts with color swatch button per row → opens color picker (native `<input type="color">` styled, or palette popover) → sets override for that part;
  - clicking row selects the part in the viewport (and scrolls/highlights it);
  - shows per-part `volume` and maybe small bbox dims right in the row/secondary line; overall parts count;
  - optional visibility toggle (eye) to isolate/hide parts for inspecting a mechanism (nice-to-have; can be Phase 5).
- Mirrors preview iteration state like the other sections (`pv ? pv.parts / pv.appearance : store.parts / store.appearance`).

**E. Persistence & exports**
- Store `appearance` overrides with the version (new artifact `appearance.json` or merged into `parts.json`; new `PART_COLORS`-style payload field through `/upload-to-0g`, `fetchModelContents`, `serialize`). For live edits, keep in app state + save/upload path; optional small endpoint to patch the current version's appearance if we want instant persistence without a new version (implementation detail).
- **Colored exports**: GLB download gets colors for free from GLB materials (plus overrides applied client-side if we export from viewer, or backend re-run with `color_overrides` passed to the runner). For **STEP with colors**, CadQuery's assembly export writes colors from assembly object colors → re-run the code with `color_overrides` in the job config (new optional field on `/execute`/`/update-params`) so runner applies overrides before `asm.export(..., "STEP")`; this yields a colored STEP without editing the code. UI: ExportSection GLB button + colored STEP when overrides exist.

### 4.6 Phased milestones

1. **Phase 0 — Spike (prove pipeline):** `assembly.py` + runner assembly branch for 2-part hinge; **colored GLB named nodes** + `kinematics` + `parts` JSON; cad-server returns it; minimal frontend GLB viewer + one slider + click-select part info card + color picker. (Validates CadQuery GLB node-frame assumptions and picking in the browser.)
2. **Phase 1 — Runner/cad-server correctness:** full assembly export (STEP assembly with colors, STL compound, validation/inspection/parts manifest, snapshots), joints (revolute/prismatic/cylindrical/fixed), states; `color_overrides` support in runner; validation/warnings; tests.
3. **Phase 2 — Viewer, pose & parts UI:** `kinematics.ts` FK, `GLBModel` with picking/materials, `PosePanel` sliders/states/reset, `Parts` right-panel section (color picker per part, row→select), viewport part info card (volume/dims/color), GLB download; iteration preview/restore includes parts + appearance.
4. **Phase 3 — AI pipeline + persistence:** skill/prompt updates + examples (including color guidance), repair feedback for kinematics warnings, SSE/pass-through, upload/contents artifacts `kinematics` + `parts` + `appearance`, types/hooks hydration, export manifest; tests.
5. **Phase 4 — Motion:** motions playback in viewer; baked animated GLB in backend (adapt `export/motion.py` + GLB animation patch, MIT attribution); optional posed snapshots.
6. **Phase 5 — Optional/later:** couplings (gear/rack-pinion/screw ratios, virtual pinion), interference checks over joint ranges (`_internal/interference.py` pattern), posed vision snapshots, part visibility/isolate, loops via external solver (OndselSolver/SolveSpace separate process), URDF/MJCF export.

### 4.7 Risks / gotchas

- **`result.val()` assumptions everywhere**: Assembly/Compound have no `.val()`; every consumer (validation, inspector, snapshot) must normalize shape vs compound.
- **GLB coordinate conversion**: CadQuery writes a root node rotated -90° about X (Z-up→Y-up); children local transforms stay in CadQuery coordinates (verified). FK deltas in CadQuery frame work when applied to child local matrices; revisit if nested assemblies.
- **Centering**: STLModel translates geometry by -center; GLB viewer must handle centering without corrupting per-node FK deltas (wrap in offset group, don't translate geometry/nodes).
- **Dockerfile explicit COPY list** — new `assembly.py` must be added or the container won't see it.
- **Skill tests** (`test_skill_docs.py`) run python blocks in the same restricted sandbox and require `.val()`; must be updated alongside the skill text.
- **Legacy 0G path** has fixed root-hash columns (`root_hash_code/stl/step/glb/dim_views`); new `kinematics` artifact works via B2 receipts JSON (current writes) without a DB migration; legacy 0G rows simply have no kinematics (static fallback).
- **`cg.Assembly.save` deprecation**: use `Assembly.export(path, "STEP"|"GLTF"|"STL")`.
- **STEP/STL motion expectation**: only GLB/viewer animate; document clearly in UI (e.g. GLB button = animated-capable; STEP = static assembled parts).
- **Vision/repair loop** sees only as-built PNG snapshots; joint errors should be surfaced textually via kinematics warnings (and optionally render a posed snapshot later).
- **Contact vs overlap**: separate parts touching is normal; don't flag touching as invalid; only add interference checks deliberately (and allow intentional fits, as text-to-cad does).
- **LLM reliability**: world-space axis/origin values are the main error source (text-to-cad warns when joint axis is far from part). Add validation + repair feedback; examples should demonstrate computing axis/origin from geometry helpers.
- **Color/picking gotchas**: clone GLB materials per instance (or restore on unmount) so user color overrides don't leak across iterations/previews; convert CadQuery `Color.toTuple()` RGBA to sRGB hex for `<input type="color">`; when centering the model with a wrapper group, raycasting still works (three uses world matrices), but the part→node name map must be built from `scene.traverse` after load and refreshed when a different GLB URL loads; keep single-part STL path gray/unchanged; if a model has `parts` but no `kinematics` (static assembly), still show color + per-part info via the same manifest/picking.

---

## 5. References & sources

- text-to-cad repo: https://github.com/earthtojake/text-to-cad (MIT). Local sparse clone at `%TEMP%/ttc_repo` (packages/cad, packages/core/src, packages/ui/src, skills/cad, docs, models/assemblies/src/parallel_jaw_gripper) and downloaded reference docs in `%TEMP%/ttc/`.
  - `packages/cad/src/cad/engine/mechanism.py`, `animations.py`, `export/motion.py`, `export/animation.py`, `export/glb.py`
  - `packages/core/src/lib/xbf/xbfKinematics.js`, `xbfMotion.js`
  - `packages/ui/src/renderers/xbf/XbfPositionSection.jsx`, `packages/ui/src/renderers/glb/useGlbAnimation.js`
  - `skills/cad/references/kinematics.md`, `animation.md`
  - `models/assemblies/src/parallel_jaw_gripper/parallel_jaw_gripper.py`, `planetary_gear_assembly/...`, `motorcycle_shock_absorber/...`
  - `packages/cad/src/cad/_internal/interference.py`
- build123d joints: https://github.com/gumyr/build123d (`src/build123d/joints.py`, Apache-2.0), docs https://build123d.readthedocs.io/en/stable/how_to/joints.html
- CadQuery assembly/solver (local venv): `backend/cad-server/.venv/Lib/site-packages/cadquery/assembly.py` and `occ_impl/solver.py` (v2.8.0); docs https://cadquery.readthedocs.io
- FreeCAD Assembly workbench: https://wiki.freecad.org/Assembly_Workbench (built-in since 1.0, uses OndselSolver; LGPL-2.1)
- OndselSolver: https://github.com/Ondsel-Development/OndselSolver (LGPL-2.1; archived Mar 2025; multibody dynamics/constraints)
- SolveSpace / libslvs: https://github.com/solvespace/solvespace (GPL-3.0); Python wrapper `slvs` https://pypi.org/project/py_slvs/
- MuJoCo: https://mujoco.org (Apache-2.0); URDF; kinpy https://github.com/neka-nat/kinpy; pylinkage https://github.com/HugoFara/pylinkage (MIT)
- OCCT STEP AP242 limitations: https://dev.opencascade.org/content/step-ap242-support; text-to-cad kinematics.md note that OCCT cannot write AP242 kinematics.
- Open-source CAD→MuJoCo mate-graph tool: https://github.com/cnrobbins/modeling-tools
