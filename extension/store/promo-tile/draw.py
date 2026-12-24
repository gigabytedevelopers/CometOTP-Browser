"""Draws the Chrome Web Store's small promo tile, small-440x280.png, beside this file.

CometOTP's horizontal logo (extension/static/icons/logo.svg) in white over the brand indigo, and
the screenshots' headline below it, in the extension's own Inter. It is drawn four times larger
and scaled down, so its edges are smooth.

Needs Python 3 with Pillow:

    python3 -I extension/store/promo-tile/draw.py
"""
import pathlib
import re

from PIL import Image, ImageChops, ImageDraw, ImageFont

HERE = pathlib.Path(__file__).resolve().parent
STATIC = HERE.parents[1] / 'static'
LOGO = STATIC / 'icons' / 'logo.svg'
FONT = STATIC / 'fonts' / 'inter-regular.ttf'
OUT = HERE / 'small-440x280.png'

W, H, SCALE = 440, 280, 4
# The light theme's --primary and --on-primary (static/ui/ui.css), a lighter and a darker indigo
# for the wash behind, and its --container for the headline.
BRAND = (0x29, 0x33, 0x9B)
BRAND_LIGHT = (0x3A, 0x45, 0xB8)
BRAND_DARK = (0x1E, 0x25, 0x78)
ON_BRAND = (0xFF, 0xFF, 0xFF)
HEADLINE = (0xE8, 0xEA, 0xF7)


def outlines(d, steps=24):
    """A path's outlines, each a list of points; the logo's paths are all M, L, C and Z."""
    tokens = re.findall(r'[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?', d)
    found, i, command, current = [], 0, None, (0.0, 0.0)
    while i < len(tokens):
        if tokens[i].isalpha():
            command = tokens[i]
            i += 1
            if command == 'Z':
                continue
        if command in 'ML':
            current = (float(tokens[i]), float(tokens[i + 1]))
            if command == 'M':
                found.append([])
                command = 'L'
            found[-1].append(current)
            i += 2
        elif command == 'C':
            p0 = current
            p1, p2, p3 = ((float(tokens[i + j]), float(tokens[i + j + 1])) for j in (0, 2, 4))
            for s in range(1, steps + 1):
                t = s / steps
                u = 1 - t
                found[-1].append(tuple(
                    u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]
                    for k in range(2)
                ))
            current = p3
            i += 6
        else:
            raise ValueError(f'The logo uses {command}, which this does not draw')
    return found


def logo_mask(size, left, top, width):
    """Where the logo is, `width` wide from `left`, `top`: outlines within others are holes (evenodd)."""
    mask = Image.new('1', size)
    for path in re.findall(r'<path[^>]*>', LOGO.read_text(encoding='utf-8')):
        scale = re.search(r'scale\(([\d.]+)\)', path)
        k = width / 100 * (float(scale.group(1)) if scale else 1)
        for outline in outlines(re.search(r'\sd="([^"]+)"', path).group(1)):
            shape = Image.new('1', size)
            ImageDraw.Draw(shape).polygon([(left + x * k, top + y * k) for x, y in outline], fill=1)
            mask = ImageChops.logical_xor(mask, shape)
    return mask


def main():
    w, h = W * SCALE, H * SCALE
    # A diagonal wash from the lighter indigo at the top left to the darker at the bottom right.
    tile = Image.new('RGB', (w, h))
    pixels = tile.load()
    for y in range(h):
        for x in range(w):
            t = x / w * 0.55 + y / h * 0.45
            a, b, k = (BRAND_LIGHT, BRAND, t / 0.5) if t < 0.5 else (BRAND, BRAND_DARK, (t - 0.5) / 0.5)
            pixels[x, y] = tuple(round(a[c] + (b[c] - a[c]) * k) for c in range(3))
    draw = ImageDraw.Draw(tile)

    # The logo, 280 px wide, and the headline under it, centred together.
    logo_w, top = 280, 100
    tile.paste(ON_BRAND, mask=logo_mask(tile.size, (W - logo_w) / 2 * SCALE, top * SCALE, logo_w * SCALE))
    font = ImageFont.truetype(str(FONT), 18 * SCALE)
    text = 'Your two-factor codes, in your browser'
    box = draw.textbbox((0, 0), text, font=font)
    draw.text(((w - (box[2] - box[0])) / 2 - box[0], (top + 67) * SCALE - box[1]), text, font=font, fill=HEADLINE)

    tile.resize((W, H), Image.LANCZOS).save(OUT, optimize=True)
    print(f'{OUT.name}: {W} x {H}')


if __name__ == '__main__':
    main()
