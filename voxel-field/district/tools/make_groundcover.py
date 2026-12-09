"""Author the meadow turf that covers the ground between the larger plants.

The terrain is a library of sloped cells (wilderness_profiles.lua). A turf mesh
is written for every profile, so its blades stand on the slope instead of
floating over it. The turf node sits in the cell above the ground node and is
turned with it. The blade texture is painted here as well.
"""
import math
import random
import re
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SHAPES = ('a', 'b')
CARDS = 7


def profiles():
    return re.findall(r'"(\d{4})"', (ROOT / 'wilderness_profiles.lua').read_text())


def sample(a, b, c, d, u, v):
    """Height on the four-triangle fan used by the terrain (wilderness.lua)."""
    center = (a + b + c + d) * .25
    if v <= u and v <= 1 - u:
        return a * (1 - u - v) + b * (u - v) + center * 2 * v
    if u >= v and u >= 1 - v:
        return b * (u - v) + c * (u + v - 1) + center * 2 * (1 - u)
    if v >= u and v >= 1 - u:
        return c * (u + v - 1) + d * (v - u) + center * 2 * (1 - v)
    return d * (v - u) + a * (1 - u - v) + center * 2 * u


def clump(tag, shape):
    digits = [int(ch) for ch in tag]
    shift = 1 if max(digits) >= 2 else 0
    heights = [.5 + n / 2 - shift for n in digits]
    # Surface in the ground node's frame; this mesh hangs one node higher.
    ground = lambda x, z: sample(*heights, min(1, max(0, x + .5)), min(1, max(0, z + .5))) - 1
    rng = random.Random('turf-' + shape)
    vertices, uvs, faces = [], [], []
    for i in range(CARDS):
        # Jittered ring plus the centre: even cover that hides the cell grid.
        if i == 0:
            cx, cz = rng.uniform(-.08, .08), rng.uniform(-.08, .08)
        else:
            angle = math.tau * (i + rng.uniform(-.25, .25)) / (CARDS - 1)
            radius = rng.uniform(.26, .40)
            cx, cz = radius * math.cos(angle), radius * math.sin(angle)
        facing = rng.uniform(0, math.tau)
        width, height = rng.uniform(.56, .74), rng.uniform(.26, .40) * (1.25 if shape == 'b' else 1)
        # Every other card lies well back, so the tuft also reads as grass from
        # the high camera instead of as a row of thin edges.
        lean = rng.uniform(.06, .14) if i % 2 else height * rng.uniform(.9, 1.25)
        dx, dz = math.cos(facing) * width / 2, math.sin(facing) * width / 2
        nx, nz = -math.sin(facing) * lean, math.cos(facing) * lean
        half = rng.randrange(2) * .5
        u0, u1 = (half + .004, half + .496) if rng.random() < .5 else (half + .496, half + .004)
        ends = [(cx - dx, cz - dz), (cx + dx, cz + dz)]
        base = [ground(x, z) - .03 for x, z in ends]
        start = len(vertices)
        vertices += [(ends[0][0], base[0], ends[0][1]), (ends[1][0], base[1], ends[1][1]),
                     (ends[1][0] + nx, base[1] + height, ends[1][1] + nz),
                     (ends[0][0] + nx, base[0] + height, ends[0][1] + nz)]
        uvs += [(u0, .004), (u1, .004), (u1, .996), (u0, .996)]
        faces.append((start + 1, start + 2, start + 3, start + 4))
    lines = ['# Riverside original: meadow turf %s on terrain profile %s' % (shape, tag),
             '# Luanti OBJ importer mirrors X when converting into its coordinate system.']
    lines += ['v %.4f %.4f %.4f' % (-x, y, z) for x, y, z in vertices]
    lines += ['vt %.4f %.4f' % uv for uv in uvs]
    # Lit like the ground beneath, whichever way a card faces.
    lines += ['vn 0 1 0']
    lines += ['f ' + ' '.join('%d/%d/1' % (i, i) for i in face) for face in faces]
    return '\n'.join(lines) + '\n'


def texture():
    """Two 128 px studies of short meadow grass, dense at the root."""
    size, scale = 128, 4
    meadow = np.array(Image.open(ROOT / 'textures' / 'district_wild_meadow.png').convert('RGB'))
    root_colour = meadow.reshape(-1, 3).mean(0)
    sheet = Image.new('RGBA', (2 * size, size), (0, 0, 0, 0))
    for study in range(2):
        rng = random.Random('turf-texture-%d' % study)
        big = Image.new('RGBA', (size * scale, size * scale), (0, 0, 0, 0))
        draw = ImageDraw.Draw(big)
        blades = []
        for _ in range(120):
            x = rng.uniform(.06, .94)
            # Tall in the middle of the card, short towards its ends.
            crown = 1 - abs(x - .5) * 1.25
            blades.append((rng.uniform(.45, 1.0) * crown, x))
        for height, x in sorted(blades, reverse=True):
            bend = rng.uniform(-.09, .09)
            width = rng.uniform(.024, .040)
            warm = rng.uniform(-1, 1)
            tone = rng.uniform(.82, 1.12)
            steps = 7
            for s in range(steps):
                t0, t1 = s / steps, (s + 1) / steps
                # Root matches the meadow; tips are lighter and a little yellow.
                mix = (t0 + t1) / 2
                colour = root_colour * (.62 + .08 * tone) * (1 - mix) + \
                    np.array((122 + 12 * warm, 146 + 5 * warm, 84 - 6 * warm)) * tone * mix
                x0, x1 = x + bend * t0 * t0, x + bend * t1 * t1
                w0, w1 = width * (1 - t0 * .9), width * (1 - t1 * .9)
                y0, y1 = 1 - height * t0, 1 - height * t1
                px = lambda u, v: (u * size * scale, v * size * scale)
                draw.polygon([px(x0 - w0, y0), px(x0 + w0, y0), px(x1 + w1, y1), px(x1 - w1, y1)],
                             fill=tuple(int(max(0, min(255, c))) for c in colour) + (255,))
        # A solid skirt joins the blades to the ground.
        rgba = np.array(big.resize((size, size), Image.LANCZOS))
        sheet.paste(Image.fromarray(rgba), (study * size, 0))
    image = np.array(sheet)
    solid = image[..., 3] > 110
    # Leaf colour under the cut-out keeps the smaller mip levels green.
    from make_foliage_mips import spread_colour
    image[..., :3] = spread_colour(image[..., :3], solid)
    image[..., 3] = np.where(solid, 255, 0)
    Image.fromarray(image).save(ROOT / 'textures' / 'district_wild_turf.png', optimize=True)
    return solid.mean()


if __name__ == '__main__':
    for old in (ROOT / 'models').glob('district_wild_turf_*.obj'):
        old.unlink()
    tags = profiles()
    for tag in tags:
        for shape in SHAPES:
            (ROOT / 'models' / ('district_wild_turf_%s_%s.obj' % (shape, tag))).write_text(clump(tag, shape))
    print('%d turf meshes, texture coverage %.2f' % (len(tags) * len(SHAPES), texture()))
