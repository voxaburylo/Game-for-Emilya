"""Fit the wardrobe to the four walk rigs. Arguments: MakeHuman core and system ZIP."""
import json
import struct
import sys
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix, csgraph
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from system_residents import build

MODELS = Path(__file__).resolve().parents[1] / 'voxel-field/walk/models'
FIELDS = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']


class MeshPack:
    def __init__(self):
        self.data = bytearray()
        self.g = dict(asset={'version':'2.0'}, nodes=[], meshes=[], scenes=[{'nodes':[]}],
                      scene=0, bufferViews=[], accessors=[])

    def accessor(self, a, index=False):
        a = np.asarray(a)
        integer = np.issubdtype(a.dtype, np.integer)
        a = a.astype('<u2' if integer else '<f4')
        raw = a.tobytes()
        views, attrs = self.g['bufferViews'], self.g['accessors']
        views.append(dict(buffer=0, byteOffset=len(self.data), byteLength=len(raw)))
        self.data.extend(raw + b'\0'*(-len(raw)%4))
        attrs.append(dict(bufferView=len(views)-1,componentType=5123 if integer else 5126,
                          count=len(a),type='SCALAR' if index else 'VEC'+str(a.shape[1]),
                          min=np.atleast_1d(a.min(axis=0)).tolist(),max=np.atleast_1d(a.max(axis=0)).tolist()))
        return len(attrs)-1

    def add(self,name,parts):
        primitives=[]
        for p,n,uv,j,w,faces in parts:
            if not len(faces):continue
            used,idx=np.unique(faces,return_inverse=True)
            attrs={k:self.accessor(a[used]) for k,a in zip(FIELDS,(p,n,uv,j,w))}
            primitives.append(dict(attributes=attrs,indices=self.accessor(idx.ravel(),True)))
        if not primitives:return
        i=len(self.g['nodes'])
        self.g['nodes'].append(dict(mesh=i,name=name))
        self.g['meshes'].append(dict(primitives=primitives))
        self.g['scenes'][0]['nodes'].append(i)

    def save(self,path):
        self.g['buffers']=[dict(byteLength=len(self.data))]
        hdr=json.dumps(self.g,separators=(',',':')).encode()
        hdr+=b' '*(-len(hdr)%4)
        path.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(hdr)+len(self.data),len(hdr),b'JSON')+
                         hdr+struct.pack('<I4s',len(self.data),b'BIN\0')+self.data)


def complete_imported_body(native, template):
    """Fit missing panels to the visible skin using the two models' common UV topology."""
    pos, _, uv, joints, weights, tri = template
    distance, match = cKDTree(native[2]).query(uv)
    known = distance < 6e-6
    # Weld UV seams before propagating offsets, so separate islands cannot pull apart.
    points, weld = np.unique(pos.round(7), axis=0, return_inverse=True)
    faces = weld[tri]
    edges = np.unique(np.sort(faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), axis=1), axis=0)
    edges = edges[edges[:, 0] != edges[:, 1]]
    edges = np.concatenate((edges, edges[:, ::-1]))
    length = np.linalg.norm(points[edges[:, 0]] - points[edges[:, 1]], axis=1)
    graph = coo_matrix((1 / length, edges.T), shape=(len(points), len(points))).tocsr()
    lap = csgraph.laplacian(graph).tocsr()
    anchored = np.zeros(len(points), dtype=bool)
    anchored[weld[known]] = True
    offset = np.zeros_like(points)
    offset[weld[known]] = native[0][match[known]] - pos[known]
    free = ~anchored
    offset[free] = spsolve(lap[free][:, free], -lap[free][:, anchored] @ offset[anchored])
    fitted = pos + offset[weld]
    normals = np.zeros_like(points)
    area = np.cross(fitted[tri[:, 1]] - fitted[tri[:, 0]], fitted[tri[:, 2]] - fitted[tri[:, 0]])
    for col in faces.T:
        np.add.at(normals, col, area)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-10)
    joints = joints.copy()
    weights = weights.copy()
    joints[known], weights[known] = native[3][match[known]], native[4][match[known]]
    # The imported and template meshes sometimes split the same quad on opposite diagonals.
    # Test coverage in UV space instead of interpreting a different diagonal as a hole.
    native_tris = native[2][native[-1]].astype(float)
    centers = uv[tri].mean(axis=1)
    near = cKDTree(native_tris.mean(axis=1)).query(centers, k=12)[1]
    corners = native_tris[near]
    a = corners[:, :, 1] - corners[:, :, 0]
    b = corners[:, :, 2] - corners[:, :, 0]
    q = centers[:, None] - corners[:, :, 0]
    def cross(u, v):
        return u[..., 0] * v[..., 1] - u[..., 1] * v[..., 0]
    den = cross(a, b)
    den[abs(den) < 1e-15] = np.nan
    u, v = cross(q, b) / den, cross(a, q) / den
    covered = np.any((u >= -.001) & (v >= -.001) & (u + v <= 1.001), axis=1)
    return (fitted, normals[weld], uv, joints, weights, tri), tri[~covered]


def build_pack(kind,core,archive):
    raw=(MODELS/(kind+'.glb')).read_bytes()
    length=struct.unpack_from('<I',raw,12)[0]
    src=json.loads(raw[20:20+length]);buf=raw[28+length:]
    def read(i):
        a=src['accessors'][i];v=src['bufferViews'][a['bufferView']]
        dim={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1}[a['type']]
        dt={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
        return np.frombuffer(buf,dt,a['count']*dim,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,dim)
    for primitive in src['meshes'][0]['primitives']:
        part=[read(primitive['attributes'][f]) for f in FIELDS]+[read(primitive['indices']).reshape(-1,3)]
        u,v=part[2][0]
        if u<.5 and v<.5:native=part
        if u>=.5 and v<.5:stock=part
        if .5<=u<.695 and .5<=v<.695:eyes=part[0]
    bones={};parents={c:i for i,n in enumerate(src['nodes']) for c in n.get('children',[])}
    names=[src['nodes'][i]['name'] for i in src['skins'][0]['joints']]
    for i,node in enumerate(src['nodes']):
        origin=np.array(node.get('translation',[0,0,0]))+bones.get(parents.get(i),0)
        bones[i]=origin;bones[node['name']]=origin
    if kind=='resident':
        template=build(core,archive,'lina',names,full_body=True)[1][-1]
        body,missing=complete_imported_body(native,template)
    else:
        body=build(core,archive,kind,names,full_body=True)[1][-1]
        old=cKDTree(native[2][native[-1]].mean(axis=1))
        missing=body[-1][old.query(body[2][body[-1]].mean(axis=1))[0]>1.e-6]
    p,n,uv,j,w,tri=body
    hip,waist,neck=bones['hips'][1],bones['spine'][1],bones['neck'][1]
    shoulder=bones['upperarml'][0];arm=bones['lowerarml'][0];wrist=bones['handl'][0]
    knee,ankle=bones['shinl'][1],bones['footl'][1]
    upper=hip+(waist-hip)*.57
    pack=MeshPack()
    for label,part in [('stock',stock),('skin',body)]:
        tr=missing if label=='skin' else part[-1]
        centers=part[0][tr].mean(axis=1)
        top=(centers[:,1]>=upper)|(abs(centers[:,0])>arm)
        for suffix,subset in [('Top',top),('Legs',~top)]:
            pack.add(label+suffix,[(*part[:-1],tr[subset])])
    mid=p[tri].mean(axis=1);mx,my,mz=mid.T
    width=np.abs(mx)
    # Surface loops are inherited from the resident, including their original skinning weights.
    def projected(mesh,faces,front,side,back):
        pp,nn,_,jj,ww,_=mesh
        if not len(faces):return []
        normal=nn[faces].mean(axis=1)
        chart=np.where(abs(normal[:,0])>abs(normal[:,2])*1.65,1,np.where(normal[:,2]>=0,0,2))
        parts=[]
        for i,coords in enumerate((front,side,back)):
            tex=np.column_stack(((i+np.clip(coords[0],.006,.994))/3,np.clip(coords[1],.004,.996)))
            parts.append((pp,nn,tex,jj,ww,faces[chart==i]))
        return parts

    def rings(rows,weight_fn):
        points=[];indices=[]
        for ri,(cx,y,cz,rx,rz,pleat) in enumerate(rows):
            for ai in range(48):
                a=2*np.pi*ai/48;wave=1+pleat*np.cos(12*a)
                points.append([cx+rx*wave*np.sin(a),y,cz+rz*wave*np.cos(a)])
                if ri:
                    u=(ri-1)*48+ai;v=(ri-1)*48+(ai+1)%48
                    indices.extend([[u,u+48,v],[v,u+48,v+48]])
        pp=np.array(points);tt=np.array(indices);nn=np.zeros_like(pp)
        normals=np.cross(pp[tt[:,1]]-pp[tt[:,0]],pp[tt[:,2]]-pp[tt[:,0]])
        for col in tt.T:np.add.at(nn,col,normals)
        nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9)
        jj,ww=weight_fn(pp)
        return pp,nn,None,jj,ww,tt
    def nearest_weights(points):
        idx=cKDTree(p).query(points)[1]
        return j[idx],w[idx]
    for item in ['tee','vtee','dress','summer','cat','hoodie','pants']:
        isdress=item in ('dress','summer')
        low=upper-.035
        collar=neck-.025
        gap=(.06 if item=='vtee' else .025)*np.maximum(0,1-width/.085)*np.clip((mz-.012)/.075,0,1)
        torso=(my>low)&(my<collar-gap)&(width<shoulder+.50*(arm-shoulder))
        if item=='summer':
            # A scooped neckline between two narrow shoulder straps.
            cap=neck-.12+.10*np.exp(-((width-shoulder*.67)/.025)**2)
            torso&=(my<cap)&(width<shoulder*1.01)
        if item=='hoodie':torso=(my>low)&(my<neck+.015)&(width<wrist-.008)
        headtop=p[:,1].max()
        if item=='cat':
            torso=(my>ankle-.035)&(width<wrist+.085)
            eye=eyes[eyes[:,0]>0].mean(axis=0)
            openings=((width-eye[0])/.027)**2+((my-eye[1])/.016)**2<1
            torso&=~(openings&(mz>bones['head'][2]+.03))
        if item=='pants':torso=(my<=upper+.036)&(my>ankle+.012)&(width<arm*.89)
        expand={'summer':.008,'pants':.016,'hoodie':.023,'cat':.004}.get(item,.012)
        pp=p+n*expand
        mesh=(pp,n,uv,j,w,tri)
        # Map chest, sleeves and legs to the same landmarks in each supplied view.
        fx=.5+pp[:,0]/(shoulder*2.92);sy=(neck-pp[:,1])/(neck-low)
        if item in ('dress','summer'):sy=sy*(.38 if item=='dress' else .35)
        if item=='pants':
            fx=.5+np.sign(pp[:,0])*.235+(pp[:,0]-np.sign(pp[:,0])*np.interp(pp[:,1],[ankle,hip],[bones['footl'][0],bones['thighl'][0]]))/(shoulder*2.3)
            sy=(upper+.036-pp[:,1])/(upper+.024-ankle)
        if item=='cat':sy=(headtop-pp[:,1])/(headtop-ankle+.035)
        if item=='hoodie':sy=.31+.69*sy
        side=.5+pp[:,2]/(shoulder*1.8)
        parts=projected(mesh,tri[torso],(fx,sy),(side,sy),(1-fx,sy))
        if isdress:
            hem=knee+(.035 if item=='dress' else -.14)
            top=upper+.03
            ry=np.linspace(top,hem,19);t=(top-ry)/(top-hem)
            start=shoulder*(.90 if kind in ('resident','lina') else .84)
            end=shoulder*(1.65 if item=='dress' else 1.82)
            rows=[(0,y,.014,start+(end-start)*v,.126+.080*v,.018+.023*v) for y,v in zip(ry,t)]
            def skirt_weights(points):
                idx,weights=nearest_weights(points)
                # The hem follows the two thighs gradually from the waistband.
                leg=np.where(points[:,0]>0,names.index('thighl'),names.index('thighr'))
                mix=np.clip((top-points[:,1])/(top-hem),0,1)*.82
                return np.column_stack([np.full(len(points),names.index('hips')),leg,idx[:,0],idx[:,0]]),np.column_stack([1-mix,mix,mix*0,mix*0])
            sk=rings(rows,skirt_weights);pts=sk[0]
            fx=.5+pts[:,0]/(2*end);sy=.33+.67*(top-pts[:,1])/(top-hem)
            parts+=projected(sk,sk[-1],(fx,sy),(.5+pts[:,2]/.46,sy),(1-fx,sy))
        pack.add(item,parts)
    pack.save(MODELS/(kind+'-wardrobe.glb'))

if __name__=='__main__':
    for kind in ('resident','mark','lina','ilya'):
        build_pack(kind,*sys.argv[1:3])
