# Trazado del circuito de karting (modo carrera) a partir de la foto aérea del circuito Ángel Burgueño.
#
# La línea central se ha calcado a mano de la foto (1024x662 px, flechas amarillas = sentido de carrera) y aquí se
# suaviza (Catmull-Rom cerrada), se pasa a metros y se ensancha con shapely. Sale layout.json, del que beben:
# - build_karting.py (Blender): el modelo visual (asfalto, pianos, barreras, edificios...);
# - src/game/race/kartCircuit.js (física y bots): lo genera este mismo script (--js).
#
# Uso: python3 01-TOOLS/blender/karting/trace.py [--png overlay.png foto.jpg]   (necesita numpy y shapely)
# (con Pillow para --png). Todo el suelo plano (asfalto, goma, pintura, meta, campo) sale ya partido en
# polígonos que NO se solapan (shapely), para que no haya z-fighting: Blender solo los triangula.
import argparse
import json
import math
import os

import numpy as np
from shapely.affinity import rotate, translate
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))

SCALE = 0.072  # m por píxel de la foto (0,065 antes del ancho nuevo: los giros cerrados necesitan algo más de radio)
WIDTH = 3.2  # ancho de la pista (m)
ORIGIN = (520.0, 300.0)  # píxel que va al (0, 0) del juego
R_MIN = 2.0  # radio mínimo de la línea central (m): con WIDTH/2 = 1,6 el borde interior de las horquillas queda en ~0,4 m

# Línea central tal como salen las flechas de la foto, empezando en la línea de meta (recta principal).
# Píxeles de la foto: x a la derecha, y hacia abajo (= +z del juego). Se recorre AL REVÉS (REVERSED): el sentido de
# carrera es el contrario al de las flechas de la foto, y la meta (muestra 0) sigue siendo el mismo punto.
REVERSED = True
CENTER_PHOTO = [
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
    # recta de atrás, hacia la izquierda (subida unos px: más hueco con la S de vuelta a la recta, ahora más ancha)
    (602, 340), (565, 348), (525, 349), (485, 346), (445, 338), (400, 325), (350, 311), (300, 296),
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
CENTER_PX = ([CENTER_PHOTO[0]] + CENTER_PHOTO[:0:-1]) if REVERSED else CENTER_PHOTO

# Calle de boxes (solo decorado: la entrada está cerrada y la salida sin conexión con la pista en la física)
PIT_PX = [(372, 482), (420, 490), (480, 499), (560, 512), (650, 526), (740, 538), (820, 544), (872, 536), (905, 518)]

# Casa del parque interior (la coloca main() en el rincón de la isla con más hueco) y edificios de arriba,
# junto a la carretera (metros del juego: x a la derecha, z hacia abajo; el norte de la foto es -z)
HOUSE = {'size': (5.4, 3.8)}
EXTERNAL = {
    'main': {'center': [9.0, -45.0], 'size': [18.0, 9.0], 'angle': 0},  # edificio principal, tejado rojo
    'hall': {'center': [-17.0, -45.0], 'size': [22.0, 10.0], 'angle': 0},  # nave gris con marquesina hacia el parking
}
LOT = {'center': [8.0, -34.0], 'size': [26.0, 7.0]}  # aparcamiento
ROAD_Z = -62.0  # eje de la carretera / autovía (horizontal)
FENCE_OFF = 5.0  # valla perimetral a esta distancia del borde de la pista
LIGHT_OFF = 2.0  # torres de focos a esta distancia del borde de la pista
BOOST_LEN = 2.6  # largo del turbo (m, a lo largo de la línea central)
BOOST_WIDTH = 2.6  # ancho del turbo (m): ±1,3 m de la línea central (la pista mide 3,2 m)
BOOST_PIECES = 4  # piezas (cuadriláteros convexos) en las que se parte cada turbo para que siga las curvas
# 7 turbos: la foto traía 9 marcas y se quitaron las dos más juntas, (24.93, 0.98) y (34.05, 7.11). Uno por marca roja de la foto del usuario (metros del juego: x a la derecha, z hacia abajo). Cada turbo es el
# tramo de línea central más cercano a su marca, centrado en el punto de la línea central más próximo a ella: si la
# marca cae en una curva, el turbo va curvado. Las marcas se calcularon sobre la foto y algunas quedan a más de 1 m de
# la línea central (R1, R5): el turbo va en la pista, no fuera de ella, así que ahí la distancia no baja de eso.
BOOST_MARKS = (
    (-31.99, -1.25), (-22.39, 16.41), (-3.68, 3.61), (8.90, -5.65), (10.57, 12.76),
    (20.34, -18.43), (23.69, -9.26),
)
FINISH_W = 0.6  # ancho de la franja de meta a cuadros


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



def curvature(c, step=0.25):
    """Curvatura con signo (1/m) de una polilínea cerrada muestreada cada `step` m, suavizada."""
    t = np.roll(c, -1, axis=0) - np.roll(c, 1, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    ang = np.unwrap(np.arctan2(t[:, 1], t[:, 0]))
    k = np.gradient(ang) / step
    return np.convolve(np.r_[k[-4:], k, k[:4]], np.ones(9) / 9, 'valid')


def relax(c, r_min):
    """Abre las curvas más cerradas que r_min suavizando solo ahí (Laplaciano local)."""
    for _ in range(3000):
        k = curvature(c)
        mask = (np.abs(k) > 1 / r_min).astype(float)
        if not mask.any():
            break
        w = np.clip(np.convolve(np.r_[mask[-8:], mask, mask[:8]], np.ones(17) / 17, 'valid') * 3, 0, 1)
        avg = (np.roll(c, 1, axis=0) + np.roll(c, -1, axis=0)) / 2
        c = c + 0.4 * w[:, None] * (avg - c)
    return resample(np.vstack([c, c[:1]]), 0.25)


def rect(center, size, angle_deg):
    """Rectángulo size = (largo x, largo z) girado angle_deg (en el plano del juego) alrededor de su centro."""
    r = box(center[0] - size[0] / 2, center[1] - size[1] / 2, center[0] + size[0] / 2, center[1] + size[1] / 2)
    return rotate(r, angle_deg, origin=tuple(center))


def poly_rings(g, tol=0.0):
    if g.is_empty:
        return []
    polys = [g] if g.geom_type == 'Polygon' else [p for p in g.geoms if p.geom_type == 'Polygon']
    out = []
    for pp in polys:
        if tol:
            pp = pp.simplify(tol)
        if pp.is_empty or pp.area < 1e-4:
            continue
        out.append([[[round(x, 3), round(z, 3)] for x, z in list(r.coords)[:-1]] for r in [pp.exterior, *pp.interiors]])
    return out


def signed_area(c):
    a = 0
    for i in range(len(c)):
        x0, z0 = c[i]
        x1, z1 = c[(i + 1) % len(c)]
        a += x0 * z1 - x1 * z0
    return a / 2


def pick_boosts(center, track, marks, length, width, pieces):
    """Un turbo por marca: tramo de `length` m de la línea central centrado en el punto de la línea central más cercano a
    la marca, ancho `width`, partido en `pieces` cuadriláteros convexos (cada uno con su dirección = tangente local, que
    es el sentido de carrera). Todo tiene que caber en la pista: si no, el script para."""
    n = len(center)
    inner = track.buffer(-0.05)

    def pos(f):
        f = f % n
        i0 = int(math.floor(f))
        return center[i0] + (center[(i0 + 1) % n] - center[i0]) * (f - i0)

    def tan(f):
        t = pos(f + 0.4) - pos(f - 0.4)
        return t / np.linalg.norm(t)

    out = []
    for mk in marks:
        m = np.array(mk, float)
        # proyección de la marca sobre la línea central (índice fraccionario: muestras de 0,25 m)
        j = int(np.argmin(np.hypot(*(center - m).T)))
        best = None
        for f in np.arange(j - 1, j + 1.0001, 0.01):
            d = float(np.hypot(*(pos(f) - m)))
            if best is None or d < best[0]:
                best = (d, float(f))
        f0 = best[1]
        half = length / 2
        secs = []  # secciones transversales: (s, centro, normal, tangente)
        for k in range(pieces + 1):
            s = -half + length * k / pieces
            f = f0 + s / 0.25
            t = tan(f)
            secs.append((s, pos(f), np.array([-t[1], t[0]]), t))
        pcs = []
        for k in range(pieces):
            (sa, ca, na, _), (sb, cb, nb, _) = secs[k], secs[k + 1]
            h = width / 2
            quad = [ca + na * h, cb + nb * h, cb - nb * h, ca - na * h]  # inicio+, fin+, fin-, inicio-
            poly = Polygon(quad)
            assert poly.is_valid and inner.contains(poly), f'turbo de la marca {mk}: la pieza {k} no cabe en la pista'
            cr = []
            for q in range(4):
                e1 = np.array(quad[(q + 1) % 4]) - np.array(quad[q])
                e2 = np.array(quad[(q + 2) % 4]) - np.array(quad[(q + 1) % 4])
                cr.append(e1[0] * e2[1] - e1[1] * e2[0])
            assert all(c > 0 for c in cr) or all(c < 0 for c in cr), f'turbo de la marca {mk}: la pieza {k} no es convexa'
            td = tan(f0 + (sa + sb) / 2 / 0.25)
            pcs.append({'p': [[round(float(q[0]), 3), round(float(q[1]), 3)] for q in quad],
                        'dir': [round(float(td[0]), 3), round(float(td[1]), 3)], 's': [round(sa, 3), round(sb, 3)]})
        c = pos(f0)
        t = tan(f0)
        r = max(float(np.hypot(*(np.array(q) - c))) for pc in pcs for q in pc['p'])
        out.append({'i': int(round(f0)) % n, 'x': round(float(c[0]), 3), 'z': round(float(c[1]), 3), 'w': width, 'd': length,
                    'dir': [round(float(t[0]), 3), round(float(t[1]), 3)], 'r': round(r + 0.01, 3), 'pieces': pcs,
                    'mark': list(mk), 'dist': round(best[0], 3)})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--png', nargs=2, metavar=('OUT', 'PHOTO'))
    a = ap.parse_args()

    px = catmull_closed(CENTER_PX, 10)
    m = (px - np.array(ORIGIN)) * SCALE
    closed = np.vstack([m, m[:1]])
    center, length = resample(closed, 0.25)
    center, length = relax(center, R_MIN + 0.25)
    n = len(center)
    ring = LineString(np.vstack([center, center[:1]]))
    track_raw = ring.buffer(WIDTH / 2, quad_segs=6, join_style='round')
    # el ensanchado no puede pellizcar las horquillas ni juntar tramos: una sola isla, área = largo x ancho
    assert track_raw.geom_type == 'Polygon', track_raw.geom_type
    assert len(track_raw.interiors) == 1, f'{len(track_raw.interiors)} islas'
    assert abs(track_raw.area - length * WIDTH) / (length * WIDTH) < 0.02, (track_raw.area, length * WIDTH)
    k0 = curvature(center)
    r_min = 1 / float(np.abs(k0).max())
    assert r_min >= WIDTH / 2 + 0.3, f'radio mínimo {r_min:.2f} m: abre CENTER_PX'
    trk = track_raw.simplify(0.01)
    track = trk
    outline = ring_coords(track.exterior, 0.02)
    holes = [ring_coords(h, 0.02) for h in track.interiors]
    walls = []
    for h in holes:
        for i in range(len(h)):
            walls.append([h[i], h[(i + 1) % len(h)]])

    # tangente y normal por muestra
    tang = np.roll(center, -1, axis=0) - np.roll(center, 1, axis=0)
    tang /= np.linalg.norm(tang, axis=1)[:, None]
    normal = np.c_[-tang[:, 1], tang[:, 0]]
    curv = curvature(center)

    # parrilla: 4 filas x 2 columnas justo pasada la meta (la meta es la muestra 0). La pole (casilla 0) es la de
    # delante: la que menos vuelta tiene que dar para cruzar la meta, o sea la de mayor índice
    ROW0, ROW_STEP, COL_OFF, STAGGER = 2.0, 1.4, 0.8, 0.7
    cells = []
    for row in range(4):
        for col in (-1, 1):
            i = int((ROW0 + row * ROW_STEP - (STAGGER if col > 0 else 0.0)) / 0.25)
            p = center[i] + normal[i] * col * COL_OFF
            cells.append((row, col, [round(float(p[0]), 3), round(float(p[1]), 3)]))
    cells.sort(key=lambda c: (-c[0], c[1]))
    grid = [c[2] for c in cells]

    pit = catmull_open(PIT_PX, 8)
    pit_m, _ = resample((pit - np.array(ORIGIN)) * SCALE, 0.25)
    pit_line = LineString(pit_m)
    pit_poly = pit_line.buffer(1.0, quad_segs=4, cap_style='flat').difference(track.buffer(0.6))
    pit_white = pit_line.buffer(0.9, quad_segs=4, cap_style='flat').difference(pit_line.buffer(0.84, quad_segs=4, cap_style='flat'))
    pit_white = pit_white.intersection(pit_poly)
    pit_asphalt = pit_poly.difference(pit_white)

    # casa del parque en la isla: donde más hueco hay hasta la pista (la isla es una serpiente fina salvo en la horquilla
    # de la izquierda)
    island = Polygon(track.interiors[0])
    best = None
    x0, z0, x1, z1 = island.bounds
    for cx in np.arange(x0, x1, 0.5):
        for cz in np.arange(z0, z1, 0.5):
            if not island.contains(Point(cx, cz)):
                continue
            for ang in range(0, 180, 15):
                r = rect([cx, cz], HOUSE['size'], ang)
                if not island.contains(r):
                    continue
                gap = r.distance(track)
                if best is None or gap > best[0]:
                    best = (gap, [float(cx), float(cz)], ang)
    assert best, 'la casa no cabe en la isla'
    buildings = {'house': {'center': [round(best[1][0], 3), round(best[1][1], 3)], 'size': list(HOUSE['size']), 'angle': best[2]}}
    buildings.update(EXTERNAL)
    foot = {k: rect(v['center'], v['size'], v['angle']) for k, v in buildings.items()}

    # focos: torres a LIGHT_OFF m del borde de la pista (fuera, y algunas en la isla), repartidas, mirando a la pista
    keepout = unary_union([pit_poly.buffer(4.8), *[f.buffer(3.5) for f in foot.values()]])
    cand = []
    for i in range(0, n, 2):
        for sgn in (1, -1):
            p = center[i] + normal[i] * sgn * (WIDTH / 2 + LIGHT_OFF)
            pt = Point(p)
            d = track.distance(pt)
            if abs(d - LIGHT_OFF) > 0.25 or keepout.contains(pt) or keepout.distance(pt) < 0.3:
                continue
            cand.append((i, p, island.contains(pt)))
    lights = []
    print('candidatos focos:', sum(1 for c in cand if not c[2]), 'fuera', sum(1 for c in cand if c[2]), 'isla')

    def far_enough(p, gap):
        return all(math.hypot(p[0] - q['x'], p[1] - q['z']) >= gap for q in lights)

    def add_light(i, p):
        j = int(np.argmin(np.hypot(center[:, 0] - p[0], center[:, 1] - p[1])))
        aim = center[j] - p
        aim /= np.linalg.norm(aim)
        lights.append({'x': round(float(p[0]), 3), 'z': round(float(p[1]), 3), 'aim': [round(float(aim[0]), 3), round(float(aim[1]), 3)]})

    # exteriores: de la meta hacia delante, la siguiente torre en cuanto haya sitio a 26 m de las demás; en la isla, las
    # que quepan a 20 m y lejos de la casa
    for i, p, inside in cand:
        if not inside and far_enough(p, 19):
            add_light(i, p)
    hcen = np.array(buildings['house']['center'])
    for i, p, inside in cand:
        if inside and far_enough(p, 16) and np.hypot(*(p - hcen)) > 6:
            add_light(i, p)

    # turbos
    # el turbo ya no se hornea en el modelo (ni placa ni chevrones ni cortes en la línea de borde): lo dibuja el motor
    boosts = pick_boosts(center, track, BOOST_MARKS, BOOST_LEN, BOOST_WIDTH, BOOST_PIECES)

    # pintura plana (sin solapes con el asfalto: se resta de él)
    edge_line = track.buffer(-0.17).difference(track.buffer(-0.23))
    finish_white, finish_black = [], []
    cols_n, rows_n = 12, 3
    c0, n0, t0 = center[0], normal[0], tang[0]
    for ai in range(cols_n):
        for bi in range(rows_n):
            o0, o1 = -WIDTH / 2 + WIDTH * ai / cols_n, -WIDTH / 2 + WIDTH * (ai + 1) / cols_n
            s0, s1 = -FINISH_W / 2 + FINISH_W * bi / rows_n, -FINISH_W / 2 + FINISH_W * (bi + 1) / rows_n
            q = Polygon([c0 + n0 * o + t0 * s for o, s in ((o0, s0), (o1, s0), (o1, s1), (o0, s1))])
            (finish_black if (ai + bi) % 2 else finish_white).append(q)
    marks = []
    for gp in grid:
        j = int(np.argmin(np.hypot(center[:, 0] - gp[0], center[:, 1] - gp[1])))
        t, nv, g = tang[j], normal[j], np.array(gp)
        for (o0, o1, s0, s1) in [(-0.4, 0.4, -0.45, -0.39), (-0.4, -0.34, -0.45, 0.06), (0.34, 0.4, -0.45, 0.06)]:
            marks.append(Polygon([g + nv * o + t * s for o, s in ((o0, s0), (o1, s0), (o1, s1), (o0, s1))]))
    white = unary_union([edge_line, *finish_white, *marks])
    black = unary_union(finish_black)
    paint_all = unary_union([white, black])
    # goma en la trazada: banda más oscura que se va hacia el vértice de cada curva
    shift = np.clip(curv * 2.6, -0.6, 0.6)
    rpts = center + normal * shift[:, None]
    rubber = LineString(np.vstack([rpts, rpts[:1]])).buffer(0.5, quad_segs=3).intersection(track.buffer(-0.23)).difference(paint_all)
    asphalt = track.difference(paint_all).difference(rubber)
    # campo: todo el suelo menos pista y calle de boxes (carretera y aparcamiento van encima, a +3 cm)
    R = 170.0
    field = box(-R, -R, R, R).difference(track).difference(pit_poly)

    # anillos de borde densos (barreras y pianos) con su normal hacia dentro de la pista y si llevan piano (curva
    # cerrada cerca). Los pianos son siempre azul/blanco.
    def dense_ring(r, step=0.25):
        pts, _ = resample(np.array(r.coords), step)
        return pts

    rings = []
    for r_ in [track.exterior, *track.interiors]:
        pts = dense_ring(r_)
        t = np.roll(pts, -1, axis=0) - np.roll(pts, 1, axis=0)
        t /= np.linalg.norm(t, axis=1)[:, None]
        nrm = np.c_[-t[:, 1], t[:, 0]]
        probe = pts + nrm * 0.3
        inside = np.array([track.contains(Point(*q)) for q in probe])
        nrm[~inside] *= -1
        kerb = []
        for q in pts:
            d = np.hypot(center[:, 0] - q[0], center[:, 1] - q[1])
            kerb.append(1 if abs(curv[int(np.argmin(d))]) > 0.22 else 0)
        kerb = np.array(kerb)
        for _ in range(2):  # sin pianos sueltos de menos de 1 m
            kerb = np.maximum(kerb, np.maximum(np.roll(kerb, 1), np.roll(kerb, -1)))
        rings.append({'pts': [[round(x, 3), round(z, 3)] for x, z in pts], 'nrm': [[round(x, 3), round(z, 3)] for x, z in nrm], 'kerb': kerb.tolist()})

    fence = track.buffer(FENCE_OFF, quad_segs=4).simplify(0.05)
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
        'floor': {
            'field': poly_rings(field, 0.01), 'asphalt': poly_rings(asphalt, 0.01), 'rubber': poly_rings(rubber, 0.01),
            'white': poly_rings(white, 0.005), 'black': poly_rings(black),
            'pit': poly_rings(pit_asphalt, 0.01), 'pit_white': poly_rings(pit_white, 0.005),
        },
        'rings': rings,
        'boosts': boosts,
        'buildings': buildings,
        'lot': LOT,
        'road_z': ROAD_Z,
        'fence': [[round(x, 3), round(z, 3)] for x, z in list(fence.exterior.coords)[:-1]],
        'lights': lights,
        'area': round(track.area, 1),
    }
    with open(os.path.join(HERE, 'layout.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(data, f)
    # datos para el juego (física, bots y vueltas): la línea central cada 0,5 m
    game = {
        'length': data['length'], 'width': WIDTH, 'outline': outline, 'islands': holes,
        'center': data['center'][::2], 'grid': grid,
        'boosts': [{k: b[k] for k in ('x', 'z', 'w', 'd', 'dir', 'r')} | {'pieces': [{k: pc[k] for k in ('p', 'dir', 's')} for pc in b['pieces']]} for b in boosts],
    }
    js = ('// GENERADO por 01-TOOLS/blender/karting/trace.py desde la foto del circuito: no lo edites a mano.\n'
          '// Circuito de karting Ángel Burgueño (modo carrera). Metros del juego: x a la derecha, z hacia abajo de la foto.\n'
          f'export const KART_TRACK = {json.dumps(game, separators=(",", ":"))};\n')
    with open(os.path.join(ROOT, 'src', 'game', 'race', 'kartTrack.data.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(js)
    xs = np.array(outline)
    print(f'longitud {length:.1f} m, ancho {WIDTH} m, radio mínimo {r_min:.2f} m, contorno {len(outline)} puntos, '
          f'islas {[len(h) for h in holes]}, caja x {xs[:,0].min():.1f}..{xs[:,0].max():.1f} z {xs[:,1].min():.1f}..{xs[:,1].max():.1f}, '
          f'área {track.area:.0f} m2, giro {"horario" if signed_area(center.tolist()) > 0 else "antihorario"}')
    print('turbos:', [(b['i'], b['x'], b['z'], f"{b['dist']} m a su marca") for b in boosts])
    print('focos:', len(lights), 'casa:', buildings['house'])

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
