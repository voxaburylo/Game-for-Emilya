"""Minimal reader for the district's Blitz3D models (one skinned mesh, rotation/position keys)."""
import struct


def _string(data, at):
    end = data.index(b'\0', at)
    return data[at:end].decode(), end + 1


def _chunks(data, at, end):
    while at < end:
        tag = data[at:at+4].decode()
        size = struct.unpack_from('<i', data, at+4)[0]
        yield tag, at+8, at+8+size
        at += 8 + size


def load(path):
    data = open(path, 'rb').read()
    assert data[:4] == b'BB3D'
    model = {'vertices': [], 'triangles': [], 'bones': [], 'fps': 24, 'frames': 0}

    def node(at, end, parent):
        name, at = _string(data, at)
        values = struct.unpack_from('<10f', data, at)
        at += 40
        bone = {'name': name, 'parent': parent, 'position': values[0:3],
                'rotation': values[6:10], 'vertices': [], 'keys': []}
        index = None
        for tag, start, stop in _chunks(data, at, end):
            if tag == 'MESH':
                for inner, a, b in _chunks(data, start+4, stop):
                    if inner == 'VRTS':
                        flags, sets, size = struct.unpack_from('<3i', data, a)
                        stride = 3 + (3 if flags & 1 else 0) + (4 if flags & 2 else 0) + sets*size
                        for offset in range(a+12, b, stride*4):
                            v = struct.unpack_from('<%df' % stride, data, offset)
                            model['vertices'].append(v[0:3] + v[3:6] + v[stride-sets*size:stride-sets*size+2])
                    elif inner == 'TRIS':
                        count = (b-a-4)//12
                        model['triangles'] += [struct.unpack_from('<3i', data, a+4+i*12) for i in range(count)]
            elif tag == 'ANIM':
                _, model['frames'], model['fps'] = struct.unpack_from('<2if', data, start)
            elif tag == 'BONE':
                if index is None:
                    index = len(model['bones'])
                    model['bones'].append(bone)
                bone['vertices'] += [struct.unpack_from('<if', data, o)[0] for o in range(start, stop, 8)]
            elif tag == 'KEYS':
                if index is None:
                    index = len(model['bones'])
                    model['bones'].append(bone)
                flags = struct.unpack_from('<i', data, start)[0]
                size = 4 + (12 if flags & 1 else 0) + (12 if flags & 2 else 0) + (16 if flags & 4 else 0)
                for o in range(start+4, stop, size):
                    key = {'frame': struct.unpack_from('<i', data, o)[0] - 1}
                    p = o + 4
                    if flags & 1:
                        key['position'] = struct.unpack_from('<3f', data, p); p += 12
                    if flags & 2:
                        p += 12
                    if flags & 4:
                        key['rotation'] = struct.unpack_from('<4f', data, p)
                    bone['keys'].append(key)
            elif tag == 'NODE':
                node(start, stop, index if index is not None else parent)

    for tag, start, stop in _chunks(data, 12, len(data)):
        if tag == 'NODE':
            node(start, stop, None)
    return model
