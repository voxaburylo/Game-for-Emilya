# Убрать со снимков черепицы верхнюю полосу конька (свинцовая лента у сланца, мох у камыша):
# при повторе картинки она ложилась поперёк ската каждые 2,5–3 м. Полоса закрывается соседними
# рядами того же снимка (Poly Haven, CC0). Потом: python3 tools/ktx2-textures.py roof/<файлы>.
# Запускать один раз на исходных картинках Poly Haven.
import os,numpy as np
from PIL import Image
W=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','walk','roof')+'/'
def even(a):   # выровнять плавный перепад яркости сверху вниз, иначе шов виден как ступенька
    rows=a.mean(1);n=len(rows);x=np.minimum(np.arange(n),n-np.arange(n));k=np.exp(-.5*(x/28.)**2);k/=k.sum()
    soft=np.real(np.fft.ifft(np.fft.fft(rows,axis=0)*np.fft.fft(k)[:,None],axis=0))
    return a+(a.mean((0,1))-soft)[:,None,:]
def edit(name,fn):
    for k in ('diff','nor_gl','rough'):
        f=W+name+'_'+k+'.jpg';im=Image.open(f);mode=im.mode
        a=np.asarray(im.convert('RGB'),dtype=float)
        Image.fromarray(np.clip(even(fn(a))+.5,0,255).astype('uint8')).convert(mode).save(f,quality=90,progressive=True,optimize=True)
d=np.asarray(Image.open(W+'roof_slates_03_diff.jpg').convert('L'),dtype=float).mean(1)
low=lambda c,r=9:int(c-r+np.argmin(d[int(c-r):int(c+r)]))      # тёмная линия под рядом плиток
top=low(68);a=low(700,18);b=low(a+71,8)
print('сланец: ряды',a,b,'→ 0',top)
def slates(p):
    strip=Image.fromarray(np.clip(p[a+1:b+1],0,255).astype('uint8')).resize((p.shape[1],top+1),Image.LANCZOS)
    p=p.copy();p[:top+1]=np.asarray(strip,dtype=float);return p
def reed(p):
    p=p.copy();n=len(p);first,last,edge=-40,112,36;rows=np.arange(first,last)%n
    t=np.minimum(np.arange(last-first),np.arange(last-first)[::-1])/edge;t=np.clip(t,0,1);t=(t*t*(3-2*t))[:,None,None]
    p[rows]=p[rows]*(1-t)+p[430:430+last-first]*t;return p
edit('roof_slates_03',slates);edit('reed_roof_04',reed)
