"""Fit MakeHuman System Assets to a morphed hm08 mesh and transfer skin weights."""
import io
import json
import re
import zipfile
from pathlib import Path, PurePosixPath
import numpy as np
from PIL import Image

# Each entry uses its own macro target, skin, outfit, hair, brows and footwear.
PRESETS={
    'mark':('african','male','male_casualsuit01','afro01','eyebrow009','shoes01'),
    'lina':('asian','female','female_sportsuit01','bob02','eyebrow005','shoes03'),
    'ilya':('caucasian','male','male_casualsuit06','short03','eyebrow002','shoes06'),
}

def obj(text,body=False):
    vertices=[];uv=[];triangles=[];shown=True
    for row in text.splitlines():
        words=row.split()
        if not words:continue
        if words[0]=='v':vertices.append(list(map(float,words[1:4])))
        elif words[0]=='vt':uv.append(list(map(float,words[1:3])))
        elif words[0]=='g' and body:shown=words[1]=='body'
        elif words[0]=='f' and shown:
            polygon=[tuple(int(i)-1 for i in item.split('/')[:2]) for item in words[1:]]
            triangles.extend([[polygon[0],polygon[i],polygon[i+1]] for i in range(1,len(polygon)-1)])
    return np.array(vertices),np.array(uv),np.array(triangles)


def build(core,pack,kind,skeleton,full_body=False):
    group,sex,outfit,hair,brow,shoe=PRESETS[kind]
    core=Path(core);zipf=zipfile.ZipFile(pack)
    v,uv,tris=obj((core/'3dobjs/base.obj').read_text(),True)
    target=core/('targets/macrodetails/'+group+'-'+sex+'-young.target')
    for row in target.read_text().splitlines():
        if row and row[0].isdigit():
            i,*xyz=row.split();v[int(i)]+=np.array(xyz,dtype=float)
    rig=json.loads((core/'rigs/default.mhskel').read_text())
    weights=json.loads((core/'rigs/default_weights.mhw').read_text())['weights']
    old=['spine05','spine03','spine01','neck01','head']
    for k in ('L','R'):old.extend(n+'.'+k for n in ['clavicle','upperarm01','lowerarm01','wrist','upperleg01','lowerleg01','foot'])
    old.extend(f'finger{digit}-{segment}.{side}' for side in ('R','L') for digit in range(1,6) for segment in range(1,4))
    def anchor(name):return np.mean(v[rig['joints'][rig['bones'][name]['head']]],axis=0)
    pivots=np.array([anchor(name) for name in old]);floor=v[np.unique(tris[:,:,0]),1].min()
    origin=np.array([0,floor,0]);pivots=(pivots-origin)*.1
    # The default rig also weights the helper cages that clothes are fitted to.
    base_weights=np.zeros((len(v),len(skeleton)),dtype='f4')
    for name,rows in weights.items():
        bone=name
        while bone and bone not in old:bone=rig['bones'][bone].get('parent')
        j=old.index(bone) if bone else 0
        ids,values=np.array(rows).T;base_weights[ids.astype(int),j]+=values
    empty=np.flatnonzero(base_weights.sum(axis=1)<.00001)
    if len(empty):
        near=np.linalg.norm((v[empty,None,:]-origin)*.1-pivots,axis=2).argmin(axis=1)
        base_weights[empty,near]=1
    base_weights/=base_weights.sum(axis=1,keepdims=True)
    atlas=Image.new('RGBA',(2048,2048),(60,45,35,255))
    tiles={'body':(0,0,1024),'outfit':(1024,0,1024),'hair':(0,1024,1024),
           'eyes':(1024,1024,400),'brows':(1024,1472,400),'shoes':(1472,1024,560)}
    def texture(slot,file):
        x,y,s=tiles[slot]
        im=Image.open(io.BytesIO(zipf.read(file))).convert('RGBA')
        if slot=='eyes':im.putalpha(255)
        atlas.paste(im.resize((s,s),Image.Resampling.LANCZOS),(x,y))
    skin=next(n for n in zipf.namelist() if n.startswith('skins/young_'+group+'_'+sex+'/') and 'diffuse' in n and n.endswith('.png'))
    texture('body',skin)
    hidden=set();parts=[]
    def mesh(slot,pos,uv,tri,weight):
        ids,idx=np.unique(tri.reshape(-1,2),axis=0,return_inverse=True);idx=idx.reshape(-1,3)
        # Smooth across UV seams, retaining separate UV coordinates at the seams.
        faces=tri[:,:,0];normals=np.zeros_like(pos)
        cross=np.cross(pos[faces[:,1]]-pos[faces[:,0]],pos[faces[:,2]]-pos[faces[:,0]])
        for col in faces.T:np.add.at(normals,col,cross)
        normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-10)
        weights=weight[ids[:,0]];joints=np.argsort(-weights,axis=1)[:,:4]
        weights=np.take_along_axis(weights,joints,axis=1).clip(0);weights/=np.maximum(weights.sum(axis=1,keepdims=True),1e-9)
        x,y,s=tiles[slot];tex=uv[ids[:,1]].copy();tex[:,1]=1-tex[:,1]
        parts.append(((pos[ids[:,0]]-origin)*.1,normals[ids[:,0]],(np.clip(tex,0,1)*(s-2)+[x+1,y+1])/2048,joints,weights,idx))
    for slot,folder in [('outfit','clothes/'+outfit),('shoes','clothes/'+shoe),('hair','hair/'+hair),('eyes','eyes/low-poly'),('brows','eyebrows/'+brow)]:
        stem=folder.rsplit('/',1)[-1];meta=zipf.read(folder+'/'+stem+'.mhclo').decode()
        hdr,rows=re.split(r'(?m)^verts(?:\s+0)?[ \t]*\r?\n',meta,maxsplit=1)
        values=[];blend=[];delta=[]
        for line in rows.splitlines():
            fields=line.split()
            if not fields or fields[0].startswith('#'):continue
            if not fields[0].isdigit():
                if not values:continue
                break
            if len(fields)==1:values.append([int(fields[0])]*3);blend.append([1,0,0]);delta.append([0,0,0])
            else:values.append(list(map(int,fields[:3])));blend.append(list(map(float,fields[3:6])));delta.append(list(map(float,fields[6:9])))
        # Delete body polygons covered by clothing using MakeHuman's own masks.
        if 'delete_verts' in rows:
            for line in rows.split('delete_verts')[1].splitlines():
                if not line.strip() or line.lstrip().startswith('#'):continue
                if not line.lstrip()[0].isdigit():break
                for a,b in re.findall(r'(\d+)(?:\s*-\s*(\d+))?',line):
                    hidden.update(range(int(a),int(b or a)+1))
        scale=np.ones(3)
        for j,axis in enumerate('xyz'):
            m=re.search(r'(?m)^'+axis+r'_scale\s+(\d+)\s+(\d+)\s+([\d.]+)',hdr)
            if m:scale[j]=abs(v[int(m[1]),j]-v[int(m[2]),j])/float(m[3])
        faces=np.asarray(values);factor=np.asarray(blend)
        coords=np.einsum('ij,ijk->ik',factor,v[faces])+np.array(delta)*scale
        wg=np.einsum('ij,ijk->ik',factor,base_weights[faces])
        if slot in ('eyes','brows','hair'):
            wg[:]=0;wg[:,old.index('head')]=1
        _,tex,tri=obj(zipf.read(folder+'/'+stem+'.obj').decode())
        if slot=='eyes':
            file=next(n for n in zipf.namelist() if n.startswith('eyes/') and 'brown' in n.lower() and n.endswith('.png'))
        else:
            mat=zipf.read(folder+'/'+stem+'.mhmat').decode()
            file=str(PurePosixPath(folder)/re.search(r'(?m)^diffuseTexture\s+([^\r\n]+)',mat)[1].strip())
        texture(slot,file);mesh(slot,coords,tex,tri,wg)
    if not full_body:tris=tris[~np.all(np.isin(tris[:,:,0],list(hidden)),axis=1)]
    mesh('body',v,uv,tris,base_weights)
    return pivots,parts,atlas
