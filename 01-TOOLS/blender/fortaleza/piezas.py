"""Piezas que se repiten: almenas, ménsulas, contrafuertes, ventanas, rejas, pináculos, gárgolas, cadenas, antorchas..."""
import math

import numpy as np
from shapely.geometry import Polygon, box

import comun as C
from comun import CLARA, HIELO, HIERRO, MADERA, NEGRO, OSCURA, OXIDO, PIEDRA, Pieza, Plano, medio, ojiva


# ---------- hierro ----------
def reja(P, pl, g, w, sep=.2, r=.022, cruces=.55, col=HIERRO, lados=4, marco=True):
    """Barrotes que rellenan un hueco (polígono en u, v del plano pl)."""
    m = P['hierro']
    u0, v0, u1, v1 = g.bounds
    n = max(1, round((u1 - u0) / sep) - 1)
    for i in range(1, n + 1):
        u = u0 + (u1 - u0) * i / (n + 1)
        c = g.intersection(box(u - .004, v0 - 1, u + .004, v1 + 1))
        if not c.is_empty:
            m.barra(pl.P(u, c.bounds[1], w), pl.P(u, c.bounds[3], w), r, col, lados)
    k = max(1, round((v1 - v0) / cruces) - 1)
    for i in range(1, k + 1):
        v = v0 + (v1 - v0) * i / (k + 1)
        c = g.intersection(box(u0 - 1, v - .004, u1 + 1, v + .004))
        if not c.is_empty:
            pl.caja(m, c.bounds[0], v - r * 1.1, w - .01, c.bounds[2], v + r * 1.1, w + r * 1.5, col, 'id')


_eslabon = None


def cadena(P, pts, paso=.165, col=HIERRO, r=.016):
    """Cadena de eslabones por una línea quebrada."""
    global _eslabon
    if _eslabon is None:
        _eslabon = Pieza()
        q = [(.0, .1, 0), (.05, .045, 0), (.05, -.045, 0), (0, -.1, 0), (-.05, -.045, 0), (-.05, .045, 0), (.0, .1, 0)]
        m = _eslabon['hierro']
        for A, B in zip(q, q[1:]):
            m.tubo([A, B], .02, .02, 3, col)
    q = np.asarray(pts, float)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    n = max(1, int(L[-1] / max(paso, .165)))
    for i in range(n):
        s = (i + .5) * L[-1] / n
        k = min(len(q) - 2, int(np.searchsorted(L, s, 'right')) - 1)
        d = (q[k + 1] - q[k]) / (L[k + 1] - L[k])
        c = q[k] + d * (s - L[k])
        e = np.array([1.0, 0, 0]) if abs(d[0]) < .8 else np.array([0, 0, 1.0])
        x = np.cross(d, e); x /= np.linalg.norm(x); z = np.cross(x, d)
        if i % 2:
            x, z = z, -x
        P.pon(_eslabon, c, M=np.stack([x, d, z], 1))


def catenaria(a, b, cae, n=9):
    t = np.linspace(0, 1, n)[:, None]
    q = np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t
    q[:, 1] -= 4 * cae * (t * (1 - t))[:, 0]
    return q


def cesto(P, x, y, z, e=1.0, brasero=False):
    """Cesto de hierro con patas (brasero=True: a media altura y con ascuas)."""
    m = P['hierro']
    h = .34 if brasero else .04
    for i in range(8):
        a = i * math.tau / 8
        f = lambda r, v: (x + math.cos(a) * r * e, y + v * e, z + math.sin(a) * r * e)
        m.tubo([f(.13, h), f(.2, h + .14), f(.22, h + .3), f(.29, h + .44)], .016 * e, .008 * e, 4, HIERRO)
        if brasero and i % 2 == 0:
            m.barra(f(.24, 0), f(.13, h), .018 * e, HIERRO, 4)
    for r, v in ((.17, .06), (.215, .22), (.225, .32)):
        m.torno([(r * e, (h + v) * e), (r * e + .014, (h + v + .02) * e), (r * e, (h + v + .045) * e)], 10, (x, y, z), OXIDO, suave=False)
    m.torno([(0, (h + .02) * e), (.15 * e, (h + .05) * e)], 8, (x, y, z), 0x241f1e)
    m.torno([(.17 * e, (h + .16) * e), (0, (h + .2) * e)], 8, (x, y, z), 0x4a5866 if brasero else 0x241f1e)
    if brasero:
        C.DATOS['braseros'].append(C.r2(x, y + (h + .22) * e, z))
        C.luz(x, y + 1.0 * e, z, 1.5, 1.4, 0xa8d4ff)


def antorcha(P, pl, u, v, e=1.0, dato=True):
    """Antorcha de pared: placa, brazo y jaula. La llama la pone el juego."""
    m = P['hierro']
    pl.bulto(m, Polygon([(u - .05, v - .5), (u, v - .58), (u + .05, v - .5), (u + .05, v), (u, v + .09), (u - .05, v)]), 0, .025, OXIDO)
    m.liston(pl.P(u, v - .42, .02), pl.P(u, v - .2, .2), .03, .03, HIERRO); m.liston(pl.P(u, v - .06, .02), pl.P(u, v - .06, .2), .04, .03, HIERRO)
    m.tubo([pl.P(u, v - .5, .13), pl.P(u, v + .1, .24)], .022, .034, 6, MADERA)
    q = pl.P(u, v + .1, .24)
    for i in range(6):
        a = i * math.tau / 6; f = lambda r, h: q + np.array([math.cos(a) * r, h, math.sin(a) * r])
        m.tubo([f(.03, 0), f(.085, .06), f(.08, .2), f(.12, .3)], .011, .006, 3, HIERRO)
    m.torno([(.09, .06), (.1, .08), (.09, .1)], 8, q, OXIDO); m.torno([(.084, .18), (.094, .2), (.084, .22)], 8, q, OXIDO)
    if dato:
        C.DATOS['antorchas'].append(C.r2(*(q + np.array([0, .16, 0]))))
        C.luz(*(q + pl.n * .35 + np.array([0, .2, 0])), 1.5, 2.2, 0xa8d4ff)


# ---------- cantería ----------
def almenas(P, a, b, y, g=.34, bajo=.42, alto=.5, an=.78, hueco=.55, col=PIEDRA, tapas='', vuelo=.05, saetera=True, lisas=False):
    """Pretil almenado de a hasta b (x, z), de grueso g centrado en la línea, con albardilla a dos aguas."""
    pl = Plano(a, b)
    s, l = P['labra'] if lisas else P['sillar'], P['labra']
    h = g / 2
    n = max(1, round((pl.L + hueco) / (an + hueco)))
    k = (pl.L + hueco) / (n * (an + hueco)); an, hueco = an * k, hueco * k
    trasero = Plano(b, a)
    for f in (pl, trasero):
        f.rect(s, 0, y, f.L, y + bajo, h, col, 1.3)
    u = 0
    for i in range(n):
        u1 = min(pl.L, u + an)
        t = y + bajo + alto * C.azar.uniform(.94, 1.06)
        for f, q0, q1 in ((pl, u, u1), (trasero, pl.L - u1, pl.L - u)):
            f.cara_ = f.rect(s, q0, y + bajo, q1, t, h, col, 1.3)
        for q, sg in ((u, -1), (u1, 1)):                      # cantos
            f = [pl.P(q, y + bajo, -h), pl.P(q, y + bajo, h), pl.P(q, t, h), pl.P(q, t, -h)]
            s.cara(f if sg < 0 else f[::-1], col)
        v = vuelo
        pl.perfil(l, u - v * .6, u1 + v * .6, [(h + v, t), (0, t + .17), (-h - v, t)], C.vario(CLARA, .08), cerrado=False)
        if saetera and an > .6:
            c = (u + u1) / 2
            for f, q in ((pl, c), (trasero, pl.L - c)):
                f.rect(P['hierro'], q - .035, y + bajo - .02, q + .035, t - .1, h + .018, NEGRO)
        if i < n - 1:
            pl.perfil(l, u1, u1 + hueco, [(h + v, y + bajo), (0, y + bajo + .08), (-h - v, y + bajo)], C.vario(CLARA, .08), tapas=False, cerrado=False)
        u = u1 + hueco


def mensulas(P, pl, u0, u1, v, vuela=.3, alto=.62, paso=.8, col=PIEDRA):
    """Ladronera: canecillos con arquillos y, encima, la cornisa que vuela. v: altura de la cornisa."""
    n = max(1, round((u1 - u0) / paso)); p = (u1 - u0) / n
    s, l = P['sillar'], P['labra']
    g = box(u0, v - alto * .52, u1, v)
    for i in range(n):
        c = u0 + (i + .5) * p
        g = g.difference(medio(c, v - alto, p * .62, v - alto * .5, 3))
        q = u0 + i * p
        pl.perfil(P['talla'], q - p * .17, q + p * .17, [(0, v - alto - .1), (vuela * .5, v - alto * .85), (vuela, v - alto * .5), (0, v - alto * .5)], C.vario(col, .1), cerrado=False)
    pl.panel(s, g, vuela, col, 2.2)
    for an in C.partes(g):
        cs = [c for c in np.array(C.shapely.geometry.polygon.orient(an, 1).exterior.coords)]
        for a, b in zip(cs, cs[1:]):
            if min(a[1], b[1]) < v - 1e-3 and not (abs(a[0] - b[0]) < 1e-5 and (abs(a[0] - u0) < 1e-4 or abs(a[0] - u1) < 1e-4)):
                s.cara([pl.P(*a, 0), pl.P(*b, 0), pl.P(*b, vuela), pl.P(*a, vuela)], OSCURA)


def imposta(P, pl, u0, u1, v, sale=.1, h=.14, col=CLARA, tapas=True):
    """Hilada corrida con la cara de arriba en cuesta."""
    pl.perfil(P['labra'], u0, u1, [(0, v), (sale, v + h * .25), (sale, v + h * .6), (0, v + h)], col, tapas=tapas, cerrado=False, paso=2.6)


def contrafuerte(P, pl, u, an, v0, v1, fondo, tramos=3, col=PIEDRA, base=True):
    """Contrafuerte escalonado con vierteaguas en cada retallo."""
    s, l = P['sillar'], P['labra']
    a, b = u - an / 2, u + an / 2
    fr, lat = C.color(col) * 1.22, C.color(col) * .62         # frente claro y costados en sombra: con el tono del muro no se distinguía y lo que lleva parecía flotar
    hs = [v0 + (v1 - v0) * q for q in ([0, .4, .74, 1] if tramos == 3 else [0, .58, 1])]
    ds = [fondo * q for q in ([1, .7, .42] if tramos == 3 else [1, .6])]
    for i, d in enumerate(ds):
        sig = ds[i + 1] if i + 1 < len(ds) else 0
        c = (d - sig) * 1.35
        lo, hi = hs[i], hs[i + 1] - c
        pl.rect(s, a, lo, b, hi, d, fr, 1.6)
        for q, sg in ((a, -1), (b, 1)):
            f = [pl.P(q, lo, 0), pl.P(q, lo, d), pl.P(q, hi, d), pl.P(q, hi, 0)]
            s.cara(f if sg < 0 else f[::-1], lat)
            f = [pl.P(q, hi, sig), pl.P(q, hi, d), pl.P(q, hi + c, sig)]
            s.cara(f if sg < 0 else f[::-1], lat)
            if sig:
                f = [pl.P(q, hi, 0), pl.P(q, hi, sig), pl.P(q, hi + c, sig), pl.P(q, hi + c, 0)]
                s.cara(f if sg < 0 else f[::-1], lat)
        k = .05
        pl.perfil(l, a - k, b + k, [(d + k, hi - .06), (d + k, hi + .03), (sig, hi + c + .05), (sig, hi + c - .02)], C.vario(CLARA, .08))


def pinaculo(P, x, y, z, s=.4, h=2.4, col=PIEDRA, garras=True, aguja=.62):
    """Pináculo: fuste con gabletes, aguja con garras y florón. s: lado; h: alto total."""
    m = P['labra']
    a = s / 2; f = h * (1 - aguja)
    m.caja(x - a * 1.2, y, z - a * 1.2, x + a * 1.2, y + f * .16, z + a * 1.2, col, 'b')
    m.caja(x - a, y + f * .16, z - a, x + a, y + f, z + a, col, 'ba')
    g = s * .62
    for k in range(4):
        R = C.giro(k * math.pi / 2)
        Q = lambda u, v, w: np.array([x, y, z]) + R @ np.array([u, v, w])
        q = [Q(-a * 1.12, f - g * .35, a * 1.1), Q(a * 1.12, f - g * .35, a * 1.1), Q(0, f + g, a * 1.1)]
        m.tri([q], C.vario(CLARA, .1)); m.tri([[q[1], Q(0, f + g, 0), q[2]], [q[0], q[2], Q(0, f + g, 0)]], col)
        m.tri([[Q(-a * .45, f * .3, a + .018), Q(a * .45, f * .3, a + .018), Q(a * .45, f * .8, a + .018)], [Q(-a * .45, f * .3, a + .018), Q(a * .45, f * .8, a + .018), Q(-a * .45, f * .8, a + .018)],
               [Q(-a * .45, f * .8, a + .018), Q(a * .45, f * .8, a + .018), Q(0, f * .98, a + .018)]], OSCURA)
    b, t = a * .86, h - s * .5
    for k in range(4):
        R = C.giro(k * math.pi / 2)
        Q = lambda u, v, w: np.array([x, y, z]) + R @ np.array([u, v, w])
        m.tri([[Q(-b, f, b), Q(b, f, b), Q(.02, t, .02)], [Q(-b, f, b), Q(.02, t, .02), Q(-.02, t, .02)]], C.vario(col, .1))
        if garras:
            for q in (.25, .5, .74):
                e = b * (1 - q) + .01; v = f + (t - f) * q; g = s * .17 * (1.15 - q * .6)
                A, B, D, E = Q(e - g * .3, v - g * .6, e + g * .2), Q(e + g * .2, v - g * .6, e - g * .3), Q(e + g, v + g * .5, e + g), Q(e - g * .1, v + g * .7, e - g * .1)
                P['talla'].tri([[A, B, D], [B, E, D], [E, A, D]], CLARA)
    r = s * .2
    m.torno([(.02, t - .02), (r, t + r * .7), (r * .45, t + r * 1.3), (r * .5, t + r * 1.5), (0, h)], 4, (x, y, z), CLARA, suave=False)


_garg = None


def gargola(P, x, y, z, ry, e=1.0):
    """Gárgola agazapada que asoma: grupa, cuello, cabeza con cuernos y fauces, y alas plegadas. Mira hacia +z antes de girar."""
    global _garg
    if _garg is None:
        _garg = Pieza(); m = _garg['talla']; c = 0x7e8a86
        def tronco(q):              # secciones (z, y, medio ancho, medio alto)
            R = [[(-w, y0 - h, z0), (w, y0 - h, z0), (w * 1.05, y0 + h * .3, z0), (0, y0 + h, z0), (-w * 1.05, y0 + h * .3, z0)] for z0, y0, w, h in q]
            for A, B in zip(R, R[1:]):
                for i in range(5):
                    m.cara([A[i], B[i], B[(i + 1) % 5], A[(i + 1) % 5]][::-1], C.vario(c, .12))
            m.cara(R[-1], c)
        tronco([(-.3, .12, .16, .2), (0, .2, .2, .22), (.3, .22, .15, .17), (.5, .3, .1, .12), (.62, .36, .13, .13), (.8, .36, .1, .1), (.98, .33, .06, .05)])
        m.liston((0, .22, .64), (0, .14, .92), .11, .04, c)
        for s in (-1, 1):
            m.liston((s * .13, .16, .22), (s * .16, -.06, .42), .08, .1, c); m.liston((s * .16, -.06, .4), (s * .15, -.08, .58), .1, .05, c)
            m.liston((s * .17, .1, -.1), (s * .2, -.06, .1), .1, .13, c)
            m.tri([[(s * .05, .44, .62), (s * .11, .42, .66), (s * .16, .64, .5)], [(s * .11, .42, .66), (s * .05, .44, .56), (s * .16, .64, .5)], [(s * .05, .44, .56), (s * .05, .44, .62), (s * .16, .64, .5)]], CLARA)
            w = [(s * .1, .34, .16), (s * .3, .82, -.02), (s * .46, .6, -.28), (s * .4, .34, -.34), (s * .3, .3, -.2), (s * .16, .2, -.16)]
            for f in (w, w[::-1]):
                m.tri([[f[0], f[i], f[i + 1]] for i in range(1, 5)], C.vario(OSCURA, .1))
        m.caja(-.24, -.16, -.4, .24, -.06, .5, PIEDRA, 'n')
        m.cara([(-.2, -.16, .46), (-.2, -.46, -.3), (.2, -.46, -.3), (.2, -.16, .46)], PIEDRA)
        for s in (-1, 1):
            q = [(s * .2, -.16, -.3), (s * .2, -.46, -.3), (s * .2, -.16, .46)]
            m.tri([q if s < 0 else q[::-1]], PIEDRA)
    P.pon(_garg, (x, y, z), ry, e)


def ventana(P, pl, u, v, an, al, w=0.0, fondo=.3, luz=None, barrotes=True, derrame=True, marco=.13, oxido=True, manchas=None):
    """Lo que rodea un hueco ya recortado en la pared: jambas, fondo, marco, barrotes. Devuelve el hueco (para recortarlo)."""
    k = 4 if an > .5 else 2
    g = ojiva(u, v, an, v + al, an * .85, k)
    pl.cantos(P['labra'], g, w - fondo, w, OSCURA, hueco=True)
    if luz is None:
        pl.panel(P['hierro'], g, w - fondo, NEGRO, 9)
    else:
        pl.panel(luz, g, w - fondo, C.color(0xc9deee) * C.azar.uniform(.65, 1.1), 9)
    if marco:
        m = ojiva(u, v, an + 2 * marco, v + al, (an + 2 * marco) * .85, k).difference(g)
        pl.bulto(P['labra'], m.difference(box(u - 9, v - 9, u + 9, v + 1e-3)), w, w + .06, C.vario(CLARA, .08))
        pl.perfil(P['labra'], u - an / 2 - marco * 1.4, u + an / 2 + marco * 1.4, [(w, v - .14), (w + .12, v - .1), (w + .12, v - .05), (w, v + .02)], CLARA, cerrado=False)
    if barrotes:
        reja(P, pl, g, w - .1, sep=max(.13, an / 4), r=.02, cruces=.42)
    if manchas is not None and barrotes and an > .4:
        mancha(manchas, pl, u, v - .1 - an * .75, an * 1.5, an * 1.5, w + .02, C.azar.randrange(2))
    return g


def hueco_ventana(u, v, an, al):
    return ojiva(u, v, an, v + al, an * .85, 4 if an > .5 else 2)


def mancha(m, pl, u, v, an, al, w, k, tono=1.0):
    """Calco con transparencia: 0-1 óxido, 2-3 salitre, 4 musgo, 5-6 escarcha, 7 grieta. (u, v): centro."""
    x, y = k % 4, k // 4
    e = .004
    U0, U1, V0, V1 = x / 4 + e, (x + 1) / 4 - e, y / 2 + e, (y + 1) / 2 - e
    if C.azar.random() < .5:
        U0, U1 = U1, U0
    q = [pl.P(u - an / 2, v - al / 2, w), pl.P(u + an / 2, v - al / 2, w), pl.P(u + an / 2, v + al / 2, w), pl.P(u - an / 2, v + al / 2, w)]
    m.cara(q, np.full(3, tono), uv=[(U0, V0), (U1, V0), (U1, V1), (U0, V1)])


def carambanos(P, pl, u0, u1, v, w, largo=.4, n=None):
    """Hilera de carámbanos que cuelga de un borde."""
    m = P['talla']
    for _ in range(n or max(2, int((u1 - u0) / .12))):
        u, L, r = C.azar.uniform(u0, u1), largo * C.azar.uniform(.3, 1), C.azar.uniform(.02, .042)
        q = [pl.P(u + r * math.cos(t), v, w + r * math.sin(t)) for t in (0, math.tau / 3, 2 * math.tau / 3)]
        p = pl.P(u, v - L, w)
        m.tri([[q[0], q[1], p], [q[1], q[2], p], [q[2], q[0], p]], C.color(HIELO) * C.azar.uniform(.8, 1.15))


def torre(P, x, z, s, y0, y1, talud=.45, ventanas='nseo', manchas=None, pin=2.0, garg=True, luz=None, abajo=-3.0, puerta=None, vuela=.28):
    """Torreón cuadrado con talud, impostas, ventanas con reja, ladronera, almenas, pináculos y gárgolas."""
    a = s / 2
    E = [(x - a, z + a), (x + a, z + a), (x + a, z - a), (x - a, z - a)]
    lados = dict(s=(E[0], E[1]), e=(E[1], E[2]), n=(E[2], E[3]), o=(E[3], E[0]))
    ym = y0 + (y1 - y0) * .62
    for k, (p, q) in lados.items():
        pl = Plano(p, q)
        cara = box(0, abajo, s, y1)
        hs = []
        if k in ventanas:
            hs = [(a, ym + (y1 - ym) * .22, min(.62, s * .2), .55 + (y1 - ym) * .1, True), (a, y0 + (ym - y0) * .55, .16, .55, False)]
            for u, v, an, al, r in hs:
                cara = cara.difference(hueco_ventana(u, v, an, al))
                ventana(P, pl, u, v, an, al, barrotes=r, marco=.12 if r else .08, manchas=manchas if r else None)
        pl.panel(P['sillar'], cara, 0, PIEDRA, 1.15)
        # talud
        b = talud
        f = [pl.P(-b, y0, b), pl.P(s + b, y0, b), pl.P(s, y0 + 3.2, 0), pl.P(0, y0 + 3.2, 0)]
        P['sillar'].cara([(f[0] + f[3]) / 2, (f[1] + f[2]) / 2, f[2], f[3]], PIEDRA); P['sillar'].cara([f[0], f[1], (f[1] + f[2]) / 2, (f[0] + f[3]) / 2], PIEDRA)
        for v in (y0 + 3.2, ym):
            imposta(P, pl, -.09, s + .09, v - .05, tapas=False)
        mensulas(P, pl, -vuela * .3, s + vuela * .3, y1, vuela)
        if manchas is not None:
            mancha(manchas, pl, C.azar.uniform(.3, s - .3), y1 - 1.5, 1.0, 1.7, .02, 2 + C.azar.randrange(2))
            mancha(manchas, pl, C.azar.uniform(.4, s - .4), y0 + 3.9, 1.4, 1.4, .02, 4)
    e = a + vuela
    F = [(x - e, z + e), (x + e, z + e), (x + e, z - e), (x - e, z - e)]
    P['sillar'].cara([(q[0], y1, q[1]) for q in F], OSCURA)
    P['sillar'].caja(x - e + .0, y1 - .001, z - e, x + e, y1 + .02, z + e, PIEDRA, 'ba')
    g = .3
    i = e - g / 2
    Fi = [(x - i, z + i), (x + i, z + i), (x + i, z - i), (x - i, z - i)]
    for k in range(4):
        p, q = Fi[k], Fi[(k + 1) % 4]
        d = np.sign(np.array(q) - p) * .34
        almenas(P, np.array(p) + d, np.array(q) - d, y1, g, .4, .46, .62, .42, saetera=s > 3)
    for q in Fi:
        P['sillar'].caja(q[0] - .24, y1, q[1] - .24, q[0] + .24, y1 + .95, q[1] + .24, PIEDRA, 'b')
        pinaculo(P, q[0], y1 + .95, q[1], .36, pin * .78, aguja=.72, garras=False)
        if garg:
            gargola(P, x + np.sign(q[0] - x) * (e - .1), y1 - .12, z + np.sign(q[1] - z) * (e - .1), math.atan2(q[0] - x, q[1] - z), .72)
    C.DATOS['almenas'].append(C.r2(x, y1 + 2.6, z))
