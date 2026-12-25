# Modelo visual del circuito «Nürburgring corto» (modo carrera), hecho con bpy.
#
# La pista sale de trace.py (layout.json) y se dibuja con las mismas piezas que el circuito Ángel Burgueño
# (../karting/build_karting.py, importado como K: asfalto, pianos, barreras, pórtico, exportación). Lo propio es el entorno
# de Eifel: la colina con la torre en ruinas, el bosque de abetos y las lomas que cierran el horizonte, la gran tribuna, el
# edificio de boxes con su torre de control, el paddock, la zona fan con noria, los campings, el pueblo, la carretera...
#
# Uso: python3 01-TOOLS/blender/nurburgring/build_nurburgring.py [--tmp carpeta] [--render carpeta]   (pip install bpy numpy shapely pillow)
#
# Ejes: punto del juego (x, z) = Blender (x, -z); altura = Z de Blender. Escala del mundo ~1:2 (un coche mide 2,1 m).
# Reglas (el script para si no se cumplen): nada pisa la pista, nada alto a menos de 2,5 m de su borde y ninguna huella
# se monta en otra. Mallas: una por material y sector del mapa (SECTORES); `lod1_` = solo calidad Media y Alta.
import argparse
import json
import math
import os
import random
import struct
import sys

import bpy  # antes que bmesh/mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from shapely import affinity
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box as caja2d
from shapely.ops import unary_union
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'karting'))
import atlas  # noqa: E402
import build_karting as K  # noqa: E402
from build_karting import Acc, B, TRS, ao, jit, lin, lit, oface, shade  # noqa: E402

UP = Vector((0, 0, 1))
MITAD = 1.6  # medio ancho de la pista
# El motor ordena las capas planas por su altura media y pinta los turbos justo encima de la segunda: el asfalto tiene que
# ser esa (campo, asfalto, hierba segada...). Si otra se cuela debajo, los turbos no se ven de lejos.
H_VIA, H_HIERBA = 0.01, 0.014
ALTO_LIBRE = 2.5  # nada de más de 1 m a menos de esto del borde

# paleta
PIEDRA, HORMIGON, BLANCO, OSCURO, ACERO = 0x9a8a76, 0xc4beb2, 0xf1ede4, 0x23262b, 0x9aa1a9
MADERA, ROJO, AZUL, AMARILLO, VERDE = 0x8a6440, 0xd8261c, 0x1f6fd6, 0xf2c94c, 0x2f8f4e
COCHES = [0xd8261c, 0x1f6fd6, 0xf4f4f0, 0x3a4048, 0xf2c94c, 0x9aa3ae, 0x2f8f4e, 0xe0702a]
LONAS = [0xd8261c, 0x1f6fd6, 0xf2c94c, 0xe0702a, 0x35b6c9, 0x3ecf6e, 0x8a3fb0, 0xf4f4f0]
ABETOS = [0x2f5a34, 0x386339, 0x2a4f33, 0x44703a]
OTONO = [0xd9a93c, 0xc98a34, 0xb8982f, 0x8f9a3a, 0xc4602c]


# ---------- sectores: cada uno junta en pocas mallas lo que cae cerca de su centro ----------
SECTORES = [(30, 6), (24, -21), (66, -20), (4, -43), (-43, -13), (-40, 36), (-5, 15)]
# los rótulos y el detalle lod1_ van en grupos más grandes (menos llamadas de dibujo): este, norte y castillo, oeste y sur
GRUPO = [0, 0, 0, 1, 1, 2, 2]
C_GRUPO = [(38, -10), (-20, -28), (-24, 26)]
MALLAS = {}  # (nombre, material) -> (Acc, origen)


def malla(nombre, mat, origen=(0, 0)):
    k = (nombre, mat)
    if k not in MALLAS:
        MALLAS[k] = (Acc(), origen)
    return MALLAS[k][0]


def sector(x, z):
    return min(range(len(SECTORES)), key=lambda k: math.hypot(x - SECTORES[k][0], z - SECTORES[k][1]))


class Sitio:
    """Marco local de un objeto: origen en el plano del juego, giro y altura del suelo. +y local es su frente."""

    def __init__(self, x, z, ang=0.0, h=0.0, esc=1.0, acc=None):
        self.x, self.z, self.ang = x, z, ang
        self.M = TRS(B((x, z), h), ang, esc)
        self.R = Matrix.Rotation(ang, 3, 'Z')
        self.k = sector(x, z)
        self.fijo = acc  # malla propia (piezas animadas): todo va ahí

    def hijo(self, x, y, ang=0.0, h=0.0):
        p = self.M @ Vector((x, y, h))
        s = Sitio(p.x, -p.y, self.ang + ang, p.z)
        s.k = self.k
        s.fijo = self.fijo
        return s

    def mate(self, lod=0):
        if self.fijo is not None:
            return self.fijo
        if lod:
            g = GRUPO[self.k]
            return malla(f'nocast_lod1_g{g}', 'mate', C_GRUPO[g])
        return malla(f'vis_z{self.k}', 'mate', SECTORES[self.k])

    def rotulos(self):
        g = GRUPO[self.k]
        return malla(f'nocast_atlas_g{g}', 'atlas', C_GRUPO[g])

    # --- piezas ---
    def cara(self, pts, col, want, lod=0, sombra=True):
        n = (self.R @ Vector(want)).normalized()
        c = lin(col) if isinstance(col, int) else col
        oface(self.mate(lod), [self.M @ Vector(p) for p in pts], lit(n, c) if sombra else c, n)

    def caja(self, x0, x1, y0, y1, z0, z1, col, lod=0, tapa=None, base=False, lados='nsew'):
        """Caja sin la cara de abajo (no se ve): 10 triángulos. tapa: color de arriba (o None = el mismo)."""
        c = lin(col) if isinstance(col, int) else col
        pie = ao(z0, 0.35, 1.0)
        a = self.mate(lod)
        L = {'s': ([(x0, y0), (x1, y0)], (0, -1, 0)), 'n': ([(x1, y1), (x0, y1)], (0, 1, 0)),
             'e': ([(x1, y0), (x1, y1)], (1, 0, 0)), 'w': ([(x0, y1), (x0, y0)], (-1, 0, 0))}
        for q in lados:
            (p, r), n = L[q]
            k = lit(self.R @ Vector(n), c)
            a.face([self.M @ Vector((*p, z0)), self.M @ Vector((*r, z0)), self.M @ Vector((*r, z1)), self.M @ Vector((*p, z1))],
                   [shade(k, pie), shade(k, pie), k, k])
        t = c if tapa is None else lin(tapa)
        a.face([self.M @ Vector(p) for p in ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))], t)
        if base:
            a.face([self.M @ Vector(p) for p in ((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0))], shade(c, 0.45))

    def cil(self, x, y, z, r0, r1, h, col, n=6, lod=0, tapa=True):
        c = lin(col) if isinstance(col, int) else col
        v = [(r0 * math.cos(2 * math.pi * k / n), r0 * math.sin(2 * math.pi * k / n), 0) for k in range(n)]
        if r1 > 1e-3:
            v += [(r1 * math.cos(2 * math.pi * k / n), r1 * math.sin(2 * math.pi * k / n), h) for k in range(n)]
            f = [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
            if tapa:
                f.append(tuple(range(n, 2 * n)))
        else:
            v.append((0, 0, h))
            f = [(k, (k + 1) % n, n) for k in range(n)]
        M = self.M @ Matrix.Translation(Vector((x, y, z)))
        tono = lambda lv, wv: lit(self.R @ Vector((lv.x, lv.y, 0.4 * max(r0, 0.01))).normalized(), shade(c, 0.86 if lv.z < h / 2 else 1.0))
        self.mate(lod).shared(v, f, tono, M)

    def bola(self, x, y, z, sx, sy, sz, col, lod=0, sub=1):
        v, f = K.ico(sub)
        c = lin(col) if isinstance(col, int) else col
        M = self.M @ Matrix.Translation(Vector((x, y, z))) @ Matrix.Diagonal((sx, sy, sz, 1))
        self.mate(lod).shared(v, f, lambda lv, wv: lit(self.R @ lv.normalized(), shade(c, 0.8 + 0.25 * lv.z)), M)

    def viga(self, a, b, r, col, lod=0, n=3):
        K.beam(self.mate(lod), self.M @ Vector(a), self.M @ Vector(b), r, lin(col) if isinstance(col, int) else col, n)

    def cartel(self, reg, c, n, w, h, trozo=(0.0, 1.0), doble=False, tono=1.0):
        """Rectángulo del atlas centrado en c, mirando hacia n (local, horizontal). trozo: parte horizontal de la región."""
        n = Vector(n).normalized()
        d = (-n).cross(UP)  # la derecha de quien lo mira
        u0, v0, u1, v1 = atlas.uv(reg)
        u0, u1 = u0 + (u1 - u0) * trozo[0], u0 + (u1 - u0) * trozo[1]
        c = Vector(c)
        q = [c - d * w / 2 - UP * h / 2, c + d * w / 2 - UP * h / 2, c + d * w / 2 + UP * h / 2, c - d * w / 2 + UP * h / 2]
        col = (tono, tono, tono, 1.0)
        a = self.rotulos()
        a.face([self.M @ p for p in q], col, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
        if doble:
            a.face([self.M @ p for p in (q[1], q[0], q[3], q[2])], col, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])

    def tejado(self, x0, x1, y0, y1, z, alto, col, alero=0.15, lod=0, hastial=None):
        """Tejado a dos aguas con la cumbrera a lo largo de x. hastial: color de los triángulos de los lados."""
        ym = (y0 + y1) / 2
        A, C = x0 - alero, x1 + alero
        for y, s in ((y0 - alero, -1), (y1 + alero, 1)):
            zb = z - alero * alto / ((y1 - y0) / 2)
            self.cara([(A, y, zb), (C, y, zb), (C, ym, z + alto), (A, ym, z + alto)], col, (0, s * alto, (y1 - y0) / 2), lod)
        for x, s in ((x0, -1), (x1, 1)):
            self.cara([(x, y0, z), (x, y1, z), (x, ym, z + alto)], hastial if hastial is not None else col, (s, 0, 0), lod)

    def gente(self, x, y, n=5, ang=0.0, h=0.0, g=None):
        """Grupo de aficionados de pie (recortes de la tira «gente», se ven por los dos lados)."""
        g = R.randrange(4) if g is None else g
        a, w = g * 6 / 24, 0.4 * n
        self.cartel('gente', (x, y, h + 0.41), (math.sin(ang), math.cos(ang), 0), w, 0.82, (a, a + n / 24), doble=True)


R = random.Random(15)


# ---------- comprobación de huellas ----------
class Plano:
    """Lo que ya está ocupado. reserva() apunta la huella y anota el fallo si pisa la pista u otra cosa."""

    def __init__(self, L):
        d = L.d
        self.pista = Polygon(d['outline'], d['holes']).buffer(0)
        self.pit = LineString(d['pit']).buffer(1.05)
        self.isla = Polygon(d['holes'][0]).buffer(0)
        self.cosas, self.fallos, self.zonas = [], [], {}

    def reserva(self, nombre, poly, alto=True, zona=None, hueco=0.0):
        d = poly.distance(self.pista)
        if d < (ALTO_LIBRE if alto else 0.55) - 1e-6:
            self.fallos.append(f'{nombre}: a {d:.2f} m de la pista (en {poly.centroid.x:.1f}, {poly.centroid.y:.1f})')
        if poly.intersects(self.pit) and poly.intersection(self.pit).area > 0.02:
            self.fallos.append(f'{nombre}: pisa la calle de boxes')
        for n, q in self.cosas:
            if poly.distance(q) <= hueco and poly.intersection(q).area > 0.01:
                self.fallos.append(f'{nombre} pisa {n} ({poly.intersection(q).area:.2f} m2 en {poly.intersection(q).centroid.x:.1f}, {poly.intersection(q).centroid.y:.1f})')
        self.cosas.append((nombre, poly))
        if zona:
            self.zonas.setdefault(zona, []).append(poly)

    def cabe(self, poly, dpista, hueco=0.1):
        return (poly.distance(self.pista) >= dpista and not poly.intersects(self.pit) and
                all(poly.distance(q) >= hueco for _, q in self.cosas))

    def cierra(self):
        self.union = unary_union([q for _, q in self.cosas] + [self.pit])
        self.plista, self.ppista = prep(self.union), prep(self.pista)

    def libre(self, x, z, r, dpista):
        p = Point(x, z)
        return p.distance(self.pista) >= dpista + r and p.distance(self.union) >= r


def huella(s, x0, x1, y0, y1):
    """Rectángulo local de un sitio en el plano del juego."""
    q = [s.M @ Vector(p) for p in ((x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0))]
    return Polygon([(p.x, -p.y) for p in q])


def marco(L, i, lado, sep, u=0.0):
    """Sitio junto a la muestra i de la pista: lado 1 = por fuera, -1 = por dentro; sep m desde el eje; mira a la pista."""
    i %= L.n
    nv = -L.normal[i] * lado
    t = L.tangent(i)
    p = L.center[i] + nv * sep + t * u
    y = Vector((-nv[0], nv[1]))  # hacia la pista, en Blender
    return Sitio(p[0], p[1], math.atan2(-y.x, y.y))


# ---------- piezas del entorno ----------
def coche(s, col, lod=0):
    """Coche de 2,1 m: perfil extruido con morro, luna, techo y zaga; lunas oscuras."""
    c, luna = lin(col), lin(0x2a3644)
    P = [(-1.03, 0.2), (-1.0, 0.52), (-0.68, 0.58), (-0.42, 0.9), (0.3, 0.92), (0.62, 0.6), (1.0, 0.5), (1.04, 0.2)]
    a = s.mate(lod)
    for i in range(len(P) - 1):
        (x0, z0), (x1, z1) = P[i], P[i + 1]
        w0, w1 = (0.36 if z0 > 0.8 else 0.44), (0.36 if z1 > 0.8 else 0.44)
        n = s.R @ Vector((-(z1 - z0), 0, x1 - x0)).normalized()
        a.face([s.M @ Vector(p) for p in ((x0, -w0, z0), (x1, -w1, z1), (x1, w1, z1), (x0, w0, z0))], lit(n, luna if i in (2, 4) else c))
    for sg in (-1, 1):
        n = s.R @ Vector((0, sg, 0.2)).normalized()
        w = 0.44 * sg
        oface(a, [s.M @ Vector(p) for p in ((-1.03, w, 0.2), (1.04, w, 0.2), (1.0, w, 0.5), (0.62, w, 0.6), (-0.68, w, 0.58), (-1.0, w, 0.52))], lit(n, c), n)
        oface(a, [s.M @ Vector(p) for p in ((-0.68, w, 0.58), (0.62, w, 0.6), (0.3, 0.36 * sg, 0.92), (-0.42, 0.36 * sg, 0.9))], lit(n, luna), n)
        oface(a, [s.M @ Vector(p) for p in ((-0.9, w, 0.02), (0.9, w, 0.02), (0.9, w, 0.2), (-0.9, w, 0.2))], lin(0x121316), n)


def camion(s, k, lod=0):
    """Tráiler de equipo con su rótulo, cabeza tractora y toldo de trabajo."""
    col = [ROJO, 0xf4f4f0, 0x16181b][k]
    s.caja(-2.0, 1.6, -0.5, 0.5, 0.3, 1.62, col, tapa=0xd8d8d4)
    for sg in (-1, 1):
        s.cartel(f'camion{k}', (-0.2, 0.51 * sg, 1.02), (0, sg, 0), 3.5, 0.72)
    s.caja(-1.9, 2.6, -0.42, 0.42, 0.02, 0.3, OSCURO, lados='ns')
    s.caja(1.75, 2.75, -0.48, 0.48, 0.25, 1.05, col, lados='nsw')
    s.cara([(2.75, -0.48, 0.25), (2.75, 0.48, 0.25), (2.75, 0.48, 0.8), (2.75, -0.48, 0.8)], col, (1, 0, 0))
    s.cara([(2.75, -0.48, 0.8), (2.75, 0.48, 0.8), (2.5, 0.46, 1.4), (2.5, -0.46, 1.4)], 0x2a3644, (1, 0, 0.3))
    s.cara([(1.75, -0.48, 1.4), (2.5, -0.46, 1.4), (2.5, 0.46, 1.4), (1.75, 0.48, 1.4)], col, (0, 0, 1))
    for sg in (-1, 1):
        s.cara([(1.75, 0.48 * sg, 1.05), (2.65, 0.48 * sg, 1.05), (2.5, 0.46 * sg, 1.4), (1.75, 0.48 * sg, 1.4)], 0x2a3644, (0, sg, 0))


def carpa(s, w, d, h, col, alto=0.9, lod=0):
    """Carpa de pico con faldón a dos colores y postes."""
    c2 = 0xf4f4f0 if col != 0xf4f4f0 else ROJO
    e = [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)]
    for k in range(4):
        (x0, y0), (x1, y1) = e[k], e[(k + 1) % 4]
        xm, ym = (x0 + x1) / 2, (y0 + y1) / 2
        n = (xm, ym, w / 2)
        s.cara([(x0, y0, h), (xm, ym, h), (0, 0, h + alto)], col, n, lod)
        s.cara([(xm, ym, h), (x1, y1, h), (0, 0, h + alto)], c2, n, lod)
        s.cara([(x0, y0, h - 0.18), (x1, y1, h - 0.18), (x1, y1, h), (x0, y0, h)], col, (xm, ym, 0), lod)
        s.viga((x0 * 0.97, y0 * 0.97, 0), (x0 * 0.97, y0 * 0.97, h), 0.035, 0xe8e8e4, 1)


def tienda(s, col, tipo):
    """Tienda de campaña: canadiense o iglú."""
    if tipo:
        s.cil(0, 0, 0, 0.75, 0.52, 0.45, col, 7, tapa=False)
        s.cil(0, 0, 0.45, 0.52, 0, 0.27, shade(lin(col), 1.1), 7)
    else:
        for sg in (-1, 1):
            s.cara([(-0.85, 0.62 * sg, 0.02), (0.85, 0.62 * sg, 0.02), (0.85, 0, 0.9), (-0.85, 0, 0.9)], col, (0, sg, 0.6))
            s.cara([(0.85 * sg, -0.62, 0.02), (0.85 * sg, 0.62, 0.02), (0.85 * sg, 0, 0.9)], 0x5a4a3a if sg > 0 else col, (sg, 0, 0))


def caravana(s, col):
    s.caja(-1.15, 1.15, -0.5, 0.5, 0.22, 1.25, 0xf1ede4)
    for sg in (-1, 1):
        s.cara([(-1.15, 0.505 * sg, 0.45), (1.15, 0.505 * sg, 0.45), (1.15, 0.505 * sg, 0.62), (-1.15, 0.505 * sg, 0.62)], col, (0, sg, 0))
        s.cartel('ventanas', (0.1, 0.51 * sg, 0.9), (0, sg, 0), 1.5, 0.34, (0.38, 0.75))
    s.caja(-0.4, 0.4, -0.45, 0.45, 0.02, 0.22, OSCURO, 1, lados='ns')
    # toldo
    s.cara([(-0.9, 0.5, 1.2), (0.9, 0.5, 1.2), (0.9, 1.5, 0.95), (-0.9, 1.5, 0.95)], col, (0, 0.2, 1))
    s.cara([(-0.9, 0.5, 1.2), (0.9, 0.5, 1.2), (0.9, 1.5, 0.95), (-0.9, 1.5, 0.95)], shade(lin(col), 0.5), (0, -0.2, -1), 1)
    for x in (-0.88, 0.88):
        s.viga((x, 1.48, 0), (x, 1.48, 0.95), 0.025, 0xe8e8e4, 1)


def autobus(s):
    s.caja(-2.1, 2.1, -0.52, 0.52, 0.2, 1.6, AMARILLO, tapa=0xf4f4f0)
    for sg in (-1, 1):
        s.cartel('bus', (0, 0.53 * sg, 0.92), (0, sg, 0), 4.2, 1.3)
    s.cara([(2.11, -0.48, 0.8), (2.11, 0.48, 0.8), (2.11, 0.48, 1.45), (2.11, -0.48, 1.45)], 0x2a3644, (1, 0, 0))
    s.caja(-1.8, 1.8, -0.45, 0.45, 0.02, 0.2, OSCURO, lados='ns')


def bandera(s, x, y, alto, reg, lod=0, w=0.95, h=0.6):
    s.viga((x, y, 0), (x, y, alto), 0.03, 0xdfe3e6, lod)
    s.cartel(reg, (x + w / 2, y, alto - h / 2), (0, 1, 0), w, h, doble=True)


def puesto(s, k):
    """Puesto de comida: mostrador, toldo a rayas y rótulo luminoso."""
    col = [ROJO, AMARILLO, 0xe86a9a, 0xe0702a, AZUL, VERDE, AZUL, 0x8a5a34][k]
    s.caja(-1.1, 1.1, -0.7, 0.35, 0, 0.75, BLANCO, lados='nsew')
    s.caja(-1.1, 1.1, -0.75, -0.65, 0.75, 1.75, BLANCO)
    s.caja(-1.25, 1.25, -0.8, 0.45, 1.7, 1.8, col, base=True)
    for j in range(5):  # toldo
        x0 = -1.2 + j * 0.48
        s.cara([(x0, 0.45, 1.75), (x0 + 0.48, 0.45, 1.75), (x0 + 0.48, 1.05, 1.45), (x0, 1.05, 1.45)], col if j % 2 == 0 else 0xf4f4f0, (0, 0.5, 1))
    s.cartel(f'puesto{k}', (0, 0.47, 2.12), (0, 1, 0), 1.9, 0.6)
    s.cartel(f'puesto{k}', (0, -0.82, 1.3), (0, -1, 0), 1.7, 0.53)
    s.cartel('luz0', (0, -0.63, 1.25), (0, 1, 0), 1.9, 0.5)
    for x in (-1.05, 1.05):
        s.viga((x, 0.3, 0.7), (x, 0.3, 1.7), 0.035, 0xe8e8e4, 1)


def pantalla(s, k, w=5.4, alto=2.4):
    """Pantalla gigante sobre celosía, con el rótulo del circuito encima."""
    h = w * 9 / 16
    s.caja(-w / 2 - 0.15, w / 2 + 0.15, -0.35, 0, alto - 0.15, alto + h + 0.15, OSCURO, base=True)
    s.cartel(f'pantalla{k}', (0, 0.02, alto + h / 2), (0, 1, 0), w, h)
    s.cartel('nurburgring', (0, 0.02, alto + h + 0.48), (0, 1, 0), w * 0.9, w * 0.1, doble=True)
    s.cartel('ring', (0, -0.37, alto + h / 2), (0, -1, 0), w * 0.8, w * 0.3)
    for x in (-w / 2 + 0.2, w / 2 - 0.2):
        s.viga((x, -0.1, 0), (x, -0.1, alto), 0.08, ACERO, n=4)
        s.viga((x, -0.9, 0), (x, -0.25, alto), 0.05, ACERO)
        s.viga((x, -0.9, 0.05), (x, -0.1, alto * 0.6), 0.03, ACERO, 1)
    s.viga((-w / 2 + 0.2, -0.1, 0.2), (w / 2 - 0.2, -0.1, alto - 0.2), 0.035, ACERO, 1)
    s.viga((w / 2 - 0.2, -0.1, 0.2), (-w / 2 + 0.2, -0.1, alto - 0.2), 0.035, ACERO, 1)


def comisario(s, reg):
    """Torre de comisarios de pista: caseta sobre patas con su bandera."""
    for x in (-0.5, 0.5):
        for y in (-0.5, 0.5):
            s.viga((x, y, 0), (x, y, 1.3), 0.05, MADERA)
    s.caja(-0.65, 0.65, -0.65, 0.65, 1.3, 1.85, 0xe0702a, tapa=0xc4beb2, base=True)
    for x in (-0.6, 0.6):
        s.viga((x, -0.6, 1.85), (x, -0.6, 2.75), 0.035, 0xf4f4f0)
        s.viga((x, 0.6, 1.85), (x, 0.6, 2.65), 0.035, 0xf4f4f0, 1)
    s.cara([(-0.8, -0.8, 2.8), (0.8, -0.8, 2.8), (0.8, 0.8, 2.62), (-0.8, 0.8, 2.62)], 0xf4f4f0, (0, 0.1, 1))
    s.cara([(-0.8, -0.8, 2.79), (0.8, -0.8, 2.79), (0.8, 0.8, 2.61), (-0.8, 0.8, 2.61)], 0x8a8478, (0, -0.1, -1))
    s.gente(0, 0.1, 2, h=1.75, g=R.randrange(4))
    s.cartel(reg, (0.95, 0.66, 2.35), (0, 1, 0), 0.7, 0.45, doble=True)


def arbol(s, h, lod=0):
    """Árbol de hoja caduca en otoño: copa de tres bolas facetadas."""
    c = lin(R.choice(OTONO))
    s.cil(0, 0, 0, 0.09 * h / 2, 0.05 * h / 2, h * 0.5, 0x6b4a30, 4, lod, False)
    for k in range(3):
        a = k * 2.1 + s.ang
        q = h * (0.24 if k else 0.31)
        s.bola(math.cos(a) * h * 0.14 * (k > 0), math.sin(a) * h * 0.14 * (k > 0), h * (0.52 + 0.14 * (k == 0)), q, q, q * 0.85, jit(R, c, 0.12), lod)


def abeto(acc, x, z, h, y0=0.0, n=6, pisos=3, tronco=False):
    """Abeto: pisos de conos con vértices compartidos, más oscuros por abajo."""
    c = jit(R, lin(R.choice(ABETOS)), 0.14)
    M = TRS(B((x, z), y0), R.random() * 6)
    r = h * R.uniform(0.2, 0.26)
    v, f = [], []
    for p in range(pisos):
        z0, z1 = h * (0.1 + 0.72 * p / pisos), h * (0.1 + 0.9 * (p + 1.35) / (pisos + 0.35))
        rr = r * (1 - 0.72 * p / pisos)
        b = len(v)
        for k in range(n):
            a = 2 * math.pi * (k + 0.5 * p) / n
            v.append((rr * math.cos(a), rr * math.sin(a), z0))
        v.append((0, 0, min(z1, h)))
        f += [(b + k, b + (k + 1) % n, b + n) for k in range(n)]
    acc.shared(v, f, lambda lv, wv: lit(Vector((lv.x, lv.y, r * 0.8)).normalized(), shade(c, 0.6 if lv.length_squared and math.hypot(lv.x, lv.y) > 1e-4 else 1.25)), M)
    if tronco:
        vv, ff = K.prism(4, 0.035 * h, 0.03 * h, h * 0.16, 0, False)
        acc.shared(vv, ff, lin(0x5a4030), M)


def mata(s, x, y, r, col, lod=0):
    """Arbusto: media bola facetada."""
    c = jit(R, lin(col), 0.15)
    s.cil(x, y, 0, r, r * 0.8, r * 0.55, shade(c, 0.8), 6 - lod, lod, False)
    s.cil(x, y, r * 0.55, r * 0.8, 0, r * 0.45, c, 6 - lod, lod)


def grada(P, nombre, s, largo, filas, techo=None, rotulo=None, anima=None, zona=None, cara_=ROJO):
    """Tribuna: escalones de lado a lado, público recortado en cada fila (tiras del atlas) y cubierta volada con rótulo."""
    pf, ph, z0 = 0.72, 0.4, 0.55
    fondo = 0.35 + filas * pf
    P.reserva(nombre, huella(s, -largo / 2 - 0.3, largo / 2 + 0.3, -fondo - 0.5, 0.1), zona=zona)
    a, b = -largo / 2, largo / 2
    s.caja(a, b, -0.12, 0.0, 0, z0 + 0.35, 0xd8d2c6, lados='nsew')
    nm = max(1, int(largo // 3))
    for k in range(nm):  # vallas publicitarias en el murete
        s.cartel(f'marca{(k + filas) % 8}', (a + (k + 0.5) * largo / nm, 0.02, 0.46), (0, 1, 0), largo / nm * 0.94, 0.62)
    for k in range(filas):
        y0, y1, z = -0.35 - k * pf, -0.35 - (k + 1) * pf, z0 + k * ph
        s.cara([(a, y0, z), (b, y0, z), (b, y1, z), (a, y1, z)], [0xb9b3a6, 0xa9a296][k % 2], (0, 0, 1))
        s.cara([(a, y1, z), (b, y1, z), (b, y1, z + ph), (a, y1, z + ph)], [cara_, 0xf1ede4, AZUL][(k // 2) % 3], (0, 1, 0))
        # público
        x = a + 0.15
        while x < b - 0.6:
            w = min(R.choice([3.4, 4.6, 5.8]), b - 0.1 - x)
            if R.random() < 0.93:
                t = R.random() * (1 - w / 10.2)
                q = s
                if anima is not None:
                    q = s.hijo(0, 0)
                    q.rotulos = lambda g=anima[int((x - a) / largo * 5) % 2]: g
                q.cartel(f'grada{R.randrange(3)}', (x + w / 2, y0 - 0.42, z + 0.4), (0, 1, 0), w, 0.8, (t, t + w / 10.2))
            x += w + (0.35 if R.random() < 0.4 else 0.0)
    zt = z0 + filas * ph
    yb = -0.35 - filas * pf
    for x, sg in ((a, -1), (b, 1)):  # costados escalonados (una cara en rampa)
        s.cara([(x, 0, 0), (x, yb, 0), (x, yb, zt), (x, -0.35, z0)], 0xc9c2b4, (sg, 0, 0))
    s.cara([(a, yb, 0), (b, yb, 0), (b, yb, zt + 0.7), (a, yb, zt + 0.7)], 0xb0a99c, (0, -1, 0))
    s.cara([(a, yb, zt), (b, yb, zt), (b, yb, zt + 0.7), (a, yb, zt + 0.7)], 0x8a8478, (0, 1, 0))
    nb = max(2, int(largo // 5))
    for k in range(nb):  # trasera: pancartas y vomitorios
        x = a + (k + 0.5) * largo / nb
        s.cartel(['ring', 'pancarta0', 'marca1', 'pancarta3'][k % 4], (x, yb - 0.02, zt * 0.62), (0, -1, 0), min(3.0, largo / nb * 0.8), 0.7)
        s.caja(x - 0.5, x + 0.5, yb - 0.12, yb, 0, 1.0, 0x3a3f46, 1, lados='nsew')
    for k in range(int(largo // 4) + 1):  # pasillos
        x = min(b - 0.2, max(a + 0.2, a + k * 4))
        for j in range(filas):
            y0, z = -0.35 - j * pf, z0 + j * ph
            s.cara([(x - 0.17, y0, z + 0.01), (x + 0.17, y0, z + 0.01), (x + 0.17, y0 - pf * 0.5, z + 0.01), (x - 0.17, y0 - pf * 0.5, z + 0.01)], AMARILLO, (0, 0, 1), 1)
    if techo is not None:
        zr, yf = zt + 1.75, -0.9
        n = max(2, round(largo / 4.6))
        for k in range(n + 1):
            x = a + 0.15 + k * (largo - 0.3) / n
            s.viga((x, yb + 0.15, 0.0), (x, yb + 0.15, zr + 0.55), 0.08, 0xe8e8e4, n=4)
            s.viga((x, yb + 0.15, zr + 0.5), (x, yf, zr - 0.05), 0.055, 0xe8e8e4, n=3)
            s.viga((x, yb + 0.15, zt + 0.6), (x, (yb + yf) / 2, zr + 0.15), 0.045, 0xe8e8e4, 1)
        T = [(a - 0.3, yf + 0.1, zr), (b + 0.3, yf + 0.1, zr), (b + 0.3, yb - 0.4, zr + 0.62), (a - 0.3, yb - 0.4, zr + 0.62)]
        s.cara(T, techo, (0, 0.1, 1))
        s.cara([(x, y, z - 0.1) for x, y, z in T], 0xd8cdb8, (0, -0.1, -1), sombra=False)
        s.cara([(a - 0.3, yf + 0.1, zr - 0.42), (b + 0.3, yf + 0.1, zr - 0.42), (b + 0.3, yf + 0.1, zr), (a - 0.3, yf + 0.1, zr)], 0xf4f4f0, (0, 1, 0))
        s.cara([(a - 0.3, yf + 0.09, zr - 0.42), (b + 0.3, yf + 0.09, zr - 0.42), (b + 0.3, yf + 0.09, zr), (a - 0.3, yf + 0.09, zr)], 0x8a8478, (0, -1, 0))
        s.cara([(a - 0.3, yb - 0.4, zr + 0.3), (b + 0.3, yb - 0.4, zr + 0.3), (b + 0.3, yb - 0.4, zr + 0.62), (a - 0.3, yb - 0.4, zr + 0.62)], techo, (0, -1, 0))
        for x, sg in ((a - 0.3, -1), (b + 0.3, 1)):
            s.cara([(x, yf + 0.1, zr - 0.42), (x, yf + 0.1, zr), (x, yb - 0.4, zr + 0.62), (x, yb - 0.4, zr + 0.3)], techo, (sg, 0, 0))
        if rotulo:
            for k in range(rotulo):
                s.cartel('nurburgring', (a + (k + 0.5) * largo / rotulo, yf + 0.13, zr + 0.12), (0, 1, 0), min(7.2, largo / rotulo * 0.8), 0.8, doble=True)
        for k in range(max(2, int(largo // 5)) + 1):  # banderas en la cubierta
            x = a + k * largo / max(2, int(largo // 5))
            s.viga((x, yb, zr + 0.5), (x, yb, zr + 1.9), 0.03, 0xe8e8e4)
            s.cartel(f'bandera{k % 4}', (x + 0.5, yb, zr + 1.55), (0, 1, 0), 0.95, 0.6, doble=True)
    return fondo


def guirnalda(s, a, b, alto, n=9):
    """Cuerda con banderines y bombillas entre dos postes (detalle: Media y Alta)."""
    a, b = Vector(a), Vector(b)
    pts = [a.lerp(b, k / n) + UP * (alto - 0.55 * math.sin(math.pi * k / n)) for k in range(n + 1)]
    d = (b - a).normalized()
    nn = Vector((-d.y, d.x, 0))
    for p in (a, b):
        s.viga(p, p + UP * alto, 0.03, 0x6b4a30, 1)
    m = s.mate(1)
    for k in range(n):
        p, q = pts[k], pts[k + 1]
        c = lin(LONAS[k % 7])
        w = p.lerp(q, 0.5) - UP * 0.3
        for g in (1, -1):
            oface(m, [s.M @ p, s.M @ q, s.M @ w], c, s.R @ (nn * g))


# ---------- suelos ----------
def capa(nombre, mat, polys, h, col, uv=None):
    """Polígonos de shapely a la altura h."""
    a = malla(nombre, mat)
    c = lin(col) if isinstance(col, int) else col
    for g in polys:
        for p in getattr(g, 'geoms', [g]):
            if p.geom_type != 'Polygon' or p.area < 0.05:
                continue
            p = p.simplify(0.02)
            K.poly_faces(a, [list(p.exterior.coords)[:-1]] + [list(r.coords)[:-1] for r in p.interiors], h, c, uv)


def lado_exterior(L, i):
    """1 si por fuera de la curva i cae el exterior del circuito, -1 si cae la isla."""
    t0, t1 = L.tangent(i - 6), L.tangent(i + 6)
    giro = t0[0] * t1[1] - t0[1] * t1[0]
    nv = L.normal[i % L.n]
    dentro = t0[0] * nv[1] - t0[1] * nv[0]  # signo del lado de la isla
    return 1 if giro * dentro > 0 else -1


def escapatoria(L, P, i, lado, largo=22, ancho=3.0):
    """Media luna de grava por fuera de una curva."""
    dentro, fuera = [], []
    for k in range(-largo, largo + 1):
        j = (i + k) % L.n
        nv = -L.normal[j] * lado
        c = L.center[j]
        dentro.append(c + nv * (MITAD + 0.1))
        fuera.append(c + nv * (MITAD + 0.35 + ancho * math.cos(k / largo * math.pi / 2) ** 0.7))
    q = Polygon(dentro + fuera[::-1]).buffer(0).buffer(0.2).buffer(-0.2)
    return q.difference(P.pista.buffer(0.12))


# ---------- relieve ----------
CASTILLO = (-43.5, -13.0)
R_COLINA = 14.5


def alto_colina(x, z):
    """Colina del castillo: 7 m, con meseta arriba y falda irregular."""
    dx, dz = x - CASTILLO[0], z - CASTILLO[1]
    r, a = math.hypot(dx, dz), math.atan2(dz, dx)
    q = r / (R_COLINA * (1 + 0.06 * math.sin(3 * a + 1) + 0.05 * math.sin(5 * a)))
    if q >= 1:
        return 0.0
    q = max(0.0, (q - 0.24) / 0.76)
    return 7.0 * (1 - q * q * (3 - 2 * q)) * (1 + 0.05 * math.sin(4 * a + r))


def punto_loma(a, t):
    """Anillo de lomas: a = ángulo, t = 0 (pie) a 1 (cresta), más la falda de detrás hasta 1,35."""
    k = 1 + 0.05 * math.sin(3 * a + 0.6)
    n = 2.6  # superelipse: rectángulo redondeado alrededor del circuito
    c, s = math.cos(a), math.sin(a)
    q = (abs(c) ** n + abs(s) ** n) ** (-1 / n)
    x, z = c * q * (84 + 25 * t) * k, s * q * (65 + 26 * t) * k
    cresta = 9.5 + 4.2 * math.sin(2 * a + 0.8) + 3.0 * math.sin(5 * a + 2.0) + 1.8 * math.sin(9 * a)
    h = cresta * (t * t * (3 - 2 * t) if t < 1 else 1 - (t - 1) * 1.2) + (0.5 * math.sin(11 * a + 5 * t) if 0 < t < 1.2 else 0)
    return x, z, max(0.0, h) - (0.12 if t == 0 else 0)


# ---------- el entorno, por zonas ----------
def recta(L, P):
    """Gran tribuna, zona fan, noria, escenario y aparcamiento por fuera de la recta de meta."""
    crowd = [malla('nocast_anim_crowd_a', 'atlas', (26, -3)), malla('nocast_anim_crowd_b', 'atlas', (18, 0))]
    s = marco(L, 64, 1, 5.0)
    grada(P, 'tribuna principal', s, 28.0, 9, AZUL, 3, crowd, 'recta')
    for k in range(9):  # banderas delante de la tribuna, junto a la meta
        q = marco(L, 8 + k * 14, 1, 3.15)
        q.viga((0, 0, 0), (0, 0, 2.6), 0.028, 0xdfe3e6)
        q.cartel(['cuadros', 'bandera1', 'bandera2', 'bandera0'][k % 4], (0.42, 0, 2.3), (0, 1, 0), 0.8, 0.5, doble=True)
    # zona fan: dos filas de puestos enfrentadas y gente
    f = marco(L, 64, 1, 0)
    y0 = -12.9
    n = 0
    for fila, (y, g) in enumerate(((y0 - 1.6, math.pi), (y0 - 7.4, 0.0))):
        for k in range(5):
            x = -12.0 + k * 3.9 + fila * 0.8
            q = f.hijo(x, y, g)
            P.reserva(f'puesto {n}', huella(q, -1.3, 1.3, -0.85, 1.1), zona='fan')
            puesto(q, n % 8)
            q.gente(R.uniform(-0.5, 0.5), 1.5, R.choice([3, 4, 5]), R.uniform(-0.3, 0.3))
            n += 1
    for k in range(7):
        q = f.hijo(-12.5 + k * 3.1, y0 - 4.5 + R.uniform(-0.6, 0.6), R.random() * 6)
        P.reserva(f'mesa {k}', huella(q, -0.8, 0.8, -0.8, 0.8), zona='fan')
        q.cil(0, 0, 0.0, 0.08, 0.05, 1.55, 0xe8e8e4, 4, 1, False)
        q.cil(0, 0, 0.42, 0.42, 0.42, 0.06, 0xe8dcc4, 7)
        q.cil(0, 0, 1.45, 0.95, 0, 0.45, LONAS[k % 7], 8)
        q.cil(0, 0, 1.44, 0.0011, 0.95, 0.01, shade(lin(LONAS[k % 7]), 0.5), 8, 1, False)
        q.gente(0.1, -0.65, 3)
    for k in range(5):
        x = -14.3 + k * 4.4
        guirnalda(f, (x, y0 - 2.9, 0), (x + 4.4, y0 - 6.0, 0), 2.5)
    # escenario de conciertos, mirando a los puestos
    q = f.hijo(12.4, y0 - 4.6, math.pi / 2)
    P.reserva('escenario', huella(q, -3.0, 3.0, -2.2, 1.6), zona='fan')
    q.caja(-2.8, 2.8, -1.8, 1.0, 0, 0.6, 0x3a3f46, tapa=0x6a5a4a)
    q.caja(-2.8, 2.8, -2.0, -1.8, 0.6, 3.1, 0x2b2036)
    q.cartel('pantalla1', (0, -1.77, 1.95), (0, 1, 0), 3.4, 1.9)
    q.cara([(-3.0, 1.2, 3.3), (3.0, 1.2, 3.3), (3.0, -2.1, 3.0), (-3.0, -2.1, 3.0)], ROJO, (0, 0, 1))
    q.cara([(-3.0, 1.2, 3.25), (3.0, 1.2, 3.25), (3.0, -2.1, 2.95), (-3.0, -2.1, 2.95)], 0x4a3040, (0, 0, -1))
    q.cartel('pancarta3', (0, 1.22, 3.35), (0, 1, 0), 4.0, 0.7, doble=True)
    for x in (-2.8, 2.8):
        q.viga((x, 0.95, 0), (x, 0.95, 3.25), 0.08, ACERO, n=4)
        q.caja(x * 0.86 - 0.35, x * 0.86 + 0.35, 0.3, 0.8, 0.6, 1.9, 0x16181b)
    for k in range(5):
        q.cartel(f'luz{1 + k}', (-2 + k, 1.0, 3.1), (0, 1, 0), 0.3, 0.2)
    q.gente(0, -0.4, 4, h=0.6)
    # aparcamiento lleno (filas de coches) entre la zona fan y la carretera
    y1 = y0 - 10.4
    lot = huella(f, -15.5, 12.5, y1 - 9.6, y1)
    P.reserva('aparcamiento', lot, zona='parking')
    capa('nocast_floor_asfalto', 'asfalto', [lot], H_VIA, 0xc8c8c8, 4.0)
    for fila in range(4):
        y = y1 - 1.35 - [0, 2.4, 4.9, 7.0][fila] * 1.0
        for k in range(21):
            x = -14.7 + k * 1.3
            m = f.hijo(x - 0.65, y)
            capa('nocast_floor_kerbs_via', 'mate', [huella(m, -0.03, 0.03, -1.1, 1.1)], H_VIA + 0.02, 0xf0f0ea)
            if k < 20 and R.random() < 0.86:
                c = f.hijo(x, y + R.uniform(-0.1, 0.1), math.pi / 2 * (1 if R.random() < 0.6 else -1) + R.uniform(-0.04, 0.04), H_VIA)
                coche(c, R.choice(COCHES), 1 if (fila + k) % 2 else 0)
    for x in (-14.9, 11.9):
        q = f.hijo(x, y1 - 4.8)
        q.viga((0, 0, 0), (0, 0, 2.6), 0.05, ACERO)
        q.cartel('puesto6', (0, 0.06, 2.8), (0, 1, 0), 1.7, 0.53, doble=True)
    # la noria, a la vista desde toda la recta
    nx, nz = -4.6, 11.4
    ang = 0.42
    s = Sitio(nx, nz, ang)
    P.reserva('noria', huella(s, -5.9, 5.9, -1.7, 1.7), zona='noria')
    H, RN = 6.6, 5.3
    for y in (-0.75, 0.75):
        for sg in (-1, 1):
            s.viga((sg * 2.5, y * 1.7, 0), (0, y, H), 0.13, 0xf4f4f0, n=4)
        s.viga((-1.25, y * 1.35, H / 2), (1.25, y * 1.35, H / 2), 0.07, 0xf4f4f0)
    s.caja(-2.9, 2.9, -1.6, 1.6, 0, 0.3, 0x7a4fb0, tapa=0xd8cdb8)
    s.caja(-4.6, -3.4, 0.4, 1.4, 0, 1.3, AMARILLO, tapa=ROJO)
    w = malla('anim_orbit_noria', 'mate', (nx, nz))
    piv = Vector(B((nx, nz), H))
    # se modela tumbada (eje Z local) y el nodo la pone de pie: anim_orbit gira sobre su Z de Blender
    NORIA.update(origen=piv, giro=(math.pi / 2, 0, ang))
    ra = Sitio(0, 0, acc=w)
    nr = 14
    for y in (-0.6, 0.6):
        for k in range(nr):
            a0, a1 = 2 * math.pi * k / nr, 2 * math.pi * (k + 1) / nr
            p0, p1 = Vector((RN * math.cos(a0), RN * math.sin(a0), y)), Vector((RN * math.cos(a1), RN * math.sin(a1), y))
            ra.viga(p0, p1, 0.07, [ROJO, 0xf4f4f0][k % 2])
            if k % 2 == 0:
                ra.viga((0, 0, y), p0, 0.045, 0xf4f4f0)
    for k in range(nr):  # cabinas redondas (iguales giren como giren)
        a0 = 2 * math.pi * k / nr
        ra.bola(RN * math.cos(a0), RN * math.sin(a0), 0, 0.55, 0.55, 0.5, LONAS[k % 7])
    ra.cil(0, 0, -0.8, 0.5, 0.5, 1.6, AMARILLO, 8)
    # pantalla gigante al fondo de la recta
    s = Sitio(1.6, 3.6, math.radians(-62))
    P.reserva('pantalla recta', huella(s, -3.0, 3.0, -1.0, 0.1), zona='pantalla')
    pantalla(s, 0)


NORIA = {}


def boxes(L, P):
    """Edificio de boxes con garajes, terraza y torre de control, y el paddock en la isla."""
    s = marco(L, 62, -1, 5.35)
    n, w, d, h = 7, 2.25, 4.0, 2.3
    a, b = -n * w / 2, n * w / 2
    P.reserva('boxes', huella(s, a - 0.1, b + 0.1, -d, 0), zona='boxes')
    s.caja(a, b, -d, 0, 0, h, 0xe9e6de, lados='sew')
    for k in range(n):
        x = a + (k + 0.5) * w
        s.cartel(f'garaje{k % 3}', (x, 0.0, h / 2), (0, 1, 0), w, h)
        s.caja(x - w / 2 - 0.05, x - w / 2 + 0.05, -0.05, 0.18, 0, h, ROJO, 1)
        s.cartel('ventanas', (x, -d - 0.02, 1.45), (0, -1, 0), w * 0.85, 0.5, (0.25, 0.75))
        s.caja(x - 0.4, x + 0.4, -d - 0.08, -d, 0, 1.0, [ROJO, AZUL, VERDE][k % 3])
    # voladizo, planta alta retranqueada y terraza con sombrillas y gente
    s.caja(a - 0.15, b + 0.15, -d - 0.15, 0.75, h, h + 0.16, 0xf4f4f0, tapa=0xc8bfae, base=True)
    s.caja(a + 0.6, b - 4.6, -d + 0.1, -1.9, h + 0.16, h + 1.7, 0xf1ede4, tapa=0x9aa1a9)
    for y, g in ((-1.88, 1), (-d + 0.08, -1)):
        for k in range(3):
            lw = (b - 4.6 - a - 0.6) / 3
            s.cartel('ventanas', (a + 0.6 + (k + 0.5) * lw, y, h + 1.0), (0, g, 0), lw * 0.97, 0.85)
    s.caja(a + 0.4, b - 4.4, -d - 0.05, -1.4, h + 1.7, h + 1.85, AZUL, base=True)
    s.cartel('nurburgring', (a + 5.5, -1.38, h + 2.25), (0, 1, 0), 7.0, 0.8, doble=True)
    for y in (0.7, ):
        s.viga((a, y, h + 0.62), (b, y, h + 0.62), 0.03, 0xf4f4f0)
        for k in range(12):
            x = a + k * (b - a) / 11
            s.viga((x, y, h + 0.16), (x, y, h + 0.62), 0.02, 0xf4f4f0, 1)
    for k in range(5):
        x = a + 1.4 + k * 2.2
        s.gente(x, 0.2 - (k % 2) * 0.5, 4, h=h + 0.16)
    for k in range(3):
        x = b - 3.8 + k * 1.5
        s.cil(x, -2.8, h + 0.16, 0.03, 0.03, 1.2, 0xe8e8e4, 3, 1, False)
        s.cil(x, -2.8, h + 1.2, 0.7, 0, 0.32, LONAS[k], 7)
        s.gente(x, -2.1, 3, h=h + 0.16)
    # torre de control en el extremo de la meta
    t = s.hijo(a - 1.35, -1.9)
    P.reserva('torre de control', huella(t, -1.2, 1.2, -1.2, 1.2), zona='boxes')
    t.caja(-0.85, 0.85, -0.85, 0.85, 0, 5.0, 0xe9e6de)
    for k in range(3):
        for g, c in (((0, 1, 0), (0, 0.86)), ((-1, 0, 0), (-0.86, 0)), ((0, -1, 0), (0, -0.86))):
            t.cartel('ventanas', (c[0], c[1], 1.1 + k * 1.35), g, 1.2, 0.5, (0.5, 0.75))
    t.caja(-1.25, 1.25, -1.25, 1.25, 5.0, 5.35, ROJO, base=True)
    for g, c in (((0, 1, 0), (0, 1.12)), ((-1, 0, 0), (-1.12, 0)), ((0, -1, 0), (0, -1.12)), ((1, 0, 0), (1.12, 0))):
        t.cartel('ventanas', (c[0], c[1], 5.85), g, 2.24, 1.0, (0.0, 0.5))
    t.caja(-1.35, 1.35, -1.35, 1.35, 6.35, 6.6, 0xf4f4f0, base=True)
    t.cartel('ring', (0, 1.0, 7.05), (0, 1, 0), 2.0, 0.8, doble=True)
    t.viga((0.8, -0.8, 6.6), (0.8, -0.8, 9.0), 0.04, ROJO)
    # muro de boxes con los colores del circuito y puestos de mando
    pit = L.pit
    m = malla('vis_z1', 'mate', SECTORES[1])
    for i in range(62, len(pit) - 14, 6):
        p, q = pit[i], pit[i + 6]
        t2 = (q - p) / np.linalg.norm(q - p)
        nn = np.array([-t2[1], t2[0]])
        if L.dist_to_center(*(p + nn)) > L.dist_to_center(*p):
            nn = -nn
        for z0, z1, c in ((0, 0.5, HORMIGON), (0.5, 0.64, AZUL if (i // 6) % 2 else ROJO)):
            for g in (1, -1):
                o = nn * (1.08 + 0.07 * g)
                v = Vector((nn[0], -nn[1], 0)) * g
                oface(m, [B(p + o, z0), B(q + o, z0), B(q + o, z1), B(p + o, z1)], lit(v, lin(c)), v)
        oface(m, [B(p + nn * 1.15, 0.64), B(q + nn * 1.15, 0.64), B(q + nn * 1.01, 0.64), B(p + nn * 1.01, 0.64)], lin(0xf4f4f0), UP)
    # paddock: tráileres de los equipos en fila, carpas de trabajo, coches y neumáticos
    f = marco(L, 1035, -1, 0)
    puestos = 0
    for k in range(5):  # paralelos a la recta de la curva 12 a la 13, y detrás las carpas de trabajo con su coche
        q = f.hijo(-15.5 + k * 5.5, -4.95, math.pi)
        g = huella(q, -2.05, 2.8, -0.6, 0.6)
        if P.cabe(g, ALTO_LIBRE):
            P.reserva(f'tráiler {k}', g, zona='paddock')
            camion(q, k % 3)
            puestos += 1
    for k in range(8):
        c = f.hijo(-15.6 + k * 2.6, -7.1)
        g = huella(c, -0.95, 0.95, -1.1, 1.1)
        if P.cabe(g, ALTO_LIBRE):
            P.reserva(f'carpa paddock {k}', g, zona='paddock')
            carpa(c, 1.8, 2.1, 1.35, [ROJO, AZUL, VERDE, AMARILLO, 0xe0702a][k % 5], 0.55)
            coche(c.hijo(0, 0, math.pi / 2), R.choice(COCHES), 1)
            c.gente(0, -1.0, 4)
    print(f'  tráileres {puestos}')


def esparce_paddock(L, P):
    """Lo que queda libre en la isla: pilas de ruedas, bidones, coches, sombrillas, balas de paja y vallas bajas."""
    zona = P.isla
    x0, z0, x1, z1 = zona.bounds
    for _ in range(5200):
        x, z = R.uniform(x0, x1), R.uniform(z0, z1)
        if not zona.contains(Point(x, z)):
            continue
        d = Point(x, z).distance(P.pista)
        bolsa = x > -9 and z < -6
        k = R.random()
        s = Sitio(x, z, R.random() * 6.28)
        if bolsa and d > 3.6 and k < 0.10:
            g = huella(s, -1.2, 1.2, -0.6, 0.6)
            if P.cabe(g, 1.2, 0.25):
                P.reserva('coche paddock', g, False)
                coche(s, R.choice(COCHES))
        elif bolsa and d > 3.6 and k < 0.2:
            g = huella(s, -1.05, 1.05, -1.05, 1.05)
            if P.cabe(g, ALTO_LIBRE, 0.25):
                P.reserva('carpa', g)
                carpa(s, 1.9, 1.9, 1.3, R.choice(LONAS), 0.6)
                s.gente(0, -0.3, 3)
        elif k < 0.34:
            g = huella(s, -0.65, 0.65, -0.45, 0.45)
            if P.cabe(g, 0.9, 0.3):
                P.reserva('ruedas', g, False)
                for a, b, n in ((-0.32, 0, 3), (0.3, 0.05, 2)):
                    pila(s, R.randrange(3), a, b, 0.27, 0.19 * n)
        elif k < 0.42:
            g = huella(s, -0.6, 0.6, -0.4, 0.4)
            if P.cabe(g, 0.9, 0.35):
                P.reserva('paja', g, False)
                paca(s)
        elif bolsa and k < 0.52:
            g = huella(s, -0.7, 0.7, -0.35, 0.35)
            if P.cabe(g, 1.0, 0.2):
                P.reserva('gente', g, False)
                s.gente(0, 0, R.choice([2, 3, 4]))
        elif k < 0.7:
            r = R.uniform(0.25, 0.48)
            g = Point(x, z).buffer(r)
            if P.cabe(g, 0.8, 0.12) and (not bolsa or R.random() < 0.4):
                P.reserva('mata', g, False)
                mata(s, 0, 0, r, R.choice([0x7a8f3a, 0xc9a23a, 0x5f7f36, 0xb8702c]))


def pila(s, k, x=0.0, y=0.0, r=0.28, h=0.56):
    """Pila de neumáticos: prisma de 6 lados con las ruedas dibujadas (k = color de la banda)."""
    g = s.rotulos()
    u0, v0, u1, v1 = atlas.uv(f'rueda{k}')
    P6 = [Vector((x + r * math.cos(math.pi * q / 3), y + r * math.sin(math.pi * q / 3), 0)) for q in range(6)]
    for q in range(6):
        a, b = P6[q], P6[(q + 1) % 6]
        n = s.R @ (a + b - Vector((2 * x, 2 * y, 0))).normalized()
        c = lit(n, (1, 1, 1, 1))
        g.face([s.M @ a, s.M @ b, s.M @ (b + UP * h), s.M @ (a + UP * h)], c, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    u0, v0, u1, v1 = atlas.uv('rueda_tapa')
    g.face([s.M @ (p + UP * h) for p in P6], (1, 1, 1, 1),
           [((u0 + u1) / 2 + (u1 - u0) * 0.5 * math.cos(math.pi * q / 3), (v0 + v1) / 2 + (v1 - v0) * 0.5 * math.sin(math.pi * q / 3)) for q in range(6)])


def paca(s):
    s.caja(-0.5, 0.5, -0.27, 0.27, 0, 0.42, 0xd9b45a)
    for x in (-0.22, 0.22):
        s.caja(x - 0.03, x + 0.03, -0.28, 0.28, 0, 0.43, 0xc0392b, 1)


def castillo(L, P):
    """La colina de Nürburg: torre redonda en ruinas, murallas rotas, arco, y el bosque en la falda."""
    cx, cz = CASTILLO
    n, anillos = 28, [0, 0.16, 0.3, 0.45, 0.6, 0.78, 1.0]
    contorno = []
    a = malla('nocast_lomas', 'prado')
    def pt(k, q):
        t = 2 * math.pi * k / n
        r = R_COLINA * (1 + 0.06 * math.sin(3 * t + 1) + 0.05 * math.sin(5 * t)) * q
        x, z = cx + r * math.cos(t), cz + r * math.sin(t)
        return x, z
    V, uv = [], []
    for q in anillos:
        for k in range(n):
            x, z = pt(k, q)
            V.append(B((x, z), alto_colina(x, z) - (0.03 if q == 1 else 0)))
            if q == 1:
                contorno.append((x, z))
    base = len(a.v)
    a.v.extend(V)
    for i in range(len(anillos) - 1):
        for k in range(n):
            f = (i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k)
            if i == 0:
                f = f[1:]
            p = [V[j] for j in f]
            nn = (p[1] - p[0]).cross(p[2] - p[0])
            if nn.z < 0:
                f, p = f[::-1], p[::-1]
            a.f.append(tuple(base + j for j in f))
            a.c.append([lin(0xd8e0c0 if q.z > 5 else 0xc4cfae) for q in p])
            a.uv.append([(q.x / 8, q.y / 8) for q in p])
    P.reserva('colina', Polygon(contorno), zona='colina')
    h = 6.9
    s = Sitio(cx, cz, 0.3, h)
    # torre del homenaje: tres anillos de piedra (atlas), almenas rotas y bandera
    def muro_redondo(x, y, r, z0, z1, nn=12, hueco=()):
        g = s.rotulos()
        u0, v0, u1, v1 = atlas.uv('piedra')
        for k in range(nn):
            if k in hueco:
                continue
            t0, t1 = 2 * math.pi * k / nn, 2 * math.pi * (k + 1) / nn
            p0, p1 = Vector((x + r * math.cos(t0), y + r * math.sin(t0), 0)), Vector((x + r * math.cos(t1), y + r * math.sin(t1), 0))
            m = s.R @ Vector((math.cos((t0 + t1) / 2), math.sin((t0 + t1) / 2), 0))
            c = 0.62 + 0.38 * max(0, m.dot(Vector((-0.74, -0.6, 0)).normalized()))
            zt = z1 if not callable(z1) else z1(k)
            g.face([s.M @ (p0 + UP * z0), s.M @ (p1 + UP * z0), s.M @ (p1 + UP * zt), s.M @ (p0 + UP * zt)],
                   [(c * 0.8,) * 3 + (1,)] * 2 + [(c, c, c * 0.97, 1)] * 2, [(u0, v0), (u0 + (u1 - u0) * 0.5, v0), (u0 + (u1 - u0) * 0.5, v1), (u0, v1)])
    for j in range(3):
        muro_redondo(0, 0, 1.75 - 0.05 * j, -0.6 + j * 2.4, 1.8 + j * 2.4 if j < 2 else (lambda k: 6.6 + [0, 0.7, 0, 0.7, 0, 0.7, -0.5, -1.4, -1.9, -1.1, 0, 0.7][k]))
    s.cil(0, 0, 5.0, 1.62, 1.62, 0.1, 0x5a5048, 12)
    s.cil(0, 0, 4.1, 1.95, 1.95, 0.22, PIEDRA, 12)
    for k in range(3):  # saeteras
        s.caja(-0.12, 0.12, 1.66, 1.78, 1.0 + k * 1.5, 1.6 + k * 1.5, 0x1c1814)
    s.viga((0, 0, 5.0), (0, 0, 9.6), 0.05, 0xe8e8e4)
    s.cartel('bandera0', (0.85, 0, 9.1), (0, 1, 0), 1.6, 0.95, doble=True)
    # recinto: lienzos de muralla de altura rota, torreón menor y arco
    pts = [(-3.2, 2.2), (0.8, 3.4), (3.6, 1.6), (3.4, -2.0), (0.2, -3.3), (-3.0, -2.2)]
    for k, (x0, y0) in enumerate(pts):
        x1, y1 = pts[(k + 1) % len(pts)]
        if k == 4:
            continue
        d = math.hypot(x1 - x0, y1 - y0)
        q = s.hijo((x0 + x1) / 2, (y0 + y1) / 2, math.atan2(y1 - y0, x1 - x0))
        tr = 4
        for j in range(tr):
            hh = 1.3 + 0.9 * abs(math.sin(k * 2.1 + j * 1.7))
            u0, u1 = -d / 2 + j * d / tr, -d / 2 + (j + 1) * d / tr
            q.caja(u0, u1, -0.2, 0.2, -1.0, hh, shade(lin(PIEDRA), 0.85 + 0.12 * (j % 2)))
    muro_redondo(3.6, 1.6, 0.85, -1.0, lambda k: 2.9 + (0.4 if k % 2 else 0), 8)
    s.cil(3.6, 1.6, 2.6, 0.8, 0.8, 0.05, 0x5a5048, 8)
    q = s.hijo(-1.4, -2.75, 0.3)
    q.caja(-0.95, -0.5, -0.3, 0.3, -1, 1.9, PIEDRA), q.caja(0.5, 0.95, -0.3, 0.3, -1, 1.6, PIEDRA), q.caja(-0.6, 0.6, -0.28, 0.28, 1.5, 2.0, 0x8a7a66, base=True)
    for k in range(9):  # piedras caídas
        t = R.random() * 6.28
        r = R.uniform(4.2, 5.4)
        x, z = cx + r * math.cos(t), cz + r * math.sin(t)
        Sitio(x, z, t, alto_colina(x, z)).bola(0, 0, 0.1, 0.45, 0.35, 0.3, PIEDRA, k % 2)
    # el bosque de la falda, con claros hacia la pista para que se vea la torre
    puestos = []
    tries = 0
    while len(puestos) < 140 and tries < 4000:
        tries += 1
        t, q = R.random() * 6.28, R.uniform(0.42, 0.97)
        x, z = cx + R_COLINA * q * math.cos(t), cz + R_COLINA * q * math.sin(t)
        if any(math.hypot(x - a_, z - b_) < 1.0 for a_, b_ in puestos):
            continue
        puestos.append((x, z))
        alto = R.uniform(1.8, 2.9) if q < 0.65 else R.uniform(2.4, 4.0)
        lod = len(puestos) % 3 > 0
        abeto(Sitio(cx, cz).mate(lod), x, z, alto, alto_colina(x, z) - 0.15, 6, 2)


def casa(P, s, w, d, h, k, techo, zona):
    P.reserva('casa', huella(s, -w / 2 - 0.2, w / 2 + 0.2, -d / 2 - 0.2, d / 2 + 0.2), zona=zona)
    for y, g in ((d / 2, 1), (-d / 2, -1)):
        s.cartel(f'casa{k}', (0, y, h / 2), (0, g, 0), w, h)
    for x, g in ((w / 2, 1), (-w / 2, -1)):
        s.cartel(f'casa{k}', (x, 0, h / 2), (g, 0, 0), d, h)
    s.tejado(-w / 2, w / 2, -d / 2, d / 2, h, d * 0.55, techo, 0.22, hastial=[0xf3ead6, 0xe8cfa0][k])
    s.caja(w * 0.2, w * 0.2 + 0.3, d * 0.12, d * 0.12 + 0.3, h, h + d * 0.62, 0x8a5a44)


def pueblo(L, P):
    """Pueblecito de entramado de madera con su iglesia, a la izquierda de la curva 7."""
    cx, cz = -73.0, 20.0
    s = Sitio(cx, cz, 0.5)
    P.reserva('iglesia', huella(s, -2.9, 3.6, -1.7, 1.7), zona='pueblo')
    s.caja(-1.4, 3.4, -1.4, 1.4, 0, 2.6, 0xf3ead6)
    s.tejado(-1.4, 3.4, -1.4, 1.4, 2.6, 1.9, 0x7a3a2c, 0.2, hastial=0xf3ead6)
    s.caja(-2.8, -1.2, -0.8, 0.8, 0, 5.2, 0xf6efe0)
    s.cil(-2.0, 0, 5.2, 1.25, 0, 3.8, 0x3f5a5a, 4)
    for g in (-1, 1):
        for x in (0, 1.6):
            s.cartel('luz4', (x, 1.41 * g, 1.5), (0, g, 0), 0.45, 1.1)
        s.cartel('luz0', (-2.0, 0.81 * g, 4.4), (0, g, 0), 0.7, 0.7)
    s.cartel('luz0', (-1.19, 0, 4.4), (1, 0, 0), 0.7, 0.7)
    n = 0
    for k in range(400):
        x, z = R.uniform(-88, -62), R.uniform(3, 40)
        q = Sitio(x, z, R.choice([0.5, 0.5 + math.pi / 2]) + R.uniform(-0.15, 0.15))
        w, d = R.uniform(2.6, 3.6), R.uniform(2.1, 2.5)
        g = huella(q, -w / 2 - 0.5, w / 2 + 0.5, -d / 2 - 0.5, d / 2 + 0.5)
        if n < 15 and P.cabe(g, 5, 0.5):
            casa(P, q, w, d, R.uniform(1.7, 2.3), n % 2, R.choice([0x8a4230, 0xa04a34, 0x6f3a30, 0x5a5048]), 'pueblo')
            n += 1


def camping(L, P, nombre, poly, n, zona):
    """Camping de aficionados: tiendas, caravanas, barbacoas, banderas y guirnaldas dentro de un polígono."""
    x0, z0, x1, z1 = poly.bounds
    pp = prep(poly)
    capa('nocast_floor_prado', 'prado', [poly.difference(P.pista.buffer(1))], H_HIERBA, 0xe6e0b0, 8.0)
    P.zonas.setdefault(zona, [])
    caravanas = puestas = 0
    postes = []
    for _ in range(n * 60):
        if puestas >= n:
            break
        x, z = R.uniform(x0, x1), R.uniform(z0, z1)
        s = Sitio(x, z, R.choice([0, 1.57, 3.14, 4.71]) + R.uniform(-0.3, 0.3))
        k = R.random()
        if k < 0.24:
            g = huella(s, -1.25, 1.25, -0.6, 1.6)
        elif k < 0.7:
            g = huella(s, -0.95, 0.95, -0.75, 0.75)
        elif k < 0.8:
            g = huella(s, -1.1, 1.1, -0.5, 0.5)
        else:
            g = huella(s, -0.9, 0.9, -0.6, 0.6)
        if not pp.contains(g) or not P.cabe(g, ALTO_LIBRE, 0.28):
            continue
        P.reserva(nombre, g, zona=zona)
        puestas += 1
        if k < 0.24:
            caravana(s, R.choice(LONAS[:6]))
            caravanas += 1
        elif k < 0.7:
            tienda(s, R.choice(LONAS), R.random() < 0.5)
        elif k < 0.8:
            coche(s, R.choice(COCHES))
        elif k < 0.9:  # barbacoa con su corro
            s.cil(-0.5, 0, 0.3, 0.2, 0.26, 0.16, 0x23262b, 6)
            s.cartel('luz1', (-0.5, 0.0, 0.5), (0, 1, 0), 0.3, 0.12, doble=True)
            s.viga((-0.5, 0, 0), (-0.5, 0, 0.3), 0.04, 0x23262b, 1)
            s.gente(0.2, -0.4, 4)
        else:
            s.gente(0, 0, 4)
            bandera(s, -0.8, 0.2, R.uniform(2.2, 3.2), R.choice(['bandera0', 'bandera1', 'bandera2', 'cuadros']))
        if len(postes) < 10 and R.random() < 0.35:
            postes.append((x, z))
    f = Sitio(0, 0)
    f.k = sector(*poly.centroid.coords[0])
    for (ax, az), (bx, bz) in zip(postes, postes[1:]):
        if 3 < math.hypot(ax - bx, az - bz) < 11:
            guirnalda(f, (ax, -az, 0), (bx, -bz, 0), 2.3, 8)


CARRETERA = [(-172, 66), (-110, 58), (-72, 50), (-44, 47.5), (-14, 45.5), (14, 42), (40, 37), (56, 28), (66, 14), (71, -4), (73, -24), (76, -44), (86, -66), (104, -92), (120, -172)]


def carretera(L, P):
    from trace import catmull_open
    eje = LineString(catmull_open([tuple(map(float, p)) for p in CARRETERA], 10))
    P.eje = eje
    via = eje.buffer(2.5, cap_style=2)
    P.reserva('carretera', via.intersection(caja2d(-125, -95, 125, 75)))
    capa('nocast_floor_asfalto', 'asfalto', [via], H_VIA, 0xc4c4c4, 4.0)
    for g in (-2.25, 2.25):
        capa('nocast_floor_kerbs_via', 'mate', [eje.parallel_offset(abs(g), 'left' if g > 0 else 'right').buffer(0.06, cap_style=2)], H_VIA + 0.02, 0xf0f0ea)
    d = 0.0
    while d < eje.length:
        a, b = eje.interpolate(d), eje.interpolate(d + 1.6)
        if max(abs(a.x), abs(a.y)) < 110:
            capa('nocast_floor_kerbs_via', 'mate', [LineString([a, b]).buffer(0.06, cap_style=2)], H_VIA + 0.02, 0xf0f0ea)
        d += 3.6
    # tráfico: coches y autobuses por su derecha
    d, k = 62.0, 0
    while d < eje.length - 90:
        a, b = eje.interpolate(d), eje.interpolate(d + 0.5)
        t = math.atan2(-(b.y - a.y), b.x - a.x)
        for lado in (1, -1):
            if R.random() < 0.62:
                s = Sitio(a.x, a.y, t + (0 if lado > 0 else math.pi), H_VIA).hijo(R.uniform(-1.2, 1.2), -1.15)
                if k % 6 == 2:
                    autobus(s)
                else:
                    coche(s, R.choice(COCHES), k % 2)
                k += 1
        d += 6.4
    # quitamiedos por el lado del circuito
    q = eje.parallel_offset(3.0, 'left')
    m = [q.interpolate(k * 4.0) for k in range(int(q.length // 4))]
    for a, b in zip(m, m[1:]):
        if max(abs(a.x), abs(a.y)) > 85 or Point(a).distance(Point(20, 40)) < 3.2:
            continue
        s = Sitio(a.x, a.y)
        g = s.mate(0)
        n = Vector((-(b.y - a.y), -(b.x - a.x), 0)).normalized()
        for sg in (1, -1):
            oface(g, [B((a.x, a.y), 0.34), B((b.x, b.y), 0.34), B((b.x, b.y), 0.56), B((a.x, a.y), 0.56)], lit(n * sg, lin(0xc4cacf)), n * sg)
        s.viga((0, 0, 0), (0, 0, 0.5), 0.04, ACERO, 1)
    # pasarela peatonal sobre la carretera (lejos de la pista), del aparcamiento al bosque
    i = min(range(int(eje.length)), key=lambda k: eje.interpolate(k).distance(Point(18, 41)))
    a, b = eje.interpolate(i), eje.interpolate(i + 1)
    s = Sitio(a.x, a.y, math.atan2(-(b.y - a.y), b.x - a.x))
    H = 2.7
    for y in (-3.6, 3.6):
        P.reserva('pasarela', huella(s, -0.8, 0.8, *sorted((y - 0.5, y + 0.5))), zona='pasarela')
        for x in (-0.55, 0.55):
            s.viga((x, y, 0), (x, y, H + 1.5), 0.09, ROJO, n=4)
        g = 1 if y > 0 else -1
        P.reserva('escalera', huella(s, 0.9, 4.6, *sorted((y - 0.45, y + 0.45))), zona='pasarela')
        s.cara([(0.7, y - 0.45, H), (0.7, y + 0.45, H), (4.5, y + 0.45, 0), (4.5, y - 0.45, 0)], 0xb0a99c, (0.6, 0, 1))
        s.cara([(0.7, y + 0.46 * g, H), (0.7, y + 0.46 * g, H + 0.5), (4.5, y + 0.46 * g, 0.5), (4.5, y + 0.46 * g, 0)], AZUL, (0, g, 0))
        s.cara([(0.7, y + 0.45 * g, H), (0.7, y + 0.45 * g, H + 0.5), (4.5, y + 0.45 * g, 0.5), (4.5, y + 0.45 * g, 0)], AZUL, (0, -g, 0))
    s.caja(-0.7, 0.7, -4.05, 4.05, H - 0.12, H, 0xb0a99c, base=True)
    for x, g in ((-0.7, -1), (0.7, 1)):
        for k in range(2):
            s.cartel(f'marca{k * 3 + (g > 0)}', (x + 0.02 * g, -1.9 + k * 3.8, H + 0.3), (g, 0, 0), 3.6, 0.75)
            s.cartel(f'marca{k * 3 + (g > 0)}', (x - 0.02 * g, -1.9 + k * 3.8, H + 0.3), (-g, 0, 0), 3.6, 0.75)
    s.gente(0, 0, 3, math.pi / 2, H)


def helipuerto(L, P):
    x, z = 63.0, -6.5
    s = Sitio(x, z, 0.6)
    P.reserva('helipuerto', Point(x, z).buffer(3.6), zona='helipuerto')
    s.cil(0, 0, 0, 3.6, 3.5, 0.12, 0x7a7d82, 16)
    u0, v0, u1, v1 = atlas.uv('heli')
    s.rotulos().face([s.M @ Vector((a, b, 0.15)) for a, b in ((-2.3, -2.3), (2.3, -2.3), (2.3, 2.3), (-2.3, 2.3))], (1, 1, 1, 1), [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    helicoptero(s.hijo(0, 0, 0.5, 0.15), ROJO)
    for k in range(8):
        t = k * math.pi / 4
        s.cartel('luz1' if k % 2 else 'luz0', (3.3 * math.cos(t), 3.3 * math.sin(t), 0.22), (math.cos(t), math.sin(t), 0), 0.2, 0.16, doble=True)
    q = Sitio(64.5, 1.6, 0.3)
    P.reserva('puesto médico', huella(q, -2.0, 2.0, -1.3, 1.3), zona='helipuerto')
    q.caja(-1.8, 1.8, -1.1, 1.1, 0, 1.7, 0xf4f4f0, tapa=0xc9c4b8)
    q.caja(-1.95, 1.95, -1.25, 1.25, 1.7, 1.85, ROJO, base=True)
    q.cartel('ventanas', (0, 1.12, 1.0), (0, 1, 0), 3.0, 0.7)
    q.caja(-0.12, 0.12, 0, 0.12, 1.85, 2.9, ROJO), q.caja(-0.45, 0.45, 0, 0.12, 2.25, 2.5, ROJO)
    # manga de viento
    s.viga((-3.0, 3.4, 0), (-3.0, 3.4, 2.6), 0.04, 0xf4f4f0)
    s.cil(-3.0, 3.4, 2.4, 0.16, 0.05, 0.9, 0xe0702a, 6)


def helicoptero(s, col, aspas=True):
    s.bola(0.25, 0, 0.75, 0.95, 0.5, 0.52, col, sub=2)
    s.bola(0.62, 0, 0.8, 0.68, 0.46, 0.42, 0x2a3644)
    s.viga((-0.5, 0, 0.9), (-2.5, 0, 1.1), 0.12, col, n=5)
    s.caja(-2.65, -2.4, -0.03, 0.03, 0.95, 1.65, 0xf4f4f0)
    for y in (-0.42, 0.42):
        s.viga((-0.6, y, 0.05), (1.0, y, 0.05), 0.035, OSCURO)
        s.viga((-0.2, y, 0.05), (-0.2, y * 0.6, 0.4), 0.025, OSCURO), s.viga((0.6, y, 0.05), (0.6, y * 0.6, 0.4), 0.025, OSCURO)
    s.viga((0.1, 0, 1.2), (0.1, 0, 1.45), 0.06, OSCURO)
    for k in range(4 if aspas else 2):
        a = k * math.pi / 2 + 0.3
        d, p = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0)) * 0.07
        c = Vector((0.1, 0, 1.46))
        for g in (1, -1):
            s.cara([c - p, c + d * 2.2 - p, c + d * 2.2 + p, c + p], 0x3a3f46, (0, 0, g))


def cielo():
    """Globos aerostáticos (suben y bajan) y un helicóptero de televisión que da vueltas al circuito."""
    defs = [('a', [(-26, -62, 17, 0), (-70, -30, 23, 1)]), ('b', [(46, -60, 21, 2), (78, -22, 26, 3)])]
    juegos = [(ROJO, 0xf4f4f0), (AZUL, AMARILLO), (0xe0702a, 0x8a3fb0), (VERDE, 0xf4f4f0), (AMARILLO, ROJO), (0x35b6c9, 0xe86a9a)]
    for n, gl in defs:
        o = (gl[0][0], gl[0][1])
        a = malla(f'nocast_anim_bob_globos_{n}', 'mate', o)
        for x, z, h, j in gl:
            s = Sitio(x, z, 0.4 * j, h, acc=a)
            perfil = [(0.42, 1.2), (1.25, 2.3), (2.15, 3.8), (2.5, 5.2), (2.1, 6.6), (1.1, 7.5), (0.0, 7.75)]
            nn = 12
            c1, c2 = lin(juegos[j][0]), lin(juegos[j][1])
            for i in range(len(perfil) - 1):
                (r0, z0), (r1, z1) = perfil[i], perfil[i + 1]
                for k in range(nn):
                    t0, t1 = 2 * math.pi * k / nn, 2 * math.pi * (k + 1) / nn
                    q = [(r0 * math.cos(t0), r0 * math.sin(t0), z0), (r0 * math.cos(t1), r0 * math.sin(t1), z0), (r1 * math.cos(t1), r1 * math.sin(t1), z1), (r1 * math.cos(t0), r1 * math.sin(t0), z1)]
                    if r1 == 0:
                        q = q[:3]
                    tm = (t0 + t1) / 2
                    c = (c1, c2)[(k // 2 + (i // 3 if j % 2 else 0)) % 2]
                    s.cara(q, c, (math.cos(tm), math.sin(tm), (r0 - r1) / max(z1 - z0, 0.1)))
            s.caja(-0.38, 0.38, -0.38, 0.38, 0, 0.55, 0x8a5a34, base=True)
            for x_, y_ in ((-0.35, -0.35), (0.35, -0.35), (0.35, 0.35), (-0.35, 0.35)):
                s.viga((x_, y_, 0.5), (x_ * 0.9, y_ * 0.9, 1.25), 0.02, 0x3a3f46)
    helicoptero(Sitio(38, -30, 0.0, 17, esc=1.25, acc=malla('nocast_anim_orbit_heli', 'mate', (0, 0))), AMARILLO, False)


def gradas_menores(L, P):
    """Tribunas y zonas de público de las curvas, pantallas y torres de comisarios."""
    grada(P, 'tribuna 15', marco(L, 1192, 1, 5.6), 11.0, 6, ROJO, 1, None, 'tribuna 15', AZUL)
    grada(P, 'tribuna 12', marco(L, 935, 1, 5.0), 15.0, 6, 0x2f8f4e, 1, None, 'tribuna 12', AMARILLO)
    grada(P, 'tribuna 13', marco(L, 1035, 1, 5.0), 10.0, 5, None, None, None, 'tribuna 13', ROJO)
    grada(P, 'tribuna 7', marco(L, 566, 1, 5.3), 12.0, 6, 0xe0702a, 1, None, 'tribuna 7', AZUL)
    grada(P, 'tribuna 6', marco(L, 482, 1, 5.2), 9.0, 5, None, None, None, 'tribuna 6', AMARILLO)
    grada(P, 'tribuna 10', marco(L, 762, 1, 5.0), 9.0, 5, AZUL, 1, None, 'tribuna 10', ROJO)
    s = marco(L, 1086, 1, 7.0)
    P.reserva('pantalla 13', huella(s, -3.0, 3.0, -1.0, 0.1), zona='tribuna 13')
    pantalla(s, 1)
    s = marco(L, 660, 1, 6.0)
    P.reserva('pantalla 8', huella(s, -2.6, 2.6, -1.0, 0.1), zona='pantalla 8')
    pantalla(s, 0, 4.6, 2.0)
    for n, (i, lado, sep) in enumerate([(205, -1, 5.2), (235, -1, 5.0), (398, 1, 5.0), (450, 1, 5.2), (612, 1, 5.4), (705, 1, 5.0), (838, 1, 5.0), (985, 1, 5.0), (1140, 1, 5.2)]):
        for paso in (0, 6, -6, 12, -12, 18, -18, 24, -24, 32, -32):
            s = marco(L, i + paso, lado, sep)
            g = huella(s, -0.9, 0.9, -0.9, 0.9)
            if P.cabe(g, ALTO_LIBRE):
                P.reserva(f'comisario {n}', g)
                comisario(s, ['bandera3', 'luz4', 'cuadros', 'luz1'][n % 4])
                break
        else:
            P.fallos.append(f'comisario {n}: sin sitio')


def junto_a_pista(L, P):
    """Tableros de curva con TURBO y conos en cada turbo, vallas publicitarias bajas, neumáticos y graffiti."""
    gra = malla('nocast_floor_graffiti', 'atlas')
    # solera bajo la pista: el asfalto y la goma se parten en vértices distintos y por esas juntas asomaba el cielo
    capa('nocast_floor_solera', 'prado', [P.pista.union(P.pit).simplify(0.06)], -0.04, 0x3a3440, 4.0)
    for k, b in enumerate(L.d['boosts']):
        i = b['i']
        lado = lado_exterior(L, i)
        listo = False
        for atras in (11, 9, 13, 15, 7, 17, 5):
            for g in (lado, -lado):
                q = marco(L, i - atras, g, MITAD + 1.25)
                hu = Point(q.x, q.z).buffer(0.5)
                if hu.distance(P.pista) >= 0.6 and P.cabe(hu, 0.6, 0.05):
                    listo = True
                    break
            if listo:
                break
        if not listo:
            P.fallos.append(f'tablero {k + 1}: sin sitio')
            continue
        P.reserva(f'tablero {k + 1}', hu, False)
        t = L.tangent(i - atras)
        s = Sitio(q.x, q.z, math.atan2(t[0], t[1]))  # +y local = hacia los que llegan
        s.viga((0, -0.04, 0), (0, -0.04, 1.5), 0.035, ACERO, n=4)
        s.cartel('turbo', (0, 0.02, 1.0), (0, 1, 0), 1.0, 0.36)
        s.cartel(f'curva{k + 1}', (0, 0.02, 1.55), (0, 1, 0), 0.72, 0.72)
        s.cara([(-0.36, 0, 1.19), (0.36, 0, 1.19), (0.36, 0, 1.91), (-0.36, 0, 1.91)], 0x3a3f46, (0, -1, 0))
        s.cara([(-0.5, 0, 0.82), (0.5, 0, 0.82), (0.5, 0, 1.18), (-0.5, 0, 1.18)], 0x3a3f46, (0, -1, 0))
        for g in (1, -1):  # conos
            for atras in (9, 14):
                c = marco(L, i - atras, g, MITAD + 0.62)
                hc = Point(c.x, c.z).buffer(0.2)
                if hc.distance(P.pista) > 0.35 and P.cabe(hc, 0.35, 0.02):
                    P.cosas.append(('cono', hc))
                    c.cil(0, 0, 0, 0.2, 0.17, 0.05, 0x1a1a1a, 4)
                    c.cil(0, 0, 0.05, 0.14, 0.09, 0.16, 0xf26a1b, 6, tapa=False)
                    c.cil(0, 0, 0.21, 0.09, 0.06, 0.09, 0xf4f4f0, 6, tapa=False)
                    c.cil(0, 0, 0.30, 0.06, 0.02, 0.14, 0xf26a1b, 6)
    # muros de neumáticos por fuera de las curvas cerradas (pilas de una pieza, con las ruedas dibujadas en el atlas)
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
            pila(Sitio(*p, R.random()), nr % 3 if nr % 2 else 0)
            nr += 1
    # vallas publicitarias a pie de pista: de tres en tres, por los dos lados donde caben
    na = 0
    for lado in (1, -1):
        i, tanda = 0, 0
        while i < L.n:
            q = marco(L, i + 5, lado, MITAD + 1.0)
            g = huella(q, -1.15, 1.15, -0.1, 0.1)
            if P.cabe(g, 0.8, 0.05) and abs(L.curv[(i + 5) % L.n]) < 0.09 and tanda < 4:
                P.cosas.append(('valla', g))
                q.cartel(f'marca{(na * 5 + lado) % 8}', (0, 0.05, 0.38), (0, 1, 0), 2.26, 0.5, doble=True)
                na += 1
                tanda += 1
                i += 10
            else:
                i += 6 if tanda < 4 else 16
                tanda = 0
    print(f'  neumáticos {nr}, vallas {na}')
    # graffiti pintado en el borde del asfalto, lejos de los turbos
    puestos = 0
    for n, i in enumerate(range(60, L.n, 62)):
        if any(abs((i - b['i'] + L.n // 2) % L.n - L.n // 2) < 20 for b in L.d['boosts']) or abs(L.curv[i]) > 0.05:
            continue
        g = 1 if n % 2 else -1
        c, t, nv = L.center[i], L.tangent(i), L.normal[i]
        o = c + nv * 0.86 * g
        u0, v0, u1, v1 = atlas.uv(f'graffiti{puestos % 4}')
        # se lee en el sentido de la marcha: arriba = hacia delante no cabe, así que va a lo largo
        e = t * 1.55
        w = nv * 0.44 * g
        q = [o - e + w, o + e + w, o + e - w, o - e - w]
        uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        P3 = [B(p, 0.02) for p in q]
        if (P3[1] - P3[0]).cross(P3[3] - P3[0]).z < 0:  # del otro lado se lee al revés: se da la vuelta
            P3 = [P3[1], P3[0], P3[3], P3[2]]
        gra.face(P3, (0.85, 0.85, 0.85, 1), uvs)
        puestos += 1


def suelos(L, P):
    """Grava de las escapatorias, solera del paddock y la zona fan, césped segado, sotobosque y estanque."""
    grava = [escapatoria(L, P, b['i'], lado_exterior(L, b['i'])) for b in L.d['boosts']]
    grava = unary_union([g.buffer(0) for g in grava])
    f = marco(L, 64, 1, 0)
    plaza = huella(f, -15.5, 15.5, -23.2, -12.1)
    paddock = P.isla.intersection(caja2d(-3, -40, 46, 0)).difference(P.pista.buffer(1.5)).difference(P.pit)
    paddock = max(getattr(paddock, 'geoms', [paddock]), key=lambda g: g.area).buffer(-0.5).buffer(0.5)
    grava = grava.difference(paddock.buffer(0.05)).difference(P.pit)
    capa('nocast_floor_grava', 'grava', [grava], 0.02, 0xf2d9a0, 3.0)
    capa('nocast_floor_grava', 'grava', [paddock], 0.02, 0xc6c4c4, 3.0)
    capa('nocast_floor_grava', 'grava', [plaza.difference(P.pista.buffer(3))], 0.02, 0xd8b898, 3.0)
    heli = Point(63.0, -6.5).buffer(5.2)
    capa('nocast_floor_grava', 'grava', [heli], 0.02, 0xc8c4b8, 3.0)
    # caminos de tierra
    for c in ([(-2, 18), (6, 21), (13, 25), (22, 33)], [(-34, 10), (-31, 0), (-30, -8), (-34, -24), (-30, -34), (-12, -42)], [(-58, 20), (-64, 22)], [(-20, 29), (-14, 34), (0, 36), (20, 36)]):
        capa('nocast_floor_grava', 'grava', [LineString(c).buffer(0.6)], 0.018, 0xc8a878, 3.0)
    # césped segado a franjas por fuera de la pista
    franja = P.pista.buffer(2.6).difference(P.pista.buffer(0.1)).difference(P.pit.buffer(0.05)).difference(paddock)
    capa('nocast_floor_prado', 'prado', [franja], H_HIERBA - 0.002, 0xd4ecae, 6.0)


def estanque(L, P):
    x, z = -24.3, -10.4
    p = Polygon([(x + 3.1 * math.cos(t) * (1 + 0.14 * math.sin(3 * t)), z + 3.9 * math.sin(t) * (1 + 0.1 * math.cos(2 * t))) for t in np.linspace(0, 2 * math.pi, 22)[:-1]])
    P.reserva('estanque', p, zona='estanque')
    capa('nocast_floor_grava', 'grava', [p.buffer(0.45).difference(p)], 0.022, 0xa8987c, 3.0)
    capa('nocast_floor_agua', 'agua', [p], 0.03, 0x4a90a8)
    capa('nocast_floor_agua', 'agua', [p.buffer(-0.9)], 0.034, 0x2f6f90)
    s = Sitio(x, z)
    c = p.exterior
    for k in range(26):
        q = c.interpolate(k * c.length / 26 + R.random() * 0.4)
        if k % 3 == 0:
            Sitio(q.x, q.y, R.random() * 6).bola(0, 0, 0.05, 0.36, 0.28, 0.24, 0x9a9082)
        else:  # juncos
            for _ in range(3):
                a, b = R.uniform(-0.25, 0.25), R.uniform(-0.25, 0.25)
                Sitio(q.x, q.y).cil(a, b, 0, 0.035, 0, R.uniform(0.6, 1.1), 0x7a8f3a, 3, k % 2)
    for k in range(5):
        s.cil(R.uniform(-1.6, 1.6), R.uniform(-2, 2), 0.04, 0.26, 0.26, 0.015, 0x5f8f3a, 6)
    # embarcadero y barca
    s.caja(1.6, 3.6, -0.3, 0.3, 0.12, 0.2, MADERA)
    s.caja(0.4, 1.4, 0.5, 1.0, 0.04, 0.24, ROJO, tapa=0x5a3a24)


def lomas(L, P):
    """Anillo de lomas boscosas que cierra el horizonte, con sus abetos en la cresta."""
    n = 104
    ts = [0, 0.3, 0.62, 0.86, 1.0, 1.35]
    a = malla('nocast_lomas', 'prado')
    def punto(k, t):  # la carretera sale del valle por dos collados: ahí la loma baja hasta el suelo
        x, z, h = punto_loma(2 * math.pi * k / n, t)
        q = min(1.0, max(0.0, (P.eje.distance(Point(x, z)) - 9) / 14))
        return x, z, h * q * q * (3 - 2 * q) - (0.12 if q < 0.05 else 0)
    V = [[punto(k, t) for t in ts] for k in range(n)]
    base = len(a.v)
    for fila in V:
        a.v.extend(B((x, z), h) for x, z, h in fila)
    m = len(ts)
    for k in range(n):
        for j in range(m - 1):
            f = (base + k * m + j, base + ((k + 1) % n) * m + j, base + ((k + 1) % n) * m + j + 1, base + k * m + j + 1)
            p = [a.v[q] for q in f]
            if (p[1] - p[0]).cross(p[2] - p[0]).z < 0:
                f, p = f[::-1], p[::-1]
            a.f.append(f)
            a.c.append([[lin(0xffffff), lin(0xc6d2b0), lin(0x93a87a), lin(0x7d9468), lin(0x7d9468), lin(0x7d9468)][(q - base) % m] for q in f])
            a.uv.append([(q.x / 8, q.y / 8) for q in p])
    ns, base_n = 4, 280
    for i in range(1180):
        t = R.random() ** 0.62 * 0.98 + 0.04
        k = R.random() * n
        ang = 2 * math.pi * k / n
        k0, fr = int(k) % n, k - int(k)
        # altura en la malla (no en la fórmula): el árbol asienta en el triángulo que se ve
        j = max(q for q in range(m - 1) if ts[q] <= t)
        ft = (t - ts[j]) / (ts[j + 1] - ts[j])
        A, C = V[k0], V[(k0 + 1) % n]
        p = [((A[j][q] * (1 - fr) + C[j][q] * fr) * (1 - ft) + (A[j + 1][q] * (1 - fr) + C[j + 1][q] * fr) * ft) for q in range(3)]
        if P.eje.distance(Point(p[0], p[1])) < 4.5:
            continue
        lod = i >= base_n
        g = int(ang / (2 * math.pi) * (2 if lod else ns)) % ns
        ac = 2 * math.pi * (g + 0.5) / (2 if lod else ns)
        abeto(malla(f'nocast_lod1_bosque{g}' if lod else f'nocast_bosque{g}', 'mate', (0, 70 * math.sin(ac)) if lod else (85 * math.cos(ac), 70 * math.sin(ac))), p[0], p[1], R.uniform(4.2, 7.8), p[2] - 0.3, 5, 2)


def cultivos(L, P):
    """Campos a franjas, viñedo y granja en los claros grandes entre el recinto y la carretera."""
    for n, (x, z, w, d, ang, c1, c2, alto) in enumerate([(53.5, 11, 13, 9.5, 0.36, 0x9a7a4a, 0x7a5c38, 0.5), (32, 31.5, 15, 5.5, 0.33, 0xe8c860, 0xcfa844, 0), (-57, -39, 15, 12, -0.5, 0xe8c860, 0xcfa844, 0), (-35, -36.5, 13, 9, 0.45, 0x8fae4a, 0x6f9040, 0.35), (-68, -14, 14, 15, 0.1, 0x9a7a4a, 0x7a5c38, 0.5)]):
        s = Sitio(x, z, ang)
        g = huella(s, -w / 2, w / 2, -d / 2, d / 2)
        P.reserva(f'campo {n}', g, zona=f'campo {n}')
        nf = int(d / 1.0)
        for k in range(nf):
            y0, y1 = -d / 2 + k * d / nf, -d / 2 + (k + 1) * d / nf
            capa('nocast_floor_grava', 'grava', [huella(s, -w / 2, w / 2, y0, y1)], 0.02, c1 if k % 2 else c2, 3.0)
            if alto and k % 2:  # cepas: seto bajo con ondas
                m = int(w / 1.3)
                for j in range(m):
                    xx = -w / 2 + (j + 0.5) * w / m
                    s.cil(xx, (y0 + y1) / 2, 0, 0.42, 0.18, alto * R.uniform(1.0, 1.5), jit(R, lin([0x6f8f38, 0x9a8a30, 0x5f8034][j % 3]), 0.12), 5, j % 3 > 0)
    s = Sitio(47, 23.5, 0.36)
    casa(P, s, 3.6, 2.4, 2.1, 1, 0x8a4230, 'granja')
    q = Sitio(51.8, 21.3, 0.36)
    P.reserva('granero', huella(q, -2.3, 2.3, -1.4, 1.4), zona='granja')
    q.caja(-2.1, 2.1, -1.2, 1.2, 0, 1.8, 0xa03a2a), q.tejado(-2.1, 2.1, -1.2, 1.2, 1.8, 1.2, 0x5a5048, 0.2, hastial=0xa03a2a)
    q.caja(-0.6, 0.6, 1.2, 1.24, 0, 1.3, 0xf4f4f0)


def relleno(L, P):
    """Lo que queda entre las zonas: rodales de abetos, árboles de otoño, matas, balas redondas, muros de piedra y gente."""
    # almiares y muretes en los prados
    prados = [(-52, 9), (-57, -34), (-38, -36), (-24, 38), (-52, 41), (52, 6), (54, 14), (30, 45), (-20, -40), (62, 44), (-64, -8)]
    for x, z in prados:
        for _ in range(16):
            a, b = x + R.gauss(0, 3.6), z + R.gauss(0, 3.0)
            g = Point(a, b).buffer(0.75)
            if max(abs(a) - 58, abs(b) - 38) < 0 and P.cabe(g, ALTO_LIBRE, 0.5):  # más allá planta árboles el motor
                P.reserva('almiar', g)
                s = Sitio(a, b, R.random() * 3)
                if R.random() < 0.35:  # almiar cónico
                    s.cil(0, 0, 0, 0.7, 0.62, 0.7, 0xd9b45a, 7, tapa=False), s.cil(0, 0, 0.7, 0.62, 0, 0.8, 0xc9a24a, 7)
                else:  # bala redonda tumbada
                    q = Sitio(a, b, s.ang)
                    q.M = q.M @ Matrix.Translation(Vector((-0.4, 0, 0.5))) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
                    q.cil(0, 0, 0, 0.5, 0.5, 0.8, 0xd9b45a, 9), q.cil(0, 0, 0.0, 0.001, 0.5, 0.001, 0xb8924a, 9, tapa=False)
    for (x, z, x1, z1) in ((-60, -24, -52, -31), (-33, 33, -22, 41), (-22, -37, -12, -41), (46, 8, 55, 5), (-60, 0, -54, 8), (30, 47, 44, 43)):
        d = math.hypot(x1 - x, z1 - z)
        nn = int(d / 0.75)
        for k in range(nn):
            a, b = x + (x1 - x) * (k + 0.5) / nn, z + (z1 - z) * (k + 0.5) / nn
            s = Sitio(a, b, math.atan2(-(z1 - z), x1 - x))
            g = huella(s, -0.36, 0.36, -0.2, 0.2)
            if max(abs(a) - 59, abs(b) - 39) < 0 and P.cabe(g, ALTO_LIBRE, 0.05):
                P.reserva('muro', g)
                s.caja(-0.4, 0.4, -0.18, 0.18, 0, R.uniform(0.42, 0.6), jit(R, lin(PIEDRA), 0.14))
    P.cierra()
    ocup = []
    def toma(x, z, r):
        if any(abs(x - a) < r + b and abs(z - c) < r + b and math.hypot(x - a, z - c) < (r + b) * 0.8 for a, c, b in ocup):
            return False
        ocup.append((x, z, r))
        return True
    bosque = lambda x, z: math.sin(x * 0.11 + 1.3) + math.sin(z * 0.13 + 0.4) + math.sin((x + z) * 0.07)
    # rodales cerca (proyectan sombra) y lejos
    n = 0
    for _ in range(16000):
        x, z = R.uniform(-92, 92), R.uniform(-76, 76)
        d = Point(x, z).distance(P.pista)
        lejos = d > 24
        if d < 4.0 or n >= 720 or (bosque(x, z) < (0.0 if d < 14 else -1.3)):
            continue
        h = R.uniform(2.6, 4.4) if d < 9 else R.uniform(3.4, 6.2)
        r = h * 0.2
        if not P.libre(x, z, r + 0.15, 2.6) or not toma(x, z, r * 1.05):
            continue
        n += 1
        lod = n % 6 != 0
        s = Sitio(x, z)
        if R.random() < 0.8:
            abeto(s.mate(lod), x, z, h, 0, 5 if lejos else 6, 2 if lejos else 3, not lejos)
        else:
            arbol(Sitio(x, z, R.random() * 6), h * 0.8, lod)
    # sotobosque, matas y gente suelta junto a la pista
    m = 0
    for _ in range(9000):
        x, z = R.uniform(-62, 66), R.uniform(-46, 46)
        d = Point(x, z).distance(P.pista)
        if d > 16 or m > 520:
            continue
        r = R.uniform(0.22, 0.6)
        if not P.libre(x, z, r + 0.05, 0.8 if r < 0.5 else 1.2) or P.isla.contains(Point(x, z)) or not toma(x, z, r * 1.2):
            continue
        m += 1
        s = Sitio(x, z, R.random() * 6)
        if d > 3 and R.random() < 0.13:
            s.gente(0, 0, R.choice([2, 3, 4]))
        else:
            mata(s, 0, 0, r, R.choice([0x6f8a3a, 0x7a8f3a, 0xc9a23a, 0x5f7f36, 0xb8702c, 0x4f7036]), m % 5 > 0)
    print(f'  árboles {n}, matas {m}')


# ---------- texturas y materiales ----------
def guarda_imagen(nombre, arr, calidad=86):
    """Sustituye a K.make_image: las texturas opacas van en JPEG (el atlas, en PNG)."""
    a = (np.clip(arr[::-1], 0, 1) * 255).astype(np.uint8)
    p = os.path.join(K.TMP, nombre + '.jpg')
    Image.fromarray(a[..., :3]).save(p, quality=calidad)
    return carga(nombre, p)


def carga(nombre, p):
    img = bpy.data.images.load(p, check_existing=False)
    img.name = nombre
    img.pack()
    return img


def tex_grava(n=256):
    a, b = K.noise2(n, n, 40, 61, 2), K.noise2(n, n, 6, 62, 3)
    g = np.random.default_rng(8).random((n, n)).astype(np.float32)
    v = 0.8 + (a - 0.5) * 0.5 + (b - 0.5) * 0.24 + (g - 0.5) * 0.22
    arr = np.ones((n, n, 4), np.float32)
    arr[..., 0], arr[..., 1], arr[..., 2] = v, v * 0.985, v * 0.96
    return guarda_imagen('ring_grava', arr)


def materiales():
    K.make_image = guarda_imagen
    dib, luz = atlas.pinta()
    pa, pl = os.path.join(K.TMP, 'ring_atlas.png'), os.path.join(K.TMP, 'ring_luz.jpg')
    # paleta de 255 colores + transparente: el PNG baja a la cuarta parte
    dib.quantize(255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(pa, optimize=True)
    luz.save(pl, quality=80)
    ia, il = carga('ring_atlas', pa), carga('ring_luz', pl)
    return {
        'asfalto': K.mat_tex('ring_asfalto', K.asphalt_tile(512), 0.92),
        'prado': K.mat_tex('ring_prado', K.field_tile(512), 1.0),
        'grava': K.mat_tex('ring_grava', tex_grava(), 1.0),
        'mate': K.mat_vc('ring_mate', 0.75),
        'agua': K.mat_vc('ring_agua', 0.12, metal=0.35),
        'atlas': K.mat_tex('ring_atlas_clip', ia, 0.8, emit_img=il, strength=1.0, alpha_clip=True),
    }


# ---------- exportación ----------
def cuantiza(path):
    """Posiciones a SHORT normalizado (con la escala en el nodo) y uv 0..1 a USHORT: KHR_mesh_quantization, sin WebAssembly."""
    raw = open(path, 'rb').read()
    jl = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + jl])
    bi = raw[28 + jl:]
    AN = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    BY = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
    vistas, out = [], bytearray()

    def pon(data, stride=None, target=None):
        while len(out) % 4:
            out.append(0)
        v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)}
        if stride:
            v['byteStride'] = stride
        if target:
            v['target'] = target
        out.extend(data)
        vistas.append(v)
        return len(vistas) - 1

    rol, escala = {}, {}
    nodo = {n['mesh']: n for n in j['nodes'] if 'mesh' in n}
    for mi, m in enumerate(j['meshes']):
        for p in m['primitives']:
            for k, a in p['attributes'].items():
                rol[a] = (k, mi)
    for ai, a in enumerate(j['accessors']):
        v = j['bufferViews'][a['bufferView']]
        o = v['byteOffset'] + a.get('byteOffset', 0)
        n, c = a['count'], AN[a['type']]
        k, mi = rol.get(ai, ('', -1))
        if k == 'POSITION' or (k.startswith('TEXCOORD') and a['componentType'] == 5126):
            arr = np.frombuffer(bi, np.float32, n * c, o).reshape(n, c)
            if k == 'POSITION':
                e = float(np.abs(arr).max())
                escala[mi] = e
                q = np.zeros((n, 4), np.int16)
                q[:, :3] = np.round(arr / e * 32767)
                a.update(componentType=5122, normalized=True, min=[int(x) for x in q[:, :3].min(0)], max=[int(x) for x in q[:, :3].max(0)])
                a['bufferView'] = pon(q.tobytes(), 8, 34962)
                a.pop('byteOffset', None)
                continue
            if arr.min() >= 0 and arr.max() <= 1:
                a.update(componentType=5123, normalized=True)
                a.pop('min', None), a.pop('max', None)
                a['bufferView'] = pon(np.round(arr * 65535).astype(np.uint16).tobytes(), 4, 34962)
                a.pop('byteOffset', None)
                continue
        w = v.get('byteStride') or c * BY[a['componentType']]
        a['bufferView'] = pon(bi[o:o + w * n], v.get('byteStride'), v.get('target'))
        a.pop('byteOffset', None)
    for img in j.get('images', []):
        v = j['bufferViews'][img['bufferView']]
        img['bufferView'] = pon(bi[v['byteOffset']:v['byteOffset'] + v['byteLength']])
    for mi, e in escala.items():
        assert 'scale' not in nodo[mi] and 'matrix' not in nodo[mi]
        nodo[mi]['scale'] = [e, e, e]
    while len(out) % 4:
        out.append(0)
    j['bufferViews'], j['buffers'] = vistas, [{'byteLength': len(out)}]
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js)
        fh.write(struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out))


def junta(destino, otros):
    bpy.ops.object.select_all(action='DESELECT')
    for o in [destino, *otros]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = destino
    bpy.ops.object.join()


def zonas_js(P, medio=3.6):
    """Las zonas (course.model.zones) sin hierba, árboles ni rocas del motor: envolvente convexa de cada grupo de huellas."""
    fil = []
    for n, ps in P.zonas.items():
        if not ps:
            continue
        h = MultiPoint([c for p in ps for c in p.exterior.coords]).convex_hull.buffer(0.4, join_style=2).simplify(0.5)
        fil.append((n, [[round(x, 1), round(z, 1)] for x, z in list(h.exterior.coords)[:-1]]))
    # la carretera, en tramos
    pts = [P.eje.interpolate(d) for d in range(0, int(P.eje.length), 30)] + [P.eje.interpolate(P.eje.length)]
    for a, b in zip(pts, pts[1:]):
        if max(abs(a.x), abs(b.x)) < 118 and max(abs(a.y), abs(b.y)) < 90:
            t = LineString([a, b]).buffer(medio, cap_style=3)
            fil.append(('carretera', [[round(x, 1), round(z, 1)] for x, z in list(t.exterior.coords)[:-1]]))
    return '\n'.join(f'  {{ poly: {json.dumps(p)} }}, // {n}' for n, p in fil)


def exporta(glb, blend):
    """Suelda los suelos, cuenta triángulos y escribe el glb (cuantizado) y el .blend. También lo usa el karting."""
    for o in K.COLL.objects:  # suelos y lomas: vértices comunes (cada triángulo traía los suyos)
        if o.name.startswith(('nocast_floor_', 'nocast_lomas')):
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
            bm.to_mesh(o.data)
            bm.free()

    tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    mallas = [o for o in K.COLL.objects if o.type == 'MESH']
    base = [o for o in mallas if 'lod1_' not in o.name]
    for o in sorted(mallas, key=lambda o: -tri(o)):
        print(f'   {o.name:32s} {tri(o):6d}')
    print(f'triángulos: {sum(map(tri, mallas))} (en Bajo {sum(map(tri, base))})  nodos: {len(mallas)} (en Bajo {len(base)})')
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format='GLB', export_yup=True, export_apply=True,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_lights=False, export_cameras=False,
        export_draco_mesh_compression_enable=False, export_extras=True, export_image_format='AUTO', export_tangents=False,
    )
    K.pack_glb(glb)
    cuantiza(glb)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('glb', glb, os.path.getsize(glb))


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'nurburgring-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'nurburgring.blend'))
    ap.add_argument('--render', default='')
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    os.makedirs(a.tmp, exist_ok=True)
    K.TMP = a.tmp
    with open(os.path.join(HERE, 'layout.json'), encoding='utf-8') as fh:
        d = json.load(fh)
    d.setdefault('buildings', {})
    L = K.Layout(d)
    K.reset()  # escena vacía: deja en K la colección y el nodo raíz donde Acc.build cuelga las mallas
    K.ROOT_OB.name = 'vis_nurburgring_root'
    M = materiales()
    P = Plano(L)

    # lo que manda en el sitio va primero; lo que rellena, al final
    recta(L, P)
    boxes(L, P)
    castillo(L, P)
    gradas_menores(L, P)
    carretera(L, P)
    helipuerto(L, P)
    estanque(L, P)
    pueblo(L, P)
    suelos(L, P)
    junto_a_pista(L, P)
    camping(L, P, 'camping sur', Polygon([(-9, 18), (4, 17), (15, 27), (19, 34), (6, 39), (-12, 41), (-13, 30)]), 46, 'camping sur')
    camping(L, P, 'camping 7', Polygon([(-46, 38.5), (-24, 30.5), (-15, 31), (-15, 41.5), (-44, 44)]), 34, 'camping 7')
    camping(L, P, 'camping norte', Polygon([(8, -52), (34, -50), (56, -46), (56, -37), (40, -36.5), (28, -37), (10, -41)]), 46, 'camping norte')
    camping(L, P, 'camping 9', Polygon([(-40, 4), (-33.5, 5), (-37, 14.5), (-47, 18), (-57, 21), (-59, 12), (-50, 6)]), 24, 'camping 9')
    cultivos(L, P)
    esparce_paddock(L, P)
    relleno(L, P)
    lomas(L, P)
    cielo()
    if P.fallos:
        print('FALLOS DE COLOCACIÓN:\n  ' + '\n  '.join(P.fallos))
        sys.exit(1)

    # pista (piezas del karting). El pórtico se junta en una sola malla
    KM = {'asphalt': M['asfalto'], 'field': M['prado'], 'paint': M['mate'], 'plastic': M['mate'], 'steel': M['mate'], 'red_lamp': M['mate']}
    K.build_floor(L, KM)
    K.build_kerbs(L, KM)
    K.build_barriers(L, KM)
    K.build_gantry(L, KM)

    for (nombre, mat), (acc, o) in MALLAS.items():
        if not len(acc):
            continue
        if nombre == 'anim_orbit_noria':
            ob = acc.build(nombre, M[mat], smooth=True)
            ob.location, ob.rotation_euler = NORIA['origen'], NORIA['giro']
            ob['orbit_speed'] = 0.16
            continue
        ob = acc.build(nombre, M[mat], smooth=True, origin=(o[0], -o[1], 0))
        if nombre.startswith('nocast_anim_orbit_heli'):
            ob['orbit_speed'] = 0.1
        elif '_bob_' in nombre:
            ob['bob_amp'], ob['bob_period'] = 0.9, 9.0

    # menos llamadas de dibujo: el pórtico con su sector, y asfalto y pintura de la carretera con los de la pista
    ob = K.COLL.objects
    junta(ob['vis_z1'], [o for o in ob if 'gantry' in o.name or 'start_lights' in o.name])
    junta(ob['nocast_floor_asphalt'], [ob['nocast_floor_asfalto']])
    junta(ob['nocast_floor_field'], [ob['nocast_floor_solera']])  # con el campo: las capas se ordenan por su altura media
    junta(ob['nocast_floor_kerbs'], [ob['nocast_floor_kerbs_via'], ob['nocast_floor_paint']])
    exporta(a.glb, a.blend)
    print('zonas (NURBURGRING_ZONES de src/game/race/raceCourse.js):\n' + zonas_js(P))
    if a.render:
        os.makedirs(a.render, exist_ok=True)
        K.render_views(a.render, L)


if __name__ == '__main__':
    main()
