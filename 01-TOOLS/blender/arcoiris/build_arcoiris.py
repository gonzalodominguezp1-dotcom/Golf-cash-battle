"""La Galaxia Arcoíris: modelo visual del hoyo 23 (índice 22). Solo dibujo: la física sigue en courses.js.

Uso (desde la raíz del repo):
    node 01-TOOLS/blender/arcoiris/export_layout.mjs
    python 01-TOOLS/blender/arcoiris/build_arcoiris.py      # python con `bpy`, `shapely` y `numpy`
Sale public/models/arcoiris-blender.glb y se guarda arcoiris.blend. Un punto del juego (x, z) es (x, -z) en Blender.
"""
import json
import math
import os
import random
import struct
import sys

import bpy
import numpy as np
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import triangulate, unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(HERE, '..', 'espacio'))
from build_espacio import pack_glb  # noqa: E402  (cuantiza posiciones y normales del glb)

L = json.load(open(os.path.join(HERE, 'layout.json')))
GLB = os.path.join(ROOT, 'public', 'models', 'arcoiris-blender.glb')
BLEND = os.path.join(HERE, 'arcoiris.blend')
BUDGET_TRIS, BUDGET_BYTES = 60000, 3 * 1048576
RNG = random.Random(22)


# ---------- color ----------
def lin(h, k=1.0):
    """#rrggbb (sRGB) a lineal, multiplicado por k."""
    def f(v):
        v /= 255
        return (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) * k
    return (f(h >> 16), f((h >> 8) & 255), f(h & 255))


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


RAINBOW = [0xff5a6e, 0xff9d3c, 0xffe25a, 0x5fe089, 0x49b8ff, 0x9a6bff]  # del borde al centro


# ---------- geometría acumulada por material ----------
class Mesh:
    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def tri(self, a, b, c, col):
        """Puntos en coordenadas del juego (x, y arriba, z)."""
        n = len(self.v)
        self.v += [(p[0], -p[2], p[1]) for p in (a, b, c)]
        self.f.append((n, n + 1, n + 2))
        self.c += [col] * 3 if not isinstance(col[0], (tuple, list)) else list(col)

    def quad(self, a, b, c, d, col):
        if isinstance(col[0], (tuple, list)):
            self.tri(a, b, c, (col[0], col[1], col[2]))
            self.tri(a, c, d, (col[0], col[2], col[3]))
        else:
            self.tri(a, b, c, col)
            self.tri(a, c, d, col)


MESHES = {}


def M(name):
    return MESHES.setdefault(name, Mesh())


# ---------- relieve: la misma cuenta que render/terrain.js ----------
def eased_rise(b, ln):
    e = min(0.6, ln / 4)
    part = lambda t: e * (t ** 3 - t ** 4 / 2)
    if b <= 0:
        return 0
    if b <= e:
        return part(b / e)
    if b <= ln - e:
        return e / 2 + (b - e)
    if b >= ln:
        return ln - e
    return ln - e - part((ln - b) / e)


POLY_LEVELS = [(Polygon(l['poly']), l['h']) for l in L['levels']]


def ground(x, z):
    local = None
    for s in L['slopes']:
        along_x = s['dir'][0] != 0
        ln = s['w'] if along_x else s['d']
        across = abs(z - s['z']) <= s['d'] / 2 + 0.16 if along_x else abs(x - s['x']) <= s['w'] / 2 + 0.16
        b = ln / 2 - ((x - s['x']) * s['dir'][0] + (z - s['z']) * s['dir'][1])
        if across and 0 <= b <= ln:
            local = s['base'] + s['accel'] / 9.8 * eased_rise(b, ln)
            break
    if local is None:
        local = 0
        p = Point(x, z)
        for poly, h in POLY_LEVELS:
            if poly.intersects(p):
                local = h
                break
    for m in L['mounds']:
        d = math.hypot(x - m['x'], z - m['z'])
        local += m['accel'] / 9.8 * eased_rise(m['base'] - d, m['base'] - m['top'])
    return local


# ---------- el plano ----------
K = 0.86
kp = lambda pts: [(x * K, z * K) for x, z in pts]
PATHS = {  # líneas centrales de los puentes y su media anchura (como se trazó el hoyo)
    'p12': ([(-10.5, 19.5), (-9, 13.5), (-3, 12), (1, 14.5), (4.5, 18.6)], 1.7),
    'p23': ([(11.5, 18.5), (15, 15.6), (14.8, 12.4), (12.2, 11), (11.6, 7.6)], 1.6),
    'violeta': ([(8, 2), (7, -6), (2, -9.5), (-1.5, -7), (-4, -3)], 1.6),
    'verde': ([(8, 3.5), (2, 1), (-4, -2.5)], 1.6),
    'rojo': ([(8.5, 6), (3, 6.8), (-2.5, 6.8), (-9, 5.6), (-13.5, 2.6), (-13.8, -2.5)], 1.4),
    'p56': ([(-5, -19.8), (-0.5, -21.8), (3.5, -23)], 1.7),
    'p45': ([(-13.5, -2.5), (-15, -7), (-14.5, -12), (-10.6, -16.4)], 1.7),
}
LANE_COLOR = {'violeta': 0x8a4fe0, 'verde': 0x23b877, 'rojo': 0xe0445e}


def ngon(cx, cz, r, n, a0=0.0):
    return Polygon([(cx + r * math.cos(a0 + i * 2 * math.pi / n), cz + r * math.sin(a0 + i * 2 * math.pi / n)) for i in range(n)])


ISLANDS = {
    'puerto': unary_union([box(-13.9, 18.4, -6, 24.2), box(-10.5, 15.4, -7.6, 19), box(-6.1, 20.2, 0.9, 22.8)]),
    'asteroides': unary_union([ngon(3.01, 19.78, 3.1, 12), ngon(6.88, 16.77, 3.96, 14), ngon(9.89, 20.21, 2.6, 10)]),
    'prisma': unary_union([Polygon(kp([(4, 8.5), (15, 8.5), (9.5, -0.5)])), box(*[v * K for v in (4, 8, 9.8, 12.6)])]),
    'anillo': ngon(-7.74, -2.58, 5.5, 18),
    'pozo': Polygon([(-13.76, -16.34), (-7.74, -22.36), (-1.72, -16.34), (-7.74, -11.18)]),
    'supernova': ngon(6.88, -19.78, 5.68, 10, 0.31),
}
ISLAND_BASE = {'puerto': 0x2f4f9e, 'asteroides': 0x574a86, 'prisma': 0x5a2f8c, 'anillo': 0x17637f, 'pozo': 0x6d2760, 'supernova': 0x8a5618}

CUP = Point(*L['cup'])
floor = Polygon(L['outline'])
for h in L['holes']:
    floor = floor.difference(Polygon(h))
for p in L['pits']:
    if not p.get('hidden'):
        floor = floor.difference(Polygon(p['poly']))
floor = floor.difference(CUP.buffer(L['cupR'] + 0.02, quad_segs=6))


def polys(g):
    if g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    return [q for p in getattr(g, 'geoms', []) for q in polys(p)]


def split_levels(g):
    """Parte un trozo de suelo por los bordes de niveles y cuestas, para que los escalones queden limpios."""
    cuts = [Polygon(l['poly']).exterior for l in L['levels']]
    cuts += [box(s['x'] - s['w'] / 2, s['z'] - s['d'] / 2, s['x'] + s['w'] / 2, s['z'] + s['d'] / 2).exterior for s in L['slopes']]
    out = polys(g)
    for c in cuts:
        strip = c.buffer(0.0003, cap_style='square', join_style='mitre')
        nxt = []
        for p in out:
            nxt += polys(p.difference(strip)) if p.intersects(strip) else [p]
        out = nxt
    return out


EDGES = {}  # arista en planta -> [(altura a, altura b)] de cada triángulo que la usa


def key(p):
    return (round(p[0] * 50), round(p[1] * 50))


def floor_piece(g, color, mesh='floor', lift=0.0, cell=0.75, edges=True, jitter=0.0):
    """Triangula un trozo de suelo (rejilla de `cell` m) y lo pone a la altura del relieve."""
    for p in split_levels(g):
        if p.area < 0.004:
            continue
        x0, z0, x1, z1 = p.bounds
        for i in range(int(math.floor(x0 / cell)), int(math.floor(x1 / cell)) + 1):
            for j in range(int(math.floor(z0 / cell)), int(math.floor(z1 / cell)) + 1):
                piece = p.intersection(box(i * cell, j * cell, (i + 1) * cell, (j + 1) * cell))
                for q in polys(piece):
                    if q.area < 0.002:
                        continue
                    shade = 1 + jitter * (RNG.random() - 0.5) + (0.05 if (i + j) % 2 else -0.02)
                    col = tuple(v * shade for v in color)
                    for t in triangulate(q):
                        if not q.buffer(1e-6).covers(t.representative_point()):
                            continue
                        pts = list(t.exterior.coords)[:3]
                        cx, cz = t.centroid.x, t.centroid.y
                        hs = [ground(x + (cx - x) * 0.02, z + (cz - z) * 0.02) for x, z in pts]
                        v = [(x, h + lift, z) for (x, z), h in zip(pts, hs)]
                        # normal hacia arriba
                        if (v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) < 0:
                            v[1], v[2] = v[2], v[1]
                        M(mesh).tri(v[0], v[1], v[2], col)
                        if edges:
                            for a, b in ((0, 1), (1, 2), (2, 0)):
                                ka, kb = key((v[a][0], v[a][2])), key((v[b][0], v[b][2]))
                                if ka == kb:
                                    continue
                                pa, pb = (v[a], v[b]) if ka < kb else (v[b], v[a])
                                EDGES.setdefault((min(ka, kb), max(ka, kb)), []).append((pa, pb))


def build_floor():
    rest = floor
    for name, shape in ISLANDS.items():
        part = rest.intersection(shape)
        rest = rest.difference(shape)
        floor_piece(part, lin(ISLAND_BASE[name]), jitter=0.22 if name in ('asteroides', 'prisma') else 0.07)
    # los rayos de colores del prisma y los puentes de arcoíris (bandas concéntricas: el arcoíris es el camino)
    for name, (pts, hw) in PATHS.items():
        line = LineString(kp(pts))
        half = hw * K
        inner = None
        bands = 1 if name in LANE_COLOR else len(RAINBOW)
        outer_all = line.buffer(half + 0.35, quad_segs=4)
        for k in range(bands):
            ring = line.buffer(half * (k + 1) / bands + (0.35 if k == bands - 1 else 0), quad_segs=4)
            if bands == 1:
                part = rest.intersection(ring)
                floor_piece(part, lin(LANE_COLOR[name]), jitter=0.05)
                break
            # k = 0 es el centro: violeta
            part = rest.intersection(ring if inner is None else ring.difference(inner))
            floor_piece(part, lin(RAINBOW[bands - 1 - k], 0.85), cell=1.1)
            inner = ring
        rest = rest.difference(outer_all)
    floor_piece(rest, lin(0x40307a))


def skirts():
    """Costados: canto de las plataformas (con filo de luz) y contrahuellas de los escalones."""
    for tris in EDGES.values():
        if len(tris) == 1:
            a, b = tris[0]
            dx, dz = b[0] - a[0], b[2] - a[2]
            n = math.hypot(dx, dz) or 1
            nx, nz = -dz / n, dx / n
            if floor.contains(Point((a[0] + b[0]) / 2 + nx * 0.03, (a[2] + b[2]) / 2 + nz * 0.03)):
                nx, nz = -nx, -nz
                a, b = b, a
            # fuera del suelo: filo de luz y costado oscuro
            low = lambda p, d: (p[0], p[1] - d, p[2])
            M('glow').quad(a, b, low(b, 0.07), low(a, 0.07), lin(0x9fd8ff, 0.9))
            M('solid').quad(low(a, 0.07), low(b, 0.07), low(b, 0.55), low(a, 0.55), (lin(0x5a48b0), lin(0x5a48b0), lin(0x2c2070), lin(0x2c2070)))
        elif len(tris) == 2:
            (a, b), (c, d) = tris
            if abs(a[1] - c[1]) > 0.02 or abs(b[1] - d[1]) > 0.02:
                M('solid').quad(a, b, d, c, lin(0x3a2a80))
                M('solid').quad(c, d, b, a, lin(0x3a2a80))


# ---------- muros de luz ----------
ROCKS = [(3.1, 18.58, 0.7), (8.94, 16.34, 0.7)]
PRISM = [(8.17, 1.89), (6.79, 4.3), (9.55, 4.3)]
PIT_SHAPES = [Polygon(p['poly']) for p in L['pits'] if not p.get('hidden')]


def zone_color(x, z):
    for name, shape in ISLANDS.items():
        if shape.buffer(0.4).intersects(Point(x, z)):
            return {'puerto': 0x6be8ff, 'asteroides': 0xc9a2ff, 'prisma': 0xff8ae6, 'anillo': 0x5ff2d6, 'pozo': 0xff7ab8, 'supernova': 0xffd166}[name]
    return 0xbfe0ff


def rails():
    for (ax, az), (bx, bz) in L['walls']:
        mx, mz = (ax + bx) / 2, (az + bz) / 2
        if any(s.contains(Point(mx, mz)) for s in PIT_SHAPES):
            continue  # tramo sin barandilla (course.openEdges)
        if any(abs(math.hypot(mx - x, mz - z) - r) < 0.1 for x, z, r in ROCKS):
            continue  # las rocas son asteroides
        if Polygon(PRISM).exterior.distance(Point(mx, mz)) < 0.05:
            continue  # el prisma gigante
        ln = math.hypot(bx - ax, bz - az)
        if ln < 1e-3:
            continue
        ux, uz = (bx - ax) / ln, (bz - az) / ln
        sx, sz = -uz, ux
        col = lin(zone_color(mx, mz))
        n = max(1, int(math.ceil(ln / 1.0)))
        # un poco más largo por los dos extremos: las esquinas quedan cerradas
        ts = [-0.07] + [ln * i / n for i in range(1, n)] + [ln + 0.07]
        for i in range(n):
            t0, t1 = ts[i], ts[i + 1]
            x0, z0 = ax + ux * t0, az + uz * t0
            x1, z1 = ax + ux * t1, az + uz * t1
            h0, h1 = ground(x0, z0), ground(x1, z1)

            def P(end, side, y):
                x, z, h = (x0, z0, h0) if end == 0 else (x1, z1, h1)
                return (x + sx * side, h + y, z + sz * side)

            def bar(w, y0, y1, c, mesh, top=True):
                M(mesh).quad(P(0, w, y0), P(1, w, y0), P(1, w, y1), P(0, w, y1), c)
                M(mesh).quad(P(1, -w, y0), P(0, -w, y0), P(0, -w, y1), P(1, -w, y1), c)
                if top:
                    M(mesh).quad(P(0, w, y1), P(1, w, y1), P(1, -w, y1), P(0, -w, y1), c)
                if i == 0:
                    M(mesh).quad(P(0, -w, y0), P(0, w, y0), P(0, w, y1), P(0, -w, y1), c)
                if i == n - 1:
                    M(mesh).quad(P(1, w, y0), P(1, -w, y0), P(1, -w, y1), P(1, w, y1), c)

            bar(0.14, -0.02, 0.045, tuple(v * 0.55 for v in col), 'glow')  # zócalo
            bar(0.03, 0.045, 0.24, tuple(0.35 * v + w for v, w in zip(col, lin(0x3a30a0))), 'glass', top=False)  # lámina de cristal
            bar(0.065, 0.24, 0.32, col, 'glow')  # cordón de luz


# ---------- piezas ----------
def ellipsoid(mesh, c, rx, ry, rz, col, seg=10, rings=6, noise=0.0, half=False):
    pts = []
    for j in range(rings + 1):
        a = -math.pi / 2 + math.pi * j / rings if not half else math.pi / 2 * j / rings
        row = []
        for i in range(seg):
            t = 2 * math.pi * i / seg
            k = 1 + noise * (RNG.random() - 0.5) if 0 < j < rings else 1
            row.append((c[0] + rx * k * math.cos(a) * math.cos(t), c[1] + ry * k * math.sin(a), c[2] + rz * k * math.cos(a) * math.sin(t)))
        pts.append(row)
    for j in range(rings):
        for i in range(seg):
            a, b = pts[j][i], pts[j][(i + 1) % seg]
            d, e = pts[j + 1][i], pts[j + 1][(i + 1) % seg]
            cc = col(j / rings, i) if callable(col) else col
            M(mesh).quad(a, d, e, b, cc)


def tube(mesh, pts, r, col, sides=6, closed=False):
    """Tubo por una polilínea 3D (coordenadas del juego)."""
    pts = [np.array(p, float) for p in pts]
    n = len(pts)
    rings = []
    for i, p in enumerate(pts):
        a = pts[(i - 1) % n] if (closed or i > 0) else p
        b = pts[(i + 1) % n] if (closed or i < n - 1) else p
        d = b - a
        d /= np.linalg.norm(d) or 1
        u = np.cross(d, (0.13, 1.0, 0.07) if abs(d[1]) < 0.95 else (1.0, 0.0, 0.0))
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        rings.append([p + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * r for k in range(sides)])
    for i in range(n if closed else n - 1):
        for k in range(sides):
            a, b = rings[i][k], rings[i][(k + 1) % sides]
            c, d = rings[(i + 1) % n][(k + 1) % sides], rings[(i + 1) % n][k]
            cc = col(i) if callable(col) else col
            M(mesh).quad(a, b, c, d, cc)


def crystal(mesh, x, y, z, r, h, col, sides=5):
    top, bot = (x, y + h, z), (x, y, z)
    ring = [(x + r * math.cos(2 * math.pi * i / sides), y + h * 0.4, z + r * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    for i in range(sides):
        a, b = ring[i], ring[(i + 1) % sides]
        k = 0.65 + 0.35 * (i % 2)
        M(mesh).tri(a, top, b, tuple(v * k for v in col))
        M(mesh).tri(b, bot, a, tuple(v * k * 0.5 for v in col))


def decal(g, color, lift=0.018, cell=1.0, mesh='floor_lines'):
    floor_piece(g.intersection(floor), color, mesh=mesh, lift=lift, cell=cell, edges=False)


def islands_art():
    # 1 puerto: losas de muelle y balizas
    for x in np.arange(-13.2, -6.4, 1.6):
        decal(box(x, 18.8, x + 0.06, 23.8), lin(0x8fd8ff))
    decal(Point(*L['tee']).buffer(0.75, quad_segs=6).difference(Point(*L['tee']).buffer(0.62, quad_segs=6)), lin(0x6be8ff), 0.03)
    for x, z in [(-13.45, 18.8), (-13.45, 23.75), (-6.35, 23.75)]:
        crystal('glow', x, ground(x, z) + 0.36, z, 0.14, 0.45, lin(0x6be8ff))
    # 2 asteroides: rocas del camino con vetas de color
    for i, (x, z, r) in enumerate(ROCKS):
        h = ground(x, z)
        veins = [0x6be8ff, 0xff8ae6]
        ellipsoid('solid', (x, h + 0.14, z), r + 0.05, 0.42, r + 0.05, lambda t, s, i=i: lin(veins[i]) if s % 5 == 0 else lin(0x5c5285, 0.8 + 0.4 * ((s * 7 + int(t * 9)) % 3) / 3), seg=12, rings=6, noise=0.14)
        crystal('glow', x + 0.1, h + 0.45, z, 0.13, 0.42, lin(veins[i]))
    for x, z, col in [(5.2, 20.9, 0x6be8ff), (8.3, 15.1, 0xff8ae6), (10.6, 20.9, 0x9a6bff), (3.6, 16.9, 0xffd166), (6.9, 18.0, 0x9a6bff)]:
        a = RNG.random() * 6
        decal(LineString([(x, z), (x + math.cos(a) * 0.8, z + math.sin(a) * 0.8), (x + math.cos(a + 0.7) * 1.5, z + math.sin(a + 0.7) * 1.5)]).buffer(0.05), lin(col))
    # 3 el prisma: pirámide de cristal que parte la luz en tres
    hp = ground(8.17, 3.4)
    base = [(x, hp + 0.04, z) for x, z in PRISM]
    apex = (8.17, hp + 1.5, 3.5)
    for i, c in enumerate([0xff8ae6, 0x6be8ff, 0xc9a2ff]):
        a, b = base[i], base[(i + 1) % 3]
        M('glow').tri(a, apex, b, (lin(c, 0.5), lin(c, 1.0), lin([0x6a3fd0, 0x2a7fd0, 0xd040a0][i], 0.8)))
        tube('glow', [a, apex], 0.04, lin(0xffffff, 0.8), sides=4)
        tube('glow', [a, b], 0.14, lin(c), sides=4)
    for start, col in [((8 * K, 2 * K), 0xb884ff), ((7.4 * K, 3.6 * K), 0x5cffb0), ((8.3 * K, 6.1 * K), 0xff6478)]:
        sx, sz = start
        decal(LineString([(8.17, 3.4), (sx, sz), (sx - 1.6 if col != 0xb884ff else sx - 0.15, sz - (1.5 if col == 0xb884ff else 0.45 if col == 0x5cffb0 else -0.05))]).buffer(0.11).difference(Polygon(PRISM).buffer(0.2)), lin(col), 0.032, mesh='floor_finish')
    # 4 anillo: el planeta, en dos mitades a los lados del túnel del looping, y sus anillos en el suelo
    cx, cz = -7.74, -2.58
    for r0, r1, col in [(3.25, 3.5, 0x5ff2d6), (3.85, 4.0, 0xffd166), (4.35, 4.75, 0x2aa6c8)]:
        decal(Point(cx, cz).buffer(r1, quad_segs=10).difference(Point(cx, cz).buffer(r0, quad_segs=10)), lin(col))
    h = ground(cx, cz)
    for sign, edge in [(1, -1.63), (-1, -3.91)]:
        a0 = math.asin(abs(edge - cz) / 2.75)
        n = 14
        rim = [(cx + 2.6 * math.cos(a0 + (math.pi - 2 * a0) * i / n), cz + sign * 2.6 * math.sin(a0 + (math.pi - 2 * a0) * i / n)) for i in range(n + 1)]
        layers = []
        for j, (k, y) in enumerate([(1.0, 0.05), (0.93, 0.34), (0.72, 0.62), (0.42, 0.8)]):
            layers.append([(cx + (x - cx) * k, h + y, edge + sign * 0.12 + (z - edge) * k) for x, z in rim])
        cols = [0xff9d6c, 0xffc46b, 0xe86ba8]
        for j in range(3):
            for i in range(n):
                q = (layers[j][i], layers[j][i + 1], layers[j + 1][i + 1], layers[j + 1][i])
                M('solid').quad(*(q if sign < 0 else q[::-1]), lin(cols[j]))
        top = (cx, h + 0.86, edge + sign * 0.5)
        for i in range(n):
            t = (layers[3][i], layers[3][i + 1], top)
            M('solid').tri(*(t if sign < 0 else t[::-1]), lin(0xf7a8d8))
        for i in range(n):
            t = (layers[3][i], layers[3][0], layers[0][i])
        # cara recta, hacia el túnel
        for j in range(3):
            q = (layers[j][0], layers[j + 1][0], layers[j + 1][n], layers[j][n])
            M('solid').quad(*(q if sign > 0 else q[::-1]), lin(0x5b2a5e))
    # 5 pozo: líneas de gravedad hacia la muralla y columnas
    for i, r in enumerate([1.4, 2.6, 3.8, 5.0]):
        ring = Point(-7.74, -16.34).buffer(r + 0.09, quad_segs=10).difference(Point(-7.74, -16.34).buffer(r, quad_segs=10))
        decal(ring.intersection(ISLANDS['pozo']), lin(0xff7ab8 if i % 2 else 0x9a6bff))
    for x, z in [(-13.4, -16.34), (-8.51, -16.34), (-6.97, -16.34), (-4.3, -16.34)]:
        hb = ground(x, z + 0.3)
        tube('solid', [(x, hb, z), (x, hb + 0.8, z)], 0.19, lin(0x45215c), sides=8)
        crystal('glow', x, hb + 0.8, z, 0.2, 0.55, lin(0xff7ab8))
    # 6 supernova: estallido bajo el hoyo
    for i in range(20):
        a = 2 * math.pi * i / 20
        r = 5.4 if i % 2 == 0 else 3.9
        tri = Polygon([(L['cup'][0] + 0.7 * math.cos(a - 0.14), L['cup'][1] + 0.7 * math.sin(a - 0.14)), (L['cup'][0] + r * math.cos(a), L['cup'][1] + r * math.sin(a)), (L['cup'][0] + 0.7 * math.cos(a + 0.14), L['cup'][1] + 0.7 * math.sin(a + 0.14))])
        decal(tri.intersection(ISLANDS['supernova']).difference(CUP.buffer(0.75)), lin(0xffb83d if i % 2 == 0 else 0xff7a45), cell=0.6)
    decal(CUP.buffer(0.62, quad_segs=8).difference(CUP.buffer(0.42, quad_segs=8)), lin(0xfff0b0), 0.03, cell=0.3, mesh='floor_finish')
    # cheurones de los puentes: hacia dónde sigue el camino (solo en los de arcoíris)
    for name in ('p12', 'p23', 'p45', 'p56'):
        line = LineString(kp(PATHS[name][0]))
        s = 2.4
        while s < line.length - 1.5:
            p, q = line.interpolate(s), line.interpolate(s + 0.2)
            dx, dz = q.x - p.x, q.y - p.y
            n = math.hypot(dx, dz)
            dx, dz = dx / n, dz / n
            chev = LineString([(p.x - dx * 0.3 - dz * 0.45, p.y - dz * 0.3 + dx * 0.45), (p.x + dx * 0.15, p.y + dz * 0.15), (p.x - dx * 0.3 + dz * 0.45, p.y - dz * 0.3 - dx * 0.45)]).buffer(0.06, cap_style='flat')
            decal(chev, lin(0xffffff, 0.9), mesh='floor_finish', lift=0.032)
            s += 3.2


def slope_marks():
    for s_ in L['slopes']:
        dx, dz = s_['dir']
        ln = s_['w'] if dx else s_['d']
        for k in range(3):
            t = -ln * 0.28 + ln * 0.28 * k
            cx, cz = s_['x'] + dx * t, s_['z'] + dz * t
            chev = LineString([(cx - dx * 0.22 - dz * 0.5, cz - dz * 0.22 + dx * 0.5), (cx + dx * 0.12, cz + dz * 0.12), (cx - dx * 0.22 + dz * 0.5, cz - dz * 0.22 - dx * 0.5)]).buffer(0.07, cap_style='flat')
            decal(chev, lin(0x1a1250), mesh='floor_lines', lift=0.022, cell=0.4)


def jump_ring():
    """El aro de luz del salto: exactamente los tubos de la física (course.rods)."""
    pts = [(r['a'][0], r['a'][2], r['a'][1]) for r in L['rods']]
    cols = [0xffe25a, 0xffffff]
    tube('glow', pts, 0.075, lambda i: lin(cols[i % 2]), sides=8, closed=True)
    big = [(x, 0.98 + (y - 0.98) * 1.2, 21.5 + (z - 21.5) * 1.18) for x, y, z in pts]
    tube('glow', big, 0.025, lin(0x6be8ff), sides=4, closed=True)


# ---------- lo de debajo y el fondo ----------
def undersides():
    """Cada isla flota: una panza de roca y cristal que acaba en punta."""
    for name, shape in ISLANDS.items():
        g = shape.intersection(floor.buffer(0.05)).simplify(0.5)
        for p in polys(g):
            if p.area < 6:
                continue
            p = p.simplify(0.7)
            ring = list(p.exterior.coords)[:-1]
            c = p.centroid
            h = min(ground(x * 0.96 + c.x * 0.04, z * 0.96 + c.y * 0.04) for x, z in ring)
            depth = 2.2 + math.sqrt(p.area) * 0.45
            a = [(x, h - 0.55, z) for x, z in ring]
            b = [(c.x + (x - c.x) * 0.55, h - 0.55 - depth * 0.45 - RNG.random() * 0.7, c.y + (z - c.y) * 0.55) for x, z in ring]
            tip = (c.x, h - 0.55 - depth, c.y)
            base = mix(lin(ISLAND_BASE[name], 1.1), lin(0x3a2a80), 0.45)
            for i in range(len(ring)):
                j = (i + 1) % len(ring)
                k = 0.6 + 0.5 * RNG.random()
                for t in [(a[i], a[j], b[j]), (a[i], b[j], b[i]), (b[i], b[j], tip)]:
                    M('solid').tri(*t, tuple(v * k for v in base))
                    M('solid').tri(t[0], t[2], t[1], tuple(v * k for v in base))
            crystal('glow', tip[0], tip[1] - 1.2, tip[2], 0.4, 1.3, lin(ISLAND_BASE[name], 2.4))


def space():
    cx, cz = 0.0, -1.0
    R = 420.0
    seg, rings = 48, 28
    blobs = [(np.array(d, float) / np.linalg.norm(d), col, w) for d, col, w in [
        ((-0.6, -0.35, -0.7), 0x5a2a9e, 2.6), ((0.8, -0.2, -0.45), 0x0f6f8c, 3.0), ((0.3, -0.85, 0.2), 0x7a2470, 2.2),
        ((-0.85, 0.1, 0.45), 0x17408f, 2.8), ((0.45, 0.35, 0.8), 0x4b2590, 3.2)]]

    def sky(d):
        c = lin(0x07041c)
        for bd, col, w in blobs:
            dot = max(0.0, float(np.dot(d, bd)))
            wob = 0.8 + 0.2 * math.sin(d[0] * 9 + d[2] * 7) * math.sin(d[1] * 8 + d[0] * 5)
            c = mix(c, lin(col), min(1.0, dot ** (w * 2.2) * wob))
        return c

    grid = []
    for j in range(rings + 1):
        a = -math.pi / 2 + math.pi * j / rings
        grid.append([np.array((math.cos(a) * math.cos(2 * math.pi * i / seg), math.sin(a), math.cos(a) * math.sin(2 * math.pi * i / seg))) for i in range(seg)])
    for j in range(rings):
        for i in range(seg):
            ds = [grid[j][i], grid[j][(i + 1) % seg], grid[j + 1][(i + 1) % seg], grid[j + 1][i]]
            M('sky').quad(*[(cx + d[0] * R, d[1] * R, cz + d[2] * R) for d in ds], tuple(sky(d) for d in ds))
    # estrellas: octaedros de luz
    for n in range(420):
        y = RNG.uniform(-1, 0.75)
        t = RNG.uniform(0, 2 * math.pi)
        r = math.sqrt(max(0, 1 - y * y))
        d = RNG.uniform(120, 390)
        p = (cx + r * math.cos(t) * d, y * d, cz + r * math.sin(t) * d)
        if p[1] > -6 and math.hypot(p[0], p[2]) < 60:
            continue
        s = d * RNG.uniform(0.0016, 0.0034)
        col = lin(RNG.choice([0xffffff, 0xffe2f6, 0xd8ccff, 0xc8f4ff, 0xfff0b0]))
        top, bot = (p[0], p[1] + s * 1.6, p[2]), (p[0], p[1] - s * 1.6, p[2])
        eq = [(p[0] + s, p[1], p[2]), (p[0], p[1], p[2] + s), (p[0] - s, p[1], p[2]), (p[0], p[1], p[2] - s)]
        for i in range(4):
            M('stars').tri(eq[i], top, eq[(i + 1) % 4], col)
            M('stars').tri(eq[(i + 1) % 4], bot, eq[i], col)
    # galaxia en espiral muy por debajo: la profundidad del vacío
    for arm in range(3):
        for n in range(150):
            t = n / 150
            a = arm * 2 * math.pi / 3 + t * 5.2 + RNG.uniform(-0.16, 0.16)
            r = 6 + 75 * t + RNG.uniform(-3, 3)
            x, z = -8 + r * math.cos(a), -6 + r * math.sin(a)
            y = -60 + RNG.uniform(-2, 2)
            s = (1 - t) * 0.55 + 0.15
            col = mix(lin(0xfff0c8), lin([0xff6fd8, 0x55d8ff, 0x9a6bff][arm]), min(1, t * 1.8))
            M('stars').quad((x - s, y, z), (x, y, z + s), (x + s, y, z), (x, y, z - s), tuple(v * 0.8 for v in col))
    # planetas lejanos
    for p, r, col, ringc in [((-52, -14, -34), 9, 0xff7ab0, 0xffd1a0), ((48, -26, 8), 13, 0x3fb8d0, None), ((38, -6, -62), 6, 0xffb45c, 0xbfa0ff), ((-44, -30, 34), 7, 0x8a6bff, None)]:
        c = lin(col)
        ellipsoid('stars', p, r, r, r, lambda t, i, c=c: tuple(v * (0.25 + 0.75 * t) * (0.88 + 0.12 * ((int(t * 9) % 2))) for v in c), seg=20, rings=12)
        if ringc:
            for k, rr in enumerate([1.5, 1.75]):
                pts = [(p[0] + r * rr * math.cos(2 * math.pi * i / 36), p[1] + r * rr * 0.22 * math.cos(2 * math.pi * i / 36), p[2] + r * rr * math.sin(2 * math.pi * i / 36)) for i in range(36)]
                tube('stars', pts, r * 0.07, lin(ringc, 0.8 - 0.25 * k), sides=4, closed=True)
    # asteroides flotando por debajo y alrededor (siempre bajo el nivel del suelo)
    n = 0
    while n < 36:
        x, z = RNG.uniform(-27, 25), RNG.uniform(-34, 33)
        if floor.distance(Point(x, z)) < 2.5:
            continue
        n += 1
        s = RNG.uniform(0.5, 1.8)
        ellipsoid('solid', (x, RNG.uniform(-12, -2.5), z), s, s * 0.7, s * 0.9, lin(RNG.choice([0x3a2a6a, 0x52306e, 0x233a6a])), seg=7, rings=4, noise=0.4)
        if n % 3 == 0:
            crystal('glow', x, -3.2, z, 0.16, 0.6, lin(RNG.choice([0x6be8ff, 0xff8ae6, 0xffd166])))


# ---------- Blender ----------
MATERIALS = {  # malla: (nodo, material, rugosidad, metal, sin luz)
    'floor': ('nocast_floor_field', 'gx_floor', 0.55, 0.05, False),
    'floor_lines': ('nocast_floor_lines', 'gx_lines', 0.4, 0.0, True),
    'floor_finish': ('nocast_floor_finish', 'gx_finish', 0.4, 0.0, True),
    'solid': ('vis_islas', 'gx_solid', 0.75, 0.05, False),
    'glass': ('nocast_cristal', 'gx_glass', 0.15, 0.1, False),
    'glow': ('nocast_luz', 'gx_glow', 0.5, 0.0, True),
    'stars': ('nofog_nocast_astros', 'gx_stars', 0.5, 0.0, True),
    'sky': ('nofog_nocast_cielo', 'gx_sky', 1.0, 0.0, True),
}
UNLIT = {m[1] for m in MATERIALS.values() if m[4]}


def make_object(key_, mesh):
    node, mat_name, rough, metal, _ = MATERIALS[key_]
    me = bpy.data.meshes.new(node)
    me.from_pydata(mesh.v, [], mesh.f)
    me.update()
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    flat = np.ones((len(mesh.v), 4), np.float32)
    flat[:, :3] = np.array(mesh.c, np.float32)
    attr.data.foreach_set('color', flat.ravel())
    me.color_attributes.active_color = attr
    mat = bpy.data.materials.new(mat_name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    col = nt.nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Col'
    nt.links.new(col.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    mat.use_backface_culling = key_ not in ('sky', 'glow', 'glass', 'solid')
    me.materials.append(mat)
    ob = bpy.data.objects.new(node, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def unlit(path):
    """Añade KHR_materials_unlit a los materiales de luz (el exportador no lo pone con color por vértice)."""
    raw = open(path, 'rb').read()
    jlen = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + jlen])
    for m in j['materials']:
        if m['name'] in UNLIT:
            m.setdefault('extensions', {})['KHR_materials_unlit'] = {}
    j['extensionsUsed'] = sorted(set(j.get('extensionsUsed', [])) | {'KHR_materials_unlit'})
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    rest = raw[20 + jlen:]
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + len(rest)) + struct.pack('<II', len(js), 0x4E4F534A) + js + rest
    open(path, 'wb').write(out)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_floor()
    steep = []
    fl = MESHES['floor']
    for f in fl.f:
        v = [fl.v[i] for i in f]
        for a, b in ((0, 1), (1, 2), (2, 0)):
            run = math.hypot(v[a][0] - v[b][0], v[a][1] - v[b][1])
            if abs(v[a][2] - v[b][2]) > 0.05 + 0.6 * run:
                steep.append((round(v[a][0], 1), round(-v[a][1], 1), round(v[a][2], 2), round(v[b][2], 2)))
    print('aristas empinadas', len(steep), sorted(set(steep))[:12])
    skirts()
    rails()
    islands_art()
    slope_marks()
    jump_ring()
    undersides()
    space()
    total = 0
    for k, mesh in MESHES.items():
        make_object(k, mesh)
        total += len(mesh.f)
        print(f'{MATERIALS[k][0]:24s} {len(mesh.f):6d}')
    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='ACTIVE',
        export_all_vertex_colors=False, export_lights=False, export_cameras=False,
        export_draco_mesh_compression_enable=False, export_extras=True, export_tangents=False)
    pack_glb(GLB)
    unlit(GLB)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    size = os.path.getsize(GLB)
    print(f'triangulos {total}  glb {size} bytes ({size / 1048576:.2f} MB)')
    assert total <= BUDGET_TRIS and size <= BUDGET_BYTES, 'fuera de presupuesto'


main()
