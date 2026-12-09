"""Prepare the tree atlases for mip-mapped rendering.

The scans store black under every transparent texel. Smaller mip levels average
that black into the leaf edges and lose most of the coverage, so distant crowns
darken, thin out and shimmer as the camera moves. This pass spreads the leaf
colour under the cut-out and widens the cut-out by one texel inside each tile.
It is idempotent for colour and must be run once on a freshly exported atlas.
"""
from pathlib import Path
import sys

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / 'textures'
TILE = 96


def spread_colour(rgb, known):
    """Fill unknown texels from the nearest known neighbours, ring by ring."""
    rgb = rgb.astype(np.float32)
    known = known.copy()
    while not known.all():
        total = np.zeros_like(rgb)
        weight = np.zeros(known.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            shifted = np.roll(known, (dy, dx), (0, 1))
            total += np.roll(rgb, (dy, dx), (0, 1))*shifted[..., None]
            weight += shifted
        grow = ~known & (weight > 0)
        if not grow.any():
            break
        rgb[grow] = total[grow]/weight[grow][:, None]
        known |= grow
    return rgb.round().astype(np.uint8)


def widen(mask):
    out = mask.copy()
    out[1:] |= mask[:-1]; out[:-1] |= mask[1:]
    out[:, 1:] |= mask[:, :-1]; out[:, :-1] |= mask[:, 1:]
    return out


def process(path, widen_cutout):
    image = np.array(Image.open(path).convert('RGBA'))
    solid = image[..., 3] > 127
    for y in range(0, image.shape[0], TILE):
        for x in range(0, image.shape[1], TILE):
            tile = (slice(y, y+TILE), slice(x, x+TILE))
            mask = solid[tile]
            if mask.all() or not mask.any():
                continue
            image[tile][..., :3] = spread_colour(image[tile][..., :3], mask)
            if widen_cutout:
                mask = widen(mask)
            image[tile][..., 3] = np.where(mask, 255, 0)
    # A palette keeps the atlases small: 128 colours, each stored once opaque
    # and once fully transparent.
    colours = Image.fromarray(image[..., :3]).quantize(128, method=Image.Quantize.MEDIANCUT,
                                                       dither=Image.Dither.NONE)
    index = np.array(colours) + np.where(image[..., 3] > 127, 0, 128).astype(np.uint8)
    palette = colours.getpalette()[:384]
    result = Image.fromarray(index, 'P')
    result.putpalette(palette + palette)
    result.save(path, optimize=True, transparency=bytes([255]*128 + [0]*128))
    check = np.array(Image.open(path).convert('RGBA'))
    print(path.name, 'coverage %.3f -> %.3f' % (solid.mean(), (check[..., 3] > 127).mean()),
          'colour under cut-out', check[check[..., 3] < 128][:, :3].mean(0).round())


if __name__ == '__main__':
    for species in ('oak', 'birch', 'pine', 'spruce'):
        process(ROOT / ('district_forest_%s.png' % species), '--keep-cutout' not in sys.argv)
