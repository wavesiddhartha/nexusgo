"""NexusGo original hero art: chibi heroes, scenes and sticker reactions. All original shapes, no real characters."""
import json, math, sys
BLUE='#1C00CA'; Y='#FFC531'; R='#FF4D5E'; O='#FF8A2A'; P='#FFFFFF'; K='#1F1F24'; S='#FFD9B8'

def star(cx, cy, r1, r2, n=5, rot=-90):
    pts=[]
    for i in range(n*2):
        r=r1 if i%2==0 else r2; a=math.radians(rot+i*180/n)
        pts.append('%.1f %.1f'%(cx+r*math.cos(a), cy+r*math.sin(a)))
    return 'M'+'L'.join(pts)+'z'
def burst(cx, cy, r1, r2, n=12, rot=0): return star(cx, cy, r1, r2, n, rot)
def bolt(x, y, s=1):
    p=[(0,0),(10,0),(6,9),(13,9),(-1,26),(3,13),(-3,13)]
    return 'M'+'L'.join('%.1f %.1f'%(x+a*s, y+b*s) for a,b in p)+'z'

# ---------- chibi heroes (single ink, line + flat patches) ----------
def hero(x, y, s=1, pose='fist', flip=False, ink='{INK}'):
    """A chibi hero about 60x64 at scale 1. Mask over the eyes, spiky anime hair, cape, chest bolt."""
    t=f'translate({x} {y}) scale({-s if flip else s} {s})' + (' translate(-60 0)' if flip else '')
    LS=f'stroke="{ink}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"'
    L='fill="none" '+LS
    if pose=='fly':
        return f'<g transform="{t}"><g transform="rotate(72 30 34)">'+hero(0,0,1,'fist',False,ink)[len('<g transform="translate(0 0) scale(1 1)">'):-4]+'</g></g>'
    F=f'fill="{ink}"'
    cape={'fist':'M22 30C14 40 10 52 6 60c8-2 14-1 20 2l2-28z','hips':'M21 30c-6 10-9 22-10 32 6-3 12-3 18 0z','fly':'M26 30c-10-2-20 2-26 8 8 1 14 4 18 10z'}[pose]
    parts=[f'<path d="{cape}" {F} opacity=".55"/>']
    # head + hair
    parts.append(f'<path d="M18 17c0-8 6-13 12-13s12 5 12 13-5 13-12 13-12-5-12-13z" fill="{P}" {LS}/>')
    parts.append(f'<path d="M17 15c1-7 6-12 13-12 4 0 7 1 10 4l4-4-1 7c1 1 1 3 1 5l-5-4-3 4-3-5-4 4-2-5-4 4z" {F}/>')
    # mask with eye holes
    parts.append(f'<path d="M17 16c4-1 9-1 13 1 4-2 9-2 13-1l-1 6c-4 1-8 0-12-1-4 1-8 2-12 1z" {F}/>')
    parts.append(f'<path d="M22 19.5h3.5M34.5 19.5h3.5" stroke="{P}" stroke-width="2.4" stroke-linecap="round"/>')
    parts.append(f'<path d="M27 25c2 1.5 4 1.5 6 0" {L}/>')
    # body
    if pose=='fly':
        parts.append(f'<path d="M26 31l20 4c4 1 6 4 4 7l-22-3z" fill="{P}" {LS}/>')
        parts.append(f'<path d="M48 36l10-6M50 41l9 2M24 36l-8 6M27 39l-6 8" {L}/>')
    else:
        parts.append(f'<path d="M23 31h14l2 18H21z" fill="{P}" {LS}/>')
        parts.append(f'<path d="{bolt(28.5,34,0.42)}" {F}/>')
        parts.append(f'<path d="M25 49l-1 10M35 49l1 10" {L}/>')
        if pose=='fist':
            parts.append(f'<path d="M37 33l7-9 2-8M23 34l-6 6 1 6" {L}/><circle cx="46" cy="14" r="3.4" {F}/>')
        else:
            parts.append(f'<path d="M37 33l6 5-5 6M23 33l-6 5 5 6" {L}/>')
    return f'<g transform="{t}">'+''.join(parts)+'</g>'

def tile(w, h, body, opacity=0.09, ink=BLUE):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><g opacity="{opacity}">{body}</g></svg>'.replace('{INK}', ink)

I='{INK}'
def sparkle(x,y,s=6): return f'<path d="M{x} {y-s}v{2*s}M{x-s} {y}h{2*s}" stroke="{I}" stroke-width="2" stroke-linecap="round"/>'

# Hero City: skyline strip + flying heroes
sky=''.join(f'<rect x="{x}" y="{240-h}" width="{w}" height="{h}" rx="2" fill="{I}" opacity=".5"/>' for x,w,h in [(0,26,46),(28,18,70),(48,30,38),(80,22,86),(104,28,52),(134,16,64),(152,30,40),(184,22,78),(208,32,50)])
win=''.join(f'<rect x="{x}" y="{y}" width="3" height="4" fill="#fff"/>' for x in (86,92,190,196) for y in (166,176,186,196))
hero_city=tile(240,240, sky+win+hero(20,20,0.9,'fly')+hero(150,70,0.7,'fly',flip=True)+sparkle(120,30)+sparkle(210,24,4)+sparkle(70,110,4)+f'<path d="{star(200,130,6,2.6)}" fill="{I}"/>', 0.08)
# Chibi Squad: grid of poses
chibi=tile(240,240, hero(10,10,0.85,'fist')+hero(130,24,0.85,'hips')+hero(70,130,0.85,'fist',flip=True)+hero(170,150,0.7,'hips',flip=True)+sparkle(110,20,4)+sparkle(30,190)+sparkle(220,110,4)+f'<path d="{star(60,110,5,2.2)}" fill="{I}"/><path d="{star(210,20,5,2.2)}" fill="{I}"/>', 0.08)
# Night Patrol: moon, stars, rooftop hero
moon=f'<path d="M190 40a22 22 0 1 0 22 30 18 18 0 1 1-22-30z" fill="{I}"/>'
roof=f'<path d="M0 214h60v-24h20v24h50v26H0z" fill="{I}" opacity=".6"/><path d="M130 240v-40h40v-16h14v16h56v40z" fill="{I}" opacity=".45"/>'
stars=''.join(f'<path d="{star(x,y,r,r*0.42,4,0)}" fill="{I}"/>' for x,y,r in [(30,30,5),(100,60,3.5),(150,20,4),(60,120,3),(220,130,4.5),(120,150,3)])
night=tile(240,240, moon+roof+stars+hero(20,140,0.75,'hips')+hero(176,120,0.7,'fist',flip=True), 0.1)
# Power Burst: bolts, bursts, speed lines, rings
pb=(f'<path d="{burst(60,60,30,18,12)}" fill="none" stroke="{I}" stroke-width="2.4" stroke-linejoin="round"/>'
    f'<path d="{bolt(150,20,1.4)}" fill="{I}"/><path d="{bolt(40,150,1.1)}" fill="{I}"/>'
    f'<circle cx="180" cy="170" r="22" fill="none" stroke="{I}" stroke-width="2.4"/><circle cx="180" cy="170" r="12" fill="none" stroke="{I}" stroke-width="2.4" stroke-dasharray="4 5"/>'
    f'<path d="M100 120h40M108 130h30M96 140h22M190 80h36M200 90h24" stroke="{I}" stroke-width="2.4" stroke-linecap="round"/>'
    + sparkle(110,200)+sparkle(220,30,4)+hero(80,30,0.6,'fist'))
power=tile(240,240,pb,0.08)
# Sky Dash: clouds + flying heroes with trails
cloud=lambda x,y,s: f'<path transform="translate({x} {y}) scale({s})" d="M10 30c-6 0-10-4-10-9s4-9 9-9c2-7 8-12 15-12 8 0 14 6 15 13 5 0 9 4 9 9s-4 8-9 8z" fill="none" stroke="{I}" stroke-width="2.4" stroke-linejoin="round"/>'
dash=tile(240,240, cloud(10,20,1)+cloud(150,150,0.8)+cloud(170,30,0.6)+hero(60,90,0.8,'fly')+f'<path d="M20 112h34M10 122h40M26 132h24" stroke="{I}" stroke-width="2.4" stroke-linecap="round"/>'+hero(10,170,0.55,'fly')+sparkle(210,110)+sparkle(120,40,4), 0.08)

SCENES={'herocity':hero_city,'chibi':chibi,'night':night,'power':power,'skydash':dash}

# ---------- sticker reactions (64x64, white sticker edge + soft shadow) ----------
def sticker(inner):
    return inner
W='stroke="#fff" stroke-width="6" stroke-linejoin="round" paint-order="stroke"'
OL=f'stroke="{K}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"'
st={}
# heart-shield
st['❤️']=(f'<path d="M32 6l22 7v17c0 14-9 23-22 28C19 53 10 44 10 30V13z" fill="{BLUE}" {W}/>'
          f'<path d="M32 6l22 7v17c0 14-9 23-22 28C19 53 10 44 10 30V13z" fill="{BLUE}" {OL}/>'
          f'<path d="M32 45c-9-6-13-11-13-16 0-4 3-7 7-7 3 0 5 2 6 4 1-2 3-4 6-4 4 0 7 3 7 7 0 5-4 10-13 16z" fill="{R}" {OL}/>'
          f'<path d="M22 27c0-2 1-3 3-4" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none"/>')
# fist bump
st['👊']=(f'<path d="{burst(32,32,29,22,14)}" fill="{Y}" {W}/><path d="{burst(32,32,29,22,14)}" fill="{Y}" {OL}/>'
          f'<path d="M18 30c0-6 4-9 9-9h10c5 0 8 3 8 7v9c0 6-5 10-11 10h-6c-6 0-10-4-10-10z" fill="{S}" {OL}/>'
          f'<path d="M27 21v10M36 21v10M18 33h10" {OL} fill="none"/><path d="M45 31c3 0 5 2 5 5" {OL} fill="none"/>'
          f'<path d="M20 44l-4 6h30l-4-6" fill="{BLUE}" {OL}/>')
# laugh mask
st['😂']=(f'<circle cx="32" cy="33" r="25" fill="{Y}" {W}/><circle cx="32" cy="33" r="25" fill="{Y}" {OL}/>'
          f'<path d="M9 26c7-3 15-3 23 1 8-4 16-4 23-1l-2 8c-7 1-14 0-21-2-7 2-14 3-21 2z" fill="{BLUE}" {OL}/>'
          f'<path d="M17 29q4-3 8 0M39 29q4-3 8 0" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/>'
          f'<path d="M20 40c4 9 20 9 24 0z" fill="{K}" {OL}/><path d="M26 45c3 2 9 2 12 0" stroke="{R}" stroke-width="3" stroke-linecap="round" fill="none"/>'
          f'<path d="M10 36c-3 4-3 8 0 10 3-2 3-6 0-10zM54 36c-3 4-3 8 0 10 3-2 3-6 0-10z" fill="#7FC8FF" {OL}/>')
# lightning wow
st['⚡']=(f'<path d="M36 3L12 36h15l-5 25 26-36H33z" fill="{Y}" {W}/><path d="M36 3L12 36h15l-5 25 26-36H33z" fill="{Y}" {OL}/>'
          f'<circle cx="26" cy="27" r="2.4" fill="{K}"/><circle cx="35" cy="27" r="2.4" fill="{K}"/><ellipse cx="30.5" cy="35" rx="3" ry="3.6" fill="{K}"/>'
          f'<path d="M50 8l4-4M54 16h5M8 52l-4 4M6 44H2" stroke="{BLUE}" stroke-width="2.6" stroke-linecap="round"/>')
# sad chibi
st['😢']=(f'<circle cx="32" cy="34" r="24" fill="#fff" {W}/><path d="M8 32c0-14 10-24 24-24s24 10 24 24c0 14-10 24-24 24S8 46 8 32z" fill="#fff" {OL}/>'
          f'<path d="M9 28c1-12 10-21 23-21 7 0 13 3 17 8l7-6-2 11c1 3 2 6 2 9l-8-6-5 6-5-7-6 6-4-7-6 6z" fill="{BLUE}" {OL}/>'
          f'<path d="M18 36q4 3 8 0M38 36q4 3 8 0" {OL} fill="none"/><path d="M27 47q5-4 10 0" {OL} fill="none"/>'
          f'<path d="M44 40c-3 5-3 9 0 11 3-2 3-6 0-11z" fill="#7FC8FF" {OL}/>')
# fire cape
st['🔥']=(f'<path d="M32 4c6 10 18 16 18 32 0 12-8 22-18 22S14 48 14 36c0-8 4-13 8-17 0 6 2 9 5 10-1-10 2-18 5-25z" fill="{O}" {W}/>'
          f'<path d="M32 4c6 10 18 16 18 32 0 12-8 22-18 22S14 48 14 36c0-8 4-13 8-17 0 6 2 9 5 10-1-10 2-18 5-25z" fill="{O}" {OL}/>'
          f'<path d="M32 26c4 6 9 9 9 17 0 6-4 10-9 10s-9-4-9-10c0-4 2-6 4-8 0 3 1 4 2 5 0-5 1-10 3-14z" fill="{Y}" {OL}/>'
          f'<path d="M26 44l6-7 6 7-6 6z" fill="{BLUE}" {OL}/>')
LABELS={'❤️':'Heart shield','👊':'Fist bump','😂':'Laugh mask','⚡':'Lightning wow','😢':'Sad chibi','🔥':'Fire cape'}

if __name__=='__main__':
    import cairosvg
    if len(sys.argv)>1 and sys.argv[1]=='ts':
        out='/* Generated by refine/genz/art/heroart.py. Original NexusGo hero art: no real characters, logos or costumes. */\n'
        out+='export const HERO_SCENES: Record<string, string> = '+json.dumps({k:v for k,v in SCENES.items()}, indent=1)+';\n'
        figs={p: hero(0,0,1,p,False,BLUE).replace('translate(0 0) scale(1 1)','translate(0 0)') for p in ('fist','hips','fly')}
        out+='/** Standalone chibi heroes, 60×64 box, for onboarding and empty states. */\n'
        out+='export const HERO_FIGURES: Record<string, string> = '+json.dumps(figs, indent=1)+';\n'
        out+='/** Sticker reactions, 64×64 inner SVG. Keys are the emoji sent on the wire. */\n'
        out+='export const STICKERS: Record<string, string> = '+json.dumps(st, ensure_ascii=False, indent=1)+';\n'
        out+='export const STICKER_LABELS: Record<string, string> = '+json.dumps(LABELS, ensure_ascii=False)+';\n'
        open(sys.argv[2],'w').write(out); print('ts ok'); sys.exit()
    cells=''
    for i,(k,v) in enumerate(SCENES.items()):
        base='#EEF0FA' if k=='night' else '#ffffff'
        svg=v.replace('opacity="0.1"','opacity="0.5"').replace('opacity="0.08"','opacity="0.5"')
        import base64
        b=base64.b64encode(svg.encode()).decode()
        cells+=f'<rect x="{i*250}" y="0" width="240" height="240" fill="{base}"/><image x="{i*250}" y="0" width="240" height="240" href="data:image/svg+xml;base64,{b}"/>'
    for i,(k,v) in enumerate(st.items()):
        cells+=f'<g transform="translate({i*140+20} 270) scale(1.8)">{v}</g>'
    sheet=f'<svg xmlns="http://www.w3.org/2000/svg" width="1250" height="400"><rect width="1250" height="400" fill="#e9e9ee"/>{cells}</svg>'
    cairosvg.svg2png(bytestring=sheet.encode(), write_to='preview.png')
    print('ok')
