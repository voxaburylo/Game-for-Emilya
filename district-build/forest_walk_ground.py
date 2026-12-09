"""Build the walk's ground atlas from the district height field and material art."""
import json
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[1] / "voxel-field"
valley = json.loads((root / "walk/valley.json").read_text())
cols, rows = valley["width"], valley["depth"]
width, height = (cols - 1) * 12, (rows - 1) * 12
heights = np.asarray(valley["heights"], dtype="float32").reshape(rows, cols) * .5 + .5
y = np.array(Image.fromarray(heights).resize((width, height), Image.Resampling.BILINEAR))
z, x = np.mgrid[:height, :width]
x = valley["x"] - .5 + (x + .5) / 12
z = valley["z"] - .5 + (z + .5) / 12

def tile(name):
    img = np.array(Image.open(root / "district/textures" / ("district_wild_" + name + ".png")).convert("RGB"))
    return img[(z * 37).astype(int) % img.shape[0], (x * 37).astype(int) % img.shape[1]]

def mix(base, texture, weight):
    t = np.clip(weight, 0, 1)[:, :, None]
    return base * (1 - t) + tile(texture) * t

cover = (np.sin(x*.11+z*.064)+np.cos(z*.087-x*.049)+.55)/1.4
ground = mix(tile("meadow"), "litter", np.clip(cover, 0, 1)*np.clip((y-8)/6, 0, 1))
ground = mix(ground, "stone", (y-24)/10)
ground = mix(ground, "shore", (8-y)/3)
center = np.interp(z, np.arange(rows) + valley["z"], valley["trail"])
distance = np.abs(x-center)
branch = np.abs(x-center+(z-57)*.67)*.83
distance = np.minimum(distance, np.where((z>57)&(z<107), branch, 100))
ground = mix(ground, "path", (2.6-distance)/1.9)
# Bake soft canopy shadows into the atlas; phones need no tree shadow-map pass.
shade = np.zeros((height,width), dtype="float32")
for tx,tz,species,turn in valley["plants"]:
    if not species.startswith("forest_"):
        continue
    cx,cz=tx+2.2,tz-1.5
    radius=2.7 if species in ("forest_oak","forest_birch") else 1.8
    left=max(0,int((cx-valley["x"]+.5-radius*2)*12))
    right=min(width,int((cx-valley["x"]+.5+radius*2)*12)+1)
    top=max(0,int((cz-valley["z"]+.5-radius*2)*12))
    bottom=min(height,int((cz-valley["z"]+.5+radius*2)*12)+1)
    patch=np.s_[top:bottom,left:right]
    dx,dz=(x[patch]-cx)/radius,(z[patch]-cz)/radius
    dapple=.83+.17*np.sin(4*x[patch]+tz)*np.sin(3*z[patch]+tx)
    shade[patch]=np.maximum(shade[patch],np.exp(-1.55*(dx*dx+dz*dz))*dapple)
ground *= 1-shade[:,:,None]*np.array([.30,.24,.16])
Image.fromarray(ground.astype("uint8")).save(root / "walk/ground.jpg", quality=83)

# The canvas map has no lighting pass or water plane of its own.
dz, dx = np.gradient(y, 1/12)
light = np.clip((.9-.39*dx+.29*dz)/np.sqrt(1+dx*dx+dz*dz), .38, 1.1)
map_ground = ground*(.56+.49*light[:,:,None])
shallows = np.clip((y-2.4)/2,0,1)[:,:,None]
river = np.array([47,119,129]) + shallows*np.array([47,52,30])
water_mask=np.clip((4.55-y)*4,0,1)[:,:,None]
map_ground = map_ground*(1-water_mask)+river*water_mask
Image.fromarray(np.clip(map_ground,0,255).astype("uint8")).save(root/'walk/map-ground.jpg',quality=84)
