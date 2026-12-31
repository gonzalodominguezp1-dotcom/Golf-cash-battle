"""El campo: césped, arena, hilo dorado, bordillos, losas de alrededor, abismo, puente y las guías de los bloques.

Todo sale de trazado.py. Los polígonos compartidos (LIBRE, VACIO, LOSA...) los usan salas.py y las comprobaciones.
"""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

import comun as C
import piezas as Z
import trazado as T
from comun import H0, altura, azar, gris, hx

ZG, ZC, ZP = T.ZG, T.ZC, T.ZP
HX, HZ = T.HOYO
COPA = .237                                     # radio del hoyo menos 3 mm
ANILLO = LineString([*T.contorno, T.contorno[0]])
SEGS = [*T.muros, *[[a, b] for a, b in zip(T.contorno, T.contorno[1:] + T.contorno[:1])]]
MUROS = unary_union([LineString(s) for s in SEGS]).buffer(T.MURO)
FOSO = unary_union([Polygon(p['poly']) for p in T.hoyo['pits'] if p['kind'] == 'abyss'])
REMOLINOS = unary_union([Point(x, z).buffer(r, 12) for x, z, r in T.REMOLINOS])
_r = lambda q: box(q['x'] - q['w'] / 2, q['z'] - q['d'] / 2, q['x'] + q['w'] / 2, q['z'] + q['d'] / 2)
_paso = box(T.RECTO[0], T.Z_SALA[1] - .02, T.RECTO[1], 9)
CUENCA = T.ZONAS['cuenca'].buffer(.004).difference(_paso).intersection(T.suelo)
DERRAME = unary_union([_r(q) for q in T.hoyo['sand'][-len(T.DERRAME):]]).intersection(T.suelo).difference(T.ZONAS['cuenca'])
ARENA = unary_union([CUENCA, DERRAME]).difference(REMOLINOS)
PISTA = T.suelo.difference(FOSO)                 # lo que se pisa, hasta el eje de los muros
CESPED = PISTA.difference(unary_union([ARENA.buffer(1e-6), REMOLINOS, Point(HX, HZ).buffer(COPA, 16)]))
LIBRE = PISTA.difference(MUROS)

# ---------- huecos y plataformas ----------
PILAR2 = box(3.25, -2.15, 5.15, 2.6)             # sostiene la guía del bloque que sale del muro norte
VACIO = unary_union([box(-10.6, -5.15, 5.7, 7.85), box(5.6, -1.4, 7.65, 2.6)]).difference(unary_union([
    box(-12, -6, -8.3, -1.5), box(-10.7, .42, -2.2, .78), box(-2.4, .42, 1.3, 8), box(1.2, 2.3, 9, 8), PILAR2]))
CAMARA = Point(HX, HZ).buffer(5.2, 12).intersection(box(-20, -3, -10.6, 7.62))
TESORO = box(-16.1, 7.6, -10, 11.5).difference(box(-10.9, 7, -2, 8.15))
GUIAS = unary_union([box(b['x'] - .8, 5.6, b['x'] + .8, 10.75) if b['lado'] > 0 else box(b['x'] - .8, -2.1, b['x'] + .8, 2.9) for b in T.BLOQUES])
_int = box(-8.9, -9.55, 20.3, 7.2)
_fuera = T.suelo.buffer(.1, join_style=2)
LOSA = unary_union([_int.intersection(unary_union([box(-9, -10, 5.95, -5), box(-2.45, .4, 9.8, 7.2)])), box(-2.4, 7, 1.3, 8.0), box(1.2, 5.6, 8, 7.85), GUIAS, CAMARA, TESORO]).difference(unary_union([_fuera, VACIO]))
LOSA = LOSA.union(box(-10.88, .4, -10.6, 8.1).difference(CESPED.buffer(.001)))      # bajo los bordillos del borde oeste del foso
SALA = box(5.7, -9.55, 20.3, 7.2).difference(unary_union([_fuera, VACIO, LOSA]))
HUECO = unary_union([VACIO, LOSA, SALA, CAMARA, TESORO, box(-8.9, -21, 20.4, 7.1).difference(box(-9, -5.2, -8.3, -1.4)), Point(HX, HZ).buffer(5.3, 12).intersection(box(-20, -3, -10, 7.7)), box(-2.6, .4, 1.4, 7.9), T.suelo.intersection(box(-20, -4, 20, 12)), box(-10.9, .3, -2.2, 8.1)]).buffer(.02).buffer(-.02)
HONDO = -.25                                    # losas de la cámara: el césped del hoyo queda en alto, sobre una tarima
SUELO_CAMARA = LOSA.intersection(CAMARA).difference(box(-10.89, .4, -10, 8.1))
alto_deco = lambda x, z: np.where(np.asarray(z) < -5, hx(x), 0.0)      # suelo de los lados


def tono_arena(x, z):
    p = np.stack([x, 0 * x, z], -1); k = .82 + .3 * C.fbm(p, .7, 11)
    for a, b, r in T.REMOLINOS:
        d = np.hypot(x - a, z - b) - r; k = k * (1 - .34 * np.exp(-np.maximum(d, 0) / .22))
    return k[..., None] * np.array([1, .97, .92])


def suelos():
    m = C.Malla('cesped'); tc = lambda x, z: (.86 + .24 * C.fbm(np.stack([x, 0 * x, z], -1), .5, 4))[..., None] * np.ones(3)
    cu = box(-8.45, -9, 5.95, -5); C.suelo(m, CESPED.intersection(cu), altura, .15, .75, tc); C.suelo(m, CESPED.difference(cu), altura, .75, .75, tc)
    C.nodo('nocast_floor_cesped', m, dict(capa=2))
    m = C.Malla('arena'); C.suelo(m, ARENA, 0, .5, .5, tono_arena); C.nodo('nocast_floor_arena', m, dict(capa=2))
    # hilo dorado, a 15 cm del borde: va recto ante los nichos y no hace caso de la arena volcada, que lo tapa
    borde = PISTA.difference(unary_union([MUROS, CUENCA, box(T.RECTO[1], 2.9, 10.1, 3.15), *[k.buffer(.17, join_style=2) for k in T.CASILLAS]])); borde = borde.buffer(-.28).buffer(.28)
    h = borde.buffer(-.15).difference(borde.buffer(-.19)).difference(unary_union([DERRAME, REMOLINOS]))
    m = C.Malla('oro')
    for g, px in ((h.intersection(cu), .15), (h.difference(cu), 2)): C.suelo(m, g, lambda x, z: altura(x, z) + .011, px, 2 if px > 1 else .75, tuple(Z.ORO * 1.15))
    C.nodo('nocast_floor_hilo', m, dict(capa=3), ao=0, tal=True)
    m = C.Malla('losa'); C.suelo(m, LOSA.difference(SUELO_CAMARA), lambda x, z: alto_deco(x, z) - .03, .5, .75, tuple(gris(1.0))); C.suelo(m, SUELO_CAMARA, HONDO, .75, .75, tuple(gris(1.0))); C.nodo('nocast_floor_losa', m, dict(capa=1))
    m = C.Malla('arena'); C.suelo(m, SALA, -.03, .75, .75, lambda x, z: tono_arena(x, z) * .92); C.nodo('nocast_floor_sala', m, dict(capa=1))
    # cantos de las plataformas que no dan al abismo
    m = C.Malla('sillar')
    for g in (LOSA, SALA):
        for q in C.partes(g):
            e = np.array(C.F.shapely.geometry.polygon.orient(q, 1.0).exterior.coords)
            for a, b in zip(e, e[1:]):
                c = Point((a + b) / 2)
                if np.hypot(*(b - a)) > .02 and VACIO.distance(c) > .05 and T.suelo.distance(c) > .12:
                    ya, yb = (HONDO if SUELO_CAMARA.distance(c) < .01 else float(alto_deco(*p)) - .03 for p in (a, b)); m.cara([(b[0], -1.2, b[1]), (a[0], -1.2, a[1]), (a[0], ya, a[1]), (b[0], yb, b[1])], gris(.8))
    C.nodo('vis_zocalo', m)


def tarima():
    """Escalón de piedra alrededor del círculo del hoyo; encima asoma la cara de los bordillos."""
    m = C.Malla('labra'); g = Point(HX, HZ).buffer(T.R_CAMARA + .5, 24).difference(T.suelo.buffer(.12, join_style=2)).intersection(SUELO_CAMARA.buffer(.05)); n = 24
    for q in C.partes(g):
        m.prisma(q.buffer(-.015), HONDO - .1, -.135, gris(.5))      # alma: tapa las juntas
    for i in range(n):
        a, b = (i + .035) * math.tau / n, (i + .965) * math.tau / n; k = gris(azar.uniform(.86, 1.06))
        for q in C.partes(g.intersection(Polygon([(HX, HZ), (HX + 5 * math.cos(a), HZ + 5 * math.sin(a)), (HX + 5 * math.cos(b), HZ + 5 * math.sin(b))]))):
            if q.area > .02: m.prisma(q, HONDO - .1, -.115 + azar.uniform(-.006, .006), k)
    C.nodo('vis_camara_tarima', m)


def bordillos():
    """Faltan donde la puerta (hacen de muro las torres) y en la boca de cada bloque (umbral más bajo)."""
    quita = [box(-11.36, -8.2, -8.86, -6.0)]; bocas = []
    for b in T.BLOQUES:
        z = ZC + b['lado'] * T.HW_CORREDOR; quita.append(box(b['x'] - .42, z - .1, b['x'] + .42, z + .1)); bocas.append((b['x'], z))
    m = C.Malla('labra')
    for g in C.lineas(ANILLO.difference(unary_union(quita))):
        C.bordillo(m, g, bajo=-.62)
    C.bordillo(m, LineString(T.BORDILLO), bajo=-.1)
    x, z = T.BOCA                                # los carrillos y el fondo de la boca de la cobra
    C.bordillo(m, LineString([(x + .25, z - .8), (x - .75, z - .8), (x - .75, z + .8), (x + .25, z + .8)]), alto=.22, bajo=-.5, tono=.4)
    for x, z in bocas:                           # umbral: cabe dentro del bloque cuando pasa
        m.caja(x - .37, -.3, z - .15, x + .37, .15, z + .15, gris(.72))
        m.caja(x - .3, .12, z - .1, x + .3, .165, z + .1, gris(.5), sin='b')
    C.nodo('vis_bordillo', m)


# ---------- abismo ----------
FONDO = -17.0
ROCA = np.array([.4, .43, .56])                  # tinte frío de la roca, sobre la textura de arena: sale estratificada
def hondo(p, c):
    """De la luz de arriba al azul violeta casi negro del fondo."""
    k = (1 - C.ss(-.2, -8, p[..., 1]))[..., None] ** 1.4; return c * k + np.array([.055, .034, .16]) * (1 - k) * np.clip(1.15 + p[..., 1:2] / 16, .12, 1)


def acantilado(m, r, a, b, y0, y1, sil=1.4):
    """Pared del abismo de a a b (se mira desde el hueco): sillares arriba y roca quebrada debajo."""
    P = C.Plano(a, b); L = P.L; k = max(1, round(L / 1.1)); U = np.linspace(0, L, k + 1); A = np.interp(U, [0, L], [y0, y1])
    for i in range(k):
        q = np.array([P.P(U[i], A[i] - sil), P.P(U[i + 1], A[i + 1] - sil), P.P(U[i + 1], A[i + 1]), P.P(U[i], A[i])]); m.cara(q, gris(.84))
    rows = np.array([0, .04, .1, .19, .3, .45, .68, 1.0]); G = []; pico = 0
    for i in range(k + 1):
        col = []; pico = azar.uniform(0, .55)      # columnas de roca, unas más salidas que otras
        for j, t in enumerate(rows):
            y = A[i] - sil + (FONDO - A[i] + sil) * t + (azar.uniform(-.25, .25) if 0 < j < 7 else 0); e = P.P(U[i], y); f = 0 if i in (0, k) or j == 0 else .1 + pico * (.5 + t) + .45 * float(C.fbm(e, .8, 3))
            col.append(e + P.n * f + (P.d * azar.uniform(-.3, .3) if 0 < i < k and j else 0))
        G.append(col)
    o = []
    for i in range(k):
        for j in range(len(rows) - 1):
            q = [G[i][j + 1], G[i + 1][j + 1], G[i + 1][j], G[i][j]]; o += [(q[0], q[1], q[2]), (q[0], q[2], q[3])] if (i + j) % 2 else [(q[0], q[1], q[3]), (q[1], q[2], q[3])]
    o = np.array(o); t = np.repeat([azar.uniform(.6, 1.05) for _ in range(len(o))], 3).reshape(-1, 3, 1); r.tri(o, hondo(o, t * ROCA)); r.uv[-1] = r.uv[-1] * 1.7


def pantalla(m, a, b, y0, y1, ejes, an, imp, g, col=1.0, fondo=None, dovela=.22):
    """Muro con arcos de medio punto. fondo: si es ciego, cuánto se hunde el nicho; si no, el arco se ve por la otra cara."""
    P = C.Plano(a, b); g0 = box(0, y0, P.L, y1); H = unary_union([C.medio(c, y0 - 1, an, imp) for c in ejes]).intersection(g0)
    def mete(tipo, pinta, k):
        x = C.Malla(tipo); pinta(x); q = np.concatenate(x.p); m[tipo].tri(q, hondo(q, np.full(q.shape[:-1] + (1,), col * k)))
    mete('sillar', lambda x: P.panel(x, g0.difference(H), 0, (1, 1, 1), 1.2), 1)
    aro = unary_union([C.medio(c, y0 - 1, an + 2 * dovela, imp).difference(box(c - 9, y0 - 2, c + 9, imp)) for c in ejes]).difference(H).intersection(g0)
    mete('labra', lambda x: P.bulto(x, aro, 0, .06, (1, 1, 1)), 1.08)
    mete('sillar', lambda x: P.cantos(x, H, -(g if fondo is None else fondo), .008, (1, 1, 1), hueco=True), .8)
    if fondo is not None:
        mete('sillar', lambda x: P.panel(x, H, -fondo, (1, 1, 1), 1.2), .3)


def galeria(m, r, a, b):
    """Muro de contención de la galería: baja con ella; nichos ciegos donde es alto y roca por debajo."""
    P = C.Pieza(); P['sillar'] = m; a, b = (a, b) if a[0] < b[0] else (b, a); L = b[0] - a[0]
    pantalla(P, a, b, -1.4, 0, [1.7, 4.0, 6.3], 1.35, -.85, .3, fondo=.5); C.nodo('vis_galeria_arcos', {k: v for k, v in P.items() if v is not m})
    pl = C.Plano(a, b); U = np.arange(0, L + .01, L / 28)
    for u, v in zip(U, U[1:]):
        ya, yb = max(0, float(hx(a[0] + u)) - .015), max(0, float(hx(a[0] + v)) - .015)      # 1,5 cm sobre la losa: sin rendija
        if max(ya, yb) > 0: m.cara([pl.P(u, 0), pl.P(v, 0), pl.P(v, yb), pl.P(u, ya)], gris(.95))
    acantilado(C.Malla('sillar'), r, a, b, 0, 0)


def penasco(m, x, z, rx, rz, y0, y1, pie=1.0, llano=False):
    """Peña de caras quebradas de y0 a y1, más ancha abajo (pie). llano: cima plana; si no, acaba en punta roma."""
    n = 11; filas = max(6, round((y1 - y0) / 1.5) + 2); A = []
    for j in range(filas + 1):
        t = j / filas; y = y1 - (y1 - y0) * (1 - t) ** (1.6 if y1 - y0 > 6 else 1); k = pie + (1 - pie) * t; k *= 1 if llano else math.sqrt(max(.1, 1 - (t * .97) ** 3.2))
        A.append([(x + rx * k * w * math.cos(a), y + (0 if j in (0, filas) else azar.uniform(-.12, .12)), z + rz * k * w * math.sin(a)) for a, w in ((i * math.tau / n + azar.uniform(-.16, .16), azar.uniform(.84, 1.0) if not (llano and j == filas) else 1) for i in range(n))])
    A.append([(x, y1 + (0 if llano else .06), z)] * n); o = []
    for a, b in zip(A, A[1:]):
        for i in range(n):
            k = (i + 1) % n; o += [(a[i], b[k], a[k]), (a[i], b[i], b[k])]
    o = np.array(o); c = np.repeat([azar.uniform(.68, 1.08) for _ in range(len(o))], 3).reshape(-1, 3, 1); m.tri(o, hondo(o, c * ROCA)); m.uv[-1] = m.uv[-1] * 1.7


def abismo():
    m, r = C.Malla('sillar'), C.Malla('arena')
    for g in C.partes(VACIO):
        g = C.F.shapely.geometry.polygon.orient(g, 1.0)
        for an in [g.exterior, *g.interiors]:
            e = np.array(an.coords)
            for a, b in zip(e, e[1:]):
                L = np.hypot(*(b - a)); c = (a + b) / 2; n = np.array([b[1] - a[1], a[0] - b[0]]) / max(L, 1e-9)      # hacia fuera del hueco
                if L < .03 or (min(abs(c[1] - q) for q in (.42, .78)) < .02 and L > 5):
                    continue                      # los que llevan arcos van aparte
                if abs(c[1] + 5.15) < .02 and L > 5:
                    galeria(m, r, a, b); continue
                y = [HONDO if SUELO_CAMARA.distance(Point(c)) < .05 else H0 - .1 if c[0] < -8.2 and c[1] < -1.4 else float(alto_deco(*(p + n * .1))) - (.004 if CESPED.distance(Point(p + n * .05 + (c - p) * .1)) < .05 else .03) for p in (a, b)]
                acantilado(m, r, a, b, y[0], y[1])
    C.nodo('vis_pozo', m); C.nodo('vis_roca_abismo', r)
    P = C.Pieza(); ej = [1.4, 4.1, 6.8]           # acueducto que cierra el foso por el norte
    pantalla(P, (-10.6, .78), (-2.4, .78), FONDO, 0, ej, 2.2, -1.55, .36); pantalla(P, (-2.4, .42), (-10.6, .42), FONDO, 0, [8.2 - q for q in ej], 2.2, -1.55, .02)
    P['labra'].caja(-10.6, -.02, .4, -2.4, .03, .8, gris(.9)); C.nodo('vis_acueducto', P)
    P = C.Pieza(); an = 6.4                       # puente: un arco grande, sin pretil
    pantalla(P, (-10.6, ZP + 1), (-2.4, ZP + 1), FONDO, -.004, [4.1], an, -3.75, 2, dovela=.36); pantalla(P, (-2.4, ZP - 1), (-10.6, ZP - 1), FONDO, -.004, [4.1], an, -3.75, .02, dovela=.36)
    C.nodo('vis_puente', P)
    m = C.Malla('arena'); q = T.LENGUA           # pilares de la lengua y de la cobra
    def pilar(x0, z0, x1, z1, y, e=.35):
        B = [(x0 - e, z0 - e), (x1 + e, z0 - e), (x1 + e, z1 + e), (x0 - e, z1 + e)]; A = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
        an = [[(b[0] + (a[0] - b[0]) * t, FONDO + (y - FONDO) * t, b[1] + (a[1] - b[1]) * t) for a, b in zip(A, B)] for t in np.linspace(0, 1, 7)]
        for u, v in zip(an, an[1:]):
            for i in range(4):
                k = (i + 1) % 4; t = np.array([[u[k], u[i], v[i]], [u[k], v[i], v[k]]]); m.tri(t, hondo(t, np.full((2, 3, 1), azar.uniform(.6, .95)) * ROCA))
        m.cara([an[-1][i] for i in (3, 2, 1, 0)], gris(.8))
    pilar(-3.4, q['z'] - q['hw'], -2.38, q['z'] + q['hw'], -.006, .0)
    penasco(m, -5.12, 5.85, 1.85, 1.3, FONDO, -.02, 1.35, True)      # el que sostiene la cobra, de roca hasta el fondo
    C.nodo('vis_pilares', m)
    m = C.Malla('arena'); b = VACIO.bounds; m.cara([(b[0], FONDO + .02, b[3]), (b[2], FONDO + .02, b[3]), (b[2], FONDO + .02, b[1]), (b[0], FONDO + .02, b[1])], np.array([.012, .008, .035])); C.nodo('nocast_fondo_abismo', m, ao=0, tal=True)


def guias():
    """Canal de cada bloque: tramo abierto con raíles junto a la pista y, detrás, la caseta donde se esconde entero."""
    for b in T.BLOQUES:
        s = b['lado']; x = b['x']; e = ZC + s * T.HW_CORREDOR; z = lambda d: e + s * d; P = C.Pieza()
        def caja(x0, y0, d0, x1, y1, d1, k, tipo='sillar', col=None):
            p, q = sorted((z(d0), z(d1))); P[tipo].caja(x0, y0, p, x1, y1, q, gris(k) if col is None else col)
        for l in (-1, 1):
            a, c = sorted((x + l * .43, x + l * .73))
            for d0, d1, h, k in ((.16, .8, .26, .92), (.82, 1.42, .3, 1), (1.44, 2.02, .34, .88), (2.04, 3.4, 1.02, .95), (3.41, 5.02, 1.02, 1.0)):
                caja(a, -.3, d0, c, h, d1, k)
            caja(x + l * .24 - .035, -.03, .2, x + l * .24 + .035, -.004, 4.84, 1, 'oro', Z.BRONCE * .55)
        for d0, d1, k in ((1.98, 3.2, 1.05), (3.22, 4.3, .95), (4.32, 5.12, 1.02)):
            caja(x - .8, 1.0, d0, x + .8, 1.24, d1, k)
        caja(x - .74, -.3, 4.9, x + .74, 1.01, 5.1, .85)
        C.tapa('guia', P, (x - .01, z(2.0)), (x + .01, z(5.0)), 1.7, .75)
