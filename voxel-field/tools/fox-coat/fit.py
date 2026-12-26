"""Реалистичная лиса-«статуя» -> лиса с костями и движениями прежней лисы.
1) суставы новой модели (J_NEW, сняты по виду сбоку) совмещаются с костями старой;
2) веса костей берутся со старой лисы по ближайшей точке и разглаживаются;
3) новая развёртка, цвет и нормали переносятся с подробной модели, добавляются волоски.
python3 fit.py fox.json light.json out [размер=1024]   (файлы готовит pack.mjs)
Нужны numpy, scipy, pillow, xatlas."""
import json,sys,os
import numpy as np,xatlas
import scipy.sparse as sp
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt,gaussian_filter,map_coordinates

old,new=json.load(open(sys.argv[1])),json.load(open(sys.argv[2]));out=sys.argv[3]
N=int(sys.argv[4]) if len(sys.argv)>4 else 1024;os.makedirs(out,exist_ok=True)
arr=lambda d,k,w,t=float:np.array(d[k],t).reshape(-1,w)
step=lambda v,a,b:(lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1))
unit=lambda v:v/(np.linalg.norm(v,axis=-1,keepdims=True)+1e-12)
names=old['joints'];nb=len(names)
bind=np.linalg.inv(arr(old,'ibm',16).reshape(-1,4,4).transpose(0,2,1))[:,:3,3]
J_OLD=dict(zip(names,bind))
J_NEW={'Back':(0,.20,-.20),'Torso':(0,.16,0),'Torso2':(0,.15,.14),'Torso3':(0,.17,.36),
 'Neck1':(0,.21,.50),'Neck2':(0,.26,.60),'Neck3':(0,.29,.68),'Head':(0,.30,.79),
 'Tail1':(0,.20,-.33),'Tail2':(0,.17,-.40),'Tail3':(0,.09,-.48),'Tail4':(0,-.02,-.57),
 'Tail5':(0,-.16,-.66),'Tail6':(0,-.26,-.77),'Tail7':(0,-.31,-.83),'Tail8':(0,-.36,-.89)}
for s,k in(('L',1),('R',-1)):
    for n,(x,y,z) in {'Ear1.':(.10,.44,.77),'Ear2.':(.125,.485,.79),'Ear3.':(.145,.52,.81),'Ear4.':(.17,.56,.83),
      'FrontShoulder.':(.08,.06,.33),'FrontUpperLeg.':(.088,.04,.325),'FrontLowerLeg.':(.088,-.12,.31),
      'IKFrontLeg.':(.071,-.50,.345),'FF.':(.077,-.555,.41),
      'BackShoulder.':(.07,.13,-.22),'BackLeg.':(.10,.13,-.22),'BackUpperLeg.':(.10,-.10,-.17),
      'BackLowerLeg.':(.078,-.30,-.445),'IKBackLeg.':(.090,-.50,-.405),'FFB.':(.098,-.555,-.35)}.items():J_NEW[n+s]=(k*x,y,z)
J_NEW={k:np.array(v,float) for k,v in J_NEW.items()}
chain=[['Back','Torso','Torso2','Torso3','Neck1','Neck2','Neck3','Head'],['Tail%d'%i for i in range(1,9)]]
for s in'LR':chain+=[[a+s for a in c] for c in(['Ear1.','Ear2.','Ear3.','Ear4.'],['FrontUpperLeg.','FrontLowerLeg.','IKFrontLeg.','FF.'],['BackLeg.','BackUpperLeg.','BackLowerLeg.','IKBackLeg.','FFB.'])]
end={a:b for c in chain for a,b in zip(c,c[1:])};prev={b:a for a,b in end.items()}
def turn(a,b):
    a,b=unit(a),unit(b);v=np.cross(a,b);K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+a@b)
THICK=.84
M={}
for n in J_NEW:
    straight=n.startswith(('FF','Head')) or n not in end and not n.startswith(('Tail','Ear'))
    if straight:R=np.eye(3)*THICK
    else:
        q=n if n in end else prev[n];a,b=J_NEW[end[q]]-J_NEW[q],J_OLD[end[q]]-J_OLD[q];u=unit(a)
        k=.74 if 'LowerLeg' in n else THICK   # голени тоньше, как у прежней лисы: не задевают бугры
        R=turn(a,b)@(k*np.eye(3)+(np.linalg.norm(b)/np.linalg.norm(a)-k)*np.outer(u,u))
    M[n]=(R,J_OLD[n]-R@J_NEW[n])
RR=np.zeros((nb,3,3));TT=np.zeros((nb,3))
for i,n in enumerate(names):
    RR[i],TT[i]=M.get(n) or (np.eye(3)*THICK,J_OLD['Back']-THICK*J_NEW['Back'])
pose=lambda X,W:np.einsum('vb,bij,vj->vi',W,RR,X)+W@TT

X,T=arr(new,'pos',3),arr(new,'idx',3,int)
used,T=np.unique(T,return_inverse=True);T=T.reshape(-1,3);X=X[used];nv=len(X)
e=np.r_[T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]];ad=sp.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(nv,nv)).tocsr();ad.data[:]=1
ad=sp.diags(1/np.asarray(ad.sum(1)).ravel())@ad
def smooth(W,k):
    for _ in range(k):W=.5*W+.5*(ad@W)
    return W/W.sum(1,keepdims=True)
# Черновые веса: ближайший отрезок кости, лапы и уши — только своей стороны.
D=np.full((nv,nb),9.)
for n in J_NEW:
    if 'Shoulder' in n:continue
    a=J_NEW[n];b=J_NEW[end[n]] if n in end else a+(J_NEW[prev[n]]-a)*-.6
    t=np.clip((X-a)@(b-a)/((b-a)@(b-a)),0,1);dist=np.linalg.norm(X-a-t[:,None]*(b-a),axis=1)
    if n[-2:]in('.L','.R'):dist=np.where(X[:,0]*(1 if n[-1]=='L' else -1)<0,9,dist)
    if n.startswith(('Front','IKFront','FF.')):dist=dist+np.clip(X[:,1]+.10,0,1)*3
    elif n.startswith(('Back','IKBack','FFB'))and n!='Back':dist=dist+np.clip(X[:,1]-.02,0,1)*2
    elif n.startswith('Ear'):dist=dist+np.clip(.46-X[:,1],0,1)*5
    elif n.startswith('Tail'):dist=dist*.75+np.clip(X[:,2]+.42+.25*np.clip(-X[:,1],0,.2),0,1)*4
    else:dist=dist*.62+np.clip(-.12-X[:,1],0,1)*5
    D[:,names.index(n)]=dist
W0=smooth(np.eye(nb)[D.argmin(1)],14);X0=pose(X,W0)
# Настоящие веса — со старой лисы: 30 точек на каждой её грани.
P,F,OJ,OW=arr(old,'pos',3),arr(old,'idx',3,int),arr(old,'J',4,int),arr(old,'W',4)
full=np.zeros((len(P),nb))
for k in range(4):np.add.at(full,(np.arange(len(P)),OJ[:,k]),OW[:,k])
rng=np.random.default_rng(3);bc=rng.dirichlet([1,1,1],(len(F),30));S=np.einsum('fsk,fkj->fsj',bc,P[F]).reshape(-1,3);SW=np.einsum('fsk,fkj->fsj',bc,full[F]).reshape(-1,nb)
fam=np.array([('t' if n.startswith('Tail') else 'e'+n[-1] if n.startswith('Ear') else 'f'+n[-1] if n.startswith(('Front','IKF','FF.')) else 'h'+n[-1] if n.startswith(('BackS','BackL','BackU','IKB','FFB')) else 'b') for n in names])
# Лапа берёт вес только с такой же лапы, хвост с хвоста; туловище — с любого места, кроме них.
sk,vk=fam[SW.argmax(1)],fam[W0.argmax(1)];W1=np.zeros((nv,nb))
for f in np.unique(vk):
    m=vk==f;pool=np.where(sk==f)[0] if f!='b' else np.where(~np.isin(sk,['t','eL','eR']))[0]
    dd,ii=cKDTree(S[pool]).query(X0[m],12);w=1/(dd+.004)**2;W1[m]=np.einsum('vk,vkb->vb',w/w.sum(1,keepdims=True),SW[pool][ii])
W=smooth(W1,5)
rump=step(-X[:,2],.24,.34)*step(X[:,1],-.12,.0);W=W+(smooth(W,14)-W)*rump[:,None]   # крестец и основание хвоста гнутся плавно
# Лапы ведут за собой только плечо и бедро: бок держит туловище, и при беге на нём нет складок.
spine=['Back','Torso','Torso2','Torso3','Neck1'];at=[J_NEW[n][2] for n in spine]
def release(limb,held):
    k=[i for i,n in enumerate(names) if n.startswith(limb) and n!='Back'];lost=(W[:,k]*(1-held)[:,None]).sum(1);W[:,k]*=held[:,None]
    for j,n in enumerate(spine):W[:,names.index(n)]+=lost*np.interp(X[:,2],at,np.eye(5)[j])
release(('Front','IKFront','FF.'),1-step(X[:,1]+.35*np.clip(.27-X[:,2],0,1),-.13,.08))
release(('Back','IKBack','FFB'),1-step(X[:,2]+.25*np.clip(X[:,1],-.2,1),-.12,.03))
side=step(X[:,2],-.10,.0)*step(-X[:,2],-.60,-.50)*step(X[:,1],-.16,-.08);W=W+(smooth(W,3)-W)*side[:,None]
W[:,[i for i,n in enumerate(names) if n not in J_NEW]]=0;W/=W.sum(1,keepdims=True)
Y=pose(X,W)
for n in('Head','Neck3'):print(n,'весит у',(W[:,names.index(n)]>.5).sum(),'вершин')
def normals(V,T):
    f=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]);r=np.zeros_like(V)
    for k in range(3):np.add.at(r,T[:,k],f)
    return unit(r)
yn,xn=normals(Y,T),normals(X,T)

# Подробная модель: точки с цветом и нормалью.
H,HT,HU=arr(new,'hpos',3),arr(new,'hidx',3,int),arr(new,'huv',2);HN=arr(new,'hnor',3)
bc=rng.dirichlet([1.2]*3,(len(HT),4));hp=np.einsum('fsk,fkj->fsj',bc,H[HT]).reshape(-1,3);hn=np.einsum('fsk,fkj->fsj',bc,HN[HT]).reshape(-1,3);hu=np.einsum('fsk,fkj->fsj',bc,HU[HT]).reshape(-1,2)
img=np.asarray(Image.open(new['image']).convert('RGB'));ih,iw=img.shape[:2]
hc=np.stack([map_coordinates(img[...,k],[hu[:,1]*ih-.5,hu[:,0]*iw-.5],order=1,mode='nearest',output=np.float32) for k in range(3)],1)/255
tree=cKDTree(hp)

atlas=xatlas.Atlas();atlas.add_mesh(X.astype('f4'),T.astype('u4'),xn.astype('f4'))
co=xatlas.ChartOptions();co.max_cost=6;po=xatlas.PackOptions();po.resolution=N;po.padding=5;po.bilinear=True
atlas.generate(co,po);vm,UT,UV=atlas[0];vm,UT=vm.astype(int),UT.astype(int)
print('островков',atlas.chart_count,'вершин',len(vm),'граней',len(UT),'заполнено',round(atlas.utilization*100),'%')
pos=np.zeros((N,N,3));nor=np.zeros((N,N,3));tan=np.zeros((N,N,3));bit=np.zeros((N,N,3));mask=np.zeros((N,N),bool);best=np.full((N,N),-9.)
for t in UT:
    p=UV[t]*N-.5;lo=np.maximum(np.floor(p.min(0)).astype(int),0);hi=np.minimum(np.ceil(p.max(0)).astype(int)+1,N)
    gx,gy=np.meshgrid(np.arange(lo[0],hi[0]),np.arange(lo[1],hi[1]));m=np.array([p[1]-p[0],p[2]-p[0]]).T
    if abs(np.linalg.det(m))<1e-9:continue
    mi=np.linalg.inv(m);r=np.stack([gx-p[0,0],gy-p[0,1]],-1)@mi.T;w=np.stack([1-r.sum(-1),r[...,0],r[...,1]],-1);k=w.min(-1)
    s=(k>-.6)&(k>best[gy,gx]);yy,xx=gy[s],gx[s];best[yy,xx]=k[s];w=np.clip(w[s],0,1);w/=w.sum(1,keepdims=True);q=vm[t]
    pos[yy,xx]=w@X[q];nor[yy,xx]=w@xn[q];dp=np.array([X[q[1]]-X[q[0]],X[q[2]]-X[q[0]]]).T@mi
    tan[yy,xx]=dp[:,0];bit[yy,xx]=-dp[:,1];mask[yy,xx]=True
p,n=pos[mask],unit(nor[mask]);dd,ii=tree.query(p,6,workers=-1)
same=np.clip((hn[ii]*n[:,None]).sum(2),0,1)+.02;w=same/(dd+.0008)**2;w/=w.sum(1,keepdims=True)
col=np.einsum('vk,vkj->vj',w,hc[ii]);hin=unit(np.einsum('vk,vkj->vj',w,hn[ii]))

def noise(q,seed):
    i=np.floor(q).astype(np.int64);f=q-i;f=f*f*(3-2*f);r=0
    for k in range(8):
        o=np.array([k&1,k>>1&1,k>>2&1]);j=i+o
        h=(j[:,0]*73856093^j[:,1]*19349663^j[:,2]*83492791^seed*40503)&0xffffffff
        h=(h^h>>15)*2246822519&0xffffffff;h=(h^h>>13)*3266489917&0xffffffff;h^=h>>16
        r=r+np.prod(np.where(o,f,1-f),1)*(h/4294967295)
    return r
x,y,z=p.T
g=np.tile([0,-.25,-1.],(len(p),1));neck=step(z,.45,.6);g=g*(1-neck)[:,None]+neck[:,None]*np.array([0,-.8,-.7])
part=lambda v,m:v*(1-m)[:,None]
face=step(z,.80,.88);g=part(g,face)+face[:,None]*np.stack([np.sign(x)*.4,y*0+.2,z*0-1],1)
leg=step(-y,.08,.18)*step(z,-.52,-.44);g=part(g,leg)+leg[:,None]*np.array([0,-1,-.1])
tail=step(-z-.35*np.clip(-y,0,.4),.40,.47)*(1-leg);g=part(g,tail)+tail[:,None]*np.array([0,-.68,-.73])
ear=step(y,.45,.50)*step(z,.70,.76);g=part(g,ear)+ear[:,None]*np.array([0,1,.1])
g+=.8*np.stack([noise(p*13,s)-.5 for s in(1,2,3)],1);g=unit(g-(g*n).sum(1,keepdims=True)*n)
def strands(freq,length,seed,k=9):
    s=0
    for t in np.linspace(-1,1,k):s=s+noise((p+g*length*t)*freq,seed)*(1-abs(t)*.6)
    return (s-s.mean())/s.std()
fur=.55*strands(330,.022,11)+.4*strands(150,.036,12)+.3*strands(48,.05,13,7)
# На морде шерсть короче; глаза и нос остаются гладкими.
eyes=1-step(np.linalg.norm(np.stack([np.abs(x),y,z],1)-np.array(new['eye']),axis=1),.026,.040);nose=step(z,.955,.975)
amount=(1-.55*face)*(1-.55*step(z,.70,.8))*(1-.5*leg)*(1-eyes)*(1-nose)*(1-.4*ear)
col=col*(1+.15*(fur*amount))[:,None]
def spread(v):
    im=np.zeros((N,N)+v.shape[1:]);im[mask]=v;i=distance_transform_edt(~mask,return_distances=False,return_indices=True);return im[i[0],i[1]]
Image.fromarray((np.clip(spread(col),0,1)*255+.5).astype('u1')).save(out+'/color.png')
t=unit(tan[mask]-(tan[mask]*n).sum(1,keepdims=True)*n);b=unit(bit[mask]-(bit[mask]*n).sum(1,keepdims=True)*n)
base=np.stack([(hin*t).sum(1),(hin*b).sum(1),np.clip((hin*n).sum(1),.3,1)],1)
Hh=gaussian_filter(spread((fur*amount)[:,None])[...,0],.7);gy,gx=np.gradient(Hh)
base[:,0]-=.5*gx[mask];base[:,1]+=.5*gy[mask]
Image.fromarray(((spread(unit(base))*.5+.5)*255+.5).astype('u1')).resize((N//2,N//2),Image.LANCZOS).save(out+'/normal.png')
Wv=W[vm];J=np.argsort(-Wv,1)[:,:4];w=np.take_along_axis(Wv,J,1);w/=w.sum(1,keepdims=True)
f=lambda a:a.ravel().tolist()
json.dump(dict(pos=f(Y[vm]),nor=f(yn[vm]),uv=f(UV),idx=f(UT),J=f(J),W=f(w)),open(out+'/mesh.json','w'))
