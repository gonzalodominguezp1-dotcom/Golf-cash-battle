"""La casa: suelos, paredes, techos y muebles. La fachada sur está en casa_fachada.py."""
import math
import random

import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

import casa_fachada
import comun as C
from casa_base import Sala, Tramo, cierra, lin

VEST, BIBL, GALE, CRIP = 0.45, 0.45, 1.4, 0.0          # alturas de suelo
TECHO, TECHO_C = 4.4, 3.4
P0, P1 = -1.8, 1.0                                      # jambas de la puerta de entrada
ORO, NOGAL = 0xe0b050, 0xa8683c
LUNA = 0xb8d0ff
# Esquinas salientes: cada pared acaba en la cara de la otra, que está FUERA (5 cm) por detrás del eje, menos los 6 cm
# que Tramo se alarga para solapar en los rincones; si no, asoma
PARQUE = lin(0xe0a468) * .72                             # el mismo en toda la casa: sin luz pintada (cierra() lo deja tal cual)


def _techo(s, g, y, col, vigas, viga_col, eje='x', a=.16, h=.22):
    """Techo plano con vigas cada tanto."""
    m, p = s.alta('liso'), C.malla('luz')
    x0, z0, x1, z1 = g.bounds
    for x in np.arange(x0, x1, 1.5):
        for z in np.arange(z0, z1, 1.5):
            p.poligono(g.intersection(box(x, z, x + 1.5, z + 1.5)), y, lin(col) * .2, abajo=True)
    s.alta('luz').mete(s.hornea(p))                        # al techo no le llega luz del motor: va pintado
    for t in vigas:
        q = g.intersection(box(t - a / 2, -40, t + a / 2, 20) if eje == 'x' else box(-40, t - a / 2, 40, t + a / 2))
        if not q.is_empty:
            m.prisma(q, y - h, y, viga_col, tapa=False, fondo=True)


def _cornisa(t, y, col):
    t.caja('liso', 0, y - .16, 0, t.L, y, .12, col, 'a')
    t.caja('liso', 0, y - .24, 0, t.L, y - .16, .06, lin(col) * .75, 'a')


def _escalones(s, g, z0, z1, n, col, cx, tipo='madera'):
    """Huella clara y canto oscuro en franjas: la superficie sigue siendo la cuesta."""
    d = (z1 - z0) / n
    alt = lambda x, z: C.altura(np.full(np.shape(x), cx), z)       # en los bordes de la cuesta la tabla salta
    for i in range(n):
        a = z0 + i * d
        s.suelo('esc', tipo, g.intersection(box(-20, a, 20, a + d - .11)), col, 1.0, alt)
        s.suelo('esc', tipo, g.intersection(box(-20, a + d - .11, 20, a + d - .05)), 0xffe6b0, 4, alt)
        s.suelo('esc', tipo, g.intersection(box(-20, a + d - .05, 20, a + d)), lin(col) * .35, 4, alt)


def _suelos(C, g, H, B, G, K):
    zona = lambda *b: g.intersection(box(*b))
    # toda la casa, de parqué en espiga; vestíbulo con alfombra roja desde la puerta
    v = zona(-5, -13.3, 5.2, -1.8)
    alf, bor = box(-1.35, -9.4, .55, -1.8), box(-1.5, -9.55, .7, -1.8)
    H.suelo('v', 'parque', v.difference(bor), PARQUE, .6)
    H.suelo('v', 'papel', v.intersection(alf), 0xe04848, .6)
    H.suelo('v', 'papel', v.intersection(bor.difference(alf)), 0xf0c468, 1)
    e = zona(-2, -1.8, 1.2, .6)
    _escalones(H, e, -1.8, .6, 5, PARQUE, -.4, 'parque')
    # biblioteca: tablas con una alfombra redonda
    b = zona(-12.1, -15.5, -5, -2)
    from shapely.geometry import Point
    r1, r2 = Point(-9, -5.9).buffer(1.5, 10), Point(-9, -5.9).buffer(1.68, 10)
    B.suelo('b', 'parque', b.difference(r2), PARQUE, .5)
    B.suelo('b', 'papel', b.intersection(r1), 0x58a088, .6)
    B.suelo('b', 'papel', b.intersection(r2.difference(r1)), 0xf0c468, 1)
    _escalones(B, zona(-12.2, -19.5, -8.4, -15.5), -19.5, -15.5, 9, PARQUE, -10.3, 'parque')
    # galería: tablas y alfombra larga
    q = zona(-12.2, -24.2, 9.8, -19.5)
    run, brd = Polygon([(-8.6, -22.6), (6.0, -22.6), (6.9, -21.7), (6.0, -20.9), (-8.6, -20.9), (-9.4, -21.7)]), None
    plana = lambda x, z: np.full(np.shape(x), GALE)
    brd = run.buffer(.14, join_style='mitre')
    G.suelo('g', 'parque', q.difference(brd), PARQUE, .5, plana)
    G.suelo('g', 'papel', q.intersection(run), 0xb888b8, .6, plana)
    G.suelo('g', 'papel', q.intersection(brd.difference(run)), 0xf0d080, 1, plana)
    _escalones(K, zona(5.8, -19.5, 9.8, -15.5), -19.5, -15.5, 10, PARQUE, 7.8, 'parque')
    # cripta: el mismo parqué, gris y gastado, con el borde de las simas claro
    k = zona(5.6, -15.5, 12.2, -2.2)
    simas = [f for f in C.FOSOS if f.centroid.y < 0]
    borde = unary_union([f.buffer(.13, join_style='mitre') for f in simas])
    K.suelo('k', 'parque', k.difference(borde), PARQUE, .7)
    luz = C.malla('luz').suelo(k.intersection(borde), 0xc0f0a0, paso=.6)
    lados = C.malla('luz')
    for f in simas:
        r = np.array(Polygon(f).exterior.coords)
        if Polygon(r).exterior.is_ccw:
            r = r[::-1]
        for p, w in zip(r, r[1:]):
            y = [0, -.5, -1.0, -1.4]
            col = [lin(c) for c in (0x54685c, 0x2c5a3c, 0x2c8a48, 0x58d868)]
            for i in range(3):
                Q = [(p[0], y[i + 1], p[1]), (w[0], y[i + 1], w[1]), (w[0], y[i], w[1]), (p[0], y[i], p[1])]
                cc = [col[i + 1], col[i + 1], col[i], col[i]]
                for t in ((0, 1, 2), (0, 2, 3)):
                    # la cara mira al interior de la sima
                    n = np.cross(np.subtract(Q[t[1]], Q[t[0]]), np.subtract(Q[t[2]], Q[t[0]]))
                    d = np.array([f.centroid.x, -.7, f.centroid.y]) - Q[t[0]]
                    o = t if n @ d > 0 else t[::-1]
                    lados.tri([[Q[a] for a in o]], np.array([[cc[a] for a in o]]))
        lados.poligono(f, -1.4, 0x58d868)
        lados.poligono(f.buffer(-.22), -1.37, 0xa0ff90)
    C.nodo('nocast_suelo_simas', luz.mete(lados), 'luz')


def _vestibulo(C, H, rnd):
    y, c = VEST, VEST + 2
    papel, mad = 0xe07890, 0xb06c44
    T = lambda k, a, b, **q: Tramo(H, k, a, b, c, **q)
    def viste(t, bajo=True):
        if bajo:
            t.rect('papel', 0, y + .9, t.L, c, 0, papel)
            t.zocalo(y - .05, y + .9, mad)
            t.canto(0x7a4a50)
        t.rect('papel', 0, c, t.L, TECHO, 0, papel)
        _cornisa(t, TECHO, 0xc89058)
        return t
    viste(T(0, (P1, -2.4), (P0, -2.4), solo_alto=True), False)
    t = viste(T(1, (P0, -2.4), (-3.6, -2.4))); t.ventana(.95, .7, 1.3, 3.2, 0xffd890, ORO, cortina=0xc02838)
    viste(T(1, (-3.6, -2.4), (-4.6, -3.4), seg=False))
    viste(T(0, (-4.6, -3.4), (-4.6, -6.35), solo_alto=True), False)
    t = viste(T(2, (-4.6, -6.35), (-4.6, -12)))
    t.vela(.45, 1.85); t.cuadro(1.45, 1.98, .8, .74, .06, rnd)
    # reloj de pie
    u = 2.75
    t.caja('liso', u - .3, y, 0, u + .3, y + .5, .19, 0x8a4c28); t.caja('liso', u - .23, y + .5, 0, u + .23, y + 1.35, .15, 0xa05c30)
    t.rect('liso', u - .14, y + .58, u + .14, y + 1.27, .157, 0x2a1810, 2); C.VIDA['reloj'] = [round(float(q), 3) for q in t.P(u, y + 1.24, .172)]     # el péndulo lo mueve el motor
    t.caja('liso', u - .3, y + 1.35, 0, u + .3, y + 1.93, .19, 0x8a4c28); t.disco('liso', u, y + 1.64, .23, .23, .205, ORO, 14); t.disco('liso', u, y + 1.64, .2, .2, .212, 0xfff4d0, 14)
    t.poli('liso', [(u - .01, y + 1.64), (u + .02, y + 1.62), (u + .1, y + 1.76), (u + .08, y + 1.78)], .22, 0x201010); t.poli('liso', [(u - .015, y + 1.63), (u + .015, y + 1.63), (u + .01, y + 1.81), (u - .01, y + 1.81)], .222, 0x201010)
    t.poli('liso', [(u - .34, c + .001), (u + .34, c + .001), (u, c + .3)], .19, 0xa05c30, .18)
    H.luz(*t.P(u, 2.2, .8), 1.0, .5)
    t.cuadro(4.0, 1.95, .7, .76, -.09, rnd); t.vela(5.1, 1.85)
    viste(T(3, (-4.6, -12), (-3.6, -13), seg=False))
    t = viste(T(3, (-3.6, -13), (4.2, -13)))
    for u in (1.2, 3.9, 6.6):
        t.ventana(u, 1.0, 1.3, 3.15, LUNA, 0xe0c090, cortina=0xc02838)
        H.luz(*t.P(u, 2.0, .7), 1.8, .8, 0x90b0ff)
    t.vela(2.55, 1.85); t.vela(5.25, 1.85)
    # hornacina del espejo
    a, b, x1 = -12.75, -10.45, 5.32
    viste(T(4, (4.2, -13), (4.2, a))); H.grupos[4]['b'] = np.array([4.2, b])
    for p, q in (((4.2, a), (x1, a)), ((x1, a), (x1, b)), ((x1, b), (4.2, b))):          # alcoba lisa y oscura: el marco del espejo no toca nada
        w = T(4, p, q, seg=False)
        w.rect('liso', 0, y - .05, w.L, c, 0, 0x54406e); w.canto(0x54406e); w.rect('liso', 0, c, w.L, TECHO, 0, 0x54406e)
        for u in np.arange(.12, w.L - .05, .23):                                          # pliegues de la cortina de terciopelo
            for v0, v1 in ((y, c), (c, TECHO)):
                w.caja('liso', u, v0, 0, u + .1, v1, .05, 0x6e5490, 'ab')
    H.suelo('v', 'parque', box(4.0, a - .05, x1 + .05, b + .05).difference(C.PISTA), PARQUE, 1, lambda x, z: np.full(np.shape(x), VEST))
    for z0, z1 in ((a - .16, a), (b, b + .16)):                                           # embocadura dorada
        H.alta('liso').caja(4.1, c, z0, 4.27, 3.75, z1, ORO, 'b')
        H.grupos[4]['m'].setdefault('liso', C.malla('liso')).caja(4.1, y, z0, 4.27, c, z1, ORO, 'ab')
    H.alta('liso').caja(4.08, 3.6, a - .16, 4.27, 3.8, b + .16, ORO)
    H.alta('papel').caja(4.2, 3.8, a, 4.3, TECHO, b, papel)
    H.luz(4.0, 1.4, -11.6, 1.2, .8, 0xb070ff)
    t = viste(T(5, (4.2, b), (4.2, -3.4)))
    t.vela(.9, 1.85); t.cuadro(2.0, 1.98, .8, .74, -.07, rnd); t.ventana(3.5, .9, 1.35, 3.1, 0xffd890, ORO, cortina=0xc02838); t.cuadro(5.0, 1.96, .8, .74, .08, rnd); t.vela(6.2, 1.85)
    H.luz(*t.P(3.5, 2, .7), 1.5, .6)
    viste(T(6, (4.2, -3.4), (3.2, -2.4), seg=False))
    t = viste(T(6, (3.2, -2.4), (P1, -2.4))); t.ventana(1.1, .7, 1.3, 3.2, 0xffd890, ORO, cortina=0xc02838)
    H.luz(-.4, 3.4, -7.2, 3.2, .75)                       # la lámpara del centro
    g = Polygon([(-3.6, -13), (4.2, -13), (4.2, -12.75), (5.32, -12.75), (5.32, -10.45), (4.2, -10.45), (4.2, -3.4), (3.2, -2.4), (-3.6, -2.4), (-4.6, -3.4), (-4.6, -12)]).buffer(.06, join_style='mitre')
    _techo(H, g, TECHO, 0xe0a890, np.arange(-3.4, 4.2, 1.5), 0xa86a40)
    _techo(H, g, TECHO - .02, 0xe0a890, np.arange(-12, -2.5, 1.9), 0xa86a40, 'z')
    H.alta('liso').torno([(1.0, .0), (.8, -.06), (.3, -.1), (.02, -.16)][::-1], 14, (-.4, TECHO - .22, -7.2), ORO)


def _biblioteca(C, B, rnd):
    y, c = BIBL, BIBL + 2
    T = lambda k, a, b, corte=c, **q: Tramo(B, k, a, b, corte, **q)
    def libros(t, bajo=True):
        if bajo:
            t.estanteria(y, c, rnd); t.canto(0x7a4a28, .3)
        t.estanteria(c + .001, c + 1.6, rnd)
        t.rect('madera', 0, c + 1.6, t.L, TECHO, 0, 0xb07848); _cornisa(t, TECHO, 0xc88850)
        return t
    # este, con la puerta del vestíbulo
    t = libros(T(7, (-5.4, -15.5), (-5.4, -6.35)))
    for u in (1.8, 4.6, 7.3):
        t.vela(u, 1.95, .12)
    t = T(0, (-5.4, -6.35), (-5.4, -3.45), solo_alto=True); t.rect('madera', 0, c, t.L, TECHO, 0, 0xb07848); _cornisa(t, TECHO, 0xc88850)
    B.alta('madera').poligono(box(-5.4, -6.35, -4.6, -3.45), c, 0xb07848, abajo=True)
    libros(T(8, (-5.4, -3.45), (-5.4, -2.4), seg=False))
    for k, p, q in ((7, (-5.35, -6.35), (-4.6, -6.35)), (8, (-4.6, -3.45), (-5.35, -3.45))):      # jambas
        j = T(k, p, q, fuera=0, seg=False); j.rect('liso', 0, y - .05, j.L, c, 0, 0xc08850); j.canto(0x7a4a28)
    t = libros(T(8, (-5.4, -2.4), (-9.6, -2.4))); t.vela(2.1, 1.95, .12)
    # chaflán y oeste
    t = libros(T(28, (-9.6, -2.4), (-12, -4.8)))
    t = libros(T(9, (-12, -4.8), (-12, -15.5)))
    for u in (1.6, 4.6, 7.8, 10.2):
        t.vela(u, 1.95, .12)
    # escalera de mano apoyada en los libros
    for l in (0, .42):
        t.poli('liso', [(5.9 + l, y + .36), (5.95 + l, y + .36), (6.05 + l, 3.0), (6.0 + l, 3.0)], .1, 0xe0a860, .04)
    for v in np.arange(y + .6, c, .3):
        t.caja('liso', 5.95, v, .06, 6.38, v + .035, .1, 0xe0a860)
    libros(T(10, (-8.44, -15.5), (-5.4, -15.5)))
    # las paredes de la escalera
    for k, a, b in ((11, (-12, -15.5), (-12, -19.5)), (12, (-8.6, -19.39), (-8.6, -15.61))):
        t = T(k, a, b, GALE + 2, h=2.9); t.rect('liso', 0, .35, t.L, TECHO, 0, 0xb07450); [t.caja('liso', u, .35, 0, u + .06, TECHO, .04, 0x8a5434, 'ab') for u in np.arange(.2, t.L, .5)]; t.canto(0x7a4a28); _cornisa(t, TECHO, 0xc88850)
        t.caja('liso', 0, 2.55, 0, t.L, 2.62, .08, 0xe0a860)
        t.vela(2.0, 2.75, r=2.0); t.cuadro(.95, 2.0 if k == 11 else 2.7, .55, .6, .1, rnd); t.cuadro(3.1, 2.7, .55, .6, -.07, rnd)
    g = Polygon([(-12, -19.5), (-8.6, -19.5), (-8.6, -15.5), (-5.4, -15.5), (-5.4, -2.4), (-9.6, -2.4), (-12, -4.8)]).buffer(.06, join_style='mitre')
    _techo(B, g, TECHO, 0xd09870, np.arange(-18.7, -3, 1.6), 0xa86838, 'z')


def _galeria(C, G, rnd):
    y, c = GALE, GALE + 2
    T = lambda k, a, b, **q: Tramo(G, k, a, b, c, **q)
    def viste(t):
        t.rect('papel', 0, y + .7, t.L, TECHO, 0, 0x78b0c0); t.zocalo(y - .05, y + .7, 0x8c6880); t.canto(0x506878); _cornisa(t, TECHO, 0xa08098)
        return t
    def luna(t, u, an=1.0):
        t.ventana(u, an, y + .75, 3.55, LUNA, 0xe0d8e8, cortina=0x7858b0)
        G.luz(*t.P(u, 2.6, .8), 2.2, 1.0, 0x90b8ff)
    viste(T(13, (-12, -19.5), (-12, -20.2), seg=False))
    t = viste(T(13, (-12, -20.2), (-8.2, -24))); luna(t, 1.5); luna(t, 3.6); t.vela(2.55, 2.85)
    t = viste(T(14, (-8.2, -24), (5.6, -24)))
    for u in (1.1, 3.4, 5.7, 8.0, 10.3, 12.6):
        luna(t, u)
    t.vela(2.25, 2.85); t.cuadro(4.55, 2.85, .6, .72, .1, rnd); t.cuadro(9.15, 2.85, .6, .72, -.12, rnd); t.vela(11.45, 2.85)
    t = viste(T(16, (5.6, -24), (9.6, -20))); luna(t, 1.4); luna(t, 4.1); t.cuadro(2.75, 2.85, .7, .76, .07, rnd)
    viste(T(16, (9.6, -20), (9.6, -19.5), seg=False))
    for k, a, b in ((17, 5.89, -8.49),):          # la pared de los retratos
        t = viste(T(k, (a, -19.5), (b, -19.5), h=3.2))
        for i, u in enumerate(np.linspace(.7, t.L - .7, 12)):
            if i % 3 == 1:
                t.vela(u, 2.8)
            else:
                t.cuadro(u, 2.83 + .05 * (-1) ** i, .72 + .12 * (i % 2), .78, rnd.uniform(-.16, .16), rnd)
    g = Polygon([(-8.2, -24), (5.6, -24), (9.6, -20), (9.6, -19.5), (-12, -19.5), (-12, -20.2)]).buffer(.06, join_style='mitre')
    _techo(G, g, TECHO, 0xa8bcd8, np.arange(-11, 9.6, 1.7), 0x8c6880)


def _cripta(C, K, rnd):
    c = CRIP + 2
    lad, pie = 0xb0b4c4, 0xc8c4c8
    def viste(k, a, b, techo=TECHO_C, corte=c, **q):
        t = Tramo(K, k, a, b, corte, **q)
        t.rect('ladrillo', 0, -.05, t.L, techo, 0, lad); t.canto(0x687080)
        t.caja('liso', 0, corte - .12, 0, t.L, corte - .001, .07, pie)
        return t
    def nicho(t, u, tipo):
        """Hueco con arco pintado de negro y ataúd o calaveras dentro."""
        v, a = .55, .42
        arco = lambda e: [(u - a - e, v - e), (u + a + e, v - e), (u + a + e, 1.3), (u + a * .7 + e * .7, 1.62 + e * .7), (u, 1.74 + e), (u - a * .7 - e * .7, 1.62 + e * .7), (u - a - e, 1.3)]
        t.poli('liso', arco(.09), .04, pie, .04); t.poli('liso', arco(0), .046, 0x1c1824)
        if tipo:
            f = lambda e: [(u - .15 - e, v), (u + .15 + e, v), (u + .27 + e, 1.2), (u + .15 + e, 1.52 + e), (u - .15 - e, 1.52 + e), (u - .27 - e, 1.2)]
            t.poli('liso', f(0), .12, 0xa86438, .07); t.poli('liso', f(-.06), .127, 0x7c4424)
            t.caja('liso', u - .025, .8, .125, u + .025, 1.42, .14, ORO); t.caja('liso', u - .11, 1.17, .125, u + .11, 1.22, .14, ORO)
        else:
            t.caja('liso', u - a, 1.08, .04, u + a, 1.12, .13, pie)
            for x, z in ((-.24, .67), (0, .67), (.24, .67), (-.13, 1.24), (.15, 1.24)):
                t.calavera(u + x, z, .05, .1)
    def velas(t, u, v=.0):
        """Repisa con tres velas y una sola llama."""
        t.caja('liso', u - .2, 1.2, 0, u + .2, 1.25, .16, pie)
        for i, (x, h) in enumerate(((-.12, .12), (0, .22), (.12, .08))):
            t.caja('liso', u + x - .03, 1.25, .06, u + x + .03, 1.25 + h, .12, 0xfff0d0)
        C.fuego(*t.P(u, 1.53, .09), .15)
        K.luz(*t.P(u, 1.6, .25), 1.9, 1.25)
    t = viste(20, (9.71, -15.5), (12, -15.5))        # liso: delante está el espejo de salida
    t = viste(21, (12, -15.5), (12, -4.8))
    for i, u in enumerate((1.1, 2.9, 4.7, 6.4, 8.2, 9.8)):
        nicho(t, u, i % 2)
    for u in (2.0, 5.55, 9.0):
        velas(t, u)
    t.telarana(.05, 3.3, 1.0)
    t = viste(22, (12, -4.8), (11, -3)); nicho(t, 1.0, 1)
    t = viste(22, (11, -3), (8.9, -2.4)); velas(t, 1.1); t.telarana(.05, 3.3, .8)
    t = viste(23, (8.9, -2.4), (6.8, -3)); nicho(t, 1.15, 0)
    t = viste(23, (6.8, -3), (5.8, -4.8)); velas(t, 1.0)
    t = viste(24, (5.8, -4.8), (5.8, -15.5))
    for i, u in enumerate((.9, 2.9, 5.0, 6.8, 8.6)):
        nicho(t, u, (i + 1) % 2)
    for u in (1.9, 5.9, 9.8):
        velas(t, u)
    t.telarana(t.L - .05, 3.3, 1.0, -1)
    # la bajada
    for k, a, b in ((25, (6.0, -15.5), (6.0, -19.39)), (19, (9.6, -19.5), (9.6, -15.61))):
        t = viste(k, a, b, TECHO, GALE + 2, h=3.2); t.vela(2.0, 2.6, r=2.1); t.calavera(.9, 2.5, .0, .13); t.calavera(3.1, 2.5, .0, .13)
    Tramo(K, 0, (9.6, -15.5), (6.0, -15.5), TECHO_C, fuera=0, solo_alto=True).rect('ladrillo', 0, TECHO_C, 3.6, TECHO, 0, lad)
    g = Polygon([(6.0, -19.5), (9.6, -19.5), (9.6, -15.5), (6.0, -15.5)]).buffer(.06, join_style='mitre')
    _techo(K, g, TECHO, 0xc0c8dc, [], 0)
    g = Polygon([(5.8, -15.5), (12, -15.5), (12, -4.8), (11, -3), (8.9, -2.4), (6.8, -3), (5.8, -4.8)]).buffer(.06, join_style='mitre')
    _techo(K, g, TECHO_C, 0xc0c8dc, [], 0)
    m = K.alta('liso')
    for z in np.arange(-15.2, -5, 2.05):                     # nervios de la bóveda
        q = [(8.9 - 3.12 * math.cos(t), 2.06 + 1.3 * math.sin(t)) for t in np.linspace(0, math.pi, 11)]
        for (x0, y0), (x1, y1) in zip(q, q[1:]):
            for w0, w1 in ((z - .13, z + .13),):
                m.cara([(x0, y0, w0), (x1, y1, w0), (x1, y1, w1), (x0, y0, w1)], pie)
                for w, l in ((w0, 1), (w1, -1)):
                    f = [(x0, y0, w), (x0, y0 + .22, w), (x1, y1 + .22, w), (x1, y1, w)]
                    m.cara(f if l > 0 else f[::-1], lin(pie) * .8)


def _macizos(C, suelo, S):
    """Tapas oscuras entre habitaciones y cimientos: que de arriba se lea una sola casa y nada flote."""
    fosos = unary_union(C.FOSOS).buffer(.06, join_style="mitre")      # si no, la piedra tapa las paredes verdes de las simas
    gal = C.PISTA.intersection(box(-13, -25, 13, -15.4)).buffer(.35, join_style='mitre').union(box(-9, -19.8, 6.5, -13.2))
    sur = box(-12.35, -15.85, 12.35, -1.75)
    m = C.malla('teja')
    hab = C.PISTA.intersection(box(-13, -25, 13, -1.8)).buffer(.27, join_style='mitre').union(box(P0, -3, P1, 0))
    m.poligono(sur.difference(gal).difference(hab), 2.38, 0x6c5c80)
    m.poligono(gal.difference(hab), 1.25, 0x54486a)
    C.nodo('nocast_macizos', m, 'teja')
    p = C.malla('piedra')
    for g, y in ((gal.intersection(box(-13, -25, 13, -19.6)), 1.3), (gal.intersection(box(-13, -19.6, 5, -13)), .4),
                 (box(-12.35, -15.85, 5.4, -1.75), .4), (gal.intersection(box(5, -19.6, 13, -15)), -.04), (box(5.4, -15.85, 12.35, -1.75), -.04), (box(-12.35, -1.75, 12.35, .6), -.04)):
        p.prisma(g.difference(fosos), -2.5, y, 0x9a94ac, tapa=y > 0)
        if y < 0:                                                      # el hoyo está en una hondonada: la tapa, más abajo
            p.poligono(g.difference(fosos), -.045 if g.bounds[3] > 0 else -.6, 0x9a94ac)
    C.nodo('nocast_cimientos', p, 'piedra')


def construye(C):
    rnd = random.Random(13)
    g = C.PISTA.intersection(box(-20, -30, 20, C.Z_CASA)).difference(C.COPA)
    for f in C.FOSOS:
        g = g.difference(f)
    H, B, G, K = Sala(0xffe8e0, .62), Sala(0xffe8d0, .6), Sala(0xd8e0ff, .6), Sala(0xd0d8ff, .62)
    _vestibulo(C, H, rnd); _biblioteca(C, B, rnd); _galeria(C, G, rnd); _cripta(C, K, rnd)
    K.luz(7.9, .5, -4.5, 1.6, .5, 0xffe0a0)
    for x, z in ((6.6, -7.8), (11.2, -11.1)):
        K.luz(x, .5, z, 1.2, .5, 0x70ff80)
    _suelos(C, g, H, B, G, K)
    F = casa_fachada.construye(C, rnd)
    cierra([H, B, G, K, F])
    _macizos(C, g, F)


_salas = construye


def construye(C):
    _salas(C)
    # firme bajo toda la huella: tapa las esquinas que la casa no llega a ocupar (la del noreste)
    g = C.box(-12.7, -24.7, 12.7, 0.6).difference(C.PISTA.buffer(0.1))
    C.nodo('nocast_firme', C.malla('losa').poligono(g, -0.12, 0x6f7a86), 'losa')
    # rodapié: donde choca la bola (la física llega 15 cm por dentro de la pared)
    casa = C.PISTA.intersection(C.box(-20, -30, 20, -2.36))
    dentro, eje = C.PISTA.buffer(-.15, join_style='mitre'), C.PISTA.buffer(-.3, join_style='mitre')
    banda = casa.difference(dentro).difference(C.box(4.15, -12.6, 5.1, -10.6))
    from shapely.ops import nearest_points

    def alto(x, z, k=.15):
        q = [nearest_points(eje, C.Point(a, b))[0] for a, b in zip(np.ravel(x), np.ravel(z))]
        return C.altura(np.array([p.x for p in q]), np.array([b for b in np.ravel(z)])).reshape(np.shape(x)) + k
    m = C.malla('panel').suelo(banda, 0xb87c50, alto, .5)
    from shapely.geometry.polygon import orient
    for q in C.partes(dentro):
        c = np.array(orient(q, 1).exterior.coords)
        for a, b in zip(c, c[1:]):
            n = max(1, math.ceil(np.linalg.norm(b - a) / .4))
            for i in range(n):
                p, w = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                if max(p[1], w[1]) > -2.3 or (min(p[0], w[0]) > 4.1 and max(p[0], w[0]) < 5.1 and -12.6 < p[1] < -10.6):
                    continue
                (y0,), (y1,) = alto([p[0]], [p[1]], 0), alto([w[0]], [w[1]], 0)
                m.cara([(p[0], y0 - .03, p[1]), (w[0], y1 - .03, w[1]), (w[0], y1 + .15, w[1]), (p[0], y0 + .15, p[1])], 0x9a6440)
    C.nodo('nocast_rodapie', m, 'panel')
    # los tabiques de dentro, de madera con remate: van sueltos para transparentarse si tapan la bola
    from shapely.geometry import LineString
    for k, (a, b) in enumerate(s for s in C.HOYO['walls'] if max(s[0][1], s[1][1]) < -2.3):
        g = LineString([a, b]).buffer(.15, cap_style='square').difference(C.PISTA.exterior.buffer(.01))
        y = float(C.altura((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + .4))
        m = C.malla('panel').prisma(g, y - .05, y + .31, 0xa06a42).prisma(g.buffer(.025, join_style='mitre'), y + .31, y + .37, 0xdca868, fondo=True)
        C.pared(90 + k, m, 'panel', a, b, .37)
