"""Full-shape CAD validation, measurement, and topology facts.

Hard gate: well-formed B-rep (full shape) + every shell closed + solids-only
tessellation is a closed orientable manifold + at least one solid + finite
positive volume. Self-intersection, slivers, and stray shells are advisory.
"""

from __future__ import annotations

import math
import os

import cadquery as cq
from cadquery import Shape, Workplane
from OCP.Bnd import Bnd_Box
from OCP.BRep import BRep_Tool
from OCP.BRepAlgoAPI import BRepAlgoAPI_Check
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepCheck import BRepCheck_Analyzer, BRepCheck_NoError, BRepCheck_Shell, BRepCheck_Status
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE, TopAbs_SHELL, TopAbs_SOLID, TopAbs_VERTEX
from OCP.TopExp import TopExp
from OCP.TopoDS import TopoDS, TopoDS_Builder, TopoDS_Compound, TopoDS_Shape
from OCP.TopTools import TopTools_IndexedMapOfShape

from cadgenbench_mesh import (
    MeshSanityError,
    compute_betti_from_mesh,
    deflection_for_bbox,
    robust_tessellate_shape,
)
from topology_qa import evaluate_topology_qa

MIN_FACE_AREA_MM2 = 0.001
MAX_BREP_TOLERANCE_MM = 0.1
MAX_TRIANGLES = int(os.environ.get("CHAMFER_MAX_TRIANGLES", "1_000_000"))
ADVISORY_SELF_INTERSECTION = os.environ.get("CHAMFER_ADVISORY_SELF_INTERSECTION", "0") != "0"


def _empty_validation(error: str) -> dict:
    return {
        "is_valid": False,
        "brep_valid": False,
        "is_watertight": False,
        "mesh_manifold": False,
        "errors": [error],
        "warnings": [],
        "volume": 0.0,
        "surface_area": 0.0,
        "has_volume": False,
        "bounding_box": {"size": [0.0, 0.0, 0.0], "min": [0.0, 0.0, 0.0], "max": [0.0, 0.0, 0.0]},
    }


def _empty_inspection(error: str) -> dict:
    return {
        "shape_type": "unknown",
        "solid_count": 0,
        "shell_count": 0,
        "face_count": 0,
        "edge_count": 0,
        "vertex_count": 0,
        "volume": 0.0,
        "surface_area": 0.0,
        "has_volume": False,
        "is_valid": False,
        "brep_valid": False,
        "is_solid": False,
        "is_closed": False,
        "is_watertight": False,
        "mesh_manifold": False,
        "bounding_box": {
            "size": [0.0, 0.0, 0.0],
            "min": [0.0, 0.0, 0.0],
            "max": [0.0, 0.0, 0.0],
            "center": [0.0, 0.0, 0.0],
        },
        "center_of_mass": None,
        "topology": None,
        "diagnostics": {
            "min_face_area_mm2": None,
            "max_brep_tolerance_mm": None,
            "sliver_flags": [],
            "self_intersection_advisory": [],
            "stray_shell_count": 0,
        },
        "warnings": [],
        "errors": [error],
        "all_clear": False,
    }


def _as_wrapped(result) -> TopoDS_Shape:
    """Return a TopoDS_Shape covering every object on a Workplane or Shape."""
    if result is None:
        raise TypeError("result shape is None")
    if isinstance(result, Workplane):
        vals = result.vals()
    elif isinstance(result, Shape):
        vals = [result]
    elif isinstance(result, TopoDS_Shape):
        vals = [cq.Shape.cast(result)]
    elif hasattr(result, "wrapped"):
        vals = [result]
    else:
        raise TypeError(f"unsupported result type: {type(result).__name__}")

    shapes = [
        v for v in vals
        if isinstance(v, Shape) and v.wrapped is not None and not v.wrapped.IsNull()
    ]
    if not shapes:
        raise ValueError("result contains no non-null Shape")

    if len(shapes) == 1:
        return shapes[0].wrapped

    comp = TopoDS_Compound()
    builder = TopoDS_Builder()
    builder.MakeCompound(comp)
    for s in shapes:
        builder.Add(comp, s.wrapped)
    return comp


def _shapes_of(shape: TopoDS_Shape, kind) -> list:
    shape_map = TopTools_IndexedMapOfShape()
    TopExp.MapShapes_s(shape, kind, shape_map)
    return [shape_map.FindKey(i) for i in range(1, shape_map.Size() + 1)]


def _solids_only(shape: TopoDS_Shape):
    solids = _shapes_of(shape, TopAbs_SOLID)
    if not solids:
        return None, 0
    comp = TopoDS_Compound()
    builder = TopoDS_Builder()
    builder.MakeCompound(comp)
    for solid in solids:
        builder.Add(comp, solid)
    return comp, len(solids)


def _collect_brep_errors(analyzer: BRepCheck_Analyzer, shape: TopoDS_Shape) -> list[str]:
    errors: list[str] = []
    seen: set[str] = set()
    for sub_type, type_name in (
        (TopAbs_FACE, "Face"),
        (TopAbs_EDGE, "Edge"),
        (TopAbs_VERTEX, "Vertex"),
    ):
        for sub in _shapes_of(shape, sub_type):
            try:
                check_result = analyzer.Result(sub)
                if check_result is None:
                    continue
                for status in check_result.Status():
                    if status != BRepCheck_NoError:
                        try:
                            status_name = BRepCheck_Status(status).name
                        except Exception:
                            status_name = str(status)
                        msg = f"BRepCheck: {type_name}: {status_name}"
                        if msg not in seen:
                            seen.add(msg)
                            errors.append(msg)
            except Exception as exc:
                msg = f"BRepCheck error collection unavailable: {exc}"
                if msg not in seen:
                    seen.add(msg)
                    errors.append(msg)
            if len(errors) >= 20:
                return errors
    return errors


def _is_watertight(shape: TopoDS_Shape) -> bool:
    shells = _shapes_of(shape, TopAbs_SHELL)
    if not shells:
        return False
    for shell in shells:
        try:
            if BRepCheck_Shell(TopoDS.Shell_s(shell)).Closed() != BRepCheck_NoError:
                return False
        except Exception:
            return False
    return True


def _bbox(shape: TopoDS_Shape) -> dict:
    box = Bnd_Box()
    BRepBndLib.Add_s(shape, box, True)
    try:
        xmin, ymin, zmin, xmax, ymax, zmax = box.Get()
    except Exception:
        lo, hi = box.CornerMin(), box.CornerMax()
        xmin, ymin, zmin = lo.X(), lo.Y(), lo.Z()
        xmax, ymax, zmax = hi.X(), hi.Y(), hi.Z()
    size = [round(xmax - xmin, 3), round(ymax - ymin, 3), round(zmax - zmin, 3)]
    mn = [round(xmin, 3), round(ymin, 3), round(zmin, 3)]
    mx = [round(xmax, 3), round(ymax, 3), round(zmax, 3)]
    center = [round((xmin + xmax) / 2.0, 3), round((ymin + ymax) / 2.0, 3), round((zmin + zmax) / 2.0, 3)]
    return {"size": size, "min": mn, "max": mx, "center": center}


def _volume_area_com(shape: TopoDS_Shape) -> tuple[float, float, list[float] | None]:
    vol_props = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, vol_props)
    volume = float(vol_props.Mass())
    area_props = GProp_GProps()
    BRepGProp.SurfaceProperties_s(shape, area_props)
    area = float(area_props.Mass())
    try:
        com = vol_props.CentreOfMass()
        center_of_mass = [round(com.X(), 3), round(com.Y(), 3), round(com.Z(), 3)]
    except Exception:
        center_of_mass = None
    return volume, area, center_of_mass


def _diagnostics(full: TopoDS_Shape) -> dict:
    diag = {
        "min_face_area_mm2": None,
        "max_brep_tolerance_mm": None,
        "sliver_flags": [],
        "self_intersection_advisory": [],
        "stray_shell_count": 0,
    }
    try:
        faces = _shapes_of(full, TopAbs_FACE)
        areas: list[float] = []
        for face in faces:
            props = GProp_GProps()
            BRepGProp.SurfaceProperties_s(TopoDS.Face_s(face), props)
            areas.append(float(props.Mass()))
        if areas:
            min_area = round(min(areas), 6)
            diag["min_face_area_mm2"] = min_area
            if min_area < MIN_FACE_AREA_MM2:
                diag["sliver_flags"].append(
                    f"Minimum face area {min_area} mm² is below {MIN_FACE_AREA_MM2} mm² (advisory)"
                )
    except Exception:
        pass

    try:
        tolerances = [
            float(BRep_Tool.MaxTolerance_s(full, TopAbs_VERTEX)),
            float(BRep_Tool.MaxTolerance_s(full, TopAbs_EDGE)),
            float(BRep_Tool.MaxTolerance_s(full, TopAbs_FACE)),
        ]
        max_tol = round(max(tolerances), 6)
        diag["max_brep_tolerance_mm"] = max_tol
        if max_tol > MAX_BREP_TOLERANCE_MM:
            diag["sliver_flags"].append(
                f"Maximum B-rep tolerance {max_tol} mm is above {MAX_BREP_TOLERANCE_MM} mm (advisory)"
            )
    except Exception:
        pass
    return diag


def _analyze_wrapped(full: TopoDS_Shape, qa_contract: dict | None = None) -> tuple[dict, dict]:
    errors: list[str] = []
    warnings: list[str] = []

    solid_count = len(_shapes_of(full, TopAbs_SOLID))
    shell_count = len(_shapes_of(full, TopAbs_SHELL))
    face_count = len(_shapes_of(full, TopAbs_FACE))
    edge_count = len(_shapes_of(full, TopAbs_EDGE))
    vertex_count = len(_shapes_of(full, TopAbs_VERTEX))

    solids_comp, solid_count = _solids_only(full)
    solids_shell_count = len(_shapes_of(solids_comp, TopAbs_SHELL)) if solids_comp is not None else 0
    stray_shell_count = max(0, shell_count - solids_shell_count)

    analyzer = BRepCheck_Analyzer(full)
    brep_valid = bool(analyzer.IsValid())
    if not brep_valid:
        brep_errors = _collect_brep_errors(analyzer, full)
        errors.extend(brep_errors or ["BRepCheck: shape is not a valid B-rep"])

    is_watertight = _is_watertight(full)
    if brep_valid and not is_watertight:
        errors.append("BREP not watertight: at least one shell has open / naked edges")
    elif not is_watertight:
        errors.append("BREP not watertight: at least one shell has open / naked edges or no shells")

    if solid_count == 0:
        errors.append("No solid bodies found (closed shells/surfaces are not a valid part)")

    if stray_shell_count > 0:
        warnings.append(
            f"{stray_shell_count} non-solid shell(s) are ignored for volume and topology"
        )

    measure_shape = solids_comp if solids_comp is not None else full
    bbox = _bbox(measure_shape)
    try:
        volume, surface_area, center_of_mass = _volume_area_com(measure_shape)
    except Exception as exc:
        volume, surface_area, center_of_mass = 0.0, 0.0, None
        errors.append(f"Measurement failed: {exc}")
    if solid_count == 0:
        volume = 0.0

    has_volume = (
        solid_count >= 1
        and math.isfinite(volume)
        and math.isfinite(surface_area)
        and volume > 0.0
    )
    if not has_volume:
        errors.append("Model has zero or non-finite volume")

    mesh_manifold = False
    topology = None
    if brep_valid and is_watertight and solid_count >= 1 and solids_comp is not None:
        try:
            diag = math.sqrt(sum(v * v for v in bbox["size"]))
            deflection = deflection_for_bbox(diag)
            mesh = robust_tessellate_shape(solids_comp, deflection)
            if mesh.n_triangles > MAX_TRIANGLES:
                errors.append(
                    f"Mesh gate: triangle count {mesh.n_triangles} exceeds limit {MAX_TRIANGLES}"
                )
            else:
                betti = compute_betti_from_mesh(mesh)
                mesh_manifold = True
                topology = {
                    "betti": {"b0": betti["b0"], "b1": betti["b1"], "b2": betti["b2"]},
                    "euler_characteristic": betti["euler_characteristic"],
                    "triangles": mesh.n_triangles,
                    "vertices": mesh.n_vertices,
                    "flaps_cancelled": int(getattr(mesh, "flaps_cancelled", 0)),
                }
        except MeshSanityError as exc:
            errors.append(f"Mesh gate: {exc}")
        except Exception as exc:
            errors.append(f"Mesh/topology analysis failed: {exc}")

    diagnostics = _diagnostics(full)
    diagnostics["stray_shell_count"] = stray_shell_count

    if ADVISORY_SELF_INTERSECTION:
        try:
            if not bool(BRepAlgoAPI_Check(full).IsValid()):
                msg = (
                    "Self-intersection/boolean-validity advisory flagged the shape "
                    "(not a hard failure)"
                )
                warnings.append(msg)
                diagnostics["self_intersection_advisory"].append(msg)
        except Exception as exc:
            warnings.append(f"Self-intersection advisory unavailable: {exc}")

    diagnostics["sliver_flags"] = [f for f in diagnostics["sliver_flags"] if f not in warnings]
    # Sliver flags are warnings too.
    for flag in diagnostics["sliver_flags"]:
        if flag not in warnings:
            warnings.append(flag)

    is_valid = bool(
        brep_valid and is_watertight and mesh_manifold and solid_count >= 1 and has_volume
    )

    try:
        shape_type = cq.Shape.cast(full).ShapeType()
    except Exception:
        shape_type = "unknown"
    is_solid = solid_count == 1 and shape_type == "Solid"

    validation = {
        "is_valid": is_valid,
        "brep_valid": brep_valid,
        "is_watertight": is_watertight,
        "mesh_manifold": mesh_manifold,
        "errors": errors,
        "warnings": warnings,
        "volume": round(volume, 3),
        "surface_area": round(surface_area, 3),
        "has_volume": has_volume,
        "bounding_box": {
            "size": bbox["size"],
            "min": bbox["min"],
            "max": bbox["max"],
        },
    }
    inspection = {
        "shape_type": shape_type,
        "solid_count": solid_count,
        "shell_count": shell_count,
        "face_count": face_count,
        "edge_count": edge_count,
        "vertex_count": vertex_count,
        "volume": round(volume, 3),
        "surface_area": round(surface_area, 3),
        "has_volume": has_volume,
        "is_valid": is_valid,
        "brep_valid": brep_valid,
        "is_solid": is_solid,
        "is_closed": is_watertight,
        "is_watertight": is_watertight,
        "mesh_manifold": mesh_manifold,
        "bounding_box": bbox,
        "center_of_mass": center_of_mass,
        "topology": topology,
        "diagnostics": diagnostics,
        "warnings": warnings,
        "errors": errors,
        "all_clear": not errors and not warnings,
    }
    actual_betti = (topology or {}).get("betti") if isinstance(topology, dict) else None
    inspection["qa"] = evaluate_topology_qa(actual_betti, qa_contract)
    return validation, inspection


def analyze_result_shape(shape, *, qa_contract: dict | None = None) -> tuple[dict, dict]:
    """Validate and inspect a CadQuery Workplane/Shape (or wrapped OCP shape)."""
    try:
        full = _as_wrapped(shape)
        return _analyze_wrapped(full, qa_contract=qa_contract)
    except Exception as exc:
        msg = f"Validation failed: {exc}"
        validation, inspection = _empty_validation(msg), _empty_inspection(msg)
        inspection["qa"] = evaluate_topology_qa(None, qa_contract)
        return validation, inspection
