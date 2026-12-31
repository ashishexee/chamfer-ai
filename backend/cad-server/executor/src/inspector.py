"""Backward-compatible wrappers around the full-shape validator.

New code should import `analyze_result_shape` from `validator.py` directly.
Also accepts `cq.Assembly` by converting it to its compound.
"""

import cadquery as cq

from validator import analyze_result_shape


def inspect_geometry(shape) -> dict:
    """Return the enriched inspection dict (delegates to the full validator)."""
    if isinstance(shape, cq.Assembly):
        shape = shape.toCompound()
    _, inspection = analyze_result_shape(shape)
    return inspection


def format_inspection_for_llm(inspection: dict) -> str:
    """Format inspection data as compact text feedback."""
    if not inspection:
        return "Inspection failed: no data"
    if inspection.get("error") and not inspection.get("errors"):
        return f"Inspection failed: {inspection.get('error')}"

    parts = []
    bb = inspection.get("bounding_box")
    if bb and bb.get("size"):
        parts.append(
            f"Geometry: {bb['size'][0]}x{bb['size'][1]}x{bb['size'][2]}mm, "
            f"{inspection.get('solid_count', 0)} solids, "
            f"{inspection.get('face_count', 0)} faces, {inspection.get('edge_count', 0)} edges, "
            f"volume={inspection.get('volume', 0)}mm³"
        )
    if "is_watertight" in inspection:
        parts.append(f"Watertight: {inspection.get('is_watertight')}")
    topology = inspection.get("topology") or {}
    betti = topology.get("betti")
    if betti:
        parts.append(
            f"Betti: b0={betti.get('b0')}, b1={betti.get('b1')}, b2={betti.get('b2')}"
        )

    for err in inspection.get("errors", []):
        parts.append(f"ERROR: {err}")
    for warn in inspection.get("warnings", []):
        parts.append(f"WARNING: {warn}")

    if inspection.get("all_clear"):
        parts.append("All geometry checks passed.")

    return "\n".join(parts)
