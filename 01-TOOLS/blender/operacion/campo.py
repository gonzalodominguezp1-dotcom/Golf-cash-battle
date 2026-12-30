"""Lo que se pisa y lo que lo rodea: suelos de los órganos, bordes de acero, fosos, cavidad y sábana."""
import math

import numpy as np
import shapely
from shapely import contains_xy, distance, points
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

import trazado as T
import organos as O
from mallas import Malla, altura, color, mezcla, nodo, ruido, ss

A = T.H_CUERPO
FOSOS = [Polygon(q['poly']) for q in T.hoyo['pits']]
FOSO = unary_union(FOSOS)
COPA = Point(*T.HOYO).buffer(.237, 16)
PISO = T.suelo.difference(FOSO).difference(COPA)
JUEGO_CAMA = unary_union([T.ZONAS['cama'], T.ZONAS['lengua']])
lado = [(3.0, -23.6), (6.5, -23.6), (9.6, -22.7), (11.4, -20), (11.9, -16), (11.6, -9), (11.5, -2), (11.9, 5), (12, 11), (11.4, 15.5), (8, 17), (0, 17)]
CUERPO = Polygon(T.suave([*lado, *[(-x, z) for x, z in lado[::-1]]], 3)).buffer(0)
CAVIDAD = CUERPO.buffer(-.95)
CORAZON = T.CORAZON.buffer(.35)
ANILLOS = [T.contorno, *[T.anillo(h.exterior) for h in T.HUECOS]]
SABANA, SABANA_OSC, HULE = 0x4f9ccb, 0x2f6f9c, 0x3fa79a
MURO = 0xbfc9cf                                  # todos los muros, del mismo acero
en = lambda g, x, z: contains_xy(g, x, z)
_colon = LineString(T.COLON); _fino = LineString(T.FINO)


BRONQUIOS_I = [*O.arbol((2.2, -10.4), .05, 2.2, 5, 31), *O.arbol((8.6, -13), 1.9, 1.8, 5, 32), *O.arbol((8.4, -13.4), -1.5, 1.8, 5, 33), *O.arbol((5.4, -18.6), .1, 1.6, 4, 34)]
BRONQUIOS_D = [*O.arbol((-6.2, -17.0), -2.0 + math.pi, 1.7, 5, 35), *O.arbol((-7.0, -16.4), -1.5, 1.7, 5, 36), *O.arbol((-7.4, -13.4), -2.1, .9, 4, 37)]
CORONARIAS = [*O.arbol((.5, -20.6), 1.35, 1.7, 5, 41), *O.arbol((-.2, -20.9), 2.5, 1.2, 5, 42), *O.arbol((1.2, -20.9), .7, 1.2, 5, 43)]


def carne(x, z):
    """Color del suelo según el órgano, con sus pliegues."""
    c = np.tile(color(0xe8897d), (len(x), 1))
    pts = points(x, z)

    def pon(g, h):              # el borde entre órganos se funde en 40 cm
        k = (1 - ss(0, .4, distance(g.buffer(-.15), pts)))[:, None]; return c * (1 - k) + color(h) * k
    c = pon(T.ZONAS['fino'].buffer(.05), 0xf09a86); c = pon(T.ZONAS['ciego'], 0xe27f78); c = pon(T.ZONAS['colon'].buffer(.05), 0xd8606c); c = pon(T.ZONAS['recto'].buffer(.05), 0xc65560)
    c = pon(T.ESTOMAGO.buffer(.1), 0xdf6e62); c = pon(T.ZONAS['esofago'], 0xe39084); c = pon(T.ZONAS['foso'], 0xd97a76)
    c = pon(T.ZONAS['pulmon_d'], 0xf2a5ae); c = pon(T.PULMON_I.buffer(.1), 0xf2a5ae); c = pon(T.ZONAS['cava'], 0xe58a98); c = pon(T.CORAZON.buffer(.1), 0xd4222c)
    # haustras del colon y válvulas del intestino: pliegues a lo ancho, finos y algo torcidos
    for g, eje, paso, k in ((T.ZONAS['colon'], _colon, 1.6, .46), (T.ZONAS['fino'], _fino, .55, .24)):
        m = en(g, x, z)
        if m.any():
            P = pts[m]; s = shapely.line_locate_point(eje, P); u = s + .16 * (ruido(x[m], z[m], 1.6, 9) - .5); f = np.abs(((u / paso) % 1) - .5) * 2 * ((s > .1) & (s < eje.length - .1))      # más allá de las puntas no hay pliegues
            c[m] *= (1 - k * ss(.6, .97, f) + .1 * ss(.35, .1, f))[:, None]
    # estómago: arrugas de la mucosa, que confluyen hacia el esófago
    e = (1 - ss(0, .5, distance(T.ESTOMAGO.buffer(-.1), pts))) * ss(1.3, 2.8, np.hypot(x - .6, z + 9.4)); a = np.hypot(x - .6, z + 9.4) + 1.1 * (ruido(x, z, .55, 21) - .5); b = np.arctan2(x - .6, z + 9.4) * 3.4 + 1.7 * (ruido(x, z, .7, 22) - .5) + .35 * np.sin(a * 1.9)
    r = np.abs(np.sin(b * math.pi)); c = c * (1 - e * (.3 * ss(.6, .0, r) - .1 * ss(.5, 1, r)))[:, None]
    # pulmones: mosaico de lobulillos y bronquios
    for g, ramas in ((T.ZONAS['pulmon_d'], BRONQUIOS_I), (T.PULMON_I, BRONQUIOS_D)):
        h = 1 - ss(0, .3, distance(g, pts)); w = h > 0
        if w.any():
            q = ss(0, .13, O.celdas(x[w], z[w], 1.9, 3)[1]); v = O.vasos(ramas, x[w], z[w], .13); k = h[w]
            c[w] = c[w] * (1 - k * .13 * (1 - q))[:, None] * (1 - .42 * k * v)[:, None] + color(0xb03a58) * (.42 * k * v)[:, None]
    # corazón: más oscuro hacia la pared, fibras del músculo y coronarias
    h = en(T.CORAZON.buffer(.1), x, z)
    if h.any():
        X, Z = x[h], z[h]; d = distance(T.CORAZON.exterior, pts[h]); v = O.vasos(CORONARIAS, X, Z, .1); fi = np.sin((X * .8 + Z) * 11 + 6 * ruido(X, Z, .8, 4)); k = (.66 + .34 * ss(0, 1.5, d)) * (.95 + .06 * fi)
        c[h] = c[h] * (k * (1 - .5 * v))[:, None] + color(0x7a0f22) * (.5 * v)[:, None]
    cama = z > T.CUESTA[2]; tela = np.abs(np.sin(x * 9 + ruido(x, z, .6, 5) * 6)) * .05
    c = np.where((cama & (z > 21.6))[:, None], color(HULE), np.where(((z > 17) & (z <= 21.6))[:, None], color(0xe6cfae), c))
    return c * (.9 + .2 * ruido(x, z, .7, 1) - tela * cama)[:, None]


def suelos():
    m = Malla(); fino = unary_union([T.CORAZON, T.ESTOMAGO]); m.campo(PISO.difference(fino), .15, altura, carne); m.campo(PISO.intersection(fino), .09, altura, carne); nodo('nocast_floor_carne', m, 'carne', .8, capa=0)
    # aviso: cinta amarilla y negra en el filo de los fosos
    m = Malla(); cinta = FOSO.buffer(.2).difference(FOSO).intersection(T.suelo.buffer(-.16))
    for k, h in enumerate((0xffc52e, 0x23262a)):          # franjas en diagonal, recortadas a filo
        fr = unary_union([Polygon([(c - 60, 60), (c - 60 + .21, 60), (c + 60 + .21, -60), (c + 60, -60)]) for c in np.arange(-24, 24, .42) + k * .21]); m.campo(cinta.intersection(fr), .4, lambda x, z: altura(x, z) + .006, h)
    nodo('nocast_floor_aviso', m, 'mate', .3, capa=1)
    # la salida no se dibuja aquí: es el círculo verde del motor, como en todos los mapas


PERFIL = [(.34, .004), (.24, .03), (.17, .1), (.15, .19), (.135, .27), (.07, .315), (0, .325), (-.07, .315), (-.135, .27), (-.15, .19), (-.16, -.32)]


def bordes():
    """Canales: el muro es del mismo acero en todo el recorrido; al pie, por dentro, el suelo de cada zona sube un poco."""
    ac, ro = Malla(), Malla()

    def col(x, z, i):
        c = carne(np.asarray(x), np.asarray(z)) if i < 3 else np.tile(color(MURO), (len(x), 1))
        return c
    for k, an in enumerate(ANILLOS):
        m = Malla(); m.barrido(an, PERFIL, altura, col, 1 if k == 0 else -1); p, t = m.p[0], m.t[0]
        carn = np.repeat(np.arange(len(PERFIL) - 1), 2); carn = np.tile(carn, len(t) // len(carn)) < 2
        for s, d in ((~carn, ac), (carn, ro)):
            if s.any():
                d.p.append(p); d.n.append(m.n[0]); d.c.append(m.c[0]); d.t.append(t[s] + d.k); d.k += len(p)
    for l in (-1, 1):                       # topes a los lados del asterisco, por dentro
        ac.tubo([(l * 1.3, A + .12, 16.82), (l * 1.02, A + .12, 16.82)], .13, MURO, 10)
    salto(ac); ac.marca('muros')
    nodo('nocast_borde_acero', ac, 'acero', .3); nodo('nocast_borde_carne', ro, 'carne', .7)


def salto(m):
    """Los muros del salto del pecho: los dos de la rampa, que la siguen cuesta arriba, y los costados del foso, altos porque ahí la bola vuela."""
    q = T.SALTO; z0, z1 = q['z'] + q['d'] / 2, q['z'] - q['d'] / 2; W = .155

    def muro(x, zs, alto):
        zs = np.asarray(zs, float); h = np.array([alto(z) for z in zs]); S = [(W, None, -.12), (W, 1, -.1), (W * .72, 1, -.03), (0, 1, 0), (-W * .72, 1, -.03), (-W, 1, -.1), (-W, None, -.12)]
        G = np.stack([np.stack([np.full(len(zs), x + d), A + (np.full(len(zs), e) if k is None else h + e), zs], 1) for d, k, e in S], 1); C = np.array([color(MURO)] * 7)
        n = len(m.p); m.rejilla(G, np.tile(C, (len(zs), 1, 1)))
        if m.n[n].reshape(len(zs), 7, 3)[:, 3, 1].mean() < 0:
            m.t[n] = m.t[n][:, ::-1]; m.n[n] = -m.n[n]
        for z, k in ((zs[0], h[0]), (zs[-1], h[-1])):          # cantos redondos, como en la física
            m.torno([(W, -.12), (W, k - .1), (W * .72, k - .03), (0, k)], C[1], (x, A, z), 16)
    for l in (-1, 1):
        muro(q['x'] + l * q['w'] / 2, np.linspace(z0, z1, 9), lambda z: .325 + q['h'] * (z0 - z) / (z0 - z1))
    x0, _, x1, _ = T.FOSO_PECHO
    for x, a, b in ((x0, -10.6, -15.75), (x1, -11.87, -15.93)):
        muro(x, np.linspace(a, b, 22), lambda z: .33 + .62 * float(ss(0, .9, a - z) * ss(0, .9, z - b)))


def fosos():
    m, v, b = Malla(), Malla(), Malla()
    for k, g in enumerate(FOSOS):
        g = g.intersection(T.suelo.buffer(-.1)); an = np.array(g.exterior.coords)[:-1]; hondo = [.3, 1.3, 1.9][k]
        cen = np.array(g.centroid.coords[0]); K = 6; G = []; C = []
        for i in range(K + 1):
            u = i / K; q = cen + (an - cen) * (1 - .22 * u ** 2); G.append(np.c_[q[:, 0], np.full(len(q), A - hondo * u), q[:, 1]]); C.append(np.tile(color([0x9ad63a, 0x8f2434, 0x7a1f2a][k]) * (1 - u * (.3 if k == 0 else .86)), (len(q), 1)))
        G, C = np.array(G).transpose(1, 0, 2), np.array(C).transpose(1, 0, 2); n = len(m.p); m.rejilla(G, C, cierra=True)
        d = m.p[n] - np.array([cen[0], 0, cen[1]]); d[:, 1] = 0
        if (m.n[n] * d).sum() > 0:
            m.t[n] = m.t[n][:, ::-1]; m.n[n] = -m.n[n]
        f = Polygon(cen + (an - cen) * .8)
        if k:
            m.campo(f, .5, A - hondo + .01, 0x14040a)
    g = FOSOS[0].intersection(T.suelo.buffer(-.1))         # ácido: brilla solo y burbujea
    v.campo(g, .14, lambda x, z: A - .13 + .035 * np.sin(x * 4 + np.sin(z * 3)), lambda x, z: mezcla(0x6f9e14, 0xc9d63c, ss(.45, .75, ruido(x, z, 1.3, 8))))
    rnd = np.random.default_rng(4); w = Malla()          # las burbujas de la miniatura: en el juego las pone vidaOperacion.js
    for _ in range(26):
        x, z = rnd.uniform(-6.6, -3), rnd.uniform(-9, -5)
        if g.buffer(-.2).contains(Point(x, z)):
            r = rnd.uniform(.05, .19); w.bola((x, A - .12, z), r, 0xe3ea7a, 10)
    x0, z0, x1, z1 = T.FOSO_PECHO
    for z in np.arange(z0 + .35, z1, .72):                  # costillas al fondo del foso del pecho
        t = np.linspace(0, 1, 9); b.tubo(np.c_[x0 + .1 + (x1 - x0 - .2) * t, A - 1.25 + .28 * np.sin(t * math.pi), np.full(9, z)], .13, 0xeadfc4, 8)
    nodo('nocast_foso', m, 'carne', .5); nodo('nocast_luz_acido', v, 'luz', 0); nodo('nocast_luz_burbujas', w, 'luz', 0); nodo('nocast_costillas', b, 'mate', .8)


def cavidad():
    """La grasa amarilla de fondo, su aro de acero y la bata alrededor."""
    m = Malla(); g = CAVIDAD.buffer(.1).difference(T.suelo.buffer(.12)).difference(box(-20, 15.4, 20, 30))
    org = O.ocupado(); g = g.difference(org.buffer(-.12)); cerca = lambda x, z: ss(0, .55, distance(org, points(x, z)))      # la grasa se allana junto a los órganos

    def lobulo(x, z):
        a, b = O.celdas(x + .3 * ruido(x, z, 1.1, 3), z + .3 * ruido(x, z, 1.1, 4), 1.35, 2); return 1 - np.clip(a / .8, 0, 1) ** 2, ss(0, .22, b)
    ramas = [*O.arbol((-7.6, 9.6), 2.6, 1.6, 4, 51), *O.arbol((-7.4, 4.6), 3.0, 1.4, 4, 52), *O.arbol((3.6, 4.2), -2.2, 1.6, 4, 53), *O.arbol((6.4, 10.9), 3.1, 2.2, 4, 54), *O.arbol((-7.4, 10.9), 1.9, 1.2, 4, 55)]
    m.campo(g, .17, lambda x, z: .72 + cerca(x, z) * (.1 * ruido(x, z, .8, 2) + .15 * lobulo(x, z)[0] + .04 * O.vasos(ramas, x, z, .07)), lambda x, z: (lambda l, v: mezcla(0xd9962f, 0xf8d873, .25 + .75 * l[0]) * (.74 + .26 * l[1])[:, None] * (1 - .7 * v)[:, None] + color(0xb5303a) * (.7 * v)[:, None])(lobulo(x, z), O.vasos(ramas, x, z, .06))); nodo('nocast_grasa', m, 'carne')
    m = Malla(); m.barrido(np.array(CAVIDAD.simplify(.008).exterior.coords)[:-1], [(.2, -.75), (.19, -.05), (.12, .07), (0, .1), (-.12, .07), (-.19, -.05), (-.2, -.2)], lambda x, z: np.full(len(x), 1.42), lambda x, z, i: np.tile(color(MURO), (len(x), 1))); q = m.p[0][m.t[0]][:, :, 2].max(1) < 15.3; m.t[0] = m.t[0][q]; m.marca('aro'); nodo('vis_aro', m, 'acero', .3)
    m = Malla(); fil = CUERPO.exterior

    def bata(x, z):
        d = np.array([fil.distance(Point(a, b)) for a, b in zip(x, z)]); return 1.42 * np.sqrt(1 - (1 - np.clip(d / 1.05, 0, 1)) ** 2) + .05 * (ruido(x, z, 1.2, 11) - .5) * ss(0, .3, d) - .16 * (1 - ss(.15, .5, distance(CAVIDAD, points(x, z))))      # se remete bajo el aro
    m.campo(CUERPO.difference(CAVIDAD.buffer(.16)).difference(box(-20, 15.4, 20, 30)), .3, bata, lambda x, z: color(0xa9dccf) * (.88 + .24 * ruido(x, z, .9, 12))[:, None]); nodo('vis_bata', m, 'tela')


def sabana():
    """Tapa las piernas a los dos lados del campo de salida: dos lomas de tela hasta los pies."""
    g = box(-15.6, 15.5, 15.6, 34.5).buffer(.5, 4).difference(unary_union([T.suelo]).buffer(.13)); pista = T.suelo

    def h(x, z):
        ax = np.abs(x); f = ss(15.9, 14.6, ax) * ss(35, 33.6, z)
        tronco = 1.55 * (1 - ss(16.6, 20.6, z)) * ss(13.4, 10.8, ax)
        # muslo, rodilla y pie
        cx = 8.2 + .25 * np.sin(z * .3); alto = 1.75 + .5 * np.exp(-((z - 22) / 2.6) ** 2) - .6 * ss(23, 30, z) + 1.35 * np.exp(-((z - 32) / 1.0) ** 2)
        y = np.maximum(tronco, alto * np.exp(-(np.abs(ax - cx) / 2.3) ** 2.6) * ss(14.6, 17, z)); y = y + .07 * np.sin(x * 2.2 + z * .5) * np.sin(z * .9 - x * .3) + .04
        d = np.array([pista.distance(Point(a, b)) for a, b in zip(x, z)]); return np.maximum(np.minimum(y * f, altura(x * .1, z) + .2 + d * .75), .02 + .03 * f)
    m = Malla(); m.campo(g, .4, h, lambda x, z: mezcla(SABANA_OSC, SABANA, np.clip(.45 + .7 * ruido(x, z, .5, 15), 0, 1))); nodo('vis_sabana', m, 'tela')
    m = Malla(); s = np.linspace(-13.2, 13.2, 70); y = h(s, np.full(70, 15.3)); s, y = s[np.abs(s) > 2.6], y[np.abs(s) > 2.6]
    for q in (s < 0, s > 0):
        m.tubo(np.c_[s[q], y[q] + .05, np.full(q.sum(), 15.02)], .16, 0xe8f4f8, 8)
    nodo('vis_dobladillo', m, 'tela')
    m = Malla()                              # la caída de la sábana por delante: sin ella se ve el hueco de debajo
    for q in (s < 0, s > 0):
        a, b = s[q], y[q]; u = np.linspace(0, 1, 7); G = np.stack([np.stack([a, b + (.25 - b) * v, 15.1 + .05 * np.sin(a * 2.6) * v], 1) for v in u], 1); m.rejilla(G, mezcla(SABANA, SABANA_OSC, np.broadcast_to(u * .8, G.shape[:2])), mira=(0, 0, -1))
    nodo('vis_sabana_caida', m, 'tela')


def construye():
    suelos(); bordes(); fosos(); cavidad(); sabana(); O.construye()
