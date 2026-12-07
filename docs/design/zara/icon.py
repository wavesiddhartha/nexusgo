"""NexusGo editorial icon: an 'N' monogram in Bodoni Moda (SIL OFL), white on black. Our own mark; no third-party logo."""
import io, glob, os, cairosvg
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from PIL import Image, ImageDraw

FONT = '/workspace/nexus-test/refine/zara/fonts/bodonimoda_BodoniModa[opsz,wght].ttf'
def load(wght, opsz):
    f = instantiateVariableFont(TTFont(FONT), {'wght': wght, 'opsz': opsz})
    return f.getGlyphSet(), f.getBestCmap()
# Bodoni Moda to match the wordmark. Medium weight and a low optical size keep the hairlines visible at 48 px.
gs, cmap = load(560, 14)
STAT = load(800, 6)

def glyph_path(ch, box, cx=54, cy=54, src=None):
    global gs, cmap
    if src: gs, cmap = src
    """SVG path for one glyph, scaled so its height is `box` units and centred on (cx, cy) in a 108 grid (y down)."""
    g = gs[cmap[ord(ch)]]
    bp = BoundsPen(gs); g.draw(bp); x0, y0, x1, y1 = bp.bounds
    s = box / (y1 - y0)
    w = (x1 - x0) * s
    tx = cx - w / 2 - x0 * s; ty = cy + box / 2 + y0 * s
    pen = SVGPathPen(gs)
    g.draw(TransformPen(pen, (s, 0, 0, -s, tx, ty)))
    return pen.getCommands()

N_ICON = glyph_path('N', 44)    # inside the 66 dp adaptive safe circle with room to breathe
N_SPLASH = glyph_path('N', 46)
N_STAT = glyph_path('N', 84, src=STAT)
B, W = '#000000', '#FFFFFF'

def png(path, px, fg=W, bg=B):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="{px}" height="{px}">'
           + (f'<rect width="108" height="108" fill="{bg}"/>' if bg else '') + f'<path d="{path}" fill="{fg}"/></svg>')
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode(), output_width=px, output_height=px))).convert('RGBA')

def mask(img, shape):
    m = Image.new('L', img.size, 0); d = ImageDraw.Draw(m); w = img.size[0]
    if shape == 'circle': d.ellipse([0, 0, w-1, w-1], fill=255)
    else: d.rounded_rectangle([0, 0, w-1, w-1], radius=int(w*0.23), fill=255)
    out = Image.new('RGBA', img.size, (0,0,0,0)); out.paste(img, (0,0), m); return out

WEB = '/workspace/nexus-test/src/apps/web'
R = WEB + '/android/app/src/main/res'
for f in glob.glob(R+'/mipmap-*/ic_launcher*.png'):
    w = Image.open(f).size[0]; n = os.path.basename(f)
    if n == 'ic_launcher_foreground.png': png(N_ICON, w, bg=None).save(f)
    elif n == 'ic_launcher_round.png': mask(png(N_ICON, w), 'circle').save(f)
    else: mask(png(N_ICON, w), 'square').save(f)
for f in glob.glob(R+'/drawable*/splash.png'):
    W_, H = Image.open(f).size; s = int(min(W_, H) * 0.42)
    can = Image.new('RGBA', (W_, H), W); mark = png(N_SPLASH, s, fg=B, bg=None); can.paste(mark, ((W_-s)//2, (H-s)//2), mark); can.convert('RGB').save(f)
for f, px in [(WEB+'/public/icon-192.png', 192), (WEB+'/public/icon-512.png', 512), (WEB+'/src/app/icon.png', Image.open(WEB+'/src/app/icon.png').size[0]), ('playstore-icon-512.png', 512)]:
    png(N_ICON, px).convert('RGB').save(f)
mask(png(N_ICON, 432), 'square').save('preview-square.png'); mask(png(N_ICON, 432), 'circle').save('preview-circle.png')

def vec(body, comment, size='108dp'):
    return (f'<?xml version="1.0" encoding="utf-8"?>\n<!-- {comment} -->\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            f'    android:width="{size}" android:height="{size}"\n    android:viewportWidth="108" android:viewportHeight="108">\n{body}\n</vector>\n')
open(R+'/drawable/ic_launcher_background.xml','w').write(vec(f'    <path android:pathData="M0,0h108v108h-108z" android:fillColor="{B}"/>', 'NexusGo icon background: black.'))
open(R+'/drawable/ic_launcher_foreground.xml','w').write(vec(f'    <path android:pathData="{N_ICON}" android:fillColor="{W}"/>', 'NexusGo monogram: N in Bodoni Moda (SIL OFL), white. Original mark.'))
open(R+'/drawable/ic_launcher_monochrome.xml','w').write(vec(f'    <path android:pathData="{N_ICON}" android:fillColor="#FFFFFF"/>', 'Themed (monochrome) icon: the N monogram.'))
open(R+'/drawable/splash_mark.xml','w').write(vec(f'    <path android:pathData="{N_SPLASH}" android:fillColor="{B}"/>', 'Splash mark: black N monogram on white.'))
open(R+'/drawable/ic_stat_nexus.xml','w').write(vec(f'    <path android:pathData="{N_STAT}" android:fillColor="#FFFFFFFF"/>', 'Notification icon: the N monogram, white silhouette.', size='24dp'))
c = open(R+'/values/ic_launcher_background.xml').read()
import re
open(R+'/values/ic_launcher_background.xml','w').write(re.sub(r'#[0-9A-Fa-f]{6}', '#000000', c))
c = open(R+'/values/colors.xml').read()
c = c.replace('#161616', '#000000').replace('#D9F3E4', '#000000').replace('#F6F3EC', '#FFFFFF')
open(R+'/values/colors.xml','w').write(c)
print('icons done', len(N_ICON))
