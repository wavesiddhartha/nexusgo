"""Builds every NexusGo vinyl icon from vinyl.svg: Android vectors (adaptive, monochrome, notification, splash),
legacy launcher PNGs, and the web icons. Run from the repo root: python3 docs/design/logo/make_icons.py"""
import re, os
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.abspath(__file__)) + '/../../..'
RES = ROOT + '/apps/web/android/app/src/main/res'
rects = [(int(x), int(y), int(w), c.upper()) for x, y, w, c in re.findall(r'<rect x="(\d+)" y="(\d+)" width="(\d+)" height="1" fill="(#[0-9A-Fa-f]{6})"', open(ROOT + '/docs/design/logo/vinyl.svg').read())]
N = 32
grid = [[None] * N for _ in range(N)]
for x, y, w, c in rects:
    for i in range(w): grid[y][x + i] = c
INK, G1, G2, RED, SHADE, HOLE = '#0D0D0D', '#3A4650', '#5B6B78', '#D92D20', '#A61E14', '#FFFFFF'
def cells(pred):
    return [(x, y) for y in range(N) for x in range(N) if grid[y][x] and pred(grid[y][x], x, y)]
def runs(cs):
    s = set(cs); out = []
    for y in range(N):
        x = 0
        while x < N:
            if (x, y) in s:
                x2 = x
                while (x2 + 1, y) in s: x2 += 1
                out.append(f'M{x},{y}h{x2 - x + 1}v1h-{x2 - x + 1}z'); x = x2 + 1
            else: x += 1
    return ''.join(out)
def layer(color, cs): return f'    <path android:pathData="{runs(cs)}" android:fillColor="{color}"/>\n'
def vector(w, layers, scale, off, viewport=108, comment=''):
    return (f'<?xml version="1.0" encoding="utf-8"?>\n<!-- {comment} -->\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            f'    android:width="{w}dp" android:height="{w}dp" android:viewportWidth="{viewport}" android:viewportHeight="{viewport}">\n'
            f'  <group android:translateX="{off}" android:translateY="{off}" android:scaleX="{scale}" android:scaleY="{scale}">\n' + layers + '  </group>\n</vector>\n')
# Painter's order (no seams): disc in ink, grooves, whole label in red, shade, hole.
full = (layer(INK, cells(lambda c, x, y: True)) + layer(G1, cells(lambda c, x, y: c == G1)) + layer(G2, cells(lambda c, x, y: c == G2))
        + layer(RED, cells(lambda c, x, y: c in (RED, SHADE, HOLE))) + layer(SHADE, cells(lambda c, x, y: c == SHADE)) + layer(HOLE, cells(lambda c, x, y: c == HOLE)))
mono_cells = cells(lambda c, x, y: c not in (G1, HOLE))
mono = '    <path android:pathData="' + runs(mono_cells) + '" android:fillColor="#FF000000"/>\n'
S = 2.1; OFF = round((108 - 32 * S) / 2, 2)
w = lambda p, t: open(f'{RES}/{p}', 'w').write(t)
w('drawable/ic_launcher_foreground.xml', vector(108, full, S, OFF, comment='NexusGo vinyl: pixel-art record on a 32 grid (original). Source: docs/design/logo/vinyl.svg'))
w('drawable/ic_launcher_background.xml', '<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="108dp" android:height="108dp"\n    android:viewportWidth="108" android:viewportHeight="108">\n    <path android:pathData="M0,0h108v108h-108z" android:fillColor="#FAFAF7"/>\n</vector>\n')
w('values/ic_launcher_background.xml', '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FAFAF7</color>\n</resources>\n')
w('drawable/ic_launcher_monochrome.xml', vector(108, mono, S, OFF, comment='Themed icon: vinyl silhouette with the groove ring and spindle cut out'))
w('drawable/ic_stat_nexus.xml', vector(24, mono, 1, 0, viewport=32, comment='Notification icon: monochrome vinyl silhouette'))
w('drawable/splash_mark.xml', vector(108, full, S, OFF, comment='Splash mark: the vinyl on the off-white splash background'))
# PNGs
def vinyl_img(px):
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    for y in range(N):
        for x in range(N):
            if grid[y][x]: im.putpixel((x, y), tuple(int(grid[y][x][i:i + 2], 16) for i in (1, 3, 5)) + (255,))
    return im.resize((px, px), Image.NEAREST)
BG = (250, 250, 247, 255)
def legacy(size, shape):
    k = 4; S2 = size * k
    img = Image.new('RGBA', (S2, S2), BG)
    v = vinyl_img(round(S2 * 0.70)); img.alpha_composite(v, ((S2 - v.width) // 2,) * 2)
    m = Image.new('L', (S2, S2), 0); d = ImageDraw.Draw(m)
    if shape == 'round': d.ellipse((0, 0, S2 - 1, S2 - 1), fill=255)
    else: d.rounded_rectangle((0, 0, S2 - 1, S2 - 1), radius=round(S2 * 0.22), fill=255)
    out = Image.new('RGBA', (S2, S2), (0, 0, 0, 0)); out.paste(img, (0, 0), m)
    return out.resize((size, size), Image.LANCZOS)
for d, s in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    legacy(s, 'square').save(f'{RES}/mipmap-{d}/ic_launcher.png'); legacy(s, 'round').save(f'{RES}/mipmap-{d}/ic_launcher_round.png')
    f = round(s * 2.25); fg = Image.new('RGBA', (f, f), (0, 0, 0, 0)); v = vinyl_img(round(f * 0.62)); fg.alpha_composite(v, ((f - v.width) // 2,) * 2)
    fg.save(f'{RES}/mipmap-{d}/ic_launcher_foreground.png')
# Legacy splash (480x320 and per-density): vinyl centred on white
for root, dirs, files in os.walk(RES):
    if 'splash.png' in files:
        p = root + '/splash.png'; im = Image.open(p); W, H = im.size
        bg = Image.new('RGBA', (W, H), (255, 255, 255, 255)); v = vinyl_img(round(min(W, H) * 0.30)); bg.alpha_composite(v, ((W - v.width) // 2, (H - v.height) // 2)); bg.convert('RGB').save(p)
# Web icons
def web(px, pad=0.14):
    img = Image.new('RGBA', (px, px), BG); v = vinyl_img(round(px * (1 - 2 * pad))); img.alpha_composite(v, ((px - v.width) // 2,) * 2); return img.convert('RGB')
web(512).save(ROOT + '/apps/web/public/icon-512.png'); web(192).save(ROOT + '/apps/web/public/icon-192.png'); web(512).save(ROOT + '/apps/web/src/app/icon.png')
web(48, 0.08).save(ROOT + '/apps/web/public/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
# Preview of what the home screen shows
sheet = Image.new('RGBA', (3 * 220, 240), (232, 232, 236, 255))
for i, shape in enumerate(['square', 'round']): sheet.alpha_composite(legacy(192, shape), (i * 220 + 14, 24))
print('ok', len(rects), 'rects; mono cells', len(mono_cells))
