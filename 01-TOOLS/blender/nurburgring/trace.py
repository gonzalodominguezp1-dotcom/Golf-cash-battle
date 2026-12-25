# Trazado de «Nürburgring corto» (modo carrera) desde el plano numerado del circuito.
#
# CENTER_PLAN es el eje de la pista sacado de los propios píxeles del plano (esqueleto del trazo negro, plano llevado a
# 2000 px de ancho), no un calco a mano. Aquí se pasa a metros, se abren las curvas más cerradas que R_MIN y se ensancha.
# BOOST_MARKS son los números del plano que llevan turbo: va en el punto del eje más cercano a él.
#
# Salen layout.json (lo lee build_nurburgring.py) y src/game/race/nurburgringTrack.data.js (física, bots y vueltas).
# Uso: python3 01-TOOLS/blender/nurburgring/trace.py [--png overlay.png plano.jpg]   (numpy, shapely; Pillow para --png)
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

SCALE = 0.08  # m por píxel del plano (2000 px de ancho)
WIDTH = 3.2  # como el circuito Ángel Burgueño: mismo tacto y mismos turbos
ORIGIN = (1000.0, 560.0)  # píxel que va al (0, 0) del juego
R_MIN = 2.0
START = (1475.0, 363.0)  # línea de meta (cuadros del plano)
BOOST_LEN, BOOST_WIDTH, BOOST_PIECES = 2.6, 2.6, 4  # los mismos turbos que el otro circuito
FINISH_W = 0.6
FENCE_OFF = 5.0

# eje de la pista en el sentido de carrera (START -> 1 -> 2 ... -> 15)
CENTER_PLAN = [
    (1319.3, 417.7), (1304.3, 423), (1289.2, 428.2), (1274, 433.4), (1258.9, 438.7), (1243.9, 444.1), (1228.7, 449.2), (1213.6, 454.5),
    (1198.6, 459.9), (1183.5, 465), (1168.3, 470.3), (1153.2, 475.4), (1138.1, 480.6), (1123, 485.9), (1107.9, 491.1), (1092.5, 495.4),
    (1076.8, 498.5), (1060.9, 500.8), (1045.1, 503.1), (1029.3, 505.3), (1013.4, 507.2), (997.4, 507.5), (985.8, 498.7), (990.1, 483.6),
    (1000.9, 471.8), (1012.4, 460.7), (1024.6, 450.3), (1037.7, 441.1), (1051.1, 432.4), (1063.2, 422.2), (1070.6, 408), (1073.8, 392.4),
    (1072, 376.6), (1063.4, 363.3), (1050.6, 353.8), (1036.3, 346.7), (1021.3, 341.1), (1006.1, 336.1), (990.6, 332.1), (974.9, 329.2),
    (959, 327.3), (943, 327.1), (927.4, 330.1), (915.2, 339.9), (911.5, 355.2), (916, 370.3), (928.1, 380.7), (942.3, 387.9),
    (956.3, 395.6), (962.2, 410), (959.8, 425.7), (951.9, 439.6), (943, 452.9), (933.8, 465.9), (924.5, 479), (915.3, 492),
    (905.9, 505), (896.6, 518), (887.2, 531), (877.7, 543.8), (868.3, 556.8), (858.5, 569.4), (847.6, 581.1), (836.3, 592.4),
    (825, 603.7), (813.7, 615), (802.6, 626.6), (791.5, 638.2), (780.2, 649.5), (769, 660.9), (758.3, 672.8), (749, 685.7),
    (743.1, 700.6), (741.4, 716.4), (745.2, 731.8), (754.1, 745), (763.8, 757.7), (773.7, 770.4), (783.5, 783), (792.4, 796.2),
    (795.2, 811.8), (790.9, 827.1), (779.4, 837.8), (763.9, 841.4), (747.9, 842.8), (732, 843.1), (716, 843.8), (700, 844.7),
    (684.1, 845.7), (668.1, 846.6), (652.1, 847.6), (636.2, 848.9), (620.3, 850.8), (604.6, 853.6), (589, 857), (573.7, 861.8),
    (558.6, 867), (543.6, 872.6), (528.7, 878.5), (513.8, 884.3), (499.1, 890.5), (484.6, 897.3), (470.5, 904.9), (456.6, 912.7),
    (443, 921.1), (429.7, 930.1), (416.9, 939.6), (403.5, 948.4), (388.5, 953.6), (372.7, 952.6), (360.6, 942.7), (355.2, 927.7),
    (356.7, 912), (366.5, 899.7), (380.4, 891.9), (395.3, 886.1), (410.5, 881.1), (425.6, 875.8), (440.8, 870.7), (455.9, 865.6),
    (471.1, 860.5), (486.3, 855.5), (501.4, 850.3), (516.5, 845.1), (531.7, 840), (546.8, 834.7), (561.9, 829.5), (576.9, 824),
    (591.4, 817.4), (604, 807.6), (613, 794.4), (619, 779.6), (623.2, 764.2), (626.9, 748.6), (631.2, 733.2), (636.6, 718.2),
    (644.1, 704.1), (653.8, 691.4), (664.4, 679.4), (675.5, 667.9), (686.5, 656.3), (697.8, 644.9), (708.9, 633.4), (720, 621.8),
    (731.3, 610.5), (742.4, 599.1), (753.4, 587.4), (764.7, 576.1), (776, 564.8), (787.3, 553.5), (798.2, 541.7), (809.5, 530.4),
    (820.8, 519.1), (832.1, 507.7), (843.4, 496.4), (853.8, 484.3), (859.9, 469.7), (859.2, 453.8), (853, 439.1), (842.8, 426.8),
    (832, 415), (821.2, 403.2), (810.6, 391.3), (800.2, 379.1), (790.6, 366.3), (783.6, 352), (781.3, 336.2), (784.2, 320.5),
    (792.5, 307), (805.9, 298.5), (820.2, 291.3), (834.5, 284.2), (849, 277.4), (863.3, 270.3), (877.7, 263.3), (892.1, 256.3),
    (906.5, 249.4), (920.9, 242.4), (935.3, 235.5), (949.7, 228.5), (964.1, 221.6), (978.5, 214.6), (992.9, 207.7), (1007.3, 200.7),
    (1021.8, 193.9), (1036.1, 186.8), (1050.7, 180.2), (1065.9, 175.4), (1081.8, 173.5), (1097.8, 173.6), (1113.7, 175), (1129.4, 177.7),
    (1145.2, 180.6), (1160.8, 183.7), (1176.5, 187), (1192.1, 190.4), (1207.8, 193.6), (1223.4, 197), (1239.1, 200.2), (1254.7, 203.6),
    (1270.4, 206.9), (1286, 210.2), (1301.6, 213.6), (1317.3, 216.9), (1332.9, 220.3), (1348.6, 223.6), (1364.2, 226.9), (1379.9, 230.2),
    (1395.5, 233.4), (1411.3, 235.7), (1426.5, 232.8), (1433, 218.4), (1445.2, 209.2), (1461.1, 207.5), (1477.1, 208), (1493, 209),
    (1508.9, 211), (1524.5, 214.3), (1540, 218.2), (1555.6, 222), (1571.1, 226), (1586.6, 229.8), (1602.1, 233.7), (1617.6, 237.8),
    (1632, 244.4), (1643.1, 255.8), (1647.4, 271), (1644.1, 286.5), (1634.8, 299.4), (1622.4, 309.4), (1608, 316.3), (1593, 321.8),
    (1577.9, 327.2), (1562.8, 332.4), (1547.7, 337.6), (1532.6, 343),
]
# centro de los números del plano que llevan turbo, en el orden de la vuelta. El plano trae 15; se quitó uno de cada pareja
# pegada (2, 4, 6, 9, 10 y 14, a 4-12 m de su vecino): quedan 9, a 21 m o más por la pista, y los carteles van del 1 al 9.
BOOST_MARKS = [
    (968, 527), (942, 357), (769, 712), (328, 943), (584, 786), (748, 326), (1073, 143), (1412, 268), (1681, 274),
]
# calle de boxes (gris en el plano, corrida ~25 px hacia dentro: la pista del juego es más ancha), solo decorado
PIT_PLAN = [(1530, 238), (1572, 254), (1580, 272), (1560, 286), (1470, 317), (1350, 359), (1230, 401), (1140, 433), (1085, 452)]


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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--png', nargs=2, metavar=('OUT', 'PLANO'))
    a = ap.parse_args()
    pts = catmull_closed(m_(CENTER_PLAN), 8)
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

    boosts = pick_boosts(center, track, [m_(p).round(3).tolist() for p in BOOST_MARKS], BOOST_LEN, BOOST_WIDTH, BOOST_PIECES)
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
        'name': 'Nürburgring corto', 'scale': SCALE, 'width': WIDTH, 'length': round(float(length), 2),
        'outline': outline, 'holes': holes, 'center': center.round(3).tolist(), 'normal': normal.round(4).tolist(),
        'curv': curv.round(4).tolist(), 'grid': grid, 'pit': pit_m.round(3).tolist(),
        'floor': {
            'field': poly_rings(field, 0.01), 'asphalt': poly_rings(asphalt, 0.01), 'rubber': poly_rings(rubber, 0.01),
            'white': poly_rings(white, 0.005), 'black': poly_rings(black), 'pit': poly_rings(pit_poly, 0.01), 'pit_white': [],
        },
        'rings': rings, 'boosts': boosts, 'fence': [[round(x, 3), round(z, 3)] for x, z in list(fence.exterior.coords)[:-1]],
        'corners': [m_(p).round(2).tolist() for p in BOOST_MARKS],
    }
    with open(os.path.join(HERE, 'layout.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(data, f)
    game = {
        'length': data['length'], 'width': WIDTH, 'outline': outline, 'islands': holes, 'center': data['center'][::2], 'grid': grid,
        'boosts': [{k: b[k] for k in ('x', 'z', 'w', 'd', 'dir', 'r')} | {'pieces': [{k: pc[k] for k in ('p', 'dir', 's')} for pc in b['pieces']]} for b in boosts],
    }
    with open(os.path.join(ROOT, 'src', 'game', 'race', 'nurburgringTrack.data.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('// GENERADO por 01-TOOLS/blender/nurburgring/trace.py desde el plano numerado: no lo edites a mano.\n'
                '// Nürburgring corto (modo carrera). Metros del juego: x a la derecha, z hacia abajo del plano. boosts[k] = cartel k + 1.\n'
                f'export const NURBURGRING_TRACK = {json.dumps(game, separators=(",", ":"))};\n')
    o = np.array(outline)
    print(f'{length:.1f} m, radio mínimo {r_min:.2f}, contorno {len(outline)}, isla {len(holes[0])} ({island.area:.0f} m2), '
          f'caja x {o[:, 0].min():.1f}..{o[:, 0].max():.1f} z {o[:, 1].min():.1f}..{o[:, 1].max():.1f}, '
          f'giro {"horario" if signed_area(center.tolist()) > 0 else "antihorario"}')
    print('turbos:', [(k + 1, b['i'], b['dist']) for k, b in enumerate(boosts)])

    if a.png:
        from PIL import Image, ImageDraw
        im = Image.open(a.png[1]).convert('RGB')
        im = im.resize((2000, round(im.height * 2000 / im.width)))
        d = ImageDraw.Draw(im)
        tp = lambda p: (p[0] / SCALE + ORIGIN[0], p[1] / SCALE + ORIGIN[1])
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
