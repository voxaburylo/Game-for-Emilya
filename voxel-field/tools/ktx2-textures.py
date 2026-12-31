# Сжать обои/полы (decor/*.jpg) и затенение (decor/relief/*-ao.webp) в KTX2 рядом с оригиналом.
# Картинка переворачивается (сжатую нельзя перевернуть при загрузке), размер кратен 4.
# Нужен toktx из KTX-Software 4.4: KTX_SOFTWARE=/путь/к/KTX-Software python3 tools/ktx2-textures.py [decor/файл.jpg ...]
# 22.12: python3 tools/ktx2-textures.py folders — город, крыши, автодром, дерево мебели, цветы и камыш,
# рельеф отделок (decor/relief), полы и фундаменты двора. Всё в UASTC (без заметной потери качества),
# в исходном размере (только кратно 4), с мип-уровнями. Список — тот же, что в walk/ktx2-textures.js.
import sys,os,subprocess,glob,re
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
B=os.environ.get('KTX_SOFTWARE','/opt/KTX-Software')
env=dict(os.environ,LD_LIBRARY_PATH=B+'/lib')
W=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','walk')+'/'
MODELS=['foundation-aged-brick.jpg','foundation-brick.webp','foundation-sand.webp','foundation-slab.webp','foundation-stone.webp',
    'foundation-white-brick.jpg','laminate-3.jpg','laminate-4.jpg','laminate-8.jpg','marble-1.jpg','marble-2.jpg','marble-4.jpg','marble-6.jpg',
    'yard-materials.webp','path-bricks.webp','path-flagstone.webp','path-planks.webp','water-normals.jpg','fence-rustic.webp']
# Тонкие детали, которые UASTC всё же меняет заметно (PSNR < 36 дБ, лепестки с прожилками), — без копии.
EXACT={'models/flowers/anemone-petal.webp','models/flowers/ranunculus-petal.webp','decor/relief/medieval_blocks_03-s.webp',
    'roof/reed_roof_04_nor_gl.jpg','furniture/tex/bark_brown_02_nor_gl.jpg'}
def folders():
    g=lambda p:sorted(glob.glob(W+p))
    return sorted(set(g('decor/relief/*-s.webp')+
        [W+'city/'+f for f in ['asphalt2.webp','asphalt-street.webp','paving-tile.webp','cobble.jpg','concrete.webp','plaster.webp','silicate.webp','green-metal.webp']]+
        g('city/relief/*.webp')+[W+'city/fun/'+f+'.webp' for f in ['paint','wood','rubber','sand','carousel','carousel-nor']]+[W+'city/inside/'+f+'.webp' for f in ['floor-tile','linoleum','prints','wall-tile']]+
        [f for f in g('roof/*.jpg') if re.search(r'_(diff|nor_gl|rough)\.jpg$',f)]+[W+'roof/box_profile_metal_sheet_grey.webp']+
        [W+'race/'+n+k+'.webp' for n in ['asphalt','mud','pad'] for k in ['','-nor']]+
        g('furniture/tex/*.jpg')+g('models/flowers/*.webp')+g('models/reeds/*.webp')+[f for f in g('garden/leaf-*.webp') if 'aspen' not in f]+g('garden/bark-*.webp')+[W+'models/'+f for f in MODELS])-{W+f for f in EXACT})
if sys.argv[1:]==['folders']:files=folders()
else:files=[W+f for f in sys.argv[1:]] if len(sys.argv)>1 else sorted(glob.glob(W+'decor/*.jpg')+glob.glob(W+'decor/relief/*-ao.webp'))
# Данные, а не цвет: нормали, шероховатость, затенение.
DATA=re.compile(r'(_nor|-nor|_nor_gl|_rough|_Rough|-normal|-normals)(\.|$)')
# Камыш грузится с flipY=false (UV как в glTF): его копия не переворачивается.
NOFLIP=('models/reeds/',)
def psnr(ktx,im):
    import numpy as np
    png=ktx+'.check.png'
    subprocess.run([B+'/bin/ktx','extract','--transcode','rgba8',ktx,png],env=env,capture_output=True)
    d=np.asarray(Image.open(png).convert('RGBA'),dtype=float);os.remove(png)
    o=np.asarray(im.convert('RGBA'),dtype=float);seen=o[...,3]>0
    mse=max(((o[...,:3]-d[...,:3])**2)[seen].mean() if seen.any() else 0,((o[...,3]-d[...,3])**2).mean(),1e-9)
    return 10*np.log10(255**2/mse)
def job(f):
    rel=f[len(W):];out=f.rsplit('.',1)[0]+'.ktx2';tmp='/tmp/'+rel.replace('/','_')+'.png'
    im=Image.open(f);im=im.convert('RGBA' if im.mode in('RGBA','LA','P') else 'RGB')
    if not rel.startswith(NOFLIP):im=im.transpose(Image.FLIP_TOP_BOTTOM)
    w,h=im.size
    if w%4 or h%4:im=im.resize((max(4,w//4*4),max(4,h//4*4)),Image.LANCZOS)
    im.save(tmp)
    name=os.path.basename(f);uastc=['--encode','uastc','--uastc_quality','2','--uastc_rdo_l','1','--zcmp','18']
    if rel.startswith('decor/relief/') and not name.endswith('-ao.webp') or not rel.startswith('decor/') and DATA.search(name.rsplit('.',1)[0]+'.'):
        args=uastc+['--assign_oetf','linear']
    elif not rel.startswith('decor/'):
        args=uastc+['--assign_oetf','srgb']
    elif name.endswith('-ao.webp'):
        args=['--encode','etc1s','--qlevel','200','--clevel','2','--assign_oetf','linear']
    else:
        args=['--encode','etc1s','--qlevel','230','--clevel','2','--assign_oetf','srgb']
    r=subprocess.run([B+'/bin/toktx','--t2','--genmipmap']+args+[out,tmp],env=env,capture_output=True,text=True)
    # UASTC: если копия заметно отличается (PSNR < 40 дБ), сжать ещё раз с наивысшим качеством, без RDO.
    if r.returncode==0 and args[:2]==['--encode','uastc'] and psnr(out,im)<40:
        r=subprocess.run([B+'/bin/toktx','--t2','--genmipmap','--encode','uastc','--uastc_quality','4','--zcmp','18']+args[-2:]+[out,tmp],env=env,capture_output=True,text=True)
        print('%s: PSNR %.1f дБ после повторного сжатия'%(rel,psnr(out,im)))
    os.remove(tmp)
    return rel,r.returncode,r.stderr[-200:],os.path.getsize(f),os.path.getsize(out) if os.path.exists(out) else 0
with ThreadPoolExecutor(4) as ex:
    res=list(ex.map(job,files))
bad=[r for r in res if r[1]!=0]
print('files',len(res),'bad',len(bad),bad[:3])
print('src %.1f MB -> ktx2 %.1f MB'%(sum(r[3] for r in res)/1e6,sum(r[4] for r in res)/1e6))
