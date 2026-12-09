"""Project the forest models into textured sprites for the canvas map."""
from pathlib import Path
import struct
import json

import numpy as np
from PIL import Image

web = Path(__file__).resolve().parents[1] / 'voxel-field'
walk = web / 'walk'
names = ['forest_oak','forest_birch','forest_pine','forest_spruce','resident','deer','fox']
size = 160
atlas = Image.new('RGBA', (size * 14, size))
for column, name in enumerate(names):
    tree = name.startswith('forest_')
    data = (walk / (name + ('.mesh' if tree else '.rig'))).read_bytes()
    if tree:
        count, indices = struct.unpack_from('<II', data)
        offset, padding = 8, 0
    else:
        length, = struct.unpack_from('<I', data)
        info = json.loads(data[4:4+length])
        count, indices, offset = info['vertices'], info['indices'], 4+length
        padding = (count+3)//4*4
    verts = np.frombuffer(data,'<f4',count=count*8,offset=offset).reshape(-1,8)
    tris = np.frombuffer(data,'<u2',count=indices,offset=offset+32*count+padding).reshape(-1,3)
    x,y,z = verts[:,:3].T
    horizontal = .84*x + .54*z
    along = .84*z - .54*x
    screen = np.stack([horizontal, -.66*y-.75*along],axis=1)
    screen -= screen.min(axis=0)
    screen *= (size-4)/max(screen.max(axis=0))
    screen += (size-screen.max(axis=0))/2
    distance = .75*y-.66*along
    texname = name if tree or name=='resident' else 'wildlife_fur'
    tex = np.array(Image.open(web/'district/textures'/('district_'+texname+'.png')).convert('RGBA'))
    target=np.zeros((size,size,4),dtype=np.uint8)
    depth=np.full((size,size),-np.inf)
    for ids in tris:
        a,b,c = screen[ids]
        lo=np.maximum(0,np.floor(np.min([a,b,c],axis=0)).astype(int))
        hi=np.minimum(size,np.ceil(np.max([a,b,c],axis=0)).astype(int)+1)
        xx,yy=np.meshgrid(np.arange(lo[0],hi[0])+.5,np.arange(lo[1],hi[1])+.5)
        ab,ac=b-a,c-a
        det=ab[0]*ac[1]-ab[1]*ac[0]
        if abs(det)<.001: continue
        v=((xx-a[0])*ac[1]-(yy-a[1])*ac[0])/det
        w=(ab[0]*(yy-a[1])-ab[1]*(xx-a[0]))/det
        weights=np.stack([1-v-w,v,w],axis=-1)
        uv=weights@verts[ids,6:8]
        rgba=tex[((1-uv[:,:,1])*tex.shape[0]).astype(int)%tex.shape[0],(uv[:,:,0]*tex.shape[1]).astype(int)%tex.shape[1]].copy()
        cut=np.s_[lo[1]:hi[1],lo[0]:hi[0]]
        zbuf=weights@distance[ids]
        mask=(weights.min(axis=-1)>=0)&(zbuf>depth[cut])&(rgba[:,:,3]>98)
        lighting=.80+.32*np.clip((weights@verts[ids,3:6])@[-.43,.79,.42],0,1)
        rgba[:,:,:3]=np.clip(rgba[:,:,:3]*lighting[:,:,None],0,255)
        target[cut][mask]=rgba[mask];depth[cut][mask]=zbuf[mask]
    atlas.paste(Image.fromarray(target),(column*size,0))
# These five transparent views were rendered from the skinned glTF models.
characters = Image.open(Path(__file__).with_name('forest-actor-sprites.png')).convert('RGBA')
atlas.paste(characters.crop((0,0,size,size)), (4*size,0))
atlas.paste(characters.crop((size,0,5*size,size)), (7*size,0))
atlas.paste(characters.crop((5*size,0,8*size,size)), (11*size,0))
atlas.save(walk/'map-sprites.png',optimize=True)
