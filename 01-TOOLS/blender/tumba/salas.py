"""El escenario: desierto, patio y puerta, pirámide cortada, galería, sala de las arenas, corredor, cobra, cámara y tesoro."""
import math

import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

import comun as C
import piezas as Z
import trazado as T
from comun import H0, azar, brasero, faja, gris, hx, pon, tapa
from pista import HONDO, HUECO, HX, HZ, ZG, ZP, penasco

LAPIS, TURQ, ROJO = Z.LAPIS, Z.TURQUESA, Z.ROJO
PI = math.pi
PINTA = dict(lapis=LAPIS, turquesa=TURQ, rojo=ROJO)
al = lambda x, z: float(C.duna(x, z))


def banda(P, pl, u0, u1, v, h, w):
    """Faja pintada: rombos turquesa y barras rojas sobre lapislázuli, entre dos filetes de oro."""
    pl.caja(P['lapis'], u0, v, w - .06, u1, v + h, w, LAPIS * .8, sin='id')
    for y in (v - .03, v + h):
        pl.caja(P['oro'], u0, y, w - .06, u1, y + .03, w + .025, Z.ORO * .9, sin='id')
    n = max(1, round((u1 - u0) / (h * 1.9))); s = (u1 - u0) / n; y, a, b = v + h / 2, h * .36, h * .4
    for i in range(n):
        c, x = u0 + (i + .5) * s, u0 + i * s
        P['turquesa'].cara([pl.P(c - a, y, w + .012), pl.P(c, y - b, w + .012), pl.P(c + a, y, w + .012), pl.P(c, y + b, w + .012)], TURQ * 1.1)
        if i:
            pl.rect(P['rojo'], x - .035, y - b, x + .035, y + b, w + .012, ROJO)


def cornisa(P, pl, u0, u1, v, alto=.34, sale=.5):
    """Arquitrabe de sillares que vuela sobre las columnas."""
    n = max(1, round((u1 - u0) / 1.4)); U = np.linspace(u0, u1, n + 1)
    for a, b in zip(U, U[1:]):
        s = sale + azar.uniform(-.015, .015); pl.perfil(P['labra'], a + .004, b - .004, [(-.05, v), (s - .03, v), (s, v + .03), (s, v + alto - .04), (s - .04, v + alto), (-.05, v + alto)], gris(azar.uniform(.9, 1.08)))


def sillares(m, x0, z0, x1, z1, y0, h, paso=.5, d=.05, hunde=.4):
    """Pila de sillares de una pieza de largo: hiladas con un poco de desorden."""
    n = max(1, round(h / paso))
    for k in range(n):
        a, b = azar.uniform(-d, d), azar.uniform(-d, d); m.caja(x0 + a, y0 - hunde if k == 0 else y0 + h * k / n, z0 + b, x1 + a, y0 + h * (k + 1) / n - .01, z1 + b, gris(azar.uniform(.84, 1.06)))


# ---------- desierto ----------
def desierto():
    def eje(lo, hi, a, b):
        o = list(np.arange(lo, hi + .01, 1.25)); s = 1.4
        while o[-1] < b: o.append(o[-1] + s); s *= 1.17
        s = 1.4
        while o[0] > a: o.insert(0, o[0] - s); s *= 1.17
        return np.array(o)
    xs, zs = eje(-26, 27, -170, 170), eje(-15, 16, -170, 170); m = C.Malla('arena')
    def normal(x, z, e=.25):
        n = np.stack([C.duna(x - e, z) - C.duna(x + e, z), np.full(x.shape, 2 * e), C.duna(x, z - e) - C.duna(x, z + e)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
    col = lambda x, z: (.86 + .26 * C.fbm(np.stack([x, 0 * x, z], -1), .12, 21))[..., None] * np.array([1.0, .95, .88])
    C.suelo(m, box(xs[0], zs[0], xs[-1], zs[-1]).difference(HUECO), C.duna, xs, zs, col, normal); m.uv = [q * .45 for q in m.uv]; C.nodo('nocast_fondo_dunas', m)
    P = C.Pieza()
    for i, (x, z, a) in enumerate(((-15.6, -12.6, 4.6), (-13.9, -13.4, 3.5), (-26, -14, 4.2), (29, 3, 4.4), (28.5, 14.5, 4.0))):
        pon(P, Z.palmera(a, i), (x, al(x, z) - .05, z))
    C.nodo('vis_fondo_palmeras', P)
    P = C.Pieza()
    for i, (x, z, r) in enumerate(((-21.8, -11.2, .7), (-22.6, -10.2, .45), (-17.2, -3.6, .3), (-23.4, -3.4, .55), (-20.3, .2, .8), (-19.6, 1.6, .5), (-12.6, -2.7, .35), (24.2, 13.5, .8), (11, 13.6, .6), (-4, 11.5, .55), (-7.2, 10.2, .8), (4.2, 12.2, .4), (-18.3, 10.5, .9), (15, 9.6, .5))):
        pon(P, Z.roca(r, i), (x, al(x, z) - r * .2, z), azar.uniform(0, 6))
    for i, (x, z) in enumerate(((-16.6, -11.4), (-22.2, -8.7), (-17.0, -2.5), (-13.2, -4.9), (9.6, 10.6), (-1.2, 10.4), (20.5, 11.4), (-19.4, -11.4))):
        pon(P, Z.cascote(i), (x, al(x, z) - .03, z), azar.uniform(0, 6), 1.3)
    # muro en ruinas junto a la salida, y lo que queda del zócalo sur de la pirámide
    for (x0, z0, x1, z1), hs in (((-25.5, -12.9, -19.3, -12.2), (1.1, 1.5, .8, .45)), ((8.2, 11.4, 24.8, 12.3), (.32, .5, .42, .7, .55, .9, 1.2, 1.7))):
        U = np.linspace(x0, x1, len(hs) + 1)
        for a, b, h in zip(U, U[1:], hs):
            y = min(al(a, z0), al(b, z0)); sillares(P['sillar'], a + .01, z0, b - .01, z1, y, h, .42)
            if z0 > 0:
                P['sillar'].caja(a + .06, y + h - .3, z1 - .1, b - .06, y + h - .02, z1 + .08, gris(.9), sin='s'); faja(P, [(a + .06, y + h - .3, z1 + .08), (b - .06, y + h - .3, z1 + .08), (b - .06, y + h - .02, z1 + .08), (a + .06, y + h - .02, z1 + .08)], .28)
    C.nodo('vis_fondo_ruinas', P)


# ---------- pirámide ----------
CIMA = 21.5; PEND = CIMA / 18                    # base de 36 m, de x -11 a 25 y de z -25 a 11
def queda(cara, u, y, r):
    """¿Se conserva el sillar? Se quita lo que taparía la pista desde la cámara o desde el aire."""
    d = y / PEND
    if cara == 'n': return True
    if cara == 'o': x = -11 + d; return u < (-10.6 if x < -5 else -10.6 + .95 * (x + 5)) + r
    if cara == 'e': x = 25 - d; return x > 20.6 or u < -10.2 + .95 * (25 - x) + r
    return u > 20.4 + r * .4 and d < 4.2 + r


def piramide():
    """Caparazón de sillares grandes; el borde del corte sale a escalones y se ve su grueso. Un nodo por cara."""
    cx, cz = 7.0, -7.0; dy = .97; nK = int(CIMA / dy); G = 1.0
    for cara, ((ox, oz), (tx, tz)) in dict(oeste=((-1, 0), (0, 1)), este=((1, 0), (0, -1)), sur=((0, 1), (1, 0)), norte=((0, -1), (-1, 0))).items():      # hacia fuera y a lo largo
        P = C.Pieza(); D = P['sillar']; q = {}; i_ = cara[0]; nr = np.array([ox * PEND, 1, oz * PEND]); nr /= np.linalg.norm(nr)
        for k in range(nK + 1):
            y0, y1 = k * dy, min((k + 1) * dy, CIMA); h0, h1 = 18 - y0 / PEND, 18 - y1 / PEND; n = max(1, round(2 * h0 / 2.05)); cor = np.linspace(-1, 1, n + 1)
            if k % 2 and n > 2: cor = np.r_[-1, cor[:-1] + 1 / n, 1]
            for a, b in zip(cor, cor[1:]):
                w = (a + b) / 2 * h0; u = cz + tz * w if i_ in 'oe' else cx + tx * w
                abajo = sum(max(0, min(b * h0, r_ * h0) - max(a * h0, p * h0)) for K, p, r_ in q if K == k - 1)
                # cada sillar apoya más de media pieza en la hilada de abajo
                if queda(i_, u, (y0 + y1) / 2, azar.uniform(-.5, .5)) and (k == 0 or abajo > .52 * (b - a) * h0): q[(k, a, b)] = (y0, y1, h0, h1)
        for (k, a, b), (y0, y1, h0, h1) in q.items():
            f = azar.uniform(0, .09) if i_ != 'n' else 0; pt = lambda s, y, h, e: np.array([cx + ox * h + tx * s * h, y, cz + oz * h + tz * s * h]) + nr * e
            A = [pt(a, y0, h0, f), pt(b, y0, h0, f), pt(b, y1, h1, f), pt(a, y1, h1, f)]; m0 = sum(A) / 4; A = [p + (m0 - p) * (.012 if i_ != 'n' else 0) for p in A]
            vec = lambda kk, s: any(K == kk and p - 1e-6 <= s <= r + 1e-6 for K, p, r in q); tapado = lambda kk: all(vec(kk, a + (b - a) * t) for t in (.03, .25, .5, .75, .97)); c = gris(azar.uniform(.84, 1.08), (1, azar.uniform(.95, 1), azar.uniform(.88, 1)))
            if (k == 3 and i_ == 'o') or (k == 1 and i_ in 'se'):     # zócalo pintado: 30 cm al pie de la hilada
                M = [A[0] + (A[3] - A[0]) * .25, A[1] + (A[2] - A[1]) * .25]; faja(P, [A[0], A[1], M[1], M[0]], .3); A_ = [M[0], M[1], A[2], A[3]]
            else: A_ = A
            P['sillar'].cara(A_, c)
            libres = (k == 0 or not tapado(k - 1), not any(K == k and abs(p - b) < 1e-6 for K, p, r in q), k == nK or not tapado(k + 1), not any(K == k and abs(r - a) < 1e-6 for K, p, r in q))
            dc = [pt(a, y0, h0, -G), pt(b, y0, h0, -G), pt(b, y1, h1, -G), pt(a, y1, h1, -G)]
            if i_ != 'n': P['sillar'].cara([pt(a, y0, h0, -.1), pt(b, y0, h0, -.1), pt(b, y1, h1, -.1), pt(a, y1, h1, -.1)], c * .45)      # tapa las juntas por detrás
            for i, libre in enumerate(libres):
                if i_ == 'n' and not libre: continue      # la cara norte solo se ve por dentro
                p0, p1 = A[i], A[(i + 1) % 4]; e = nr * (-.12 - f); P['sillar'].cara([p1, p0, dc[i], dc[(i + 1) % 4]] if libre else [p1, p0, p0 + e, p1 + e], c * (.85 if libre else .5))
            D.cara(dc[::-1], np.array([.5, .44, .46]) * azar.uniform(.85, 1.1))
        C.nodo(f'nocast_vis_alto_piramide_{cara}', P, dict(pieza=f'piramide_{cara}'), ao=.6)


# ---------- puerta ----------
def torre(P, x0, z0, x1, z1, s):
    """Torre del pilono: talud por fuera y vertical por el lado de la puerta (s: 1, la puerta queda al sur; -1, al norte)."""
    y1 = H0 + 4.7
    def an(t, e):
        """Contorno a la fracción t de la altura, abierto e metros."""
        a, b = (z0 + .3 * t - e, z1 + e * (t >= 1)) if s > 0 else (z0 - e * (t >= 1), z1 - .3 * t + e); x = x0 + .165 * t - e; return [(x, a), (x1 + e, a), (x1 + e, b), (x, b)]
    def tramo(ya, yb, A, B, tipo):
        for j in range(4):
            k = (j + 1) % 4; q = np.array([(A[k][0], ya, A[k][1]), (A[j][0], ya, A[j][1]), (B[j][0], yb, B[j][1]), (B[k][0], yb, B[k][1])], float); L = np.linalg.norm(q[0] - q[1])
            if tipo == 'sillar': P['sillar'].cara(q, gris(1.02)); continue
            if tipo == 'rojo': P['rojo'].cara(q, ROJO * .42); continue
            if tipo == 'faja': faja(P, q, yb - ya); continue
            n = max(2, round(L / .12)); U = np.linspace(0, 1, n + 1)
            for i, (u, v) in enumerate(zip(U, U[1:])):
                t = ('rojo', 'labra', 'turquesa', 'labra')[i % 4]
                P[t].cara([q[0] + (q[1] - q[0]) * u, q[0] + (q[1] - q[0]) * v, q[3] + (q[2] - q[3]) * v, q[3] + (q[2] - q[3]) * u], PINTA[t] * .62 if t in PINTA else gris(1.0))
    fr = lambda y: max(0, (y - H0) / 4.7); niv = [H0 - 1.2, H0 + .2, H0 + .48, H0 + 1.7, H0 + 2.7, H0 + 3.7, y1 - .3, y1]
    for i, (a, b) in enumerate(zip(niv, niv[1:])):
        tramo(a, b, an(fr(a) * .9999, 0), an(fr(b) * .9999, 0), 'rojo' if i == 0 else 'faja' if i in (1, 6) else 'sillar')
    for a, b, e, f in ((0, .25, 0, .04), (.25, .45, .04, .13), (.45, .6, .13, .3)): tramo(y1 + a, y1 + b, an(1, e), an(1, f), 'gola')       # caveto con listas de color
    r = an(1, .34); P['sillar'].caja(r[0][0], y1 + .59, r[0][1], r[2][0], y1 + .82, r[2][1], gris(1.05))


def puerta():
    x0, x1, zn, zs = -11.24, -8.85, ZG - T.PUERTA['hw'] + .15, ZG + T.PUERTA['hw'] - .15
    for a, b, s in ((zn - 2.95, zn, 1), (zs, zs + 2.95, -1)):
        P = C.Pieza(); torre(P, x0, a, x1, b, s)
        for i in range(3): pon(P, Z.friso(.56, .98, 2 - i), (x0 + .02, H0 + .08 + i, zn - .3 if s > 0 else zs + .3), -PI / 2)      # jamba con relieves
        fuera, dentro = (a + .1, b - .1) if s > 0 else (b - .1, a + .1); tapa('torre', P, (x0 + .2, fuera), (x1 - .2, dentro), 5.5, 1.35)
    P = C.Pieza(); y = H0 + 3.12                  # dintel: entra 2 cm en las torres
    P['sillar'].caja(x0, y, zn - .02, x1, y + 1.55, zs + .02, gris(1.0)); P['labra'].caja(x0 - .06, y - .02, zn - .62, x0 + .16, y + .1, zs + .62, gris(1.08))
    pon(P, Z.friso(2.7, .55, 2), (x0 + .02, y + .1, ZG), -PI / 2)
    pl = C.Plano((x0, zn - .7), (x0, zs + .7)); U = np.linspace(0, pl.L, 25)
    for i, (a, b) in enumerate(zip(U, U[1:])):
        t = ('lapis', 'labra', 'turquesa', 'labra')[i % 4]; pl.perfil(P[t], a, b, [(-.12, y + .68), (.1, y + .68), (.12, y + .95), (.22, y + 1.35), (.36, y + 1.5), (-.12, y + 1.5)], PINTA[t] * .7 if t in PINTA else gris(1.0), tapas=i in (0, 23))
    pl.perfil(P['labra'], -.06, pl.L + .06, [(-.12, y + 1.49), (.4, y + 1.49), (.42, y + 1.68), (-.12, y + 1.68)], gris(1.1))
    pon(P, Z.escarabajo_alado(2.3), (x0 - .2, y + .5, ZG), -PI / 2); C.nodo('vis_puerta_dintel', P)
    P = C.Pieza(); z = zs + 2.6                   # muro roto que baja hacia el sur, detrás de la torre
    for i, h in enumerate((3.4, 2.5, 1.5, .7)):
        a, b = z + i * .62, z + (i + 1) * .62; sillares(P['sillar'], x0 + .25, a, x1 - .1, b - .01, H0, h, .5, 0, .5)
    tapa('torre', P, (x0 + .3, z), (x1, z + 2.4), 3.6, 1.2)


def patio():
    for s in (-1, 1):
        x, z = -14.9, ZG + s * 2.3; P = C.Pieza(); pon(P, Z.chacal(), (x, al(x, z) - .06, z), -PI / 2); tapa('patio', P, (x - 1.1, z - .3), (x + 1.1, z + .3), 2.2, .55)
        x, z = -12.5, ZG + s * 2.55; P = C.Pieza(); brasero(P, x, al(x, z) - .05, z); tapa('patio', P, (x - .3, z - .3), (x + .3, z + .3), 1.3, .5)
    m = C.Malla('labra')                          # losas sueltas medio enterradas junto a la salida
    for x, z in ((-21.7, -6.1), (-21.9, -7.6), (-22.9, -6.7), (-23.1, -8.1), (-24.0, -7.3), (-19.9, -4.9), (-18.7, -4.6)):
        g = Polygon([(x + math.cos(a) * azar.uniform(.42, .58), z + math.sin(a) * azar.uniform(.42, .58)) for a in np.arange(6) * math.tau / 6]); m.prisma(g, al(x, z) - .2, al(x, z) + .07, gris(azar.uniform(.8, 1.0)))
    C.nodo('vis_patio_losas', m)


# ---------- galería y sala de las arenas ----------
Z_N, X_E = -9.5, 20.2; ALTO_G, ALTO_S = 5.4, 4.4
def pano(P, pl, y0, top, i, vano=False):
    """Paño de muro con friso (o un vano a oscuras), faja y arquitrabe. y0: suelo en el centro."""
    u1 = pl.L; c = u1 / 2
    if vano:
        H = box(c - .55, y0 - .5, c + .55, y0 + 1.9); pl.panel(P['sillar'], box(0, y0 - .5, u1, top).difference(H), 0, gris(.95), 1.1)
        pl.cantos(P['sillar'], H, -.9, 0, gris(.6), hueco=True); pl.panel(P['oscuro'], H, -.9, Z.OSCURO)
        for a in (c - .8, c + .55): pl.caja(P['labra'], a, y0 - .1, 0, a + .25, y0 + 1.9, .12, gris(1.08))
        pl.caja(P['labra'], c - .95, y0 + 1.9, 0, c + .95, y0 + 2.25, .2, gris(1.1)); banda(P, pl, c - .75, c + .75, y0 + 1.99, .15, .22)
    else:
        pl.rect(P['sillar'], 0, y0 - .8, u1, top, 0, gris(.97), 1.1); pon(P, Z.friso(u1 - .95, min(1.5, top - y0 - 1.6), i), pl.P(c, y0 + .5, 0), math.atan2(pl.n[0], pl.n[2]))
        pl.caja(P['rojo'], 0, y0 - .5, 0, u1, y0 + .3, .03, ROJO * .5, sin='id'); pl.caja(P['oro'], 0, y0 + .3, 0, u1, y0 + .34, .04, Z.ORO * .8, sin='id')
    banda(P, pl, 0, u1, top - .78, .3, .05); cornisa(P, pl, 0, u1, top - .4)


def muro_norte():
    X = [-8.8, -5.9, -2.95, 0.0, 2.95, 5.9, 8.75, 11.6, 14.45, 17.3, 20.2]
    for i, (a, b) in enumerate(zip(X, X[1:])):
        P = C.Pieza(); y = float(hx((a + b) / 2)); t = ALTO_G if a < 5.8 else ALTO_S; pano(P, C.Plano((a, Z_N), (b, Z_N)), y, t, i, i == 7)
        x = a + (.34 if i in (0, 5) else 0); ya = float(hx(x)); pon(P, Z.columna(t - .38 - ya + .06, .25), (x, ya - .05, Z_N + .36))
        if i in (0, 2, 4, 6, 8, 9): x = (a + b) / 2 + .1; brasero(P, x, float(hx(x)) - .05, Z_N + .47, .82, i > 4)
        tapa('norte', P, (a, Z_N), (b, Z_N), t - y, .12, (0, 1))
    P = C.Pieza(); m = P['losa']; c = tuple(gris(.62, (1, .95, .95)))      # macizo de detrás y el escalón entre sus dos alturas
    C.suelo(m, box(-6.0, -20, 5.9, Z_N + .02), ALTO_G - .01, 2, 2, c); C.suelo(m, box(5.9, -21, 20.6, Z_N + .02), ALTO_S - .01, 2, 2, c)
    pl = C.Plano((5.9, Z_N + .5), (5.9, -20)); pl.rect(P['sillar'], 0, ALTO_S - .05, pl.L, ALTO_G, 0, gris(.8), 1.5)
    P['sillar'].caja(-8.9, 1.0, -10.95, -5.9, ALTO_G - .02, Z_N - .02, gris(.75)); C.nodo('vis_macizo_norte', P)


def muro_este():
    Zs = [-9.5, -6.6, -3.7, -.8, 2.1]
    for i, (a, b) in enumerate(zip(Zs, Zs[1:])):
        P = C.Pieza(); pano(P, C.Plano((X_E, a), (X_E, b)), 0, ALTO_S, i + 1, i == 2)
        if i: pon(P, Z.columna(ALTO_S - .35, .25), (X_E - .36, -.05, a))
        if i in (1, 3): brasero(P, X_E - .5, -.05, (a + b) / 2, .82, True)
        tapa('este', P, (X_E, a), (X_E, b), ALTO_S, .12, (-1, 0))
    P = C.Pieza(); pon(P, Z.columna(ALTO_S - .35, .25), (X_E - .36, -.05, 2.1))     # se deshace hacia el sur
    for i, h in enumerate((4.3, 3.5, 2.6, 1.7, .9)): sillares(P['sillar'], X_E, 2.1 + i * .95, X_E + .75, 3.04 + i * .95, 0, h, .55, .03)
    tapa('este', P, (X_E + .3, 2.1), (X_E + .3, 6.8), 4.3, .4)
    P = C.Pieza(); U = np.linspace(8.3, X_E + .7, 15)                               # murete sur de la sala, bajo
    for a, b in zip(U, U[1:]): P['sillar'].caja(a + .008, -.8, 6.75, b - .008, azar.uniform(.2, .34), 7.2, gris(azar.uniform(.86, 1.05)))
    for x, z, s, e in ((12.4, 6.35, 3, 1.0), (18.9, 5.9, 5, 1.2), (19.3, -8.3, 6, .9), (19.2, -1.9, 1, .9)): pon(P, Z.cascote(s), (x, -.04, z), azar.uniform(0, 6), e)
    C.nodo('vis_sala_murete', P)


def columnas():
    for x, z in T.COLUMNAS:
        P = C.Pieza(); pon(P, Z.columna(2.35, T.R_COLUMNA + .005), (x, float(hx(x)) - .06, z)); tapa('columna', P, (x + .06, z - .28), (x - .06, z + .28), 2.3, .34)


# ---------- corredor, explanada y cobra ----------
def corredor():
    """Muro de nichos al norte del corredor: dos paños, a los lados de la guía del segundo bloque."""
    for a, b, ej in ((1.25, 3.2, (.98,)), (5.2, 7.62, (.7, 1.72))):
        P = C.Pieza(); pl = C.Plano((a, 2.56), (b, 2.56)); H = unary_union([C.medio(c, .28, .62, .78) for c in ej]); m = P['sillar']
        pl.panel(m, box(0, -.4, pl.L, 1.5).difference(H), 0, gris(1.0), .8); pl.cantos(m, H, -.2, 0, gris(.7), hueco=True); pl.panel(m, H, -.2, gris(.45), .8)
        for c in ej: pl.bulto(P['labra'], C.medio(c, .28, .82, .78).difference(H), 0, .05, gris(1.08)); pon(P, Z.vasija(), pl.P(c, .27, -.06), 0, .5)
        q = C.Plano((b, 2.24), (a, 2.24)); q.rect(m, 0, -.4, q.L, 1.5, 0, gris(.95), .8)
        m.cara([(a, -.4, 2.24), (a, -.4, 2.56), (a, 1.5, 2.56), (a, 1.5, 2.24)], gris(.95)); m.cara([(b, 1.5, 2.24), (b, 1.5, 2.56), (b, -.4, 2.56), (b, -.4, 2.24)], gris(.95))
        U = np.linspace(a - .03, b, 3 if len(ej) < 2 else 4)
        for u, v in zip(U, U[1:]): P['sillar'].caja(u, 1.48, 2.18, v - .01, 1.5 + azar.uniform(.16, .28), 2.6, gris(azar.uniform(.92, 1.1)))
        tapa('nichos', P, (a, 2.4), (b, 2.4), 1.7, .22)
    P = C.Pieza(); brasero(P, -1.55, -.05, 1.3, .8, True); brasero(P, .35, -.05, 1.3, .8, True)
    for x, z, s in ((-.6, 1.05, 2), (7.35, 7.5, 4), (4.1, 7.2, 0)): pon(P, Z.cascote(s), (x, -.05, z), azar.uniform(0, 6), .8)
    C.nodo('vis_explanada', P); m = C.Malla('sillar')      # murete bajo entre las dos guías del sur
    for a, b, h in ((2.65, 3.6, .42), (3.6, 4.7, .3), (4.7, 5.75, .46)): m.caja(a, -.3, 7.45, b - .01, h, 7.85, gris(azar.uniform(.86, 1.05)))
    C.nodo('vis_corredor_murete', m)


def cobra():
    P = C.Pieza(); x, z = T.BOCA[0] - .1, T.BOCA[1]; pon(P, Z.cobra(), (x, -.02, z), PI / 2)
    for m in P.values():                          # el cuerpo no pisa el puente
        for p in m.p: p[..., 2] = np.where(p[..., 1] < 1.0, np.maximum(p[..., 2], ZP + T.HW_PUENTE + .03), p[..., 2])
    for dx, dz, r, h in ((-2.4, -.42, .7, 1.35), (-2.5, .45, .78, 1.6), (-2.36, .02, .68, 2.2)): penasco(P['arena'], x + dx, z + dz, r, r, -1.5, h, 1.15)      # la espalda, contra la roca, sin entrar en el túnel (x > -5,2)
    C.luz(x - .5, .9, z, 1.4, 1.2, (1, .6, .15)); tapa('cobra', P, (x - 1.5, z - 1.2), (x + 1.2, z + 1.2), 3.2, .9)


# ---------- cámara y tesoro ----------
R = 5.0
def camara():
    A = np.radians(np.linspace(-235, -66, 9)); E = lambda r, a: (HX + r * math.cos(a), HZ + r * math.sin(a)); tops = [1.25, 2.3, 3.3, 3.3, 3.4, 3.3, 3.35, 3.0]
    for i, (a, b, t) in enumerate(zip(A, A[1:], tops)):
        # visto desde dentro, a queda a la izquierda
        P = C.Pieza(); p, q, po, qo = E(R, a), E(R, b), E(R + .55, a), E(R + .55, b); pl, ex, m = C.Plano(p, q), C.Plano(qo, po), P['sillar']
        pl.rect(m, 0, -.5, pl.L, t, 0, gris(1.0), .95); ex.rect(m, 0, -.8, ex.L, t, 0, gris(.95), 1.1)
        if i == 0 or tops[i - 1] < t: m.cara([(po[0], -.5, po[1]), (p[0], -.5, p[1]), (p[0], t, p[1]), (po[0], t, po[1])], gris(.9))
        if i == 7 or tops[i + 1] < t: m.cara([(q[0], -.5, q[1]), (qo[0], -.5, qo[1]), (qo[0], t, qo[1]), (q[0], t, q[1])], gris(.9))
        for k in range(2):                       # remate de piedras desiguales
            u, v = a + (b - a) * (k / 2 + .006), a + (b - a) * ((k + 1) / 2 - .006); g = Polygon([E(R - .07, u), E(R + .62, u), E(R + .62, v), E(R - .07, v)]); c = gris(azar.uniform(.9, 1.08))
            P['sillar'].prisma(g, t - .03, t + azar.uniform(.12, .42), c); P['sillar'].poligono(g, t - .03, c * .7, abajo=True)
        pl.caja(P['rojo'], 0, -.4, 0, pl.L, .34, .03, ROJO * .5, sin='id'); banda(P, pl, 0, pl.L, .4, .34, .04)
        if t > 2: pon(P, Z.friso(pl.L - .55, min(1.35, t - 1.35), i), pl.P(pl.L / 2, .98, 0), math.atan2(pl.n[0], pl.n[2]))
        if i > 1: c = E(R - .52, a); Q = C.Pieza(); pon(Q, Z.columna(min(t, tops[i - 1]) - HONDO, .24), (c[0], HONDO - .02, c[1])); d = (.28 * math.sin(a), -.28 * math.cos(a)); tapa('camara', Q, (c[0] - d[0], c[1] - d[1]), (c[0] + d[0], c[1] + d[1]), min(t, tops[i - 1]), .75)      # aparte: se aclara con la cámara pegada
        if i == 7: P['sillar'].caja(-11.2, -.5, -1.95, -10.45, 3.2, -1.3, gris(.95))      # machón: cierra contra el corte del abismo
        tapa('camara', P, E(R + .27, a), E(R + .27, b), t + .3, .3)
    P = C.Pieza(); s = T.SARCOFAGO; x, z = (s[0] + s[2]) / 2, (s[1] + s[3]) / 2; pon(P, Z.sarcofago(), (x, HONDO - .01, z + .1)); tapa('camara', P, (x - 1.1, z), (x + 1.1, z), 1.3, .6)
    P = C.Pieza()
    for x, z, e in ((-15.75, .55, .8), (-16.7, 5.0, .85), (-11.25, -.25, .7), (-11.33, 6.45, .62)): brasero(P, x, HONDO - .02, z, e, True)
    C.nodo('vis_camara_braseros', P); C.luz(HX, 3.0, HZ - 1.2, 3.8, 1.9, (1, .86, .62)); P = C.Pieza()
    for x0, x1, h in ((-16.05, -15.1, .55), (-15.1, -14.1, .4), (-11.9, -10.95, .42)): P['sillar'].caja(x0, -.5, 7.45, x1 - .01, h, 7.8, gris(azar.uniform(.9, 1.05)))      # bajo: por ahí mira la cámara
    C.nodo('vis_camara_murete', P)


def tesoro():
    x0, z0, x1, z1 = -16.1, 7.6, -10.0, 11.5
    def ruina(a, b, hs, g=.42):
        """Muro de sillares a escalones entre dos puntos."""
        P = C.Pieza(); a, b = np.array(a, float), np.array(b, float); U = np.linspace(0, 1, len(hs) + 1); d = (b - a) / np.linalg.norm(b - a); n = np.array([-d[1], d[0]]) * g / 2
        for u, v, h in zip(U, U[1:], hs):
            k = max(1, round(h / .45)); p, q = a + (b - a) * u + d * .005, a + (b - a) * v - d * .005
            for j in range(k):
                e = n * azar.uniform(.92, 1.06); P['sillar'].prisma(Polygon([p - e, p + e, q + e, q - e]), -.6 if j == 0 else h * j / k, h * (j + 1) / k - .008, gris(azar.uniform(.86, 1.06)))
        tapa('tesoro', P, tuple(a), tuple(b), max(hs), .22)
    ruina((x0, z0 + .2), (x0, z1), (2.6, 2.2, 1.6, 1.1, .6)); ruina((x1, 8.4), (x1, z1), (1.7, 1.3, .8, .5)); ruina((x0 - .2, z1), (x1 + .2, z1), (.42, .3, .38, .26, .3, .4, .5))
    P = C.Pieza()
    for x, z, r, s in ((-15.2, 9.1, .72, 1), (-15.05, 10.6, .62, 2), (-10.95, 9.35, .62, 3), (-10.85, 10.75, .55, 4)): pon(P, Z.monton_oro(r, s), (x, -.05, z), azar.uniform(0, 6))
    for x, z, ry, ab, e in ((-14.85, 8.1, .25, True, .85), (-11.0, 8.55, -.35, True, .8), (-14.65, 9.9, 1.2, False, .7)): pon(P, Z.cofre(ab), (x, -.04, z), ry, e)
    for x, z, e in ((-15.65, 8.35, .9), (-15.6, 9.95, .7), (-11.45, 10.1, .65), (-10.5, 10.05, .8)): pon(P, Z.vasija(), (x, -.04, z), azar.uniform(0, 6), e)
    C.nodo('vis_tesoro', P); C.luz(-14.7, 1.9, 9.6, 2.6, 3.2, (1, .74, .34)); C.luz(-11.1, 1.9, 9.6, 2.4, 3.2, (1, .74, .34))      # el oro alumbra su sala
