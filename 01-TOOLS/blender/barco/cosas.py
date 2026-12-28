"""Lo que va encima del barco: palos, velas, timón, faroles, carga, bandera y la cabeza del kraken."""
import math

import numpy as np

import casco as K
import trazado as T

MADERA, CLARA, OSCURA, LATON, HIERRO = K.MADERA, K.CLARA, K.OSCURA, K.LATON, K.HIERRO
TECHO = 5.2              # hasta aquí el palo se transparenta (pared); de aquí arriba es arboladura: siempre sólida


# ---------- piezas sueltas (apoyadas en y = 0) ----------
def barril(C, r=.34, h=.82):
    p = C.Pieza()
    perfil = [(r * .82, 0), (r * .95, h * .22), (r, h * .5), (r * .95, h * .78), (r * .82, h)]
    p['viga'].torno(perfil, 14, col=0xd0813f)
    p['viga'].torno([(r * .82, h), (r * .74, h), (r * .74, h - .03), (0, h - .03)], 14, col=0x9c5d2e, suave=False)
    for y in (.1, .3, .7, .9):
        a = np.interp(y * h, [q[1] for q in perfil], [q[0] for q in perfil]) + .012
        p['metal'].torno([(a - .02, y * h - .035), (a, y * h - .035), (a, y * h + .035), (a - .02, y * h + .035)], 14, col=HIERRO)
    return p


def cajon(C, s=.7, h=None):
    p, h = C.Pieza(), h or s * .85
    m = s / 2
    p['madera'].caja(-m, 0, -m, m, h, m, 0xd0813f, 'b')
    t, e = .07, .022
    for x in (-m, m - t):
        p['viga'].caja(x - (e if x < 0 else 0), 0, -m - e, x + t + (0 if x < 0 else e), h + e, -m + t, 0xf1ae63, 'b')
        p['viga'].caja(x - (e if x < 0 else 0), 0, m - t, x + t + (0 if x < 0 else e), h + e, m + e, 0xf1ae63, 'b')
    for z in (-m - e, m + e - .02):
        for y in (0, h - t):
            p['viga'].caja(-m, y, z, m, y + t, z + .02, 0xf1ae63)
        p['viga'].liston((-m + .05, .05, z + .01), (m - .05, h - .05, z + .01), .025, .08, 0xdf974d, arriba=(1, 1, 0))
    for x in (-m - e, m + e - .02):
        for y in (0, h - t):
            p['viga'].caja(x, y, -m, x + .02, y + t, m, 0xf1ae63)
        p['viga'].liston((x + .01, .05, -m + .05), (x + .01, h - .05, m - .05), .025, .08, 0xdf974d, arriba=(0, 1, 1))
    for x in (-1, 1):
        for z in (-1, 1):
            p['metal'].caja(*sorted((x * (m + .03), x * (m - .1)))[:1], h - .09, min(z * (m + .03), z * (m - .1)), max(x * (m + .03), x * (m - .1)), h + .032, max(z * (m + .03), z * (m - .1)), 0x8d949c, 'b')
    return p


def cofre(C, w=.9, d=.55):
    p = C.Pieza()
    h, r = .34, d / 2
    p['madera'].caja(-w / 2, 0, -r, w / 2, h, r, 0xae5d2d, 'ab')
    arc = [(-r * math.cos(a), h + r * .75 * math.sin(a)) for a in np.linspace(0, math.pi, 8)]
    for (z0, y0), (z1, y1) in zip(arc, arc[1:]):
        p['madera'].cara([(-w / 2, y0, z0), (-w / 2, y1, z1), (w / 2, y1, z1), (w / 2, y0, z0)], 0xba6632)
        for x in (-w / 2 - .005, -.05, w / 2 - .075):
            q = lambda y, z: (y - h) * 1.05 + h
            p['metal'].cara([(x, q(y0, 0) + .008, z0 * 1.04), (x, q(y1, 0) + .008, z1 * 1.04), (x + .08, q(y1, 0) + .008, z1 * 1.04), (x + .08, q(y0, 0) + .008, z0 * 1.04)], LATON)
    for s in (-1, 1):
        cs = [(s * w / 2, y, z) for z, y in arc]
        p['madera'].cara(cs if s < 0 else cs[::-1], 0x9c5126)
        for z in (-1, 1):
            p['metal'].caja(min(s * (w / 2 + .012), s * (w / 2 - .07)), 0, min(z * (r + .012), z * (r - .07)), max(s * (w / 2 + .012), s * (w / 2 - .07)), h, max(z * (r + .012), z * (r - .07)), LATON, 'ab')
    for z in (-r - .012, r):
        p['metal'].caja(-w / 2, h - .035, z, w / 2, h + .035, z + .012, LATON)
        p['metal'].caja(-.07, h - .1, z - .012, .07, h + .07, z + .024, 0xf0c860)
    return p


def canon(C, ruedas=True):
    """Cañón que apunta a -x."""
    p = C.Pieza()
    y = .42 if ruedas else .26
    tubo = [(0, -.82), (.05, -.82), (.075, -.76), (.05, -.7), (.17, -.66), (.185, -.5), (.165, -.48), (.16, 0), (.172, .02), (.15, .05), (.13, .7), (.16, .74), (.165, .82), (.1, .84), (.09, .7), (0, .7)]
    q = C.Malla(1)
    for i, (a, b) in enumerate(zip(tubo, tubo[1:])):
        q.torno([a, b], 14, col=0x1c1c20 if i >= len(tubo) - 3 else 0x4a4e56)
    for t in (-.49, .02, .72):
        q.torno([(.17, t - .03), (.185, t - .03), (.185, t + .02), (.16, t + .02)], 14, col=LATON)
    p['metal'].mete(q, (0, y, 0), M=[[0, -1, 0], [1, 0, 0], [0, 0, 1]])
    for z in (-.2, .2):
        p['madera'].caja(-.35, y - .3 if ruedas else 0, z - .045, .62, y - .06, z + .045, 0xae6833)
        p['madera'].caja(-.35, y - .07, z - .045, .15, y + .04, z + .045, 0xae6833, 'b')
        if ruedas:
            for x in (-.22, .48):
                w = C.Malla(1.5).torno([(0, -.04), (.13, -.04), (.13, .04), (.04, .045), (.04, .07), (0, .07)], 12, col=0x8a512b)
                p['viga'].mete(w, (x, .13, z * 1.35), M=np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]]) * (np.array([[1], [1], [1]])) if z > 0 else [[1, 0, 0], [0, 0, 1], [0, -1, 0]])
    p['madera'].caja(-.3, y - .3 if ruedas else 0, -.18, .55, y - .16, .18, 0x8a512b)
    return p


def farol(C, alto=.0):
    """Farol de latón; con `alto`, sobre un poste."""
    p = C.Pieza()
    if alto:
        p['viga'].torno([(.07, 0), (.05, .1), (.04, alto)], 8, col=0x9c5d2e)
    y = alto
    p['metal'].torno([(.05, y), (.15, y + .02), (.15, y + .06), (.12, y + .08)], 8, col=LATON, suave=False)
    p['luz'].torno([(.1, y + .08), (.125, y + .34)], 8, col=C.color(0xffd98a), suave=False)
    for k in range(4):
        a = math.tau * k / 4 + .39
        c, s = math.cos(a), math.sin(a)
        p['metal'].liston((c * .115, y + .07, s * .115), (c * .135, y + .35, s * .135), .02, .02, LATON)
    p['metal'].torno([(.16, y + .34), (.16, y + .37), (.05, y + .47), (.03, y + .5), (.03, y + .53), (0, y + .55)], 8, col=LATON, suave=False)
    return p


def rollo(C, r=.28, vueltas=4):
    q = C.Pieza()
    n = 9
    q['viga'].tubo([((r - .012 * i / n) * math.cos(math.tau * i / n), .035 + .055 * i / n, (r - .012 * i / n) * math.sin(math.tau * i / n)) for i in range(n * vueltas)], .034, .034, 5, 0xd8b880)
    return q


def balas(C):
    q = C.Pieza()
    bola = lambda x, y, z: q['metal'].torno([(.1 * math.sin(a), .1 - .1 * math.cos(a)) for a in np.linspace(0, math.pi, 6)], 9, (x, y, z), 0x3c4048)
    for i in range(3):
        for j in range(3):
            bola(i * .2 - .2, .03, j * .2 - .2)
    for i in range(2):
        for j in range(2):
            bola(i * .2 - .1, .17, j * .2 - .1)
    bola(0, .31, 0)
    q['viga'].caja(-.34, 0, -.34, .34, .05, .34, 0x9c5d2e, 'b')
    return q


def saco(C):
    q = C.Pieza()
    q['tela'].torno([(.05, 0), (.24, .03), (.27, .16), (.2, .32), (.08, .4), (.13, .47), (.03, .46), (0, .44)], 11, col=0xc9b07c)
    q['viga'].torno([(.085, .375), (.1, .4), (.085, .425)], 8, col=0x8a5d2d)
    return q


def ancla(C):
    q = C.Pieza()
    q['metal'].liston((0, .1, 0), (0, 1.25, 0), .09, .09, HIERRO)
    q['viga'].liston((-.4, 1.08, 0), (.4, 1.08, 0), .1, .1, 0xae6833)
    q['metal'].tubo([(.5 * math.sin(a), .55 - .5 * math.cos(a), 0) for a in np.linspace(-1.45, 1.45, 13)], .055, .055, 7, HIERRO)
    for s in (-1, 1):
        x, y = s * .5, .5
        q['metal'].cara([(x - s * .02, y + .24, 0), (x - .11, y - .05, .05), (x + .11, y - .05, .05)], HIERRO)
        q['metal'].cara([(x - s * .02, y + .24, 0), (x + .11, y - .05, -.05), (x - .11, y - .05, -.05)], HIERRO)
        q['metal'].cara([(x - s * .02, y + .24, 0), (x + .11, y - .05, .05), (x + .11, y - .05, -.05)], HIERRO)
        q['metal'].cara([(x - s * .02, y + .24, 0), (x - .11, y - .05, -.05), (x - .11, y - .05, .05)], HIERRO)
    q['metal'].tubo([(.1 * math.cos(a), 1.36 + .1 * math.sin(a), 0) for a in np.linspace(0, math.tau, 11)], .03, .03, 6, HIERRO)
    return q


def timon(C, r=.62):
    """Rueda en el plano xy, con el eje en el origen."""
    q = C.Pieza()
    aro = lambda R, g, c, t: q[t].tubo([(R * math.cos(a), R * math.sin(a), 0) for a in np.linspace(0, math.tau, 33)], g, g, 8, c)
    aro(r, .048, 0xd0813f, 'viga'); aro(r - .055, .02, LATON, 'metal')
    eje = C.Malla(1.5).torno([(0, -.1), (.13, -.1), (.13, .06), (.07, .1), (0, .11)], 14, col=LATON)
    q['metal'].mete(eje, M=[[1, 0, 0], [0, 0, -1], [0, 1, 0]])
    for k in range(8):
        a = math.tau * k / 8
        c, s = math.cos(a), math.sin(a)
        rad = [(.1, .028), (r * .45, .042), (r * .6, .026), (r - .05, .034), (r + .06, .03), (r + .12, .046), (r + .24, .036), (r + .27, .01)]
        q['viga'].tubo([(c * t, s * t, 0) for t, _ in rad], 0, 0, 7, 0xe39c56, radios=[g for _, g in rad])
    return q


# ---------- palos y velas ----------
def palo(C, k, x, z, y0, alto, r, islote=True):
    """La parte baja, transparentable, y la alta con sus vergas."""
    q = C.Pieza()
    tapa = y0 + TECHO
    q['viga'].torno([(r * 1.12, 0), (r, .5), (r * .93, TECHO)], 16, (x, y0, z), 0xc77a3d)
    q['viga'].torno([(r * 1.9, 0), (r * 1.9, .1), (r * 1.55, .16), (r * 1.55, .24), (r * 1.1, .3)], 16, (x, y0, z), 0x9c5d2e, suave=False)
    for h in (.5, .62, 1.5, 2.6, 2.72, 3.9):
        q['metal'].torno([(r * .99, h - .04), (r * 1.1, h - .04), (r * 1.1, h + .04), (r * .99, h + .04)], 16, (x, y0, z), HIERRO if h != .62 else LATON)
    n = 9                                      # cabo enrollado
    q['viga'].tubo([(x + r * 1.13 * math.cos(math.tau * i / n), y0 + .8 + .055 * i / n, z + r * 1.13 * math.sin(math.tau * i / n)) for i in range(n * 5)], .032, .032, 5, 0xd8b880)
    C.pared(k, q, (x - .25, z), (x + .25, z), TECHO, solido=True)
    arr = C.Malla(1.5)
    arr.torno([(r * .93, 0), (r * .6, alto - TECHO), (0, alto - TECHO + .1)], 12, (x, tapa, z), 0xbe7335)
    return arr


def vela(C, tela, viga, x, z, y0, y1, a0, a1, panza, remate=True):
    """Vela cuadra a rayas azules y crema entre dos vergas, hinchada hacia proa (+z)."""
    n, m = 9, 8
    P = lambda u, v: (x + (u - .5) * (a0 + (a1 - a0) * v) * (1 - .05 * math.sin(math.pi * v)), y0 + (y1 - y0) * v + (.0 if v > .5 else .22 * (1 - (2 * u - 1) ** 2) * (1 - 2 * v)),
                      z + panza * math.sin(math.pi * min(1, v * .96 + .04)) * (.35 + .65 * math.cos((u - .5) * 2.5)))
    for i in range(n):
        c = 0x2f6ed0 if i % 2 else 0xf0e6cc
        for j in range(m):
            u0, u1, v0, v1 = i / n, (i + 1) / n, j / m, (j + 1) / m
            q = [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)]
            som = .82 + .22 * math.sin(math.pi * (v0 + .5 / m))
            tela.cara(q, C.color(c) * som)
    for y, a in ((y0, a0), (y1, a1)):
        L = a / 2 + .55
        viga.tubo([(x - L, y + .03, z - .02), (x - L * .5, y + .05, z), (x, y + .06, z), (x + L * .5, y + .05, z), (x + L, y + .03, z - .02)], 0, 0, 8, 0x9c5d2e, radios=[.05, .11, .13, .11, .05])


def construye(C, vida):
    k = K.SIGUIENTE
    viga, velamen = C.malla('viga'), []           # velamen: una malla por palo, para aclararlas por separado
    cabos = C.Malla(1.0)
    cuerda = lambda a, b, cae=0.0, g=.022: cabos.tubo([(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - cae * math.sin(math.pi * t), a[2] + (b[2] - a[2]) * t) for t in (np.linspace(0, 1, 6 if cae else 2))], g, g, 4, 0x6a5236)
    PALOS = [(*T.TRINQUETE, T.H_PROA, 13.2, .3, ((5.5, 9.6, 8.6, 7.2), (10.2, 12.9, 6.2, 4.8))), (*T.MAYOR, 0, 16.6, .36, ((5.7, 11.2, 11.4, 9.2), (11.9, 15.6, 8, 5.8))),
             (0, -27.55, T.H_POPA, 10.8, .22, ((5.4, 8.6, 5.8, 4.8),))]
    for x, z, y0, alto, r, velas in PALOS:
        viga.mete(palo(C, k, x, z, y0, alto, r)); k += 1
        tela = C.malla('tela'); velamen.append(tela)
        for a, b, w0, w1 in velas:
            vela(C, tela, viga, x, z + r + .16, a + y0, b + y0, w0, w1, 1.1)
        cofa = y0 + velas[0][1] + .3
        viga.torno([(r * .8, cofa - .3), (.85, cofa), (.95, cofa + .02), (.95, cofa + .1), (0, cofa + .1)], 12, (x, 0, z), 0x9c5d2e, suave=False)
        for q in range(10):
            a = math.tau * q / 10
            viga.liston((x + .88 * math.cos(a), cofa + .1, z + .88 * math.sin(a)), (x + .95 * math.cos(a), cofa + .55, z + .95 * math.sin(a)), .06, .06, 0xd0813f)
        viga.tubo([(x + .96 * math.cos(a), cofa + .57, z + .96 * math.sin(a)) for a in np.linspace(0, math.tau, 13)], .05, .05, 6, 0xe39c56)
        # obenques con flechastes, desde la borda
        for s in (-1, 1):
            pies = [(s * (float(K.manga(z - d)) + .16), float(K.borda(z - d)), z - d) for d in ((1.2, 2.0, 2.8) if z > 10 else (-.3, .55, 1.4))] if z > -20 else [(s * 4.9, 3.0, -27.9), (s * 4.9, 3.0, -28.4)]
            punta = (x, cofa, z)
            for a in pies:
                cuerda(a, punta)
            for t in np.arange(.08, .88, .07):
                L = lambda a: tuple(a[i] + (punta[i] - a[i]) * t for i in range(3))
                cuerda(L(pies[0]), L(pies[-1]), g=.014)
    # bauprés y estays: solo cabos, la tela va únicamente en las vergas
    viga.tubo([(0, 1.9, 29.6), (0, 3.4, 34), (0, 4.6, 37.6)], .24, .1, 10, 0xbe7335)
    tope = lambda i: (PALOS[i][0], PALOS[i][2] + PALOS[i][3] - .3, PALOS[i][1])
    for a, b, cae in (((0, 4.5, 37.3), tope(0), .3), ((0, 3.3, 33.8), (tope(0)[0], 10, tope(0)[2]), .2), (tope(0), tope(1), .5), (tope(1), tope(2), .6)):
        cuerda(a, b, cae)
    # todo se ve también en el mapa completo; las velas, translúcidas (darVidaBarco en assets/kraken.js)
    for i, m in enumerate(velamen):
        C.nodo(f'nocast_velas_{i}', m, 'tela')
    C.nodo('nocast_arboladura', viga, 'viga'); C.nodo('nocast_cabos', cabos, 'liso')

    # ---------- timón ----------
    q = C.Pieza()
    x, z = T.TIMON
    y = T.H_POPA
    q['madera'].caja(x - .13, y, z - .14, x + .13, y + 1.02, z + .14, 0xae6833, 'b')
    q['viga'].caja(x - .2, y, z - .2, x + .2, y + .4, z + .2, 0xd0813f, 'b'); q['metal'].caja(x - .2, y + .36, z - .2, x + .2, y + .42, z + .2, LATON, 'b')
    q['viga'].caja(x - .18, y + .98, z - .17, x + .18, y + 1.24, z + .17, 0xd0813f, 'b')
    q.pon(timon(C), (x, y + 1.1, z + .27), .0, M=C.giro(0) @ np.array([[math.cos(.2), -math.sin(.2), 0], [math.sin(.2), math.cos(.2), 0], [0, 0, 1]]))
    C.pared(k, q, (x - .5, z + .2), (x + .5, z + .2), 2.05); k += 1

    # ---------- carga: fuera de la calle, o dentro de las islas ----------
    p = C.Pieza()
    b, bp, cj, cp, cf, cn, rl, bl, sc = barril(C), barril(C, .27, .62), cajon(C, .72), cajon(C, .5), cofre(C), canon(C), rollo(C), balas(C), saco(C)
    P, Q = T.H_PROA, T.H_POPA
    pon = lambda o, x, z, y=0, ry=0.0, e=1.0: p.pon(o, (x, y, z), ry, e, tono=C.azar.uniform(.92, 1.08))
    # isla del trinquete y escotilla
    for o, x, z, r in ((rl, 1.6, 18.2, 0), (bp, 2.9, 17.4, 0), (sc, 2.35, 17.7, .4), (rl, -1.2, 19.1, 0), (cp, 1.55, 20.9, .5), (bl, .45, 21.7, .3)):
        pon(o, x, z, P, r)
    p['madera'].caja(-1.0, 0, 2.4, 1.0, .2, 7.2, 0xa96332, 'b'); p['liso'].caja(-.86, .19, 2.54, .86, .205, 7.06, 0x1c120c, 'b')
    for x in np.arange(-.75, .8, .25):
        p['viga'].caja(x - .05, .2, 2.5, x + .05, .26, 7.1, 0xe39c56, 'bns')
    for z in np.arange(2.75, 7.1, .3):
        p['viga'].caja(-.9, .22, z - .05, .9, .275, z + .05, 0xf1ae63, 'beo')
    for o, x, z, r, h in ((b, -.62, .55, 0, 0), (cp, .72, .75, .3, 0), (rl, .05, 6.4, 0, .27), (cf, 0, 3.4, .5, .27), (sc, .5, 4.2, 1, .27)):
        pon(o, x, z, h, r)
    # huecos entre las cuestas: al pie del mamparo
    for o, x, z, r in ((b, -2.2, 13.9, 0), (b, -1.5, 14.1, 0), (cj, -.4, 13.9, .1), (cp, .5, 14, .5), (bp, 3.0, 13.9, 0), (cf, 1.9, 13.9, 0), (rl, .3, 12.4, 0),
                       (b, -2.6, -14.7, 0), (bp, -1.9, -14.8, 0), (cj, 2.7, -14.6, -.15), (sc, 1.95, -14.7, .4)):
        pon(o, x, z, 0, r)
    # márgenes junto a la borda
    cubre = [(cn, 7.72, 5.6 + 1.5, -1, 0), (cn, 7.72, -8.2, -1, 0), (cn, 7.72, 1.6, -1, 0), (cn, -7.72, 7.3, 1, 0), (cn, -7.72, .6, 1, 0), (cn, -7.72, -11.4, 1, 0)]
    for o, x, z, s, h in cubre:
        pon(o, x, z, h, 0 if s > 0 else math.pi, .72)
    for x, z, y in ((7.75, 9.9, 0), (-7.75, 9.9, 0), (7.75, -.4, 0), (-7.75, -2.4, 0), (7.72, -10.4, 0), (-7.72, -9.0, 0)):
        pon(bp, x, z, y, 0, .82)
    for o, x, z, r, e in ((cj, 6.4, 17.2, .2, 1), (b, 6.35, 18.1, 0, 1), (bp, 6.9, 16.3, 0, 1), (cf, 5.4, 23.4, .75, 1), (rl, 4.6, 24.4, 0, 1), (cj, -6.75, 17.6, -.1, .85), (b, -6.85, 16.6, 0, .9), (b, -4.4, 24.2, 0, 1),
                          (cp, -3.6, 25.2, .6, 1), (sc, -5.2, 23.4, 0, 1), (bl, 3.4, 25.6, .5, 1), (rl, -2.6, 26.8, 0, 1), (rl, 2.4, 27.6, 0, 1)):
        pon(o, x, z, P, r, e)
    for o, x, z, r, e in ((cj, 6.95, -20.4, .1, .8), (bp, 6.85, -19.4, 0, 1), (b, -6.9, -17.2, 0, .8), (cf, -4.9, -26.3, .8, .9), (sc, 5.4, -25.4, 0, 1), (bp, 4.6, -26.8, 0, 1), (rl, -6.4, -22.8, 0, .8)):
        pon(o, x, z, Q, r, e)
    p.pon(ancla(C), (4.3, P + .1, 26.0), .9, .9, M=None)
    p.nodos('vis_carga')
    # lumbrera: cristales con luz de la cámara de debajo
    p = C.Pieza()
    x0, z0, x1, z1 = -1.36, -18.46, 1.36, -17.34
    p['madera'].caja(x0, Q, z0, x1, Q + .3, z1, 0xa96332, 'ab')
    zm = (z0 + z1) / 2
    for s in (-1, 1):
        e = z0 if s < 0 else z1
        q = [(x0, Q + .3, e), (x1, Q + .3, e), (x1, Q + .62, zm), (x0, Q + .62, zm)]
        p['luz'].cara(q if s > 0 else q[::-1], C.color(0xffb95c) * .8)
        for x in np.linspace(x0 + .05, x1 - .05, 6):
            p['viga'].liston((x, Q + .3, e), (x, Q + .63, zm), .08, .05, 0xe39c56)
        p['viga'].liston((x0, Q + .31, e), (x1, Q + .31, e), .1, .07, 0xf1ae63)
    p['viga'].liston((x0, Q + .64, zm), (x1, Q + .64, zm), .12, .07, 0xf1ae63)
    for x in (x0, x1):
        q = [(x, Q + .3, z0), (x, Q + .3, z1), (x, Q + .62, zm)]
        p['madera'].cara(q if x < 0 else q[::-1], 0xa96332)
    # puerta y ventanas del castillo, entre las dos escaleras
    z = T.Z_ALTO
    p['viga'].caja(-.62, 0, z, .62, 1.14, z + .07, 0xeba75a, 'bn'); p['madera'].caja(-.5, 0, z + .03, .5, 1.03, z + .1, 0x8a4422, 'bn')
    p['metal'].torno([(0, 0), (.05, .02), (.04, .06), (0, .07)], 8, (.34, .5, z + .1), LATON)
    for y in (.25, .8):
        p['metal'].caja(-.5, y - .035, z + .09, .1, y + .035, z + .115, HIERRO)
    for x in (-1.25, 1.55):
        p['viga'].caja(x - .3, .36, z, x + .3, .98, z + .08, 0xeba75a, 'n'); p['luz'].caja(x - .23, .43, z + .05, x + .23, .91, z + .09, C.color(0xffb95c), 'n')
        p['viga'].caja(x - .02, .43, z + .06, x + .02, .91, z + .11, 0xd0813f, 'n'); p['viga'].caja(x - .23, .65, z + .06, x + .23, .69, z + .11, 0xd0813f, 'n')
    # espejo de popa: ventanales y escudo
    for x in (-3.3, -2.0, -.7, .7, 2.0, 3.3):
        y0, y1, z = -.3, .75, K.Z_POPA
        p['viga'].caja(x - .48, y0 - .1, z - .12, x + .48, y1 + .1, z, LATON, 's'); p['luz'].caja(x - .38, y0, z - .14, x + .38, y1, z - .1, C.color(0xffb95c), 's')
        for d in (-.13, .13):
            p['viga'].caja(x + d - .02, y0, z - .16, x + d + .02, y1, z - .12, 0xd0813f, 's')
    # barandilla torneada sobre la regala de popa
    fin = K.Z_POPA + .05
    base = float(K.borda(K.Z_POPA))
    for x in np.arange(-4.8, 4.9, .48):
        p['viga'].torno([(.05, 0), (.075, .12), (.035, .24), (.07, .38), (.05, .48)], 7, (x, base, fin), 0xe39c56)
    p['viga'].liston((-5.1, base + .52, fin), (5.1, base + .52, fin), .2, .1, 0xfdba68)
    for x in (-5.05, 0, 5.05):
        p['metal'].caja(x - .13, base - .02, fin - .13, x + .13, base + .62, fin + .13, LATON, 'b')
    # faroles
    for x, z in K.FAROLES:
        y = K.cubierta(z)
        if abs(x) > 6.6:
            y, x = float(K.borda(z)), math.copysign(float(K.manga(z)) - .15, x)
            p.pon(farol(C, .18), (x, y, z))
        elif z < -26:
            p.pon(farol(C, .55), (x * 1.35, base + .5, fin), 0, 1.35)
        else:
            p.pon(farol(C, .5), (x, y, z), 0, .9)
    # mascarón: voluta dorada bajo el bauprés
    p['metal'].tubo([(0, -1.6, 30.9), (0, -.3, 31.7), (0, .9, 32.2), (0, 1.7, 32.9), (0, 2.1, 33.6), (0, 1.75, 34.1), (0, 1.35, 33.8), (0, 1.5, 33.45)], 0, 0, 10, LATON, radios=[.1, .3, .42, .4, .3, .22, .16, .1])
    for s in (-1, 1):
        p['metal'].tubo([(s * 2.6, .9, 28.6), (s * 1.6, .7, 30.2), (s * .7, .7, 31.3), (s * .25, 1.0, 32.2)], .06, .13, 8, LATON)
    p.nodos('vis_adorno')

    # ---------- bandera, en un pico del palo de popa: la ondea el motor ----------
    C.EJES['bandera'] = (.3, 5.1, -27.55)
    f = C.malla('bandera')
    n, m, L, H = 12, 6, 2.5, 1.6
    pt = lambda i, j: (i / n * L, -H * j / m - .1 * (i / n) ** 2, .2 * math.sin(i / n * 5.6 + j / m * .8) * (i / n) ** .7)
    for i in range(n):
        for j in range(m):
            q = [(i, j + 1), (i + 1, j + 1), (i + 1, j), (i, j)]
            f.cara([pt(*a) for a in q], 0xffffff, uv=[(a[0] / n, 1 - a[1] / m) for a in q])
    C.nodo('vis_bandera_tela', f, 'bandera', padre='bandera')

    # ---------- el kraken ----------
    cab = (14.2, -1.35, -13.5)
    C.EJES['kraken_cabeza'] = cab
    kraken(C)
    vida.update(brecha=(T.Z_BRECHA[0] + T.Z_BRECHA[1]) / 2, casco=[8.05, 30.0, 1.2],
                asoman=[[14.8, -3.6, 5.2, 3.14], [-13.2, 3.5, 5.0, 0], [13.2, 12.5, 4.6, 3.14], [-14.4, -15.5, 5.4, 0], [-11.8, 21.5, 3.8, .3], [18.2, -9.4, 3.6, 1.6], [17.4, -18.4, 4.2, 4.2], [12.4, -22.8, 4.4, 2.9]])


def kraken(C):
    """Cabeza que mira a -x: manto echado hacia atrás, cejas, ojos verdes y brazos que se abren en el agua. y = 0 es el mar."""
    # (centro, radios, giro en z)
    bola = [((1.35, 2.75, 0), (2.35, 1.75, 1.85), .42), ((-.1, 1.35, 0), (1.45, 1.5, 1.6), 0), ((-.85, .55, 0), (1.0, 1.2, 1.15), 0), ((.9, -.2, 0), (2.1, 1.7, 1.9), 0)]
    for s in (-1, 1):
        bola.append(((-1.0, 2.0, s * .78), (.62, .32, .62), -.45))
        bola.append(((-.95, 1.35, s * .98), (.5, .46, .44), 0))

    def sdf(p):
        d = np.full(len(p), 9.0)
        for c, r, a in bola:
            q = p - c
            ca, sa = math.cos(a), math.sin(a)
            q = np.c_[q[:, 0] * ca + q[:, 1] * sa, -q[:, 0] * sa + q[:, 1] * ca, q[:, 2]]
            e = (np.linalg.norm(q / r, axis=1) - 1) * min(r)
            h = np.clip(.5 + .5 * (d - e) / .22, 0, 1)
            d = d * (1 - h) + e * h - .22 * h * (1 - h)
        return d
    O = np.array([0.25, 1.7, 0])
    nu, nv = 44, 30
    U, V = np.meshgrid(np.arange(nu + 1) * math.tau / nu, np.linspace(0, math.pi, nv + 1), indexing='ij')
    D = np.stack([np.sin(V) * np.cos(U), np.cos(V), np.sin(V) * np.sin(U)], -1).reshape(-1, 3)
    # radio: el cruce más lejano (bisección hacia dentro)
    ts = np.linspace(.2, 6, 120)
    R = np.zeros(len(D))
    for t in ts:
        R = np.where(sdf(O + D * t) < 0, t, R)
    lo, hi = R, R + (ts[1] - ts[0])
    for _ in range(12):
        mid = (lo + hi) / 2
        den = sdf(O + D * mid[:, None]) < 0
        lo, hi = np.where(den, mid, lo), np.where(den, hi, mid)
    S = O + D * lo[:, None]
    e = 1e-3
    N = np.stack([sdf(S + np.eye(3)[i] * e) - sdf(S - np.eye(3)[i] * e) for i in range(3)], 1)
    N /= np.linalg.norm(N, axis=1)[:, None]
    # arrugas y manchas
    man = .6 * np.sin(S[:, 0] * 3.1 + np.sin(S[:, 2] * 2.3) * 1.7) * np.sin(S[:, 1] * 2.7 + S[:, 2] * 1.9) + .6 * np.sin(S[:, 0] * 8 + S[:, 1] * 5 + 2 * np.sin(S[:, 2] * 6)) * np.sin(S[:, 2] * 9 + S[:, 1] * 3)
    base = C.color(0x4c5058)[None] * (1 + .34 * man[:, None]) * (.55 + .45 * np.clip(.5 + .6 * N[:, 1:2], 0, 1.2))
    piel = C.Malla(1)
    ix = lambda i, j: i * (nv + 1) + j
    for i in range(nu):
        for j in range(nv):
            q = [ix(i, j), ix(i + 1, j), ix(i + 1, j + 1), ix(i, j + 1)]
            for t in ((0, 1, 2), (0, 2, 3)):
                w = [q[a] for a in t]
                if S[w][:, 1].max() > -2:
                    piel.tri([S[w]], base[w][None], n=[N[w]])
    # púas: por el lomo del manto y sobre las cejas
    r = np.random.default_rng(5)
    for _ in range(38):
        u, v = r.uniform(-1.9, 1.9), r.uniform(.12, 1.35)
        k = np.argmin(((D - np.array([math.sin(v) * math.cos(u), math.cos(v), math.sin(v) * math.sin(u)])) ** 2).sum(1))
        p, n = S[k], N[k]
        h, w = r.uniform(.2, .42), r.uniform(.12, .19)
        t = np.cross(n, [0, 1, .3]); t /= np.linalg.norm(t); b = np.cross(n, t)
        punta = p + n * h + np.array([h * .5, h * .25, 0])
        pie = [p - n * .05 + (t * math.cos(a) + b * math.sin(a)) * w for a in np.arange(6) * math.tau / 6]
        for a in range(6):
            piel.cara([pie[a], pie[(a + 1) % 6], punta], 0x343840 if a % 2 else 0x5a5f68)
    for s in (-1, 1):
        for t, h in ((-.3, .3), (0, .42), (.35, .5), (.68, .42)):
            c = np.array([-1.38 + abs(t - .1) * .55, 2.02 + t * .62, s * (.55 + t * .8)])
            punta = c + np.array([-.12, h, s * .18])
            pie = [c + np.array([math.cos(a) * .15, -.08, math.sin(a) * .15]) for a in np.arange(5) * math.tau / 5]
            for a in range(5):
                piel.cara([pie[(a + 1) % 5], pie[a], punta], 0x343840 if a % 2 else 0x5a5f68)
        # párpado de arriba: la ceja enfadada
        piel.tubo([(-1.62, 1.42, s * .42), (-1.72, 1.62, s * .7), (-1.6, 1.86, s * 1.04), (-1.25, 1.98, s * 1.36)], 0, 0, 9, 0x32363e, radios=[.1, .2, .21, .1])
    # brazos que salen de la cara y se abren sobre el agua
    for a0, L, sube in ((2.45, 3.4, .5), (-2.45, 3.4, .55), (2.9, 2.7, .35), (-2.9, 2.7, .3), (1.75, 3.6, .7), (-1.75, 3.6, .65), (1.0, 3.2, .4), (-1.0, 3.2, .45)):
        pts, rad = [], []
        x, z, a = math.cos(a0) * .9 - .2, math.sin(a0) * 1.0, a0
        for i in range(15):
            u = i / 14
            pts.append((x, .5 * (1 - u) ** 2 * 1.6 - .12 + sube * math.sin(math.pi * u) * .5 + max(0, u - .75) * 3.4 * sube - .95 * u ** .7, z))
            rad.append(.5 * (1 - u) ** .8 + .035)
            a += math.copysign(.02 + .42 * u ** 2, a0)
            x += math.cos(a) * L / 14; z += math.sin(a) * L / 14
        piel.tubo(pts, 0, 0, 10, 0x454952, radios=rad)
    C.nodo('vis_kraken_piel', C.Malla(1).mete(piel, esc=1.22), 'piel', padre='kraken_cabeza')
    ojo = C.Malla(1)
    for s in (-1, 1):
        c, r0 = np.array([-1.42, 1.42, s * .84]), .36
        eje = np.array([-.93, .06, s * .36]); eje /= np.linalg.norm(eje)
        t = np.cross([0, 1, 0], eje); t /= np.linalg.norm(t); b = np.cross(eje, t)
        filas, n = 6, 16
        P = lambda i, j: c + r0 * (eje * math.cos(i / filas * 1.45) + (t * math.cos(j * math.tau / n) * 1.12 + b * math.sin(j * math.tau / n) * .82) * math.sin(i / filas * 1.45))
        tono = [0xd8ffc0, 0xb6ff8c, 0x74f25a, 0x46d83c, 0x2aa830, 0x186a24]
        for i in range(filas):
            for j in range(n):
                q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]
                ojo.cara(q, tono[i])
        g = [c + eje * (r0 + .012) * .99 + b * h + t * w - eje * abs(h) * .28 for h, w in ((.26, 0), (.08, .055), (-.08, .055), (-.26, 0), (-.08, -.055), (.08, -.055))]
        ojo.cara(g[::-1], 0x0a1a08); ojo.cara(g, 0x0a1a08)
    C.nodo('nocast_kraken_ojos', C.Malla(1).mete(ojo, esc=1.22), 'luz', padre='kraken_cabeza')
