# Modelo visual del hoyo 'El Estanque de las Luciérnagas' (tema gardenNight), hecho con bpy.
#
# Lee el trazado de layout.json (export_layout.mjs lo saca de courses.js: la física manda) y construye el césped a cuadros
# (a la altura de groundHeight, render/terrain.js), los muros de bloques, el estanque con sus carpas y nenúfares, las
# guirnaldas de bombillas, el jardín y los tipos de árbol y arbusto. La seta, la arena, el hoyo, el banderín con el logo, las
# luciérnagas y el cielo son del motor. Las plantas las repite el motor donde dice `flora` (nodo raíz).
#
# Uso: blender -b -P build_estanque.py -- [--layout x.json] [--glb out.glb] [--blend out.blend] [--tmp dir]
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

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'islas')]
import kit  # noqa: E402
from kit import Acc, TAU, TRS, jit, lin, mix, prism, shade, smooth, tube  # noqa: E402
from plantas import ico, prototypes  # noqa: E402

CUP_R = 0.24
WALL_HALF = 0.15
WALL_H = 0.36
GRAVITY = 9.8
GARDEN_Y = -0.05  # altura del jardín junto a la pista
WATER_Z = 0.17
STONE = [0xaab6ae, 0xb8c2b8, 0x9daba4, 0xc4ccc0, 0xb0b8a8]
MOSS = [0x86c94f, 0x9bdb58, 0x72b548]
BULBS = [0xff4a3d, 0xffb020, 0xff5fb0, 0xffe066, 0x5fd8ff]  # los de la guirnalda del tema (themeDecor.js)


# ---------- trazado ----------
class Layout:
    def __init__(self, d):
        self.d = d
        xs, zs = [p[0] for p in d['outline']], [p[1] for p in d['outline']]
        self.x0, self.x1, self.z0, self.z1 = min(xs), max(xs), min(zs), max(zs)
        pool = d['walls'][:4]
        px, pz = [p[0] for w in pool for p in w], [p[1] for w in pool for p in w]
        self.pool = (min(px), max(px), min(pz), max(pz))
        self.cup = d['cup']
        self.segments = d['segments']

    def ground(self, x, z):
        """groundHeight de render/terrain.js para un hoyo que solo lleva montículos."""
        h = 0.0
        for m in self.d.get('mounds', []):
            b, ln = m['base'] - math.hypot(x - m['x'], z - m['z']), m['base'] - m['top']
            h += m['accel'] / GRAVITY * eased_rise(b, ln)
        return h

    def wall_dist(self, x, z):
        best = 9.0
        for (ax, az), (bx, bz) in self.segments:
            dx, dz = bx - ax, bz - az
            t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
            best = min(best, math.hypot(ax + dx * t - x, az + dz * t - z))
        return best


def eased_rise(b, ln):
    """easedRise de render/terrain.js (lo comprueba export_layout.mjs: cupY en layout.json)."""
    e = min(0.6, ln / 4)
    part = lambda t: e * (t ** 3 - t ** 4 / 2)
    if b <= 0:
        return 0.0
    if b <= e:
        return part(b / e)
    if b <= ln - e:
        return e / 2 + (b - e)
    if b >= ln:
        return ln - e
    return ln - e - part((ln - b) / e)


def garden_y(x, z):
    """Altura del jardín: llano junto a la pista y lomas suaves a lo lejos."""
    d = max(-4 - x, x - 4, -7 - z, z - 8, 0)
    n = noise.noise(Vector((x * 0.07, z * 0.07, 9)))
    return GARDEN_Y + smooth(5, 34, d) * (2.6 + 2.4 * n) + smooth(2.5, 7, d) * 0.12 * noise.noise(Vector((x * 0.5, z * 0.5, 4)))


# ---------- texturas ----------
def ramp(v, stops):
    c = np.array([[(h >> 16) & 255, (h >> 8) & 255, h & 255] for _, h in stops]) / 255
    x = [s for s, _ in stops]
    return np.dstack([np.interp(v, x, c[:, k]) for k in range(3)])


def blades(n, count, seed, length, spread=0.5):
    """Briznas pintadas: mapa 0..1 que se repite, con trazos cortos hacia arriba."""
    r = np.random.default_rng(seed)
    out = np.zeros((n, n))
    x, y, a = r.random(count) * n, r.random(count) * n, (r.random(count) - 0.5) * 2 * spread
    v = 0.35 + 0.65 * r.random(count)
    for s in range(length):
        k = s / length
        ix, iy = (x + np.sin(a) * s).astype(int) % n, (y + np.cos(a) * s).astype(int) % n
        for w in range(2 if k < 0.6 else 1):
            np.maximum.at(out, (iy, (ix + w) % n), v * (0.55 + 0.45 * k))
    return out


def make_materials():
    n = 1024
    # césped a cuadros en diagonal (dos franjas de siega cruzadas), con el borde deshilachado por las briznas
    y, x = np.mgrid[0:n, 0:n] / n
    bl = blades(n, 26000, 3, 15)
    rag = (kit.fbm(n, 64, 3, 5) - 0.5) * 0.10 + (bl - 0.45) * 0.07
    tri = lambda t: np.abs(((t + rag) % 1) - 0.5) * 4 - 1
    band = lambda t: np.clip(tri(t) * 9 + 0.5, 0, 1)
    k = (band(x + y) + band(x - y)) / 2
    tone = k * 0.78 + bl * 0.22 + (kit.fbm(n, 8, 4, 6) - 0.5) * 0.16
    turf = ramp(tone, [(0.0, 0x2a9c55), (0.28, 0x35ae58), (0.52, 0x4cc45f), (0.8, 0x78d968), (1.0, 0xa4ee78)])
    turf_n = kit.normal_from(bl * 0.8 + kit.fbm(n, 32, 3, 8) * 0.4, 1.3)
    # piedra: gris claro (el color va por vértice), con vetas, picadas y grietas
    m = 512
    d, val = kit.cells(m, 9, 12)
    crack = np.clip(1 - d * 60, 0, 1) * (kit.fbm(m, 6, 3, 14) > 0.52)
    body = 0.80 + (kit.fbm(m, 5, 5, 11) - 0.5) * 0.42 + (val - 0.5) * 0.08 - crack * 0.26
    pits = np.clip((kit.fbm(m, 40, 2, 15) - 0.66) * 6, 0, 1)
    body -= pits * 0.16
    stone = np.dstack([body * 1.0, body * 1.0, body * 1.03])
    stone_n = kit.normal_from(body, 3.0)
    # agua: velo azul con ondas claras; el fondo, pintado aparte
    d, _ = kit.cells(m, 13, 21)
    d2, _ = kit.cells(m, 13, 22)
    warp = kit.fbm(m, 6, 3, 23)
    line = np.clip(1 - d * (20 + 26 * warp), 0, 1) ** 2 * 0.75 + np.clip(1 - d2 * 48, 0, 1) ** 2 * 0.3
    line *= smooth_np(0.36, 0.62, warp)
    water = ramp(line, [(0, 0x1f5670), (0.5, 0x4f9cb8), (1, 0xc4ecff)])
    # suelo del jardín: matojos en grises
    bg = blades(m, 5200, 31, 13, 1.0)
    soil = 0.55 + 0.45 * bg + (kit.fbm(m, 7, 4, 32) - 0.5) * 0.5
    soil = np.dstack([soil] * 3)
    I = kit.image
    P = kit.mat_pbr
    M = {
        'cesped': P('estanque_cesped', 0.95, I('cesped', turf), I('cesped_n', turf_n), 0.55),
        'jardin': P('estanque_jardin', 1.0, I('jardin', soil)),
        'piedra': P('estanque_piedra', 0.88, I('piedra', stone), I('piedra_n', stone_n), 0.7),
        'liso': P('estanque_liso', 0.8, double=True),
        'fondo': P('estanque_fondo', 1.0),
        'carpa': P('estanque_carpa', 0.45, double=True, emit=0.0),
        'wood': P('estanque_madera', 0.92),
        'leaf': P('estanque_leaf', 0.85, double=True),
        'agua': water_material(I('agua', water, 0.30 + 0.62 * line)),
    }
    for i, c in enumerate(BULBS):
        M[f'bulbo{i}'] = P(f'estanque_bulbo{i}', 0.4, emit=2.2, emit_color=c)
    M['halo'] = halo_material()
    return M


class Loose(Acc):
    """Piezas a dos caras (hojas, pétalos, carpas): cada cara se ordena hacia donde apunta su normal."""

    def face(self, pts, col, uvs=None, normals=None):
        pts = [Vector(p) for p in pts]
        if normals and (pts[1] - pts[0]).cross(pts[2] - pts[0]).dot(sum((Vector(n) for n in normals), Vector())) < 0:
            pts, normals = pts[::-1], list(normals)[::-1]
            col = col[::-1] if isinstance(col, list) else col
            uvs = uvs[::-1] if uvs else uvs
        super().face(pts, col, uvs, normals)


def smooth_np(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def water_material(img):
    m = kit.mat_glow('estanque_agua', img, 0.16, double=False)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.12
    return m


def halo_material():
    """Resplandor de las bombillas: mancha redonda, blanca; el tono va en la textura de cada color por UV."""
    n = 64
    y, x = (np.mgrid[0:n, 0:n] + 0.5) / n * 2 - 1
    r = np.clip(1 - np.hypot(x, y), 0, 1) ** 2.2
    tiles = [(np.ones((n, n, 3)) * np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255]) / 255) for c in BULBS]
    return kit.mat_glow('estanque_halo', kit.image('halo', np.hstack(tiles), np.hstack([r * 0.55] * len(tiles))), 1.0)


# ---------- césped ----------
def cuts(a, b, step, *at):
    """Divisiones de a a b que pasan por los puntos `at`."""
    pts = sorted({a, b, *at})
    out = [a]
    for p, q in zip(pts, pts[1:]):
        n = max(1, round((q - p) / step))
        out += [p + (q - p) * i / n for i in range(1, n + 1)]
    return out


def build_turf(L, acc):
    cx, cz = L.cup
    half = 1.56  # cuadrado del green: dentro, anillos alrededor de la copa
    px0, px1, pz0, pz1 = L.pool
    gx = cuts(L.x0, L.x1, 0.16, cx - half, cx + half, px0, px1)
    gz = cuts(L.z0, L.z1, 0.16, cz - half, cz + half, pz0, pz1)
    b = L.d['bumpers'][0]

    def tone(x, z):
        """Sombra al pie de muros y seta, y el claro del green."""
        k = 0.50 + 0.50 * smooth(WALL_HALF - 0.05, 0.62, L.wall_dist(x, z))
        k *= 0.62 + 0.38 * smooth(b['r'] * 0.45, b['r'] * 1.7, math.hypot(x - b['x'], z - b['z']))
        g = 1 - smooth(0.45, 1.5, math.hypot(x - cx, z - cz))
        k *= 0.94 + 0.12 * noise.noise(Vector((x * 0.5, z * 0.5, 3)))
        return (min(1, k * (0.90 + 0.34 * g)), min(1, k * (0.93 + 0.07 * g)), min(1, k * (0.90 - 0.14 * g)), 1.0)

    def nrm(x, z):
        e = 0.03
        return Vector((-(L.ground(x + e, z) - L.ground(x - e, z)) / (2 * e), (L.ground(x, z + e) - L.ground(x, z - e)) / (2 * e), 1)).normalized()

    def quad(P):
        P = [(x, z) for x, z in P]
        acc.face([(x, -z, L.ground(x, z)) for x, z in P], [tone(x, z) for x, z in P], [(x / acc.rep, -z / acc.rep) for x, z in P], [nrm(x, z) for x, z in P])

    eps = 1e-6
    for i in range(len(gx) - 1):
        for j in range(len(gz) - 1):
            x0, x1, z0, z1 = gx[i], gx[i + 1], gz[j], gz[j + 1]
            if x0 > cx - half - eps and x1 < cx + half + eps and z0 > cz - half - eps and z1 < cz + half + eps:
                continue
            if x0 > px0 - eps and x1 < px1 + eps and z0 > pz0 - eps and z1 < pz1 + eps:
                continue
            quad([(x0, z1), (x1, z1), (x1, z0), (x0, z0)])
    # green: del borde del cuadrado (los mismos puntos que la rejilla) a la copa
    ex, ez = [x for x in gx if abs(x - cx) < half + eps], [z for z in gz if abs(z - cz) < half + eps]
    edge = [(x, ez[-1]) for x in ex[:-1]] + [(ex[-1], z) for z in reversed(ez[1:])] + [(x, ez[0]) for x in reversed(ex[1:])] + [(ex[0], z) for z in ez[:-1]]
    rings = 13
    rows = []
    for r in range(rings + 1):
        t = (r / rings) ** 1.25
        row = []
        for x, z in edge:
            d = Vector((x - cx, z - cz))
            a = d.normalized() * CUP_R
            row.append((cx + a.x + (d.x - a.x) * t, cz + a.y + (d.y - a.y) * t))
        rows.append(row)
    for r in range(rings):
        for k in range(len(edge)):
            j = (k + 1) % len(edge)
            quad([rows[r][k], rows[r + 1][k], rows[r + 1][j], rows[r][j]])


# ---------- muros ----------
CUBE = [(Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))), (Vector((-1, 0, 0)), Vector((0, -1, 0)), Vector((0, 0, 1))),
        (Vector((0, 1, 0)), Vector((-1, 0, 0)), Vector((0, 0, 1))), (Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))),
        (Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0)))]


def block(acc, rng, c, ux, size, r=0.05, wear=0.018, moss=0.0, color=None):
    """Bloque redondeado: centro de la base `c`, eje largo `ux` (en planta) y tamaño (largo, ancho, alto). Sin cara de abajo."""
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    r = min(r, hx * 0.6, hy * 0.6, hz * 0.6)
    ux = Vector((ux[0], ux[1], 0)).normalized()
    uy = Vector((-ux.y, ux.x, 0))
    corner = [Vector([(rng.random() - 0.5) * 2 * wear for _ in range(3)]) for _ in range(8)]
    base = color or jit(rng, lin(rng.choice(STONE)), 0.11)
    off = (rng.random(), rng.random())
    green = lin(rng.choice(MOSS))
    ph = rng.random() * 9
    H = (hx, hy, hz)

    def vert(p):
        q = Vector([max(-(H[i] - r), min(H[i] - r, p[i])) for i in range(3)])
        d = (p - q).normalized()
        s = q + d * r
        w = Vector()
        for i in range(8):
            k = 1.0
            for a in range(3):
                t = (s[a] / H[a] + 1) / 2
                k *= t if (i >> a) & 1 else 1 - t
            w += corner[i] * k
        s = s + w
        out = Vector(c) + ux * s.x + uy * s.y + Vector((0, 0, s.z + hz))
        nn = ux * d.x + uy * d.y + Vector((0, 0, d.z))
        up = (s.z + hz) / (2 * hz)
        # canto claro arriba y sombra abajo, como pintado a mano
        col = shade(base, (0.62 + 0.38 * smooth(0, 0.7, up)) * (1.0 + 0.24 * smooth(0.5, 0.95, d.z) - (0.0 if d.z > 0.5 else 0.06)))
        if moss:
            g = moss * smooth(0.25, 0.9, d.z + 0.55 * noise.noise(Vector((out.x * 7, out.y * 7, ph))))
            col = mix(col, green, g)
        return out, nn, col

    for n, a, b in CUBE:
        ha, hb, hn = (abs(a.x) * hx + abs(a.y) * hy + abs(a.z) * hz), (abs(b.x) * hx + abs(b.y) * hy + abs(b.z) * hz), (abs(n.x) * hx + abs(n.y) * hy + abs(n.z) * hz)
        ta, tb = (-ha, -ha + r, ha - r, ha), (-hb, -hb + r, hb - r, hb)
        g = [[vert(n * hn + a * s + b * t) for s in ta] for t in tb]
        for j in range(3):
            for i in range(3):
                q = [g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]]
                uv = [((s * 0.9 + off[0]), (t * 0.9 + off[1])) for s, t in ((ta[i], tb[j]), (ta[i + 1], tb[j]), (ta[i + 1], tb[j + 1]), (ta[i], tb[j + 1]))]
                acc.face([v[0] for v in q], [v[2] for v in q], uv, [v[1] for v in q])


def tuft(acc, rng, x, y, z, s, n=6, col=(0x2f8a45, 0x7cc65a)):
    """Mata de briznas curvas."""
    lo, hi = lin(col[0]), lin(col[1])
    for i in range(n):
        a = TAU * (i + rng.random()) / n
        d = Vector((math.cos(a), math.sin(a), 0))
        side = Vector((-d.y, d.x, 0)) * s * 0.10
        h, out = s * (0.65 + 0.5 * rng.random()), s * (0.2 + 0.4 * rng.random())
        p0, p1, p2 = Vector((x, y, z)), Vector((x, y, z)) + d * out * 0.4 + Vector((0, 0, h * 0.62)), Vector((x, y, z)) + d * out + Vector((0, 0, h))
        up = Vector((d.x * 0.3, d.y * 0.3, 1)).normalized()
        k = 0.85 + 0.3 * rng.random()
        acc.face([p0 - side, p0 + side, p1 + side * 0.8, p1 - side * 0.8], [shade(lo, k)] * 2 + [shade(mix(lo, hi, 0.6), k)] * 2, None, [up] * 4)
        acc.face([p1 - side * 0.8, p1 + side * 0.8, p2], [shade(mix(lo, hi, 0.6), k)] * 2 + [shade(hi, k)], None, [up] * 3)


def build_walls(L, M, plants, rng):
    n_out = len(L.d['outline'])
    ends = {}
    for (a, b) in L.segments:
        for p in (tuple(a), tuple(b)):
            ends[p] = ends.get(p, 0) + 1
    posts = set()
    for i, ((ax, az), (bx, bz)) in enumerate(L.segments):
        acc = Acc(1.0)
        a, b = Vector((ax, -az, 0)), Vector((bx, -bz, 0))
        u = (b - a).normalized()
        side = Vector((-u.y, u.x, 0))
        lo, hi = 0.0, (b - a).length
        # pilar en las esquinas y en la punta libre; en el encuentro con el contorno, el muro entra en él
        for p, at in ((a, 0), (b, 1)):
            key = (round(p.x, 3), round(-p.y, 3))
            tee_joint = i >= n_out + 4 and any(abs(key[0] - v) < 1e-6 for v in (L.x0, L.x1))
            if tee_joint:
                lo, hi = (lo + WALL_HALF, hi) if at == 0 else (lo, hi - WALL_HALF)
                continue
            if key not in posts:
                posts.add(key)
                z = -0.09 if i < n_out else -0.02
                block(acc, rng, (p.x, p.y, z), u, (0.33, 0.33, WALL_H + 0.045 - z), 0.05, 0.012, 0.55 if rng.random() < 0.35 else 0)
            lo, hi = (lo + 0.165, hi) if at == 0 else (lo, hi - 0.165)
        base = -0.12 if i < n_out else -0.02  # el contorno se mete en la tierra del jardín
        split = 0.145
        for row, (z0, z1, ln, w) in enumerate(((base, split, 0.47, 0.285), (split - 0.008, WALL_H, 0.43, 0.305))):
            n = max(1, round((hi - lo) / ln))
            cutsv = [lo + (hi - lo) * (k + (0 if k in (0, n) else (rng.random() - 0.5) * 0.34 + (0.0 if row else 0.18))) / n for k in range(n + 1)]
            for s0, s1 in zip(cutsv, cutsv[1:]):
                m = a + u * (s0 + s1) / 2
                h = z1 - z0 + ((rng.random() - 0.5) * 0.022 if row else 0)
                mossy = row and noise.noise(Vector((m.x * 0.55, m.y * 0.55, 1.7))) > 0.12
                block(acc, rng, (m.x, m.y, z0), u, (s1 - s0 - 0.012, w, h), 0.048 if row else 0.035, 0.014, 0.95 if mossy else 0.0)
        acc.build(f'vis_wall_{i:02d}', M['piedra'])
        # hierba al pie, corta por dentro de la pista
        t = lo
        while t < hi:
            p = a + u * t
            for s in (-1, 1):
                x, y = p.x + side.x * s * (WALL_HALF + 0.03), p.y + side.y * s * (WALL_HALF + 0.03)
                inside = L.x0 < x < L.x1 and L.z0 < -y < L.z1
                if inside and (L.pool[0] < x < L.pool[1] and L.pool[2] < -y < L.pool[3]):
                    continue
                if rng.random() < (0.26 if inside else 0.75):
                    tuft(plants, rng, x, y, L.ground(x, -y) if inside else GARDEN_Y, 0.11 if inside else 0.2 + 0.12 * rng.random(), 5, (0x3fae58, 0xaaf07a) if inside else (0x3a9a60, 0x7fd070))
            t += 0.28 + 0.3 * rng.random()


# ---------- estanque ----------
def blob(acc, rng, x, y, z, r, col, flat=0.6, n=9):
    """Canto rodado."""
    v, f = kit.lathe(n, [(r * 0.8, 0), (r, r * flat * 0.4), (r * 0.72, r * flat * 0.85), (0, r * flat)], rng.random() * TAU)
    M = TRS((x, y, z), rng.random() * TAU, (1, 0.7 + 0.3 * rng.random(), 1))
    acc.mesh(v, f, lambda i, c, nn, p: shade(col, 0.7 + 0.4 * max(0, nn.z)), M)


def lily(acc, blooms, rng, x, y, z, r, flower=None, rot=None):
    """Hoja de nenúfar con su muesca y, si toca, su flor."""
    rot = rng.random() * TAU if rot is None else rot
    n = 14
    g = lin(rng.choice([0x7fd068, 0x92e070, 0x68ba5c]))
    rim = [Vector((x + math.cos(a) * r * k, y + math.sin(a) * r * k, z + 0.012 * (i % 2)))
           for i in range(n + 1) for a in [rot + 0.25 + (TAU - 0.5) * i / n] for k in [1 + 0.05 * math.sin(i * 2.1)]]
    c = Vector((x + math.cos(rot) * r * 0.12, y + math.sin(rot) * r * 0.12, z))
    for i in range(n):
        acc.face([c, rim[i], rim[i + 1]], [shade(g, 1.25), shade(g, 0.8), shade(g, 0.95)], None, [(0, 0, 1)] * 3)
    if flower:
        petals(blooms, rng, x + r * 0.1, y - r * 0.1, z + 0.02, flower)


def petals(acc, rng, x, y, z, s):
    for ring, (n, tilt, ln, col) in enumerate(((9, 0.35, 1.0, 0xe58ad0), (8, 0.8, 0.85, 0xf3b0e2), (6, 1.2, 0.62, 0xffdcf4))):
        for i in range(n):
            a = TAU * (i + 0.5 * (ring % 2)) / n
            d = Vector((math.cos(a) * math.cos(tilt), math.sin(a) * math.cos(tilt), math.sin(tilt)))
            w = Vector((-math.sin(a), math.cos(a), 0)) * s * 0.17
            o = Vector((x, y, z))
            q, t = o + d * s * ln * 0.55, o + d * s * ln + Vector((0, 0, s * 0.06))
            nn = (Vector((0, 0, 1)) - d * 0.4).normalized()
            P, C = [o, q + w, t, q - w], [shade(lin(col), 0.7), lin(col), lin(0xffe9fa), lin(col)]
            # las dos caras con la misma normal: con un material a dos caras, three daría la vuelta a la de atrás (negra)
            acc.face(P, C, None, [nn] * 4)
            acc.face(P[::-1], C[::-1], None, [nn] * 4)
    v, f = kit.lathe(7, [(s * 0.16, 0), (s * 0.18, s * 0.12), (0, s * 0.2)])
    acc.mesh(v, f, lin(0xffc94a), TRS((x, y, z + s * 0.08)))


def koi(acc, rng, ln, pal, dim):
    """Carpa de largo `ln` con el morro hacia +X, en el origen; vista desde arriba se lee por sus manchas."""
    prof = [(0.5, 0.0), (0.46, 0.055), (0.36, 0.095), (0.18, 0.12), (0.0, 0.112), (-0.18, 0.08), (-0.32, 0.04), (-0.38, 0.028)]
    bend = lambda t: 0.10 * math.sin((0.5 - t) * 3.4) * (0.5 - t)
    n, rows = 8, []
    seed = rng.random() * 50
    white, mark = lin(0xfff6e2), lin(pal)
    for t, r in prof:
        rows.append([Vector((t * ln, (bend(t) + math.cos(TAU * k / n) * r) * ln, math.sin(TAU * k / n) * r * 0.8 * ln)) for k in range(n)])

    def col(p):
        m = noise.noise(Vector((p.x / ln * 4.2 + seed, p.y / ln * 5, seed)))
        c = mark if m > 0.02 else white
        return shade(c, dim * (0.72 + 0.28 * smooth(-0.05 * ln, 0.08 * ln, p.z)))

    for a, b in zip(rows, rows[1:]):
        for k in range(n):
            j = (k + 1) % n
            q = [a[k], a[j], b[j], b[k]]
            q = [p for i, p in enumerate(q) if all((p - o).length > 1e-6 for o in q[:i])]
            if len(q) < 3:
                continue
            nn = [Vector((0, p.y, p.z * 1.4 + 0.01 * ln)).normalized() for p in q]
            acc.face(q[::-1], [col(p) for p in q[::-1]], None, nn[::-1])
    fin = shade(lin(0xffe2cf), dim * 0.95)
    ty = bend(-0.38) * ln
    up = [(0, 0, 1)]
    for s in (-1, 1):
        o = Vector((-0.36 * ln, ty, 0))
        acc.face([o, o + Vector((-0.20, s * 0.15, 0.0)) * ln, o + Vector((-0.12, s * 0.02, 0.0)) * ln], [shade(mark, dim), fin, fin], None, up * 3)
        for t, l in ((0.24, 0.17), (-0.08, 0.09)):
            p = Vector((t, bend(t) + s * 0.09, -0.01)) * ln
            acc.face([p + Vector((0.05 * ln, 0, 0)), p + Vector((-0.35, s, 0)) * l * ln, p + Vector((-0.9, s * 0.45, 0)) * l * ln, p - Vector((0.03 * ln, 0, 0))], [fin] * 4, None, up * 4)


def build_pool(L, M, rng):
    x0, x1, z0, z1 = L.pool
    cx, cy = (x0 + x1) / 2, -(z0 + z1) / 2
    hx, hy = (x1 - x0) / 2, (z1 - z0) / 2
    # fondo pintado: azul hondo en el centro y verdoso en la orilla 
    bed = Acc(1.0)
    nx, ny = 16, 28
    deep, mid, edge = lin(0x1d4a72), lin(0x2c7a94), lin(0x52b8a8)

    def col(x, y):
        d = min(hx - abs(x - cx), hy - abs(y - cy)) / hx + 0.16 * noise.noise(Vector((x * 1.6, y * 1.6, 2)))
        return mix(mix(edge, mid, smooth(0.08, 0.38, d)), deep, smooth(0.35, 0.85, d))

    g = [[(x0 + (x1 - x0) * i / nx, cy - hy + 2 * hy * j / ny) for i in range(nx + 1)] for j in range(ny + 1)]
    for j in range(ny):
        for i in range(nx):
            q = [g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]]
            bed.face([(x, y, 0.012) for x, y in q], [col(x, y) for x, y in q], None, [(0, 0, 1)] * 4)
    bed.build('nocast_vis_estanque_fondo', M['fondo'])
    rocks = Acc(1.0)
    for sx, sy in ((-1, 1), (1, -1), (-1, -1), (1, 1)):
        for _ in range(5 if sx * sy < 0 else 2):
            r = 0.07 + 0.10 * rng.random()
            blob(rocks, rng, cx + sx * (hx - 0.26 - 0.34 * rng.random()), cy + sy * (hy - 0.26 - 0.5 * rng.random()), 0.0, r, lin(rng.choice([0x66b0c0, 0x78c2cc, 0x5aa0b8])), 0.7)
    rocks.build('nocast_vis_estanque_cantos', M['fondo'])
    # superficie
    w = Acc(1.7)
    w.face([(x0, cy - hy, WATER_Z), (x1, cy - hy, WATER_Z), (x1, cy + hy, WATER_Z), (x0, cy + hy, WATER_Z)], (1, 1, 1, 1), [(x / 1.7, y / 1.7) for x, y in ((x0, cy - hy), (x1, cy - hy), (x1, cy + hy), (x0, cy + hy))])
    w.build('nocast_anim_water_estanque', M['agua'])
    # nenúfares: un grupo arriba a la derecha y otro abajo a la izquierda, como en las referencias
    pads, blooms = Loose(), Acc(1.0)
    for x, y, r, fl in ((0.62, 1.10, 0.25, 0.0), (0.18, 0.98, 0.22, 0.20), (-0.05, 1.34, 0.13, 0), (0.98, 0.62, 0.19, 0), (0.45, 0.62, 0.12, 0), (1.05, 1.42 - 0.35, 0.12, 0.12),
                        (-0.80, -3.35, 0.26, 0.0), (-0.36, -3.30, 0.18, 0.20), (-0.86, -2.86, 0.18, 0), (-0.02, -3.02, 0.17, 0), (-0.22, -3.62, 0.13, 0), (-1.18, -3.05, 0.11, 0.11)):
        lily(pads, blooms, rng, x, y, WATER_Z + 0.008, r, fl or None)
    pads.build('nocast_vis_nenufares', M['liso'])
    blooms.build('nocast_vis_flores_loto', M['fondo'])
    # carpas: cada una da vueltas alrededor de un punto (el motor gira el pivote); unas cerca de la superficie y otras hondas
    fish = [(-0.35, -0.05, 0.62, 0.46, 0xff8a1c, 1.0, 0.17, 0.4), (0.42, -0.35, 0.60, 0.44, 0xff9420, 1.0, -0.20, 2.2), (0.05, -1.35, 0.92, 0.48, 0xff7a14, 1.0, 0.14, 4.0),
            (-0.30, -2.35, 0.66, 0.46, 0xff8a1c, 1.0, -0.18, 5.4), (0.48, -2.45, 0.58, 0.40, 0xffa030, 1.0, 0.21, 1.2),
            (0.10, -0.75, 0.88, 0.40, 0xe87a20, 0.55, -0.12, 0.9), (-0.12, -1.95, 0.86, 0.38, 0xe87a20, 0.55, 0.11, 3.1), (0.35, -2.9, 0.52, 0.34, 0xe87a20, 0.5, -0.13, 5.0)]
    for i, (x, y, r, ln, pal, dim, speed, ph) in enumerate(fish):
        reach = r + ln * 0.6
        assert x0 + WALL_HALF < x - reach + ln * 0.35 and x + reach - ln * 0.35 < x1 - WALL_HALF, f'carpa {i} se mete en el muro'
        pv = kit.pivot(f'nocast_anim_orbit_koi_{i}', (x, y, 0.125 if dim > 0.8 else 0.07), {'orbit_speed': speed})
        body = Loose()
        koi(body, rng, ln * 1.18, pal, dim)
        ob = body.build(f'nocast_vis_koi_{i}', M['carpa'])
        ob.parent = pv
        ob.location = (r * math.cos(ph), r * math.sin(ph), 0)
        ob.rotation_euler = (0, 0, ph + (math.pi / 2 if speed > 0 else -math.pi / 2))


# ---------- guirnaldas ----------
SPANS = [  # tramos (x, z del juego) de poste a poste, por fuera del muro
    [(-5.1, 6.6), (-5.0, 3.6), (-5.2, 0.6)], [(-5.0, -2.2), (-5.2, -5.2)], [(5.1, -6.0), (5.0, -3.0), (5.2, 0.0)], [(5.0, 2.8), (5.2, 5.8)],
    [(-3.2, -8.3), (0.0, -8.5), (3.2, -8.3)],
]


def build_lights(M, rng):
    wood, wire, halos = Acc(0.6), Acc(1.0), Acc(1.0)
    bulbs = [Acc(1.0) for _ in BULBS]
    k = 0
    for chain in SPANS:
        tops = []
        for x, z in chain:
            h = 1.28 + 0.12 * rng.random()
            tilt = Vector(((rng.random() - 0.5) * 0.10, (rng.random() - 0.5) * 0.10, 0))
            base = Vector((x, -z, GARDEN_Y - 0.1))
            top = base + tilt + Vector((0, 0, h + 0.1))
            v, f = tube([base, (base + top) / 2 + Vector((0.012, 0.01, 0)), top], 0.085, 8, 0.07)
            f.append(tuple(range(len(v) - 1, len(v) - 9, -1)))
            wood.mesh(v, f, lambda i, c, n, p: shade(lin(0xe0ae7c if n.z > 0.8 else 0xb8845e), 0.85 + 0.3 * rng.random()))
            for r in range(3):
                q = top - Vector((0, 0, 0.10 + 0.022 * r))
                vv, ff = prism(8, 0.09, 0.09, 0.02)
                wire.mesh(vv, ff, lin(0x9a7a58), TRS(q))
            tops.append(top - Vector((0, 0, 0.10)))
        for a, b in zip(tops, tops[1:]):
            n = 24
            path = [a.lerp(b, t / n) - Vector((0, 0, 0.42 * 4 * (t / n) * (1 - t / n))) for t in range(n + 1)]
            wire.mesh(*tube(path, 0.009, 4), lin(0x3a2c28))
            for t in range(3, n - 1, 3):
                p = path[t]
                vv, ff = prism(6, 0.017, 0.022, 0.035)
                wire.mesh(vv, ff, lin(0x3a3028), TRS(p - Vector((0, 0, 0.038))))
                prof = [(0.0, -0.135), (0.036, -0.122), (0.052, -0.088), (0.042, -0.055), (0.02, -0.034)]
                vv, ff = kit.lathe(8, prof)
                c = k % len(BULBS)
                bulbs[c].mesh(vv, ff, lin(BULBS[c]), TRS(p))
                # resplandor: dos planos cruzados
                o, s = p - Vector((0, 0, 0.085)), 0.17
                u0, u1 = (c + 0.02) / len(BULBS), (c + 0.98) / len(BULBS)
                d = Vector((b.x - a.x, b.y - a.y, 0)).normalized()
                for e in (d, Vector((-d.y, d.x, 0))):
                    halos.face([o - e * s - Vector((0, 0, s)), o + e * s - Vector((0, 0, s)), o + e * s + Vector((0, 0, s)), o - e * s + Vector((0, 0, s))], (1, 1, 1, 1), [(u0, 0), (u1, 0), (u1, 1), (u0, 1)])
                k += 1
    wood.build('vis_postes', M['wood'])
    wire.build('nocast_vis_cable', M['liso'])
    for i, b in enumerate(bulbs):
        b.build(f'nocast_vis_bombillas_{i}', M[f'bulbo{i}'])
    halos.build('nocast_lod1_halos', M['halo'])


# ---------- jardín ----------
def ico2():
    """Icosaedro partido una vez (80 caras)."""
    v, f = ico()
    v, out = list(v), []
    for a, b, c in f:
        k = len(v)
        v += [(v[a] + v[b]).normalized(), (v[b] + v[c]).normalized(), (v[c] + v[a]).normalized()]
        out += [(a, k, k + 2), (k, b, k + 1), (k + 2, k + 1, c), (k, k + 1, k + 2)]
    return v, out


def build_ground(L, acc):
    """Suelo del jardín: rejilla fina junto a la pista y gruesa a lo lejos, con el hueco de la pista."""
    def axis(a, b):
        out, v, st = [a, b], 0.0, 0.5
        while v < 62:
            v += st
            st = min(5.0, st * 1.13)
            out += [a - v, b + v]
        n = round((b - a) / 1.0)
        return sorted(out + [a + (b - a) * i / n for i in range(1, n)])

    gx, gz = axis(L.x0, L.x1), axis(L.z0, L.z1)
    dark, mid, light = lin(0x3a8f66), lin(0x4bab72), lin(0x6cc676)

    def col(x, z):
        n = noise.noise(Vector((x * 0.45, z * 0.45, 5))) * 0.6 + 0.4 * noise.noise(Vector((x * 1.4, z * 1.4, 2)))
        c = mix(mix(mid, dark, smooth(0, 0.5, -n)), light, smooth(0.1, 0.6, n) * 0.6)
        d = max(L.x0 - x, x - L.x1, L.z0 - z, z - L.z1)
        return shade(c, 0.62 + 0.38 * smooth(0.0, 0.9, d))

    def nrm(x, z):
        e = 0.2
        return Vector((-(garden_y(x + e, z) - garden_y(x - e, z)) / (2 * e), (garden_y(x, z + e) - garden_y(x, z - e)) / (2 * e), 1)).normalized()

    for i in range(len(gx) - 1):
        for j in range(len(gz) - 1):
            x0, x1, z0, z1 = gx[i], gx[i + 1], gz[j], gz[j + 1]
            if x0 > L.x0 - 1e-6 and x1 < L.x1 + 1e-6 and z0 > L.z0 - 1e-6 and z1 < L.z1 + 1e-6:
                continue
            P = [(x0, z1), (x1, z1), (x1, z0), (x0, z0)]
            acc.face([(x, -z, garden_y(x, z)) for x, z in P], [col(x, z) for x, z in P], [(x / acc.rep, -z / acc.rep) for x, z in P], [nrm(x, z) for x, z in P])


def build_garden(L, M, rng):
    """Sitios de las plantas (los repite el motor) y piedras sueltas."""
    out = lambda x, z: max(L.x0 - x, x - L.x1, L.z0 - z, z - L.z1)  # metros fuera del muro
    flora = {'trees': [], 'shrubs': [], 'grass': [], 'flowers': []}
    g = lambda x, z, s, *more: [round(x, 2), round(garden_y(x, z) - 0.03, 3), round(z, 2), round(s, 2), *more]
    posts = [p for c in SPANS for p in c]
    tee = L.d['tee']
    # detrás de la salida va la cámara: solo plantas bajas
    behind = lambda x, z: z > L.z1 and abs(x - tee[0]) < 5.5 + (z - L.z1) * 0.35
    taken = []

    def scatter(tries, gap, ok, put):
        for _ in range(tries):
            x, z = L.x0 - 15 + rng.random() * (L.x1 - L.x0 + 30), L.z0 - 15 + rng.random() * (L.z1 - L.z0 + 28)
            r = gap(x, z)
            if not ok(x, z, out(x, z)) or any(math.hypot(x - a, z - b) < r + q for a, b, q in taken) or any(math.hypot(x - a, z - b) < min(r, 0.45) for a, b in posts):
                continue
            taken.append((x, z, r))
            put(x, z)

    # arboleda que cierra el horizonte: siluetas de pocos triángulos
    far = Acc(1.0)
    v, f = ico2()
    for i in range(84):
        t, r = TAU * i / 84 + 0.05 * rng.random(), 19 + 15 * rng.random()
        x, z = math.cos(t) * r, 0.5 + math.sin(t) * r
        y, k = garden_y(x, z), 1.5 + 1.0 * rng.random()
        hue = lin(rng.choice([0x3f9a7c, 0x48ab7e, 0x3a8f92, 0x57b67a]))
        far.mesh(*prism(5, 0.14 * k, 0.1 * k, 1.3 * k), lin(0x33282c), TRS((x, -z, y - 0.2)))
        for dx, dy, dz, q in ((0, 0, 1.9, 0.85), (0.6, 0.2, 1.45, 0.6), (-0.55, 0.3, 1.5, 0.62), (0.05, -0.55, 1.4, 0.6)):
            c, q = Vector((x + dx * k, -z + dy * k, y + dz * k)), q * k * (0.9 + 0.2 * rng.random())
            for face in f:
                P = [v[n] for n in face]
                far.face([c + n * q for n in P], [shade(hue, 0.62 + 0.42 * max(-0.3, n.z)) for n in P], None, P)
    far.build('nocast_vis_arboleda', M['liso'])
    # árboles: los de cerca, con hueco para ver la pista; la segunda fila cierra el fondo
    scatter(260, lambda x, z: 1.6, lambda x, z, d: 3.1 < d < 13 and not behind(x, z),
            lambda x, z: flora['trees'].append(g(x, z, (1.05 if out(x, z) < 6 else 1.5) * (0.85 + 0.4 * rng.random()), 1 if rng.random() < 0.08 else 0)))
    scatter(1500, lambda x, z: 0.55, lambda x, z, d: 1.35 < d < 9 and not (behind(x, z) and d < 5),
            lambda x, z: flora['shrubs'].append(g(x, z, 0.75 + 0.6 * rng.random())))
    stones = Acc(1.0)

    def rock(x, z):
        for _ in range(rng.choice([1, 2, 3])):
            blob(stones, rng, x + (rng.random() - 0.5) * 0.5, -z + (rng.random() - 0.5) * 0.5, garden_y(x, z) - 0.04, 0.10 + 0.16 * rng.random(), jit(rng, lin(rng.choice(STONE)), 0.12), 0.8, 8)

    scatter(70, lambda x, z: 0.35, lambda x, z, d: 0.8 < d < 7, rock)
    stones.build('vis_piedras_jardin', M['piedra'])
    # hierba y flores, en manchas
    for _ in range(5200):
        x, z = L.x0 - 9 + rng.random() * (L.x1 - L.x0 + 18), L.z0 - 9 + rng.random() * (L.z1 - L.z0 + 16)
        d = out(x, z)
        if not 0.3 < d < 9 or rng.random() > 1.1 - d / 10:
            continue
        m = noise.noise(Vector((x * 0.42, z * 0.42, 5)))
        if m > 0.16 and rng.random() < 0.34:
            flora['flowers'].append(g(x, z, 0.75 + 0.5 * rng.random()))
        elif rng.random() < 0.55 + 0.5 * m:
            flora['grass'].append(g(x, z, 0.5 + 0.5 * rng.random()))
    return flora


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'estanque-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'estanque.blend'))
    ap.add_argument('--tmp', required=True)
    a = ap.parse_args(argv)
    with open(a.layout, encoding='utf-8') as fh:
        L = Layout(json.load(fh))
    root = kit.reset('estanque', a.tmp)
    noise.seed_set(11)
    M = make_materials()
    turf, plants = Acc(1.75), Loose()
    build_turf(L, turf)
    turf.build('nocast_floor_cesped', M['cesped'])
    ground = Acc(2.4)
    build_ground(L, ground)
    ground.build('nocast_vis_terreno', M['jardin'])
    build_walls(L, M, plants, random.Random(4))
    plants.build('nocast_lod1_hierba_muro', M['leaf'])
    build_pool(L, M, random.Random(8))
    build_lights(M, random.Random(15))
    flora = build_garden(L, M, random.Random(16))
    prototypes(M, random.Random(5))
    root['flora'] = json.dumps(flora, separators=(',', ':'))
    assert abs(L.ground(*L.cup) - L.d['cupY']) < 1e-9, 'la altura del green no es la de groundHeight (render/terrain.js)'
    meshes = [o for o in kit.COLL.objects if o.type == 'MESH']
    count = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    for o in sorted(meshes, key=count, reverse=True):
        print('  ', o.name, count(o))
    print('triangulos', sum(map(count, meshes)), 'nodos', len(meshes), {k: len(v) for k, v in flora.items()})
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL',
        export_all_vertex_colors=False, export_lights=False, export_cameras=False, export_draco_mesh_compression_enable=False,
        export_extras=True, export_image_format='WEBP', export_image_quality=84, export_tangents=False, export_animations=False,
    )
    kit.pack_glb(a.glb)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
    print('glb', a.glb, os.path.getsize(a.glb))


if __name__ == '__main__':
    main()
