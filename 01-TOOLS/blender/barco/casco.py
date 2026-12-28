"""El barco en sí: casco, cubiertas, moqueta, cuestas, brecha, pasarela y bordillos."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

import trazado as T

MADERA, CLARA, OSCURA, LATON, HIERRO = 0xcb8044, 0xeba75a, 0x6e4022, 0xe2b04c, 0x565b63
Z_POPA, Z_TAJAMAR = -28.6, 31.2
FAROLES = [(-7.55, 9.0), (7.55, 8.0), (-7.55, -1.2), (7.5, -8.4), (-2.4, -15.1), (3.2, -15.1), (-5.9, 21.6), (5.9, 22.4), (-1.9, -27.6), (1.9, -27.6), (-6.7, -19.2), (6.7, -18.2)]


def manga(z):
    """Media manga del casco a la altura de la cubierta."""
    z = np.asarray(z, float)
    proa = 8.3 * (1 - np.clip((z - 6) / (Z_TAJAMAR - 6), 0, 1) ** 3.4)
    popa = 8.3 - 3.0 * np.clip((-12 - z) / 16.6, 0, 1) ** 2
    return np.where(z > 0, proa, popa)


def cubierta(z):
    """Altura de la cubierta en z, sin las cuestas."""
    return T.H_PROA if z > T.Z_PROA else T.H_POPA if z < T.Z_ALTO else 0.0


def borda(z):
    """Alto del canto de la regala."""
    s = lambda a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(z, float) - a) / (b - a), 0, 1))
    return 0.52 + 1.0 * s(12.6, 15.4) + 0.9 * s(24, 31) + 1.25 * s(-13.4, -16.2) + 0.35 * s(-22, -28.6)


def construye(C):
    M = lambda t: C.malla(t)
    col = C.color
    brecha = lambda z: T.Z_BRECHA[1] < z < T.Z_BRECHA[0]
    # ---------- casco ----------
    casco = M('madera')
    zs = sorted({*np.round(np.arange(Z_POPA, -7, 0.8), 3), *np.round(np.arange(-6.8, -3.39, 0.2), 3), *np.round(np.arange(-3, 24, 0.8), 3), *np.round(np.arange(24, Z_TAJAMAR + .01, 0.36), 3), Z_TAJAMAR})
    fijas = [-4.2, -3.3, -2.5, -1.95, -1.4, -0.95, -0.5]
    tono = [0x4a2c1a, 0x5a3520, 0x8a512b, 0x9e5d2d, 0xba6f35, 0xae6631, 0x8c542d, 0xc77a3d]
    corte = {z: (-1.5 + C.azar.uniform(-.55, .5) if brecha(z) else 9) for z in zs}
    corte[-6.8], corte[-3.4] = 0.2, 0.25

    def fila(z, lado, grueso=0.0):
        g, b = float(borda(z)), float(manga(z))
        ys = [*fijas, (-0.5 + g) / 2, g]
        # panza: se mete hacia la quilla; en la proa, afilada
        abre = lambda y: (1 - 0.055 * max(0, (-y) / 1.6) ** 1.5 - (0.1 + 0.25 * max(0, (z - 14) / 17)) * max(0, (-y) / 4.2) ** 2)
        return [((b * abre(y) + (0.02 if y < g else 0) + grueso) * lado, min(y, corte[z]), z) for y in ys]
    for lado in (-1, 1):
        F = [fila(z, lado) for z in zs]
        for i in range(len(zs) - 1):
            for k in range(len(tono)):
                c = col(tono[k]) * C.azar.uniform(.94, 1.06)
                q = [F[i][k], F[i + 1][k], F[i + 1][k + 1], F[i][k + 1]]
                casco.cara(q if lado < 0 else q[::-1], c)
        # cintones: dos molduras que recorren el costado
        for y, ancho, c in ((-0.5, 0.2, 0x5e3620), (-1.55, 0.16, 0x5e3620), (0.02, 0.09, LATON)):
            for i in range(len(zs) - 1):
                a, b = zs[i], zs[i + 1]
                if min(corte[a], corte[b]) < 1:
                    continue
                yy = [y + (0 if y < 0 else cubierta((a + b) / 2) * 0) for _ in (0, 1)]
                f = lambda z, h: (float(manga(z)) * (1 - 0.055 * max(0, -h / 1.6) ** 1.5 - (0.1 + 0.25 * max(0, (z - 14) / 17)) * max(0, -h / 4.2) ** 2))
                A, B = f(a, y), f(b, y)
                P = lambda x, h, z: (x * lado, h, z)
                h0, h1 = yy[0] - ancho / 2, yy[0] + ancho / 2
                for q in ([P(A + .1, h0, a), P(B + .1, h0, b), P(B + .1, h1, b), P(A + .1, h1, a)], [P(A + .1, h1, a), P(B + .1, h1, b), P(B, h1, b), P(A, h1, a)]):
                    casco.cara(q if lado < 0 else q[::-1], c)
    # espejo de popa
    b, g = float(manga(Z_POPA)), float(borda(Z_POPA))
    for y0, y1, c in ((-4.2, -1.95, 0x5a3520), (-1.95, -0.5, 0x9e5d2d), (-0.5, 0.9, 0x6e2c22), (0.9, g, 0xae6631)):
        casco.cara([(b * .98, y0, Z_POPA), (-b * .98, y0, Z_POPA), (-b, y1, Z_POPA), (b, y1, Z_POPA)], c)
    C.nodo('vis_casco', casco, 'madera')

    # ---------- borda por dentro y regala ----------
    dentro, regala, laton = M('madera'), M('viga'), M('metal')
    for lado in (-1, 1):
        for a, z1 in zip(zs, zs[1:]):
            if brecha((a + z1) / 2):
                continue
            m = (a + z1) / 2
            y = cubierta(m)
            A, B = float(manga(a)) - .14, float(manga(z1)) - .14
            if B < 0.05:
                continue
            q = [(A * lado, y - .02, a), (B * lado, y - .02, z1), (B * lado, float(borda(z1)) - .04, z1), (A * lado, float(borda(a)) - .04, a)]
            dentro.cara(q if lado > 0 else q[::-1], C.vario(0xba7135, .06))
            # regala: tres caras
            ga, gb = float(borda(a)), float(borda(z1))
            r = [(-.2, -.1), (-.2, 0), (.12, 0), (.12, -.1)]
            for (o0, h0), (o1, h1) in zip(r, r[1:]):
                q = [((A + o0) * lado, ga + h0, a), ((B + o0) * lado, gb + h0, z1), ((B + o1) * lado, gb + h1, z1), ((A + o1) * lado, ga + h1, a)]
                L = (a / 1.5, z1 / 1.5)
                uv = [(L[0], .1 + o0), (L[1], .1 + o0), (L[1], .1 + o1), (L[0], .1 + o1)]
                regala.cara(q if lado > 0 else q[::-1], 0xea9f54, uv=uv if lado > 0 else uv[::-1])
        # cantoneras de latón y barraganetes
        for z in (-26.6, -22.4, -18.8, -13.2, -8.9, 0.4, 4.4, 8.6, 12.4, 17.4, 21.4, 25.2, 28.4):
            b, h = float(manga(z)) - .18, float(borda(z))
            s = math.atan2(float(manga(z + .1) - manga(z - .1)), .2)
            q = C.Malla(1).caja(-.21, -.12, -.17, .21, .035, .17, LATON, 'b')
            laton.mete(q, (b * lado, h, z), s * lado)
            y = cubierta(z)
            dentro.caja(*sorted(((b - .02) * lado, (b + .1) * lado))[:1], y, z - .09, max((b - .02) * lado, (b + .1) * lado), h - .06, z + .09, OSCURA, 'ba')
        # regala partida en la brecha
        for z, d in ((T.Z_BRECHA[0], -1), (T.Z_BRECHA[1], 1)):
            for k in range(5):
                x, L = 8.12 + C.azar.uniform(-.14, .14), C.azar.uniform(.25, .95)
                y = C.azar.uniform(-.5, .5)
                dentro.liston((x * lado, y, z - d * .15), ((x + C.azar.uniform(-.2, .3)) * lado, y + C.azar.uniform(-.25, .2), z + d * L), .09, .17, C.vario(0xd99151, .2))
    # popa cerrada
    b = float(manga(Z_POPA)) - .14
    dentro.cara([(-b, T.H_POPA, Z_POPA + .14), (b, T.H_POPA, Z_POPA + .14), (b, g - .04, Z_POPA + .14), (-b, g - .04, Z_POPA + .14)], 0xba7135)
    regala.liston((-b - .1, g - .05, Z_POPA + .05), (b + .1, g - .05, Z_POPA + .05), .34, .12, 0xea9f54)
    C.nodo('vis_borda', dentro, 'madera'); C.nodo('vis_regala', regala, 'viga')

    # ---------- cubiertas ----------
    ribera = Polygon([(float(manga(z)) - .13, z) for z in zs if float(manga(z)) > .14] + [(-float(manga(z)) + .13, z) for z in zs[::-1] if float(manga(z)) > .14])
    corta = lambda z0, z1: ribera.intersection(box(-9, z0, 9, z1))
    pista = Polygon(C.HOYO['outline'])
    copa = Point(C.HOYO['cup']).buffer(.24, 24)
    muros = unary_union([LineString(s) for s in C.HOYO['walls']] + [pista.exterior])
    luces = np.array(FAROLES)

    def tinte(base, borde=0.45, lejos=0.75):
        """Color del suelo: más oscuro junto a los bordillos y dorado junto a los faroles."""
        def f(x, z):
            d = np.array([muros.distance(Point(a, b)) for a, b in zip(x, z)])
            k = 1 - borde * np.exp(-((d / .38) ** 2))
            l = np.exp(-((x[:, None] - luces[:, 0]) ** 2 + (z[:, None] - luces[:, 1]) ** 2) / 2.6).sum(1).clip(0, 1)
            return col(base) * k[:, None] * (1 + l[:, None] * np.array([1.0, .62, .25]) * lejos)
        return f
    cuestas = [box(s['x'] - s['w'] / 2, s['z'] - s['d'] / 2, s['x'] + s['w'] / 2, s['z'] + s['d'] / 2) for s in C.HOYO['slopes']]
    proa, popa = corta(T.Z_PROA, 40), corta(-40, T.Z_ALTO)
    centro = corta(T.Z_ALTO, T.Z_PROA).difference(box(-9, T.Z_BRECHA[1], 9, T.Z_BRECHA[0])).difference(unary_union(cuestas))
    huecos = unary_union(T.HUECOS)
    # moqueta: toda la calle en proa y popa; en la cubierta ancha queda un pasillo de tablas junto a la borda
    islas = unary_union([Polygon(T.ISLA_PROA), Polygon(T.ESCOTILLA), huecos, box(-1.5, -18.6, 1.5, -17.2)])
    verde = pista.difference(islas)
    media = verde.intersection(box(-6.35, T.Z_COMBES, 6.35, T.Z_PIE)).difference(box(-9, T.Z_BRECHA[1] - .55, 9, T.Z_BRECHA[0] + .55))
    media = media.buffer(-.45).buffer(.9).buffer(-.45)
    verde = unary_union([verde.intersection(proa), verde.intersection(popa), media.intersection(verde)]).difference(copa)
    entera = unary_union([verde, *(box(s.bounds[0], s.bounds[1] - .05, s.bounds[2], s.bounds[3] + .05) for s in cuestas)])
    tabla, moqueta, filo = M('cubierta'), M('cesped'), M('liso')
    for g, y in ((proa, T.H_PROA), (centro, 0.0), (popa, T.H_POPA)):
        tabla.suelo(g.difference(verde.buffer(-.02)).difference(copa), tinte(0xfdae63), y - .004)
        moqueta.suelo(verde.intersection(g), tinte(0x5aa83c, .42, .5), y + .001)
        cinta = entera.difference(entera.buffer(-.07)).difference(muros.buffer(.2)).intersection(g)
        filo.poligono(cinta, y + .004, 0xe8d6a4)
    # cuestas y escaleras: tablas con listones atravesados, y un pasillo de moqueta
    peldano = M('viga')
    for s, g in zip(C.HOYO['slopes'], cuestas):
        x0, z0, x1, z1 = g.bounds
        y = lambda x, z: C.altura(np.clip(x, x0 + .15, x1 - .15), z)
        ancho = .34 if s['w'] > 2.5 else .24
        tabla.suelo(g, tinte(0xf4a55d), lambda x, z: y(x, z) - .004, .3)
        moqueta.suelo(box(x0 + ancho, z0 - .03, x1 - ancho, z1 + .03),     # monta 3 cm sobre lo llano: sin rendija
                       tinte(0x5aa83c, .3, .5), lambda x, z: y(x, z) + .002, .3)
        n = round((z1 - z0) / .38)
        for k in range(1, n):
            z = z0 + (z1 - z0) * k / n
            h = float(y(s['x'], z))
            for a, b in ((x0 + .1, x0 + ancho), (x1 - ancho, x1 - .1)):
                peldano.caja(a, h - .02, z - .045, b, h + .028, z + .045, 0xf9b563, 'b')
        for x, d in ((x0 - .02, -1), (x1 + .02, 1)):     # zanca
            for a in np.arange(z0, z1 - .01, (z1 - z0) / 9):
                b = a + (z1 - z0) / 9
                q = [(x, -.01, a), (x, -.01, b), (x, float(y(s['x'], b)), b), (x, float(y(s['x'], a)), a)]
                peldano.cara(q if d < 0 else q[::-1], 0x9e5d2d)
    C.nodo('nocast_floor_tablas', tabla, 'cubierta'); C.nodo('nocast_floor_moqueta', moqueta, 'cesped'); C.nodo('nocast_floor_ribete', filo, 'liso')
    # mamparos: el de proa mira a popa; el de popa, a proa (es lo que se ve al llegar)
    mamparo = M('madera')
    b = float(manga(T.Z_PROA)) - .14
    mamparo.caja(-b, 0, T.Z_PROA + .02, b, T.H_PROA - .01, T.Z_PROA + .1, 0xa96332, 'bs')
    b = float(manga(T.Z_ALTO)) - .14
    mamparo.caja(-b, 0, T.Z_ALTO - .1, b, T.H_POPA - .01, T.Z_ALTO - .02, 0xba6f35, 'bn')
    for x in (-2.95, -1.6, 0.9, 2.2, 3.65):
        mamparo.caja(x - .09, 0, T.Z_ALTO - .02, x + .09, T.H_POPA, T.Z_ALTO + .08, 0xdf974d, 'bn')
    mamparo.caja(-3.1, T.H_POPA - .16, T.Z_ALTO - .02, 3.75, T.H_POPA + .02, T.Z_ALTO + .12, 0xeba75a, 'n')
    # ---------- brecha: el casco abierto, con las cuadernas y la bodega ----------
    for z, d in ((T.Z_BRECHA[0], 1), (T.Z_BRECHA[1], -1)):
        ys = [-3.4, -2.6, -2.0, -1.4, -.9, -.45, -.02]
        fondo = [(-8, -3.4, z + d * .32), (8, -3.4, z + d * .32), (8, -.02, z + d * .32), (-8, -.02, z + d * .32)]
        mamparo.cara(fondo if d < 0 else fondo[::-1], 0x3a2416)     # tapa las rendijas
        for k, (y0, y1) in enumerate(zip(ys, ys[1:])):
            for x in np.arange(-7.8, 7.8, 1.3):
                e = C.azar.uniform(0, .3)
                q = [(x, y0, z + d * e), (x + 1.3, y0, z + d * e), (x + 1.3, y1, z + d * e), (x, y1, z + d * e)]
                mamparo.cara(q if d < 0 else q[::-1], col([0x2e1c12, 0x3a2416, 0x4a2e1a, 0x5a381e, 0x6e4424, 0x9c6136][k]) * 1.8 * C.azar.uniform(.8, 1.15))
        for x in np.arange(-7, 7.1, 1.75):               # baos asomando
            L = C.azar.uniform(.06, .22)
            mamparo.liston((x, -.32, z + d * .4), (x + C.azar.uniform(-.06, .06), -.34 + C.azar.uniform(-.08, .02), z - d * L), .22, .24, C.vario(0x8a542d))
        for x in np.arange(-7.9, 7.9, .325):             # puntas de tabla rotas, sin pasar del agua de la física
            L = C.azar.uniform(.02, .19)
            y = -.035
            mamparo.cara([(x + .02, y, z + d * .1), (x + .305, y, z + d * .1), (x + .305 - C.azar.uniform(0, .2), y - .02, z - d * L), (x + .02, y - .02, z - d * L * C.azar.uniform(.2, 1))][::-1 if d < 0 else 1], C.vario(0xf0ae68, .2))
    C.nodo('vis_mamparos', mamparo, 'madera'); C.nodo('vis_peldanos', peldano, 'viga')

    # ---------- pasarela ----------
    p = C.Pieza()
    z0, z1 = T.Z_BRECHA[1], T.Z_BRECHA[0]
    arco = lambda z: .42 * math.sin(math.pi * min(1, max(0, (z - z0) / (z1 - z0))))
    n = 15
    for k in range(n):
        a, b = z0 - .1 + (z1 - z0 + .2) * k / n, z0 - .1 + (z1 - z0 + .2) * (k + 1) / n - .025
        ya, yb = arco(a), arco(b)
        x0, x1 = T.X_TABLON - T.W_TABLON / 2 - C.azar.uniform(0, .05), T.X_TABLON + T.W_TABLON / 2 + C.azar.uniform(0, .05)
        p['viga'].liston((x0, (ya + yb) / 2 - .036, (a + b) / 2), (x1, (ya + yb) / 2 - .036, (a + b) / 2), b - a, .07, C.vario(0xf1ae63, .16), arriba=(0, b - a, ya - yb) if abs(yb - ya) < 1 else (0, 1, 0))
    for lado in (-1, 1):
        x = T.X_TABLON + lado * (T.W_TABLON / 2 - .16)
        q = [(x, arco(z) - .14, z) for z in np.linspace(z0, z1, 11)]
        for a, b in zip(q, q[1:]):
            p['viga'].liston(a, b, .1, .14, 0x8a542d)
    p.nodos('vis_pasarela')

    # ---------- bordillos: uno por muro de la física, para que se transparente solo el que tapa ----------
    anillo = C.HOYO['outline']
    todos = [*zip(anillo, anillo[1:] + anillo[:1]), *C.HOYO['walls']]
    H, W = .36, .15
    postes = set()
    k = 0
    for a, b in todos:
        a, b = np.array(a, float), np.array(b, float)
        L = np.linalg.norm(b - a)
        if L < .02:
            continue
        d = (b - a) / L; s = np.array([-d[1], d[0]])
        q = C.Pieza()
        tramos = [(0, L)]
        if abs(a[0]) > 7.1 and abs(b[0]) > 7.1 and min(a[1], b[1]) < -6.7 and max(a[1], b[1]) > -3.5:
            # la borda rota: solo quedan los dos cabos astillados
            o = sorted(((T.Z_BRECHA[0] + .1 - a[1]) / d[1], (T.Z_BRECHA[1] - .1 - a[1]) / d[1]))
            tramos = [(0, o[0]), (o[1], L)]
        alto = lambda t: float(C.altura(*(a + d * np.clip(t, .06, L - .06) if L > .12 else (a + b) / 2)))
        for t0, t1 in tramos:
            pasos = max(1, round((t1 - t0) / .5)) if abs(alto(t0) - alto(t1)) > .02 else 1
            lin = np.linspace(t0, t1, pasos + 1)
            perfil = [(-W, -.02, 0x9c5d2e), (-W, .27, 0xd0813f), (-W + .035, H - .015, 0xf4ad59), (0, H, 0xfdba68), (W - .035, H - .015, 0xfdba68), (W, .27, 0xf4ad59), (W, -.02, 0xd0813f)]
            for u, v in zip(lin, lin[1:]):
                yu, yv = alto(u), alto(v)
                P = lambda t, y, o, h: (*(a + d * t + s * o)[:1], y + h, (a + d * t + s * o)[1])
                for (o0, h0, _), (o1, h1, c1) in zip(perfil, perfil[1:]):
                    c = 0xae6833 if min(h0, h1) < 0 else 0xdd8d48 if min(h0, h1) < .3 else 0xffbe6c
                    w0, w1 = (o0 + h0) / 1.5, (o1 + h1) / 1.5
                    q['viga'].cara([P(u, yu, o0, h0), P(u, yu, o1, h1), P(v, yv, o1, h1), P(v, yv, o0, h0)], c,
                                   uv=[((a.sum() + u) / 1.5, w0), ((a.sum() + u) / 1.5, w1), ((a.sum() + v) / 1.5, w1), ((a.sum() + v) / 1.5, w0)])
        for t in {x for r in tramos for x in r}:
            e = a + d * t
            clave = (round(e[0], 1), round(e[1], 1))
            if clave in postes:
                continue
            postes.add(clave)
            y = alto(t)
            q['viga'].torno([(.17, -.02), (.17, H + .02)], 10, (e[0], y, e[1]), 0xdd8d48)
            # en el material de la madera: cada bordillo es una sola llamada de dibujo
            q['viga'].torno([(.185, H - .035), (.185, H + .03), (.12, H + .06), (0, H + .065)], 10, (e[0], y, e[1]), col(LATON) / C.SOL['viga'])
        # el cañón cruzado delante de la escalera
        h = H
        if abs(a[1] + 9.9) < .02 and abs(b[1] + 9.9) < .02:
            import cosas
            q.pon(cosas.canon(C, ruedas=False), (-5.9, H - .1, -9.9), 0)
            h = .8
        # peana del timón: la rueda, con la bitácora detrás
        C.pared(k, q, a, b, h); k += 1
    C.nodo('vis_laton', laton, 'metal')
    global SIGUIENTE
    SIGUIENTE = k
