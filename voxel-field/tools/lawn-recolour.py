from PIL import Image,ImageFilter
import numpy as np
W='/home/user/game-for-emilya/voxel-field/walk/models/'
lin=lambda a:np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
srgb=lambda a:np.where(a<=.0031308,a*12.92,1.055*np.maximum(a,1e-9)**(1/2.4)-.055)
def blur(a,s):
    f=np.fft.fft2(a);h,w=a.shape;y=np.fft.fftfreq(h)[:,None];x=np.fft.fftfreq(w)[None]
    return np.real(np.fft.ifft2(f*np.exp(-2*(np.pi*s)**2*(x*x+y*y))))
A=lin(np.asarray(Image.open('/tmp/tex/withered_grass_diff_2k.jpg').convert('RGB'))/255.);l=A@[.2126,.7152,.0722]
f=l/blur(l,60)                      # без больших пятен: они дают видимый повтор
f=f/f.mean();f=np.clip(1+(f-1)*1.15,.12,3.2);f/=f.mean();print('contrast',f.std())
chroma=A/l[...,None]                # чуть живого оттенка: сухие и зелёные стебли
tint=np.array([.62,1.18,.30]);tint/=tint@[.2126,.7152,.0722]
c=tint*(.75+.25*chroma/chroma.mean((0,1)));c/= (c@[.2126,.7152,.0722])[...,None]
out=srgb(np.clip(.0531*f[...,None]*c,0,1))
im=Image.fromarray((out*255+.5).astype('uint8'))
N=np.asarray(Image.open('/tmp/tex/withered_grass_nor_gl_2k.jpg').convert('RGB'))/255.
H=np.asarray(Image.open('/tmp/tex/withered_grass_disp_2k.jpg').convert('L'))/255.
H=H-blur(H,60);H=np.clip(.424+H*(.1034/H.std()),0,1)
R=np.dstack([.5+(N[...,0]-.5)*.6,.5+(N[...,1]-.5)*.6,H]);rel=Image.fromarray((R*255+.5).astype('uint8'))
im.save(W+'ground-lawn-2k.webp',quality=84,method=6);im.resize((1024,1024),Image.LANCZOS).save(W+'ground-lawn.webp',quality=86,method=6)
rel.resize((1024,1024),Image.LANCZOS).save(W+'ground-lawn-relief-1k.webp',quality=82,method=6);rel.resize((512,512),Image.LANCZOS).save(W+'ground-lawn-relief.webp',quality=86,method=6)
