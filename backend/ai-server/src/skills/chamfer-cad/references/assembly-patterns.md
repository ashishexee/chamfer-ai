# Multi-Body, Assemblies & Mechanisms

Pick the pattern from what the user asked for:

| Situation | Pattern |
|-----------|---------|
| One part, or several parts that fuse into one solid | single `result` Workplane (`.union()` positioned solids) |
| Static separate parts (no motion), no per-part identity needed | Compound with a clearance gap ≥ 0.1 mm |
| Multiple parts with names/colors, or **any parts that move relative to each other** | `result = cq.Assembly(...)` + `JOINTS` (and optional `STATES` / `MOTIONS`) |

## Pattern 1: Union of Positioned Solids

Parts that touch/overlap and are one rigid body: build each, position it, fuse.

```python
import cadquery as cq

base = cq.Workplane("XY").box(40, 20, 10)
boss = cq.Workplane("XY").cylinder(12, 4).translate((10, 0, 5 + 6 - 1))
result = base.union(boss)
```

Helper functions + loops for repeated features:

```python
import cadquery as cq

def make_post(height, diameter):
    return cq.Workplane("XY").cylinder(height, diameter / 2).translate((0, 0, height / 2))

plate = cq.Workplane("XY").box(60, 30, 5)
result = plate
for x in (-20, 0, 20):
    result = result.union(make_post(15, 6).translate((x, 0, 2.5 - 1)))
```

## Pattern 2: Compound for Static Separate Parts

Parts that must remain distinct but do **not** move relative to each other. Keep a
clearance gap ≥ 0.1 mm so touching faces don't fuse, then compound them:

```python
import cadquery as cq

part_a = cq.Workplane("XY").box(10, 10, 10)
part_b = cq.Workplane("XY").box(5, 5, 5).translate((20, 0, 0))

result = cq.Workplane("XY").newObject(
    [cq.Compound.makeCompound([part_a.val(), part_b.val()])]
)
```

## Pattern 3: Moving Assembly (the mechanism contract)

Use this for hinges, lids, sliders, grippers, cranks, arms — anything where parts
move relative to each other. The model returns `result = cq.Assembly(...)` and
declares top-level `JOINTS` (optional `STATES`, `MOTIONS`).

**Hard rules**

1. **Each part is a separate solid built in its as-built world position** and added
   directly to the root assembly with `result.add(part, name="snake_case", color=cq.Color(...))`.
2. **No nested sub-assemblies** — every part is a direct child of the root assembly.
3. **World coordinates**: `origin` and `axis` in `JOINTS` are in the same world
   coordinates you built the parts in (not part-local).
4. **Tree only**: each moving joint has one `parent` (stays) and one `child`
   (moves). A child may have only one parent joint; **no loops/cycles**.
5. **As-built value** (`value`) must be inside `range`; it is the pose shown in the
   default view and the STL/STEP exports.
6. **Never fuse** moving parts; keep a small running clearance between mating
   features so parts don't intersect.
7. **Colors**: give every part a distinct, meaningful color (`"#rrggbb"`, a named
   color, or RGB floats). The UI lets users recolor parts later.

**Joint types**

| `type` | Motion | `value` | `range` | `units` |
|---|---|---|---|---|
| `revolute` | rotation about `axis` | angle (deg) | `[min_deg, max_deg]` | `deg` |
| `prismatic` | translation along `axis` | distance (mm) | `[min_mm, max_mm]` | `mm` |
| `cylindrical` | rotation + translation along `axis` | `[angle, distance]` | `[[a0, a1], [d0, d1]]` | `deg`, `mm` |
| `fixed` | no motion (rigidly joined to parent) | — | — | — |

`STATES` = named poses: `{state_name: {joint_name: value}}`.
`MOTIONS` = clips: `{name: {duration, ease: "linear"|"cubic", keys: [{t, state: ...}|{t, values: {joint: value}}]}}`
with the first key at `t = 0`, times strictly increasing, last key `t <= duration`.

### Example: hinged lid (revolute)

```python
import cadquery as cq

box_length = 100.0   # [40:5:200]
box_width = 60.0     # [30:5:150]
box_height = 40.0    # [15:5:120]
lid_thickness = 4.0  # [2:1:12]
hinge_angle = 0.0    # [0:1:110]

# As-built world coordinates: box body sits between z = 0 and z = box_height,
# the lid lies flat on top (z = box_height .. box_height + lid_thickness),
# hinged along the back edge (y = -box_width/2 + lid_thickness/2, z = box_height).
body = (
    cq.Workplane("XY")
    .box(box_length, box_width, box_height)
    .translate((0, 0, box_height / 2))
    .faces(">Z")
    .workplane()
    .rect(box_length - 2 * lid_thickness, box_width - 2 * lid_thickness)
    .cutBlind(-box_height + lid_thickness)
)
lid = (
    cq.Workplane("XY")
    .box(box_length, box_width, lid_thickness)
    .translate((0, 0, box_height + lid_thickness / 2))
)

result = cq.Assembly(name="hinged_box")
result.add(body, name="body", color=cq.Color("#5b6770"))
result.add(lid, name="lid", color=cq.Color("#c97b3d"))

JOINTS = [
    {
        "name": "hinge",
        "type": "revolute",
        "parent": "body",
        "child": "lid",
        "origin": [0, box_width / 2, box_height],
        "axis": [1, 0, 0],
        "range": [0, 110],
        "value": hinge_angle,
    }
]

STATES = {"closed": {"hinge": 0}, "open": {"hinge": 95}}

MOTIONS = {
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
```

### Example: sliding drawer / jaw (prismatic)

```python
import cadquery as cq

rail_length = 80.0   # [40:5:200]
rail_width = 30.0    # [15:5:100]
rail_height = 8.0    # [4:1:30]
jaw_width = 20.0     # [8:1:80]
jaw_height = 12.0    # [4:1:40]
stroke = 25.0        # [5:1:100]
start = 0.0          # [0:1:25]

base = cq.Workplane("XY").box(rail_length, rail_width, rail_height)
jaw = (
    cq.Workplane("XY")
    .box(jaw_width, rail_width, jaw_height)
    .translate((-rail_length / 2 + jaw_width / 2, 0, rail_height / 2 + jaw_height / 2))
)

result = cq.Assembly(name="slider")
result.add(base, name="rail", color=cq.Color("#7a828a"))
result.add(jaw, name="jaw", color=cq.Color("#d95a33"))

JOINTS = [
    {
        "name": "slide",
        "type": "prismatic",
        "parent": "rail",
        "child": "jaw",
        "origin": [0, 0, rail_height],
        "axis": [1, 0, 0],
        "range": [0, stroke],
        "value": start,
    }
]

STATES = {"in": {"slide": 0}, "out": {"slide": stroke}}
```

## Validation errors you may see (and how to fix)

- `joint 'x' child 'y' is not a part in the assembly` — the `name` passed to
  `result.add(...)` must match `parent`/`child` exactly.
- `joint 'x' value [...] is outside its range` — put `value` within `range` (the
  as-built pose).
- `joint graph contains a cycle/loop` — only trees are supported; re-root the
  joints so each child has one parent.
- `nested sub-assembly ... is not supported` — add every part directly to the
  root assembly instead of creating a sub-`cq.Assembly`.
- `part 'x' has no single solid result` — call `.val()`-compatible single-solid
  pipelines or wrap multi-solid parts: build each part as one Workplane solid.

## Common Mistakes

- Building parts at the origin and forgetting that `origin`/`axis` are world
  coordinates — position the geometry where it belongs, or transform the axis
  accordingly.
- Fusing moving parts with `.union()` and then trying to attach joints — they must
  stay separate solids in the assembly.
- Using a prismatic axis that doesn't match the intended slide direction — the
  value moves the child along `axis` from the as-built position.
- Reusing part names (`result.add(a, name="part")` twice) — names must be unique.
- Forgetting colors on multi-part assemblies — assign a distinct color per part.
