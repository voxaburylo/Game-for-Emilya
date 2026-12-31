# Асфальт улиц: Poly Haven asphalt_02 (CC0) без толстой чёрной трещины, которая заметно
# повторялась каждые 7 метров. Сама трещина закрыта соседним куском той же фотографии и осталась
# тонкой светлой «заплаткой», зерно чуть мягче. Размер картинки прежний, видеопамять та же.
# python3 tools/street-asphalt.py, потом KTX_SOFTWARE=… python3 tools/ktx2-textures.py city/asphalt-street.webp city/relief/asphalt-street_nor.webp
import os
import numpy as np
from PIL import Image
W=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','walk','city')+'/'
photo=Image.open(W+'asphalt2.webp').convert('RGB');nor=Image.open(W+'relief/asphalt2_nor.webp').convert('RGB')
a=np.asarray(photo,float);n=np.asarray(nor.resize(photo.size,Image.LANCZOS),float)
def blur(x,r):
    # гауссово, с заворотом по краям: картинка остаётся бесшовной
    f=lambda k:np.exp(-2*(np.pi*r*np.fft.fftfreq(k))**2)
    return np.fft.ifft2(np.fft.fft2(x)*np.outer(f(x.shape[0]),f(x.shape[1]))).real
g=a.mean(2);dark=blur(g,2.5)-blur(g,40)
mask=np.clip(blur(np.clip((-dark-9)/10,0,1),4)*3,0,1)[...,None]
fill,fn=np.roll(a,(310,190),(0,1)),np.roll(n,(310,190),(0,1))
fm=np.roll(mask,(310,190),(0,1));alt=np.roll(a,(120,470),(0,1));an=np.roll(n,(120,470),(0,1))
fill=fill*(1-fm)+alt*fm;fn=fn*(1-fm)+an*fm
k=mask*.82
a=a*(1-k)+fill*k;n=n*(1-k)+fn*k
m=a.mean((0,1));a=m+(a-m)*.8                     # мягче зерно
low=np.stack([blur(a[...,i],60) for i in range(3)],2);a=a-(low-m)*.5
v=(n/127.5-1);v[...,:2]*=.8;v/=np.linalg.norm(v,axis=2,keepdims=True)
Image.fromarray(a.clip(0,255).astype(np.uint8)).save(W+'asphalt-street.webp',quality=88,method=6)
Image.fromarray(((v+1)*127.5).clip(0,255).astype(np.uint8)).resize(nor.size,Image.LANCZOS).save(W+'relief/asphalt-street_nor.webp',quality=90,method=6)
print(photo.size,nor.size,'mask',mask.mean(),'mean',m)
