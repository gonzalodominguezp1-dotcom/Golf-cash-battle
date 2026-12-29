"""Murallas, torreones, portón, calzada, torre alta con arbotantes y azoteas."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box

import comun as C
import piezas as Z
import trazado as T
from comun import CLARA, HIERRO, NEGRO, OSCURA, OXIDO, PIEDRA, Pieza, Plano, medio, ojiva

OE, EE, NE, SE = -13.2, 13.2, -21.2, 22.2         # caras de fuera de las murallas
Y_ADARVE = 6.0


def lienzo(P, M, a, b, dentro, fases=0, y0=-4.6, y1=Y_ADARVE, fuerte=True):
    """Tramo de muralla visto desde fuera, de a hasta b, con su adarve hasta la línea `dentro` (metros hacia dentro)."""
    pl = Plano(a, b)
    n = max(1, round(pl.L / 3.3)); p = pl.L / n
    cara = box(0, y0, pl.L, y1)
    for i in range(n):
        c = (i + .5) * p
        if (i + fases) % 2 == 0:
            hs = [(c, 2.5, .74, .85, True, None)]
        else:
            hs = [(c - .55, 1.9, .24, .75, False, None), (c + .55, 1.9, .24, .75, False, None)]
        if (i + fases) % 3 == 1:
            hs = [(c, 2.3, .22, .9, False, True)]
        for u, v, an, al, r, l in hs:
            cara = cara.difference(Z.hueco_ventana(u, v, an, al))
            Z.ventana(P, pl, u, v, an, al, barrotes=r, marco=.13 if r else 0, manchas=M, luz=LUZ if l else None)
        if i:
            Z.contrafuerte(P, pl, i * p, .74, y0, y1 - 1.25, 1.05 if fuerte else .8)
        if C.azar.random() < .8:
            Z.mancha(M, pl, c + C.azar.uniform(-.9, .9), 4.3, 1.3, 1.9, .02, 2 + C.azar.randrange(2))
        Z.mancha(M, pl, c + C.azar.uniform(-1, 1), C.azar.uniform(-1.6, .6), 1.7, 1.7, .02, 4)
    pl.panel(P['sillar'], cara, 0, PIEDRA, 1.2)
    Z.imposta(P, pl, 0, pl.L, 1.2, tapas=False)
    Z.mensulas(P, pl, 0, pl.L, y1 - .02, .3)
    # adarve y pretil
    A = [pl.P(0, y1, .3), pl.P(pl.L, y1, .3), pl.P(pl.L, y1, -dentro), pl.P(0, y1, -dentro)]
    k = max(1, round(pl.L / 2.2))
    for i in range(k):
        u0, u1 = pl.L * i / k, pl.L * (i + 1) / k
        P['sillar'].cara([pl.P(u0, y1, .3), pl.P(u1, y1, .3), pl.P(u1, y1, -dentro), pl.P(u0, y1, -dentro)], C.vario(CLARA, .1))
    m = lambda u: tuple(pl.P(u, 0, .13)[[0, 2]])
    Z.almenas(P, m(0), m(pl.L), y1, .34, .45, .52)
    d = lambda u: tuple(pl.P(u, 0, -dentro + .14)[[0, 2]])
    q = Plano(d(0), d(pl.L))
    P['sillar'].liston(q.P(0, y1 + .16), q.P(q.L, y1 + .16), .22, .32, CLARA)
    return pl


LUZ = None


def murallas():
    global LUZ
    LUZ = C.comun_a('nocast_luz_fuera', 'luz')
    M = {k: C.comun_a('nocast_lod1_manchas_fuera', 'mancha') for k in 'oens'}
    P = Pieza(); lienzo(P, M['s'], (-11.2, SE), (-4.6, SE), 1.35, 0); C.nodo('vis_alto_01_sur_o', P)
    P = Pieza(); lienzo(P, M['s'], (4.6, SE), (11.4, SE), 1.35, 1); C.nodo('vis_alto_02_sur_e', P)
    P = Pieza(); lienzo(P, M['o'], (OE, 9.6), (OE, 19.5), 2.95, 1); C.nodo('vis_alto_03_oeste_s', P)
    P = Pieza(); lienzo(P, M['o'], (OE, -7.8), (OE, 6.8), 1.5, 0); C.nodo('vis_alto_04_oeste_m', P)
    P = Pieza(); lienzo(P, M['o'], (OE, -19.6), (OE, -7.8), 1.5, 1); C.nodo('vis_alto_05_oeste_n', P)
    P = Pieza(); lienzo(P, M['e'], (EE, 19.5), (EE, 9.6), 2.15, 0); C.nodo('vis_alto_06_este_s', P)
    P = Pieza(); lienzo(P, M['e'], (EE, 6.8), (EE, -7.8), 2.2, 1); C.nodo('vis_alto_07_este_m', P)
    P = Pieza(); lienzo(P, M['e'], (EE, -7.8), (EE, -19.6), 2.2, 0); C.nodo('vis_alto_08_este_n', P)
    P = Pieza(); lienzo(P, M['n'], (11.4, NE), (0.2, NE), 1.55, 0); C.nodo('vis_alto_09_norte_e', P)
    P = Pieza(); lienzo(P, M['n'], (0.2, NE), (-11.2, NE), 1.55, 1); C.nodo('vis_alto_10_norte_o', P)
    for k, x, z, s, y1, v in ((11, -12.7, 21.1, 3.6, 9.3, 'so'), (12, 12.9, 21.1, 3.6, 9.3, 'se'), (13, -12.7, -21.1, 3.6, 9.9, 'no'), (14, 12.9, -21.1, 3.6, 9.3, 'ne'),
                              (15, -13.3, 8.2, 3.2, 8.3, 'oe'), (16, 13.3, 8.2, 3.2, 8.3, 'eo')):
        P = Pieza(); Z.torre(P, x, z, s, -5.0, y1, ventanas=v, manchas=M['o' if x < 0 else 'e'], pin=2.3); C.nodo(f'vis_alto_{k}_torreon', P)
    # tapias en los huecos entre los muros de dentro y la muralla: al quitarse un muro de dentro se vería el cielo por ellos
    P = Pieza()
    for a, b in (((OE, -19.5), (-9.9, -19.5)), ((-10.04, 19.2), (OE, 19.2)), ((10.7, -19.5), (EE, -19.5)), ((EE, 19.2), (10.84, 19.2)),
                 ((-10.1, -19.5), (-10.1, NE)), ((10.95, NE), (10.95, -19.5)), ((-8.4, SE), (-8.4, 20.8)), ((9.4, 20.8), (9.4, SE))):
        pl = Plano(a, b); pl.rect(P['sillar'], 0, .5, pl.L, Y_ADARVE, 0, OSCURA)
    C.nodo('vis_tapias', P)
    # desagüe de la mazmorra en el acantilado
    P = Pieza(); pl = Plano((13.75, -2.2), (13.75, -4.8))
    g = medio(1.3, -5.6, 1.1, -4.9, 7)
    pl.bulto(P['labra'], medio(1.3, -5.6, 1.7, -4.9, 7).difference(g), -.05, .1, CLARA); pl.cantos(P['labra'], g, -1.2, .1, OSCURA, hueco=True); pl.panel(P['hierro'], g, -1.2, NEGRO)
    Z.mancha(M['e'], pl, 1.3, -6.7, 1.3, 2.0, .1, 2)
    C.nodo('vis_desague', P)
    porton(M['s'])


def porton(M):
    for x, k in ((-3.4, 17), (3.4, 18)):
        P = Pieza(); Z.torre(P, x, 22.45, 2.9, -4.6, 8.1, ventanas='soe', manchas=M, pin=2.0, talud=.3, luz=None)
        for q in C.DATOS['almenas'][-1:]:
            pass
        C.nodo(f'vis_alto_{k}_porton', P)
    P = Pieza(); s, l = P['sillar'], P['labra']
    pl = Plano((-1.95, 22.0), (1.95, 22.0)); c, W = 1.95, .15
    hueco = ojiva(c, -.4, 2.1, 2.35, 1.35, 7)
    y1 = 4.75
    pl.panel(s, box(0, -.4, 3.9, y1).difference(hueco), W, PIEDRA, .8)
    pl.cantos(s, hueco, -1.34, W, OSCURA, hueco=True, sin_base=-.4)
    # arquivoltas: tres órdenes que salen hacia fuera, sin meterse en el paso
    for g0, g1, w in ((0, .16, .1), (.16, .32, .2), (.32, .5, .3)):
        m = ojiva(c, .9, 2.1 + 2 * g1, 2.35, 1.35 * (2.1 + 2 * g1) / 2.1, 7).difference(ojiva(c, .8, 2.1 + 2 * g0, 2.35, 1.35 * (2.1 + 2 * g0) / 2.1, 7))
        m = m.intersection(box(0, 1.72, 3.9, 9))         # nacen de una repisa: por debajo no estorban
        pl.bulto(l, m, W, W + w, C.vario(CLARA, .1))
    for u in (c - 1.05 - .33, c + 1.05 + .33):
        pl.perfil(l, u - .2, u + .2, [(W, 1.6), (W + .1, 1.66), (W + .36, 1.8), (W + .36, 1.9), (W, 1.9)], CLARA, cerrado=False); pl.caja(l, u - .2, 2.28, W, u + .2, 2.42, W + .36, CLARA)
        for d in (-.1, .06):
            l.barra(pl.P(u + d, 1.9, W + .24), pl.P(u + d, 2.28, W + .24), .055, PIEDRA, 6)
    Z.mensulas(P, pl, 0, 3.9, y1, .3, paso=.56); s.cara([pl.P(0, y1, .45), pl.P(3.9, y1, .45), pl.P(3.9, y1, -1.34), pl.P(0, y1, -1.34)], CLARA)
    f = lambda u, w: tuple(pl.P(u, 0, w)[[0, 2]])
    Z.almenas(P, f(.05, .3), f(3.85, .3), y1, .3, .34, .42, .6, .42)
    # cara del patio
    q = Plano((1.95, 20.66), (-1.95, 20.66))
    q.panel(s, box(0, .6, 3.9, y1 + .4).difference(ojiva(c, -.4, 2.1, 2.35, 1.35, 7)), 0, PIEDRA, .8)
    m = ojiva(c, .9, 2.5, 2.35, 1.35 * 2.5 / 2.1, 7).difference(ojiva(c, .8, 2.1, 2.35, 1.35, 7)).intersection(box(0, 1.7, 3.9, 9)); q.bulto(l, m, 0, .06, CLARA)
    for u in (.3, 3.6):
        Z.antorcha(P, Plano((-1.95, 22.0 + W), (1.95, 22.0 + W)), u, 2.75)
    Z.mancha(M, pl, .7, 4.0, .9, 1.2, W + .02, 2); Z.mancha(M, pl, 3.1, 4.0, .9, 1.2, W + .02, 3)
    # dientes del rastrillo, siempre arriba, dentro de la ranura (el que baja lo pone el juego)
    C.nodo('vis_alto_19_portada', P)


def calzada():
    P = Pieza(); s, l = P['sillar'], P['labra']
    z0, z1 = 22.0, 31.15
    ojo = medio(3.6, -4.5, 2.7, -1.6, 9)
    for lado in (-1, 1):
        a, b = ((1.9, z1), (1.9, z0)) if lado > 0 else ((-1.9, z0), (-1.9, z1))
        pl = Plano(a, b)
        u = (lambda z: z1 - z) if lado > 0 else (lambda z: z - z0)
        g = box(0, -4.5, pl.L, .9).difference(medio(u(25.6), -4.5, 2.7, -1.6, 9))
        if lado > 0:
            u0, u1 = u(27.0), u(25.4)
            g = g.difference(Polygon([(u0, .95), (u0 + .12, .45), (u0 + .02, .1), (u0 + .4, -.35), (u1 - .5, -.5), (u1 - .2, -.02), (u1 - .1, .5), (u1, .95)]))
        pl.panel(s, g, 0, PIEDRA, 1.0)
        an = medio(u(25.6), -4.5, 3.3, -1.6, 9).difference(medio(u(25.6), -4.6, 2.7, -1.6, 9)).intersection(box(0, -4.4, 99, 9)); pl.bulto(l, an, 0, .06, CLARA)
        Z.imposta(P, pl, 0, pl.L if lado < 0 else u(27.0), .58, .1, tapas=True)
        if lado > 0:
            Z.imposta(P, pl, u(25.4), pl.L, .58, .1)
        for v in (28.6, 30.6):
            Z.contrafuerte(P, pl, u(v), .5, -3.5, .4, .5, 2)
    # intradós del arco
    t = np.linspace(0, math.pi, 10); q = [(25.6 + 1.35 * math.cos(a), -1.6 + 1.35 * math.sin(a)) for a in t]; q = [(q[0][0], -4.5)] + q + [(q[-1][0], -4.5)]
    for (za, ya), (zb, yb) in zip(q, q[1:]):
        s.cara([(-1.9, ya, za), (1.9, ya, za), (1.9, yb, zb), (-1.9, yb, zb)], OSCURA)
    pl = Plano((-1.9, z1), (1.9, z1)); pl.panel(s, box(0, -4.5, 3.8, .9), 0, PIEDRA, 1.1)
    # mordisco del pretil roto: fondo, costados y cascotes
    s.cara([(.9, -.5, 27.0), (.9, -.5, 25.4), (.9, .9, 25.4), (.9, .9, 27.0)], OSCURA)
    s.cara([(.9, .0, 27.0), (1.95, -.35, 27.0), (1.95, -.45, 25.4), (.9, .0, 25.4)], OSCURA)
    s.cara([(.9, .9, 27.0), (1.9, .9, 27.0), (1.9, -.45, 27.0), (.9, -.2, 27.0)][::-1], OSCURA); s.cara([(1.9, .9, 25.4), (.9, .9, 25.4), (.9, -.2, 25.4), (1.9, -.45, 25.4)][::-1], OSCURA)
    r = C.azar
    for k in range(9):
        e = r.uniform(.1, .2)
        roca = C.Malla('labra').caja(-e, -e * .7, -e, e, e * .7, e, C.vario(PIEDRA, .2)); l.mete(roca, (r.uniform(1.15, 1.8), r.uniform(-.15, .12), r.uniform(25.6, 26.8)), r.uniform(0, 3))
    # pretil de bloques, desgastado (0,3 a 0,5 m)
    def bloques(a, b, alto=.42):
        Q = Pieza(); s, l = Q['sillar'], Q['labra']; q = Plano(a, b); u = 0
        while u < q.L - .05:
            L = min(q.L - u, r.uniform(.5, .95))
            if q.L - u - L < .35:
                L = q.L - u
            h = alto * r.uniform(.82, 1.2); k = r.uniform(0, .025)
            c = C.vario(PIEDRA, .14); f = .035
            g = [(-.15 - k, .86), (.15 - k, .86), (.15 - k, .9 + h - f), (.15 - f - k, .9 + h), (-.15 + f - k, .9 + h), (-.15 - k, .9 + h - f)]
            q.perfil(l, u , u + L , g, c); u += L
        q.caja(s, 0, .84, -.1, q.L, 1.02, .1, OSCURA, 'b'); Plano(b, a).rect(s, 0, .84, q.L, 1.02, .1, OSCURA); C.pared(Q, a, b, .55)
    bloques((-1.7, 22.15), (-1.7, 31)); bloques((1.7, 31), (1.7, 27.02)); bloques((1.7, 25.38), (1.7, 22.15)); bloques((-1.7, 31), (1.7, 31), .22)
    for x in (-1.8, 1.8):
        s.caja(x - .24, .3, 30.9, x + .24, 1.5, 31.3, PIEDRA, 'b'); l.torno([(.36, 0), (.36, .06), (.0, .34)], 4, (x, 1.5, 31.1), CLARA, suave=False, fase=math.pi / 4)
    # hierros que asoman en la rotura
    for z, d in ((27.05, -1), (25.35, 1)):
        for k in range(3):
            y = .62 - k * .22; P['hierro'].tubo([(1.7 - k * .2, y, z), (1.76 - k * .2, y - .02, z + d * .25), (1.9 - k * .2, y - .12 - .05 * k, z + d * .42)], .016, .01, 4, OXIDO)
    C.nodo('vis_calzada', P)


# ---------- torre alta ----------
X_T, Z_T0, Z_T1 = 5.35, -13.3, -5.3


def ventanal(P, pl, u, v, an, al, w, luz, cuerpos=2):
    """Ventana gótica con parteluces y tracería. Devuelve el hueco."""
    g = Z.ventana(P, pl, u, v, an, al, w, .3, luz=luz, barrotes=False, marco=.16)
    l = P['labra']; b = [pl.P(q, v, w - .16) for q in (0,)]
    for i in range(1, cuerpos):
        q = u - an / 2 + an * i / cuerpos; pl.caja(l, q - .035, v, w - .2, q + .035, v + al + an * .42, w - .08, CLARA, 'ab')
    pl.caja(l, u - an / 2, v + al * .55, w - .2, u + an / 2, v + al * .55 + .06, w - .1, CLARA, 'id')
    p = an / cuerpos
    for i in range(cuerpos):
        c = u - an / 2 + p * (i + .5)
        t = ojiva(c, v + al - .02, p, v + al, p * .7, 3)
        pl.bulto(l, box(c - p / 2, v + al, c + p / 2, v + al + p * .8).difference(t).intersection(g), w - .2, w - .1, CLARA)
    return g


def torre_alta():
    luz = C.comun_a('nocast_luz_fuera', 'luz'); M = C.comun_a('nocast_lod1_manchas_fuera', 'mancha')
    # tres cuerpos que se retranquean
    cuerpos = [(5.4, 10.6, 0.0), (10.6, 16.0, .45), (16.0, 21.2, .8)]
    for k, (y0, y1, r) in enumerate(cuerpos):
        P = Pieza(); s, l = P['sillar'], P['labra']
        x, za, zb = X_T - r, Z_T0 + r, Z_T1 - r
        E = [(-x, zb), (x, zb), (x, za), (-x, za)]
        for i in range(4):
            pl = Plano(E[i], E[(i + 1) % 4]); L = pl.L; cara = box(0, y0, L, y1); largo = i % 2 == 0
            if k == 0:
                us = [(L * .5, 7.0, 1.7, 1.5, 3)] if largo else [(L * .33, 6.9, .7, 1.3, 1), (L * .67, 6.9, .7, 1.3, 1)]
            elif k == 1:
                us = [(L * q, 11.6, .8, 2.2, 2) for q in ((.3, .7) if largo else (.32, .68))]
            else:
                us = [(L * q, 17.0, .95, 1.9, 2) for q in ((.31, .69) if largo else (.32, .68))]
            for j, (u, v, an, al, n) in enumerate(us):
                cara = cara.difference(Z.hueco_ventana(u, v, an, al))
                enc = (i + j + k) % 3 == 0
                if n > 1:
                    ventanal(P, pl, u, v, an, al, 0, luz if enc else None, n)
                else:
                    Z.ventana(P, pl, u, v, an, al, manchas=M, luz=None)
                if k:
                    u2 = u; g = Z.hueco_ventana(u2, y1 - 1.05, .14, .4); cara = cara.difference(g); Z.ventana(P, pl, u2, y1 - 1.05, .14, .4, barrotes=False, marco=.07)
            pl.panel(s, cara, 0, PIEDRA, 1.3)
            Z.imposta(P, pl, -.1, L + .1, y0 + .02, .14, .2, tapas=False)
            # contrafuertes de esquina y central
            f = [.95, .75, .55][k]
            for u, an in ((.55, 1.0), (L - .55, 1.0), (L / 2, .62 if (k or not largo) else 0)):
                if an:
                    Z.contrafuerte(P, pl, u, an, y0, y1 - (.4 if k < 2 else 1.0), f, 2 if k else 3)
            Z.mancha(M, pl, L * .5 + 1.4, y1 - 1.2, 1.5, 2.0, .02, 2 + i % 2); Z.mancha(M, pl, L * .3, y0 + 1.2, 1.8, 1.8, .02, 4)
            if k == 2:
                Z.mensulas(P, pl, -.1, L + .1, y1, .34, .7, .72)
            else:                                # vierteaguas del retallo
                d = .45 if k == 0 else .35
                pl.perfil(l, -.05, L + .05, [(.08, y1 - .1), (.08, y1), (-d, y1 + d * .9), (-d, y1 + d * .9 - .1)], CLARA)
        if k == 2:
            e = .34; F = [(-x - e, zb + e), (x + e, zb + e), (x + e, za - e), (-x - e, za - e)]
            s.caja(-x - e, y1, za - e, x + e, y1 + .02, zb + e, PIEDRA, 'b')
            for i in range(4):
                a, b = np.array(F[i]), np.array(F[(i + 1) % 4]); d = (b - a) / np.linalg.norm(b - a); n = np.array([-d[1], d[0]])
                Z.almenas(P, a + d * .9 - n * .18, b - d * .9 - n * .18, y1, .36, .55, .66, .9, .6)
            for qx in (-1, 1):                   # torrecillas octogonales con aguja
                for z in (za - .1, zb + .1):
                    c = (qx * (x + .1), y1 - 3.2, z)
                    s.torno([(.1, -.9), (.62, .0), (.72, .2), (.72, 5.4), (.92, 5.6), (.92, 6.0), (.74, 6.0)], 8, c, PIEDRA, suave=False, fase=math.pi / 8)
                    for i in range(8):
                        t = i * math.tau / 8; o = np.array([math.cos(t), 0, math.sin(t)]); u = np.array([-o[2], 0, o[0]]); q = np.array(c) + o * .68 + [0, 4.0, 0]
                        P['hierro'].cara([q + u * .13, q - u * .13, q - u * .13 + [0, .75, 0], q + [0, 1.0, 0], q + u * .13 + [0, .75, 0]], NEGRO)
                        l.caja(*(np.array(c) + o * .8 + [-.1, 6.0, -.1]), *(np.array(c) + o * .8 + [.1, 6.32, .1]), CLARA, 'b')
                    l.torno([(.66, 6.0), (.0, 9.4)], 8, c, OSCURA, suave=False, fase=math.pi / 8)
                    l.torno([(.03, 9.1), (.13, 9.3), (.05, 9.45), (.0, 9.8)], 4, c, CLARA, suave=False)
                    for i in range(0, 8, 2):
                        t = i * math.tau / 8 + math.pi / 8
                        for h in (.2, .42, .64):
                            o = np.array([math.cos(t), 0, math.sin(t)]); q = np.array(c) + o * (.66 * (1 - h) + .03) + [0, 6.0 + 3.4 * h, 0]; l.liston(q, q + o * .13 + [0, .1, 0], .07, .06, CLARA)
                    C.DATOS['almenas'].append(C.r2(c[0], y1 + 5.2, z))
            for qx in (-1, 1):
                for z, d in ((za - .5, math.pi), (zb + .5, 0)):
                    Z.gargola(P, qx * (x + .5), y1 - .3, z, qx * math.pi / 4 if d == 0 else math.pi - qx * math.pi / 4, 1.15)
                Z.gargola(P, 0 + qx * 1.4, y1 - .3, zb + .4, 0, .9)
            # templete central con la aguja mayor
            c = (0, y1, (za + zb) / 2)
            s.torno([(1.5, 0), (1.5, 1.9), (1.7, 2.1), (1.7, 2.3), (1.5, 2.3)], 8, c, PIEDRA, suave=False, fase=math.pi / 8); l.torno([(1.42, 2.3), (0, 6.2)], 8, c, OSCURA, suave=False, fase=math.pi / 8)
            l.torno([(.04, 5.9), (.17, 6.15), (.05, 6.35), (0, 6.9)], 4, c, CLARA, suave=False)
            C.DATOS['almenas'] += [C.r2(0, y1 + 7.6, c[2]), C.r2(-3.6, y1 + 1.8, c[2]), C.r2(3.6, y1 + 1.8, c[2])]
        C.nodo(f'vis_alto_{20 + k}_torre_alta', P)


def arbotantes():
    """Arcos macizos desde los estribos de las murallas hasta la torre alta."""
    for lado, k in ((-1, 24), (1, 25)):
        for j, z in enumerate((-7.2, -11.4)):
            P = Pieza(); s, l = P['sillar'], P['labra']
            xp = lado * 13.0
            s.caja(xp - .75, -4.8, z - .6, xp + .75, 7.6, z + .6, PIEDRA, 'ba')
            s.caja(xp - .62, 7.6, z - .5, xp + .62, 10.9, z + .5, PIEDRA, 'b')
            for y, a, b in ((7.55, .85, .7), (10.8, .74, .62), (1.2, .82, .67)):
                l.caja(xp - a, y, z - b, xp + a, y + .16, z + b, CLARA)
            pl = Plano((xp + lado * .75, z + lado * .6), (xp + lado * .75, z - lado * .6))
            Z.contrafuerte(P, pl, .6, 1.2, -4.8, 6.6, 1.1, 3)
            pl = Plano((-13.0 if lado < 0 else X_T - .4, z + .36), (-X_T + .4 if lado < 0 else 13.0, z + .36))
            L = pl.L
            f = lambda u: u if lado < 0 else L - u          # u desde el estribo
            t = np.linspace(0, 1, 15)
            ys = 6.6 + 5.2 * np.sin(t * math.pi / 2) ** .9; us = .4 + (L - .4) * (1 - np.cos(t * math.pi / 2)) ** .82
            abajo = [(f(u), y) for u, y in zip(us, ys)]
            arriba = [(f(L), 13.3), (f(0), 9.7)]
            g = Polygon(abajo + arriba + [(f(0), 6.6)]).buffer(0)
            q = Plano(tuple(pl.P(L, 0, -.72)[[0, 2]]), tuple(pl.P(0, 0, -.72)[[0, 2]]))
            pl.panel(s, g, 0, PIEDRA, 1.2); q.panel(s, C.shapely.affinity.scale(g, -1, 1, origin=(L / 2, 0)), 0, PIEDRA, 1.2)
            for a, b in zip(abajo, abajo[1:]):          # dovelas del intradós, algo salidas
                e = [pl.P(*a, 0), pl.P(*b, 0), pl.P(*b, -.72), pl.P(*a, -.72)]; l.cara(e if lado > 0 else e[::-1], C.vario(OSCURA, .15))
            aro = Polygon(abajo + [(u, y + .3) for u, y in abajo[::-1]]).buffer(0)
            pl.bulto(l, aro, 0, .05, CLARA); q.bulto(l, C.shapely.affinity.scale(aro, -1, 1, origin=(L / 2, 0)), 0, .05, CLARA)
            a, b = pl.P(f(0), 9.74, -.36), pl.P(f(L), 13.34, -.36); l.liston(a, b, .92, .16, CLARA)
            Z.pinaculo(P, xp, 11.0, z, .95, 3.9)
            Z.gargola(P, xp + lado * .7, 10.4, z, lado * math.pi / 2, .9)
            C.DATOS['almenas'].append(C.r2(xp, 15.6, z))
            C.nodo(f'vis_alto_{k}_{j}_arbotante', P)
