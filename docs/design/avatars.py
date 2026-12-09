"""NexusGo ink friends: original loose single-line animals with flat patches (80x80 grid).
Kinds: line (stroke, ink), patch (flat ink fill), paper (body fill under lines), dot (fat round dot)."""
import math, random, json, sys

def f(v): return ('%.1f' % v).rstrip('0').rstrip('.')

def cr(pts, closed=False):
    """Catmull-Rom through points -> cubic path."""
    P = pts[:] 
    if closed: P = [pts[-1]] + pts + pts[:2]
    else: P = [pts[0]] + pts + [pts[-1]]
    d = 'M%s %s' % (f(P[1][0]), f(P[1][1]))
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i-1], P[i], P[i+1], P[i+2]
        c1 = (p1[0] + (p2[0]-p0[0])/6, p1[1] + (p2[1]-p0[1])/6)
        c2 = (p2[0] - (p3[0]-p1[0])/6, p2[1] - (p3[1]-p1[1])/6)
        d += 'C%s %s %s %s %s %s' % tuple(f(x) for x in (*c1, *c2, *p2))
    return d + ('z' if closed else '')

def loop(cx, cy, rx, ry, start=-110, over=28, n=16, jit=0.6, seed=1, closed=False):
    r = random.Random(seed)
    pts = []
    sweep = 360 if closed else 360 + over
    steps = n if closed else int(n * sweep / 360) + 1
    for i in range(steps):
        a = math.radians(start + sweep * i / (n if closed else steps - 1))
        k = 1 + r.uniform(-jit, jit) / max(rx, ry)
        # a slightly wider second pass so the stroke overlap reads as one quick line
        drift = 1 + (0.035 if (not closed and i > steps * 0.9) else 0)
        pts.append((cx + rx * k * drift * math.cos(a), cy + ry * k * drift * math.sin(a)))
    return cr(pts, closed)

def blob(cx, cy, rx, ry, seed=3, jit=0.8, n=10): return loop(cx, cy, rx, ry, 0, 0, n, jit, seed, True)
def path(*pts, closed=False): return cr(list(pts), closed)

C = []
def add(name, ink, parts): C.append({'name': name, 'ink': ink, 'parts': [{'k': k, 'd': d} for k, d in parts]})

def eyes(y=44, x1=31, x2=49): return ('dot', 'M%s %sv.1M%s %sv.1' % (x1, y, x2, y))
def whisk(y=50):
    return ('line', 'M17 %sl-7-1.5M17 %sl-7 2M63 %sl7-1.5M63 %sl7 2' % (y-1, y+2.5, y-1, y+2.5))

# 1 Mochi: round cat, one ear patch
head = path((22,36),(20,26),(27,17),(33,25),(40,24),(47,25),(53,17),(60,26),(58,36),(62,46),(56,60),(40,64),(24,60),(18,47),(22,36), closed=False)
add('Mochi', 'blue', [
  ('paper', path((22,36),(20,26),(27,17),(33,25),(40,24),(47,25),(53,17),(60,26),(58,36),(62,46),(56,60),(40,64),(24,60),(18,47), closed=True)),
  ('patch', path((47,26),(53,17.5),(59.5,26),(60,35),(52,33),(46,29), closed=True)),
  ('line', head + 'M22.5 35.5c1 1.5-1 3-.5 4.5'),
  eyes(43), ('line', 'M36 50c1.5 1.8 3 1.8 4 0 1 1.8 2.5 1.8 4 0'), whisk(48),
  ('line', 'M30 63c-2 6-2 11-1 17M50 63c2 6 2 11 1 17'),
])
# 2 Kuro: black cat, solid head, paper eyes
add('Kuro', 'black', [
  ('patch', path((21,38),(19,25),(26,16),(33,24),(40,23),(47,24),(54,16),(61,25),(59,38),(62,49),(55,61),(40,64),(25,61),(18,49), closed=True)),
  ('paper', blob(31,42,4.2,4.6,seed=8)), ('paper', blob(49,42,4.2,4.6,seed=9)),
  ('dot', 'M32 43v.1M50 43v.1'),
  ('paper', 'M38 50.5h4l-2 2.2z'),
  ('line', 'M17 47l-8-1.5M17 51l-8 2M63 47l8-1.5M63 51l8 2'),
  ('line', 'M28 62c-3 6-3 12-2 18M52 62c3 6 3 12 2 18'),
])
# 3 Tora: tabby stripes
add('Tora', 'blue', [
  ('paper', blob(40,44,21,19,seed=11)),
  ('line', loop(40,44,21,19,start=-60,seed=12) + 'M24 31l-2-13 11 7M56 31l2-13-11 7'),
  ('patch', 'M36 27c1 4 1 6 0 8l2 0c1-2 1-5 0-8zM41 26c1 4 1 7 0 9l2 0c1-3 1-6 0-9z'),
  ('line', 'M45 28c.5 2 .5 4 0 6M20 46h5M55 46h5M21 50h4M55 50h4'),
  eyes(43,32,48), ('line', 'M37 51q3 3 6 0'),
  ('patch', blob(40,49,2.2,1.6,seed=5)),
])
# 4 Usagi: bunny
add('Usagi', 'black', [
  ('paper', blob(40,50,19,17,seed=21)),
  ('paper', path((30,36),(27,20),(28,6),(34,8),(36,22),(36,35), closed=True)),
  ('paper', path((44,35),(45,20),(50,7),(56,9),(53,22),(50,37), closed=True)),
  ('patch', path((46,34),(47,22),(51,10),(54,11),(51,23),(49,34), closed=True)),
  ('line', path((30,37),(27,21),(28,6.5),(34,8),(36,22),(36,34)) + path((44,34),(46,20),(50,7),(56,9),(53,23),(50,36))),
  ('line', loop(40,50,19,17,start=-130,seed=22)),
  eyes(48,33,47), ('line', 'M38 54l2 1.5 2-1.5M40 55.5v2'),
  ('patch', blob(28,54,3,1.8,seed=4)), ('patch', blob(52,54,3,1.8,seed=6)),
])
# 5 Kuma: bear
add('Kuma', 'blue', [
  ('patch', blob(22,26,7,7,seed=31)), ('patch', blob(58,26,7,7,seed=32)),
  ('paper', blob(40,45,22,20,seed=33)),
  ('line', loop(40,45,22,20,start=-90,seed=34)),
  ('line', loop(22,26,7,7,start=60,over=-90,seed=35) + loop(58,26,7,7,start=-60,over=-90,seed=36)),
  eyes(41,31,49), ('paper', blob(40,52,9,7,seed=37)), ('line', loop(40,52,9,7,start=200,over=20,seed=38)),
  ('patch', blob(40,49.5,3,2.2,seed=39)), ('line', 'M40 52v3M37 56c2 1 4 1 6 0'),
])
# 6 Pengin: penguin, solid back
add('Pengin', 'black', [
  ('patch', path((40,14),(57,24),(62,44),(60,66),(56,82),(24,82),(20,66),(18,44),(23,24), closed=True)),
  ('paper', path((40,30),(50,34),(54,46),(53,64),(48,82),(32,82),(27,64),(26,46),(30,34), closed=True)),
  ('paper', blob(34,38,5,5.5,seed=40)), ('paper', blob(46,38,5,5.5,seed=41)),
  ('dot', 'M35 39v.1M47 39v.1'),
  ('patch', path((36,45),(44,45),(40,50), closed=True)),
  ('line', 'M36 45h8l-4 5z'),
])
# 7 Fuku: owl
add('Fuku', 'blue', [
  ('paper', blob(40,48,21,22,seed=50)),
  ('line', path((22,28),(20,18),(30,25),(40,23),(50,25),(60,18),(58,28)) + loop(40,48,20,22,start=-30,over=-40,seed=51)),
  ('line', loop(31,40,7,7,seed=52) + loop(49,40,7,7,seed=53)),
  ('dot', 'M31.5 40.5v.1M49.5 40.5v.1'),
  ('patch', path((38,47),(42,47),(40,52), closed=True)),
  ('patch', path((20,52),(26,48),(28,60),(23,66), closed=True)), ('patch', path((60,52),(54,48),(52,60),(57,66), closed=True)),
  ('line', 'M34 58l2 2 2-2M42 58l2 2 2-2M38 64l2 2 2-2'),
])
# 8 Inu: dog, floppy ears
add('Inu', 'black', [
  ('paper', blob(40,46,19,19,seed=60)),
  ('line', loop(40,46,19,19,start=-80,seed=61)),
  ('patch', path((24,30),(14,36),(13,52),(19,56),(25,44), closed=True)),
  ('patch', path((56,30),(66,36),(67,52),(61,56),(55,44), closed=True)),
  ('patch', blob(48,41,5.5,6,seed=62)), ('paper', blob(48.5,41.5,1.6,1.6,seed=63)), ('dot', 'M32 42v.1'),
  ('patch', blob(40,50,3.4,2.4,seed=64)), ('line', 'M40 52.5v2.5M36 56c2.5 2 5.5 2 8 0'),
  ('patch', 'M38.5 56.5c0 3 3 3 3 0z'),
])
# 9 Kitsune: fox
add('Kitsune', 'blue', [
  ('paper', path((20,30),(23,14),(34,26),(46,26),(57,14),(60,30),(63,44),(52,58),(40,62),(28,58),(17,44), closed=True)),
  ('patch', path((21,27),(23,15),(31,24), closed=True)), ('patch', path((59,27),(57,15),(49,24), closed=True)),
  ('line', path((20,31),(23,14),(34,26),(46,26),(57,14),(60.5,31),(63,44),(52,58),(40,62.5),(28,58),(17,44),(20.5,32))),
  ('line', 'M17 44c6 1 11 4 15 8M63 44c-6 1-11 4-15 8'),
  ('line', 'M28 41q3-2.5 6 0M46 41q3-2.5 6 0'),
  ('patch', blob(40,57,3,2.2,seed=70)),
])
# 10 Kaeru: frog
add('Kaeru', 'black', [
  ('paper', blob(28,30,8,8,seed=80)), ('paper', blob(52,30,8,8,seed=81)), ('paper', blob(40,48,23,16,seed=82)),
  ('line', loop(28,30,8,8,start=150,over=-130,seed=83) + loop(52,30,8,8,start=-150,over=-130,seed=84)),
  ('line', loop(40,48,23,16,start=-40,over=-60,seed=85)),
  ('patch', blob(28,30,3.4,3.8,seed=86)), ('patch', blob(52,30,3.4,3.8,seed=87)),
  ('line', 'M27 50c7 7 19 7 26 0'),
  ('patch', blob(24,47,2.6,1.8,seed=88)), ('patch', blob(56,47,2.6,1.8,seed=89)),
])
# 11 Tako: octopus
add('Tako', 'blue', [
  ('paper', path((22,48),(21,30),(30,18),(40,16),(50,18),(59,30),(58,48), closed=True)),
  ('line', path((22.5,49),(21,30),(30,18),(40,16),(50,18),(59,30),(58,49))),
  ('line', 'M22 48c-2 8-8 10-10 18M30 49c0 9-4 14-3 22M40 50c1 9 0 15 2 22M50 49c1 9 5 13 4 21M58 48c3 7 8 10 10 17'),
  ('patch', blob(32,25,3,2.4,seed=90)), ('patch', blob(48,24,2.2,1.8,seed=91)), ('patch', blob(41,21,1.6,1.4,seed=92)),
  eyes(36,32,48), ('line', 'M37 42q3 3 6 0'),
])
# 12 Panda
add('Panda', 'black', [
  ('patch', blob(22,25,7,7,seed=100)), ('patch', blob(58,25,7,7,seed=101)),
  ('paper', blob(40,45,22,20,seed=102)),
  ('line', loop(40,45,22,20,start=-70,seed=103)),
  ('patch', path((26,40),(32,36),(37,42),(33,49),(26,48), closed=True)), ('patch', path((54,40),(48,36),(43,42),(47,49),(54,48), closed=True)),
  ('paper', blob(32.5,42,1.6,1.6,seed=104)), ('paper', blob(47.5,42,1.6,1.6,seed=105)),
  ('patch', blob(40,51,2.8,2,seed=106)), ('line', 'M40 53v2.5M37 56.5c2 1 4 1 6 0'),
])
# 13 Nezumi: mouse
add('Nezumi', 'blue', [
  ('paper', blob(21,28,11,11,seed=110)), ('paper', blob(59,28,11,11,seed=111)),
  ('patch', blob(22,29,6,6,seed=112)), ('patch', blob(58,29,6,6,seed=113)),
  ('line', loop(21,28,11,11,start=10,over=-100,seed=114) + loop(59,28,11,11,start=170,over=-100,seed=115)),
  ('paper', path((24,40),(40,32),(56,40),(54,54),(40,64),(26,54), closed=True)),
  ('line', path((24,41),(40,32),(56,40),(54.5,54),(40,64),(25.5,54),(24,40))),
  eyes(45,33,47), ('patch', blob(40,57,2.4,2,seed=116)),
  ('line', 'M36 56l-14-2M36 59l-13 3M44 56l14-2M44 59l13 3'),
])
# 14 Hiyoko: chick
add('Hiyoko', 'black', [
  ('paper', path((40,20),(56,28),(62,46),(58,62),(40,70),(22,62),(18,46),(24,28), closed=True)),
  ('line', path((41,20),(56,28),(62,46),(58,62),(40,70),(22,62),(18,46),(24,28),(39,20.5)) + 'M38 20c0-4 2-6 4-6M40 20c2-3 5-4 7-3'),
  eyes(40,32,48),
  ('patch', path((36,45),(44,45),(40,50), closed=True)),
  ('patch', path((19,48),(28,50),(30,60),(22,62), closed=True)),
  ('line', 'M48 54c4 1 7 3 9 6'),
])
# 15 Neru: sleeping curled cat
add('Neru', 'blue', [
  ('paper', path((14,58),(16,42),(28,32),(42,30),(56,34),(66,46),(66,60),(40,66), closed=True)),
  ('line', path((15,59),(16,42),(28,32),(42,30),(56,34),(66,46),(66,60),(40,66),(15,59)) + 'M28 33l-1-9 8 6M44 30l4-8 4 9'),
  ('line', 'M30 44q3 2 6 0M44 43q3 2 6 0M37 50q2 1.5 4 0'),
  ('patch', path((48,31),(52,23),(56,33),(62,40),(54,40), closed=True)),
  ('line', 'M66 58c-6 6-22 8-34 6'),
  ('line', 'M60 18h6l-6 6h6M66 8h4l-4 4h4'),
])
# 16 Shiro: peeking cat with paws
add('Shiro', 'black', [
  ('paper', path((20,40),(22,22),(31,30),(40,29),(49,30),(58,22),(60,40),(62,62),(18,62), closed=True)),
  ('line', path((19.5,62),(20,40),(22,22),(31,30),(40,29),(49,30),(58,22),(60,40),(60.5,62))),
  ('patch', path((24,26),(31,31),(38,30),(36,40),(26,42),(21,38), closed=True)),
  ('paper', blob(31,40,1.8,1.8,seed=120)), ('dot', 'M49 40v.1'),
  ('line', 'M36 47c1.5 1.8 3 1.8 4 0 1 1.8 2.5 1.8 4 0'),
  ('line', 'M10 63c20-1 40-1 60 0'),
  ('line', loop(29,64,6,4,start=180,over=-180,seed=121) + loop(51,64,6,4,start=180,over=-180,seed=122)),
  ('line', 'M27 61v3M31 61v3M49 61v3M53 61v3'),
])

ts = '/* Generated from refine/chars2/chars2.py. NexusGo ink friends: original loose single-line animals with flat patches. */\n'
ts += "export interface CharacterPart { d: string; k: 'line' | 'patch' | 'paper' | 'dot' }\n"
ts += "export interface Character { name: string; ink: 'blue' | 'black'; parts: CharacterPart[] }\n"
ts += 'export const CHARACTERS: Character[] = ' + json.dumps(C, indent=1) + ';\n'
open(sys.argv[1] if len(sys.argv) > 1 else 'characters.ts', 'w').write(ts)
json.dump(C, open('chars.json', 'w'))
print(len(C))
