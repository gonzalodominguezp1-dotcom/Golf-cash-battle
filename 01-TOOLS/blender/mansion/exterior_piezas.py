"""Piezas sueltas del exterior de la mansión: cada función devuelve una malla en su origen, mirando al sur (+z)."""
import math

import numpy as np
import shapely
from shapely.geometry import Polygon, box

import comun as C

A = C.random.Random(77)          # azar propio: no depende de lo que gaste casa.py
_T = np.random.default_rng(5).random((64, 64))


def suave(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def ruido(x, z, m=1.0):
    """Ruido suave 0..1 con manchas de unos m metros."""
    x, z = np.asarray(x, float) / m, np.asarray(z, float) / m
    i, j = np.floor(x).astype(int), np.floor(z).astype(int)
    u, v = suave(x - i), suave(z - j)
    g = lambda a, b: _T[a % 64, b % 64]
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v


def pon(dst, src, en, ry=0.0, esc=1.0, rx=0.0, rz=0.0, ao=0.0, tono=1.0):
    """Como mete(), pero también inclina (rx, rz) y oscurece el pie hasta la altura ao."""
    a, b = math.cos(rx), math.sin(rx)
    c, d = math.cos(rz), math.sin(rz)
    R = C.giro(ry) @ np.array([[1, 0, 0], [0, a, -b], [0, b, a]]) @ np.array([[c, -d, 0], [d, c, 0], [0, 0, 1]])
    e = np.broadcast_to(np.asarray(esc, float), (3,))
    for p, n, uv, col in zip(src.p, src.n, src.uv, src.c):
        k = tono * (0.5 + 0.5 * suave(p[..., 1:2] / ao) if ao else 1.0)
        dst.p.append((p * e) @ R.T + np.asarray(en, float)); dst.n.append(n @ R.T); dst.uv.append(uv); dst.c.append(col * k)
    return dst


def extruye(m, pts, d, col, bisel=0.0, z=0.0):
    """Silueta (x, y) con grosor d centrado en z; bisel recorta las dos caras."""
    g = shapely.geometry.polygon.orient(Polygon(pts), 1.0)
    f = g.buffer(-bisel, join_style='mitre') if bisel else g
    h = d / 2
    for t in shapely.constrained_delaunay_triangles(f).geoms:
        r = np.array(shapely.geometry.polygon.orient(t, 1.0).exterior.coords)[:3]
        m.tri([np.c_[r, np.full(3, z + h)], np.c_[r[::-1], np.full(3, z - h)]], col)
    a = np.array(g.exterior.coords)
    w = h - bisel * 0.7
    b = np.array(f.exterior.coords)
    igual = bisel and len(a) == len(b)
    if igual:
        b = np.roll(b[:-1], -int(np.argmin(np.hypot(*(b[:-1] - a[0]).T))), axis=0); b = np.r_[b, b[:1]]
    else:
        w = h
    for i in range(len(a) - 1):
        p, q = a[i], a[i + 1]
        m.cara([(*p, z + w), (*p, z - w), (*q, z - w), (*q, z + w)], col)
        if igual:
            P, Q = b[i], b[i + 1]
            m.cara([(*p, z + w), (*q, z + w), (*Q, z + h), (*P, z + h)], col)
            m.cara([(*q, z - w), (*p, z - w), (*P, z - h), (*Q, z - h)], col)
    return m


def cruz(w, h, g, y=0.0, alto=0.68):
    """Silueta de cruz latina."""
    k, a = w / 2, y + h * alto
    return [(-g, y), (g, y), (g, a - g), (k, a - g), (k, a + g), (g, a + g), (g, y + h), (-g, y + h), (-g, a + g), (-k, a + g), (-k, a - g), (-g, a - g)]


# ---------- lápidas ----------
def lapidas():
    gris, claro, hueco = 0x8f98aa, 0xadb6c6, 0x454c5c
    L = []

    def base(m, w, d=0.36):
        return m.caja(-w / 2, -0.25, -d / 2, w / 2, 0.12, d / 2, gris, sin='b')

    def arco(w, h, n=7, r=1.0):
        return [(-w / 2, 0.1), (w / 2, 0.1)] + [(w / 2 * math.cos(t), h - w / 2 * r + w / 2 * r * math.sin(t)) for t in np.linspace(0, math.pi, n)]
    for w, h, r in ((0.62, 0.95, 1.0), (0.7, 0.78, 0.55), (0.5, 1.15, 1.7)):         # redonda, rebajada y ojival
        m = base(C.malla('piedra'), w + 0.2)
        extruye(m, arco(w, h, r=r), 0.2, claro, 0.035)
        extruye(m, cruz(0.2, 0.34, 0.025, h * 0.48), 0.02, hueco, z=0.1)
        m.caja(-w * 0.28, h * 0.3, 0.09, w * 0.28, h * 0.34, 0.112, hueco, sin='bn')
        L.append(m)
    m = base(C.malla('piedra'), 0.8)                                                  # partida
    L.append(extruye(m, [(-0.33, 0.1), (0.33, 0.1), (0.33, 0.42), (0.16, 0.5), (0.08, 0.66), (-0.12, 0.6), (-0.33, 0.82)], 0.2, claro))
    m = base(C.malla('piedra'), 0.6)                                                  # cruz
    L.append(extruye(m, cruz(0.66, 1.1, 0.09, 0.1), 0.17, claro))
    m = base(C.malla('piedra'), 0.7)                                                  # cruz celta
    extruye(m, cruz(0.72, 1.2, 0.08, 0.1, 0.7), 0.17, claro)
    a = np.arange(13) * math.tau / 12
    for r, s in ((0.3, 1), (0.21, -1)):
        for p, q in zip(a, a[1:]):
            P, Q = [(r * math.cos(t), 0.94 + r * math.sin(t)) for t in (p, q)]
            m.cara([(*P, 0.06), (*P, -0.06), (*Q, -0.06), (*Q, 0.06)][::s], claro)
    for p, q in zip(a, a[1:]):
        k = [(r * math.cos(t), 0.94 + r * math.sin(t)) for r, t in ((0.21, p), (0.3, p), (0.3, q), (0.21, q))]
        m.cara([(*v, 0.06) for v in k], claro); m.cara([(*v, -0.06) for v in k[::-1]], claro)
    L.append(m)
    m = base(C.malla('piedra'), 0.7, 0.7)                                             # obelisco
    m.torno([(0.33, 0.1), (0.33, 0.3), (0.24, 0.36), (0.15, 1.35), (0, 1.55)], 4, col=claro, fase=math.pi / 4)
    L.append(m)
    m = C.malla('piedra')                                                             # sarcófago bajo
    m.caja(-0.42, -0.25, -0.9, 0.42, 0.3, 0.9, gris, sin='b')
    m.caja(-0.52, 0.3, -1, 0.52, 0.42, 1, claro)
    m.caja(-0.05, 0.42, -0.7, 0.05, 0.46, 0.6, gris, sin='b'); m.caja(-0.24, 0.42, -0.4, 0.24, 0.455, -0.3, gris, sin='b')
    L.append(m)
    return L


def mausoleo(w, l, alto, techo, cruz_h):
    """Panteón con la puerta al sur. Devuelve piedra, teja, metal y luz."""
    p, t, h, z = C.malla('piedra'), C.malla('teja'), C.malla('metal'), C.malla('luz')
    a, b, u = w / 2, l / 2, w / 1.8
    col, cl = 0xc3cbe0, 0xeef2fc
    p.caja(-a, -0.3, -b, a, alto, b, col, sin='ab')
    p.caja(-a - .05 * u, -0.3, -b - .05 * u, a + .05 * u, .1 * u, b + .05 * u, cl, sin='b')
    p.caja(-a - .06 * u, alto - .07 * u, -b - .06 * u, a + .06 * u, alto, b + .06 * u, cl)
    n = max(3, round(l / (1.1 * u)))
    for i in range(n + 1):                                  # pilastras y ventanucos con luz verde
        q = -b + .1 * u + i * (l - .2 * u) / n
        for s in (-1, 1):
            p.caja(s * a - .05 * u, 0, q - .08 * u, s * a + .05 * u, alto - .06 * u, q + .08 * u, cl, sin='ab')
            if i < n:
                c = q + (l - .2 * u) / n / 2
                y0, y1, x = alto * .42, alto * .76, s * (a + .012)
                f = [(x, y0, c + .12 * u), (x, y0, c - .12 * u), (x, y1, c - .12 * u), (x, y1 + .07 * u, c), (x, y1, c + .12 * u)]
                z.cara(f if s > 0 else f[::-1], 0x4fd884)
                for k in (-.05, .05):
                    h.caja(x - .012, y0, c + k * u - .01, x + .012, y1 + .04 * u, c + k * u + .01, 0x2a2f3c, sin='ab')
    e = a + .13 * u
    for s in (-1, 1):                                       # tejado a dos aguas con vuelo
        f = [(s * e, alto - .01, b + .1 * u), (s * e, alto - .01, -b - .1 * u), (0, alto + techo, -b - .1 * u), (0, alto + techo, b + .1 * u)]
        t.cara(f if s > 0 else f[::-1], 0xb4aee0)
        g = [(s * e, alto - .01, s * (b + .1 * u)), (0, alto + techo, s * (b + .1 * u)), (-s * e, alto - .01, s * (b + .1 * u))]
        p.cara(g if s < 0 else g, cl)
    p.caja(-.05 * u, alto + techo - .04 * u, -b - .12 * u, .05 * u, alto + techo + .03 * u, b + .12 * u, cl, sin='b')
    extruye(p, cruz(cruz_h * .7, cruz_h, cruz_h * .1, alto + techo), .09 * u, cl, z=b)
    # puerta de hierro con luz detrás
    d, H = .3 * u, alto * .8
    for s in (-1, 1):
        p.caja(s * (d + .07 * u) - .07 * u, 0, b, s * (d + .07 * u) + .07 * u, H, b + .1 * u, cl, sin='bn')
    p.caja(-d - .18 * u, H, b, d + .18 * u, H + .1 * u, b + .13 * u, cl, sin='n')
    z.cara([(-d, .05, b + .012), (d, .05, b + .012), (d, H, b + .012), (-d, H, b + .012)], 0x3fc474)
    for k in np.linspace(-d, d, 6):
        h.caja(k - .018 * u, .05, b + .03 * u, k + .018 * u, H, b + .06 * u, 0x39404f, sin='abn')
    for y in (.12, .5, .85):
        h.caja(-d, H * y, b + .04 * u, d, H * y + .05 * u, b + .075 * u, 0x39404f, sin='n')
    if u > 1.2:
        p.caja(-d - .2 * u, -0.2, b, d + .2 * u, .06 * u, b + .3 * u, cl, sin='bn')
    return p, t, h, z


def angel():
    m = C.malla('piedra')
    c, s = 0xccd3e0, 0x9da6b8
    m.caja(-.6, -.3, -.6, .6, .16, .6, s, sin='b').caja(-.42, .16, -.42, .42, .8, .42, c, sin='b').caja(-.52, .8, -.52, .52, .92, .52, s)
    m.torno([(.36, .92), (.3, 1.15), (.2, 1.6), (.19, 1.72), (.25, 1.95), (.2, 2.08), (.07, 2.14), (.07, 2.2)], 9, col=c)
    m.torno([(0, 2.14), (.11, 2.19), (.15, 2.32), (.11, 2.45), (0, 2.5)], 8, (0, 0, .04), c)
    for q in (-1, 1):                                       # brazos que rezan y alas
        m.tubo([(q * .24, 1.95, 0), (q * .27, 1.7, .14), (q * .03, 1.82, .33)], .07, .05, 5, c)
        ala = [(q * x, y) for x, y in ((.05, 1.95), (.3, 2.3), (.62, 2.62), (.82, 2.6), (.86, 2.2), (.74, 2.1), (.76, 1.8), (.6, 1.72), (.58, 1.42), (.42, 1.42), (.34, 1.15), (.1, 1.5))]
        extruye(m, ala, .09, c, z=-.24)
    a = np.arange(11) * math.tau / 10
    m.tubo([(.17 * math.cos(t), 2.62, .02 + .17 * math.sin(t)) for t in a], .02, .02, 4, 0xe6d9a0)
    return m


def fuente():
    m = C.malla('piedra')
    c, s = 0xb2bbc8, 0x8791a2
    m.torno([(1.5, -.3), (1.5, .1), (1.38, .14), (1.38, .42), (1.5, .46), (1.5, .56), (1.2, .56), (1.2, .2), (0, .2)], 10, col=c)
    m.torno([(.36, .2), (.3, .34), (.16, .5), (.15, .95), (.26, 1.08), (.72, 1.28), (.74, 1.36), (.62, 1.34), (.2, 1.18), (.15, 1.2), (.11, 1.6), (.18, 1.7), (0, 1.9)], 9, col=s)
    m.caja(1.35, -.1, .2, 1.85, .2, .5, c).caja(1.5, -.1, -.35, 1.8, .12, -.05, s)     # cascotes
    return m


def calabaza(cara=True):
    m, z = C.malla('liso'), C.malla('luz')
    n, F = 14, [(0.0, 0), (.62, .02), (.95, .28), (1, .5), (.86, .78), (.45, .92), (.12, .84)]
    a = np.arange(n + 1) * math.tau / n
    P = lambda r, y, i: (r * (1 if i % 2 else .88) * math.sin(a[i]), y, r * (1 if i % 2 else .88) * math.cos(a[i]))
    for (r0, y0), (r1, y1) in zip(F, F[1:]):
        for i in range(n):
            m.cara([P(r0, y0, i), P(r0, y0, i + 1), P(r1, y1, i + 1), P(r1, y1, i)], C.color(0xe8822c, .55 + .45 * suave(y1 / .7)))
    m.tubo([(0, .8, 0), (.03, 1, 0), (.16, 1.16, .03)], .11, .07, 5, 0x6e7a45)
    if cara:
        s = lambda x, y: (x, y, 1.05 * math.sqrt(max(0, 1 - x * x - ((y - .47) / .62) ** 2)))
        for q in (-1, 1):
            z.cara([s(*v) for v in ((q * .3 - .15, .54), (q * .3 + .15, .54), (q * .24, .78))], 0xffc545)
        B = [(-.55, .42), (-.36, .3), (-.18, .24), (0, .22), (.18, .24), (.36, .3), (.55, .42)]
        U = [(-.55, .42), (-.36, .43), (-.18, .3), (0, .38), (.18, .3), (.36, .43), (.55, .42)]
        for i in range(6):
            z.cara([s(*B[i]), s(*B[i + 1]), s(*U[i + 1]), s(*U[i])], 0xffb030)
    return m, z


def farol(poste):
    """Farol con vela: colgado de un poste de hierro (poste = alto) o posado en el suelo. Devuelve hierro, luz y el sitio de la llama."""
    h, z = C.malla('metal'), C.malla('luz')
    f, x, y = 0x76819e, 0, 0.0
    if poste:
        h.torno([(.16, -.2), (.16, .08), (.07, .16), (.045, .3), (.04, poste), (0, poste + .15)], 6, col=f)
        h.tubo([(0, poste - .25, 0), (.16, poste - .02, 0), (.36, poste + .02, 0), (.46, poste - .1, 0)], .025, .02, 4, f)
        x, y = .46, poste - .62
    h.caja(x - .13, y, -.13, x + .13, y + .05, .13, f)
    for a in (-1, 1):
        for b in (-1, 1):
            h.caja(x + a * .1 - .015, y + .05, b * .1 - .015, x + a * .1 + .015, y + .34, b * .1 + .015, f, sin='ab')
    h.torno([(.2, .34), (.06, .46), (.03, .52)], 4, (x, y, 0), f, math.pi / 4)
    h.poligono(box(x - .14, -.14, x + .14, .14), y + .34, f, abajo=True)
    z.torno([(.045, .05), (.045, .15), (0, .16)], 5, (x, y, 0), 0xffe2a8)
    return h, z, (x, y + .16)


def arbol(semilla, alto):
    """Árbol pelado y retorcido."""
    r = C.random.Random(semilla)
    m = C.malla('liso')
    osc, cla = C.color(0x84759e), C.color(0xb7a8cc)

    def rama(p, d, L, g, n):
        k = (5, 4, 3, 2)[n]
        q, v = [np.array(p, float)], np.array(d, float)
        for i in range(k):
            v = v + np.array([r.uniform(-1, 1), r.uniform(-.35, .4) + (.12 if n < 2 else -.12), r.uniform(-1, 1)]) * (.24 if n == 0 else .36)
            v /= np.linalg.norm(v)
            q.append(q[-1] + v * L / k)
        m.tubo(q, g, g * (.5 if n < 3 else .15), (8, 5, 4, 3)[n], osc + (cla - osc) * n / 3)
        if n == 3:
            return
        for i in range((4, 3, 2)[n]):
            a = r.uniform(0, math.tau) if n else i * math.tau / 4 + r.uniform(-.5, .5)
            t = r.uniform(.55, 1) if i else 1
            c = q[min(k, max(1, round(t * k)))]
            e = v * .55 + np.array([math.cos(a), r.uniform(-.1, .55), math.sin(a)]) * .8
            rama(c, e / np.linalg.norm(e), L * r.uniform(.5, .72), g * .5, n + 1)
    g = alto * .062
    rama((0, -.2, 0), (r.uniform(-.2, .2), 1, r.uniform(-.2, .2)), alto * .45, g, 0)
    for i in range(6):
        a = i * math.tau / 6 + r.uniform(-.3, .3)
        c, s = math.cos(a), math.sin(a)
        m.tubo([(c * g * .3, g * 2.4, s * g * .3), (c * g * 1.4, g * .8, s * g * 1.4), (c * g * 3.4, -.12, s * g * 3.4)], g * .55, g * .15, 4, osc)
    return m


def zarza(semilla):
    r = C.random.Random(semilla)
    m = C.malla('liso')
    for i in range(11):
        a, e, L = r.uniform(0, math.tau), r.uniform(.3, 1.2), r.uniform(.45, .8)
        c, s = math.cos(a) * math.cos(e), math.sin(a) * math.cos(e)
        k = np.array([c, math.sin(e), s])
        m.tubo([(0, -.05, 0), k * L * .5 + [0, .06, 0], k * L + [r.uniform(-.12, .12), -.04, r.uniform(-.12, .12)]], .026, .006, 3, 0x8a7566)
    return m


def cuervo():
    m, z = C.malla('liso'), C.malla('luz')
    n = 0x3c4060
    m.tubo([(0, .12, -.17), (0, .17, -.05), (0, .24, .08), (0, .3, .13)], .05, .06, 6, n)
    m.torno([(0, -.07), (.065, -.02), (.065, .03), (0, .08)], 6, (0, .34, .15), n)
    m.tri([[(-.025, .34, .2), (.025, .34, .2), (0, .32, .32)], [(.025, .34, .2), (-.025, .34, .2), (0, .37, .2)], [(-.025, .34, .2), (0, .32, .32), (0, .37, .2)], [(.025, .34, .2), (0, .37, .2), (0, .32, .32)]], 0xc9a45a)
    m.caja(-.045, .08, -.36, .045, .11, -.12, n)
    for q in (-1, 1):
        m.caja(q * .06 - .015, .11, -.24, q * .06 + .015, .23, .05, 0x3d4160)
        m.caja(q * .03 - .006, 0, .0, q * .03 + .006, .14, .012, 0xc9a45a)
        z.caja(q * .062 - .008, .35, .175, q * .062 + .008, .372, .195, 0xff5a3c)
    return m, z


def pala():
    h, w = C.malla('metal'), C.malla('liso')
    w.tubo([(0, .25, 0), (0, 1.15, 0)], .024, .024, 5, 0xb48a5c); w.caja(-.1, 1.13, -.02, .1, 1.18, .02, 0xb48a5c)
    extruye(h, [(-.11, .3), (-.11, 0), (0, -.12), (.11, 0), (.11, .3)], .02, 0x9aa3b5)
    return h, w


def roca(semilla, lados=7, col=0x8791a6):
    r = C.random.Random(semilla)
    m = C.malla('piedra')
    F = [(1, -.5), (1.05, .05), (.8, .5), (.35, .78)]
    P = [[(q * (k := r.uniform(.75, 1.15)) * math.cos(i * math.tau / lados), y + r.uniform(-.1, .1), -q * k * math.sin(i * math.tau / lados)) for i in range(lados)] for q, y in F]
    for A_, B in zip(P, P[1:]):
        for i in range(lados):
            j = (i + 1) % lados
            m.tri([[A_[i], A_[j], B[j]], [A_[i], B[j], B[i]]], col)
    for i in range(lados):
        m.tri([[P[-1][i], P[-1][(i + 1) % lados], (0, .82, 0)]], C.color(col, 1.25))
    return m
