"""Trazado de El Valle de los Molinos Perdidos: un solo hoyo largo, de la cima del valle al templo del lago.

Aquí se define una vez la geografía del recorrido: las líneas centrales (con altura, peralte y ancho), los huecos,
el agua, las corrientes, el viento, las balsas y los obstáculos. De aquí salen:

- el bloque generado de src/game/courses.js (entre las marcas `<valle>`), que usa la física y el servidor;
- layout.json, del que Blender saca el terreno, la pista y el decorado (build_valle.py).

    /tmp/bpyenv/bin/python 01-TOOLS/blender/valle/trazado.py            # escribe layout.json y courses.js
    /tmp/bpyenv/bin/python 01-TOOLS/blender/valle/trazado.py --png F    # además, un plano para mirarlo

Coordenadas del juego: (x, z), con -z hacia delante (norte). Alturas en metros sobre el lago.
"""
import json
import math
import re
import sys
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon, box, MultiPolygon
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pluma import Pluma  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
R2 = lambda v: round(v, 2)  # noqa: E731

LINES = {}      # nombre -> Pluma
VOIDS = []      # vacío (pits open): polígonos shapely
WATER = []      # agua honda (lava water): polígonos shapely, o (polígono, {flow, level}) para el motor
WG = lambda w: w[0] if isinstance(w, tuple) else w  # noqa: E731
SOLID = []      # piezas extra del suelo jugable (sin línea propia)
BUMPER_RADII = (0.26, 0.3, 0.32, 0.34, 0.35, 0.36, 0.38, 0.4)
BLOCKS = []     # macizos (casas de los molinos): se quitan de lo jugable
WALLS = []      # muros sueltos [[x, z], [x, z], ...] (polilíneas)
F = {           # piezas de la física (se copian tal cual)
    'bumpers': [], 'sand': [], 'ice': [], 'spinners': [], 'movers': [], 'boosts': [], 'ramps': [], 'windmills': [],
    'portals': [], 'currents': [], 'winds': [], 'updrafts': [], 'platforms': [], 'rings': [], 'trees': [], 'mounds': [],
}
DECOR = {}      # sitios con nombre para Blender y el motor (molinos, cascada, torre, templo...)
WAYPOINTS = []  # la ruta de los rivales (la segura)


def line(name, pen):
    LINES[name] = pen
    return pen


def corridor(pen):
    """Polígono del tramo: cada punto, un disco del ancho del tramo, unidos (cuerpo de la cinta)."""
    pts = pen.pts
    parts = []
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        dx, dz = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dz)
        if L < 1e-9:
            continue
        nx, nz = -dz / L, dx / L
        parts.append(Polygon([
            (a[0] + nx * a[4], a[1] + nz * a[4]), (b[0] + nx * b[4], b[1] + nz * b[4]),
            (b[0] - nx * b[4], b[1] - nz * b[4]), (a[0] - nx * a[4], a[1] - nz * a[4]),
        ]).buffer(0.002))
        parts.append(Point(b[0], b[1]).buffer(b[4], 24))
    parts.append(Point(pts[0][0], pts[0][1]).buffer(pts[0][4], 24))
    return unary_union(parts)


def rect(x0, z0, x1, z1):
    return box(min(x0, x1), min(z0, z1), max(x0, x1), max(z0, z1))


def quad(p):
    return [[R2(x), R2(z)] for x, z in p]


def ramp(x, z, w=1.6, d=1.6, dir=(0, -1), h=0.32, lift=0.42, maxV=None):
    """Rampa de salto (como ramp() de courses.js): sube h a lo largo de dir y lleva paredes a los lados."""
    along = dir[0] != 0
    hw = d / 2 if along else w / 2
    hl = w / 2 if along else d / 2
    sx, sz = (0, hw) if along else (hw, 0)
    lx, lz = dir[0] * hl, dir[1] * hl
    WALLS.append([[R2(x - sx - lx), R2(z - sz - lz)], [R2(x - sx + lx), R2(z - sz + lz)]])
    WALLS.append([[R2(x + sx - lx), R2(z + sz - lz)], [R2(x + sx + lx), R2(z + sz + lz)]])
    r = {'x': R2(x), 'z': R2(z), 'w': w, 'd': d, 'dir': list(dir), 'h': h, 'lift': lift}
    if maxV:
        r['maxV'] = maxV
    F['ramps'].append(r)
    return r


def windmill(x, z, w, depth, face, left, right, speed, blades=4, phase=0.0):
    """Molino (como windmill() de courses.js): casa que cruza la pista (a lo largo de x) con puerta de ancho w."""
    back = z - face * depth
    l, r = x - w / 2, x + w / 2
    # la casa es maciza: se quita de la zona jugable (si una bola cae dentro desde el aire, sale como fuera de pista)
    BLOCKS.append(rect(left - 0.3, min(z, back), l, max(z, back)))
    BLOCKS.append(rect(r, min(z, back), right + 0.3, max(z, back)))
    F['windmills'].append({'x': R2(x), 'z': R2(z), 'w': w, 'depth': depth, 'face': face, 'left': R2(left), 'right': R2(right),
                           'speed': speed, 'blades': blades, 'phase': phase, 'gateZ': R2(z + face * 0.3)})


def at(pen, s):
    """Punto de la línea a s metros: (x, z, h, ángulo del rumbo en grados)."""
    pts = pen.pts
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        if a[5] <= s <= b[5]:
            f = (s - a[5]) / max(1e-9, b[5] - a[5])
            x, z = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
            ang = math.degrees(math.atan2(-(b[1] - a[1]), b[0] - a[0]))
            return x, z, a[2] + (b[2] - a[2]) * f, ang
    a, b = pts[-2], pts[-1]
    return b[0], b[1], b[2], math.degrees(math.atan2(-(b[1] - a[1]), b[0] - a[0]))


def side(pen, s, off):
    """Punto a `off` metros a la izquierda (off > 0) de la línea en s."""
    x, z, h, ang = at(pen, s)
    a = math.radians(ang)
    # izquierda del rumbo (cos a, -sin a) es (-sin a, -cos a)
    return x - math.sin(a) * off, z - math.cos(a) * off


def flow_quads(pen, s0, s1, speed, pull, w=None, step=1.0):
    """Corrientes a lo largo de una línea: cuadriláteros con el agua hacia delante."""
    s = s0
    while s < s1 - 1e-6:
        e = min(s1, s + step)
        xa, za, _, aa = at(pen, s)
        xb, zb, _, ab = at(pen, e)
        hw = (w if w is not None else pen.pts[0][4]) + 0.02
        pa, pb = math.radians(aa), math.radians(ab)
        q = [(xa - math.sin(pa) * hw, za - math.cos(pa) * hw), (xb - math.sin(pb) * hw, zb - math.cos(pb) * hw),
             (xb + math.sin(pb) * hw, zb + math.cos(pb) * hw), (xa + math.sin(pa) * hw, za + math.cos(pa) * hw)]
        dx, dz = xb - xa, zb - za
        L = math.hypot(dx, dz)
        sp = speed(s) if callable(speed) else speed
        F['currents'].append({'p': quad(q), 'flow': [R2(dx / L * sp), R2(dz / L * sp)], 'pull': pull})
        s = e


def band(o, ang, s0, s1, l0, l1):
    """Cuadrilátero en el marco de un rumbo `ang` desde o: de s0 a s1 hacia delante y de l0 a l1 a la izquierda."""
    a = math.radians(ang)
    fx, fz, lx, lz = math.cos(a), -math.sin(a), -math.sin(a), -math.cos(a)
    P = lambda s, l: (o[0] + fx * s + lx * l, o[1] + fz * s + lz * l)  # noqa: E731
    return Polygon([P(s0, l0), P(s1, l0), P(s1, l1), P(s0, l1)])


def ahead(o, ang, s, l=0.0):
    a = math.radians(ang)
    return (o[0] + math.cos(a) * s - math.sin(a) * l, o[1] - math.sin(a) * s - math.cos(a) * l)


# =====================================================================================================================
# ZONA 1: El Mirador del Valle. Salida en lo alto; curva peraltada de 110° a la derecha, de césped rápido. Atajo: un
# canal estrecho entre dos rocas que corta por dentro de la curva, con el precipicio a los lados.
# =====================================================================================================================
TEE = (-20.0, -30.0)
p = line('mirador', Pluma(-21.4, -30.0, 0, 14.0, 2.2))
p.recta(3.2, w=2.2).marca('borde')
p.recta(1.2, h=13.9, w=1.6)
p.marca('curva')
p.suave(1.0)
R1 = 3.6
cv = line('curva', Pluma(p.x, p.z, 0, 13.9, 1.6, grip=0.55))
cv.arco(R1, -180, h=13.0, bank=0.2).recta(0.8, h=12.95, bank=0.0)
cv.suave(1.5)
E1 = at(cv, cv.s)
# el atajo: del borde sur de la terraza, recto al sur por encima del precipicio, a la salida de la curva
ax_, az_ = side(p, p.marcas['curva'][0] - 0.3, -1.1)
ex_, ez_, eh_, _ = at(cv, R1 * math.pi - 0.2)
ex_, ez_ = side(cv, R1 * math.pi - 0.2, 0.0)
cut = line('atajo-rocas', Pluma(ax_, az_, math.degrees(math.atan2(-(ez_ - az_), ex_ - ax_)), 13.88, 0.42, grip=0.7))
cut.recta(math.hypot(ex_ - ax_, ez_ - az_) - 0.9, h=eh_ + 0.05, w=0.44)
cut.suave(1.0)
F['bumpers'] += [{'x': R2(side(cut, 0.5, 0.6)[0]), 'z': R2(side(cut, 0.5, 0.6)[1]), 'r': 0.3},
                 {'x': R2(side(cut, 0.5, -0.6)[0]), 'z': R2(side(cut, 0.5, -0.6)[1]), 'r': 0.3}]
_, cx_, cz_, ca_, _ = p.marcas['curva']
cx_, cz_ = cx_ + math.sin(math.radians(ca_)) * R1, cz_ + math.cos(math.radians(ca_)) * R1
VOIDS.append(Point(cx_, cz_).buffer(R1 - 1.6 - 0.28, 40).difference(corridor(cut)))
DECOR['mirador'] = {'tee': TEE, 'arco': [R2(-20.8), R2(-30.0)], 'arbol': [-13.0, -33.0], 'cabana': [-24.6, -33.6]}

# =====================================================================================================================
# ZONA 2: El Bosque de los Gigantes. La pista serpentea entre troncos enormes con un tronco péndulo; luego se elige: la
# raíz-puente, recta y estrecha sobre el barranco, o el sendero que lo rodea.
# =====================================================================================================================
b = line('bosque', Pluma(E1[0], E1[1], 180, 12.95, 1.7))
b.recta(0.6).arco(3.0, 90, h=12.75).arco(5.0, 32, h=12.55).arco(5.0, -32, h=12.35).recta(0.6, h=12.3)
b.marca('horquilla').suave(2.0)
FK = at(b, b.s)
for s_, off, r_ in [(6.2, 0.95, 0.42), (9.6, -0.95, 0.45)]:
    x_, z_ = side(b, s_, off)
    F['bumpers'].append({'x': R2(x_), 'z': R2(z_), 'r': r_})
px_, pz_, _, pa_ = at(b, 7.9)
F['movers'].append({'x': R2(px_), 'z': R2(pz_), 'w': 0.5, 'd': 0.5, 'axis': 'x', 'range': 1.1, 'speed': 1.2, 'look': 'pendulum'})
RS, RA = 2.0, 72
RAIZ = 4 * RS * math.sin(math.radians(RA)) + 0.4
MZ = ahead(FK[:2], FK[3], RAIZ)
raiz = line('raiz', Pluma(FK[0], FK[1], FK[3], 12.3, 0.44))
raiz.recta(RAIZ, h=12.0).suave(1.0)
sg = line('seguro', Pluma(FK[0], FK[1], FK[3], 12.3, 1.2))
sg.arco(RS, RA, h=12.25).arco(RS, -RA, h=12.2).recta(0.4, h=12.15).arco(RS, -RA, h=12.05).arco(RS, RA, h=12.0)
sg.hacia(MZ[0], MZ[1], h=12.0).suave(1.5)
VOIDS.append(band(FK[:2], FK[3], 1.0, RAIZ - 1.0, -1.7, 2.0).difference(corridor(raiz)).difference(corridor(sg).buffer(0.3)))
SOLID.append(Point(*MZ).buffer(1.6, 28))
DECOR['bosque'] = {'horquilla': [R2(FK[0]), R2(FK[1])], 'union': [R2(MZ[0]), R2(MZ[1])]}

# =====================================================================================================================
# ZONA 3: El Río de los Rápidos. El río cruza el valle de norte a sur, con su corriente. Se pasa por el puente de madera
# (estrecho, con barandillas) o se salta con la roca-rampa de la orilla, por encima del agua.
# =====================================================================================================================
r0 = line('orilla', Pluma(MZ[0], MZ[1], FK[3], 12.0, 1.6))
r0.recta(0.6).arco(3.0, -FK[3], h=11.9).recta(1.6, h=11.85).marca('puente')
r0.suave(1.2)
BW = at(r0, r0.s)
RIO_W = 3.4                                   # ancho del río bajo el puente
pu = line('puente', Pluma(BW[0], BW[1], 0, 11.85, 0.72))
pu.recta(0.5).arco(5.0, 14, h=12.0).arco(5.0, -28, h=11.85).arco(5.0, 14, h=11.8).recta(0.4, h=11.75)
pu.suave(0.8)
BE = at(pu, pu.s)
for off in (0.74, -0.74):
    WALLS.append([[R2(v) for v in side(pu, s_, off)] for s_ in [x * 0.5 for x in range(1, int(pu.s / 0.5))]])
RX0, RX1 = BW[0] + 0.9, BE[0] - 0.9
RIO_H = 11.3
rio = line('rio', Pluma((RX0 + RX1) / 2, BW[1] - 16.0, -90, RIO_H + 0.6, (RX1 - RX0) / 2))
rio.recta(34.0, h=RIO_H - 0.6)
RIVER = rect(RX0, BW[1] - 16.0, RX1, BW[1] + 13.0)
WATER.append((RIVER.difference(corridor(pu).buffer(0.02)), {'flow': [0, 1.6], 'level': RIO_H + 0.25}))
# el salto: roca-rampa en la orilla, al sur de la entrada del puente; cae en la aldea, al otro lado
JR = ahead(BW[:2], 0, -1.2, -1.75)
ramp(JR[0], JR[1], w=1.3, d=1.2, dir=(1, 0), h=0.3, lift=0.45, maxV=8.5)
SOLID.append(band(BW[:2], 0, -2.4, 0.2, -2.5, -0.5))
DECOR['rio'] = {'puente': [[R2(BW[0]), R2(BW[1])], [R2(BE[0]), R2(BE[1])]], 'cauce': [R2(RX0), R2(RX1)], 'salto': [R2(JR[0]), R2(JR[1])]}

# =====================================================================================================================
# ZONA 4: Los Molinos del Viento. La aldea de la otra orilla: se pasa por dentro del molino (las aspas cierran la
# puerta a ratos) y se salta el barranco con la rampa. Sobre el barranco sopla un viento de costado que no para: hay
# que apuntar contra él para caer en el andén.
# =====================================================================================================================
al = line('aldea', Pluma(BE[0], BE[1], 0, 11.75, 1.9))
al.recta(1.2).arco(2.6, -90, h=11.65).recta(0.6, h=11.6)
al.suave(1.0)
J = at(al, al.s)
vi = line('molinos', Pluma(J[0], J[1], -90, 11.6, 1.6))
vi.recta(1.4, h=11.55).marca('molino1').recta(3.6, h=11.45).marca('salto')
vi.suave(1.0)
M1 = at(vi, vi.marcas['molino1'][0] + 0.9)
windmill(M1[0], M1[1], 1.3, 1.6, -1, M1[0] - 1.6, M1[0] + 1.6, 0.9, blades=3)
JS = at(vi, vi.s)
ramp(JS[0], JS[1] - 0.2, w=1.6, d=1.6, dir=(0, 1), h=0.32, lift=0.45, maxV=8.6)
GAP0, GAP1 = JS[1] + 0.62, JS[1] + 3.2
an = line('anden', Pluma(JS[0], GAP1, -90, 11.0, 1.15))
an.recta(1.8, h=10.97, w=1.15).recta(1.4, h=10.95, w=1.6).marca('fin')
an.suave(0.8)
VOIDS.append(rect(JS[0] - 3.2, GAP0, JS[0] + 3.2, GAP1 + 1.8).difference(corridor(an).buffer(0.0)))
WIND = {'p': quad([(JS[0] - 3.0, GAP0 - 0.9), (JS[0] + 3.0, GAP0 - 0.9), (JS[0] + 3.0, GAP1 + 1.2), (JS[0] - 3.0, GAP1 + 1.2)]),
        'dir': [-1, 0], 'a': 4.6}
F['winds'].append(WIND)
AN_END = at(an, an.s)
DECOR['molinos'] = {'m1': [R2(M1[0]), R2(M1[1])], 'm2': [R2(J[0] + 5.5), R2(J[1] - 1.5)], 'm3': [R2(JS[0] + 6.0), R2(JS[1] + 4.0)]}

# =====================================================================================================================
# ZONA 5: El Gran Salto de la Cascada. Bajada peraltada hasta la rampa, que lanza la bola al oeste por encima del cañón,
# delante de la gran cascada. Dos sitios donde caer: el rellano de en medio (la ruta) y, más lejos y pequeño, la cornisa
# alta, con el túnel secreto que se salta la gruta de hielo.
# =====================================================================================================================
de = line('bajada', Pluma(AN_END[0], AN_END[1], -90, 10.95, 1.6, grip=0.75))
de.recta(0.6).arco(4.4, -90, h=9.6, bank=0.2).recta(0.5, bank=0.0, h=9.55)
de.suave(1.6)
re_ = line('rellano-salto', Pluma(de.x, de.z, 180, 9.55, 1.7))
re_.recta(3.6, h=9.5).marca('rampa')
AP = at(re_, re_.s)
LIP = AP[0] - 1.6
ramp(AP[0] - 0.8, AP[1], w=1.6, d=1.6, dir=(-1, 0), h=0.32, lift=0.5)
JZ = AP[1]
MID = (LIP - 2.4, LIP - 5.0)       # el rellano de en medio: la pista de la galería empieza ahí
medio = line('medio', Pluma(LIP - 3.6, JZ, 180, 8.4, 1.2))
medio.recta(2.4, h=8.35)
medio.suave(0.8)
FAR = MID
ME = at(medio, medio.s)
CASCADA = (R2((LIP + FAR[1]) / 2 - 0.4), R2(JZ - 5.2))
DECOR['cascada'] = {'salto': [R2(LIP), R2(JZ)], 'cascada': list(CASCADA), 'medio': list(MID), 'alto': list(FAR)}

# =====================================================================================================================
# ZONA 6: La Gruta de Hielo. La galería de la mina baja a una gruta helada: un estanque de hielo donde la bola apenas
# frena, con columnas de cristal en medio. La salida está en la esquina de enfrente: hay que medir el golpe (o
# rebotar en las paredes) para no pasarse.
# =====================================================================================================================
gal = line('galeria', Pluma(ME[0], ME[1], 180, 8.35, 1.1))
gal.recta(1.6, h=8.05).marca('vagoneta').recta(1.0, h=8.0)
gal.suave(0.8)
G1 = at(gal, gal.s)
ICE_H, ICE_W, ICE_L, ICE_R = 8.0, 1.05, 5.6, 1.6   # alto, medio ancho, largo del tramo recto y radio de la curva
hi_ = line('hielo', Pluma(G1[0], G1[1], 180, ICE_H, ICE_W))
hi_.recta(ICE_L).arco(ICE_R, 90).recta(0.4)
K = at(hi_, ICE_L)                       # donde empieza la curva
CC = (K[0], K[1] + ICE_R)                # centro de la curva (a la izquierda yendo al oeste: al sur)
# placas de hielo (rectángulos sin solaparse): el tramo recto y el cuadrado de la curva
F['ice'].append({'x': R2((G1[0] + K[0]) / 2), 'z': R2(G1[1]), 'w': R2(G1[0] - K[0]), 'd': R2(2 * ICE_W + 0.1)})
F['ice'].append({'x': R2(K[0] - (ICE_R + ICE_W) / 2), 'z': R2(G1[1] + (ICE_R + ICE_W) / 2 - ICE_W), 'w': R2(ICE_R + ICE_W), 'd': R2(ICE_R + ICE_W)})
# columnas de cristal junto a las paredes: hay que pasar entre ellas
for f_, off, r_ in [(0.3, 0.62, 0.3), (0.62, -0.62, 0.3)]:
    x_, z_ = side(hi_, ICE_L * f_, off)
    F['bumpers'].append({'x': R2(x_), 'z': R2(z_), 'r': r_})
GO = at(hi_, hi_.s)
bo = line('boca', Pluma(GO[0], GO[1], -90, ICE_H, 1.1))
bo.recta(1.8, h=7.95).arco(1.8, 90, h=7.9).recta(1.2, h=7.9)
bo.suave(0.8)
X = at(bo, bo.s)
DECOR['mina'] = {'galeria': [R2(ME[0]), R2(ME[1])], 'espiral': [R2(K[0] - 0.4), R2(CC[1] - 0.4)], 'boca': [R2(X[0]), R2(X[1])], 'hielo': [R2(G1[0]), R2(G1[1]), R2(K[0])]}

# =====================================================================================================================
# ZONA 7: Los Puentes del Abismo. Puente colgante a la isla de roca y, de ahí, el puente largo (estrecho, con
# barandillas) o el atajo por el aire: la rampa corta y la corriente de aire que sube llevan la bola al otro lado.
# =====================================================================================================================
I1 = (X[0] + 5.0, X[1] - 0.9)
p1 = line('puente1', Pluma(X[0], X[1], 0, 7.9, 0.7))
p1.recta(I1[0] - 1.2 - X[0], h=7.85).suave(0.6)
for off in (0.72, -0.72):
    WALLS.append([[R2(v) for v in side(p1, s_, off)] for s_ in [1.4, p1.s - 0.05]])
isla1 = rect(I1[0] - 1.2, I1[1] - 2.3, I1[0] + 1.2, I1[1] + 1.4)
SOLID.append(isla1)
line('isla1', Pluma(I1[0] - 1.2, I1[1] + 0.6, 0, 7.85, 1.85)).recta(2.4)
RIM = I1[0] + 1.2 + 4.8
UZ = I1[1] - 1.15
ramp(I1[0] + 0.5, UZ, w=1.4, d=1.3, dir=(1, 0), h=0.3, lift=0.55, maxV=6.0)
F['updrafts'].append({'x': R2((I1[0] + 1.2 + RIM) / 2 + 0.3), 'z': R2(UZ), 'r': 1.4, 'lift': 7.6})
p2 = line('puente2', Pluma(I1[0] + 1.2, I1[1] + 0.6, 0, 7.85, 0.68))
p2.recta(RIM - I1[0] - 1.2, h=7.7).suave(0.6)
for off in (0.7, -0.7):
    WALLS.append([[R2(v) for v in side(p2, s_, off)] for s_ in [0.5, p2.s - 0.3]])
I2 = (I1[0] + 2.4, I1[1] + 3.0)  # (sin isla 2: solo para Blender)
ABYSS = rect(X[0] + 1.2, I1[1] - 5.0, RIM + 0.02, I1[1] + 4.0)
DECOR['puentes'] = {'isla1': [R2(I1[0]), R2(I1[1])], 'isla2': [R2(I2[0]), R2(I2[1] + 2.0)], 'borde': R2(RIM), 'salto': R2(UZ)}

# =====================================================================================================================
# ZONA 8: El Descenso del Dragón. Tobogán de piedra pulida por la ladera: curvas peraltadas, aceleradores, la ese, la
# horquilla y media vuelta alrededor de la torre vieja hasta la boca del dragón (túnel al jardín). Un golpe bien medido
# llega muy lejos.
# =====================================================================================================================
er = line('borde', Pluma(RIM, I1[1] - 0.3, 0, 7.7, 2.2))
er.recta(2.4, h=7.65)
er.suave(0.8)
dr = line('dragon', Pluma(RIM + 2.4, I1[1] - 0.3, 0, 7.65, 1.5, grip=0.45))
dr.recta(0.8).arco(5.0, -60, h=6.9, bank=0.2).recta(0.5, bank=0.0, h=6.85).marca('turbo1').recta(3.0, h=6.3)
dr.arco(4.4, 60, h=5.8, bank=-0.16).recta(0.5, bank=0.0, h=5.75).marca('turbo2').recta(2.0, h=5.4)
dr.marca('horquilla').arco(3.0, -180, h=4.8, bank=0.26, w=1.6).recta(0.4, h=4.78, bank=0.0, w=1.5)
dr.suave(1.8)
rl = line('rellano', Pluma(dr.x, dr.z, dr.a, 4.76, 1.5))
rl.recta(1.6, h=4.72).marca('tunel')
d2 = line('dragon2', Pluma(rl.x, rl.z, rl.a, 4.72, 1.5, grip=0.45))
d2.recta(2.4, h=4.3).arco(3.4, 90, h=3.9, bank=-0.18).recta(0.5, h=3.85, bank=0.0).marca('torre')
d2.suave(1.4)
TW = at(d2, d2.s)
for mk in ('turbo1', 'turbo2'):
    tx_, tz_, _, ta_ = at(dr, dr.marcas[mk][0] + 0.6)
    a_ = math.radians(ta_)
    F['boosts'].append({'x': R2(tx_), 'z': R2(tz_), 'w': 1.2, 'd': 1.2, 'dir': [R2(math.cos(a_)), R2(-math.sin(a_))], 'speed': 7.5})
to = line('torre', Pluma(TW[0], TW[1], TW[3], 3.85, 1.35, grip=0.45))
r_ = 5.0
for i in range(6):
    to.arco(r_, 28, h=3.85 - 1.9 * (i + 1) / 6, bank=-0.12 if i < 5 else -0.04)
    r_ -= 0.1
to.suave(1.4)
TC = at(to, to.s)
F['mounds'].append({'x': R2(TC[0]), 'z': R2(TC[1]), 'top': 0.12, 'base': 1.3, 'accel': -2.2})
TOWER = (R2(TW[0] - 5.0 * math.sin(math.radians(TW[3]))), R2(TW[1] - 5.0 * math.cos(math.radians(TW[3]))))
DECOR['dragon'] = {'torre': list(TOWER), 'tunel': [R2(rl.x), R2(rl.z)]}

# =====================================================================================================================
# ZONA 9: El Jardín del Templo. La boca del dragón sale al jardín de la orilla del lago: senda entre estanques con dos
# puertas de piedra que se abren y se cierran, o el salto por encima de los estanques.
# =====================================================================================================================
GA = (TOWER[0] + 4.0, TOWER[1] + 8.0)
F['portals'].append({'id': 'dragon', 'a': [R2(TC[0]), R2(TC[1])], 'b': [R2(GA[0]), R2(GA[1])], 'r': 0.42, 'out': [1, 0], 'drop': -0.9, 'exit': 1.4, 'hidden': True})
ja = line('jardin', Pluma(GA[0] - 0.6, GA[1], 0, 1.6, 1.6))
ja.recta(2.2, h=1.55).marca('salto').arco(5.0, -30, h=1.5).arco(4.4, 60, h=1.45).arco(5.0, -30, h=1.4).marca('puertas').recta(2.6, h=1.35)
ja.suave(1.2)
PD = at(ja, ja.marcas['puertas'][0] + 1.2)
F['movers'] += [
    {'x': R2(PD[0]), 'z': R2(PD[1] - 0.75), 'w': 0.5, 'd': 0.6, 'axis': 'z', 'range': 0.25, 'speed': 0.9, 'look': 'gate'},
    {'x': R2(PD[0]), 'z': R2(PD[1] + 0.75), 'w': 0.5, 'd': 0.6, 'axis': 'z', 'range': 0.25, 'speed': 0.9, 'phase': math.pi, 'look': 'gate'},
]
JT = at(ja, ja.s)
SOLID.append(corridor(ja).buffer(1.3).difference(Point(JT[0], JT[1]).buffer(2.6)).union(corridor(ja)))
ESTANQUES = []
for s_, off in [(4.8, -2.0)]:  # uno solo: el de después de las puertas devolvía al agua la bola que rebotaba en ellas
    x_, z_ = side(ja, s_, off)
    ESTANQUES.append(Point(x_, z_).buffer(1.05, 28))
ramp(GA[0] + 2.6, GA[1], w=1.4, d=1.4, dir=(1, 0), h=0.3, lift=0.5, maxV=8.6)

# =====================================================================================================================
# ZONA 10: El Templo del Valle. El último puente lleva a la isla del templo, en medio del lago. Dos anillos de piedra
# giran en sentidos contrarios alrededor del hoyo: hay que pasar por sus aberturas.
# =====================================================================================================================
tp = line('ultimo-puente', Pluma(JT[0], JT[1], 0, 1.35, 1.0))
tp.recta(3.6, h=1.2).suave(0.8)
for off in (1.01, -1.01):
    WALLS.append([[R2(v) for v in side(tp, s_, off)] for s_ in [0.6, tp.s - 0.4]])
ISR = 4.8
IS = (tp.x + ISR - 0.1, tp.z)
CUP = (R2(IS[0]), R2(IS[1]))
SOLID.append(Point(IS).buffer(ISR, 56))
line('isla', Pluma(IS[0] - 0.01, IS[1], 0, 1.15, ISR)).recta(0.02)
F['rings'] += [
    {'x': CUP[0], 'z': CUP[1], 'r': 2.6, 'speed': 0.25, 'n': 26, 'gaps': [[0.0, 1.2], [1.57, 2.77], [3.14, 4.34], [4.71, 5.91]]},
    {'x': CUP[0], 'z': CUP[1], 'r': 1.3, 'speed': -0.3, 'n': 16, 'gaps': [[0.0, 1.55], [2.09, 3.64], [4.19, 5.74]]},
]
_a0, _n = math.pi + 0.3, 64
WALLS.append([[R2(IS[0] + (ISR - 0.08) * math.cos(_a0 + (2 * math.pi - 0.6) * i / _n)), R2(IS[1] + (ISR - 0.08) * math.sin(_a0 + (2 * math.pi - 0.6) * i / _n))]
              for i in range(_n + 1)])
LAKE_LEVEL = 0.67  # el lago de Blender está a 0,55; el motor dibuja el agua 12 cm por debajo de su nivel
WATER.append((Point(IS).buffer(ISR + 1.6, 64).difference(Point(IS).buffer(ISR, 56)).difference(corridor(tp).buffer(0.01)), {'level': LAKE_LEVEL}))
for e in ESTANQUES:
    WATER.append((e, {'level': R2(at(ja, 6.0)[2] - 0.05)}))
DECOR['templo'] = {'isla': [R2(IS[0]), R2(IS[1])], 'arbol': [R2(IS[0] + 1.0), R2(IS[1] - 3.6)], 'jardin': [R2(GA[0]), R2(GA[1])], 'r': ISR}

# los huecos grandes: el abismo de los puentes (lo que no es isla ni puente) y el cañón de la cascada
_puentes = ('puente1', 'puente2', 'isla1', 'boca', 'borde')
_otras = [corridor(v).buffer(0.5) for k, v in LINES.items() if k not in _puentes and k != 'rio']
VOIDS.append(ABYSS.difference(unary_union([corridor(LINES[k]) for k in _puentes] + [isla1] + _otras)))
SOLID.append(rect(LIP - 0.2, JZ - 2.4, LIP + 0.05, JZ + 2.4))
VOIDS.append(rect(LIP - 0.15, JZ - 2.4, MID[0] + 0.02, JZ + 2.4).difference(unary_union([corridor(LINES[k]) for k in ('medio', 'bajada')])))

print('X', [round(v, 2) for v in X[:2]], 'RIM', round(RIM, 2), 'TOWER', TOWER, 'GA', GA, 'CUP', CUP)

# =====================================================================================================================
# La ruta de los rivales (la segura) y la salida a courses.js / layout.json
# =====================================================================================================================
EXTRA = {'salto:': [[R2(at(re_, 0.8)[0]), R2(at(re_, 0.8)[1])]]}  # sin punto al pie de la rampa: desde ahí se apunta al otro lado
ROUTE = ['mirador', 'curva', 'bosque', 'seguro', 'orilla', 'puente', 'aldea', 'molinos', '|', 'anden', 'bajada', 'rellano-salto',
         'medio', 'galeria', 'hielo', 'boca', 'puente1', 'isla1', 'puente2', 'borde', 'dragon',
         'rellano', 'dragon2', 'torre', 'tubo:dragon', 'jardin', 'ultimo-puente']


def waypoints():
    out = []
    for name in ROUTE:
        if name == '|':
            continue
        if name in EXTRA:
            out += EXTRA[name]
            continue
        if name.startswith('tubo:'):
            pa = next(p_ for p_ in F['portals'] if p_.get('id') == name[5:])['a']
            out.append([pa[0], pa[1]])
            continue
        pn = LINES[name]
        n = max(1, int(pn.s / 2.5))
        for i in range(1, n + 1):
            x, z, _, _ = at(pn, pn.s * i / n)
            out.append([R2(x), R2(z)])
    return out


def check_route(wps):
    malos = [w for w in wps if any(v.contains(Point(*w)) for v in VOIDS + [WG(w) for w in WATER])]
    if malos:
        print('OJO: puntos de paso en el vacío o el agua:', malos)


def no_holes(g):
    """Parte los polígonos con agujeros (la física solo entiende anillos simples)."""
    from shapely.ops import split
    todo = list(g.geoms) if hasattr(g, 'geoms') else [g]
    done = []
    while todo:
        q = todo.pop()
        if q.is_empty or q.area < 0.02:
            continue
        if not q.interiors:
            done.append(q)
            continue
        hx = q.interiors[0].centroid.x
        minx, miny, maxx, maxy = q.bounds
        parts = split(q, LineString([(hx, miny - 1), (hx, maxy + 1)]))
        todo += [pp for pp in parts.geoms if pp.geom_type == 'Polygon']
    return done


def ring(coords):
    pts = [[R2(x), R2(z)] for x, z in coords][:-1]
    out = []
    for q in pts:
        if not out or q != out[-1]:
            out.append(q)
    return out


CONNECTORS = []


def build():
    """El suelo jugable. Las zonas que solo se unen por un tubo se cosen con una tira de 6 cm (CONNECTORS): el contorno
    tiene que ser un solo polígono, y en una rendija así no cabe la bola."""
    from shapely.ops import nearest_points
    play = unary_union([corridor(pn) for pn in LINES.values()] + SOLID + VOIDS + [WG(w) for w in WATER]).buffer(0.0)
    play = play.difference(unary_union(BLOCKS)).buffer(0.0)
    CONNECTORS.clear()
    while isinstance(play, MultiPolygon):
        parts = sorted(play.geoms, key=lambda g: -g.area)
        main, rest = parts[0], parts[1:]
        q = min(rest, key=lambda g: main.distance(g))
        a, b = nearest_points(main, q)
        CONNECTORS.append([[R2(a.x), R2(a.y)], [R2(b.x), R2(b.y)]])
        play = unary_union([play, LineString([a, b]).buffer(0.03, 2)]).buffer(0.0)
    return play


def flyover():
    """Sobrevuelo de la entrada (10 s): de la montaña de la salida, por encima de cada zona, al templo y de vuelta."""
    def k(px, pz, ph, lx, lz, lh):
        return [R2(px), R2(ph), R2(pz), R2(lx), R2(lh), R2(lz)]
    T, CU = TEE, CUP
    casc, mol, mina = DECOR['cascada']['cascada'], DECOR['molinos']['m1'], DECOR['mina']['espiral']
    tw, isl = DECOR['dragon']['torre'], DECOR['templo']['isla']
    th = 14.0
    return {'seconds': 10.0, 'keys': [
        k(T[0] - 10, T[1] - 10, th + 14, T[0] + 6, T[1] + 8, th),
        k(T[0] + 8, T[1] - 2, th + 10, mol[0], mol[1], 11),
        k(mol[0] + 9, mol[1] - 4, th + 8, casc[0], casc[1], 8),
        k(casc[0] + 8, casc[1] - 6, th + 6, mina[0], mina[1], 7),
        k(mina[0] + 4, mina[1] - 8, th + 4, tw[0], tw[1], 4),
        k(tw[0] - 6, tw[1] - 8, th + 2, isl[0], isl[1], 1),
        k(isl[0] - 12, isl[1] - 8, 9, isl[0], isl[1], 1),
        k(isl[0] - 6, isl[1] + 9, 7, isl[0], isl[1], 1),
        k(T[0] - 6, T[1] - 7, th + 7, T[0], T[1], th),
    ]}


def export():
    play = build().simplify(0.02)
    outline = ring(play.exterior.coords)
    walls = [w for w in WALLS]
    for hole in play.interiors:
        r = ring(hole.coords)
        walls.append(r + [r[0]])
    # radios de seta que ya usan otros hoyos (los dibujos de cada tema están probados con esos)
    for bp in F['bumpers']:
        bp['r'] = min(BUMPER_RADII, key=lambda r: abs(r - bp['r']))
    WPS = waypoints()
    check_route(WPS)
    pits = [{'open': True, 'poly': ring(q.simplify(0.03).exterior.coords)} for v in VOIDS for q in no_holes(v)]
    # los huecos entre pasillos solo tienen muro: una bola en el aire podía caer dentro y quedarse encerrada.
    # Como hoyo abierto, caer ahí la devuelve al último sitio seguro.
    pits += [{'open': True, 'poly': ring(Polygon(h.coords).buffer(-0.05).simplify(0.03).exterior.coords)}
             for h in play.interiors if Polygon(h.coords).buffer(-0.05).geom_type == 'Polygon' and Polygon(h.coords).area > 0.3]
    water = [{'water': True, **(v[1] if isinstance(v, tuple) else {}), 'poly': ring(q.simplify(0.03).exterior.coords)} for v in WATER for q in no_holes(WG(v))]
    path = {'lines': [{'id': k, **({'grip': pn.grip} if pn.grip != 1 else {}), 'pts': pn.puntos()} for k, pn in LINES.items()]}
    data = {
        'tee': list(TEE), 'cup': list(CUP), 'outline': outline, 'walls': walls, 'pits': pits, 'water': water, 'path': path,
        'feats': {**F, 'tee': list(TEE), 'cup': list(CUP), 'flyover': flyover()}, 'waypoints': WPS, 'decor': DECOR, 'connectors': CONNECTORS,
    }
    return data


def js(data):
    j = lambda v: json.dumps(v, separators=(',', ':'), ensure_ascii=False)  # noqa: E731
    walls = data['walls']
    lines = [
        '// <valle: generado por 01-TOOLS/blender/valle/trazado.py>',
        f'const VALLE_OUTLINE = {j(data["outline"])};',
        f'const VALLE_WALLS = {j(walls)}.flatMap((pl) => pl.slice(1).map((q, i) => [pl[i], q]));',
        f'const VALLE_PATH = {j(data["path"])};',
        f'const VALLE_PITS = {j(data["pits"])};',
        f'const VALLE_WATER = {j(data["water"])};',
        f'const VALLE_FEATS = {j(data["feats"])};',
        f'const VALLE_WAYPOINTS = {j(data["waypoints"])};',
        '// </valle>',
    ]
    return '\n'.join(lines)


# =====================================================================================================================
def plot(path):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(14, 18))
    play = build()
    geoms = play.geoms if isinstance(play, MultiPolygon) else [play]
    for g in geoms:
        x, y = g.exterior.xy
        ax.fill(x, y, color='#9fd88a')
        ax.plot(x, y, color='#2c5e1a', lw=0.8)
        for r in g.interiors:
            x, y = r.xy
            ax.fill(x, y, color='white')
            ax.plot(x, y, color='#2c5e1a', lw=0.8)
    for v in VOIDS:
        for g in (v.geoms if hasattr(v, 'geoms') else [v]):
            x, y = g.exterior.xy
            ax.fill(x, y, color='#333', alpha=0.6)
    for wt in map(WG, WATER):
        for g in (wt.geoms if hasattr(wt, 'geoms') else [wt]):
            x, y = g.exterior.xy
            ax.fill(x, y, color='#1d6fd1', alpha=0.7)
    for name, pn in LINES.items():
        xs = [q[0] for q in pn.pts]
        zs = [q[1] for q in pn.pts]
        ax.plot(xs, zs, color='#c0392b', lw=0.7)
        for i in range(0, len(pn.pts), 8):
            q = pn.pts[i]
            ax.text(q[0], q[1], f'{q[2]:.1f}', fontsize=5, color='#7b241c')
    for bm in F['bumpers']:
        ax.add_patch(plt.Circle((bm['x'], bm['z']), bm['r'], color='#8e5b2c'))
    for w in WALLS:
        ax.plot([q[0] for q in w], [q[1] for q in w], color='k', lw=1.2)
    ax.plot(*TEE, 'o', color='white', ms=6, mec='k')
    ax.set_aspect('equal')
    ax.invert_yaxis()
    ax.grid(True, lw=0.3)
    fig.savefig(path, dpi=110, bbox_inches='tight')


if __name__ == '__main__':
    args = sys.argv[1:]
    data = export()
    (HERE / 'layout.json').write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False))
    src = ROOT / 'src/game/courses.js'
    text = src.read_text()
    block = js(data)
    pat = re.compile(r'// <valle: generado[^\n]*\n.*?// </valle>', re.S)
    if pat.search(text):
        text = pat.sub(lambda m: block, text)
        src.write_text(text)
    else:
        print('courses.js no tiene las marcas <valle>: el bloque va en', HERE / 'bloque.js')
        (HERE / 'bloque.js').write_text(block)
    nseg = len(data['outline']) + sum(len(w) - 1 for w in data['walls'])
    print(f"contorno {len(data['outline'])} puntos, {nseg} muros, {len(data['pits'])} huecos, {len(data['water'])} aguas, "
          f"{sum(len(l['pts']) for l in data['path']['lines'])} puntos de relieve, {len(data['waypoints'])} puntos de paso")
    if '--png' in args:
        plot(args[args.index('--png') + 1])
