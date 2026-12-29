"""Patio de armas (arcos enrejados, ventanas, antorchas, cadenas, torno), terraza de la cima y puente roto."""
import math

import numpy as np
from shapely.geometry import Polygon, box

import comun as C
import piezas as Z
import trazado as T
from comun import CLARA, HIERRO, JUNTO, MADERA, OSCURA, OXIDO, PIEDRA, Pieza, Plano, medio, ojiva
from interior import alfeizar, arco_reja, pano

J = JUNTO
SUELO, CIMA = T.H_BASE, T.H_CIMA
Y_PATIO = 6.0


def tea(P, pl, u):
    """Antorcha en el frente de un contrafuerte."""
    Z.antorcha(P, Plano(pl.a, pl.b, .34), u, 3.0)


def fachada(P, M, pl, y1, vanos, y0=SUELO - .02, piso=True, almenas=False, fuerte=True):
    """Muro del patio: `vanos` = [(u, ancho)] arcos enrejados abajo; encima, imposta, ventanas y contrafuertes que nacen a 2,2 m."""
    hs = [arco_reja(P, pl, u, SUELO, w, 1.9, w * .52, .3, .2) for u, w in vanos]      # poco hondos: desde el lado se vería su caja negra
    if piso:
        for u, w in vanos:
            v = 3.95; g = Z.ventana(P, pl, u, v, .5, .62, manchas=M); hs.append(g)
    pano(P, pl, 0, y0, pl.L, y1, hs, paso=1.1)
    Z.imposta(P, pl, 0, pl.L, 3.45, .1, .16, tapas=False)
    us = sorted(u for u, _ in vanos); w0 = dict(vanos)
    if fuerte:
        for a, b in zip(us, us[1:]):
            u = (a + b) / 2; Z.contrafuerte(P, pl, u, .46, 2.35, y1 - .5, .34, 2)
            pl.perfil(P['labra'], u - .23, u + .23, [(0, 1.95), (.34, 2.35), (0, 2.35)], CLARA, cerrado=False)
    for u in us if M is not None else ():
        Z.mancha(M, pl, u + C.azar.uniform(-.8, .8), 3.0, .8, 1.0, .02, C.azar.choice((0, 2, 3, 4)))
        if u + w0[u] / 2 + 1.0 < pl.L:
            Z.mancha(M, pl, u + w0[u] / 2 + .5, 1.35, .7, .9, .02, 4)


def construye():
    M = C.comun_a('nocast_lod1_manchas_dentro', 'mancha')
    yo = 5.05                                          # alto de la fachada norte: tapa el fondo de la cima
    # norte: entre las dos bocas, y el paño de la derecha del todo
    P = Pieza(); pl = Plano((-7.8 - J, 9 + J), (6.2 + J, 9 + J)); L = pl.L
    vanos = [(1.5, 1.25), (4.25, 1.5), (7.15, 1.7), (10.05, 1.5), (12.8, 1.25)]
    fachada(P, None, pl, yo - .55, vanos, piso=False)      # sin manchas: se aclara a menudo y flotarían
    R = Pieza()                                        # la coronación, aparte: también se ve desde la cima, por detrás
    Z.mensulas(R, pl, 0, L, yo - .5, .24, .5, .6)
    s = R['sillar']; s.cara([pl.P(0, yo - .5, .24), pl.P(L, yo - .5, .24), pl.P(L, yo - .5, -.65), pl.P(0, yo - .5, -.65)], CLARA)
    f = lambda pl, u, w: tuple(pl.P(u, 0, w)[[0, 2]])
    Z.almenas(R, f(pl, .1, .08), f(pl, L - .1, .08), yo - .5, .3, .36, .42); C.nodo('vis_almenas_patio', R)
    for u in (2.87, 5.7, 8.6, 11.43):
        tea(P, pl, u)
    C.pared(P, (-7.8, 9), (6.2, 9), 3.2)
    # bocas de la galería y de la mazmorra: arco sobre el hueco
    P = Pieza(); s, l = P['sillar'], P['labra']
    for a, b, im, h, x0, x1 in ((-10.2 + J, -7.8 - J, 2.6, 1.0, -10.2, -7.8 - J), (6.2 + J, 8.8 - J, 2.6, 1.05, 6.2 + J, 10.8)):
        pl = Plano((x0, 9 + J), (x1, 9 + J)); c = (a + b) / 2 - x0
        pl.panel(s, box(0, 2.6, x1 - x0, yo - .5).difference(ojiva(c, 1, b - a, im, h, 7)), 0, PIEDRA, 1.1)
        for u0, u1 in ((max(0, c - (b - a) / 2 - .3), c - (b - a) / 2), (c + (b - a) / 2, min(x1 - x0, c + (b - a) / 2 + .3))):      # impostas: el arco apoya en algo
            if u1 - u0 > .05:
                pl.bulto(l, box(u0, 2.44, u1, 2.62), 0, .13, CLARA)
        pl.cantos(s, ojiva(c, 2.6, b - a, im, h, 7), -.45, 0, OSCURA, hueco=True, sin_base=2.6)
        m = ojiva(c, 2.2, b - a + .4, im, h * 1.15, 7).difference(ojiva(c, 1, b - a, im, h, 7)).intersection(box(0, 2.6, x1 - x0, 9)); pl.bulto(l, m, 0, .08, CLARA)
        Z.mensulas(P, pl, 0, x1 - x0, yo - .5, .24, .5, .6); s.cara([pl.P(0, yo - .5, .24), pl.P(x1 - x0, yo - .5, .24), pl.P(x1 - x0, yo - .5, -.4), pl.P(0, yo - .5, -.4)], CLARA)
        Z.almenas(P, f(pl, .1, .08), f(pl, x1 - x0 - .1, .08), yo - .5, .3, .36, .42)
    C.nodo('vis_bocas', P)
    P = Pieza(); pl = Plano((8.8 - J, 9 + J), (9.62, 9 + J)); pl.rect(P['sillar'], 0, SUELO - .02, pl.L, 2.6, 0, PIEDRA); C.pared(P, (8.8, 9), (10.8, 9), 2.4)
    P = Pieza(); d = np.array([1, 1]) / math.sqrt(2) * J * np.array([-1, 1])
    pl = Plano((9.61 + d[0], 9.01 + d[1]), (11 + d[0], 10.4 + d[1])); fachada(P, M, pl, Y_PATIO, [(.98, .95)], piso=False); C.pared(P, (9.61, 9.01), (11, 10.4), 4.5)
    # oeste, este y sur
    P = Pieza(); pl = Plano((-10.2 + J, 19.25), (-10.2 + J, 9 + J)); fachada(P, M, pl, Y_PATIO, [(1.5, 1.3), (4.1, 1.7), (6.9, 1.7), (9.1, 1.1)]); tea(P, pl, 2.8); tea(P, pl, 8.0)
    Z.cadena(P, Z.catenaria(pl.P(4.9, 3.2, .06), pl.P(6.1, 3.2, .06), .6), .13); Z.cadena(P, [pl.P(6.1, 3.2, .06), pl.P(6.12, 1.8, .06)], .13)
    C.pared(P, (-10.2, 19.2), (-10.2, 9), 4.5)
    P = Pieza(); pl = Plano((11 - J, 10.35), (11 - J, 19.25)); fachada(P, M, pl, Y_PATIO, [(1.4, 1.3), (4.3, 1.7), (7.3, 1.5)]); tea(P, pl, 2.85); tea(P, pl, 5.8)
    Z.cadena(P, Z.catenaria(pl.P(5.4, 3.1, .06), pl.P(6.4, 3.1, .06), .5), .13); C.pared(P, (11, 10.4), (11, 19.2), 4.5)
    for a, b, vanos in ((9.4, 1.95, [(1.6, 1.4), (4.6, 1.6)]), (-1.95, -8.4, [(1.85, 1.5), (4.85, 1.4)])):
        P = Pieza(); pl = Plano((a, 20.81 - J), (b, 20.81 - J)); fachada(P, M, pl, Y_PATIO, vanos)
        Z.antorcha(P, pl, 6.7 if a > 0 else .6, 2.75); C.pared(P, (a, 20.81), (b, 20.81), 4.5)
    for a, b, d in (((-8.4, 20.81), (-10.2, 19.2), (.1, -.11)), ((11, 19.2), (9.4, 20.81), (-.11, -.1))):
        P = Pieza(); pl = Plano((a[0] + d[0], a[1] + d[1]), (b[0] + d[0], b[1] + d[1])); fachada(P, M, pl, Y_PATIO, [(pl.L / 2, 1.1)]); C.pared(P, a, b, 4.5)
    # torno de las cadenas del rastrillo: basa del tamaño del bloque de choque
    P = Pieza(); s, l, h = P['sillar'], P['labra'], P['hierro']
    x, z, a, b = T.TORNO; a += J; b += J
    s.caja(x - a, SUELO - .02, z - b, x + a, SUELO + .3, z + b, PIEDRA, 'b', arriba=CLARA)
    for q in (-.72, .72):
        for k in (-1, 1):
            h.liston((x + q, SUELO + .28, z + k * .5), (x + q, SUELO + 1.22, z + k * .06), .14, .12, MADERA)
        h.liston((x + q, SUELO + .36, z - .55), (x + q, SUELO + .36, z + .55), .14, .13, MADERA)
    tb = C.Malla('hierro'); tb.torno([(0, -.62), (.2, -.62), (.2, .62), (0, .62)], 10, col=MADERA)
    for v in (-.55, -.2, .15, .5):
        tb.torno([(.2, v), (.225, v + .02), (.225, v + .07), (.2, v + .09)], 10, col=OXIDO, suave=False)
    R = np.array([[0, 1, 0], [1, 0, 0], [0, 0, -1]], float)        # del eje y al x
    h.mete(tb, (x, SUELO + 1.12, z), M=R)
    for k in range(4):
        Z.cadena(P, [(x - .42 + k * .25 + t * .03, SUELO + 1.12 + math.sin(t) * .25, z + math.cos(t) * .25) for t in np.linspace(0, math.tau, 9)])
    for q in (-.86, .86):
        for k in range(4):
            t = k * math.pi / 2 + .5; h.barra((x + q, SUELO + 1.12, z), (x + q, SUELO + 1.12 + math.sin(t) * .46, z + math.cos(t) * .46), .026, OXIDO, 5)
    C.pared(P, (x - a, z), (x + a, z), 1.6)
    cima(M)
    puente(M)


def pretil(P, a, b, y, alto=.95, g=.3):
    """Pretil almenado y bajo, con el grueso de choque."""
    Z.almenas(P, a, b, y - .02, g, .46, alto - .46 - .1, .62, .42, saetera=False, vuelo=.0, tapas='')


def cima(M):
    x0, x1, zn, zs = -4.5, 4.5, .2, 8.2
    for a, b in (((x0, zs), (x0, zn + J)), ((x1, zn + J), (x1, zs))):
        P = Pieza(); pretil(P, a, b, CIMA, 1.15)
        C.pared(P, a, b, 1.3)
    # sur: espalda de la fachada del patio, con hornacinas
    P = Pieza(); pl = Plano((x1, zs - J), (x0, zs - J)); hs = []
    for u in (1.5, 4.5, 7.5):
        g = ojiva(u, CIMA + .02, 1.0, CIMA + .85, .62, 5); hs.append(g); pl.cantos(P['labra'], g, -.35, 0, OSCURA, hueco=True, sin_base=CIMA + .02); pl.panel(P['sillar'], g, -.35, OSCURA, 9); alfeizar(P, pl, u, CIMA + .02, 1.0, .35)
    pano(P, pl, 0, CIMA - .02, 9, 5.05 - .5, hs); Z.imposta(P, pl, 0, 9, 4.0, .08, .14, tapas=False); C.pared(P, (x0, zs), (x1, zs), 2.0)
    # norte: los dos trozos a los lados del puente
    for a, b in ((-4.5, -3.8), (3.6, 4.5)):
        P = Pieza(); P['sillar'].caja(a - .15, CIMA - .02, zn - J, b + (.15 if b < 0 else .15), CIMA + 1.0, zn + J, PIEDRA, 'b', arriba=CLARA); C.pared(P, (a, zn), (b, zn), 1.0)
    # macizos a los lados de la terraza
    P = Pieza(); s = P['sillar']
    s.cara([(-6.0, CIMA + .3, .2), (-6.0, CIMA + .3, 9), (-4.65, CIMA + .3, 9), (-4.65, CIMA + .3, .2)], OSCURA)
    s.cara([(4.65, CIMA + .3, .2), (4.65, CIMA + .3, 9), (6.2, CIMA + .3, 9), (6.2, CIMA + .3, .2)], OSCURA)
    pl = Plano((6.1, .2), (6.1, 9)); pl.rect(s, 0, CIMA + .3, 8.8, 4.65, 0, PIEDRA)
    pl = Plano((-4.65, 8.9), (-6.05, 8.9)); pl.rect(s, 0, CIMA, 1.4, 4.55, 0, PIEDRA); pl = Plano((6.2, 8.9), (4.65, 8.9)); pl.rect(s, 0, CIMA, 1.55, 4.55, 0, PIEDRA)
    # grieta: caras de los macizos que dan al puente
    pl = Plano((6.05, .2 - .0), (3.6, .2)); pl.rect(s, 0, -1.0, 2.45, CIMA + .3, 0, PIEDRA); pl = Plano((-3.8, .2), (-5.95, .2)); pl.rect(s, 0, -1.0, 2.15, CIMA + .3, 0, PIEDRA)
    pl = Plano((3.6, .2), (-3.8, .2)); pl.rect(s, 0, -1.0, 7.4, CIMA - .02, 0, OSCURA)
    for a, b, y in (((-5.95, .2), (-5.95, -5.3), 3.35), ((6.05, -5.3), (6.05, .2), 4.65)):
        pl = Plano(a, b); g = box(0, -1.0, pl.L, y); hs = [(1.4, 1.5), (4.1, 1.5)]
        for u, v in hs:
            g = g.difference(Z.hueco_ventana(u, v, .42, .6)); Z.ventana(P, pl, u, v, .42, .6, manchas=M)
        pl.panel(s, g, 0, PIEDRA, 1.1); Z.imposta(P, pl, 0, pl.L, 1.0, .1, .16)
    C.nodo('vis_macizos_cima', P)
    # torrecillas, pináculos y braseros, fuera de la terraza
    P = Pieza()
    for x, z in ((-5.3, 8.55), (5.4, 8.55)):
        s, l = P['sillar'], P['labra']
        s.torno([(.62, 0), (.62, 4.1), (.78, 4.3), (.78, 4.65), (.6, 4.65)], 8, (x, CIMA, z), PIEDRA, suave=False, fase=math.pi / 8); l.torno([(.66, 4.6), (0, 6.6)], 8, (x, CIMA, z), OSCURA, suave=False, fase=math.pi / 8)
        l.torno([(.03, 6.4), (.13, 6.6), (.05, 6.75), (0, 7.1)], 4, (x, CIMA, z), CLARA, suave=False)
        for k in range(8):
            t = k * math.tau / 8; o = np.array([math.cos(t), 0, math.sin(t)]); u = np.array([-o[2], 0, o[0]]); q = np.array([x, CIMA + 2.9, z]) + o * .585
            P['hierro'].cara([q + u * .08, q - u * .08, q - u * .08 + [0, .7, 0], q + u * .08 + [0, .7, 0]], C.NEGRO)
        C.DATOS['almenas'].append(C.r2(x, CIMA + 7.4, z))
    for x in (-5.25, 5.35):
        for z in (.75, 4.4):
            Z.pinaculo(P, x, CIMA + .3, z, .5, 2.7)
        for z in (2.5, 6.5):
            P['sillar'].caja(x - .3, CIMA + .3, z - .3, x + .3, CIMA + .95, z + .3, PIEDRA, 'b', arriba=CLARA); Z.cesto(P, x, CIMA + .95, z, .8, brasero=True)
    C.nodo('vis_cima_remates', P)


def puente(M):
    """Lo que queda del puente: pretiles, mordiscos en los tableros, arcos por debajo y hierros torcidos."""
    P = Pieza(); s, l, h = P['sillar'], P['labra'], P['hierro']; r = C.azar
    # pretiles con su segmento
    for a, b, sale in (((-3.8, .2), (-3.8, -5.3), -1), ((3.6, -5.3), (3.6, .2), 1)):
        Q = Pieza(); pl = Plano(a, b); u = 0
        while u < pl.L - .05:
            L = min(pl.L - u, r.uniform(.5, .9)); L = pl.L - u if pl.L - u - L < .35 else L
            a_ = .5 * r.uniform(.8, 1.25)
            pl.perfil(Q['labra'], u, u + L, [(-.15, -.04 + CIMA), (.15, -.04 + CIMA), (.15, CIMA + a_ - .04), (.11, CIMA + a_), (-.11, CIMA + a_), (-.15, CIMA + a_ - .04)], C.vario(PIEDRA, .14)); u += L
        C.pared(Q, a, b, .7)
    # arcos de los tableros: el de la pasarela (entero) y el del salto (roto)
    fondo = lambda z: CIMA - .28 - .95 * abs((z + 2.6) / 2.8) ** 2.4
    zz = np.linspace(-5.24, .2, 13)
    for x0, x1, tramos in ((T.PASARELA[0], 3.75, [(-5.24, .2)]), (-3.95, T.HUECO_PUENTE[2], [(-5.24, T.HUECO_PUENTE[1]), (T.HUECO_PUENTE[3], .2)])):
        for za, zb in tramos:
            Zs = np.linspace(za, zb, max(3, round((zb - za) / .4)) + 1)
            for a, b in zip(Zs, Zs[1:]):
                s.cara([(x0, fondo(a), a), (x1, fondo(a), a), (x1, fondo(b), b), (x0, fondo(b), b)], OSCURA)
                for x, d in ((x0, -1), (x1, 1)):
                    f = [(x, fondo(a), a), (x, fondo(b), b), (x, CIMA - .01, b), (x, CIMA - .01, a)]; s.cara(f if d < 0 else f[::-1], PIEDRA)
            for z, d in ((za, -1), (zb, 1)):
                if z not in (-5.24, .2):               # corte del derrumbe, con cascotes trabados
                    f = [(x0, fondo(z), z), (x1, fondo(z), z), (x1, CIMA - .01, z), (x0, CIMA - .01, z)]; s.cara(f if d > 0 else f[::-1], OSCURA)
                    for k in range(12):
                        e = r.uniform(.09, .2); q = C.Malla('labra').caja(-e, -e * .7, -e, e, e * .7, e, C.vario(PIEDRA, .2))
                        l.mete(q, (r.uniform(x0 + .2, x1 - .1), r.uniform(fondo(z) + .05, CIMA - .3), z + d * r.uniform(-.02, .1)), r.uniform(0, 3))
                    for k in range(3):
                        x = x0 + .5 + k * .7; h.tubo([(x, CIMA - .35, z), (x + .04, CIMA - .38, z + d * .3), (x + .1, CIMA - .62, z + d * .5)], .02, .012, 4, OXIDO)
    Z.cadena(P, Z.catenaria((-1.5, 1.7, -3.4), (2.35, 1.6, -2.0), 1.0, 13), .15)
    C.nodo('vis_puente', P)
