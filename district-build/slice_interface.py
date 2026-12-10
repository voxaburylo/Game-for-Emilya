"""Slice the two supplied UI sheets into lightweight web and Luanti assets."""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

root = Path(__file__).resolve().parent
web = root.parent / 'voxel-field' / 'ui'
native = web.parent / 'district' / 'textures'
controls = Image.open(root / 'ui-sources' / 'controls.jpg')
catalog = Image.open(root / 'ui-sources' / 'catalog.jpg')
web.mkdir(exist_ok=True)


def cut(sheet, box):
    rgb = np.asarray(sheet.crop(box).convert('RGB'), dtype=float)
    # Keep cream and white areas enclosed by the artwork. Only remove the
    # connected exterior matte; retain the soft contact shadow as alpha.
    contour = (rgb.max(axis=2) - rgb.min(axis=2) > 14) | (rgb.max(axis=2) < 150)
    solid = ndimage.binary_fill_holes(ndimage.binary_closing(contour, iterations=1))
    alpha = np.where(solid, 1., np.clip((255 - rgb.min(axis=2)) / 205, 0, 1))
    alpha[alpha < .027] = 0
    colors = (rgb - 255 * (1 - alpha[:, :, None])) / np.maximum(.001, alpha[:, :, None])
    return Image.fromarray(np.uint8(np.dstack((np.clip(colors, 0, 255), alpha * 255))))


def export(name, image):
    image.save(web / (name + '.webp'), lossless=True, method=6)


def atlas(items, columns, rows):
    side = 96
    out = Image.new('RGBA', (columns * side, rows * side))
    for i, item in enumerate(items):
        im = item.copy()
        im.thumbnail((side-2, side-2), Image.Resampling.LANCZOS)
        out.alpha_composite(im, ((i % columns)*side+(side-im.width)//2,
                                 (i // columns)*side+(side-im.height)//2))
    return out


buttons = {}
for name, left in [('green', 46), ('gold', 260), ('red', 474), ('blue', 688)]:
    buttons[name] = cut(controls, (left, 358, left+198, 441))
    export('button-'+name, buttons[name])
panel = cut(controls, (831, 49, 1030, 170))
export('panel', panel)
# Take the teal ribbon directly from the title card without its cream backing.
ribbon = controls.crop((117, 31, 406, 88)).convert('RGBA')
arr = np.array(ribbon)
arr[:, :, 3] = np.clip((arr[:, :, 2].astype(float)-arr[:, :, 0]-5)*8, 0, 255)
export('title-ribbon', Image.fromarray(arr))
export('orange-panel', cut(controls, (505, 49, 805, 250)))
export('experience-track', cut(controls, (919, 282, 1235, 351)))
export('experience-fill', controls.crop((950, 384, 1038, 405)))
for name,box in [('title-card',(44,30,479,252)),('tabs',(44,274,887,342)),
                 ('segments',(831,180,1235,252)),('progress',(919,363,1235,434))]:
    export(name,cut(controls,box))

symbols = [cut(controls, (x-55, 455, x+56, 571)) for x in [100,280,460,640,820,1000,1180]]
symbols.append(Image.new('RGBA',(1,1)))
symbols += [cut(controls, (x-57, 581, x+57, 699)) for x in [100,255,410,563,718,872,1026,1180]]
export('symbols', atlas(symbols, 8, 2))
tiles = [cut(catalog, (x-91, y-92, x+91, y+93))
         for y in [152,361,570] for x in [135,337,539,741,943,1145]]
export('catalog', atlas(tiles, 6, 3))

# The native UI uses nine-slice PNGs and Luanti's texture modifier for icons.
for name, art in [('card',panel),('control',panel),('primary',buttons['blue']),('control_pressed',buttons['gold'])]:
    art.resize((80,48),Image.Resampling.LANCZOS).save(native / ('district_'+name+'.png'))
atlas(tiles,6,3).save(native/'district_catalog_ui.png',optimize=True)
