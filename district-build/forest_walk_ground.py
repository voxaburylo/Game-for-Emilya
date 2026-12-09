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
Image.fromarray(ground.astype("uint8")).save(root / "walk/ground.jpg", quality=83)
