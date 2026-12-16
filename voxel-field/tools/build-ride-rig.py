"""Build both steering rigs from the game's simplified, licensed GLBs (Python 3).

From the repository root with the original assets available locally:
    git archive b804a8f voxel-field/walk/models/ride | tar -xC /tmp
    python3 voxel-field/tools/build-ride-rig.py /tmp/voxel-field/walk/models/ride voxel-field/walk/models/ride

Inputs must be the exact originals. Keep the shared, quantized vertex streams
unchanged. Only the index lists and the scene hierarchy change.
"""
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

ORIGINALS = {
    'bike': 'bce304e41b5077f4b685d7c9922bb60a07490df03a02d8f145eb0486117b4892',
    'scooter': '629362d9d0742176070e23b1b6e5264cba34e61d44688a55a7b0766f489a3191',
}


def sub(a, b):
    return [x - y for x, y in zip(a, b)]


def components(indices, positions):
    """Group faces sharing any vertex position, even across normal seams."""
    faces = [indices[i:i+3] for i in range(0, len(indices), 3)]
    adjacency = {}
    for face in faces:
        for i in face:
            adjacency.setdefault(positions[i], []).append(face)
    for face in faces:
        if positions[face[0]] not in adjacency:
            continue
        stack = [positions[face[0]]]
        group = set()
        while stack:
            for tri in adjacency.pop(stack.pop(), []):
                if tri not in group:
                    group.add(tri)
                    stack.extend(positions[i] for i in tri)
        yield group


def pad(b, filler=b'\0'):
    return b + filler * (-len(b) % 4)


def build(name, raw):
    if hashlib.sha256(raw).hexdigest() != ORIGINALS[name]:
        raise ValueError('Expected original b804a8f asset for ' + name)
    length, = struct.unpack_from('<I', raw, 12)
    gltf = json.loads(raw[20:20+length])
    binary = raw[28+length:]
    nodes, meshes = gltf['nodes'], gltf['meshes']
    roots = gltf['scenes'][0]['nodes']
    accessors, views = gltf['accessors'], gltf['bufferViews']
    bike = name == 'bike'
    scale, shift = (.72, -.4) if bike else (.86, -.12)
    source = nodes[1]  # Shared quantized frame vertex transform, under node 0.
    translation = [a+b for a, b in zip(nodes[0]['translation'], source['translation'])]
    size = source['scale'][0]
    def local(x, y, z):
        return [-x/scale, y/scale, (shift-z)/scale]

    def get_buffer(index):
        a = accessors[index]
        v = views[a['bufferView']]
        return v['byteOffset'] + a.get('byteOffset', 0), v

    def indices(prim):
        index = prim['indices']
        return struct.unpack_from('<%dH' % accessors[index]['count'], binary, get_buffer(index)[0])

    def positions(prim):
        index = prim['attributes']['POSITION']
        start, view = get_buffer(index)
        for i in range(accessors[index]['count']):
            xyz = struct.unpack_from('<hhh', binary, start + i * view['byteStride'])
            x, y, z = [q*size/32767+t for q, t in zip(xyz, translation)]
            yield (-x*scale, y*scale, shift-z*scale)

    def turns(group):
        # Bounds in metres, after ride.js scale and yaw. The bicycle tube,
        # both fork blades and the two small brake cables end before z=-.69.
        # On the scooter the folding joint stays attached to the deck.
        if bike:
            return max(z for x, y, z in group) < -.69
        return (min(y for x, y, z in group) > .45 or
                (max(z for x, y, z in group) < -.405 and max(y for x, y, z in group) < .29))

    for mesh in meshes:
        for prim in mesh['primitives']:
            prim['indices'] = indices(prim)
    fixed, moving = [], []
    for prim in meshes[0]['primitives']:
        points = list(positions(prim))
        original = prim['indices']
        rotating = set()
        for group in components(original, points):
            if turns([points[i] for face in group for i in face]):
                rotating.update(group)
        stay, turn = [], []
        for i in range(0, len(original), 3):
            face = original[i:i+3]
            (turn if face in rotating else stay).extend(face)
        if stay:
            fixed.append(dict(prim, indices=stay))
        if turn:
            moving.append(dict(prim, indices=turn))
    meshes[0]['primitives'] = fixed
    if bike:
        # The old pedal batches contain two fragments of the rear axle.
        bolts = next(p for p in fixed if p['material'] == 1) if any(p['material']==1 for p in fixed) else None
        for m in meshes[4:6]:
            prim = m['primitives'][0]
            if bolts is None:
                bolts = dict(prim, indices=[])
                fixed.append(bolts)
            points = list(positions(prim))
            rest = []
            for i in range(0, len(prim['indices']), 3):
                face = prim['indices'][i:i+3]
                (bolts['indices'] if points[face[0]][2] > 0 else rest).extend(face)
            prim['indices'] = rest

    def attach(parent, **kwargs):
        (roots if parent is None else nodes[parent].setdefault('children', [])).append(len(nodes))
        nodes.append(kwargs)
        return len(nodes)-1

    # Centreline measured at the upper and lower bearing of the head tube.
    y, z, rake = (.673, -.730, .295) if bike else (.278, -.506, .24)
    origin = local(0, y, z)
    axis = [v/math.hypot(1, rake) for v in [0, 1, -rake]]
    roots.remove(4)
    nodes[4]['translation'] = sub(nodes[4]['translation'], origin)
    pivot = attach(None, name='steering', extras={'axis': axis}, translation=origin, children=[4])
    attach(pivot, mesh=len(meshes), name='forkAndBars', scale=source['scale'], translation=sub(translation, origin))
    meshes.append({'name': name+'_steering', 'primitives': moving})

    # All references are in the same neutral riding space. The +X axis of each
    # grip points towards the centre, following the sweep of the handlebar.
    x, y, z = (.249, .847, -.752) if bike else (.172, 1.1295, -.3803)
    for sign, side in [(-1, 'L'), (1, 'R')]:
        angle = math.atan2(-.1 if bike else 0, sign)
        attach(pivot, name='grip'+side, translation=sub(local(sign*x, y, z), origin),
               rotation=[0, math.sin(angle/2), 0, math.cos(angle/2)])
        if bike:
            attach(8 if sign == -1 else 10, name='shoe'+side, translation=[-sign*.14/scale, .0085/scale, 0])
    attach(0, name='saddle' if bike else 'deck',
           translation=sub(local(0, .96762 if bike else .149, 0), nodes[0]['translation']))

    # Pack shared attribute views once, dropping unused buffers from the original export.
    data, attributes, buffers = bytearray(), [], []
    def append(blob, **meta):
        buffers.append(dict(meta, buffer=0, byteOffset=len(data), byteLength=len(blob)))
        data.extend(pad(blob))
        return len(buffers)-1

    remap, copied = {}, {}
    for mesh in meshes:
        for prim in mesh['primitives']:
            for key, old in list(prim['attributes'].items()):
                if old not in remap:
                    a = accessors[old]
                    view = a['bufferView']
                    if view not in copied:
                        v = views[view]
                        start = v['byteOffset']
                        copied[view] = append(binary[start:start+v['byteLength']], byteStride=v['byteStride'], target=34962)
                    remap[old] = len(attributes)
                    attributes.append(dict(a, bufferView=copied[view]))
            prim['attributes'] = {k:remap[v] for k,v in prim['attributes'].items()}
            ix = prim['indices']
            prim['indices'] = len(attributes)
            buf = append(struct.pack('<%dH' % len(ix), *ix), target=34963)
            attributes.append(dict(type='SCALAR', componentType=5123, bufferView=buf, count=len(ix)))
    gltf.update(accessors=attributes, bufferViews=buffers, buffers=[dict(byteLength=len(data))])
    meta = pad(json.dumps(gltf, separators=(',', ':')).encode(), b' ')
    return (struct.pack('<4sIII4s', b'glTF', 2, 28+len(meta)+len(data), len(meta), b'JSON') +
            meta + struct.pack('<I4s', len(data), b'BIN\0') + data)


if __name__ == '__main__':
    src, dst = map(Path, sys.argv[1:])
    dst.mkdir(parents=True, exist_ok=True)
    for kind in ORIGINALS:
        filename = kind + '.glb'
        (dst / filename).write_bytes(build(kind, (src / filename).read_bytes()))
