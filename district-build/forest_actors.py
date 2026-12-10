"""Bake the bundled glTF actors for Luanti's legacy single-timeline B3D renderer."""
import io
import json
import struct
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parents[1] / "voxel-field"
PEOPLE = ("resident","mark","lina","ilya")
SIZES = {**dict.fromkeys(PEOPLE,1.76), "deer": 1.43, "fox": .57, "horse": 1.75, "husky": .66, "stag": 1.9, "wolf": .86}
PERSON = {"Idle":(0,144), "Walking_A":(150,174), "Sit_Chair_Idle":(180,228), "Running_A":(234,250),
          "Swim":(256,296), "Tread":(300,352), "Fishing":(360,422), "Reel":(430,459),"EquipRod":(466,495),"Dig":(502,569),"Plant":(576,641)}
ANIMAL = {"Idle":(0,96), "Walk":(100,124), "Eating":(130,274), "Gallop":(280,296)}

def ints(*a): return struct.pack("<%di" % len(a), *a)
def floats(*a): return struct.pack("<%df" % len(a), *a)
def string(s): return s.encode()+b"\0"
def chunk(tag, data): return tag.encode()+ints(len(data))+data

def bake(kind):
    raw=(ROOT/"walk/models"/(kind+".glb")).read_bytes()
    n=struct.unpack_from("<I",raw,12)[0]
    d=json.loads(raw[20:20+n]); buf=raw[28+n:]
    def view(i):
        v=d["bufferViews"][i]; s=v.get("byteOffset",0)
        return buf[s:s+v["byteLength"]]
    def accessor(i):
        a=d["accessors"][i]; v=d["bufferViews"][a["bufferView"]]
        types={5126:"<f4",5125:"<u4",5123:"<u2",5121:"u1"}
        cols={"VEC2":2,"VEC3":3,"VEC4":4,"MAT4":16,"SCALAR":1}[a["type"]]
        dtype=np.dtype(types[a["componentType"]]); stride=v.get("byteStride",dtype.itemsize*cols)
        return np.ndarray((a["count"],cols),dtype,buffer=view(a["bufferView"]),offset=a.get("byteOffset",0),strides=(stride,dtype.itemsize))
    nodes=d["nodes"]; skin=d["skins"][0]
    inverse=accessor(skin["inverseBindMatrices"]).reshape(-1,4,4).transpose(0,2,1)
    animations={}
    for clip in d["animations"]:
        tracks=[]
        for ch in clip["channels"]:
            samp=clip["samplers"][ch["sampler"]]
            tracks.append((ch["target"]["node"],ch["target"]["path"],accessor(samp["input"]).ravel(),accessor(samp["output"])))
        animations[clip["name"]]=tracks

    def pose(clip,t):
        tracks=animations[clip];time=max(times[-1] for _,_,times,_ in tracks)*t
        trs=[{k:np.asarray(v,dtype=float) for k,v in node.items() if k in ("translation","rotation","scale")} for node in nodes]
        for i,k,times,values in tracks:
            hi=min(np.searchsorted(times,time,side="right"),len(times)-1);lo=max(0,hi-1)
            alpha=np.clip((time-times[lo])/(times[hi]-times[lo]),0,1) if hi!=lo else 0
            a,b=values[lo],values[hi]
            if k=="rotation" and a@b<0:b=-b
            trs[i][k]=a+(b-a)*alpha
        mats=[None]*len(nodes)
        def visit(i,parent):
            v=trs[i];m=np.eye(4)
            if "matrix" in nodes[i]:m=np.array(nodes[i]["matrix"]).reshape(4,4).T
            else:
                m[:3,:3]=Rotation.from_quat(v.get("rotation",[0,0,0,1])).as_matrix()*v.get("scale",[1,1,1])
                m[:3,3]=v.get("translation",[0,0,0])
            mats[i]=parent@m
            for c in nodes[i].get("children",[]):visit(c,mats[i])
        for i in d["scenes"][0]["nodes"]:visit(i,np.eye(4))
        return np.array([mats[i] for i in skin["joints"]])@inverse

    name="district_trail_"+kind
    if kind in PEOPLE:
        # At the district camera distance a 1024px atlas preserves face detail while
        # keeping all four native skins affordable on a tablet.
        image=Image.open(io.BytesIO(view(d["images"][0]["bufferView"])))
        image.resize((1024,1024),Image.Resampling.LANCZOS).save(ROOT/"district/textures"/(name+".png"))
    else:
        colors=np.array([m["pbrMetallicRoughness"].get("baseColorFactor",[1]*4)[:3] for m in d["materials"]])
        colors=np.where(colors<.00313,12.92*colors,1.055*colors**(1/2.4)-.055)
        atlas=np.tile(np.repeat((colors*255).round().astype("uint8"),8,axis=0)[None,:,:],(8,1,1))
        Image.fromarray(atlas).save(ROOT/"district/textures"/(name+".png"))
    vertices=[]; triangles=[]; weights=[]; joints=[]; offset=0
    for node in nodes:
        if "mesh" not in node or "skin" not in node:continue
        for prim in d["meshes"][node["mesh"]]["primitives"]:
            a=prim["attributes"];pos=accessor(a["POSITION"]);norm=accessor(a["NORMAL"])
            uv=accessor(a["TEXCOORD_0"]) if kind in PEOPLE else np.tile([(prim["material"]+.5)/len(colors),.5],(len(pos),1))
            vertices.append(np.c_[pos,norm,uv]);weights.append(accessor(a["WEIGHTS_0"]));joints.append(accessor(a["JOINTS_0"]))
            triangles.append(accessor(prim["indices"]).astype(int).reshape(-1,3)[:,[0,2,1]]+offset);offset+=len(pos)
    vertices=np.concatenate(vertices);weights=np.concatenate(weights);joints=np.concatenate(joints)
    weights=weights/weights.sum(axis=1,keepdims=True)
    bind=pose("Idle",0)
    xyz=np.c_[vertices[:,:3],np.ones(len(vertices))]
    standing=np.einsum("vk,vkij,vj->vi",weights,bind[joints],xyz)
    size=SIZES[kind]*10/np.ptp(standing[:,1])
    basis=np.diag([-size,size,size,1]);basis[1,3]=-standing[:,1].min()*size
    vertices[:,:3]=(xyz@basis.T)[:,:3];vertices[:,3]*=-1
    keys=[bytearray() for _ in inverse]
    ranges=PERSON if kind in PEOPLE else ANIMAL
    for clip,(start,end) in ranges.items():
        for frame in sorted(set(range(start,end+1,2))|{end}):
            transform=basis@pose(clip,(frame-start)/(end-start))@np.linalg.inv(basis)
            scale=np.linalg.norm(transform[:,:3,:3],axis=1)
            quat=Rotation.from_matrix(transform[:,:3,:3]/scale[:,None,:]).inv().as_quat()
            for i,k in enumerate(keys):
                x,y,z,w=quat[i]
                k.extend(ints(frame+1)+floats(*transform[i,:3,3],*scale[i],w,x,y,z))
    identity=floats(0,0,0,1,1,1,1,0,0,0)
    bones=bytearray()
    for i,keys_i in enumerate(keys):
        verts,slots=np.where((joints==i)&(weights>0))
        if not len(verts):continue
        bone=b"".join(ints(v)+floats(weights[v,slot]) for v,slot in zip(verts,slots))
        bones.extend(chunk("NODE",string(nodes[skin["joints"][i]]["name"])+identity+chunk("BONE",bone)+chunk("KEYS",ints(7)+keys_i)))
    mesh=chunk("MESH",ints(-1)+chunk("VRTS",ints(1,1,2)+vertices.astype("<f4").tobytes())+chunk("TRIS",ints(0)+np.concatenate(triangles).astype("<i4").tobytes()))
    tex=chunk("TEXS",string(name+".png")+ints(1,2)+floats(0,0,1,1,0))
    brush=chunk("BRUS",ints(1)+string(name)+floats(1,1,1,1,0)+ints(1,0,0))
    root=chunk("NODE",string(name)+identity+mesh+chunk("ANIM",ints(0,max(v[1] for v in ranges.values())+1)+floats(24))+bones)
    (ROOT/"district/models"/(name+".b3d")).write_bytes(chunk("BB3D",ints(1)+tex+brush+root))

    if kind in PEOPLE:
        # B3D stores skinning matrices at the mesh origin, so an attached prop
        # cannot use the wrist node's origin. Sample the two real grip markers
        # in exported character space, including the foot-floor adjustment.
        grips={}
        def marker_frame(clip,t):
            mats=pose(clip,t)
            positions=[]
            markers=["rodgripr","rodguider","toolright"]
            if clip=="Plant":markers.append("seedr")
            for marker in markers:
                index=next(i for i,j in enumerate(skin["joints"]) if nodes[j]["name"]==marker)
                world=mats[index]@np.linalg.inv(inverse[index])
                positions.append((basis@world[:,3])[:3]/10)
            guide=positions[1]-positions[0]
            right=positions[2]-positions[0]
            return np.r_[positions[-1] if clip=="Plant" else positions[0],guide/np.linalg.norm(guide),right/np.linalg.norm(right)]
        for action,clip in [("fish","Fishing"),("reel","Reel"),("equip","EquipRod"),("dig","Dig"),("plant","Plant")]:
            grips[action]=[marker_frame(clip,t) for t in np.linspace(0,1,33 if action in ("equip","dig","plant") else 9)]
        poses={}
        for name,clip,t in [("equipPickup","EquipRod",.30),("digPickup","Dig",.20),
                            ("digTouch","Dig",.44),("digImpact","Dig",.54),("digThrow","Dig",.75),
                            ("digDrop","Dig",.92),("plantRelease","Plant",.50),("plantCover","Plant",.79)]:
            # Native B3D flips X; the Three actor wrapper turns the GLB 180°.
            # Relative to native, only Z changes sign in Three actor-local data.
            origin,axis,right=marker_frame(clip,t).reshape(3,3)*[1,1,-1]
            values={"origin":origin,"axis":axis,"right":right}
            if name in ("digTouch","digImpact","digThrow"):values["toe"]=origin+1.04*axis
            if name=="plantRelease":values["target"]=origin*[1,0,1]
            poses[name]={k:np.round(v,5).tolist() for k,v in values.items()}
        grips["poses"]=poses
        return grips


def write_grips(grips):
    rows=["-- Generated with the resident B3D models by district-build/forest_actors.py.",
          "-- Samples start at the tool grip (or index pad for planting), in character-local metres.",
          "-- Remaining components are the unit shaft direction and perpendicular axis.", "return {"]
    poses={}
    for kind,clips in grips.items():
        poses[kind]=clips["poses"]
        rows.append("    "+kind+"={")
        for clip,samples in clips.items():
            if clip=="poses":continue
            rows.append("        "+clip+"={")
            for v in samples:rows.append("            {"+",".join(f"{n:.5f}" for n in v)+"},")
            rows.append("        },")
        rows.append("    },")
    rows.append("}")
    (ROOT/"walk/models/tool-poses.json").write_text(json.dumps(poses,separators=(",",":"))+"\n")
    (ROOT/"district/resident_grips.lua").write_text("\n".join(rows)+"\n")


if __name__=="__main__":
    write_grips({kind:bake(kind) for kind in PEOPLE})
    for kind in SIZES:
        if kind not in PEOPLE:bake(kind)
