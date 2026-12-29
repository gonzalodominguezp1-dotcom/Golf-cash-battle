"""Interiores: galería de celdas, mazmorra inundada, gran sala y hueco de la torre con su foso. Bóvedas y tejados van en nodos
nocast_ceil_ (el juego los oculta desde el aire). Nada asoma sobre la pista por debajo de 1 m del suelo: las caras van en JUNTO."""
import math

import numpy as np
from shapely.geometry import Polygon, box

import comun as C
import piezas as Z
import trazado as T
from comun import CLARA, HIELO, HIERRO, JUNTO, NEGRO, OSCURA, OXIDO, PIEDRA, Pieza, Plano, ojiva

J = JUNTO
SUELO = T.H_BASE


# ---------- piezas de los interiores ----------
def arco(an, al, n=6):
    """Curva apuntada de (-an/2, 0) a (an/2, 0) por (0, al)."""
    a = an / 2; h = a * 1.25; R = (a * a + h * h) / (2 * a)
    t = np.linspace(0, math.asin(min(1, h / R)), n + 1)
    izq = [(-a + R - R * math.cos(q), R * math.sin(q) * al / h) for q in t]
    return izq + [(-x, y) for x, y in izq[::-1][1:]]


def boveda(P, eje, c, an, imp, al, s0, s1, nervios=(), n=6, paso=1.2, col=PIEDRA):
    """Cañón apuntado visto desde abajo, a lo largo de x o z, con arcos fajones en `nervios`."""
    V = (lambda u, y, s: (s, imp + y, c + u)) if eje == 'x' else (lambda u, y, s: (c + u, imp + y, s))
    m, l = P['sillar'], P['labra']
    q = arco(an, al, n)
    S = np.linspace(s0, s1, max(1, round((s1 - s0) / paso)) + 1)

    def mira(f, a_abajo):
        """Orienta la cara hacia el eje de la bóveda."""
        f = [np.array(p, float) for p in f]
        nn = np.cross(f[1] - f[0], f[2] - f[0])
        return f if nn @ (a_abajo - f[0]) > 0 else f[::-1]
    for (u0, y0), (u1, y1) in zip(q, q[1:]):
        for a, b in zip(S, S[1:]):
            m.cara(mira([V(u0, y0, a), V(u1, y1, a), V(u1, y1, b), V(u0, y0, b)], np.array(V(0, -1, (a + b) / 2))), C.vario(col, .06))
    g, w = .17, .15
    for s in nervios:
        dentro = [(u * (1 - 2 * g / an), y * (1 - g / al)) for u, y in q]
        for i in range(len(q) - 1):
            a, b, d, e = q[i], q[i + 1], dentro[i + 1], dentro[i]
            l.cara(mira([V(*e, s - w), V(*d, s - w), V(*d, s + w), V(*e, s + w)], np.array(V(0, -1, s))), CLARA)
            for sg in (-1, 1):
                l.cara(mira([V(*a, s + sg * w), V(*b, s + sg * w), V(*d, s + sg * w), V(*e, s + sg * w)], np.array(V(*a, s + sg * 9))), PIEDRA)


def mensula(P, pl, u, v, e=1.0):
    """Repisa de la que nace un arco: arranca a media altura, no estorba en el suelo."""
    pl.perfil(P['labra'], u - .2 * e, u + .2 * e, [(0, v - .5 * e), (.07, v - .42 * e), (.1, v - .2 * e), (.2, v - .1 * e), (.2, v), (0, v)], CLARA, cerrado=False)


def rendija(P, luz, pl, u, v, an, al, dato=True, fuerza=1.7):
    """Ventana estrecha por la que entra la luz gris. Devuelve su hueco."""
    g = Z.ventana(P, pl, u, v, an, al, luz=luz, fondo=.5, barrotes=an > .3, marco=.09)
    q = pl.P(u, v + al * .55, -.1)
    if dato:
        C.DATOS['rendijas'].append(C.r2(*q, pl.n[0], pl.n[2]))
    C.luz(*(q + pl.n * .9 - np.array([0, .3, 0])), 2.0, fuerza)
    Z.carambanos(P, pl, u - an / 2 - .1, u + an / 2 + .1, v - .1, .07, .18, 5)
    return g


def fuera(a, b, y0, y1, sa, sb, h):
    """Cara de fuera de un muro, en pieza aparte: así cada una sabe hacia dónde mira y el motor quita la que se ve por detrás."""
    P = Pieza(); pl = Plano(a, b); pl.rect(P['sillar'], 0, y0, pl.L, y1, 0, PIEDRA); C.pared(P, sa, sb, h)


def alfeizar(P, pl, u, v0, an, fondo, col=OSCURA):
    """Suelo de un vano ciego: sin él, bajo la reja se ve el cielo."""
    f = [pl.P(u - an / 2, v0 - .004, -fondo), pl.P(u + an / 2, v0 - .004, -fondo), pl.P(u + an / 2, v0 - .004, 0), pl.P(u - an / 2, v0 - .004, 0)]
    P['sillar'].cara(f if np.cross(f[1] - f[0], f[2] - f[0])[1] > 0 else f[::-1], col)


def arco_reja(P, pl, u, v0, an, imp, al, fondo=.22, sep=.19, col=OXIDO):
    """Vano ciego con reja de hierro. Devuelve su hueco."""
    g = ojiva(u, v0, an, imp, al, 5)
    pl.cantos(P['sillar'], g, -fondo, 0, OSCURA, hueco=True, sin_base=v0)
    pl.panel(P['hierro'], g, -fondo, NEGRO, 9); alfeizar(P, pl, u, v0, an, fondo)
    m = ojiva(u, v0, an + .34, imp, al * (an + .34) / an, 5).difference(ojiva(u, v0 - .1, an, imp, al, 5)).intersection(box(u - 9, v0 + 1.0, u + 9, 99))
    pl.bulto(P['labra'], m, 0, .05, C.vario(CLARA, .08))
    j = ojiva(u, v0, an + .34, imp, al * (an + .34) / an, 5).difference(ojiva(u, v0 - .1, an, imp, al, 5)).intersection(box(u - 9, v0, u + 9, v0 + 1.0))
    pl.bulto(P['labra'], j, 0, .03, C.vario(CLARA, .08))              # jambas hasta el suelo, menos salidas: por ahí rueda la bola
    Z.reja(P, pl, g, -min(.16, fondo * .6), sep=sep, r=.028, cruces=.62, col=col)
    return g


def baranda(P, a, b, y0, y1=None, alto=.62, piedra=True, postes=(True, True)):
    """Antepecho bajo de a hasta b (x, z) con el grueso de choque; y0, y1: suelo en cada punta."""
    y1 = y0 if y1 is None else y1
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); d = (b - a) / L
    Q = lambda s, y: (a[0] + d[0] * s, y0 + (y1 - y0) * s / L + y, a[1] + d[1] * s)
    s, l = P['sillar'], P['labra']
    e0, e1 = (.1 if q else 0 for q in postes)
    s.liston(Q(-e0, .06), Q(L + e1, .06), .3, .24, PIEDRA)
    n = max(1, round(L / (.3 if piedra else .22)))
    if piedra:
        for i in range(n):
            p = Q((i + .5) * L / n, 0); l.torno([(.055, .16), (.085, .3), (.045, .42), (.07, alto - .12)], 5, p, CLARA, suave=False)
        l.liston(Q(-e0, alto - .06), Q(L + e1, alto - .06), .28, .14, CLARA)
    else:
        m = P['hierro']
        for i in range(n + 1):
            m.barra(Q(i * L / n, .1), Q(i * L / n, alto), .02 if i % 4 else .034, OXIDO, 4)
        for h in (alto, .34):
            m.liston(Q(0, h), Q(L, h), .05, .05, HIERRO)
    for q in [v for v, si in zip((0, L), postes) if si]:
        p = Q(q, 0); l.caja(p[0] - .16, p[1] - .1, p[2] - .16, p[0] + .16, p[1] + alto + .16, p[2] + .16, CLARA, 'b')
        l.torno([(.2, 0), (.2, .05), (0, .2)], 4, (p[0], p[1] + alto + .16, p[2]), PIEDRA, suave=False, fase=math.pi / 4)


def celda(P, pl, u, an, hondo, puerta, cama):
    """Celda diminuta tras el muro: caja oscura, camastro de piedra o paja, reja gruesa. Devuelve su hueco."""
    s, l, h = P['sillar'], P['labra'], P['hierro']
    y0, y1 = SUELO, 2.95
    g = box(u - an / 2, y0, u + an / 2, y1)
    a, b, f = u - an / 2 - .18, u + an / 2 + .18, -hondo
    col = 0x5a646d
    pl.cantos(s, g, -.32, 0, OSCURA, hueco=True, sin_base=y0)
    s.cara([pl.P(a, y0, f), pl.P(b, y0, f), pl.P(b, y1, f), pl.P(a, y1, f)], col)
    s.cara([pl.P(a, y0, -.32), pl.P(a, y0, f), pl.P(a, y1, f), pl.P(a, y1, -.32)], col); s.cara([pl.P(b, y0, f), pl.P(b, y0, -.32), pl.P(b, y1, -.32), pl.P(b, y1, f)], col)
    s.cara([pl.P(a, y0, 0), pl.P(b, y0, 0), pl.P(b, y0, f), pl.P(a, y0, f)], 0x4a535b); s.cara([pl.P(a, y1, f), pl.P(b, y1, f), pl.P(b, y1, -.32), pl.P(a, y1, -.32)], 0x2c3238)
    lado = 1 if cama % 2 else -1
    c0, c1 = (b - .62, b) if lado > 0 else (a, a + .62)
    if cama % 3:
        pl.caja(l, c0, y0, f, c1, y0 + .36, -.62, PIEDRA, 'b')
    else:                                            # paja podrida
        for _ in range(16):
            p = pl.P(C.azar.uniform(c0, c1), y0 + C.azar.uniform(.02, .1), C.azar.uniform(f + .2, -.7)); t = C.azar.uniform(0, 3)
            h.liston(p, p + np.array([math.cos(t) * .34, C.azar.uniform(-.02, .06), math.sin(t) * .34]), .05, .03, 0x6b6038)
    if cama % 4 == 1:
        Z.cadena(P, Z.catenaria(pl.P(u - .3, 2.1, f + .04), pl.P(u + .3, 1.9, f + .04), .4), .12)
    Z.reja(P, pl, g, -.1, sep=.185, r=.032, cruces=.68, col=OXIDO, lados=5)
    pl.caja(l, u - an / 2 - .12, y1, 0, u + an / 2 + .12, y1 + .26, .07, CLARA)
    if puerta:                                       # marco de la puerta, sin cerradura
        for q in (u - .42, u + .42):
            pl.caja(h, q - .04, y0, -.09, q + .04, 2.62, -.03, HIERRO, 'b')
        pl.caja(h, u - .46, 2.56, -.09, u + .46, 2.65, -.03, HIERRO)
    return g


def pano(P, pl, u0, v0, u1, v1, huecos=(), col=PIEDRA, paso=1.1):
    g = box(u0, v0, u1, v1)
    for h in huecos:
        g = g.difference(h)
    pl.panel(P['sillar'], g, 0, col, paso)


# ---------- galería ----------
def galeria(luz, M):
    z0, z1 = -12.99, 9.0
    imp, al = 3.35, 1.25
    pares = [(z1 + J, -2.0), (-2.0, z0 - J)]         # dos tramos por lado: se transparentan por separado. Doblan la esquina
    for lado, x in ((-1, T.X_GAL[0] + J), (1, T.X_GAL[1] - J)):
        for a, b in pares:
            P = Pieza()
            pl = Plano((x, a), (x, b)) if lado < 0 else Plano((x, b), (x, a))
            U = (lambda z: a - z) if lado < 0 else (lambda z: z - b)
            hs = []
            for i, zc in enumerate(T.CELDAS):
                if b < zc < a:
                    hs.append(celda(P, pl, U(zc), 1.72, 2.1 if lado < 0 else 1.25, i % 2 == 0, i + (lado > 0)))
            for i in range(9):                        # pilares entre celdas: rendija alta o ménsula del arco
                zp = 7.8 - 2.4 * i
                if b < zp < a:
                    mensula(P, pl, U(zp), imp)
                    if lado < 0 and i % 2 == 1 and i < 9:
                        hs.append(rendija(P, luz, pl, U(zp), 1.95, .15, .75, fuerza=1.5))
            pano(P, pl, 0, SUELO - .02, pl.L, imp, hs)
            Z.imposta(P, pl, 0, pl.L, imp - .06, .07, .12, tapas=False)
            if a < 0:                                # último tramo: hielo
                Z.carambanos(P, pl, 1, pl.L - .3, imp - .05, .07, .5, 46)
            for k in range(3):
                u = C.azar.uniform(1, pl.L - 1); Z.mancha(M, pl, u, 3.2, .5, .7, .02, C.azar.choice((0, 2, 3)))
            sg = T.X_GAL[0] if lado < 0 else T.X_GAL[1]
            if lado > 0 and a > 0:                    # su cara de fuera, sobre la terraza: se aclara con el muro
                fuera((-5.95, 9), (-5.95, .2), T.H_CIMA + .3, 3.35, (sg, a), (sg, b), 2.4)
            C.pared(P, (sg, a), (sg, b), 2.4)
    P = Pieza()
    boveda(P, 'z', -9.0, 2.1, imp, al, z0, z1, [7.8 - 2.4 * i for i in range(9)])
    C.nodo('nocast_ceil_galeria', P)
    for z in (5, -1.2, -7.5, -11):
        C.DATOS['goteras'].append(C.r2(-9 + C.azar.uniform(-.8, .8), 4.1, z))


# ---------- gran sala ----------
def sala(luz, M):
    x0, x1, zn, zs = -10.2, 11.0, -19.6, -12.99
    imp, al = 3.6, 1.72; c, an = (zn + zs) / 2, zs - zn - 2 * J
    ejes = [-8.5, -6.4, -3.2, .6, 4.2, 7.0, 9.2]
    # norte: rendijas altas, tres juntas detrás del altar
    vent = [(-7.45, .34), (-4.8, .34), (-.75, .42), (.6, .56), (1.95, .42), (5.6, .34), (8.1, .34)]
    for a, b in ((x0, -2.0), (-2.0, 3.4), (3.4, x1)):
        P = Pieza(); pl = Plano((a, zn + J), (b, zn + J)); hs = []
        for x, w in vent:
            if a < x < b:
                hs.append(rendija(P, luz, pl, x - a, 1.95 if w < .5 else 2.05, w, 1.0, fuerza=2.0))
        for x in ejes:
            if a < x < b and x != .6:
                mensula(P, pl, x - a, imp)
        pano(P, pl, 0, SUELO - .02, pl.L, imp, hs); Z.imposta(P, pl, 0, pl.L, imp - .05, .08, .13, tapas=False)
        for _ in range(2):
            Z.mancha(M, pl, C.azar.uniform(.8, pl.L - .8), 2.0, 1.2, 1.4, .02, C.azar.choice((5, 6, 2)))
        C.pared(P, (a, zn), (b, zn), 2.7)
    # sur: bocas de la galería, del paso a la torre y de la mazmorra
    for a, b in ((-7.8 - J, -1.0 + J), (2.2 - J, 7.8 + J)):
        P = Pieza(); pl = Plano((b, zs - J), (a, zs - J)); L = pl.L; hs = []
        for u in ((L * .3, L * .7)):
            hs.append(arco_reja(P, pl, u, SUELO, 1.3, 2.0, .85))
        pano(P, pl, 0, SUELO - .02, L, imp, hs); Z.imposta(P, pl, 0, L, imp - .05, .08, .13, tapas=False)
        C.pared(P, (a, zs), (b, zs), 2.7)
    P = Pieza(); s = P['sillar']                      # dinteles con arco sobre las tres bocas, y los de la galería y la torre al otro lado
    for a, b, im, h in ((x0 + J, -7.8 - J, 2.5, .95), (-1 + J, 2.2 - J, 2.5, .98), (7.8 + J, 10.8 - J, 2.5, .98)):
        pl = Plano((b, zs - J), (a, zs - J)); L = pl.L
        g = ojiva(L / 2, 1.5, b - a, im, h, 6)
        pl.panel(s, box(0, 2.5, L, imp).difference(g), 0, PIEDRA, 1.2)
        fondo = .75 if a == -1 + J else .3
        for (u0, v0), (u1, v1) in zip(arco(b - a, h), arco(b - a, h)[1:]):
            P['labra'].cara([pl.P(L / 2 + u0, im + v0, 0), pl.P(L / 2 + u1, im + v1, 0), pl.P(L / 2 + u1, im + v1, -fondo), pl.P(L / 2 + u0, im + v0, -fondo)][::-1], CLARA)
        m = ojiva(L / 2, im, b - a + .36, im, h * 1.14, 6).difference(ojiva(L / 2, im - .1, b - a, im, h, 6)); pl.bulto(P['labra'], m.intersection(box(0, im, L, imp)), 0, .07, CLARA)
    C.nodo('nocast_ceil_dinteles', P)
    # testeros este y oeste
    for x, xs, a, b in ((x0 + J, x0, zs, zn), (x1 - J, x1, zn, zs)):
        P = Pieza(); pl = Plano((x, a), (x, b)); u = pl.L / 2
        hs = [arco_reja(P, pl, u, SUELO, 1.7, 2.1, 1.05)]
        if xs == x1:                                  # la sala es 20 cm más ancha que la mazmorra: el trozo que falta en la esquina
            Plano((x1 - J, zs - J), (10.8 - J, zs - J)).rect(P['sillar'], 0, SUELO - .02, .2, imp, 0, PIEDRA)
        pano(P, pl, 0, SUELO - .02, pl.L, imp, hs); Z.imposta(P, pl, 0, pl.L, imp - .05, .08, .13, tapas=False); C.pared(P, (xs, a), (xs, b), 2.7)
    P = Pieza()
    boveda(P, 'x', c, an, imp, al, x0, x1, ejes, 7)
    for x, a, b in ((x0 + J, zs, zn), (x1 - J, zn, zs)):   # tímpanos
        pl = Plano((x, a), (x, b)); q = arco(an, al, 7)
        pl.panel(P['sillar'], Polygon([(pl.L / 2 + u, imp + v) for u, v in q]).buffer(.02), 0, PIEDRA, 1.2)
    # cadenas que cuelgan de la bóveda
    for a, b in ((-6.4, -3.2), (4.2, 7.0), (-3.2, .6)):
        Z.cadena(P, Z.catenaria((a, 4.7, -15.4), (b, 4.6, -17), .55, 11), .15)
    for x, z in ((-8, -15.6), (2.6, -15.2), (8.6, -17.2)):
        Z.cadena(P, [(x, 5.05, z), (x, 3.5, z)], .15)
    C.nodo('nocast_ceil_sala', P)
    # fustes de los pilares: el juego pone la basa hasta y 1,7
    for b in T.hoyo['bumpers']:
        P = Pieza(); l = P['labra']
        x, z = b['x'], b['z']; top = imp + 1.45
        l.torno([(.27, 1.66), (.27, 3.75), (.33, 3.8), (.33, 3.9), (.29, 3.94)], 10, (x, 0, z), PIEDRA)
        for k in range(8):
            t = k * math.tau / 8 + .39; q = (x + math.cos(t) * .3, 0, z + math.sin(t) * .3)
            l.torno([(.075, 1.66), (.075, 3.78)], 6, q, CLARA)
        l.torno([(.4, 3.78), (.5, 4.0), (.52, 4.12), (.34, 4.14), (.42, top + .1)], 8, (x, 0, z), CLARA, suave=False, fase=math.pi / 8)
        l.torno([(.44, 1.62), (.44, 1.72), (.34, 1.8)], 8, (x, 0, z), CLARA, suave=False, fase=math.pi / 8)
        C.pared(P, (x - .3, z), (x + .3, z), 4.0)
    # altar: mesa helada con dos gradas dentro de su huella
    P = Pieza(); s, l = P['sillar'], P['labra']
    x, z, a, b = T.ALTAR; a += J; b += J
    s.caja(x - a, SUELO - .02, z - b, x + a, SUELO + .22, z + b, PIEDRA, 'b'); s.caja(x - a + .16, SUELO + .22, z - b + .1, x + a - .16, SUELO + .8, z + b - .1, PIEDRA, 'b')
    l.caja(x - a + .04, SUELO + .8, z - b + .02, x + a - .04, SUELO + .97, z + b - .02, C.color(HIELO) * .8, '')
    pl = Plano((x - a, z + b - .1), (x + a, z + b - .1))
    for u in (.55, 1.45, 2.35):
        pl.bulto(l, ojiva(u, SUELO + .28, .5, SUELO + .5, .24, 3), 0, .03, CLARA)
    Z.carambanos(P, pl, .1, 2 * a - .1, SUELO + .8, .06, .26, 30)
    C.pared(P, (x - a, z), (x + a, z), 1.1)
    C.luz(.6, 2.6, -18.0, 2.4, 1.6)
    C.DATOS['fijos'][:0] = [C.r2(-9, 1.45, -18.9, 0, 2.55), C.r2(.6, 2.15, -18.5, 0, 2.2)]


# ---------- hueco de la torre ----------
def torre(luz, M):
    x0, x1, zn, zs = -4.5, 4.5, -12.4, -5.39
    F0, F1, F2, F3 = T.FOSO; hondo = -4.9; techo = 5.32
    # norte: un muro a cada lado del paso, cada uno con su segmento, y el dintel. Con uno solo, el motor lo aclararía al ver la
    # bola por la puerta
    pl = Plano((x0, zn + J), (x1, zn + J)); L = pl.L; v0 = 2.5
    D = Pieza()                                        # jambas del paso y dintel: se ven también desde la sala
    for a, b, us, x, d in ((x0, -1.0 + J, (1.6, 3.0), -1.0 + J, 1), (2.2 - J, x1, (7.6,), 2.2 - J, -1)):
        P = Pieza()
        pano(P, pl, a - x0, SUELO - .02, b - x0, techo, [rendija(P, luz, pl, u, 3.85, .3, .75, fuerza=1.6) for u in us])
        Z.imposta(P, pl, a - x0, b - x0, 3.55, .09, .15, tapas=False)
        f = [(x, SUELO - .02, zn + J), (x, SUELO - .02, -12.99 - J), (x, v0, -12.99 - J), (x, v0, zn + J)]; D['sillar'].cara(f if d > 0 else f[::-1], PIEDRA)
        C.pared(P, (min(a, -1.0) if d > 0 else 2.2, zn), (-1.0 if d > 0 else b, zn), 2.6)
    P = D; paso = ojiva(5.1, 0, 2.9, v0, .98, 6)
    pano(P, pl, 3.65, v0, 6.55, techo, [paso]); pl.cantos(P['labra'], ojiva(5.1, v0, 2.9, v0, .98, 6), -.15, 0, CLARA, hueco=True, sin_base=v0)
    m = ojiva(5.1, 2.0, 3.3, v0, 1.12, 6).difference(ojiva(5.1, 1.9, 2.9, v0, .98, 6)).intersection(box(0, v0, 9, 9)); pl.bulto(P['labra'], m, 0, .07, CLARA)
    Z.imposta(P, pl, 3.65, 6.55, 3.55, .09, .15, tapas=False)
    C.nodo('vis_dintel_torre', P)
    # oeste (baja hasta el fondo del foso) y este
    P = Pieza(); pl = Plano((x0 + J, zs), (x0 + J, zn)); L = pl.L; U = lambda z: zs - z
    hs = [arco_reja(P, pl, U(-9.0), v, 1.2, v + .9, .75, .6) for v in (-2.1, -4.4)] + [rendija(P, luz, pl, U(z), 3.85, .3, .75, fuerza=1.6) for z in (-7.2, -10.6)]
    hs.append(arco_reja(P, pl, U(-9.0), 2.3, 1.1, 2.9, .6, .5))
    pano(P, pl, 0, hondo, L, techo, hs); Z.imposta(P, pl, 0, L, 3.55, .09, .15, tapas=False); C.pared(P, (x0, zs), (x0, zn), 2.6); fuera((-5.35, -13.1), (-5.35, -5.24), 3.3, 5.38, (x0, zs), (x0, zn), 2.6)
    P = Pieza(); pl = Plano((x1 - J, zn), (x1 - J, zs)); L = pl.L
    hs = [rendija(P, luz, pl, u, 3.85, .3, .75, fuerza=1.6) for u in (1.6, 3.5, 5.4)]
    pano(P, pl, 0, SUELO - .02, L, techo, hs); Z.imposta(P, pl, 0, L, 3.55, .09, .15, tapas=False); C.pared(P, (x1, zn), (x1, zs), 2.6); fuera((5.35, -5.24), (5.35, -13.1), 4.6, 5.38, (x1, zn), (x1, zs), 2.6)
    # sur: gran arco que da al puente
    P = Pieza(); s, l = P['sillar'], P['labra']
    hueco = lambda c: ojiva(c, 0, 7.4 - 2 * J, 3.2, 1.85, 9)
    q = Plano((x1, zs - J), (x0, zs - J)); q.panel(s, box(0, 2.75, 9, techo).difference(hueco(4.6)), 0, PIEDRA, 1.1)
    f = Plano((-6.0, -5.24), (6.2, -5.24)); f.panel(s, box(0, -1.0, 12.2, 5.45).difference(hueco(5.9).intersection(box(0, 2.19, 99, 99))), 0, PIEDRA, 1.1)
    for c, pl in ((4.6, q), (5.9, f)):
        m = ojiva(c, 3.2, 7.7, 3.2, 2.0, 9).difference(ojiva(c, 3.1, 7.1, 3.2, 1.85, 9)).intersection(box(-9, 3.2, 99, 5.3)); pl.bulto(l, m, 0, .08, CLARA)
    for (u0, v0), (u1, v1) in zip(arco(7.1, 1.85, 9), arco(7.1, 1.85, 9)[1:]):
        l.cara([(-.1 + u0, 3.2 + v0, -5.24), (-.1 + u0, 3.2 + v0, -5.54), (-.1 + u1, 3.2 + v1, -5.54), (-.1 + u1, 3.2 + v1, -5.24)], CLARA)
    for x, d in ((-3.8 + J, 1), (3.6 - J, -1)):
        c = [(x, 2.18, -5.24), (x, 2.18, -5.54), (x, 3.22, -5.54), (x, 3.22, -5.24)]; s.cara(c if d > 0 else c[::-1], PIEDRA)
    C.nodo('vis_alto_30_arco_torre', P)
    P = Pieza()                                      # los dos machones, con su segmento de la física
    for a, b in ((-4.5, -3.8 + J), (3.6 - J, 4.5)):
        Plano((b, zs - J), (a, zs - J)).rect(P['sillar'], 0, T.H_CIMA - .02, b - a, 2.75, 0, PIEDRA)
    C.pared(P, (-4.5, zs), (-3.8, zs), .6)
    # techo: ocho nervios hacia una clave
    P = Pieza(); s, l = P['sillar'], P['labra']; cx, cz = 0, (zn + zs) / 2
    s.cara([(x0, techo, zn), (x1, techo, zn), (x1, techo, zs), (x0, techo, zs)], 0x4a535c)
    for k in range(8):
        t = k * math.tau / 8 + math.pi / 8
        k2 = min(4.3 / max(abs(math.cos(t)), 1e-6), 3.3 / max(abs(math.sin(t)), 1e-6)); b = np.array([cx + math.cos(t) * k2, 4.55, cz + math.sin(t) * k2]); a = np.array([cx, techo - .1, cz])
        l.liston(a, (a + b) / 2 + [0, .22, 0], .24, .2, CLARA); l.liston((a + b) / 2 + [0, .22, 0], b, .24, .2, CLARA)
    l.torno([(0, -.34), (.34, -.22), (.4, 0)], 8, (cx, techo, cz), CLARA, suave=False)
    Z.cadena(P, [(-3.7, techo, -11.5), (-3.7, 3.7, -11.5)], .14); Z.cadena(P, [(-3.5, techo, -6.4), (-3.5, 5.0, -6.4)], .14)
    C.nodo('nocast_ceil_torre', P)
    # foso: cuatro lados con dos pisos de galerías
    P = Pieza(); s, l = P['sillar'], P['labra']
    for a, b, alto in (((F0, F1), (F2, F1), SUELO), ((F2, F3), (F0, F3), T.H_CIMA), ((F2, F1), (F2, F3), None)):
        pl = Plano(a, b); L = pl.L; hs = []
        n = 3 if L > 4 else 2
        for v in (-1.75, -4.4):
            for i in range(n):
                hs.append(arco_reja(P, pl, (i + .5) * L / n, v, .95, v + .85, .62, .55))
            Z.imposta(P, pl, 0, L, v + 1.95, .1, .16, tapas=False)
        if alto is None:                             # costado de la cuesta: sigue su altura
            zz = np.linspace(F1, F3, 9); y = C.altura(np.full(9, F2 + .05), zz); g = Polygon([(0, hondo), (L, hondo), *[(q - F1, h - .01) for q, h in zip(zz[::-1], y[::-1])]])
        else:
            g = box(0, hondo, L, alto - .01)
        for h in hs:
            g = g.difference(h)
        pl.panel(s, g, 0, PIEDRA, 1.0)
    s.cara([(F0, hondo, F1), (F0, hondo, F3), (F2, hondo, F3), (F2, hondo, F1)], 0x39424a)
    for z, y in ((F1, SUELO), (F3, T.H_CIMA)):
        a = (-3.7 if z == F1 else F0 + .15, z); Q = Pieza(); baranda(Q, a, (F2, z), y, postes=(True, False)); C.pared(Q, a, (F2, z), 1.2)
    zz = [-10.9, -9.75, -8.6, -7.4]; h = [float(C.altura(F2 + .2, z)) for z in zz]
    Q = Pieza()
    for i in range(3):
        baranda(Q, (F2, zz[i]), (F2, zz[i + 1]), h[i], h[i + 1], postes=(True, i == 2))
    C.pared(Q, (F2, zz[0]), (F2, zz[3]), 1.3)
    C.nodo('vis_foso', P)
    C.luz(-2, -2.6, -9, 2.6, 1.3); C.luz(-2, 1.4, -9, 3.0, .7)
    C.DATOS['fijos'].append(C.r2(-2.0, -3.3, -9.0, .5, 2.6))
    C.DATOS['goteras'] += [C.r2(-3.2, 5.0, -11.8), C.r2(3.4, 5.0, -11.6)]


# ---------- mazmorra ----------
def mazmorra(luz, M):
    x0, x1, zn, zs = 6.2, 10.8, -13.0, 9.0
    hondo, imp, al = -1.3, 2.75, 1.75; c, an = (x0 + x1) / 2, x1 - x0 - 2 * J
    arcos = [7.6, 5.0, 2.4, -.9, -3.6, -6.2, -8.8, -11.4]
    for lado in (-1, 1):
        for a, b in ((zs + J, -1.0), (-1.0, zn - J)):    # doblan las esquinas: sin ese palmo queda una rendija
            P = Pieza(); x = x0 + J if lado < 0 else x1 - J
            pl = Plano((x, a), (x, b)) if lado < 0 else Plano((x, b), (x, a)); U = (lambda z: a - z) if lado < 0 else (lambda z: z - b)
            hs = []
            for z in arcos:
                if b < z < a:
                    mensula(P, pl, U(z), imp, 1.1)
            if lado > 0 and a > 0:                    # gran boca con rastrillo que da al mar
                u = U(4.4); g = ojiva(u, hondo + .5, 2.5, 1.2, 1.35, 7)
                pl.cantos(P['sillar'], g, -1.2, 0, OSCURA, hueco=True); [pl.panel(luz, g.intersection(box(0, y0_, 99, y1_)), -1.2, C.color(col_), 9) for y0_, y1_, col_ in ((-2, -.1, 0x2c3f4a), (-.1, .3, 0x40555f), (.3, .55, 0x62777f), (.55, 1.0, 0x7d919b), (1.0, 1.7, 0x889ca6), (1.7, 9, 0x778b96))]   # mar, horizonte y cielo
                m = ojiva(u, hondo + .5, 3.1, 1.2, 1.35 * 1.22, 7).difference(ojiva(u, hondo + .4, 2.5, 1.2, 1.35, 7)); pl.bulto(P['labra'], m, 0, .1, CLARA)
                Z.reja(P, pl, g.intersection(box(0, .55, 99, 9)), -.5, .3, .045, .42, OXIDO, 4); hs.append(g)
                C.DATOS['rendijas'] += [C.r2(x - .1, 1.9, 4.0, -1, 0), C.r2(x - .1, 1.9, 4.9, -1, 0)]; C.luz(9.6, 1.4, 4.4, 3.0, 2.4)
            elif lado > 0:
                hs += [rendija(P, luz, pl, U(z), 1.75, .26, .7, fuerza=1.7) for z in (-4.9, -10.1)]
            else:
                zz = (3.7, .8) if a > 0 else (-4.9, -10.1)
                hs += [arco_reja(P, pl, U(z), (-.0 if a > 0 else -.25), 1.35, 1.15, .8) for z in zz]
            pano(P, pl, 0, hondo, pl.L, imp, hs); Z.imposta(P, pl, 0, pl.L, imp - .06, .07, .13, tapas=False)
            for _ in range(3):
                Z.mancha(M, pl, C.azar.uniform(1, pl.L - 1), C.azar.uniform(.6, 1.6), 1.2, 1.2, .02, C.azar.choice((2, 3, 4)))
            Z.carambanos(P, pl, .5, pl.L - .5, imp - .05, .08, .4, 26)
            sx = x0 if lado < 0 else x1
            C.pared(P, (sx, a), (sx, b), 2.7)
    # fondos: al sur sobre el agua y al norte, junto a la salida
    P = Pieza(); pl = Plano((x1, zs - J), (T.A_MAZ - J, zs - J)); pano(P, pl, 0, hondo, pl.L, imp, [arco_reja(P, pl, 1.0, -.6, 1.1, .9, .75, .1)]); C.pared(P, (T.A_MAZ, zs), (x1, zs), 2.7)
    P = Pieza(); pl = Plano((x0, zn + J), (7.8 + J, zn + J)); pano(P, pl, 0, hondo, pl.L, imp, [arco_reja(P, pl, .85, -.6, .95, .9, .7, .1)]); C.pared(P, (x0, zn), (7.8, zn), 2.7)
    P = Pieza()                                        # jambas de las dos bocas: con los dinteles, que no se quitan
    Plano((T.A_MAZ - J, zs + J), (T.A_MAZ - J, zs - J)).rect(P['sillar'], 0, hondo, 2 * J, imp, 0, PIEDRA); Plano((7.8 + J, zn - J), (7.8 + J, zn + J)).rect(P['sillar'], 0, hondo, 2 * J, imp, 0, PIEDRA)
    boveda(P, 'z', c, an, imp, al, zn, zs, arcos, 7)
    for z, a, b, d in ((zs - J, x1, x0, 7.5), (zn + J, x0, x1, 9.3)):
        pl = Plano((a, z), (b, z)); q = arco(an, al, 7); g = Polygon([(pl.L / 2 + u, imp + v) for u, v in q]).buffer(.02)
        pl.panel(P['sillar'], g.difference(ojiva(abs(d - a), 0, 2.4, 2.6, 1.0, 6)), 0, PIEDRA, 1.1)
    C.nodo('nocast_ceil_mazmorra', P)
                                                      # barandillas de hierro de las dos esquinas y la de la salida
    H = T.H_MAZMORRA
    for a, b, y, y1 in (((x0 + .15, T.Z_GIRO[0]), (T.B_MAZ - .2, T.Z_GIRO[0]), H, H), ((T.A_MAZ + .2, T.Z_GIRO[1]), (x1 - .15, T.Z_GIRO[1]), H, H), ((7.8, -12.8), (7.8, -10.8), SUELO, float(C.altura(8.0, -10.8)))):
        P = Pieza(); baranda(P, a, b, y, y1, .72, piedra=False); C.pared(P, a, b, .9)
    # rocas y agua: el agua la pone el juego
    m = C.Malla('roca'); import isla
    for x, z in ((10.4, 8.3), (9.3, 8.5), (10.45, 1.0), (6.6, -12.4), (6.55, -3.1), (6.6, -7.6), (10.3, 6.9)):
        isla.penasco(m, x, hondo, z, C.azar.uniform(.25, .42), C.azar.uniform(.25, .42), C.azar.uniform(1.1, 1.7), (0, 0), 10)
    m.cara([(x0, hondo, zn), (x0, hondo, zs), (x1, hondo, zs), (x1, hondo, zn)], 0x1c2429)
    C.nodo('vis_roca_mazmorra', m)
    C.DATOS['agua'] += [C.r2(T.A_MAZ, T.Z_GIRO[1], x1 - J, zs - J, -.35), C.r2(x0 + J, zn + J, T.B_MAZ, T.Z_GIRO[0], -.35)]
    C.DATOS['fijos'].append(C.r2(9.9, .1, 2.0, -.9, 2.2))
    C.DATOS['goteras'] += [C.r2(x, 4.1, z) for x, z in ((8.6, 6.4), (7.4, 1.5), (9.1, -3), (8.4, -7.5), (9.6, -11))]


# ---------- tejados y macizos entre zonas ----------
def tejados():
    P = Pieza(); t, l, s = P['pizarra'], P['labra'], P['sillar']

    def dos_aguas(eje, a0, a1, s0, s1, y0, y1):
        V = (lambda a, y, q: (a, y, q)) if eje == 'z' else (lambda a, y, q: (q, y, a))
        m = (a0 + a1) / 2; n = max(1, round((s1 - s0) / 2.5)); S = np.linspace(s0, s1, n + 1)
        for p, q in zip(S, S[1:]):
            for f in ([V(a0, y0, p), V(a0, y0, q), V(m, y1, q), V(m, y1, p)], [V(m, y1, p), V(m, y1, q), V(a1, y0, q), V(a1, y0, p)]):
                f = [np.array(v, float) for v in f]
                t.cara(f if np.cross(f[1] - f[0], f[2] - f[0])[1] > 0 else f[::-1], C.vario(0x59636c, .08))
        for q, sg in ((s0, -1), (s1, 1)):
            f = [np.array(v, float) for v in (V(a0, y0, q), V(a1, y0, q), V(m, y1, q))]; n_ = np.cross(f[1] - f[0], f[2] - f[0]); d = np.array(V(0, 0, sg), float)
            s.cara(f if n_ @ d > 0 else f[::-1], PIEDRA)
        l.liston(V(m, y1 + .03, s0), V(m, y1 + .03, s1), .22, .14, OSCURA)
    dos_aguas('z', -11.75, -7.5, -13.1, 9.0, 4.75, 5.65)
    dos_aguas('z', 6.0, 11.1, -13.1, 9.0, 4.65, 5.65)
    dos_aguas('x', -19.75, -13.0, -11.75, 11.65, 5.45, 6.6)
    for z0, z1 in ((-13, -5.3), (-5.3, .2), (.2, 9)):  # azotea baja sobre las celdas de dentro
        s.cara([(-7.5, 4.2, z0), (-7.5, 4.2, z1), (-5.95, 3.35, z1), (-5.95, 3.35, z0)], 0x59636c)
    pl = Plano((-7.5, 9.0), (-7.5, -13.1)); pl.rect(s, 0, 4.15, pl.L, 4.8, 0, PIEDRA)
    s.cara([(4.4, 4.66, -13.1), (4.4, 4.66, .2), (6.05, 4.66, .2), (6.05, 4.66, -13.1)], 0x59636c)
    C.nodo('nocast_ceil_tejados', P)


def construye():
    luz = C.comun_a('nocast_luz_dentro', 'luz'); M = C.comun_a('nocast_lod1_manchas_dentro', 'mancha')
    galeria(luz, M); sala(luz, M); torre(luz, M); mazmorra(luz, M); tejados()
