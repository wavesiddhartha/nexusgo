"""NexusGo 'hero chat' icon: a white chat bubble wearing a hero mask, with a yellow bolt, on One Year blue. Original."""
import io, glob, os, cairosvg
from PIL import Image, ImageDraw
BLUE, Y, W = '#1C00CA', '#FFC531', '#FFFFFF'
BUB = 'M44 30h22c9.9 0 18 8.1 18 18v4c0 9.9-8.1 18-18 18H48l-9 7.5c-1.3 1.1-3.2-.1-2.8-1.7l1.6-6.4C31.6 67.3 26 60.4 26 52v-4c0-9.9 8.1-18 18-18z'
MASK = 'M32 46c7-3 15-3 23 1 8-4 16-4 23-1l-2 8c-7 1-14 0-21-2-7 2-14 3-21 2z'
EYES = 'M40 49.5q4-3 8 0M62 49.5q4-3 8 0'
BOLT = 'M76 16h10l-4 9h7L74 43l4-13h-6z'
def fg(mask_col=BLUE, bub=W, eyes=W, bolt=Y):
    return (f'<path d="{BUB}" fill="{bub}"/><path d="{MASK}" fill="{mask_col}"/>'
            f'<path d="{EYES}" fill="none" stroke="{eyes}" stroke-width="2.8" stroke-linecap="round"/>'
            f'<path d="{BOLT}" fill="{bolt}" stroke="{BLUE}" stroke-width="2.4" stroke-linejoin="round"/>')
FG = f'<g transform="translate(54 54) scale(0.84) translate(-54 -54)">{fg()}</g>'
def png(body, px, bg=BLUE):
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="{px}" height="{px}">' + (f'<rect width="108" height="108" fill="{bg}"/>' if bg else '') + body + '</svg>'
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
    if n == 'ic_launcher_foreground.png': png(FG, w, bg=None).save(f)
    elif n == 'ic_launcher_round.png': mask(png(FG, w), 'circle').save(f)
    else: mask(png(FG, w), 'square').save(f)
for f in glob.glob(R+'/drawable*/splash.png'):
    W_, H = Image.open(f).size; s = int(min(W_, H) * 0.42)
    can = Image.new('RGBA', (W_, H), '#FFFFFF'); mark = mask(png(FG, s), 'square'); can.paste(mark, ((W_-s)//2, (H-s)//2), mark); can.convert('RGB').save(f)
for f, px in [(WEB+'/public/icon-192.png', 192), (WEB+'/public/icon-512.png', 512), (WEB+'/src/app/icon.png', Image.open(WEB+'/src/app/icon.png').size[0]), ('playstore-icon-512.png', 512)]:
    png(FG, px).convert('RGB').save(f)
mask(png(FG, 432), 'square').save('preview-square.png'); mask(png(FG, 432), 'circle').save('preview-circle.png')
# Android vectors
def vec(body, comment):
    return f'<?xml version="1.0" encoding="utf-8"?>\n<!-- {comment} -->\n<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="108dp" android:height="108dp"\n    android:viewportWidth="108" android:viewportHeight="108">\n{body}\n</vector>\n'
def vpaths(bub, mask_col, eyes, bolt, bolt_stroke=True):
    s = f'    <group android:pivotX="54" android:pivotY="54" android:scaleX="0.84" android:scaleY="0.84">\n'
    s += f'        <path android:pathData="{BUB}" android:fillColor="{bub}"/>\n        <path android:pathData="{MASK}" android:fillColor="{mask_col}"/>\n'
    s += f'        <path android:pathData="{EYES}" android:strokeColor="{eyes}" android:strokeWidth="2.8" android:strokeLineCap="round"/>\n'
    s += f'        <path android:pathData="{BOLT}" android:fillColor="{bolt}"' + (f' android:strokeColor="{BLUE}" android:strokeWidth="2.4" android:strokeLineJoin="round"' if bolt_stroke else '') + '/>\n    </group>'
    return s
open(R+'/drawable/ic_launcher_background.xml','w').write(vec(f'    <path android:pathData="M0,0h108v108h-108z" android:fillColor="{BLUE}"/>', 'NexusGo icon background: One Year blue.'))
open(R+'/drawable/ic_launcher_foreground.xml','w').write(vec(vpaths(W, BLUE, W, Y), 'NexusGo hero chat: a chat bubble wearing a hero mask, with a bolt. Original artwork.'))
open(R+'/drawable/ic_launcher_monochrome.xml','w').write(vec(vpaths('#FFFFFF', '#000000', '#FFFFFF', '#FFFFFF', False), 'Themed (monochrome) icon.'))
open(R+'/drawable/splash_mark.xml','w').write(vec(f'    <path android:pathData="M54,18a36,36 0 1,0 0.01,0z" android:fillColor="{BLUE}"/>\n' + vpaths(W, BLUE, W, Y).replace("0.84","0.6"), 'Splash mark: the hero chat icon on a blue disc.'))
print('icons done')
