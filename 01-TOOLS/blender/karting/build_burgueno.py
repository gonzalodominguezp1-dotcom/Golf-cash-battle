# Modelo visual del circuito Ángel Burgueño (modo carrera), hecho con bpy: el karting de un pueblo blanco en fiestas, en campo
# seco de olivar. La pista (layout.json, de trace.py) se dibuja con build_karting.py; este script pone todo lo demás.
#
# Uso: python3 01-TOOLS/blender/karting/build_burgueno.py [--tmp carpeta] [--glb x.glb] [--blend x.blend]
#      (pip install bpy numpy shapely pillow)
#
# Comparte con Nürburgring (../nurburgring/build_nurburgring.py, importado como N) el marco local (Sitio), la comprobación de
# huellas (Plano), algunas piezas y la exportación. Ejes: punto del juego (x, z) = Blender (x, -z); altura = Z de Blender.
# Mallas: una por material y sector (SECTORES); `lod1_` = solo calidad Media y Alta. Para si algo pisa la pista, si algo alto
# queda a menos de 2,5 m de su borde o si dos huellas se montan.
import argparse
import json
import math
import os
import random
import sys

import bpy  # antes que mathutils
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from shapely.geometry import LineString, Point, Polygon, box as caja2d
from shapely.ops import unary_union
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(HERE, '..', 'nurburgring'))
import atlas  # noqa: E402
import build_karting as K  # noqa: E402
import build_nurburgring as N  # noqa: E402
import rotulos  # noqa: E402
from build_karting import B, jit, lin, lit, oface, shade  # noqa: E402
from build_nurburgring import (ALTO_LIBRE, MITAD, UP, capa, carpa, camion, coche, comisario, escapatoria, huella,  # noqa: E402
                               lado_exterior, malla, marco)

PI = math.pi
# El motor ordena las capas planas por su altura media y pinta los turbos justo encima de la segunda: el asfalto tiene que
# quedar entre el campo (0) y la hierba segada, y las carreteras van en su misma malla.
H_VIA, H_HIERBA = 0.01, 0.014
R = random.Random(21)

# paleta: cal, teja, albero, añil
CAL, TEJA, ALBERO, ANIL = 0xf6f0e2, 0xb5583a, 0xe6b45a, 0x1b4fa8
ROJO, AMARILLO, VERDE, BLANCO, OSCURO, ACERO = 0xc0281e, 0xf2c94c, 0x2f8f4e, 0xf4f4f0, 0x23262b, 0x9aa1a9
MADERA, PIEDRA, TIERRA = 0x7a5230, 0xb8a084, 0xb8703c
TEJAS = [0xb5583a, 0xa84c30, 0xc06a44]
FIESTA = [0xc0281e, 0xf2c94c, 0x1f6fd6, 0x2f8f4e, 0xe0702a, 0xe86a9a, 0x35b6c9]
OLIVOS = [0x8a9660, 0x7c8b56, 0x98a26c]

# sectores: meta y boxes, casa y curva 1-2, tribuna norte, edificio principal, curvas del noreste, feria, sur, molinos, pueblo, plaza
N.SECTORES = [(6, 21), (-26, 5), (-8, -8), (-4, -36), (24, -20), (50, -1), (20, 38), (-60, 3), (-59, -31), (-40, 30)]
N.GRUPO = [0, 3, 1, 1, 2, 2, 0, 3, 1, 3]
N.C_GRUPO = [(12, 28), (-14, -26), (38, -6), (-42, 12)]
SECTORES, MALLAS = N.SECTORES, N.MALLAS


class Sitio(N.Sitio):
    """El marco local de Nürburgring con más piezas: tubos de varios anillos, caras con textura y gente de bulto."""

    def tubo(self, x, y, an, n=6, lod=0, tapa=True, giro=0.0, sx=1.0, z=0.0):
        """Superficie de revolución suave. an = [(altura, radio, color)...] de abajo arriba; radio 0 = punta. Dos anillos en
        el mismo sitio con otro color = corte seco de color."""
        a = self.mate(lod)
        M = self.M @ Matrix.Translation(Vector((x, y, z))) @ Matrix.Rotation(giro, 4, 'Z')
        q3 = self.R @ Matrix.Rotation(giro, 3, 'Z')
        ids, cols = [], []
        for i, (h, r, c) in enumerate(an):
            c = lin(c) if isinstance(c, int) else c
            p0, p1 = an[max(0, i - 1)], an[min(len(an) - 1, i + 1)]
            dz, dr = p1[0] - p0[0], p1[1] - p0[1]
            l = math.hypot(dz, dr) or 1
            fila, cf = [], []
            for k in range(1 if r < 1e-4 else n):
                t = 2 * PI * k / n
                fila.append(len(a.v))
                a.v.append(M @ Vector((r * math.cos(t) * sx, r * math.sin(t), h)))
                nn = Vector((0, 0, 1)) if r < 1e-4 else Vector((math.cos(t) * dz / l, math.sin(t) * dz / l, -dr / l))
                cf.append(lit(q3 @ nn, c))
            ids.append(fila), cols.append(cf)
        for i in range(len(an) - 1):
            if abs(an[i][0] - an[i + 1][0]) < 1e-6 and abs(an[i][1] - an[i + 1][1]) < 1e-6:
                continue
            A, C, ca, cc = ids[i], ids[i + 1], cols[i], cols[i + 1]
            for k in range(n):
                j = (k + 1) % n
                if len(A) == 1:
                    f, c = (A[0], C[j], C[k]), [ca[0], cc[j], cc[k]]
                elif len(C) == 1:
                    f, c = (A[k], A[j], C[0]), [ca[k], ca[j], cc[0]]
                else:
                    f, c = (A[k], A[j], C[j], C[k]), [ca[k], ca[j], cc[j], cc[k]]
                a.f.append(f), a.c.append(c), a.uv.append(None)
        if tapa and len(ids[-1]) > 2:
            c = an[-1][2]
            a.face([a.v[q] for q in ids[-1]], lin(c) if isinstance(c, int) else c)

    def viga(self, a, b, r, col, lod=0, n=3):
        """Barra fina de vértices compartidos (la mitad de peso que la de caras sueltas)."""
        a, b = self.M @ Vector(a), self.M @ Vector(b)
        d = b - a
        if d.length < 1e-6:
            return
        v, f = K.prism(n, r, r, d.length, 0, False)
        q = d.to_track_quat('Z', 'Y' if abs(d.normalized().y) < 0.9 else 'X').to_matrix().to_4x4()
        c = lin(col) if isinstance(col, int) else col
        self.mate(lod).shared(v, f, lambda lv, wv: lit((q @ Vector((lv.x, lv.y, 0))).normalized(), c), Matrix.Translation(a) @ q)

    def lona(self, reg, pts, want, tono=1.0, tinte=None, trozo=(0.0, 1.0)):
        """Cuadrilátero con una región del atlas: pts = abajo izq., abajo der., arriba der., arriba izq. según se mira."""
        u0, v0, u1, v1 = atlas.uv(reg)
        u0, u1 = u0 + (u1 - u0) * trozo[0], u0 + (u1 - u0) * trozo[1]
        c = (tono, tono, tono, 1.0) if tinte is None else shade(lin(tinte), tono)
        n = (self.R @ Vector(want)).normalized()
        oface(self.rotulos(), [self.M @ Vector(p) for p in pts], c, n, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])

    def persona(self, x, y, h=0.0, ang=0.0, lod=0, sentada=False):
        """Muñeco de 0,8 m: piernas, camisa, cabeza y a veces los brazos en alto."""
        c = lin(R.choice(rotulos.atlas_ropa))
        pant = lin(R.choice([0x2b3550, 0x3a3f46, 0x6a5a44, 0x8a7a5a]))
        piel, pelo = lin(R.choice([0xf0c4a0, 0xe0a880, 0xc68a60])), lin(R.choice([0x2a1c14, 0x5a3a20, 0x1a1a1a, 0xf4f4f0, 0xc0281e]))
        e = R.uniform(0.92, 1.1)
        z = h - (0.26 if sentada else 0)
        self.tubo(x, y, [(0, 0.085, pant), (0.36 * e, 0.1, pant), (0.36 * e, 0.105, c), (0.58 * e, 0.115, c), (0.68 * e, 0, c)], 4, lod, False, ang + PI / 4, 1.0, z)
        self.tubo(x, y, [(0.61 * e, 0.0, piel), (0.72 * e, 0.088, piel), (0.735 * e, 0.09, pelo), (0.84 * e, 0.0, pelo)], 4, lod, False, ang + PI / 4, 1.0, z)
        if R.random() < 0.34:
            q = Vector((math.cos(ang), math.sin(ang), 0))
            for g in ((-1, 1) if R.random() < 0.6 else (1,)):
                o = Vector((x, y, z + 0.54 * e)) + q * 0.09 * g
                self.viga(o, o + q * 0.14 * g + UP * 0.3, 0.028, piel, lod, 3)

    def gente(self, x, y, n=5, ang=0.0, h=0.0, g=None, lod=None):
        for k in range(n):
            u, v = (k - (n - 1) / 2) * 0.36 + R.uniform(-0.05, 0.05), R.uniform(-0.1, 0.1)
            self.persona(x + u * math.cos(ang) - v * math.sin(ang), y + u * math.sin(ang) + v * math.cos(ang), h, R.uniform(-0.5, 0.5) + ang,
                         (1 if (k + self.k) % 5 else 0) if lod is None else lod)


N.Sitio = Sitio  # marco() y las piezas compartidas crean sitios de esta clase
rotulos.atlas_ropa = atlas.ROPA


# ---------- vegetación ----------
def olivo(s, h=2.2, lod=0, x=0.0, y=0.0, lejos=False, copas=2):
    c = jit(R, lin(R.choice(OLIVOS)), 0.12)
    o = shade(c, 0.6)
    if lejos:
        s.tubo(x, y, [(0.04 * h, 0.24 * h, o), (0.42 * h, 0.44 * h, c), (0.78 * h, 0.32 * h, shade(c, 1.08)), (0.95 * h, 0, shade(c, 1.15))], 5, lod, False, R.random() * 6)
        return
    s.tubo(x, y, [(0, 0.09 * h, 0x6a5a48), (0.45 * h, 0.05 * h, 0x7a6a58)], 3, lod, False)
    for k in range(copas):
        t = k * 2.6 + s.ang * 3
        d = 0.24 * h * (k > 0)
        s.tubo(x + d * math.cos(t), y + d * math.sin(t), [(0.34 * h, 0.17 * h, o), (0.58 * h + 0.06 * k, 0.37 * h, c), (0.84 * h, 0.24 * h, c), (0.97 * h, 0, shade(c, 1.15))], 6 - k, lod, False, t)


def cipres(s, h=4.0, lod=0, x=0.0, y=0.0):
    c = jit(R, lin(R.choice([0x2f5030, 0x37582f, 0x294829])), 0.12)
    r = h * 0.105
    s.tubo(x, y, [(0.04 * h, r * 0.6, shade(c, 0.6)), (0.3 * h, r, c), (0.68 * h, r * 0.72, shade(c, 1.08)), (h, 0, shade(c, 1.25))], 5, lod, False, R.random() * 6)


def pino(s, h=4.6, lod=0, x=0.0, y=0.0):
    """Pino piñonero: tronco inclinado y copa de sombrilla."""
    c = jit(R, lin(R.choice([0x4f7034, 0x5b7a38, 0x466a2f])), 0.1)
    r, dx = h * R.uniform(0.34, 0.42), R.uniform(-0.05, 0.05) * h
    s.viga((x, y, 0), (x + dx, y, h * 0.8), 0.035 * h, 0x8a5a38, lod, 3)
    s.tubo(x + dx, y, [(h * 0.68, r * 0.25, shade(c, 0.5)), (h * 0.77, r, shade(c, 0.82)), (h * 0.9, r * 0.82, c), (h * 1.02, 0, shade(c, 1.2))], 7, lod, False, R.random())


def chopo(s, h=5.5, lod=0, x=0.0, y=0.0):
    c = jit(R, lin(R.choice([0xe0a832, 0xd0962e, 0xecbc4a, 0xc9a23a])), 0.1)
    s.tubo(x, y, [(0, 0.02 * h, 0xb8a890), (0.3 * h, 0.014 * h, 0xb8a890)], 4, lod, False)
    s.tubo(x, y, [(0.18 * h, 0.05 * h, shade(c, 0.62)), (0.42 * h, 0.14 * h, shade(c, 0.9)), (0.72 * h, 0.11 * h, c), (h, 0, shade(c, 1.2))], 6, lod, False, R.random() * 6)


def palmera(s, h=4.6, lod=0, x=0.0, y=0.0):
    s.tubo(x, y, [(0, 0.17, 0x6a4a30), (h * 0.5, 0.11, 0x8a6440), (h, 0.13, 0x9a7448)], 6, lod, False)
    for k in range(9):
        t = 2 * PI * k / 9 + 0.2 * (k % 2)
        d, w = Vector((math.cos(t), math.sin(t), 0)), Vector((-math.sin(t), math.cos(t), 0)) * 0.2
        o = Vector((x, y, h))
        p1, p2 = o + d * 0.85 + UP * (0.42 - 0.2 * (k % 2)), o + d * 1.65 + UP * (-0.25 - 0.3 * (k % 2))
        c = 0x5f8a34 if k % 2 else 0x4f7a30
        for g in (1, -1):
            s.cara([o - w * 0.4, p1 - w, p1 + w, o + w * 0.4], shade(lin(c), 1.0 if g > 0 else 0.55), (0, 0, g), lod)
            s.cara([p1 - w, p2, p1 + w], shade(lin(c), 0.95 if g > 0 else 0.5), (d.x * 0.4, d.y * 0.4, g), lod)


def chumbera(s, r=0.5, lod=0, x=0.0, y=0.0):
    """Chumbera: palas planas apiladas con higos."""
    for k in range(4):
        t = R.random() * 6
        z, q = (0.0 if k < 3 else r * 0.85), r * R.uniform(0.5, 0.62)
        px, py = x + (k - 1) * r * 0.55 if k < 3 else x + 0.1 * r, y + R.uniform(-0.12, 0.12)
        c = jit(R, lin(0x6f9040), 0.14)
        s.tubo(px, py, [(0, 0.04, shade(c, 0.6)), (q, q * 0.62, c), (q * 1.75, 0, shade(c, 1.1))], 4, lod, False, t, 0.35, z)


def agave(s, r=0.5, lod=0, x=0.0, y=0.0):
    for k in range(8):
        t = 2 * PI * k / 8 + 0.3
        d, w = Vector((math.cos(t), math.sin(t), 0)), Vector((-math.sin(t), math.cos(t), 0)) * r * 0.16
        o, p = Vector((x, y, 0.02)), Vector((x, y, 0)) + d * r * (1 if k % 2 else 0.7) + UP * r * (0.75 if k % 2 else 1.1)
        for g in (1, -1):
            s.cara([o - w, o + w, p], shade(lin(0x7fa08a), 1.1 if g > 0 else 0.6), (-d.x * g, -d.y * g, 0.8 * g), lod)


def mata(s, x, y, r, col, lod=0, flor=None):
    c = jit(R, lin(col), 0.14)
    s.tubo(x, y, [(0, r * 0.75, shade(c, 0.6)), (r * 0.5, r, c), (r * 0.95, 0, lin(flor) if flor else shade(c, 1.2))], 5, lod, False, R.random() * 6)


def girasol(s, x, y, h=0.85, lod=0):
    s.viga((x, y, 0), (x, y, h), 0.025, 0x6f8f38, lod, 3)
    q = s.hijo(x, y, R.uniform(-0.25, 0.25), h)
    q.cara([(0.17 * math.cos(2 * PI * k / 7), 0.03, 0.17 * math.sin(2 * PI * k / 7)) for k in range(7)], 0xf5b81e, (0, 1, 0.2), lod, False)
    q.cara([(0.075 * math.cos(2 * PI * k / 5), 0.045, 0.075 * math.sin(2 * PI * k / 5)) for k in range(5)], 0x4a2a14, (0, 1, 0.2), lod, False)
    q.cara([(0.17 * math.cos(2 * PI * k / 5), 0.0, 0.17 * math.sin(2 * PI * k / 5)) for k in range(5)], 0xd8a428, (0, -1, 0), lod, False)


# ---------- piezas menudas ----------
def neumaticos(s, col, pisos=2, x=0.0, y=0.0, lod=0):
    """Pila de neumáticos de verdad: perfil abombado, normales suaves y hueco arriba."""
    g, n, w = lin(0x33353b), lin(0x101114), lin(col)
    an = []
    for k in range(pisos):
        z, c = 0.21 * k, w if k == pisos - 1 else g
        an += [(z, 0.235, n), (z + 0.055, 0.285, c), (z + 0.155, 0.285, c)]
    s.tubo(x, y, an + [(0.21 * pisos, 0.21, n)], 9, lod, True, s.ang)


def rueda(s, x, y, r, w, lod=0, n=8):
    """Rueda con el eje a lo largo de y local."""
    q = s.hijo(x, y)
    q.M = q.M @ Matrix.Translation(Vector((0, w / 2, r))) @ Matrix.Rotation(PI / 2, 4, 'X')
    q.R = q.M.to_3x3()
    q.tubo(0, 0, [(0, 0, 0x8a8e94), (0, r, 0x17181b), (w, r, 0x17181b), (w, 0, 0x8a8e94)], n, lod)


def kart(s, col, piloto=True, lod=0):
    """Kart de 1,3 m: bandeja, pontones, morro, asiento, volante, cuatro ruedas y su piloto con casco."""
    s.caja(-0.55, 0.5, -0.2, 0.2, 0.07, 0.13, 0x2a2d33, lod, lados='nsew')
    for g in (-1, 1):
        s.caja(-0.28, 0.24, 0.24 if g > 0 else -0.4, 0.4 if g > 0 else -0.24, 0.07, 0.24, col, lod)
        rueda(s, -0.46, 0.36 * g, 0.15, 0.17, lod, 6), rueda(s, 0.42, 0.34 * g, 0.125, 0.13, lod, 6)
    s.cara([(0.36, -0.26, 0.24), (0.68, -0.2, 0.08), (0.68, 0.2, 0.08), (0.36, 0.26, 0.24)], col, (0.4, 0, 1), lod)
    s.cara([(0.36, -0.26, 0.24), (0.36, 0.26, 0.24), (0.16, 0.14, 0.4), (0.16, -0.14, 0.4)], BLANCO, (-0.3, 0, 1), lod)
    s.caja(-0.36, -0.3, -0.15, 0.15, 0.13, 0.46, OSCURO, lod)
    if piloto:
        c = lin(R.choice(FIESTA))
        s.tubo(-0.17, 0, [(0.13, 0.14, c), (0.42, 0.15, c), (0.5, 0.05, c)], 4, lod, False)
        s.tubo(-0.15, 0, [(0.47, 0.07, BLANCO), (0.57, 0.12, 0x1a2230), (0.68, 0.1, col), (0.74, 0, col)], 5, lod, False)


def sombrilla(s, x, y, col, h=1.6, r=0.95, lod=0, mesa=True):
    s.viga((x, y, 0), (x, y, h), 0.03, 0xe8e2d4, lod)
    q = s.hijo(x, y)
    for k in range(8):
        t0, t1 = 2 * PI * k / 8, 2 * PI * (k + 1) / 8
        p, p1 = (r * math.cos(t0), r * math.sin(t0), h - 0.05), (r * math.cos(t1), r * math.sin(t1), h - 0.05)
        c = col if k % 2 else BLANCO
        tm = (t0 + t1) / 2
        q.cara([p, p1, (0, 0, h + 0.38)], c, (math.cos(tm), math.sin(tm), 1.6), lod)
        if k % 2:
            q.cara([p1, p, (0, 0, h + 0.36)], shade(lin(col), 0.45), (0, 0, -1), lod, False)
    if mesa:
        s.tubo(x, y, [(0.0, 0.05, ACERO), (0.4, 0.05, ACERO), (0.4, 0.36, 0xe8dcc4), (0.44, 0.36, 0xe8dcc4)], 7, lod)
        for k in range(3):
            t = k * 2.1 + x
            s.caja(x + 0.6 * math.cos(t) - 0.11, x + 0.6 * math.cos(t) + 0.11, y + 0.6 * math.sin(t) - 0.11, y + 0.6 * math.sin(t) + 0.11, 0, 0.26, MADERA, 1)


def bombillas(s, a, b, alto, n=9, postes=True, comba=0.5):
    """Guirnalda de bombillas encendidas y farolillos entre dos postes."""
    a, b = Vector(a), Vector(b)
    pts = [a.lerp(b, k / n) + UP * (alto - comba * math.sin(PI * k / n)) for k in range(n + 1)]
    if postes:
        for p in (a, b):
            s.viga(p, p + UP * alto, 0.03, MADERA)
    d = (b - a).normalized()
    nn = (-d.y, d.x, 0)
    for k in range(n):
        if k % 2 == 0:
            s.viga(pts[k], pts[min(n, k + 2)], 0.008, 0x2a2018, 1)
        if k:
            j = R.choice([0, 0, 4, 1, 2, 3, 5])
            s.cartel(f'luz{j}', pts[k] - UP * 0.1, nn, 0.13, 0.17, doble=True)


def pancarta(s, reg, x, y, w, h, z, postes=True):
    s.cartel(reg, (x, y, z), (0, 1, 0), w, h, doble=True)
    if postes:
        for g in (-1, 1):
            s.viga((x + g * w / 2, y, 0), (x + g * w / 2, y, z + h / 2), 0.035, MADERA)


def teja(s, x0, x1, y0, y1, z, alto, col, alero=0.18, hastial=CAL):
    """Tejado a dos aguas de teja árabe (atlas), cumbrera a lo largo de x."""
    ym, m = (y0 + y1) / 2, (y1 - y0) / 2
    for g in (-1, 1):
        ye = ym + g * (m + alero)
        ze = z - alero * alto / m
        P = [(x0 - alero, ye, ze), (x1 + alero, ye, ze), (x1 + alero, ym, z + alto), (x0 - alero, ym, z + alto)]
        n = (s.R @ Vector((0, g * alto, m))).normalized()
        s.lona('teja', P if g < 0 else [P[1], P[0], P[3], P[2]], (0, g * alto, m), lit(n, (1, 1, 1, 1))[0], col)
    for x, g in ((x0, -1), (x1, 1)):
        s.cara([(x, y0, z), (x, y1, z), (x, ym, z + alto)], hastial, (g, 0, 0))


def cubierta4(s, x0, x1, y0, y1, z, alto, col, alero=0.25):
    """Tejado a cuatro aguas de teja."""
    a, b, c, d = x0 - alero, x1 + alero, y0 - alero, y1 + alero
    ym = (c + d) / 2
    r = (d - c) / 2
    for P, w in (([(a, c, z), (b, c, z), (b - r, ym, z + alto), (a + r, ym, z + alto)], (0, -1, 1.2)), ([(b, d, z), (a, d, z), (a + r, ym, z + alto), (b - r, ym, z + alto)], (0, 1, 1.2)),
                 ([(b, c, z), (b, d, z), (b - r, ym, z + alto), (b - r, ym, z + alto)], (1, 0, 1.2)), ([(a, d, z), (a, c, z), (a + r, ym, z + alto), (a + r, ym, z + alto)], (-1, 0, 1.2))):
        n = (s.R @ Vector(w)).normalized()
        if P[2] == P[3]:
            u0, v0, u1, v1 = atlas.uv('teja')
            oface(s.rotulos(), [s.M @ Vector(p) for p in P[:3]], shade(lin(col), lit(n, (1, 1, 1, 1))[0]), n, [(u0, v0), (u1, v0), ((u0 + u1) / 2, v1)])
        else:
            s.lona('teja', P, w, lit(n, (1, 1, 1, 1))[0], col)
    s.cara([(a, c, z - 0.02), (b, c, z - 0.02), (b, d, z - 0.02), (a, d, z - 0.02)], 0x6a4a38, (0, 0, -1), 0, False)


def casita(s, w, d, h, k, col, pie=0.0):
    """Casa encalada con zócalo de color, rejas, geranios y tejado de teja. pie: cuánto baja del suelo (en cuesta)."""
    for y, g in ((d / 2, 1), (-d / 2, -1)):
        s.cartel(f'casa{k}', (0, y, h / 2), (0, g, 0), w, h, tono=1.0 if g > 0 else 0.86)
    for x, g in ((w / 2, 1), (-w / 2, -1)):
        s.cartel(f'casa{k}', (x, 0, h / 2), (g, 0, 0), d, h, (0.0, 0.78), tono=0.92)
    if pie:
        s.caja(-w / 2, w / 2, -d / 2, d / 2, -pie, 0.001, 0xd8c8a8)
    teja(s, -w / 2, w / 2, -d / 2, d / 2, h, d * 0.3, col)


def toldo(s, x0, x1, ya, yb, za, zb, c1, c2=BLANCO, paso=0.95, lod=0, faldon=0.32):
    """Toldo de rayas con comba y faldón de ondas en el borde bajo (ya, za)."""
    n = max(3, round((x1 - x0) / paso))
    ym, zm = (ya + yb) / 2, (za + zb) / 2 - 0.12
    sg = 1 if ya > yb else -1
    for k in range(n):
        a, b = x0 + k * (x1 - x0) / n, x0 + (k + 1) * (x1 - x0) / n
        c = c1 if k % 2 == 0 else c2
        s.cara([(a, ya, za), (b, ya, za), (b, ym, zm), (a, ym, zm)], c, (0, 0.2 * sg, 1), lod)
        s.cara([(a, ym, zm), (b, ym, zm), (b, yb, zb), (a, yb, zb)], c, (0, 0.3 * sg, 1), lod)
        s.cara([(a, ya, za - faldon * 0.55), ((a + b) / 2, ya, za - faldon), (b, ya, za - faldon * 0.55), (b, ya, za), (a, ya, za)], c, (0, sg, 0), lod)
        s.cara([(a, ya, za - faldon * 0.55), ((a + b) / 2, ya, za - faldon), (b, ya, za - faldon * 0.55), (b, ya, za), (a, ya, za)], shade(lin(c), 0.6), (0, -sg, 0), lod)
    for p, q in (((ya, za), (ym, zm)), ((ym, zm), (yb, zb))):  # el revés, liso
        s.cara([(x0, p[0], p[1] - 0.03), (x1, p[0], p[1] - 0.03), (x1, q[0], q[1] - 0.03), (x0, q[0], q[1] - 0.03)], shade(lin(c1), 0.55), (0, 0, -1), lod, False)


# ---------- tribunas ----------
def tendido(P, nombre, s, largo, filas, rayas=None, rotulo=0, anima=None, asiento=ROJO):
    """Tribuna: escalones encalados, asientos de color, público en tramos cortos girados a un lado y a otro (así no canta
    visto de lado), gente de bulto en la baranda y toldo de rayas."""
    pf, ph, z0 = 0.72, 0.42, 0.6
    fondo = 0.4 + filas * pf
    P.reserva(nombre, huella(s, -largo / 2 - 0.3, largo / 2 + 0.3, -fondo - 0.5, 0.12), zona=nombre)
    a, b = -largo / 2, largo / 2
    s.caja(a, b, -0.12, 0.0, 0, z0 + 0.4, CAL, tapa=TEJA)
    nm = max(1, round(largo / 2.6))
    for k in range(nm):
        s.cartel(f'marca{(k * 3 + filas) % 8}', (a + (k + 0.5) * largo / nm, 0.02, 0.5), (0, 1, 0), largo / nm * 0.95, 0.58)
    cols = [asiento, BLANCO, AMARILLO] if asiento != AMARILLO else [AMARILLO, BLANCO, ROJO]
    for k in range(filas):
        y0, y1, z = -0.4 - k * pf, -0.4 - (k + 1) * pf, z0 + k * ph
        s.cara([(a, y0, z), (b, y0, z), (b, y1, z), (a, y1, z)], [0xd8c8a4, 0xcbb992][k % 2], (0, 0, 1))
        s.cara([(a, y1, z), (b, y1, z), (b, y1, z + ph), (a, y1, z + ph)], cols[k % 3], (0, 1, 0))
        x = a + 0.1
        while x < b - 0.9:
            w = 1.28
            if x + w > b:
                break
            if R.random() < 0.94:
                t = R.randrange(28) / 32
                g = (0.42 if (int((x - a) / w) + k) % 2 else -0.42) + R.uniform(-0.1, 0.1)
                q = s
                if anima is not None:
                    q = s.hijo(0, 0)
                    q.rotulos = lambda m=anima[int((x - a) / largo * 6) % 2]: m
                q.cartel(f'grada{R.randrange(3)}', (x + w / 2, y0 - 0.42, z + 0.36), (math.sin(g), math.cos(g), 0), w * 1.06, 0.76, (t, t + 4 / 32))
            x += w
    n3 = int(largo / 0.8)
    for k in range(n3):  # los de primera fila, de bulto, asomados a la baranda
        if R.random() < 0.5:
            s.persona(a + 0.4 + k * 0.8 + R.uniform(-0.15, 0.15), -0.24, z0 - 0.02, 0, 1 if k % 6 else 0)
    zt, yb = z0 + filas * ph, -0.4 - filas * pf
    for x, g in ((a, -1), (b, 1)):
        s.cara([(x, 0, 0), (x, yb, 0), (x, yb, zt), (x, -0.4, z0)], CAL, (g, 0, 0))
        s.cara([(x + 0.01 * g, 0, 0), (x + 0.01 * g, yb, 0), (x + 0.01 * g, yb, 0.35), (x + 0.01 * g, 0, 0.35)], ANIL, (g, 0, 0))
    s.cara([(a, yb, 0), (b, yb, 0), (b, yb, zt + 0.6), (a, yb, zt + 0.6)], CAL, (0, -1, 0))
    s.cara([(a, yb, zt), (b, yb, zt), (b, yb, zt + 0.6), (a, yb, zt + 0.6)], 0xd8cdb8, (0, 1, 0))
    nb = max(2, int(largo // 3))
    for k in range(nb):
        s.cartel('arcos', (a + (k + 0.5) * largo / nb, yb - 0.02, zt * 0.45), (0, -1, 0), largo / nb * 0.98, min(zt * 0.86, 2.2))
    if rayas is not None:
        zr, yf = zt + 1.5, -0.5
        np_ = max(2, round(largo / 4.2))
        for k in range(np_ + 1):
            x = a + 0.1 + k * (largo - 0.2) / np_
            s.viga((x, yb + 0.1, 0), (x, yb + 0.1, zr + 0.7), 0.07, BLANCO, n=4)
            s.viga((x, yf - 0.02, z0), (x, yf - 0.02, zr), 0.035, BLANCO)
            s.viga((x, yb + 0.1, zr + 0.5), (x, yf, zr - 0.25), 0.035, BLANCO, 1)
        toldo(s, a - 0.2, b + 0.2, yf + 0.15, yb - 0.2, zr, zr + 0.75, rayas)
        for k in range(rotulo):
            x = a + (k + 0.5) * largo / rotulo
            s.cartel('burgueno', (x, yf + 0.1, zr + 0.5), (0, 1, 0), min(7.0, largo / rotulo * 0.86), 0.78, doble=True)
        nb = max(2, int(largo // 4))
        for k in range(nb + 1):
            x = a + k * largo / nb
            s.viga((x, yb - 0.1, zr + 0.6), (x, yb - 0.1, zr + 1.9), 0.028, BLANCO)
            s.cartel(f'bandera{k % 4}', (x + 0.45, yb - 0.1, zr + 1.6), (0, 1, 0), 0.85, 0.55, doble=True)


# ---------- relieve ----------
CERROS = {'molinos': (-60.5, 2.5, 13.0, 5.2, 0.42), 'pueblo': (-59.0, -30.5, 15.5, 5.8, 0.2)}  # x, z, radio, alto, meseta


def alto_cerro(c, x, z):
    cx, cz, r, h, m = CERROS[c]
    dx, dz = x - cx, z - cz
    a = math.atan2(dz, dx)
    q = math.hypot(dx, dz) / (r * (1 + 0.05 * math.sin(3 * a + cx) + 0.04 * math.sin(5 * a)))
    if q >= 1:
        return 0.0
    q = max(0.0, (q - m) / (1 - m))
    return h * (1 - q * q * (3 - 2 * q))


def cerro(P, c):
    cx, cz, r, h, _ = CERROS[c]
    n, an = 26, [0, 0.2, 0.4, 0.55, 0.7, 0.85, 1.0]
    a, V = malla('nocast_lomas', 'prado'), []
    for q in an:
        for k in range(n):
            t = 2 * PI * k / n
            rr = r * (1 + 0.05 * math.sin(3 * t + cx) + 0.04 * math.sin(5 * t)) * q
            x, z = cx + rr * math.cos(t), cz + rr * math.sin(t)
            V.append(B((x, z), alto_cerro(c, x, z) - (0.05 if q == 1 else 0)))
    base = len(a.v)
    a.v.extend(V)
    for i in range(len(an) - 1):
        for k in range(n):
            f = (i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k)[1 if i == 0 else 0:]
            p = [V[j] for j in f]
            if (p[1] - p[0]).cross(p[2] - p[0]).z < 0:
                f, p = f[::-1], p[::-1]
            a.f.append(tuple(base + j for j in f))
            a.c.append([lin(0xffe2a8 if q.z > h * 0.75 else 0xf2d8a0 if q.z > 0.4 else 0xffffff) for q in p])
            a.uv.append([(q.x / 8, q.y / 8) for q in p])
    P.reserva(f'cerro {c}', Polygon([(v.x, -v.y) for v in V[-n:]]), zona=f'cerro {c}')


def punto_loma(a, t):
    """Anillo de lomas: a = ángulo, t = 0 (pie) a 1 (cresta) y la falda de detrás hasta 1,35."""
    k = 1 + 0.04 * math.sin(3 * a + 2.1)
    n = 2.7
    c, s = math.cos(a), math.sin(a)
    q = (abs(c) ** n + abs(s) ** n) ** (-1 / n)
    x, z = c * q * (80 + 26 * t) * k, s * q * (64 + 25 * t) * k
    cresta = 9.0 + 3.6 * math.sin(2 * a + 2.4) + 2.4 * math.sin(5 * a + 0.7) + 1.4 * math.sin(9 * a + 1)
    return x, z, max(0.0, cresta * (t * t * (3 - 2 * t) if t < 1 else 1 - (t - 1) * 1.2)) - (0.12 if t == 0 else 0)


def lomas(L, P):
    """Lomas de olivar en hileras, rastrojo y tierra roja, con pinos y cipreses en la cresta."""
    n, ts = 80, [0, 0.3, 0.62, 0.86, 1.0, 1.35]
    a = malla('nocast_lomas', 'prado')

    def punto(k, t):
        x, z, h = punto_loma(2 * PI * k / n, t)
        q = min(1.0, max(0.0, (P.eje.distance(Point(x, z)) - 9) / 13))
        return x, z, h * q * q * (3 - 2 * q) - (0.12 if q < 0.05 else 0)

    V = [[punto(k, t) for t in ts] for k in range(n)]
    base, m = len(a.v), len(ts)
    for fila in V:
        a.v.extend(B((x, z), h) for x, z, h in fila)
    trozo = lambda k: int(k * 13 // n) % 13
    TONOS = [0xffe0a0, 0xe8b078, 0xf4e0a0, 0xe0a070, 0xd8d090]
    for k in range(n):
        for j in range(m - 1):
            f = (base + k * m + j, base + ((k + 1) % n) * m + j, base + ((k + 1) % n) * m + j + 1, base + k * m + j + 1)
            p = [a.v[q] for q in f]
            if (p[1] - p[0]).cross(p[2] - p[0]).z < 0:
                f, p = f[::-1], p[::-1]
            c = lin(TONOS[trozo(k) % 5]) if j else lin(0xf6e8bc)
            a.f.append(f), a.c.append([shade(c, [1, 0.98, 0.9, 0.82, 0.8, 0.7][(q - base) % m]) for q in f])
            a.uv.append([(q.x / 8, q.y / 8) for q in p])

    def suelo(k, t):
        k0, fr = int(k) % n, k - int(k)
        j = max(q for q in range(m - 1) if ts[q] <= t)
        ft = (t - ts[j]) / (ts[j + 1] - ts[j])
        A, C = V[k0], V[(k0 + 1) % n]
        return [((A[j][q] * (1 - fr) + C[j][q] * fr) * (1 - ft) + (A[j + 1][q] * (1 - fr) + C[j + 1][q] * fr) * ft) for q in range(3)]

    puestos = 0
    for fila in range(8):  # olivar: hileras que siguen la ladera
        t = 0.1 + fila * 0.1
        for i in range(66):
            k = i * n / 66 + (fila % 2) * 0.25
            if trozo(k) % 5 in (0, 2) and fila < 7:
                continue
            x, z, h = suelo(k + R.uniform(-0.08, 0.08), t)
            if P.eje.distance(Point(x, z)) < 8 or (R.random() < 0.3 and fila > 5):
                continue
            lod = (i + fila * 3) % 10 > 0
            g = int(k / n * (2 if lod else 4))
            ac = 2 * PI * (g + 0.5) / (2 if lod else 4)
            q = Sitio(x, z, R.random() * 6, h - 0.15, acc=malla(f'nocast_lod1_monte{g}' if lod else f'nocast_monte{g}', 'mate', (0, 70 * math.sin(ac)) if lod else (85 * math.cos(ac), 70 * math.sin(ac))))
            olivo(q, R.uniform(2.7, 3.5), 0, lejos=True)
            puestos += 1
    for i in range(90):  # cresta: pinos piñoneros, cipreses y chopos
        k, t = R.random() * n, R.uniform(0.84, 1.04)
        x, z, h = suelo(k, t)
        if P.eje.distance(Point(x, z)) < 9:
            continue
        lod = i % 5 > 0
        g = int(k / n * (2 if lod else 4))
        q = Sitio(x, z, 0, h - 0.2, acc=malla(f'nocast_lod1_monte{g}' if lod else f'nocast_monte{g}', 'mate', (0, 0)))
        [pino, cipres, cipres][i % 3 if i % 7 else 0](q, R.uniform(5.0, 7.5))
    print(f'  olivos de las lomas {puestos}')


# ---------- zonas ----------
def recta(L, P):
    """Lo que se ve al salir: boxes a la izquierda, mediana con flores y banderas, y la gran tribuna de sol y sombra."""
    crowd = [malla('nocast_anim_crowd_a', 'atlas', (-6, -5)), malla('nocast_anim_crowd_b', 'atlas', (-10, -5))]
    tendido(P, 'tribuna principal', marco(L, 374, 1, 5.1), 17.0, 7, ROJO, 2, crowd, ROJO)
    # mediana entre las dos rectas: macetones encalados con geranios, setos y mástiles
    atras = np.array(L.center[320:480])
    k = 0
    for i in range(2, 92, 5):
        c = L.center[i]
        o = atras[int(np.argmin(np.hypot(*(atras - c).T)))]
        p = (c + o) / 2
        t = L.tangent(i)
        s = Sitio(p[0], p[1], math.atan2(-t[1], t[0]))
        g = huella(s, -0.5, 0.5, -0.2, 0.2)
        if not P.cabe(g, 0.6, 0.05):
            continue
        P.reserva('mediana', g, False)
        if k % 3 == 2:
            s.viga((0, 0, 0), (0, 0, 3.0), 0.03, BLANCO, n=4)
            s.cartel(['bandera0', 'cuadros', 'bandera3'][k // 3 % 3], (0.48, 0, 2.6), (0, 1, 0), 0.9, 0.6, doble=True)
            neumaticos(s, BLANCO if k % 2 else ROJO)
        else:
            s.caja(-0.48, 0.48, -0.17, 0.17, 0, 0.36, CAL, tapa=0x5a3a24)
            for g in (-1, 1):
                s.cartel('azulejo', (0, 0.172 * g, 0.19), (0, g, 0), 0.94, 0.18)
            for j in range(4):
                mata(s, -0.34 + j * 0.23, 0, 0.17, 0x4f7a34, j % 4 > 0, R.choice([0xe0303a, 0xf06aa0, 0xf4f4f0]))
        k += 1


def boxes(L, P):
    """Boxes de cal y teja con arcos, terraza con toldos, torre del reloj y muro de azulejo."""
    pit = L.pit
    i = 74
    t = pit[i + 6] - pit[i - 6]
    t = t / np.linalg.norm(t)
    nn = np.array([-t[1], t[0]])
    if L.dist_to_center(*(pit[i] + nn)) < L.dist_to_center(*pit[i]):
        nn = -nn
    p = pit[i] + nn * 1.75
    s = Sitio(p[0], p[1], math.atan2(nn[0], nn[1]))  # +y local = hacia la pista
    n, w, d, h = 9, 2.3, 3.6, 2.2
    a, b = -n * w / 2, n * w / 2
    P.reserva('boxes', huella(s, a - 0.1, b + 0.1, -d, 0), zona='boxes')
    s.caja(a, b, -d, 0, 0, h, CAL, lados='sew')
    for k in range(n):
        x = a + (k + 0.5) * w
        s.cartel(f'garaje{k % 3}', (x, 0, h / 2), (0, 1, 0), w, h)
        s.cartel(f'casa{k % 3}', (x, -d - 0.02, h / 2), (0, -1, 0), w, h)
    s.caja(a - 0.1, b + 0.1, -d - 0.1, 0.55, h, h + 0.14, TEJA, tapa=0xd8b088, base=True)
    s.cartel('burgueno', (a + 7.2, 0.58, h + 0.42), (0, 1, 0), 7.4, 0.62, doble=True)
    for k in range(int((b - a) / 0.9)):  # pretil de la terraza, calado
        x = a + 0.45 + k * 0.9
        if not a + 3.4 < x < a + 11:
            s.caja(x - 0.3, x + 0.3, 0.38, 0.5, h + 0.14, h + 0.55, CAL, tapa=TEJA)
    # planta alta con teja y terraza con toldo de rayas, mesas y gente
    s.caja(a + 0.4, a + 8.0, -d + 0.1, -1.4, h + 0.14, h + 1.75, CAL)
    s.cartel('ventanas', (a + 4.2, -1.38, h + 0.95), (0, 1, 0), 7.5, 1.35), s.cartel('ventanas', (a + 4.2, -d + 0.08, h + 0.95), (0, -1, 0), 7.5, 1.35)
    teja(s, a + 0.4, a + 8.0, -d + 0.1, -1.4, h + 1.75, 0.75, TEJAS[0])
    toldo(s, a + 9.2, b - 0.6, 0.35, -2.6, h + 1.75, h + 2.2, AMARILLO, BLANCO, 0.75)
    for k in range(4):
        x = a + 9.3 + k * (b - a - 10.1) / 3
        s.viga((x, 0.3, h + 0.14), (x, 0.3, h + 1.75), 0.03, BLANCO), s.viga((x, -2.55, h + 0.14), (x, -2.55, h + 2.2), 0.03, BLANCO)
    for k in range(6):
        s.gente(a + 1.6 + k * 3.3, 0.15, 4, h=h + 0.14)
    for k in range(3):
        s.gente(a + 11 + k * 2.6, -1.3, 3, h=h + 0.14)
        s.tubo(a + 11 + k * 2.6, -1.8, [(0, 0.05, ACERO), (0.4, 0.05, ACERO), (0.4, 0.35, 0xe8dcc4)], 7, 1, True, 0, 1, h + 0.14)
    # torre del reloj
    q = s.hijo(b + 1.35, -1.8)
    P.reserva('torre', huella(q, -1.15, 1.15, -1.15, 1.15), zona='boxes')
    q.caja(-0.95, 0.95, -0.95, 0.95, 0, 4.4, CAL)
    q.caja(-1.05, 1.05, -1.05, 1.05, 4.4, 4.6, TEJA, base=True), q.caja(-0.85, 0.85, -0.85, 0.85, 4.6, 5.9, CAL)
    cubierta4(q, -0.85, 0.85, -0.85, 0.85, 5.9, 1.15, TEJAS[1])
    for g in ((0, 1, 0), (0, -1, 0), (1, 0, 0), (-1, 0, 0)):
        c = Vector(g)
        q.cartel('ventanas', c * 0.87 + UP * 5.25, g, 1.5, 0.95, (0.25, 0.5))
        q.cartel('azulejo', c * 0.965 + UP * 0.35, g, 1.9, 0.5)
        q.cartel('taquilla', c * 0.965 + UP * 3.7, g, 1.7, 0.62)
        lado = Vector((-g[1], g[0], 0))
        o = c * 0.97 + UP * 2.6
        q.cara([o + lado * 0.52 * math.cos(2 * PI * k / 10) + UP * 0.52 * math.sin(2 * PI * k / 10) for k in range(10)], BLANCO, g, 0, False)
        q.viga(o + c * 0.02, o + c * 0.02 + UP * 0.4, 0.03, OSCURO), q.viga(o + c * 0.02, o + c * 0.02 + lado * 0.27, 0.03, OSCURO)
    q.viga((0, 0, 7.0), (0, 0, 8.5), 0.035, OSCURO), q.cartel('bandera0', (0.5, 0, 8.2), (0, 1, 0), 1.0, 0.62, doble=True)
    # muro entre la pista y la calle de boxes: cal, azulejo y albardilla de teja
    m = malla('vis_z0', 'mate', SECTORES[0])
    ro = Sitio(0, 0)
    ro.k = 0
    for i in range(8, len(pit) - 14, 7):
        p, q2 = pit[i], pit[i + 7]
        t = (q2 - p) / np.linalg.norm(q2 - p)
        v = np.array([-t[1], t[0]])
        if L.dist_to_center(*(p + v)) > L.dist_to_center(*p):
            v = -v
        for g in (1, -1):
            o = v * (1.12 + 0.07 * g)
            z = Vector((v[0], -v[1], 0)) * g
            oface(m, [B(p + o), B(q2 + o), B(q2 + o, 0.56), B(p + o, 0.56)], lit(z, lin(CAL)), z)
            o = v * (1.12 + 0.075 * g)
            c = B((p + q2) / 2 + o, 0.3)
            ro.cartel('azulejo', c, z, float(np.linalg.norm(q2 - p)), 0.3)
        oface(m, [B(p + v * 1.24, 0.56), B(q2 + v * 1.24, 0.56), B(q2 + v, 0.6), B(p + v, 0.6)], lin(TEJA), UP)
    # en la calle de boxes: karts listos para salir, con su mecánico
    for k, j in enumerate((36, 52, 68, 84, 100, 116)):
        t = pit[j + 2] - pit[j - 2]
        q = Sitio(*(pit[j] - v * 0.25), math.atan2(-t[1], t[0]) + PI)
        kart(q, FIESTA[k % 7], k % 2 == 0, k % 3 > 0)
        P.cosas.append(('kart', huella(q, -0.6, 0.7, -0.45, 0.45)))
        q.persona(0.1, -0.75 if k % 2 else 0.75, 0, 0.4)
    return s


def paddock(L, P, s):
    """Detrás de boxes: tráileres, carpas, podio, exposición de karts, neumáticos y la grúa que sujeta la pantalla."""
    for k in range(4):
        q = s.hijo(-9.5 + k * 5.6, -9.4 - 0.4 * (k % 2), PI)
        P.reserva(f'tráiler {k}', huella(q, -2.05, 2.8, -0.6, 0.6), zona='paddock')
        camion(q, k % 3)
    for k in range(1, 7):
        q = s.hijo(-10.6 + k * 2.55, -6.4)
        P.reserva(f'carpa {k}', huella(q, -0.95, 0.95, -1.0, 1.0), zona='paddock')
        carpa(q, 1.8, 1.9, 1.3, FIESTA[k % 7], 0.6)
        if k % 2:
            kart(q.hijo(0, -0.1, PI / 2), FIESTA[(k + 2) % 7], False, 1)
        q.gente(0, 1.0, 2, lod=1)
    # podio con sus tres y la copa
    q = s.hijo(9.4, -6.9, 0)
    P.reserva('podio', huella(q, -1.7, 1.7, -1.2, 1.4), zona='paddock')
    q.caja(-1.65, 1.65, -1.1, 1.3, 0, 0.16, ANIL)
    q.cartel('burgueno', (0, -1.0, 1.75), (0, 1, 0), 3.3, 0.6, doble=True)
    for g in (-1, 1):
        q.viga((g * 1.6, -1.02, 0), (g * 1.6, -1.02, 2.1), 0.045, ACERO)
    for x, h, k in ((0, 0.6, 1), (-1.0, 0.42, 2), (1.0, 0.3, 3)):
        q.caja(x - 0.48, x + 0.48, -0.6, 0.2, 0.16, 0.16 + h, BLANCO)
        q.cartel(f'num{k}', (x, 0.21, 0.16 + h / 2), (0, 1, 0), 0.36, min(0.34, h * 0.9))
        q.persona(x, -0.2, 0.16 + h, 0)
    # grúa con la pantalla gigante colgada: se ve por encima de los boxes
    q = s.hijo(-13.6, -5.6, 0.35)
    P.reserva('grúa', huella(q, -1.6, 3.4, -1.0, 1.0), zona='paddock')
    grua(q)


def grua(q):
    q.caja(-1.5, 3.3, -0.62, 0.62, 0.32, 0.72, AMARILLO)
    for x in (-0.9, 0.1, 1.9, 2.8):
        for y in (-0.55, 0.55):
            rueda(q, x, y, 0.27, 0.24)
    q.caja(2.4, 3.3, -0.58, 0.58, 0.72, 1.5, AMARILLO)
    q.cartel('ventanas', (2.85, 0.6, 1.15), (0, 1, 0), 0.8, 0.5, (0.0, 0.12)), q.cartel('ventanas', (2.85, -0.6, 1.15), (0, -1, 0), 0.8, 0.5, (0.0, 0.12))
    q.caja(-0.9, 0.5, -0.5, 0.5, 0.72, 1.35, 0x3a3f46)
    o, p = Vector((-0.4, 0, 1.2)), Vector((3.4, 0, 8.6))
    for g in (-0.14, 0.14):
        q.viga(o + Vector((0, g, 0)), p + Vector((0, g, 0)), 0.05, AMARILLO, n=4)
        q.viga(o + Vector((-0.3, g, 0.15)), p + Vector((-0.12, g, 0.05)), 0.04, AMARILLO, n=4)
    for k in range(9):
        a, b = o.lerp(p, k / 9), o.lerp(p, (k + 1) / 9)
        q.viga(a + Vector((0, 0.14, 0)), b + Vector((-0.2, 0.14, 0.1)), 0.02, AMARILLO, 1), q.viga(a + Vector((-0.2, -0.14, 0.1)), b + Vector((0, -0.14, 0)), 0.02, AMARILLO, 1)
    q.viga(p, p - UP * 1.4, 0.02, OSCURO)
    for g in (-1.7, 1.7):
        q.viga(p - UP * 1.4, Vector((3.4 + g, 0, 6.5)), 0.02, OSCURO)
    q.caja(1.4, 5.4, -0.14, 0.14, 4.2, 6.5, OSCURO, base=True)
    q.cartel('pantalla1', (3.4, 0.16, 5.35), (0, 1, 0), 3.8, 2.14), q.cartel('pantalla0', (3.4, -0.16, 5.35), (0, -1, 0), 3.8, 2.14)


def edificio(L, P):
    """Edificio principal: soportal de arcos, terraza de bar, rótulo KARTING en la azotea, palmeras y arriates."""
    s = Sitio(1.5, -31.0, PI)
    w, d, h = 15.0, 5.4, 4.2
    P.reserva('edificio principal', huella(s, -w / 2 - 0.4, w / 2 + 0.4, -d / 2 - 0.4, d / 2 + 1.5), zona='edificio')
    y = d / 2
    s.caja(-w / 2, w / 2, -y, y, 0, h, CAL)
    s.cara([(-w / 2, y + 0.01, 0), (w / 2, y + 0.01, 0), (w / 2, y + 0.01, 0.35), (-w / 2, y + 0.01, 0.35)], ANIL, (0, 1, 0))
    for g in (1, -1):
        for k in range(3):
            s.cartel('ventanas', (-5 + k * 5, (y + 0.02) * g, 3.1), (0, g, 0), 4.6, 1.2)
        for x in (-1, 1):
            s.cartel('ventanas', (x * (w / 2 + 0.02), 0, 3.1), (x, 0, 0), 4.6, 1.2)
    for k in range(5):
        s.cartel(['casa0', 'casa1', 'casa2'][k % 3], (-6 + k * 3, y + 0.03, 1.05), (0, 1, 0), 2.7, 2.1)
    # soportal
    for k in range(7):
        x = -w / 2 + 0.25 + k * (w - 0.5) / 6
        s.caja(x - 0.16, x + 0.16, y + 1.0, y + 1.32, 0, 1.75, CAL)
    s.caja(-w / 2, w / 2, y + 1.0, y + 1.32, 1.75, 2.1, CAL, base=True)
    s.lona('teja', [(w / 2 + 0.2, y + 1.55, 2.0), (-w / 2 - 0.2, y + 1.55, 2.0), (-w / 2 - 0.2, y, 2.55), (w / 2 + 0.2, y, 2.55)], (0, 0.4, 1), 1.0, TEJAS[0])
    s.cara([(-w / 2, y, 2.4), (w / 2, y, 2.4), (w / 2, y + 1.5, 1.98), (-w / 2, y + 1.5, 1.98)], 0x7a5a40, (0, 0, -1), 0, False)
    cubierta4(s, -w / 2, w / 2, -y, y, h, 1.7, TEJAS[1], 0.4)
    # torreón con reloj y el rótulo grande
    s.caja(-1.6, 1.6, y - 2.4, y + 0.25, h - 0.2, h + 2.0, CAL)
    s.cartel('karting', (0, y + 0.28, h + 0.95), (0, 1, 0), 3.1, 1.15)
    cubierta4(s, -1.6, 1.6, y - 2.4, y + 0.25, h + 2.0, 0.9, TEJAS[0])
    s.cartel('burgueno', (0, y + 0.3, h - 0.15), (0, 1, 0), 7.4, 0.8)
    s.viga((0, y - 1, h + 2.8), (0, y - 1, h + 4.6), 0.035, OSCURO), s.cartel('bandera0', (0.65, y - 1, h + 4.2), (0, 1, 0), 1.3, 0.8, doble=True)
    # terraza
    g = huella(s, -w / 2 - 1, w / 2 + 1, y + 1.6, y + 6.4)
    P.reserva('terraza', g, zona='edificio')
    capa('nocast_floor_grava', 'grava', [g.buffer(0.4)], 0.022, 0xe0a878, 3.0)
    for k in range(10):
        sombrilla(s, -6.8 + (k % 5) * 3.3 + 0.9 * (k // 5), y + 2.9 + 2.1 * (k // 5), FIESTA[k % 4], lod=k // 5)
        s.gente(-6.2 + (k % 5) * 3.3 + 0.9 * (k // 5), y + 2.3 + 2.1 * (k // 5), 2, 0.5)
    for k in range(4):
        x = -w / 2 - 0.6 + k * (w + 1.2) / 4
        bombillas(s, (x, y + 6.2, 0), (x + (w + 1.2) / 4, y + 6.2, 0), 2.3, 8)
        bombillas(s, (x, y + 1.5, 0), (x + (w + 1.2) / 4, y + 6.2, 0), 2.3, 8, False)
    for x in (-w / 2 - 1.9, w / 2 + 1.9):
        for yy in (y + 5.0, y + 0.6):
            q = s.hijo(x, yy)
            P.reserva('palmera', huella(q, -0.5, 0.5, -0.5, 0.5), zona='edificio')
            q.tubo(0, 0, [(0, 0.5, CAL), (0.3, 0.5, CAL), (0.3, 0.4, 0x6a4a30)], 8)
            palmera(q, 5.0 + 0.5 * (yy > 4))


def nave(L, P):
    """Nave gris con marquesina: alquiler de karts, con los karts aparcados debajo y en batería."""
    s = Sitio(-27.5, -29.5, PI)
    w, d, h = 15.0, 6.0, 3.0
    P.reserva('nave', huella(s, -w / 2 - 0.2, w / 2 + 0.2, -d / 2 - 0.2, d / 2 + 2.7), zona='nave')
    s.caja(-w / 2, w / 2, -d / 2, d / 2, 0, h, 0xa6abb0)
    s.tejado(-w / 2, w / 2, -d / 2, d / 2, h, 1.1, 0x868d94, 0.25, hastial=0x9ea4aa)
    for k in range(9):  # nervios de la chapa
        s.viga((-w / 2 + k * w / 8, -d / 2 - 0.2, h - 0.05), (-w / 2 + k * w / 8, 0, h + 1.13), 0.03, 0x767d84, 1), s.viga((-w / 2 + k * w / 8, d / 2 + 0.2, h - 0.05), (-w / 2 + k * w / 8, 0, h + 1.13), 0.03, 0x767d84, 1)
    y = d / 2
    for k in range(5):
        x = -6 + k * 3
        s.cartel(f'garaje{k % 3}', (x, y + 0.02, 1.05), (0, 1, 0), 2.6, 2.1)
        s.cartel(f'garaje{(k + 1) % 3}', (x, -y - 0.02, 1.05), (0, -1, 0), 2.6, 2.1)
    s.caja(-w / 2, w / 2, y, y + 2.6, 2.3, 2.48, ROJO, tapa=0xd9dde0, base=True)
    s.cartel('karting', (-3.8, y + 2.62, 2.72), (0, 1, 0), 3.4, 0.9, doble=True), s.cartel('puesto6', (4.0, y + 2.62, 2.7), (0, 1, 0), 2.4, 0.75, doble=True)
    for k in range(6):
        s.viga((-w / 2 + 0.2 + k * (w - 0.4) / 5, y + 2.5, 0), (-w / 2 + 0.2 + k * (w - 0.4) / 5, y + 2.5, 2.3), 0.06, ACERO, n=4)
    for k in range(6):
        kart(s.hijo(-6.1 + k * 2.4, y + 1.4, PI / 2 + 0.25), FIESTA[k % 7], False, k % 3 > 0)
    g = huella(s, -w / 2, w / 2, y + 2.8, y + 6.0)
    P.reserva('explanada', g, False, zona='nave')
    capa('nocast_floor_grava', 'grava', [g.buffer(0.3)], 0.022, 0xd8c0a0, 3.0)
    for k in range(5):
        kart(s.hijo(-6 + k * 2.0, y + 4.6, PI / 2 - 0.2), FIESTA[(k + 3) % 7], k % 2 == 0, 1)
    s.gente(5.3, y + 4.2, 5, 0.3)
    for k in range(5):
        neumaticos(s, [0x33353b, ROJO, BLANCO][k % 3], 3, 4.0 + 0.62 * k, y + 5.6)


def aparcamiento(L, P):
    s = Sitio(-4, -41.5, 0)
    w, d = 26.0, 8.6
    lot = huella(s, -w / 2, w / 2, -d / 2, d / 2)
    P.reserva('aparcamiento', lot, zona='aparcamiento')
    capa('nocast_floor_asfalto', 'asfalto', [lot, caja2d(9.0, -50.5, 12.5, -45.8)], H_VIA, 0xc8c8c8, 4.0)
    for fila, y in enumerate((-3.1, -0.9, 3.1)):
        for k in range(20):
            x = -w / 2 + 0.7 + k * 1.3
            capa('nocast_floor_kerbs_via', 'mate', [huella(s, x - 0.03, x + 0.03, y - 1.05, y + 1.05)], 0.05, 0xf0f0ea)
            if k < 19 and R.random() < 0.85:
                coche(s.hijo(x + 0.65, y + R.uniform(-0.1, 0.1), PI / 2 * R.choice((1, -1)) + R.uniform(-0.04, 0.04), 0.03), R.choice(N.COCHES), (fila + k) % 3 > 0)
    q = Sitio(11.8, -47.4, PI)  # arco hinchable de entrada
    P.reserva('arco', huella(q, -2.6, 2.6, -0.5, 0.5), zona='aparcamiento')
    arco(q, 4.4, 3.0, ROJO, AMARILLO, 'karting')


def arco(s, w, h, c1, c2, reg):
    """Arco hinchable de gajos gordos con su rótulo."""
    n = 12
    pts = [Vector((-w / 2 * math.cos(PI * k / n), 0, h * math.sin(PI * k / n) ** 0.75)) for k in range(n + 1)]
    for k in range(n):
        s.viga(pts[k], pts[k + 1], 0.36, c1 if k % 2 else c2, 0, 6)
    s.cartel(reg, (0, 0.42, h * 0.98), (0, 1, 0), 2.7, 0.75), s.cartel(reg, (0, -0.42, h * 0.98), (0, -1, 0), 2.7, 0.75)


def autovia(L, P):
    """Autovía de dos calzadas con adelfas en la mediana, camiones, pórtico con el panel azul y quitamiedos."""
    x = np.linspace(-172, 172, 60)
    eje = LineString([(a, -54.5 - 0.0009 * a * a + 1.2 * math.sin(a / 23)) for a in x])
    P.eje = eje
    via = eje.buffer(4.6, cap_style=2)
    P.reserva('autovía', via.intersection(caja2d(-125, -95, 125, 75)))
    capa('nocast_floor_asfalto', 'asfalto', [eje.buffer(4.6, cap_style=2).difference(eje.buffer(0.5, cap_style=2))], H_VIA, 0xc4c4c4, 4.0)
    for g in (0.62, 4.35):
        for lado in ('left', 'right'):
            capa('nocast_floor_kerbs_via', 'mate', [eje.parallel_offset(g, lado).buffer(0.06, cap_style=2)], 0.05, 0xf0f0ea)
    d, k = 40.0, 0
    while d < eje.length - 40:
        a, b = eje.interpolate(d), eje.interpolate(d + 1.6)
        t = math.atan2(-(b.y - a.y), b.x - a.x)
        s = Sitio(a.x, a.y, t)
        for g in (-2.5, 2.5):
            capa('nocast_floor_kerbs_via', 'mate', [huella(s, 0, 1.6, g - 0.05, g + 0.05)], 0.05, 0xf0f0ea)
        if abs(a.x) < 88:
            mata(s, 0.4, 0, 0.42, 0x4f7a3a, 1, R.choice([0xf06aa0, 0xf4f4f0, 0xe0303a]))
        for lado in (1, -1):
            for carril in (1.6, 3.4):
                if R.random() < 0.26 and abs(a.x) < 108:
                    q = Sitio(a.x, a.y, t + (0 if lado > 0 else PI), 0.03).hijo(R.uniform(-0.6, 0.6), -carril)
                    if carril > 3 and R.random() < 0.45:
                        camion(q, k % 3)
                    else:
                        coche(q, R.choice(N.COCHES), k % 3 > 0)
        d += 5.2
        k += 1
    q = eje.parallel_offset(5.0, 'right' if eje.parallel_offset(5.0, 'right').centroid.y > eje.centroid.y else 'left')
    m = [q.interpolate(k * 4.0) for k in range(int(q.length // 4))]
    for a, b in zip(m, m[1:]):
        if abs(a.x) > 88 or 7.5 < max(a.x, b.x) and min(a.x, b.x) < 13.5:
            continue
        s = Sitio(a.x, a.y)
        v = Vector((-(b.y - a.y), -(b.x - a.x), 0)).normalized()
        for g in (1, -1):
            oface(s.mate(0), [B((a.x, a.y), 0.3), B((b.x, b.y), 0.3), B((b.x, b.y), 0.52), B((a.x, a.y), 0.52)], lit(v * g, lin(0xc4cacf)), v * g)
        s.viga((0, 0, 0), (0, 0, 0.5), 0.04, ACERO, 1)
    for xx, g in ((-22, 1), (34, -1)):  # pórticos con panel azul, uno por sentido
        a = eje.interpolate(eje.project(Point(xx, -55)))
        s = Sitio(a.x, a.y, PI / 2 * g)
        for x in (-5.3, 5.3):
            s.viga((x, 0, 0), (x, 0, 4.3), 0.11, ACERO, n=5)
        for z in (3.7, 4.3):
            s.viga((-5.3, 0, z), (5.3, 0, z), 0.05, ACERO)
        s.cartel('panel', (-2.6, 0.12, 3.9), (0, 1, 0), 4.4, 1.5), s.cartel('panel', (2.7, -0.12, 3.9), (0, -1, 0), 4.4, 1.5)


def gasolinera(L, P):
    s = Sitio(31, -41.5, 0)
    P.reserva('gasolinera', huella(s, -7.0, 6.0, -4.4, 4.0), zona='gasolinera')
    capa('nocast_floor_asfalto', 'asfalto', [huella(s, -7.0, 6.0, -4.4, 4.0), caja2d(25, -51, 28, -45)], H_VIA, 0xd8d8d8, 4.0)
    s.caja(-4.2, 4.2, -1.2, 2.8, 2.6, 3.0, 0xe0702a, tapa=BLANCO, base=True)
    for y, g in ((2.82, 1), (-1.22, -1)):
        s.cartel('gasolina', (0, y, 2.85), (0, g, 0), 3.6, 0.9)
    for x in (-3.4, 3.4):
        for y in (-0.6, 2.2):
            s.viga((x, y, 0), (x, y, 2.6), 0.1, BLANCO, n=5)
    for x in (-1.6, 1.6):
        s.caja(x - 0.9, x + 0.9, 0.5, 1.1, 0, 0.12, 0xd8d8d0), s.caja(x - 0.3, x + 0.3, 0.6, 1.0, 0.12, 0.95, ROJO), s.caja(x - 0.22, x + 0.22, 0.58, 1.02, 0.55, 0.85, 0x9fd0ff)
        coche(s.hijo(x, 1.95, 0, 0.03), R.choice(N.COCHES))
    s.caja(-4.6, 3.6, -4.2, -2.2, 0, 1.8, CAL, tapa=0xc8b088), s.cartel('ventanas', (-0.5, -2.18, 1.05), (0, 1, 0), 7.4, 1.0)
    s.cartel('puesto4', (-0.5, -4.22, 1.2), (0, -1, 0), 2.6, 0.8)
    s.viga((-6.3, 3.2, 0), (-6.3, 3.2, 4.4), 0.09, BLANCO, n=4), s.cartel('gasolina', (-6.3, 3.3, 4.0), (0, 1, 0), 2.4, 0.9, doble=True)
    camion(s.hijo(2.2, 3.4, 0, 0.03), 0)


def deposito(P, x, z):
    """Depósito de agua con el nombre del circuito."""
    s = Sitio(x, z, 0.5)
    P.reserva('depósito', Point(x, z).buffer(1.9), zona='depósito')
    for k in range(5):
        t = 2 * PI * k / 5
        s.viga((1.5 * math.cos(t), 1.5 * math.sin(t), 0), (1.1 * math.cos(t), 1.1 * math.sin(t), 5.2), 0.09, CAL, n=4)
        s.viga((1.35 * math.cos(t), 1.35 * math.sin(t), 2.4), (1.35 * math.cos(t + 1.257), 1.35 * math.sin(t + 1.257), 2.4), 0.04, CAL)
    s.tubo(0, 0, [(5.0, 0.4, 0xb8b0a0), (5.6, 1.6, CAL), (5.9, 1.7, ROJO), (6.0, 1.7, CAL), (7.3, 1.7, CAL), (7.4, 1.7, ROJO), (8.2, 0, ROJO)], 12, tapa=False)
    for k in range(4):
        t = k * PI / 2 + 0.3
        s.cartel('agua', (1.72 * math.cos(t), 1.72 * math.sin(t), 6.65), (math.cos(t), math.sin(t), 0), 1.75, 0.6)


# ---------- la isla ----------
def pon(P, nombre, x, z, r, f, dp=ALTO_LIBRE):
    """Coloca f en el hueco de la isla más cercano a (x, z)."""
    for k in range(400):
        q, t = 0.22 * math.sqrt(k), k * 2.4
        p = Point(x + q * math.cos(t), z + q * math.sin(t))
        if P.isla.contains(p) and P.cabe(p.buffer(r), dp, 0.12):
            P.reserva(nombre, p.buffer(r), dp > 1, zona='isla' if nombre in EN_PATIO else None)
            return f(Sitio(p.x, p.y, R.random() * 6))
    P.fallos.append(f'{nombre}: sin sitio')


EN_PATIO = ('alberca', 'pozo', 'exposición', 'limonero', 'corro')


def patio(L, P):
    """La casa blanca de tejado rojo con su patio: alberca, pozo, limoneros, tendedero, parra y kart de exposición."""
    b = L.d['buildings_viejo']['house']
    s = Sitio(*b['center'], -math.radians(b['angle']) + PI)  # +y local: hacia la recta
    w, d, h = 5.0, 3.4, 2.5
    P.reserva('casa', huella(s, -w / 2 - 0.2, w / 2 + 0.2, -d / 2 - 0.2, d / 2 + 0.2), zona='isla')
    s.caja(-w / 2, w / 2, -d / 2, d / 2, 0, h, CAL)
    for y, g in ((d / 2 + 0.02, 1), (-d / 2 - 0.02, -1)):
        for x in (-w / 4, w / 4):
            s.cartel('casa0', (x, y, h / 2), (0, g, 0), w / 2, h)
    for x, g in ((w / 2 + 0.02, 1), (-w / 2 - 0.02, -1)):
        s.cartel('casa1', (x, 0, h / 2), (g, 0, 0), d, h)
    cubierta4(s, -w / 2, w / 2, -d / 2, d / 2, h, 1.35, 0xc24a30, 0.35)
    s.caja(1.0, 1.4, -0.5, -0.1, h + 0.4, h + 1.7, CAL, tapa=TEJA)
    s.viga((-1.9, 0, h + 1), (-1.9, 0, h + 2.6), 0.03, OSCURO), s.cartel('bandera0', (-1.4, 0, h + 2.3), (0, 1, 0), 0.95, 0.6, doble=True)

    def alberca(q):
        q.tubo(0, 0, [(0, 1.15, CAL), (0.36, 1.15, CAL), (0.36, 1.0, TEJA), (0.26, 0.98, 0x3fb0c8)], 10)

    def pozo(q):
        q.tubo(0, 0, [(0, 0.45, PIEDRA), (0.42, 0.45, PIEDRA), (0.42, 0.33, 0x8a7458), (0.2, 0.33, 0x1c1410)], 8)
        for g in (-0.4, 0.4):
            q.viga((g, 0, 0.4), (g, 0, 0.98), 0.04, MADERA)
        q.viga((-0.45, 0, 0.95), (0.45, 0, 0.95), 0.05, MADERA)

    def limonero(q):  # en maceta: no pasa de 1 m
        q.tubo(0, 0, [(0, 0.2, TEJA), (0.28, 0.27, TEJA), (0.28, 0.2, 0x4a3020)], 7)
        q.tubo(0, 0, [(0.3, 0.2, 0x2f5a28), (0.6, 0.4, 0x4a8034), (0.85, 0.27, 0x5a9038), (1.0, 0, 0x6aa040)], 7, 0, False)
        for k in range(8):
            t = k * 2.4
            q.tubo(0.38 * math.cos(t), 0.38 * math.sin(t), [(0, 0, 0xf2c020), (0.05, 0.05, 0xf8d030), (0.1, 0, 0xf2c020)], 4, k % 2, False, 0, 1, 0.42 + 0.045 * k)

    def exposicion(q):
        q.tubo(0, 0, [(0, 0.95, ANIL), (0.24, 0.95, ANIL), (0.24, 0.9, BLANCO)], 12)
        kart(q.hijo(0, 0, 0.5, 0.24), ROJO)

    x, z = b['center']
    pon(P, 'alberca', x + 1.0, z + 5.6, 1.2, alberca, 0.9)
    pon(P, 'pozo', x + 4.4, z - 1.5, 0.5, pozo, 0.8)
    pon(P, 'exposición', x + 5.2, z + 1.2, 1.0, exposicion, 1.0)
    for a, c in ((-1.0, -4.0), (2.0, -4.0), (-3.4, 2.0), (3.4, 3.6), (4.6, 7.0), (-2.6, 7.0)):
        pon(P, 'limonero', x + a, z + c, 0.42, limonero, 0.7)
    for a, c in ((2.6, 5.0), (-3.4, 4.5), (3.2, -2.8)):
        pon(P, 'corro', x + a, z + c, 0.55, lambda q: q.gente(0, 0, 3), 0.8)


def adornos(L, P):
    """Lo grande de los huecos de la isla: fuente de azulejo, la bola con casco, karts en su peana, olivos y corros."""
    def fuente(q):
        q.tubo(0, 0, [(0, 1.05, CAL), (0.34, 1.05, CAL), (0.34, 0.92, TEJA), (0.26, 0.9, 0x3fb0c8)], 8)
        q.tubo(0, 0, [(0.2, 0.16, CAL), (0.6, 0.12, CAL), (0.66, 0.45, CAL), (0.72, 0.42, 0x3fb0c8)], 8)
        q.tubo(0, 0, [(0.7, 0.05, 0xbfe8f4), (0.97, 0.0, 0xffffff)], 5)
        for k in range(8):
            t = 2 * PI * (k + 0.5) / 8
            d = Vector((math.cos(t), math.sin(t), 0))
            q.cartel('azulejo', d * 0.985 + UP * 0.18, d, 0.78, 0.26, (0, 0.34))

    def bola(q):
        q.M = q.M @ Matrix.Scale(0.5, 4)
        q.tubo(0, 0, [(0, 0.8, ANIL), (0.3, 0.8, ANIL), (0.3, 0.5, AMARILLO), (0.45, 0.42, AMARILLO)], 10)
        q.bola(0, 0, 1.2, 0.8, 0.8, 0.8, BLANCO, 0, 2)
        q.tubo(0, 0, [(1.35, 0.815, ROJO), (1.75, 0.66, ROJO), (2.06, 0, ROJO)], 10, 0, False)

    def peana(q):
        q.caja(-0.85, 0.85, -0.6, 0.6, 0, 0.2, BLANCO, tapa=ROJO)
        kart(q.hijo(0, 0, 0, 0.2), R.choice(FIESTA), True, 1)

    pon(P, 'fuente', 24.3, -14.5, 1.1, fuente, 0.9)
    pon(P, 'bola', 29.0, 0.5, 0.45, bola, 0.75)
    for x, z in ((21.5, -12.5), (14.0, -3.0), (27.5, 5.5), (15.5, 5.5)):
        pon(P, 'peana', x, z, 1.05, peana, 0.8)
    for x, z in ((27.0, -15.5), (22.5, -16.0), (17.0, -9.0), (24.5, 8.0), (28.5, 3.0)):
        pon(P, 'olivo', x, z, 0.42, lambda q: (q.tubo(0, 0, [(0, 0.26, CAL), (0.3, 0.3, CAL)], 7), olivo(q.hijo(0, 0, 0, 0.12), 0.9)), 0.7)
    for x, z in ((25.5, -12.0), (15.0, -7.0), (30.0, -2.0), (12.0, 7.5)):
        pon(P, 'gente', x, z, 0.55, lambda q: q.gente(0, 0, 3, lod=1), 0.8)


def isla(L, P):
    """La isla y los dedos de hierba entre curvas: jardín bajo, denso y con cosas de carrera."""
    fuera = [Polygon([(19, -9), (30, -8), (24, 5), (19, 4)]), Polygon([(-20, 8), (-9, 11), (-9.5, 21), (-13, 21)])]
    zona = unary_union([P.isla, *fuera])
    x0, z0, x1, z1 = zona.bounds
    zp = prep(zona)
    cuenta = {}
    for paso in range(5200):
        x, z = R.uniform(x0, x1), R.uniform(z0, z1)
        if not zp.contains(Point(x, z)):
            continue
        d = Point(x, z).distance(P.pista)
        if d < 0.6 :
            continue
        s = Sitio(x, z, R.random() * 6.28)
        k = R.random()

        def va(nombre, r, dp, tope, hueco=0.12):
            if cuenta.get(nombre, 0) >= tope or not P.cabe(Point(x, z).buffer(r), dp, hueco):
                return False
            P.reserva(nombre, Point(x, z).buffer(r), dp >= ALTO_LIBRE)
            cuenta[nombre] = cuenta.get(nombre, 0) + 1
            return True
        c = cuenta.get
        if paso < 1400:
            if k < 0.12 and va('kart', 0.72, 0.8, 9, 0.2):
                kart(s, R.choice(FIESTA), R.random() < 0.6, c('kart') % 2)
            elif k < 0.24 and va('gente', 0.6, 0.9, 13, 0.1):
                s.gente(0, 0, 2)
            elif k < 0.32 and va('olivo', 0.75, ALTO_LIBRE, 8):
                olivo(s, R.uniform(1.7, 2.1))
            elif k < 0.40 and va('parasol', 0.98, ALTO_LIBRE, 6):
                sombrilla(s, 0, 0, R.choice(FIESTA)), s.gente(0, 0.6, 2)
            elif k < 0.5 and va('girasoles', 0.62, 0.7, 9):
                for j in range(7):
                    girasol(s, 0.42 * math.cos(j * 2.4) * (j > 0), 0.42 * math.sin(j * 2.4) * (j > 0), R.uniform(0.6, 0.85), j % 3 > 0)
            elif k < 0.6 and va('neumáticos', 0.62, 0.7, 12):
                neumaticos(s, ROJO, 2, -0.3, 0), neumaticos(s, BLANCO, 2, 0.31, 0.05, 1)
            elif k < 0.7 and va('pacas', 0.55, 0.8, 9):
                paca(s)
        elif k < 0.2 and va('chumbera', 0.42, 0.75, 16):
            chumbera(s, 0.45, c('chumbera') % 3 > 0)
        elif k < 0.4 and va('agave', 0.42, 0.6, 20):
            agave(s, 0.45, c('agave') % 3 > 0)
        elif k < 0.55 and va('macetón', 0.3, 0.6, 24):
            s.tubo(0, 0, [(0, 0.2, TEJA), (0.3, 0.27, TEJA)], 6, c('macetón') % 2), mata(s.hijo(0, 0, 0, 0.26), 0, 0, 0.3, 0x4f7a34, c('macetón') % 2, R.choice([0xe0303a, 0xf06aa0, 0xf2c94c]))
        elif k < 0.95 and va('mata', 0.34, 0.6, 64, 0.05):
            mata(s, 0, 0, R.uniform(0.22, 0.36), R.choice([0x7a8f3a, 0xc9a23a, 0x6f8a3a, 0x8a70b0]), c('mata') % 3, R.choice([None, None, 0xe0303a, 0xf2c94c, 0x9a7ad0]))
        elif va('piedra', 0.3, 0.6, 14, 0.05):
            s.bola(0, 0, 0.08, 0.3, 0.24, 0.2, PIEDRA)
    print('  isla', cuenta)


def paca(s, e=1.0, lod=0):
    s.caja(-0.5 * e, 0.5 * e, -0.27 * e, 0.27 * e, 0, 0.36 * e, 0xe0b850, lod)
    for x in (-0.22 * e, 0.22 * e):
        s.caja(x - 0.025, x + 0.025, -0.28 * e, 0.28 * e, 0, 0.37 * e, 0xb8862e, 1)


# ---------- alrededor ----------
def puesto(s, k):
    """Caseta de feria: lona de rayas a dos aguas, mostrador, luces y rótulo."""
    c = [ROJO, AMARILLO, 0xe86a9a, 0xe0702a, 0x1f6fd6, VERDE, 0x1f6fd6, 0x8a5a34][k]
    w, d, h = 2.3, 1.7, 1.45
    s.caja(-w / 2, w / 2, d / 2 - 0.12, d / 2, 0, 0.62, c, tapa=MADERA)
    s.caja(-w / 2, w / 2, -d / 2, -d / 2 + 0.08, 0, h, BLANCO)
    n = 5
    for j in range(n):
        a, b = -w / 2 + j * w / n, -w / 2 + (j + 1) * w / n
        q = c if j % 2 == 0 else BLANCO
        for g in (1, -1):
            s.cara([(a, g * (d / 2 + 0.15), h), (b, g * (d / 2 + 0.15), h), (b, 0, h + 0.6), (a, 0, h + 0.6)], q, (0, g * 0.6, 1))
        s.cara([(a, d / 2 + 0.16, h), (b, d / 2 + 0.16, h), ((a + b) / 2, d / 2 + 0.16, h - 0.25)], q, (0, 1, 0))
        s.cara([(a, -d / 2 - 0.02, 0), (b, -d / 2 - 0.02, 0), (b, -d / 2 - 0.02, h), (a, -d / 2 - 0.02, h)], q, (0, -1, 0))
    for x, g in ((-w / 2, -1), (w / 2, 1)):
        s.cara([(x, -d / 2, 0), (x, d / 2, 0), (x, d / 2, h), (x, 0, h + 0.55), (x, -d / 2, h)], c, (g, 0, 0))
    s.cartel(f'puesto{k}', (0, 0.02, h + 0.86), (0, 1, 0), 1.9, 0.6, doble=True)
    s.cartel('luz0', (0, -d / 2 + 0.1, 1.05), (0, 1, 0), w * 0.94, 0.6, tono=0.9)
    s.persona(-0.4, -0.1, 0.05, 0, 1)


def feria(L, P):
    """La feria del pueblo: portada de bombillas, tiovivo y sillas voladoras que giran, castillo hinchable y casetas."""
    q = Sitio(47.0, 13.5, PI / 2)
    P.reserva('portada', huella(q, -3.2, 3.2, -0.6, 0.6), zona='feria')
    for g in (-1, 1):  # portada
        q.caja(g * 2.7 - 0.4, g * 2.7 + 0.4, -0.3, 0.3, 0, 3.0, CAL, tapa=TEJA)
        for k in range(5):
            for y in (0.32, -0.32):
                q.cartel(f'luz{[0, 4, 1][k % 3]}', (g * 2.7, y, 0.5 + k * 0.55), (0, y, 0), 0.5, 0.16)
        q.tubo(g * 2.7, 0, [(3.0, 0.45, ROJO), (3.5, 0.5, AMARILLO), (4.3, 0, ROJO)], 8)
    m = 10
    for k in range(m):
        t0, t1 = PI * k / m, PI * (k + 1) / m
        p, r = (-2.4 * math.cos(t0), 0, 2.7 + 1.5 * math.sin(t0)), (-2.4 * math.cos(t1), 0, 2.7 + 1.5 * math.sin(t1))
        q.viga(p, r, 0.16, ROJO if k % 2 else BLANCO, 0, 4)
        q.cartel(f'luz{[0, 4, 5, 3][k % 4]}', ((p[0] + r[0]) / 2, 0.2, (p[2] + r[2]) / 2), (0, 1, 0), 0.22, 0.22), q.cartel('luz0', ((p[0] + r[0]) / 2, -0.2, (p[2] + r[2]) / 2), (0, -1, 0), 0.22, 0.22)
    q.cartel('feria', (0, 0.1, 3.15), (0, 1, 0), 4.2, 0.95, doble=True)
    # tiovivo
    x, z = 51.5, 2.5
    P.reserva('tiovivo', Point(x, z).buffer(3.4), zona='feria')
    s = Sitio(x, z)
    s.tubo(0, 0, [(0, 3.3, ROJO), (0.28, 3.3, ROJO), (0.28, 3.1, AMARILLO)], 16)
    tio = Sitio(x, z, 0.0, 0.0, acc=malla('anim_orbit_tiovivo', 'mate', (x, z)))
    tio.tubo(0, 0, [(0.28, 0.75, BLANCO), (1.0, 0.6, ANIL), (1.6, 0.75, AMARILLO), (3.0, 0.9, BLANCO)], 8)
    n = 14
    for k in range(n):
        t0, t1 = 2 * PI * k / n, 2 * PI * (k + 1) / n
        tm = (t0 + t1) / 2
        c = ROJO if k % 2 else BLANCO
        a, b = Vector((3.2 * math.cos(t0), 3.2 * math.sin(t0), 2.75)), Vector((3.2 * math.cos(t1), 3.2 * math.sin(t1), 2.75))
        tio.cara([a, b, (0, 0, 4.4)], c, (math.cos(tm), math.sin(tm), 1.8)), tio.cara([b, a, (0, 0, 3.6)], shade(lin(AMARILLO), 0.6), (0, 0, -1), 0, False)
        tio.cara([a - UP * 0.4, b - UP * 0.4, b, a], AMARILLO if k % 2 else ANIL, (math.cos(tm), math.sin(tm), 0))
        tio.cara([a - UP * 0.32 - (a + b) * 0.02, b - UP * 0.32 - (a + b) * 0.02, (a + b) / 2 - UP * 0.65], ROJO, (math.cos(tm), math.sin(tm), 0))
    tio.tubo(0, 0, [(4.4, 0.0, AMARILLO), (4.6, 0.18, AMARILLO), (4.9, 0, AMARILLO)], 6)
    for k in range(8):
        t = 2 * PI * k / 8
        r = 2.35 if k % 2 else 1.65
        c = tio.hijo(r * math.cos(t), r * math.sin(t), t + PI / 2, 0.15 * math.sin(k * 2.0))
        tio.viga((r * math.cos(t), r * math.sin(t), 0.28), (r * math.cos(t), r * math.sin(t), 2.9), 0.03, AMARILLO)
        caballo(c, [BLANCO, 0x8a5a34, 0x3a3f46, 0xe8c890][k % 4], FIESTA[k % 7])
    # sillas voladoras
    x, z = 59.5, 9.0
    P.reserva('sillas', Point(x, z).buffer(3.6), zona='feria')
    s = Sitio(x, z)
    s.tubo(0, 0, [(0, 1.5, ANIL), (0.4, 1.5, ANIL), (0.4, 0.55, BLANCO), (2.0, 0.4, ROJO), (3.4, 0.4, BLANCO), (5.2, 0.35, ANIL)], 8)
    v = Sitio(x, z, 0.0, 0.0, acc=malla('anim_orbit_sillas', 'mate', (x, z)))
    v.tubo(0, 0, [(4.9, 0.5, AMARILLO), (5.5, 2.4, ROJO), (6.0, 2.5, AMARILLO), (6.2, 1.5, BLANCO), (7.2, 0.2, ROJO), (7.8, 0, AMARILLO)], 12)
    for k in range(8):
        t = 2 * PI * k / 8
        d = Vector((math.cos(t), math.sin(t), 0))
        a, b = d * 2.3 + UP * 5.6, d * 3.6 + UP * 3.1
        v.viga(a, b, 0.015, OSCURO)
        c = v.hijo(b.x, b.y, t, b.z - 0.35)
        c.caja(-0.13, 0.13, -0.16, 0.16, 0, 0.09, FIESTA[k % 7], base=True)
        c.persona(0, 0, 0.08, 0, 0, True)
    # castillo hinchable, a la vista desde la curva de arriba
    castillo(P, Sitio(42.5, -17.0, PI / 2 + 0.25))
    # casetas en dos filas, farolillos y gente
    n = 0
    for fila, (x, g) in enumerate(((50.6, -PI / 2), (56.6, PI / 2))):
        for k in range(4):
            q = Sitio(x, -5.0 - k * 3.1, g)
            P.reserva(f'caseta {n}', huella(q, -1.2, 1.2, -1.0, 1.1), zona='feria')
            puesto(q, n)
            q.gente(0, 1.6, 2, 0.2)
            n += 1
    f = Sitio(0, 0)
    f.k = 5
    for k in range(5):
        z = 3.6 + k * 3.1
        bombillas(f, (51.6, z, 0), (55.6, z + 0.8, 0), 2.7, 9, True, 0.35)
    for a, b in (((47.2, 10.4), (50.0, 5.8)), ((54.8, 0.8), (57.0, 6.2)), ((47.5, 16.8), (56.0, 12.4)), ((53.6, 6.0), (56.4, 12.4))):
        bombillas(f, (a[0], -a[1], 0), (b[0], -b[1], 0), 2.9, 10, True, 0.5)
    piso = unary_union([Point(51.5, 2.5).buffer(4.6), Point(59.5, 9).buffer(4.4), caja2d(49.2, -16.5, 58, 4), Polygon([(45.5, 9), (52, 5), (60, 9), (52, 17), (45.5, 17)])]).buffer(0.8).buffer(-0.8)
    capa('nocast_floor_grava', 'grava', [piso], 0.02, 0xf0bc68, 3.0)
    for _ in range(300):
        x, z = R.uniform(46, 63), R.uniform(-16, 18)
        if piso.contains(Point(x, z)) and P.cabe(Point(x, z).buffer(0.5), 3, 0.25) and R.random() < 0.16:
            P.reserva('paseo', Point(x, z).buffer(0.5), zona='feria')
            Sitio(x, z, R.random() * 6).gente(0, 0, R.choice([2, 3]))


def caballo(s, col, silla):
    """Caballito de tiovivo mirando a +x local."""
    c = lin(col)
    s.bola(0, 0, 0.95, 0.42, 0.17, 0.2, c)
    s.viga((0.3, 0, 1.0), (0.5, 0, 1.4), 0.11, c, 0, 5), s.viga((0.44, 0, 1.4), (0.74, 0, 1.24), 0.085, c, 0, 5)
    s.viga((-0.36, 0, 1.05), (-0.62, 0, 0.72), 0.05, 0xf2c94c)
    s.caja(-0.16, 0.14, -0.19, 0.19, 0.98, 1.17, silla)
    for x, dx in ((0.26, 0.2), (-0.26, -0.18)):
        for y in (-0.1, 0.1):
            s.viga((x, y, 0.85), (x + dx, y, 0.42), 0.04, c)


def castillo(P, s):
    P.reserva('castillo', huella(s, -2.6, 2.6, -2.3, 2.4), zona='castillo')
    s.caja(-2.3, 2.3, -2.0, 2.0, 0, 0.55, AMARILLO, tapa=0x35b6c9)
    for k in range(4):
        s.tubo(-1.7 + k * 1.13, 2.05, [(0.0, 0.3, FIESTA[k]), (0.45, 0.33, FIESTA[k]), (0.6, 0, FIESTA[k])], 6)
    for x in (-2.1, 2.1):
        for y in (-1.8, 1.8):
            s.tubo(x, y, [(0, 0.5, ROJO), (0.9, 0.44, 0xe0702a), (1.0, 0.5, AMARILLO), (2.0, 0.44, ROJO), (2.4, 0.64, 0x1f6fd6), (3.7, 0, 0x1f6fd6)], 7)
            s.viga((x, y, 3.6), (x, y, 4.3), 0.02, BLANCO), s.cartel(f'bandera{int(x + y) % 4}', (x + 0.25, y, 4.15), (0, 1, 0), 0.5, 0.3, doble=True)
    for a, b in (((-2.1, -1.8), (2.1, -1.8)), ((-2.1, -1.8), (-2.1, 1.8)), ((2.1, -1.8), (2.1, 1.8))):
        for z, c in ((0.75, VERDE), (1.15, 0xe86a9a), (1.55, AMARILLO)):
            s.viga((*a, z), (*b, z), 0.24, c, 0, 5)
    s.viga((-2.1, 1.8, 2.3), (0, 1.8, 3.0), 0.26, ROJO, 0, 6), s.viga((0, 1.8, 3.0), (2.1, 1.8, 2.3), 0.26, AMARILLO, 0, 6)
    s.cartel('feria', (0, 2.12, 2.45), (0, 1, 0), 2.6, 0.62, doble=True)
    for k in range(4):
        s.persona(-1.2 + k * 0.8, 0.4 * (k % 2), 0.6 + 0.3 * (k % 3))


def molinos(L, P):
    """Los molinos del cerro, con las aspas girando; se ven al fondo de la recta."""
    cerro(P, 'molinos')
    giros = {}
    for k, (x, z, e, da) in enumerate(((-56.5, 7.6, 1.35, 0.15), (-59.0, 0.6, 1.5, -0.05), (-57.0, -5.6, 1.25, -0.3))):
        h0 = alto_cerro('molinos', x, z) - 0.15
        ang = -PI / 2 + da
        s = Sitio(x, z, ang, h0, e)
        s.tubo(0, 0, [(-0.5, 1.4, ANIL), (0.35, 1.36, ANIL), (0.35, 1.36, CAL), (3.2, 1.1, CAL), (3.25, 1.3, 0x5a3a24), (4.5, 0, 0x4a2e1c)], 12, tapa=False)
        s.caja(-0.3, 0.3, 1.2, 1.36, 0, 1.0, MADERA)
        for t in (-0.7, 0.7, PI):
            s.cartel('luz4', (1.19 * math.sin(t), 1.19 * math.cos(t), 2.5), (math.sin(t), math.cos(t), 0), 0.24, 0.3)
        s.viga((0, 0.9, 3.45), (0, 1.75, 3.45), 0.09, OSCURO, n=5)
        o = s.M @ Vector((0, 1.7, 3.45))
        nombre = f'nocast_anim_orbit_aspas{k}'
        a = Sitio(0, 0, 0, 0, e, acc=malla(nombre, 'mate'))
        for j in range(4):
            t = j * PI / 2 + 0.4 + k * 0.5
            d, w = Vector((math.cos(t), math.sin(t), 0)), Vector((-math.sin(t), math.cos(t), 0))
            a.viga((0, 0, 0), d * 3.1, 0.05, MADERA)
            for g in (1, -1):
                for q0, q1, c in ((0.6, 1.8, 0xf4ead2), (1.86, 3.05, ROJO if j % 2 else 0xf4ead2)):
                    a.cara([d * q0 + w * 0.05, d * q1 + w * 0.05, d * q1 + w * 0.62, d * q0 + w * 0.62], c, (0, 0, g), 0, False)
            a.viga(d * 0.6 + w * 0.62, d * 3.05 + w * 0.62, 0.025, MADERA)
        giros[nombre] = (o, (PI / 2, 0, ang), 0.55 - 0.08 * k)
    # senda, chumberas y muretes en la ladera
    for _ in range(34):
        t, r = R.random() * 6.28, R.uniform(4.5, 12.4)
        x, z = CERROS['molinos'][0] + r * math.cos(t), CERROS['molinos'][1] + r * math.sin(t)
        if min(math.hypot(x - a, z - c) for a, c in ((-56.5, 7.6), (-59, 0.6), (-57, -5.6))) < 2.6:
            continue
        s = Sitio(x, z, t, alto_cerro('molinos', x, z) - 0.05)
        k = _ % 5
        if k == 0:
            chumbera(s, 0.8, 1)
        elif k == 1:
            agave(s, 0.75, 1)
        elif k == 2:
            s.bola(0, 0, 0.1, 0.55, 0.4, 0.35, PIEDRA)
        else:
            olivo(s, R.uniform(1.6, 2.2), 1)
    return giros


def pueblo(L, P):
    """Pueblo blanco apiñado en su cerro, con la iglesia y el campanario arriba."""
    cerro(P, 'pueblo')
    cx, cz, r, h, _ = CERROS['pueblo']
    ang = PI + 0.75  # de cara al circuito
    s = Sitio(cx, cz, ang, alto_cerro('pueblo', cx, cz) - 0.1)
    s.caja(-3.0, 2.2, -1.5, 1.5, -1, 2.8, CAL)
    teja(s, -3.0, 2.2, -1.5, 1.5, 2.8, 1.2, TEJAS[1])
    s.caja(1.6, 3.4, -0.4, 1.5, -1, 5.6, CAL)
    s.caja(1.45, 3.55, -0.55, 1.65, 5.6, 5.8, TEJA, base=True), s.caja(1.75, 3.25, -0.25, 1.35, 5.8, 7.0, CAL)
    for g, c in (((0, 1, 0), (2.5, 1.37)), ((0, -1, 0), (2.5, -0.27)), ((1, 0, 0), (3.27, 0.55)), ((-1, 0, 0), (1.73, 0.55))):
        s.cartel('ventanas', (*c, 6.4), g, 1.4, 1.0, (0.5, 0.75))
    q = s.hijo(2.5, 0.55)
    cubierta4(q, -0.75, 0.75, -0.8, 0.8, 7.0, 1.5, TEJAS[0], 0.15)
    s.viga((2.5, 0.55, 8.4), (2.5, 0.55, 9.3), 0.04, OSCURO), s.viga((2.25, 0.55, 9.0), (2.75, 0.55, 9.0), 0.04, OSCURO)
    s.cartel('arcos', (-0.7, 1.52, 1.0), (0, 1, 0), 3.4, 1.7), s.cartel('luz4', (2.5, 1.52, 3.4), (0, 1, 0), 0.5, 0.9)
    puestas = [(cx, cz, 3.2)]
    n = 0
    for k in range(1500):  # casas en anillos, mirando cuesta abajo
        t, q = R.random() * 2 * PI, R.uniform(0.24, 0.93)
        x, z = cx + r * q * math.cos(t), cz + r * q * math.sin(t)
        w, d = R.uniform(2.0, 2.9), R.uniform(1.8, 2.3)
        if n >= 34 or any(math.hypot(x - a, z - c) < e + 1.32 for a, c, e in puestas):
            continue
        puestas.append((x, z, 1.32))
        y = min(alto_cerro('pueblo', x + a, z + c) for a in (-1, 1) for c in (-1, 1))
        casita(Sitio(x, z, math.atan2(-math.cos(t), -math.sin(t)) + R.uniform(-0.15, 0.15), y), w, d, R.uniform(1.7, 2.7), n % 3, TEJAS[n % 3], 0.6)
        n += 1
    for k in range(20):
        t, q = R.random() * 2 * PI, R.uniform(0.3, 0.98)
        x, z = cx + r * q * math.cos(t), cz + r * q * math.sin(t)
        if all(math.hypot(x - a, z - c) > e + 0.35 for a, c, e in puestas):
            s = Sitio(x, z, 0, alto_cerro('pueblo', x, z) - 0.1)
            [cipres, olivo, olivo][k % 3](s, [3.6, 1.8, 1.8][k % 3], k % 2)
    print(f'  casas del pueblo {n}')


def plaza(L, P):
    """Plaza de toros de pueblo: arcos por fuera, tendidos y albero por dentro."""
    x, z = -44.5, 28.0
    P.reserva('plaza', Point(x, z).buffer(7.6), zona='plaza')
    s = Sitio(x, z)
    n, r = 20, 7.2
    capa('nocast_floor_grava', 'grava', [Point(x, z).buffer(3.6)], 0.03, 0xf4bc60, 3.0)
    P2 = lambda q, k, h: Vector((q * math.cos(2 * PI * k / n), q * math.sin(2 * PI * k / n), h))
    for k in range(n):
        d = P2(1, k + 0.5, 0)
        s.lona('arcos', [P2(r, k, 0), P2(r, k + 1, 0), P2(r, k + 1, 2.9), P2(r, k, 2.9)], d, 1.0 if k % 2 else 0.95, None, (0.0, 0.5))
        s.lona('teja', [P2(r + 0.2, k, 2.85), P2(r + 0.2, k + 1, 2.85), P2(5.9, k + 1, 3.5), P2(5.9, k, 3.5)], d + UP * 2, 1, TEJAS[0])
        s.cara([P2(5.9, k, 3.5), P2(5.9, k + 1, 3.5), P2(5.9, k + 1, 2.1), P2(5.9, k, 2.1)], 0xc8b088, -d)
        for j in range(3):  # tendidos
            q, h = 6.0 - j * 0.75, 1.9 - j * 0.5
            s.cara([P2(q, k, h), P2(q, k + 1, h), P2(q - 0.75, k + 1, h), P2(q - 0.75, k, h)], 0xe0cca0, UP)
            s.cara([P2(q - 0.75, k, h), P2(q - 0.75, k + 1, h), P2(q - 0.75, k + 1, h - 0.5), P2(q - 0.75, k, h - 0.5)], CAL if j < 2 else ROJO, -d)
            if R.random() < 0.8:
                t = R.randrange(28) / 32
                s.cartel(f'grada{R.randrange(3)}', d * (q - 0.35) + UP * (h + 0.34), -d, 1.3, 0.72, (t, t + 4 / 32), doble=j == 0)
        if k % 4 == 0:
            s.viga(P2(5.9, k, 3.4), P2(5.9, k, 5.0), 0.03, BLANCO), s.cartel(f'bandera{k // 4 % 4}', P2(5.9, k, 4.7) + Vector((0.45, 0, 0)), (0, 1, 0), 0.9, 0.55, doble=True)
    q = s.hijo(0, 0, -2.2)
    q.caja(-1.5, 1.5, r - 0.1, r + 0.35, 0, 3.5, CAL), q.cartel('casa2', (0, r + 0.37, 1.3), (0, 1, 0), 2.6, 2.4), q.cartel('burgueno', (0, r + 0.37, 2.95), (0, 1, 0), 2.8, 0.5)
    teja(q, -1.5, 1.5, r - 0.9, r + 0.35, 3.5, 0.6, TEJAS[1])


def ermita(L, P):
    s = Sitio(-51.5, 14.8, -PI / 2 - 0.4)
    P.reserva('ermita', huella(s, -1.6, 1.6, -2.4, 2.0), zona='ermita')
    s.caja(-1.3, 1.3, -2.2, 1.8, 0, 2.1, CAL)
    q = s.hijo(0, -0.2, PI / 2)
    teja(q, -2.0, 2.0, -1.3, 1.3, 2.1, 0.9, TEJAS[2])
    s.caja(-0.55, 0.55, 1.6, 1.95, 2.1, 3.9, CAL, tapa=TEJA), s.cartel('luz4', (0, 1.97, 3.2), (0, 1, 0), 0.45, 0.65), s.cartel('casa0', (0, 1.82, 1.05), (0, 1, 0), 2.6, 2.1)
    s.viga((0, 1.8, 3.9), (0, 1.8, 4.6), 0.035, OSCURO), s.viga((-0.2, 1.8, 4.35), (0.2, 1.8, 4.35), 0.035, OSCURO)
    for k in range(3):
        for g in (-1, 1):
            c = s.hijo(g * 1.7, 3.2 + k * 1.5)
            if P.cabe(Point(c.x, c.z).buffer(0.4), ALTO_LIBRE):
                P.reserva('ciprés', Point(c.x, c.z).buffer(0.4), zona='ermita')
                cipres(c, 3.6 - 0.2 * k)


def chiringuito(L, P):
    """Bar La Curva: chiringuito de cañizo con barra, sombrillas y guirnaldas, a la salida de la recta."""
    s = Sitio(35.2, 20.8, 0.75)
    P.reserva('bar', huella(s, -2.6, 2.6, -1.6, 1.3), zona='bar')
    s.caja(-2.4, 2.4, 0.75, 1.05, 0, 0.7, ANIL, tapa=MADERA), s.cartel('azulejo', (0, 1.07, 0.36), (0, 1, 0), 4.6, 0.5)
    s.caja(-2.4, 2.4, -1.5, -1.3, 0, 1.9, CAL), s.cartel('luz0', (0, -1.28, 1.2), (0, 1, 0), 4.4, 0.7, tono=0.8)
    for k in range(9):
        s.caja(-2.0 + k * 0.5 - 0.07, -2.0 + k * 0.5 + 0.07, -1.24, -1.14, 1.0, 1.32, FIESTA[k % 7], 1)
    for x in (-2.35, 2.35):
        for y in (-1.35, 0.95):
            s.viga((x, y, 0), (x, y, 2.0), 0.06, MADERA)
    cubre = [(-2.8, 1.4, 1.95), (2.8, 1.4, 1.95), (2.8, -0.1, 2.75), (-2.8, -0.1, 2.75), (2.8, -1.8, 1.95), (-2.8, -1.8, 1.95)]
    s.cara([cubre[i] for i in (0, 1, 2, 3)], 0xc9a050, (0, 1, 1)), s.cara([cubre[i] for i in (4, 5, 3, 2)], 0xb8904a, (0, -1, 1))
    s.cara([(-2.8, 1.4, 1.9), (2.8, 1.4, 1.9), (2.8, -1.8, 1.9), (-2.8, -1.8, 1.9)], 0x6a4a28, (0, 0, -1), 0, False)
    s.cartel('bar', (0, 1.2, 2.75), (0, 1, 0), 3.6, 0.95, doble=True)
    s.persona(-1, 0.1, 0.1), s.persona(1, 0.2, 0.1), s.gente(0, 1.45, 5)
    for k, (x, y) in enumerate(((-3.6, 2.3), (-1.4, 3.0), (1.0, 3.1), (3.4, 2.4), (-4.6, 0.0), (4.6, 0.1), (3.6, -2.2))):
        q = s.hijo(x, y)
        if P.cabe(Point(q.x, q.z).buffer(0.98), ALTO_LIBRE, 0.02):
            P.reserva('mesa bar', Point(q.x, q.z).buffer(0.98), zona='bar')
            sombrilla(q, 0, 0, [ROJO, 0xf2c94c, VERDE][k % 3]), q.gente(0.1, -0.62, 2)
    for a, b in (((-4.9, 3.9), (0, 4.4)), ((0, 4.4), (4.9, 3.9)), ((-2.3, 1.0), (-4.9, 3.9)), ((2.3, 1.0), (4.9, 3.9))):
        p, q = s.hijo(*a), s.hijo(*b)
        if min(Point(p.x, p.z).distance(P.pista), Point(q.x, q.z).distance(P.pista)) > 0.8:
            bombillas(s, (*a, 0), (*b, 0), 2.4, 9)


def cortijo(L, P):
    s = Sitio(48.5, 33.5, 0.5)
    P.reserva('cortijo', huella(s, -5.0, 5.0, -1.9, 1.7), zona='cortijo')
    casita(s.hijo(-1.0, 0), 5.4, 2.8, 2.3, 1, TEJAS[0]), casita(s.hijo(3.4, -0.2), 2.8, 2.4, 1.8, 2, TEJAS[1])
    q = s.hijo(-4.6, 4.4, 0.4)
    P.reserva('tractor', huella(q, -2.6, 1.3, -0.7, 0.7), zona='cortijo')
    tractor(q)
    q = s.hijo(1.0, 4.4)  # gallinero
    P.reserva('gallinero', huella(q, -1.3, 1.3, -1.0, 1.0), zona='cortijo')
    q.caja(-1.2, -0.2, -0.9, 0.1, 0.25, 0.95, MADERA), q.tejado(-1.2, -0.2, -0.9, 0.1, 0.95, 0.35, ROJO, 0.1)
    for a, b in (((-1.2, 0.9), (1.2, 0.9)), ((1.2, 0.9), (1.2, -0.9)), ((-1.2, 0.9), (-1.2, 0.1)), ((1.2, -0.9), (-0.2, -0.9))):
        for z in (0.2, 0.45):
            q.viga((*a, z), (*b, z), 0.025, 0xd8c8a4)
    for k in range(7):
        a, b = R.uniform(-0.1, 1.0), R.uniform(-0.7, 0.7)
        q.tubo(a, b, [(0.05, 0.03, 0xf2c94c), (0.16, 0.1, BLANCO if k % 3 else 0x9a4a20), (0.27, 0.04, BLANCO), (0.32, 0, ROJO)], 5, 0, False)
    q = s.hijo(4.6, 4.2)
    P.reserva('noria de agua', huella(q, -0.8, 0.8, -0.8, 0.8), zona='cortijo')
    q.tubo(0, 0, [(0, 0.6, PIEDRA), (0.6, 0.6, PIEDRA), (0.6, 0.42, 0x8a7458), (0.3, 0.42, 0x1c1410)], 9)
    for g in (-0.55, 0.55):
        q.viga((g, 0, 0.5), (g, 0, 1.6), 0.05, MADERA)
    q.viga((-0.6, 0, 1.55), (0.6, 0, 1.55), 0.05, MADERA)
    for k in range(3):
        c = s.hijo(-6.2 + k * 0.1, -1.6 + k * 1.7)
        if P.cabe(Point(c.x, c.z).buffer(0.45), 3):
            P.reserva('ciprés', Point(c.x, c.z).buffer(0.45), zona='cortijo'), cipres(c, 4.2)


def tractor(s):
    s.caja(-0.2, 1.1, -0.28, 0.28, 0.4, 0.95, ROJO), s.caja(-0.75, -0.15, -0.36, 0.36, 0.4, 0.8, ROJO)
    for x, y in ((-0.7, -0.33), (-0.7, 0.33), (-0.1, -0.33), (-0.1, 0.33)):
        s.viga((x, y, 0.8), (x, y, 1.6), 0.035, OSCURO)
    s.caja(-0.8, 0.0, -0.42, 0.42, 1.6, 1.68, BLANCO, base=True)
    for g in (-0.48, 0.48):
        rueda(s, -0.5, g, 0.5, 0.24, 0, 10), rueda(s, 0.8, g * 0.85, 0.3, 0.17, 0, 8)
    s.viga((0.7, 0.12, 0.95), (0.7, 0.12, 1.5), 0.035, OSCURO), s.persona(-0.4, 0, 0.85, 0, 0, True)
    s.caja(-2.5, -1.1, -0.5, 0.5, 0.42, 0.75, 0x55702c)
    for x in (-2.15, -1.45):
        paca(s.hijo(x, 0, PI / 2, 0.72), 0.9)
    for g in (-0.55, 0.55):
        rueda(s, -1.8, g, 0.26, 0.16, 0, 8)


def campos(L, P):
    """Girasoles, trigo con pacas, viñedo y olivares en hileras."""
    def franjas(nombre, s, w, d, c1, c2, n, zona):
        g = huella(s, -w / 2, w / 2, -d / 2, d / 2)
        P.reserva(nombre, g, zona=zona)
        for k in range(n):
            capa('nocast_floor_grava', 'grava', [huella(s, -w / 2, w / 2, -d / 2 + k * d / n, -d / 2 + (k + 1) * d / n)], 0.02, c1 if k % 2 else c2, 3.0)

    for n, (x, z, w, d, a) in enumerate(((-42.2, 15.0, 3.6, 6.0, 0.05), (4, 43.5, 17, 7, 0.06))):
        s = Sitio(x, z, a)
        franjas(f'girasoles {n}', s, w, d, 0x8a7a3a, 0x7a6a34, int(d), f'girasoles {n}')
        e = 0.95 if n == 0 else 1.45
        for i in range(int(w / e)):
            for j in range(int(d)):
                q = s.hijo(-w / 2 + 0.5 + i * e + R.uniform(-0.1, 0.1), -d / 2 + 0.5 + j, (-PI / 2 if n == 0 else PI + 0.3) - a)
                girasol(q, 0, 0, R.uniform(0.85, 1.15) * (1 if n == 0 else 1.25), (i + j) % 6 > 0)
                if (i + j) % 3 == 0:
                    mata(q, 0.1, 0.1, 0.3, 0x6f8f38, 1)
    s = Sitio(27, 40.5, -0.12)  # trigo segado
    franjas('trigo', s, 18, 9, 0xf2cc68, 0xe0b04c, 9, 'trigo')
    for k in range(13):
        x, y = -8 + (k % 5) * 3.9 + R.uniform(-0.6, 0.6), -3.2 + (k // 5) * 3.0 + R.uniform(-0.5, 0.5)
        q = s.hijo(x, y, R.random() * 3)
        if k % 4 == 3:
            for a, b, z in ((-0.55, 0, 0), (0.55, 0, 0), (0, 0, 0.36)):
                paca(q.hijo(a, b, 0, z))
        else:
            q2 = q.hijo(0, 0)
            q2.M = q2.M @ Matrix.Translation(Vector((0, 0.43, 0.55))) @ Matrix.Rotation(PI / 2, 4, 'X')
            q2.R = q2.M.to_3x3()
            q2.tubo(0, 0, [(-0.02, 0, 0xc89a3a), (-0.02, 0.56, 0xe8c058), (0.88, 0.56, 0xe8c058), (0.88, 0, 0xc89a3a)], 10, 0, False)
    for n, (x, z, w, d, a) in enumerate(((-27.0, -15.6, 15, 6.4, 0.12), (-17.5, 41, 14, 8, -0.1))):  # viñas
        s = Sitio(x, z, a)
        franjas(f'viña {n}', s, w, d, 0xb07040, 0x96582e, int(d / 0.8), f'viña {n}')
        for j in range(int(d / 1.6)):
            y = -d / 2 + 0.8 + j * 1.6
            for i in range(int(w / 1.3)):
                c = jit(R, lin(R.choice([0x6f8f38, 0x8a9a30, 0xa86a2c])), 0.12)
                s.tubo(-w / 2 + 0.5 + i * 1.3, y, [(0.08, 0.16, shade(c, 0.6)), (0.4, 0.46, c), (0.72, 0, shade(c, 1.2))], 4, (i + j) % 7 > 0, False, R.random() * 6)
    for n, (x, z, w, d, a) in enumerate(((-34.5, 43.5, 15, 9, 0.2), (63, 24.5, 12, 12, 0.3), (59, -27, 14, 10, -0.2), (48.5, -38, 13, 7, 0.1), (48.5, 47, 18, 8, -0.1))):  # olivares
        s = Sitio(x, z, a)
        franjas(f'olivar {n}', s, w, d, 0xc8884c, 0xb87840, 4, f'olivar {n}')
        for i in range(int(w / 2.5)):
            for j in range(int(d / 2.4)):
                olivo(s.hijo(-w / 2 + 1.3 + i * 2.5, -d / 2 + 1.2 + j * 2.4, R.random() * 6), R.uniform(1.8, 2.3), (i + j) % 7 > 0, lejos=True)


def curvas(L, P):
    """Tribunas de las curvas, casetas de comisarios, focos y aficionados en la valla."""
    tendido(P, 'tribuna 1', marco(L, 262, 1, 5.0), 10.0, 5, 0x1f6fd6, 1, None, 0x1f6fd6)
    tendido(P, 'tribuna 2', marco(L, 172, 1, 5.0), 9.0, 5, AMARILLO, 1, None, AMARILLO)
    tendido(P, 'tribuna este', marco(L, 858, 1, 4.8), 12.0, 6, 0x1f6fd6, 1, None, 0x1f6fd6)
    tendido(P, 'tribuna 6', marco(L, 616, 1, 4.9), 9.0, 5, VERDE, 1, None, VERDE)
    tendido(P, 'tribuna 4', marco(L, 520, 1, 5.0), 6.0, 4, 0xe0702a, 1, None, ROJO)
    for n, lt in enumerate(L.d['lights']):
        s = Sitio(lt['x'], lt['z'], math.atan2(-lt['aim'][0], -lt['aim'][1]))
        g = Point(s.x, s.z).buffer(0.3)
        if not P.cabe(g, 0.6, 0.02):
            print(f'  foco {n}: tapado')
            continue
        P.reserva(f'foco {n}', g, False)
        s.tubo(0, 0, [(0, 0.24, 0xc9c4b8), (0.3, 0.2, 0xc9c4b8), (0.3, 0.11, BLANCO), (6.6, 0.07, BLANCO)], 6)
        s.caja(-0.85, 0.85, -0.05, 0.1, 6.4, 7.5, OSCURO, base=True)
        for a in range(3):
            for b in range(2):
                s.cartel('luz0', (-0.55 + a * 0.55, 0.12, 6.7 + b * 0.5), (0, 1, -0.0), 0.42, 0.38)
    for n, (i, lado) in enumerate(((120, 1), (228, 1), (330, 1), (470, -1), (560, 1), (690, -1), (780, 1), (905, 1))):
        for paso in (0, 6, -6, 12, -12, 18, -18, 24, -24, 32, -32, 40, -40):
            for sep in (4.9, 5.6, 6.6):
                s = marco(L, i + paso, lado, sep)
                g = huella(s, -0.9, 0.9, -0.9, 0.9)
                if P.cabe(g, ALTO_LIBRE):
                    break
            else:
                continue
            P.reserva(f'comisario {n}', g, zona=f'comisario {n}')
            comisario(s, ['bandera0', 'luz4', 'cuadros', 'luz1'][n % 4])
            break
        else:
            print(f'  comisario {n}: sin sitio')
    # valla de madera con aficionados apoyados, donde no hay tribuna
    n = 0
    for i in range(0, L.n, 9):
        s = marco(L, i, 1, MITAD + 2.75)
        g = huella(s, -1.0, 1.0, -0.75, 0.1)
        if not P.cabe(g, ALTO_LIBRE, 0.02):
            continue
        P.reserva('valla', g)
        for z in (0.28, 0.5):
            s.viga((-1.05, 0, z), (1.05, 0, z), 0.03, MADERA, 0)
        s.viga((-1.0, 0, 0), (-1.0, 0, 0.6), 0.045, MADERA)
        if n % 3 < 2:
            s.gente(R.uniform(-0.2, 0.2), -0.3, R.choice([2, 3]))
        if n % 6 == 3:
            pancarta(s, f'pancarta{n // 6 % 4}', 0, -0.7, 2.0, 0.42, 1.35)
        n += 1
    print(f'  valla con gente {n}')


def junto_a_pista(L, P):
    """Tablero con número y TURBO, conos, neumáticos, vallas publicitarias y pintadas."""
    capa('nocast_floor_solera', 'prado', [P.pista.union(P.pit).simplify(0.06)], -0.04, 0x3a3440, 4.0)
    for k, b in enumerate(L.d['boosts']):
        i = b['i']
        lado = lado_exterior(L, i)
        for atras, g in [(a, g) for a in (11, 9, 13, 15, 7, 17, 5, 20, 24) for g in (lado, -lado)]:
            q = marco(L, i - atras, g, MITAD + 1.2)
            hu = Point(q.x, q.z).buffer(0.45)
            if P.cabe(hu, 0.6, 0.04):
                break
        else:
            P.fallos.append(f'tablero {k + 1}: sin sitio')
            continue
        P.reserva(f'tablero {k + 1}', hu, False)
        t = L.tangent(i - atras)
        s = Sitio(q.x, q.z, math.atan2(t[0], t[1]))
        s.viga((0, -0.05, 0), (0, -0.05, 1.4), 0.04, MADERA, n=4)
        s.cartel('turbo', (0, 0.02, 0.95), (0, 1, 0), 1.0, 0.37), s.cartel(f'num{k + 1}', (0, 0.02, 1.52), (0, 1, 0), 0.76, 0.76)
        s.cara([(-0.5, 0, 0.77), (0.5, 0, 0.77), (0.5, 0, 1.13), (-0.5, 0, 1.13)], MADERA, (0, -1, 0))
        s.cara([(-0.38, 0, 1.14), (0.38, 0, 1.14), (0.38, 0, 1.9), (-0.38, 0, 1.9)], MADERA, (0, -1, 0))
        s.tejado(-0.42, 0.42, -0.16, 0.1, 1.92, 0.16, TEJA, 0.06)
        for g in (1, -1):
            for atras in (9, 14, 19):
                c = marco(L, i - atras, g, MITAD + 0.6)
                hc = Point(c.x, c.z).buffer(0.19)
                if P.cabe(hc, 0.35, 0.02):
                    P.cosas.append(('cono', hc))
                    c.caja(-0.17, 0.17, -0.17, 0.17, 0, 0.04, 0x1a1a1a, k % 2)
                    c.tubo(0, 0, [(0.04, 0.14, 0xf26a1b), (0.17, 0.1, 0xf26a1b), (0.17, 0.1, BLANCO), (0.27, 0.065, BLANCO), (0.27, 0.065, 0xf26a1b), (0.42, 0.02, 0xf26a1b)], 6, k % 2)
    pies = []
    nr = 0
    for ring in L.rings:
        pts, nrm, kerb = np.array(ring['pts']), np.array(ring['nrm']), ring['kerb']
        for i in range(0, len(pts), 5):
            if not kerb[i]:
                continue
            p = pts[i] - nrm[i] * 0.47
            hc = Point(p).buffer(0.27)
            if not P.cabe(hc, 0.17, 0.02):
                continue
            P.cosas.append(('neumático', hc))
            pies.append(Point(p).buffer(0.4, quad_segs=2))
            neumaticos(Sitio(*p, R.random()), [0x33353b, ROJO, 0x33353b, BLANCO][nr % 4], 2, 0, 0, nr % 5 > 0)
            nr += 1
    capa('nocast_floor_grava', 'grava', [unary_union(pies)], 0.028, 0x7a6440, 3.0)  # sombra de contacto
    na = 0
    for lado in (1, -1):
        i, tanda = 0, 0
        while i < L.n:
            q = marco(L, i + 4, lado, MITAD + 0.95)
            g = huella(q, -0.95, 0.95, -0.1, 0.1)
            if P.cabe(g, 0.7, 0.04) and abs(L.curv[(i + 4) % L.n]) < 0.1 and tanda < 3:
                P.cosas.append(('valla', g))
                q.cartel(f'marca{(na * 3 + (lado > 0)) % 8}', (0, 0.05, 0.36), (0, 1, 0), 1.86, 0.46, doble=True)
                na += 1
                tanda += 1
                i += 8
            else:
                i += 5 if tanda < 3 else 12
                tanda = 0
    print(f'  neumáticos {nr}, vallas {na}')
    gra, puestos = malla('nocast_floor_graffiti', 'atlas'), 0
    for i in range(20, L.n, 48):
        if any(abs((i - b['i'] + L.n // 2) % L.n - L.n // 2) < 20 for b in L.d['boosts']) or abs(L.curv[i]) > 0.06:
            continue
        g = 1 if puestos % 2 else -1
        o, t, nv = L.center[i] + L.normal[i] * 0.84 * g, L.tangent(i), L.normal[i]
        e, w = t * 1.45, nv * 0.42 * g
        u0, v0, u1, v1 = atlas.uv(f'graffiti{puestos % 4}')
        P3 = [B(p, 0.02) for p in (o - e + w, o + e + w, o + e - w, o - e - w)]
        if (P3[1] - P3[0]).cross(P3[3] - P3[0]).z < 0:
            P3 = [P3[1], P3[0], P3[3], P3[2]]
        gra.face(P3, (0.85, 0.85, 0.85, 1), [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
        puestos += 1


def suelos(L, P):
    """Albero en las escapatorias y en el paddock, caminos y ribera de hierba junto a la pista."""
    alb = unary_union([escapatoria(L, P, b['i'], lado_exterior(L, b['i']), 20, 2.6).buffer(0) for b in L.d['boosts']]).difference(P.pit)
    capa('nocast_floor_grava', 'grava', [alb], 0.02, 0xf4bc62, 3.0)
    pad = Polygon([(-13, 17.2), (24, 23.2), (22.5, 33.5), (-12, 28)]).difference(P.pista.buffer(2.4)).difference(P.pit.buffer(0.05)).difference(alb.buffer(0.03))
    capa('nocast_floor_grava', 'grava', [pad], 0.02, 0xd8b890, 3.0)
    bar = Point(34.6, 20.2).buffer(5.6).difference(P.pista.buffer(1.4)).difference(P.pit.buffer(0.05)).difference(pad.buffer(0.03)).difference(alb.buffer(0.03))
    capa('nocast_floor_grava', 'grava', [bar], 0.02, 0xf0bc68, 3.0)
    patio_ = Point(-26.2, 4.6).buffer(6.4).intersection(P.isla.buffer(-0.9)).difference(alb.buffer(0.03))
    capa('nocast_floor_grava', 'grava', [patio_], 0.02, 0xe6b880, 3.0)
    for c in ([(-40, 21), (-47, 17), (-52, 11), (-54, 6)], [(-37, 25), (-26, 32), (-12, 32)], [(24, 31), (36, 28), (45, 28)], [(38, 24), (46, 16)], [(-42, -18), (-46, -24)], [(-19, -21.5), (-12, -19), (-8, -24)], [(43, -13), (49, -10)]):
        capa('nocast_floor_grava', 'grava', [LineString(c).buffer(0.65).difference(unary_union([pad, bar, alb]).buffer(0.03)).difference(P.pista.buffer(1.5))], 0.017, 0xe0aa68, 3.0)
    franja = P.pista.buffer(2.3).difference(P.pista.buffer(0.1)).difference(P.pit.buffer(0.05)).difference(unary_union([pad, patio_]))
    capa('nocast_floor_prado', 'prado', [franja], H_HIERBA, 0xdce8a0, 6.0)


def relleno(L, P):
    """Lo que queda entre las zonas: muros de piedra seca, pinares, olivos sueltos, cipreses, chumberas, retama y pacas."""
    for (x, z, x1, z1) in ((-40.5, -9, -41, 0), (-41, 13, -37, 19), (-20, 27, -31, 21), (24, 35.4, 38, 33.6), (40, 26, 46, 24), (-38, -20, -15, -20.4), (15, -24, 18, -33), (36, -24, 47, -21), (-8, 37.5, 12, 38.6)):
        d = math.hypot(x1 - x, z1 - z)
        nn = int(d / 1.3)
        for k in range(nn):
            a, b = x + (x1 - x) * (k + 0.5) / nn, z + (z1 - z) * (k + 0.5) / nn
            s = Sitio(a, b, math.atan2(-(z1 - z), x1 - x))
            if P.cabe(huella(s, -0.62, 0.62, -0.2, 0.2), ALTO_LIBRE, 0.03):
                P.reserva('muro', huella(s, -0.62, 0.62, -0.2, 0.2))
                h = R.uniform(0.5, 0.62)
                for g in (1, -1):
                    s.cartel('piedra', (0, 0.17 * g, h / 2), (0, g, 0), d / nn, h, (0, 0.8))
                s.cara([(-0.66, -0.17, h), (0.66, -0.17, h), (0.66, 0.17, h), (-0.66, 0.17, h)], jit(R, lin(PIEDRA), 0.1), UP)
    P.cierra()
    ocup = []

    def toma(x, z, r):
        if any(abs(x - a) < r + b and abs(z - c) < r + b and math.hypot(x - a, z - c) < (r + b) * 0.85 for a, c, b in ocup):
            return False
        ocup.append((x, z, r))
        return True

    # hileras de chopos dorados junto a la autovía y cipreses en el camino del pueblo
    for k in range(34):
        x = -74 + k * 4.4
        z = P.eje.interpolate(P.eje.project(Point(x, -50))).y + 6.4
        if P.libre(x, z, 0.5, 5) and toma(x, z, 0.8):
            chopo(Sitio(x, z), R.uniform(4.6, 6.2), k % 2)
    clase = lambda x, z: math.sin(x * 0.12 + 2.0) + math.sin(z * 0.15 + 1.1)
    n = 0
    for _ in range(14000):
        x, z = R.uniform(-80, 80), R.uniform(-48, 64)
        d = Point(x, z).distance(P.pista)
        c = clase(x, z)
        if n >= 145 or d < 3.6 or (d > 12 and c < -0.7):
            continue
        k = R.random()
        tipo = (pino if k < 0.45 else cipres if k < 0.8 else chopo) if c > 0.5 else (olivo if k < 0.6 else cipres if k < 0.8 else pino)
        r = {pino: 1.35, cipres: 0.5, chopo: 0.8, olivo: 0.9}[tipo]
        if d < ALTO_LIBRE + r or not P.libre(x, z, r, 2.6) or not toma(x, z, r):
            continue
        n += 1
        h = {pino: R.uniform(3.2, 5.0), cipres: R.uniform(3.0, 5.2), chopo: R.uniform(4.0, 5.6), olivo: R.uniform(1.7, 2.4)}[tipo]
        tipo(Sitio(x, z, R.random() * 6), h, n % 6 > 0 if d < 14 else n % 12 > 0)
    m = 0
    for _ in range(12000):
        x, z = R.uniform(-62, 66), R.uniform(-47, 52)
        d = Point(x, z).distance(P.pista)
        if m > 110 or d > 20 or (d > 11 and R.random() < 0.6):
            continue
        r = R.uniform(0.25, 0.55)
        if P.isla.contains(Point(x, z)) or not P.libre(x, z, r + 0.04, 0.6) or not toma(x, z, r * 1.1):
            continue
        s, k = Sitio(x, z, R.random() * 6), R.random()
        lod = m % 9 > 0
        m += 1
        if k < 0.12:
            chumbera(s, r * 1.1 if d > 2 else 0.45, lod)
        elif k < 0.24:
            agave(s, r * 1.1, lod)
        elif k < 0.32 and d > 2.6:
            s.gente(0, 0, 2)
        elif k < 0.38:
            s.bola(0, 0, 0.08, r, r * 0.8, r * 0.6, PIEDRA, lod)
        elif k < 0.44:
            paca(s, lod=1)
        else:
            mata(s, 0, 0, r, R.choice([0xc9a23a, 0xb8923c, 0x8f9a3a, 0x7a8f3a, 0x8a70b0]), lod, R.choice([None, None, 0xf2c94c, 0xe0303a]))
    print(f'  árboles {n}, matas {m}')


def cielo():
    """Dos globos que suben y bajan y una avioneta con pancarta que da vueltas al circuito."""
    a = malla('nocast_anim_bob_globos', 'mate', (-20, -60))
    for x, z, h, c1, c2 in ((-32, -58, 15, ROJO, AMARILLO), (38, -62, 19, 0x2f8f4e, BLANCO), (74, 30, 17, 0x1f6fd6, 0xe0702a)):
        s = Sitio(x, z, 0.4, h, acc=a)
        n = 12
        perfil = [(1.2, 0.42), (2.3, 1.3), (3.8, 2.2), (5.2, 2.5), (6.6, 2.05), (7.5, 1.05), (7.8, 0)]
        for i in range(len(perfil) - 1):
            (z0, r0), (z1, r1) = perfil[i], perfil[i + 1]
            for k in range(n):
                t0, t1 = 2 * PI * k / n, 2 * PI * (k + 1) / n
                tm = (t0 + t1) / 2
                q = [(r0 * math.cos(t0), r0 * math.sin(t0), z0), (r0 * math.cos(t1), r0 * math.sin(t1), z0), (r1 * math.cos(t1), r1 * math.sin(t1), z1), (r1 * math.cos(t0), r1 * math.sin(t0), z1)]
                s.cara(q[:3] if r1 == 0 else q, (c1, c2)[k % 2], (math.cos(tm), math.sin(tm), (r0 - r1) / (z1 - z0)))
        s.caja(-0.38, 0.38, -0.38, 0.38, 0, 0.55, 0x8a5a34, base=True)
        for g in ((-0.35, -0.35), (0.35, -0.35), (0.35, 0.35), (-0.35, 0.35)):
            s.viga((*g, 0.5), (g[0] * 0.9, g[1] * 0.9, 1.25), 0.02, 0x3a3f46)
    # avioneta: todo en el atlas (color liso teñido) para que vaya en una sola malla con su pancarta
    m = malla('nocast_anim_orbit_avioneta', 'atlas', (0, 0))
    s = Sitio(31, 0, PI / 2, 15.5, 1.5)  # +x local = morro
    s.rotulos = lambda: m
    lisa = lambda pts, col, want: s.lona('blanco', pts + [pts[-1]] * (4 - len(pts)), want, 1, col)
    F = [(-1.9, 0.08, 0.25), (-0.6, 0.26, 0.05), (0.7, 0.3, 0.0), (1.2, 0.22, 0.05)]
    for (x0, r0, z0), (x1, r1, z1) in zip(F, F[1:]):
        for (ay, az), (by, bz), w in (((-1, -1), (-1, 1), (0, -1, 0)), ((1, -1), (1, 1), (0, 1, 0)), ((-1, 1), (1, 1), (0, 0, 1)), ((-1, -1), (1, -1), (0, 0, -1))):
            lisa([(x0, ay * r0, z0 + az * r0), (x1, ay * r1, z1 + az * r1), (x1, by * r1, z1 + bz * r1), (x0, by * r0, z0 + bz * r0)], ROJO if w[2] >= 0 else BLANCO, w)
    lisa([(1.2, -0.22, -0.17), (1.2, 0.22, -0.17), (1.2, 0.22, 0.27), (1.2, -0.22, 0.27)], AMARILLO, (1, 0, 0))
    for z in (0.42, -0.2):
        for g in (1, -1):
            lisa([(0.0, -2.0, z), (0.75, -2.0, z), (0.75, 2.0, z), (0.0, 2.0, z)], AMARILLO if g > 0 else ROJO, (0, 0, g))
    for g in (1, -1):
        lisa([(-1.9, -0.7, 0.3), (-1.5, -0.7, 0.3), (-1.5, 0.7, 0.3), (-1.9, 0.7, 0.3)], AMARILLO, (0, 0, g)), lisa([(-1.9, 0, 0.3), (-1.45, 0, 0.3), (-1.8, 0, 0.95)], ROJO, (0, g, 0))
        lisa([(1.25, 0.75 * g, 0.0), (1.25, 0.75 * g, 0.12), (1.25, -0.75 * g, 0.12), (1.25, -0.75 * g, 0.0)], OSCURO, (g, 0, 0))
    n, paso = 5, 1.3  # la pancarta sigue el círculo
    for g in (1, -1):
        for k in range(n):
            ang = lambda q: ((q * paso + 3.2) / (31 / 1.5))
            pt = lambda q, z: ((-(31 / 1.5) * math.sin(ang(q))), (31 / 1.5) * (1 - math.cos(ang(q))), z + 0.08 * math.sin(q * 1.4))
            a, b = (k, k + 1) if g > 0 else (k + 1, k)  # abajo izquierda y abajo derecha según se mira
            tr = (k / n, (k + 1) / n) if g > 0 else (1 - (k + 1) / n, 1 - k / n)
            s.lona('avion', [pt(a, -0.35), pt(b, -0.35), pt(b, 0.75), pt(a, 0.75)], (0, g, 0), 1, None, tr)
    for g in (1, -1):
        s.lona('blanco', [(-3.2, 0.25, 0.7), (-1.9, 0, 0.3), (-1.9, 0, 0.33), (-3.2, 0.25, 0.74)], (0, g, 0), 0.2)


# ---------- texturas y exportación ----------
def campo_seco(n=512):
    """Suelo de agosto: rastrojo dorado, corros de hierba oliva y tierra rojiza."""
    g, m, f, b = K.noise2(n, n, 2, 31, 3), K.noise2(n, n, 7, 32), K.noise2(n, n, 24, 33, 2), K.noise2(n, n, 150, 34, 1)
    T = lambda c: np.array(K.srgb_rgb(c), np.float32)
    mz = lambda a, c, t: a * (1 - t[..., None]) + c * t[..., None]
    c = mz(np.broadcast_to(T(0xb0a04c), (n, n, 3)), T(0x84943e), np.clip((g - 0.46) * 5, 0, 1) * 0.85)
    c = mz(c, T(0xd4b45c), np.clip((0.46 - m) * 5, 0, 1) * 0.75)
    c = mz(c, T(0xb07c48), np.clip((m - 0.62) * 7, 0, 1) * 0.65)
    grano = np.random.default_rng(6).random((n, n)).astype(np.float32)
    c = c * (0.8 + b[..., None] * 0.34 + f[..., None] * 0.14 + grano[..., None] * 0.1)
    arr = np.ones((n, n, 4), np.float32)
    arr[..., :3] = np.clip(c, 0, 1)
    return N.guarda_imagen('kart_campo', arr, 76)


def materiales():
    base = N.guarda_imagen
    K.make_image = N.guarda_imagen = lambda nombre, arr, calidad=70: base(nombre, arr, calidad)  # el glb no pasa de 3 MB
    dib, luz = rotulos.pinta()
    pa, pl = os.path.join(K.TMP, 'kart_atlas.png'), os.path.join(K.TMP, 'kart_luz.jpg')
    dib.quantize(255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(pa, optimize=True)
    luz.save(pl, quality=72)
    ia, il = N.carga('kart_atlas', pa), N.carga('kart_luz', pl)
    return {
        'asfalto': K.mat_tex('kart_asfalto', K.asphalt_tile(512), 0.92),
        'prado': K.mat_tex('kart_campo', campo_seco(), 1.0),
        'grava': K.mat_tex('kart_grava', N.tex_grava(), 1.0),
        'mate': K.mat_vc('kart_mate', 0.75),
        'atlas': K.mat_tex('kart_atlas_clip', ia, 0.8, emit_img=il, strength=1.0, alpha_clip=True),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'karting-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'karting.blend'))
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else None)
    os.makedirs(a.tmp, exist_ok=True)
    K.TMP = a.tmp
    with open(os.path.join(HERE, 'layout.json'), encoding='utf-8') as fh:
        d = json.load(fh)
    d['buildings_viejo'], d['buildings'] = d['buildings'], {}
    L = K.Layout(d)
    K.reset()
    M = materiales()
    P = N.Plano(L)

    # lo que manda en el sitio va primero; lo que rellena, al final
    autovia(L, P)
    s = boxes(L, P)
    recta(L, P)
    paddock(L, P, s)
    edificio(L, P)
    nave(L, P)
    aparcamiento(L, P)
    gasolinera(L, P)
    deposito(P, 37.0, -31.5)
    giros = molinos(L, P)
    pueblo(L, P)
    plaza(L, P)
    ermita(L, P)
    chiringuito(L, P)
    patio(L, P)
    junto_a_pista(L, P)
    feria(L, P)
    curvas(L, P)
    cortijo(L, P)
    campos(L, P)
    suelos(L, P)
    adornos(L, P)
    isla(L, P)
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
    giro = {'anim_orbit_tiovivo': 0.45, 'anim_orbit_sillas': 0.8, 'nocast_anim_orbit_avioneta': 0.16}
    for (nombre, mat), (acc, o) in MALLAS.items():
        if not len(acc):
            continue
        ob = acc.build(nombre, M[mat], smooth=True, origin=(o[0], -o[1], 0))
        if nombre in giros:
            ob.location, ob.rotation_euler, ob['orbit_speed'] = giros[nombre]
        elif nombre in giro:
            ob['orbit_speed'] = giro[nombre]
        elif '_bob_' in nombre:
            ob['bob_amp'], ob['bob_period'] = 0.9, 9.0
    # menos llamadas de dibujo: el pórtico con su sector, y asfalto, pintura y solera con los de la pista
    ob = K.COLL.objects
    N.junta(ob['vis_z0'], [o for o in ob if 'gantry' in o.name or 'start_lights' in o.name])
    N.junta(ob['nocast_floor_asphalt'], [ob['nocast_floor_asfalto']])
    N.junta(ob['nocast_floor_field'], [ob['nocast_floor_solera']])
    N.junta(ob['nocast_floor_kerbs'], [ob['nocast_floor_kerbs_via'], ob['nocast_floor_paint']])
    N.exporta(a.glb, a.blend)
    print('zonas (KARTING_ZONES de src/game/race/raceCourse.js):\n' + N.zonas_js(P, 5.6))


if __name__ == '__main__':
    main()
