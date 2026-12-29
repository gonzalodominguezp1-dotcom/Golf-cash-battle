"""La fachada sur: porche, puertas, ventanas encendidas, hastial con ojo, dos torres torcidas, tejados y chimeneas."""
import math

import numpy as np
from shapely.geometry import box

from casa_base import Sala, Tramo, lin

Z = -1.75                                 # plano de la fachada
CORTE = 2.45
TABLA, TRIM, OSCURO = 0xa49cc4, 0xf0e4f0, 0x5c5078
CALIDA = 0xffc860
TEJA = 0x8c78b8


def _torre(C, F, k, cx, r, alto, inclina, rnd, ventanas):
    ang = np.arange(9) * math.pi / 4
    q = [(cx - r * math.cos(t), Z + r * math.sin(t)) for t in ang]
    alta = Sala(); alta.amb, alta.luces = F.amb, F.luces
    for i in range(8):
        sur = i < 4
        if sur:                                                       # pie: se transparenta con la pared
            t = Tramo(F, k, q[i], q[i + 1], CORTE, fuera=0, h=2.45)
            t.tablas(.5, CORTE, TABLA); t.caja('liso', 0, -.05, 0, t.L, .5, .09, 0xa8a0b0, 'bid')
            t.caja('liso', 0, CORTE - .1, 0, t.L, CORTE - .001, .1, TRIM, 'id')
            if i in (1, 2):
                t.ventana(t.L / 2, .62, .95, 2.2, CALIDA, TRIM, .04, punta=False)
            for u in (0, t.L):
                t.caja('liso', u - .06, .5, 0, u + .06, CORTE, .08, TRIM, 'ab')
        t = Tramo(alta, 0, q[i], q[i + 1], CORTE, fuera=0, solo_alto=True)
        y0 = CORTE if sur else 4.5
        t.tablas(y0, alto, TABLA)
        for u in (0, t.L):
            t.caja('liso', u - .06, y0, 0, u + .06, alto, .08, TRIM, 'ab')
        for y in (4.55, alto - .2):
            t.caja('liso', -.05, y, 0, t.L + .05, y + .2, .16, TRIM)
        n = 3
        for j in range(n):                                            # ménsulas
            u = t.L * (j + .5) / n
            t.caja('liso', u - .05, alto - .45, 0, u + .05, alto - .2, .2, OSCURO)
        if sur and ventanas[i]:
            t.ventana(t.L / 2, .56, 3.0, 4.0, CALIDA, TRIM, .04)
            t.ventana(t.L / 2, .56, 5.2, alto - 1.15, CALIDA, TRIM, .04)
    alta.alta('teja').torno([(r + .5, alto - .06), (r + .12, alto + .55), (r * .72, alto + 1.4), (r * .42, alto + 2.6), (r * .16, alto + 3.9), (.02, alto + 4.7)], 8, (cx, 0, Z), TEJA)
    alta.alta('liso').torno([(r * .9, alto - .05), (r + .5, alto - .05)][::-1], 8, (cx, 0, Z), OSCURO)
    m = alta.alta('liso')
    m.torno([(.0, alto + 4.5), (.13, alto + 4.65), (.13, alto + 4.8), (.03, alto + 4.95), (.02, alto + 5.5), (0, alto + 5.55)], 8, (cx, 0, Z), 0xe0b050)
    m.cara([(cx - .3, alto + 5.15, Z), (cx + .35, alto + 5.15, Z), (cx + .1, alto + 5.4, Z)], 0xe0b050)
    for tipo, a in alta.alto.items():                                 # se tuerce hacia arriba
        for p in a.p:
            h = np.clip(p[..., 1] - CORTE, 0, None)
            p[..., 0] += inclina * h + inclina * .09 * h ** 2
        F.alta(tipo).mete(a)


def _faldon(m, a, b, c, d, col, n=14, k=5, hunde=.0):
    """Faldón de tejado a-b (alero) a c-d (cumbrera sobre b y a), con la cumbrera vencida."""
    a, b, c, d = (np.array(p, float) for p in (a, b, c, d))
    def P(i, j):
        s, t = i / n, j / k
        q = (a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + c * s) * t
        q[1] -= hunde * math.sin(math.pi * s) * t + .22 * math.sin(math.pi * t)
        return q
    for i in range(n):
        for j in range(k):
            v = 1 + .12 * math.sin(i * 5.1 + j * 3.7)
            m.cara([P(i, j), P(i + 1, j), P(i + 1, j + 1)], lin(col) * v); m.cara([P(i, j), P(i + 1, j + 1), P(i, j + 1)], lin(col) * v)


def _puas(t, p, q, largo=.22, paso=.24, w=.0, col=TRIM):
    """Festón de picos colgando de la línea p-q (u, v)."""
    p, q = np.array(p, float), np.array(q, float)
    n = max(1, round(np.linalg.norm(q - p) / paso))
    for i in range(n):
        a, b = p + (q - p) * i / n, p + (q - p) * (i + 1) / n
        if a[0] > b[0]:
            a, b = b, a
        t.poli('liso', [tuple((a + b) / 2 - [0, largo]), tuple(b), tuple(a)], w, col)


def construye(C, rnd):
    F = Sala(0xd8dcff, .85)
    # ---------- paños bajos y altos ----------
    CAL = 5.2
    def pano(k, x0, x1, ventanas):
        t = Tramo(F, k, (x0, Z), (x1, Z), CORTE, fuera=0, h=2.45)
        t.tablas(.5, CAL, TABLA)
        for i, u in enumerate(np.arange(0, t.L - .01, .5)):            # zócalo de piedra
            t.caja('liso', u + .01, -.05, 0, min(u + .49, t.L), .5, .1 + .03 * (i % 2), lin(0xb0a8b8) * (1 - .15 * (i * 7 % 3)), 'b')
        t.caja('liso', 0, 2.5, 0, t.L, 2.66, .12, TRIM, 'id')
        t.caja('liso', 0, CAL - .3, 0, t.L, CAL, .16, TRIM, 'id')
        for u in np.arange(.3, t.L, .6):
            t.caja('liso', u - .05, CAL - .55, 0, u + .05, CAL - .3, .2, OSCURO)
        for x in ventanas:
            u = x - x0
            t.ventana(u, .85, .95, 2.3, CALIDA, TRIM, .05, punta=False)
            t.ventana(u, .8, 3.0, 4.0, CALIDA, TRIM, .05)
            for l in (-1, 1):                                         # contraventanas, alguna descolgada
                g = rnd.choice([0, 0, .12, -.1]); a, c = u + l * .68, 3.5
                R = lambda x, y: (a + x * math.cos(g) - y * math.sin(g), c + x * math.sin(g) + y * math.cos(g))
                t.poli('liso', [R(-.17, -.5), R(.17, -.5), R(.17, .5), R(-.17, .5)], .11, 0x4e6a70, .04)
                for s in np.arange(-.4, .4, .13):
                    t.poli('liso', [R(-.12, s), R(.12, s), R(.12, s + .06), R(-.12, s + .06)], .118, 0x80a0a4)
            F.luz(x, 1.7, Z + .6, 1.4, .75); F.luz(x, 3.6, Z + .6, 1.3, .6)
        return t
    F.luz(-9.8, 1.7, Z + 2.4, 1.6, .7); F.luz(9.7, 1.7, Z + 2.2, 1.5, .7); F.luz(-9.8, 6, Z + 2.6, 1.8, .5); F.luz(9.7, 5.6, Z + 2.4, 1.6, .5)
    pano(30, -12.3, P0 := -1.85, (-6.9, -5.1, -3.2)); pano(31, 1.05, 12.3, (2.6, 4.7, 6.8))
    t = Tramo(F, 0, (P0, Z), (1.05, Z), CORTE, fuera=0, solo_alto=True)
    t.tablas(3.2, CAL, TABLA)
    # montante de la puerta en abanico
    u = 1.45
    t.poli('luz', [(u + 1.45 * math.cos(a), 2.55 + .62 * math.sin(a)) for a in np.linspace(0, math.pi, 13)], .0, 0xffb848)
    for a in np.linspace(0, math.pi, 7):
        d = np.array([1.42 * math.cos(a), .6 * math.sin(a)]); n = np.array([-d[1], d[0]]) / np.linalg.norm(d) * .025; o = np.array([u, 2.55])
        t.poli('liso', [tuple(o - n), tuple(o + d - n), tuple(o + d + n), tuple(o + n)], .05, OSCURO)
    t.caja('liso', 0, 2.45, -.05, t.L, 2.57, .1, TRIM)
    F.luz(-.4, 2.4, Z + .8, 1.8, 1.0)
    # ---------- puertas abiertas y porche ----------
    m = F.grupos.setdefault(32, dict(m={}, a=np.array([-2.4, Z]), b=np.array([1.6, Z]), h=2.45))['m'].setdefault('liso', C.malla('liso'))
    for l in (-1, 1):
        x = -.4 + l * 1.46
        for x0, x1 in ((x, x + l * .06),):
            m.caja(min(x0, x1), .4, Z + .02, max(x0, x1), 2.42, Z + 1.2, 0xb84848)
        for zc in (Z + .33, Z + .89):
            for y0, y1 in ((.6, 1.25), (1.4, 2.25)):
                m.caja(x - .03 if l > 0 else x, y0, zc - .19, x if l > 0 else x + .03, y1, zc + .19, 0xe07058)
        m.caja(x - .07 if l > 0 else x, 1.28, Z + 1.0, x if l > 0 else x + .07, 1.36, Z + 1.08, 0xf0c050)
    up = F.alta('liso')
    for x in (-2.25, 1.45):
        for z in (.3, Z + .25):
            base = [(.27, -.05), (.27, .35), (.21, .42), (.15, .5), (.17, 1.4), (.14, CORTE)]
            m.torno(base, 10, (x, 0, z), 0xd8cce0); m.poligono(box(x - .14, z - .14, x + .14, z + .14), CORTE - .001, OSCURO)
            up.torno([(.14, CORTE), (.14, 2.6), (.26, 2.75), (.26, 2.8)], 10, (x, 0, z), 0xd8cce0)
    up.caja(-2.6, 2.8, Z, 1.8, 3.05, .55, TRIM)
    up.caja(-2.45, 2.72, Z + .1, 1.65, 2.8, .45, OSCURO, 'a')
    t = Tramo(F, 0, (-2.75, .56), (1.95, .56), CORTE, fuera=0, solo_alto=True)
    t.poli('liso', [(.15, 3.05), (4.55, 3.05), (2.35, 4.35)], 0, TABLA)
    t.disco('luz', 2.35, 3.52, .27, .27, .03, CALIDA, 12); t.disco('liso', 2.35, 3.52, .09, .27, .04, 0x201018, 8)
    _puas(t, (.1, 2.82), (4.6, 2.82), .2, .22, .03)
    for a, b in (((0, 3.0), (2.35, 4.42)), ((4.7, 3.0), (2.35, 4.42))):
        p = [a, (a[0], a[1] + .16), (b[0], b[1] + .16), b]
        t.poli('liso', p if a[0] > b[0] else p[::-1], .06, TRIM, .12)
    te = F.alta('teja')
    _faldon(te, (-2.85, 3.1, Z), (-2.85, 3.1, .68), (-.4, 4.62, .68), (-.4, 4.62, Z), TEJA, 3, 2)
    _faldon(te, (2.05, 3.1, .68), (2.05, 3.1, Z), (-.4, 4.62, Z), (-.4, 4.62, .68), TEJA, 3, 2)
    for x in (-1.95, 1.15):                                           # faroles del porche
        up.caja(x - .09, 2.46, .1, x + .09, 2.7, .28, 0x302838); F.alta('luz').caja(x - .1, 2.5, .12, x + .1, 2.66, .26, 0xffc050); F.alta('luz').caja(x - .07, 2.5, .09, x + .07, 2.66, .29, 0xffc050)
        F.luz(x, 2.2, .3, 1.7, .9)
        C.fuego(x, 2.6, .3, .16)
    # ---------- hastial central con el ojo ----------
    GZ, y0, y1, cima, a = -1.2, 3.9, 5.5, 10.0, 4.1
    t = Tramo(F, 0, (-.4 - a, GZ), (-.4 + a, GZ), CORTE, fuera=0, solo_alto=True)
    hw = lambda v: (a - a * (1 if v < y1 else max(.02, 1 - (v - y1) / (cima - y1))), a + a * (1 if v < y1 else max(.02, 1 - (v - y1) / (cima - y1))))
    t.tablas(4.75, cima, lin(TABLA) * 1.1, ancho=hw)
    t.caja('liso', -.05, 4.6, -.6, 2 * a + .05, 4.8, .14, TRIM)
    for u in np.arange(.2, 2 * a, .65):
        t.caja('liso', u - .06, 4.3, -.55, u + .06, 4.6, .08, OSCURO)
    _puas(t, (0, 4.6), (2 * a, 4.6), .2, .25, .13)
    for x, h in ((-2.6, 5.9), (1.8, 5.9)):
        t.ventana(x + .4 + a, .75, 5.05, h, CALIDA, TRIM, .05); F.luz(x, 5.5, GZ + .7, 1.4, .8)
    # el ojo: marco, iris, pupila rasgada y párpado
    v = 7.0
    t.disco('liso', a, v, 1.02, 1.02, .1, TRIM, 20, .1); t.disco('luz', a, v, .85, .85, .115, 0xff9a30, 20); t.disco('luz', a, v, .55, .55, .13, 0xffe070, 16)
    C.VIDA['ojo'] = [round(float(q), 3) for q in t.P(a, v, .16)]              # la pupila la mueve el motor
    for i in range(8):
        w = i * math.pi / 4 + math.pi / 8
        d = np.array([math.cos(w), math.sin(w)]); n = np.array([-d[1], d[0]]) * .022; o = np.array([a, v])
        t.poli('liso', [tuple(o + d * .55 - n), tuple(o + d * .88 - n), tuple(o + d * .88 + n), tuple(o + d * .55 + n)], .14, OSCURO)
    t.poli('liso', [(a + .98, v + .12), (a + 1.1, v + .55), (a + .5, v + 1.14), (a - .5, v + 1.14), (a - 1.1, v + .55), (a - .98, v + .12), (a - .4, v + .42), (a, v + .47), (a + .4, v + .42)][::1], .2, OSCURO, .1)
    F.luz(-.4, v, GZ + 1.0, 1.7, .9, 0xffa040)
    for x, l in ((-.4 - a, -1), (-.4 + a, 1)):                         # costados del cuerpo volado
        for z0, z1 in ((GZ - .6, GZ),):
            f = [(x, 4.75, z0), (x, 4.75, z1), (x, y1 + .1, z1), (x, y1 + .1, z0)]
            up.cara(f if l < 0 else f[::-1], TABLA)
    pend = (cima - y1) / a
    e = .55
    for p0, l in (((-e, y1 - e * pend + .12), 1), ((2 * a + e, y1 - e * pend + .12), -1)):
        p1 = (a, cima + .12)
        q = [p0, p1, (p1[0], p1[1] + .32), (p0[0], p0[1] + .32)]
        t.poli('liso', q if l > 0 else q[::-1], .42, TRIM, .12)
        _puas(t, p0, p1, .24, .3, .4)
    zf = GZ + .5
    _faldon(te, (-.4 - a - e, y1 - e * pend + .4, -7), (-.4 - a - e, y1 - e * pend + .4, zf), (-.4, cima + .5, zf), (-.4, cima + .5, -7), TEJA, 5, 5)
    _faldon(te, (-.4 + a + e, y1 - e * pend + .4, zf), (-.4 + a + e, y1 - e * pend + .4, -7), (-.4, cima + .5, -7), (-.4, cima + .5, zf), TEJA, 5, 5)
    up.torno([(0, cima + .3), (.1, cima + .5), (.04, cima + .7), (.02, cima + 1.5), (0, cima + 1.55)], 6, (-.4, 0, zf - .1), 0xe0b050)
    # ---------- tejado grande y cresta ----------
    _faldon(te, (-12.6, CAL - .05, Z + .5), (12.6, CAL - .05, Z + .5), (11.2, 8.7, -6.6), (-11.2, 8.7, -6.6), TEJA, 22, 5, .4)
    _faldon(te, (12.6, CAL - .05, -11.5), (-12.6, CAL - .05, -11.5), (-11.2, 8.7, -6.6), (11.2, 8.7, -6.6), TEJA, 8, 2, .4)
    _faldon(te, (12.6, CAL - .05, Z + .5), (12.6, CAL - .05, -11.5), (11.2, 8.7, -6.6), (11.2, 8.7, -6.6), TEJA, 3, 3)
    _faldon(te, (-12.6, CAL - .05, -11.5), (-12.6, CAL - .05, Z + .5), (-11.2, 8.7, -6.6), (-11.2, 8.7, -6.6), TEJA, 3, 3)
    t = Tramo(F, 0, (-12.6, Z + .5), (12.6, Z + .5), CORTE, fuera=0, solo_alto=True)
    t.caja('liso', 0, CAL - .22, -.5, t.L, CAL - .02, 0, TRIM, 'a'); _puas(t, (0, CAL - .2), (t.L, CAL - .2), .16, .3, .01)
    for x in np.arange(-11, 11.1, .5):                                # crestería de hierro
        y = 8.68 - .4 * math.sin(math.pi * (x + 11.2) / 22.4)
        up.cara([(x - .1, y, -6.6), (x + .1, y, -6.6), (x, y + .5, -6.6)], 0x383048)
    # buhardillas
    for x in (-6.1, 5.6):
        z = -2.7; t = Tramo(F, 0, (x - .7, z), (x + .7, z), CORTE, fuera=0, solo_alto=True)
        t.tablas(5.3, 7.7, TABLA, ancho=lambda v: (0, 1.4) if v < 6.75 else (.7 * (v - 6.75) / .95, 1.4 - .7 * (v - 6.75) / .95))
        t.ventana(.7, .55, 5.95, 6.55, CALIDA, TRIM, .05)
        for l in (-1, 1):
            f = [(x + l * .7, 5.3, z), (x + l * .7, 5.3, z - 2.5), (x + l * .7, 6.8, z - 2.5), (x + l * .7, 6.8, z)]
            up.cara(f if l > 0 else f[::-1], TABLA)
            q = [(x + l * .95, 6.45, z + .25), (x + l * .95, 6.45, z - 3), (x, 7.9, z - 3), (x, 7.9, z + .25)]
            te.cara(q if l > 0 else q[::-1], TEJA)
            p = [(.7 + l * .95, 6.33), (.7, 7.78), (.7, 7.95), (.7 + l * .95, 6.5)]
            t.poli('liso', p if l < 0 else p[::-1], .27, TRIM, .06)
        F.luz(x, 6.3, z + .6, 1.1, .7)
    # chimeneas
    la = F.alta('ladrillo')
    for x, z, h, w in ((-8.0, -5.4, 10.6, .55), (7.2, -5.0, 10.0, .5), (3.9, -6.8, 11.2, .45)):
        la.caja(x - w, 6, z - w, x + w, h, z + w, 0xb87870, 'b'); la.caja(x - w - .12, h - .5, z - w - .12, x + w + .12, h - .25, z + w + .12, 0xd09080); la.caja(x - w - .1, h, z - w - .1, x + w + .1, h + .15, z + w + .1, 0xd09080)
        for l in (-.5, .5):
            up.torno([(.15, h + .15), (.12, h + .6), (.17, h + .68)], 7, (x + l * w, 0, z), 0xc07850)
    # ---------- torres ----------
    _torre(C, F, 33, -9.8, 1.75, 7.4, -.035, rnd, (0, 1, 1, 0))
    _torre(C, F, 34, 9.7, 1.5, 6.6, .045, rnd, (0, 1, 1, 0))
    # ---------- calabazas a los lados de la puerta ----------
    s, br = F.suelos.setdefault(('calabazas', 'liso'), C.malla('liso')), C.malla('luz')
    for x, z, r in ((-2.85, .2, .3), (-3.4, -.25, .22), (2.1, .15, .28), (2.6, -.4, .22)):
        s.torno([(r * .45, -.04), (r * .95, r * .35), (r, r * .8), (r * .75, r * 1.3), (r * .2, r * 1.42), (r * .1, r * 1.4), (r * .08, r * 1.8), (0, r * 1.8)], 10, (x, 0, z), 0xf08830)
        q = lambda a, b: (x + a * r, b * r, z + r * 1.03 - abs(a) * r * .2)
        for l in (-1, 1):
            br.cara([q(l * .32 - .17, .85), q(l * .32 + .17, .85), q(l * .32, 1.15)], 0xffe060)
        br.cara([q(-.5, .6), q(-.25, .4), q(.25, .4), q(.5, .6), q(0, .52)][:4], 0xffe060)
        F.luz(x, .2, z + .5, .7, .6)
    C.nodo('nocast_calabazas_luz', br, 'luz')
    return F
