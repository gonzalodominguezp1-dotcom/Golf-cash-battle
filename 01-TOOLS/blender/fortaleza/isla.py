"""La roca: isla volcánica bajo la fortaleza, espolón de la calzada, grieta del puente y peñascos sueltos."""
import math

import numpy as np
from scipy.spatial import ConvexHull
from shapely.geometry import LineString, Point, Polygon, box

import comun as C
import trazado as T

MAR = T.Y_MAR
NEGRA, GRIS, MUSGO, MAREA = 0x3a4147, 0x67727a, 0x454c2e, 0x4a3b2c


def tono(p, n):
    """Color de la roca: negra, más clara en los cantos que miran arriba, musgo en las repisas y banda parda de marea."""
    a = C.fbm(p, .35, 40)[..., None]; b = C.fbm(p, 1.7, 44, 2)[..., None]
    up = np.clip(n[..., 1:2], 0, 1); y = p[..., 1:2]
    c = C.color(NEGRA) * (.7 + .7 * a) * (.75 + .5 * b)
    w = np.clip(up * 1.1 - .15, 0, 1) * .55; c = c * (1 - w) + C.color(GRIS) * w * (.7 + .6 * b)
    w = np.clip(up * 1.6 - .3, 0, 1) * C.ss(.46, .66, a) * C.ss(-9, -3, y); c = c * (1 - w) + C.color(MUSGO) * w
    w = C.ss(MAR + 2.4, MAR + .5, y) * .8 * C.ss(.3, .6, a); c = c * (1 - w) + C.color(MAREA) * w * (.6 + .7 * b)
    s = C.ss(.62, .8, C.fbm(p * [1, .3, 1], .9, 48)) * .35; s = s[..., None]
    return c * (1 - s) + C.color(0xa9b4ba) * s


def pinta(m, P):
    """Triángulos (T, 3, 3) de cara plana con su color."""
    P = np.asarray(P, float).reshape(-1, 3, 3)
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]
    m.tri(P, tono(P, np.repeat(n[:, None], 3, 1)))


def penasco(m, x, y0, z, rx, rz, alto, incl=(0, 0), n=16, giro=None):
    """Roca angulosa: envolvente de puntos al azar, afilada hacia arriba."""
    r = C.azar
    q = []
    for _ in range(n):
        t, h = r.uniform(0, math.tau), r.random() ** .8
        k = (1 - h ** 1.6 * .82) * r.uniform(.72, 1)
        q.append((x + math.cos(t) * rx * k + incl[0] * h, y0 + h * alto, z + math.sin(t) * rz * k + incl[1] * h))
    for t in np.arange(6) * math.tau / 6 + r.random():
        q.append((x + math.cos(t) * rx, y0, z + math.sin(t) * rz))
    q = np.array(q); h = ConvexHull(q)
    f = q[h.simplices]; nn = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0])
    f[(nn * h.equations[:, :3]).sum(1) < 0] = f[(nn * h.equations[:, :3]).sum(1) < 0][:, ::-1]
    pinta(m, f[h.equations[:, 1] > -.9])


def acantilado(m, planta, filas, paso, semilla, dentro=False, ruge=1.0):
    """Falda de roca alrededor de una planta. filas: [(cuánto sale, y)], de arriba abajo. dentro: se mira desde dentro (grieta)."""
    n = max(12, round(planta.exterior.length / paso))
    base = planta.exterior
    ring = C.shapely.geometry.polygon.orient(planta, 1).exterior
    s = np.arange(n) / n * ring.length
    P0 = np.array([ring.interpolate(t).coords[0] for t in s])
    d = np.roll(P0, -1, 0) - np.roll(P0, 1, 0); d /= np.linalg.norm(d, axis=1)[:, None]
    N = np.c_[d[:, 1], -d[:, 0]] * (-1 if dentro else 1)
    G = []
    ks = np.array([[p[0], 0, p[1]] for p in P0])
    cresta = 1 - np.abs(C.fbm(ks, .22, semilla, 2) * 2 - 1)            # espolones verticales
    fina = np.abs(C.fbm(ks, .8, semilla + 3, 2) * 2 - 1)
    for i, (sale, y) in enumerate(filas):
        k = i / (len(filas) - 1)
        q = np.c_[P0[:, 0], np.full(n, y), P0[:, 1]]
        e = sale + ruge * ((cresta - .72) * 3.4 * min(1, k * 2.2) + (fina - .35) * 1.5 * min(1, k * 3) + (C.fbm(q, .5, semilla + 5 + i * .37, 2) - .5) * 2.2 * min(1, .25 + k * 2))
        yy = y + (C.fbm(q, .45, semilla + 8, 2) - .5) * (2.2 if 0 < i < len(filas) - 1 else 0) * ruge
        G.append(np.c_[P0[:, 0] + N[:, 0] * e, yy, P0[:, 1] + N[:, 1] * e])
    G = np.array(G); f = []
    for i in range(len(filas) - 1):
        for j in range(n):
            a, b, c, e = G[i, j], G[i, (j + 1) % n], G[i + 1, (j + 1) % n], G[i + 1, j]
            t = [[a, b, c], [a, c, e]] if (i * 7 + j * 5) % 3 else [[a, b, e], [b, c, e]]
            f += t if not dentro else [q[::-1] for q in t]
    f = np.array(f)
    pinta(m, f)
    return G


def construye():
    m = C.Malla('roca')
    planta = Polygon([(-12.7, -21), (12.7, -21), (12.7, 21.4), (5, 21.7), (-5, 21.7), (-12.7, 21.4)])
    filas = [(-1.2, 0.1), (.2, -1.6), (1.2, -3.1), (1.7, -5), (2.1, -7), (2.7, -9), (3.6, -11), (4.6, -12.6), (5.4, -14.6)]
    G = acantilado(m, planta, filas, 1.15, 3)
    # agujas y lajas pegadas al acantilado
    r = C.azar
    for k in range(64):
        q = planta.exterior.interpolate(k / 64 + r.uniform(-.006, .006), True)
        c = np.array([q.x, q.y])
        d = np.array([1.0 if q.x > 12.6 else -1.0 if q.x < -12.6 else 0, 1.0 if q.y > 21.3 else -1.0 if q.y < -20.9 else 0]); d /= max(1, np.linalg.norm(d))
        s = r.uniform(2.6, 5.4); p = c + d * s
        if abs(p[0]) < 4.4 and p[1] > 20:
            continue
        penasco(m, p[0], MAR - 1.2, p[1], r.uniform(1.0, 2.0), r.uniform(1.0, 2.0), r.uniform(4.5, 11.8) * (1.25 - s * .12), tuple(-d * r.uniform(.4, 1.8)), 15)
    for k in range(40):                    # repisa alta, al pie de los muros
        q = planta.exterior.interpolate(k / 40 + r.uniform(-.01, .01), True)
        d = np.array([1.0 if q.x > 12.6 else -1.0 if q.x < -12.6 else 0, 1.0 if q.y > 21.3 else -1.0 if q.y < -20.9 else 0]); d /= max(1, np.linalg.norm(d))
        if abs(q.x) < 6 and q.y > 20:
            continue
        s = r.uniform(.7, 1.5)
        penasco(m, q.x + d[0] * s, -5.2, q.y + d[1] * s, r.uniform(.6, 1.2), r.uniform(.6, 1.2), r.uniform(2.6, 5.4), tuple(-d * .5), 12)
    C.nodo('vis_roca_isla', m)

    # espolón de la calzada
    m = C.Malla('roca')
    esp = Point(0, 0).buffer(1, 5); esp = Polygon([(x * 2.0, 29.3 + z * 2.3) for x, z in esp.exterior.coords])
    acantilado(m, esp, [(-1.4, -.2), (.1, -.9), (.6, -2.6), (.9, -5), (1.3, -8), (2.0, -11), (2.9, -14.6)], .95, 23, ruge=.55)
    for k in range(13):
        t = k / 13 * math.tau
        s = r.uniform(3.4, 4.4)
        if math.sin(t) > -.75:
            penasco(m, math.cos(t) * s, MAR - 1.2, 29.3 + math.sin(t) * s, r.uniform(.9, 1.5), r.uniform(.9, 1.5), r.uniform(4, 10.5), (-math.cos(t), -math.sin(t)), 13)
    C.nodo('vis_roca_espolon', m)

    # grieta del puente: se baja hasta el mar entre la torre, la cima, la galería y la mazmorra
    m = C.Malla('roca')
    hueco = box(-5.95, -5.4, 6.05, .2)
    acantilado(m, hueco, [(-.0, .4), (-.05, -.6), (-.35, -2), (-.7, -4), (-.5, -6.4), (-.9, -9), (-1.1, -11.6), (-1.3, -14.2)], .8, 33, dentro=True, ruge=.32)
    for x, z in ((-5.4, -4.6), (-5.2, -.4), (5.6, -4.7), (5.5, -.5), (.4, -4.9), (-2.2, -.2)):
        penasco(m, x, MAR - 1, z, r.uniform(.7, 1.1), r.uniform(.6, .9), r.uniform(5, 10), (0, 0), 12)
    C.nodo('vis_roca_grieta', m)

    # farallones sueltos
    m = C.Malla('roca')
    for x, z, a, h in ((21, 24, 2.4, 6.4), (23.2, 21.6, 1.5, 3.6), (-22, 14, 2.2, 3.8), (-24, 11.4, 1.3, 2.4), (22.5, -6, 1.9, 3.4), (-20.5, -18, 2.6, 5), (-9, 34, 1.7, 3), (10.5, 37.5, 2.3, 4.4), (12.2, 36, 1.2, 2.6),
                       (16, -29, 2.2, 4.6), (-4, -30.5, 1.8, 3), (-28, -4, 2.8, 5.6), (29, 7, 2.6, 5.2), (6, 45, 1.5, 2.2), (-17, 30.5, 1.8, 3.4)):
        penasco(m, x, MAR - 1.2, z, a, a * r.uniform(.7, 1.1), h + 1.2, (r.uniform(-.8, .8), r.uniform(-.8, .8)), 20)
        penasco(m, x + r.uniform(-1, 1) * a, MAR - 1.2, z + r.uniform(-1, 1) * a, a * .6, a * .7, h * .55 + 1.2, (0, 0), 14)
        C.DATOS['rompientes'].append(C.r2(x, z))
    C.nodo('vis_roca_farallones', m)
    for q in G[-2][::7]:
        C.DATOS['rompientes'].append(C.r2(q[0], q[2]))
    for q in ((4.6, 32.6), (-4.6, 32.2), (0, 34.2), (-4.4, 27), (4.4, 27)):
        C.DATOS['rompientes'].append(C.r2(*q))
