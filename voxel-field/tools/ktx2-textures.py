# Сжать обои/полы (decor/*.jpg) и затенение (decor/relief/*-ao.webp) в KTX2 рядом с оригиналом.
# Картинка переворачивается (сжатую нельзя перевернуть при загрузке), размер кратен 4.
# Нужен toktx из KTX-Software 4.4: KTX_SOFTWARE=/путь/к/KTX-Software python3 tools/ktx2-textures.py [decor/файл.jpg ...]
import sys,os,subprocess,glob
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
B=os.environ.get('KTX_SOFTWARE','/opt/KTX-Software')
env=dict(os.environ,LD_LIBRARY_PATH=B+'/lib')
W=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','walk')+'/'
files=[W+f for f in sys.argv[1:]] if len(sys.argv)>1 else sorted(glob.glob(W+'decor/*.jpg')+glob.glob(W+'decor/relief/*-ao.webp'))
def job(f):
    rel=f[len(W):];out=f.rsplit('.',1)[0]+'.ktx2';tmp='/tmp/'+rel.replace('/','_')+'.png'
    im=Image.open(f);im=im.convert('RGBA' if im.mode in('RGBA','LA','P') else 'RGB').transpose(Image.FLIP_TOP_BOTTOM);w,h=im.size
    if w%4 or h%4:im=im.resize((max(4,w//4*4),max(4,h//4*4)),Image.LANCZOS)
    im.save(tmp)
    name=os.path.basename(f)
    if rel.startswith('decor/relief/') and not name.endswith('-ao.webp'):
        args=['--encode','uastc','--uastc_quality','2','--uastc_rdo_l','4','--zcmp','18','--assign_oetf','linear']
    elif name.endswith('-ao.webp'):
        args=['--encode','etc1s','--qlevel','200','--clevel','2','--assign_oetf','linear']
    else:
        args=['--encode','etc1s','--qlevel','230','--clevel','2','--assign_oetf','srgb']
    r=subprocess.run([B+'/bin/toktx','--t2','--genmipmap']+args+[out,tmp],env=env,capture_output=True,text=True)
    os.remove(tmp)
    return rel,r.returncode,r.stderr[-200:],os.path.getsize(f),os.path.getsize(out) if os.path.exists(out) else 0
with ThreadPoolExecutor(4) as ex:
    res=list(ex.map(job,files))
bad=[r for r in res if r[1]!=0]
print('files',len(res),'bad',len(bad),bad[:3])
print('src %.1f MB -> ktx2 %.1f MB'%(sum(r[3] for r in res)/1e6,sum(r[4] for r in res)/1e6))
