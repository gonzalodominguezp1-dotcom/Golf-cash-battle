# Modelo visual del hoyo 'La Galaxia Arcoíris' (tema rainbow), hecho con bpy.
#
# Lee el trazado de layout.json (lo vuelca export_layout.mjs desde courses.js: la física manda) y construye:
# - la pista (nocast_floor_field): una cinta de siete colores a lo largo del recorrido (las franjas siguen la línea
#   central de layout.py), anillos de colores alrededor del hoyo en la plataforma final, huecos exactos en la copa
#   (r 0,26) y en los pits (el vacío del puente sin barandilla);
# - el canto de la cinta (0,42 m) con un filo de luz blanca y la panza violeta oscura: la pista flota en el espacio;
# - el asteroide de detrás de la plataforma del hoyo (trees de courses.js: ahí rebota la bola del salto del cometa);
# - lo de lejos: la cúpula de estrellas y nebulosas, un planeta rosa con anillos, uno turquesa y una luna, un arco iris
#   gigante en el cielo, cintas de arcoíris que flotan por debajo y alrededor, asteroides que se mecen y destellos.
# El motor pone las barandillas redondas de arcoíris, el looping, las rampas, los aceleradores, las estrellas que
# rebotan, los cometas, el polvo de estrellas, el pozo de los pits y el hoyo. Todo el diseño es original.
#
# Uso (dentro de Blender, sin interfaz; o python con el módulo bpy):
#   node 01-TOOLS/blender/arcoiris/export_layout.mjs
#   blender -b -P 01-TOOLS/blender/arcoiris/build_arcoiris.py -- [--layout x.json] [--glb out.glb] [--blend out.blend]
# Necesita shapely y Pillow en el Python de Blender (franjas a lo largo de la pista y recompresión de imágenes).
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender. La cara de arriba de la
# pista está en Z = 0 (la altura del suelo del motor). Nombres: nocast_ (sin sombra), nofog_ (sin niebla: lo lejano),
# anim_bob (el motor lo mece). Cámara del juego: lo que está a menos de 4,5 m del contorno no pasa de 0,55 m, salvo el
# asteroide del atajo (como el roble de El Viejo Roble).
import argparse
import json
import math
import os
import random
import sys

import bpy  # antes que bmesh/mathutils
import numpy as np
from mathutils import Vector
from shapely.geometry import LineString, Point, Polygon

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(HERE, '..', 'espacio'))
import station  # noqa: E402  (kit de geometría de La Estación Orbital)
from station import Acc, TRS, area2, circle, clip_rect, lin, oface, sphere, tess  # noqa: E402

# línea central del recorrido (juego, x z): la misma que layout.py
CENTER = [(0, 23), (0, 12), (9, 12), (9, 4), (-9, 4), (-9, -9), (8, -9), (8, -16)]
HALF = 1.5          # media anchura de la cinta (layout.py)
PLAT = (5.0, -19.4)  # centro de la plataforma del hoyo (juego)
PLAT_R = 3.2
CUP_R = 0.26
CELL = 0.35         # la cinta se trocea en celdas: las franjas siguen la curva
SLAB = 0.42         # grosor de la cinta
CLEAR = 4.5
LOW = 0.55
SKY_R = 900.0

# arcoíris (sRGB), de un borde al otro de la cinta
BANDS = [0xff3b5c, 0xff8a3d, 0xffe14d, 0x5dff7a, 0x3ff4ff, 0x4f7bff, 0xb05cff]


def srgb(c):
    return np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255], dtype=np.float64) / 255.0


def bl(p):
    return (p[0], -p[1])


# =====================================================================================================================
# Texturas
# =====================================================================================================================
def rainbow_texture(rng):
    """512 x 256: siete franjas a lo ancho (u), con filetes claros; en la mitad baja de v, cheurones tenues que
    apuntan hacia delante; en toda ella, polvo de estrellas. Fila 0 = abajo (v = 0)."""
    W, H = 512, 256
    u = (np.arange(W) + 0.5) / W
    band = np.minimum((u * 7).astype(int), 6)
    cols = np.stack([srgb(c) for c in BANDS])[band]  # (W, 3)
    img = np.repeat(cols[None, :, :], H, axis=0)
    f = (u * 7) % 1.0
    edge = np.exp(-((np.minimum(f, 1 - f) * 7 / 0.18) ** 2))  # filete entre franjas
    img = img * (0.9 + 0.1 * (1 - edge))[None, :, None] + 0.35 * edge[None, :, None]
    # brillo hacia el centro de cada franja
    img *= (0.88 + 0.12 * np.sin(math.pi * f))[None, :, None]
    # cheurones en v 0..0.5 (cada 3 m de pista, v 0..1): «>» apuntando hacia +v
    vv = (np.arange(H) + 0.5) / H
    U, V = np.meshgrid(u, vv)
    chev = (V < 0.5) & (np.abs(((V * 2 - np.abs(U - 0.5) * 0.9) % 0.5) - 0.12) < 0.035)
    img[chev] = img[chev] * 0.75 + 0.25
    # polvo de estrellas
    n = 900
    ys, xs = rng.integers(0, H, n), rng.integers(0, W, n)
    img[ys, xs] = np.minimum(1.0, img[ys, xs] + rng.uniform(0.25, 0.6, (n, 1)))
    rgba = np.ones((H, W, 4))
    rgba[..., :3] = np.clip(img, 0, 1)
    return station.make_image('arcoiris_cinta', rgba)


def sky_texture(rng):
    """2048 x 1024 equirectangular: negro violeta, nebulosas rosas, violetas y azules, una franja de galaxia y
    estrellas de colores."""
    W, H = 2048, 1024
    base = station._fbm(rng, H, W, cells=(256, 96, 32, 10), amps=(0.5, 0.28, 0.15, 0.07))
    neb2 = station._fbm(rng, H, W, cells=(192, 64, 24, 8), amps=(0.5, 0.28, 0.15, 0.07))
    yy = np.linspace(-1, 1, H)[:, None]
    xx = np.linspace(0, 2 * math.pi, W)[None, :]
    # franja de galaxia inclinada
    gal = np.exp(-((yy - 0.25 * np.sin(xx + 0.6)) / 0.22) ** 2)
    img = np.zeros((H, W, 3))
    img += srgb(0x07031a)
    pink, violet, blue, teal = srgb(0xff4fb8), srgb(0x7a3cff), srgb(0x2a5cff), srgb(0x22d8e8)
    n1 = np.clip((base - 0.5) * 3.2, 0, 1) ** 1.6
    n2 = np.clip((neb2 - 0.52) * 3.4, 0, 1) ** 1.8
    img += n1[..., None] * (violet * 0.55) + (n1 * gal)[..., None] * pink * 0.55
    img += n2[..., None] * (blue * 0.45) + (n2 * (1 - gal))[..., None] * teal * 0.25
    img += gal[..., None] * srgb(0x3a1f6a) * 0.5
    # estrellas: muchas finas y unas pocas gordas
    for count, lo, hi, r in ((26000, 0.35, 1.0, 0), (500, 0.8, 1.0, 1)):
        ys, xs = rng.integers(0, H, count), rng.integers(0, W, count)
        tint = np.stack([srgb(c) for c in (0xffffff, 0xffe2f6, 0xd8ccff, 0xc8f4ff, 0xfff0c8)])[rng.integers(0, 5, count)]
        b = rng.uniform(lo, hi, (count, 1)) * tint
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                k = 1.0 if dx == 0 and dy == 0 else 0.35
                yi, xi = np.clip(ys + dy, 0, H - 1), (xs + dx) % W
                img[yi, xi] = np.maximum(img[yi, xi], b * k)
    rgba = np.ones((H, W, 4))
    rgba[..., :3] = np.clip(img, 0, 1)
    return station.make_image('arcoiris_cielo', rgba)


# =====================================================================================================================
# Materiales
# =====================================================================================================================
def mat_emit_tex(name, img, strength, rough=0.4, base=True, double=False):
    """Color base (opcional) y emisión de la misma textura: la cinta de colores brilla sola."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    if base:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (0, 0, 0, 1)
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = strength
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    m.use_backface_culling = not double
    return m


# =====================================================================================================================
# El sitio
# =====================================================================================================================
class Site:
    def __init__(self, data):
        self.d = data
        self.outline = station.ccw([bl(p) for p in data['outline']])
        self.poly = Polygon(self.outline)
        self.cup = bl(data['cup'])
        self.tee = bl(data['tee'])
        xs = [p[0] for p in data['outline']]
        zs = [p[1] for p in data['outline']]
        self.pits = []  # pitRect del motor, en Blender (x0, x1, y0, y1)
        for p in data.get('pits', []):
            px = [q[0] for q in p['poly']]
            pz = [q[1] for q in p['poly']]
            gx0, gx1 = max(min(px), min(xs) + 0.06), min(max(px), max(xs) - 0.06)
            gz0, gz1 = max(min(pz), min(zs) + 0.06), min(max(pz), max(zs) - 0.06)
            self.pits.append((gx0, gx1, -gz1, -gz0))
        self.center = LineString([bl(p) for p in CENTER])
        self.segs = [(bl(CENTER[i]), bl(CENTER[i + 1])) for i in range(len(CENTER) - 1)]
        self.plat = Point(bl(PLAT))
        self.trees = [(t['x'], -t['z'], t['r'], t['h']) for t in data.get('trees', [])]

    def dist(self, x, y):
        """Distancia (m) al contorno, positiva fuera de la pista."""
        d = self.poly.exterior.distance(Point(x, y))
        return d if not self.poly.contains(Point(x, y)) else -d

    def lateral(self, x, y):
        """(lateral con signo, recorrido) respecto a la línea central: el tramo más cercano."""
        best = None
        run = 0.0
        for (a, b) in self.segs:
            ax, ay = a
            ex, ey = b[0] - ax, b[1] - ay
            L = math.hypot(ex, ey)
            t = max(0.0, min(L, ((x - ax) * ex + (y - ay) * ey) / L))
            px, py = ax + ex * t / L, ay + ey * t / L
            d = math.hypot(x - px, y - py)
            side = ex * (y - ay) - ey * (x - ax)
            lat = d if side >= 0 else -d
            if best is None or d < best[0] - 1e-9:
                best = (d, lat, run + t)
            run += L
        return best[1], best[2]


# =====================================================================================================================
# La pista
# =====================================================================================================================
def deck_uv(S, x, y):
    cx, cy = S.cup
    on_plat = S.plat.distance(Point(x, y)) < PLAT_R + 0.05 and S.center.distance(Point(x, y)) > HALF - 0.05
    if on_plat:
        # anillos de colores alrededor del hoyo
        r = math.hypot(x - cx, y - cy)
        return (min(0.995, 0.02 + r / 3.6), 0.75)
    lat, run = S.lateral(x, y)
    u = min(0.995, max(0.005, (lat + HALF) / (2 * HALF)))
    return (u, (run / 3.0) % 1.0 * 0.5)


def build_deck(S, mats):
    acc = Acc()
    holes = [[(x0, y0), (x1, y0), (x1, y1), (x0, y1)] for x0, x1, y0, y1 in S.pits]
    cup = circle(S.cup[0], S.cup[1], CUP_R, 40)
    for tri in tess([S.outline] + holes + [cup]):
        xs = [p[0] for p in tri]
        ys = [p[1] for p in tri]
        for i in range(math.floor(min(xs) / CELL), math.floor(max(xs) / CELL) + 1):
            for j in range(math.floor(min(ys) / CELL), math.floor(max(ys) / CELL) + 1):
                piece = clip_rect(tri, i * CELL, (i + 1) * CELL, j * CELL, (j + 1) * CELL)
                if len(piece) < 3 or abs(area2(piece)) < 1e-6:
                    continue
                # la v de los cheurones no debe dar la vuelta dentro de una celda
                uvs = [deck_uv(S, x, y) for x, y in piece]
                vs = [v for _, v in uvs]
                if max(vs) - min(vs) > 0.25:
                    uvs = [(u, 0.75) for u, _ in uvs]
                oface(acc, [(x, y, 0.0) for x, y in piece], 0xffffff, (0, 0, 1), uvs)
    return acc.build('nocast_floor_field', mats['deck'], smooth=0)


def build_edge(S, mats):
    """Canto de la cinta: filo de luz arriba, costado violeta y panza oscura (con los huecos de los pits)."""
    side, lip, under = Acc(), Acc(), Acc()
    out = S.outline
    n = len(out)
    for k in range(n):
        a, b = Vector((*out[k], 0)), Vector((*out[(k + 1) % n], 0))
        e = b - a
        if e.length < 1e-4:
            continue
        nrm = Vector((e.y, -e.x, 0)).normalized()  # hacia fuera (contorno en sentido antihorario)
        o = nrm * 0.004
        z = lambda v: Vector((0, 0, v))  # noqa: E731
        oface(lip, [a + o + z(-0.015), b + o + z(-0.015), b + o + z(-0.085), a + o + z(-0.085)], 0xffffff, nrm)
        oface(side, [a + z(-0.085), b + z(-0.085), b + z(-SLAB), a + z(-SLAB)],
              [lin(0x6a3cc8), lin(0x6a3cc8), lin(0x1a0a3a), lin(0x1a0a3a)], nrm)
    holes = [[(x0, y0), (x1, y0), (x1, y1), (x0, y1)] for x0, x1, y0, y1 in S.pits]
    for tri in tess([S.outline] + holes):
        oface(under, [(x, y, -SLAB) for x, y in tri], 0x140828, (0, 0, -1))
    side.build('nocast_track_side', mats['vc'], smooth=0)
    lip.build('nocast_track_lip', mats['glow_white'], smooth=0)
    under.build('nocast_track_under', mats['vc'], smooth=0)


# =====================================================================================================================
# El asteroide del atajo y lo de lejos
# =====================================================================================================================
def rock(rng, r, sub=2):
    """Roca: esfera de pocas caras con bultos (verts, faces)."""
    v, f = sphere(r, 10 if sub > 1 else 7, 6 if sub > 1 else 4)
    out = []
    for p in v:
        p = Vector(p)
        k = 1 + 0.22 * (math.sin(p.x * 5.1 / r + 1.3) * math.sin(p.y * 4.3 / r + 0.4) * math.sin(p.z * 3.7 / r + 2.1)) + rng.uniform(-0.06, 0.06)
        out.append(tuple(p * k))
    return out, f


ROCK_COLS = [0x5a4a7a, 0x4a3c68, 0x6a5a8a, 0x3e3258]


def rock_col(rng):
    return lambda i, c, nrm: ROCK_COLS[int(abs(c.x * 7.1 + c.y * 3.3 + c.z * 5.7)) % len(ROCK_COLS)]


def crystal(acc, rng, loc, size, tilt):
    """Cristal: octaedro alargado."""
    s = size
    v = [(0, 0, 0), (s * 0.35, 0, s), (0, s * 0.35, s), (-s * 0.35, 0, s), (0, -s * 0.35, s), (0, 0, s * 2.2)]
    f = [(0, 2, 1), (0, 3, 2), (0, 4, 3), (0, 1, 4), (5, 1, 2), (5, 2, 3), (5, 3, 4), (5, 4, 1)]
    acc.add((v, f), 0xffffff, TRS(loc, rng.uniform(0, 6.28), 1.0, tilt[0], tilt[1]))


def build_shortcut_asteroid(S, mats, rng):
    """El asteroide de detrás de la plataforma del hoyo: tres rocas apiladas hasta h, con cristales de luz."""
    rocks, crys_p, crys_c = Acc(), Acc(), Acc()
    for (x, y, r, h) in S.trees:
        for k, (zc, rr) in enumerate([(0.55, 0.8), (1.45, 0.72), (2.2, 0.55)]):
            rocks.add(rock(rng, rr), rock_col(rng), TRS((x + rng.uniform(-0.08, 0.08), y + rng.uniform(-0.08, 0.08), zc), rng.uniform(0, 6.28)))
        for k in range(7):
            a = rng.uniform(0, 6.28)
            zc = rng.uniform(0.4, 2.3)
            loc = (x + math.cos(a) * 0.62, y + math.sin(a) * 0.62, zc)
            crystal(crys_p if k % 2 else crys_c, rng, loc, rng.uniform(0.12, 0.22), (math.cos(a) * 0.9, math.sin(a) * 0.9))
        # una base de roca que cuelga por debajo de la pista
        rocks.add(rock(rng, 1.1, 1), rock_col(rng), TRS((x, y, -0.6), 0.0, (1.0, 1.0, 0.8)))
    rocks.build('vis_asteroide_atajo', mats['rock'], smooth=40)
    crys_p.build('nocast_asteroide_cristal_rosa', mats['glow_pink'], smooth=0)
    crys_c.build('nocast_asteroide_cristal_cian', mats['glow_cyan'], smooth=0)


def far_ok(S, x, y, z, r):
    """Lo de alrededor: a más de 4,5 m del contorno, o muy por debajo de la pista."""
    d = S.poly.distance(Point(x, y)) - r
    return d > CLEAR + 1.0 or (z + r < -2.5 and d > 1.5)


def build_floaters(S, mats, rng):
    """Asteroides que flotan alrededor y por debajo (algunos se mecen) y destellos de estrellas."""
    placed = 0
    tries = 0
    stars = Acc()
    while placed < 46 and tries < 2000:
        tries += 1
        a = rng.uniform(0, 6.28)
        dist = rng.uniform(10, 70)
        x, y = 0 + math.cos(a) * dist, 0 + math.sin(a) * dist * 1.3
        z = rng.uniform(-22, 6)
        r = rng.uniform(0.5, 2.6) if dist > 20 else rng.uniform(0.4, 1.4)
        if not far_ok(S, x, y, z, r):
            continue
        acc = Acc()
        acc.add(rock(rng, r, 1 if r < 1 else 2), rock_col(rng))
        name = f'nocast_anim_bob_asteroide_{placed:02d}' if placed % 3 == 0 else f'nocast_asteroide_{placed:02d}'
        ob = acc.build(name, mats['rock'], origin=(0, 0, 0), smooth=40)
        ob.location = (x, y, z)
        ob.rotation_euler = (rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3))
        if placed % 3 == 0:
            ob['bob_amp'] = round(rng.uniform(0.3, 0.9), 2)
            ob['bob_period'] = round(rng.uniform(5, 9), 1)
        placed += 1
    for k in range(140):
        a = rng.uniform(0, 6.28)
        dist = rng.uniform(9, 60)
        x, y, z = math.cos(a) * dist, math.sin(a) * dist * 1.3, rng.uniform(-14, 10)
        s = rng.uniform(0.08, 0.3)
        if not far_ok(S, x, y, z, s):
            continue
        v = [(s, 0, 0), (-s, 0, 0), (0, s, 0), (0, -s, 0), (0, 0, s), (0, 0, -s)]
        f = [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
        stars.add((v, f), 0xffffff, TRS((x, y, z), rng.uniform(0, 6), 1.0, rng.uniform(0, 3)))
    stars.build('nofog_nocast_destellos', mats['glow_white'], smooth=0)


def ribbon(acc, pts, width, uv_v=0.75):
    """Cinta plana a lo largo de pts (Vector), con la u de la textura de arcoíris a lo ancho; caras a los dos lados."""
    for i in range(len(pts) - 1):
        p0, p1 = pts[i], pts[i + 1]
        t = (p1 - p0).normalized()
        up = Vector((0, 0, 1))
        side = t.cross(up)
        if side.length < 1e-3:
            side = Vector((1, 0, 0))
        side = side.normalized() * (width / 2)
        nrm = side.cross(t).normalized()
        quad = [p0 - side, p1 - side, p1 + side, p0 + side]
        uvs = [(0.005, uv_v), (0.005, uv_v), (0.995, uv_v), (0.995, uv_v)]
        oface(acc, quad, 0xffffff, nrm, uvs)
        oface(acc, quad, 0xffffff, -nrm, uvs)


def build_rainbows(S, mats):
    """Un arco iris gigante en el cielo por delante y cintas de arcoíris que serpentean por debajo de la pista."""
    big = Acc()
    # arco: semicírculo vertical de radio 140 a 330 m por delante (+Y de Blender), algo inclinado hacia la pista
    c = Vector((-40, 330, -40))
    pts = []
    for k in range(65):
        a = math.pi * k / 64
        pts.append(c + Vector((math.cos(a) * 160, -math.sin(a) * 25, math.sin(a) * 140)))
    for i in range(len(pts) - 1):
        p0, p1 = pts[i], pts[i + 1]
        r0, r1 = (p0 - c), (p1 - c)
        r0.normalize()
        r1.normalize()
        w = 18.0
        quad = [p0 - r0 * w / 2, p1 - r1 * w / 2, p1 + r1 * w / 2, p0 + r0 * w / 2]
        uvs = [(0.995, 0.75), (0.995, 0.75), (0.005, 0.75), (0.005, 0.75)]
        oface(big, quad, 0xffffff, (0, -1, 0), uvs)
    big.build('nofog_nocast_arco_iris', mats['rainbow_far'], smooth=0)
    low = Acc()
    # cintas por debajo de la pista: ondas largas a 4-9 m por debajo
    for k, (x0, y0, y1, zc, amp) in enumerate([(-16, -30, 40, -6, 2.5), (15, -35, 35, -8, 3), (0, -28, 34, -11, 2)]):
        pts = []
        for i in range(60):
            t = i / 59
            y = y0 + (y1 - y0) * t
            pts.append(Vector((x0 + math.sin(t * 6.5 + k) * 5, y, zc + math.sin(t * 4.1 + k * 2) * amp)))
        ribbon(low, pts, 2.4)
    low.build('nocast_cintas_arcoiris', mats['rainbow_near'], smooth=0)


def sky_dir(az, el):
    """Dirección en Blender: acimut desde +Y (el eje de tiro) hacia +X, elevación sobre el horizonte (grados)."""
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


def planet(name, loc, r, cols, mat, ring=None, ring_mat=None):
    acc = Acc()
    v, f = sphere(r, 40, 20)
    acc.add((v, f), lambda i, c, nrm: cols[min(len(cols) - 1, int((nrm.z * 0.5 + 0.5) * len(cols) * 2.3) % len(cols))])
    ob = acc.build(name, mat, origin=(0, 0, 0), smooth=60)
    ob.location = loc
    if ring:
        ra = Acc()
        rin, rout, tilt, rcols = ring
        n = 96
        for k in range(n):
            a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            for j in range(len(rcols)):
                q0 = rin + (rout - rin) * j / len(rcols)
                q1 = rin + (rout - rin) * (j + 1) / len(rcols)
                quad = [(math.cos(a0) * q0, math.sin(a0) * q0, 0), (math.cos(a1) * q0, math.sin(a1) * q0, 0),
                        (math.cos(a1) * q1, math.sin(a1) * q1, 0), (math.cos(a0) * q1, math.sin(a0) * q1, 0)]
                oface(ra, quad, rcols[j], (0, 0, 1))
                oface(ra, quad, rcols[j], (0, 0, -1))
        rob = ra.build(name + '_anillos', ring_mat, origin=(0, 0, 0), smooth=0)
        rob.location = loc
        rob.rotation_euler = (tilt, 0.25, 0)
    return ob


def build_cosmos(S, mats, rng):
    tee = Vector((S.tee[0], S.tee[1], 1.6))
    # la cúpula de estrellas y nebulosas (caras hacia dentro, uv equirectangular)
    dome = Acc()
    nu, nv = 64, 32
    for i in range(nu):
        for j in range(nv):
            def P(ii, jj):
                a = 2 * math.pi * ii / nu
                e = math.pi * jj / nv - math.pi / 2
                return (math.cos(e) * math.cos(a) * SKY_R, math.cos(e) * math.sin(a) * SKY_R, math.sin(e) * SKY_R)
            quad = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]
            uvs = [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]
            ctr = Vector(quad[0]) + Vector(quad[2])
            oface(dome, quad, 0xffffff, tuple(-ctr), uvs)
    dome.build('nofog_nocast_cielo', mats['sky'], smooth=0)
    # planetas: rosa con anillos por delante a la izquierda, turquesa a la derecha, una luna arriba
    planet('nofog_nocast_planeta_rosa', tee + sky_dir(-20, 8) * 620, 62, [0xff8ac8, 0xf06aa8, 0xffb0d8, 0xd85a98, 0xffc8e4],
           mats['planet'], ring=(86, 150, 1.25, [0xffd0e8, 0xf0a0c8, 0xc890ff, 0xffe0c0, 0xb070e0]), ring_mat=mats['planet_ring'])
    planet('nofog_nocast_planeta_turquesa', tee + sky_dir(34, 5) * 760, 70, [0x2ad8c8, 0x1aa8b8, 0x48f0d8, 0x2088a8], mats['planet'])
    planet('nofog_nocast_luna', tee + sky_dir(10, 15) * 360, 9, [0xd8d0f0, 0xc0b8e0, 0xe8e0ff], mats['planet'])
    planet('nofog_nocast_planeta_lejano', tee + sky_dir(-150, 6) * 700, 55, [0xffb060, 0xff8a3d, 0xffd090], mats['planet'])


def setup_materials(rng):
    cinta = rainbow_texture(rng)
    return {
        'deck': mat_emit_tex('arcoiris_cinta', cinta, 0.22, rough=0.45),
        'rainbow_far': mat_emit_tex('arcoiris_arco', cinta, 1.0, rough=0.9, base=False, double=True),
        'rainbow_near': mat_emit_tex('arcoiris_cintas', cinta, 0.8, rough=0.5, double=True),
        'sky': mat_emit_tex('arcoiris_cielo', sky_texture(rng), 1.0, rough=1.0, base=False),
        'vc': station.mat_vc('arcoiris_vc', 0.6, 0.0),
        'rock': station.mat_vc('arcoiris_roca', 0.85, 0.05),
        'planet': station.mat_vc('arcoiris_planeta', 0.75, 0.0),
        'planet_ring': station.mat_vc('arcoiris_anillos', 0.7, 0.0, double=True),
        'glow_white': station.mat_glow('arcoiris_luz_blanca', 0xf4eeff, 3.0),
        'glow_pink': station.mat_glow('arcoiris_luz_rosa', 0xff4fd8, 4.0),
        'glow_cyan': station.mat_glow('arcoiris_luz_cian', 0x3ff4ff, 4.0),
    }


def check_low(S, coll):
    bpy.context.view_layer.update()
    bad = []
    for ob in coll.all_objects:
        if ob.type != 'MESH' or 'asteroide_atajo' in ob.name or 'cristal' in ob.name or 'cielo' in ob.name:
            continue
        M = ob.matrix_world
        for v in list(ob.data.vertices)[::7]:
            p = M @ v.co
            if p.z > LOW and S.poly.distance(Point(p.x, p.y)) < CLEAR:
                bad.append((ob.name, round(p.x, 1), round(p.y, 1), round(p.z, 2)))
                break
    return bad


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'arcoiris-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'arcoiris.blend'))
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    os.makedirs(a.tmp, exist_ok=True)
    station.CTX['tmp'] = a.tmp
    with open(a.layout, encoding='utf-8') as fh:
        S = Site(json.load(fh))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.data.collections.new('arcoiris')
    bpy.context.scene.collection.children.link(coll)
    root = bpy.data.objects.new('vis_arcoiris_root', None)
    coll.objects.link(root)
    station.CTX['coll'] = coll
    station.CTX['root'] = root
    rng = np.random.default_rng(23)
    prng = random.Random(23)
    mats = setup_materials(rng)
    build_deck(S, mats)
    build_edge(S, mats)
    build_shortcut_asteroid(S, mats, prng)
    build_floaters(S, mats, prng)
    build_rainbows(S, mats)
    build_cosmos(S, mats, prng)
    bad = check_low(S, coll)
    print('cámara (nada > 0,55 m a menos de 4,5 m del contorno):', 'bien' if not bad else bad[:10])
    tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in coll.all_objects if ob.type == 'MESH')
    print('triángulos:', tris)
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_lights=False, export_cameras=False,
        export_draco_mesh_compression_enable=False, export_extras=True, export_image_format='AUTO', export_tangents=False,
    )
    import build_espacio  # noqa: E402  (pack_glb: cuantiza y recomprime como el de la estación)
    build_espacio.JPEG_Q['arcoiris_cielo'] = 60
    img_bytes = build_espacio.pack_glb(a.glb)
    size = os.path.getsize(a.glb)
    print(f'glb {a.glb}: {size} bytes ({size / 1048576:.2f} MB; texturas {img_bytes / 1048576:.2f} MB)')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)


if __name__ == '__main__':
    main()
