"""Tests for the adapted CADGenBench mesh/topology core."""

from __future__ import annotations

import numpy as np
import pytest

cq = pytest.importorskip("cadquery")

from cadgenbench_mesh import (  # noqa: E402
    Mesh,
    MeshSanityError,
    compute_betti_from_mesh,
    deflection_for_bbox,
    robust_tessellate_shape,
    validate_mesh,
)


def _betti_for_shape(shape) -> dict:
    mesh = robust_tessellate_shape(shape.wrapped, 0.1)
    validate_mesh(mesh)
    return compute_betti_from_mesh(mesh)


def test_box_mesh_and_betti():
    box = cq.Workplane("XY").box(20, 20, 20).val()
    mesh = robust_tessellate_shape(box.wrapped, deflection_for_bbox(34.64))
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
        cq.Workplane("XY")
        .box(40, 30, 5)
        .faces(">Z")
        .workplane()
        .pushPoints([(-10, 0), (10, 0)])
        .hole(5)
    )
    betti = _betti_for_shape(plate.val())
    assert betti["b0"] == 1
    assert betti["b1"] == 2
    assert betti["b2"] == 0


def test_enclosed_cavity_betti_1_0_1():
    part = cq.Workplane("XY").box(30, 30, 30).cut(cq.Workplane("XY").box(10, 10, 10))
    betti = _betti_for_shape(part.val())
    assert betti["b0"] == 1
    assert betti["b1"] == 0
    assert betti["b2"] == 1


def test_two_disconnected_solids_betti_2_0_0():
    a = cq.Workplane("XY").box(10, 10, 10).val()
    b = cq.Workplane("XY").center(30, 0).box(10, 10, 10).val()
    comp = cq.Compound.makeCompound([a, b])
    betti = _betti_for_shape(comp)
    assert betti["b0"] == 2
    assert betti["b1"] == 0
    assert betti["b2"] == 0


def _oriented_tetra(verts: np.ndarray, tris: list[list[int]]) -> np.ndarray:
    center = verts.mean(axis=0)
    out = []
    for a, b, c in tris:
        va, vb, vc = verts[a], verts[b], verts[c]
        normal = np.cross(vb - va, vc - va)
        centroid = (va + vb + vc) / 3.0
        if float(np.dot(normal, centroid - center)) < 0:
            b, c = c, b
        out.append([a, b, c])
    return np.array(out, dtype=np.int64)


def test_validate_mesh_rejects_open_mesh():
    verts = np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]], dtype=float)
    tris = np.array([[0, 1, 2], [1, 3, 2]], dtype=np.int64)
    with pytest.raises(MeshSanityError, match="not closed"):
        validate_mesh(Mesh(verts, tris, 0.1))


def test_validate_mesh_rejects_nonmanifold_edge():
    verts = np.array(
        [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]], dtype=float
    )
    tris = np.array([[0, 1, 2], [1, 0, 3], [0, 1, 4]], dtype=np.int64)
    with pytest.raises(MeshSanityError, match="non-manifold"):
        validate_mesh(Mesh(verts, tris, 0.1))


def test_validate_mesh_rejects_inconsistent_winding():
    verts = np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], dtype=float)
    tris = _oriented_tetra(verts, [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]])
    tris[0] = tris[0][::-1]
    with pytest.raises(MeshSanityError, match="orientation inconsistent"):
        validate_mesh(Mesh(verts, tris, 0.1))


def test_validate_mesh_rejects_pinched_vertex():
    v1 = np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], dtype=float)
    t1 = _oriented_tetra(v1, [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]])
    v2 = np.array([[0, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 0, -1]], dtype=float)
    t2 = _oriented_tetra(v2, [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]])
    verts = np.vstack([v1, v2[1:]])
    # v2 vertices 1,2,3 map to global indices 4,5,6; shared vertex 0 stays 0.
    t2_global = np.where(t2 == 0, 0, t2 + 3)
    tris = np.vstack([t1, t2_global])
    with pytest.raises(MeshSanityError, match="non-manifold vertex"):
        validate_mesh(Mesh(verts, tris, 0.1))
