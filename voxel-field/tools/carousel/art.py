# Роспись карусели (26.12.2026): картинки для walk/city/fun из моделей и панорам Poly Haven (CC0).
#   carousel.webp, carousel-nor.webp — резные панели: львиные головы, золотые рамы с картинами, зеркала;
#   horse-color.png, horse-normal.png — конь с нарисованной сбруей (их забирает tools/fun-park-models.mjs).
# Запуск: python3 art.py <модели Poly Haven 1k gltf> <снимки bake.js> <панорамы jpg> <папка результата>
# Прозрачность у коня — не прозрачность, а маска: 1 — масть (своя у каждого коня), 0.5 — как нарисовано,
# 0 — цвет попоны (свой у каждого коня). Смешивает fun-park.js (herdLook).
import sys,json,os
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
Image.MAX_IMAGE_PIXELS=None
MODELS,BAKE,HDR,OUT=sys.argv[1:5]
GOLD=np.array([.80,.575,.26])
def lit(n):   # золото без отражений выглядит пластиком: блик неба и тень запекаются в цвет
    d=np.clip(n@np.array([-.35,.72,.6]),0,1);s=np.clip(n@np.array([-.2,.5,.84]),0,1)**14
    return (.38+.64*d)[...,None],(s*.45)[...,None]
def box(a,r):   # размытие квадратом радиуса r по обеим осям
    for axis in(0,1):
        q=np.pad(a.astype(np.float64),[(r+1,r) if i==axis else (0,0) for i in(0,1)],mode='edge').cumsum(axis)
        a=(np.take(q,range(2*r+1,q.shape[axis]),axis)-np.take(q,range(0,q.shape[axis]-2*r-1),axis))/(2*r+1)
    return a.astype(np.float32)
def soft(a,r):
    for _ in range(3):a=box(a,max(1,round(r)))
    return a
def load(p,mode='RGB'):return np.asarray(Image.open(p).convert(mode)).astype(np.float32)/255

# ---------- конь ----------
def horse():
    D=MODELS+'/horse_statue_01/';g=json.load(open(D+'horse_statue_01.gltf'));buf=open(D+g['buffers'][0]['uri'],'rb').read()
    kinds={5126:np.float32,5123:np.uint16,5125:np.uint32}
    def acc(i):
        a=g['accessors'][i];b=g['bufferViews'][a['bufferView']];n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        return np.frombuffer(buf,kinds[a['componentType']],a['count']*n,b.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,n)
    S=1024;pos=np.full((S,S,3),np.nan,np.float32);p=g['meshes'][0]['primitives'][0]
    P,U,I=acc(p['attributes']['POSITION'])*6.6,acc(p['attributes']['TEXCOORD_0'])*S-.5,acc(p['indices']).reshape(-1,3)
    for t in I:
        a,b,c=U[t];lo=np.clip(np.floor(U[t].min(0)-2),0,S-1).astype(int);hi=np.clip(np.ceil(U[t].max(0)+2),0,S-1).astype(int)
        d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(d)<1e-9:continue
        x,y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1))
        u=((x-a[0])*(c[1]-a[1])-(c[0]-a[0])*(y-a[1]))/d;v=((b[0]-a[0])*(y-a[1])-(x-a[0])*(b[1]-a[1]))/d;w=1-u-v
        inside=(u>=-.02)&(v>=-.02)&(w>=-.02);e=1.5/max(1,abs(d)**.5)
        k=inside|((u>=-e)&(v>=-e)&(w>=-e)&np.isnan(pos[y,x,0]))   # запас за край куска развёртки
        pos[y[k],x[k]]=np.stack([w,u,v],-1)[k]@P[t]
    # Пространство скачущего коня: морда к +z, вверх y (тот же наклон .62, что в fun-park.js).
    c,s=np.cos(.62),np.sin(.62);X,Y0,Z0=pos[...,2]+.025,pos[...,1],-pos[...,0];Y,Z=Y0*c-Z0*s,Y0*s+Z0*c
    ok=~np.isnan(X);X,Y,Z=[np.where(ok,q,-9) for q in(X,Y,Z)]
    v,u=np.mgrid[0:S,0:S]
    chart=lambda x0,x1,y0,y1:(u>=x0)&(u<x1)&(v>=y0)&(v<y1)
    diff=load(D+'textures/horse_statue_01_diff_1k.jpg');nor=load(D+'textures/horse_statue_01_nor_gl_1k.jpg')*2-1
    ao=load(D+'textures/horse_statue_01_arm_1k.jpg')[...,0:1]
    grain=(diff.mean(-1,keepdims=True)/.86)**.6
    col=np.clip(np.array([.97,.95,.91])*grain*(.45+.55*ao),0,1);mask=np.ones((S,S),np.float32);height=np.zeros((S,S),np.float32)
    def lay(where,color,m,h=0.):
        col[where]=(np.asarray(color)*(np.ones((S,S,1))*(.5+.5*ao))*grain**.5)[where];mask[where]=m;height[where]=h
    gold=lambda w,h=1.:lay(w,GOLD,.5,h)
    cloth=lambda w,h=.6:lay(w,(.95,.95,.95),0.,h)
    seg=lambda a,b:(lambda t:np.hypot(Z-a[0]-(b[0]-a[0])*t,Y-a[1]-(b[1]-a[1])*t))(np.clip(((Z-a[0])*(b[0]-a[0])+(Y-a[1])*(b[1]-a[1]))/((b[0]-a[0])**2+(b[1]-a[1])**2),0,1))
    # Грива и хвост — сливочные, с золотом на прядях.
    mane=ok&(chart(0,169,60,290)|chart(154,376,70,228)|chart(890,1024,0,104)|chart(860,960,625,772))
    tail=ok&chart(430,850,765,1024)&(Z<.03)
    hair=mane|tail;strand=np.clip(nor[...,0]*.8+nor[...,1]*.5+.25,0,1)[...,None]
    c1=np.array([.93,.84,.66])*(1-strand*.55)+np.array([.80,.56,.24])*strand*.55
    col[hair]=(c1*(.35+.65*ao))[hair];mask[hair]=.5
    # Копыта золотые, над ними тёмная кайма.
    legs=ok&~hair&~chart(0,520,520,1024)
    legs|=ok&chart(540,615,690,740)|ok&chart(920,968,835,885)|ok&chart(980,1010,995,1024)|ok&chart(665,700,1000,1024)
    front=(Z>.70)&(Y<.62);sole=np.where(front,np.where(Z>.87,.415,.365),np.where(Z>.075,.165,.215))
    gold(legs&(Y<sole)&(front|(Z<.2)))
    # Попона: по бокам и по спине, край — золотой кант и вторая тонкая нить.
    body=ok&chart(0,525,520,1010)&(np.abs(X)<.2)
    low=.585+.022*np.abs(np.sin((Z-.10)*np.pi/.09))
    edge=np.minimum(np.minimum(Z-.095,.475-Z),(Y-low)*.9);rug=body&(edge>0)&(Y>.55)
    cloth(rug);gold(rug&(edge<.017));gold(rug&(edge>.030)&(edge<.036),.8)
    for zc in(.155,):   # медальон-цветок на боку
        r=np.hypot(Z-zc,Y-.675);a=np.arctan2(Y-.675,Z-zc);petal=.026+.008*np.cos(6*a)
        gold(rug&(r<petal+.007));lay(rug&(r<petal),(.96,.92,.84),.5,.9);gold(rug&(r<.009),1.2)
    # Подпруга, нагрудный ремень с бляшками, подхвостник.
    def strap(where,d,half,studs=None):
        cloth(where&(d<half));gold(where&(d<half)&(d>half-.0055),.8)
        if studs is not None:gold(where&(np.hypot(d,(studs+.021)%.042-.021)<.0085),1.2)
    strap(body&(Y<=low+.004)&(Y<.62)&(np.abs(X)<.17),np.abs(Z-.40),.02)
    chest=ok&(Z>.470)&(Y>.56)&(Y<.78)&~hair
    strap(chest,np.abs(Y-(.675-.10*(Z-.47))),.019,Z*1.0)
    gold(chest&(np.hypot(Z-.60,Y-.662)<.030),1.1);lay(chest&(np.hypot(Z-.60,Y-.662)<.019),(.96,.92,.84),.5,1.3);gold(chest&(np.hypot(Z-.60,Y-.662)<.009),1.5)
    strap(ok&chart(0,525,520,1024)&(Z<=.097)&(Y>.66),np.abs(X),.013)
    # Уздечка.
    head=ok&(Z>.862)&(Y<.965)&(Y>.66)&~hair&(X>-.06)
    strap(head&(Z>.865),np.abs((Y-.772)+.12*(Z-.95))*.99,.0125)
    strap(head&(Y>.772),seg((.934,.772),(.902,.915)),.011)
    strap(head&(Z>.897),np.abs(Y-.888+.10*(Z-.90)),.011)
    for z0,y0 in((.934,.772),(.905,.888)):gold(head&(np.hypot(Z-z0,Y-y0)<.016),1.2)
    # Глаз, ноздри.
    eye=seg((.919,.822),(.937,.829));lay(head&(eye<.0085),(.05,.035,.03),.5);lay(head&(np.hypot(Z-.932,Y-.831)<.0028),(1,1,1),.5)
    # Пустые места развёртки: гладкая кожа, золото и цвет попоны — для седла, поводьев.
    height[~ok]=0
    for (x0,y0,x1,y1),k in(((600,10,735,190),'c'),((600,210,735,390),'g'),((640,620,820,740),'l')):
        w=chart(x0,x1,y0,y1);ok|=w;tex=(.92+.08*np.sin(u*.9)*np.sin(v*.9))[...,None]
        if k=='c':col[w]=(np.array([.95]*3)*tex)[w];mask[w]=0
        if k=='g':col[w]=(GOLD*tex)[w];mask[w]=.5
        if k=='l':col[w]=(np.array([.36,.17,.08])*tex)[w];mask[w]=.5
        nor[w]=(0,0,1)
    # Растянуть края кусков наружу, чтобы на мелких уровнях картинки не было швов.
    known=ok.copy();blur=lambda a:box(a,2)
    layers=[col[...,i] for i in range(3)]+[mask]+[nor[...,i] for i in range(3)]
    for _ in range(14):
        w=blur(known.astype(np.float32));new=(w>1e-6)&~known
        for a in layers:
            f=blur(np.where(known,a,0));a[new]=(f/np.maximum(w,1e-6))[new]
        known|=new
    # Ремни и попона чуть выпуклые.
    hh=box(height,1);gy,gx=np.gradient(hh)
    nor[...,0]-=gx*1.1;nor[...,1]+=gy*1.1;nor[...]/=np.linalg.norm(nor,axis=-1,keepdims=True)+1e-6
    out=np.dstack([col,mask]);out=np.clip(out*255,0,255).astype(np.uint8)
    Image.fromarray(out,'RGBA').save(OUT+'/horse-color.png')
    Image.fromarray(np.clip(nor*127.5+127.5,0,255).astype(np.uint8)).resize((512,512),Image.BOX).save(OUT+'/horse-normal.png')

# ---------- резные панели ----------
class Sheet:   # холст в метрах: цвет и нормали
    def __init__(s,w,h,k,color):
        s.w,s.h,s.k=w,h,k;s.W,s.H=round(w*k),round(h*k)
        wear=np.asarray(Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../walk/city/fun/paint.webp')).convert('L').resize((900,900))).astype(np.float32)
        wear=np.tile(wear/wear.mean(),(3,3))[:s.H,:s.W,None]
        s.c=np.ones((s.H,s.W,3),np.float32)*np.array(color,np.float32)*(.25+.75*wear);s.n=np.zeros((s.H,s.W,3),np.float32);s.n[...,2]=1
        s.shade=np.ones((s.H,s.W),np.float32)
    # картинка (цвет, нормали, маска) в прямоугольник; x,y — центр, метры, y вниз; drop — мягкая тень под накладкой
    def put(s,img,x,y,w,h,drop=.02):
        W,H=round(w*s.k),round(h*s.k);px,py=round((x-w/2)*s.k),round((y-h/2)*s.k)
        rs=lambda a:np.dstack([np.asarray(Image.fromarray(a[...,i]).resize((W,H),Image.LANCZOS)) for i in range(a.shape[2])])
        c,n,m=[rs(a.astype(np.float32)) for a in img];m=np.clip(m,0,1)
        full=np.zeros((s.H,s.W),np.float32);x0,y0,x1,y1=max(px,0),max(py,0),min(px+W,s.W),min(py+H,s.H)
        cut=(slice(y0-py,y1-py),slice(x0-px,x1-px));at=(slice(y0,y1),slice(x0,x1));full[at]=m[cut][...,0]
        if drop:
            r=drop*s.k;sh=soft(np.roll(full,round(r*.5),0),r*.6);s.c*=1-.55*(sh*(1-full))[...,None]
        s.c[at]=s.c[at]*(1-m[cut])+c[cut]*m[cut];s.n[at]=s.n[at]*(1-m[cut])+n[cut]*m[cut]
def baked(name,tint=None,gain=1.):
    c,n,a=load(f'{BAKE}/{name}-color.png'),load(f'{BAKE}/{name}-normal.png')*2-1,load(f'{BAKE}/{name}-color.png','RGBA')[...,3:]
    n/=np.linalg.norm(n,axis=-1,keepdims=True)+1e-6
    return c,n,a
def gild(c,n,a,own=.5):
    d,s=lit(n);lum=c.mean(-1,keepdims=True);lum=lum/max(1e-3,float(np.median(lum[a[...,0]>.9])))
    base=GOLD*np.clip(lum,.35,1.5)**own;return np.clip(base*d+np.array([1,.9,.6])*s,0,1),n,a
def nine(img,cut,W,H):   # растянуть раму, не трогая углы: cut — толщина угла в точках, W,H — новый размер
    out=[]
    for a in img:
        h,w=a.shape[:2];r=np.zeros((H,W,a.shape[2]),np.float32);xs=[(0,cut,0,cut),(cut,w-cut,cut,W-cut),(w-cut,w,W-cut,W)];ys=[(0,cut,0,cut),(cut,h-cut,cut,H-cut),(h-cut,h,H-cut,H)]
        for x0,x1,X0,X1 in xs:
            for y0,y1,Y0,Y1 in ys:
                p=a[y0:y1,x0:x1].astype(np.float32);r[Y0:Y1,X0:X1]=np.dstack([np.asarray(Image.fromarray(p[...,i]).resize((X1-X0,Y1-Y0),Image.LANCZOS)) for i in range(a.shape[2])])
        out.append(r)
    return tuple(out)
def view(name,cx,cy,w,aspect):   # картина маслом из панорамы: кусок вокруг (cx,cy) долей ширины/высоты
    im=Image.open(f'{HDR}/{name}.jpg').convert('RGB');W,H=im.size;pw=w*W;ph=pw/aspect
    im=im.crop((round(cx*W-pw/2),round(cy*H-ph/2),round(cx*W+pw/2),round(cy*H+ph/2))).resize((round(480*aspect),480),Image.LANCZOS)
    im=im.filter(ImageFilter.ModeFilter(7)).filter(ImageFilter.SMOOTH);a=np.asarray(im).astype(np.float32)/255
    a=np.clip((a-.5)*1.12+.53,0,1);return np.clip(a*np.array([1.04,1.,.90]),0,1)
def flat(a):return a,np.dstack([np.zeros(a.shape[:2]),np.zeros(a.shape[:2]),np.ones(a.shape[:2])]).astype(np.float32),np.ones(a.shape[:2]+(1,),np.float32)
def panels():
    f1,f2,mir,lion=baked('fancy_picture_frame_01'),baked('fancy_picture_frame_02'),baked('ornate_mirror_01'),baked('lion_head')
    in1,in2=(70,62),(258,248)                       # где в рамах начинается сама картина
    art1,art2=f1[0][in1[1]:-in1[1],in1[0]:-in1[0]],f2[0][in2[1]:-in2[1],in2[0]:-in2[0]]
    art2=art2[30:-30,30:-30]
    g1,g2,gm=gild(*f1),gild(*f2,.8),gild(*mir)
    H=lion[0].shape[0];lion=tuple(a[:round(H*.895)] for a in lion);gl=gild(*lion,.35)
    def framed(s,frame,cut,inner,x,y,w,h,picture,scale):   # scale — точек исходной рамы на метр
        W,Hh=round(w*scale),round(h*scale);f=nine(frame,cut,W,Hh);s.put(f,x,y,w,h)
        s.put(flat(picture),x,y,w-2*inner[0]/scale,h-2*inner[1]/scale,0)
    rail=tuple(a[0:40,120:1080] for a in g1)        # верхняя планка рамы: витой шнур и бусы
    def rails(s,t=.05,sides=False):
        for y in(t/2,s.h-t/2):
            n=max(1,round(s.w/1.0))
            for i in range(n):s.put(rail,(i+.5)*s.w/n,y,s.w/n+.004,t,.008)
        if sides:
            v=tuple(np.rot90(a) for a in rail);v=(v[0],np.dstack([-v[1][...,1],v[1][...,0],v[1][...,2]]),v[2])
            for x in(t*.4,s.w-t*.4):
                for i in range(3):s.put(v,x,(i+.5)*s.h/3,t*.8,s.h/3+.004,.008)
    red,blue,cream,teal=(.46,.075,.06),(.075,.17,.36),(.88,.80,.64),(.09,.33,.35)
    lake=view('venice_sunset',.40,.47,.13,1.95);hills=view('neurathen_rock_castle',.37,.45,.24,1.95);river=view('table_mountain_1',.72,.50,.16,1.95)
    wide=lambda a:np.asarray(Image.fromarray((a[round(a.shape[0]*.08):round(a.shape[0]*.80)]*255).astype(np.uint8))).astype(np.float32)/255
    k=800;atlas=Image.new('RGB',(2048,2048));norm=Image.new('RGB',(2048,2048),(128,128,255))
    def paste(s,x,y,w,h):
        atlas.paste(Image.fromarray(np.clip(s.c*255,0,255).astype(np.uint8)).resize((w,h),Image.LANCZOS),(x,y))
        n=s.n/(np.linalg.norm(s.n,axis=-1,keepdims=True)+1e-6);norm.paste(Image.fromarray(np.clip(n*127.5+127.5,0,255).astype(np.uint8)).resize((w,h),Image.LANCZOS),(x,y))
    # Карниз: четыре щита 2,1×0,75 м, на стыках — львы.
    for i,(color,art) in enumerate(((red,wide(art1)),(blue,lake),(red,hills),(teal,river))):
        s=Sheet(2.1,.75,k,color);rails(s)
        framed(s,g1,75,in1,1.05,.375,1.02,.56,art,1300)
        for x in(0,2.1):s.put(gl,x,.385,.44,.60,.025)
        paste(s,(i%2)*1024,(i//2)*320,1024,320)
    # Борт помоста: резная планка золотой рамы, повторяется каждые 0,53 м.
    bar=tuple(a[-205:-8,250:950] for a in g2);s=Sheet(2.1,.24,k,cream)
    for i in range(4):s.put(bar,(i+.5)*.525,.12,.53,.24,0)
    paste(s,0,640,2048,128)
    # Тумба: зеркала и картины, 0,857×2,6 м.
    sky=view('venice_sunset',.60,.40,.10,.5);sky=np.clip(sky*.55+np.array([.50,.56,.62])*.62,0,1)
    town=art2;wood=view('lilienstein',.17,.46,.115,.62)
    for i,(color,kind) in enumerate(((blue,'m'),(cream,'p'),(red,'m'),(cream,'q'))):
        s=Sheet(.857,2.6,k,color);rails(s,.05,True)
        if kind=='m':
            m=mir[0].shape;W,Hh=m[1],round(m[1]*1.62/.64);top=round(m[0]*.36)
            tall=tuple(np.vstack([a[:top],np.dstack([np.asarray(Image.fromarray(a[top:-60,:,j].astype(np.float32)).resize((W,Hh-top-60),Image.LANCZOS)) for j in range(a.shape[2])]),a[-60:]]) for a in gm)
            # стекло — там, где в исходной модели светлая серая плоскость
            raw=np.vstack([mir[0][:top],np.dstack([np.asarray(Image.fromarray(mir[0][top:-60,:,j]).resize((W,Hh-top-60),Image.BILINEAR)) for j in range(3)]),mir[0][-60:]])
            isg=((raw.max(-1)-raw.min(-1))<.07)&(raw.mean(-1)>.55);isg=np.asarray(Image.fromarray((isg*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(9))).astype(np.float32)[...,None]/255
            refl=np.asarray(Image.fromarray((sky*255).astype(np.uint8)).resize((W,Hh))).astype(np.float32)/255
            yy,xx=np.mgrid[0:Hh,0:W];gl1=np.exp(-(((xx+yy*.45)/W-.95)/.10)**2)*.22+np.exp(-(((xx+yy*.45)/W-1.25)/.04)**2)*.16
            c=tall[0]*(1-isg)+np.clip(refl+gl1[...,None],0,1)*isg;n=tall[1]*(1-isg)+np.array([0,0,1.])*isg
            s.put((c,n,tall[2]),.4285,.98,.64,1.62);framed(s,g1,75,in1,.4285,2.17,.66,.56,river if i else hills,1500)
        else:
            framed(s,g2,265,in2,.4285,.92,.70,1.42,town if kind=='p' else wood,1900);s.put(gl,.4285,2.10,.58,.78,.03)
        paste(s,i*512,768,512,1280)
    atlas.resize((1024,1024),Image.LANCZOS).save(OUT+'/carousel.webp',quality=92,method=6)
    norm.resize((512,512),Image.LANCZOS).save(OUT+'/carousel-nor.webp',quality=94,method=6)
os.makedirs(OUT,exist_ok=True)
if 'panels' not in sys.argv[5:]:horse()
if 'horse' not in sys.argv[5:]:panels()
