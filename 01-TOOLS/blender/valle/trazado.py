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
WATER = []      # agua honda (lava water): polígonos shapely
SOLID = []      # piezas extra del suelo jugable (sin línea propia)
BUMPER_RADII = (0.26, 0.3, 0.32, 0.34, 0.35, 0.36, 0.38, 0.4)
BLOCKS = []     # macizos (casas de los molinos): se quitan de lo jugable
WALLS = []      # muros sueltos [[x, z], [x, z], ...] (polilíneas)
F = {           # piezas de la física (se copian tal cual)
    'bumpers': [], 'sand': [], 'ice': [], 'spinners': [], 'movers': [], 'boosts': [], 'ramps': [], 'windmills': [],
    'portals': [], 'currents': [], 'winds': [], 'updrafts': [], 'platforms': [], 'rings': [], 'trees': [],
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


# =====================================================================================================================
# ZONA 1: El Mirador del Valle. Salida en lo alto; bajada ancha con curva peraltada de 120° a la derecha. Atajo: un
# canal estrecho entre dos rocas que corta por dentro de la curva, con el precipicio a los lados.
# =====================================================================================================================
TEE = (-36.0, -46.0)
p = line('mirador', Pluma(-38.6, -46.0, 0, 28.0, 2.4))
p.recta(4.6, w=2.4).marca('borde')
p.recta(2.6, h=27.85, w=1.75)
p.marca('curva')
p.suave(1.0)
# la curva: césped rápido (corto y seco: frena poco), peraltada hacia dentro
cv = line('curva', Pluma(p.x, p.z, 0, 27.85, 1.75, grip=0.5))
cv.arco(8.0, -120, h=25.3, bank=0.2).recta(2.0, h=25.1, bank=0.0)
cv.suave(2.0)
E1 = at(cv, cv.s)
# el atajo: de la orilla de la terraza (lado de dentro) al final de la curva, entre dos rocas
sa = p.marcas['curva'][0] - 0.6
ax_, az_ = side(p, sa, -1.35)
ex_, ez_, eh_, _ = at(cv, 8 * math.radians(120) - 0.5)
cut = line('atajo-rocas', Pluma(ax_, az_, math.degrees(math.atan2(-(ez_ - az_), ex_ - ax_)), 27.84, 0.42, grip=0.7))
cut.recta(math.hypot(ex_ - ax_, ez_ - az_) - 0.6, h=eh_ + 0.05, w=0.5)
cut.suave(1.2)
F['bumpers'] += [{'x': R2(side(cut, 0.9, 0.62)[0]), 'z': R2(side(cut, 0.9, 0.62)[1]), 'r': 0.32},
                 {'x': R2(side(cut, 0.9, -0.62)[0]), 'z': R2(side(cut, 0.9, -0.62)[1]), 'r': 0.32}]
# precipicio por dentro de la curva: alrededor del canal (no toca la curva: entre los dos queda la roca, un muro)
_, cx_, cz_, ca_, _ = p.marcas['curva']
cx_, cz_ = cx_ + math.sin(math.radians(ca_)) * 8.0, cz_ + math.cos(math.radians(ca_)) * 8.0
inner = Point(cx_, cz_).buffer(8.0 - 1.75 - 0.32, 48)
VOIDS.append(inner.difference(corridor(cut).buffer(0.0)))
DECOR['mirador'] = {'tee': TEE, 'arco': [R2(-37.2), R2(-46.0)], 'arbol': [-33.4, -49.8], 'cabana': [-41.6, -49.6]}

# =====================================================================================================================
# ZONA 2: El Bosque de los Gigantes. La pista serpentea entre troncos enormes; un tronco péndulo; bifurcación: el camino
# largo con bordes (con otro péndulo) o la raíz-puente estrecha sobre el barranco, más corta.
# =====================================================================================================================
b = line('bosque', Pluma(E1[0], E1[1], E1[3], 25.1, 1.9))
b.recta(1.5).arco(7.0, 40, h=24.85).arco(6.5, -55, h=24.6).arco(7.0, 35, h=24.35).recta(2.0, h=24.2)
b.marca('horquilla').suave(2.5)
FK = at(b, b.s)
# troncos gigantes dentro de la pista (setas de madera: rebotan)
for s_, off, r_ in [(4.2, 1.2, 0.42), (9.6, -1.2, 0.48), (14.8, 1.2, 0.45)]:
    x_, z_ = side(b, s_, off)
    F['bumpers'].append({'x': R2(x_), 'z': R2(z_), 'r': r_})
# péndulo 1: un tronco colgado que barre la pista de lado a lado
px_, pz_, _, pa_ = at(b, 11.8)
F['movers'].append({'x': R2(px_), 'z': R2(pz_), 'w': 0.5, 'd': 0.5, 'axis': 'x', 'range': 1.25, 'speed': 1.15, 'look': 'pendulum'})
# la raíz-puente: recta y estrecha sobre el barranco
MZ = (FK[0], FK[1] + 12.4)
raiz = line('raiz', Pluma(FK[0], FK[1] + 0.4, -90, 24.2, 0.4))
raiz.recta(11.6, h=23.65).suave(1.0)
# el camino seguro: curva a la izquierda, horquilla y vuelta (con bordes)
sg = line('seguro', Pluma(FK[0], FK[1], -90, 24.2, 1.45))
sg.arco(2.6, 90, h=24.05).arco(2.6, -90, h=23.95).recta(2.0, h=23.85).arco(2.6, -90, h=23.75).arco(2.6, 90, h=23.7)
sg.hacia(MZ[0] + 0.4, MZ[1] - 0.6, h=23.65).suave(2.0)
# péndulo 2, en la recta de vuelta del camino seguro (el tronco va y viene a lo largo de z)
qx_, qz_, _, _ = at(sg, 2.6 * math.pi + 1.0)
F['movers'].append({'x': R2(qx_), 'z': R2(qz_), 'w': 0.5, 'd': 0.5, 'axis': 'x', 'range': 1.15, 'speed': 1.7, 'phase': 1.3, 'look': 'pendulum'})
# el barranco de la raíz: a los dos lados del puente
rav = rect(FK[0] - 2.2, FK[1] + 2.2, FK[0] + 1.25, MZ[1] - 1.8).difference(corridor(raiz).buffer(0.0))
VOIDS.append(rav.difference(corridor(sg).buffer(0.35)))
SOLID.append(Point(MZ[0], MZ[1]).buffer(1.9, 32))
DECOR['bosque'] = {'horquilla': [R2(FK[0]), R2(FK[1])], 'union': [R2(MZ[0]), R2(MZ[1])]}

# =====================================================================================================================
# ZONA 3: El Río de los Rápidos. Un puente de madera curvo cruza el río; o el canal de agua poco honda, que arrastra
# la bola río abajo entre rocas y un remolino hasta una rampa natural que la devuelve al césped.
# =====================================================================================================================
r0 = line('orilla', Pluma(MZ[0], MZ[1], -90, 23.65, 1.7))
r0.recta(0.8).arco(3.6, 90, h=23.55).recta(2.6, h=23.5).marca('puente')
r0.suave(1.5)
BW = at(r0, r0.s)
pu = line('puente', Pluma(BW[0], BW[1], 0, 23.5, 0.78))
pu.recta(0.6).arco(6.0, 28, h=23.75).arco(6.0, -56, h=23.35).arco(6.0, 28, h=23.45).recta(0.8, h=23.2)
pu.suave(1.0)
BE = at(pu, pu.s)
# barandillas del puente: muros a los dos lados (la bola no cae; por debajo, el agua)
for off in (0.8, -0.8):
    WALLS.append([[R2(v) for v in side(pu, s_, off)] for s_ in [x * 0.5 for x in range(1, int(pu.s / 0.5))]])
# el canal: sale de la orilla oeste antes del puente y baja con el agua hasta la otra orilla
RIVER_E = BE[0] - 1.3
cx0, cz0 = side(r0, r0.s - 1.6, -1.1)
ca = line('canal', Pluma(cx0, cz0, -55, 23.15, 1.05))
ca.recta(1.8, h=22.9).arco(5.0, 30, h=22.75).recta(1.4, h=22.65, w=1.3).arco(4.0, -35, h=22.55, w=1.05).recta(1.6, h=22.48)
ca.arco(4.5, 60, h=22.42)
ca.recta(max(0.5, RIVER_E - 0.75 - ca.x), h=22.38).marca('rampa')
ca.suave(1.2)
CE = at(ca, ca.s)
RIVER = rect(BW[0] + 0.9, BW[1] - 7.0, RIVER_E, CE[1] + 4.0)
WATER.append(RIVER.difference(corridor(pu).buffer(0.02)).difference(corridor(ca).buffer(0.02)))
# corrientes: suaves arriba, un remolino en el ensanche y fuertes al final, hacia la rampa
flow_quads(ca, 0.0, 3.4, 1.5, 1.6, w=1.08)
flow_quads(ca, 3.4, ca.s - 5.0, 2.0, 1.5, w=1.33)
flow_quads(ca, ca.s - 5.0, ca.s - 1.6, 3.2, 2.2, w=1.1)
flow_quads(ca, ca.s - 1.6, ca.s, 6.5, 4.0, w=1.1)
# y sigue empujando por la rampa: la bola lenta no se queda yendo y viniendo al pie
F['currents'].append({'p': quad([(CE[0] - 0.7, CE[1] - 1.12), (CE[0] + 0.7, CE[1] - 1.12), (CE[0] + 0.7, CE[1] + 1.12),
                                 (CE[0] - 0.7, CE[1] + 1.12)]), 'flow': [6.5, 0], 'pull': 4.0})
wx_, wz_, _, _ = at(ca, 5.2)
F['currents'].insert(0, {'x': R2(wx_), 'z': R2(wz_), 'r': 0.85, 'swirl': 1.6, 'out': 0.6, 'pull': 1.8})
for s_, off, r_ in [(2.6, -0.45, 0.24), (8.0, 0.5, 0.28), (10.6, -0.45, 0.22)]:
    x_, z_ = side(ca, s_, off)
    F['bumpers'].append({'x': R2(x_), 'z': R2(z_), 'r': r_})
# remanso: un entrante de agua quieta a un lado del canal, donde la bola se para y se puede salir a la orilla
rx_, rz_ = side(ca, 6.0, 1.55)
SOLID.append(Point(rx_, rz_).buffer(0.8, 24))
WATER[-1] = WATER[-1].difference(Point(rx_, rz_).buffer(0.82, 24))  # el remanso es agua quieta y poco honda: no ahoga
F['currents'].insert(0, {'x': R2(rx_), 'z': R2(rz_), 'r': 0.82, 'flow': [0, 0], 'pull': 2.2})
# la rampa natural: la corriente fuerte la sube al césped de la otra orilla
ramp(CE[0] - 0.05, CE[1], w=1.5, d=2.3, dir=(1, 0), h=0.3, lift=0.35)  # tan ancha como el canal: la corriente no aprieta la bola contra un muro
DECOR['rio'] = {'puente': [[R2(BW[0]), R2(BW[1])], [R2(BE[0]), R2(BE[1])]], 'remolino': [R2(wx_), R2(wz_)], 'remanso': [R2(rx_), R2(rz_)],
                'cauce': [R2(BW[0] + 0.9), R2(RIVER_E)]}

# =====================================================================================================================
# ZONA 4: Los Molinos del Viento. La aldea en la meseta de la otra orilla: se cruza por dentro del primer molino, se
# salta un barranco con viento de costado (ráfagas) y se pasa entre las aspas del segundo. Con una ráfaga a favor se
# alcanza el atajo alto: la rampa larga que vuela por encima de la bajada.
# =====================================================================================================================
al = line('aldea', Pluma(BE[0], BE[1], 0, 23.2, 1.6))
al.recta(0.6).arco(2.4, -90, h=23.1).recta(max(0.5, CE[1] - 0.4 - al.z), h=23.05)
J = at(al, al.s)
# el vado: de la rampa natural del canal a la aldea (la corriente fuerte sube la bola y cae aquí, en la orilla)
va = line('vado', Pluma(CE[0] + 0.75, CE[1], 0, 23.15, 1.3))  # un poco más alta que la aldea: no devuelve la bola al canal
va.recta(max(0.5, J[0] - CE[0] - 0.75), h=23.05)
va.suave(0.8)
vi = line('molinos', Pluma(J[0], J[1], -90, 23.05, 1.6))
vi.recta(2.0, h=23.0).arco(3.2, 90, h=22.98).arco(3.2, -90, h=22.95).marca('molino1').recta(6.4, h=22.85).marca('salto')
vi.suave(1.5)
M1 = at(vi, vi.marcas['molino1'][0] + 2.6)
windmill(M1[0], M1[1], 1.0, 1.6, -1, M1[0] - 1.6, M1[0] + 1.6, 1.1, blades=4)
JS = at(vi, vi.s)
# la rampa del barranco (hacia +z) y el andén de llegada
ramp(JS[0], JS[1] - 0.2, w=1.6, d=1.6, dir=(0, 1), h=0.32, lift=0.45, maxV=9.0)
GAP0, GAP1 = JS[1] + 0.62, JS[1] + 3.05
an = line('anden', Pluma(JS[0], GAP1, -90, 22.6, 1.6))
an.recta(4.6, h=22.55).marca('molino2').recta(3.6, h=22.45)
an.suave(1.0)
VOIDS.append(rect(JS[0] - 2.4, GAP0, JS[0] + 2.4, GAP1 - 0.02))
# viento de costado sobre el barranco: hacia el oeste, con ráfagas cada 6 s
F['winds'].append({'p': quad([(JS[0] - 2.6, GAP0 - 1.0), (JS[0] + 2.6, GAP0 - 1.0), (JS[0] + 2.6, GAP1 + 0.6), (JS[0] - 2.6, GAP1 + 0.6)]),
                   'dir': [-1, 0], 'a': 1.2, 'gust': {'a': 3.2, 'period': 6.0, 'phase': 0.0, 'on': 0.45}})
M2 = at(an, an.marcas['molino2'][0])
windmill(M2[0], M2[1], 1.3, 1.5, -1, M2[0] - 1.6, M2[0] + 1.6, -1.0, blades=3, phase=0.6)
AN_END = at(an, an.s)
DECOR['molinos'] = {'m1': [R2(M1[0]), R2(M1[1])], 'm2': [R2(M2[0]), R2(M2[1])], 'm3': [R2(M2[0] + 6.5), R2(M2[1] - 2.0)]}


# =====================================================================================================================
# ZONA 5: El Gran Salto de la Cascada. Bajada fuerte y peraltada hasta el rellano de la rampa; la rampa lanza la bola
# al oeste por encima del cañón, delante de la gran cascada. Tres sitios donde caer: abajo (grande y seguro, pero
# luego hay que subir), en medio (la ruta) y arriba (pequeño: el atajo secreto por detrás de la cascada).
# =====================================================================================================================
de = line('bajada', Pluma(AN_END[0], AN_END[1], -90, 22.45, 1.6, grip=0.45))
de.recta(0.8).arco(5.6, -90, h=20.6, bank=0.2).recta(0.6, bank=0.0, h=20.5)
de.suave(2.0)
re_ = line('rellano-salto', Pluma(de.x, de.z, 180, 20.5, 1.75))
re_.recta(2.6, h=20.45).marca('rampa')
AP = at(re_, re_.s)
LIP = AP[0] - 1.6  # el labio de la rampa (hacia -x)
ramp(AP[0] - 0.8, AP[1], w=1.6, d=1.6, dir=(-1, 0), h=0.32, lift=0.5)
JZ = AP[1]
NEAR = (LIP - 1.7, LIP - 3.5)
MID = (LIP - 4.85, LIP - 6.55)
FAR = (LIP - 7.5, LIP - 9.0)
cerca = line('cerca', Pluma(sum(NEAR) / 2, JZ - 1.9, -90, 17.9, 0.95))
cerca.recta(8.0, h=17.8).arco(2.2, -90, h=17.75).recta(3.0, h=17.7).marca('sube').arco(2.0, -90, h=17.95).recta(1.6, h=18.9)
cerca.suave(1.0)
medio = line('medio', Pluma(sum(MID) / 2, JZ - 1.2, -90, 19.2, 0.9))
medio.recta(2.6, h=19.15).arco(2.0, -90, h=19.1)
medio.suave(1.0)
alto = line('alto', Pluma(sum(FAR) / 2, JZ + 0.75, 90, 20.1, 0.78))
alto.recta(5.0, h=20.1).arco(2.0, 90, h=20.05).recta(2.0, h=20.0)
alto.suave(1.0)
ME = at(medio, medio.s)
# muros de fondo de los aterrizajes (la bola que vuela alto los salta; la que rueda se para)
WALLS.append([[R2(NEAR[1] - 0.05), R2(JZ - 1.6)], [R2(NEAR[1] - 0.05), R2(JZ + 2.1)]])
WALLS.append([[R2(MID[1] - 0.05), R2(JZ - 1.1)], [R2(MID[1] - 0.05), R2(JZ + 1.3)]])
CANYON_N = JZ - 7.5
CASCADA = (R2((LIP + FAR[1]) / 2 - 0.6), R2(JZ - 6.0))
DECOR['cascada'] = {'salto': [R2(LIP), R2(JZ)], 'cascada': list(CASCADA), 'cerca': list(NEAR), 'medio': list(MID), 'alto': list(FAR)}

# =====================================================================================================================
# ZONA 6: La Mina de los Cristales. Galería con una vagoneta que cruza; espiral que baja dando vuelta y cuarto alrededor
# de una formación de cristal; en el centro, el pozo (tubo) que sale bajo la espiral a la boca sur. Atajos: el túnel de
# detrás de la cascada entra en la última vuelta, y una grieta estrecha entre cristales salta de una vuelta a la otra.
# =====================================================================================================================
gal = line('galeria', Pluma(ME[0], ME[1], 180, 19.1, 1.2))
gal.recta(3.6, h=19.05).marca('vagoneta').recta(5.6, h=19.0)
gal.suave(1.0)
CV = at(gal, gal.marcas['vagoneta'][0])
F['movers'].append({'x': R2(CV[0]), 'z': R2(CV[1]), 'w': 0.9, 'd': 0.6, 'axis': 'z', 'range': 2.2, 'speed': 0.75, 'phase': 0.4, 'look': 'cart'})
G1 = at(gal, gal.s)
sp = line('espiral', Pluma(G1[0], G1[1], 180, 19.0, 1.15, grip=0.5))
r_ = 7.4
for i in range(12):  # una vuelta entera, bajando 6 m
    sp.arco(r_, 30, h=19.0 - 6.0 * (i + 1) / 12)
    r_ -= 0.28
sp.suave(1.5)
SPC = sp.pts[-1]
SPS = sp.s
# la grieta entre cristales: corta de la primera vuelta a la segunda (estrecha, recta)
GS0 = 9.0
g0 = at(sp, GS0)
GS1 = min((s_ * 0.1 for s_ in range(int((GS0 + 12) * 10), int(sp.s * 10))), key=lambda s_: math.hypot(at(sp, s_)[0] - g0[0], at(sp, s_)[1] - g0[1]))
g1 = at(sp, GS1)
# boca de la grieta: en el borde de dentro de la primera vuelta; cae a la vuelta de abajo (un tubo corto)
gm = side(sp, GS0, 0.78)
F['portals'].append({'id': 'grieta', 'a': [R2(gm[0]), R2(gm[1])], 'b': [R2(g1[0]), R2(g1[1])], 'r': 0.36, 'drop': -0.6, 'exit': 1.6,
                     'out': [R2(math.cos(math.radians(g1[3]))), R2(-math.sin(math.radians(g1[3])))], 'hidden': True})
# el pozo: tubo del centro de la espiral a la boca sur de la mina (pasa por debajo de las vueltas)
X = (SPC[0] + 10.0, SPC[1] + 4.6)
F['portals'].append({'id': 'pozo', 'a': [R2(SPC[0]), R2(SPC[1])], 'b': [R2(X[0]), R2(X[1])], 'r': 0.42, 'out': [1, 0], 'drop': -0.9, 'exit': 3.2, 'hidden': True})
F.setdefault('mounds', []).append({'x': R2(SPC[0]), 'z': R2(SPC[1]), 'top': 0.12, 'base': 1.1, 'accel': -2.2})
# el atajo secreto: el túnel de detrás de la cascada (tubo) sale a la última vuelta de la espiral
AE = at(alto, alto.s)
SEC = at(sp, sp.s - 7.0)
F['portals'].append({'id': 'secreto', 'a': [R2(AE[0] - 0.3), R2(AE[1])], 'b': [R2(SEC[0]), R2(SEC[1])], 'r': 0.42, 'drop': -0.9, 'exit': 2.4,
                     'out': [R2(math.cos(math.radians(SEC[3]))), R2(-math.sin(math.radians(SEC[3])))], 'hidden': True})
F['mounds'].append({'x': R2(AE[0] - 0.3), 'z': R2(AE[1]), 'top': 0.12, 'base': 0.9, 'accel': -2.2})
DECOR['mina'] = {'galeria': [R2(ME[0]), R2(ME[1])], 'espiral': [R2(SPC[0]), R2(SPC[1])], 'boca': [R2(X[0]), R2(X[1])]}

# =====================================================================================================================
# ZONA 7: Los Puentes del Abismo. Desde la boca sur de la mina, muy alto sobre el cañón: puente colgante a la isla de
# roca y, de ahí, al otro lado. Tres maneras: los dos puentes del sur (seguro y largo), esperar a la balsa que va y
# viene, o saltar con la rampa y dejar que la corriente de aire que sube lleve la bola hasta el otro lado.
# =====================================================================================================================
bo = line('boca', Pluma(X[0], X[1], 0, 12.9, 1.2))
bo.recta(2.0, h=12.87)
bo.suave(0.8)
I1 = (X[0] + 7.0, X[1])
p1 = line('puente1', Pluma(X[0] + 1.8, X[1], 0, 12.87, 0.72))
p1.recta(I1[0] - 1.3 - p1.x, h=12.8).suave(0.6)
for off in (0.74, -0.74):
    WALLS.append([[R2(v) for v in side(p1, s_, off)] for s_ in [0.3, p1.s - 0.05]])
isla1 = rect(I1[0] - 1.3, I1[1] - 2.3, I1[0] + 1.3, I1[1] + 2.4)
SOLID.append(isla1)
line('isla1', Pluma(I1[0] - 1.3, I1[1], 0, 12.8, 2.0)).recta(2.6)
RIM = I1[0] + 1.3 + 5.3  # el borde de enfrente
# balsa: va y viene entre la isla y el borde de enfrente (en sus extremos tapa del todo el muelle)
FZ = I1[1] + 1.15
dockA, dockB = I1[0] + 1.3 - 0.8, RIM + 0.8
F['platforms'].append({'x': R2((dockA + dockB) / 2), 'z': R2(FZ), 'w': 1.6, 'd': 1.4, 'axis': 'x', 'range': R2((dockB - dockA) / 2), 'speed': 0.45})
# rampa corta hacia el este (con tope: sola no llega) y corriente de aire en medio del hueco
UZ = I1[1] - 1.25
ramp(I1[0] + 0.5, UZ, w=1.6, d=1.4, dir=(1, 0), h=0.3, lift=0.55, maxV=6.2)
F['updrafts'].append({'x': R2((I1[0] + 1.3 + RIM) / 2 + 0.3), 'z': R2(UZ), 'r': 1.55, 'lift': 7.6})
# el camino seguro: dos puentes por el sur, con una isla pequeña en medio
I2 = (I1[0] + 3.4, I1[1] + 6.4)
p2 = line('puente2', Pluma(I1[0], I1[1] + 2.3, -90, 12.8, 0.7))
p2.hacia(I2[0], I2[1] - 1.2, h=12.65).suave(0.6)
SOLID.append(Point(I2).buffer(1.7, 28))
line('isla2', Pluma(I2[0] - 0.01, I2[1], 0, 12.65, 1.7)).recta(0.02)
p3 = line('puente3', Pluma(I2[0] + 1.1, I2[1] - 0.6, 30, 12.65, 0.7))
p3.hacia(RIM + 1.2, I1[1] + 2.0, h=12.6).suave(0.6)
for pn in (p2, p3):
    for off in (0.72, -0.72):
        WALLS.append([[R2(v) for v in side(pn, s_, off)] for s_ in [0.6, pn.s - 0.6]])
ABYSS = rect(X[0] + 1.6, I1[1] - 7.0, RIM + 0.02, I2[1] + 4.0)
DECOR['puentes'] = {'isla1': [R2(I1[0]), R2(I1[1])], 'isla2': [R2(I2[0]), R2(I2[1])], 'borde': R2(RIM), 'balsa': R2(FZ), 'salto': R2(UZ)}

# =====================================================================================================================
# ZONA 8: El Descenso del Dragón. Tobogán por la ladera de fuera de la montaña: curvas peraltadas, aceleradores, un
# salto, la ese, la horquilla, la espiral alrededor de la torre vieja y la boca abierta del dragón. Bien medido, un
# golpe llega muy lejos.
# =====================================================================================================================
er = line('borde', Pluma(RIM, I1[1], 0, 12.6, 2.4))
er.recta(3.0, h=12.55)
er.suave(0.8)
dr = line('dragon', Pluma(RIM + 3.0, I1[1], 0, 12.55, 1.55, grip=0.45))
dr.recta(1.0).arco(6.0, -60, h=11.4, bank=0.2).recta(0.6, bank=0.0, h=11.3).marca('turbo1').recta(4.6, h=10.4)
dr.arco(5.0, 60, h=9.7, bank=-0.16).recta(0.6, bank=0.0, h=9.6).marca('turbo2').recta(3.0, h=9.1).marca('salto').recta(3.2, h=8.8)
dr.arco(4.6, -55, h=8.2, bank=0.16).arco(4.6, 55, h=7.6, bank=-0.16).recta(1.0, h=7.5, bank=0.0)
dr.marca('horquilla').arco(3.4, -180, h=6.8, bank=0.28, w=1.65).recta(0.4, h=6.78, bank=0.0, w=1.55)
dr.suave(2.0)
rl = line('rellano', Pluma(dr.x, dr.z, dr.a, 6.76, 1.55))
rl.recta(2.2, h=6.72).marca('tunel')
d2 = line('dragon2', Pluma(rl.x, rl.z, rl.a, 6.72, 1.55, grip=0.45))
d2.recta(4.2, h=6.0).arco(3.6, 90, h=5.4, bank=-0.18).recta(0.6, h=5.35, bank=0.0).marca('torre')
d2.suave(1.5)
TW = at(d2, d2.s)
for mk, dirv in (('turbo1', None), ('turbo2', None)):
    tx_, tz_, _, ta_ = at(dr, dr.marcas[mk][0] + 0.7)
    a_ = math.radians(ta_)
    F['boosts'].append({'x': R2(tx_), 'z': R2(tz_), 'w': 1.2, 'd': 1.2, 'dir': [R2(math.cos(a_)), R2(-math.sin(a_))], 'speed': 7.5})
kx_, kz_, _, _ = at(dr, dr.marcas['salto'][0] + 0.5)
ramp(kx_, kz_, w=1.6, d=3.0, dir=(1, 0), h=0.12, lift=0.32)  # baja y larga: en el tobogán la bola nunca se queda parada al pie
# la espiral de la torre: vuelta entera hacia dentro alrededor de la torre vieja (a la izquierda), bajando
to = line('torre', Pluma(TW[0], TW[1], TW[3], 5.35, 1.4, grip=0.45))
r_ = 6.2
# media vuelta larga (si diera la vuelta entera, el final tocaría la llegada del tobogán y la bola daría vueltas)
for i in range(7):
    to.arco(r_, 28, h=5.35 - 2.9 * (i + 1) / 7, bank=-0.12 if i < 6 else -0.04)
    r_ -= 0.12
to.suave(1.5)
TC = at(to, to.s)
F['mounds'].append({'x': R2(TC[0]), 'z': R2(TC[1]), 'top': 0.12, 'base': 1.3, 'accel': -2.2})
# el centro de la torre (para Blender): media vuelta antes del final, el centro de los arcos
TOWER = (R2(TW[0] - 6.2 * math.sin(math.radians(TW[3]))), R2(TW[1] - 6.2 * math.cos(math.radians(TW[3]))))
DECOR['dragon'] = {'torre': list(TOWER), 'tunel': [R2(rl.x), R2(rl.z)]}

# =====================================================================================================================
# ZONA 9: El Jardín del Templo. La boca del dragón (túnel bajo la espiral) sale al jardín de la orilla del lago. Senda
# de precisión entre estanques, con dos puertas de piedra que se abren y se cierran; o el salto por encima de los
# estanques, derecho a la entrada del templo.
# =====================================================================================================================
GA = (TOWER[0] + 6.0, TOWER[1] + 9.5)
F['portals'].append({'id': 'dragon', 'a': [R2(TC[0]), R2(TC[1])], 'b': [R2(GA[0]), R2(GA[1])], 'r': 0.42, 'out': [1, 0], 'drop': -0.9, 'exit': 1.4, 'hidden': True})
ja = line('jardin', Pluma(GA[0] - 0.6, GA[1], 0, 1.6, 1.7))
ja.recta(2.4, h=1.55).marca('salto').arco(6.0, -35, h=1.5).arco(5.0, 70, h=1.45).arco(6.0, -35, h=1.4).marca('puertas').recta(3.6, h=1.35).marca('templo')
ja.suave(1.5)
# las puertas de piedra: dos hojas que se cierran y se abren a la vez (bloques en contrafase)
PD = at(ja, ja.marcas['puertas'][0] + 1.6)
F['movers'] += [
    {'x': R2(PD[0]), 'z': R2(PD[1] - 0.9), 'w': 0.5, 'd': 0.7, 'axis': 'z', 'range': 0.35, 'speed': 0.9, 'look': 'gate'},
    {'x': R2(PD[0]), 'z': R2(PD[1] + 0.9), 'w': 0.5, 'd': 0.7, 'axis': 'z', 'range': 0.35, 'speed': 0.9, 'phase': math.pi, 'look': 'gate'},
]
JT = at(ja, ja.s)
# estanques: entre las curvas (agua honda: vuelve al sitio del golpe)
ESTANQUES = []
for s_, off in [(5.6, -3.2), (10.6, 3.2)]:
    x_, z_ = side(ja, s_, off)
    ESTANQUES.append(Point(x_, z_).buffer(1.25, 28))
# el salto: rampa hacia +x al principio del jardín, por encima de los estanques
ramp(GA[0] + 1.7, GA[1], w=1.4, d=1.4, dir=(1, 0), h=0.3, lift=0.5, maxV=9.2)

# =====================================================================================================================
# ZONA 10: El Templo del Valle. El último puente lleva a la isla redonda del templo, en medio del lago. Dos anillos de
# piedra giran en sentidos contrarios alrededor del hoyo; hay que pasar por sus aberturas.
# =====================================================================================================================
tp = line('ultimo-puente', Pluma(JT[0], JT[1], 0, 1.35, 0.85))
tp.recta(5.0, h=1.2).suave(0.8)
for off in (0.86, -0.86):
    WALLS.append([[R2(v) for v in side(tp, s_, off)] for s_ in [0.6, tp.s - 0.4]])
IS = (tp.x + 5.6, tp.z)
CUP = (R2(IS[0]), R2(IS[1]))
SOLID.append(Point(IS).buffer(5.7, 56))
line('isla', Pluma(IS[0] - 0.01, IS[1], 0, 1.15, 5.7)).recta(0.02)
F['rings'] += [
    {'x': CUP[0], 'z': CUP[1], 'r': 3.2, 'speed': 0.3, 'n': 32, 'gaps': [[0.0, 0.8], [1.57, 2.37], [3.14, 3.94], [4.71, 5.51]]},
    {'x': CUP[0], 'z': CUP[1], 'r': 1.7, 'speed': -0.45, 'n': 20, 'gaps': [[0.0, 1.0], [3.14, 4.14]]},
]
# el pretil de piedra de la isla: un muro bajo alrededor, abierto solo donde llega el puente (al oeste)
_a0, _n = math.pi + 0.22, 72
WALLS.append([[R2(IS[0] + 5.62 * math.cos(_a0 + (2 * math.pi - 0.44) * i / _n)), R2(IS[1] + 5.62 * math.sin(_a0 + (2 * math.pi - 0.44) * i / _n))]
              for i in range(_n + 1)])
LAKE = Point(IS).buffer(14.0, 64)
WATER.append(LAKE.difference(Point(IS).buffer(5.7, 56)).difference(corridor(tp).buffer(0.01)).difference(corridor(ja).buffer(0.2))
             .intersection(Point(IS).buffer(11.0, 64)).difference(rect(JT[0] - 3, JT[1] - 20, JT[0] + 0.6, JT[1] + 20)))
for e in ESTANQUES:
    WATER.append(e)
DECOR['templo'] = {'isla': [R2(IS[0]), R2(IS[1])], 'arbol': [R2(IS[0] + 1.2), R2(IS[1] - 4.3)], 'jardin': [R2(GA[0]), R2(GA[1])]}

# los huecos grandes: el cañón de los puentes (lo que no es isla ni puente)
_puentes = ('puente1', 'puente2', 'puente3', 'isla1', 'isla2', 'boca', 'borde')
_otras = [corridor(v).buffer(0.5) for k, v in LINES.items() if k not in _puentes]  # el abismo no se come otras zonas
VOIDS.append(ABYSS.difference(unary_union([corridor(LINES[k]) for k in _puentes] + [isla1, Point(I2).buffer(1.7, 28)] + _otras)))
# el cañón de la cascada: entre el labio de la rampa y los aterrizajes, y entre ellos
SOLID.append(rect(LIP - 0.2, JZ - 3.4, LIP + 0.05, JZ + 2.9))  # el labio, sin rendijas entre rampa y cañón
VOIDS.append(rect(LIP - 0.15, JZ - 3.4, FAR[1] - 0.6, JZ + 2.9).difference(unary_union([corridor(LINES[k]) for k in ('cerca', 'medio', 'alto', 'bajada')])))

WAYPOINTS += []
print('X', [round(v, 2) for v in X], 'RIM', round(RIM, 2), 'TOWER', TOWER, 'GA', GA, 'CUP', CUP)

# =====================================================================================================================
# La ruta de los rivales (la segura) y la salida a courses.js / layout.json
# =====================================================================================================================
ROUTE = ['mirador', 'curva', 'bosque', 'seguro', 'orilla', 'puente', 'aldea', 'canal', 'vado', 'molinos', '|', 'anden', 'bajada', 'rellano-salto',
         '|', 'cerca', 'galeria', 'espiral', 'tubo:pozo', 'boca', 'puente1', 'isla1', 'puente2', 'isla2', 'puente3', 'borde', 'dragon',
         'rellano', 'dragon2', 'torre', 'tubo:dragon', 'jardin', 'ultimo-puente']


def waypoints():
    out = []
    for name in ROUTE:
        if name == '|':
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
    malos = [w for w in wps if any(v.contains(Point(*w)) for v in VOIDS + WATER)]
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
    play = unary_union([corridor(pn) for pn in LINES.values()] + SOLID + VOIDS + WATER).buffer(0.0)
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
    return {'seconds': 10.0, 'keys': [
        k(T[0] - 14, T[1] - 12, 40, T[0] + 6, T[1] + 10, 26),
        k(T[0] + 4, T[1] + 4, 36, -24, -8, 22),
        k(-14, 0, 32, mol[0], mol[1] + 8, 22),
        k(mol[0] + 10, mol[1] + 4, 30, casc[0], casc[1], 18),
        k(casc[0] + 12, casc[1] + 10, 26, mina[0], mina[1], 14),
        k(mina[0] + 8, mina[1] + 16, 24, tw[0], tw[1], 6),
        k(tw[0] + 6, tw[1] + 14, 16, isl[0], isl[1], 1),
        k(isl[0] - 4, isl[1] + 12, 12, isl[0], isl[1], 1),
        k(T[0] - 6, T[1] - 8, 32, T[0], T[1], 28),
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
    water = [{'water': True, 'poly': ring(q.simplify(0.03).exterior.coords)} for v in WATER for q in no_holes(v)]
    path = {'lines': [{'id': k, **({'grip': pn.grip} if pn.grip != 1 else {}), 'pts': pn.puntos()} for k, pn in LINES.items()]}
    data = {
        'tee': list(TEE), 'cup': list(CUP), 'outline': outline, 'walls': walls, 'pits': pits, 'water': water, 'path': path,
        'feats': {**F, 'cup': list(CUP), 'flyover': flyover()}, 'waypoints': WPS, 'decor': DECOR, 'connectors': CONNECTORS,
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
    for wt in WATER:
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
