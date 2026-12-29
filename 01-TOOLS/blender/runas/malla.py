"""Prepara la planta de El Umbral Rúnico: de trazado.json (solo lectura) a suelo, bordes de cimiento, terreno y distancias.

    python malla.py carpeta      (lo llama build_runas.py: el Python de Blender no trae shapely)

Coordenadas del juego (x, z), altura aparte. Deja planta.json, planta.npz y contrasta las alturas con el motor (node).
"""
import json
import math
import random
import subprocess
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely import constrained_delaunay_triangles
from shapely.geometry import LineString, MultiPoint, Point, Polygon, box
from shapely.ops import unary_union

import trazado

HERE = Path(__file__).resolve().parent
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
H = json.loads((HERE / 'trazado.json').read_text(encoding='utf8'))
G, CUP_R = 9.8, 0.24
rnd = random.Random(2025)


# ---------- altura del césped (groundHeight de src/game/render/terrain.js) ----------
def subida(b, l):
    e = min(0.6, l / 4)
    p = lambda t: e * (t ** 3 - t ** 4 / 2)
    if b <= 0:
        return 0
    if b <= e:
        return p(b / e)
    if b <= l - e:
        return e / 2 + (b - e)
    return l - e if b >= l else l - e - p((l - b) / e)


def dentro(x, z, poly):
    ok, j = False, len(poly) - 1
    for i in range(len(poly)):
        (xi, zi), (xj, zj) = poly[i], poly[j]
        if (zi > z) != (zj > z) and x < ((xj - xi) * (z - zi)) / (zj - zi) + xi:
            ok = not ok
        j = i
    return ok


def alto(x, z):
    h = None
    for s in H['slopes']:
        if abs(x - s['x']) <= s['w'] / 2 + 0.16:      # todas las cuestas del hoyo van a lo largo de z
            b = s['d'] / 2 - (z - s['z']) * s['dir'][1]
            if -1e-6 <= b <= s['d'] + 1e-6:
                h = s['base'] + s['accel'] / G * subida(b, s['d'])
                break
    if h is None:
        h = next((l['h'] for l in H['levels'] if dentro(x, z, l['poly'])), 0)
    for m in H['mounds']:
        h += m['accel'] / G * subida(m['base'] - math.hypot(x - m['x'], z - m['z']), m['base'] - m['top'])
    return h


# ---------- zonas ----------
# Los vacíos de verdad, no H['pits']: esos van apartados HOLGURA del muro para que openEdges no lo oculte, y con ellos
# quedaría una tira de suelo de 5 cm alrededor del foso, que además une los dos macizos por los bordes de los puentes
for a, b in ((trazado.contorno, H['outline']), *zip([p['poly'] for p in trazado.hoyo['pits']], [p['poly'] for p in H['pits']], strict=True)):
    if Polygon(a).symmetric_difference(Polygon(b)).area > 0.02:      # con margen: otra versión de shapely puede redondear distinto
        raise SystemExit('trazado.json no es el de trazado.py: ejecuta antes trazado.py --courses')
pits = [Polygon(p).buffer(0) for p in (trazado.arroyo, *(trazado.anillo(f.exterior) for f in trazado.ROTO_FUERA))]
calle = Polygon(H['outline']).difference(unary_union(pits)).buffer(0)
calle = max(calle.geoms, key=lambda g: g.area) if hasattr(calle, 'geoms') else calle
tableros = []
for k in H['model']['decks']:
    (ax, az), (bx, bz), w = k['a'], k['b'], k['w'] / 2
    tableros.append(box(min(ax, bx) - (w if ax == bx else 0), min(az, bz) - (w if az == bz else 0), max(ax, bx) + (w if ax == bx else 0), max(az, bz) + (w if az == bz else 0)))
puentes = unary_union(tableros)
cx, cz = H['cup']
ex = H['slopes'][-1]['x']                                  # eje de la rampa y la plataforma
terraza = box(cx - 5.3, cz - 5.2, cx + 5.5, cz + 4.9)
canal = box(ex - 1.36, cz + 1.2, ex + 1.36, cz + 6).difference(calle.buffer(0.001))      # el desagüe de la plaza
canal = max(canal.geoms, key=lambda g: g.area) if hasattr(canal, 'geoms') else canal
bastiones = [box(-3.45, -10.6, -1.88, -9.05), box(3.88, -10.75, 5.35, -9.35), box(ex - 2.3, -15.75, ex + 2.3, -14.05)]     # braseros y estribo del arco de salida
macizo = unary_union([calle, terraza, *bastiones]).difference(puentes).difference(canal)
macizo = macizo.buffer(-0.004).buffer(0.008, join_style=2).buffer(-0.004, join_style=2)
macizos = [g for g in getattr(macizo, 'geoms', [macizo]) if g.area > 1]


# ---------- suelo ----------
def losas_de(zona, n):
    """Losas enteras (Voronoi) que caen en la zona: el borde contra el césped queda irregular, a dientes de piedra."""
    x0, z0, x1, z1 = zona.bounds
    pts = MultiPoint([(rnd.uniform(x0 - 1, x1 + 1), rnd.uniform(z0 - 1, z1 + 1)) for _ in range(n)])
    return unary_union([c for c in shapely.voronoi_polygons(pts).geoms if zona.contains(c.centroid)])


A, B = H['portals'][0]['a'], (ex, -14.8)
plataforma = box(ex - 2.9, -14.1, ex + 2.9, -9.3)
rincones = plataforma.difference(Point(ex, -11.7).buffer(2.0)).difference(box(ex - 1.15, -11, ex + 1.15, -9)).difference(box(ex - 3, -13.0, ex - 1.4, -11.0))
pie = lambda x, z: Point(x, z + 0.25).buffer(1.02, quad_segs=10).intersection(box(x - 2, z - 0.25, x + 2, z + 2))
zonas = [losas_de(rincones, 150), pie(*A), box(A[0] - 0.7, A[1] - 0.25, A[0] + 0.7, A[1] + 0.3), pie(*B), box(ex - 1.1, -15.1, ex + 1.1, -14.1),
         losas_de(box(-12.6, -1.0, -11.35, 1.35), 30), losas_de(box(-12.6, -1.0, -9.4, -0.45), 60), losas_de(box(-12.6, -5.75, -9.4, -5.0), 60),
         losas_de(box(8.0, -13.6, 8.65, -10.4), 45), box(-6.5, 14.05, -3.5, 14.6)]
# Umbral de cada puente: piedra entera de lado a lado. Solo con losas sueltas quedaba césped contra el tablero, cortado a regla
UMBRAL = 0.4
umbrales = [box(-12.7, -1.1, -9.3, -1.0 + UMBRAL), box(-12.7, -5.0 - UMBRAL, -9.3, -4.9), box(7.9, -13.7, 8.0 + UMBRAL, -10.3), box(ex + 2.9 - UMBRAL, -14.2, 4.3, -9.2)]


def sin_picos(piedra, r):
    """Redondea a radio r las puntas de la piedra y las del césped que se mete en ella; los huecos menudos se cierran."""
    return piedra.buffer(r).buffer(-2 * r).buffer(r)


copa = Point(cx, cz).buffer(CUP_R, quad_segs=12)
partes = lambda g: list(getattr(g, 'geoms', [g]))
firme = calle.difference(puentes)
# se redondea antes de recortar con la calle, para que contra los muros la piedra llegue hasta el borde
losas = unary_union([sin_picos(unary_union([*zonas, *umbrales]), 0.18), *zonas[1:5]]).simplify(0.005).intersection(firme).buffer(0)
losas = unary_union([g for g in partes(losas) if g.area > 0.03])
restos = [g for g in partes(firme.difference(losas)) if g.area < 0.6]      # isletas de césped entre la piedra y el muro
losas = unary_union([losas, *restos]).buffer(0)
cesped = firme.difference(losas).difference(copa)
patio = unary_union([terraza, *bastiones]).difference(calle).difference(canal)

PTS, IDX = [], {}


def P(x, z):
    k = (round(x, 3), round(z, 3))
    if k not in IDX:
        IDX[k] = len(PTS)
        PTS.append(k)
    return IDX[k]


def trocea(zona, paso, fino=None):
    """Triángulos de la zona, cortada en una rejilla: más menuda en `fino` (el embudo del hoyo) y en las cuestas."""
    tris = []
    x0, z0, x1, z1 = zona.bounds
    shapely.prepare(zona)

    def celda(a, b, l):
        c = box(a, b, a + l, b + l)
        if not zona.intersects(c):
            return
        if fino is not None and l > 0.13 and fino.contains(c.centroid):
            for i in (0, 1):
                for j in (0, 1):
                    celda(a + i * l / 2, b + j * l / 2, l / 2)
            return
        if zona.contains(c):
            q = [P(a, b), P(a, b + l), P(a + l, b + l), P(a + l, b)]
            tris.extend([(q[0], q[1], q[2]), (q[0], q[2], q[3])])
            return
        g = zona.intersection(c)
        for p in getattr(g, 'geoms', [g]):
            if p.geom_type != 'Polygon' or p.area < 1e-5:
                continue
            for t in constrained_delaunay_triangles(p).geoms:
                q = list(t.exterior.coords)[:3]
                if (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) > 0:
                    q.reverse()                               # normal hacia arriba con z hacia el sur
                ids = tuple(P(*v) for v in q)
                (ax_, az_), (bx_, bz_), (cx_, cz_) = (PTS[i] for i in ids)
                if (bx_ - ax_) * (cz_ - az_) - (bz_ - az_) * (cx_ - ax_) < -1e-9:      # las astillas se quedan en nada, o del revés, al redondear a 1 mm
                    tris.append(ids)
    i0, i1, j0, j1 = math.floor(x0 / paso), math.ceil(x1 / paso), math.floor(z0 / paso), math.ceil(z1 / paso)
    for i in range(i0, i1):
        for j in range(j0, j1):
            celda(i * paso, j * paso, paso)
    return tris


embudo = Point(cx, cz).buffer(H['mounds'][0]['base'] + 0.05)
capas = {'cesped': trocea(cesped, 0.3, embudo), 'losas': trocea(losas, 0.3), 'tablero': trocea(puentes, 0.5), 'patio': trocea(patio, 0.5)}


# ---------- bordes de cimiento: tramos sin esquinas vivas, con la normal hacia fuera del macizo ----------
def tramos(anillo, fuera):
    c = list(anillo.coords)[:-1]
    c = [p for i, p in enumerate(c) if math.dist(p, c[i - 1]) > 0.02]
    n = len(c)
    dirs = [math.atan2(c[(i + 1) % n][1] - c[i][1], c[(i + 1) % n][0] - c[i][0]) for i in range(n)]
    giro = lambda i: (dirs[i] - dirs[i - 1] + math.pi) % math.tau - math.pi
    esquinas = [i for i in range(n) if abs(giro(i)) > 0.45]
    res = []
    for a, b in zip(esquinas, esquinas[1:] + [esquinas[0] + n]):
        ls = LineString([c[i % n] for i in range(a, b + 1)])
        if ls.length < 0.05:
            continue
        m = max(1, math.ceil(ls.length / 0.2))
        filas = []
        for k in range(m + 1):
            s = ls.length * k / m
            p, q0, q1 = ls.interpolate(s), ls.interpolate(max(0, s - 0.15)), ls.interpolate(min(ls.length, s + 0.15))
            l = math.dist(q0.coords[0], q1.coords[0])
            nx, nz = (q1.y - q0.y) / l * fuera, -(q1.x - q0.x) / l * fuera
            filas.append([p.x, p.y, nx, nz, alto(p.x - nx * 0.1, p.y - nz * 0.1)])
        convexa = [giro(i % n) * fuera > 0 for i in (a, b)]     # esquina que sobresale: el sillar da la vuelta
        res.append({'p': filas, 'convexa': convexa})
    return res


print('macizos', [(round(g.area, 1), [round(v, 1) for v in g.bounds]) for g in macizos])
bordes = []
for g in macizos:
    e = shapely.geometry.polygon.orient(g, 1)        # exterior antihorario en (x, z)
    for r, f in [(e.exterior, 1), *[(i, 1) for i in e.interiors]]:
        bordes += tramos(r, f)
for t in bordes:                                       # comprueba el sentido de la normal
    x, z, nx, nz, _ = t['p'][len(t['p']) // 2]
    assert not macizo.contains(Point(x + nx * 0.03, z + nz * 0.03)) and macizo.buffer(0.01).contains(Point(x - nx * 0.03, z - nz * 0.03)), (x, z)


# ---------- distancias a la calle y al macizo (rejilla) ----------
PASO, R = 0.25, 44
eje = np.arange(-R, R + 1e-6, PASO)
gx, gz = np.meshgrid(eje, eje)
q = shapely.points(gx.ravel(), gz.ravel())


def firmada(g):
    d = shapely.distance(g, q)
    b = shapely.distance(g.boundary, q)
    return np.where(shapely.contains(g, q), -b, d).reshape(gx.shape).astype(np.float32)


d_calle, d_macizo = firmada(calle), firmada(macizo)
anillo_ext = Polygon(calle.exterior)                       # con el foso dentro
foso_real = anillo_ext.difference(macizo)
d_fuera = firmada(anillo_ext)

# ---------- terreno ----------
cauces = [
    [(-9, -3), (-12.5, -3), (-16, -4.2), (-17.8, 1), (-17.2, 9), (-14.6, 16.5), (-15.5, 26), (-19, 44)],
    [(13.4, -7.4), (15.6, -4), (17.2, 3), (16.6, 10), (15.2, 16), (17.5, 26), (22, 44)],
    [(2, 11.8), (3, 14.5), (7.5, 18), (15.8, 20)],
    [(-19.5, -6.5), (-16, -4.2)],
]
lechos = unary_union([LineString(c).buffer(0.01) for c in cauces])
rn = np.random.default_rng(5)
bas = rn.random((6, 24, 24))


def ondas(x, z, esc, k):
    u, v = (x / esc) % 24, (z / esc) % 24
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    b = bas[k]
    i, j, i1, j1 = i % 24, j % 24, (i + 1) % 24, (j + 1) % 24
    return (b[i, j] * (1 - fu) + b[i1, j] * fu) * (1 - fv) + (b[i, j1] * (1 - fu) + b[i1, j1] * fu) * fv


ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def terreno(x, z):
    p = shapely.points(x, z)
    dentro_ = shapely.contains(anillo_ext, p)
    # bajo el macizo, la mitad de fuera sigue a la altura de fuera: si baja al foso en el mismo borde, los triángulos
    # (de 1 m) que lo cruzan se hunden a dientes al pie del muro
    en_foso = dentro_ & (shapely.distance(foso_real, p) < shapely.distance(anillo_ext.exterior, p))
    d = np.where(dentro_, 0, shapely.distance(anillo_ext, p))
    n = (ondas(x, z, 5.2, 0) - 0.5) * 1.0 + (ondas(x, z, 1.7, 1) - 0.5) * 0.5 + (ondas(x, z, 0.75, 2) - 0.5) * 0.2
    sur = ss(-4, 16, z)
    sube = (3.8 * (1 - sur) + 0.9 * sur) * ss(3.5, 19, d) + 7.0 * ss(26, 80, d) * (0.45 + ondas(x, z, 17, 3))
    h = -1.32 + n * (0.5 + 1.3 * ss(4, 18, d)) + sube
    foso = -3.0 + (ondas(x, z, 2.3, 4) - 0.5) * 1.3 + (ondas(x, z, 0.8, 2) - 0.5) * 0.25      # orillas sueltas en el foso
    h = np.where(en_foso, foso, h)
    c = shapely.distance(lechos, p) + (ondas(x, z, 2.1, 5) - 0.5) * 0.9
    ancho = 0.72 + 0.6 * ondas(x, z, 6, 3)
    k = 1 - ss(ancho, ancho + 1.5 + 1.3 * ss(6, 18, d), c)
    return h * (1 - k) + np.minimum(h, -3.15) * k


# rejilla que se abre con la distancia
lado = [0.0]
while lado[-1] < 125:
    lado.append(lado[-1] + (1.0 if lado[-1] < 19 else 1.0 * 1.19 ** ((lado[-1] - 19) / 1.9 if lado[-1] < 60 else 21.6)))
lado = np.array([-v for v in lado[:0:-1]] + lado)
tx, tz = np.meshgrid(lado, lado)
fx, fz = tx.ravel(), tz.ravel()
cerca = np.maximum(abs(fx), abs(fz)) < 40
fx, fz = fx + np.where(cerca, rn.uniform(-0.17, 0.17, fx.size), 0), fz + np.where(cerca, rn.uniform(-0.17, 0.17, fz.size), 0)
fy = terreno(fx, fz)
n = len(lado)
hueco = macizo.buffer(-0.45)
tapa = shapely.contains(hueco, shapely.points(fx, fz)).reshape(n, n)
tt = []
for j in range(n - 1):
    for i in range(n - 1):
        a, b, c, d = j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1
        if tapa[j, i] and tapa[j, i + 1] and tapa[j + 1, i] and tapa[j + 1, i + 1]:
            continue
        if math.hypot(tx[j, i], tz[j, i]) > 128:
            continue
        tt += [(a, c, d), (a, d, b)] if (i + j) % 2 else [(a, c, b), (b, c, d)]
orilla = shapely.distance(lechos, shapely.points(fx, fz))

# ---------- comprobación de alturas con el motor ----------
al = [alto(*p) for p in PTS]
(OUT / 'puntos.json').write_text(json.dumps(PTS))
subprocess.run(['node', str(HERE / 'altura_motor.mjs'), str(OUT / 'puntos.json'), str(OUT / 'alturas.json')], check=True)
motor = json.loads((OUT / 'alturas.json').read_text())
err = max(abs(a - b) for a, b in zip(al, motor))
if err > 1e-6:
    raise SystemExit(f'las alturas no son las del motor: {err}')

rej = shapely.points(*np.meshgrid(np.arange(-15, 15, 0.1), np.arange(-17, 17, 0.1)))
np.savez(OUT / 'planta.npz', pts=np.array(PTS), alt=np.array(motor), eje=eje, d_calle=d_calle, d_macizo=d_macizo, d_fuera=d_fuera,
         tx=fx, tz=fz, ty=fy, tt=np.array(tt), orilla=orilla, tgx=lado, tgy=terreno(gx.ravel(), gz.ravel()).reshape(gx.shape),
         en_calle=shapely.contains(calle.buffer(-0.15), rej), **{f't_{k}': np.array(v) for k, v in capas.items()})
(OUT / 'planta.json').write_text(json.dumps({'bordes': bordes, 'canal': list(canal.exterior.coords), 'bastiones': [list(b.bounds) for b in bastiones], 'terraza': list(terraza.bounds), 'arcos': [A, list(B)]}))
print('planta:', {k: len(v) for k, v in capas.items()}, 'terreno', len(tt), 'macizos', len(macizos), 'tramos', len(bordes), 'm de borde', round(sum(LineString([q[:2] for q in t['p']]).length for t in bordes)), 'error de altura', err)
