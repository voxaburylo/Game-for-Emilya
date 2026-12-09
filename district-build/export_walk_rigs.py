"""Bake the skinned resident, deer and fox for the light forest walk (voxel-field/walk).

The walk plays the same key frames as Luanti, so the models and their motion are
authored once, in voxel-field/district/tools/. Run from the repository root:

    python3 district-build/export_walk_rigs.py

File layout (little endian): uint32 length of a JSON header, the header padded with
spaces to four bytes, float32 vertices (position, normal, uv), one uint8 bone index per
vertex padded to four bytes, uint16 triangle indices.
"""
import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import b3d  # noqa: E402

MODELS = {'resident': 'district_resident', 'deer': 'district_wildlife_deer', 'fox': 'district_wildlife_fox'}


# Frame ranges authored by voxel-field/district/tools/make_resident.py and make_wildlife.py.
ANIMAL = {'idle': [0, 96], 'walk': [100, 124], 'browse': [130, 274], 'run': [280, 296]}
CLIPS = {'resident': {'idle': [0, 144], 'walk': [150, 174], 'sit': [180, 228], 'run': [234, 250]},
         'deer': ANIMAL, 'fox': ANIMAL}


def pad(data, fill=b'\0'):
    return data + fill * (-len(data) % 4)


def export(name, source):
    model = b3d.load(ROOT / 'voxel-field/district/models' / (source + '.b3d'))
    count = len(model['vertices'])
    assert count < 65536
    owner = [0] * count
    bones = []
    for index, bone in enumerate(model['bones']):
        for vertex in bone['vertices']:
            owner[vertex] = index
        x, y, z = bone['position']
        keys = bone['keys']
        track = {'frames': [k['frame'] for k in keys],
                 # Blitz3D is left handed with +Z forward; three.js looks down -Z.
                 'rotations': [round(v, 5) for k in keys for v in
                               (k['rotation'][1], k['rotation'][2], -k['rotation'][3], k['rotation'][0])]}
        if keys and 'position' in keys[0]:
            track['positions'] = [round(v, 4) for k in keys for v in
                                  (k['position'][0], k['position'][1], -k['position'][2])]
        bones.append({'name': bone['name'], 'parent': -1 if bone['parent'] is None else bone['parent'],
                      'position': [round(x, 4), round(y, 4), round(-z, 4)], **track})
    header = pad(json.dumps({'vertices': count, 'indices': len(model['triangles']) * 3,
                             'fps': model['fps'], 'clips': CLIPS[name], 'bones': bones},
                            separators=(',', ':')).encode(), b' ')
    vertices = b''.join(struct.pack('<8f', v[0], v[1], -v[2], v[3], v[4], -v[5], v[6], 1 - v[7])
                        for v in model['vertices'])
    indices = b''.join(struct.pack('<3H', a, c, b) for a, b, c in model['triangles'])
    target = ROOT / 'voxel-field/walk' / (name + '.rig')
    target.write_bytes(struct.pack('<I', len(header)) + header + vertices + pad(bytes(owner)) + indices)
    print(target.relative_to(ROOT), count, 'vertices', len(bones), 'bones', target.stat().st_size, 'bytes')


if __name__ == '__main__':
    for name, source in MODELS.items():
        export(name, source)
