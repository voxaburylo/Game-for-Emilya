"""Картинки блюд для книги рецептов: из папки voxel-field: python3 tools/icon-studio/dishes.py [лист.png]

Собирает icons/dishes/*.webp из готовых рисунков игры (models/catch-*.webp, models/harvest-*.png):
каждая рыба — своя, зажаренная; запечённая лежит на тарелке, жареная — на сковороде, карась — в сметане.
У похожих супов рядом с миской стоит то, из чего суп сварен: ребёнок узнаёт блюдо, не читая.
"""
from pathlib import Path
import math
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

WALK = Path(__file__).resolve().parents[2] / 'walk'
OUT = WALK / 'icons' / 'dishes'
# Миски и тарелки без подписи-продукта: исходные снимки, чтобы повторный запуск не клеил продукт дважды.
BASE = Path(__file__).resolve().parent / 'dish-bowls'
N = 768

FISH = {  # блюдо: (рыба, посуда, наклон)
    'fishCooked': ('roach', 'plate', 12), 'perchCooked': ('perch', 'plate', -10), 'troutCooked': ('trout', 'plate', 14),
    'carpCooked': ('carp', 'plate', 10), 'salmonCooked': ('salmon', 'pan', -8), 'catfishCooked': ('catfish', 'pan', 12),
    'breamCooked': ('bream', 'pan', 8), 'zanderCooked': ('zander', 'pan', -12), 'roachCooked': ('roach', 'pan', -14),
    'crucianCooked': ('crucian', 'cream', 0), 'pikeCooked': ('pike', 'cutlets', 0),
}
BOWLS = {  # блюдо: что стоит рядом (файл, ширина, центр x, низ y)
    'compoteCooked': [('../../ui/toys/apple', 280, 190, 750), ('../icons/pics/pear', 230, 590, 755)],
    'pumpkinCooked': [('harvest-pumpkin', 380, 200, 760)],
    'stewCooked': [('harvest-cabbage', 270, 150, 700), ('harvest-carrot', 120, 380, 760), ('harvest-tomato', 250, 590, 740)],
    'fishSoupCooked': [('catch-perch', 540, 330, 760)],
    'omeletCooked': [('../icons/pics/egg', 210, 170, 750), ('harvest-tomato', 250, 590, 750)],
    'jamCooked': [('harvest-raspberry', 260, 180, 750)],
    'borschtCooked': [('harvest-beet', 230, 170, 760)],
}


def art(name):
    f = WALK / 'models' / name
    f = f.with_name(f.name + '.webp') if f.with_name(f.name + '.webp').exists() else f.with_name(f.name + '.png')
    im = Image.open(f).convert('RGBA')
    return im.crop(im.getbbox())


def fit(im, w):
    return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)


def put(out, im, cx, cy, shadow=True):
    x, y = round(cx - im.width / 2), round(cy - im.height / 2)
    if shadow:
        s = Image.new('RGBA', out.size)
        s.paste((40, 25, 15, 105), (x + 5, y + 12), im.getchannel('A'))
        out.alpha_composite(s.filter(ImageFilter.GaussianBlur(9)))
    layer = Image.new('RGBA', out.size)
    layer.paste(im, (x, y))
    out.alpha_composite(layer)


def garnish(box, keep):
    """Долька лимона и веточка петрушки с рисунка жареного окуня."""
    im = Image.open(WALK / 'models' / 'catch-perchCooked.webp').convert('RGBA').crop(box)
    mask = Image.new('L', im.size)
    mask.putdata([255 if a > 100 and keep(r, g, b) else 0 for r, g, b, a in zip(*[iter(im.tobytes())] * 4)])
    im.putalpha(mask.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(.6)))
    return im.crop(im.getbbox())


LEMON = garnish((131, 44, 161, 77), lambda r, g, b: g > 165 and r > 185)
PARSLEY = garnish((64, 25, 95, 49), lambda r, g, b: g > r * 1.12 and g > 60)


def cooked(kind):
    ready = WALK / 'models' / f'catch-{kind}Cooked.webp'
    if ready.exists():
        return art(f'catch-{kind}Cooked')
    raw = art(f'catch-{kind}')
    alpha = raw.getchannel('A')
    grey = ImageOps.autocontrast(raw.convert('L'), cutoff=2, mask=alpha.point(lambda v: 255 if v > 200 else 0))
    crust = ImageOps.colorize(grey, (72, 32, 12), (255, 214, 140), mid=(196, 110, 42))
    im = Image.blend(raw.convert('RGB'), crust, .8).convert('RGBA')
    # Надрезы от ножа — только по телу рыбы, не по фону.
    cuts = Image.new('RGBA', im.size)
    d = ImageDraw.Draw(cuts)
    w, h = im.size
    for i in range(4):
        x = w * (.36 + i * .09)
        d.line((x, h * .36, x + w * .035, h * .64), fill=(92, 42, 16, 220), width=4)
        d.line((x + 3, h * .37, x + w * .035 + 3, h * .64), fill=(255, 206, 140, 200), width=2)
    cuts.putalpha(ImageChops.multiply(cuts.getchannel('A'), alpha))
    im.alpha_composite(cuts)
    im.putalpha(alpha)
    im.alpha_composite(fit(PARSLEY, 24), (round(w * .3), round(h * .3)))
    im.alpha_composite(fit(LEMON, 26), (round(w * .56), round(h * .42)))
    return im


def plate(cream=False):
    out = Image.new('RGBA', (N, N))
    sh = Image.new('RGBA', (N, N))
    ImageDraw.Draw(sh).ellipse((50, 190, 718, 690), fill=(40, 40, 30, 90))
    out.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)))
    d = ImageDraw.Draw(out)
    d.ellipse((24, 140, 744, 660), fill=(35, 102, 106, 255))
    d.ellipse((34, 148, 734, 650), fill=(255, 250, 240, 255))
    inner = Image.new('RGBA', (N, N))
    di = ImageDraw.Draw(inner)
    di.ellipse((120, 210, 648, 588), fill=(222, 212, 194, 255))
    di.ellipse((124, 218, 644, 592), fill=(255, 252, 245, 255))
    out.alpha_composite(inner.filter(ImageFilter.GaussianBlur(5)))
    if cream:
        c = Image.new('RGBA', (N, N))
        dc = ImageDraw.Draw(c)
        for box in ((110, 230, 640, 580), (90, 300, 400, 560), (380, 260, 680, 540)):
            dc.ellipse(box, fill=(243, 226, 190, 255))
        out.alpha_composite(c.filter(ImageFilter.GaussianBlur(8)))
    return out


def pan():
    out = Image.new('RGBA', (N, N))
    sh = Image.new('RGBA', (N, N))
    ImageDraw.Draw(sh).ellipse((30, 210, 690, 700), fill=(30, 30, 25, 110))
    out.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)))
    d = ImageDraw.Draw(out)
    d.line((560, 250, 720, 90), fill=(48, 42, 40, 255), width=62)
    d.ellipse((689, 59, 751, 121), fill=(48, 42, 40, 255))
    d.line((566, 236, 716, 88), fill=(104, 92, 86, 255), width=12)
    d.ellipse((20, 160, 690, 670), fill=(38, 40, 44, 255))
    d.ellipse((32, 164, 678, 646), fill=(150, 154, 158, 255))
    d.ellipse((42, 172, 668, 640), fill=(60, 62, 67, 255))
    oil = Image.new('RGBA', (N, N))
    ImageDraw.Draw(oil).ellipse((90, 220, 620, 600), fill=(122, 88, 44, 255))
    out.alpha_composite(oil.filter(ImageFilter.GaussianBlur(26)))
    return out


def cutlets():
    out = plate()
    for cx, cy in ((235, 440), (400, 480), (560, 430)):
        c = Image.new('RGBA', (N, N))
        d = ImageDraw.Draw(c)
        d.ellipse((cx - 100, cy - 58, cx + 100, cy + 72), fill=(120, 62, 24, 255))
        d.ellipse((cx - 98, cy - 66, cx + 98, cy + 58), fill=(186, 106, 44, 255))
        hot = Image.new('RGBA', (N, N))
        ImageDraw.Draw(hot).ellipse((cx - 70, cy - 54, cx + 50, cy + 18), fill=(236, 170, 92, 190))
        c.alpha_composite(hot.filter(ImageFilter.GaussianBlur(16)))
        # Хрустящая корочка: тёмные крапинки.
        dd = ImageDraw.Draw(c)
        for i in range(26):
            a, r = i * 2.4, 14 * i ** .5
            x, y = cx + r * 1.15 * math.cos(a), cy - 4 + r * .68 * math.sin(a)
            dd.ellipse((x - 5, y - 3, x + 5, y + 3), fill=(118, 58, 22, 210))
        box = c.getbbox()
        put(out, c.crop(box), (box[0] + box[2]) / 2, (box[1] + box[3]) / 2)
    put(out, fit(cooked('pike'), 600), 384, 290)
    put(out, fit(PARSLEY, 90), 320, 400, False)
    return out


def save(im, name):
    im.resize((192, 192), Image.LANCZOS).save(OUT / f'{name}.webp', quality=90)


def main():
    names = []
    for name, (kind, dish, tilt) in FISH.items():
        if dish == 'cutlets':
            out = cutlets()
        else:
            out = pan() if dish == 'pan' else plate(dish == 'cream')
            fish = fit(cooked(kind), 600 if dish == 'pan' else 640).rotate(tilt, Image.BICUBIC, expand=True)
            put(out, fish, 355 if dish == 'pan' else 384, 400)
        save(out, name)
        names.append(name)
    for name, things in BOWLS.items():
        bowl = Image.open(BASE / f'{name}.webp').convert('RGBA')
        bowl = fit(bowl.crop(bowl.getbbox()), 700)
        out = Image.new('RGBA', (N, N))
        put(out, bowl, 400, 60 + bowl.height / 2, False)
        for file, w, cx, bottom in things:
            im = fit(art(file), w)
            put(out, im, cx, bottom - im.height / 2)
        save(out, name)
        names.append(name)
    if len(sys.argv) > 1:
        rest = sorted(p.stem for p in OUT.glob('*.webp') if p.stem not in names)
        sheet = Image.new('RGB', (7 * 200, -(-len(names + rest) // 7) * 200), 'white')
        for i, n in enumerate(names + rest):
            im = Image.open(OUT / f'{n}.webp').convert('RGBA')
            sheet.paste(im, (i % 7 * 200 + 4, i // 7 * 200 + 4), im)
        sheet.save(sys.argv[1])


if __name__ == '__main__':
    main()
