"""Assembly / kinematics support for the CadQuery sandbox.

A model may return a ``cq.Assembly`` of named parts (built in their as-built
world coordinates) and declare mechanism data as plain top-level globals:

    JOINTS = [
      {"name": "elbow", "type": "revolute",   # revolute | prismatic | cylindrical | fixed
       "parent": "base", "child": "arm",
       "origin": [40, 0, 10], "axis": [0, 0, 1],
       "range": [-10, 120], "value": 30},
    ]
    STATES = {"open": {"elbow": 90}}
    MOTIONS = {"open_close": {"duration": 3.0, "ease": "cubic",
               "keys": [{"t": 0.0, "state": "closed"}, {"t": 3.0, "state": "open"}]}}

``compute_design`` turns those into the JSON document the viewer and GLB
animation baker consume (modelled on text-to-cad's mechanism block):

* ``parts``       per-part name, colour, volume, bbox and validity
* ``kinematics``  links / pairs (with frames) / asBuilt / configurations / motions
* ``appearance``  user colour overrides (always empty from the runner)

Every pair's placement formula is ``link2(v) = link1 * item_1 * M(v) * item_2^-1``
with ``M`` a Z rotation (revolute deg), Z translation (prismatic mm), both
(cylindrical) — matching the text-to-cad / AP242 convention.
"""

from __future__ import annotations

import json
import math
import re
from typing import Any

import numpy as np

DEFAULT_COLOR = "#a8a8a8"
_HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
JOINT_TYPES = ("revolute", "prismatic", "cylindrical", "fixed")
_UNITS = {
    "revolute": ["deg"],
    "prismatic": ["mm"],
    "cylindrical": ["deg", "mm"],
}
_DOFS = {"revolute": 1, "prismatic": 1, "cylindrical": 2, "fixed": 0}


class AssemblyError(ValueError):
    """A malformed assembly / joint declaration, named for repair feedback."""


# ── colours ───────────────────────────────────────────────────────────────


def color_to_hex(color: Any) -> str:
    if color is None:
        return DEFAULT_COLOR
    try:
        tup = color.toTuple() if hasattr(color, "toTuple") else tuple(color)
    except Exception:
        return DEFAULT_COLOR
    if len(tup) < 3:
        return DEFAULT_COLOR
    rgb = []
    for c in tup[:3]:
        v = float(c)
        if v <= 1.0:
            v *= 255.0
        rgb.append(max(0, min(255, int(round(v)))))
    return "#{:02x}{:02x}{:02x}".format(*rgb)


def apply_color_overrides(asm: Any, overrides: Any) -> dict[str, str]:
    """Validate and apply ``{part_name: "#rrggbb"}`` overrides to an assembly."""
    import cadquery as cq

    if overrides is None:
        return {}
    if not isinstance(overrides, dict):
        raise AssemblyError("color_overrides must be an object mapping part names to #rrggbb colours")
    part_names = {p["name"] for p in extract_parts(asm)}
    applied: dict[str, str] = {}
    for name, value in overrides.items():
        if not isinstance(name, str) or name not in part_names:
            raise AssemblyError(f"color override names unknown part {name!r}; parts are {sorted(part_names)}")
        if not isinstance(value, str) or not _HEX_RE.match(value):
            raise AssemblyError(f"color override for {name!r} is not a #rrggbb colour: {value!r}")
        hex_value = value.lower()
        asm.objects[name].color = cq.Color(hex_value)
        applied[name] = hex_value
    return applied


# ── matrix helpers (4x4 numpy, row-major; exported as column-major) ────────


def _loc_matrix(loc: Any) -> np.ndarray:
    if loc is None:
        return np.eye(4)
    wrapped = getattr(loc, "wrapped", loc)
    trsf = wrapped.Transformation() if hasattr(wrapped, "Transformation") else wrapped
    m = np.eye(4)
    for row in range(3):
        for col in range(4):
            m[row, col] = trsf.Value(row + 1, col + 1)
    return m


def _entry_world(entry: Any) -> np.ndarray:
    """World placement of an assembly entry (root -> ... -> entry)."""
    chain = []
    node = entry
    while node is not None:
        chain.append(node)
        node = getattr(node, "parent", None)
    m = np.eye(4)
    for node in reversed(chain):
        m = m @ _loc_matrix(getattr(node, "loc", None))
    return m


def _col(matrix: np.ndarray) -> list[float]:
    return [float(v) for v in matrix.T.ravel()]


def _invert_rigid(m: np.ndarray) -> np.ndarray:
    r = m[:3, :3]
    t = m[:3, 3]
    out = np.eye(4)
    out[:3, :3] = r.T
    out[:3, 3] = -(r.T @ t)
    return out


def _rotation(axis: int, degrees: float) -> np.ndarray:
    a = math.radians(degrees)
    c, s = math.cos(a), math.sin(a)
    m = np.eye(4)
    i, j = [(1, 2), (2, 0), (0, 1)][axis]
    m[i, i], m[i, j], m[j, i], m[j, j] = c, -s, s, c
    return m


def pair_motion(kind: str, values: list[float] | tuple[float, ...]) -> np.ndarray:
    """``M(v)``: the motion a pair value applies between its two frames."""
    if kind == "revolute":
        return _rotation(2, float(values[0]))
    if kind == "prismatic":
        m = np.eye(4)
        m[2, 3] = float(values[0])
        return m
    if kind == "cylindrical":
        m = _rotation(2, float(values[0]))
        m[2, 3] = float(values[1])
        return m
    if kind == "spherical":
        return _rotation(0, float(values[0])) @ _rotation(1, float(values[1])) @ _rotation(2, float(values[2]))
    raise AssemblyError(f"unknown joint type {kind!r}")


def axis_frame(origin: list[float], axis: list[float]) -> np.ndarray:
    """A 4x4 frame at ``origin`` with Z along ``axis`` (X chosen deterministically)."""
    o = np.array([float(v) for v in origin], dtype=float)
    z = np.array([float(v) for v in axis], dtype=float)
    norm = float(np.linalg.norm(z))
    if norm <= 1e-12:
        raise AssemblyError("joint axis must be a non-zero vector")
    z = z / norm
    helper = np.array([1.0, 0.0, 0.0]) if abs(z[0]) < 0.9 else np.array([0.0, 1.0, 0.0])
    x = helper - float(np.dot(helper, z)) * z
    x = x / float(np.linalg.norm(x))
    y = np.cross(z, x)
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, y, z, o
    return m


# ── parts ─────────────────────────────────────────────────────────────────


def extract_parts(asm: Any) -> list[dict[str, Any]]:
    """Per-part manifest for a flat assembly. Rejects nested sub-assemblies (v1)."""
    import cadquery as cq

    parts: list[dict[str, Any]] = []
    seen: set[str] = set()
    for key, entry in asm.objects.items():
        if key == getattr(asm, "name", None) and entry is asm:
            continue
        obj = getattr(entry, "obj", None)
        if obj is None or isinstance(obj, cq.Assembly):
            continue
        if "/" in key:
            raise AssemblyError(
                f"nested sub-assembly {key!r} is not supported; add every part directly to the root assembly"
            )
        if key in seen:
            raise AssemblyError(f"duplicate part name {key!r}")
        seen.add(key)
        try:
            shape = obj.val() if hasattr(obj, "val") else obj
        except Exception as exc:  # Workplane with multiple objects / empty
            raise AssemblyError(f"part {key!r} has no single solid result: {exc}") from exc
        try:
            bb = shape.BoundingBox()
            solids = len(shape.Solids()) if hasattr(shape, "Solids") else 1
            volume = float(shape.Volume())
            area = float(shape.Area())
            valid = bool(shape.isValid())
            com = shape.Center() if hasattr(shape, "Center") else None
            bbox = {
                "min": [round(bb.xmin, 4), round(bb.ymin, 4), round(bb.zmin, 4)],
                "max": [round(bb.xmax, 4), round(bb.ymax, 4), round(bb.zmax, 4)],
                "size": [round(bb.xlen, 4), round(bb.ylen, 4), round(bb.zlen, 4)],
            }
            center = [round(com.x, 4), round(com.y, 4), round(com.z, 4)] if com is not None else None
        except Exception as exc:
            raise AssemblyError(f"part {key!r} geometry could not be inspected: {exc}") from exc
        parts.append(
            {
                "name": key,
                "color": color_to_hex(getattr(entry, "color", None)),
                "volume": round(volume, 3),
                "surface_area": round(area, 3),
                "bbox": bbox,
                "center_of_mass": center,
                "solids": solids,
                "valid": valid,
            }
        )
    if not parts:
        raise AssemblyError("assembly has no named parts; add parts with result.add(part, name='part_name')")
    return parts


# ── joints / states / motions validation ──────────────────────────────────


def _numbers(value: Any, count: int, what: str) -> list[float]:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        vals = [float(value)]
    elif isinstance(value, (list, tuple)):
        vals = []
        for v in value:
            if isinstance(v, bool) or not isinstance(v, (int, float)):
                raise AssemblyError(f"{what} must contain numbers, got {v!r}")
            f = float(v)
            if not math.isfinite(f):
                raise AssemblyError(f"{what} must be finite numbers")
            vals.append(f)
    else:
        raise AssemblyError(f"{what} must be a number or a list of numbers")
    if count >= 0 and len(vals) != count:
        raise AssemblyError(f"{what} takes {count} value{'s' if count != 1 else ''}, got {len(vals)}")
    if any(not math.isfinite(v) for v in vals):
        raise AssemblyError(f"{what} must be finite numbers")
    return vals


def _parse_limits(kind: str, raw: Any, label: str) -> list[list[float]]:
    dofs = _DOFS[kind]
    if dofs == 1:
        if raw is None:
            return [[None, None]]  # type: ignore[list-item]
        if isinstance(raw, (list, tuple)) and len(raw) == 1 and isinstance(raw[0], (list, tuple)):
            raw = raw[0]
        if not isinstance(raw, (list, tuple)) or len(raw) != 2:
            raise AssemblyError(f"joint {label!r} range must be [min, max]")
        lo, hi = raw
        if isinstance(lo, bool) or isinstance(hi, bool) or not isinstance(lo, (int, float)) or not isinstance(hi, (int, float)):
            raise AssemblyError(f"joint {label!r} range must be numeric [min, max]")
        if float(lo) > float(hi):
            raise AssemblyError(f"joint {label!r} range is inverted: {lo} > {hi}")
        return [[float(lo), float(hi)]]
    # cylindrical: [[angle lo, angle hi], [dist lo, dist hi]]
    if raw is None:
        raise AssemblyError(f"joint {label!r} needs a range of [[angle_min, angle_max], [dist_min, dist_max]]")
    if not isinstance(raw, (list, tuple)) or len(raw) != 2:
        raise AssemblyError(f"joint {label!r} range must be [[angle_min, angle_max], [dist_min, dist_max]]")
    limits = []
    for idx, pair in enumerate(raw):
        if not isinstance(pair, (list, tuple)) or len(pair) != 2:
            raise AssemblyError(f"joint {label!r} range entry {idx} must be [min, max]")
        lo, hi = pair
        if isinstance(lo, bool) or isinstance(hi, bool) or not isinstance(lo, (int, float)) or not isinstance(hi, (int, float)):
            raise AssemblyError(f"joint {label!r} range entry {idx} must be numeric")
        if float(lo) > float(hi):
            raise AssemblyError(f"joint {label!r} range entry {idx} is inverted: {lo} > {hi}")
        limits.append([float(lo), float(hi)])
    return limits


def _within(values: list[float], limits: list[list[float]]) -> bool:
    for v, (lo, hi) in zip(values, limits):
        if lo is not None and v < float(lo) - 1e-9:
            return False
        if hi is not None and v > float(hi) + 1e-9:
            return False
    return True


def _parse_joint(raw: Any, index: int, part_names: set[str]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise AssemblyError(f"JOINTS[{index}] must be an object")
    label = raw.get("name")
    if not isinstance(label, str) or not label.strip():
        raise AssemblyError(f"JOINTS[{index}] needs a non-empty name")
    kind = raw.get("type")
    if kind not in JOINT_TYPES:
        raise AssemblyError(f"joint {label!r} has unknown type {kind!r}; use one of {', '.join(JOINT_TYPES)}")
    parent, child = raw.get("parent"), raw.get("child")
    if not isinstance(parent, str) or parent not in part_names:
        raise AssemblyError(f"joint {label!r} parent {parent!r} is not a part in the assembly; parts are {sorted(part_names)}")
    if not isinstance(child, str) or child not in part_names:
        raise AssemblyError(f"joint {label!r} child {child!r} is not a part in the assembly; parts are {sorted(part_names)}")
    if parent == child:
        raise AssemblyError(f"joint {label!r} connects part {parent!r} to itself")
    if kind == "fixed":
        return {"name": label, "type": kind, "parent": parent, "child": child}
    origin = raw.get("origin")
    axis = raw.get("axis")
    if not isinstance(origin, (list, tuple)) or len(origin) != 3:
        raise AssemblyError(f"joint {label!r} origin must be [x, y, z]")
    if not isinstance(axis, (list, tuple)) or len(axis) != 3:
        raise AssemblyError(f"joint {label!r} axis must be [x, y, z]")
    origin = _numbers(list(origin), 3, f"joint {label!r} origin")
    axis = _numbers(list(axis), 3, f"joint {label!r} axis")
    if float(np.linalg.norm(axis)) <= 1e-12:
        raise AssemblyError(f"joint {label!r} axis must be a non-zero vector")
    limits = _parse_limits(kind, raw.get("range"), label)
    dofs = _DOFS[kind]
    value = raw.get("value", 0 if dofs == 1 else None)
    if value is None:
        raise AssemblyError(f"joint {label!r} needs a value")
    values = _numbers(value, dofs, f"joint {label!r} value")
    if not _within(values, limits):
        raise AssemblyError(
            f"joint {label!r} value {values} is outside its range {limits}"
        )
    return {
        "name": label,
        "type": kind,
        "parent": parent,
        "child": child,
        "origin": origin,
        "axis": axis,
        "limits": limits,
        "units": list(_UNITS[kind]),
        "value": values,
    }


def _normalize_states(states: Any, joints_by_name: dict[str, dict[str, Any]]) -> dict[str, dict[str, list[float]]]:
    if states is None:
        return {}
    if not isinstance(states, dict):
        raise AssemblyError("STATES must be an object mapping state names to {joint: value}")
    out: dict[str, dict[str, list[float]]] = {}
    for name, values in states.items():
        if not isinstance(name, str) or not name.strip():
            raise AssemblyError("state names must be non-empty strings")
        if not isinstance(values, dict):
            raise AssemblyError(f"state {name!r} must map joint names to values")
        normalized: dict[str, list[float]] = {}
        for joint_name, value in values.items():
            joint = joints_by_name.get(joint_name)
            if joint is None:
                raise AssemblyError(
                    f"state {name!r} names unknown joint {joint_name!r}; joints are {sorted(joints_by_name)}"
                )
            vals = _numbers(value, _DOFS[joint["type"]], f"state {name!r} joint {joint_name!r} value")
            if not _within(vals, joint["limits"]):
                raise AssemblyError(
                    f"state {name!r} puts joint {joint_name!r} at {vals}, outside its range {joint['limits']}"
                )
            normalized[joint_name] = vals
        out[name] = normalized
    return out


def _normalize_motions(
    motions: Any,
    joints_by_name: dict[str, dict[str, Any]],
    configurations: dict[str, dict[str, list[float]]],
) -> dict[str, dict[str, Any]]:
    if motions is None:
        return {}
    if not isinstance(motions, dict):
        raise AssemblyError("MOTIONS must be an object mapping motion names to {duration, ease, keys}")
    out: dict[str, dict[str, Any]] = {}
    for name, spec in motions.items():
        if not isinstance(name, str) or not name.strip():
            raise AssemblyError("motion names must be non-empty strings")
        if not isinstance(spec, dict):
            raise AssemblyError(f"motion {name!r} must be an object")
        ease = spec.get("ease", "cubic")
        if ease not in ("linear", "cubic"):
            raise AssemblyError(f"motion {name!r} ease must be 'linear' or 'cubic'")
        keys = spec.get("keys")
        if not isinstance(keys, list) or len(keys) < 2:
            raise AssemblyError(f"motion {name!r} needs at least two keys")
        normalized_keys: list[dict[str, Any]] = []
        last_t = None
        for idx, key in enumerate(keys):
            if not isinstance(key, dict):
                raise AssemblyError(f"motion {name!r} key {idx} must be an object")
            t = key.get("t")
            if isinstance(t, bool) or not isinstance(t, (int, float)) or not math.isfinite(float(t)):
                raise AssemblyError(f"motion {name!r} key {idx} needs a numeric time t")
            t = float(t)
            if t < 0:
                raise AssemblyError(f"motion {name!r} key {idx} has negative time {t}")
            if idx == 0 and abs(t) > 1e-9:
                raise AssemblyError(f"motion {name!r} first key must be at t = 0")
            if last_t is not None and t <= last_t:
                raise AssemblyError(f"motion {name!r} key times must be strictly increasing (got {t} after {last_t})")
            last_t = t
            state_name = key.get("state", key.get("configuration"))
            if state_name is not None:
                if state_name not in configurations:
                    raise AssemblyError(
                        f"motion {name!r} names unknown state {state_name!r}; states are {sorted(configurations)}"
                    )
                normalized_keys.append({"t": t, "configuration": state_name})
            else:
                values = key.get("values")
                if not isinstance(values, dict) or not values:
                    raise AssemblyError(f"motion {name!r} key {idx} needs a state name or non-empty values")
                norm_vals: dict[str, list[float]] = {}
                for joint_name, value in values.items():
                    joint = joints_by_name.get(joint_name)
                    if joint is None:
                        raise AssemblyError(f"motion {name!r} names unknown joint {joint_name!r}")
                    vals = _numbers(value, _DOFS[joint["type"]], f"motion {name!r} joint {joint_name!r} value")
                    if not _within(vals, joint["limits"]):
                        raise AssemblyError(
                            f"motion {name!r} puts joint {joint_name!r} at {vals}, outside its range {joint['limits']}"
                        )
                    norm_vals[joint_name] = vals
                normalized_keys.append({"t": t, "values": norm_vals})
        last_t = float(last_t or 0.0)
        duration = spec.get("duration", last_t)
        if isinstance(duration, bool) or not isinstance(duration, (int, float)) or not math.isfinite(float(duration)):
            raise AssemblyError(f"motion {name!r} duration must be a number")
        duration = float(duration)
        if duration <= 0 or duration < last_t - 1e-9:
            raise AssemblyError(f"motion {name!r} duration {duration} must be > 0 and >= last key time {last_t}")
        out[name] = {"duration": duration, "ease": ease, "keys": normalized_keys}
    return out


# ── design / kinematics ───────────────────────────────────────────────────


class _UnionFind:
    def __init__(self, names: list[str]):
        self.parent = {n: n for n in names}

    def find(self, x: str) -> str:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: str, b: str) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def compute_design(asm: Any, joints: Any = None, states: Any = None, motions: Any = None) -> dict[str, Any]:
    """Validate the assembly + mechanism data and return the design document."""
    parts = extract_parts(asm)
    part_order = [p["name"] for p in parts]
    part_names = set(part_order)
    worlds = {name: _entry_world(asm.objects[name]) for name in part_order}

    joints = joints or []
    if not isinstance(joints, list):
        raise AssemblyError("JOINTS must be a list of joint objects")
    parsed = [_parse_joint(raw, i, part_names) for i, raw in enumerate(joints)]
    names = [j["name"] for j in parsed]
    if len(set(names)) != len(names):
        dup = sorted({n for n in names if names.count(n) > 1})
        raise AssemblyError(f"duplicate joint name(s): {', '.join(dup)}")

    uf = _UnionFind(part_order)
    for j in parsed:
        if j["type"] == "fixed":
            uf.union(j["parent"], j["child"])

    moving = [j for j in parsed if j["type"] != "fixed"]
    # classes: root part name -> ordered member parts
    classes: dict[str, list[str]] = {}
    for p in part_order:
        classes.setdefault(uf.find(p), []).append(p)
    for root, members in classes.items():
        members.sort(key=part_order.index)

    # build class graph
    edges: list[tuple[str, str, dict[str, Any]]] = []
    incoming: dict[str, list[str]] = {r: [] for r in classes}
    child_map: dict[str, list[tuple[str, dict[str, Any]]]] = {r: [] for r in classes}
    for j in moving:
        pr, cr = uf.find(j["parent"]), uf.find(j["child"])
        if pr == cr:
            raise AssemblyError(
                f"joint {j['name']!r} connects {j['parent']!r} and {j['child']!r}, which are fixed together"
            )
        if incoming[cr]:
            raise AssemblyError(
                f"joint {j['name']!r} gives {j['child']!r} a second parent joint; a part may have only one parent joint"
            )
        incoming[cr].append(j["name"])
        edges.append((pr, cr, j))
        child_map[pr].append((cr, j))

    warnings: list[str] = []
    kinematics = None
    if moving:
        roots = [r for r in classes if not incoming[r]]
        if not roots:
            raise AssemblyError("joint graph contains a cycle/loop; loops are not supported")
        # traverse from roots to detect unreachable cycles and link order
        visited: list[str] = []
        queue = list(roots)
        while queue:
            cur = queue.pop(0)
            visited.append(cur)
            for nxt, _j in child_map[cur]:
                queue.append(nxt)
        if len(visited) != len(classes):
            raise AssemblyError("joint graph contains a cycle/loop; loops are not supported")

        # ground link merges every root class
        ground_members: list[str] = []
        for r in roots:
            ground_members.extend(classes[r])
        ground_members.sort(key=part_order.index)

        links_classes: list[list[str]] = [ground_members]
        class_link: dict[str, int] = {r: 0 for r in roots}
        # BFS order for deterministic link indices
        order_roots = list(roots)
        while order_roots:
            cur = order_roots.pop(0)
            for nxt, _j in child_map[cur]:
                if nxt in class_link:
                    continue
                class_link[nxt] = len(links_classes)
                links_classes.append(classes[nxt])
                order_roots.append(nxt)
        # any class not reached (shouldn't happen after visited check) -> error
        if len(class_link) != len(classes):
            raise AssemblyError("joint graph contains a disconnected cycle/loop; loops are not supported")

        links = []
        link_mats = []
        for members in links_classes:
            first = members[0]
            links.append({"name": first, "instances": list(members), "matrix": _col(worlds[first])})
            link_mats.append(worlds[first])

        pairs = []
        as_built: dict[str, list[float]] = {}
        for pr, cr, j in edges:
            li, lj = class_link[pr], class_link[cr]
            frame = axis_frame(j["origin"], j["axis"])
            item1 = _invert_rigid(link_mats[li]) @ frame
            item2 = _invert_rigid(link_mats[lj]) @ frame @ pair_motion(j["type"], j["value"])
            pairs.append(
                {
                    "label": j["name"],
                    "type": j["type"],
                    "links": [li, lj],
                    "frames": [_col(item1), _col(item2)],
                    "limits": j["limits"],
                    "units": j["units"],
                }
            )
            as_built[j["name"]] = list(j["value"])

        moving_by_name = {j["name"]: j for j in moving}
        configurations = _normalize_states(states, moving_by_name)
        motion_specs = _normalize_motions(motions, moving_by_name, configurations)
        kinematics = {
            "schema": 1,
            "name": getattr(asm, "name", None) or "assembly",
            "ground": 0,
            "links": links,
            "pairs": pairs,
            "asBuilt": as_built,
            "configurations": configurations,
            "motions": motion_specs,
            "loop": [],
            "warnings": warnings,
        }
    else:
        if states:
            raise AssemblyError("STATES names joints, but the assembly has no moving joints")
        if motions:
            raise AssemblyError("MOTIONS names joints, but the assembly has no moving joints")

    return {
        "schema": 1,
        "parts": parts,
        "kinematics": kinematics,
        "appearance": {},
    }


# ── animation helpers (shared by the GLB baker) ───────────────────────────


def _resolve_pose(vectors: dict[str, list[float]], override: dict[str, Any]) -> dict[str, list[float]]:
    out = {k: list(v) for k, v in vectors.items()}
    for k, v in override.items():
        if k in out:
            out[k] = list(v)
    return out


def joint_values_at(kin: dict[str, Any], motion_name: str, t: float) -> dict[str, list[float]]:
    """Joint values of a motion at time ``t`` (ease linear or smoothstep cubic)."""
    motion = kin["motions"][motion_name]
    keys = motion["keys"]
    duration = float(motion["duration"])
    tt = max(0.0, min(float(t), duration))
    # find segment
    seg = 0
    for i in range(len(keys) - 1):
        if keys[i]["t"] <= tt <= keys[i + 1]["t"]:
            seg = i
            break
    else:
        seg = len(keys) - 2
    a, b = keys[seg], keys[seg + 1]
    span = float(b["t"]) - float(a["t"])
    u = 0.0 if span <= 1e-12 else (tt - float(a["t"])) / span
    if motion.get("ease") == "cubic":
        u = u * u * (3.0 - 2.0 * u)

    def key_values(key: dict[str, Any]) -> dict[str, list[float]]:
        if "configuration" in key:
            return _resolve_pose(kin["asBuilt"], kin["configurations"][key["configuration"]])
        return _resolve_pose(kin["asBuilt"], key["values"])

    va, vb = key_values(a), key_values(b)
    out: dict[str, list[float]] = {}
    for label in set(va) | set(vb):
        xa = va.get(label, kin["asBuilt"].get(label, [0.0]))
        xb = vb.get(label, kin["asBuilt"].get(label, [0.0]))
        out[label] = [float(p) + (float(q) - float(p)) * u for p, q in zip(xa, xb)]
    return out


def link_placements(kin: dict[str, Any], values: dict[str, list[float]]) -> list[np.ndarray]:
    """World placement of every link at joint ``values`` (forward kinematics)."""
    links = kin["links"]
    frames: list[np.ndarray | None] = [None for _ in links]
    ground = int(kin.get("ground", 0))
    frames[ground] = _from_col(links[ground]["matrix"])
    pending = list(kin["pairs"])
    progress = True
    while pending and progress:
        progress = False
        rest = []
        for pair in pending:
            li, lj = pair["links"]
            if li == lj or pair.get("frames") is None:
                continue
            vals = values.get(pair["label"], kin["asBuilt"].get(pair["label"]))
            if vals is None:
                rest.append(pair)
                continue
            item1 = _from_col(pair["frames"][0])
            item2 = _from_col(pair["frames"][1])
            moved = pair_motion(pair["type"], vals)
            if frames[li] is not None and frames[lj] is None:
                frames[lj] = frames[li] @ item1 @ moved @ _invert_rigid(item2)
                progress = True
            elif frames[lj] is not None and frames[li] is None:
                frames[li] = frames[lj] @ item2 @ _invert_rigid(moved) @ _invert_rigid(item1)
                progress = True
            else:
                rest.append(pair)
        pending = rest
    return [f if f is not None else _from_col(links[i]["matrix"]) for i, f in enumerate(frames)]


def _from_col(values: list[float]) -> np.ndarray:
    return np.array(values, dtype=float).reshape(4, 4).T


def posed_link_matrices(kin: dict[str, Any], values: dict[str, list[float]]) -> list[np.ndarray]:
    """Delta placement per link at ``values`` relative to its as-built placement."""
    built = link_placements(kin, {k: list(v) for k, v in kin["asBuilt"].items()})
    now = link_placements(kin, values)
    return [now[i] @ _invert_rigid(built[i]) for i in range(len(now))]


def single_part_design(shape: Any, validation: dict[str, Any]) -> dict[str, Any]:
    """Design document for the classic single-Workplane/Shape path."""
    base = shape.val() if hasattr(shape, "val") else shape
    solids = len(base.Solids()) if hasattr(base, "Solids") else 1
    com = None
    try:
        c = base.Center()
        com = [round(c.x, 4), round(c.y, 4), round(c.z, 4)]
    except Exception:
        pass
    bb = validation.get("bounding_box", {})
    return {
        "schema": 1,
        "parts": [
            {
                "name": "model",
                "color": DEFAULT_COLOR,
                "volume": validation.get("volume", 0),
                "surface_area": validation.get("surface_area", 0),
                "bbox": {
                    "min": bb.get("min", [0, 0, 0]),
                    "max": bb.get("max", [0, 0, 0]),
                    "size": bb.get("size", [0, 0, 0]),
                },
                "center_of_mass": com,
                "solids": solids,
                "valid": validation.get("is_valid", False),
            }
        ],
        "kinematics": None,
        "appearance": {},
    }


# ── GLB animation baking (pure numpy, no extra dependency) ─────────────────


def _quat_from_matrix(m: np.ndarray) -> list[float]:
    """Rotation part of a 4x4 matrix as a glTF quaternion (x, y, z, w), w >= 0."""
    r = m[:3, :3].copy()
    tr = float(np.trace(r))
    if tr > 0:
        s = math.sqrt(tr + 1.0) * 2
        w = 0.25 * s
        x = (r[2, 1] - r[1, 2]) / s
        y = (r[0, 2] - r[2, 0]) / s
        z = (r[1, 0] - r[0, 1]) / s
    elif r[0, 0] > r[1, 1] and r[0, 0] > r[2, 2]:
        s = math.sqrt(1.0 + r[0, 0] - r[1, 1] - r[2, 2]) * 2
        w = (r[2, 1] - r[1, 2]) / s
        x = 0.25 * s
        y = (r[0, 1] + r[1, 0]) / s
        z = (r[0, 2] + r[2, 0]) / s
    elif r[1, 1] > r[2, 2]:
        s = math.sqrt(1.0 + r[1, 1] - r[0, 0] - r[2, 2]) * 2
        w = (r[0, 2] - r[2, 0]) / s
        x = (r[0, 1] + r[1, 0]) / s
        y = 0.25 * s
        z = (r[1, 2] + r[2, 1]) / s
    else:
        s = math.sqrt(1.0 + r[2, 2] - r[0, 0] - r[1, 1]) * 2
        w = (r[1, 0] - r[0, 1]) / s
        x = (r[0, 2] + r[2, 0]) / s
        y = (r[1, 2] + r[2, 1]) / s
        z = 0.25 * s
    q = np.array([x, y, z, w], dtype=float)
    q /= np.linalg.norm(q)
    if q[3] < 0:
        q = -q
    return [float(v) for v in q]


def _matrix_from_trs(t: list[float], q: list[float]) -> np.ndarray:
    x, y, z, w = q
    r = np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ],
        dtype=float,
    )
    m = np.eye(4)
    m[:3, :3] = r
    m[:3, 3] = t
    return m


def _node_base_matrix(node: dict[str, Any]) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], dtype=float).reshape(4, 4).T
    t = node.get("translation", [0.0, 0.0, 0.0])
    q = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    s = node.get("scale", [1.0, 1.0, 1.0])
    m = _matrix_from_trs(list(t), list(q))
    for i in range(3):
        m[:3, i] *= float(s[i])
    return m


def _read_glb(path: str) -> tuple[dict[str, Any], bytes]:
    raw = open(path, "rb").read()
    magic, version, _length = (int.from_bytes(raw[o:o + 4], "little") for o in (0, 4, 8))
    if magic != 0x46546C67 or version != 2:
        raise ValueError("not a glTF 2.0 binary")
    offset = 12
    doc = None
    binary = b""
    while offset + 8 <= len(raw):
        clen = int.from_bytes(raw[offset:offset + 4], "little")
        ctype = int.from_bytes(raw[offset + 4:offset + 8], "little")
        chunk = raw[offset + 8:offset + 8 + clen]
        offset += 8 + clen
        if ctype == 0x4E4F534A:
            doc = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            binary = chunk
    if doc is None:
        raise ValueError("GLB has no JSON chunk")
    return doc, binary


def _write_glb(path: str, doc: dict[str, Any], binary: bytes) -> None:
    json_bytes = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    binary += b"\x00" * ((4 - len(binary) % 4) % 4)
    total = 12 + 8 + len(json_bytes) + (8 + len(binary) if binary else 0)
    out = bytearray()
    out += (0x46546C67).to_bytes(4, "little")
    out += (2).to_bytes(4, "little")
    out += total.to_bytes(4, "little")
    out += len(json_bytes).to_bytes(4, "little")
    out += (0x4E4F534A).to_bytes(4, "little")
    out += json_bytes
    if binary:
        out += len(binary).to_bytes(4, "little")
        out += (0x004E4942).to_bytes(4, "little")
        out += binary
    open(path, "wb").write(bytes(out))


def bake_glb_animations(glb_path: str, design: dict[str, Any]) -> None:
    """Bake the design's configuration sequences into the exported GLB as clips."""
    kin = design.get("kinematics") or {}
    motions = kin.get("motions") or {}
    if not motions:
        return

    doc, binary = _read_glb(glb_path)
    nodes = doc.setdefault("nodes", [])
    node_by_name = {n.get("name"): i for i, n in enumerate(nodes) if n.get("name")}
    by_link: dict[int, list[str]] = {}
    for idx, link in enumerate(kin.get("links", [])):
        for name in link.get("instances", []):
            if name in node_by_name:
                by_link.setdefault(idx, []).append(name)

    bin_buf = bytearray(binary)
    doc.setdefault("buffers", [{}])
    doc.setdefault("bufferViews", [])
    doc.setdefault("accessors", [])
    doc.setdefault("animations", [])

    def align4() -> None:
        while len(bin_buf) % 4:
            bin_buf.append(0)

    def add_accessor(array: np.ndarray, kind: str, minmax: bool = False) -> int:
        align4()
        arr = np.ascontiguousarray(array, dtype="<f4")
        start = len(bin_buf)
        bin_buf.extend(arr.tobytes())
        view_idx = len(doc["bufferViews"])
        doc["bufferViews"].append({"buffer": 0, "byteOffset": start, "byteLength": len(arr.tobytes())})
        acc: dict[str, Any] = {
            "bufferView": view_idx,
            "componentType": 5126,
            "count": int(arr.shape[0]),
            "type": kind,
        }
        if minmax:
            acc["min"] = [float(arr.min())]
            acc["max"] = [float(arr.max())]
        idx = len(doc["accessors"])
        doc["accessors"].append(acc)
        return idx

    fps = 30.0
    for motion_name, motion in motions.items():
        duration = float(motion["duration"])
        steps = max(2, int(math.ceil(duration * fps)) + 1)
        times = np.linspace(0.0, duration, steps, dtype=float)
        time_acc = add_accessor(times, "SCALAR", minmax=True)

        frames: dict[str, list[np.ndarray]] = {}
        for t in times:
            vals = joint_values_at(kin, motion_name, float(t))
            deltas = posed_link_matrices(kin, vals)
            for link_idx, names in by_link.items():
                for name in names:
                    node_idx = node_by_name[name]
                    base = _node_base_matrix(nodes[node_idx])
                    posed = deltas[link_idx] @ base
                    frames.setdefault(name, []).append(posed)

        samplers = []
        channels = []
        for name, mats in frames.items():
            node_idx = node_by_name[name]
            base = _node_base_matrix(nodes[node_idx])
            base_t = base[:3, 3]
            base_q = _quat_from_matrix(base)
            translations = np.array([m[:3, 3] for m in mats], dtype=float)
            rotations = []
            prev = base_q
            for m in mats:
                q = _quat_from_matrix(m)
                if float(np.dot(q, prev)) < 0:
                    q = [-v for v in q]
                rotations.append(q)
                prev = q
            rotations_arr = np.array(rotations, dtype=float)
            moved_t = bool(np.max(np.abs(translations - base_t)) > 1e-6)
            moved_r = bool(np.max(np.abs(rotations_arr - np.array(base_q))) > 1e-6)
            if not moved_t and not moved_r:
                continue
            # animated nodes must use TRS, not matrix
            nodes[node_idx].pop("matrix", None)
            nodes[node_idx]["translation"] = [float(v) for v in base_t]
            nodes[node_idx]["rotation"] = [float(v) for v in base_q]
            s = nodes[node_idx].get("scale")
            if s is None:
                nodes[node_idx]["scale"] = [1.0, 1.0, 1.0]
            if moved_t:
                out_acc = add_accessor(translations, "VEC3")
                samplers.append({"input": time_acc, "output": out_acc, "interpolation": "LINEAR"})
                channels.append({"sampler": len(samplers) - 1, "target": {"node": node_idx, "path": "translation"}})
            if moved_r:
                out_acc = add_accessor(rotations_arr, "VEC4")
                samplers.append({"input": time_acc, "output": out_acc, "interpolation": "LINEAR"})
                channels.append({"sampler": len(samplers) - 1, "target": {"node": node_idx, "path": "rotation"}})
        if channels:
            doc["animations"].append({"name": motion_name, "channels": channels, "samplers": samplers})

    if len(bin_buf) > len(binary):
        aligned = (len(bin_buf) + 3) // 4 * 4
        doc["buffers"][0]["byteLength"] = aligned
        _write_glb(glb_path, doc, bytes(bin_buf))
