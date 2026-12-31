"""Веточки с листьями и цветами для яблони, груши и малины (walk/garden/leaf-*.webp).

Листья и лепестки — фотографии из моделей Poly Haven (CC0): shrub_01, shrub_03, periwinkle_plant.
python3 -I leaves.py ПАПКА_С_ТЕКСТУРАМИ ../../walk/garden
В папке лежат shrub_01_diff_1k.jpg, shrub_03_diff_1k.jpg, periwinkle_plant_diff_1k.jpg.
"""
import math, random, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
photo = {n: Image.open(SRC / f'{n}_diff_1k.jpg').convert('RGB').resize((1024, 1024))
         for n in ('shrub_01', 'shrub_03', 'periwinkle_plant')}
# Основание листа и его кончик на фото, ширина куска относительно длины.
APPLE = [('shrub_01', (596, 361), (584, 15), .84), ('shrub_01', (837, 719), (879, 402), .84), ('shrub_01', (369, 780), (341, 415), .84)]
PEAR = [('periwinkle_plant', (366, 968), (609, 844), .47), ('periwinkle_plant', (657, 968), (874, 836), .47)]
RASP = [('shrub_03', (184, 619), (166, 318), .96), ('shrub_03', (639, 906), (604, 617), .96)]
FLOWERS = [('periwinkle_plant', (415, 369), 122), ('periwinkle_plant', (895, 705), 90)]


def leaf(spec, teeth, body, gain, sat=1.0, W=200, H=300):
    """Выпрямить лист: стебель внизу, кончик вверху, край — по форме нужного дерева."""
    name, (bx, by), (tx, ty), wide = spec
    dx, dy = tx - bx, ty - by
    half = wide * .5
    # пиксель (u, v) результата -> фото
    ux, uy = -dy * half * 2 / W, dx * half * 2 / W
    vx, vy = -dx / H, -dy / H
    im = photo[name].transform((W, H), Image.AFFINE,
        (ux, vx, tx - ux * W / 2, uy, vy, ty - uy * W / 2), Image.BICUBIC)
    a = np.asarray(im).astype(float) / 255
    grey = a.mean(2, keepdims=True)
    a = np.clip((grey + (a - grey) * sat) * np.array(gain), 0, 1)
    yy, xx = np.mgrid[0:H, 0:W]
    t = 1 - (yy + .5) / H                       # 0 у черешка, 1 на кончике
    w = np.sin(np.pi * t ** body) ** .72 * .47
    w = w * (1 + teeth * (((t * 17) % 1) - .5)) * np.clip(t * 14, 0, 1)
    mask = np.clip((w * W - np.abs(xx + .5 - W / 2)) + .5, 0, 1)
    # Лёгкий сгиб вдоль жилки: одна половина листа светлее.
    a *= (1 + .10 * np.sign(xx - W / 2) * np.minimum(1, np.abs(xx - W / 2) / 12))[..., None]
    return Image.fromarray(np.dstack([np.clip(a, 0, 1), mask]).__mul__(255).astype('uint8'), 'RGBA')


def flower(spec, pink, S=150):
    """Белый цветок яблони или груши: лепестки с фото, розовый край, жёлтые тычинки."""
    name, (cx, cy), r = spec
    im = photo[name].crop((cx - r, cy - r, cx + r, cy + r)).resize((S, S), Image.LANCZOS)
    a = np.asarray(im).astype(float) / 255
    petal = np.clip((a[..., 0] - .32) * 9, 0, 1)
    yy, xx = np.mgrid[0:S, 0:S]
    d = np.hypot(xx - S / 2, yy - S / 2) / (S / 2)
    light = np.clip(.62 + .55 * a[..., 0], 0, 1)
    k = np.clip((d - .25) / .75, 0, 1) * pink
    rgb = np.dstack([light, light * (1 - .30 * k), light * (1 - .17 * k)])
    rgb *= (1 - .16 * np.exp(-(d / .3) ** 2))[..., None]
    f = Image.fromarray((np.dstack([np.clip(rgb, 0, 1), petal]) * 255).astype('uint8'), 'RGBA')
    g = ImageDraw.Draw(f)
    rnd = random.Random(5)
    for i in range(16):
        q, l = i / 16 * 6.283 + rnd.random() * .3, S * (.09 + .10 * rnd.random())
        x, y = S / 2 + math.cos(q) * l, S / 2 + math.sin(q) * l
        g.line((S / 2, S / 2, x, y), fill=(226, 232, 190, 255), width=2)
        g.ellipse((x - 3, y - 3, x + 3, y + 3), fill=(214, 168, 60, 255) if pink > .3 else (150, 74, 84, 255))
    g.ellipse((S / 2 - 5, S / 2 - 5, S / 2 + 5, S / 2 + 5), fill=(176, 196, 96, 255))
    return f


def paste(canvas, im, x, y, angle, sx, sy, bright, root=True):
    """angle — куда смотрит кончик листа (0 — вверх, по часовой стрелке)."""
    w, h = max(6, int(im.width * sx)), max(6, int(im.height * sy))
    im = im.resize((w, h), Image.LANCZOS)
    pad = Image.new('RGBA', (2 * h + w, 2 * h + w))
    c = pad.width // 2
    pad.paste(im, (c - w // 2, c - h if root else c - h // 2))
    pad = pad.rotate(-math.degrees(angle), Image.BICUBIC)
    r, g, b, a = pad.split()
    rgb = Image.merge('RGB', (r, g, b)).point(lambda v: min(255, int(v * bright)))
    x, y = int(x - c), int(y - c)
    shade = Image.new('RGBA', canvas.size)
    dark = a.filter(ImageFilter.GaussianBlur(7)).point(lambda v: int(v * .42))
    shade.paste(Image.merge('RGBA', (Image.new('L', a.size, 14), Image.new('L', a.size, 24), Image.new('L', a.size, 8), dark)), (x + 4, y + 9))
    # Тень только на том, что уже нарисовано, а не вокруг веточки.
    keep = canvas.getchannel('A')
    canvas.alpha_composite(shade)
    canvas.putalpha(keep)
    top = Image.new('RGBA', canvas.size)
    top.paste(Image.merge('RGBA', (*rgb.split(), a)), (x, y))
    canvas.alpha_composite(top)


def sprig(leaves, blossoms, seed, stem, size, slim):
    rnd = random.Random(seed)
    S = 1024
    im = Image.new('RGBA', (S, S))
    g = ImageDraw.Draw(im)
    bend = lambda t: S / 2 + 46 * math.sin(t * 4 + seed) * t
    nodes = []
    pts = [(bend(t / 20), S - (S * .80) * t / 20) for t in range(21)]
    g.line(pts, fill=stem + (255,), width=13, joint='curve')
    for i in range(9):
        t = .13 + .098 * i
        side = 1 if i % 2 else -1
        x, y = bend(t), S - S * .80 * t
        l = S * (.33 - .26 * abs(t - .42)) * (.85 + .3 * rnd.random())
        a = side * (.98 - .35 * t + .2 * rnd.random())
        ex, ey = x + math.sin(a) * l, y - math.cos(a) * l
        g.line((x, y, ex, ey), fill=stem + (255,), width=8)
        nodes += [(ex, ey, a, 1.0), ((x + ex) / 2, (y + ey) / 2, a, .85)]
    nodes.append((pts[-1][0], pts[-1][1], 0, 1.0))
    rnd.shuffle(nodes)
    jobs = []
    for x, y, a, k in nodes:
        for j in range(5):
            jobs.append((x, y, a + (j - 2) * .74 + rnd.uniform(-.25, .25), k * rnd.uniform(.78, 1.08) * (.8 if blossoms else 1)))
    rnd.shuffle(jobs)
    for n, (x, y, a, k) in enumerate(jobs):
        depth = n / len(jobs)                    # нижний слой темнее, верхний на свету
        paste(im, rnd.choice(leaves), x, y, a, size * k * slim * rnd.uniform(.55, 1), size * k * rnd.uniform(.8, 1),
              .62 + .46 * depth + rnd.uniform(-.07, .07))
    if blossoms:
        for x, y, a, k in nodes:
            for j in range(rnd.choice((4, 5, 6))):
                q, l = rnd.random() * 6.283, rnd.uniform(16, 62)
                s = rnd.uniform(.62, .82)
                paste(im, rnd.choice(blossoms), x + math.cos(q) * l, y + math.sin(q) * l, rnd.random() * 6.283,
                      s * rnd.uniform(.72, 1), s, rnd.uniform(.88, 1.04), root=False)
    im = im.resize((512, 512), Image.LANCZOS)
    return bleed(im)


def bleed(im):
    """Цвет под прозрачным краем — соседний лист, а не чёрная кайма."""
    a = np.asarray(im).astype(float)
    solid = Image.fromarray(a[..., 3].astype('uint8'), 'L')
    pre = Image.fromarray((a[..., :3] * a[..., 3:] / 255).astype('uint8'), 'RGB')
    out, tot = np.asarray(pre).astype(float), a[..., 3:] / 255
    for r in (2, 5, 12, 30, 80):
        ww = np.asarray(solid.filter(ImageFilter.BoxBlur(r))).astype(float)[..., None] / 255
        cc = np.asarray(pre.filter(ImageFilter.BoxBlur(r))).astype(float)
        take = (1 - tot) * np.clip(ww * 12, 0, 1) * (ww > .03)
        out, tot = out + cc / np.maximum(ww, .03) * take, tot + take
    out = out / np.maximum(tot, 1e-3)
    return Image.fromarray(np.dstack([np.clip(out, 0, 255), a[..., 3]]).astype('uint8'), 'RGBA')


def save(im, name):
    im.save(OUT / name, quality=88, method=6, exact=True)
    print(name, (OUT / name).stat().st_size // 1024, 'KB')


apple = [leaf(s, .10, .86, g, .92) for s, g in zip(APPLE, [(1.14, 1.12, 1.0), (.94, 1.0, .96), (1.12, 1.15, 1.0)])]
pear = [leaf(s, .03, .90, g, .95, W=190) for s, g in zip(PEAR, [(1.5, 1.42, 1.9), (1.25, 1.22, 1.6)])]
save(sprig(apple, None, 3, (92, 74, 56), .70, .82), 'leaf-apple.webp')
save(sprig(pear, None, 8, (98, 84, 60), .68, .74), 'leaf-pear.webp')
save(sprig(apple, [flower(f, .55) for f in FLOWERS], 3, (92, 74, 56), .50, .82), 'leaf-apple-bloom.webp')
save(sprig(pear, [flower(f, .06) for f in FLOWERS], 8, (98, 84, 60), .48, .74), 'leaf-pear-bloom.webp')

# Малина: слева тройной лист, справа цветок и белое поле для ягод и стеблей.
rasp = [leaf(s, .16, .80, g, .85, W=230) for s, g in zip(RASP, [(.92, 1.10, .95), (.76, .92, .80)])]
sheet = Image.new('RGBA', (1024, 512))
one = Image.new('RGBA', (512, 512))
ImageDraw.Draw(one).line((256, 512, 256, 250), fill=(112, 128, 62, 255), width=9)
paste(one, rasp[1], 256, 330, -1.12, .86, .86, .86)
paste(one, rasp[0], 256, 330, 1.12, .86, .86, .94)
paste(one, rasp[0], 256, 300, .04, 1.0, .98, 1.04)
sheet.paste(one, (0, 0))
sheet.paste(flower(FLOWERS[1], .0, 236), (522, 10))
sheet = bleed(sheet.resize((512, 256), Image.LANCZOS))
ImageDraw.Draw(sheet).rectangle((400, 140, 511, 255), fill=(255, 255, 255, 255))
save(sheet, 'leaf-raspberry.webp')
