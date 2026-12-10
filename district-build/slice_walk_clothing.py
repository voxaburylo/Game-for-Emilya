"""Prepare wardrobe thumbnails, rotation views and three projection charts."""
from pathlib import Path
from PIL import Image
import numpy as np
from scipy.ndimage import distance_transform_edt, binary_erosion
root=Path(__file__).resolve().parents[1]
out=root/'voxel-field/ui/wardrobe/clothes'
out.mkdir(exist_ok=True,parents=True)
for p in sorted((root/'district-build/ui-sources').glob('walk-*.jpg')):
 k=p.stem.removeprefix('walk-')
 im=Image.open(p).convert('RGB');a=np.array(im)
 mask=a.min(2)<216
 counts=mask.sum(0)>2
 intervals=np.flatnonzero(np.diff(np.r_[False,counts,False])).reshape(-1,2).tolist()
 # A slim side view can be under 30 pixels, so group by white gutters.
 runs=[]
 for l,r in intervals:
  if runs and l-runs[-1][1]<8:runs[-1][1]=r
  else:runs.append([l,r])
 runs=[v for v in runs if v[1]-v[0]>10]
 if len(runs)!=(5 if k in ('bag','spade') else 4):
  print('unexpected',k,runs);raise SystemExit(2)
 thumbs=Image.new('RGBA',(128*len(runs),144))
 cloth=Image.new('RGB',(768,512))
 for i,(l,r) in enumerate(runs):
  ys=np.flatnonzero(mask[:,l:r].any(1));t,b=ys[0],ys[-1]+1
  tile=im.crop((l,t,r,b));px=np.array(tile);interior=px.min(2)<236
  rgba=tile.convert('RGBA');rgba.putalpha(Image.fromarray(np.uint8(np.clip((250-px.min(2).astype(float))/14,0,1)*255)))
  rgba.thumbnail((124,140),Image.Resampling.LANCZOS);thumbs.alpha_composite(rgba,(i*128+(128-rgba.width)//2,(144-rgba.height)//2))
  if i in [0,2,3]:
   solid=binary_erosion(interior,iterations=4);nearest=distance_transform_edt(~solid,return_distances=False,return_indices=True)
   cloth.paste(Image.fromarray(px[tuple(nearest)]).resize((256,512),Image.Resampling.LANCZOS),([0,2,3].index(i)*256,0))
 thumbs.save(out/(k+'-views.webp'),quality=92)
 if k!='spade':cloth.save(out/(k+'.webp'),quality=90)
 print(k,runs)
