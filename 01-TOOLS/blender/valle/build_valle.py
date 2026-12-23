# Modelo visual del hoyo 'El Valle de los Molinos Perdidos' (tema valle), hecho con bpy.
#
# Lee layout.json (lo escribe trazado.py, que también escribe el bloque del hoyo en courses.js: la física manda) y
# construye el valle: la pista a la altura exacta del relieve (pathAt de physics.js, portado aquí tal cual), sus bordes
# (piedra, troncos, barandillas de madera), el terreno del valle con el río, la gran cascada y el lago, los molinos de la
# aldea, la mina con sus cristales, los puentes del abismo, la torre del dragón y sus estatuas, el jardín y el templo de la
# isla, y las montañas lejanas. Los obstáculos que se mueven (péndulos, vagoneta, puertas, molinos, balsa, anillos), las
# rampas, los turbos, el hoyo y el banderín son del motor. Los árboles, arbustos y flores también: aquí solo se decide
# dónde van, y viajan en la propiedad `flora` del nodo raíz.
#
# Uso: python3 build_valle.py [--layout x.json] [--glb out.glb] [--blend out.blend] [--tmp dir]
# Hacen falta bpy (o Blender), numpy y shapely. Usa kit.py de ../islas.
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
import argparse
import json
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Vector, noise
from shapely import constrained_delaunay_triangles
from shapely.geometry import LineString, Point, Polygon, box as rect
from shapely.ops import unary_union
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(HERE, '..', 'islas'))
import kit  # noqa: E402
from kit import Acc, TAU, TRS, beam, gem, jit, lathe, lin, mix, prism, shade, stone, tube  # noqa: E402

CUP_R = 0.24
WALL_TOP = 0.36
# ---------- paleta (sRGB) ----------
TURF = [0x5cb845, 0x66c04c, 0x4fa83c, 0x72c955]
FAST = [0x8fd06a, 0x9ad874, 0x84c860]   # césped corto de los toboganes
STONE = [0xcfc6b4, 0xc2b8a4, 0xd8d0be, 0xb8ae9a]
SLIDE = [0xbfb6a8, 0xb2a998, 0xc9c0b0]  # piedra pulida del descenso del dragón
WOOD = [0xa8713f, 0x9a6638, 0xb27a46]
MINE = [0x6a6070, 0x5d5466, 0x75697c]
GRAVEL = [0xd9ccb0, 0xcfc1a3, 0xe0d4ba]
WHITE = [0xf2eee4, 0xe8e2d4, 0xfaf6ec]
GOLD = 0xe8b84a
ROCK = [0x8d857a, 0x7e776d, 0x9a9184]

WOOD_LINES = {'puente', 'puente1', 'puente2', 'ultimo-puente', 'raiz'}
FAST_LINES = {'curva', 'bajada', 'atajo-rocas'}
SLIDE_LINES = {'dragon', 'dragon2', 'torre'}
MINE_LINES = {'galeria', 'hielo'}
GRAVEL_LINES = {'jardin'}
WHITE_LINES = {'isla'}


# ---------- relieve: pathAt de physics.js ----------
class Relief:
    CELL, PAD = 4.0, 4.5

    def __init__(self, path):
        self.segs = []
        for line in path['lines']:
            p = line['pts']
            for i in range(len(p) - 1):
                a, b = p[i], p[i + 1]
                dx, dz = b[0] - a[0], b[1] - a[1]
                L = math.sqrt(dx * dx + dz * dz)
                if L < 1e-9:
                    continue
                self.segs.append((a, b, dx, dz, L, dx / L, dz / L, line['id']))
        self.grid = {}
        for k, s in enumerate(self.segs):
            a, b = s[0], s[1]
            x0, x1 = math.floor((min(a[0], b[0]) - self.PAD) / self.CELL), math.floor((max(a[0], b[0]) + self.PAD) / self.CELL)
            z0, z1 = math.floor((min(a[1], b[1]) - self.PAD) / self.CELL), math.floor((max(a[1], b[1]) + self.PAD) / self.CELL)
            for cx in range(x0, x1 + 1):
                for cz in range(z0, z1 + 1):
                    self.grid.setdefault((cx, cz), []).append(k)
        self.every = list(range(len(self.segs)))

    def at(self, x, z):
        """(altura, id de la línea) como pathAt."""
        near = self.grid.get((math.floor(x / self.CELL), math.floor(z / self.CELL)), self.every)
        best, bs, bu = None, math.inf, 0.0
        for k in near:
            a, b, dx, dz, L, tx, tz, _ = self.segs[k]
            u = max(0.0, min(1.0, ((x - a[0]) * dx + (z - a[1]) * dz) / (L * L)))
            ex, ez = x - (a[0] + dx * u), z - (a[1] + dz * u)
            w = a[4] + (b[4] - a[4]) * u
            sc = math.sqrt(ex * ex + ez * ez) / w
            if sc < bs:
                best, bs, bu = k, sc, u
        a, b, dx, dz, L, tx, tz, lid = self.segs[best]
        lat = (x - a[0]) * tz - (z - a[1]) * tx
        bank = a[3] + (b[3] - a[3]) * bu
        return a[2] + (b[2] - a[2]) * bu + bank * lat, lid

    def h(self, x, z):
        return self.at(x, z)[0]


class Layout:
    def __init__(self, d):
        self.d = d
        self.R = Relief(d['path'])
        self.outline = Polygon(d['outline']).buffer(0)
        self.pits = [Polygon(p['poly']).buffer(0) for p in d['pits']]
        self.water = [Polygon(p['poly']).buffer(0) for p in d['water']]
        self.walls = d['walls']
        self.feats = d['feats']
        self.decor = d['decor']
        self.cup = d['cup']
        self.tee = d['tee']
        self.lines = {ln['id']: ln for ln in d['path']['lines']}
        self.play = self.outline.difference(unary_union(self.pits + self.water)).buffer(0)
        self.solid = prep(self.outline.buffer(0.02))

    def g(self, x, z):
        """Punto del juego (x, z) a Blender, a la altura del relieve."""
        return Vector((x, -z, self.R.h(x, z)))


# ---------- utilidades ----------
def parts(g):
    return list(g.geoms) if hasattr(g, 'geoms') else ([g] if not g.is_empty else [])


def surface_color(lid, rng, x, z):
    k = 0.5 + 0.5 * noise.noise(Vector((x * 0.21, z * 0.21, 0.3)))
    if lid in WOOD_LINES:
        # tablas: franjas a lo ancho
        return jit(rng, lin(WOOD[int(abs(x * 3.1 + z * 3.1)) % 3]), 0.05)
    if lid in SLIDE_LINES:
        return jit(rng, mix(lin(SLIDE[0]), lin(SLIDE[2]), k), 0.03)
    if lid in MINE_LINES:
        return jit(rng, mix(lin(MINE[0]), lin(MINE[2]), k), 0.04)
    if lid in GRAVEL_LINES:
        return jit(rng, mix(lin(GRAVEL[0]), lin(GRAVEL[2]), k), 0.04)
    if lid in WHITE_LINES:
        return jit(rng, mix(lin(TURF[1]), lin(TURF[3]), k), 0.04)
    if lid in FAST_LINES:
        return jit(rng, mix(lin(FAST[0]), lin(FAST[1]), k), 0.04)
    return jit(rng, mix(lin(TURF[2]), lin(TURF[3]), k), 0.05)


def surface_kind(lid):
    # todo lo que no es madera lleva el césped del motor (course.model.turf: su textura y su sombreado)
    if lid in WOOD_LINES:
        return 'wood'
    return 'turf'


# ---------- la pista ----------
def lay_track(L, A, rng, cell=0.9):
    """La pista: lo jugable partido en celdas y triangulado, cada vértice a la altura del relieve. Sin agujero del hoyo
    (lo tapa el motor con su borde) pero con el hueco del vaso."""
    play = L.play.difference(Point(*L.cup).buffer(CUP_R, quad_segs=16)).buffer(0)
    x0, z0, x1, z1 = play.bounds
    hcache = {}

    def H(x, z):
        key = (round(x, 4), round(z, 4))
        if key not in hcache:
            hcache[key] = L.R.at(x, z)
        return hcache[key]

    # la madera de los puentes es una zona con bordes limpios (antes cada triángulo miraba su línea más cercana y en las
    # juntas salían astillas de madera sueltas en el césped)
    boards = []
    for lid in WOOD_LINES:
        ln = L.lines.get(lid)
        if not ln:
            continue
        pts = [(p[0], p[1]) for p in ln['pts']]
        if len(pts) >= 2:
            boards.append(LineString(pts).buffer(max(p[4] for p in ln['pts']) + 0.1, cap_style=2))
    wood = play.intersection(unary_union(boards)).buffer(0) if boards else Polygon()
    pwood = prep(wood)
    pplay = prep(play)
    nx, nz = int((x1 - x0) / cell) + 1, int((z1 - z0) / cell) + 1
    for i in range(nx):
        for j in range(nz):
            c = rect(x0 + i * cell, z0 + j * cell, x0 + (i + 1) * cell, z0 + (j + 1) * cell)
            if not pplay.intersects(c):
                continue
            piece = c if pplay.contains(c) else play.intersection(c)
            if pwood.intersects(piece):
                pieces = [(piece.intersection(wood), 'wood'), (piece.difference(wood), 'turf')]
            else:
                pieces = [(piece, 'turf')]
            for sub, kind in pieces:
                for poly in parts(sub):
                    if poly.geom_type != 'Polygon' or poly.area < 1e-5:
                        continue
                    for tri in parts(constrained_delaunay_triangles(poly)):
                        pts = list(tri.exterior.coords)[:3]
                        cx, cz = sum(p[0] for p in pts) / 3, sum(p[1] for p in pts) / 3
                        _, lid = H(cx, cz)
                        if kind == 'wood' and lid not in WOOD_LINES:
                            lid = 'puente'
                        elif kind == 'turf' and lid in WOOD_LINES:
                            lid = 'orilla'
                        acc = A[kind]
                        vs = [Vector((p[0], -p[1], H(p[0], p[1])[0])) for p in pts]
                        if (vs[1] - vs[0]).cross(vs[2] - vs[0]).z < 0:
                            vs.reverse()
                        up = [(0.0, 0.0, 1.0)] * 3
                        acc.face(vs, [surface_color(lid, rng, p.x, -p.y) for p in vs], normals=up)
    return play


def skirts(L, A, rng, play):
    """Los cantos de la pista: de su borde hacia abajo (roca, o madera en los puentes)."""
    for poly in parts(play):
        for ring in [poly.exterior, *poly.interiors]:
            cs = list(LineString(ring.coords).segmentize(0.8).coords)
            for (ax, az), (bx, bz) in zip(cs, cs[1:]):
                ha, la = L.R.at(ax, az)
                hb, _ = L.R.at(bx, bz)
                mx_, mz_ = (ax + bx) / 2, (az + bz) / 2
                # al agua honda: hasta un poco bajo el agua; a los huecos: muy abajo
                deep = 2.6 if la in WOOD_LINES else 7.0
                if any(w.distance(Point(mx_, mz_)) < 0.05 for w in L.water):
                    deep = 0.5
                acc = A['wood'] if la in WOOD_LINES else A['rock']
                col = lin(WOOD[1]) if la in WOOD_LINES else jit(rng, lin(ROCK[rng.randrange(3)]), 0.06)
                low = shade(col, 0.6)
                pa, pb = Vector((ax, -az, ha + 0.002)), Vector((bx, -bz, hb + 0.002))
                acc.face([pa, pa - Vector((0, 0, deep)), pb - Vector((0, 0, deep)), pb], [col, low, low, col])


def borders(L, A, rng):
    """Los muros de la física, dibujados: piedra, troncos en el bosque, barandilla de madera en los puentes."""
    for wl in L.walls:
        for (ax, az), (bx, bz) in zip(wl, wl[1:]):
            if math.hypot(bx - ax, bz - az) < 1e-3:
                continue
            ha, la = L.R.at(ax, az)
            hb, _ = L.R.at(bx, bz)
            a, b = Vector((ax, -az, ha + WALL_TOP / 2 - 0.04)), Vector((bx, -bz, hb + WALL_TOP / 2 - 0.04))
            # un poco más largo: tapa las juntas
            d = (b - a).normalized()
            a, b = a - d * 0.03, b + d * 0.03
            if la in WOOD_LINES:
                A['wood'].mesh(*beam(a + Vector((0, 0, 0.06)), b + Vector((0, 0, 0.06)), 0.12, 0.08), lin(WOOD[2]))
                A['wood'].mesh(*beam(a - Vector((0, 0, 0.1)), b - Vector((0, 0, 0.1)), 0.16, 0.12), lin(WOOD[1]))
            elif la in ('bosque', 'seguro'):
                A['wood'].mesh(*tube([a, b], 0.17, 6), jit(rng, lin(0x7a5232), 0.08))
            elif la in WHITE_LINES or la in GRAVEL_LINES or la == 'ultimo-puente':
                A['stone'].mesh(*beam(a, b, 0.3, WALL_TOP + 0.08), jit(rng, lin(WHITE[rng.randrange(3)]), 0.03))
            elif la in MINE_LINES:
                A['rock'].mesh(*beam(a, b, 0.32, WALL_TOP + 0.08), jit(rng, lin(MINE[rng.randrange(3)]), 0.06))
            else:
                A['stone'].mesh(*beam(a, b, 0.3, WALL_TOP + 0.08), jit(rng, lin(STONE[rng.randrange(4)]), 0.05))


# ---------- el valle ----------
def terrain(L, A, rng, play):
    """El suelo del valle: baja desde los bordes de la pista y sube a las montañas. Cañones bajo los huecos, el cauce
    del río y el lago del templo."""
    pts = []
    for ln in L.lines.values():
        p = ln['pts']
        for i in range(len(p) - 1):
            a, b = p[i], p[i + 1]
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.8))
            for k in range(n):
                t = k / n
                pts.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[4]))
    P = np.array(pts)
    x0, z0, x1, z1 = play.bounds
    M = 70.0
    step = 2.0
    xs = np.arange(x0 - M, x1 + M + step, step)
    zs = np.arange(z0 - M, z1 + M + step, step)
    pits = [prep(p.buffer(0.6)) for p in L.pits]
    lake = Point(*L.cup).buffer(15.5)
    Z = np.zeros((len(zs), len(xs)))
    for j, z in enumerate(zs):
        d = np.hypot(P[None, :, 0] - xs[:, None], P[None, :, 1] - z)
        k = d.argmin(1)
        dist = np.maximum(0.0, d[np.arange(len(xs)), k] - P[k, 3])
        h = P[k, 2]
        for i, x in enumerate(xs):
            r = dist[i]
            base = h[i] - 1.1 - 0.35 * min(r, 8.0) - 0.06 * max(0.0, r - 8.0)
            # las montañas del valle: suben a lo lejos
            base += 0.0018 * max(0.0, r - 26.0) ** 2 * (1 + 0.5 * noise.noise(Vector((x * 0.02, z * 0.02, 1.7))))
            base += 1.4 * noise.noise(Vector((x * 0.07, z * 0.07, 0.4)))
            if r < 4.0:
                base = min(base, h[i] - 0.7 - 0.2 * r)  # junto a la pista, siempre por debajo de ella
            q = Point(x, z)
            if any(pp.contains(q) for pp in pits):
                base = h[i] - 16.0
            if lake.contains(q):
                base = min(base, -1.2)
            Z[j, i] = base
    # el cauce: del río a la cascada y de la cascada al lago
    river = river_line(L)
    for j, z in enumerate(zs):
        for i, x in enumerate(xs):
            dd = river.distance(Point(x, z))
            if dd < 4.0:
                Z[j, i] -= (4.0 - dd) * 0.9
    pplay = prep(play.buffer(0.05))
    for j in range(len(zs) - 1):
        for i in range(len(xs) - 1):
            cx, cz = xs[i] + step / 2, zs[j] + step / 2
            # bajo la pista no hace falta suelo (y se vería a través de ella en los bordes)
            if pplay.contains(Point(cx, cz)) and pplay.contains(Point(xs[i], zs[j])) and pplay.contains(Point(xs[i + 1], zs[j + 1])):
                continue
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            vs = [Vector((xs[a], -zs[b], Z[b, a])) for a, b in q]
            cols = []
            for v in vs:
                slope = abs(Z[min(j + 1, len(zs) - 1), i] - Z[j, i]) + abs(Z[j, min(i + 1, len(xs) - 1)] - Z[j, i])
                kk = 0.5 + 0.5 * noise.noise(Vector((v.x * 0.05, v.y * 0.05, 2.0)))
                c = mix(lin(0x5aa43c), lin(0x7cbf4e), kk)
                if slope > 3.0 or v.z < L.R.h(-1e3, -1e3) - 40:
                    c = mix(c, lin(ROCK[0]), min(1.0, (slope - 3.0) / 3.0))
                if v.z > 45:
                    c = mix(c, lin(0xf4f6fa), min(1.0, (v.z - 45) / 8))
                cols.append(c)
            far = math.hypot(cx - (x0 + x1) / 2, cz - (z0 + z1) / 2) > 95
            A['ground_far' if far else 'ground'].face(vs[::-1], cols[::-1])  # x a la derecha y z hacia -y: al revés queda boca abajo
    return xs, zs, Z


def river_line(L):
    dc = L.decor
    x0, x1 = dc['rio']['cauce']
    rx = (x0 + x1) / 2
    r0 = dc['rio']['puente'][0]
    casc = dc['cascada']['cascada']
    cup = L.cup
    # pasada la cascada rodea el campo por el oeste y el norte hasta el lago (antes lo cruzaba junto a la torre y se veía
    # una lámina de agua inclinada encima de la pista)
    return LineString([(rx, r0[1] - 34), (rx, r0[1] - 16), (rx, r0[1] + 13), (rx - 1, casc[1] - 2), (casc[0], casc[1]),
                       (casc[0] - 4, casc[1] + 10), (casc[0] - 8, casc[1] + 24), (casc[0] + 1, cup[1] + 10),
                       (cup[0] - 17, cup[1] + 11), (cup[0] - 9, cup[1] + 6)])


def water(L, A):
    """El agua del campo (río, estanques, el anillo del lago) es del motor (con su sombreador). Aquí, el gran lago de
    fuera y el río del valle por fuera del campo: entra por el norte y, pasada la aldea, baja a la cascada y al lago."""
    cx, cz = L.cup
    lake = Point(cx, cz).buffer(15.5, quad_segs=24).difference(L.outline)
    for tri in parts(constrained_delaunay_triangles(lake.buffer(0))):
        vs = [Vector((p[0], -p[1], 0.55)) for p in list(tri.exterior.coords)[:3]]
        if (vs[1] - vs[0]).cross(vs[2] - vs[0]).z < 0:
            vs.reverse()
        A['pool'].face(vs, (1, 1, 1, 1), uvs=[(v.x / 4, v.y / 4) for v in vs])
    river = river_line(L)
    cs = list(river.segmentize(1.5).coords)
    for (ax, az), (bx, bz) in zip(cs, cs[1:]):
        # ningún trozo del río encima del campo (ni siquiera rozándolo)
        if LineString([(ax, az), (bx, bz)]).buffer(1.9, cap_style=2).intersects(L.outline.buffer(0.3)):
            continue
        d = Vector((bx - ax, -(bz - az), 0)).normalized()
        s_ = Vector((-d.y, d.x, 0)) * 1.8
        za, zb = river_z(L, ax, az), river_z(L, bx, bz)
        a, b = Vector((ax, -az, za)), Vector((bx, -bz, zb))
        A['stream'].face([a - s_, b - s_, b + s_, a + s_], (1, 1, 1, 1), uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])


def river_z(L, x, z):
    """Altura del río del valle: la del campo arriba, luego baja al pie de la cascada y de ahí al lago."""
    casc = L.decor['cascada']['cascada']
    top = L.R.h(*L.decor['rio']['puente'][0]) - 0.55
    if z < casc[1] - 1:
        return top
    d = math.hypot(x - casc[0], z - casc[1])
    return max(0.55, top - 5.5 - 0.08 * d)


def waterfall(L, A, rng):
    """La gran cascada: cae del borde de la meseta al cañón, delante del salto."""
    cx, cz = L.decor['cascada']['cascada']
    top = L.R.h(*L.decor['rio']['puente'][0]) - 0.45
    bot = top - 9.0
    w = 6.0
    # la pared de roca de detrás
    for k in range(14):
        x = cx - w / 2 - 1.5 + rng.random() * (w + 3)
        z = cz - 2.6 - rng.random() * 1.6
        hgt = top - bot + 2
        A['rock'].mesh(*stone(rng, 1.6 + rng.random() * 1.8, 1.4 + rng.random(), hgt * (0.7 + 0.3 * rng.random())), jit(rng, lin(ROCK[k % 3]), 0.06),
                       TRS((x, -z, bot - 2), rng.random() * 0.4))
    # cortinas de agua: varias capas
    for layer, (dz, ww) in enumerate(((0.0, w), (0.35, w * 0.8), (0.7, w * 0.55))):
        z = cz - 1.6 + dz
        n = 8
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            za, zb = top - (top - bot) * t0, top - (top - bot) * t1
            bulge = lambda t: 0.6 * math.sin(t * math.pi) + 0.4 * t
            a0, a1 = Vector((cx - ww / 2, -(z + bulge(t0)), za)), Vector((cx + ww / 2, -(z + bulge(t0)), za))
            b0, b1 = Vector((cx - ww / 2, -(z + bulge(t1)), zb)), Vector((cx + ww / 2, -(z + bulge(t1)), zb))
            A['fall'].face([a0, b0, b1, a1], (1, 1, 1, 1), uvs=[(0, t0 * 4 + layer), (0, t1 * 4 + layer), (ww / 3, t1 * 4 + layer), (ww / 3, t0 * 4 + layer)])
    # la espuma y la poza del pie
    for i in range(10):
        a = TAU * i / 10
        A['foam'].mesh(*prism(8, 1.4 + rng.random(), 0.3, 0.9, 0, cap=True), (1, 1, 1, 1),
                       TRS((cx + math.cos(a) * w * 0.4, -(cz + 0.6 + math.sin(a) * 1.4), bot - 0.2)))
    # el arco iris: un aro fino de colores delante de la niebla
    bands = [0xff5a5a, 0xffa24a, 0xffe45a, 0x6fdc6f, 0x5ab4ff, 0x9a7aff]
    for k, c in enumerate(bands):
        r = 9.0 - k * 0.22
        path = [Vector((cx + math.cos(a) * r, -(cz + 2.5), bot + 4 + math.sin(a) * r * 0.8)) for a in np.linspace(0.25, math.pi - 0.25, 22)]
        A['rainbow'].mesh(*tube(path, 0.11, 4), lin(c))


def mill(A, rng, x, z, base, s=1.0, spin=True, M=None, name='m'):
    """Molino de la aldea (decorado): torre de piedra con tejado y aspas que gira el motor."""
    p = Vector((x, -z, base))
    A['stone'].mesh(*lathe(10, [(1.6 * s, 0), (1.45 * s, 2.5 * s), (1.25 * s, 5.0 * s), (1.15 * s, 5.4 * s)]), lin(STONE[0]), TRS(p))
    A['roof'].mesh(*lathe(10, [(1.45 * s, 5.3 * s), (0.0, 7.4 * s)]), lin(0x8e4a32), TRS(p))
    # ventanas encendidas
    for k in range(4):
        a = TAU * k / 4 + 0.4
        A['glow'].mesh(*beam(Vector((0, 0, 0)), Vector((0, 0, 0.6 * s)), 0.35 * s, 0.08), lin(0xffd27a), TRS(p + Vector((math.cos(a) * 1.36 * s, math.sin(a) * 1.36 * s, (2.0 + k % 2 * 1.6) * s)), a))
    if spin and M is not None:
        hub = p + Vector((0, 1.5 * s, 5.4 * s))
        piv = kit.pivot(f'anim_spin_{name}', hub, {'spin_speed': 0.8 + 0.3 * rng.random()})
        acc = Acc(1.0)
        for k in range(4):
            a = TAU * k / 4
            d = Vector((math.cos(a), 0, math.sin(a)))
            acc.mesh(*beam(Vector((0, 0, 0)), d * 3.6 * s, 0.14, 0.14), lin(0x6e4526))
            sail = [d * 0.8 * s + Vector((0, 0.02, 0)), d * 3.5 * s + Vector((0, 0.02, 0))]
            side = Vector((-d.z, 0, d.x)) * 0.75 * s
            acc.face([sail[0], sail[1], sail[1] + side, sail[0] + side], lin(0xfff8ea if k % 2 else 0xd9482f))
        acc.mesh(*prism(8, 0.3, 0.3, 0.4), lin(0x5e3b1e), TRS((0, 0, 0), tilt=(math.pi / 2, 0)))
        ob = acc.build(f'vis_mill_{name}_aspas', M['wood'])
        if ob:
            ob.parent = piv
            ob.location = (0, 0, 0)


def house(A, rng, x, z, base, rot, s=1.0):
    p = Vector((x, -z, base))
    A['stone'].mesh(*beam(Vector((0, 0, 0)), Vector((0, 0, 1.8 * s)), 2.4 * s, 2.0 * s), jit(rng, lin(0xf0e6d2), 0.04), TRS(p, rot))
    roof = [(-1.4 * s, -1.2 * s, 1.8 * s), (1.4 * s, -1.2 * s, 1.8 * s), (1.4 * s, 1.2 * s, 1.8 * s), (-1.4 * s, 1.2 * s, 1.8 * s), (0, -1.2 * s, 2.9 * s), (0, 1.2 * s, 2.9 * s)]
    A['roof'].mesh(roof, [(0, 1, 4), (3, 5, 2), (0, 4, 5, 3), (1, 2, 5, 4)], jit(rng, lin(0xa4523a), 0.05), TRS(p, rot))
    A['glow'].mesh(*beam(Vector((0, 0, 0)), Vector((0, 0, 0.5 * s)), 0.4 * s, 0.05), lin(0xffd27a), TRS(p + Vector((0, 0, 0.8 * s)), rot) @ TRS((0.6 * s, -1.01 * s, 0)))
    # chimenea
    A['stone'].mesh(*beam(Vector((0, 0, 0)), Vector((0, 0, 1.0 * s)), 0.35 * s, 0.35 * s), lin(0x9a9184), TRS(p, rot) @ TRS((0.7 * s, 0.4 * s, 2.3 * s)))


def big_tree(A, rng, x, z, base, s=1.0, leaf=0x5aa83a):
    """Árbol gigante (el del templo, el del mirador): tronco ancho, raíces y copas grandes."""
    p = Vector((x, -z, base))
    trunk = [p + Vector((0, 0, -0.5)), p + Vector((0.2 * s, 0.1, 2.5 * s)), p + Vector((-0.2 * s, 0.2, 5 * s)), p + Vector((0, 0, 7 * s))]
    A['bark'].mesh(*tube(trunk, 0.9 * s, 9, 0.45 * s), lin(0x6e4a30))
    for k in range(6):
        a = TAU * k / 6 + rng.random() * 0.5
        A['bark'].mesh(*tube([p + Vector((0, 0, 0.6 * s)), p + Vector((math.cos(a) * 1.4 * s, math.sin(a) * 1.4 * s, 0.1)), p + Vector((math.cos(a) * 2.4 * s, math.sin(a) * 2.4 * s, -0.4))], 0.35 * s, 5, 0.1), lin(0x6a4630))
    for k in range(9):
        a = TAU * k / 9 + rng.random()
        r = (2.0 + rng.random() * 1.8) * s
        c = p + Vector((math.cos(a) * r, math.sin(a) * r, (6.0 + rng.random() * 2.5) * s))
        A['bark'].mesh(*tube([trunk[2], (trunk[2] + c) / 2 + Vector((0, 0, 0.5)), c], 0.3 * s, 5, 0.12 * s), lin(0x6e4a30))
        blob(A['leaf'], rng, c, (1.8 + rng.random()) * s, leaf)
    blob(A['leaf'], rng, trunk[-1] + Vector((0, 0, 1.2 * s)), 2.8 * s, leaf)


def blob(acc, rng, c, r, col):
    """Copa: icosfera achatada con relieve."""
    v, f = lathe(10, [(0, -0.75 * r), (0.75 * r, -0.45 * r), (r, 0.05 * r), (0.8 * r, 0.5 * r), (0.4 * r, 0.82 * r), (0, 0.9 * r)])
    v = [(x * (1 + 0.15 * (rng.random() - 0.5)), y * (1 + 0.15 * (rng.random() - 0.5)), z) for x, y, z in v]
    acc.mesh(v, f, lambda i, cen, n, pts: jit(rng, shade(lin(col), 0.8 + 0.35 * max(0.0, n.z)), 0.05), TRS(c))


def mushroom(A, rng, x, z, base, s=1.0):
    p = Vector((x, -z, base))
    A['stone'].mesh(*lathe(8, [(0.28 * s, 0), (0.22 * s, 1.0 * s), (0.25 * s, 1.4 * s)]), lin(0xf6ecd6), TRS(p))
    cap = lathe(12, [(0.0, 1.25 * s), (1.0 * s, 1.35 * s), (0.85 * s, 1.75 * s), (0.4 * s, 2.0 * s), (0.0, 2.05 * s)])
    A['cloth'].mesh(*cap, lambda i, cen, n, pts: lin(0xd9482f) if (i * 7) % 5 else lin(0xfff3e0), TRS(p))


def crystal(A, rng, x, z, base, s=1.0, col=0x8a6cff, tilt=0.3):
    v, f = gem(0.22 * s, 0.1 * s, 1.2 * s, 6, 0.3 * s)
    A['crystal'].mesh(v, f, lin(col), TRS((x, -z, base), rng.random() * TAU, 1.0, (tilt * (rng.random() - 0.5), tilt * (rng.random() - 0.5))))


def lantern(A, rng, x, z, base):
    p = Vector((x, -z, base))
    A['stone'].mesh(*prism(6, 0.22, 0.16, 0.7), lin(0xc9c2b4), TRS(p))
    A['glow'].mesh(*prism(6, 0.2, 0.2, 0.28), lin(0xffc46a), TRS(p + Vector((0, 0, 0.7))))
    A['stone'].mesh(*prism(6, 0.36, 0.05, 0.25), lin(0xb8b0a2), TRS(p + Vector((0, 0, 0.98))))


def statue(A, rng, x, z, base, face, s=1.0, mouth=False):
    """Estatua de dragón con musgo: cuello, cabeza con cuernos y fauces (la de la torre, abierta: es la boca del túnel)."""
    p = Vector((x, -z, base))
    R = TRS(p, face)
    col = lin(0x7d8a6a)
    A['stone'].mesh(*stone(rng, 1.6 * s, 1.6 * s, 0.6 * s), lin(0x9a9184), R)
    A['moss'].mesh(*tube([Vector((0, 0, 0.5 * s)), Vector((0.2 * s, 0, 1.8 * s)), Vector((0.7 * s, 0, 2.7 * s))], 0.42 * s, 8, 0.3 * s), col, R)
    head = R @ TRS((1.1 * s, 0, 2.9 * s))
    A['moss'].mesh(*stone(rng, 1.3 * s, 0.8 * s, 0.55 * s), col, head)
    A['moss'].mesh(*stone(rng, 1.1 * s, 0.7 * s, 0.25 * s), shade(col, 0.9), head @ TRS((0.1 * s, 0, -0.4 * s if mouth else -0.25 * s)))
    for side in (-1, 1):
        A['stone'].mesh(*tube([Vector((-0.3 * s, side * 0.25 * s, 0.5 * s)), Vector((-0.8 * s, side * 0.45 * s, 1.0 * s))], 0.09 * s, 5, 0.01), lin(0xe6ddc8), head)
        A['glow'].mesh(*prism(5, 0.07 * s, 0.07 * s, 0.05), lin(0xff9a3a), head @ TRS((0.45 * s, side * 0.3 * s, 0.38 * s)))


def temple(A, rng, x, z, base, s=1.0):
    """Templo redondo de piedra blanca con cúpula dorada."""
    p = Vector((x, -z, base))
    A['white'].mesh(*lathe(16, [(3.4 * s, -0.6), (3.4 * s, 0.25 * s), (3.0 * s, 0.25 * s), (3.0 * s, 0.5 * s), (0, 0.5 * s)]), lin(WHITE[1]), TRS(p))
    for k in range(12):
        a = TAU * k / 12
        A['white'].mesh(*prism(10, 0.22 * s, 0.19 * s, 3.2 * s, 0.5 * s), lin(WHITE[0]), TRS(p + Vector((math.cos(a) * 2.6 * s, math.sin(a) * 2.6 * s, 0))))
    A['white'].mesh(*lathe(16, [(3.0 * s, 3.7 * s), (3.1 * s, 4.1 * s), (0, 4.1 * s)]), lin(WHITE[2]), TRS(p))
    A['gold'].mesh(*lathe(16, [(2.6 * s, 4.1 * s), (2.4 * s, 5.2 * s), (1.6 * s, 6.1 * s), (0.6 * s, 6.6 * s), (0.12 * s, 7.4 * s), (0, 7.6 * s)]), lin(GOLD), TRS(p))
    A['gold'].mesh(*lathe(16, [(3.12 * s, 3.95 * s), (3.12 * s, 4.05 * s), (0, 4.05 * s)]), lin(GOLD), TRS(p))


def tower(A, rng, x, z, base, top):
    """La torre vieja del descenso del dragón: piedra con almenas y hiedra."""
    p = Vector((x, -z, base - 2))
    A['stone'].mesh(*lathe(14, [(2.4, 0), (2.25, (top - base + 2) * 0.6), (2.15, top - base + 2)]), lin(STONE[3]), TRS(p))
    for k in range(10):
        a = TAU * k / 10
        A['stone'].mesh(*beam(Vector((0, 0, 0)), Vector((0, 0, 0.7)), 0.7, 0.5), lin(STONE[2]), TRS(p + Vector((math.cos(a) * 2.1, math.sin(a) * 2.1, top - base + 2)), a))
    A['roof'].mesh(*lathe(14, [(2.6, top - base + 2.6), (0, top - base + 6.5)]), lin(0x6a4a8a), TRS(p))
    for k in range(5):
        A['glow'].mesh(*beam(Vector((0, 0, 0)), Vector((0, 0, 0.7)), 0.3, 0.06), lin(0xffc46a), TRS(p + Vector((math.cos(k * 1.3) * 2.2, math.sin(k * 1.3) * 2.2, 3 + k * 2.2)), k * 1.3))


def arch(A, rng, x, z, base, rot, span, hgt, col=0xb8ae9a, acc='stone', thick=0.5):
    M = TRS((x, -z, base), rot)
    for side in (-1, 1):
        A[acc].mesh(*beam(Vector((side * span / 2, 0, 0)), Vector((side * span / 2, 0, hgt)), thick, thick), lin(col), M)
    path = [Vector((math.cos(a) * span / 2, 0, hgt + math.sin(a) * span * 0.3)) for a in np.linspace(0, math.pi, 10)]
    A[acc].mesh(*tube(path, thick * 0.55, 6), lin(col), M)


def mountains(A, rng, cx, cz, rmin, rmax, n):
    for k in range(n):
        a = TAU * k / n + rng.random() * 0.2
        r = rmin + rng.random() * (rmax - rmin)
        x, z = cx + math.cos(a) * r, cz + math.sin(a) * r
        hgt = 55 + rng.random() * 70
        w = 50 + rng.random() * 50
        prof = [(w, -5), (w * 0.75, hgt * 0.35), (w * 0.42, hgt * 0.7), (w * 0.12, hgt * 0.95), (0, hgt)]
        A['far'].mesh(*lathe(9, prof, rng.random()), lambda i, cen, nrm, pts: mix(lin(0x7f9aa8), lin(0xf4f7fb), min(1.0, max(0.0, (cen.z - hgt * 0.62) / (hgt * 0.2)))),
                      TRS((x, -z, -6), 0, (1, 0.8 + rng.random() * 0.4, 1)))


# ---------- materiales ----------
def make_materials():
    n = 256
    h = 0.5 * kit.fbm(n, 48, 3, 51, 0.8) + 0.5 * kit.fbm(n, 6, 4, 57)
    turf = kit.image('valle_turf', kit.tint((-0.2 + 1.5 * h).clip(0, 1), 0x9ab47a, 0xffffff))
    turf_n = kit.image('valle_turf_n', kit.normal_from(kit.fbm(n, 48, 3, 51, 0.8), 3.0))
    e, v = kit.cells(n, 18, 5, 1.0, 0.45)
    hh = (0.45 * kit.fbm(n, 4, 5, 11) + 0.35 * v + 0.2 * kit.fbm(n, 24, 3, 17)) * (1 - (1 - (e / 0.03).clip(0, 1)) * 0.4)
    rock = kit.image('valle_rock', kit.tint((0.3 + 0.85 * hh).clip(0, 1), 0x8c8894, 0xffffff))
    rock_n = kit.image('valle_rock_n', kit.normal_from(hh, 8))
    hs = 0.6 * kit.fbm(n, 6, 5, 31) + 0.4 * kit.fbm(n, 40, 3, 37)
    block = kit.image('valle_stone', kit.tint((0.5 + 0.7 * hs).clip(0, 1), 0xa69c90, 0xffffff))
    y, x = np.mgrid[0:128, 0:128] / 128
    warp = kit.fbm(128, 3, 3, 61)
    hw = 0.5 + 0.5 * np.sin((x * 9 + warp * 1.3) * TAU)
    wood = kit.image('valle_wood', kit.tint((0.35 + 0.65 * hw).clip(0, 1), 0xb09a86, 0xffffff))

    def strands(seed, lo, hi, base, tip):
        cols = kit._wrap_noise(128, 32, seed)[:1] * 0.6 + kit._wrap_noise(128, 64, seed + 1)[:1] * 0.4
        run = kit._wrap_noise(128, 6, seed + 2) * 0.55 + kit._wrap_noise(128, 18, seed + 3) * 0.45
        a = (cols.repeat(128, 0) * 0.65 + run * 0.6).clip(0, 1)
        k = ((a - lo) / (hi - lo)).clip(0, 1)
        k = k * k * (3 - 2 * k)
        return k, kit.tint(k, base, tip)
    k, rgb = strands(71, 0.3, 0.85, 0x7cc4ee, 0xffffff)
    fall = kit.image('valle_fall', rgb, 0.6 + 0.38 * k)
    k, rgb = strands(81, 0.5, 0.8, 0xe4f5ff, 0xffffff)
    foam = kit.image('valle_foam', rgb, 0.85 * k)
    e, _ = kit.cells(128, 24, 91)
    k = (1 - (e / 0.06).clip(0, 1)) ** 2
    pool = kit.image('valle_pool', kit.tint(k, 0x2fb4d8, 0xe8fbff), 0.86 + 0 * k)
    k = (1 - (e / 0.09).clip(0, 1)) ** 2
    stream = kit.image('valle_stream', kit.tint(k, 0x5cc8e8, 0xffffff), 0.55 + 0.35 * k)
    P, G = kit.mat_pbr, kit.mat_glow
    return {
        'turf': P('valle_turf', 0.95, turf, turf_n, 0.5),
        'ground': P('valle_ground', 0.97, turf, turf_n, 0.7),
        'rock': P('valle_rock', 0.93, rock, rock_n, 0.9),
        'stone': P('valle_stone', 0.88, block),
        'wood': P('valle_wood', 0.8, wood),
        'leaf': P('valle_leaf', 0.8, double=True),
        'cloth': P('valle_cloth', 0.75, double=True),
        'gold': P('valle_gold', 0.35, metal=0.8, emit=0.15, emit_color=GOLD),
        'crystal': P('valle_crystal', 0.15, emit=1.2, emit_color=0x7a5cff),
        'glow': P('valle_glow', 0.4, emit=1.6, emit_color=0xffc46a),
        'far': P('valle_far', 1.0),
        'fall': G('valle_fall', fall, 0.35),
        'foam': G('valle_foam', foam, 0.5),
        'pool': G('valle_pool', pool, 0.2),
        'stream': G('valle_stream', stream, 0.25),
        'rainbow': P('valle_rainbow', 0.6, emit=0.8, emit_color=0xffffff, alpha=0.45, double=True),
    }


ACCS = {'turf': 1.6, 'gravel': 1.2, 'wood': 0.9, 'stone': 1.4, 'rock': 2.6, 'ground': 6.0, 'ground_far': 8.0, 'bark': 1.0, 'leaf': 1.0, 'moss': 1.4,
        'roof': 1.0, 'white': 1.4, 'gold': 1.0, 'cloth': 1.0, 'crystal': 1.0, 'glow': 1.0, 'far': 1.0, 'fall': 1.0, 'foam': 1.0, 'pool': 1.0,
        'stream': 1.0, 'rainbow': 1.0}
NODES = {
    'turf': ('nocast_floor_track', 'turf'), 'gravel': ('nocast_floor_gravel', 'stone'), 'wood': ('vis_wood', 'wood'), 'stone': ('vis_stone', 'stone'),
    'rock': ('vis_rock', 'rock'), 'ground': ('nocast_vis_ground', 'ground'), 'ground_far': ('nocast_vis_ground_lejos', 'ground'), 'bark': ('vis_bark', 'wood'),
    'leaf': ('vis_leaf', 'leaf'), 'moss': ('vis_moss', 'rock'), 'roof': ('vis_roof', 'stone'), 'white': ('vis_white', 'stone'), 'gold': ('vis_gold', 'gold'),
    'cloth': ('vis_cloth', 'cloth'), 'crystal': ('nocast_vis_crystal', 'crystal'), 'glow': ('nocast_vis_glow', 'glow'), 'far': ('nocast_vis_far', 'far'),
    'fall': ('nocast_anim_water_fall', 'fall'), 'foam': ('nocast_anim_water_fall_foam', 'foam'), 'pool': ('nocast_anim_water_pool', 'pool'),
    'stream': ('nocast_anim_water_stream', 'stream'), 'rainbow': ('nocast_vis_rainbow', 'rainbow'),
}


def build_all(L, M, rng):
    A = M['A']
    play = lay_track(L, A, rng)
    skirts(L, A, rng, play)
    # los muros son los del motor (familia de piedra del tema, con sus texturas)
    terrain(L, A, rng, play)
    water(L, A)
    waterfall(L, A, rng)
    dc = L.decor
    flora = {'trees': [], 'shrubs': [], 'grass': [], 'flowers': []}
    g = lambda x, z, h, *rest: [round(x, 2), round(h, 2), round(z, 2), *[round(v, 2) for v in rest]]
    H = L.R.h
    near_play = prep(L.outline.buffer(1.2))

    def free(x, z, r=1.2):
        return not near_play.intersects(Point(x, z).buffer(r))

    def ground_at(x, z):
        return H(x, z) - 1.3

    # --- zona 1: el mirador ---
    tx, tz = dc['mirador']['arco']
    # banderines en una cuerda
    for i in range(12):
        t = i / 11
        x, z = tx + 1.0 + t * 5, tz - 2.9
        hh = H(-36, -46) + 2.4 - 0.5 * math.sin(t * math.pi)
        c = [0xd9482f, 0xf0c040, 0x3f8fe0, 0x5ab848][i % 4]
        A['cloth'].face([Vector((x - 0.18, -z, hh)), Vector((x + 0.18, -z, hh)), Vector((x, -z, hh - 0.42))], lin(c))
    cx, cz = dc['mirador']['cabana']
    house(A, rng, cx, cz, H(*L.tee) - 0.4, 0.2, 1.1)
    for k in range(3):
        A['wood'].mesh(*prism(10, 0.3, 0.3, 0.7), lin(0x8a5a32), TRS((cx + 2.0 + k * 0.7, -(cz + 1.2), H(*L.tee) - 0.4)))
    # el cofre escondido
    A['wood'].mesh(*beam(Vector((0, 0, 0)), Vector((0, 0, 0.35)), 0.6, 0.4), lin(0x7a4a24), TRS((cx - 2.2, -(cz - 0.8), H(*L.tee) - 0.4)))
    A['gold'].mesh(*beam(Vector((0, 0, 0.35)), Vector((0, 0, 0.42)), 0.62, 0.42), lin(GOLD), TRS((cx - 2.2, -(cz - 0.8), H(*L.tee) - 0.4)))
    ax_, az_ = dc['mirador']['arbol']
    big_tree(A, rng, ax_, az_ - 1.5, H(*L.tee) - 0.6, 0.8)
    # rocas del atajo entre dos rocas: dos peñas grandes junto a las setas de roca
    for b in L.feats['bumpers'][:2]:
        A['rock'].mesh(*stone(rng, b['r'] * 2.2, b['r'] * 2.2, 0.9), jit(rng, lin(ROCK[1]), 0.06), TRS((b['x'], -b['z'], H(b['x'], b['z']) - 0.1), rng.random()))

    # --- zona 2: el bosque de los gigantes ---
    for ln in ('bosque', 'seguro', 'raiz'):
        pts = L.lines[ln]['pts']
        for i, p in enumerate(pts[::3]):
            for side in (-1, 1):
                if rng.random() < 0.55:
                    continue
                a = math.atan2(pts[min(len(pts) - 1, i * 3 + 1)][1] - p[1], pts[min(len(pts) - 1, i * 3 + 1)][0] - p[0])
                off = p[4] + 2.2 + rng.random() * 3
                x, z = p[0] - math.sin(a) * off * side, p[1] + math.cos(a) * off * side
                if free(x, z, 1.4):
                    flora['trees'].append(g(x, z, ground_at(x, z), 2.6 + rng.random() * 1.6, 0))
    # (sin troncos caídos por encima de la pista: la cámara de juego pasaba por dentro)
    for k in range(10):
        pts = L.lines['bosque']['pts']
        p = pts[rng.randrange(len(pts))]
        side = 1 if rng.random() < 0.5 else -1
        x, z = p[0] + side * (p[4] + 1.5 + rng.random() * 2), p[1] + rng.random() * 2
        if free(x, z, 0.9):
            mushroom(A, rng, x, z, ground_at(x, z) + 0.2, 1.4 + rng.random() * 1.5)

    # --- zona 3: el río ---
    rx0, rx1 = dc['rio']['cauce']
    bz = dc['rio']['puente'][0][1]
    hr = H(*dc['rio']['puente'][0])
    for k in range(22):
        # piedras del río por fuera del campo (al norte y al sur del tramo jugable) y en las orillas
        x, z = rx0 - 1.5 + rng.random() * (rx1 - rx0 + 3), bz - 30 + rng.random() * 60
        if free(x, z, 0.3):
            A['rock'].mesh(*stone(rng, 0.6 + rng.random() * 0.9, 0.5 + rng.random() * 0.8, 0.5), jit(rng, lin(ROCK[2]), 0.06), TRS((x, -z, hr - 0.9), rng.random()))
    # juncos en las orillas del río
    for k in range(40):
        side = rng.choice((rx0 - 0.3, rx1 + 0.3))
        x, z = side + (rng.random() - 0.5) * 0.6, bz - 14 + rng.random() * 26
        if free(x, z, 0.15):
            flora['grass'].append(g(x, z, hr - 0.45, 0.9 + rng.random() * 0.5))

    # --- zona 4: los molinos ---
    m3 = dc['molinos']['m3']
    mill(A, rng, m3[0] + 3.5, m3[1], H(m3[0], m3[1]) - 1.2, 1.3, True, M, 'tres')
    m1 = dc['molinos']['m1']
    mill(A, rng, m1[0] + 6.5, m1[1] - 4, H(*m1) - 1.3, 1.1, True, M, 'uno')
    for k, (dx, dz, rot) in enumerate(((-6, 8, 0.3), (-7, 14, -0.2), (5.5, 16, 1.2), (6, 6, 0.8), (-6.5, 20, 0.1))):
        x, z = m1[0] + dx, m1[1] + dz - 10
        if free(x, z, 1.8):
            house(A, rng, x, z, ground_at(x, z), rot, 1.0)
    # trigo: matas doradas
    for k in range(40):
        x, z = m1[0] + 4 + rng.random() * 8, m1[1] - 2 + rng.random() * 14
        if free(x, z, 0.4):
            flora['grass'].append(g(x, z, ground_at(x, z), 1.2 + rng.random() * 0.6))
    # banderolas de viento en el barranco del salto
    for w in L.feats['winds']:
        xs_ = [p[0] for p in w['p']]
        zs_ = [p[1] for p in w['p']]
        for zz in (min(zs_) - 0.3, max(zs_) + 0.3):
            for xx in (min(xs_) - 0.3, max(xs_) + 0.3):
                hh = H(xx, zz)
                A['wood'].mesh(*prism(6, 0.06, 0.05, 2.2), lin(0x6e4526), TRS((xx, -zz, hh - 0.3)))

    # --- zona 5: la cascada (ya hecha) y la niebla: rocas de la orilla ---
    # --- zona 6: la gruta de hielo (la galería de la mina baja a un tramo helado) ---
    gal = L.lines['galeria']['pts']
    for p, q in zip(gal, gal[1:]):
        for side in (-0.35, 0.35):
            A['stone'].mesh(*beam(Vector((p[0], -(p[1] + side), p[2] + 0.02)), Vector((q[0], -(q[1] + side), q[2] + 0.02)), 0.05, 0.04), lin(0x8a8f96))
    # carbonera y farol a la entrada de la galería
    gx, gz = dc['mina']['galeria']
    lantern(A, rng, gx + 0.4, gz - 1.6, H(gx, gz) - 0.05)
    lantern(A, rng, gx + 0.4, gz + 1.6, H(gx, gz) - 0.05)
    # la gruta: bóveda de roca alrededor del tramo de hielo, con carámbanos y cristales de hielo
    hielo = L.lines['hielo']['pts']
    ICE_COLS = [0xaee8ff, 0x7fd0ff, 0xd6f4ff]
    for i, p in enumerate(hielo[::2]):
        for side in (-1, 1):
            x, z = p[0] + side * 0.0, p[1]
            q = hielo[min(len(hielo) - 1, i * 2 + 1)]
            a = math.atan2(q[1] - p[1], q[0] - p[0])
            nx_, nz_ = -math.sin(a), math.cos(a)
            x, z = p[0] + nx_ * side * (p[4] + 0.55), p[1] + nz_ * side * (p[4] + 0.55)
            if not L.solid.contains(Point(x, z)):
                crystal(A, rng, x, z, H(p[0], p[1]) - 0.3, 0.7 + rng.random() * 1.1, ICE_COLS[rng.randrange(3)], 0.5)
            # roca de la bóveda, por fuera
            x2, z2 = p[0] + nx_ * side * (p[4] + 2.2), p[1] + nz_ * side * (p[4] + 2.2)
            if free(x2, z2, 0.8):
                A['rock'].mesh(*stone(rng, 2.6, 2.2, 3.4 + rng.random() * 2), jit(rng, mix(lin(ROCK[1]), lin(0xcfe9f5), 0.35), 0.05),
                               TRS((x2, -z2, H(p[0], p[1]) - 1.4), rng.random()))
    for k in range(5):
        bx_, bz_ = dc['mina']['boca']
        x, z = bx_ - 1.5 - rng.random() * 2, bz_ + 1.6 + rng.random() * 0.8
        if free(x, z, 0.5):
            lantern(A, rng, x, z, H(bx_, bz_) - 0.1)
            break

    # --- zona 7: los puentes del abismo ---
    for ln in ('puente1', 'puente2'):
        pts = L.lines[ln]['pts']
        a = math.atan2(pts[-1][1] - pts[0][1], pts[-1][0] - pts[0][0])
        for p in (pts[0], pts[-1]):
            for side in (-1, 1):
                x, z = p[0] - math.sin(a) * 0.9 * side, p[1] + math.cos(a) * 0.9 * side
                A['wood'].mesh(*prism(6, 0.1, 0.08, 1.2), lin(0x6e4526), TRS((x, -z, p[2] - 0.2)))
        for side in (-1, 1):
            path = []
            for t in np.linspace(0, 1, 9):
                x = pts[0][0] + (pts[-1][0] - pts[0][0]) * t - math.sin(a) * 0.9 * side
                z = pts[0][1] + (pts[-1][1] - pts[0][1]) * t + math.cos(a) * 0.9 * side
                path.append(Vector((x, -z, pts[0][2] + 0.95 - 0.35 * math.sin(t * math.pi))))
            A['wood'].mesh(*tube(path, 0.03, 4), lin(0xc9a46a))
    ix, iz = dc['puentes']['isla1']
    A['rock'].mesh(*lathe(10, [(0.5, -14), (2.3, -6), (2.8, -1.0), (2.5, -0.1), (0, -0.1)]), jit(rng, lin(ROCK[0]), 0.05), TRS((ix, -iz, H(ix, iz))))
    hh = H(ix, iz)
    A['wood'].mesh(*prism(6, 0.05, 0.04, 3.0), lin(0x6e4526), TRS((ix - 0.9, -(iz + 1.8), hh)))
    A['cloth'].face([Vector((ix - 0.9, -(iz + 1.8), hh + 2.9)), Vector((ix + 0.1, -(iz + 1.8), hh + 2.65)), Vector((ix - 0.9, -(iz + 1.8), hh + 2.4))], lin(0xd9482f))
    # pilares de roca sueltos en el abismo
    for k in range(6):
        x, z = ix + 2 + rng.random() * 3, iz + 3 + rng.random() * 3
        if free(x, z, 1.2):
            A['rock'].mesh(*lathe(8, [(0.4, -14), (1.2, -5), (1.0, -0.6), (0, -0.4)]), jit(rng, lin(ROCK[k % 3]), 0.05), TRS((x, -z, hh - 1 - rng.random() * 3)))

    # --- zona 8: el descenso del dragón ---
    tw = dc['dragon']['torre']
    tower(A, rng, tw[0], tw[1], H(*tw) - 2.5, H(*tw) + 6.0)
    drg = L.lines['dragon']['pts']
    for k, f in enumerate((0.15, 0.45, 0.75)):
        p = drg[int(len(drg) * f)]
        q = drg[int(len(drg) * f) + 1]
        a = math.atan2(q[1] - p[1], q[0] - p[0])
        side = 1 if k % 2 else -1
        x, z = p[0] - math.sin(a) * (p[4] + 2.0) * side, p[1] + math.cos(a) * (p[4] + 2.0) * side
        if free(x, z, 1.0):
            statue(A, rng, x, z, ground_at(x, z) + 0.4, -a + (math.pi / 2) * side, 1.4)
    dg = next(p for p in L.feats['portals'] if p['id'] == 'dragon')
    tor = L.lines['torre']['pts']
    a = math.atan2(tor[-1][1] - tor[-2][1], tor[-1][0] - tor[-2][0])
    statue(A, rng, dg['a'][0] + math.cos(a) * 2.6, dg['a'][1] + math.sin(a) * 2.6, H(*dg['a']) - 1.6, -a + math.pi, 1.6, mouth=True)
    # (sin arcos por encima del tobogán: la cámara de juego pasaba por dentro de la piedra)

    # --- zona 9: el jardín ---
    ja = L.lines['jardin']['pts']
    for p in ja[::2]:
        for side in (-1, 1):
            x, z = p[0] + (rng.random() - 0.5), p[1] + side * (p[4] + 1.2 + rng.random() * 2.5)
            if free(x, z, 0.9):
                if rng.random() < 0.5:
                    flora['trees'].append(g(x, z, ground_at(x, z) + 0.8, 1.2 + rng.random() * 0.5, 2))
                else:
                    lantern(A, rng, x, z, ground_at(x, z) + 1.0)
    for k in range(30):
        p = ja[rng.randrange(len(ja))]
        x, z = p[0] + (rng.random() - 0.5) * 4, p[1] + (rng.random() - 0.5) * 10
        if free(x, z, 0.3):
            A['leaf'].mesh(*tube([Vector((x, -z, ground_at(x, z) + 0.5)), Vector((x + 0.1, -z, ground_at(x, z) + 3.5))], 0.06, 5), lin(0x7fbf4a))
    # puertas de piedra: los marcos (las hojas las pinta el motor)
    for mv in L.feats['movers']:
        if mv.get('look') == 'gate':
            arch(A, rng, mv['x'], mv['z'] + (0.9 if mv.get('phase') else -0.9) * 1.6, H(mv['x'], mv['z']), math.pi / 2, 0.3, 1.6, 0xc9c2b4, 'stone', 0.3)

    # --- zona 10: el templo ---
    ix, iz = L.cup
    temple(A, rng, ix + 10.5, iz, 0.4, 1.0)
    A['rock'].mesh(*lathe(12, [(0.5, -6), (4.2, -1.5), (4.4, 0.0), (4.0, 0.4), (0, 0.4)]), lin(ROCK[2]), TRS((ix + 10.5, -iz, 0)))
    big_tree(A, rng, ix + 1.0, iz - 11.0, 0.2, 1.25, 0x4fb04a)
    A['rock'].mesh(*lathe(12, [(0.5, -6), (4.6, -1.5), (4.8, 0.0), (4.2, 0.35), (0, 0.35)]), lin(ROCK[1]), TRS((ix + 1.0, -(iz - 11.0), 0)))
    for k in range(10):
        a = TAU * k / 10 + 0.3
        crystal(A, rng, ix + math.cos(a) * (dc['templo']['r'] + 2.2), iz + math.sin(a) * (dc['templo']['r'] + 2.2), 0.3, 0.9, [0x5ad8e8, 0xf2c14a, 0x8a6cff][k % 3])
    # el pretil: pilares bajos sobre el muro del borde de la isla
    for k in range(16):
        a = TAU * k / 16
        if abs(math.atan2(math.sin(a - math.pi), math.cos(a - math.pi))) < 0.3:
            continue
        rr = dc['templo']['r'] - 0.08
        A['white'].mesh(*prism(6, 0.2, 0.18, 0.62), lin(WHITE[0]), TRS((ix + math.cos(a) * rr, -(iz + math.sin(a) * rr), 1.1)))
        A['gold'].mesh(*prism(6, 0.21, 0.0, 0.18), lin(GOLD), TRS((ix + math.cos(a) * rr, -(iz + math.sin(a) * rr), 1.72)))
    # cascaditas del islote del templo al lago
    for k in range(3):
        a = -0.8 + k * 0.8
        x, z = ix + 10.5 + math.cos(a) * 4.3, iz + math.sin(a) * 4.3
        A['fall'].face([Vector((x - 0.4, -z, 0.4)), Vector((x - 0.4, -z, 0.55)), Vector((x + 0.4, -z, 0.55)), Vector((x + 0.4, -z, 0.4))], (1, 1, 1, 1),
                       uvs=[(0, 0), (0, 1), (1, 1), (1, 0)])

    # --- lo lejano: montañas, la montaña del valle detrás de la salida y bosques ---
    cx_, cz_ = (L.play.bounds[0] + L.play.bounds[2]) / 2, (L.play.bounds[1] + L.play.bounds[3]) / 2
    mountains(A, rng, cx_, cz_, 230, 330, 26)
    A['far'].mesh(*lathe(12, [(70, -10), (48, 30), (26, 58), (8, 78), (0, 84)]),
                  lambda i, cen, nrm, pts: mix(lin(0x6f8a74), lin(0xf4f7fb), min(1.0, max(0.0, (cen.z - 52) / 14))), TRS((-70, 80, -8)))
    for k in range(260):
        a = rng.random() * TAU
        r = 75 + rng.random() * 70
        x, z = cx_ + math.cos(a) * r, cz_ + math.sin(a) * r
        if free(x, z, 4):
            hh = ground_at(x, z)
            flora['trees'].append(g(x, z, hh - 1.5, 2.2 + rng.random() * 1.5, 0 if rng.random() < 0.85 else 1))
    # arbustos y flores al borde de la pista
    for ln in L.lines.values():
        if ln['id'] in MINE_LINES or ln['id'] in WOOD_LINES:
            continue
        for p in ln['pts'][::2]:
            side = 1 if rng.random() < 0.5 else -1
            x, z = p[0] + side * (p[4] + 0.7 + rng.random()), p[1] + (rng.random() - 0.5)
            if free(x, z, 0.4) and rng.random() < 0.5:
                flora['shrubs' if rng.random() < 0.5 else 'flowers'].append(g(x, z, H(p[0], p[1]) - 0.25, 0.5 + rng.random() * 0.4))
    return flora


def split(acc, cx, cy, near=45.0):
    """Parte una malla por cuadrantes y lo lejano, para que la cámara descarte lo que no ve."""
    out = {}
    for f, c, u, n in zip(acc.f, acc.c, acc.uv, acc.n):
        p = acc.v[f[0]]
        key = 'lejos' if math.hypot(p.x - cx, p.y - cy) > near else ('e' if p.x > cx else 'o') + ('n' if p.y > cy else 's')
        a = out.setdefault(key, Acc(acc.rep))
        a.face([acc.v[k] for k in f], c, u, n)
    return out


def prototypes(M, rng):
    """Árboles y arbustos tipo, en el origen y de unos 2,6 m y 0,9 m: el motor los repite donde dice `flora`."""
    for name, wide, tall in (('a', 1.0, 1.0), ('b', 0.8, 1.3)):
        wood, leaf = Acc(0.9), Acc()
        trunk = [Vector((0, 0, -0.15)), Vector((0.02, 0.03, 0.5)), Vector((-0.04, 0.02, 1.0)), Vector((0, 0, 1.45 * tall))]
        wood.mesh(*tube(trunk, 0.16, 7, 0.08), (0.5, 0.5, 0.5, 1))
        clumps = [(Vector((0, 0, 2.0 * tall)), 0.75)]
        for i in range(6):
            a = TAU * i / 6 + 0.4 * rng.random()
            clumps.append((Vector((math.cos(a) * 0.7 * wide, math.sin(a) * 0.7 * wide, (1.55 + 0.35 * rng.random()) * tall)), 0.48 + 0.1 * rng.random()))
        for c, r in clumps:
            blob(leaf, rng, c, r, 0xbbbbbb)
        wood.build(f'nocast_proto_tree_{name}_wood', M['wood'])
        leaf.build(f'nocast_proto_tree_{name}_leaf', M['leaf'])
    for name, spread in (('a', 0.3), ('b', 0.42)):
        leaf = Acc()
        blob(leaf, rng, Vector((0, 0, 0.36)), 0.34, 0xbbbbbb)
        for i in range(4):
            a = TAU * i / 4 + rng.random()
            blob(leaf, rng, Vector((math.cos(a) * spread, math.sin(a) * spread, 0.22)), 0.24, 0xbbbbbb)
        leaf.build(f'nocast_proto_bush_{name}_leaf', M['leaf'])


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'valle-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'valle.blend'))
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    with open(a.layout, encoding='utf-8') as fh:
        L = Layout(json.load(fh))
    kit.reset('valle', a.tmp)
    root = kit.ROOT_OB
    noise.seed_set(7)
    M = make_materials()
    M['A'] = {k: Acc(rep) for k, rep in ACCS.items()}
    flora = build_all(L, M, random.Random(23))
    prototypes(M, random.Random(5))
    root['flora'] = json.dumps(flora, separators=(',', ':'))
    cx, cz = (L.play.bounds[0] + L.play.bounds[2]) / 2, (L.play.bounds[1] + L.play.bounds[3]) / 2
    for k, acc in M['A'].items():
        name, mat = NODES[k]
        if k in ('turf', 'ground', 'rock', 'stone', 'wood', 'leaf', 'bark'):
            for part, sub in split(acc, cx, -cz).items():
                sub.build(('nocast_' if part == 'lejos' and not name.startswith('nocast') else '') + f'{name}_{part}', M[mat])
        else:
            acc.build(name, M[mat])
    meshes = [o for o in kit.COLL.objects if o.type == 'MESH']
    count = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    for o in sorted(meshes, key=count, reverse=True)[:14]:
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
