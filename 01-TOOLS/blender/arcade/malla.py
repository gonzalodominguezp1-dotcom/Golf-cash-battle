"""Planta del Salón Arcade: de trazado.json (solo lectura) a suelo, green, flechas y bordes de la plataforma.

    python malla.py carpeta      (lo llama build_arcade.py: el Python de Blender no trae shapely)

Coordenadas del juego (x, z). Las alturas las da el motor (altura_motor.mjs), así que el suelo coincide con él.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
from shapely import constrained_delaunay_triangles
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
H = json.loads((HERE / 'trazado.json').read_text(encoding='utf8'))
CUP_R = 0.24
VUELO = 0.17                   # la plataforma asoma esto del eje del muro (el muro mide 0,15)
PEDIDOS = []


def alturas(pts):
    e, s = OUT / 'puntos.json', OUT / 'alturas.json'
    e.write_text(json.dumps(np.asarray(pts, float).tolist()), encoding='utf8')
    subprocess.run(['node', str(HERE / 'altura_motor.mjs'), str(e), str(s)], check=True)
    return np.array(json.loads(s.read_text(encoding='utf8')))


contorno = Polygon(H['outline'])
# vacíos: H['pits'] van apartados 5 cm del eje de los muros; el suelo llega hasta el eje
vacios = [Polygon(p['poly']).buffer(0.05, join_style=2) for p in H['pits']]
# el puente no tiene muros: su losa acaba justo donde el motor deja caer la bola
PZ0, PZ1 = max(p[1] for p in H['pits'][0]['poly']), min(p[1] for p in H['pits'][1]['poly'])
PX = max(p[0] for p in H['pits'][0]['poly']) + 0.05
puente = box(-PX, PZ0, PX, PZ1)
AMBAR = (0.05, 0.15)           # línea de luz: del borde hacia dentro
ambar = unary_union([box(-PX, PZ0 + AMBAR[0], PX, PZ0 + AMBAR[1]), box(-PX, PZ1 - AMBAR[1], PX, PZ1 - AMBAR[0])])
filo = unary_union([box(-PX, PZ0, PX, PZ0 + AMBAR[0]), box(-PX, PZ1 - AMBAR[0], PX, PZ1)])
calle = contorno.difference(unary_union(vacios).difference(puente)).buffer(0)
calle = max(calle.geoms, key=lambda g: g.area) if hasattr(calle, 'geoms') else calle
copa = Point(*H['cup']).buffer(CUP_R, quad_segs=8)
arco = [p for p in H['outline'] if p[1] > H['cup'][1] - 3 and math.dist(p, H['cup']) < 3.2 and p[0] > 1]
R_GREEN = float(np.median([math.dist(p, H['cup']) for p in arco]))
green = Point(*H['cup']).buffer(R_GREEN + 0.05, quad_segs=24).intersection(calle)
campo = calle.difference(green).difference(ambar).difference(filo)
green = green.difference(copa)

# cortes en z donde el suelo cambia de altura
cortes = set()
for s in H['slopes']:
    z0, z1 = s['z'] - s['d'] / 2, s['z'] + s['d'] / 2
    for a, b, n in ((z0 - 0.002, z0, 1), (z0, z0 + 0.6, 6), (z0 + 0.6, z1 - 0.6, 3), (z1 - 0.6, z1, 6)):
        cortes |= {round(v, 4) for v in np.linspace(a, b, n + 1)}
cortes = sorted(cortes)


def triangula(zona, extra=()):
    """Triángulos (n, 3, 2) de una zona, partida por los cortes."""
    x0, z0, x1, z1 = zona.bounds
    zs = [z0 - 1, *[c for c in cortes if z0 < c < z1], z1 + 1]
    T = []
    for a, b in zip(zs, zs[1:]):
        q = zona.intersection(box(x0 - 1, a, x1 + 1, b))
        for g in getattr(q, 'geoms', [q]):
            if g.geom_type != 'Polygon' or g.area < 1e-6:
                continue
            for t in constrained_delaunay_triangles(g).geoms:
                p = np.array(t.exterior.coords)[:3]
                if (p[1, 0] - p[0, 0]) * (p[2, 1] - p[0, 1]) - (p[1, 1] - p[0, 1]) * (p[2, 0] - p[0, 0]) > 0:      # visto desde arriba (y), antihorario en (x, -z)
                    p = p[::-1]
                T.append(p)
    return np.array(T)


def flechas(s):
    """Tres flechas grandes en la rampa, hacia donde se juega: arriba en la primera, abajo en la segunda."""
    sube = s['x'] < 0
    ancho, z0, z1 = 2.05, s['z'] - s['d'] / 2, s['z'] + s['d'] / 2
    out = []
    for k in range(3):
        zc = z0 + (z1 - z0) * (0.22 + 0.28 * k)
        d = -0.42 if sube else 0.42
        g = 0.36
        x = s['x']
        out.append(Polygon([(x - ancho / 2, zc - d / 2), (x, zc + d / 2), (x + ancho / 2, zc - d / 2), (x + ancho / 2, zc - d / 2 + g), (x, zc + d / 2 + g), (x - ancho / 2, zc - d / 2 + g)]).intersection(calle))
    return out


capas = {'campo': triangula(campo), 'ambar': triangula(ambar), 'filo': triangula(filo), 'green': triangula(green), 'claro': triangula(green.intersection(Point(*H['cup']).buffer(R_GREEN * 0.52, quad_segs=16)))}
for i, s in enumerate(H['slopes']):
    capas[f'rampa{i}'] = triangula(box(s['x'] - s['w'] / 2, s['z'] - s['d'] / 2, s['x'] + s['w'] / 2, s['z'] + s['d'] / 2).intersection(calle))
    fl = flechas(s)
    if s['x'] > 0:
        fl = fl[::-1]
    for k, f in enumerate(fl):
        capas[f'flecha{i}{k}'] = triangula(f)

# bordes de la plataforma: anillos a VUELO del eje, con el interior a la izquierda... y puntos cada metro como mucho
cuerpo = calle.buffer(VUELO, join_style=2, mitre_limit=2.5).simplify(0.004)
xv = PX - VUELO
cuerpo = cuerpo.difference(unary_union([box(-xv, PZ0 - 1, xv, PZ0), box(-xv, PZ1, xv, PZ1 + 1)]))
anillos = []
for k, r in enumerate([cuerpo.exterior, *cuerpo.interiors]):
    c = np.array(r.coords)[:-1]
    area = 0.5 * np.sum(c[:, 0] * np.roll(c[:, 1], -1) - np.roll(c[:, 0], -1) * c[:, 1])
    if (area > 0) == (k == 0):                                   # que lo macizo quede siempre del mismo lado
        c = c[::-1]
    pts, esquina = [], []
    for a, b in zip(c, np.roll(c, -1, 0)):
        L = np.linalg.norm(b - a)
        ts = {0.0} | {float(t) for t in np.linspace(0, 1, max(1, math.ceil(L / 1.6)) + 1)[:-1]}
        for z in cortes:
            if abs(b[1] - a[1]) > 1e-6 and 0.001 < (z - a[1]) / (b[1] - a[1]) < 0.999:
                ts.add((z - a[1]) / (b[1] - a[1]))
        for t in sorted(ts):
            pts.append(a + (b - a) * t)
            esquina.append(t == 0.0)
    anillos.append((np.array(pts), np.array(esquina)))
tapa = triangula(cuerpo.difference(calle.buffer(-0.02)))
base = triangula(cuerpo)

todo = [*[v.reshape(-1, 2) for v in capas.values()], tapa.reshape(-1, 2), base.reshape(-1, 2), *[p for p, _ in anillos]]
# el borde cae fuera del suelo del motor: su altura es la del punto de calle más cercano
P = np.concatenate(todo)
Q = P.copy()
dentro_ = calle.buffer(-0.02)
for i, p in enumerate(P):
    g = Point(p)
    if not dentro_.covers(g):
        n = dentro_.exterior.interpolate(dentro_.exterior.project(g)) if dentro_.exterior.distance(g) <= min([r.distance(g) for r in dentro_.interiors] or [9e9]) else min((r.interpolate(r.project(g)) for r in dentro_.interiors), key=lambda q: q.distance(g))
        Q[i] = [n.x, p[1] if abs(p[1] - n.y) < 0.3 and any(abs(p[1] - c) < 0.35 for c in cortes) else n.y]
Y = alturas(Q)
out, k = {}, 0
for n, v in [*capas.items(), ('tapa', tapa), ('base', base)]:
    m = v.shape[0] * 3
    out['t_' + n] = np.concatenate([v.reshape(-1, 2), Y[k:k + m, None]], 1).reshape(-1, 3, 3)      # x, z, y
    k += m
for i, (p, e) in enumerate(anillos):
    out[f'anillo{i}'] = np.concatenate([p, Y[k:k + len(p), None], e[:, None]], 1)
    k += len(p)
# rejilla para comprobar.py: ¿es calle?, y altura
xs, zs = np.arange(-12, 12.01, 0.1), np.arange(-15, 15.01, 0.1)
en = np.array([[calle.covers(Point(x, z)) for x in xs] for z in zs])
np.savez_compressed(OUT / 'planta.npz', xs=xs, zs=zs, en_calle=en, alto=alturas([(x, z) for z in zs for x in xs]).reshape(len(zs), len(xs)), **out)
vac = [list(map(list, v.exterior.coords))[:-1] for v in vacios]
(OUT / 'planta.json').write_text(json.dumps({'vacios': vac, 'r_green': R_GREEN, 'puente': [PX, PZ0, PZ1], 'cuerpo': [list(map(list, r.coords))[:-1] for r in (cuerpo.exterior, *cuerpo.interiors)]}), encoding='utf8')
print(f'planta: suelo {len(out["t_campo"])} + {len(out["t_green"])} triángulos, {len(anillos)} bordes, green r {R_GREEN:.2f}, alturas {Y.min():.2f} a {Y.max():.2f}')
