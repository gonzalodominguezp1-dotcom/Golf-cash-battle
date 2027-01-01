# Modelo visual del Circuito de Montmeló (modo carrera), hecho con bpy: la recta con su gran tribuna y los boxes, las gradas
# de la curva 1, las lomas con público, el pinar, el estadio que envuelve la curva 12 y la chicane, entre pinos, campos ocres
# y naves industriales.
#
# Uso (Blender 5.2; ver README.md):
#   blender --background --factory-startup --python build_montmelo.py -- --deps <shapely y pillow> --tmp <carpeta>
#
# La pista (layout.json, de trace.py) se dibuja con ../karting/build_karting.py (K). Comparte con Nürburgring
# (../nurburgring/build_nurburgring.py, N) el marco local (Sitio), la comprobación de huellas (Plano), piezas sueltas y la
# exportación, y con el Burgueño (../karting/build_burgueno.py, G) los pinos, los tubos y la teja. Ejes: punto del juego
# (x, z) = Blender (x, -z); altura = Z. Mallas: una por material y sector; `lod1_` = solo calidad Media y Alta.
# Para si algo pisa la pista, si algo alto queda a menos de 2,5 m de su borde o si dos huellas se montan.
import argparse
import json
import math
import os
import random
import sys

sys.dont_write_bytecode = True  # sin __pycache__ en las carpetas de los otros circuitos
sys.stdout.reconfigure(encoding='utf-8')
ARGS = argparse.ArgumentParser()
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
ARGS.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'montmelo-blender.glb'))
ARGS.add_argument('--blend', default=os.path.join(HERE, 'montmelo.blend'))
ARGS.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
ARGS.add_argument('--deps', default='', help='carpeta con shapely y pillow (pip install --target)')
ARGS.add_argument('--zonas', default='', help='fichero donde guardar el bloque MONTMELO_ZONES')
ARGS = ARGS.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None)
if ARGS.deps:
    sys.path.insert(0, ARGS.deps)

import bpy  # noqa: E402,F401  antes que mathutils
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402,F401
from PIL import Image  # noqa: E402
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box as caja2d  # noqa: E402
from shapely.ops import unary_union  # noqa: E402
from shapely.prepared import prep  # noqa: E402

sys.path.insert(0, os.path.join(HERE, '..', 'karting'))
sys.path.insert(0, os.path.join(HERE, '..', 'nurburgring'))
sys.path.insert(0, HERE)
import atlas  # noqa: E402
import build_karting as K  # noqa: E402
import build_nurburgring as N  # noqa: E402
from build_karting import B, jit, lin, lit, oface, shade  # noqa: E402
from build_nurburgring import ALTO_LIBRE, MITAD, UP, capa, huella, malla, marco  # noqa: E402

GENTE_PLANA = N.Sitio.gente  # recortes del atlas: 4 triángulos por grupo (el Burgueño los cambia por muñecos)
import build_burgueno as G  # noqa: E402
import atlas_montmelo  # noqa: E402

PI = math.pi
R = random.Random(16)
H_VIA, H_HIERBA = 0.01, 0.012

# paleta: grada roja y blanca, ocre, hormigón claro
ROJO, BLANCO, OCRE, AMARILLO, AZUL, VERDE = 0xc8201a, 0xf4f4f0, 0xe0a03a, 0xf2c94c, 0x1f6fd6, 0x2f8f4e
HORMIGON, OSCURO, ACERO, TEJA = 0xcfcac0, 0x23262b, 0x9aa1a9, 0xb5583a
COCHES = [0xc8201a, 0x1f6fd6, 0xf4f4f0, 0xf4f4f0, 0x3a4048, 0x9aa3ae, 0x9aa3ae, 0x2f8f4e, 0xe0a03a]

# pianos rojo y blanco; las barreras, en azul y blanco para que no se confundan con ellos
K.KERB_BLUE = 0xd0241c
K.BARRIER_RED = 0x1b4fa8

# sectores: meta y tribuna principal, paddock, recta oeste, curvas 2-5, subida 7-9, estadio, 14-16, polígono del norte
N.SECTORES = [(24, 26), (16, 4), (-24, 26), (-44, -3), (-12, -14), (44, -14), (64, 10), (-30, -55)]
N.GRUPO = [0, 1, 0, 2, 1, 1, 0, 2]
N.C_GRUPO = [(16, 26), (22, -10), (-44, -14)]


class Sitio(G.Sitio):
    """El marco local de los otros circuitos, con el público en recortes."""

    def gente(self, x, y, n=5, ang=0.0, h=0.0, g=None):
        GENTE_PLANA(self, x, y, n, ang, h, g)


N.Sitio = Sitio
ESTRUCTURAS = {}  # zona -> polígonos, para las zonas del motor


def mundo(x, z):
    """Sitio sin giro en el origen, con el sector de (x, z): sus coordenadas locales son (x, -z, altura)."""
    s = Sitio(0, 0)
    s.k = N.sector(x, z)
    return s


def suave(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


# ---------- lomas bajas con público ----------
MONTES = []  # (x, z, rx, rz, giro, alto)


def alto_monte(x, z):
    h = 0.0
    for cx, cz, rx, rz, g, a in MONTES:
        dx, dz = x - cx, z - cz
        u, v = (dx * math.cos(g) + dz * math.sin(g)) / rx, (-dx * math.sin(g) + dz * math.cos(g)) / rz
        h = max(h, a * (1 - suave(math.hypot(u, v))))
    return h


def monte(P, nombre, x, z, rx, rz, g, alto):
    """Loma elíptica de hierba con anillos."""
    MONTES.append((x, z, rx, rz, g, alto))
    a = malla('nocast_lomas', 'prado')
    n, an = 20, [0.0, 0.3, 0.55, 0.78, 1.0]

    def pt(k, q):
        t = 2 * PI * k / n
        u, v = rx * q * math.cos(t), rz * q * math.sin(t)
        return x + u * math.cos(g) - v * math.sin(g), z + u * math.sin(g) + v * math.cos(g)
    P.reserva(nombre, Polygon([pt(k, 1) for k in range(n)]), zona=nombre)
    for i in range(len(an) - 1):
        for k in range(n):
            q = [pt(k, an[i]), pt(k + 1, an[i]), pt(k + 1, an[i + 1]), pt(k, an[i + 1])]
            if i == 0:
                q = q[1:]
            v = [B(p, alto_monte(*p) - (0.03 if alto_monte(*p) < 1e-6 else 0)) for p in q]
            c = [shade(lin(0xe6f0c4), 0.9 + 0.12 * min(1, p.z)) for p in v]
            oface(a, v, c, UP, [(p.x / 8, p.y / 8) for p in v])
            if (v[1] - v[0]).cross(v[-1] - v[0]).z < 0:  # oface ha dado la vuelta a la cara: también sus colores
                a.c[-1] = c[::-1]


def sentados(L, P, x, z, rx, rz, g, n):
    """Aficionados sentados en la ladera que mira a la pista, con toallas, neveras y sombrillas."""
    puestos = []
    for _ in range(n * 12):
        if len(puestos) >= n:
            break
        t, q = R.random() * 2 * PI, math.sqrt(R.random()) * 0.86
        u, v = rx * q * math.cos(t), rz * q * math.sin(t)
        a, b = x + u * math.cos(g) - v * math.sin(g), z + u * math.sin(g) + v * math.cos(g)
        if any(math.hypot(a - c, b - d) < 1.35 for c, d in puestos):
            continue
        puestos.append((a, b))
        i = int(np.argmin(np.hypot(L.center[:, 0] - a, L.center[:, 1] - b)))
        d = L.center[i] - np.array([a, b])
        s = Sitio(a, b, math.atan2(-d[0], -d[1]), alto_monte(a, b))  # +y local hacia la pista
        m, k = R.choice([3, 4, 5]), R.random()
        w = 1024 / 36 * m / 100
        t = R.randrange(36 - m) / 36
        s.cartel(f'grada{R.randrange(3)}', (0, 0, 0.3), (0, 1, 0), w, 0.72, (t, t + m / 36), doble=True)
        s.cara([(-w / 2, -0.3, 0.05), (w / 2, -0.3, 0.05), (w / 2, 0.35, 0.05), (-w / 2, 0.35, 0.05)], R.choice(G.FIESTA), UP, 1)
        if k < 0.3:
            G.sombrilla(s, w / 2 + 0.25, -0.1, R.choice(G.FIESTA), 1.25, 0.7, 1, False)
        elif k < 0.45:
            s.cartel(f'pancarta{R.randrange(4)}', (0, -0.35, 1.25), (0, 1, 0), 2.2, 0.42, doble=True)
            for e in (-1.05, 1.05):
                s.viga((e, -0.36, 0), (e, -0.36, 1.45), 0.025, 0x7a5230, 1)
        elif k < 0.6:
            s.caja(w / 2 + 0.1, w / 2 + 0.4, 0, 0.22, 0, 0.24, R.choice([AZUL, ROJO]), 1, tapa=BLANCO)


# ---------- tribunas ----------
DE_ESPALDAS = ('T1', 'L', 'H', 'I', 'N', 'C')  # se ven desde atrás: el público, por las dos caras


def frente(L, i0, i1, sep, paso=8, lado=1):
    """Línea delantera de una grada paralela a la pista entre las muestras i0 e i1, a sep m del eje. (puntos, normales hacia atrás)"""
    pts, nr = [], []
    for i in range(i0, i1 + 1, paso):
        v = -L.normal[i % L.n] * lado
        pts.append(L.center[i % L.n] + v * sep), nr.append(v)
    return pts, nr


def recto(s, largo, paso=3.6):
    """Lo mismo para una grada recta centrada en un sitio (su +y local mira a la pista)."""
    n = max(1, round(largo / paso))
    y = s.R @ Vector((0, -1, 0))
    q = [s.M @ Vector((-largo / 2 + k * largo / n, 0, 0)) for k in range(n + 1)]
    return [np.array((p.x, -p.y)) for p in q], [np.array((y.x, -y.y))] * (n + 1)


def tribuna(P, nombre, linea, filas, letra='', colores=(ROJO, BLANCO), techo=False, anima=None, rotulo=None, dibujo=0):
    """Grada sobre una línea cualquiera (recta o en arco): murete con publicidad, escalones con asientos de colores, público en
    cada fila, escaleras, trasera de andamio, letra y, si toca, una cubierta blanca alargada."""
    pts, nr = linea
    pf, ph, z0, n = 0.72, 0.42, 0.6, len(pts) - 1
    fondo = 0.35 + filas * pf
    s = mundo(*pts[n // 2])
    rot = s.rotulos()
    p = lambda j, d, h: Vector((pts[j][0] + nr[j][0] * d, -(pts[j][1] + nr[j][1] * d), h))
    hacia = lambda j: Vector((-(nr[j][0] + nr[min(n, j + 1)][0]), nr[j][1] + nr[min(n, j + 1)][1], 0)).normalized()
    pol = lambda a, b: Polygon([tuple(pts[j] - nr[j] * 0.1) for j in range(a, b + 1)] + [tuple(pts[j] + nr[j] * (fondo + 0.5)) for j in range(b, a - 1, -1)])
    P.reserva(nombre, pol(0, n))
    for a in range(0, n, 4):
        P.zonas[f'{nombre} {a // 4 + 1}'] = [pol(a, min(n, a + 4))]
    zt = z0 + filas * ph

    def lona(reg, a, b, c, d, want, trozo=(0.0, 1.0), m=None, tono=1.0):
        u0, v0, u1, v1 = atlas.uv(reg)
        u0, u1 = u0 + (u1 - u0) * trozo[0], u0 + (u1 - u0) * trozo[1]
        uv = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        q = [a, b, c, d]
        # a-b de izquierda a derecha según se mira; si la línea va al revés se cambian los extremos, no la cara (texto legible)
        if (b - a).cross(d - a).dot(want) < 0:
            q = [b, a, d, c]
        (rot if m is None else m).face(q, (tono, tono, tono, 1), uv)

    for j in range(n):
        f = hacia(j)
        lg = (p(j, 0, 0) - p(j + 1, 0, 0)).length
        # murete con publicidad
        s.cara([p(j, 0, 0), p(j + 1, 0, 0), p(j + 1, 0, 0.95), p(j, 0, 0.95)], HORMIGON, f)
        s.cara([p(j, 0.14, z0), p(j + 1, 0.14, z0), p(j + 1, 0.14, 0.95), p(j, 0.14, 0.95)], 0xb0aa9e, -f)
        s.cara([p(j, 0, 0.95), p(j + 1, 0, 0.95), p(j + 1, 0.14, 0.95), p(j, 0.14, 0.95)], BLANCO, UP)
        m0, m1 = p(j, -0.02, 0.18).lerp(p(j + 1, -0.02, 0.18), 0.04), p(j, -0.02, 0.18).lerp(p(j + 1, -0.02, 0.18), 0.96)
        if lg > 1.3 and (lg > 2.5 or j % 2 == 0):
            hh = min(0.68, lg * 0.24)
            lona(f'marca{(j * 3 + filas) % 8}', m0, m1, m1 + UP * hh, m0 + UP * hh, f)
        s.cara([p(j, 0.14, z0), p(j + 1, 0.14, z0), p(j + 1, 0.35, z0), p(j, 0.35, z0)], 0xa49e92, UP)
        for k in range(filas):
            d0, d1, z = 0.35 + k * pf, 0.35 + (k + 1) * pf, z0 + k * ph
            s.cara([p(j, d0, z), p(j + 1, d0, z), p(j + 1, d1, z), p(j, d1, z)], [0xbdb7aa, 0xaea89b][k % 2], UP)
            # mosaico de asientos: bloques de dos filas, a saltos
            b = (j + (k // 2) * (1 if dibujo else 2) + (k // 3 if dibujo else 0)) % 3 == 0 if len(colores) == 2 else (j + k // 2) % 3
            s.cara([p(j, d1, z), p(j + 1, d1, z), p(j + 1, d1, z + ph), p(j, d1, z + ph)], colores[int(b) % len(colores)], f)
            # público
            x = 0.06
            while x < 0.9:
                w = min(1.0 if lg < 3 else R.choice([0.5, 1.0, 1.0]), 0.96 - x)
                if R.random() < 0.9:
                    t = R.random() * (1 - w * lg / 10.24)
                    A, C = p(j, d0 + 0.42, z), p(j + 1, d0 + 0.42, z)
                    q0, q1 = A.lerp(C, x), A.lerp(C, x + w)
                    m = anima[(j + k) % 2] if anima and R.random() < 0.55 else None
                    g = f'grada{R.randrange(3)}'
                    for v in (f, -f) if letra in DE_ESPALDAS else (f,):
                        lona(g, q0, q1, q1 + UP * 0.8, q0 + UP * 0.8, v, (t, t + w * lg / 10.24), m)
                x += w
        # trasera: andamio abajo y pancarta arriba
        y = fondo
        s.cara([p(j, y, zt), p(j + 1, y, zt), p(j + 1, y, zt + 0.75), p(j, y, zt + 0.75)], 0xd8d4ca, f)
        s.cara([p(j, y + 0.1, zt - 0.2), p(j + 1, y + 0.1, zt - 0.2), p(j + 1, y + 0.1, zt + 0.75), p(j, y + 0.1, zt + 0.75)], colores[j % 2], -f)
        s.cara([p(j, y, zt + 0.75), p(j + 1, y, zt + 0.75), p(j + 1, y + 0.1, zt + 0.75), p(j, y + 0.1, zt + 0.75)], BLANCO, UP)
        lona('andamio', p(j, y + 0.08, 0), p(j + 1, y + 0.08, 0), p(j + 1, y + 0.08, zt - 0.2), p(j, y + 0.08, zt - 0.2), -f, (0, min(1, lg / 4)))
    for j, g in ((0, 1), (n, -1)):  # costados
        v = (p(j, 0, 0) - p(j + g, 0, 0)).normalized()
        s.cara([p(j, 0, 0), p(j, fondo + 0.1, 0), p(j, fondo + 0.1, zt + 0.75), p(j, fondo, zt + 0.75), p(j, 0.35, z0 + 0.35), p(j, 0, 0.95)], HORMIGON, v)
        s.cara([p(j, 0.35, z0), p(j, fondo, zt), p(j, fondo, zt + 0.75), p(j, 0.35, z0 + 0.35)], 0xa49e92, -v)
        if letra:
            c = p(j, fondo - 0.02, zt + 1.45).lerp(p(j + g, fondo - 0.02, zt + 1.45), 0.35)
            t = p(j, 0, 0) - p(j + 1 if j < n else j - 1, 0, 0)
            t = t.normalized() * 0.62
            for w in (hacia(min(j, n - 1)), -hacia(min(j, n - 1))):
                lona(f'trib_{letra}', c - t - UP * 0.62 + w * 0.03, c + t - UP * 0.62 + w * 0.03, c + t + UP * 0.62 + w * 0.03, c - t + UP * 0.62 + w * 0.03, w)
            s.viga(p(j, fondo + 0.05, 0).lerp(p(j + g, fondo + 0.05, 0), 0.35), c - UP * 0.5, 0.05, ACERO, n=4)
    for j in range(1, n, max(1, round(n / max(1, n // 2)))):  # escaleras
        u = (p(j + 1, 0, 0) - p(j, 0, 0)).normalized() * 0.2
        for k in range(filas):
            d0, z = 0.35 + k * pf, z0 + k * ph + 0.012
            s.cara([p(j, d0, z) - u, p(j, d0, z) + u, p(j, d0 + 0.36, z) + u, p(j, d0 + 0.36, z) - u], AMARILLO, UP, 1)
    if techo:  # cubierta blanca alargada: voladizo curvo sobre costillas
        zr = zt + 1.9
        perfil = [(0.15, zr), (fondo * 0.3, zr + 0.62), (fondo * 0.68, zr + 0.86), (fondo + 0.55, zr + 0.5)]
        ex = [(p(0, 0, 0) - p(1, 0, 0)).normalized() * 0.7, (p(n, 0, 0) - p(n - 1, 0, 0)).normalized() * 0.7]
        e = lambda j: ex[0] if j == 0 else ex[1] if j == n else Vector((0, 0, 0))
        for j in range(n):
            f = hacia(j)
            for (d0, h0), (d1, h1) in zip(perfil, perfil[1:]):
                q = [p(j, d0, h0) + e(j), p(j + 1, d0, h0) + e(j + 1), p(j + 1, d1, h1) + e(j + 1), p(j, d1, h1) + e(j)]
                s.cara(q, [0xf6f6f2, 0xe9e9e4][j % 2], f * (h1 - h0) + UP * (d1 - d0))
                s.cara([v - UP * 0.14 for v in q], 0xb9bcc0, -UP, sombra=False)
            q = [p(j, 0.15, zr - 0.42) + e(j), p(j + 1, 0.15, zr - 0.42) + e(j + 1), p(j + 1, 0.15, zr) + e(j + 1), p(j, 0.15, zr) + e(j)]
            s.cara(q, BLANCO, f), s.cara([v - f * 0.01 for v in q], 0x8a8e94, -f)
            q = [p(j, fondo + 0.55, zr + 0.2) + e(j), p(j + 1, fondo + 0.55, zr + 0.2) + e(j + 1), p(j + 1, fondo + 0.55, zr + 0.5) + e(j + 1), p(j, fondo + 0.55, zr + 0.5) + e(j)]
            s.cara(q, BLANCO, -f)
        for j, g in ((0, 1), (n, -1)):
            v = -ex[0] if j else ex[0]
            lado = [p(j, d, h) + e(j) for d, h in perfil]
            s.cara([p(j, 0.15, zr - 0.42) + e(j)] + lado + [p(j, fondo + 0.55, zr + 0.2) + e(j)], ROJO, e(j))
        for j in range(n + 1):  # costillas
            s.viga(p(j, fondo + 0.3, 0), p(j, fondo + 0.3, zr + 0.45), 0.1, BLANCO, n=4)
            s.viga(p(j, fondo + 0.3, zt + 0.5), p(j, fondo * 0.45, zr + 0.6), 0.06, BLANCO)
            s.viga(p(j, fondo + 0.3, zr + 1.5), p(j, fondo + 0.3, zr + 0.45), 0.06, ROJO, n=4)
            s.viga(p(j, fondo + 0.3, zr + 1.45), p(j, fondo * 0.3, zr + 0.64), 0.025, 0xdfe3e6, 1)
            if j % 2 == 0:
                v = (p(min(n, j + 1), 0, 0) - p(max(0, j - 1), 0, 0)).normalized()
                h = p(j, fondo + 0.3, zr + 1.95)
                for w in (1, -1):
                    lona(f'bandera{j // 2 % 4}', h - UP * 0.3, h + v * 0.95 - UP * 0.3, h + v * 0.95 + UP * 0.3, h + UP * 0.3, hacia(min(j, n - 1)) * w)
                s.viga(h - UP * 0.5, h + UP * 0.34, 0.025, 0xdfe3e6)
        for reg, j0, j1, h in rotulo or ():
            a, b = p(0, 0.1, 0).lerp(p(n, 0.1, 0), j0), p(0, 0.1, 0).lerp(p(n, 0.1, 0), j1)
            lona(reg, a + UP * (zr - 0.62), b + UP * (zr - 0.62), b + UP * (zr - 0.62 + h), a + UP * (zr - 0.62 + h), hacia(0))
            lona(reg, a + UP * (zr - 0.62) - hacia(0) * 0.03, b + UP * (zr - 0.62) - hacia(0) * 0.03, b + UP * (zr - 0.62 + h) - hacia(0) * 0.03, a + UP * (zr - 0.62 + h) - hacia(0) * 0.03, -hacia(0))
    elif rotulo:  # lona larga en lo alto de la grada
        for reg, j0, j1, h in rotulo:
            for w in (1, -1):
                q = [p(j, fondo + 0.05, 0) for j in range(j0, j1 + 1)]
                tot = sum((b - a).length for a, b in zip(q, q[1:]))
                x = 0.0
                al_reves = (q[1] - q[0]).cross(UP).dot(hacia(j0) * w) < 0
                for j, (a, b) in enumerate(zip(q, q[1:])):
                    u0, u1 = x / tot, (x + (b - a).length) / tot
                    x += (b - a).length
                    f = hacia(j0 + j) * w
                    o = f * 0.04 + UP * (zt + 0.8)
                    lona(reg, a + o, b + o, b + o + UP * h, a + o + UP * h, f, (1 - u1, 1 - u0) if al_reves else (u0, u1))
                for j in range(len(q)):
                    s.viga(q[j] + UP * (zt + 0.7), q[j] + UP * (zt + 0.8 + h), 0.04, ACERO)
    else:
        for j in range(0, n + 1, 2):  # banderolas
            h = p(j, fondo + 0.05, zt + 2.0)
            v = (p(min(n, j + 1), 0, 0) - p(max(0, j - 1), 0, 0)).normalized()
            s.viga(p(j, fondo + 0.05, zt + 0.7), h + UP * 0.3, 0.025, 0xdfe3e6)
            for w in (1, -1):
                lona(f'bandera{j // 2 % 2}', h - UP * 0.25, h + v * 0.8 - UP * 0.25, h + v * 0.8 + UP * 0.28, h + UP * 0.28, hacia(min(j, n - 1)) * w)
    return fondo


# ---------- piezas sueltas ----------
def pantalla(s, k, w=5.0, alto=2.2):
    """Pantalla gigante sobre dos pilares blancos, con el nombre del circuito."""
    h = w * 9 / 16
    s.caja(-w / 2 - 0.15, w / 2 + 0.15, -0.35, 0, alto - 0.15, alto + h + 0.15, OSCURO, base=True)
    s.cartel(f'pantalla{k}', (0, 0.02, alto + h / 2), (0, 1, 0), w, h)
    s.cartel('montmelo', (0, 0.02, alto + h + 0.46), (0, 1, 0), w, w * 0.1125, doble=True)
    s.cartel(f'pantalla{1 - k}', (0, -0.37, alto + h / 2), (0, -1, 0), w, h)
    for x in (-w / 2 + 0.35, w / 2 - 0.35):
        s.caja(x - 0.14, x + 0.14, -0.32, -0.04, 0, alto - 0.15, BLANCO)
        s.viga((x, -1.1, 0), (x, -0.3, alto), 0.06, ACERO)


def comisario(s, n):
    """Puesto de comisarios: plataforma blanca con techo naranja, bandera y luz."""
    s.caja(-0.75, 0.75, -0.6, 0.6, 0, 0.95, HORMIGON, tapa=0xb0aa9e)
    s.caja(-0.75, 0.75, 0.5, 0.58, 0.95, 1.4, 0xe0702a)
    for x in (-0.68, 0.68):
        for y in (-0.5, 0.5):
            s.viga((x, y, 0.95), (x, y, 2.2), 0.035, BLANCO)
    s.cara([(-0.9, -0.75, 2.3), (0.9, -0.75, 2.3), (0.9, 0.75, 2.15), (-0.9, 0.75, 2.15)], 0xe0702a, (0, 0.1, 1))
    s.cara([(-0.9, -0.75, 2.28), (0.9, -0.75, 2.28), (0.9, 0.75, 2.13), (-0.9, 0.75, 2.13)], 0x8a8478, (0, -0.1, -1))
    s.gente(0, 0.1, 2, h=0.95)
    s.cartel(['bandera3', 'luz2', 'cuadros', 'luz4'][n % 4], (1.1, 0.5, 1.9), (0, 1, 0), 0.6, 0.42, doble=True)
    s.viga((0.8, 0.5, 0.9), (0.8, 0.5, 2.15), 0.02, BLANCO, 1)


def pino(s, h, lod=0, lejos=False):
    """Pino piñonero (copa de sombrilla) o carrasco (copa redondeada)."""
    if lejos:
        c = jit(R, lin(R.choice([0x49682f, 0x56753a, 0x3f5c2c])), 0.14)
        s.viga((0, 0, 0), (0, 0, 0.5 * h), 0.035 * h, 0x7a5a3c, lod)
        s.tubo(0, 0, [(0.38 * h, 0.12 * h, shade(c, 0.5)), (0.58 * h, 0.33 * h, shade(c, 0.85)), (0.82 * h, 0.24 * h, c), (0.96 * h, 0, shade(c, 1.2))], 5, lod, False, R.random() * 6)
    elif R.random() < 0.6:
        G.pino(s, h, lod)
    else:
        c = jit(R, lin(R.choice([0x5b7a38, 0x4f7034, 0x68843f])), 0.12)
        s.viga((0, 0, 0), (0, 0, 0.4 * h), 0.03 * h, 0x7a5a3c, lod)
        s.tubo(0, 0, [(0.24 * h, 0.1 * h, shade(c, 0.5)), (0.42 * h, 0.27 * h, shade(c, 0.82)), (0.68 * h, 0.24 * h, c), (0.95 * h, 0, shade(c, 1.2))], 6, lod, False, R.random() * 6)


def pinar(P, puntos, n, hmin, hmax, dp=ALTO_LIBRE, sep=1.5, lod=0.72):
    """Pinos sueltos dentro de un polígono, sin pisar nada."""
    pol = Polygon(puntos)
    x0, z0, x1, z1 = pol.bounds
    k = 0
    for _ in range(n * 30):
        if k >= n:
            break
        x, z = R.uniform(x0, x1), R.uniform(z0, z1)
        h = R.uniform(hmin, hmax)
        g = Point(x, z).buffer(h * 0.44, quad_segs=3)  # la copa entera, que no cuelgue sobre una grada
        if not pol.contains(Point(x, z)) or g.distance(P.pista) < dp or not P.cabe(Point(x, z).buffer(0.4), dp, 0.0) or any(q.intersects(g) for m, q in P.cosas if m not in ('pino', 'valla de público', 'coche')) or any(math.hypot(x - a, z - b) < sep for a, b in PINOS):
            continue
        PINOS.append((x, z))
        P.cosas.append(('pino', Point(x, z).buffer(0.5, quad_segs=2)))
        pino(Sitio(x, z, R.random() * 6), h, 1 if R.random() < lod else 0)
        k += 1
    return k


PINOS = []


# ---------- A. la recta ----------
def recta(L, P):
    """Gran tribuna cubierta frente a la meta, cinco gradas hasta la curva 1, zona de puestos y aparcamiento."""
    crowd = [malla('nocast_anim_crowd_a', 'atlas', (22, 26)), malla('nocast_anim_crowd_b', 'atlas', (18, 27))]
    z = 17.06 + 4.9
    tribuna(P, 'tribuna principal', recto(Sitio(23.5, z, 0), 35.0, 3.5), 9, techo=True, anima=crowd,
            rotulo=[('montmelo', 0.3, 0.7, 1.3), ('marca0', 0.05, 0.22, 1.0), ('marca6', 0.78, 0.95, 1.0)])
    for x, w, fl, t, c, dib in ((-1.5, 9.6, 6, 'V', (ROJO, BLANCO), 0), (-12.0, 9.0, 6, 'J', (ROJO, BLANCO), 1), (-21.2, 7.2, 5, 'K', (OCRE, BLANCO), 0),
                                (-29.2, 7.2, 5, 'E', (ROJO, BLANCO), 1), (-36.1, 5.6, 5, 'F', (OCRE, BLANCO), 0)):
        tribuna(P, f'tribuna {t}', recto(Sitio(x, z, 0), w, 2.4), fl, t, c, dibujo=dib)
    for k in range(8):  # mástiles con banderas de cuadros y banderolas, tras la línea de meta
        q = marco(L, L.n - 26 + k * 9, 1, 4.45)
        q.viga((0, 0, 0), (0, 0, 2.5), 0.028, 0xdfe3e6)
        q.cartel(['cuadros', 'bandera0', 'bandera1'][k % 3], (0.45, 0, 2.2), (0, 1, 0), 0.85, 0.52, doble=True)
    # puestos detrás de la tribuna principal
    for k in range(8):
        s = Sitio(8.5 + k * 4.2, 33.6, 0 if k % 2 else 0.06)
        P.reserva(f'puesto {k}', huella(s, -1.35, 1.35, -0.9, 1.2), zona='puestos')
        N.puesto(s, k)
        s.gente(R.uniform(-0.5, 0.5), 1.45, R.choice([3, 4, 5]))
    for k in range(6):
        s = Sitio(10.5 + k * 5, 37.2 + (k % 2) * 0.8)
        P.reserva(f'mesa {k}', Point(s.x, s.z).buffer(1.0), zona='puestos')
        G.sombrilla(s, 0, 0, [ROJO, OCRE, AZUL][k % 3], 1.5, 0.95)
        s.gente(0, 0.8, 3)
    # aparcamiento y lanzadera
    lot = caja2d(3, 40.2, 41, 50.6)
    P.reserva('aparcamiento', lot, zona='aparcamiento')
    capa('nocast_floor_asfalto', 'asfalto', [lot], H_VIA, 0xe0e0e0, 4.0)
    for f, zc in enumerate((41.8, 44.2, 47.0, 49.2)):
        for k in range(28):
            x = 4.2 + k * 1.3
            capa('nocast_floor_kerbs_via', 'mate', [caja2d(x - 0.68, zc - 1.0, x - 0.62, zc + 1.0)], H_VIA + 0.02, 0xf0f0ea)
            if R.random() < 0.8:
                N.coche(Sitio(x, zc + R.uniform(-0.1, 0.1), PI / 2 * R.choice([1, -1]) + R.uniform(-0.04, 0.04), H_VIA), R.choice(COCHES), 1 if (f + k) % 3 else 0)
    # pantalla al final de los boxes, mirando a quien llega por la recta
    s = Sitio(-6.0, 9.6, math.radians(-64))
    P.reserva('pantalla recta', huella(s, -2.7, 2.7, -1.2, 0.1), zona='pantalla recta')
    pantalla(s, 0)


def portico(L):
    """Lo que lleva el pórtico de meta por encima de la viga del karting: el nombre del circuito y dos torres rojas."""
    c, t, nv = L.center[0], L.tangent(0), L.normal[0]
    s = Sitio(c[0], c[1], math.atan2(t[0], t[1]))  # +y local = hacia los que llegan
    s.k = 0
    for g in (-1, 1):
        s.caja(2.3 * g - 0.16, 2.3 * g + 0.16, -0.16, 0.16, 0, 4.5, ROJO, tapa=BLANCO)
    s.caja(-2.3, 2.3, -0.1, 0.06, 3.82, 4.42, OSCURO, base=True)
    s.cartel('montmelo', (0, 0.08, 4.12), (0, 1, 0), 4.5, 0.55), s.cartel('montmelo', (0, -0.12, 4.12), (0, -1, 0), 4.5, 0.55)


def boxes(L, P):
    """Edificio de boxes largo y blanco, con cristalera, terraza y torre de control; paddock detrás."""
    nb, w, d, h = 12, 2.65, 4.0, 2.35
    s = Sitio(15.6, 12.45, PI)  # +y local mira a la recta (z mayor)
    a, b = -nb * w / 2, nb * w / 2
    P.reserva('boxes', huella(s, a - 0.1, b + 0.1, -d, 0.0), zona='boxes')
    s.caja(a, b, -d, 0, 0, h, 0xf2f1ec, lados='sew')
    for k in range(nb):
        x = a + (k + 0.5) * w
        s.cartel(f'garaje{k % 3}', (x, 0.0, h / 2), (0, 1, 0), w, h)
        s.caja(x - w / 2 - 0.06, x - w / 2 + 0.06, 0, 0.16, 0, h, BLANCO)
        s.cartel('ventanas', (x, -d - 0.02, 1.6), (0, -1, 0), w * 0.8, 0.55, (0.25, 0.75))
        s.caja(x - 0.45, x + 0.45, -d - 0.07, -d, 0, 1.15, [ROJO, 0x4a5058][k % 2])
    # marquesina volada, planta de cristal corrida y cubierta fina: todo en horizontal
    s.caja(a - 0.3, b + 0.3, -d - 0.2, 0.42, h, h + 0.18, BLANCO, tapa=0xc9c9c4, base=True)
    s.caja(a + 1.0, b - 7.0, -d + 0.2, -1.3, h + 0.18, h + 1.5, BLANCO, tapa=0xb0b4b8)
    lw = (b - 7.0 - a - 1.0) / 5
    for y, g in ((-1.28, 1), (-d + 0.18, -1)):
        for k in range(5):
            s.cartel('cristal', (a + 1.0 + (k + 0.5) * lw, y, h + 0.9), (0, g, 0), lw, 1.1)
    s.cara([(a + 0.5, 0.35, h + 1.95), (b - 6.4, 0.35, h + 1.95), (b - 6.4, -d - 0.1, h + 1.55), (a + 0.5, -d - 0.1, h + 1.55)], BLANCO, (0, -0.1, 1))
    s.cara([(a + 0.5, 0.35, h + 1.85), (b - 6.4, 0.35, h + 1.85), (b - 6.4, -d - 0.1, h + 1.45), (a + 0.5, -d - 0.1, h + 1.45)], 0xa8acb0, (0, 0.1, -1), sombra=False)
    s.cara([(a + 0.5, 0.35, h + 1.85), (b - 6.4, 0.35, h + 1.85), (b - 6.4, 0.35, h + 1.95), (a + 0.5, 0.35, h + 1.95)], ROJO, (0, 1, 0))
    s.cara([(a + 0.5, -d - 0.1, h + 1.45), (b - 6.4, -d - 0.1, h + 1.45), (b - 6.4, -d - 0.1, h + 1.55), (a + 0.5, -d - 0.1, h + 1.55)], ROJO, (0, -1, 0))
    for x, g in ((a + 0.5, -1), (b - 6.4, 1)):
        s.cara([(x, 0.35, h + 1.85), (x, 0.35, h + 1.95), (x, -d - 0.1, h + 1.55), (x, -d - 0.1, h + 1.45)], ROJO, (g, 0, 0))
    for k in range(8):
        x = a + 0.8 + k * (b - 6.4 - a - 1.1) / 7
        s.viga((x, 0.2, h + 0.18), (x, 0.2, h + 1.88), 0.04, 0xdfe3e6)
    s.cartel('montmelo', (-2.6, 0.3, h + 2.35), (0, 1, 0), 8.0, 0.9, doble=True)
    s.viga((a, 0.38, h + 0.62), (b, 0.38, h + 0.62), 0.025, BLANCO)
    for k in range(9):
        s.gente(a + 1.6 + k * 2.1, -0.35 - (k % 2) * 0.4, 4, h=h + 0.18)
    for k in range(3):  # terraza con sombrillas junto a la torre
        G.sombrilla(s.hijo(0, 0, 0, h + 0.18), b - 5.4 + k * 1.9, -2.5, [ROJO, OCRE, AZUL][k], 1.35, 0.8)
        s.gente(b - 5.2 + k * 1.8, -1.0, 3, h=h + 0.18)
    for k in range(14):  # podio y mecánicos en la puerta
        s.gente(a + 1.2 + k * 2.2, 0.24, 2) if k % 3 == 1 else None
    # torre de control: fuste blanco y cabina de cristal volada hacia la recta
    t = Sitio(33.6, 10.9, PI)
    P.reserva('torre de control', huella(t, -1.5, 1.5, -1.3, 1.5), zona='boxes')
    t.caja(-0.95, 0.95, -1.1, 0.8, 0, 5.4, 0xf2f1ec)
    t.caja(-0.3, 0.3, 0.8, 0.86, 0, 5.4, ROJO)
    for k in range(3):
        t.cartel('ventanas', (0, -1.12, 1.2 + k * 1.5), (0, -1, 0), 1.5, 0.5, (0.0, 0.25))
        for g in (-1, 1):
            t.cartel('ventanas', (0.96 * g, -0.15, 1.2 + k * 1.5), (g, 0, 0), 1.5, 0.5, (0.5, 0.75))
    t.caja(-1.5, 1.5, -1.3, 1.45, 5.4, 5.65, BLANCO, base=True)
    t.caja(-1.35, 1.35, -1.15, 1.3, 5.65, 6.75, 0x2f4456)
    for g, c, ww in (((0, 1, 0), (0, 1.32), 2.7), ((0, -1, 0), (0, -1.17), 2.7), ((1, 0, 0), (1.37, 0.075), 2.45), ((-1, 0, 0), (-1.37, 0.075), 2.45)):
        t.cartel('cristal', (c[0], c[1], 6.2), g, ww, 1.05)
    t.caja(-1.6, 1.6, -1.4, 1.55, 6.75, 6.95, ROJO, base=True)
    t.cartel('corto', (0, 0.9, 7.4), (0, 1, 0), 2.3, 0.86, doble=True)
    t.viga((0.9, -0.8, 6.9), (0.9, -0.8, 9.2), 0.04, BLANCO), t.cil(-0.8, -0.7, 6.95, 0.05, 0.05, 0.4, ACERO, 4), t.bola(-0.8, -0.7, 7.5, 0.35, 0.35, 0.35, BLANCO)


def paddock(L, P):
    """Triángulo entre los boxes y la bajada 9-10: tráileres, carpas blancas, coches, masía y pinos."""
    n = 0
    for k in range(7):  # tráileres en batería, de culo a los boxes
        s = Sitio(3.0 + k * 1.75 + (k // 4) * 1.2, 5.0, -PI / 2)
        g = huella(s, -2.05, 2.8, -0.6, 0.6)
        if P.cabe(g, ALTO_LIBRE, 0.1):
            P.reserva(f'tráiler {k}', g, zona='paddock')
            N.camion(s, k % 3)
            n += 1
    for x, z, w, d in ((-3.2, 5.6, 3.4, 2.6), (18.4, 5.2, 3.6, 3.0), (23.0, 5.6, 3.2, 2.6), (27.4, 6.2, 3.0, 2.2), (-3.4, 1.8, 3.4, 2.6), (13.2, -0.7, 3.4, 2.6), (17.4, 0.9, 2.6, 2.2)):  # hospitalidad
        s = Sitio(x, z)
        g = huella(s, -w / 2 - 0.1, w / 2 + 0.1, -d / 2 - 0.1, d / 2 + 0.1)
        if not P.cabe(g, ALTO_LIBRE, 0.1):
            print('  carpa sin sitio', x, z)
            continue
        P.reserva('hospitalidad', g, zona='paddock')
        N.carpa(s, w, d, 1.5, 0xd4d9de, 0.75)
        for y, q in ((d / 2 - 0.1, 1), (-d / 2 + 0.1, -1)):
            s.cartel('cristal', (0, y, 0.68), (0, q, 0), w * 0.86, 1.3)
        s.gente(0, d / 2 + 0.25, 3)
    # masía con tejado de teja y sus pinos
    s = Sitio(3.2, -4.6, 0.12)
    w, d, h = 3.8, 3.0, 2.6
    P.reserva('masía', huella(s, -w / 2 - 0.3, w / 2 + 2.1, -d / 2 - 0.3, d / 2 + 0.3), zona='masía')
    for y, g in ((d / 2, 1), (-d / 2, -1)):
        s.cartel('masia', (0, y, h / 2), (0, g, 0), w, h)
    for x, g in ((w / 2, 1), (-w / 2, -1)):
        s.cartel('masia', (x, 0, h / 2), (g, 0, 0), d, h, (0.0, 0.66), tono=0.9)
    G.teja(s, -w / 2, w / 2, -d / 2, d / 2, h, 0.95, TEJA, 0.25, 0xe2c49a)
    q = s.hijo(w / 2 + 0.95, -0.2)
    for y, g in ((0.95, 1), (-0.95, -1)):
        q.cartel('masia', (0, y, 0.75), (0, g, 0), 1.9, 1.5, (0.62, 1.0))
    q.cartel('masia', (0.95, 0, 0.75), (1, 0, 0), 1.9, 1.5, (0.0, 0.34))
    G.teja(q, -0.95, 0.95, -0.95, 0.95, 1.5, 0.5, TEJA, 0.2, 0xe2c49a)
    # coches de la organización en dos filas
    c = 0
    for x, z, a in [(8.6 + k * 1.25, -4.4 + k * 0.62, 1.07) for k in range(5)] + [(-1.6 + k * 0.0, -1.2 + k * -1.4, 0.2) for k in range(3)] + [(20.5 + k * 1.5, 1.9 + k * 0.55, 1.07) for k in range(6)]:
        s = Sitio(x, z, a)
        g = huella(s, -1.1, 1.1, -0.5, 0.5)
        if P.cabe(g, 1.6, 0.08):
            P.reserva('coche', g, False, zona='paddock')
            N.coche(s, R.choice(COCHES), c % 2)
            c += 1
    p = pinar(P, [(-8.5, -1), (-2, -10), (4, -11), (10, -8), (6, -1), (-4, 4), (-9, 5)], 16, 2.8, 4.0, sep=1.7, lod=0.5)
    print(f'  paddock: tráileres {n}, coches {c}, pinos {p}')


# ---------- B, C, D, E y F: curvas ----------
def curvas(L, P):
    # B. curva 1 (T1) y curva 2 (A)
    tribuna(P, 'tribuna T1', frente(L, 312, 328, 6.0, 4), 6, 'T1')
    tribuna(P, 'tribuna A', recto(marco(L, 402, 1, 7.6), 7.2, 2.4), 6, 'A', (OCRE, BLANCO), dibujo=1)
    # C. gradas pequeñas entre la 3 y la 5, mirando a la 3, y a la recta de la 4 a la 5
    tribuna(P, 'tribuna L', recto(marco(L, 443, -1, 5.1), 4.4, 2.2), 4, 'L')
    tribuna(P, 'tribuna M', recto(Sitio(-40.0, -11.75, 0.0), 7.2, 2.4), 3, 'M', dibujo=1)
    # D. por fuera de la 8 (S) y de la 9 (N, en arco)
    tribuna(P, 'tribuna S', recto(marco(L, 993, 1, 5.0), 7.2, 2.4), 5, 'S')
    tribuna(P, 'tribuna N', frente(L, 1022, 1062, 5.2, 8), 6, 'N', (OCRE, BLANCO))
    # E. el estadio: B, G y C envuelven la curva 12 hasta la 13
    crowd = [malla('nocast_anim_crowd_c', 'atlas', (40, -20)), malla('nocast_anim_crowd_d', 'atlas', (46, -20))]
    tribuna(P, 'tribuna B', frente(L, 1316, 1330, 5.0, 4), 5, 'B', (ROJO, BLANCO), anima=crowd)
    tribuna(P, 'tribuna G', frente(L, 1332, 1392, 5.0, 6), 11, 'G', (ROJO, BLANCO), anima=crowd, rotulo=[('estadio', 2, 7, 1.15)], dibujo=1)
    tribuna(P, 'tribuna C', frente(L, 1397, 1413, 5.0, 4), 8, 'C', (OCRE, BLANCO), anima=crowd)
    # F. H por fuera de la chicane e I por fuera de la 16
    tribuna(P, 'tribuna H', recto(marco(L, 1487, 1, 5.0), 7.8, 2.6), 6, 'H')
    tribuna(P, 'tribuna I', frente(L, 1516, 1552, 5.2, 6), 6, 'I', (OCRE, BLANCO), dibujo=1)
    for nombre, i, lado, sep, k, w in (('4', 612, 1, 8.4, 1, 4.6), ('estadio', 1426, 1, 7.0, 1, 4.6), ('3', 470, 1, 9.4, 0, 4.6)):
        s = marco(L, i, lado, sep)
        P.reserva(f'pantalla {nombre}', huella(s, -w / 2 - 0.3, w / 2 + 0.3, -1.3, 0.1), zona=f'pantalla {nombre}')
        pantalla(s, k, w, 1.9)


def lomas_publico(L, P):
    """C. Praderas con aficionados en la hierba; y la de la bajada de la 9 a la 10."""
    D = [('pradera 5-6', -24.6, 3.0, 6.4, 2.7, -0.04, 1.8, 15), ('pradera 4', -29.0, -10.1, 4.2, 1.75, 0, 1.1, 6), ('pradera 3', -37.0, -25.3, 12.5, 3.6, 0.04, 2.9, 26),
         ('pradera 10', 20.2, -14.4, 6.4, 2.7, 0.51, 2.1, 14)]
    for n, x, z, rx, rz, g, h, k in D:
        monte(P, n, x, z, rx, rz, g, h)
        sentados(L, P, x, z, rx, rz, g, k)
        for _ in range(int(rx * 0.6)):  # algún pino en lo alto
            t = R.random() * 2 * PI
            u, v = rx * 0.72 * math.cos(t), rz * 0.25 * math.sin(t)
            a, b = x + u * math.cos(g) - v * math.sin(g), z + u * math.sin(g) + v * math.cos(g)
            h = R.uniform(2.2, 3.0)
            if Point(a, b).distance(P.pista) >= ALTO_LIBRE + 0.44 * h:
                pino(Sitio(a, b, t, alto_monte(a, b) - 0.05), h, R.randrange(2))


def comisarios(L, P):
    n = 0
    for i, lado in ((545, 1), (650, 1), (735, -1), (905, -1), (1090, -1), (1445, -1), (1560, 1)):
        for paso in (0, 6, -6, 12, -12, 18, -18, 26, -26):
            for sep in (5.0, 5.8):
                s = marco(L, i + paso, lado, sep)
                g = huella(s, -0.95, 1.45, -0.8, 0.8)
                if P.cabe(g, ALTO_LIBRE, 0.1):
                    break
            else:
                continue
            P.reserva(f'comisario {n}', g, zona=f'comisario {n}')
            comisario(s, n)
            n += 1
            break
        else:
            print(f'  comisario en {i}: sin sitio')
    print(f'  comisarios {n}')


def junto_a_pista(L, P):
    """Tablones del 1 al 16, carteles bajos de TURBO, conos, neumáticos y vallas de publicidad."""
    # solera bajo la pista: por las juntas entre asfalto y goma asomaba el cielo
    capa('nocast_floor_solera', 'prado', [P.pista.union(P.pit).simplify(0.06)], -0.04, 0x3a3440, 4.0)
    pasillo = P.pista.buffer(3.0).buffer(-3.0).difference(P.pista).buffer(-0.05)
    cabe = lambda g, d, hueco: P.cabe(g, d, hueco) and not g.intersects(pasillo)
    for k, t in enumerate(L.d['turns']):
        i = int(np.argmin(np.hypot(*(L.center - np.array(t)).T)))
        lado = N.lado_exterior(L, i)
        sitio = None
        for alto in (True, False):  # alto a 2,6 m del borde; donde no cabe, uno bajo
            for g in (lado, -lado):  # mejor por fuera: por dentro queda en medio de la vista
                for atras in (6, 2, 10, -2, 14, -6, 18, 22, 26, 30):
                    q = marco(L, i - atras, g, MITAD + (3.14 if alto else 1.1))
                    hu = Point(q.x, q.z).buffer(0.6 if alto else 0.4)
                    if cabe(hu, ALTO_LIBRE if alto else 0.55, 0.05):
                        sitio = (q, hu, i - atras)
                        break
                if sitio:
                    break
            if sitio:
                break
        if not sitio:
            P.fallos.append(f'tablón {k + 1}: sin sitio')
            continue
        q, hu, j = sitio
        P.reserva(f'tablón {k + 1}', hu, alto, zona=f'tablón {k + 1}' if alto else None)
        t = L.tangent(j)
        s = Sitio(q.x, q.z, math.atan2(t[0], t[1]))
        m, z = (1.05, 1.55) if alto else (0.74, 0.58)
        s.viga((0, -0.06, 0), (0, -0.06, z), 0.045, ACERO, n=4)
        s.caja(-m / 2 - 0.03, m / 2 + 0.03, -0.05, 0, z - m / 2 - 0.03, z + m / 2 + 0.03, OSCURO, base=True)
        s.cartel(f'curva{k + 1}', (0, 0.015, z), (0, 1, 0), m, m), s.cartel(f'curva{k + 1}', (0, -0.065, z), (0, -1, 0), m, m)
        if not alto:
            print(f'  tablón {k + 1}: bajo (no cabe alto)')
    for k, b in enumerate(L.d['boosts']):
        lado = N.lado_exterior(L, b['i']) if abs(L.curv[b['i']]) > 0.01 else 1
        for atras, g in [(a, g) for a in (9, 12, 15, 6, 18, 21, 3) for g in (lado, -lado)]:
            q = marco(L, b['i'] - atras, g, MITAD + 1.05)
            hu = Point(q.x, q.z).buffer(0.55)
            if cabe(hu, 0.48, 0.02):
                break
        else:
            P.fallos.append(f'turbo {k + 1}: sin sitio')
            continue
        P.reserva(f'turbo {k + 1}', hu, False) if hu.distance(P.pista) >= 0.55 else P.cosas.append(('turbo', hu))
        t = L.tangent(b['i'] - atras)
        s = Sitio(q.x, q.z, math.atan2(t[0], t[1]))
        s.cartel('turbo', (0, 0.01, 0.72), (0, 1, 0), 1.16, 0.44)
        s.caja(-0.6, 0.6, -0.05, 0, 0.48, 0.96, 0x0f1b4a, base=True)
        for x in (-0.45, 0.45):
            s.viga((x, -0.03, 0), (x, -0.03, 0.5), 0.03, ACERO)
        for g in (1, -1):
            for atras in (8, 13):
                c = marco(L, b['i'] - atras, g, MITAD + 0.6)
                hc = Point(c.x, c.z).buffer(0.19)
                if cabe(hc, 0.35, 0.02):
                    P.cosas.append(('cono', hc))
                    c.caja(-0.17, 0.17, -0.17, 0.17, 0, 0.04, 0x1a1a1a, 1)
                    c.tubo(0, 0, [(0.04, 0.14, 0xf26a1b), (0.17, 0.1, 0xf26a1b), (0.17, 0.1, BLANCO), (0.27, 0.065, BLANCO), (0.27, 0.065, 0xf26a1b), (0.42, 0.02, 0xf26a1b)], 6, k % 2)
    nr = 0
    for ring in L.rings:
        pts, nrm, kerb = np.array(ring['pts']), np.array(ring['nrm']), ring['kerb']
        for i in range(0, len(pts), 3):
            if not kerb[i]:
                continue
            p = pts[i] - nrm[i] * 0.46
            hc = Point(p).buffer(0.2)
            if hc.distance(P.pista) < 0.18 or not P.cabe(hc, 0.18, 0.02):
                continue
            P.cosas.append(('neumático', hc))
            N.pila(Sitio(*p, R.random()), 1 + nr // 4 % 2 if nr % 4 < 2 else 0)
            nr += 1
    na = 0
    for lado in (1, -1):
        i, tanda = 0, 0
        while i < L.n:
            q = marco(L, i + 5, lado, MITAD + 1.0)
            g = huella(q, -1.15, 1.15, -0.1, 0.1)
            if cabe(g, 0.7, 0.05) and abs(L.curv[(i + 5) % L.n]) < 0.09 and tanda < 4:
                P.cosas.append(('valla', g))
                q.cartel(f'marca{(na * 5 + lado) % 8}', (0, 0.05, 0.4), (0, 1, 0), 2.26, 0.5, doble=True)
                for x in (-0.9, 0.9):
                    q.viga((x, 0.02, 0), (x, 0.02, 0.2), 0.025, ACERO, 1)
                na += 1
                tanda += 1
                i += 10
            else:
                i += 6 if tanda < 4 else 14
                tanda = 0
    # público de pie tras la valla donde no hay grada
    nv = 0
    for i in range(0, L.n, 11):
        s = marco(L, i, 1, MITAD + 3.1)
        g = huella(s, -1.25, 1.25, -0.6, 0.1)
        if not cabe(g, ALTO_LIBRE, 0.02):
            continue
        P.reserva('valla de público', g)
        for z in (0.3, 0.58):
            s.viga((-1.3, 0, z), (1.3, 0, z), 0.022, 0xdfe3e6, 1)
        s.viga((-1.3, 0, 0), (-1.3, 0, 0.6), 0.03, 0xdfe3e6, 1)
        if nv % 4 < 3:
            s.gente(R.uniform(-0.2, 0.2), -0.25, R.choice([3, 4, 5]))
        if nv % 7 == 3:
            s.cartel(f'pancarta{nv // 7 % 4}', (0, 0.03, 0.44), (0, 1, 0), 2.3, 0.4)
        nv += 1
    print(f'  neumáticos {nr}, vallas {na}, tramos de público {nv}')


GRAVA = None
EXPLANADAS = None  # paddock y puestos: sin arbustos en medio
ESCAPATORIAS = [(296, 350, 4.4), (338, 372, 2.6), (372, 530, 5.2), (600, 668, 5.0), (742, 806, 3.0), (806, 862, 2.0), (886, 924, 3.6), (922, 962, 2.8), (996, 1064, 3.3),
                (1196, 1246, 3.2), (1250, 1292, 3.0), (1292, 1350, 3.2), (1384, 1430, 3.2), (1430, 1462, 3.0), (1462, 1496, 3.0), (1492, 1562, 3.3)]


def suelos(L, P):
    """Grava clara en las escapatorias, explanada del paddock y de la zona de puestos, caminos y césped segado."""
    gr = []
    for i0, i1, w in ESCAPATORIAS:
        lado = N.lado_exterior(L, (i0 + i1) // 2)
        a, b = [], []
        for i in range(i0, i1 + 1, 2):
            nv, c = -L.normal[i] * lado, L.center[i]
            f = min(1.0, 3.2 * (i - i0) / (i1 - i0), 3.2 * (i1 - i) / (i1 - i0)) ** 0.7
            a.append(c + nv * (MITAD + 0.1)), b.append(c + nv * (MITAD + 0.35 + w * f))
        gr.append(Polygon(a + b[::-1]).buffer(0))
    global GRAVA
    gr = unary_union(gr).buffer(0.25).buffer(-0.25).difference(P.pista.buffer(0.12)).difference(P.pit.buffer(0.05))
    GRAVA = gr
    pad = Polygon([(-7, 12.9), (36.2, 12.9), (36.2, 7.4), (4, -11.2), (-1, -9.8), (-9.5, 2), (-9.5, 9)]).difference(P.pista.buffer(1.9)).difference(P.pit.buffer(0.05)).difference(gr.buffer(0.03))
    fan = caja2d(4, 30.3, 41, 39.7)
    global EXPLANADAS
    EXPLANADAS = unary_union([pad, fan])
    capa('nocast_floor_grava', 'grava', [gr], 0.02, 0xf0e2c8, 3.0)
    capa('nocast_floor_grava', 'grava', [pad], 0.02, 0xa4a3a2, 3.0)
    capa('nocast_floor_grava', 'grava', [fan], 0.02, 0xcabba4, 3.0)
    otros = unary_union([pad, fan, gr] + [Polygon(q) for q in [[(3, 40), (41, 40), (41, 51), (3, 51)]]]).buffer(0.03)
    sendas = []
    for c in ([(4, 31.5), (-20, 31.5), (-42, 29), (-50, 20), (-60, 13)], [(41, 35), (56, 30), (70, 20), (72, 4), (68, -12), (56, -24)], [(22, 51), (22, 58)], [(-60, 13), (-69, 0), (-66, -14), (-54, -24)], [(6, -24), (16, -22), (30, -18), (30, -26)]):
        sendas.append(LineString(c).buffer(0.7))
    campos_ = unary_union([q for m, q in P.cosas if m.startswith(('campo', 'tribuna', 'carretera'))]).buffer(0.03)
    capa('nocast_floor_grava', 'grava', [unary_union(sendas).difference(otros).difference(campos_).difference(P.pista.buffer(1.5))], 0.02, 0xd8c09a, 3.0)
    fr = P.pista.buffer(2.4).difference(P.pista.buffer(0.1)).difference(P.pit.buffer(0.05)).difference(unary_union([pad, gr]).buffer(-0.02))
    capa('nocast_floor_prado', 'prado', [fr], H_HIERBA, 0xd0eea8, 6.0)


# ---------- alrededores ----------
CARRETERA = [(-172, -74), (-122, -55), (-86, -42), (-60, -36.5), (-30, -34.5), (0, -33), (25, -35), (46, -37.5), (68, -32), (82, -15), (88, 10), (96, 38), (116, 78), (140, 172)]


def curva_suave(p, paso=10):
    q = [p[0]] + p + [p[-1]]
    r = []
    for i in range(1, len(q) - 2):
        a, b, c, d = (np.array(v, float) for v in q[i - 1:i + 3])
        for k in range(paso):
            t = k / paso
            r.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return r + [np.array(p[-1], float)]


def carretera(L, P):
    eje = P.eje = LineString(curva_suave(CARRETERA))
    via = eje.buffer(2.4, cap_style=2)
    P.reserva('carretera', via.intersection(caja2d(-125, -95, 125, 95)))
    capa('nocast_floor_asfalto', 'asfalto', [via], H_VIA, 0xd4d4d4, 4.0)
    for g in (-2.15, 2.15):
        capa('nocast_floor_kerbs_via', 'mate', [eje.parallel_offset(abs(g), 'left' if g > 0 else 'right').buffer(0.06, cap_style=2)], H_VIA + 0.02, 0xf0f0ea)
    d = 0.0
    while d < eje.length:
        a, b = eje.interpolate(d), eje.interpolate(d + 1.6)
        if max(abs(a.x), abs(a.y)) < 105:
            capa('nocast_floor_kerbs_via', 'mate', [LineString([a, b]).buffer(0.06, cap_style=2)], H_VIA + 0.02, 0xf0f0ea)
        d += 3.8
    d, k = 55.0, 0
    while d < eje.length - 95:
        a, b = eje.interpolate(d), eje.interpolate(d + 0.5)
        t = math.atan2(-(b.y - a.y), b.x - a.x)
        for lado in (1, -1):
            if R.random() < 0.5:
                s = Sitio(a.x, a.y, t + (0 if lado > 0 else PI), H_VIA).hijo(R.uniform(-1.5, 1.5), -1.1)
                N.autobus(s) if k % 7 == 3 else N.camion(s, k % 3) if k % 7 == 5 else N.coche(s, R.choice(COCHES), k % 2)
                k += 1
        d += 7.0
    # panel de salida
    i = eje.project(Point(-46, -36))
    a, b = eje.interpolate(i), eje.interpolate(i + 1)
    s = Sitio(a.x, a.y, math.atan2(-(b.y - a.y), b.x - a.x)).hijo(0, -4.4, -PI / 2)
    P.reserva('panel', huella(s, -1.6, 1.6, -0.3, 0.3), zona='panel')
    for x in (-1.1, 1.1):
        s.viga((x, 0, 0), (x, 0, 3.3), 0.06, ACERO, n=4)
    s.cartel('panel', (0, 0.07, 2.6), (0, 1, 0), 3.2, 1.27), s.cara([(-1.6, 0.05, 1.97), (1.6, 0.05, 1.97), (1.6, 0.05, 3.23), (-1.6, 0.05, 3.23)], 0x8a9098, (0, -1, 0))


def poligono(P):
    """Naves industriales claras al otro lado de la carretera."""
    n = 0
    for fila, z in enumerate((-46.0, -56.5)):
        x = -70.0 + fila * 5
        while x < -3:
            w, d, h = R.uniform(7, 11.5), R.uniform(5.2, 7.5), R.uniform(2.6, 3.9)
            s = Sitio(x + w / 2, z - (0.0 if x > -45 else 2.5 * (1 - fila)), PI + R.uniform(-0.05, 0.05))
            g = huella(s, -w / 2 - 0.4, w / 2 + 0.4, -d / 2 - 0.4, d / 2 + 0.4)
            if P.cabe(g, 8, 0.6):
                P.reserva('nave', g, zona=f'nave {n}')
                k = n % 2
                s.caja(-w / 2, w / 2, -d / 2, d / 2, 0, h, 0xe4e6e8, lados='ns', tapa=[0xf0f0ec, 0xc9ced2, 0xd8b08a, 0xe8eaec][n % 4])
                for y, q in ((d / 2 + 0.02, 1), (-d / 2 - 0.02, -1)):
                    for j in range(2):
                        s.cartel(f'nave{k}', ((j - 0.5) * w / 2, y, h / 2), (0, q, 0), w / 2, h)
                for e in (-1, 1):
                    s.cara([(w / 2 * e, -d / 2, 0), (w / 2 * e, d / 2, 0), (w / 2 * e, d / 2, h), (w / 2 * e, -d / 2, h)], 0xd0d4d8, (e, 0, 0))
                for j in range(3):  # lucernarios
                    xx = (j - 1) * w * 0.29
                    s.caja(xx - w * 0.08, xx + w * 0.08, -d * 0.36, d * 0.36, h, h + 0.22, 0x9cc0d4, 1)
                n += 1
            x += w + R.uniform(1.2, 3.2)
    # depósito de agua y dos silos
    s = Sitio(-76, -52)
    P.reserva('silos', huella(s, -2.4, 2.4, -1.4, 1.4), zona='silos')
    for x in (-1.2, 1.2):
        s.tubo(x, 0, [(0, 1.0, BLANCO), (5.5, 1.0, BLANCO), (6.3, 0, 0xc9ced2)], 9)
    print(f'  naves {n}')


def campos(P):
    """Campos ocres y verdes a franjas, con linde de matas."""
    D = [(24, -48, 22, 15, 0.1, 0xe0b878, 0xd6a866), (49, -51, 22, 15, -0.12, 0xc8824e, 0xbc7644), (-46, 44, 26, 16, 0.08, 0xe8c684, 0xdcb672), (-16, 46, 24, 14, -0.05, 0xa8b868, 0x98aa5c),
         (62, 42, 24, 17, -0.3, 0xcf9458, 0xc28a50), (-76, 24, 17, 22, 0.15, 0xe0b878, 0xd2a664), (-78, -10, 14, 18, 0.05, 0xb4bc70, 0xa4ae62)]
    for n, (x, z, w, d, a, c1, c2) in enumerate(D):
        s = Sitio(x, z, a)
        P.reserva(f'campo {n}', huella(s, -w / 2, w / 2, -d / 2, d / 2), zona=f'campo {n}')
        nf = int(d / 1.5)
        for k in range(nf):
            capa('nocast_floor_grava', 'grava', [huella(s, -w / 2, w / 2, -d / 2 + k * d / nf, -d / 2 + (k + 1) * d / nf)], 0.02, c1 if k % 2 else c2, 3.0)
        for k in range(7):  # balas redondas o hileras verdes
            q = s.hijo(R.uniform(-w / 2 + 1, w / 2 - 1), R.uniform(-d / 2 + 1, d / 2 - 1), R.random() * 3)
            if n in (0, 2, 5):
                q.M = q.M @ Matrix.Translation(Vector((-0.45, 0, 0.55))) @ Matrix.Rotation(PI / 2, 4, 'Y')
                q.R = q.M.to_3x3()
                q.tubo(0, 0, [(0, 0, 0xc89a4a), (0, 0.55, 0xc89a4a), (0, 0.55, 0xe0b85c), (0.9, 0.55, 0xe0b85c), (0.9, 0.55, 0xc89a4a), (0.9, 0, 0xc89a4a)], 8, k % 2)


def punto_loma(a, t):
    """Anillo de colinas bajas: a = ángulo; t = 0 (pie), 1 (cresta), 1,35 (falda de atrás)."""
    k = 1 + 0.05 * math.sin(3 * a + 1.9)
    c, s = math.cos(a), math.sin(a)
    q = (abs(c) ** 2.6 + abs(s) ** 2.6) ** (-1 / 2.6)
    x, z = c * q * (92 + 26 * t) * k, s * q * (68 + 28 * t) * k
    cr = 6.4 + 2.8 * math.sin(2 * a + 2.2) + 2.0 * math.sin(5 * a + 0.4) + 1.0 * math.sin(9 * a + 1)
    return x, z, max(0.0, cr * (suave(t) if t < 1 else 1 - (t - 1) * 1.2)) - (0.12 if t == 0 else 0)


def lomas(L, P):
    """Colinas bajas a manchas verdes y ocres con pinos, y al fondo una sierra dentada."""
    n, ts = 96, [0, 0.3, 0.62, 0.86, 1.0, 1.35]
    a = malla('nocast_lomas', 'prado')

    def punto(k, t):  # la carretera sale del valle por dos collados
        x, z, h = punto_loma(2 * PI * k / n, t)
        q = suave((P.eje.distance(Point(x, z)) - 7) / 13)
        return x, z, h * q - (0.12 if q < 0.05 else 0)
    V = [[punto(k, t) for t in ts] for k in range(n)]
    base, m = len(a.v), len(ts)
    for fila in V:
        a.v.extend(B((x, z), h) for x, z, h in fila)

    def tono(q):
        k, j = divmod(q - base, m)
        o = math.sin(k * 0.42) + math.sin(k * 0.19 + j * 1.3)
        c = lin(0xf0d098) if o > 0.55 else lin(0xdce6b8) if o > -0.5 else lin(0xa8b884)
        return shade(c, [1.0, 0.98, 0.92, 0.86, 0.84, 0.84][j])
    for k in range(n):
        for j in range(m - 1):
            f = (base + k * m + j, base + ((k + 1) % n) * m + j, base + ((k + 1) % n) * m + j + 1, base + k * m + j + 1)
            p = [a.v[q] for q in f]
            if (p[1] - p[0]).cross(p[2] - p[0]).z < 0:
                f, p = f[::-1], p[::-1]
            a.f.append(f), a.c.append([tono(q) for q in f]), a.uv.append([(q.x / 8, q.y / 8) for q in p])
    for i in range(430):
        t = R.random() ** 0.7 * 0.97 + 0.05
        k = R.random() * n
        k0, fr = int(k) % n, k - int(k)
        if math.sin(k * 0.42) + math.sin(k * 0.19 + 2) > 0.5 and R.random() < 0.75:  # los ocres, casi pelados
            continue
        j = max(q for q in range(m - 1) if ts[q] <= t)
        ft = (t - ts[j]) / (ts[j + 1] - ts[j])
        A, C = V[k0], V[(k0 + 1) % n]
        p = [((A[j][q] * (1 - fr) + C[j][q] * fr) * (1 - ft) + (A[j + 1][q] * (1 - fr) + C[j + 1][q] * fr) * ft) for q in range(3)]
        if P.eje.distance(Point(p[0], p[1])) < 4.5:
            continue
        lod = i % 3 > 0
        g = int(k / n * 2) % 2
        ac = malla(f'nocast_lod1_bosque{g}' if lod else f'nocast_bosque{g}', 'mate', (0, 70 if g == 0 else -70))
        pino(Sitio(p[0], p[1], 0, p[2] - 0.3, acc=ac), R.uniform(3.6, 6.4), 0, True)
    # la sierra: agujas redondeadas de roca clara al noroeste, entre la bruma
    a = malla('nocast_sierra', 'mate', (-120, -110))
    for k in range(19):
        t = k / 18
        x, z = -178 + 128 * t, -112 - 34 * math.sin(t * PI) + (k % 3) * 3
        h = (11 + 13 * math.sin(t * PI) ** 0.8) * (0.72 + 0.4 * abs(math.sin(k * 2.3)))
        c = lin([0x9a94a4, 0xa8a0aa, 0x8e8a9c][k % 3])
        Sitio(x, z, k, -1, acc=a).tubo(0, 0, [(0, h * 0.72, shade(lin(0x7c8a72), 0.8)), (h * 0.32, h * 0.46, shade(lin(0x8c9080), 0.9)), (h * 0.5, h * 0.27, shade(c, 0.9)), (h * 0.86, h * 0.17, c), (h, 0.0, shade(c, 1.1))], 6, 0, False, k * 0.9)


def relleno(L, P):
    """Pinares, matas, árboles de ribera y aficionados en lo que queda libre."""
    n = pinar(P, [(-20, -32), (-4, -31), (2, -27), (-3, -21), (-8, -18), (-15, -19), (-22, -22)], 34, 2.8, 4.6)            # D: entre la 4 y la 9
    n += pinar(P, [(6, -31), (30, -33), (29, -16), (14, -17), (6, -21)], 30, 2.8, 4.6)                                   # tras la pradera de la 10
    n += pinar(P, [(-76, 14), (-64, 12), (-50, 22), (-48, 32), (-74, 36)], 46, 3.0, 5.0)                                # B: tras la A y la T1
    n += pinar(P, [(-74, 12), (-64, 8), (-65, -16), (-56, -28), (-74, -34)], 44, 3.0, 5.0)                               # por fuera de la 3
    n += pinar(P, [(-44, 29.5), (2, 30), (2, 36), (-44, 36)], 44, 3.0, 4.8)                                              # tras las gradas de la recta
    n += pinar(P, [(44, 26), (60, 24), (74, 12), (82, 18), (66, 32), (46, 36)], 34, 3.0, 4.8)
    n += pinar(P, [(68, 2), (80, 0), (74, -26), (60, -30), (62, -16)], 26, 3.0, 4.8)
    n += pinar(P, [(-37, 4.6), (-33, 0), (-28, 1.5), (-20, 7), (-29, 8)], 7, 2.0, 2.8, sep=1.4)
    n += pinar(P, [(41, -9.4), (50, -8.8), (53, -4), (50, 3), (46, -5)], 7, 2.0, 2.9, sep=1.7)
    P.cierra()
    grava = prep(GRAVA.buffer(0.3))
    lejos = 0
    for _ in range(9000):
        x, z = R.uniform(-92, 92), R.uniform(-68, 66)
        d = Point(x, z).distance(P.pista)
        if d < 13 or lejos >= 250 or math.sin(x * 0.1 + 0.7) + math.sin(z * 0.14 + 2) + math.sin((x - z) * 0.06) < -0.2:
            continue
        h = R.uniform(3.0, 5.2)
        if not P.libre(x, z, h * 0.36, 2.6) or any(math.hypot(x - a, z - b) < 1.9 for a, b in PINOS):
            continue
        PINOS.append((x, z))
        pino(Sitio(x, z), h, 1 if lejos % 6 else 0, True)
        lejos += 1
    explanadas = prep(EXPLANADAS.buffer(0.3))
    m, ocup = 0, []
    for _ in range(9000):
        x, z = R.uniform(-68, 74), R.uniform(-32, 40)
        d = Point(x, z).distance(P.pista)
        r = R.uniform(0.2, 0.5)
        if m >= 430 or d > 15 or not P.libre(x, z, r + 0.05, 0.9) or grava.contains(Point(x, z)) or any(abs(x - a) < 0.9 and abs(z - b) < 0.9 for a, b in ocup) or any(math.hypot(x - a, z - b) < 0.7 for a, b in PINOS):
            continue
        ocup.append((x, z))
        m += 1
        s = Sitio(x, z, R.random() * 6)
        if d > 3 and z > 20 and R.random() < 0.3:
            s.gente(0, 0, R.choice([2, 3, 4]))
        elif not explanadas.contains(Point(x, z)):
            G.mata(s, 0, 0, r, R.choice([0x6f8a3a, 0x8a9a4a, 0x5f7f36, 0xb0a04c, 0x7a8f3a]), m % 4 > 0, R.choice([None, None, None, AMARILLO]))
    print(f'  pinos {n} + lejos {lejos}, matas {m}')


def cielo():
    """Dirigible publicitario que cabecea, dos globos y el helicóptero de televisión que da vueltas."""
    o = (-6, -46)
    a, r = malla('nocast_anim_bob_dirigible', 'mate', o), malla('nocast_anim_bob_dirigible_rotulo', 'atlas', o)
    s = Sitio(o[0], o[1], 0.12, 19, acc=a)
    s.rotulos = lambda: r
    per = [(-7.0, 0.0), (-6.2, 0.95), (-4.2, 1.75), (-1.0, 2.15), (2.6, 2.0), (5.2, 1.3), (6.6, 0.55), (7.0, 0.0)]
    q = s.hijo(0, 0)
    q.M = q.M @ Matrix.Rotation(PI / 2, 4, 'Y')  # eje Z local = +x del dirigible
    q.R = q.M.to_3x3()
    q.tubo(0, 0, [(x, rr, ROJO if x > 5 or x < -6 else BLANCO) for x, rr in per], 12, 0, False)
    for k in range(4):
        t = k * PI / 2 + PI / 4
        d = Vector((0, math.cos(t), math.sin(t)))
        w = Vector((0, -math.sin(t), math.cos(t)))
        for g in (1, -1):
            s.cara([Vector((-6.6, 0, 0)) + d * 0.3, Vector((-4.6, 0, 0)) + d * 1.5, Vector((-5.6, 0, 0)) + d * 2.7, Vector((-7.0, 0, 0)) + d * 2.6], ROJO, w * g)
    s.caja(-1.2, 1.3, -0.45, 0.45, -2.85, -2.05, 0xdfe3e6, base=True)
    for g in (1, -1):
        s.cartel('marca3', (0.2, 2.2 * g, 0.1), (0, g, 0), 7.0, 1.53)
    gl = malla('nocast_anim_bob_globos', 'mate', (40, -60))
    for x, z, h, c1, c2 in ((56, -62, 17, ROJO, BLANCO), (-58, -58, 21, OCRE, ROJO)):
        s = Sitio(x, z, 0.4, h, acc=gl)
        for k in range(12):
            t0, t1 = 2 * PI * k / 12, 2 * PI * (k + 1) / 12
            for (z0, r0), (z1, r1) in zip(GLOBO, GLOBO[1:]):
                v = [(r0 * math.cos(t0), r0 * math.sin(t0), z0), (r0 * math.cos(t1), r0 * math.sin(t1), z0), (r1 * math.cos(t1), r1 * math.sin(t1), z1), (r1 * math.cos(t0), r1 * math.sin(t0), z1)]
                s.cara(v[:3] if r1 == 0 else v, (c1, c2)[k // 2 % 2], (math.cos((t0 + t1) / 2), math.sin((t0 + t1) / 2), (r0 - r1) / (z1 - z0)))
        s.caja(-0.38, 0.38, -0.38, 0.38, 0, 0.55, 0x8a5a34, base=True)
        for g in ((-0.35, -0.35), (0.35, -0.35), (0.35, 0.35), (-0.35, 0.35)):
            s.viga((*g, 0.5), (g[0] * 0.9, g[1] * 0.9, 1.25), 0.02, 0x3a3f46)
    N.helicoptero(Sitio(30, -24, 0.9, 15, esc=1.25, acc=malla('nocast_anim_orbit_heli', 'mate', (0, 0))), ROJO, False)


GLOBO = [(1.2, 0.42), (2.3, 1.3), (3.8, 2.2), (5.2, 2.5), (6.6, 2.05), (7.5, 1.05), (7.8, 0)]


# ---------- texturas ----------
def campo(n=512):
    """Hierba mediterránea: verde con calvas pajizas y algo de tierra clara."""
    g, m, f, b = K.noise2(n, n, 2, 41, 3), K.noise2(n, n, 7, 42), K.noise2(n, n, 24, 43, 2), K.noise2(n, n, 150, 44, 1)
    T = lambda c: np.array(K.srgb_rgb(c), np.float32)
    mz = lambda a, c, t: a * (1 - t[..., None]) + c * t[..., None]
    c = mz(np.broadcast_to(T(0x86a04a), (n, n, 3)), T(0xb8ae5e), np.clip((g - 0.5) * 4, 0, 1) * 0.75)
    c = mz(c, T(0x64883c), np.clip((0.45 - m) * 5, 0, 1) * 0.6)
    c = mz(c, T(0xc0a070), np.clip((m - 0.64) * 6, 0, 1) * 0.55)
    gr = np.random.default_rng(6).random((n, n)).astype(np.float32)
    c = c * (0.8 + b[..., None] * 0.34 + f[..., None] * 0.14 + gr[..., None] * 0.1)
    arr = np.ones((n, n, 4), np.float32)
    arr[..., :3] = np.clip(c, 0, 1)
    return GUARDA('montmelo_campo', arr, 78)


def grava(n=256):
    """Grava clara y menuda, casi sin manchas."""
    a, g = K.noise2(n, n, 5, 71, 3), np.random.default_rng(9).random((n, n)).astype(np.float32)
    v = 0.93 + (a - 0.5) * 0.12 + (g - 0.5) * 0.13
    arr = np.ones((n, n, 4), np.float32)
    arr[..., 0], arr[..., 1], arr[..., 2] = v, v * 0.985, v * 0.955
    return GUARDA('montmelo_grava', arr, 72)


GUARDA = None


def materiales():
    global GUARDA
    base = N.guarda_imagen
    GUARDA = K.make_image = N.guarda_imagen = lambda nombre, arr, calidad=76: base(nombre, arr, calidad)
    dib, luz = atlas_montmelo.pinta()
    pa, pl = os.path.join(K.TMP, 'montmelo_atlas.png'), os.path.join(K.TMP, 'montmelo_luz.jpg')
    dib.quantize(255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(pa, optimize=True)
    luz.save(pl, quality=74)
    ia, il = N.carga('montmelo_atlas', pa), N.carga('montmelo_luz', pl)
    return {
        'asfalto': K.mat_tex('montmelo_asfalto', K.asphalt_tile(512), 0.92),
        'prado': K.mat_tex('montmelo_campo', campo(), 1.0),
        'grava': K.mat_tex('montmelo_grava', grava(), 1.0),
        'mate': K.mat_vc('montmelo_mate', 0.75),
        'atlas': K.mat_tex('montmelo_atlas_clip', ia, 0.8, emit_img=il, strength=1.0, alpha_clip=True),
    }


def main():
    a = ARGS
    os.makedirs(a.tmp, exist_ok=True)
    K.TMP = a.tmp
    with open(os.path.join(HERE, 'layout.json'), encoding='utf-8') as fh:
        d = json.load(fh)
    d.setdefault('buildings', {})
    L = K.Layout(d)
    K.reset()
    K.ROOT_OB.name = 'vis_montmelo_root'
    M = materiales()
    P = N.Plano(L)

    # lo que manda en el sitio va primero; lo que rellena, al final
    recta(L, P)
    portico(L)
    boxes(L, P)
    curvas(L, P)
    carretera(L, P)
    lomas_publico(L, P)
    paddock(L, P)
    poligono(P)
    campos(P)
    comisarios(L, P)
    junto_a_pista(L, P)
    suelos(L, P)
    relleno(L, P)
    lomas(L, P)
    cielo()
    if P.fallos:
        print('FALLOS DE COLOCACIÓN:\n  ' + '\n  '.join(P.fallos))
        sys.exit(1)

    KM = {'asphalt': M['asfalto'], 'field': M['prado'], 'paint': M['mate'], 'plastic': M['mate'], 'steel': M['mate'], 'red_lamp': M['mate']}
    K.build_floor(L, KM)
    K.build_kerbs(L, KM)
    K.build_barriers(L, KM)
    K.build_gantry(L, KM)
    for (nombre, mat), (acc, o) in N.MALLAS.items():
        if not len(acc):
            continue
        ob = acc.build(nombre, M[mat], smooth=True, origin=(o[0], -o[1], 0))
        if '_orbit_' in nombre:
            ob['orbit_speed'] = 0.1
        elif '_bob_' in nombre:
            ob['bob_amp'], ob['bob_period'] = 0.9, 9.0
    # menos llamadas de dibujo: el pórtico con su sector; asfalto, pintura y solera con los de la pista
    ob = K.COLL.objects
    N.junta(ob['vis_z0'], [o for o in ob if 'gantry' in o.name or 'start_lights' in o.name])
    N.junta(ob['nocast_floor_asphalt'], [ob['nocast_floor_asfalto']])
    N.junta(ob['nocast_floor_field'], [ob['nocast_floor_solera']])
    N.junta(ob['nocast_floor_kerbs'], [ob['nocast_floor_kerbs_via'], ob['nocast_floor_paint']])
    N.exporta(a.glb, a.blend)
    z = N.zonas_js(P)
    print('zonas (MONTMELO_ZONES de src/game/race/raceCourse.js):\n' + z)
    if a.zonas:
        with open(a.zonas, 'w', encoding='utf-8', newline='\n') as fh:
            fh.write('const MONTMELO_ZONES = [\n' + z + '\n];\n')


if __name__ == '__main__':
    main()
