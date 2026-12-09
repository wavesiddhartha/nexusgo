"""Builds every NexusGo icon from one mark (see marks.py; --mark A|B|C|D picks an option, default A).
Writes: the SVG sources in this folder, Android vectors (adaptive foreground/background/monochrome,
notification, splash), legacy launcher PNGs, splash PNGs, web icons and the in-app Logo component.
Run from the repo root with Pillow available: python3 docs/design/logo/make_icons.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import marks
from render import glyph_mask
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(HERE + '/../../..')
RES = ROOT + '/apps/web/android/app/src/main/res'
INK, WHITE = '#0D0D0D', '#FFFFFF'
PICK = sys.argv[sys.argv.index('--mark') + 1] if '--mark' in sys.argv else 'A'
MARK = marks.MARKS[PICK]

def svg_shapes(fg, cur=False):
    """SVG elements for the mark. cur: use currentColor (in-app bare mode)."""
    col = 'currentColor' if cur else fg
    out = []
    fills = [sh for sh in MARK if sh[0] in ('fill', 'hole')]
    for sh in MARK:
        if sh[0] == 'stroke':
            out.append(f'<path d="{sh[1]}" fill="none" stroke="{col}" stroke-width="{sh[2]}" stroke-linecap="round" stroke-linejoin="round"/>')
    if fills:
        d = ''.join(sh[1] for sh in fills)
        out.append(f'<path d="{d}" fill="{col}" fill-rule="evenodd"/>')
    return ''.join(out)

def svg_mark(badge=True, fg=WHITE, bg=INK, size=None):
    wh = f' width="{size}" height="{size}"' if size else ''
    disc = f'<circle cx="16" cy="16" r="16" fill="{bg}"/>' if badge else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"{wh}>{disc}{svg_shapes(fg)}</svg>\n'

def write(path, text): open(path, 'w').write(text)
write(HERE + '/nexusgo-mark.svg', svg_mark(True))
write(HERE + '/nexusgo-mark-glyph.svg', svg_mark(False, fg=INK))
write(HERE + '/nexusgo-lockup.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 176 32" width="176" height="32">'
      f'<g>{svg_mark(True)[svg_mark(True).index(">") + 1:svg_mark(True).rindex("</svg>")]}</g>'
      f'<text x="42" y="24" font-family="Inter, system-ui, sans-serif" font-weight="600" font-size="26" letter-spacing="-0.52" fill="{INK}">NexusGo</text></svg>\n')

# ── Android vectors ────────────────────────────────────────────────────────────────────────
def vec_paths(fg):
    out = []
    fills = [sh for sh in MARK if sh[0] in ('fill', 'hole')]
    for sh in MARK:
        if sh[0] == 'stroke':
            out.append(f'    <path android:pathData="{sh[1]}" android:strokeColor="{fg}" android:strokeWidth="{sh[2]}"\n'
                       f'        android:strokeLineCap="round" android:strokeLineJoin="round" android:fillColor="#00000000"/>\n')
    if fills:
        d = ''.join(sh[1] for sh in fills)
        out.append(f'    <path android:pathData="{d}" android:fillColor="{fg}" android:fillType="evenOdd"/>\n')
    return ''.join(out)
def vector(dp, viewport, body, comment):
    return ('<?xml version="1.0" encoding="utf-8"?>\n' f'<!-- {comment} -->\n'
            '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            f'    android:width="{dp}dp" android:height="{dp}dp" android:viewportWidth="{viewport}" android:viewportHeight="{viewport}">\n'
            + body + '</vector>\n')
def placed(fg, scale, viewport=108, badge=None):
    off = round(viewport / 2 - 16 * scale, 3)
    inner = vec_paths(fg)
    g = f'  <group android:translateX="{off}" android:translateY="{off}" android:scaleX="{scale}" android:scaleY="{scale}">\n'
    disc = f'    <path android:pathData="M0,16a16,16 0 1,0 32,0a16,16 0 1,0 -32,0z" android:fillColor="{badge}"/>\n' if badge else ''
    return g + disc + inner + '  </group>\n'
S = 2.4   # mark is ~19.6 x 21.6 of 32, so ~47 x 52 dp: inside the 66 dp adaptive safe zone
SRC = f'NexusGo mark (original), option {PICK}: {marks.NAMES[PICK]}. Source: docs/design/logo/make_icons.py'
w = lambda p, t: write(f'{RES}/{p}', t)
w('drawable/ic_launcher_foreground.xml', vector(108, 108, placed(WHITE, S), SRC))
w('drawable/ic_launcher_background.xml', vector(108, 108, f'    <path android:pathData="M0,0h108v108h-108z" android:fillColor="{INK}"/>\n', 'Adaptive background: solid ink'))
w('values/ic_launcher_background.xml', f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">{INK}</color>\n</resources>\n')
w('drawable/ic_launcher_monochrome.xml', vector(108, 108, placed('#FF000000', S), 'Themed icon: the mark as a silhouette'))
w('drawable/ic_stat_nexus.xml', vector(24, 32, vec_paths('#FFFFFFFF'), 'Notification icon: the mark'))
w('drawable/splash_mark.xml', vector(108, 108, placed(WHITE, 1.75, badge=INK), 'Splash mark: the badge on the white splash background'))

# ── Raster ─────────────────────────────────────────────────────────────────────────────────
def glyph(px):
    return glyph_mask(MARK, px)
def badge_img(px, bg=(13, 13, 13), fg=(255, 255, 255)):
    k = px * 8
    disc = Image.new('L', (k, k), 0); ImageDraw.Draw(disc).ellipse((0, 0, k - 1, k - 1), fill=255)
    disc = disc.resize((px, px), Image.LANCZOS)
    im = Image.new('RGBA', (px, px), (0, 0, 0, 0)); im.paste(Image.new('RGBA', (px, px), bg + (255,)), (0, 0), disc)
    im.paste(Image.new('RGBA', (px, px), fg + (255,)), (0, 0), glyph(px))
    return im
def mark_only(px, fg=(255, 255, 255)):
    im = Image.new('RGBA', (px, px), (0, 0, 0, 0)); im.paste(Image.new('RGBA', (px, px), fg + (255,)), (0, 0), glyph(px)); return im
def field(size, shape):
    """Legacy launcher icon: ink field, white mark."""
    k = 4; S2 = size * k
    img = Image.new('RGBA', (S2, S2), (13, 13, 13, 255))
    g = round(S2 * 0.64); img.alpha_composite(mark_only(g), ((S2 - g) // 2,) * 2)
    m = Image.new('L', (S2, S2), 0); d = ImageDraw.Draw(m)
    if shape == 'round': d.ellipse((0, 0, S2 - 1, S2 - 1), fill=255)
    else: d.rounded_rectangle((0, 0, S2 - 1, S2 - 1), radius=round(S2 * 0.22), fill=255)
    out = Image.new('RGBA', (S2, S2), (0, 0, 0, 0)); out.paste(img, (0, 0), m)
    return out.resize((size, size), Image.LANCZOS)
for dpi, s in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    field(s, 'square').save(f'{RES}/mipmap-{dpi}/ic_launcher.png'); field(s, 'round').save(f'{RES}/mipmap-{dpi}/ic_launcher_round.png')
    f = round(s * 2.25); fg = Image.new('RGBA', (f, f), (0, 0, 0, 0)); g = round(f * S * 32 / 108)
    fg.alpha_composite(mark_only(g), ((f - g) // 2,) * 2); fg.save(f'{RES}/mipmap-{dpi}/ic_launcher_foreground.png')
for root, dirs, files in os.walk(RES):
    if 'splash.png' in files:
        p = root + '/splash.png'; W, H = Image.open(p).size
        bg = Image.new('RGBA', (W, H), (255, 255, 255, 255)); v = badge_img(round(min(W, H) * 0.30)); bg.alpha_composite(v, ((W - v.width) // 2, (H - v.height) // 2)); bg.convert('RGB').save(p)
def web(px):   # full-bleed ink with the mark inside the maskable safe zone
    img = Image.new('RGBA', (px, px), (13, 13, 13, 255)); g = round(px * 0.60); img.alpha_composite(mark_only(g), ((px - g) // 2,) * 2); return img.convert('RGB')
web(512).save(ROOT + '/apps/web/public/icon-512.png'); web(192).save(ROOT + '/apps/web/public/icon-192.png'); web(512).save(ROOT + '/apps/web/src/app/icon.png')
fav = Image.new('RGBA', (96, 96), (0, 0, 0, 0)); fav.alpha_composite(badge_img(96), (0, 0))
fav.save(ROOT + '/apps/web/public/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])

# ── In-app component ──────────────────────────────────────────────────────────────────────
def tsx_shapes():
    lines = []
    fills = [sh for sh in MARK if sh[0] in ('fill', 'hole')]
    for sh in MARK:
        if sh[0] == 'stroke':
            lines.append(f'      <path d="{sh[1]}" fill="none" stroke={{bare ? \'currentColor\' : \'{WHITE}\'}} strokeWidth="{sh[2]}" strokeLinecap="round" strokeLinejoin="round" />')
    if fills:
        d = ''.join(sh[1] for sh in fills)
        lines.append(f'      <path d="{d}" fill={{bare ? \'currentColor\' : \'{WHITE}\'}} fillRule="evenodd" />')
    return '\n'.join(lines)
write(ROOT + '/apps/web/src/components/lan/Logo.tsx',
f'''/* Generated by docs/design/logo/make_icons.py: the NexusGo mark, option {PICK} ({marks.NAMES[PICK]}). Do not edit by hand. */
export function NexusLogo({{ size = 30, className, label, bare }}: {{ size?: number; className?: string; label?: string; bare?: boolean }}) {{
  return (
    <svg viewBox="0 0 32 32" width={{size}} height={{size}} className={{className}} role={{label ? \'img\' : undefined}} aria-label={{label}} aria-hidden={{label ? undefined : true}}>
      {{!bare && <circle cx="16" cy="16" r="16" fill="{INK}" />}}
{tsx_shapes()}
    </svg>
  );
}}
''')
# Every option as an SVG, so switching is one flag.
os.makedirs(HERE + '/options', exist_ok=True)
keep = MARK
for k, m in marks.MARKS.items():
    MARK = m
    write(f'{HERE}/options/{k.lower()}-{marks.NAMES[k].lower().replace(" ", "-").replace(",", "")}.svg', svg_mark(True))
MARK = keep
print('ok option', PICK)
