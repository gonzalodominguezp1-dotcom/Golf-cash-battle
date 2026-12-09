# Trazado del circuito de karting (modo carrera) a partir de la foto aérea del circuito Ángel Burgueño.
#
# La línea central se ha calcado a mano de la foto (1024x662 px, flechas amarillas = sentido de carrera) y aquí se
# suaviza (Catmull-Rom cerrada), se pasa a metros y se ensancha con shapely. Sale layout.json, del que beben:
# - build_karting.py (Blender): el modelo visual (asfalto, pianos, barreras, edificios...);
# - src/game/race/kartCircuit.js (física y bots): lo genera este mismo script (--js).
#
# Uso: python3 01-TOOLS/blender/karting/trace.py [--png overlay.png foto.jpg]   (necesita numpy y shapely)
import argparse
import json
import math
import os

import numpy as np
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))

SCALE = 0.065  # m por píxel de la foto
WIDTH = 2.1  # ancho de la pista (m)
ORIGIN = (520.0, 300.0)  # píxel que va al (0, 0) del juego

# Línea central en el sentido de carrera, empezando en la línea de meta (recta principal, hacia la derecha).
# Píxeles de la foto: x a la derecha, y hacia abajo (= +z del juego).
CENTER_PX = [
    (560, 437), (620, 449), (700, 463), (780, 477), (840, 484), (875, 481),
    # curva a la derecha y subida por el lateral derecho
    (900, 464), (928, 425), (958, 378), (982, 333), (990, 295),
    # vuelta del lazo de la derecha
    (984, 262), (962, 238), (928, 229), (897, 236), (876, 252), (862, 278), (854, 312), (845, 343), (826, 365),
    # horquilla de abajo
    (800, 371), (776, 360), (761, 336), (756, 302), (762, 266), (778, 233), (800, 203),
    # subida en diagonal hacia arriba a la derecha
    (828, 176), (862, 157), (898, 140), (926, 116), (938, 84),
    # curva de arriba a la derecha
    (928, 50), (898, 29), (860, 21), (826, 28), (802, 48),
    # bajada a la izquierda
    (786, 76), (768, 102), (744, 116), (712, 121), (682, 115), (655, 104), (632, 102),
    # horquilla de arriba a la izquierda
    (616, 116), (613, 142), (624, 172), (642, 205), (656, 240), (661, 272), (652, 300), (632, 322),
    # recta de atrás, hacia la izquierda
    (602, 340), (565, 352), (525, 357), (485, 356), (445, 348), (400, 334), (350, 318), (300, 298),
    (248, 276), (200, 256), (158, 243), (118, 241), (84, 251),
    # horquilla de la izquierda
    (58, 272), (42, 303), (37, 340), (43, 378), (58, 411), (82, 440),
    # bajada en diagonal
    (112, 466), (145, 490), (180, 514), (214, 538), (246, 560), (270, 574),
    # horquilla de abajo
    (291, 574), (304, 556), (304, 530), (292, 505), (272, 479), (252, 454), (234, 428), (222, 404), (222, 384),
    # S de vuelta a la recta
    (234, 371), (258, 367), (292, 375), (332, 388), (382, 402), (432, 414), (480, 424), (522, 431),
]

# Calle de boxes (solo decorado: la entrada está cerrada y la salida sin conexión con la pista en la física)
PIT_PX = [(372, 470), (420, 478), (480, 487), (560, 500), (650, 514), (740, 526), (820, 532), (872, 522), (902, 500)]

# Edificios (píxeles): casa del parque interior (tejado rojo a cuatro aguas), boxes y torre de control (abajo)
BUILDINGS_PX = {
    'house': {'center': (362, 240), 'size': (110, 80), 'angle': -28},
    'pits': {'center': (655, 648), 'size': (190, 95), 'angle': -9},
    'garages': {'center': (500, 520), 'size': (130, 34), 'angle': -9},
}
LIGHTS_PX = [(205, 178), (100, 320), (578, 287), (722, 207), (740, 193), (850, 86), (922, 318), (500, 420), (300, 450)]


def to_m(p):
    return [round((p[0] - ORIGIN[0]) * SCALE, 3), round((p[1] - ORIGIN[1]) * SCALE, 3)]


def catmull_closed(pts, per=8):
    P = np.array(pts, float)
    n = len(P)
    out = []
    for i in range(n):
        p0, p1, p2, p3 = P[(i - 1) % n], P[i], P[(i + 1) % n], P[(i + 2) % n]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return np.array(out)


def catmull_open(pts, per=8):
    P = np.array(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(P[-2])
    return np.array(out)


def resample(line, step):
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    s = np.arange(0, d[-1], step)
    return np.c_[np.interp(s, d, line[:, 0]), np.interp(s, d, line[:, 1])], d[-1]


def ring_coords(ring, tol):
    r = ring.simplify(tol)
    c = [[round(x, 3), round(z, 3)] for x, z in list(r.coords)[:-1]]
    return c


def signed_area(c):
    a = 0
    for i in range(len(c)):
        x0, z0 = c[i]
        x1, z1 = c[(i + 1) % len(c)]
        a += x0 * z1 - x1 * z0
    return a / 2


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--png', nargs=2, metavar=('OUT', 'PHOTO'))
    a = ap.parse_args()

    px = catmull_closed(CENTER_PX, 10)
    m = (px - np.array(ORIGIN)) * SCALE
    closed = np.vstack([m, m[:1]])
    center, length = resample(closed, 0.25)
    ring = LineString(np.vstack([center, center[:1]]))
    track = ring.buffer(WIDTH / 2, quad_segs=6, join_style='round')
    assert track.geom_type == 'Polygon', track.geom_type
    outline = ring_coords(track.exterior, 0.02)
    holes = [ring_coords(h, 0.02) for h in track.interiors]
    # paredes interiores: cada isla cerrada
    walls = []
    for h in holes:
        for i in range(len(h)):
            walls.append([h[i], h[(i + 1) % len(h)]])

    # tangente y normal por muestra (para pianos, puertas y parrilla)
    tang = np.roll(center, -1, axis=0) - np.roll(center, 1, axis=0)
    tang /= np.linalg.norm(tang, axis=1)[:, None]
    normal = np.c_[-tang[:, 1], tang[:, 0]]
    # curvatura con signo (1/m) suavizada
    ang = np.unwrap(np.arctan2(tang[:, 1], tang[:, 0]))
    curv = np.gradient(ang) / 0.25
    k = np.ones(9) / 9
    curv = np.convolve(np.r_[curv[-4:], curv, curv[:4]], k, 'valid')

    # parrilla: 4 filas x 2 columnas justo pasada la meta (la meta es la muestra 0)
    grid = []
    for row in range(4):
        i = int((1.2 + row * 0.9) / 0.25)
        for col in (-1, 1):
            off = col * 0.45 + (0.0 if col < 0 else 0)
            back = 0.0 if col < 0 else -0.45
            j = i + int(back / 0.25)
            p = center[j] + normal[j] * off
            grid.append([round(p[0], 3), round(p[1], 3)])

    pit = catmull_open(PIT_PX, 8)
    pit_m, _ = resample((pit - np.array(ORIGIN)) * SCALE, 0.25)
    pit_poly = LineString(pit_m).buffer(1.0, quad_segs=4, cap_style='flat').difference(track.buffer(0.6))

    # para Blender: anillos de borde densos (barreras y pianos) con su normal hacia dentro de la pista y si llevan
    # piano (curva cerrada cerca) y de qué color; la línea blanca del borde como polígono con agujeros
    def dense_ring(ring, step=0.25):
        c = np.array(ring.coords)
        pts, _ = resample(c, step)
        return pts

    def poly_rings(g):
        polys = [g] if g.geom_type == 'Polygon' else list(g.geoms)
        return [[[[round(x, 3), round(z, 3)] for x, z in list(r.coords)[:-1]] for r in [pp.exterior, *pp.interiors]] for pp in polys]

    edge_line = track.buffer(-0.17).difference(track.buffer(-0.23))
    rings = []
    for ring in [track.exterior, *track.interiors]:
        pts = dense_ring(ring)
        t = np.roll(pts, -1, axis=0) - np.roll(pts, 1, axis=0)
        t /= np.linalg.norm(t, axis=1)[:, None]
        nrm = np.c_[-t[:, 1], t[:, 0]]
        # hacia dentro de la pista: el punto desplazado 0,3 m tiene que caer en la pista
        from shapely.geometry import Point
        probe = pts + nrm * 0.3
        inside = np.array([track.contains(Point(*q)) for q in probe])
        nrm[~inside] *= -1
        kerb, col = [], []
        for q in pts:
            d = np.hypot(center[:, 0] - q[0], center[:, 1] - q[1])
            i = int(np.argmin(d))
            k = abs(curv[i])
            kerb.append(1 if k > 0.22 else 0)
            x, z = q
            blue = (x < -9 and z > 3) or (x > 14 and z > 0 and z < 7) or (-1 < x < 8 and z < 4 and z > -1)
            col.append(1 if blue else 0)
        # sin pianos sueltos de menos de 1 m
        kerb = np.array(kerb)
        for _ in range(2):
            kerb = np.maximum(kerb, np.maximum(np.roll(kerb, 1), np.roll(kerb, -1)))
        rings.append({
            'pts': [[round(x, 3), round(z, 3)] for x, z in pts],
            'nrm': [[round(x, 3), round(z, 3)] for x, z in nrm],
            'kerb': kerb.tolist(), 'blue': col,
        })

    data = {
        'name': 'Circuito Ángel Burgueño',
        'scale': SCALE,
        'width': WIDTH,
        'length': round(float(length), 2),
        'outline': outline,
        'holes': holes,
        'walls': walls,
        'center': [[round(x, 3), round(z, 3)] for x, z in center],
        'normal': [[round(x, 4), round(z, 4)] for x, z in normal],
        'curv': [round(float(c), 4) for c in curv],
        'grid': grid,
        'pit': [[round(x, 3), round(z, 3)] for x, z in pit_m],
        'pit_poly': poly_rings(pit_poly),
        'track_poly': poly_rings(track.simplify(0.01)),
        'edge_line': poly_rings(edge_line.simplify(0.01)),
        'rings': rings,
        'buildings': {k: {**v, 'center': to_m(v['center']), 'size': [v['size'][0] * SCALE, v['size'][1] * SCALE]} for k, v in BUILDINGS_PX.items()},
        'lights': [to_m(p) for p in LIGHTS_PX],
        'area': round(track.area, 1),
    }
    with open(os.path.join(HERE, 'layout.json'), 'w') as f:
        json.dump(data, f)
    # datos para el juego (física, bots y vueltas): la línea central cada 0,5 m
    game = {
        'length': data['length'], 'width': WIDTH, 'outline': outline, 'islands': holes,
        'center': data['center'][::2], 'grid': grid,
    }
    js = ('// GENERADO por 01-TOOLS/blender/karting/trace.py desde la foto del circuito: no lo edites a mano.\n'
          '// Circuito de karting Ángel Burgueño (modo carrera). Metros del juego: x a la derecha, z hacia abajo de la foto.\n'
          f'export const KART_TRACK = {json.dumps(game, separators=(",", ":"))};\n')
    with open(os.path.join(ROOT, 'src', 'game', 'race', 'kartTrack.data.js'), 'w') as f:
        f.write(js)
    xs = np.array(outline)
    print(f'longitud {length:.1f} m, contorno {len(outline)} puntos, islas {[len(h) for h in holes]}, '
          f'caja x {xs[:,0].min():.1f}..{xs[:,0].max():.1f} z {xs[:,1].min():.1f}..{xs[:,1].max():.1f}, '
          f'área {track.area:.0f} m2, giro {"horario" if signed_area(center.tolist()) > 0 else "antihorario"}')

    if a.png:
        from PIL import Image, ImageDraw
        im = Image.open(a.png[1]).convert('RGB')
        d = ImageDraw.Draw(im)
        tp = lambda p: (p[0] / SCALE + ORIGIN[0], p[1] / SCALE + ORIGIN[1])
        for poly, col in [(outline, (0, 255, 255))] + [(h, (255, 0, 255)) for h in holes]:
            d.line([tp(p) for p in poly + poly[:1]], fill=col, width=2)
        d.line([tp(p) for p in center.tolist()], fill=(255, 255, 0), width=1)
        d.line([tp(p) for p in pit_m.tolist()], fill=(0, 255, 0), width=2)
        for g in grid:
            x, y = tp(g)
            d.ellipse([x - 3, y - 3, x + 3, y + 3], fill=(255, 0, 0))
        im.save(a.png[0])


if __name__ == '__main__':
    main()
