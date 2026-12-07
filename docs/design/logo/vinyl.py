"""NexusGo pixel vinyl: an original 32x32 drawing (disc, one even groove ring, two short sheen arcs
upper-right and lower-left, red label with a lower-right shade, 2x2 spindle hole)."""
import math, json
from PIL import Image
N = 32
C = 15.5
INK, G1, G2, RED, SHADE, HOLE = '#0D0D0D', '#3A4650', '#5B6B78', '#D92D20', '#A61E14', '#FFFFFF'
grid = [[None]*N for _ in range(N)]
for y in range(N):
    for x in range(N):
        dx, dy = x - C, y - C
        r = math.hypot(dx, dy)
        a = (math.degrees(math.atan2(-dy, dx)) + 360) % 360  # 0 = right, 90 = up
        if r > 15.3: continue
        col = INK
        if 10.6 <= r < 11.5: col = G1                                  # one even groove all the way round
        if 12.6 <= r < 13.6 and (28 <= a <= 68 or 208 <= a <= 248): col = G2   # sheen, upper-right
        if 7.6 <= r < 8.6 and (35 <= a <= 60 or 215 <= a <= 240): col = G2
        if r < 5.2:
            col = RED
            if r >= 3.6 and 270 <= a <= 360 or (r >= 3.6 and a < 8): col = SHADE  # lower-right rim of the label
        if r < 1.0: col = HOLE
        grid[y][x] = col
# SVG with horizontal runs merged
rects = []
for y in range(N):
    x = 0
    while x < N:
        c = grid[y][x]
        if c is None: x += 1; continue
        x2 = x
        while x2 + 1 < N and grid[y][x2 + 1] == c: x2 += 1
        rects.append((x, y, x2 - x + 1, c)); x = x2 + 1
svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="512" height="512" shape-rendering="crispEdges">',
       '<title>NexusGo vinyl</title>']
svg += [f'<rect x="{x}" y="{y}" width="{w}" height="1" fill="{c}"/>' for x, y, w, c in rects]
svg.append('</svg>')
open('vinyl.svg', 'w').write('\n'.join(svg) + '\n')
def png(size, bg=None):
    img = Image.new('RGBA', (N, N), bg or (0, 0, 0, 0))
    for y in range(N):
        for x in range(N):
            if grid[y][x]: img.putpixel((x, y), Image.new('RGB', (1, 1), grid[y][x]).getpixel((0, 0)) + (255,))
    return img.resize((size, size), Image.NEAREST)
png(512).save('vinyl-512.png'); png(1024).save('vinyl-1024.png')
# React component data
open('rects.json', 'w').write(json.dumps(rects))
# App-icon preview: vinyl on off-white, inside the adaptive-icon safe zone (66 of 108)
def icon(mask):
    S = 432; img = Image.new('RGBA', (S, S), (250, 250, 247, 255))
    v = png(32 * 9)  # 288 px = 66% of 432
    img.alpha_composite(v, ((S - 288) // 2, (S - 288) // 2))
    m = Image.new('L', (S, S), 0)
    from PIL import ImageDraw
    d = ImageDraw.Draw(m)
    if mask == 'circle': d.ellipse((0, 0, S - 1, S - 1), fill=255)
    else: d.rounded_rectangle((0, 0, S - 1, S - 1), radius=96, fill=255)
    out = Image.new('RGBA', (S, S), (0, 0, 0, 0)); out.paste(img, (0, 0), m); return out
sheet = Image.new('RGBA', (432 * 2 + 64 + 200, 432 + 80), (255, 255, 255, 255))
sheet.alpha_composite(icon('square'), (16, 40)); sheet.alpha_composite(icon('circle'), (432 + 32, 40))
small = icon('square').resize((96, 96), Image.LANCZOS); sheet.alpha_composite(small, (432 * 2 + 64, 40))
small2 = icon('circle').resize((48, 48), Image.LANCZOS); sheet.alpha_composite(small2, (432 * 2 + 88, 180))
sheet.save('/workspace/nexus-test/refine/zara/features/icon-vinyl-preview.png')
print(len(rects), 'rects')
