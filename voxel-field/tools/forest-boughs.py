"""Bake the spruce and pine atlases: whole boughs composed from scanned Poly Haven twigs (CC0).

python3 tools/forest-boughs.py <folder with Poly Haven files> [spruce|pine|mips]
Files (2k, dl.polyhaven.org): fir_tree_01_twig_diff.jpg/_alpha.png, pine_tree_01_twig_*, *_bark_diff.jpg,
Layout of the picture: a strip of bark along the left seventh, then 3 x 2 cells. Each cell holds one
bough, its base at the bottom centre and its tip at the top; the last cell is the top shoot.
«mips» makes the compressed copies of all four forest atlases. Small levels keep the share of
opaque pixels, or a far crown would thin out to bare twigs.
"""
import math,os,random,subprocess,sys
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
MODELS=Path(__file__).resolve().parent.parent/'walk/models'
SIZE,SS=1148,2
BARK=164
CELL=(328,574)
TWIGS={
    'spruce':('fir_tree_01',[(650,800,1330,1570),(1320,930,1960,1600),(1342,75,1928,755),(390,88,885,640)]),
    'pine':('pine_tree_01',[(70,85,440,905)])}

def cut(folder,kind):
    name,boxes=TWIGS[kind]
    rgb=Image.open(f'{folder}/{name}_twig_diff_2k.jpg').convert('RGB')
    a=Image.open(f'{folder}/{name}_twig_alpha_2k.png')
    a=Image.fromarray((np.asarray(a).astype(float)/(257 if np.asarray(a).max()>255 else 1)).astype('uint8')).convert('L')
    out=[]
    for b in boxes:
        t,m=rgb.crop(b),a.crop(b)
        # Clear what belongs to neighbouring twigs and the opaque surround at the corners.
        for x in (0,m.width-1):
            for y in (0,m.height-1):
                if m.getpixel((x,y))>99:ImageDraw.floodfill(m,(x,y),0,thresh=150)
        t.putalpha(m)
        out.append(t)
    return out

def tone(im,k,warm=0):
    m=np.asarray(im).astype(float)
    m[...,0]*=k*(1+warm);m[...,1]*=k;m[...,2]*=k*(1-warm)
    return Image.fromarray(np.clip(m,0,255).astype('uint8'),'RGBA')

def paste(canvas,twig,x,y,angle,length,k,warm,flip):
    """Base of the twig at x,y; angle 0 points up, positive to the right."""
    h=max(8,int(length));w=max(6,int(twig.width*h/twig.height))
    t=twig.resize((w,h),Image.LANCZOS)
    if flip:t=t.transpose(Image.FLIP_LEFT_RIGHT)
    pad=Image.new('RGBA',(2*h+w,2*h),(0,0,0,0));pad.paste(t,(h,0))
    pad=tone(pad.rotate(-angle,Image.BICUBIC,center=(h+w/2,h)),k,warm)
    layer(canvas,pad,int(x-h-w/2),int(y-h))

def layer(canvas,im,x,y):
    x0,y0=max(0,x),max(0,y);x1,y1=min(canvas.width,x+im.width),min(canvas.height,y+im.height)
    if x1>x0 and y1>y0:canvas.alpha_composite(im.crop((x0-x,y0-y,x1-x,y1-y)),(x0,y0))

def bough(twigs,kind,rnd,top=False):
    W,H=CELL[0]*SS,CELL[1]*SS
    im=Image.new('RGBA',(W,H),(0,0,0,0));draw=ImageDraw.Draw(im)
    cx,base,tip=W/2,H*.985,H*.13
    bend=rnd.uniform(-.05,.05)*W
    stem=lambda t:(cx+bend*math.sin(t*math.pi),base+(tip-base)*t)
    wood=(74,58,42,255) if kind=='spruce' else (104,74,50,255)
    jobs=[]
    if kind=='spruce':
        n=19 if not top else 15
        for i in range(n):
            t=.05+.93*i/n
            for side in (-1,1):
                tt=min(.99,t+(.02 if side>0 else 0)+rnd.uniform(-.01,.01))
                reach=(.30+.70*min(1,tt/.30))*(1-tt)**.62*rnd.uniform(.84,1.1)*(1 if not top else .62)
                jobs.append((tt,side,reach*W*.60,rnd.uniform(46,62)-14*tt))
        jobs.sort(key=lambda j:j[0])
        for tt,side,length,angle in jobs:
            x,y=stem(tt);a=math.radians(side*angle)
            ex,ey=x+math.sin(a)*length,y-math.cos(a)*length*.92
            draw.line([(x,y),(x+(ex-x)*.8,y+(ey-y)*.8)],fill=wood,width=int(3*SS*(1.1-tt))+1)
            steps=max(1,int(length/(W*.11)))
            for s in range(steps):
                f=(s+.15)/steps;px,py=x+(ex-x)*f,y+(ey-y)*f
                k=(.62+.30*tt+.34*f)*rnd.uniform(.9,1.08)
                size=min(W*.36,max(W*.17,length*(.62-.16*f)))
                paste(im,rnd.choice(twigs),px,py,side*angle*(.92-.3*f)+rnd.uniform(-13,13),size,k,rnd.uniform(-.03,.06),rnd.random()<.5)
        for s in range(9):
            t=.12+.1*s;x,y=stem(t)
            paste(im,rnd.choice(twigs),x,y,rnd.uniform(-12,12),W*.30*(1.1-.35*t),.72+.36*t,.02,rnd.random()<.5)
        x,y=stem(.86);paste(im,twigs[0],x,y,0,W*.27,1.1,.03,False)
    else:
        # A pine shoot forks a few times and carries thick tufts only towards the ends.
        def fork(x,y,angle,length,depth,t):
            ex=x+math.sin(math.radians(angle))*length;ey=y-math.cos(math.radians(angle))*length
            draw.line([(x,y),(ex,ey)],fill=wood,width=max(2,int((7-2*depth)*SS*.7)))
            for s in range(5 if depth else 3):
                f=.35+.65*s/(4 if depth else 2) if depth else .5+.25*s
                for side in (-1,1):
                    jobs.append((depth+f,x+(ex-x)*f,y+(ey-y)*f,angle+side*rnd.uniform(24,62)))
            jobs.append((depth+1.1,ex,ey,angle+rnd.uniform(-8,8)))
            if depth<2:
                for side in (-1,1):fork(x+(ex-x)*.80,y+(ey-y)*.80,angle+side*rnd.uniform(30,48),length*rnd.uniform(.56,.70),depth+1,t)
                fork(ex,ey,angle+rnd.uniform(-9,9),length*.62,depth+1,t)
                if not depth:
                    for side in (-1,1):fork(x+(ex-x)*.46,y+(ey-y)*.46,angle+side*rnd.uniform(48,60),length*.52,1,t)
        fork(cx,base,rnd.uniform(-4,4),H*(.36 if not top else .40),0,0)
        jobs.sort(key=lambda j:j[0]+rnd.uniform(-.25,.25))
        for i,(d,x,y,a) in enumerate(jobs):
            # Tufts keep clear of the cell's edges: a cut one draws a straight line in the crown.
            x=cx+(x-cx)*.74;far=math.hypot((x-cx)/(W*.29),(y-H*.50)/(H*.33))
            if far>1:x,y=cx+(x-cx)/far,H*.50+(y-H*.50)/far
            paste(im,twigs[0],x,y,a,W*rnd.uniform(.20,.27),(.60+.36*i/len(jobs)+.12*(1-y/H))*rnd.uniform(.92,1.1),rnd.uniform(-.05,.03),rnd.random()<.5)
    return im.resize(CELL,Image.LANCZOS)

def bleed(im):
    """Carry leaf colours into the clear pixels: no dark rim after filtering."""
    m=np.asarray(im).astype(float);a=m[...,3:]/255
    rgb,w=m[...,:3]*a,a.copy()
    fill,known=rgb.copy(),w.copy()
    out=np.where(a>.5,m[...,:3],0);done=(a[...,0]>.5)
    for r in (1,2,4,8,16,32,64):
        def blur(c):
            for axis in (0,1):
                pad=np.concatenate([np.zeros_like(c.take([0],axis)),np.cumsum(c,axis)],axis);n=c.shape[axis]
                i=np.arange(n);c=pad.take(np.minimum(n,i+r+1),axis)-pad.take(np.maximum(0,i-r),axis)
            return c/(2*r+1)**2
        ww=blur(w[...,0]);cc=np.stack([blur(rgb[...,i]) for i in range(3)],-1)
        ok=(~done)&(ww>.004)
        out[ok]=(cc[ok]/ww[ok][:,None]);done|=ok
    out[~done]=out[done].mean(0)
    return Image.fromarray(np.dstack([np.clip(out,0,255),m[...,3]]).astype('uint8'),'RGBA')

def bark(folder,kind):
    """A strip that wraps on both sides, about 0.8 m round and 5.6 m tall."""
    name='fir_tree_01' if kind=='spruce' else 'pine_tree_01'
    src=Image.open(f'{folder}/{name}_bark_diff_2k.jpg').convert('RGB')
    k=SIZE/2048;strip=src.crop((300,0,300+int(BARK/k*1.0),2048)).resize((BARK,SIZE),Image.LANCZOS)
    m=np.asarray(strip).astype(float)
    grey=m.mean(2,keepdims=True);m=grey+(m-grey)*(.9 if kind=='spruce' else .8)
    mean=m.mean((0,1));aim=np.array([112,98,84.]) if kind=='spruce' else np.array([116,101,88.])
    m=(m-mean)*1.55+aim
    if kind=='pine':
        # Scots pine: plated grey-brown foot, thin orange bark in the upper half.
        up=np.clip((np.linspace(1,0,SIZE)-.42)/.3,0,1)[:,None,None]
        m=m*(1-up)+(aim+(m-aim)*.6)*np.array([1.24,1.0,.78])*up
    return Image.fromarray(np.clip(m,0,255).astype('uint8'),'RGB')

def atlas(folder,kind):
    rnd=random.Random(7 if kind=='spruce' else 23);twigs=cut(folder,kind)
    out=Image.new('RGBA',(SIZE,SIZE),(0,0,0,0))
    for i in range(6):
        out.paste(bough(twigs,kind,rnd,i==5),(BARK+i%3*CELL[0],i//3*CELL[1]))
    m=np.asarray(out).astype(float)
    leaf=m[...,3]>128;mean=m[...,:3][leaf].mean(0)
    aim=np.array([72,92,46.]) if kind=='spruce' else np.array([86,104,62.])
    m[...,:3]=np.clip(m[...,:3]*aim/mean,0,255)
    out=bleed(Image.fromarray(m.astype('uint8'),'RGBA'))
    out.paste(bark(folder,kind).convert('RGBA'),(0,0))
    out.save(MODELS/f'forest-{kind}-bough.webp',quality=88,method=6,exact=True,alpha_quality=95)

def mips(kind,cutoff=.4):
    B=os.environ.get('KTX_SOFTWARE','/opt/KTX-Software')
    name=f'forest-{kind}'+('-bough' if kind in TWIGS else '')
    base=Image.open(MODELS/f'{name}.webp').convert('RGBA').transpose(Image.FLIP_TOP_BOTTOM)
    share=(np.asarray(base)[...,3]/255>cutoff).mean();files=[];im=base;i=0
    while True:
        m=np.asarray(im).copy()
        if i:
            a=m[...,3].astype(float);lo,hi=.2,6.
            for _ in range(24):
                k=(lo+hi)/2
                if (np.minimum(255,a*k)/255>cutoff).mean()<share:lo=k
                else:hi=k
            m[...,3]=np.minimum(255,a*min(hi,3.2))
        p=f'/tmp/forest-{kind}-{i}.png';Image.fromarray(m,'RGBA').save(p);files.append(p)
        w,h=im.size
        if w==h==1:break
        im=base.resize((max(1,w//2),max(1,h//2)),Image.BOX,reducing_gap=None);i+=1
    out=MODELS/f'{name}.ktx2'
    subprocess.run([B+'/bin/toktx','--t2','--mipmap','--levels',str(len(files)),'--encode','etc1s','--qlevel','235','--clevel','3','--assign_oetf','srgb',str(out),*files],
        check=True,env=dict(os.environ,LD_LIBRARY_PATH=B+'/lib'))
    for f in files:os.remove(f)
    print(kind,out.stat().st_size//1000,'KB')

if __name__=='__main__':
    folder,what=sys.argv[1],sys.argv[2:] or ['spruce','pine','mips']
    for k in ('spruce','pine'):
        if k in what:atlas(folder,k)
    if 'mips' in what:
        for k in ('oak','birch','pine','spruce'):mips(k)
