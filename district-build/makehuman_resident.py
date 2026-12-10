"""Prepare the clothed MakeHuman resident from akjava's MIT-licensed posed.glb.

Run with a local path to the upstream GLB. The source and licence are listed in
voxel-field/walk/models/CREDITS.md. Work in metres in a Y-up, +Z-facing rest pose.
"""
import io
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation
from resident_gait import ground_pose
from resident_activities import action_pose, add_grip_markers, fishing_hands, standing_scale, water_pose

root = Path(__file__).resolve().parents[1]
system_pack=len(sys.argv)>3
if not system_pack:
    source = Path(sys.argv[1]).read_bytes()
    size = struct.unpack_from('<I', source, 12)[0]
    src = json.loads(source[20:20+size])
    blob = source[28+size:]

def view(index):
    v = src['bufferViews'][index]
    start = v.get('byteOffset', 0)
    return blob[start:start+v['byteLength']]


def read(index):
    a = src['accessors'][index]
    dtype = {5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
    count = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
    return np.frombuffer(view(a['bufferView']), dtype, a['count']*count, a.get('byteOffset',0)).reshape(-1,count)


binary = bytearray()
doc = {'asset':{'version':'2.0','generator':'Riverside MakeHuman adaptation'}, 'bufferViews':[],
       'accessors':[], 'meshes':[], 'nodes':[], 'animations':[]}


def append(data):
    start = len(binary)
    binary.extend(data)
    binary.extend(b'\0'*(-len(binary)%4))
    doc['bufferViews'].append({'buffer':0,'byteOffset':start,'byteLength':len(data)})
    return len(doc['bufferViews'])-1


def acc(a, kind, fmt='<f4', bounds=False):
    a = np.asarray(a,dtype=fmt)
    code = {'<f4':5126,'<u2':5123,'<u4':5125,'u1':5121}[fmt]
    entry = {'bufferView':append(a.tobytes()),'componentType':code,'count':len(a),'type':kind}
    if bounds:
        entry.update(min=a.min(axis=0).reshape(-1).tolist(),max=a.max(axis=0).reshape(-1).tolist())
    doc['accessors'].append(entry)
    return len(doc['accessors'])-1


skeleton = [('hips',None,'DEF-spine'),('spine','hips','DEF-spine.002'),
            ('chest','spine','DEF-spine.004'),('neck','chest','DEF-spine.005'),
            ('head','neck','DEF-spine.006')]
for side in ('L','R'):
    k=side.lower()
    for key,parent,old in [('shoulder','chest','shoulder'),('upperarm','shoulder'+k,'upper_arm'),
        ('lowerarm','upperarm'+k,'forearm'),('hand','lowerarm'+k,'hand'),
        ('thigh','hips','thigh'),('shin','thigh'+k,'shin'),('foot','shin'+k,'foot')]:
        skeleton.append((key+k,parent,'DEF-'+old+'.'+side))
digits=['thumb','index','middle','ring','pinky']
for side in ('r','l'):
    for digit in digits:
        source_name='thumb' if digit=='thumb' else 'f_'+digit
        for link in range(1,4):
            parent='hand'+side if link==1 else digit+str(link-1)+side
            skeleton.append((digit+str(link)+side,parent,f'DEF-{source_name}.{link:02}.{side.upper()}'))
indexes={name:i for i,(name,_,_) in enumerate(skeleton)}
if system_pack:
    from system_residents import build
    pivots,parts,atlas=build(*sys.argv[1:4],skeleton)
else:
    skin = src['skins'][0]
    bind = np.linalg.inv(read(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1))
    names = [src['nodes'][i]['name'] for i in skin['joints']]
    parents = {child:i for i,node in enumerate(src['nodes']) for child in node.get('children',[])}
    sources={old:i for i,(_,_,old) in enumerate(skeleton)}
    pivots=np.array([bind[names.index(old),:3,3] for _,_,old in skeleton])
pivots=add_grip_markers(pivots,skeleton,indexes)
indexes={name:i for i,(name,_,_) in enumerate(skeleton)}
for i,(name,parent,_) in enumerate(skeleton):
    origin = pivots[indexes[parent]] if parent else np.zeros(3)
    doc['nodes'].append({'name':name,'translation':(pivots[i]-origin).tolist()})
    if parent:doc['nodes'][indexes[parent]].setdefault('children',[]).append(i)


def owner(node):
    # Source bones outside the retained rig follow their nearest retained joint.
    while node is not None:
        name=src['nodes'][node]['name']
        if name in sources:return sources[name]
        if name.startswith('DEF-breast'):return indexes['chest']
        if name.startswith(('DEF-pelvis','DEF-gluteus','DEF-hip.')):return indexes['hips']
        if name.startswith('DEF-deltoid'):return indexes['upperarm'+name[-1].lower()]
        node=parents.get(node)
    return 0


if not system_pack:
    remap=np.array([owner(i) for i in skin['joints']])
    atlas=Image.new('RGBA',(2048,2048),(70,52,45,255))
    tiles={0:(0,0,1024),1:(1024,0,1024),2:(1024,1024,384),4:(1496,1040,32),5:(1552,1040,32),7:(0,1024,1024)}
    for n,(x,y,side) in tiles.items():
        mat=src['materials'][n]['pbrMetallicRoughness']
        if 'baseColorTexture' in mat:
            idx=src['textures'][mat['baseColorTexture']['index']]['source']
            image=Image.open(io.BytesIO(view(src['images'][idx]['bufferView']))).convert('RGBA')
            if n==2:image.putalpha(255)
            atlas.paste(image.resize((side,side),Image.Resampling.LANCZOS),(x,y))
        else:atlas.paste((53,39,35,255),(x,y,x+side,y+side))
pixels=io.BytesIO();atlas.save(pixels,'PNG',optimize=True)
doc.update(images=[{'bufferView':append(pixels.getvalue()),'mimeType':'image/png'}],textures=[{'source':0}],
           materials=[{'name':'Resident','alphaMode':'MASK','alphaCutoff':.34,'doubleSided':True,
                       'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':.88}}])
primitives=[]
if not system_pack:
    parts=[]
    for mesh in src['meshes']:
        for primitive in mesh['primitives']:
            mat=primitive['material']
            if mat not in tiles:continue
            a=primitive['attributes']
            pos=read(a['POSITION']); normal=read(a['NORMAL']); uv=read(a['TEXCOORD_0'])
            indices=read(primitive['indices']).reshape(-1,3)
            groups=remap[read(a['JOINTS_0'])]; weights=read(a['WEIGHTS_0'])
            merged=np.zeros((len(pos),len(skeleton)),dtype='float32')
            for col in range(4):np.add.at(merged,(np.arange(len(pos)),groups[:,col]),weights[:,col])
            joints=np.argsort(-merged,axis=1)[:,:4];weights=np.take_along_axis(merged,joints,axis=1)
            weights/=np.maximum(weights.sum(axis=1,keepdims=True),1.e-9)
            if mat in (4,5):
                # Eyebrow and eyelash hairs have tens of thousands of microscopic
                # faces. Cluster the monochrome geometry at sub-millimetre scale.
                _,keep,inverse=np.unique(np.round(pos/.00085),axis=0,return_index=True,return_inverse=True)
                indices=inverse[indices]
                indices=indices[(indices[:,0]!=indices[:,1])&(indices[:,1]!=indices[:,2])&(indices[:,0]!=indices[:,2])]
                pos,normal,uv,joints,weights=(v[keep] for v in (pos,normal,uv,joints,weights))
            x,y,w=tiles[mat]
            uv=(np.clip(uv,0,1)*(w-2)+[x+1,y+1])/2048
            parts.append((pos,normal,uv,joints,weights,indices))
for pos,normal,uv,joints,weights,indices in parts:
    primitives.append({'attributes':{'POSITION':acc(pos,'VEC3',bounds=True),'NORMAL':acc(normal,'VEC3'),
        'TEXCOORD_0':acc(uv,'VEC2'),'JOINTS_0':acc(joints,'VEC4','u1'),'WEIGHTS_0':acc(weights,'VEC4')},
        'indices':acc(indices.ravel(),'SCALAR','<u2'),'material':0})
doc['meshes']=[{'name':'Resident','primitives':primitives}]
ibm=np.tile(np.eye(4),(len(skeleton),1,1));ibm[:,:3,3]=-pivots
doc['skins']=[{'joints':list(range(len(skeleton))),'inverseBindMatrices':acc(ibm.transpose(0,2,1).reshape(-1,16),'MAT4')}]
doc['nodes'].append({'mesh':0,'skin':0,'name':'ResidentGeometry'})
doc['scenes']=[{'nodes':[0,len(skeleton)]}];doc['scene']=0


metrics=standing_scale(parts,pivots,skeleton)

def pose(clip,t):
    phase=t*2*math.pi
    stride=math.sin(phase); breath=math.sin(phase)
    e={name:np.zeros(3) for name,_,_ in skeleton}
    shift=np.zeros(3)
    e['chest'][0]=1.6+breath*.8
    for side,sign in [('l',1),('r',-1)]:
        arm=e['upperarm'+side];elbow=e['lowerarm'+side]
        thigh=e['thigh'+side];shin=e['shin'+side];foot=e['foot'+side]
        arm[2]=-sign*37;elbow[0]=-4
        thigh[2]=-sign*4
        if clip=='Sit_Chair_Idle':
            thigh[0]=-87;shin[0]=86;elbow[0]=-37
        elif clip in ('Fishing','Reel'):
            pull=math.sin(min(1,t/.48)*math.pi/2)**2 if clip=='Reel' else 0
            arm[0]=(-32 if side=='r' else -22)-pull*(25 if side=='r' else 15)
            arm[2]=-sign*(46 if side=='r' else 50)
            elbow[0]=(-30 if side=='r' else -43)-pull*23
            if clip=='Reel' and side=='l':elbow[0]+=7*math.sin(t*math.pi*6)
            e['chest'][0]=4-12*pull;e['head'][0]=2+4*pull
    if clip=='Sit_Chair_Idle':shift[1]=-.34
    local={name:Rotation.from_euler('ZXY',[v[2],v[0],v[1]],degrees=True) for name,v in e.items()}
    if clip in ('Fishing','Reel'):
        fishing_hands(local,pivots,skeleton,clip,t,metrics[1])
    return local,shift


for clip,seconds in [('Idle',3.4),('Walking_A',1.05),('Running_A',.72),('Sit_Chair_Idle',3),
                     ('Swim',1.44),('Tread',2.2),('Fishing',2.6),('Reel',1.2),('EquipRod',1.2),('Dig',2.8),('Plant',2.7),('Harvest',2.85)]:
    ground_clip=clip in ("Idle","Walking_A","Running_A")
    count=max(12,round(seconds*(36 if ground_clip else 15)))+1
    if ground_clip:frames=[ground_pose(clip,t,skeleton,pivots) for t in np.linspace(0,1,count)]
    elif clip in ('Swim','Tread'):frames=[water_pose(clip,t,skeleton,pivots) for t in np.linspace(0,1,count)]
    elif clip in ('EquipRod','Dig','Plant','Harvest'):
        count=round(seconds*36)+1
        ready=pose('Fishing',0)[0]
        frames=[action_pose(clip,t,pivots,skeleton,metrics,ready) for t in np.linspace(0,1,count)]
    else:frames=[pose(clip,t) for t in np.linspace(0,1,count)]
    times=acc(np.linspace(0,seconds,count),'SCALAR',bounds=True)
    samplers=[];channels=[]
    def channel(j,path,data,kind):
        sampler=len(samplers)
        samplers.append({'input':times,'output':acc(data,kind),'interpolation':'LINEAR'})
        channels.append({'sampler':sampler,'target':{'node':j,'path':path}})
    for i,(name,_,_) in enumerate(skeleton):
        values=[r.get(name, Rotation.identity()) for r,_ in frames]
        if all(np.allclose(v.as_quat(),[0,0,0,1]) for v in values):continue
        rotations=Rotation.concatenate(values)
        channel(i,'rotation',rotations.as_quat(),'VEC4')
    channel(0,'translation',[pivots[0]+offset for _,offset in frames],'VEC3')
    doc['animations'].append({'name':clip,'channels':channels,'samplers':samplers})

doc['buffers']=[{'byteLength':len(binary)}]
js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
target=root/'voxel-field/walk/models'/((sys.argv[3] if system_pack else 'resident')+'.glb')
target.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(js)+len(binary))+struct.pack('<I4s',len(js),b'JSON')+js+
                   struct.pack('<I4s',len(binary),b'BIN\0')+binary)
print(target.name,target.stat().st_size)
