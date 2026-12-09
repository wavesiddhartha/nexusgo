import re, math
from PIL import Image, ImageDraw, ImageChops
SS = 8
TOK = re.compile(r'[MLVHAZ]|-?\d*\.?\d+(?:e-?\d+)?', re.I)

def subpaths(d):
    toks = TOK.findall(d); i = 0; cur = None; start = None; subs = []; sp = None
    # SVG allows implicit repeat of the previous command (e.g. 'a' twice after one 'a').
    prev = None
    def num():
        nonlocal i; v = float(toks[i]); i += 1; return v
    def add(p): sp.append(p)
    while i < len(toks):
        c = toks[i]; i += 1
        if not c.isalpha():
            i -= 1; c = prev
        prev = c
        rel = c.islower()
        c = c.upper()
        ox, oy = (cur if (rel and cur) else (0, 0))
        if c == 'M':
            x, y = num() + ox, num() + oy; cur = (x, y); start = cur; sp = [cur]; subs.append(sp)
        elif c == 'L':
            cur = (num() + ox, num() + oy); add(cur)
        elif c == 'V':
            cur = (cur[0], num() + oy); add(cur)
        elif c == 'H':
            cur = (num() + ox, cur[1]); add(cur)
        elif c == 'A':
            rx, ry, rot, large, sweep = num(), num(), num(), int(num()), int(num()); x, y = num() + ox, num() + oy
            pts = arc_pts(cur, (x, y), rx, large, sweep); sp.extend(pts[1:]); cur = (x, y)
        elif c == 'Z':
            if sp[0] != sp[-1]: add(sp[0])
    return subs

def arc_pts(p0, p1, r, large, sweep, n=48):
    (x0, y0), (x1, y1) = p0, p1
    dx, dy = (x1 - x0) / 2, (y1 - y0) / 2
    dist = math.hypot(dx, dy)
    r = max(r, dist)
    h = math.sqrt(max(0, r * r - dist * dist))
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    if large != sweep: h = -h
    cx, cy = mx + h * dy / dist, my - h * dx / dist
    a0 = math.atan2(y0 - cy, x0 - cx); a1 = math.atan2(y1 - cy, x1 - cx)
    if sweep == 1 and a1 < a0: a1 += 2 * math.pi
    if sweep == 0 and a1 > a0: a1 -= 2 * math.pi
    return [(cx + r * math.cos(a0 + (a1 - a0) * k / n), cy + r * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]

def stroke_mask(d, width, px, scale_grid=32):
    k = px * SS; s = k / scale_grid
    m = Image.new('L', (k, k), 0); dr = ImageDraw.Draw(m)
    for sp in subpaths(d):
        pts = [(x * s, y * s) for x, y in sp]
        if len(pts) > 1: dr.line(pts, fill=255, width=round(width * s), joint='curve')
        for p in (pts[0], pts[-1]):
            r = width * s / 2; dr.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=255)
    return m.resize((px, px), Image.LANCZOS)

def fill_mask(d, px, scale_grid=32):
    k = px * SS; s = k / scale_grid
    m = Image.new('L', (k, k), 0); dr = ImageDraw.Draw(m)
    for sp in subpaths(d):
        dr.polygon([(x * s, y * s) for x, y in sp], fill=255)
    return m.resize((px, px), Image.LANCZOS)

def glyph_mask(shapes, px):
    out = Image.new('L', (px, px), 0)
    holes = []
    for sh in shapes:
        if sh[0] == 'stroke': out = ImageChops.lighter(out, stroke_mask(sh[1], sh[2], px))
        elif sh[0] == 'fill': out = ImageChops.lighter(out, fill_mask(sh[1], px))
        elif sh[0] == 'hole': holes.append(stroke_mask(sh[1], sh[2], px) if len(sh) > 2 else fill_mask(sh[1], px))
    for h in holes: out = ImageChops.subtract(out, h)
    return out

def badge(shapes, px, round_=False, bg=(13, 13, 13), fg=(255, 255, 255), shape='circle'):
    k = px * SS
    m = Image.new('L', (k, k), 0); dd = ImageDraw.Draw(m)
    if shape == 'circle': dd.ellipse((0, 0, k - 1, k - 1), fill=255)
    else: dd.rounded_rectangle((0, 0, k - 1, k - 1), radius=int(k * 0.24), fill=255)
    m = m.resize((px, px), Image.LANCZOS)
    im = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    im.paste(Image.new('RGBA', (px, px), bg + (255,)), (0, 0), m)
    im.paste(Image.new('RGBA', (px, px), fg + (255,)), (0, 0), glyph_mask(shapes, px))
    return im
