"""Быстрый бег: переносит верх тела из Sprint_Loop (Quaternius Universal Animation Library, CC0)
на скелет жителей и добавляет клип Sprint в walk/models/motions.json.

    python3 tools/sprint-clip.py AnimationLibrary_Godot_Standard.gltf

Ноги берутся из Running_A, поэтому запись растянута до его длины и сдвинута так,
чтобы толчок правой и левой ноги совпадал. Источник: github.com/J-Ponzo/gltf-universal-animation-library.
"""
import base64,json,os,struct,sys
import numpy as np

here=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../walk/models/')
RUN=0.72; RUN_PHASE=.408; KEYS=33          # длина Running_A и фаза маха левого бедра в нём
def mul(a,b):
    ax,ay,az,aw=np.moveaxis(np.asarray(a,float),-1,0);bx,by,bz,bw=np.moveaxis(np.asarray(b,float),-1,0)
    return np.stack([aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw,aw*bw-ax*bx-ay*by-az*bz],-1)
inv=lambda q:np.asarray(q)*[-1,-1,-1,1]
def turn(q,v):return mul(mul(q,np.append(v,0.)),inv(q))[...,:3]
def arc(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);q=np.array([*np.cross(a,b),1+a@b]);return q/np.linalg.norm(q)

src=json.load(open(sys.argv[1]));raw=[base64.b64decode(b['uri'].split(',')[1]) if b['uri'].startswith('data:')
    else open(os.path.join(os.path.dirname(sys.argv[1]),b['uri']),'rb').read() for b in src['buffers']]
def read(i):
    a=src['accessors'][i];v=src['bufferViews'][a['bufferView']];n={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
    return np.frombuffer(raw[v['buffer']],np.float32,a['count']*n,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,n).astype(float)
N=src['nodes'];name={n.get('name'):i for i,n in enumerate(N)};up={c:i for i,n in enumerate(N) for c in n.get('children',[])}
anim=next(a for a in src['animations'] if a['name']=='Sprint_Loop')
times=np.linspace(0,1,KEYS);curves={}
for c in anim['channels']:
    if c['target']['path']!='rotation':continue
    s=anim['samplers'][c['sampler']];t=read(s['input'])[:,0];q=read(s['output']).copy()
    for i in range(1,len(q)):
        if q[i]@q[i-1]<0:q[i]*=-1
    curves[c['target']['node']]=(t/t[-1],q)
def local(i,phase):
    rest=np.array(N[i].get('rotation',[0,0,0,1]),float)
    if phase is None or i not in curves:return np.tile(rest,(len(phase) if phase is not None else 1,1))
    t,q=curves[i];p=phase%1
    out=np.stack([np.interp(p,t,q[:,k]) for k in range(4)],-1);return out/np.linalg.norm(out,axis=1)[:,None]
def world(i,phase):
    q=local(i,phase)
    return mul(world(up[i],phase),q) if i in up else q
def place(i):
    t=np.array(N[i].get('translation',[0,0,0]),float)
    return place(up[i])+turn(world(up[i],None),t)[0] if i in up else t

# Фаза: первая гармоника наклона левого бедра вперёд-назад.
grid=np.arange(64)/64;thigh=name['DEF-thigh.L']
dirs=turn(mul(world(thigh,grid),inv(world(thigh,None))),np.array([0,-1.,0]))
angle=np.arctan2(-dirs[:,2],-dirs[:,1])                       # как поворот кости вокруг X у жителей
own=(-np.angle(np.sum(angle*np.exp(-2j*np.pi*grid)))/2/np.pi)%1
phase=times+own-RUN_PHASE

b=open(here+'resident.glb','rb').read();n=struct.unpack('<I',b[12:16])[0];T=json.loads(b[20:20+n])['nodes']
target={t.get('name'):t for t in T};parent={T[c]['name']:t.get('name') for t in T for c in t.get('children',[])}
aim=lambda n:np.array(target[n]['translation'],float)
chain=[('hips','DEF-hips',None,None),('spine','DEF-spine.001',None,None),('chest','DEF-spine.003',None,None),('neck','DEF-neck',None,None),('head','DEF-head',None,None)]
for s,S in(('l','L'),('r','R')):
    chain+=[('shoulder'+s,'DEF-shoulder.'+S,'upperarm'+s,'DEF-upper_arm.'+S),('upperarm'+s,'DEF-upper_arm.'+S,'lowerarm'+s,'DEF-forearm.'+S),
        ('lowerarm'+s,'DEF-forearm.'+S,'hand'+s,'DEF-hand.'+S),('hand'+s,'DEF-hand.'+S,'middle1'+s,'DEF-f_middle.01.'+S)]
W={};tracks=[]
LEAN=36                                     # запись наклонена на 52°, как в мультике: выпрямляем, взгляд оставляем вперёд
for bone,source,child,sourceChild in chain:
    i=name[source];spin=mul(world(i,phase),inv(world(i,None)))
    if child:spin=mul(spin,arc(aim(child),place(name[sourceChild])-place(i)))
    back=np.radians(-LEAN*{'head':0,'neck':.4}.get(bone,1))/2
    W[bone]=mul([np.sin(back),0,0,np.cos(back)],spin)
for bone,*_ in chain[1:]:
    q=mul(inv(W[parent[bone]]),W[bone])
    q[-1]=q[0]
    for i in range(1,len(q)):
        if q[i]@q[i-1]<0:q[i]*=-1
    tracks.append({'name':bone+'.quaternion','type':'quaternion','times':(times*RUN).round(4).tolist(),'values':q.round(4).flatten().tolist()})
path=here+'motions.json';clips=[c for c in json.load(open(path)) if c['name']!='Sprint']
clips.append({'duration':RUN,'tracks':tracks,'loop':True,'legs':'Running_A','src':'Quaternius UAL Sprint_Loop','name':'Sprint'})
json.dump(clips,open(path,'w'),separators=(',',':'))
print('phase',round(own,3),'swing',np.degrees(angle).round().min(),np.degrees(angle).round().max(),
    'spine lean',np.degrees(np.arctan2(*turn(W['chest'],np.array([0,1.,0])).mean(0)[[2,1]])).round(1))
