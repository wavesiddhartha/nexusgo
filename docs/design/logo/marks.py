"""Four minimal NexusGo mark candidates on a 32 grid. Each mark is a list of shapes:
 ('stroke', d, width) | ('fill', d) | ('hole', d)   -- holes subtract from the fills."""
import math

def arc_d(cx, cy, r, a0, a1):
    p0 = (cx + r * math.cos(math.radians(a0)), cy + r * math.sin(math.radians(a0)))
    p1 = (cx + r * math.cos(math.radians(a1)), cy + r * math.sin(math.radians(a1)))
    large = 1 if abs(a1 - a0) > 180 else 0
    sweep = 1 if a1 > a0 else 0
    return f'M{p0[0]:.3f} {p0[1]:.3f}A{r} {r} 0 {large} {sweep} {p1[0]:.3f} {p1[1]:.3f}'

def circle_d(cx, cy, r):
    return f'M{cx - r} {cy}a{r} {r} 0 1 0 {2 * r} 0a{r} {r} 0 1 0 {-2 * r} 0z'

# A: one continuous round-ended stroke, a geometric N (bottom-left up, diagonal down, up to top-right)
A = [('stroke', 'M10 22.5V9.5L22 22.5V9.5', 3.6)]
# B: two equal circles overlapping, outlines: two phones in range, the lens between them
B = [('stroke', circle_d(12, 16, 6.2), 3.0), ('stroke', circle_d(20, 16, 6.2), 3.0)]
# C: a white dot with two round-capped arcs concentric around it, opening to the upper right: a nearby signal.
#    The dot sits lower-left of centre so the whole group is optically centred in the badge.
P = (11.8, 20.2)
C = [('fill', circle_d(P[0], P[1], 2.3))] + [('stroke', arc_d(P[0], P[1], r, -90, 0), 2.8) for r in (6.0, 10.0)]
# D: a round lowercase n with one dot: the letter and a nearby point
D = [('stroke', 'M10.6 23.4V14.6A5.4 5.4 0 0 1 21.4 14.6V23.4', 3.4), ('fill', circle_d(16, 5.0, 2.2))]

MARKS = {'A': A, 'B': B, 'C': C, 'D': D}
NAMES = {'A': 'One-stroke N', 'B': 'Two overlapping circles', 'C': 'Dot with two signal arcs', 'D': 'Lowercase n with a dot'}
