# Грани неба из HDRI Poly Haven (закат, ночь, тучи) и луна.
# python3 sky-faces.py <папка с belfast_sunset.hdr, qwantani_night.hdr, overcast_soil.hdr> <walk/sky>
import cv2,numpy as np,os,sys
SRC,OUT=sys.argv[1:3]
SUN=np.arctan2(26,-38)   # азимут солнца игры (garden-light.js)
def load(n):
    a=cv2.imread(f'{SRC}/{n}.hdr',-1)[...,::-1].astype(np.float32);return a
def sunaz(a):
    h,w,_=a.shape;l=a[:h//2+20].sum(2);l=cv2.GaussianBlur(np.minimum(l,np.percentile(l,99.7)),(0,0),12)
    x=np.unravel_index(l.argmax(),l.shape)[1];return x/w
def sample(a,d,rot):
    h,w,_=a.shape
    # u растёт по часовой стрелке при взгляде сверху, поэтому панорама не зеркальная
    u=(np.arctan2(d[...,2],d[...,0])-SUN)/(2*np.pi)+rot
    v=np.arccos(np.clip(d[...,1],-1,1))/np.pi
    b=np.concatenate([a[:,-4:],a,a[:,:4]],1)
    return cv2.remap(b,((u%1)*w-.5+4).astype(np.float32),(v*h-.5).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
def srgb(x):return np.where(x<=.0031308,12.92*x,1.055*np.maximum(x,1e-9)**(1/2.4)-.055)
def faces(size):
    s=(np.arange(size)+.5)/size*2-1;U,V=np.meshgrid(s,s);o=np.ones_like(U)
    F=dict(px=(o,-V,-U),nx=(-o,-V,U),py=(U,o,V),ny=(U,-o,-V),pz=(U,-V,o),nz=(-U,-V,-o))
    for k,(x,y,z) in F.items():
        d=np.stack([-x,y,z],-1);yield k,d/np.linalg.norm(d,axis=-1,keepdims=True)   # x перевёрнут, как в three
def bake(out,name,grade,q=90,rot=None,sizes=(1024,512)):
    a=load(name);rot=sunaz(a) if rot is None else rot
    for size in sizes:
        p=f'{OUT}/{size}/{out}';os.makedirs(p,exist_ok=True)
        for k,d in faces(size*2):
            y=d[...,1];e=d.copy();e[...,1]=np.maximum(y,.004);e/=np.linalg.norm(e,axis=-1,keepdims=True)
            c=grade(sample(a,e,rot),e);c=cv2.resize(c,(size,size),interpolation=cv2.INTER_AREA)
            c=srgb(np.clip(c,0,1))*255
            if k=='ny':c=cv2.resize(cv2.resize(c,(8,8),interpolation=cv2.INTER_AREA),(size,size))
            c=np.clip(c+np.random.default_rng(1).uniform(-.5,.5,c.shape[:2])[...,None],0,255).round().astype(np.uint8)
            cv2.imwrite(f'{p}/{k}.jpg',c[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,q])
    az=np.linspace(0,2*np.pi,240);res={}
    for el in(3,8,25,60):
        r=np.radians(el);d=np.stack([np.cos(az)*np.cos(r),np.full_like(az,np.sin(r)),np.sin(az)*np.cos(r)],-1)[None]
        res[el]=np.median(np.clip(grade(sample(a,d.astype(np.float32),rot),d),0,1)[0],0).round(3).tolist()
    print(out,'sun',round(rot,3),res)
def soft(c,k=.75):   # плавно сжать яркое, без пересвета одним пятном
    m=c.max(-1,keepdims=True);n=np.where(m>k,k+(1-k)*(1-np.exp(-(m-k)/(1-k)/2.2)),m);return c*n/np.maximum(m,1e-6)
def sat(c,s):
    l=(c*[.2126,.7152,.0722]).sum(-1,keepdims=True);return np.maximum(l+(c-l)*s,0)
med=lambda n:np.median(load(n)[:500].sum(2)/3)
def moon():   # диск с «морями» на их настоящих местах
    N=512;y,x=np.mgrid[0:N,0:N];x=(x+.5)/N*2.1-1.05;y=-((y+.5)/N*2.1-1.05);r=np.hypot(x,y)
    rng=np.random.default_rng(4)
    noise=lambda s:cv2.resize(rng.standard_normal((s,s)).astype(np.float32),(N,N),interpolation=cv2.INTER_CUBIC)
    n=sum(noise(4*2**i)*.5**i for i in range(1,6));wx=x+.05*noise(9)+.02*noise(24);wy=y+.05*noise(9)+.02*noise(24)
    M=[(-.22,.52,.32,.3),(.27,.46,.19,.18),(.42,.14,.24,.2),(.77,.29,.12,.15),(.68,-.05,.16,.22),(.52,-.25,.12,.12),(-.62,.3,.28,.36),(-.55,-.02,.3,.3),(-.2,-.33,.24,.2),(-.6,-.4,.12,.12),(0,.83,.4,.05),(-.02,.2,.13,.12)]
    sea=np.zeros((N,N))
    for a,b,p,q in M:sea=np.maximum(sea,1-np.clip((np.hypot((wx-a)/p,(wy-b)/q)-.72)/.5,0,1))
    v=.86-.36*sea+.045*n
    for a,b,s,k in[(-.14,-.68,.035,1),(-.33,.16,.035,.8),(-.6,.17,.02,.7),(-.66,.4,.018,1)]:
        d=np.hypot(x-a,y-b);ang=np.arctan2(y-b,x-a);v+=k*.3*np.exp(-(d/s)**2)+k*.07*np.exp(-d/.35)*(np.cos(ang*11+n)>.5)
    v=np.clip(v*(.9+.1*np.sqrt(np.clip(1-r*r,0,1))),0,1)
    c=np.stack([v*.93,v*.97,v],-1);cv2.imwrite(f'{OUT}/moon.jpg',cv2.resize((c*255).astype(np.uint8),(128,128),interpolation=cv2.INTER_AREA),[1,90])
if __name__=='__main__':
    m=med('overcast_soil');bake('cloud','overcast_soil',lambda c,d:soft(np.array([.95,1.,1.09])*c*(.36/m)))
    m2=med('belfast_sunset');bake('dusk','belfast_sunset',lambda c,d:soft(sat(c*(.17/m2),1.22),.6))
    # Ночь: убрать зарево города (крупные пятна) и растянутые объективом звёзды, оставить
    # Млечный Путь. Точки звёзд рисует шейдер (weather.js): они чёткие при любом размере экрана.
    n=load('qwantani_night');n=n/med('qwantani_night')
    dark=np.minimum(n,3.);low=cv2.GaussianBlur(np.hstack([dark]*3),(0,0),90)[:,n.shape[1]:2*n.shape[1]]
    d=n-low;v=np.linspace(0,1,n.shape[0])[:,None,None]
    d*=np.clip(1.9-low,0,1)*np.clip((.47-v)/.06,0,1);tiny=cv2.GaussianBlur(np.dstack([cv2.medianBlur(d[...,i].astype(np.float32),5) for i in range(3)]),(0,0),3.5)
    STAR=(.014*np.clip(tiny,-.25,2)*np.array([.85,.95,1.15])*2.4).astype(np.float32)
    old=load
    load=lambda k:STAR if k=='star' else old(k)
    # Наклон неба: Млечный Путь ниже, чтобы его видела игровая камера.
    T=np.radians(38);sx,sz=np.cos(SUN),np.sin(SUN)
    def night(c,d):
        f=d[...,0]*sx+d[...,2]*sz;r=-d[...,0]*sz+d[...,2]*sx;y=d[...,1]
        f2=f*np.cos(T)-y*np.sin(T);y2=f*np.sin(T)+y*np.cos(T)
        q=np.stack([f2*sx-r*sz,np.abs(y2),f2*sz+r*sx],-1).astype(np.float32)
        up=np.clip(y,0,1)[...,None]
        base=np.array([.0042,.0072,.0165])*(1+1.5*(1-np.clip(up/.5,0,1))**2)
        return soft(np.maximum(base+sample(STAR,q,.62)*np.clip(up/.12,0,1),0),.6)
    bake('night','star',night,q=93,rot=.62)
    moon()
