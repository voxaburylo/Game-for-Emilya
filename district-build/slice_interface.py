"""Slice the supplied UI sheets into lightweight web and Luanti assets."""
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

# Named cells make the approved artwork available to upcoming menus.
def item_sheet(name, xs, ys, names):
    sheet = Image.open(root / 'ui-sources' / (name + '.jpg'))
    items = []
    for top, bottom in zip(ys, ys[1:]):
        for left, right in zip(xs, xs[1:]):
            item = cut(sheet, (left, top, right, bottom))
            bounds = item.getchannel('A').point(lambda a: 255 if a > 75 else 0).getbbox()
            items.append(item.crop(bounds) if bounds else item)
    write_atlas(name, items, len(xs)-1, len(ys)-1, names)


rules = []
def write_atlas(name, items, cols, rows, names):
    assert len(items) == len(names)
    export(name, atlas(items,cols,rows))
    selectors = ['[data-art="' + name + '-' + key + '"]' for key in names]
    rules.append(',\n'.join(selectors) + ' { --sheet:url('+name+'.webp); --grid:'+str(cols*100)+'% '+str(rows*100)+'%; }')
    for i, selector in enumerate(selectors):
        rules.append(selector + ' { --col:%.5g%%; --row:%.5g%%; }' % ((i%cols)*100/(cols-1), (i//cols)*100/(rows-1)))


item_sheet('life', [18,207,386,553,728,896,1073,1250],[135,370,600],
           'art book guitar chess pet-food camera career letter phone gift bicycle heart tools town'.split())
item_sheet('kitchen',[32,233,439,643,848,1040,1253],[27,244,486,700],
           'board pan pot rolling-pin whisk meal knife apron flour oil eggs salmon soup salad coffee toaster bowl jug'.split())
for name, names in [
    ('fishing','rod tackle bait float net bucket dock stool lure hook bite hat silver-fish perch trout catfish pike goldfish crayfish turtle chest boot pearl bottle'),
    ('garden','watering-can spade rake seeds shears barrow soil planter sprinkler scarecrow seed-packet seedling carrot potatoes onions garlic radish beet tomatoes cucumber peppers eggplant corn pumpkin')
]:
    item_sheet(name, [24,236,437,644,845,1051,1256], [23,203,373,544,705], names.split())

extra = Image.open(root / 'ui-sources' / 'panels.jpg')
for name,box in {
    'inventory-panel':(29,30,245,400), 'catalog-panel':(261,29,634,263), 'message-panel':(650,41,897,227),
    'hero-medal':(911,32,1074,195), 'nameplate':(1084,42,1251,191), 'coral-ribbon':(649,237,898,314),
    'gold-ribbon':(909,229,1096,298), 'hanging-sign':(1108,198,1246,304),
    'inventory-grid':(29,410,218,602),'inventory-row':(231,411,690,481),
    'status-bars':(29,612,519,695)
}.items():
    export(name,cut(extra,box))
small = [cut(extra,(x-24,y-24,x+24,y+24)) for y in [522,571] for x in [674,740,808,952,1003,1053]]
small = [item.resize((88, 88), Image.Resampling.LANCZOS) for item in small]
write_atlas('utility',small,6,2,'refresh heart sound locked unlocked bag sound-off camera location trophy checklist mail'.split())
(web / 'items.css').write_text('/* Generated by district-build/slice_interface.py */\n'+'\n'.join(rules)+'\n')
