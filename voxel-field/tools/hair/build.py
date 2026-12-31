#!/usr/bin/env python3
"""Причёски walk/hair/*: из наборов MakeHuman hair01–hair03 (CC0, CC BY) и волос самих героев.

Каждая причёска садится на четыре головы игры: точки MakeHuman берём из walk/models/<id>-basefit.bin,
потом выталкиваем пряди наружу из настоящей кожи героя (иначе просвечивает затылок).
Запуск: python3 -I tools/hair/build.py ПАПКА_С_РАСПАКОВАННЫМИ_НАБОРАМИ ПАПКА_С_HEADS [причёска…]
HEADS — кожа и волосы четырёх героев, их снимает tools/hair/heads.py.
Нужны numpy, scipy, Pillow, fast-simplification.
"""
import glob,io,json,os,struct,sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

WALK=Path(__file__).resolve().parents[2]/'walk';OUT=WALK/'hair';IDS=['resident','lina','mark','ilya']
# причёска: источник (own_* — волосы героя)
STYLES={
 'side_short':'culturalibre_hair_05','sweep':'own_ilya','afro':'own_mark','tousled':'culturalibre_hair_06',
 'buzz':'own_mark','messy':'cortu_short_messy_hair','bob':'own_lina','blunt_bob':'toigo_blunt_bob',
 'retro_wave':'elvs_wavy_bob','layers':'elvs_short_daisy_hair','slick':'own_resident','waves':'elvs_ashley_may_hair',
 'ponytail':'own_resident','puffs':'elvs_micky_afro','long_fringe':'cortu_straight_bangs','braid_bun':'elvs_braid_bun',
 'braid':'elvs_lara_hair','side_long':'elvs_adrienne_hair','side_part':'elvs_grump_hair',
 'fringe_bob':'toigo_blunt_bob_with_bangs','updo':'elvs_50s_updo','curls':'elvs_that_80s_babe_hair',
 'messy_bun':'faydaen_hair_1','shaggy':'cortu_shaggy_green_hair','rows':'elvs_braided_rows','half_tail':'elvs_keylth_hair',
 'round_bob':'culturalibre_hair_18','long':'elvs_daisy_hair'}

packs,heads=sys.argv[1:3];only=set(sys.argv[3:])
BASE={k:np.fromfile(WALK/f'models/{k}-basefit.bin','<f4').reshape(-1,3).astype(float) for k in IDS}
DATA={k:json.load(open(f'{heads}/{k}.json')) for k in IDS}
SKIN={k:(np.array(d['skin']['pos']).reshape(-1,3),np.array(d['skin']['nor']).reshape(-1,3)) for k,d in DATA.items()}
HEAD=np.where((BASE['resident'][:13380,1]>1.36)&(np.abs(BASE['resident'][:13380,0])<.12))[0]

def png(file):
    # В некоторых файлах битый текстовый блок: оставляем только сам рисунок.
    d=Path(file).read_bytes();o=d[:8];i=8
    while i<len(d):
        n=struct.unpack('>I',d[i:i+4])[0]
        if d[i+4:i+8] in (b'IHDR',b'PLTE',b'tRNS',b'IDAT',b'IEND'):o+=d[i:i+12+n]
        i+=12+n
    im=Image.open(io.BytesIO(o));im.load();return im

def read(slug):
    clo=glob.glob(f'{packs}/**/{slug}.mhclo',recursive=True)[0];folder=os.path.dirname(clo)
    text=open(clo,encoding='utf-8',errors='ignore').read()
    if 'AGPL' in text:raise SystemExit(slug+': лицензия не подходит')
    refs=[];scale={};files={};mode=False
    for line in text.splitlines():
        t=line.split()
        if not t or line[0]=='#':continue
        if t[0] in ('x_scale','y_scale','z_scale'):scale['xyz'.index(t[0][0])]=(int(t[1]),int(t[2]),float(t[3]))
        elif t[0] in ('obj_file','material'):files[t[0]]=t[1]
        if t[0]=='verts':mode=True
        elif t[0][0].isalpha():mode=False
        elif mode and len(t)==9:refs.append([float(x) for x in t])
        elif mode and len(t)==1:refs.append([int(t[0])]*3+[1,0,0,0,0,0])
    O=[];uvs=[];corner={};rv=[];uv=[];tri=[]
    for line in open(f"{folder}/{files['obj_file']}",encoding='utf-8',errors='ignore'):
        t=line.split()
        if not t:continue
        if t[0]=='v':O.append([float(x) for x in t[1:4]])
        elif t[0]=='vt':uvs.append([float(x) for x in t[1:3]])
        elif t[0]=='f':
            ids=[]
            for c in t[1:]:
                a=c.split('/');key=(int(a[0])-1,int(a[1])-1)
                if key not in corner:corner[key]=len(rv);rv.append(key[0]);uv.append(uvs[key[1]])
                ids.append(corner[key])
            tri+=[[ids[0],ids[i],ids[i+1]] for i in range(1,len(ids)-1)]
    R=np.array(refs);I=R[:,:3].astype(int);W=R[:,3:6];O=np.array(O);b=BASE['resident']
    sc=[abs(b[scale[i][0],i]-b[scale[i][1],i])/scale[i][2] if i in scale else .1 for i in range(3)]
    P=(b[I]*W[...,None]).sum(1)+R[:,6:9]*sc
    # Точки с огромными весами улетают шипом: ставим их по соседям исходной сетки.
    bad=np.abs(W).max(1)>1.6
    if bad.any():
        X=np.c_[O,np.ones(len(O))];A=np.linalg.lstsq(X[~bad],P[~bad],rcond=None)[0];rest=P-X@A
        d,i=cKDTree(O[~bad]).query(O[bad],12);w=1/(d+.02)**2;w/=w.sum(1,keepdims=True)
        P[bad]=(X@A)[bad]+(rest[~bad][i]*w[...,None]).sum(1)
    tex=next(l.split()[1] for l in open(f"{folder}/{files['material']}",encoding='utf-8',errors='ignore') if l.startswith('diffuseTexture'))
    return P[rv],np.array(uv),np.array(tri),png(f'{folder}/{os.path.basename(tex)}').convert('RGBA')

def own(k):
    h=DATA[k]['hair'];uv=np.array(h['uv']).reshape(-1,2)
    return (np.array(h['pos']).reshape(-1,3),np.c_[uv[:,0]*2,2-2*uv[:,1]],np.array(h['tris']).reshape(-1,3),
        Image.open(f'{heads}/{k}-tex.png').convert('RGBA'))

def warp(p,a,b):
    # С головы на голову: общее растяжение плюс местная разница около кожи.
    if a==b:return p.copy()
    A,B=BASE[a][HEAD],BASE[b][HEAD];X=np.c_[A,np.ones(len(A))];M=np.linalg.lstsq(X,B,rcond=None)[0];rest=B-X@M
    d,i=cKDTree(A).query(p,16);w=1/(d+.004)**2;w/=w.sum(1,keepdims=True)
    return np.c_[p,np.ones(len(p))]@M+(rest[i]*w[...,None]).sum(1)*np.clip(1-(d[:,:1]-.01)/.05,0,1)

def distance(p,k):
    points,normals=SKIN[k];d,i=cKDTree(points).query(p,6);w=1/(d+.001)**2;w/=w.sum(1,keepdims=True)
    N=(normals[i]*w[...,None]).sum(1);N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-9
    return ((p-(points[i]*w[...,None]).sum(1))*N).sum(1),N,d[:,0]

def push(p,tri,k,clear,zone):
    inv=np.unique(np.round(p,5),axis=0,return_inverse=True)[1].ravel();n=inv.max()+1;count=np.bincount(inv,minlength=n)
    e=inv[np.concatenate([tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]])]
    for step in range(4):
        s,N,far=distance(p,k)
        # Порядок слоёв сохраняется: всё, что под кожей или вплотную, сжимается в промежуток clear…zone.
        new=np.maximum(s,clear) if step else np.where(s<zone,clear+(np.clip(s,-.03,zone)+.03)/(.03+zone)*(zone-clear),s)
        move=(new-s)[:,None]*N;move[far>.05]=0
        g=np.zeros((n,3));np.add.at(g,inv,move);g/=count[:,None]
        for _ in range(2 if step<3 else 0):
            m=np.zeros((n,3));c=np.zeros(n)
            for a,b in ((0,1),(1,0)):np.add.at(m,e[:,a],g[e[:,b]]);np.add.at(c,e[:,a],1)
            g=.5*g+.5*m/np.maximum(c,1)[:,None]
        p=p+g[inv]
    return p

def simplify(p,uv,tri,target):
    # Склеиваем швы, упрощаем, картинку берём у ближайшей исходной вершины.
    import fast_simplification
    u,first,inv=np.unique(np.round(p,5),axis=0,return_index=True,return_inverse=True)
    P,F=fast_simplification.simplify(u.astype('f4'),inv.ravel()[tri].astype('i4'),target_count=target,agg=3)
    near=cKDTree(p).query(P)[1];return P.astype(float),uv[near],F

def picture(im,edges):
    # Цвет волос красит игра, от картинки нужен только рисунок прядей: средняя яркость у всех одна.
    im=im.resize((512,512),Image.Resampling.LANCZOS);a=np.asarray(im).astype(float)
    l=a[...,:3]@[.3,.59,.11]/255;solid=a[...,3]>128
    lin=l**2.2;mean=lin[solid].mean();k=.34/mean
    lin=.34+(lin*k-.34)*min(1,.13/max(.02,(lin*k)[solid].std()));lin=np.clip(lin,.06,.95)
    lin[a[...,3]<20]=.30
    g=(lin**(1/2.2)*255).astype('uint8')
    if edges:a[:3,:,3]=a[-3:,:,3]=0;a[:,:3,3]=a[:,-3:,3]=0
    im.putalpha(Image.fromarray(a[...,3].astype('uint8')));return Image.merge('RGBA',[Image.fromarray(g)]*3+[im.getchannel('A')])

def cap(style_points,im,front_gap=.006):
    # Тонкая подкладка по коже под прядями: в просветах виден тёмный корень волос, а не лысина.
    p,_,tri,_=own('mark');q=warp(p,'mark','resident');gap=cKDTree(style_points).query(q)[0]
    # Надо лбом линию роста волос задаёт сама причёска: там подкладка только прямо под прядями.
    front=distance(q,'resident')[1][:,2]>.05;near=np.where(front,gap<front_gap,gap<.03)
    a=np.asarray(im.resize((512,512),Image.Resampling.LANCZOS)).astype(float);solid=a[...,3]>250
    from scipy.ndimage import binary_erosion
    y,x=np.argwhere(binary_erosion(solid,iterations=4) if binary_erosion(solid,iterations=4).any() else solid)[0]
    return p,np.tile([(x+.5)/512,1-(y+.5)/512],(len(p),1)),tri[near[tri].all(1)]

OUT.mkdir(exist_ok=True);size=0
for style,src in STYLES.items():
    if only and style not in only:continue
    home=src[4:] if src.startswith('own_') else 'resident'
    p,uv,tri,im=own(home) if src.startswith('own_') else read(src)
    if style=='slick':
        # Гладко назад: те же волосы без хвоста.
        s=distance(p,home)[0];tail=((s>.022)&(p[:,2]<0))|(p[:,1]<1.40);keep=~tail[tri].any(1);tri=tri[keep]
    if len(tri)>13000:p,uv,tri=simplify(p,uv,tri,9000)
    used=np.unique(tri);table=np.full(len(p),-1);table[used]=np.arange(len(used));p,uv,tri=p[used],uv[used],table[tri]
    clear,zone=(.0018,.0035) if style=='buzz' else (.003,.012) if src.startswith('own_') else (.0045,.016)
    fits={}
    for k in IDS:
        q=push(warp(p,home,k),tri,k,clear,zone)
        if style=='buzz':
            s,N,_=distance(q,k);q=q+(np.clip(s,.0018,.0042)-s)[:,None]*N
        fits[k]=q
    lined=style not in ('buzz','afro','sweep')
    if lined:
        cp,cuv,ctri=cap(fits['resident'],im,0 if style in ('slick','ponytail','bob') else .006);used=np.unique(ctri);table=np.full(len(cp),-1);table[used]=np.arange(len(used));cp,cuv,ctri=cp[used],cuv[used],table[ctri]
        inner={}
        for k in IDS:
            q=push(warp(cp,'mark',k),ctri,k,.0014,.0026);s,N,_=distance(q,k);inner[k]=q+(np.clip(s,.0014,.0026)-s)[:,None]*N
    # Тень внутри причёски: сколько прядей лежит снаружи этой.
    s,N,_=distance(fits['resident'],'resident');tree=cKDTree(fits['resident']);depth=np.zeros(len(p))
    for i,near in enumerate(tree.query_ball_point(fits['resident'],.014)):
        depth[i]=np.clip((np.percentile(s[near],85)-s[i])/.014,0,1)
    shade=1-.42*depth if style not in ('buzz','afro') else np.ones(len(p))
    if lined:
        tri=np.r_[tri,ctri+len(p)];uv=np.r_[uv,cuv];shade=np.r_[shade,np.full(len(cp),.8 if style in ('slick','ponytail') else .55)]
        fits={k:np.r_[fits[k],inner[k]] for k in IDS}
    n=len(uv);uv=np.clip(uv,0,1)
    rgba=np.c_[np.repeat((shade*255).astype('u1')[:,None],3,1),np.full(n,255,'u1')]
    blob=np.array([n,tri.size],'<u4').tobytes()+(uv*65535).round().astype('<u2').tobytes()+rgba.astype('u1').tobytes()+tri.astype('<u2').tobytes()
    (OUT/f'{style}.bin').write_bytes(blob);size+=len(blob)
    for k,q in fits.items():
        lo=q.min(0);span=np.maximum(q.max(0)-lo,1e-6)
        blob=np.r_[lo,span].astype('<f4').tobytes()+((q-lo)/span*65535).round().astype('<u2').tobytes()
        (OUT/f'{style}-{k}.bin').write_bytes(blob);size+=len(blob)
    picture(im,style=='shaggy').save(OUT/f'{style}.webp',quality=80,method=6);size+=(OUT/f'{style}.webp').stat().st_size
    print(style,src,n,len(tri),flush=True)
print('всего',round(size/1e6,2),'МБ')
