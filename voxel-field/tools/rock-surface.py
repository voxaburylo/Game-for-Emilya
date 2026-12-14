"""Offline repair of the packed bank boulder. Requires NumPy and SciPy.
Run without arguments to check the mesh. Use --write to bake the same vertices.
"""
import argparse
from pathlib import Path
import struct
import numpy as np
from scipy.spatial import ConvexHull

ROCK = Path(__file__).resolve().parents[1] / 'walk' / 'wild_rock.mesh'


def bake(data):
    vertex_count, index_count = struct.unpack_from('<II', data)
    if len(data) != 8 + vertex_count * 32 + index_count * 2:
        raise ValueError('Expected an eight-float vertex with 16-bit indices')
    source = np.frombuffer(data, '<f4', vertex_count * 8, 8).reshape(-1, 8)[:, :3]
    # Keep the original points and order, including those used to seat the
    # rock on a slope. Collapse only UV duplicates from a previous bake.
    p = source[np.sort(np.unique(source, axis=0, return_index=True)[1])].astype(float)
    half = np.ptp(p, axis=0) * .5
    rel = (p - (p.min(axis=0) + half)) / half
    dirs = rel / np.linalg.norm(rel, axis=1, keepdims=True)
    # Triangulate directions around the centre, preserving the uneven
    # surface. A convex hull of the unprojected rock would erase recesses.
    faces = []
    for tri in ConvexHull(dirs).simplices:
        a, b, c = np.roll(tri, -tri.argmin())
        if np.dot(np.cross(dirs[b] - dirs[a], dirs[c] - dirs[a]), dirs[a]) < 0:
            b, c = c, b
        faces.append((a, b, c))
    tris = np.array(sorted(faces))
    normals = np.zeros_like(p)
    a, b, c = p[tris].transpose(1, 0, 2)
    face = np.cross(b-a, c-a)
    for corner in tris.T:
        np.add.at(normals, corner, face)
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)

    # Unwrap the top and flanks as one disc. The small second patch
    # keeps the UV seam and the pole of the projection underneath.
    bottom = dirs[tris, 1].mean(axis=1) < -.64
    top_ids = np.unique(tris[~bottom])
    bottom_ids = np.unique(tris[bottom])
    seam = np.intersect1d(top_ids, bottom_ids)
    order = np.r_[np.arange(len(p)), seam]
    uv = np.zeros((len(order), 2))
    remap = np.arange(len(p))
    remap[seam] = len(p) + np.arange(len(seam))
    tris[bottom] = remap[tris[bottom]]
    for ids, sign in [(top_ids, 1), (remap[bottom_ids], -1)]:
        d = dirs[order[ids]]
        planar = d[:, [0, 2]] * [1, -sign]
        length = np.linalg.norm(planar, axis=1, keepdims=True)
        arc = np.arctan2(length, sign*d[:, 1:2])
        uv[ids] = .5 + .48 * planar / np.maximum(length, 1e-10) * (arc / arc.max())
    verts = np.column_stack((p[order], normals[order], uv))
    if not np.isfinite(verts).all() or len(verts) >= 65536:
        raise ValueError('Invalid packed vertices')
    return (struct.pack('<II', len(verts), tris.size)
            + verts.astype('<f4').tobytes() + tris.astype('<u2').tobytes())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true')
    data = ROCK.read_bytes()
    result = bake(data)
    if parser.parse_args().write:
        ROCK.write_bytes(result)
    elif data != result:
        raise SystemExit('Refresh the rock with --write')
    vertices, indices = struct.unpack_from('<II', result)
    print(f'{vertices} vertices, {indices // 3} triangles, {len(result)} bytes')
