# Modelo visual del hoyo 'Islas en las Nubes' (tema skyIsles), hecho con bpy.
#
# Lee el trazado de layout.json (lo vuelca export_layout.mjs desde courses.js: la física manda) y construye las islas:
# el césped a la altura exacta de groundHeight (render/terrain.js), la roca en columnas, los puentes de tablas, las
# cascadas, la fuente con su cristal, el portal, las ruinas y las islas lejanas. Los muros, la rampa, los obstáculos, el
# banderín y el mar de nubes son del motor. Los árboles, arbustos, hierba y flores también (con su viento y su calidad):
# aquí solo se decide dónde van, y viajan en las propiedades del nodo raíz (`flora`, un JSON).
#
# Uso: python3 build_islas.py [--layout x.json] [--glb out.glb] [--blend out.blend] [--tmp dir]
# Hacen falta bpy (o Blender), numpy y shapely.
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
# Nombres de nodo: vis_ (normal), anim_ (el motor lo anima), nocast_ (sin sombra), lod1_ (no sale en calidad Baja).
import argparse
import json
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from shapely import constrained_delaunay_triangles, voronoi_polygons
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box as rect
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, HERE)
import kit  # noqa: E402
from kit import Acc, TAU, TRS, beam, box8, gem, jit, lathe, lin, mix, prism, shade, smooth, stone, tube  # noqa: E402

CUP_R = 0.24
# ---------- paleta (sRGB) ----------
STONE = [0xd9cbb0, 0xcdbea2, 0xe2d6be, 0xc2b496, 0xd3c3a4]
STONE_DARK = 0x8d8270
ROCK_TOP = [0xb8aa96, 0xa99b88, 0xc4b6a0, 0x9e907e]
ROCK_LOW = [0x7a7088, 0x6f6680, 0x877c94]
TURF = [0x58b22c, 0x62bd33, 0x3f9b22, 0x74c93c]
GREEN = [0xa2e85a, 0x8ddb4b]
WILD = [0x5fa532, 0x4f942a, 0x74b23c, 0x86b545]
EARTH = 0x7a5a3a
WOOD = [0x9c7048, 0x8a6039, 0xac8156, 0x7d5633]
LEAF = [0x3f8f2a, 0x4fa433, 0x67b53c, 0x357f27]
NAVY = 0x1b2c5e
GOLD = 0xf0bf4c
CYAN = 0x35d6ff


# ---------- trazado ----------
class Layout:
    """El hoyo en coordenadas de Blender (x, y = -z del juego)."""

    def __init__(self, d):
        self.d = d
        bl = lambda p: (p[0], -p[1])
        self.outline = Polygon([bl(p) for p in d['outline']])
        self.pits = unary_union([Polygon([bl(q) for q in p['poly']]).buffer(0) for p in d['pits']])
        self.segments = [(bl(a), bl(b)) for a, b in d['segments']]
        self.levels = [(Polygon([bl(p) for p in lv['poly']]), lv['h']) for lv in d['levels']]
        self.slopes = d['slopes']
        self.cup, self.tee = bl(d['cup']), bl(d['tee'])
        self.decks = [{**k, 'a': bl(k['a']), 'b': bl(k['b'])} for k in d['model']['decks']]
        self.walls = unary_union([LineString(s) for s in self.segments])
        strips = [LineString([k['a'], k['b']]).buffer(k['w'] / 2 + 0.3, cap_style='flat') for k in self.decks]
        self.deck_area = unary_union(strips)
        # suelo firme: el contorno sin huecos ni puentes
        self.land = self.outline.difference(self.pits).difference(self.deck_area).buffer(0)
        self.shore = None  # orillas de cada isla, con su altura (near)

    @staticmethod
    def _rise(b, n):
        e = min(0.6, n / 4)
        part = lambda t: e * (t ** 3 - t ** 4 / 2)
        if b <= 0:
            return 0
        if b <= e:
            return part(b / e)
        if b <= n - e:
            return e / 2 + b - e
        return n - e if b >= n else n - e - part((n - b) / e)

    def ground(self, x, y):
        """groundHeight de render/terrain.js para las piezas de este hoyo (niveles y cuestas que suben al norte)."""
        z = -y
        for s in self.slopes:
            if abs(x - s['x']) > s['w'] / 2 + 0.16:
                continue
            b = s['d'] / 2 - ((x - s['x']) * s['dir'][0] + (z - s['z']) * s['dir'][1])
            if 0 <= b <= s['d']:
                return s['base'] + s['accel'] / 9.8 * self._rise(b, s['d'])
        p = Point(x, y)
        for poly, h in self.levels:
            if poly.covers(p):
                return h
        return 0.0

    def near(self, x, y):
        """
        Altura del suelo firme de al lado. Fuera de él, media de las orillas de esa misma isla, donde mandan las más
        cercanas: con el punto más cercano a secas, en los rincones de las cuestas el borde daba un salto (una solapa de césped).
        """
        if self.land.covers(Point(x, y)):
            return self.ground(x, y)
        if self.shore is None:
            self.shore = []
            for k in parts(self.land):
                n = int(k.exterior.length / 0.12)
                q = [k.exterior.interpolate(i / n, normalized=True) for i in range(n)]
                self.shore.append(np.array([(c.x, c.y, self.ground(c.x, c.y)) for c in q]))
        d2 = [((a[:, 0] - x) ** 2 + (a[:, 1] - y) ** 2) for a in self.shore]
        k = min(range(len(d2)), key=lambda i: d2[i].min())
        w = (max(d2[k].min(), 1e-6) / np.maximum(d2[k], 1e-6)) ** 3
        return float((w * self.shore[k][:, 2]).sum() / w.sum())


def parts(g):
    if g.is_empty:
        return []
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1e-5]


def seeds(rng, area, gap, tries=9000):
    """Puntos al azar con separación mínima gap(x, y) dentro de `area`."""
    x0, y0, x1, y1 = area.bounds
    grid, out, cell = {}, [], 1.0
    for _ in range(tries):
        x, y = x0 + rng.random() * (x1 - x0), y0 + rng.random() * (y1 - y0)
        g = gap(x, y)
        if g is None:
            continue
        i, j = int(x // cell), int(y // cell)
        ok = all(math.hypot(px - x, py - y) >= (g + pg) / 2 for a in range(-3, 4) for b in range(-3, 4) for px, py, pg in grid.get((i + a, j + b), ()))
        if ok:
            grid.setdefault((i, j), []).append((x, y, g))
            out.append((x, y))
    return out


def voronoi(pts, area):
    """Celda de cada punto, recortada a `area`: [(punto, polígono)]."""
    vor = parts(voronoi_polygons(MultiPoint(pts), extend_to=area.envelope.buffer(4)))
    from shapely.strtree import STRtree
    tree = STRtree(vor)
    out = []
    for p in pts:
        k = tree.nearest(Point(p))
        for c in parts(vor[k].intersection(area)):
            out.append((p, c))
    return out


# ---------- islas ----------
def island_top(L, rng, spots):
    """Planta de las islas: el suelo firme con un borde natural (más ancho donde va una pieza: `spots` [(x, y, r)])."""
    wide = unary_union([L.outline, *[Point(x, y).buffer(r) for x, y, r in spots]]).buffer(0.55)
    pts = seeds(rng, wide.buffer(1.2), lambda x, y: 0.95 + 0.5 * rng.random())
    rim = unary_union([c for p, c in voronoi(pts, wide.buffer(1.3)) if wide.covers(Point(p))] + [L.outline.buffer(0.32, join_style='mitre')])
    # hacia el vacío del centro, un borde estrecho y solo donde hay muro: el césped nunca tapa un hueco por el que se cae
    inner = L.pits.intersection(L.walls.buffer(0.42)).difference(L.deck_area)
    for k in L.decks:
        if not k['rail']:
            inner = inner.difference(LineString([k['a'], k['b']]).buffer(k['w'] / 2 + 0.6))
    top = unary_union([L.land, rim.difference(L.pits), inner]).difference(L.deck_area)
    # las bocas de los puentes: el borde no cierra el hueco por debajo del tablero
    for k in L.decks:
        a, b = Vector((*k['a'], 0)), Vector((*k['b'], 0))
        d = (b - a).normalized() * 0.55
        mid = LineString([(a + d)[:2], (b - d)[:2]])
        top = top.difference(mid.buffer(k['w'] / 2 + 1.1, cap_style='flat').difference(L.land))
    # los machones de las bocas pisan una repisa propia: hacia el vacío no hay borde que los sujete
    pads = [Point(x, y).buffer(0.5) for k in L.decks if k['rail'] for x, y in mouths(L, k)]
    # cascadas: repisa recta bajo el pilón y, delante del labio, nada: el agua cae limpia por el canto
    pools, chutes = zip(*(fall_plan(*f) for f in FALLS))
    top = unary_union([top, *pads, unary_union(pools).difference(L.pits)]).difference(L.deck_area)
    top = top.buffer(-0.06).buffer(0.06).difference(unary_union(chutes)).union(L.land)
    top = top.difference(level_steps(L, top)).buffer(-0.08).buffer(0.08).union(L.land).simplify(0.02)
    return unary_union([p for p in parts(top) if p.area > 1.5 and p.intersection(L.land).area > 0.5])


def fall_plan(x, y, n, w):
    """Planta de una cascada: la repisa del pilón y el hueco por el que cae el agua (se abre hacia fuera)."""
    n = Vector((*n, 0)).normalized()
    s = Vector((-n.y, n.x, 0))
    at = lambda u, o: (x + s.x * u + n.x * o, y + s.y * u + n.y * o)
    a, b = w / 2 + 0.5, w / 2 + 0.3
    pool = Polygon([at(-a, -1.35), at(a, -1.35), at(a, FALL_LIP), at(-a, FALL_LIP)])
    chute = Polygon([at(-b, FALL_LIP), at(b, FALL_LIP), at(b + 1.1, 4.5), at(-b - 1.1, 4.5)])
    return pool, chute


def level_steps(L, top, cell=0.15, jump=0.3):
    """Donde el borde pasa de golpe de la altura de una isla a la de otra: se corta (si no, sale una pared de césped)."""
    rim = top.difference(L.land.buffer(0.02))
    from shapely.prepared import prep
    ready = prep(rim)
    x0, y0, x1, y1 = rim.bounds
    H = {}
    for i in range(int((x1 - x0) / cell) + 2):
        for j in range(int((y1 - y0) / cell) + 2):
            x, y = x0 + i * cell, y0 + j * cell
            if ready.contains(Point(x, y)):
                H[i, j] = L.near(x, y)
    cuts = []
    for (i, j), h in H.items():
        for a, b in ((1, 0), (0, 1), (1, 1), (1, -1)):
            if abs(H.get((i + a, j + b), h) - h) > jump:
                cuts.append(Point(x0 + (i + a / 2) * cell, y0 + (j + b / 2) * cell).buffer(0.34, quad_segs=3))
    print('escalones cortados', len(cuts))
    return unary_union(cuts) if cuts else Polygon()


def mixf(a, b, t):
    return a + (b - a) * t


def pattern(x, y, k=0.55):
    return 0.5 + 0.5 * noise.noise(Vector((x * k, y * k, 3.1)))


def lay_turf(L, top, acc, rng, paving):
    """El césped: rejilla de 0,5 m recortada a la planta (fina en las cuestas), con la copa y las losas recortadas."""
    cup = Point(L.cup)
    field = top.difference(cup.buffer(CUP_R, quad_segs=8)).difference(paving)
    in_play = L.land.buffer(0.02)
    edge = top.boundary
    slopes = [rect(s['x'] - s['w'] / 2 - 0.2, -s['z'] - s['d'] / 2, s['x'] + s['w'] / 2 + 0.2, -s['z'] + s['d'] / 2) for s in L.slopes]
    # manchas de tono: facetas grandes, como un césped segado a parches
    patch_pts = seeds(rng, top.buffer(2), lambda x, y: 2.3)
    tones = [(x, y, rng.random()) for x, y in patch_pts]

    def tone(x, y):
        best = min(tones, key=lambda t: (t[0] - x) ** 2 + (t[1] - y) ** 2)
        return best[2]

    cache = {}

    def vert(x, y):
        k = (round(x, 4), round(y, 4))
        if k in cache:
            return cache[k]
        p = Point(x, y)
        play = in_play.covers(p)
        h = L.ground(x, y) if play else L.near(x, y) - 0.05
        de = edge.distance(p)
        if not play:
            dl = L.land.distance(p)
            h -= 0.16 * (1 - smooth(0, 0.35, de)) + 0.0
            h += 0.1 * smooth(0.3, 1.2, dl) * (noise.noise(Vector((x * 0.8, y * 0.8, 7))) + 0.35) * smooth(0, 0.5, de)
        c = None
        n = pattern(x, y, 0.5)
        if play:
            t = tone(x, y)
            base = mix(lin(TURF[2]), lin(TURF[3]), 0.05 + 0.72 * t + 0.23 * n)
            dc = math.hypot(x - L.cup[0], y - L.cup[1])
            ang = math.atan2(y - L.cup[1], x - L.cup[0])
            rg = 2.35 + 0.28 * math.sin(ang * 3 + 1) + 0.16 * math.sin(ang * 5)
            g = mix(lin(GREEN[0]), lin(GREEN[1]), 1 if int((x + y) // 0.6) % 2 else 0)
            base = mix(base, g, 1 - smooth(rg - 0.12, rg + 0.12, dc))
            dw = L.walls.distance(p)
            c = shade(base, 0.72 + 0.28 * smooth(0.1, 0.55, dw))
        else:
            c = mix(lin(WILD[1]), lin(WILD[3]), n)
            c = mix(c, lin(WILD[0]), pattern(x + 9, y, 1.7) * 0.6)
            c = mix(lin(0x8a7a48), c, smooth(0.0, 0.22, de) * 0.6 + 0.4)
        cache[k] = (Vector((x, y, h)), c)
        return cache[k]

    e = 0.02

    def normal(x, y):
        if not in_play.covers(Point(x, y)):
            return Vector((0, 0, 1))
        gy = (L.ground(x, y + e) - L.ground(x, y - e)) / (2 * e)
        return Vector((0, -gy if abs(gy) < 2 else 0, 1)).normalized()

    def is_steep(x, y):
        c = rect(x, y, x + 0.5, y + 0.5)
        return any(s.intersects(c) for s in slopes)

    def is_green(x, y):
        return math.hypot(x + 0.25 - L.cup[0], y + 0.25 - L.cup[1]) < 3

    def weld(ring, x, y):
        """Mete en los lados de la celda los vértices de una vecina más fina: si no, queda una grieta entre las dos."""
        out = []
        for a, b in zip(ring, ring[1:] + ring[:1]):
            out.append(a)
            for k in (0, 1):  # 0: lado vertical (x fija); 1: lado horizontal
                if abs(a[k] - b[k]) > 1e-9 or min(abs(a[k] - (x, y)[k]), abs(a[k] - (x, y)[k] - 0.5)) > 1e-9:
                    continue
                far = 0.5 if a[k] > (x, y)[k] + 0.25 else -0.5
                other = (x + far, y) if k == 0 else (x, y + far)
                step = 0.1 if k == 0 and is_steep(*other) else 0.25 if is_green(*other) else 0
                if not step:
                    continue
                lo, hi = sorted((a[1 - k], b[1 - k]))
                cuts = [(y, x)[k] + i * step for i in range(1, round(0.5 / step))]
                cuts = [c for c in cuts if lo + 1e-4 < c < hi - 1e-4]
                for c in (cuts if a[1 - k] < b[1 - k] else cuts[::-1]):
                    out.append((a[k], c) if k == 0 else (c, a[k]))
        return out

    x0, y0, x1, y1 = [math.floor(v * 2) / 2 for v in field.bounds]
    from shapely.prepared import prep
    ready = prep(field)
    y = y0
    while y < y1 + 0.5:
        x = x0
        while x < x1 + 0.5:
            cell = rect(x, y, x + 0.5, y + 0.5)
            if ready.intersects(cell):
                sub = [cell]
                steep, green = is_steep(x, y), is_green(x, y)
                if steep:
                    sub = [rect(x, y + i * 0.1, x + 0.5, y + (i + 1) * 0.1) for i in range(5)]
                elif green:
                    sub = [rect(x + i * 0.25, y + j * 0.25, x + (i + 1) * 0.25, y + (j + 1) * 0.25) for i in range(2) for j in range(2)]
                for s in sub:
                    clip = s if ready.contains(s) else s.intersection(field)
                    # el borde del juego y el de fuera no comparten caras: el escalón queda bajo el muro
                    for zone in ([clip] if clip is s and (in_play.covers(s) or not in_play.intersects(s)) else [clip.intersection(in_play), clip.difference(in_play)]):
                        for p in parts(zone):
                            ring = list(p.exterior.coords)[:-1]
                            if s is cell:
                                full = weld(ring, x, y)
                                if len(full) > len(ring):
                                    ring, p = full, Polygon(full, [list(h.coords) for h in p.interiors])
                            polys = [ring] if len(ring) == 4 and not p.interiors and abs(p.convex_hull.area - p.area) < 1e-9 else [list(t.exterior.coords)[:-1] for t in parts(constrained_delaunay_triangles(p))]
                            for r in polys:
                                if Polygon(r).exterior.is_ccw is False:
                                    r = r[::-1]
                                vs = [vert(*q) for q in r]
                                acc.face([v for v, _ in vs], [c for _, c in vs], [(q[0] / acc.rep, q[1] / acc.rep) for q in r], [normal(*q) for q in r])
            x += 0.5
        y += 0.5


def rim_edges(acc, top):
    """Aristas del césped que dan al vacío, con la isla a la izquierda: las que ninguna otra cara comparte y van por el canto."""
    key = lambda v: (round(v.x, 3), round(v.y, 3))
    seen = {}
    for f in acc.f:
        for i, j in zip(f, f[1:] + f[:1]):
            seen[key(acc.v[i]), key(acc.v[j])] = (acc.v[i], acc.v[j])
    edge = top.boundary
    on = lambda x, y: edge.distance(Point(x, y)) < 2e-3
    return [(p, q) for (a, b), (p, q) in seen.items() if a != b and (b, a) not in seen and on(p.x, p.y) and on(q.x, q.y) and on((p.x + q.x) / 2, (p.y + q.y) / 2)]


def ring_edges(ring, z):
    """Aristas de un anillo antihorario a altura z."""
    pts = [Vector((x, y, z)) for x, y in list(ring.coords)[:-1]]
    if not ring.is_ccw:
        pts.reverse()
    return list(zip(pts, pts[1:] + pts[:1]))


def skirt(edges, acc, step=0.34):
    """El faldón: el césped cuelga en flecos por el canto y debajo asoma la tierra. Nace de las aristas del césped: no se separa."""
    key = lambda v: (round(v.x, 3), round(v.y, 3))
    out = {}
    cut = []
    for p, q in edges:
        n = max(1, round((q - p).length / step))
        pts = [p.lerp(q, i / n) for i in range(n + 1)]
        d = Vector((q.x - p.x, q.y - p.y, 0))
        if d.length < 1e-6:
            continue
        o = Vector((d.y, -d.x, 0)).normalized()
        for a, b in zip(pts, pts[1:]):
            cut.append((a, b))
            for v in (a, b):
                out[key(v)] = out.get(key(v), Vector()) + o
    out = {k: v.normalized() if v.length > 0.2 else v for k, v in out.items()}
    rand = lambda v, s: 0.5 + 0.5 * math.sin(v.x * 12.9898 * s + v.y * 78.233 + math.sin(v.y * 9.7 * s) * 3)

    def rows(v):
        o, drop = out[key(v)], 0.18 + 0.32 * rand(v, 1) ** 1.6
        g = mix(lin(WILD[0]), lin(WILD[1]), rand(v, 1.7))
        at = lambda k, z: v + o * k + Vector((0, 0, z))
        return [at(0, 0), at(0.08, -0.07), at(0.05, -drop), at(-0.12, -drop - 0.35)], [shade(g, 1.15), shade(g, 1.05), shade(g, 0.55)]

    for p, q in cut:
        (a, g), (b, h) = rows(p), rows(q)
        acc.face([a[1], b[1], b[0], a[0]], [g[1], h[1], h[0], g[0]])
        acc.face([a[2], b[2], b[1], a[1]], [g[2], h[2], h[1], g[1]])
        acc.face([a[3], b[3], b[2], a[2]], [shade(lin(EARTH), 0.8)] * 2 + [lin(EARTH)] * 2)


def rock_columns(top, height, acc, rng, scale=1.0, deep=1.0, cap=9.0):
    """La roca: columnas de sección irregular (Voronoi) que cuelgan más cuanto más adentro, en punta y hacia el centro."""
    edge = top.boundary
    pts = seeds(rng, top, lambda x, y: scale * (0.95 + 0.4 * rng.random() + 0.12 * min(6, edge.distance(Point(x, y)))) if top.covers(Point(x, y)) else None)
    if len(pts) < 3:
        return
    for (px, py), c in voronoi(pts, top.buffer(-0.02)):
        if c.area < 0.06 * scale:
            continue
        ctr = c.centroid
        d = edge.distance(ctr)
        q = edge.interpolate(edge.project(ctr))
        away = Vector((ctr.x - q.x, ctr.y - q.y, 0))
        away = away.normalized() if away.length > 1e-3 else Vector()
        size = math.sqrt(c.area)
        depth = min(cap * (0.85 + 0.3 * rng.random()), deep * (1.1 + 1.5 * (d / scale) ** 1.08 * scale + rng.random() * 1.5 * scale))
        ring = [Vector((x, y, 0)) for x, y in list(c.simplify(0.06).exterior.coords)[:-1]]
        if len(ring) < 3:
            continue
        if not Polygon([v[:2] for v in ring]).exterior.is_ccw:
            ring.reverse()
        # esquinas largas partidas en chaflán
        n = len(ring)
        cut = []
        for i in range(n):
            a, b, e = ring[i - 1], ring[i], ring[(i + 1) % n]
            k = min(0.16 * size, (a - b).length * 0.3, (e - b).length * 0.3)
            if k > 0.05 and n <= 6:
                cut += [b + (a - b).normalized() * k, b + (e - b).normalized() * k]
            else:
                cut.append(b)
        ring, n = cut, len(cut)
        mid = Vector((ctr.x, ctr.y, 0))
        # la cabeza, por debajo de lo más bajo del suelo que tapa (en las cuestas no puede asomar)
        z0 = min(height(v.x, v.y) for v in [*ring, ctr]) - 0.3
        inner = d > 1.7 * scale
        z0 -= 0.9 * scale if inner else 0
        # las del canto siguen el suelo vértice a vértice: en una cuesta no dejan hueco bajo el césped
        # y, si entre dos vértices el suelo se hunde, los dos bajan lo que haga falta para que la arista no asome
        heads = [z0] * n if inner else [height(v.x, v.y) - 0.34 for v in ring]
        if not inner:
            low_by = [0.0] * n
            for i in range(n):
                j = (i + 1) % n
                for t in (0.2, 0.4, 0.6, 0.8):
                    q = ring[i].lerp(ring[j], t)
                    over = mixf(heads[i], heads[j], t) - (height(q.x, q.y) - 0.34)
                    low_by[i], low_by[j] = max(low_by[i], over), max(low_by[j], over)
            heads = [h - k for h, k in zip(heads, low_by)]
        base = lin(rng.choice(ROCK_TOP))
        low = lin(rng.choice(ROCK_LOW))
        k0 = 0.88 + 0.24 * rng.random()
        moss = rng.random() < 0.3
        ts = [0, 0.3 + 0.15 * rng.random(), 0.72 + 0.1 * rng.random(), 1] if not inner else [0, 0.7, 1]
        sc = [1.0, 1.02, 0.8 - 0.12 * rng.random(), 0.34 + 0.2 * rng.random()] if not inner else [1.0, 0.86, 0.36 + 0.2 * rng.random()]
        lean = away * depth * 0.2
        rows = []
        for t, s in zip(ts, sc):
            row = []
            for i, v in enumerate(ring):
                wob = 1 + (rng.random() - 0.5) * (0.1 if t else 0)
                w = mid + (v - mid) * s * wob + lean * t * t + Vector((0, 0, mixf(heads[i], z0, min(1, t * 2.5)) - depth * t + (rng.random() - 0.5) * 0.24 * size * (1 if t else 0)))
                row.append(w)
            rows.append(row)

        def col(v, r):
            down = height(ctr.x, ctr.y) - v.z
            c1 = mix(base, low, smooth(0.8, 6.5 * scale, down))
            if moss:
                c1 = mix(c1, lin(0x6d8a3c), 0.5 * (1 - smooth(0.2, 1.6, down)))
            return shade(c1, k0 * (1.08 if r == 1 else 0.92) * (1 - 0.25 * smooth(2, 9, down)))

        for r in range(len(rows) - 1):
            for i in range(n):
                j = (i + 1) % n
                P = [rows[r + 1][i], rows[r + 1][j], rows[r][j], rows[r][i]]
                f = 0.9 + 0.2 * rng.random()
                acc.face(P, [shade(col(P[0], r + 1), f), shade(col(P[1], r + 1), f), shade(col(P[2], r), f), shade(col(P[3], r), f)])
        acc.face(rows[-1][::-1], shade(low, 0.7 * k0))


# ---------- piezas de obra ----------
def stone_col(rng, k=1.0):
    c = shade(lin(rng.choice(STONE)), k * (0.92 + 0.16 * rng.random()))
    top = mix(c, lin(0x8fa85a), 0.45 if rng.random() < 0.3 else 0.08)
    return lambda i, ctr, n, pts: [shade(top if n.z > 0.6 else c, 1.0) for _ in pts]


PLAIN = [False]  # sillares sin bisel ni tapa de abajo (lo lejano)


def put_stone(acc, rng, M, sx, sy, sz, bevel=0.05, k=1.0, under=False):
    if PLAIN[0]:
        x, y = sx / 2, sy / 2
        v, f = box8([(-x, -y, 0), (x, -y, 0), (x, y, 0), (-x, y, 0), (-x, -y, sz), (x, -y, sz), (x, y, sz), (-x, y, sz)])
        f = f[1:]
    else:
        v, f = stone(rng, sx, sy, sz, bevel)
        if under:
            f.append(tuple(range(7, -1, -1)))
    acc.mesh(v, f, stone_col(rng, k), M)


def pillar(acc, rng, x, y, z, w=0.6, h=2.6, broken=False, rot=0.0, cap=True):
    """Pilar cuadrado de sillares con basa y capitel; roto, sin capitel y con el último sillar partido."""
    put_stone(acc, rng, TRS((x, y, z - 0.5), rot), w * 1.45, w * 1.45, 0.72, 0.06)
    zz, i = z + 0.22, 0
    while zz < z + h - 0.3:
        hh = 0.34 + 0.16 * rng.random()
        put_stone(acc, rng, TRS((x, y, zz), rot + (rng.random() - 0.5) * 0.05), w * (0.98 + 0.05 * rng.random()), w * (0.98 + 0.05 * rng.random()), hh, 0.05)
        zz += hh
    if broken:
        put_stone(acc, rng, TRS((x + 0.04, y, zz), rot + 0.2, 1, (0.18, 0.1)), w * 0.8, w * 0.7, 0.26, 0.09)
        return zz + 0.2
    if cap:
        put_stone(acc, rng, TRS((x, y, zz), rot), w * 1.2, w * 1.2, 0.16, 0.05, under=True)
        put_stone(acc, rng, TRS((x, y, zz + 0.16), rot), w * 1.5, w * 1.5, 0.24, 0.07, under=True)
        put_stone(acc, rng, TRS((x, y, zz + 0.4), rot), w * 1.05, w * 1.05, 0.16, 0.06)
    return zz + 0.56


def column(acc, rng, x, y, z, r=0.26, h=2.4, broken=False):
    """Columna estriada de tambores con basa; rota, acaba en un tambor inclinado."""
    n = 6 if PLAIN[0] else 10
    if PLAIN[0]:
        acc.mesh(*prism(n, r, r * 0.88, h, cap=False), stone_col(rng), TRS((x, y, z)))
        put_stone(acc, rng, TRS((x, y, z + h)), r * 2.9, r * 2.9, 0.36)
        return z + h + 0.36
    put_stone(acc, rng, TRS((x, y, z - 0.45)), r * 2.9, r * 2.9, 0.6, 0.05)
    acc.mesh(*lathe(n, [(r * 1.3, 0), (r * 1.34, 0.08), (r * 1.06, 0.16)]), stone_col(rng), TRS((x, y, z + 0.15)))
    zz = z + 0.3
    while zz < z + h - 0.35:
        hh = 0.42 + 0.2 * rng.random()
        k = r * (1 - 0.12 * (zz - z) / h)
        acc.mesh(*lathe(n, [(k * 0.9, -0.04), (k * 0.96, 0), (k, 0.03), (k * 0.985, hh - 0.03), (k * 0.94, hh), (k * 0.6, hh + 0.004)]), stone_col(rng), TRS((x + (rng.random() - 0.5) * 0.03, y, zz), rng.random()))
        zz += hh
    if broken:
        acc.mesh(*lathe(n, [(r * 0.86, -0.09), (r * 0.9, 0), (r * 0.86, 0.2), (r * 0.5, 0.3), (0, 0.26)]), stone_col(rng), TRS((x, y, zz), rng.random(), 1, (0.12, 0.1)))
        return zz + 0.25
    acc.mesh(*lathe(n, [(r * 0.88, 0), (r * 1.3, 0.16), (r * 1.3, 0.2)]), stone_col(rng), TRS((x, y, zz)))
    put_stone(acc, rng, TRS((x, y, zz + 0.2)), r * 2.9, r * 2.9, 0.16, 0.04, under=True)
    return zz + 0.36


def arch(acc, rng, M, span, spring, depth=0.7, ring=0.62, lost=(), wide=0.9):
    """Arco de medio punto con jambas de sillares, dovelas y clave; `lost`: dovelas caídas. Devuelve el alto."""
    R = span / 2
    for s in (-1, 1):
        zz = -0.5
        while zz < spring - 0.05:
            hh = min(0.36 + 0.16 * rng.random(), spring - zz)
            put_stone(acc, rng, M @ TRS((s * (R + wide / 2), 0, zz)), wide * (0.96 + 0.08 * rng.random()), depth * (0.96 + 0.08 * rng.random()), max(0.12, hh), 0.05)
            zz += hh
        put_stone(acc, rng, M @ TRS((s * (R + wide / 2), 0, spring)), wide * 1.16, depth * 1.2, 0.2, 0.05, under=True)
    n = max(9, int(math.pi * (R + ring / 2) / 0.42) | 1)
    top = spring + 0.2
    for i in range(n):
        if i in lost:
            continue
        a0, a1 = math.pi * i / n + 0.008, math.pi * (i + 1) / n - 0.008
        key = i == n // 2
        r0, r1 = R - (0.06 if key else 0), R + ring * (1.28 if key else 0.94 + 0.12 * rng.random())
        dy = depth / 2 * (1.12 if key else 0.95 + 0.06 * rng.random())
        pt = lambda r, a, y: (r * math.cos(a), y, top + r * math.sin(a))
        b = 0.05
        v = [pt(r0, a0, -dy), pt(r1, a0, -dy), pt(r1, a0, dy), pt(r0, a0, dy), pt(r0, a1, -dy), pt(r1, a1, -dy), pt(r1, a1, dy), pt(r0, a1, dy)]
        # cara de fuera gastada: una tapa metida
        vv, ff = box8([Vector(p) for p in v])
        acc.mesh(vv, ff, stone_col(rng), M)
    return top + R + ring


def banner(acc, M, w, h):
    """Estandarte azul noche con cenefa dorada y un rombo, colgado de su cara (mira hacia -y)."""
    navy, gold = lin(NAVY), lin(GOLD)
    y = -0.03
    P = lambda x, z, d=0.0: M @ Vector((x, y - d + 0.05 * math.sin(z * 4), z))
    rows = 5
    for i in range(rows):
        z0, z1 = -h * i / rows, -h * (i + 1) / rows
        tip = 0.35 * w if i == rows - 1 else 0
        if tip:
            acc.face([P(-w / 2, z1), P(0, z1 - tip), P(0, z0), P(-w / 2, z0)], shade(navy, 0.9))
            acc.face([P(0, z1 - tip), P(w / 2, z1), P(w / 2, z0), P(0, z0)], navy)
        else:
            acc.face([P(-w / 2, z1), P(w / 2, z1), P(w / 2, z0), P(-w / 2, z0)], shade(navy, 1.1 - 0.05 * i))
        for s in (-1, 1):
            a, b = sorted((s * w * 0.5, s * w * 0.42))
            acc.face([P(a, z1, 0.012), P(b, z1, 0.012), P(b, z0, 0.012), P(a, z0, 0.012)], gold)
    c = -h * 0.45
    for r, cc, d in ((0.3, gold, 0.014), (0.18, navy, 0.02), (0.09, gold, 0.026)):
        acc.face([P(0, c - r * w * 1.5, d), P(r * w, c, d), P(0, c + r * w * 1.5, d), P(-r * w, c, d)], cc)


def leaves_on(acc, rng, p, n, spread=0.16, size=0.11):
    """Mata de hojas sueltas alrededor de p (dos triángulos doblados por hoja)."""
    for _ in range(n):
        o = p + Vector(((rng.random() - 0.5), (rng.random() - 0.5), (rng.random() - 0.5) * 0.7)) * 2 * spread
        a, t = rng.random() * TAU, 0.3 + rng.random() * 0.9
        d = Vector((math.cos(a) * math.sin(t), math.sin(a) * math.sin(t), -math.cos(t) * 0.8))
        s = Vector((-math.sin(a), math.cos(a), 0)) * size * 0.45
        L = size * (0.8 + rng.random() * 0.6)
        c = shade(lin(rng.choice(LEAF)), 0.8 + 0.5 * rng.random())
        up = Vector((d.x * 0.4, d.y * 0.4, 1)).normalized()
        acc.face([o, o + d * L * 0.5 + s, o + d * L, o + d * L * 0.5 - s], [shade(c, 0.75), c, shade(c, 1.2), c], None, [up] * 4)


def vine(acc, rng, p, out, length):
    """Hiedra que cuelga desde p por el canto de la isla."""
    n = max(3, int(length / 0.17))
    side = Vector((-out.y, out.x, 0))
    ph = rng.random() * TAU
    path = [p + out * (0.12 - 0.012 * i) + side * 0.07 * math.sin(ph + i * 0.8) + Vector((0, 0, 0.05 - 0.17 * i)) for i in range(n + 1)]
    # el tallo: sin él, las hojas parecen papeles sueltos en el aire
    acc.mesh(*tube(path, 0.016, 3, 0.006), lin(0x4a5a2a))
    for i, q in enumerate(path):
        leaves_on(acc, rng, q, 3 if i < n * 0.6 else 2, 0.075 * (1.15 - 0.5 * i / n), 0.16 * (1.15 - 0.4 * i / n))


def rubble(acc, rng, x, y, z, n=4, r=0.6, s=0.3):
    for _ in range(n):
        a, d, k = rng.random() * TAU, rng.random() * r, s * (0.5 + rng.random())
        put_stone(acc, rng, TRS((x + math.cos(a) * d, y + math.sin(a) * d, z - k * 0.15), rng.random() * 3, 1, ((rng.random() - 0.5) * 0.4, (rng.random() - 0.5) * 0.4)), k * 1.3, k, k * 0.75, 0.06)


# ---------- puentes ----------
def mouths(L, k):
    """Los cuatro machones de un puente: junto a cada boca, por fuera del contorno (no pisan el juego)."""
    a, b = Vector((*k['a'], 0)), Vector((*k['b'], 0))
    d = (b - a).normalized()
    s = Vector((-d.y, d.x, 0))
    out = []
    for q, e in ((a, -1), (b, 1)):
        for u in (-1, 1):
            off = k['w'] / 2 + 0.55
            while L.land.distance(Point((q + d * e * 0.12 + s * u * off)[:2])) < 0.5 and off < 3:
                off += 0.05
            out.append((q + d * e * 0.12 + s * u * off)[:2])
    return out


def bridge(L, k, wood, rope, stones, embers, fires, rng):
    """Puente de tablas colgado de cuerdas. El tablero va a la altura exacta del suelo; la barandilla, en la línea del muro."""
    a, b = Vector((*k['a'], 0)), Vector((*k['b'], 0))
    d = (b - a).normalized()
    s = Vector((-d.y, d.x, 0))
    n_len = (b - a).length
    # el tablero entra 0,3 m en cada isla por debajo del césped
    ends = 0.0
    step = 0.27
    n = int((n_len - 2 * ends) / step)
    step = n_len / n
    H = lambda t: L.ground((a + d * t).x, (a + d * t).y)
    half = k['w'] / 2 + (0.04 if k['rail'] else 0)
    for i in range(n):
        t0, t1 = i * step + 0.011, (i + 1) * step - 0.011
        l, r = half * (0.97 + 0.07 * rng.random()), half * (0.97 + 0.07 * rng.random())
        if not k['rail']:
            l, r = half * (0.98 + 0.12 * rng.random()), half * (0.98 + 0.12 * rng.random())
        z0, z1 = H(t0) - 0.003, H(t1) - 0.003
        c = jit(rng, lin(rng.choice(WOOD)), 0.14)
        P = lambda t, u, z: a + d * t + s * u + Vector((0, 0, z))
        th = 0.075
        v, f = box8([P(t0, -r, z0 - th), P(t0, l, z0 - th), P(t1, l, z1 - th), P(t1, -r, z1 - th), P(t0, -r, z0), P(t0, l, z0), P(t1, l, z1), P(t1, -r, z1)])
        f = [q[::-1] for q in f]
        wood.mesh(v, f, lambda i, ctr, nn, pts, c=c: [c if nn.z > 0.5 else shade(c, 0.6)] * len(pts))
    # largueros
    for u in (-half * 0.72, half * 0.72):
        for i in range(8):
            t0, t1 = n_len * i / 8, n_len * (i + 1) / 8
            p, q = a + d * t0 + s * u + Vector((0, 0, H(t0) - 0.17)), a + d * t1 + s * u + Vector((0, 0, H(t1) - 0.17))
            wood.mesh(*beam(p, q, 0.13, 0.17), shade(lin(WOOD[3]), 0.7))
    # durmientes de piedra: la punta del tablero descansa en la roca de cada isla
    own = random.Random(int(abs(a.x * 100 + b.y * 10)))
    rot = math.atan2(d.y, d.x)
    for t in (0.1, n_len - 0.1):
        q = a + d * t
        put_stone(stones, own, TRS((q.x, q.y, H(t) - 0.66), rot), 0.46, half * 2 - 0.12, 0.46, 0.05, under=True)
    if not k['rail']:
        # tablas rotas que cuelgan de la cuerda por debajo y cabos sueltos
        for i in range(5):
            t = n_len * (0.12 + 0.18 * i)
            u = half * (1.05 if i % 2 else -1.05)
            p = a + d * t + s * u + Vector((0, 0, H(t) - 0.12))
            q = p + Vector((s.x * 0.1 * (1 if u > 0 else -1), s.y * 0.1, -0.5 - 0.4 * rng.random()))
            rope.mesh(*tube([p, q], 0.018, 4), lin(0xb89a68))
            v, f = stone(rng, 0.2, 0.55 + 0.3 * rng.random(), 0.06, 0.01, 0.015)
            wood.mesh(v, [*f, tuple(range(7, -1, -1))], shade(lin(WOOD[1]), 0.85), TRS(q, rng.random() * 3, 1, (0.5, 0.8)))
        # tocones de la barandilla perdida: sobre el vacío, pasado el pilar del muro (en la boca se metían en la piedra)
        for t in (0.5, n_len - 0.5):
            for u in (-1, 1):
                p = a + d * t + s * u * (half + 0.1) + Vector((0, 0, H(t) - 0.36))
                M = TRS(p, 0, 1, (0.06 * u, 0.04))
                wood.mesh(*prism(7, 0.085, 0.07, 0.62), shade(lin(WOOD[3]), 0.9), M)
                rope.mesh(*lathe(7, [(0.08, 0.22), (0.105, 0.24), (0.105, 0.33), (0.08, 0.35)]), lin(0xb89a68), M)
        return
    # barandilla: rodapié que se ve chocar, postes y dos cuerdas en catenaria
    m = max(3, round(n_len / 1.0))
    rail = k['w'] / 2
    for u in (-1, 1):
        tops = []
        for i in range(m + 1):
            t = min(max(n_len * i / m, 0.06), n_len - 0.06)
            p = a + d * t + s * u * rail + Vector((0, 0, H(t)))
            tops.append(p)
            if i in (0, m):
                continue  # en las puntas la cuerda se ata al pilar del muro (es del motor)
            wood.mesh(*prism(7, 0.075, 0.062, 0.82), jit(rng, lin(WOOD[1]), 0.12), TRS(p - Vector((0, 0, 0.26)), rng.random(), 1, ((rng.random() - 0.5) * 0.08, (rng.random() - 0.5) * 0.08)))
            wood.mesh(*lathe(7, [(0.085, 0), (0.085, 0.05), (0, 0.09)]), lin(WOOD[0]), TRS(p + Vector((0, 0, 0.55))))
        for p, q in zip(tops, tops[1:]):
            e = (q - p).normalized() * 0.02
            wood.mesh(*beam(p + e + Vector((0, 0, 0.12)), q - e + Vector((0, 0, 0.12)), 0.11, 0.15), jit(rng, lin(WOOD[2]), 0.12))
            for zz, sag in ((0.5, 0.09), (0.33, 0.06)):
                tie = lambda c: Vector((0, 0, -0.11 if c in (tops[0], tops[-1]) else 0))  # atada a la cara del pilar, no a su tapa
                path = [(p + tie(p)).lerp(q + tie(q), i / 5) + Vector((0, 0, zz - sag * 4 * (i / 5) * (1 - i / 5))) for i in range(6)]
                rope.mesh(*tube(path, 0.02, 4), lin(0xcdb07a))
    # machones de piedra en las bocas, por fuera del paso; dos de cada puente, en diagonal, son antorchas
    for i, (x, y) in enumerate(mouths(L, k)):
        p = Vector((x, y, 0))
        z = L.near(x, y)
        put_stone(stones, rng, TRS((p.x, p.y, z - 0.6), rot), 0.58, 0.58, 1.0, 0.06)
        put_stone(stones, rng, TRS((p.x, p.y, z + 0.4), rot + 0.05), 0.5, 0.5, 0.3, 0.05)
        put_stone(stones, rng, TRS((p.x, p.y, z + 0.7), rot), 0.68, 0.68, 0.14, 0.05, under=True)
        if i in (0, 3):
            torch_bowl(stones, embers, fires, own, Vector((p.x, p.y, z + 0.84)))


# ---------- agua ----------
FALL_LIP = 0.12  # el canto de piedra, delante del punto donde nace el agua


def brink(top, c, d):
    """Punto del canto de una isla suelta yendo desde c hacia d."""
    k = LineString([(c.x, c.y), (c.x + d.x * 60, c.y + d.y * 60)]).intersection(top).length
    return c + d * (k - FALL_LIP)


def fall(acc, foam, p, out, w, top, bottom, rng, reach=0.9):
    """Cascada: sale por el labio, dobla y cae en lámina hasta la bruma; por delante, hebras de espuma."""
    s = Vector((-out.y, out.x, 0))
    H = top - bottom
    prof = [(-0.5, 0.02), (0.0, 0.0), (0.24, -0.08), (0.46, -0.34), (0.62, -0.9)]
    prof += [(0.62 + (reach - 0.62) * (i / 7) ** 0.7, -0.9 - (H - 0.9) * i / 7) for i in range(1, 8)]

    def sheet(A, width, push, cols, phase):
        L = [0.0]
        for q, r in zip(prof, prof[1:]):
            L.append(L[-1] + math.hypot(r[0] - q[0], r[1] - q[1]))
        rows = []
        for (o, z), l in zip(prof, L):
            row = []
            for i in range(cols + 1):
                u = i / cols * 2 - 1
                k = width / 2 * (1 + 0.22 * smooth(1, H, -z)) * u
                bow = 0.12 * (1 - u * u)
                row.append((p + s * (k + 0.05 * math.sin(l * 1.3 + phase + i)) + out * (o + push * smooth(0, 0.6, o + 0.1) + bow) + Vector((0, 0, z)), (i / cols * width * 0.55 + phase, l * 0.22)))
            rows.append(row)
        for r in range(len(rows) - 1):
            fade = lambda q: 1.0
            for i in range(cols):
                P = [rows[r + 1][i], rows[r + 1][i + 1], rows[r][i + 1], rows[r][i]]
                A.face([q[0] for q in P], (1, 1, 1, 1), [q[1] for q in P])
    sheet(acc, w, 0.0, 4, 0.0)
    sheet(foam, w * 0.8, 0.13, 3, 0.37)


def spring_pool(L, water, stones, rng, x, y, z, out, w):
    """Pilón de piedra al borde del que nace la cascada."""
    rot = math.atan2(out.y, out.x) - math.pi / 2
    M = TRS((x, y, z), rot)
    for u in (-1, 1):
        put_stone(stones, rng, M @ TRS((u * (w / 2 + 0.16), -0.44, -0.5)), 0.32, 1.1, 0.75, 0.06)
    for i in range(3):
        put_stone(stones, rng, M @ TRS(((i - 1) * w / 3, -0.98, -0.5)), w / 3 * 0.98, 0.32, 0.8 + 0.1 * rng.random(), 0.06)
    # el labio: una losa bajo la lámina, a ras del canto
    put_stone(stones, rng, M @ TRS((0, FALL_LIP - 0.2, -0.5)), w + 0.1, 0.42, 0.46, 0.03)
    q = [M @ Vector(v) for v in ((-w / 2, -0.85, 0.06), (w / 2, -0.85, 0.06), (w / 2, 0.02, 0.03), (-w / 2, 0.02, 0.03))]
    water.face(q, (1, 1, 1, 1), [(0, 0), (w * 0.4, 0), (w * 0.4, 0.4), (0, 0.4)])


# ---------- texturas y materiales ----------
def make_materials():
    n = 512
    # roca: vetas, grietas y picaduras
    e, v = kit.cells(n, 18, 5, 1.0, 0.45)
    crack = 1 - (1 - (e / 0.03).clip(0, 1)) * 0.4
    h = 0.45 * kit.fbm(n, 4, 6, 11) + 0.35 * v + 0.2 * kit.fbm(n, 24, 3, 17)
    h = h * crack
    rock = kit.image('islas_rock', kit.tint((0.3 + 0.85 * h).clip(0, 1), 0x8c8894, 0xffffff))
    rock_n = kit.image('islas_rock_n', kit.normal_from(h, 9))
    # sillares: piedra clara picada
    h = 0.6 * kit.fbm(n, 6, 6, 31) + 0.4 * kit.fbm(n, 40, 3, 37)
    pits = (kit.fbm(n, 32, 2, 41) < 0.36) * 0.25
    h = h - pits
    block = kit.image('islas_stone', kit.tint((0.45 + 0.75 * h).clip(0, 1), 0xa69c90, 0xffffff))
    block_n = kit.image('islas_stone_n', kit.normal_from(h, 6))
    # césped: brizna corta con motas
    h = 0.5 * kit.fbm(n, 64, 3, 51, 0.8) + 0.5 * kit.fbm(n, 6, 4, 57)
    turf = kit.image('islas_turf', kit.tint((-0.35 + 1.7 * h).clip(0, 1), 0x8fb070, 0xffffff))
    turf_n = kit.image('islas_turf_n', kit.normal_from(kit.fbm(n, 64, 3, 51, 0.8), 3.5))
    # madera: veta a lo largo de V
    y, x = np.mgrid[0:256, 0:256] / 256
    warp = kit.fbm(256, 3, 3, 61)
    h = 0.5 + 0.5 * np.sin((x * 9 + warp * 1.3) * TAU)
    h = 0.55 * h + 0.45 * np.repeat(kit._wrap_noise(256, 64, 67)[:1], 256, 0)
    wood = kit.image('islas_wood', kit.tint((0.3 + 0.7 * h).clip(0, 1), 0xb09a86, 0xffffff))
    # agua que cae: hebras a lo largo de V
    def strands(name, seed, lo, hi, base, tip):
        cols = kit._wrap_noise(256, 32, seed)[:1] * 0.6 + kit._wrap_noise(256, 90, seed + 1)[:1] * 0.4
        run = kit._wrap_noise(256, 6, seed + 2) * 0.55 + kit._wrap_noise(256, 18, seed + 3) * 0.45
        a = (cols.repeat(256, 0) * 0.65 + run * 0.6).clip(0, 1)
        k = ((a - lo) / (hi - lo)).clip(0, 1)
        k = k * k * (3 - 2 * k)
        return k, kit.tint(k, base, tip)
    k, rgb = strands('w', 71, 0.3, 0.85, 0x6fb8ea, 0xffffff)
    water = kit.image('islas_fall', rgb, 0.62 + 0.36 * k)
    k, rgb = strands('f', 81, 0.55, 0.82, 0xe4f5ff, 0xffffff)
    foam = kit.image('islas_foam', rgb, 0.85 * k)
    # estanque: ondas cruzadas
    e, _ = kit.cells(256, 30, 91)
    k = (1 - (e / 0.06).clip(0, 1)) ** 2
    pool = kit.image('islas_pool', kit.tint(k, 0x35b4e6, 0xe8fbff), 0.9 + 0 * k)
    # portal: espiral de luz, transparente hacia el borde
    yy, xx = (np.mgrid[0:256, 0:256] - 127.5) / 128
    r, a = np.hypot(xx, yy), np.arctan2(yy, xx)
    sw = 0.5 + 0.5 * np.sin(a * 3 + 9 * np.sqrt(r) + 2.5 * kit.fbm(256, 5, 3, 95))
    core = np.exp(-(r / 0.42) ** 2)
    k = (0.25 + 0.6 * sw * (0.35 + r) + 0.9 * core).clip(0, 1)
    swirl = kit.image('islas_swirl', kit.tint(k ** 1.3, 0x0038b8, 0xa8f0ff), (0.8 + 0.2 * k) * (1 - ((r - 0.86) / 0.12).clip(0, 1)))
    # runas de la salida: aros y marcas
    ringm = lambda c, w: np.exp(-((r - c) / w) ** 2)
    marks = (np.cos(a * 12) > 0.86) * (r > 0.62) * (r < 0.78) + (np.cos(a * 4 + math.pi / 4) > 0.985) * (r > 0.3) * (r < 0.58)
    k = (ringm(0.9, 0.018) + 0.8 * ringm(0.56, 0.012) + 0.35 * ringm(0.9, 0.07) + marks * 0.9 + 0.1 * (r < 0.9)).clip(0, 1)
    rune = kit.image('islas_rune', kit.tint(k ** 2, 0x0088ff, 0x7fe0ff), k * (r < 0.99))
    P, G = kit.mat_pbr, kit.mat_glow
    return {
        'turf': P('islas_turf', 0.95, turf, turf_n, 0.5),
        'wild': P('islas_wild', 0.95, turf, turf_n, 0.8),
        'rock': P('islas_rock', 0.93, rock, rock_n, 0.9),
        'stone': P('islas_stone', 0.88, block, block_n, 0.8),
        'wood': P('islas_wood', 0.8, wood),
        'rope': P('islas_rope', 0.9),
        'leaf': P('islas_leaf', 0.8, double=True),
        'cloth': P('islas_cloth', 0.75, double=True),
        'crystal': P('islas_crystal', 0.12, emit=0.7, emit_color=0x0c86e8),
        'glow': P('islas_glow', 0.4, emit=1.0, emit_color=0x0a9cf5),
        'fire': P('islas_fire', 0.5, emit=1.7, emit_color=0xff5a14),
        'fall': G('islas_fall', water, 0.35),
        'foam': G('islas_foam', foam, 0.5),
        'pool': G('islas_pool', pool, 0.25),
        'swirl': G('islas_swirl', swirl, 0.75),
        'rune': G('islas_rune', rune, 0.9),
    }


# ---------- escena ----------
def paved_ring(L, acc, rng, cx, cy, radii, count, dark=STONE_DARK):
    """Losas radiales a ras de suelo alrededor de (cx, cy): entre radios `radii`, con junta. Devuelve su planta."""
    R0, R1 = radii[0], radii[-1]
    area = Point(cx, cy).buffer(R1, quad_segs=16).difference(Point(cx, cy).buffer(R0, quad_segs=16) if R0 else Polygon())
    h = L.ground(cx, cy)
    joint = shade(lin(dark), 0.62)
    slabs = []
    for b, (r0, r1) in enumerate(zip(radii, radii[1:])):
        for i in range(count + 4 * b):
            a0, a1 = TAU * i / (count + 4 * b), TAU * (i + 1) / (count + 4 * b)
            g = 0.018
            steps = 3
            inner = [(cx + (r0 + g) * math.cos(a0 + g / r1 + (a1 - a0 - 2 * g / r1) * k / steps), cy + (r0 + g) * math.sin(a0 + g / r1 + (a1 - a0 - 2 * g / r1) * k / steps)) for k in range(steps + 1)]
            outer = [(cx + (r1 - g) * math.cos(a0 + g / r1 + (a1 - a0 - 2 * g / r1) * k / steps), cy + (r1 - g) * math.sin(a0 + g / r1 + (a1 - a0 - 2 * g / r1) * k / steps)) for k in range(steps + 1)]
            slabs.append(Polygon(outer + inner[::-1]))
    area = area.intersection(L.land)
    done = []
    for s in slabs:
        for p in parts(s.intersection(area)):
            c = shade(lin(rng.choice(STONE)), 0.82 + 0.2 * rng.random())
            for t in parts(constrained_delaunay_triangles(p)):
                r = list(t.exterior.coords)[:-1]
                acc.face([Vector((*q, h)) for q in (r if t.exterior.is_ccw else r[::-1])], c)
            done.append(p)
    for p in parts(area.difference(unary_union(done))):
        for t in parts(constrained_delaunay_triangles(p)):
            r = list(t.exterior.coords)[:-1]
            acc.face([Vector((*q, h)) for q in (r if t.exterior.is_ccw else r[::-1])], joint)
    return area


def flat_quad(acc, x, y, z, r):
    acc.face([Vector((x - r, y - r, z)), Vector((x + r, y - r, z)), Vector((x + r, y + r, z)), Vector((x - r, y + r, z))], (1, 1, 1, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])


def portal(M, rng, x, y, z, rot):
    """Portal de la salida: aro de sillares sobre dos escalones, remolino de luz que gira y cristales en el aro."""
    st, gl = M['A']['stone'], M['A']['glow']
    T = TRS((x, y, z), rot)
    for i, (w, dd, h) in enumerate(((4.0, 1.9, 0.18), (3.2, 1.35, 0.18))):
        for k in range(4):
            put_stone(st, rng, T @ TRS(((k - 1.5) * w / 4, 0, 0.18 * i - (0.06 if i else 0.45))), w / 4 * 0.985, dd, h + (0.06 if i else 0.45), 0.04)
    R, n, c = 1.42, 15, 0.36 + 1.72
    for i in range(n):
        a0, a1 = TAU * i / n + 0.012, TAU * (i + 1) / n - 0.012
        r1 = R + (0.52 if i % 5 == 0 else 0.42 + 0.05 * rng.random())
        dy = 0.32 if i % 5 == 0 else 0.26
        pt = lambda r, a, yy: Vector((r * math.cos(a), yy, c + r * math.sin(a)))
        v = [pt(R, a0, -dy), pt(r1, a0, -dy), pt(r1, a0, dy), pt(R, a0, dy), pt(R, a1, -dy), pt(r1, a1, -dy), pt(r1, a1, dy), pt(R, a1, dy)]
        st.mesh(*box8(v), stone_col(rng), T)
        if i % 5 == 0:
            am = (a0 + a1) / 2
            for s in (-1, 1):
                gl.mesh(*gem(0.09, 0.16, 0.16, 5), lin(CYAN), T @ TRS((R * math.cos(am) * 1.17, s * 0.34, c + R * math.sin(am) * 1.17), 0))
    # filo de luz por dentro del aro
    gl.mesh(*tube([(math.cos(TAU * i / 28) * (R - 0.03), 0, c + math.sin(TAU * i / 28) * (R - 0.03)) for i in range(29)], 0.035, 5), lin(CYAN), T)
    for s in (-1, 1):
        put_stone(st, rng, T @ TRS((s * 1.75, 0, 0.1)), 0.7, 0.9, 0.95, 0.07)
        put_stone(st, rng, T @ TRS((s * 1.72, 0, 1.05)), 0.5, 0.7, 0.4, 0.07)
    # el remolino: un disco que gira sobre su eje (el nodo anim_spin gira sobre su Z)
    disc = Acc()
    k = 28
    rr = R * 1.02
    ring = [(rr * math.cos(TAU * i / k), rr * math.sin(TAU * i / k)) for i in range(k)]
    # el eje de giro del motor (Z local de three) es -Y de Blender: el disco va en el plano XZ
    uv = lambda q: (0.5 + q[0] / rr / 2, 0.5 + q[1] / rr / 2)
    for i in range(k):
        q, r = ring[i], ring[(i + 1) % k]
        disc.face([Vector((0, 0, 0)), Vector((q[0], 0, q[1])), Vector((r[0], 0, r[1]))], (1, 1, 1, 1), [(0.5, 0.5), uv(q), uv(r)])
    ob = disc.build('nocast_anim_spin_portal', M['swirl'])
    ob.location = T @ Vector((0, 0, c))
    ob.rotation_euler = T.to_3x3().to_euler()


def fountain(L, M, rng):
    """Fuente del cristal: el vaso (el muro de fuera es del motor), agua, pedestal con surtidores y el cristal flotando."""
    x, y = 0.0, 0.5
    z = L.ground(x + 2.2, y)
    st, gl = M['A']['stone'], M['A']['glow']
    st.mesh(*lathe(16, [(1.46, 0.05), (1.46, 0.3), (1.2, 0.3), (1.2, 0.1)]), stone_col(rng), TRS((x, y, z), 0.2))
    M['A']['pool'].mesh(*lathe(16, [(1.22, 0.2), (0, 0.205)]), (1, 1, 1, 1), TRS((x, y, z), 0.2))
    st.mesh(*lathe(8, [(0.74, 0.0), (0.74, 0.34), (0.66, 0.4), (0.5, 0.42), (0.42, 0.78), (0.36, 0.95), (0.62, 1.05), (0.68, 1.12), (0.68, 1.2), (0.5, 1.2), (0.4, 1.1), (0, 1.1)]), stone_col(rng), TRS((x, y, z), 0.39))
    gl.mesh(*lathe(8, [(0.5, 1.13), (0, 1.16)]), lin(CYAN), TRS((x, y, z), 0.39))
    for i in range(4):
        a = TAU * i / 4 + 0.39
        gl.mesh(*gem(0.07, 0.12, 0.34, 5), lin(CYAN), TRS((x + 0.6 * math.cos(a), y + 0.6 * math.sin(a), z + 1.26), a, 1, (0.0, 0.25)))
        # surtidor: un hilo de agua del pedestal al vaso
        M['A']['foam'].mesh(*tube([(x + math.cos(a + 0.39) * r, y + math.sin(a + 0.39) * r, z + h) for r, h in ((0.62, 1.1), (0.78, 1.12), (0.92, 0.95), (1.0, 0.6), (1.04, 0.2))], 0.05, 4), (1, 1, 1, 1))
    # el cristal: sube, baja y gira
    c = Acc()
    facets = [0x6fd8ff, 0x22a8f0, 0xa8ecff, 0x1286dc, 0x4cc4ff, 0x1c9ae8]

    def tone(i, ctr, n, pts):
        base = lin(facets[i % 6])
        return [mix(base, lin(0xffffff), 0.35 * smooth(0.6, 1.4, p.z)) for p in pts]
    c.mesh(*gem(0.52, 1.05, 1.35, 6, 0.36, 0.44), tone)
    top = kit.pivot('anim_bob_cristal', (x, y, z + 2.75), {'bob_amp': 0.12, 'bob_period': 5.0})
    turn = kit.pivot('anim_orbit_cristal', (0, 0, 0), {'orbit_speed': 0.35}, top)
    ob = c.build('nocast_vis_crystal', M['crystal'])
    ob.parent = turn
    ob.location = (0, 0, 0)
    s = Acc()
    for i in range(5):
        a = TAU * i / 5
        s.mesh(*gem(0.09, 0.2, 0.26, 5), lin(0x8feaff), TRS((math.cos(a) * 0.95, math.sin(a) * 0.95, 0.25 * math.sin(i * 2.1)), a, 0.8 + 0.4 * rng.random()))
    ring = kit.pivot('anim_orbit_lascas', (0, 0, -0.1), {'orbit_speed': -0.6}, top)
    ob = s.build('nocast_vis_shards', M['crystal'])
    ob.parent = ring
    ob.location = (0, 0, 0)


def temple(M, rng, x, y, z, rot, s=1.0):
    """Templete: dos escalones, cuatro columnas, dintel y frontón partido, con un brasero encendido delante."""
    st = M['A']['stone']
    T = TRS((x, y, z), rot, s)
    for i, (w, d) in enumerate(((4.4, 3.4), (3.9, 2.9))):
        for a in range(4):
            for b in range(2):
                put_stone(st, rng, T @ TRS(((a - 1.5) * w / 4, (b - 0.5) * d / 2, 0.22 * i - (0.1 if i else 0.45))), w / 4 * 0.985, d / 2 * 0.985, 0.32 if i else 0.67, 0.05)
    for a in range(4):
        for b in (-1, 1):
            if (a, b) == (3, 1):
                continue
            sub = Acc(st.rep)
            column(sub, rng, 0, 0, 0, 0.2, 2.2, broken=(a, b) == (2, 1))
            for f, c, u in zip(sub.f, sub.c, sub.uv):
                st.face([T @ (sub.v[k] + Vector(((a - 1.5) * 1.1, b * 1.1, 0.44))) for k in f], c, u)
    top = 0.44 + 2.36
    for b in (-1, 1):
        for a in range(3):
            if (a, b) != (2, 1):
                put_stone(st, rng, T @ TRS(((a - 1) * 1.28, b * 1.1, top)), 1.27, 0.5, 0.34, 0.05, under=True)
    # frontón: hiladas que se estrechan
    for i, w in enumerate((3.7, 2.7, 1.7, 0.7)):
        put_stone(st, rng, T @ TRS((0, -1.1, top + 0.34 + 0.26 * i)), w, 0.52, 0.26, 0.05)
    for a in (-1.95, 1.95):
        brazier(M, rng, T @ Vector((a * 1.15, -2.0, 0)), 0.8 * s)


def coals(stones, embers, fires, rng, p, r, s):
    """Brasas en un cuenco de radio r y, encima, la llama: la dibuja el motor (fuegoModelo.js) donde diga `fires`."""
    for i in range(7):
        a = TAU * i / 7 + rng.random() * 0.4
        d = r * (0.62 if i else 0)
        at = TRS(p + Vector((math.cos(a) * d, math.sin(a) * d, -0.01 * s)), rng.random() * 3, s, (rng.random() * 0.5, rng.random() * 0.5))
        if i % 3 == 1:
            stones.mesh(*gem(0.085, 0.05, 0.06, 5), lin(0x2c2622), at)
        else:
            embers.mesh(*gem(0.08, 0.05, 0.055, 5), lin(rng.choice([0xff7a22, 0xff9a3a, 0xe8480e])), at)
    fires.append([round(p.x, 2), round(p.z, 3), round(-p.y, 2), round(s, 2)])


def torch_bowl(stones, embers, fires, rng, p, s=0.8):
    """Antorcha de piedra: cuenco sobre un pilar o un machón (p, su cara de arriba)."""
    stones.mesh(*lathe(8, [(0.2, -0.02), (0.16, 0.06), (0.2, 0.12), (0.31, 0.26), (0.33, 0.33), (0.26, 0.33), (0.22, 0.24), (0, 0.24)]), stone_col(rng, 0.85), TRS(p, 0.39, s))
    coals(stones, embers, fires, rng, p + Vector((0, 0, 0.27)) * s, 0.2 * s, s)


def brazier(M, rng, p, s=1.0):
    """Antorcha de piedra de pie: basa, fuste, anillo y cuenco con brasas."""
    st, own = M['A']['stone'], random.Random(int(abs(p.x * 97 + p.y * 31)))
    put_stone(st, own, TRS(p + Vector((0, 0, -0.35)) * s, 0.0, s), 0.56, 0.56, 0.45, 0.05)
    st.mesh(*lathe(8, [(0.21, 0.08), (0.2, 0.16), (0.12, 0.24), (0.105, 0.52), (0.16, 0.55), (0.16, 0.6), (0.12, 0.63), (0.31, 0.8), (0.34, 0.9), (0.27, 0.9), (0.22, 0.79), (0, 0.79)]), stone_col(own, 0.85), TRS(p, 0.39, s))
    coals(st, M['A']['fire'], M['fires'], own, p + Vector((0, 0, 0.82)) * s, 0.21 * s, s)


def far_tree(leaf, wood, rng, x, y, z, s, hue):
    """Árbol de isla lejana: tronco y copa de cuatro racimos."""
    wood.mesh(*prism(4, 0.16 * s, 0.09 * s, 1.6 * s, cap=False), lin(0x6b4a30), TRS((x, y, z - 0.1)))
    a0, hue = rng.random() * TAU, lin(hue)
    clumps = [(Vector((x, y, z + 2.45 * s)), 0.85 * s)]
    for i in range(3):
        a = a0 + TAU * i / 3
        clumps.append((Vector((x + math.cos(a) * 0.7 * s, y + math.sin(a) * 0.7 * s, z + (1.6 + 0.4 * rng.random()) * s)), (0.66 + 0.16 * rng.random()) * s))
    sub = Acc()
    foliage(sub, rng, clumps, 26, 0.5 * s)
    for f, c, n in zip(sub.f, sub.c, sub.n):
        leaf.face([sub.v[k] for k in f], [(q[0] * hue[0] * 1.15, q[1] * hue[1] * 1.15, q[2] * hue[2] * 1.15, 1) for q in c], None, n)


def ico():
    """Icosaedro de radio 1."""
    g = (1 + math.sqrt(5)) / 2
    v = [Vector(q).normalized() for q in ((-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1))]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    return v, f


def foliage(acc, rng, clumps, leaves, size):
    """Copa: por cada racimo (centro, radio) un corazón oscuro y hojas sueltas por fuera. En gris: el color lo pone el motor."""
    mid = sum((c for c, _ in clumps), Vector()) / len(clumps)
    lo, hi = min(c.z - r for c, r in clumps), max(c.z + r for c, r in clumps)
    light = lambda p, n: 0.56 + 0.36 * smooth(lo, hi, p.z) + 0.12 * max(-0.4, n.z)
    gray = lambda k: (min(1, k), min(1, k), min(1, k), 1.0)
    v, f = ico()
    for c, r in clumps:
        for q in f:
            P = [c + Vector((v[k].x, v[k].y, v[k].z * 0.86)) * r * 0.84 for k in q]
            acc.face(P, [gray(0.7 * light(x, (x - c).normalized())) for x in P], None, [((x - c).normalized() + (x - mid).normalized() * 0.6 + Vector((0, 0, 0.4))).normalized() for x in P])
        n = int(leaves * (r / clumps[0][1]) ** 2)
        for i in range(n):
            # reparto en espiral sobre la esfera, con algo de desorden
            z = 1 - 2 * (i + 0.5) / n
            a = i * 2.39996 + rng.random() * 0.5
            k = math.sqrt(1 - z * z)
            d = Vector((k * math.cos(a), k * math.sin(a), z))
            o = c + Vector((d.x, d.y, d.z * 0.86)) * r * (0.9 + 0.16 * rng.random())
            if any((o - c2).length < r2 * 0.8 for c2, r2 in clumps if c2 is not c):
                continue
            side = d.cross(Vector((rng.random() - 0.5, rng.random() - 0.5, rng.random() - 0.5))).normalized()
            tip = (d.cross(side) + d * (0.25 + 0.5 * rng.random()) + Vector((0, 0, -0.35))).normalized()
            s = size * (0.75 + 0.5 * rng.random())
            nn = (d + (o - mid).normalized() * 0.7 + Vector((0, 0, 0.55))).normalized()
            g = light(o, d) * (0.86 + 0.3 * rng.random())
            acc.face([o, o + tip * s * 0.45 + side * s * 0.36, o + tip * s, o + tip * s * 0.45 - side * s * 0.36], [gray(g * 0.86), gray(g), gray(g * 1.16), gray(g)], None, [nn] * 4)


def prototypes(M, rng):
    """Árboles y arbustos tipo, en el origen y de unos 2,6 m y 0,9 m: el motor los repite (instancias) donde dice `flora`."""
    for name, wide, tall in (('a', 1.0, 1.0), ('b', 1.25, 0.82)):
        wood, leaf = Acc(0.9), Acc()
        lean = Vector((0.12, 0.05, 0))
        trunk = [Vector((0, 0, -0.15)), Vector((0.02, 0.03, 0.4)), Vector((-0.05, 0.02, 0.85)) + lean, Vector((0, 0, 1.35 * tall)) + lean]
        wood.mesh(*tube(trunk, 0.17, 7, 0.09), lin(0x7d5a3c))
        for i in range(5):
            a = TAU * i / 5
            wood.mesh(*tube([Vector((0, 0, 0.12)), Vector((math.cos(a) * 0.2, math.sin(a) * 0.2, 0.02)), Vector((math.cos(a) * 0.36, math.sin(a) * 0.36, -0.12))], 0.08, 4, 0.02), lin(0x6e4e34))
        clumps = [(Vector((0, 0, 1.95 * tall)) + lean, 0.72)]
        n = 6
        for i in range(n):
            a = TAU * i / n + 0.4 * rng.random()
            c = Vector((math.cos(a) * 0.74 * wide, math.sin(a) * 0.74 * wide, (1.5 + 0.34 * rng.random()) * tall)) + lean
            clumps.append((c, 0.46 + 0.12 * rng.random()))
            wood.mesh(*tube([trunk[2] + Vector((0, 0, 0.1)), (trunk[2] + c) / 2 + Vector((0, 0, -0.06)), c], 0.07, 4, 0.03), lin(0x735238))
        clumps.append((Vector((0.2 * wide, -0.15, 2.35 * tall)) + lean, 0.5))
        foliage(leaf, rng, clumps, 170, 0.165)
        wood.build(f'nocast_proto_tree_{name}_wood', M['wood'])
        leaf.build(f'nocast_proto_tree_{name}_leaf', M['leaf'])
    for name, spread in (('a', 0.3), ('b', 0.42)):
        leaf = Acc()
        clumps = [(Vector((0, 0, 0.36)), 0.34)]
        for i in range(4):
            a = TAU * i / 4 + rng.random()
            clumps.append((Vector((math.cos(a) * spread, math.sin(a) * spread, 0.2 + 0.08 * rng.random())), 0.22 + 0.08 * rng.random()))
        foliage(leaf, rng, clumps, 60, 0.13)
        leaf.build(f'nocast_proto_bush_{name}_leaf', M['leaf'])


def islet(rng, r, squash=1.0, n=26):
    """Planta irregular de una isla suelta."""
    ph = [rng.random() * TAU for _ in range(4)]
    pts = []
    for i in range(n):
        a = TAU * i / n
        k = 1 + 0.16 * math.sin(a * 2 + ph[0]) + 0.12 * math.sin(a * 3 + ph[1]) + 0.08 * math.sin(a * 5 + ph[2])
        pts.append((r * k * math.cos(a), r * k * math.sin(a) * squash))
    return Polygon(pts)


def loose_island(M, rng, x, y, z, r, detail=1.0, squash=1.0):
    """Isla suelta (de adorno): césped abombado, faldón y roca. Devuelve la altura del suelo y la planta."""
    from shapely.affinity import translate
    top = translate(islet(rng, r, squash), x, y)
    edge = top.boundary
    height = lambda px, py: z + 0.22 * r * 0.3 * smooth(0, r * 0.9, edge.distance(Point(px, py))) + 0.1 * noise.noise(Vector((px * 0.6, py * 0.6, z)))
    acc = M['A']['wild']
    # suelo: anillos de la planta hacia el centro
    ring = list(top.exterior.coords)[:-1]
    if not top.exterior.is_ccw:
        ring.reverse()
    c = top.centroid
    prev = None
    for k in (1, 0.86, 0.6, 0.3, 0):
        row = [(c.x + (px - c.x) * k, c.y + (py - c.y) * k) for px, py in ring]
        if prev:
            for i in range(len(ring)):
                j = (i + 1) % len(ring)
                q = [prev[i], prev[j], row[j], row[i]] if k else [prev[i], prev[j], row[0]]
                acc.face([Vector((*p, height(*p) if edge.distance(Point(p)) > 0.02 else z)) for p in q],
                         [mix(lin(WILD[1]), lin(WILD[3]), pattern(*p)) for p in q], [(p[0] / acc.rep, p[1] / acc.rep) for p in q], [Vector((0, 0, 1))] * len(q))
        prev = row
    skirt(ring_edges(top.exterior, z), acc, max(0.34, r / 7))
    rock_columns(top, lambda px, py: z, M['A']['rock'], rng, max(1.2, r / 2.6), 1.0, r * 2.2)
    return height, top


# árboles junto al recorrido: x, y, escala, paleta (0 verde, 1 turquesa, 2 rosa)
TREES = [
    (-18.0, -15.4, 1.9, 0), (-7.7, -15.0, 1.2, 0), (-17.9, 1.9, 1.7, 2), (-8.5, 4.1, 1.45, 1), (-6.7, 5.2, 1.7, 0),
    (-8.0, 4.6, 1.3, 2), (17.6, -5.2, 1.4, 1), (8.9, -13.4, 1.6, 0), (17.7, -11.3, 1.5, 2), (7.2, 17.0, 1.4, 1),
    (18.7, 15.9, 2.0, 0), (-1.3, 12.6, 1.55, 2), (1.0, 16.3, 1.2, 0), (17.2, 3.9, 1.35, 0),
]
# cascadas: borde de la isla (x, y), hacia dónde caen y ancho
FALLS = [(-0.7, -6.35, (0.05, -1), 1.9), (17.5, -8.0, (1, 0.05), 1.7), (13.2, -13.35, (0.3, -0.95), 1.3), (18.3, 12.4, (0.97, -0.2), 1.4)]
# columnas sueltas: x, y, alto, rota
COLUMNS = [
    (-17.2, -0.9, 2.4, False), (-17.0, -2.6, 1.3, True), (-15.9, 3.6, 1.7, True),
    (-6.1, 3.1, 2.7, False), (-4.9, 4.9, 2.7, False), (-3.3, 6.2, 2.7, False), (-1.4, 6.9, 2.7, False), (0.5, 7.0, 1.5, True),
    (15.6, 1.9, 1.2, True), (16.6, 5.4, 1.9, True), (10.4, -13.2, 1.5, True), (7.3, -10.6, 1.8, True),
]
PORTAL = (-17.6, -11.0, math.radians(61))
GATE = (-12.5, -9.0)
ARCH = (13.2, 19.6)
TEMPLE = (-12.5, 5.9)
# islas sueltas de adorno cerca del recorrido: x, y, z, radio, árbol (escala, paleta) o None, cascada
NEAR = [
    (-20.8, 7.6, 1.6, 2.3, (1.3, 0), True), (-6.2, 11.6, 0.4, 2.5, (1.6, 1), True), (-3.4, -11.6, -2.2, 2.0, (1.3, 2), False),
    (3.2, -15.6, -4.0, 1.5, None, False), (7.9, 1.3, -3.4, 1.1, None, False), (21.6, 0.2, 2.4, 1.9, (1.2, 0), False), (22.4, -15.0, -2.4, 2.0, (1.4, 0), False),
]
# lejanas: ángulo (grados, 90 = norte), distancia, z, radio, con templo
FAR = [
    (112, 62, 5, 7.5, True), (84, 88, 13, 9, False), (61, 60, 2, 6, False), (38, 80, 8, 8.5, True), (140, 84, 11, 8, False),
    (12, 58, -1, 6, False), (172, 70, 3, 7, False), (215, 74, 7, 8, True), (268, 66, -2, 7, False), (318, 72, 5, 7.5, False), (98, 128, 20, 12, True),
]


def build_all(L, M, rng):
    A = M['A']
    st, wood, rope, leaf = A['stone'], A['wood'], A['rope'], A['leaf']
    spots = [(x, y, 0.45 + 0.35 * s) for x, y, s, _ in TREES]
    spots += [(x - n[0] * 0.55, y - n[1] * 0.55, 0.55 + w * 0.4) for x, y, n, w in FALLS]
    spots += [(x, y, 0.35) for x, y, _, _ in COLUMNS]
    spots += [(PORTAL[0], PORTAL[1], 2.0), (PORTAL[0] + 1.2, PORTAL[1] - 0.6, 1.8), (GATE[0] - 2.3, GATE[1], 0.6), (GATE[0] + 2.3, GATE[1], 0.6)]
    spots += [(TEMPLE[0], TEMPLE[1], 2.5), (TEMPLE[0], TEMPLE[1] - 1.6, 2.2)]
    spots += [(ARCH[0] + d, ARCH[1] + e, r) for d, e, r in ((-2.3, 0, 0.9), (0, 0, 1.0), (2.3, 0, 0.9), (-4.3, -0.9, 0.7), (4.3, -1.2, 0.7))]
    for k in L.decks:
        if k['rail']:
            spots += [(x, y, 0.2) for x, y in mouths(L, k)]
    top = island_top(L, rng, spots)
    edge = top.boundary
    print('islas', len(parts(top)), 'area', round(top.area))
    for x, y, *_ in [*TREES, *COLUMNS]:
        if not top.covers(Point(x, y).buffer(0.2)):
            print('AVISO: sin suelo bajo la pieza de', x, y)

    # --- suelo ---
    cx, cy = 0.0, 0.5
    paving = unary_union([
        paved_ring(L, st, rng, cx, cy, [1.3, 1.95, 2.5], 18),
        paved_ring(L, st, rng, L.tee[0], L.tee[1], [0.0, 0.42, 0.95, 1.5], 9),
    ])
    lay_turf(L, top, A['turf'], rng, paving)
    rim_z = lambda x, y: L.near(x, y) - 0.05
    lip = lambda x, y: rim_z(x, y) - (0.16 if not L.land.buffer(0.02).covers(Point(x, y)) else -0.05)
    tall = [f for f in A['turf'].f if max(A['turf'].v[k].z for k in f) - min(A['turf'].v[k].z for k in f) > 0.5]
    print('paredes de cesped', len(tall), [[tuple(round(c, 2) for c in A["turf"].v[k]) for k in f] for f in tall[:6]])
    skirt(rim_edges(A['turf'], top), A['wild'])
    for p in parts(top):
        rock_columns(p, lambda x, y: L.near(x, y), A['rock'], rng, 1.0, 1.0, 8.5)
    # aro de luz de la salida
    flat_quad(A['rune'], L.tee[0], L.tee[1], L.ground(*L.tee) + 0.012, 1.42)

    # --- puentes ---
    for k in L.decks:
        bridge(L, k, wood, rope, st, A['fire'], M['fires'], rng)

    # --- piezas ---
    portal(M, rng, PORTAL[0], PORTAL[1], rim_z(PORTAL[0], PORTAL[1]) + 0.05, PORTAL[2])
    fountain(L, M, rng)
    temple(M, rng, TEMPLE[0], TEMPLE[1], rim_z(*TEMPLE) + 0.05, 0)
    zg = L.ground(GATE[0], GATE[1])
    arch(st, rng, TRS((GATE[0], GATE[1], zg)), 3.7, 2.1, 0.75, 0.55, lost=(3,), wide=0.8)
    za = rim_z(*ARCH)
    ha = arch(st, rng, TRS((ARCH[0], ARCH[1], za)), 3.5, 2.5, 1.05, 0.72, wide=1.15)
    for s, dy in ((-4.3, -0.9), (4.3, -1.2)):
        x, y = ARCH[0] + s, ARCH[1] + dy
        z = rim_z(x, y)
        pillar(st, rng, x, y, z, 0.8, 4.2)
        banner(A['cloth'], TRS((x, y - 0.42, z + 3.55)), 0.62, 2.1)
    zm = rim_z(3.3, 15.4)
    arch(st, rng, TRS((3.3, 15.6, zm), 0.1), 1.5, 1.3, 0.55, 0.42, lost=(5, 6, 7, 8), wide=0.55)
    for x, y, h, broken in COLUMNS:
        column(st, rng, x, y, rim_z(x, y), 0.25, h, broken)
        if broken:
            rubble(st, rng, x + 0.3, y + 0.2, rim_z(x, y), 2, 0.5, 0.2)
    # dinteles de la columnata del cristal
    line = [c for c in COLUMNS[3:7]]
    for (x0, y0, h0, _), (x1, y1, _, _) in list(zip(line, line[1:]))[:3]:
        z = rim_z(x0, y0) + 2.95
        d = math.hypot(x1 - x0, y1 - y0)
        put_stone(st, rng, TRS(((x0 + x1) / 2, (y0 + y1) / 2, z), math.atan2(y1 - y0, x1 - x0)), d * 0.985, 0.5, 0.34, 0.05, under=True)
        put_stone(st, rng, TRS(((x0 + x1) / 2, (y0 + y1) / 2, z + 0.34), math.atan2(y1 - y0, x1 - x0)), d * 1.0, 0.66, 0.16, 0.04, under=True)
    # cascadas del recorrido
    for x, y, n, w in FALLS:
        n = Vector((*n, 0)).normalized()
        z = rim_z(x - n.x, y - n.y) + 0.12
        spring_pool(L, A['pool'], st, rng, x, y, z, n, w)
        fall(A['fall'], A['foam'], Vector((x, y, z)), n, w, z, -13.5, rng)

    # el agua no puede cruzar la isla: por debajo del césped, ningún vértice dentro de la planta
    inside = [v for k in ('fall', 'foam') for v in A[k].v if v.z < -0.1 + min(L.near(v.x, v.y), 9) - 0.3 and top.covers(Point(v.x, v.y))]
    print('agua dentro de la roca', len(inside), [tuple(round(c, 2) for c in v) for v in inside[:4]])

    # --- islas sueltas ---
    flora = {'trees': [], 'shrubs': [], 'grass': [], 'flowers': []}
    g = lambda x, y, z, *r: [round(x, 2), round(z, 3), round(-y, 2), *[round(v, 2) for v in r]]
    for x, y, z, r, tree, water in NEAR:
        h, plan = loose_island(M, rng, x, y, z, r)
        if tree:
            flora['trees'].append(g(x - r * 0.25, y + r * 0.2, h(x - r * 0.25, y + r * 0.2) - 0.05, tree[0], tree[1]))
        if water:
            o = Vector((0.2, -1, 0)).normalized()
            p = brink(plan, Vector((x + r * 0.2, y, 0)), o)
            spring_pool(L, A['pool'], st, rng, p.x, p.y, z + 0.14, o, 0.76)
            fall(A['fall'], A['foam'], Vector((p.x, p.y, z + 0.14)), o, 0.7, z + 0.14, -13.5, rng)
            column(st, rng, x + r * 0.45, y + r * 0.3, z + 0.1, 0.2, 1.9)
            column(st, rng, x + r * 0.1, y + r * 0.62, z + 0.1, 0.2, 1.3, True)
        elif tree:
            column(st, rng, x + r * 0.42, y - r * 0.1, z + 0.1, 0.18, 1.1, True)
        for _ in range(int(r * r * 2.2)):
            a, d = rng.random() * TAU, r * 0.75 * math.sqrt(rng.random())
            px, py = x + math.cos(a) * d, y + math.sin(a) * d
            flora['grass'].append(g(px, py, h(px, py), 0.8 + 0.5 * rng.random()))
        for _ in range(2):
            a = rng.random() * TAU
            px, py = x + math.cos(a) * r * 0.6, y + math.sin(a) * r * 0.6
            flora['shrubs'].append(g(px, py, h(px, py) - 0.03, 0.45 + 0.3 * rng.random()))
    for ang, dist, z, r, ruin in FAR:
        x, y = math.cos(math.radians(ang)) * dist, math.sin(math.radians(ang)) * dist
        _, plan = loose_island(M, rng, x, y, z, r, squash=0.8)
        for i in range(5):
            a = rng.random() * TAU
            d = r * (0.35 + 0.35 * rng.random())
            far_tree(A['far'], A['far'], rng, x + math.cos(a) * d, y + math.sin(a) * d * 0.8, z + 0.02 * r, r * 0.2 * (0.8 + 0.5 * rng.random()), [0x4f9a34, 0x62ad3a, 0x3f8a3a, 0xd98ab8 if ruin else 0x58a83a][i % 4])
        if ruin:
            PLAIN[0] = True
            temple(M, rng, x, y, z + 0.2, math.radians(ang - 90 + 180), r * 0.2)
            PLAIN[0] = False
        o = Vector((-x, -y, 0)).normalized()
        side = Vector((-o.y, o.x, 0))
        p = brink(plan, Vector((x, y, 0)) + side * r * 0.2, o)
        p.z = z + 0.14
        fall(A['fall_far'], A['foam_far'], p, o, r * 0.24, z, -14, rng, 1.6)

    # --- plantas del borde ---
    keep = unary_union([Point(x, y).buffer(r) for x, y, r in (
        (TEMPLE[0], TEMPLE[1], 2.6), (PORTAL[0], PORTAL[1], 1.9), (GATE[0] - 2.3, GATE[1], 0.6), (GATE[0] + 2.3, GATE[1], 0.6), (3.3, 15.6, 1.1),
        (ARCH[0] - 2.3, ARCH[1], 0.9), (ARCH[0] + 2.3, ARCH[1], 0.9), (ARCH[0] - 4.3, ARCH[1] - 0.9, 0.7), (ARCH[0] + 4.3, ARCH[1] - 1.2, 0.7),
        *[(x, y, 0.45) for x, y, _, _ in COLUMNS], *[(x - n[0] * 0.5, y - n[1] * 0.5, w * 0.62) for x, y, n, w in FALLS])])
    keep = keep.union(L.deck_area.buffer(0.55)).union(unary_union([fall_plan(*f)[0].buffer(0.3) for f in FALLS]))
    rim = top.difference(L.outline.buffer(0.2)).difference(keep)
    for x, y, s, hue in TREES:
        flora['trees'].append(g(x, y, rim_z(x, y) - 0.05, s, hue))
    bush = seeds(rng, rim, lambda x, y: (0.95 + 0.5 * rng.random()) if rim.covers(Point(x, y)) and edge.distance(Point(x, y)) > 0.16 else None)
    for x, y in bush:
        dist = L.outline.distance(Point(x, y))
        flora['shrubs'].append(g(x, y, rim_z(x, y) - 0.06, min(0.75, 0.3 + 0.45 * dist) * (0.8 + 0.4 * rng.random())))
    tufts = seeds(rng, rim, lambda x, y: 0.3 if rim.covers(Point(x, y)) else None, 26000)
    for x, y in tufts:
        flora['grass'].append(g(x, y, rim_z(x, y) - 0.03, 0.55 + 0.45 * rng.random()))
    bloom = seeds(rng, rim, lambda x, y: 0.26 if rim.covers(Point(x, y)) and pattern(x, y, 0.45) > 0.52 else None, 9000)
    for x, y in bloom:
        flora['flowers'].append(g(x, y, rim_z(x, y) - 0.03, 0.8 + 0.5 * rng.random()))
    # hiedra por el canto
    vines = A['vines']
    for poly in parts(top):
        for ring in (poly.exterior, *poly.interiors):
            n = int(ring.length / 1.2)
            for i in range(n):
                if rng.random() < 0.35:
                    continue
                p = ring.interpolate((i + rng.random() * 0.6) / n, normalized=True)
                q = ring.interpolate((i + rng.random() * 0.6) / n + 0.002, normalized=True)
                d = Vector((q.x - p.x, q.y - p.y, 0))
                if d.length < 1e-4 or L.deck_area.buffer(0.3).covers(Point(p.x, p.y)):
                    continue
                o = Vector((d.y, -d.x, 0)).normalized()
                if top.covers(Point(p.x + o.x * 0.05, p.y + o.y * 0.05)):
                    o = -o
                vine(vines, rng, Vector((p.x, p.y, lip(p.x, p.y))), o, 0.5 + 1.9 * rng.random() ** 1.7)
    # hiedra y musgo en los arcos y las ruinas
    for cxa, cya, R, z0, spring, d in ((GATE[0], GATE[1], 2.2, zg, 2.3, 0.4), (ARCH[0], ARCH[1], 2.3, za, 2.7, 0.55)):
        for s in (-1, 1):
            for i in range(8):
                a = math.pi / 2 + s * (0.25 + 0.17 * i) * (1 if i % 2 else 0.9)
                p = Vector((cxa + math.cos(a) * (R + 0.1), cya - d * (0.6 + 0.5 * rng.random()), z0 + spring + math.sin(a) * (R + 0.1)))
                leaves_on(vines, rng, p, 7, 0.2, 0.17)
            if s == 1 or R > 2.25:
                x = cxa + s * (R + 0.35)
                for i in range(9):
                    leaves_on(vines, rng, Vector((x + (rng.random() - 0.5) * 0.4, cya - d - 0.06, z0 + spring + 0.4 - 0.26 * i)), 5, 0.2, 0.17)
    for x, y, h, _ in COLUMNS:
        for i in range(3):
            leaves_on(vines, rng, Vector((x + 0.2, y - 0.22, rim_z(x, y) + 0.3 + 0.3 * i)), 4, 0.14, 0.14)
    # cascotes al pie de las ruinas
    rubble(st, rng, TEMPLE[0] + 2.6, TEMPLE[1] - 1.4, rim_z(*TEMPLE), 5, 0.6, 0.26)
    rubble(st, rng, -16.6, -4.0, rim_z(-16.6, -4.0), 4, 0.4, 0.24)
    return flora


ACCS = {'turf': 1.6, 'wild': 1.6, 'rock': 2.6, 'stone': 1.4, 'wood': 0.9, 'fire': 1, 'rope': 1, 'leaf': 1, 'vines': 1, 'far': 1, 'cloth': 1, 'glow': 1, 'fall': 1, 'foam': 1, 'fall_far': 1, 'foam_far': 1, 'pool': 1, 'rune': 1}
NODES = {
    'turf': ('nocast_floor_field', 'turf'), 'wild': ('nocast_vis_wild', 'wild'), 'rock': ('vis_rock', 'rock'), 'stone': ('vis_stone', 'stone'),
    'wood': ('vis_wood', 'wood'), 'rope': ('nocast_vis_rope', 'rope'), 'leaf': ('vis_leaf', 'leaf'), 'vines': ('nocast_lod1_vines', 'leaf'), 'far': ('nocast_vis_far_trees', 'leaf'),
    'cloth': ('vis_cloth', 'cloth'), 'glow': ('nocast_vis_glow', 'glow'), 'fire': ('nocast_vis_fire', 'fire'), 'fall': ('nocast_anim_water_fall', 'fall'),
    'foam': ('nocast_anim_water_fall_foam', 'foam'), 'fall_far': ('nocast_anim_water_fall_lejos', 'fall'), 'foam_far': ('nocast_anim_water_fall_foam_lejos', 'foam'), 'pool': ('nocast_anim_water_pool', 'pool'), 'rune': ('nocast_floor_lines_rune', 'rune'),
}


def split(acc, near=30.0):
    """Parte una malla en lo del recorrido (por cuadrantes) y lo lejano, para que la cámara descarte lo que no ve."""
    out = {}
    for f, c, u, n in zip(acc.f, acc.c, acc.uv, acc.n):
        p = acc.v[f[0]]
        key = 'lejos' if math.hypot(p.x, p.y) > near else ('e' if p.x > 4 else 'o') + ('n' if p.y > 0 else 's')
        a = out.setdefault(key, Acc(acc.rep))
        a.face([acc.v[k] for k in f], c, u, n)
    return out


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'islas-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'islas.blend'))
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    with open(a.layout, encoding='utf-8') as fh:
        L = Layout(json.load(fh))
    root = kit.reset('islas', a.tmp)
    noise.seed_set(7)
    M = make_materials()
    M['A'] = {k: Acc(rep) for k, rep in ACCS.items()}
    M['fires'] = []
    flora = build_all(L, M, random.Random(23))
    prototypes(M, random.Random(5))
    root['flora'] = json.dumps(flora, separators=(',', ':'))
    root['fires'] = json.dumps(M['fires'], separators=(',', ':'))
    for k, acc in M['A'].items():
        name, mat = NODES[k]
        if k in ('rock', 'stone', 'wild'):
            for part, sub in split(acc).items():
                sub.build(('nocast_' if part == 'lejos' and not name.startswith('nocast') else '') + f'{name}_{part}', M[mat])
        else:
            acc.build(name, M[mat])
    meshes = [o for o in kit.COLL.objects if o.type == 'MESH']
    count = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    for o in sorted(meshes, key=count, reverse=True):
        print('  ', o.name, count(o))
    print('triangulos', sum(map(count, meshes)), 'nodos', len(meshes), {k: len(v) for k, v in flora.items()})
    os.makedirs(os.path.dirname(a.glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL',
        export_all_vertex_colors=False, export_lights=False, export_cameras=False, export_draco_mesh_compression_enable=False,
        export_extras=True, export_image_format='WEBP', export_image_quality=82, export_tangents=False, export_animations=False,
    )
    kit.pack_glb(a.glb)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
    print('glb', a.glb, os.path.getsize(a.glb))


if __name__ == '__main__':
    main()
