"""El paciente (original, de dibujo animado, dormido), lo que han olvidado dentro, la camilla y el quirófano."""
import math

import numpy as np
from shapely import contains_xy
from shapely.geometry import Point

import campo as K
import trazado as T
from mallas import Malla, color, gira, mezcla, nodo, ruido, ss

PIEL, PIEL_ROJA, PELO, GORRO, HULE = 0xf0b48e, 0xe58a72, 0xb5531f, 0x5fb4d8, 0x3fa79a
ACERO, OSCURO = 0xbfc9cf, 0x4a565e
HB = (0, 1.5, -28.2); HR = np.array([3.9, 3.0, 4.3])       # cabeza: centro y radios


def en_cara(x, y, fuera=0.0):
    """Punto de la cara: x a la derecha y `y` hacia la coronilla, en radios (mira hacia arriba)."""
    d = np.array([x, math.sqrt(max(0, 1 - x * x - y * y)), -y]); return np.array(HB) + d * (HR + fuera), d


def cabeza():
    p, t, o = Malla(), Malla(), Malla()
    p.bola(HB, HR, lambda D: mezcla(PIEL, PIEL_ROJA, .75 * np.maximum(np.exp(-(((np.abs(D[..., 0]) - .52) / .17) ** 2 + ((D[..., 2] - .08) / .17) ** 2)), 0)), 40)
    p.marca('cabeza'); p.bola((0, .9, -25.2), (2.1, 1.5, 1.75), PIEL, 28); p.marca('cuello')                                   # cuello
    p.bola(en_cara(0, -.62)[0] + [0, -.7, 0], (1.35, .95, 1.1), lambda D: mezcla(PIEL, PIEL_ROJA, .35 * ss(0, 1, D[..., 1])), 22)                      # barbilla
    p.bola(en_cara(0, .02, .45)[0], (.95, .85, 1.0), lambda D: mezcla(PIEL, 0xe2705e, ss(-.4, .8, D[..., 1])), 24)   # nariz
    for s in (-1, 1):
        p.bola(en_cara(s * .17, -.03, .1)[0], (.42, .4, .45), 0xe8957a, 14)
        c = np.array(HB) + [s * 3.95, .2, .1]; p.bola(c, (.45, 1.0, .85), PIEL, 18); p.bola(c + [s * .22, .15, .1], (.3, .6, .5), 0xd98268, 14)       # orejas
        # párpados cerrados con pestañas
        c, d = en_cara(s * .34, .24, .02); p.bola(c, (.78, .42, .62), 0xf6c4a2, 18)
        a = np.linspace(-.95, .95, 9); L = np.array([en_cara(s * .34 + .17 * q, .19 - .05 * (1 - q * q), .33 - .18 * q * q)[0] for q in a]); o.tubo(L, .06, 0x3a2018, 7)
        for q in (1, 3, 5, 7):
            o.tubo([L[q], L[q] + [.12 * (q - 4) / 3, .16, .3]], [.05, .02], 0x3a2018, 6)
        # cejas y bigote: mechones
        a = np.linspace(-1, 1, 8); L = np.array([en_cara(s * (.36 + .2 * q), .46 + .05 * (1 - q * q) + .03 * q, .1)[0] for q in a]); o.tubo(L, .24 * (1 - .6 * np.abs(a) ** 2), PELO, 9)
        for j, (dx, r) in enumerate(((.2, .42), (.36, .4), (.52, .28))):
            u = np.linspace(0, 1, 9); L = np.array([en_cara(s * dx * q * 1.2, -.24 - .05 * j * q + .16 * q ** 3 * (j > 0), .3)[0] for q in u]); o.tubo(L, r * np.sin(np.clip(.25 + u * .8, 0, 1) * math.pi) ** .7 + .03, color(PELO) * (1 - .09 * j), 10)
        for j in range(5):                                                                    # pelo por encima de las orejas
            a = math.pi * (.52 + .1 * j); c = np.array(HB) + [s * 3.55, .1 + .3 * j % .5, -1.1 - .25 * j]; o.bola(c, (.75, .8, .7), color(PELO) * (.85 + .07 * j), 12)
    # boca entreabierta, sonriendo dormido
    u = np.linspace(-1, 1, 11); L = np.array([en_cara(.2 * q, -.44 + .07 * q * q, .02)[0] for q in u]); o.tubo(L, .2 * (1 - .75 * u ** 2), 0x7a2028, 9)
    # gorro de quirófano con lunares
    a = np.linspace(0, math.tau, 45); b = np.linspace(.0, 1.12, 13); A_, B_ = np.meshgrid(a, b, indexing='ij'); D = np.stack([np.sin(B_) * np.cos(A_), np.sin(B_) * np.sin(A_), -np.cos(B_)], -1)
    arr = 1.07 + .022 * np.cos(A_ * 14) * ss(.5, 1.1, B_); G = np.array(HB) + D * HR * arr[..., None]
    t.rejilla(G, mezcla(GORRO, 0xffffff, .12 * np.cos(A_ * 14)), mira='fuera')
    L = np.array(HB) + np.stack([np.sin(1.1) * np.cos(a), np.sin(1.1) * np.sin(a), np.full(45, -np.cos(1.1))], -1) * HR * 1.075; t.tubo(L, .2, 0x3d86b4, 9, tapas=False)
    for i in range(24):
        f = i * 2.39996; e = .2 + .85 * math.sqrt((i + .5) / 24); d = np.array([math.sin(e) * math.cos(f), math.sin(e) * math.sin(f), -math.cos(e)]); t.bola(np.array(HB) + d * HR * 1.075, (.26, .26, .26), 0xeaf8ff, 10)
    # almohada
    t.bola((0, -.1, -29.2), (9.2, 1.9, 6.2), 0xdff1f5, 44, forma=lambda D: (np.abs(D[..., 0]) ** 3.2 + np.abs(D[..., 1]) ** 2.2 + np.abs(D[..., 2]) ** 3.2) ** (-1 / 3.2) * (1 + .02 * np.sin(D[..., 0] * 17)))
    nodo('vis_cabeza_piel', p, 'mate'); nodo('vis_cabeza_tela', t, 'tela'); nodo('vis_cabeza_pelo', o, 'mate')


def brazos():
    p, t = Malla(), Malla()
    for s in (-1, 1):
        eje = np.array(T.suave([(s * 13.5, -20.6), (s * 14.0, -18.2), (s * 14.25, -13), (s * 14.3, -6), (s * 14.1, -1.5)], 3)); n = len(eje); u = np.linspace(0, 1, n)
        q = u < .56; L = np.c_[eje[:, 0], np.full(n, 1.15), eje[:, 1]]; r = np.interp(u, [0, .2, .56, .8, 1], [1.35, 1.85, 1.75, 1.15, .85])
        c = mezcla(0x9fd6c8, 0xb9e8dc, .5 + .5 * np.sin(u * 60)); t.tubo(L[q], r[q] + .04 * np.sin(u[q] * 60), c[q], 18); k = np.where(q)[0][-1]; t.tubo(L[k - 1:k + 1], r[k] + .1, 0xe8f4f8, 18, fin=.25)
        p.tubo(L[~q | (u > .5)], np.interp(u[~q | (u > .5)], [.5, .8, 1], [1.3, 1.1, .82]), PIEL, 16)
        m = np.array([s * 14.1, .95, .3]); p.bola(m, (1.25, .72, 1.45), PIEL, 20)
        for j, (dx, l) in enumerate(((-.85, 1.35), (-.3, 1.65), (.28, 1.55), (.82, 1.2))):
            a = m + [dx, .1, 1.0]; p.tubo([a, a + [dx * .15, .12, l * .5], a + [dx * .2, -.25, l]], [.36, .33, .28], PIEL, 10); p.bola(a + [dx * .2, -.02, l + .06], (.19, .08, .2), 0xfbd9c4, 8)
        a = m + [-s * 1.0, .1, -.3]; p.tubo([a, a + [-s * .55, .05, .6], a + [-s * .6, -.1, 1.2]], [.42, .37, .3], PIEL, 10)
        t.tubo([m + [-1.0, -.1, -1.35], m + [-.6, .72, -1.4], m + [.6, .72, -1.4], m + [1.0, -.1, -1.35]], .13, 0xffffff, 8)      # pulsera del hospital
    t.marca('mangas'); p.marca('brazos'); nodo('vis_brazos', p, 'mate'); nodo('vis_mangas', t, 'tela')


def sueltos():
    """Algodones y píldoras olvidados entre los órganos."""
    m = Malla(); rnd = np.random.default_rng(8)
    for x, z in ((9.7, 13.6), (-9.5, 7.6), (-8.7, 14.6)):
        for _ in range(9):
            d = rnd.normal(0, .26, 2); m.bola((x + d[0], 1.0 + rnd.uniform(0, .3), z + d[1]), rnd.uniform(.2, .36), 0xfbfdff, 12)
    for x, z, g, h in ((-9.7, 4.6, 1.2, 0xe23b32), (3.0, 10.9, .3, 0x35b06a), (-3.4, 10.85, 2.9, 0x2f86d8)):
        d = np.array([math.cos(g), 0, math.sin(g)]) * .32; q = np.array([x, 1.08, z]); m.tubo([q, q + d], .2, h, 14); m.tubo([q - d, q - d * .02], .2, 0xfafafa, 14)
    m.marca('algodones'); nodo('vis_algodon', m, 'mate')
    q = np.concatenate(m.p); q = q[q[:, 1] > .9]; w = contains_xy(T.suelo.buffer(-.12), q[:, 0], q[:, 2]); assert not w.any(), f'algodón en la pista {q[w][:3]}'


def T_curva(L):
    L = np.array(L, float); s = np.linspace(0, 1, len(L)); u = np.linspace(0, 1, 14); o = np.stack([np.interp(u, s, L[:, k]) for k in range(3)], 1)
    for _ in range(3):
        o[1:-1] = (o[:-2] + 2 * o[1:-1] + o[2:]) / 4
    return o


def camilla():
    m, a, t = Malla(), Malla(), Malla()
    x, z0, z1 = 16.6, -36.5, 36.5; an = np.array(K.box(-x + 1.2, z0 + 1.2, x - 1.2, z1 - 1.2).buffer(1.2, 6).exterior.coords)[:-1]
    m.barrido(an, [(.0, -2.0), (-.02, -.4), (.1, -.12), (.4, 0), (.9, .02)], lambda x, z: np.zeros(len(x)), lambda x, z, i: np.tile(color(0x2f8a80 if i < 2 else HULE), (len(x), 1)))
    m.campo(K.box(-x, z0, x, z1).buffer(-.8).difference(T.ZONAS['cama']).difference(K.CUERPO.buffer(-1)), 1.6, lambda x, z: .02 + 0 * x - .02 * contains_xy(T.suelo.buffer(.6), x, z), lambda x, z: color(HULE) * (.93 + .14 * ruido(x, z, .3, 17))[:, None])
    a.barrido(an, [(.6, -2.9), (-.35, -2.9), (-.45, -2.5), (-.35, -2.05), (.6, -2.05)], lambda x, z: np.zeros(len(x)), lambda x, z, i: np.tile(color(ACERO), (len(x), 1)))
    for sx in (-1, 1):
        for z in (-27, 27):
            a.tubo([(sx * 12, -2.6, z), (sx * 12, -6.2, z)], .45, ACERO, 12); a.torno([(0, -.35), (.95, -.35), (1.05, 0), (.95, .35), (0, .35)], OSCURO, (sx * 12, -6.45, z), 20, gira(rz=math.pi / 2))
        a.tubo([(sx * 17.6, -2.4, -14), (sx * 17.6, .7, -14), (sx * 17.6, .7, 6), (sx * 17.6, -2.4, 6)], .22, ACERO, 10); a.tubo([(sx * 12, -5, -27), (sx * 12, -5, 27)], .25, ACERO, 10)
    nodo('vis_camilla', m, 'tela'); nodo('vis_camilla_acero', a, 'acero')


def sala():
    s, a, m, l, t = Malla(), Malla(), Malla(), Malla(), Malla()
    Y = -7.4; q = 6.0; rnd = np.random.default_rng(2)                          # baldosas
    s.campo(Point(0, 0).buffer(110, 12), 110, Y - .03, 0x9fc4c6)
    for i in range(-13, 13):
        for j in range(-13, 13):
            if math.hypot(i + .5, j + .5) < 13.2:
                c = color(0x5f979b if (i + j) % 2 else 0x7db2b4) * rnd.uniform(.92, 1.06); x, z = i * q, j * q; s.pon([(x + .06, Y, z + .06), (x + q - .06, Y, z + .06), (x + q - .06, Y, z + q - .06), (x + .06, Y, z + q - .06)], [(0, 1, 2), (0, 2, 3)], c, (0, 1, 0), False)
    # monitor del pulso, a la derecha de la cabeza
    M = np.array([25.0, 6.0, -26.0]); R = gira(-.62); f = lambda x, y, z: M + R @ np.array([x, y, z])
    a.tubo([M + [0, -13.2, 0], M + [0, -3, 0]], .4, ACERO, 12); a.torno([(0, .3), (3.4, .3), (3.6, 0), (0, 0)], OSCURO, M + [0, -13.4, 0], 24)
    m.caja((-6, -3.9, -1.6), (6, 3.9, 0), 0xe4ecee, R, M); m.caja((-5.4, -2.9, 0), (5.4, 3.3, .12), 0x1b262b, R, M)
    l.caja((-5.1, -2.6, .12), (5.1, 3.0, .16), 0x06201c, R, M)
    onda = [(-1.6, 0), (-1.2, .4), (-.8, 0), (-.4, -.4), (0, 2.3), (.5, -1.7), (.9, 0), (1.3, 0), (1.8, .5), (2.2, 0)]            # el pico, en 1/4 y 3/4 del barrido
    pul = [(-4.9, 0), *[(-2.45 + x, y) for x, y in onda], *[(2.45 + x, y) for x, y in onda], (4.9, 0)]; tz = Malla(); tz.tubo([f(x, y, .24) for x, y in pul], .085, 0x57ff7a, 6)
    nodo('nocast_luz_pulso', tz, 'luz', 0, centro=[float(v) for v in M], eje=[float(v) for v in R @ np.array([1.0, 0, 0])], medio=4.9)
    for k, h in enumerate((0xff5a4a, 0xffc52e, 0x57ff7a, 0x4ab8ff)):
        l.bola(f(-4.6 + k * .9, -3.4, .1), .26, h, 10)
    # gotero, a la izquierda
    G = np.array([-24.0, Y, -8.0]); a.tubo([G + [0, .3, 0], G + [0, 21, 0]], .26, ACERO, 10); a.tubo([G + [-2.4, 21, 0], G + [2.4, 21, 0]], .2, ACERO, 8); a.torno([(0, .5), (2.6, .5), (2.8, 0), (0, 0)], OSCURO, G, 20)
    for sx, h in ((-1, 0x7fd8ff), (1, 0xd4323a)):
        m.bola(G + [sx * 2.2, 17.8, 0], (1.35, 2.3, .6), h, 18); a.tubo([G + [sx * 2.2, 20, 0], G + [sx * 2.2, 21, 0]], .12, ACERO, 6); m.tubo(T_curva([G + [sx * 2.2, 14.3, 0], G + [sx * 2 + 1, 10, 1], G + [6, 7.6, sx * 2], G + [9.6, 8.7, sx * 1.5 - 1]]), .13, h, 7)
    # mesa de instrumental, a la derecha de los pies
    P = np.array([26.0, -.4, 12.0]); a.caja((-5, -.3, -8), (5, 0, 8), 0xc4ced4, None, P)
    for x in (-4.6, 4.6):
        for z in (-7.6, 7.6):
            a.tubo([P + [x, -.2, z], P + [x, -7, z]], .22, ACERO, 8)
    t.caja((-4.6, 0, -7.6), (4.6, .1, 7.6), 0x4f9ccb, None, P)
    a.caja((-.35, .12, -5.6), (.35, .4, .4), 0xd4dde2, None, P + [-2.8, 0, 0]); a.pon(P + np.array([(-3.15, .15, .4), (-2.45, .15, .4), (-2.45, .15, 3.0), (-3.0, .15, 4.6), (-3.15, .4, .4), (-2.45, .4, .4), (-2.45, .4, 3.0), (-3.0, .4, 4.6)]), [(0, 1, 2), (0, 2, 3), (4, 5, 6), (4, 6, 7), (1, 2, 6), (1, 6, 5), (0, 3, 7), (0, 7, 4), (2, 3, 7), (2, 7, 6)], 0xf0f6f8, None, False)   # bisturí
    for sx in (-1, 1):                                                          # tijeras
        a.tubo([P + [.2 + sx * 1.0, .3, -3.6], P + [.2 - sx * .7, .3, 4.6]], [.3, .1], 0xd4dde2, 8); u = np.linspace(0, math.tau, 17); a.tubo(np.c_[P[0] + .2 + sx * 1.35 + .8 * np.cos(u), np.full(17, P[1] + .3), P[2] - 4.6 + 1.0 * np.sin(u)], .2, 0xd4dde2, 8, tapas=False)
    jeringa(m, a, P + [3.1, .75, -1], 0.05, 1.0)
    # sobre la camilla, a los lados de las piernas: jeringa gigante y cubeta con algodón
    jeringa(m, a, np.array([14.4, .75, 7.6]), .12, .85); a.torno([(0, .06), (1.5, .06), (1.9, .75), (2.05, .75), (1.62, 0), (0, 0)], 0xd4dde2, (-14.3, .02, 8), 26)
    for x, z in ((-14.8, 7.7), (-13.8, 7.6), (-14.2, 8.6)):
        m.bola((x, .6, z), .6, 0xfbfdff, 12)
    # lámpara de quirófano: fuera del camino de la cámara, detrás de la cabeza
    C = np.array([-17.0, 17.0, -38.0]); R = gira(.45, .75); a.tubo([(-30, Y, -46), (-30, 21, -46), (-24, 23, -42), C + [0, 2, 0]], .5, 0xe4ecee, 10); a.torno([(0, 1.7), (3, 1.5), (6, .6), (6.4, -.2), (6, -.3)], 0xe4ecee, C, 32, R)
    for k in range(7):
        r = 0 if k == 0 else 3.8; d = np.array([r * math.cos(k * math.tau / 6), -.25, r * math.sin(k * math.tau / 6)]); l.torno([(0, -.1), (1.35, -.05), (1.5, .1), (0, .1)], 0xfff6dc, C + R @ d, 18, R)
    nodo('nocast_floor_sala', s, 'mate', .6, capa=0); nodo('vis_sala_acero', a, 'acero'); nodo('vis_sala_mate', m, 'mate'); nodo('nocast_luz_sala', l, 'luz', 0); nodo('vis_sala_tela', t, 'tela')


def jeringa(m, a, c, ry, e):
    R = gira(ry); P = lambda x, z: c + R @ np.array([x, 0, z]) * e
    m.tubo([P(0, -2.6), P(0, 1.6)], .62 * e, 0xd8f2fa, 16, fin=.2); m.tubo([P(0, -1.2), P(0, 1.5)], .64 * e, 0x58c4ee, 16, fin=.1); m.tubo([P(0, -4.2), P(0, -2.6)], .2 * e, 0xf4f8fa, 10); m.tubo([P(-.8, -4.3), P(.8, -4.3)], .2 * e, 0xf4f8fa, 10)
    m.tubo([P(-1.1, -2.7), P(1.1, -2.7)], .17 * e, 0xf4f8fa, 10); m.tubo([P(0, 1.6), P(0, 2.2)], [.3 * e, .16 * e], 0xffc52e, 10); a.tubo([P(0, 2.2), P(0, 5.0)], [.07 * e, .04 * e], 0xe6eef2, 6)


def construye():
    cabeza(); brazos(); sueltos(); camilla(); sala()
