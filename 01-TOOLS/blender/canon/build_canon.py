# Modelo visual del hoyo «El Gran Cañón» (tema granCanon), hecho con bpy: césped, mesas de roca, muros de contención,
# enlosado, puentes, arco, cueva, cañón de alrededor y atrezo. Los muros de la pista, el tonel, las rampas, la arena, los
# obstáculos y la bandera son del motor. El trazado sale de layout.json: la física manda.
#
# Uso: blender -b -P build_canon.py -- [--layout x.json] [--glb out.glb] [--blend out.blend] [--tmp dir]
# Hace falta shapely: variable de entorno CANON_LIBS (ver README.md).
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
import argparse
import json
import math
import os
import random
import shutil
import struct
import sys
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'islas')]

import bpy  # antes que mathutils
import numpy as np
from mathutils import Matrix, Quaternion, Vector, noise
from mathutils.bvhtree import BVHTree

import kit
import props
import terreno as T
from kit import Acc, jit, lin, mix, shade, smooth
from terreno import Malla, partes, pol
from shapely import contains_xy, prepare, set_precision
from shapely.geometry import LineString, Point, Polygon, box as rect
from shapely.ops import unary_union

# ---------- plano de la roca (coordenadas del juego) ----------
MESAS = {
    'plaza': unary_union([
        pol((-18, 10), (-17.2, 5.7), (-8, 5.1), (-1, 5), (0, -1.6), (8.8, -1.6), (8.9, 3), (10.2, 3.5), (10.7, 6.4), (10.2, 9.4), (8.4, 11.6),
            (7.4, 14.4), (3.6, 16.2), (0, 15.8), (-4, 16.4), (-8, 15.2), (-10.4, 17.4), (-17.6, 17.6)),
        pol((-13.9, 3.7), (0.6, 3.7), (0.4, -1.2), (-4.2, -1.2), (-4.8, -5.4), (-8.6, -7.1), (-13.2, -7.1), (-14.3, -2)),
    ]).difference(pol((-20, 3.6), (-6, 3.55), (-2.6, 4.0), (-2.4, 4.35), (-5.5, 5.3), (-20, 5.4))),
    'green': pol((-16.4, -10.2), (-16, -16.2), (-11, -18.2), (-6.6, -17), (-6.1, -14.5), (-6.3, -10.6), (-8.4, -9.3), (-13.4, -9.3)),
    'medio': pol((-3.2, -10.6), (-1.6, -7.2), (-0.6, -5.6), (1, -4.9), (6.2, -4.4), (6.3, -9.2), (3.4, -11), (1.6, -12.5), (0.2, -14.9), (-3.2, -14.9)),
    'torre': pol((12.4, 3.7), (16, 4.1), (19.2, 2.2), (19.3, -8), (16.2, -10), (11.4, -9.6), (11.3, -5), (11.4, -1), (12.4, -0.6)),
}
# aquí no puede haber roca: los dos saltos y los vanos de los puentes
SALTOS = unary_union([
    pol((-15.5, -8.9), (-13.4, -9.3), (-8.4, -9.3), (-7.4, -8.9), (-7.2, -7.6), (-8.6, -7.1), (-13.3, -7.1), (-15.5, -7.6)),
    pol((0.4, -4.4), (1.35, -4.9), (5.75, -4.9), (6.6, -4.3), (6.2, -2.9), (4.9, -2.5), (1.6, -2.5), (0.6, -2.9)),
])
VANOS = unary_union([
    pol((8.75, -2.5), (12.35, -2.5), (12.35, 3.0), (10.4, 3.3), (8.75, 2.95)),
    pol((6.2, -11.5), (11.05, -11.5), (11.05, -4), (6.2, -4)),
    pol((-6.05, -16), (-3.5, -16), (-3.5, -9.5), (-6.05, -9.5)),
])
# cuánto baja la tierra respecto a la pista (deja ver el muro de contención): x, z, radios, bajada
HOYAS = [(0.3, 15.6, 8.2, 3.0, 0.95), (-7.4, 11.6, 3.6, 3.6, 0.8), (-7.6, 5.4, 4.6, 1.2, 0.45), (6.6, 12.4, 2.6, 3.4, 0.7),
         (18.6, -2, 1.6, 7, 0.3), (-11, -18, 6, 2.2, 0.25), (-14.6, 1.5, 1.6, 6, 0.2)]
LOSAS = [pol((-0.4, 4.6), (2.0, 4.6), (2.0, 10.7), (-1.5, 10.7), (-1.2, 7.4)), pol((8.3, 3.3), (10.1, 3.7), (10.4, 6.4), (9.9, 9.0), (8.3, 9.3), (5.9, 11.8), (5.9, 9.3), (8.3, 9.3))]
MOLINO, TORRE = (-7.25, -2.75), (12.95, -2.75)
CUEVA = (-1.0, 5.9)


class Cota:
    """Altura de la tierra: la de la pista más cercana de su mesa, con hoyas y ondas."""

    def __init__(self, L, cesped):
        self.L = L
        self.orillas = {}
        for k, g in cesped.items():
            q = []
            for p in partes(g):
                for r in [p.exterior, *p.interiors]:
                    n = max(8, int(r.length / 0.25))
                    q += [r.interpolate(i / n, normalized=True) for i in range(n)]
            self.orillas[k] = np.array([(c.x, c.y, L.suelo(c.x, c.y)) for c in q])

    def __call__(self, k, x, y):
        a = self.orillas[k]
        d2 = np.maximum((a[:, 0] - x) ** 2 + (a[:, 1] - y) ** 2, 1e-7)
        w = 1 / d2 ** 1.6
        d = math.sqrt(d2.min())
        h = float((w * a[:, 2]).sum() / w.sum())
        baja = 0.03
        for hx, hz, rx, rz, b in HOYAS:
            baja += b * (1 - smooth(0.55, 1.0, math.hypot((x - hx) / rx, (-y - hz) / rz)))
        losa = any(z.distance(Point(x, y)) < 0.3 for z in LOSAS)
        onda = 0 if losa else (0.13 * T.ruido(x, y, 0.55) + 0.05 * T.ruido(x, y, 1.6, 4)) * smooth(0.25, 1.2, d)
        h += min(onda, 0.06 if d < 1 else 0.2) - baja
        dp = self.L.zona_puentes.distance(Point(x, y))
        if dp < 0.4:
            h = min(h, h - 0.36 * (1 - smooth(0.02, 0.4, dp)))
        return h


# ---------- suelo ----------
def plano_mesas(L, rng):
    """Planta de cada mesa y de su césped (hasta el filo exterior del muro)."""
    firmes = {k: unary_union([p for p in partes(L.firme) if g.buffer(1).contains(p.representative_point())]) for k, g in MESAS.items()}
    corte = unary_union([L.zona_puentes, SALTOS])
    cesped = {k: g.buffer(T.MURO, join_style='mitre').difference(corte).buffer(0) for k, g in firmes.items()}
    mesas, centros = {}, {}
    otras = Polygon()
    for k, base in MESAS.items():
        g, cen = T.planta(rng, base.union(cesped[k].buffer(0.25)))
        g = T.limpia(g.difference(otras.buffer(0.9)))
        g = g.union(cesped[k].buffer(0.42, quad_segs=2)).difference(unary_union([SALTOS, VANOS]).difference(cesped[k])).union(cesped[k])
        g = max(partes(g), key=lambda p: p.area)
        g = Polygon(g.exterior, [r for r in g.interiors if Polygon(r).area > 0.3])
        mesas[k], centros[k] = g, cen
        otras = otras.union(g)
    return mesas, centros, cesped


def suelo(L, mesas, centros, cesped, sombras, rng):
    """Césped, tierra, muros de contención y acantilado en mallas soldadas entre sí."""
    cota = Cota(L, cesped)
    verde = unary_union(list(cesped.values()))
    copa = Point(L.copa).buffer(T.CUP_R, quad_segs=8)
    todo = unary_union(list(mesas.values()))
    finos = lambda g, s: g.segmentize(s)
    trazos = set_precision(unary_union([finos(todo.boundary, 1.1), finos(verde.boundary, 0.45), finos(L.firme.boundary, 0.28).intersection(verde), copa.exterior]), 1e-4)
    prepare(trazos)
    prepare(todo), prepare(verde)
    # puntos: rejilla fina a lo largo de las cuestas y en el green, 0,5 m en el resto, y al azar en la tierra
    pts = []
    cuestas = []
    for s in L.d['slopes']:
        x0, x1, y0, y1 = s['x'] - s['w'] / 2, s['x'] + s['w'] / 2, -s['z'] - s['d'] / 2, -s['z'] + s['d'] / 2
        cuestas.append(rect(x0, y0 - 0.2, x1, y1 + 0.2))
        n = round((x1 - x0) / 0.125)
        for i in range(n + 1):
            for j in range(5):
                pts.append((x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * (j + 0.5) / 5))
    cuestas = unary_union(cuestas)
    X0, Y0, X1, Y1 = verde.bounds
    for i in range(int((X1 - X0) / 0.25) + 2):
        for j in range(int((Y1 - Y0) / 0.25) + 2):
            x, y = math.floor(X0) + i * 0.25, math.floor(Y0) + j * 0.25
            if (i % 2 or j % 2) and math.hypot(x - L.copa[0], y - L.copa[1]) > 3.1:
                continue
            if contains_xy(verde, x, y) and cuestas.distance(Point(x, y)) > 0.1:
                pts.append((x, y))
    X0, Y0, X1, Y1 = todo.bounds
    for i in range(int((X1 - X0) / 0.42) + 1):
        for j in range(int((Y1 - Y0) / 0.42) + 1):
            x, y = X0 + (i + rng.uniform(0.15, 0.85)) * 0.42, Y0 + (j + rng.uniform(0.15, 0.85)) * 0.42
            if contains_xy(todo, x, y) and not contains_xy(verde, x, y):
                pts.append((x, y))
    pts = [p for p in pts if trazos.distance(Point(p)) > 0.11]
    lineas = [list(g.coords) for g in getattr(trazos, 'geoms', [trazos])]
    V, tris = T.triangular(lineas, pts)

    M = {k: Malla() for k in ('cesped', 'tierra', 'sillar', 'roca')}
    de_mesa = lambda x, y: min(mesas, key=lambda k: mesas[k].distance(Point(x, y)))
    vt, ve, vk = {}, {}, {}
    cimas = {}  # altura del césped y de la coronación del muro
    borde_v, borde_m = verde.boundary, todo.boundary
    parches = [(rng.uniform(X0, X1), rng.uniform(Y0, Y1), rng.random()) for _ in range(260)]
    PX = np.array(parches)
    ct, ce = {}, {}

    def cima(i):
        if i not in cimas:
            cimas[i] = Vector((*V[i], L.suelo(*V[i])))
        return cimas[i]

    def corona(i):
        if i not in vk:
            vk[i] = M['sillar'].vert(cima(i))
        return vk[i]

    def turf(i):
        if i not in vt:
            x, y = V[i]
            vt[i] = M['cesped'].vert(cima(i))
            tono = PX[np.argmin((PX[:, 0] - x) ** 2 + (PX[:, 1] - y) ** 2), 2]
            c = mix(lin(T.CESPED[0]), lin(T.CESPED[1]), 0.6 * tono + 0.4 * (0.5 + 0.8 * T.ruido(x, y, 0.5)))
            a = math.atan2(y - L.copa[1], x - L.copa[0])
            r = 2.3 + 0.3 * math.sin(a * 3 + 1) + 0.16 * math.sin(a * 5)
            c = mix(c, lin(T.CLARO[int((x + y) // 0.6) % 2]), 0.85 * (1 - smooth(r - 0.15, r + 0.15, math.hypot(x - L.copa[0], y - L.copa[1]))))
            ct[i] = shade(c, 0.7 + 0.3 * smooth(0.12, 0.6, borde_v.distance(Point(x, y))))
        return vt[i]

    def tierra(i):
        if i not in ve:
            x, y = V[i]
            h = cota(de_mesa(x, y), x, y)
            en_borde = borde_v.distance(Point(x, y)) < 2e-3
            if en_borde:
                h = min(h, L.suelo(x, y) - 0.03)
            ve[i] = M['tierra'].vert((x, y, h))
            c = mix(lin(T.TIERRA[0]), lin(T.TIERRA[1]), 0.5 + 0.9 * T.ruido(x, y, 0.7))
            c = mix(c, lin(T.TIERRA[2]), smooth(0.05, 0.5, T.ruido(x, y, 1.3, 9)))
            c = mix(lin(T.ROCA_ALTA[2]), c, 0.45 + 0.55 * smooth(0.05, 0.8, borde_m.distance(Point(x, y))))
            d = verde.distance(Point(x, y))
            c = shade(c, 1 - 0.42 * math.exp(-d / 0.28))
            for sx, sy, r, k in sombras:
                q = math.hypot(x - sx, y - sy)
                if q < r * 1.6:
                    c = shade(c, 1 - k * (1 - smooth(r * 0.5, r * 1.6, q)))
            if L.zona_puentes.distance(Point(x, y)) < 0.25:
                c = shade(c, 0.5)
            ce[i] = c
        return ve[i]

    lado, clase = {}, {}
    sobra = 0
    for t in tris:
        x, y = sum(V[i].x for i in t) / 3, sum(V[i].y for i in t) / 3
        if contains_xy(verde, x, y):
            if contains_xy(copa, x, y):
                continue
            if contains_xy(L.firme, x, y):
                M['cesped'].cara([turf(i) for i in t], [ct[i] for i in t], [(V[i].x / 1.6, V[i].y / 1.6) for i in t])
            else:  # bajo la mitad de fuera del muro no hay césped, sino la coronación del muro de contención
                M['sillar'].cara([corona(i) for i in t], [(0.5, 0.46, 0.43, 1)] * 3, [(V[i].x / 2, V[i].y / 2) for i in t])
            k = 'c'
        elif contains_xy(todo, x, y):
            ids = [tierra(i) for i in t]
            M['tierra'].cara(ids, [ce[i] for i in t], [(V[i].x / 3, V[i].y / 3) for i in t])
            k = 't'
        else:
            continue
        for a, b in zip(t, t[1:] + t[:1]):
            lado[a, b] = k
    # muro de contención: de cada arista entre césped y tierra
    juntas = [(a, b) for (a, b), k in lado.items() if k == 'c' and lado.get((b, a)) == 't']
    S = M['sillar']
    for cad, cerr in T.cadenas(juntas):
        ids = cad + cad[:1] if cerr else cad
        s, cols = 0.0, []
        for i in ids:
            a, b = cima(i), M['tierra'].v[ve[i]]
            alto = a.z - b.z
            cols.append([S.vert(a.lerp(b, t)) for t in (0, 0.35, 1)] + [alto])
        for (i, j), A, B in zip(zip(ids, ids[1:]), cols, cols[1:]):
            l = (V[i] - V[j]).length
            col = lambda A: ((0.62,) * 3 + (1,), (1, 0.98, 0.95, 1), (0.42, 0.38, 0.36, 1) if A[3] > 0.15 else (0.6, 0.55, 0.52, 1))
            ca, cb = col(A), col(B)
            for r in (0, 1):
                S.cara((A[r + 1], B[r + 1], B[r], A[r]), (ca[r + 1], cb[r + 1], cb[r], ca[r]), ((s / 2, S.v[A[r + 1]].z / 2), ((s + l) / 2, S.v[B[r + 1]].z / 2), ((s + l) / 2, S.v[B[r]].z / 2), (s / 2, S.v[A[r]].z / 2)))
            s += l
    # acantilado: del borde de la mesa (tierra o césped) hacia la bruma
    en_copa = lambda i: abs(math.hypot(V[i].x - L.copa[0], V[i].y - L.copa[1]) - T.CUP_R) < 1e-3
    filo = [(a, b) for a, b in lado if (b, a) not in lado and not (en_copa(a) and en_copa(b))]
    R = M['roca']
    for cad, cerr in T.cadenas(filo):
        if not cerr:
            print('AVISO: borde de mesa sin cerrar', len(cad))
            continue
        n, anillo = len(cad), []
        kind = [lado[cad[i], cad[(i + 1) % n]] for i in range(n)]
        for i in range(n):
            de = {'c': lambda q: cima(q), 't': lambda q: M['tierra'].v[ve[q]]}
            ks = list(dict.fromkeys((kind[i - 1], kind[i])))
            p = [de[k](cad[i]) for k in ks]
            if len(p) == 2:  # la junta entre césped y tierra lleva el mismo punto intermedio que el muro
                p.insert(1, p[ks.index('c') and 1].lerp(p[ks.index('t') and 1], 0.35))
            anillo += [R.vert(q) for q in p]
        k = de_mesa(*V[cad[0]])
        T.acantilado(R, anillo, centros[k], k, z0=1.2 if k == 'plaza' else None)
    return M, cota, todo, verde


# ---------- roca suelta ----------
def contrafuertes(L, R, mesas, todo, rng):
    """Columnas más bajas arrimadas a las mesas: el escalonado de las referencias."""
    canones = unary_union([pol((-4, -5.6), (0, -5.2), (11.2, -5.8), (11.2, -0.4), (8.5, -0.9), (0.3, -0.9), (-4, -1)), pol((-16.8, -9.8), (-6.2, -9.8), (-4.4, -6.6), (-9, -6.8), (-16.8, -6.6))])
    fuera = unary_union([SALTOS.buffer(0.25), canones, VANOS.buffer(-0.05), L.zona_puentes.buffer(0.3), L.pista.buffer(0.35)])
    puestas, n = [], 0
    anchas = {k: h.buffer(0.35) for k, h in mesas.items()}
    prepare(fuera)
    for k, g in mesas.items():
        ring, s = g.exterior, 0.0
        while s < ring.length:
            for vuelta in (0, 1):
                r = rng.uniform(0.85, 1.7) * (1 if vuelta == 0 else 1.15)
                a, b, c = (ring.interpolate((s + t) % ring.length) for t in (-0.5, 0, 0.5))
                t = Vector((c.x - a.x, c.y - a.y))
                if t.length < 0.3:
                    continue
                t.normalize()
                o = Vector((t.y, -t.x)) * (1 if ring.is_ccw else -1)
                d = rng.uniform(0.15, 0.75) * r + vuelta * rng.uniform(0.9, 1.7)
                x, y = b.x + o.x * d, b.y + o.y * d
                q = Point(x, y).buffer(r * 0.95)
                if fuera.intersects(q) or any(q.intersects(h) for j, h in anchas.items() if j != k):
                    continue
                if any(math.hypot(x - px, y - py) < 0.62 * (r + pr) for px, py, pr in puestas):
                    continue
                top = rng.uniform(-1.6, 0.1) if vuelta == 0 else rng.uniform(-5.0, -1.8)
                T.peña(R, rng, x, y, r, top, rep=4, tierra=0.5)
                puestas.append((x, y, r))
                n += 1
            s += rng.uniform(1.5, 2.6)
    print('contrafuertes', n)
    return puestas


def tapon(R, x, y, z0, z1):
    """Bloque de roca pegado a la pared bajo el green: tapa la testa del muro del motor, que asoma sobre el salto."""
    rng = random.Random('tapon')
    aros = []
    # (z, borde izquierdo, borde derecho, frente): anchos desiguales, cantos vivos y arriba en rampa, como un estrato más
    for z, a, b, f in ((z0, -0.3, 0.3, 0.1), (z0 + 0.7, -0.55, 0.42, 0.18), (z0 + 1.2, -0.4, 0.34, 0.11),
                       (z0 + 1.28, -0.66, 0.55, 0.19), (z1 - 0.3, -0.6, 0.38, 0.17), (z1, -0.44, 0.28, 0.14)):
        aros.append([R.vert((x + dx + rng.uniform(-0.04, 0.04), y - dy + rng.uniform(-0.012, 0.012), z - (0.2 if z == z1 and dx == a else 0)))
                     for dx, dy in ((a, -0.1), (a * 0.7, f * 0.8), (-0.14, f), (0.2, f), (b, f * 0.45), (b * 0.8, -0.2), (a * 0.8, -0.2))])
    tonos = [shade(lin(T.ROCA_BAJA[0]), 0.9), lin(T.ROCA_ALTA[1]), shade(lin(T.ROCA_ALTA[3]), 0.62), lin(T.ROCA_ALTA[0]), lin(T.ROCA_ALTA[2]), shade(lin(T.ROCA_ALTA[2]), 1.1)]
    uv = lambda i: ((R.v[i].x + R.v[i].y) / 4, R.v[i].z / 4)
    for a, (A, B) in enumerate(zip(aros, aros[1:])):
        for i in range(7):
            q = (A[i], A[(i + 1) % 7], B[(i + 1) % 7], B[i])
            R.cara(q, (tonos[a], tonos[a], tonos[a + 1], tonos[a + 1]), [uv(k) for k in q], [0.0] * 4)
    for aro, c in ((aros[-1], tonos[-1]), (aros[0][::-1], tonos[0])):
        R.cara(aro, [c] * 7, [uv(k) for k in aro], [0.0] * 7)


def arco(R, p0, p1, z0, ztop, ancho, grueso, rng, bloques=7):
    """Puente natural: bloques en arco con surco entre uno y otro, plano por arriba."""
    a, b = Vector((*p0, 0)), Vector((*p1, 0))
    eje = (b - a).normalized()
    lado = Vector((-eje.y, eje.x, 0))
    ns, filas, v = 10, [], 0.0
    ts = []
    for k in range(bloques):
        w = 1 / bloques
        ts += [(k * w + w * f, q) for f, q in ((0.04, 0.88), (0.22, 1.04), (0.78, 1.03), (0.96, 0.9))]
    ant = None
    base = [rng.uniform(0.9, 1.1) for _ in range(bloques)]
    fase = [[rng.uniform(0.93, 1.07) for _ in range(ns)] for _ in range(bloques)]
    for i, (t, q) in enumerate(ts):
        c = a.lerp(b, t) + Vector((0, 0, z0 + (ztop - grueso / 2 - z0) * math.sin(math.pi * t) ** 0.55))
        d = (a.lerp(b, min(1, t + 0.01)) + Vector((0, 0, z0 + (ztop - grueso / 2 - z0) * math.sin(math.pi * min(1, t + 0.01)) ** 0.55))) - (a.lerp(b, max(0, t - 0.01)) + Vector((0, 0, z0 + (ztop - grueso / 2 - z0) * math.sin(math.pi * max(0, t - 0.01)) ** 0.55)))
        d.normalize()
        up = lado.cross(d) * -1
        if up.z < 0 or abs(up.z) < 1e-3:
            up = d.cross(lado)
        k = i // 4
        pie = 1 + 0.55 * (2 * abs(t - 0.5)) ** 2.2
        ids, cols, ms = [], [], []
        for j in range(ns):
            g = math.tau * (j + 0.5) / ns
            cu, su = math.cos(g), math.sin(g)
            f = (abs(cu) ** 3 + abs(su) ** 3) ** (-1 / 3)  # sección de bloque con cantos romos
            p = c + lado * cu * f * ancho / 2 * q * base[k] * pie * fase[k][j] + up * su * f * grueso / 2 * q * base[k] * fase[k][j]
            ids.append(R.vert(p))
            tono = mix(lin(T.ROCA_ALTA[k % 4]), lin(T.ROCA_BAJA[k % 3]), smooth(0.2, -1.0, su) * 0.7)
            m = T.bruma_en(p.z)
            cols.append(mix(shade(tono, (0.55 if q < 0.95 else 1.0) * (1.12 if su > 0.6 else 0.9 if su > -0.5 else 0.62)), (0, 0, 0, 1), m))
            ms.append(m)
        if filas:
            v += (c - ant).length / 4
        ant = c
        filas.append((ids, cols, v, ms))
    for A, B in zip(filas, filas[1:]):
        for j in range(ns):
            h = (j + 1) % ns
            u0, u1 = j / ns, (j + 1) / ns
            R.cara((A[0][j], A[0][h], B[0][h], B[0][j]), (A[1][j], A[1][h], B[1][h], B[1][j]), ((A[2], u0), (A[2], u1), (B[2], u1), (B[2], u0)), (A[3][j], A[3][h], B[3][h], B[3][j]))
    R.pie.update(filas[0][0] + filas[-1][0])


def cueva(R, x, y, z, rot, rng):
    """Peñasco hueco con la boca hacia -y (el sur del juego), como la cueva de la referencia."""
    cs, sn = math.cos(rot), math.sin(rot)
    P = lambda px, py: (x + px * cs - py * sn, y + px * sn + py * cs)
    zb = z - 0.6
    for px, py, r, h in ((-0.95, 0.05, 0.52, 1.02), (0.95, 0.1, 0.5, 0.92), (-0.62, 0.85, 0.6, 1.5), (0.6, 0.9, 0.62, 1.32), (0.0, 1.25, 0.62, 1.75), (-1.35, 0.7, 0.42, 0.62)):
        T.peña(R, rng, *P(px, py), r, z + h, zb, 0.42, rep=4)
    arco(R, P(-0.95, 0.12), P(0.95, 0.16), z - 0.3, z + 1.42, 0.85, 0.62, rng, 5)
    # el fondo, casi negro
    q = [R.vert((*P(px, py), z + h)) for px, py, h in ((-0.75, 0.42, -0.3), (0.75, 0.42, -0.3), (0.75, 0.42, 1.15), (-0.75, 0.42, 1.15))]
    R.cara(q, [(0.02, 0.011, 0.008, 1)] * 2 + [(0.008, 0.004, 0.003, 1)] * 2, [(0, 0), (0.3, 0), (0.3, 0.3), (0, 0.3)])
    R.pie.update(q)
    return [(*P(0, 0.6), 1.5, 0.35)]


def vecinas(R, rng):
    """Mesas de alrededor: cerca, con sitio para vestirlas. Devuelve [(planta, altura)] de sus tapas."""
    el = lambda x, z, rx, rz: Polygon([(x + rx * math.cos(a) * (1 + 0.12 * math.sin(3 * a + x)), -z + rz * math.sin(a) * (1 + 0.1 * math.cos(2 * a + z))) for a in np.linspace(0, math.tau, 15)[:-1]])
    out = []
    # x, z, radios, [cota de cada escalón]
    for x, z, rx, rz, pisos in (
        (-1.5, -21.5, 6.4, 3.4, (1.9, 4.4)), (10.5, -18.5, 7.6, 4.8, (1.7, 4.6, 8.0)), (24.5, -12.5, 4.6, 5.2, (1.9, 4.8, 7.6)),
        (26.2, 3.5, 4.4, 5.0, (0.9, 3.4)), (18.8, 13.6, 5.2, 4.8, (-0.35, 0.9)), (7.6, 22.4, 4.4, 3.0, (-1.9,)), (-4.8, 21.8, 3.7, 3.0, (-1.2, -0.2)),
        (-23.6, 13.6, 3.5, 4.6, (0.9, 2.3)), (-22.2, 0.4, 4.2, 5.2, (0.3, 2.5)), (-23.4, -14, 5.0, 4.8, (1.8, 4.6, 7.0)), (-10.5, -26.5, 5.6, 4.0, (3.2, 6.5)),
    ):
        ant = -15.0
        cx, cz, kx, kz = x, z, rx, rz
        for i, h in enumerate(pisos):
            g, f = T.meseta(R, rng, el(cx, cz, kx, kz), h, ant, 1.0 if i == 0 else 1.15, paso=(2.0, 3.6), seg=1.55, nest=5 if i == 0 else None)
            out.append((g, f, el(cx, cz, kx, kz)))
            ant = h - 0.5
            lejos = Vector((cx, cz)).normalized()
            kx, kz = kx * rng.uniform(0.56, 0.68), kz * rng.uniform(0.56, 0.68)
            cx, cz = cx + lejos.x * kx * 0.35, cz + lejos.y * kz * 0.35
    return out


def lejania(R, rng):
    """Mesas y paredes del fondo, con la bruma ya puesta, y el suelo del cañón."""
    el = lambda x, z, rx, rz: Polygon([(x + rx * math.cos(a) * (1 + 0.16 * math.sin(3 * a + x)), -z + rz * math.sin(a) * (1 + 0.14 * math.cos(2 * a + z))) for a in np.linspace(0, math.tau, 13)[:-1]])
    for x, z, rx, rz, pisos in (
        (-28, -38, 11, 8, (4, 10, 15)), (-8, -47, 9, 7, (6, 13)), (14, -42, 12, 8, (3, 9, 16)), (37, -36, 11, 9, (5, 12, 18)), (46, -10, 9, 11, (3, 10)),
        (47, 17, 10, 10, (1, 6, 10)), (32, 38, 10, 8, (-2, 3)), (6, 48, 12, 7, (-3, 1)), (-22, 42, 11, 8, (-1, 4)), (-45, 24, 10, 11, (2, 8)), (-46, -8, 9, 11, (4, 11, 15)),
        (-60, -42, 14, 12, (8, 18)), (-20, -76, 17, 10, (9, 21)), (24, -76, 18, 11, (8, 17, 25)), (66, -48, 15, 14, (10, 21)), (80, 0, 13, 17, (7, 17)),
        (68, 48, 16, 13, (4, 12)), (14, 84, 20, 11, (1, 7)), (-44, 74, 16, 12, (3, 10)), (-80, 32, 13, 16, (6, 15)), (-82, -10, 12, 15, (8, 19)),
    ):
        d = math.hypot(x, z)
        n = 0.05 + 0.42 * smooth(30, 95, d)
        ant = -15.0
        for i, h in enumerate(pisos):
            e = 2.6 if d < 60 else 4.2
            T.meseta(R, rng, el(x, z, rx, rz), h, ant, e, n, rep=9 if d < 60 else 14, paso=(4.5, 8) if d < 60 else (8, 14), seg=3.6 if d < 60 else 7, nest=3, onda=0.1)
            ant = h - 1.5
            rx, rz = rx * 0.66, rz * 0.66
    # cerco del horizonte
    pts = [((128 + 11 * math.sin(a * 7) + 7 * math.sin(a * 11 + 1)) * math.cos(a), (128 + 11 * math.sin(a * 7) + 7 * math.sin(a * 11 + 1)) * math.sin(a)) for a in np.linspace(0, math.tau, 97)[:-1]]
    for j, (dz, ex) in enumerate(((15, 0), (27, 13))):
        ids = [R.vert((x * (1 + ex / 128), y * (1 + ex / 128), dz + 3 * T.ruido(x, y, 0.05, j))) for x, y in reversed(pts)]
        filas = [ids]
        for hh, k in ((dz * 0.66, 0.985), (dz * 0.62, 0.965), (dz * 0.3, 0.955), (dz * 0.26, 0.93), (-15, 0.92)):
            filas.append([R.vert((R.v[i].x * k, R.v[i].y * k, hh + 1.5 * T.ruido(R.v[i].x, R.v[i].y, 0.09, j + hh))) for i in ids])
        n = len(ids)
        for r, (A, B) in enumerate(zip(filas, filas[1:])):
            m = 0.62 + 0.12 * j
            for i in range(n):
                k = (i + 1) % n
                q = (B[i], B[k], A[k], A[i])
                mm = [max(m, T.bruma_en(R.v[w].z)) for w in q]
                c = lin(T.ROCA_ALTA[(r + i // 3) % 4])
                R.cara(q, [mix(shade(c, 0.7 if r % 2 else 1), (0, 0, 0, 1), w) for w in mm], [((i + d) * 0.6, R.v[w].z / 14) for d, w in zip((0, 1, 1, 0), q)], mm)
        R.pie.update(range(ids[0], len(R.v)))
    # suelo del cañón: todo bruma
    c = R.vert((0, 0, -14.6))
    ids = [R.vert((190 * math.cos(a), 190 * math.sin(a), -14.6)) for a in np.linspace(0, math.tau, 33)[:-1]]
    for a, b in zip(ids, ids[1:] + ids[:1]):
        R.cara((c, a, b), [(0, 0, 0, 1)] * 3, [(0, 0), (1, 0), (1, 1)], [1.0] * 3)
    R.pie.update([c, *ids])


# ---------- obra ----------
ID4 = Matrix.Identity(4)


def tabla(acc, a, b, w, t, rng, color=None, canto=0.012, up=(0, 0, 1), k=1.0):
    props._tabla(acc, ID4, a, b, w, t, rng, color, canto, up, -99, 0.1)


def enlosado(acc, zonas, tapado, altura, rng):
    """Losas irregulares, un dedo por encima de la tierra, con el canto en chaflán."""
    n = 0
    ang = 0.3
    ca, sa = math.cos(ang), math.sin(ang)
    for z in zonas:
        z = z.buffer(-0.02).difference(tapado)
        prepare(z)
        x0, y0, x1, y1 = z.bounds
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        nudo = {}

        def nd(i, j):
            if (i, j) not in nudo:
                u, v = i * 0.74 + (0.37 if j % 2 else 0) + rng.uniform(-0.12, 0.12), j * 0.56 + rng.uniform(-0.08, 0.08)
                nudo[i, j] = Vector((cx + u * ca - v * sa, cy + u * sa + v * ca))
            return nudo[i, j]

        for i in range(-9, 10):
            for j in range(-10, 11):
                q = [nd(i, j), nd(i + 1, j), nd(i + 1, j + 1), nd(i, j + 1)]
                c = sum(q, Vector((0, 0))) / 4
                g = T.limpia(Polygon(q).buffer(-0.035, join_style='mitre'), 0.05)
                g = max(partes(g.intersection(z)), key=lambda p: p.area, default=None)
                if g is None or g.area < 0.13 or rng.random() < 0.07:
                    continue
                pts = T.anillo_de(partes(g)[0], 9)
                h = max(altura(p[0], p[1]) for p in pts) + rng.uniform(0.012, 0.03)
                col = shade(lin(rng.choice((0xb59a7c, 0xa98c70, 0xc0a486, 0xa08470))), rng.uniform(0.88, 1.08))
                m = [(c.x + (p[0] - c.x) * 0.93, c.y + (p[1] - c.y) * 0.93, h) for p in pts]
                a = [(*p, h - 0.018) for p in pts]
                b = [(*p, h - 0.09) for p in pts]
                acc.face(m, col)
                for r, s, k0, k1 in ((a, m, 0.8, 0.92), (b, a, 0.4, 0.7)):
                    for e in range(len(pts)):
                        f = (e + 1) % len(pts)
                        acc.face([r[e], r[f], s[f], s[e]], [shade(col, k0)] * 2 + [shade(col, k1)] * 2)
                n += 1
    print('losas', n)


def puente(L, k, W, H, todo, rng):
    """Puente de tablas a la altura exacta de la pista, con barandilla en la línea del muro, pilotes y tornapuntas."""
    a, b = Vector((*k['a'], 0)), Vector((*k['b'], 0))
    d = (b - a).normalized()
    s = Vector((-d.y, d.x, 0))
    largo = (b - a).length
    z = lambda t: L.motor(*(a + d * min(max(t, 0), largo)).xy)
    pt = lambda t, u, h: a + d * t + s * u + Vector((0, 0, h))
    n = round(largo / 0.2)
    p = largo / n
    alto = []
    for i in range(n):
        t0, t1 = i * p + 0.005, (i + 1) * p - 0.005
        z0, z1 = z(t0), z(t1)
        up = (Vector((0, 0, 1)) * (t1 - t0) - d * (z1 - z0)).normalized()
        e = up * -0.03
        r = [k['w'] / 2 + rng.uniform(0.12, 0.24) for _ in (0, 1)]
        tm, zm = (t0 + t1) / 2, (z0 + z1) / 2
        col = rng.choice((0x9c8064, 0x8f755b, 0xad8f6f, 0x87705a))
        tabla(W, pt(tm, -r[0], zm) + e, pt(tm, r[1], zm) + e, t1 - t0, 0.06, rng, col, 0, up)
        alto += [(pt(t, u, 0), zm + (z1 - z0) * (t - tm) / (t1 - t0)) for t in (t0, tm, t1) for u in (-0.8, 0, 0.8)]
    # vano libre: donde no hay mesa debajo
    ts = [i * largo / 60 for i in range(61) if not todo.contains(Point(pt(i * largo / 60, 0, 0).xy))]
    g0, g1 = min(ts), max(ts)
    for u in (-0.78, 0, 0.78):
        for i in range(6):
            t0, t1 = largo * i / 6, largo * (i + 1) / 6
            tabla(W, pt(t0, u * k['w'] / 2, z(t0) - 0.16), pt(t1, u * k['w'] / 2, z(t1) - 0.16), 0.13, 0.19, rng, 0x6c5747, 0)
    vano = g1 - g0
    for t in ((g0 + vano * 0.28, g1 - vano * 0.28) if vano > 1.9 else ((g0 + g1) / 2,)):
        zt = z(t) - 0.36
        u = k['w'] / 2
        tabla(W, pt(t, -u - 0.3, zt), pt(t, u + 0.3, zt), 0.2, 0.2, rng, 0x745d4c, 0.02)
        pie = lambda q, h: pt(t, q * (u - 0.12 + 0.07 * (zt - h)), h)
        for q in (-1, 1):
            tabla(H, pie(q, zt - 0.08), pie(q, -10.5), 0.19, 0.19, rng, 0x745d4c, 0, s)
            fin = g0 if t < (g0 + g1) / 2 or vano <= 1.9 else g1
            for f in ({g0, g1} if vano <= 1.9 else {fin}):
                tabla(H, pie(q, zt - 1.35), pt(f, q * u * 0.8, z(f) - 0.42), 0.12, 0.13, rng, 0x7c6552, 0)
        for h0, h1 in ((zt - 0.25, zt - 1.9), (zt - 2.0, zt - 4.0), (zt - 4.1, zt - 6.4)):
            tabla(H, pie(-1, h0) + d * 0.1, pie(1, h1) + d * 0.1, 0.1, 0.06, rng, 0x7c6552, 0, d)
            tabla(H, pie(1, h0) - d * 0.1, pie(-1, h1) - d * 0.1, 0.1, 0.06, rng, 0x7c6552, 0, d)
            tabla(H, pie(-1, h1 - 0.05) + d * 0.02, pie(1, h1 - 0.05) + d * 0.02, 0.12, 0.12, rng, 0x745d4c, 0)
    # barandilla: una por cada muro del trazado que cae en el puente
    for p0, p1 in L.segs:
        m = Vector(((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, 0)) - a
        if not (0 <= m.dot(d) <= largo and abs(m.dot(s)) <= k['w'] / 2 + 0.35):
            continue
        A, B = Vector((*p0, 0)), Vector((*p1, 0))
        e = (B - A).normalized()
        ln = (B - A).length
        zz = lambda t: L.suelo(*(A + e * t).xy, puente=True)
        q = lambda t, h: A + e * t + Vector((0, 0, zz(t) + h))
        m = max(2, round(ln / 1.15))
        ps = [0.16 + (ln - 0.32) * i / m for i in range(m + 1)]
        for t in ps:
            tabla(W, q(t, -0.34), q(t, 0.6), 0.14, 0.14, rng, 0x7c6552, 0, e)
            tabla(W, q(t, 0.59), q(t, 0.63), 0.18, 0.18, rng, 0x6c5747, 0.012, e)
        for t0, t1 in zip(ps, ps[1:]):
            for h, w, g in ((0.1, 0.1, 0.17), (0.3, 0.07, 0.1), (0.49, 0.09, 0.11)):
                tabla(W, q(t0 + 0.06, h), q(t1 - 0.06, h), w, g, rng, None, 0.012 if h > 0.4 else 0)
    return alto


def puente_roto(W, H, p0, p1, z0, z1, ancho, rng):
    """Puente de tablas viejo que ya no lleva a ninguna parte: faltan tablas y la mitad del otro lado cuelga."""
    a, b = Vector((*p0, z0)), Vector((*p1, z1))
    d = (b - a).normalized()
    s = Vector((-d.y, d.x, 0)).normalized()
    L = (b - a).length
    up = s.cross(d) * -1
    up = up if up.z > 0 else -up
    P = lambda t, u, h=0.0: a + d * t + s * u + up * h
    corte = L * 0.62
    for u in (-0.36, 0.36):
        tabla(W, P(-0.3, u * ancho, -0.14), P(corte + rng.uniform(0, 0.4), u * ancho, -0.14), 0.14, 0.18, rng, 0x6c5747, 0.012)
        tabla(W, P(L + 0.3, u * ancho, -0.14), P(L - 0.55 - rng.random() * 0.3, u * ancho, -0.14), 0.14, 0.18, rng, 0x6c5747, 0.012)
    t = 0.0
    while t < L:
        w = rng.uniform(0.19, 0.27)
        if (t < corte and rng.random() > 0.12) or t > L - 0.6:
            g = rng.uniform(-0.05, 0.05)
            tabla(W, P(t + w / 2 + g, -ancho / 2 - rng.uniform(0, 0.12), -0.02), P(t + w / 2 - g, ancho / 2 + rng.uniform(0, 0.12), -0.02), w - 0.03, 0.055, rng, rng.choice((0x9c8064, 0x87705a, 0xad8f6f)), 0.012, up)
        t += w
    for i in range(3):  # tablas colgando del extremo partido
        u = (-0.3 + 0.3 * i) * ancho
        q = P(corte + 0.25, u, -0.2)
        tabla(W, q, q + d * rng.uniform(0.1, 0.4) + Vector((0, 0, -rng.uniform(0.6, 1.0))) + s * rng.uniform(-0.2, 0.2), 0.18, 0.05, rng, 0x87705a, 0.01, d)
    for u in (-1, 1):
        ps = [0.1, 1.15, 2.2]
        for t in ps:
            tabla(W, P(t, u * ancho / 2, -0.35), P(t, u * ancho / 2, 0.78 if t < 2 else 0.6), 0.15, 0.15, rng, 0x7c6552, 0.02, d)
        tabla(W, P(0.0, u * ancho / 2 + 0.02 * u, 0.62), P(2.45, u * ancho / 2, 0.52), 0.09, 0.13, rng, None, 0.015)
        if u > 0:
            tabla(W, P(0.0, u * ancho / 2, 0.28), P(1.3, u * ancho / 2, 0.24), 0.07, 0.11, rng, None, 0.012)
        tabla(W, P(L - 0.1, u * ancho / 2, -0.35), P(L - 0.1, u * ancho / 2, 0.7), 0.15, 0.15, rng, 0x7c6552, 0.02, d)
        tabla(H, P(corte - 0.7, u * ancho * 0.42, -0.24), Vector((*P(corte - 0.7, u * ancho * 0.5).xy, -10.5)), 0.17, 0.17, rng, 0x745d4c, 0, s)
        tabla(H, P(corte - 0.7, u * ancho * 0.44, -1.5), P(0.35, u * ancho * 0.4, -0.3), 0.11, 0.12, rng, 0x7c6552, 0)
    for h in (-0.4, -1.9, -3.9):
        tabla(H, P(corte - 0.6, -ancho * 0.44, h), P(corte - 0.6, ancho * 0.44, h - 1.4), 0.09, 0.05, rng, 0x7c6552, 0, d)
        tabla(H, P(corte - 0.7, -ancho * 0.5, h - 0.02), P(corte - 0.7, ancho * 0.5, h - 0.02), 0.15, 0.15, rng, 0x745d4c, 0.0)


def a_malla(acc):
    """Acc de madera → Malla con la bruma por altura (los pilotes se pierden en el fondo)."""
    M = Malla()
    for f, c, u in zip(acc.f, acc.c, acc.uv):
        ids = [M.vert(acc.v[i]) for i in f]
        ms = [T.bruma_en(acc.v[i].z) for i in f]
        M.cara(ids, [mix(shade(q, 1 - 0.35 * smooth(0, 3, -acc.v[i].z)), (0, 0, 0, 1), m) for q, i, m in zip(c, f, ms)], u, ms)
    M.pie.update(range(len(M.v)))
    return M


# ---------- atrezo ----------
class Atrezo:
    """Piezas repetidas: una malla por tipo y variante, y los sitios donde va."""

    def __init__(self, mats):
        self.mats, self.tipos, self.sitios = mats, {}, []

    def tipo(self, clave, nombre, fn, *args, **kw):
        A = props.acumuladores()
        fn(A, 0, 0, 0, *args, **kw)
        usados = [k for k in props.CLAVES if A[k].f]
        me = bpy.data.meshes.new(nombre)
        V, F, C, U, N, I = [], [], [], [], [], []
        for mi, k in enumerate(usados):
            a, b = A[k], len(V)
            V += [tuple(v) for v in a.v]
            for f, c, u, nn in zip(a.f, a.c, a.uv, a.n):
                F.append([b + i for i in f]), C.append(c), U.append(u), N.append(nn), I.append(mi)
        me.from_pydata(V, [], F)
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        at.data.foreach_set('color', np.array([x for cs in C for c in cs for x in c], np.float32))
        me.color_attributes.active_color = at
        uv = me.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', np.array([x for us in U for u in us for x in u], np.float32))
        for k in usados:
            me.materials.append(self.mats[k])
        me.polygons.foreach_set('material_index', I)
        loops = []
        for poly, nn in zip(me.polygons, N):
            poly.use_smooth = True
            loops.extend([tuple(x) for x in nn] if nn else [tuple(poly.normal)] * len(poly.vertices))
        me.normals_split_custom_set(loops)
        P = np.array(V)
        self.tipos[clave] = (me, nombre, P, sum(len(f) - 2 for f in F))

    def pon(self, clave, x, y, z, rot=0.0, k=1.0, sombra=0.3):
        self.sitios.append((clave, x, y, z, rot, k))

    def construir(self):
        n = {}
        for clave, x, y, z, rot, k in self.sitios:
            me, nombre, _, _ = self.tipos[clave]
            n[nombre] = n.get(nombre, 0) + 1
            ob = bpy.data.objects.new(f'{nombre}_{n[nombre]:02d}', me)
            kit.COLL.objects.link(ob)
            ob.parent = kit.ROOT_OB
            ob.location, ob.rotation_euler, ob.scale = (x, y, z), (0, 0, rot), (k, k, k)
        return n


# ---------- comprobaciones ----------
def comprobar(L, M, piezas, atrezo, tablones, todo):
    fallos = {}
    # 1. césped y tablas frente a la altura del motor, también en centros de cara y a media arista
    juego = L.pista.buffer(-0.02)
    C = M['cesped']
    peor, mal = 0, 0
    for f in C.f:
        p = [C.v[i] for i in f]
        for q in [*p, sum(p, Vector()) / len(p), *[(a + b) / 2 for a, b in zip(p, p[1:] + p[:1])]]:
            if contains_xy(juego, q.x, q.y):
                e = abs(q.z - L.motor(q.x, q.y))
                peor, mal = max(peor, e), mal + (e > 0.01)
    for q, z in tablones:
        e = abs(z - L.motor(q.x, q.y))
        peor, mal = max(peor, e), mal + (e > 0.01)
    fallos['cesped descuadrado'] = mal
    print(f'  (error maximo del cesped {peor * 1000:.1f} mm)')
    # 2. bordes abiertos entre césped, tierra, sillares y roca
    clave, ar, pie = {}, {}, set()
    for k in ('cesped', 'tierra', 'sillar', 'roca'):
        m = M[k]
        ids = [clave.setdefault((round(v.x, 3), round(v.y, 3), round(v.z, 3)), len(clave)) for v in m.v]
        pie |= {ids[i] for i in m.pie}
        for f in m.f:
            q = [ids[i] for i in f]
            for a, b in zip(q, q[1:] + q[:1]):
                if a != b:
                    ar[min(a, b), max(a, b)] = ar.get((min(a, b), max(a, b)), 0) + 1
    pos = {i: k for k, i in clave.items()}
    copa = lambda i: abs(math.hypot(pos[i][0] - L.copa[0], pos[i][1] - L.copa[1]) - T.CUP_R) < 4e-3
    ab = [(a, b) for (a, b), n in ar.items() if n == 1 and not (a in pie and b in pie) and not (copa(a) and copa(b))]
    fallos['bordes abiertos'] = len(ab)
    for a, b in ab[:6]:
        print('   abierto', pos[a], pos[b])
    # 3. atrezo sin suelo debajo
    V, F = [], []
    for k in ('tierra', 'roca'):
        b = len(V)
        V += M[k].v
        F += [[b + i for i in f] for f in M[k].f]
    arbol = BVHTree.FromPolygons(V, F)
    cerca = L.pista.buffer(0.35)
    prepare(cerca)
    aire, dentro = 0, 0
    for clave_, x, y, z, rot, k in atrezo.sitios:
        P = atrezo.tipos[clave_][2]
        base = P[P[:, 2] < 0.02]
        c, s = math.cos(rot) * k, math.sin(rot) * k
        mal = 0
        for px, py in base[::max(1, len(base) // 14), :2]:
            hit = arbol.ray_cast(Vector((x + px * c - py * s, y + px * s + py * c, z + 0.5)), Vector((0, 0, -1)), 0.5 + 0.12)
            mal += hit[0] is None
        if mal:
            aire += 1
            print('   sin suelo', clave_, round(x, 2), round(-y, 2), mal)
        Q = np.stack([x + P[:, 0] * c - P[:, 1] * s, y + P[:, 0] * s + P[:, 1] * c], 1)
        if contains_xy(cerca, Q[:, 0], Q[:, 1]).any():
            dentro += 1
            print('   en la pista', clave_, round(x, 2), round(-y, 2))
    fallos['atrezo sin suelo'], fallos['atrezo en la pista'] = aire, dentro
    # 5. caras coplanares solapadas
    V, tri = [], []
    for v, fs in piezas:
        b = len(V)
        V += [tuple(p) for p in v]
        for f in fs:
            tri += [(b + f[0], b + f[i], b + f[i + 1]) for i in range(1, len(f) - 1)]
    P, t = np.array(V), np.array(tri)
    A, B, C_ = P[t[:, 0]], P[t[:, 1]], P[t[:, 2]]
    N = np.cross(B - A, C_ - A)
    area = np.linalg.norm(N, axis=1)
    ok = area > 1e-6
    t, A, N = t[ok], A[ok], N[ok] / area[ok][:, None]
    arbol = BVHTree.FromPolygons(V, t.tolist(), all_triangles=True, epsilon=0.0005)
    par = np.array(arbol.overlap(arbol))
    par = par[par[:, 0] < par[:, 1]]
    dn = np.abs((N[par[:, 0]] * N[par[:, 1]]).sum(1))
    dd = np.abs((N[par[:, 0]] * (A[par[:, 1]] - A[par[:, 0]])).sum(1))
    par = par[(dn > 0.99995) & (dd < 0.001)]
    malas = 0
    for a, b in par:
        n = N[a]
        u = np.cross(n, (1, 0, 0) if abs(n[0]) < 0.8 else (0, 1, 0))
        u /= np.linalg.norm(u)
        w = np.cross(n, u)
        q = [Polygon([(P[i] @ u, P[i] @ w) for i in t[k]]) for k in (a, b)]
        if q[0].buffer(0).intersection(q[1].buffer(0)).area > 5e-4:
            malas += 1
            if malas <= 6:
                print('   coplanares', P[t[a]].mean(0).round(2), P[t[b]].mean(0).round(2))
    fallos['caras coplanares solapadas'] = malas
    print('COMPROBACIONES', fallos)
    return fallos


# ---------- glb ----------
def indices_propios(path):
    """El exportador comparte la lista de índices entre mallas de igual topología y pack_glb, al soldar, la reescribiría dos veces."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + n])
    vistos = set()
    for m in j['meshes']:
        for p in m['primitives']:
            if p['indices'] in vistos:
                j['accessors'].append(dict(j['accessors'][p['indices']]))
                p['indices'] = len(j['accessors']) - 1
            vistos.add(p['indices'])
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    resto = raw[20 + n:]
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 20 + len(js) + len(resto)) + struct.pack('<I4s', len(js), b'JSON') + js + resto)


def instanciar(path):
    """Agrupa los nodos que comparten malla en uno con EXT_mesh_gpu_instancing y pasa la UV de la bruma a 16 bits."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + n])
    data = raw[28 + n:]
    vistas = [data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in j['bufferViews']]
    hechas = set()
    for m in j['meshes']:
        for p in m['primitives']:
            a = p['attributes'].get('TEXCOORD_1')
            if a is None or a in hechas:
                continue
            hechas.add(a)
            acc = j['accessors'][a]
            q = np.frombuffer(vistas[acc['bufferView']], np.float32).reshape(-1, 2)
            vistas[acc['bufferView']] = np.round(q.clip(0, 1) * 65535).astype(np.uint16).tobytes()
            j['bufferViews'][acc['bufferView']]['byteStride'] = 4
            acc.update(componentType=5123, normalized=True)
            acc.pop('min', None), acc.pop('max', None)
    # el exportador no declara que la bruma va con la segunda UV, y el motor la leería con la primera
    for m in j['materials']:
        if 'emissiveTexture' in m:
            m['emissiveTexture']['texCoord'] = 1
    grupos = {}
    for i, nd in enumerate(j['nodes']):
        if 'mesh' in nd:
            grupos.setdefault(nd['mesh'], []).append(i)
    fuera = set()
    for g in grupos.values():
        if len(g) < 2:
            continue
        nds = [j['nodes'][i] for i in g]
        atr = {}
        for nombre, clave, defecto, tipo in (('TRANSLATION', 'translation', [0, 0, 0], 'VEC3'), ('ROTATION', 'rotation', [0, 0, 0, 1], 'VEC4'), ('SCALE', 'scale', [1, 1, 1], 'VEC3')):
            q = np.array([nd.get(clave, defecto) for nd in nds], np.float32)
            vistas.append(q.tobytes())
            j['bufferViews'].append({'buffer': 0})
            j['accessors'].append({'bufferView': len(vistas) - 1, 'componentType': 5126, 'count': len(nds), 'type': tipo})
            atr[nombre] = len(j['accessors']) - 1
        for k in ('translation', 'rotation', 'scale'):
            nds[0].pop(k, None)
        nds[0]['name'] = nds[0]['name'].rsplit('_', 1)[0]
        nds[0]['extensions'] = {'EXT_mesh_gpu_instancing': {'attributes': atr}}
        fuera |= set(g[1:])
    mapa, nodos = {}, []
    for i, nd in enumerate(j['nodes']):
        if i not in fuera:
            mapa[i] = len(nodos)
            nodos.append(nd)
    for nd in nodos:
        if 'children' in nd:
            nd['children'] = [mapa[c] for c in nd['children'] if c in mapa]
    j['nodes'] = nodos
    for s in j['scenes']:
        s['nodes'] = [mapa[c] for c in s['nodes'] if c in mapa]
    for k in ('extensionsUsed', 'extensionsRequired'):
        j[k] = sorted(set(j.get(k, [])) | {'EXT_mesh_gpu_instancing'})
    out = bytearray()
    for v, b in zip(j['bufferViews'], vistas):
        out += b'\0' * (-len(out) % 4)
        v['byteOffset'], v['byteLength'] = len(out), len(b)
        out += b
    out += b'\0' * (-len(out) % 4)
    j['buffers'] = [{'byteLength': len(out)}]
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\0') + out)
    return j


def quien_vertices(j):
    n = {}
    for nd in j['nodes']:
        if 'mesh' in nd:
            n[nd['name']] = sum(j['accessors'][p['attributes']['POSITION']]['count'] for p in j['meshes'][nd['mesh']]['primitives'])
    return n


# ---------- escena ----------
def cuadrante(c):
    r = math.hypot(c.x, c.y)
    if r > 34:
        return 'lejos_' + 'noeste sur este norte'.split()[int(((math.atan2(c.y, c.x) + math.tau * 5 / 8) % math.tau) / (math.tau / 4)) % 4]
    return ('n' if c.y > 1 else 's') + ('e' if c.x > 1 else 'o')


_t0 = time.time()


def hora(q):
    print(f'  [{time.time() - _t0:.0f} s] {q}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'canon-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'canon.blend'))
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    if not os.path.exists(a.layout):
        a.layout = os.path.join(HERE, 'trazado.json')
    with open(a.layout, encoding='utf-8') as fh:
        L = T.Trazado(json.load(fh))
    print('trazado', a.layout)
    raiz = kit.reset('canon', a.tmp)
    noise.seed_set(7)
    rng = random.Random(41)
    roca, roca_n = T.tex_roca()
    tierra, tierra_n = T.tex_tierra()
    sillar, sillar_n = T.tex_sillar()
    cesped, cesped_n = T.tex_cesped()
    mats = props.materiales('canon')
    P = kit.mat_pbr
    mats |= {
        'cesped': P('canon_cesped', 0.95, cesped, cesped_n, 0.5), 'tierra': P('canon_tierra', 0.96, tierra, tierra_n, 0.7),
        'sillar': P('canon_sillar', 0.9, sillar, sillar_n, 0.9), 'canon': T.con_bruma(P('canon_roca', 0.93, roca, roca_n, 0.8)),
        'pilote': T.con_bruma(P('canon_pilote', 0.85, bpy.data.images['canon_wood'], bpy.data.images['canon_wood_n'], 0.6)),
    }
    mesas, centros, verdes = plano_mesas(L, rng)

    # sitios fijos (juego): clave, x, z, giro, escala, radio de sombra
    fijos = [
        ('saguaro0', -17.0, 7.0, 0.5, 1.0), ('saguaro1', -10.6, 10.7, 1.9, 0.95), ('saguaro0', -7.4, 14.2, 2.6, 0.95), ('saguaro1', 0.4, 9.6, 0.3, 0.85),
        ('saguaro0', 9.6, 5.0, 2.2, 1.0), ('saguaro1', -13.55, -3.9, 1.2, 1.0), ('saguaro0', -15.6, -11.0, 0.4, 0.95), ('saguaro1', -7.0, -16.6, 2.0, 1.0),
        ('saguaro0', 18.55, -7.6, 1.4, 1.0), ('saguaro1', 12.0, -9.35, 0.2, 0.85), ('saguaro2', -5.9, -4.6, 0.8, 1.0), ('saguaro2', 1.9, -10.1, 2.4, 1.0), ('saguaro0', -16.9, 16.8, 2.9, 1.05),
        ('nopal', -8.7, 11.6, 0.4, 1.15), ('nopal', 1.55, 5.2, 2.0, 0.9), ('nopal', 2.4, -9.6, 1.0, 1.1), ('nopal', -13.4, 4.75 - 2.0, 1.0, 0.01),
        ('farol', -10.7, 13.0, math.pi * 0.2, 1.0), ('farol', 8.95, 7.5, math.pi * 1.0 - math.pi, 1.0), ('farol', 18.6, 0.9, -0.5, 1.0), ('farol', -13.5, 0.5, math.pi, 0.95),
        ('cartel', -17.0, 14.2, 0.35, 1.25), ('cajas0', -5.6, -2.1, 0.5, 1.0), ('cajas1', 9.7, 8.1, 0.8, 1.0), ('cajas2', -8.2, -5.0, 1.2, 1.0),
        ('torre', *TORRE, 0.0, 0.92),
        ('grupo', 1.6, -10.9, 0.3, 1.25), ('grupo', -10.9, 16.35, 1.1, 1.0), ('grupo', -17.1, 9.3, 2.0, 1.2), ('grupo', -5.9, 10.9, 0.2, 1.0), ('grupo', 8.6, 10.2, 0.9, 1.1), ('grupo', -15.75, -14.6, 2.4, 0.9),
        ('grupo', 18.75, -4.4, 0.8, 0.9), ('grupo', -8.0, 0.0 - 1.1, 1.3, 0.8), ('grupo', 4.9, -9.4, 2.0, 0.9),
    ]
    fijos = [f for f in fijos if f[4] > 0.05]
    radio = {'s': 0.3, 'n': 0.45, 'f': 0.35, 'c': 0.5, 't': 1.0, 'g': 0.75, 'a': 0.4, 'm': 0.25, 'p': 0.35}
    sombras = [(x, -z, radio[c[0]] * k * 1.15, 0.38) for c, x, z, _, k in fijos] + [(MOLINO[0], -MOLINO[1], 0.95, 0.35), (CUEVA[0], -CUEVA[1] + 0.5, 1.6, 0.35)]
    # matas, agaves y piedras al azar, a más de medio metro de la pista y sin pisarse
    libre = unary_union(list(mesas.values())).buffer(-0.32).difference(unary_union([L.pista.buffer(0.72), L.zona_puentes.buffer(0.5)]))
    prepare(libre)
    ocup = [(x, y, r) for x, y, r, _ in sombras]
    suelto = []
    X0, Y0, X1, Y1 = libre.bounds
    lleno = {'mata': 54, 'agave0': 11, 'agave1': 12, 'piedra0': 15, 'piedra1': 15, 'piedra2': 12, 'piedra3': 8, 'arbusto': 22}
    for c, n in lleno.items():
        puestos = 0
        for _ in range(4000):
            if puestos >= n:
                break
            x, y = rng.uniform(X0, X1), rng.uniform(Y0, Y1)
            k = rng.uniform(0.75, 1.35) if c[0] != 'p' else 0.35 + 1.25 * rng.random() ** 1.8
            r = {'m': 0.2, 'a': 0.4, 'p': 0.3}[c[0]] * k
            if not contains_xy(libre, x, y) or L.pista.distance(Point(x, y)) < 0.48 + r * 1.3 or any(math.hypot(x - a_, y - b_) < r + q * 0.85 for a_, b_, q in ocup):
                continue
            if any(z.buffer(-0.1).contains(Point(x, y)) for z in LOSAS) and rng.random() < 0.8:
                continue
            ocup.append((x, y, r))
            suelto.append((c, x, -y, rng.random() * math.tau, k))
            puestos += 1
    sombras += [(x, -z, 0.32 * k, 0.22) for c, x, z, _, k in suelto if c[0] != 'm']

    M, cota, todo, verde = suelo(L, mesas, centros, verdes, sombras, rng)
    R = M['roca']
    hora('suelo')
    contrafuertes(L, R, mesas, todo, rng)
    arco(R, (-9.7, -4.5), (-4.5, -4.5), -3.2, 2.0, 1.15, 0.85, rng, 8)
    alt = lambda x, z: cota(min(mesas, key=lambda k: mesas[k].distance(Point(x, -z))), x, -z)
    cueva(R, CUEVA[0], -CUEVA[1], alt(*CUEVA), 0.0, rng)
    # peñascos altos en los bordes, lejos de la línea de juego
    for x, z, r, h in ((3.2, -10.9, 0.95, 1.7), (4.5, -10.2, 0.7, 0.95), (2.4, -12.4, 0.9, 2.3), (-15.9, -16.1, 0.8, 0.8), (-17.3, 11.9, 0.7, 0.75), (18.9, -9.0, 0.9, 1.0), (17.4, -9.9, 0.7, 0.55), (-14.3, 3.2, 0.6, 0.6)):
        T.peña(R, rng, x, -z, r, alt(x, z) + h, alt(x, z) - 0.9, 0.7, tierra=0.3)
    vec = vecinas(R, rng)
    lejania(R, rng)
    tapon(R, -12.27, 9.2, -0.9, 1.33)
    R.sin_espaldas()
    print('roca', R.tris())
    hora('roca')

    # obra de madera y piedra
    W, H, I, Lo = Acc(0.8), Acc(0.8), Acc(1.0), Acc(1.2)
    tablones = []
    for k in L.puentes:
        tablones += puente(L, k, W, H, todo, rng)
    puente_roto(W, H, (10.2, -7.6), (14.2, -11.2), alt(10.2, 7.6) + 0.12, -0.25, 1.55, rng)
    # la tierra real (malla) bajo un punto
    Vt, Ft = [], []
    for k in ('tierra', 'roca'):
        b = len(Vt)
        Vt += M[k].v
        Ft += [[b + i for i in f] for f in M[k].f]
    arbol = BVHTree.FromPolygons(Vt, Ft)

    def piso(x, y, desde=9.0):
        h = arbol.ray_cast(Vector((x, y, desde)), Vector((0, 0, -1)), 40)
        return h[0].z if h[0] else None

    enlosado(Lo, LOSAS, unary_union([L.pista.buffer(0.36), *[Point(x, -z).buffer(r) for x, z, r in ((8.95, 7.5, 0.3), (9.6, 5.0, 0.28), (0.4, 9.6, 0.28), (1.55, 5.2, 0.45))]]), lambda x, y: alt(x, -y), rng)
    A = Atrezo(mats)
    for v in (0, 1, 2):
        A.tipo(f'saguaro{v}', f'vis_saguaro{v}', props.saguaro, variante=v)
        A.tipo(f'piedra{v}', f'vis_piedra{v}', props.piedra, variante=v, seed=v)
        A.tipo(f'cajas{v}', f'vis_cajas{v}', props.carro_o_caja, variante=v)
    A.tipo('piedra3', 'vis_piedra3', props.piedra, variante=0, seed=11)
    A.tipo('nopal', 'vis_nopal', props.nopal)
    A.tipo('agave0', 'nocast_agave0', props.agave, seed=1)
    A.tipo('agave1', 'nocast_lod1_agave1', props.agave, seed=2)
    A.tipo('mata', 'nocast_lod1_mata', props.mata_seca, seed=3)
    A.tipo('arbusto', 'nocast_lod1_arbusto', props.mata_seca, seed=8, escala=1.5)
    A.tipo('grupo', 'vis_grupo', props.grupo_piedras)
    A.tipo('farol', 'vis_farol', props.farol)
    A.tipo('cartel', 'vis_cartel', props.cartel_madera)
    A.tipo('torre', 'vis_torre', props.torre_vigia)
    # molino: torre y cola fijas; las aspas en su nodo, con el eje de giro en su Y local (la Z de three)
    asp = Acc(0.8)
    gm = -0.35
    A.tipo('molino', 'vis_molino', lambda A_, x, y, z: props.molino_viento(A_, Acc(), x, y, z))
    eje, _ = props.molino_viento(props.acumuladores(), asp, 0, 0, 0)

    def coloca(c, x, z, rot, k, desde=9.0):
        """A la altura más baja del suelo bajo su base: nada queda en el aire."""
        Pm = A.tipos[c][2]
        base = Pm[Pm[:, 2] < 0.02]
        cs, sn = math.cos(rot) * k, math.sin(rot) * k
        hs = [piso(x + px * cs - py * sn, -z + px * sn + py * cs, desde) for px, py in base[::max(1, len(base) // 14), :2]]
        if None in hs or (max(hs) - min(hs) > 0.3 and c[0] in 'gpma' and c != 'molino'):
            return
        A.pon(c, x, -z, min(hs) + 0.02, rot, k)

    for c, x, z, rot, k in fijos + suelto:
        coloca(c, x, z, rot, k)
    coloca('molino', *MOLINO, gm, 1.12)
    m_ = A.sitios[-1]
    asp_ob = asp.build('anim_spin_aspas', mats['madera'], origin=eje)
    asp_ob.location = Matrix.Translation(m_[1:4]) @ Matrix.Rotation(gm, 4, 'Z') @ (eje * 1.12)
    asp_ob.rotation_euler, asp_ob.scale = (0, 0, gm), (1.12,) * 3
    # vida en las mesas vecinas
    for g, f, el in vec:
        for c, n in ((rng.choice(('saguaro0', 'saguaro1')), 1), ('mata', 4), ('arbusto', 1), ('agave0', 1), ('grupo', rng.choice((0, 1))), ('piedra0', 1), ('piedra1', 1)):
            for _ in range(n):
                for _ in range(12):
                    x0, y0, x1, y1 = g.bounds
                    x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
                    h = f(x, y)
                    p = piso(x, y, 20)
                    if g.buffer(-0.9).contains(Point(x, y)) and p is not None and abs(p - h) < 0.1 and all((piso(x + dx, y + dy, 20) or -99) < h + 0.2 for dx, dy in ((0.6, 0), (-0.6, 0), (0, 0.6), (0, -0.6))) and L.pista.distance(Point(x, y)) > 1.2:
                        coloca(c, x, -y, rng.random() * 6.28, rng.uniform(0.9, 1.4), 20)
                        break

    hora('atrezo')
    mallas = dict(M)
    pil = a_malla(H)
    piezas = [(m.v, m.f) for m in mallas.values()] + [(q.v, q.f) for q in (W, Lo)] + [(pil.v, pil.f)]
    comprobar(L, M, piezas, A, tablones, todo)

    hora('comprobado')
    # nodos
    for nombre, clave, mat, ang, br in (('floor_cesped', 'cesped', 'cesped', 40, False), ('nocast_tierra', 'tierra', 'tierra', 50, False), ('vis_sillares', 'sillar', 'sillar', 40, False)):
        M[clave].construir(nombre, mats[mat], ang, br)
    for k, t in R.saca_tapas(4 / 3).trozos(lambda c: 'n' if c.y > 0 else 's').items():
        t.construir(f'nocast_tapas_{k}', mats['tierra'], 34)
    for k, t in R.trozos(cuadrante).items():
        t.construir(('nocast_' if 'lejos' in k else 'vis_') + f'roca_{k}', mats['canon'], 41, True)
    pil.construir('vis_pilotes', mats['pilote'], 20, True)
    W.build('vis_madera', mats['madera'])
    Lo.build('nocast_losas', mats['piedra'])
    n = A.construir()
    print('atrezo', n)
    luz = lambda s: Matrix.Translation(s[1:4]) @ Matrix.Rotation(s[4], 4, 'Z') @ Vector((0.47 * s[5], 0, 1.36 * s[5]))
    kit.ROOT_OB['faroles'] = json.dumps([[round(q.x, 2), round(q.z, 2), round(-q.y, 2)] for q in (luz(s) for s in A.sitios if s[0] == 'farol')])

    obs = [o for o in kit.COLL.objects if o.type == 'MESH']
    cuenta = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    por = {}
    for o in obs:
        k = o.name.rsplit('_', 1)[0] if o.data.users > 1 else o.name
        por[k] = por.get(k, 0) + cuenta(o)
    print({k: v for k, v in sorted(por.items(), key=lambda q: -q[1])})
    print('triangulos dibujados', sum(por.values()))
    hora('nodos')
    os.makedirs(os.path.dirname(os.path.abspath(a.glb)), exist_ok=True)
    obra = os.path.join(a.tmp, 'canon-blender.glb')  # se monta aparte: el juego puede tener abierto el de verdad
    bpy.ops.export_scene.gltf(
        filepath=obra, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL', export_all_vertex_colors=False,
        export_lights=False, export_cameras=False, export_draco_mesh_compression_enable=False, export_extras=True, export_image_format='WEBP',
        export_image_quality=72, export_tangents=False, export_animations=False)
    indices_propios(obra)
    kit.pack_glb(obra)
    j = instanciar(obra)
    for intento in range(20):
        try:
            shutil.copyfile(obra, a.glb)
            break
        except OSError:
            if intento == 19:
                raise
            time.sleep(0.5)
    print('vertices', quien_vertices(j))
    print('imagenes', {i.get('name'): j['bufferViews'][i['bufferView']]['byteLength'] for i in j['images']})
    q = next(nd for nd in j['nodes'] if nd['name'].startswith('anim_spin_')).get('rotation', [0, 0, 0, 1])
    ejez = Quaternion((q[3], q[0], q[1], q[2])) @ Vector((0, 0, 1))
    espera = Matrix.Rotation(gm, 3, 'Z') @ Vector((0, -1, 0))
    print('eje de las aspas: error', round((ejez - Vector((espera.x, espera.z, -espera.y))).length, 4))
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.blend), compress=True)
    print('glb', a.glb, os.path.getsize(a.glb))


if __name__ == '__main__':
    main()
