"""Build the wooden-handled garden spade for both Three.js (metres) and Luanti."""
from collections import defaultdict
import io
import json
import math
from pathlib import Path
import struct

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "voxel-field"
# Material strips on one atlas also fit Luanti's single entity texture.
WOOD, STEEL, EDGE, RIVET, GRIP = range(5)
rng = np.random.default_rng(34)
y, x = np.mgrid[0:256, 0:64]
grain = x + 1.7 * np.sin(y * .041 + x * .13) + 1.5 * np.sin(y * .019 - x * .21)
fibres = np.maximum(0, np.cos(grain * 1.7)) ** 8
wood = 5 * np.cos(grain * .35) - 14 * fibres + rng.normal(0, 1.9, y.shape)
brushed = 2 * np.sin(x * 1.1) + rng.normal(0, 1.6, y.shape)
columns = []
for color, detail in [([151, 103, 58], wood), ([92, 111, 116], brushed),
                      ([158, 165, 160], brushed), ([72, 78, 74], brushed), ([54, 86, 62], brushed)]:
    columns.append(np.uint8(np.clip(np.array(color) + detail[:, :, None], 0, 255)))
atlas = Image.fromarray(np.concatenate(columns, axis=1))
atlas.save(ROOT / "district/textures/district_garden_spade.png")
image_buf = io.BytesIO()
atlas.save(image_buf, format="PNG")

vertices, texcoords = [], []
faces = defaultdict(list)


def vertex(p, uv, material):
    vertices.append(p)
    # Padding separates adjacent strips even when bilinear filtering.
    texcoords.append(((material * 64 + 2 + uv[0] * 60) / 320, .01 + uv[1] * .98))
    return len(vertices) - 1


def quad(material, a, b, c, d):
    faces[material].extend([(a, b, c), (a, c, d)])


def lathe(profile, material, sides=20, offset=(0, 0, 0), axis="y"):
    """Closed rings, with their pairs ordered from the negative to positive axis."""
    rings = []
    for h, radius in profile:
        ring = []
        for j in range(sides + 1):
            angle = 2 * math.pi * j / sides
            px, pz = radius * math.cos(angle), radius * math.sin(angle)
            p = (px, h, pz) if axis == "y" else (h, px, pz)
            v = (h - profile[0][0]) / (profile[-1][0] - profile[0][0])
            ring.append(vertex(tuple(a+b for a,b in zip(p, offset)), (j/sides, v), material))
        rings.append(ring)
    for lo, hi in zip(rings, rings[1:]):
        for j in range(sides):
            if axis == "y":
                quad(material, lo[j], hi[j], hi[j+1], lo[j+1])
            else:
                quad(material, lo[j], lo[j+1], hi[j+1], hi[j])
    for row, h, invert in [(rings[0], profile[0][0], False), (rings[-1], profile[-1][0], True)]:
        p = (0,h,0) if axis == "y" else (h,0,0)
        cap = vertex(tuple(a+b for a,b in zip(p,offset)), (.5,.5), material)
        for j in range(sides):
            flip = invert if axis == "y" else not invert
            faces[material].append((cap,row[j+1],row[j]) if flip else (cap,row[j],row[j+1]))


# The wooden crossbar and green fork leave both hand-contact markers in place.
lathe([(-.345,.017),(-.28,.020),(-.21,.018),(.09,.018),(.40,.019),(.65,.021),
       (.71,.020),(.74,.017)], WOOD)
lathe([(-.072,.016),(-.061,.019),(-.025,.016),(.025,.016),(.061,.019),(.072,.016)],
      WOOD,20,offset=(0,-.447,0),axis="x")
lathe([(-.347,.024),(-.337,.026),(-.302,.024),(-.294,.021)],GRIP)
for sign in [-1,1]:
    rings=[]
    for x0,y0,r in [(0,-.325,.022),(.033,-.350,.017),(.055,-.386,.014),(.069,-.425,.012),(.069,-.447,.016)]:
        ring=[]
        for k in range(13):
            a=k*np.pi/6
            ring.append(vertex((sign*x0+r*np.cos(a),y0,r*np.sin(a)),(k/12,.5),GRIP))
        if rings:
            for k in range(12):quad(GRIP,rings[-1][k],rings[-1][k+1],ring[k+1],ring[k])
        rings.append(ring)
lathe([(.619,.021),(.623,.024),(.634,.024),(.638,.0225),(.707,.026),
       (.749,.029),(.775,.022),(.788,.006)], STEEL)
lathe([(-.025,.006),(-.023,.009),(-.020,.010),(.020,.010),(.023,.009),(.025,.006)],
      RIVET, 12, offset=(0,.666,0), axis="x")

# The rolled shoulders form boot treads. The central socket blends into a cupped blade.
blade = [(.746,.105),(.757,.115),(.774,.119),(.835,.124),(.903,.117),(.953,.096),
         (.990,.069),(1.016,.043),(1.033,.017),(1.040,.0015)]
front, back = [], []
for h, width in blade:
    fr, bk = [], []
    t = (h-blade[0][0]) / (blade[-1][0]-blade[0][0])
    for j in range(13):
        u = (j - 6) / 6
        # Accommodate the pressed socket down the middle and curve the wings forward.
        z = -.030 * math.sin(math.pi * t) + .027 * u*u * math.sin(math.pi * (t+.16)/1.16)
        z -= .013 * math.exp(-18*u*u) * (1-t)**1.5
        fr.append(vertex((u*width, h, z), ((1+u)*.5,t), STEEL))
        bk.append(vertex((u*width, h, z-.0038),((1+u)*.5,t), STEEL))
    front.append(fr)
    back.append(bk)
for i in range(len(blade)-1):
    for j in range(12):
        quad(STEEL,front[i][j],front[i][j+1],front[i+1][j+1],front[i+1][j])
        quad(STEEL,back[i][j],back[i+1][j],back[i+1][j+1],back[i][j+1])
for side in [-1,1]:
    column = 0 if side < 0 else -1
    for i in range(len(blade)-1):
        a,b,c,d = front[i][column],front[i+1][column],back[i+1][column],back[i][column]
        # A narrow polished bevel catches light along both cutting edges.
        def bevel(index, inset):
            px,py,pz=vertices[index]
            return vertex((px-inset*side*.0028,py,pz+inset*.0009),(.5,.5),EDGE)
        ids=[bevel(n, inset) for n,inset in [(a,1),(b,1),(c,0),(d,0)]]
        quad(EDGE,*(ids if side<0 else ids[::-1]))
    lathe([(-.044,.003),(-.042,.007),(.041,.007),(.044,.004)], STEEL, 10,
          offset=(side*.072,.749,.002), axis="x")

xyz=np.array(vertices)
normal=np.zeros_like(xyz)
for group in faces.values():
    for a,b,c in group:
        n=np.cross(xyz[b]-xyz[a],xyz[c]-xyz[a])
        for v in (a,b,c):
            normal[v]+=n
normal/=np.maximum(1e-12,np.linalg.norm(normal,axis=1))[:,None]

# Luanti's OBJ conversion mirrors X on import. Reflect once during export so the
# native asset's local toolright axis agrees with the web scene.
out=["# Garden spade; local +Y points from grip toward the blade. Ten units per metre."]
out.extend("v %.6f %.6f %.6f"%(-x*10,y*10,z*10) for x,y,z in xyz)
out.extend("vt %.6f %.6f"%(u,1-v) for u,v in texcoords)
out.extend("vn %.6f %.6f %.6f"%(-x,y,z) for x,y,z in normal)
for group in faces.values():
    for a,b,c in group:
        out.append("f "+" ".join(f"{n+1}/{n+1}/{n+1}" for n in (c,b,a)))
(ROOT/"district/models/district_garden_spade.obj").write_text("\n".join(out)+"\n")

binary=bytearray()
doc={"asset":{"version":"2.0","generator":"Riverside garden spade"},"scene":0,"scenes":[{"nodes":[0]}],
     "nodes":[{"mesh":0,"name":"Garden spade"}],"bufferViews":[],"accessors":[]}


def view(data):
    while len(binary)%4: binary.append(0)
    doc["bufferViews"].append({"buffer":0,"byteOffset":len(binary),"byteLength":len(data)})
    binary.extend(data)
    return len(doc["bufferViews"])-1


def accessor(array, dtype, code, kind, bounds=False):
    values=np.asarray(array,dtype=dtype)
    entry={"bufferView":view(values.tobytes()),"componentType":code,"count":len(values),"type":kind}
    if bounds:
        entry.update(min=values.min(axis=0).tolist(),max=values.max(axis=0).tolist())
    doc["accessors"].append(entry)
    return len(doc["accessors"])-1


attributes={"POSITION":accessor(xyz,"<f4",5126,"VEC3",True),
            "NORMAL":accessor(normal,"<f4",5126,"VEC3"),
            "TEXCOORD_0":accessor(texcoords,"<f4",5126,"VEC2")}
doc["meshes"]=[{"primitives":[{"attributes":attributes,"material":k,
    "indices":accessor(np.ravel(faces[k]),"<u2",5123,"SCALAR")} for k in range(5)]}]
doc["images"]=[{"mimeType":"image/png","bufferView":view(image_buf.getvalue())}]
doc["textures"]=[{"source":0}]
doc["materials"]=[{"name":name,"pbrMetallicRoughness":{"baseColorTexture":{"index":0},
    "metallicFactor":metal,"roughnessFactor":rough}} for name,metal,rough in
    [("Oiled ash",0,.63),("Stamped steel",.38,.54),("Ground edge",.54,.36),("Socket pin",.36,.49),("Green handle",.1,.64)]]
while len(binary)%4: binary.append(0)
doc["buffers"]=[{"byteLength":len(binary)}]
header=json.dumps(doc,separators=(",",":")).encode()
header+=b" "*(-len(header)%4)
(ROOT/"walk/models/garden-spade.glb").write_bytes(
    struct.pack("<4sII",b"glTF",2,28+len(header)+len(binary))+
    struct.pack("<I4s",len(header),b"JSON")+header+struct.pack("<I4s",len(binary),b"BIN\0")+binary)
