# Trazado del «Circuito de Montmeló» (modo carrera) desde el plano numerado de 16 curvas (imagen 1 del encargo; es de terceros y no va en el repo).
#
# CENTER_PLAN es el eje de la pista sacado de los propios píxeles del plano (centro del trazo negro), no un calco a mano.
# Aquí se pasa a metros, se exagera la chicane final (exagera), se abren las curvas más cerradas que R_MIN y se ensancha.
# La única deformación a propósito es la chicane: a escala saltaría 4 m, poco más que el ancho de la pista.
#
# Salen layout.json (lo lee build_montmelo.py) y src/game/race/montmeloTrack.data.js (física, bots y vueltas).
# Uso: python 01-TOOLS/blender/montmelo/trace.py [--png overlay.png plano.png]   (numpy, shapely; Pillow para --png)
import argparse
import json
import math
import os
import sys

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(HERE, '..', 'karting'))
from trace import (catmull_closed, catmull_open, curvature, pick_boosts, poly_rings, relax, resample, ring_coords,  # noqa: E402
                   signed_area)

SCALE = 0.1777  # m por píxel del plano (800 px de ancho): vuelta de unos 400 m
WIDTH = 3.2  # como los otros dos circuitos: mismo tacto
ORIGIN = (400.0, 222.0)  # píxel que va al (0, 0) del juego
R_MIN = 2.0
START = (608.0, 318.0)  # línea de meta (cuadros del plano)
BOOST_LEN, BOOST_PIECES = 2.6, 4
FINISH_W = 0.6
FENCE_OFF = 5.0
CHICANE_PX = 23.0  # lo que se aparta hacia fuera el tramo 15-16

# Eje de la pista en píxeles del plano, desde la meta y en sentido de carrera (1 ... 16).
CENTER_PLAN = [
    (608.0, 318.0), (600.0, 318.0), (592.0, 318.0), (584.0, 318.0), (576.0, 318.0), (568.0, 318.0), (560.0, 318.0), (552.0, 318.0),
    (544.0, 318.0), (536.0, 318.0), (528.0, 318.0), (520.0, 318.0), (512.0, 318.0), (504.0, 318.0), (496.0, 318.0), (488.0, 318.0),
    (480.0, 318.0), (472.0, 318.0), (464.0, 318.0), (456.0, 318.0), (448.0, 318.0), (440.0, 318.0), (432.0, 318.0), (424.1, 318.0),
    (416.1, 318.0), (408.1, 318.0), (400.1, 318.0), (392.1, 318.0), (384.1, 318.0), (376.1, 318.0), (368.1, 318.0), (360.1, 318.0),
    (352.1, 318.0), (344.1, 318.0), (336.1, 318.0), (328.1, 318.0), (320.1, 318.0), (312.1, 318.0), (304.1, 318.0), (296.1, 318.0),
    (288.1, 318.0), (280.1, 318.0), (272.1, 318.0), (264.1, 318.0), (256.1, 318.0), (248.1, 318.0), (240.1, 318.0), (232.1, 318.0),
    (224.1, 318.0), (216.1, 318.0), (208.1, 318.0), (200.1, 317.9), (192.1, 317.8), (184.1, 317.5), (176.1, 317.2), (168.2, 316.4),
    (161.1, 312.7), (156.4, 306.3), (154.3, 298.7), (154.0, 290.7), (153.8, 282.7), (152.5, 274.8), (148.0, 268.3), (141.5, 263.6),
    (134.6, 259.6), (127.3, 256.5), (119.8, 253.7), (112.2, 251.0), (104.8, 248.2), (97.3, 245.3), (90.1, 241.9), (83.5, 237.4),
    (77.8, 231.8), (73.1, 225.3), (69.3, 218.3), (66.6, 210.8), (65.9, 202.8), (66.1, 194.8), (67.2, 186.9), (69.7, 179.3),
    (73.8, 172.5), (78.4, 165.9), (83.8, 160.1), (89.6, 154.5), (96.1, 149.9), (103.0, 145.9), (110.3, 142.5), (117.7, 139.6),
    (125.3, 137.2), (133.1, 135.1), (140.9, 133.4), (148.8, 132.3), (156.8, 132.0), (164.8, 131.8), (172.8, 131.7), (180.8, 131.5),
    (188.8, 131.3), (196.8, 131.2), (204.8, 131.2), (212.8, 131.1), (220.8, 131.1), (228.8, 131.1), (236.8, 131.1), (244.7, 131.1),
    (252.7, 131.2), (260.7, 131.2), (268.7, 131.5), (276.7, 132.3), (284.2, 135.0), (290.2, 140.1), (294.7, 146.7), (296.8, 154.4),
    (296.7, 162.4), (294.9, 170.2), (291.3, 177.3), (286.1, 183.3), (279.9, 188.4), (273.0, 192.3), (265.7, 195.7), (258.0, 197.8),
    (250.0, 198.3), (242.0, 198.7), (234.0, 198.9), (226.0, 199.0), (218.0, 199.0), (210.0, 199.0), (202.1, 199.0), (194.1, 199.0),
    (186.1, 199.0), (178.1, 199.0), (170.1, 199.1), (162.1, 199.1), (154.2, 200.2), (147.3, 204.1), (143.4, 210.9), (143.4, 218.9),
    (147.2, 225.8), (153.3, 231.0), (159.8, 235.6), (166.6, 239.9), (173.4, 244.0), (180.3, 248.2), (187.1, 252.4), (193.8, 256.7),
    (200.6, 260.9), (207.5, 264.9), (214.6, 268.6), (221.9, 271.9), (229.4, 274.6), (237.2, 276.5), (245.0, 278.2), (252.9, 279.1),
    (260.9, 279.8), (268.9, 279.9), (276.9, 280.0), (284.9, 280.0), (292.9, 280.0), (300.9, 279.9), (308.8, 279.2), (316.1, 275.9),
    (322.0, 270.6), (325.0, 263.3), (325.4, 255.3), (325.9, 247.3), (326.8, 239.3), (329.5, 231.8), (333.8, 225.1), (338.5, 218.7),
    (343.2, 212.2), (347.9, 205.7), (352.7, 199.3), (357.4, 192.9), (362.2, 186.5), (367.0, 180.1), (371.9, 173.8), (376.9, 167.5),
    (381.8, 161.1), (387.0, 155.1), (392.6, 149.4), (399.3, 145.1), (406.9, 142.8), (414.9, 142.2), (422.9, 142.2), (430.8, 143.3),
    (438.3, 145.9), (445.6, 149.4), (452.6, 153.1), (459.7, 156.9), (466.7, 160.8), (473.7, 164.7), (480.7, 168.5), (487.6, 172.4),
    (494.6, 176.4), (501.6, 180.3), (508.5, 184.3), (515.5, 188.2), (522.4, 192.1), (529.4, 196.0), (536.4, 200.0), (543.4, 203.9),
    (550.4, 207.8), (557.3, 211.7), (564.3, 215.6), (571.3, 219.5), (578.3, 223.4), (585.2, 227.3), (592.2, 231.3), (599.1, 235.2),
    (606.1, 239.2), (613.1, 243.1), (620.0, 247.0), (627.0, 250.9), (634.0, 254.8), (641.0, 258.7), (648.1, 262.3), (655.9, 264.1),
    (663.5, 262.0), (668.9, 256.3), (670.8, 248.5), (670.9, 240.5), (669.6, 232.7), (666.8, 225.2), (662.7, 218.3), (657.3, 212.5),
    (650.9, 207.7), (643.9, 203.7), (636.6, 200.7), (629.0, 198.2), (621.4, 195.5), (614.6, 191.4), (608.7, 186.0), (605.3, 178.9),
    (605.0, 170.9), (605.9, 163.0), (609.5, 155.9), (615.1, 150.2), (622.1, 146.4), (629.9, 145.0), (637.9, 145.2), (645.7, 147.0),
    (653.4, 149.2), (661.0, 151.5), (668.7, 153.8), (676.3, 156.2), (684.0, 158.6), (691.6, 160.9), (699.2, 163.4), (706.8, 165.8),
    (713.5, 170.1), (716.1, 177.5), (715.9, 185.5), (715.4, 193.5), (714.8, 201.5), (714.0, 209.4), (713.2, 217.4), (713.0, 225.4),
    (716.0, 232.4), (723.6, 234.8), (730.9, 237.9), (734.0, 245.0), (734.0, 252.9), (733.9, 260.9), (733.7, 268.9), (733.3, 276.9),
    (732.8, 284.9), (730.6, 292.6), (726.6, 299.5), (721.1, 305.3), (714.6, 309.9), (707.4, 313.4), (699.9, 315.9), (692.0, 317.1),
    (684.0, 317.5), (676.0, 317.8), (668.0, 317.9), (660.0, 318.0), (652.0, 318.0), (644.0, 318.0), (636.0, 318.0), (628.0, 318.0),
    (620.0, 318.0), (612.0, 318.0),
]

# Turbos: (píxel del plano, desvío lateral en m, ancho en m). Desvío > 0 = hacia la normal (-ty, tx), que mirando hacia
# delante es la derecha. Los de ancho 2,6 cubren la pista; los estrechos piden elegir carril (recta) o arriesgar (8-9).
BOOST_MARKS = [
    ((500, 318), 0.7, 1.5), ((370, 318), -0.7, 1.5), ((222, 318), 0.7, 1.5), ((215, 131), 0.0, 2.6), ((210, 199), 0.0, 2.6),
    ((190, 253), 0.0, 2.6), ((365, 187), 0.7, 1.5), ((480, 170), 0.0, 2.6), ((592, 232), 0.0, 2.6),
    ((672, 156), 0.0, 2.6), ((690, 318), 0.0, 2.6),
]

# Los 16 números del plano, sobre el eje: los usan los rótulos de curva, las tribunas y los tests.
TURNS = [
    (160, 311), (152, 272), (66, 195), (298, 158), (142, 215), (240, 278), (322, 274), (328, 235),
    (413, 142), (656, 266), (648, 207), (604, 172), (714, 169), (713, 230), (734, 240), (728, 300),
]

# Calle de boxes (solo decorado): por dentro de la recta, de la 15 a la salida.
PIT_PLAN = [(752, 262), (745, 281), (729, 295), (705, 300), (660, 301), (420, 301), (380, 303), (346, 311)]


def m_(p):
    return ((np.array(p, float) - np.array(ORIGIN)) * SCALE)


def spread(c, gap, arc=9.0):
    """Separa lo justo los tramos vecinos que en el plano casi se rozan (curvas 7-8): entre ejes, al menos `gap` m."""
    n, base = len(c), c.copy()
    for _ in range(400):
        d = c[:, None, :] - c[None, :, :]
        r = np.hypot(d[..., 0], d[..., 1])
        sep = np.abs(np.arange(n)[:, None] - np.arange(n)[None, :])
        r[np.minimum(sep, n - sep) * 0.25 < arc] = 1e9
        j = r.argmin(axis=1)
        m = r[np.arange(n), j]
        bad = m < gap
        if not bad.any():
            break
        push = np.where(bad[:, None], d[np.arange(n), j] / m[:, None] * (gap - m)[:, None] * 0.3, 0.0)
        k = np.ones(25) / 25  # el empujón se reparte por el tramo: sin quiebros
        push = np.array([np.convolve(np.r_[push[-12:, q], push[:, q], push[:12, q]], k, 'valid') for q in (0, 1)]).T
        c = c + push
    print(f'separación de tramos vecinos: como mucho {np.hypot(*(c - base).T).max():.2f} m')
    return c


def exagera(p):
    """Chicane final: aparta hacia fuera (x del plano) lo que va de la 14 a la recta de meta; el resto no se mueve."""
    q = np.array(p, float)
    k14 = int(np.argmin(np.hypot(q[:, 0] - 713, q[:, 1] - 228)))
    for i in range(k14, len(q)):
        x, y = q[i]
        q[i, 0] += CHICANE_PX * float(np.clip((x - 714) / 21 if y < 280 else (x - 690) / 45, 0, 1))
    return q


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--png', nargs=2, metavar=('OUT', 'PLANO'))
    a = ap.parse_args()
    pts = catmull_closed(m_(exagera(CENTER_PLAN)), 8)
    center, _ = resample(np.vstack([pts, pts[:1]]), 0.25)
    for _ in range(4):  # relax remuestrea al acabar y eso vuelve a cerrar algo la curva: se repite hasta que aguanta
        center, length = relax(center, R_MIN + 0.3)
        center = spread(center, WIDTH + 0.9)
    center, length = relax(center, R_MIN + 0.3)
    center = np.roll(center, -int(np.argmin(np.hypot(*(center - m_(START)).T))), axis=0)
    center, length = resample(np.vstack([center, center[:1]]), 0.25)
    if length - (len(center) - 1) * 0.25 < 0.1:  # sin última muestra pegada a la primera
        center = center[:-1]
    n = len(center)
    ring = LineString(np.vstack([center, center[:1]]))
    track = ring.buffer(WIDTH / 2, quad_segs=6, join_style='round')
    assert track.geom_type == 'Polygon' and len(track.interiors) == 1, [(np.round(np.array(i.centroid.coords[0]) / SCALE + ORIGIN), round(i.area, 2)) for i in track.interiors]
    assert abs(track.area - length * WIDTH) / (length * WIDTH) < 0.02, (track.area, length * WIDTH)
    curv = curvature(center)
    r_min = 1 / float(np.abs(curv).max())
    assert r_min >= WIDTH / 2 + 0.3, f'radio mínimo {r_min:.2f}'
    track = track.simplify(0.01)
    outline = ring_coords(track.exterior, 0.02)
    holes = [ring_coords(h, 0.02) for h in track.interiors]
    # muro entre dos tramos vecinos: que quede sitio de verdad para las dos barreras
    island = Polygon(track.interiors[0])

    tang = np.roll(center, -1, axis=0) - np.roll(center, 1, axis=0)
    tang /= np.linalg.norm(tang, axis=1)[:, None]
    normal = np.c_[-tang[:, 1], tang[:, 0]]

    # parrilla: 4 filas x 2 columnas justo pasada la meta; la casilla 0 (pole) es la de delante
    cells = []
    for row in range(4):
        for col in (-1, 1):
            i = int((2.0 + row * 1.4 - (0.7 if col > 0 else 0.0)) / 0.25)
            p = center[i] + normal[i] * col * 0.8
            cells.append((row, col, [round(float(p[0]), 3), round(float(p[1]), 3)]))
    cells.sort(key=lambda c: (-c[0], c[1]))
    grid = [c[2] for c in cells]

    boosts = []
    for px, off, w in BOOST_MARKS:  # un carril desviado es la misma línea central corrida de lado (van en recta)
        b = pick_boosts(center + normal * off, track, [(m_(px)).round(3).tolist()], BOOST_LEN, w, BOOST_PIECES)[0]
        b['off'] = off
        boosts.append(b)
    shapes = [unary_union([Polygon(pc['p']) for pc in b['pieces']]).buffer(0) for b in boosts]
    for i in range(len(shapes)):
        for j in range(i):
            if shapes[i].distance(shapes[j]) <= 0.4:
                raise SystemExit(f'turbos {j + 1} y {i + 1} pegados: {[(round(float(boosts[q]["x"]) / SCALE + ORIGIN[0]), round(float(boosts[q]["z"]) / SCALE + ORIGIN[1]), boosts[q]["dist"]) for q in (j, i)]}')
    order = [b['i'] for b in boosts]
    assert order == sorted(order), f'los turbos no siguen el orden de la vuelta: {order}'

    pit = m_(PIT_PLAN)
    pit_m, _ = resample(catmull_open(pit, 8), 0.25)
    pit_poly = LineString(pit_m).buffer(0.9, quad_segs=4, cap_style='flat').difference(track.buffer(0.35))

    # pintura y goma, partidas sin solapes (todo a z = 0: sin z-fighting)
    edge = track.buffer(-0.17).difference(track.buffer(-0.23))
    fw, fb = [], []
    c0, n0, t0 = center[0], normal[0], tang[0]
    for ai in range(12):
        for bi in range(3):
            o0, o1 = -WIDTH / 2 + WIDTH * ai / 12, -WIDTH / 2 + WIDTH * (ai + 1) / 12
            s0, s1 = -FINISH_W / 2 + FINISH_W * bi / 3, -FINISH_W / 2 + FINISH_W * (bi + 1) / 3
            (fb if (ai + bi) % 2 else fw).append(Polygon([c0 + n0 * o + t0 * s for o, s in ((o0, s0), (o1, s0), (o1, s1), (o0, s1))]))
    marks = []
    for gp in grid:
        j = int(np.argmin(np.hypot(center[:, 0] - gp[0], center[:, 1] - gp[1])))
        t, nv, g = tang[j], normal[j], np.array(gp)
        for (o0, o1, s0, s1) in [(-0.4, 0.4, 0.39, 0.45), (-0.4, -0.34, -0.06, 0.45), (0.34, 0.4, -0.06, 0.45)]:
            marks.append(Polygon([g + nv * o + t * s for o, s in ((o0, s0), (o1, s0), (o1, s1), (o0, s1))]))
    white, black = unary_union([edge, *fw, *marks]), unary_union(fb)
    paint = unary_union([white, black])
    rp = center + normal * np.clip(curv * 2.6, -0.6, 0.6)[:, None]
    rubber = LineString(np.vstack([rp, rp[:1]])).buffer(0.5, quad_segs=3).intersection(track.buffer(-0.23)).difference(paint)
    asphalt = track.difference(paint).difference(rubber)
    field = box(-170, -170, 170, 170).difference(track).difference(pit_poly)

    rings = []
    for r_ in [track.exterior, *track.interiors]:
        pts, _ = resample(np.array(r_.coords), 0.25)
        t = np.roll(pts, -1, axis=0) - np.roll(pts, 1, axis=0)
        t /= np.linalg.norm(t, axis=1)[:, None]
        nrm = np.c_[-t[:, 1], t[:, 0]]
        nrm[~np.array([track.contains(Point(*q)) for q in pts + nrm * 0.3])] *= -1
        kerb = np.array([1 if abs(curv[int(np.argmin(np.hypot(center[:, 0] - q[0], center[:, 1] - q[1])))]) > 0.14 else 0 for q in pts])
        for _ in range(2):
            kerb = np.maximum(kerb, np.maximum(np.roll(kerb, 1), np.roll(kerb, -1)))
        rings.append({'pts': pts.round(3).tolist(), 'nrm': nrm.round(3).tolist(), 'kerb': kerb.tolist()})

    fence = Polygon(track.buffer(FENCE_OFF, quad_segs=4).exterior).simplify(0.05)
    data = {
        'name': 'Circuito de Montmeló', 'scale': SCALE, 'width': WIDTH, 'length': round(float(length), 2),
        'outline': outline, 'holes': holes, 'center': center.round(3).tolist(), 'normal': normal.round(4).tolist(),
        'curv': curv.round(4).tolist(), 'grid': grid, 'pit': pit_m.round(3).tolist(),
        'floor': {
            'field': poly_rings(field, 0.01), 'asphalt': poly_rings(asphalt, 0.01), 'rubber': poly_rings(rubber, 0.01),
            'white': poly_rings(white, 0.005), 'black': poly_rings(black), 'pit': poly_rings(pit_poly, 0.01), 'pit_white': [],
        },
        'rings': rings, 'boosts': boosts, 'fence': [[round(x, 3), round(z, 3)] for x, z in list(fence.exterior.coords)[:-1]],
        'turns': [center[int(np.argmin(np.hypot(*(center - m_(exagera([(713, 228), p])[1])).T)))].round(2).tolist() for p in TURNS],
        'plan': m_(CENTER_PLAN).round(3).tolist(),
    }
    with open(os.path.join(HERE, 'layout.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(data, f)
    game = {
        'length': data['length'], 'width': WIDTH, 'outline': outline, 'islands': holes, 'center': data['center'][::2], 'grid': grid,
        'boosts': [{k: b[k] for k in ('x', 'z', 'w', 'd', 'dir', 'r')} | {'pieces': [{k: pc[k] for k in ('p', 'dir', 's')} for pc in b['pieces']]} for b in boosts],
    }
    with open(os.path.join(ROOT, 'src', 'game', 'race', 'montmeloTrack.data.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('// GENERADO por 01-TOOLS/blender/montmelo/trace.py desde el plano numerado: no lo edites a mano.\n'
                '// Circuito de Montmeló (modo carrera). Metros del juego: x a la derecha, z hacia abajo del plano.\n'
                f'export const MONTMELO_TRACK = {json.dumps(game, separators=(",", ":"))};\n')
    o = np.array(outline)
    print(f'{length:.1f} m, radio mínimo {r_min:.2f}, contorno {len(outline)}, isla {len(holes[0])} ({island.area:.0f} m2), '
          f'caja x {o[:, 0].min():.1f}..{o[:, 0].max():.1f} z {o[:, 1].min():.1f}..{o[:, 1].max():.1f}, '
          f'giro {"horario" if signed_area(center.tolist()) > 0 else "antihorario"}')
    print('turbos:', [(k + 1, b['i'], b['off']) for k, b in enumerate(boosts)])

    plan, _ = resample(np.vstack([m_(CENTER_PLAN), m_(CENTER_PLAN)[:1]]), 0.1)
    dev = np.array([np.hypot(*(plan - c).T).min() for c in center])
    k13, k14 = (int(np.argmin(np.hypot(*(center - np.array(data['turns'][k])).T))) for k in (12, 13))
    gaps = [((boosts[(k + 1) % len(boosts)]['i'] - b['i']) % n) * 0.25 - BOOST_LEN for k, b in enumerate(boosts)]
    print(f'desvío del plano: hasta la 13, {dev[:k13].max():.2f} m; de la 14 a la meta, {dev[k14:].max():.2f} m')
    print('hueco entre turbos (m):', [round(g, 1) for g in gaps])

    if a.png:
        from PIL import Image, ImageDraw
        im = Image.open(a.png[1]).convert('RGB')
        z = 2000 / im.width
        im = im.resize((2000, round(im.height * z)), Image.LANCZOS)
        d = ImageDraw.Draw(im)
        tp = lambda p: ((p[0] / SCALE + ORIGIN[0]) * z, (p[1] / SCALE + ORIGIN[1]) * z)
        for poly in [outline, *holes]:
            d.line([tp(p) for p in poly + poly[:1]], fill=(0, 160, 255), width=3)
        for k, b in enumerate(boosts):
            for pc in b['pieces']:
                d.polygon([tp(q) for q in pc['p']], fill=(255, 60, 60))
            d.text(tp((b['x'], b['z'])), str(k + 1), fill=(255, 255, 255), anchor='mm', font_size=22)
        for g in grid:
            x, y = tp(g)
            d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(0, 220, 0))
        im.save(a.png[0])


if __name__ == '__main__':
    main()
