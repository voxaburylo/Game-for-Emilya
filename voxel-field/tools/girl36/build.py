"""Build from Girl.glb v1.0 after running simplify.cjs. Second argument: models/elina.glb."""

import json, struct, sys
import subprocess

s = open(sys.argv[1], "rb").read()
n = struct.unpack_from("<I", s, 12)[0]
j = json.loads(s[20 : 20 + n])
b = s[28 + n :]


def acc(k):
    import numpy as np

    a = j["accessors"][k]
    v = j["bufferViews"][a["bufferView"]]
    return np.frombuffer(
        b,
        {5121: "u1", 5123: "u2", 5125: "u4", 5126: "f4"}[a["componentType"]],
        offset=v.get("byteOffset", 0) + a.get("byteOffset", 0),
        count=a["count"] * {"VEC2": 2, "VEC3": 3, "VEC4": 4, "SCALAR": 1}[a["type"]],
    ).reshape(a["count"], -1)


import numpy as np, hashlib, copy
from scipy.spatial.transform import Rotation as Rot
from scipy.interpolate import CubicSpline
from pathlib import Path

assert (
    hashlib.sha256(s).hexdigest()
    == "6a14c0f19d1f8796dc387b2486c10c4efe00436d2480174dc65b640a8f85ff2f"
)
rig = Path(sys.argv[2]).read_bytes()
n = struct.unpack_from("<I", rig, 12)[0]
base = json.loads(rig[20 : 20 + n])
rb = rig[28 + n :]


def track(i):
    a = base["accessors"][i]
    v = base["bufferViews"][a["bufferView"]]
    return (
        np.frombuffer(
            rb,
            "<f4",
            count=a["count"] * {"VEC3": 3, "VEC4": 4, "SCALAR": 1}[a["type"]],
            offset=v.get("byteOffset", 0) + a.get("byteOffset", 0),
        )
        .reshape(a["count"], -1)
        .copy()
    )


names = [node["name"] for node in base["nodes"][:53]] + [
    "tail1",
    "tail2",
    "tail3",
    "tail4",
    "toel",
    "toer",
]
parents = {
    c: i
    for i, n in enumerate(base["nodes"][:53])
    for c in n.get("children", [])
    if c < 53
}
parents.update({53: 4, 54: 53, 55: 54, 56: 55, 57: 11, 58: 18})
xyz = np.zeros((len(names), 3))
rest = np.zeros_like(xyz)
for i, n in enumerate(base["nodes"][:53]):
    k = i
    while True:
        rest[i] += base["nodes"][k].get("translation", [0, 0, 0])
        if not k:
            break
        k = parents[k]
xyz[:5] = [[0, 556, 0], [0, 657, 0], [0, 799, 0], [0, 924, 0], [0, 1007, 0]]
xyz[53:57] = [[14, 1148, -147], [19, 1053, -205], [22, 954, -160], [20, 871, -164]]
for idx, side in enumerate([1, -1]):
    a = 5 + idx * 7
    xyz[a : a + 7] = [
        [side * 39, 895, 0],
        [side * 151, 870, 0],
        [side * 196, 699, -4],
        [side * 197, 510, 18],
        [side * 70, 556, 0],
        [side * 74, 323, 16],
        [side * 58, 73, -5 if side < 0 else 5],
    ]
    xyz[57 + idx] = [side * 60, 33, 68]
    for k, dx in enumerate([-21, -14, -4, 6, 17]):
        for t in range(3):
            xyz[(34 if side > 0 else 19) + 3 * k + t] = [
                side * (192 + dx - 3 * t),
                458 - t * 19 + (13 if k == 0 else 0),
                32 - k * 6 + 3 * t,
            ]
xyz[49:53] = [[-192, 451, 23], [-192, 450, 138], [-189, 449, 26], [-180, 411, 32]]
xyz *= 0.001


def smooth(a, b, x):
    u = np.clip((x - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


def skin(i, p):
    x, y, z = p.T * 1000
    ax = abs(x)
    sign = x >= 0
    W = np.zeros((len(p), len(xyz)), np.float32)

    def put(bone, w):
        if isinstance(bone, int):
            W[:, bone] += w
        else:
            for side, mask in [("l", sign), ("r", ~sign)]:
                W[:, names.index(bone + side)] += mask * w

    if i < 29:
        # Fixed cap and band, four independently moving ponytail segments.
        t = (
            np.clip((1150 - y) / 94, 0, 4) * smooth(-107, -170, z)
            if i in [22, 24]
            else np.zeros_like(y)
        )
        for k, bone in enumerate([4, 53, 54, 55, 56]):
            put(bone, np.maximum(0, 1 - abs(t - k)))
    elif i == 29:
        a = smooth(910, 966, y)
        b = smooth(966, 1030, y)
        put(2, 1 - a)
        put(3, a - b)
        put(4, b)
    elif i >= 41:
        side = "l" if i in (44, 45, 46, 49, 50) else "r"
        hip = smooth(460, 605, y)
        thigh = smooth(263, 385, y)
        shin = smooth(50, 124, y)
        if i >= 47:
            shin = np.zeros_like(y)
        for name, val in [
            ("hips", hip),
            ("thigh" + side, thigh - hip),
            ("shin" + side, shin - thigh),
            ("foot" + side, 1 - shin),
        ]:
            put(names.index(name), val)
    elif i in (39, 40):
        wrist = smooth(480, 533, y)
        put("hand", 1 - wrist)
        put("lowerarm", wrist)
    else:
        # Trim meshes include collar, hem and both cuffs in one primitive.
        arm = np.zeros_like(x)
        if i in (36, 37, 38):
            arm[:] = 1
        if i in (31, 32, 33):
            arm = ((ax > 150) & (y < 600) | ((ax > 102) & (y > 755))).astype(float)
        chest = smooth(671, 810, y)
        spine = smooth(541, 684, y)
        put(0, (1 - spine) * (1 - arm))
        put(1, (spine - chest) * (1 - arm))
        put(2, chest * (1 - arm))
        shoulder = smooth(760, 944, y) * (1 - smooth(156, 259, ax))
        elbow = smooth(635, 754, y)
        put(2, 0.54 * shoulder * arm)
        put("shoulder", 0.46 * shoulder * arm)
        put("upperarm", arm * (elbow - shoulder))
        put("lowerarm", arm * (1 - elbow))
    assert np.allclose(W.sum(axis=1), 1, atol=0.0001)
    ids = np.argsort(-W, axis=1)[:, :4]
    weights = np.take_along_axis(W, ids, axis=1)
    ids[weights == 0] = 0
    return ids.astype("u1"), weights


def blink(i, p):
    delta = np.zeros_like(p)
    if i not in (1, 2, 3, 4, 12, 13):
        return delta
    x, y, z = p.T
    a = (abs(x) - 0.045) / 0.030
    line = 1.124 - x * 0.078 - 0.009 * (1 - a * a)
    delta[:, 1] = (line - y) * (0.98 if i in (1, 12) else 0.94)
    if i in (1, 2, 12):
        delta[:, 2] = -0.026
    if i == 3:
        delta[:, 2] = 0.0018
    return delta


# Control points for the side silhouette in millimetres. The smooth curve
# displaces the centre of the face and fades out towards the temples.
profile = CubicSpline(
    [
        968,
        990,
        1010,
        1025,
        1035,
        1045,
        1055,
        1065,
        1073,
        1086,
        1105,
        1120,
        1142,
        1160,
        1184,
        1212,
        1250,
    ],
    [12, 21, 21, 20, 22, 23, 24, 28, 27, 20, 14, 17, 22, 22, 14, 5, 0],
    bc_type="clamped",
)


def face_depth(p):
    """Change only depth, with a common field for the skin and attached features."""
    x, y, z = p.T * 1000
    # Follow the slight tilt of the original head.
    x = x + 4 - (y - 1060) * 0.075
    y = y + 0.075 * x
    mask = smooth(10, 93, z) * smooth(111, 32, abs(x))
    depth = profile(np.clip(y, 968, 1250))
    # Keep the eye sockets behind the brow, give cheeks volume and avoid
    # pulling the corners of the mouth as far forward as the upper lip.
    socket = 5 * np.exp(-(((y - 1121) / 24) ** 2) - ((abs(x) - 49) / 29) ** 2)
    lip = 5 * np.exp(-(((y - 1047) / 14) ** 2)) * smooth(6, 40, abs(x))
    tip = 3 * np.exp(-(((y - 1086) / 8) ** 2) - (x / 17) ** 2)
    cheek = 3 * np.exp(-(((y - 1080) / 22) ** 2) - ((abs(x) - 54) / 24) ** 2)
    # Limit shearing across the irises without separating the surface of the
    # eye from the lids. Blend back to the cheek and brow outside each orbit.
    orbit = (
        smooth(12, 35, abs(x)) * smooth(78, 55, abs(x)) * smooth(29, 11, abs(y - 1124))
    )
    offset = depth + cheek - socket - lip - tip
    return mask * (offset + orbit * (12 - offset)) * 0.001


def sculpt_face(p, n, blink_delta):
    # Transform normal vectors with the inverse transpose of the displacement
    # Jacobian. Use the original smooth normals, including those along UV seams.
    eps = 0.0001
    gradient = np.column_stack(
        [
            (face_depth(p + axis) - face_depth(p - axis)) / (2 * eps)
            for axis in np.eye(3) * eps
        ]
    )
    normal = n - gradient * (n[:, 2:3] / (1 + gradient[:, 2:3]))
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-8)
    depth = face_depth(p)
    if blink_delta.any():
        blink_delta[:, 2] += face_depth(p + blink_delta) - depth
    p[:, 2] += depth
    return normal.astype("f4")


def export(lod):
    data = bytearray()
    g = dict(
        asset={"version": "2.0", "generator": "Riverside / Girl v1.0"},
        scene=0,
        scenes=[dict(nodes=[0])],
        nodes=[],
        meshes=[],
        materials=[],
        bufferViews=[],
        accessors=[],
        skins=[],
        animations=[],
        images=[],
        textures=[],
        samplers=j["samplers"],
        extensionsUsed=j["extensionsUsed"].copy(),
    )

    def blob(v):
        while len(data) % 4:
            data.append(0)
        g["bufferViews"].append(dict(buffer=0, byteOffset=len(data), byteLength=len(v)))
        data.extend(v)
        return len(g["bufferViews"]) - 1

    def add(x, typ=None, norm=False, limits=False):
        x = np.ascontiguousarray(x)
        if x.ndim == 1:
            x = x[:, None]
        a = dict(
            bufferView=blob(x.tobytes()),
            componentType={"uint8": 5121, "uint16": 5123, "float32": 5126}[
                str(x.dtype)
            ],
            count=len(x),
            type=typ or {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4"}[x.shape[1]],
        )
        if norm:
            a["normalized"] = True
        if limits:
            a.update(min=x.min(0).tolist(), max=x.max(0).tolist())
        g["accessors"].append(a)
        return len(g["accessors"]) - 1

    if "--png" in sys.argv:
        for k, im in enumerate(j["images"]):
            v = j["bufferViews"][im["bufferView"]]
            image = b[v["byteOffset"] : v["byteOffset"] + v["byteLength"]]
            g["images"].append(
                dict(name=im["name"], mimeType="image/png", bufferView=blob(image))
            )
            g["textures"].append(dict(source=k, sampler=0))
    else:
        g["extensionsUsed"].append("KHR_texture_basisu")
        g["extensionsRequired"] = ["KHR_texture_basisu"]
        for k, im in enumerate(j["images"]):
            path = Path(f"cloth{k}.ktx2")
            if lod == "high":
                v = j["bufferViews"][im["bufferView"]]
                src = path.with_suffix(".png")
                src.write_bytes(b[v["byteOffset"] : v["byteOffset"] + v["byteLength"]])
                subprocess.run(
                    [
                        "basisu",
                        "-ktx2",
                        "-q",
                        "255",
                        "-mipmap",
                        "-output_file",
                        str(path),
                        str(src),
                    ],
                    check=True,
                )
            g["images"].append(
                dict(
                    name=im["name"],
                    mimeType="image/ktx2",
                    bufferView=blob(path.read_bytes()),
                )
            )
            g["textures"].append(
                dict(extensions={"KHR_texture_basisu": {"source": k}}, sampler=0)
            )
    for i, name in enumerate(names):
        node = dict(
            name=name, translation=(xyz[i] - (xyz[parents[i]] if i else 0)).tolist()
        )
        children = [k for k in parents if parents[k] == i]
        if children:
            node["children"] = children
        g["nodes"].append(node)
    ibm = np.tile(np.eye(4, dtype="f4"), (len(xyz), 1, 1))
    ibm[:, 3, :3] = -xyz
    g["skins"].append(
        dict(
            skeleton=0,
            joints=list(range(len(xyz))),
            inverseBindMatrices=add(ibm.reshape(-1, 16), "MAT4"),
        )
    )
    groups = {}
    for i, m in enumerate(j["meshes"]):
        prim = m["primitives"][0]
        a = prim["attributes"]
        mi = prim["material"]
        mat = j["materials"][mi]
        group = (
            mi
            if mi in (1, 2, 23, 32, 35)
            else (
                16
                if 16 <= mi <= 19
                else 24 if mi in (*range(20, 22), *range(24, 31), 33, 34, 36) else 0
            )
        )
        ix = np.fromfile(lod + str(i) + ".idx", "u4")
        active, idx = np.unique(ix, return_inverse=True)
        p = acc(a["POSITION"])[active]
        n = acc(a["NORMAL"])[active]
        c = (
            acc(a["COLOR_0"])[active][:, :3].copy()
            if "COLOR_0" in a
            else np.ones_like(p)
        )
        c *= mat["pbrMetallicRoughness"].get("baseColorFactor", [1, 1, 1])[:3]
        # Preserve painted hair gradients, with cooler highlights and soft root occlusion.
        if mi in (16, 17, 18, 19):
            c *= np.array([0.975, 1.045, 1.27])
            c *= (0.93 + 0.08 * smooth(0.95, 1.30, p[:, 1]))[:, None]
        if mi == 1:
            c *= np.array([0.94, 0.96, 0.90])
        bones, w = skin(i, p)
        blink_delta = blink(i, p)
        if i <= 25:  # include fine hair at the hairline
            n = sculpt_face(p, n, blink_delta)
        attrs = dict(
            POSITION=p,
            NORMAL=n,
            JOINTS_0=bones,
            WEIGHTS_0=w,
            COLOR_0=np.round(
                np.column_stack((c.clip(0, 1), np.ones(len(c)))) * 65535
            ).astype("u2"),
            blink=blink_delta,
        )
        if "TEXCOORD_0" in a:
            attrs["TEXCOORD_0"] = acc(a["TEXCOORD_0"])[active]
        groups.setdefault(group, []).append((idx.reshape(-1), attrs))
    for mi, parts in groups.items():
        m = copy.deepcopy(j["materials"][mi])
        m["pbrMetallicRoughness"].pop("baseColorFactor", None)
        if mi == 0:
            m["pbrMetallicRoughness"]["roughnessFactor"] = 0.62
        if mi == 16:
            m["pbrMetallicRoughness"]["roughnessFactor"] = 0.44
        m["doubleSided"] = mi in (16, 24, 23, 32, 35)
        offset = 0
        indices = []
        for ix, attrs in parts:
            indices.append(ix + offset)
            offset += len(attrs["POSITION"])
        assert offset < 65535
        arrays = {
            k: np.concatenate([attrs[k] for ix, attrs in parts]) for k in parts[0][1]
        }
        morph = arrays.pop("blink")
        prim = dict(
            attributes={
                k: add(v, norm=k == "COLOR_0", limits=k == "POSITION")
                for k, v in arrays.items()
            },
            indices=add(np.concatenate(indices).astype("u2")),
            material=len(g["materials"]),
        )
        mesh = dict(name="Girl_" + str(mi), primitives=[prim])
        if morph.any():
            prim["targets"] = [dict(POSITION=add(morph, limits=True))]
            mesh.update(weights=[0], extras={"targetNames": ["Blink"]})
        g["materials"].append(m)
        g["scenes"][0]["nodes"].append(len(g["nodes"]))
        g["nodes"].append(dict(mesh=len(g["meshes"]), name=mesh["name"], skin=0))
        g["meshes"].append(mesh)
    animations(g, add)
    while len(data) % 4:
        data.append(0)
    g["buffers"] = [dict(byteLength=len(data))]
    txt = json.dumps(g, separators=(",", ":")).encode()
    txt += b" " * ((-len(txt)) % 4)
    path = Path("portable" if "--png" in sys.argv else "out") / (
        "girl.glb" if lod == "high" else "girl-mobile.glb"
    )
    path.parent.mkdir(exist_ok=True)
    path.write_bytes(
        struct.pack(
            "<4sIII4s", b"glTF", 2, 28 + len(data) + len(txt), len(txt), b"JSON"
        )
        + txt
        + struct.pack("<I4s", len(data), b"BIN\0")
        + data
    )
    print(path, len(data), len(g["meshes"]))


def animations(g, add):
    # Retarget the game's child actions in joint space. Compensate for the
    # different bind pose at both ends of each limb, without scaling its mesh.
    align = [Rot.identity() for _ in names]
    for offset in (0, 7):
        for i in (6, 7, 9, 10):
            k = i + offset
            v = rest[k + 1] - rest[k]
            u = xyz[k + 1] - xyz[k]
            align[k] = Rot.align_vectors(v[None], u[None])[0]

    def write(name, channels):
        an = dict(name=name, samplers=[], channels=[])
        times = {}
        for (i, path), (t, x) in channels.items():
            if len(t) > 2 and np.max(abs(x - x[0])) < 0.00001:
                t, x = t[[0, -1]], x[[0, -1]]
            t = t.astype("f4")
            key = t.tobytes()
            if key not in times:
                times[key] = add(t, limits=True)
            an["channels"].append(
                dict(sampler=len(an["samplers"]), target=dict(node=i, path=path))
            )
            an["samplers"].append(dict(input=times[key], output=add(x.astype("f4"))))
        g["animations"].append(an)

    for anim in base["animations"]:
        name = anim["name"]
        if name in ("Walk", "Twirl", "ResidentIdle"):
            continue
        channels = {}
        for c in anim["channels"]:
            k = c["target"]["node"]
            path = c["target"]["path"]
            if k >= 19 or path == "scale":
                continue
            sm = anim["samplers"][c["sampler"]]
            t = track(sm["input"]).ravel()
            v = track(sm["output"])
            if path == "rotation":
                q = (
                    (align[parents[k]].inv() if k else Rot.identity())
                    * Rot.from_quat(v)
                    * align[k]
                )
                u = t / t[-1] * np.pi * 2
                # Swing from the sleeve's own neutral axis. Keep clearance at the hips.
                if name in ["Idle", "Walking_A", "Running_A"] and k in [
                    6,
                    7,
                    8,
                    13,
                    14,
                    15,
                ]:
                    f = 1 if k < 13 else -1
                    idle = name == "Idle"
                    run = name == "Running_A"
                    a = f * np.cos(u - 0.27)
                    if k in (6, 13):
                        pitch = (
                            0.028 + 0.025 * np.sin(u)
                            if idle
                            else (0.57 if run else 0.32) * a + (0.22 if run else 0.08)
                        )
                        roll = f * (
                            0.043 + (0.012 if idle else 0.05) * np.sin(u * 2 + 0.3) ** 2
                        )
                    elif k in (7, 14):
                        pitch = (
                            -0.065
                            if idle
                            else (-0.98 if run else -0.23) + (0.17 if run else 0.10) * a
                        ) + 0.019 * np.sin(2 * u)
                        roll = f * 0.022 * np.cos(u)
                    else:
                        pitch = 0.038 * np.sin(u - 0.55) * f
                        roll = f * 0.032 * np.sin(u)
                    q = Rot.from_euler("xz", np.column_stack([pitch, roll]))
                v = q.as_quat()
                for h in range(1, len(v)):
                    if v[h - 1] @ v[h] < 0:
                        v[h] *= -1
            elif k == 0:
                v = (v - rest[0]) * 0.98 + xyz[0]
            else:
                continue
            channels[k, path] = t, v
        write(name, channels)
    # In-place versions for animation viewers. The world uses its own ground
    # contact, take-off and landing solver to follow variable-height surfaces.
    for name in ("Jump", "Turn_Left", "Turn_Right"):
        jump = name == "Jump"
        f = 1 if name == "Turn_Left" else -1
        t = np.linspace(0, 1, 31)
        pulse = np.sin(t * np.pi) ** 2
        load = (
            np.sin(np.pi * np.minimum(1, t / 0.28)) ** 2
            + np.sin(np.pi * np.maximum(0, (t - 0.7) / 0.30)) ** 2
        )
        channels = {}

        def angles(k, x=0, y=0, z=0):
            v = np.column_stack([np.broadcast_to(a, t.shape) for a in (x, y, z)])
            channels[k, "rotation"] = t, Rot.from_euler("xyz", v).as_quat()

        if jump:
            angles(1, 0.19 * load - 0.09 * pulse)
            for k, s in [(0, 1), (7, -1)]:
                angles(9 + k, -0.48 * load - (0.49 + s * 0.1) * pulse)
                angles(10 + k, 0.96 * load + 0.74 * pulse)
                angles(11 + k, -0.48 * load + 0.22 * pulse)
                angles(6 + k, 0.43 * load - 0.87 * pulse, 0, s * 0.25 * pulse)
                angles(7 + k, -0.32 * pulse)
            v = np.tile(xyz[0], (len(t), 1))
            v[:, 1] -= 0.057 * load
            channels[0, "translation"] = t, v
        else:
            angles(0, 0, f * 0.23 * pulse)
            angles(2, 0, f * 0.25 * pulse)
            angles(4, 0, f * 0.24 * np.sin(np.pi * t**0.8) ** 2)
            for k, s in [(0, 1), (7, -1)]:
                step = np.sin(np.pi * np.clip(2 * t - (0 if s == f else 1), 0, 1)) ** 2
                angles(9 + k, -0.34 * step, -f * 0.18 * pulse)
                angles(10 + k, 0.65 * step)
                angles(11 + k, -0.31 * step)
                angles(6 + k, -s * f * 0.23 * pulse, 0, s * 0.09 * pulse)
        write(name, channels)


for level in ("high", "mobile"):
    export(level)
