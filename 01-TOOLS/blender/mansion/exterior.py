"""Cementerio, jardín muerto y terreno."""
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

import exterior_piezas as E
from exterior_piezas import A, pon, ruido, suave

CASA = box(-12.6, -24.6, 12.6, 0.6)
FONDO = -1.4                     # la bruma de los fosos
SENDAS = [LineString([(8.8, 20), (7.4, 17), (4.4, 16.6), (1, 17.2), (-4.6, 17.9), (-7.8, 16), (-8.4, 13), (-8.4, 9), (-7.4, 7.4), (-3.6, 7.2)]),
          LineString([(-2.5, 7.2), (-0.3, 6.6), (-0.4, 3.4), (-0.4, 0.6)]), LineString([(7.4, 17), (6.6, 14.75), (-0.7, 14.5)])]
# farolas de poste (x, z, alto, giro del brazo) y faroles bajos (x, z)
POSTES = [(-12.1, 17.7, 1.9, 0.3), (-10.9, 3.7, 1.9, -0.6), (-3.6, 3.5, 1.8, 0.2), (2.35, 1.35, 1.7, 0.5), (10.7, 0.9, 1.9, -2.2)]
BAJOS = [(-3.2, 23.0), (6.6, 23.1), (11.75, 17.4), (1.8, 11.8), (7.0, 11.85), (-11.8, 9.4), (11.7, 5.2), (-2.75, 1.3)]
TUMBAS = [(-13.9, 14.3, 1.45), (14.2, 14.6, 1.75), (1.4, 25.6, 0.2)]       # fosas abiertas (x, z, giro)
FATUOS = [(-14.6, 19.2), (15.6, 12.4)]
CALIDAS = [(x + .46 * math.cos(r), z - .46 * math.sin(r), 3.0, 1.0) for x, z, _, r in POSTES] + [(x, z, 2.1, .8) for x, z in BAJOS] \
    + [(-9.85, 11.8, 2.6, .7), (-6.95, 11.8, 2.6, .7), (-0.4, 0.8, 4.2, 1.5)]
VERDES = [(4.4, 17.3, 1.7, .8), (-15.0, 16.6, 2.6, .9), *((x, z, 1.8, .7) for x, z in FATUOS)]


def isla(C):
    """Planta de la isla: el trazado y la casa engordados, con la orilla mordida."""
    nucleo = unary_union([C.PISTA, CASA])
    b = nucleo.buffer(10.5, 24).simplify(0.05)
    an, pts = b.exterior, []
    for s in np.arange(0, an.length, 1.3):
        p, c = an.interpolate(s), nucleo.centroid
        k = (ruido(p.x + 50, p.y + 50, 5) - .5) * 5 + (ruido(p.x + 9, p.y + 90, 1.9) - .5) * 1.8
        d = math.hypot(p.x - c.x, p.y - c.y)
        pts.append((p.x + (p.x - c.x) / d * k, p.y + (p.y - c.y) / d * k))
    return nucleo, Polygon(pts).buffer(0)


def construye(C):
    M = {}

    def m(nombre, tipo):
        return M.setdefault(nombre, (C.malla(tipo), tipo))[0]

    nucleo, orilla = isla(C)
    borde = orilla.exterior

    def alto(x, z):
        x, z = np.asarray(x, float), np.asarray(z, float)
        q = shapely.points(x, z)
        d, e = shapely.distance(nucleo, q), shapely.distance(borde, q)
        bajo = np.maximum(suave((z - 17) / 5), suave((x - 9) / 3))             # sur y este: por ahí anda la cámara
        lomas = ruido(x, z, 4.5) * suave(d / 4) * (.6 - .35 * bajo) + suave((d - 3) / 6) * .8 * (1 - bajo)
        corte = 2.2 + (ruido(x + 30, z, 2.2) - .5) * 1.8
        return -.04 + lomas - 3.6 * suave((corte - e) / 1.7 + .05) - .02

    def luces(x, z, c):
        """Suma los charcos de luz al color del suelo."""
        for L, tinte in ((CALIDAS, C.color(0xffb060)), (VERDES, C.color(0x58e890))):
            for a, b, r, k in L:
                w = k * np.clip(1 - np.hypot(x - a, z - b) / r, 0, 1) ** 1.6
                c = c + (c * 2.2 + .22) * tinte * w[:, None]
        return c

    mezcla = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[:, None]

    def hierba(x, z, claro=1.0):
        c = mezcla(C.color(0x8cc495), C.color(0xaccd8c), ruido(x, z, 2.6) * 1.3 - .15)
        c = mezcla(c, C.color(0xb3ae78), suave(ruido(x + 40, z + 7, 1.7) * 2.6 - 1.5) * .7)       # calvas secas
        return c * claro * (.86 + .28 * ruido(x + 11, z + 3, .7))[:, None]

    def color_pista(x, z):
        q = shapely.points(x, z)
        c = hierba(x, z)
        s = np.min([shapely.distance(l, q) for l in SENDAS], axis=0)
        c = mezcla(c, C.color(0xf0d3a2) * (.85 + .3 * ruido(x, z + 60, .8))[:, None], suave((1.0 - s + (ruido(x, z, 1.1) - .5) * .7) / .4) * .92)
        c = mezcla(c, C.color(0xc77a3c), suave(ruido(x + 70, z + 20, .75) * 4 - 3) * .55)          # hojas
        c = c * (.62 + .38 * suave(shapely.distance(C.PISTA.exterior, q) / .7))[:, None]
        return luces(x, z, c)

    def alisa(g, y):
        """Normales suaves sacadas de la función de altura."""
        for i, p in enumerate(g.p):
            x, z = p[..., 0].ravel(), p[..., 2].ravel()
            n = np.stack([y(x - .15, z) - y(x + .15, z), np.full(len(x), .3), y(x, z - .15) - y(x, z + .15)], -1)
            g.n[i] = (n / np.linalg.norm(n, axis=1)[:, None]).reshape(-1, 3, 3)

    # ---------- suelo que se juega y fosos ----------
    fosos = [f for f in C.FOSOS if f.centroid.y > C.Z_CASA]
    campo = C.PISTA.intersection(box(-20, C.Z_CASA, 20, 30)).difference(unary_union(fosos))
    m('nocast_suelo_jardin', 'cesped').suelo(campo, color_pista, paso=.4)
    piedra, lisa, muro, luz = m('vis_piedra', 'piedra'), m('vis_lapidas', 'liso'), m('nocast_foso', 'piedra'), m('nocast_luz', 'luz')
    for f in fosos:
        ring = shapely.geometry.polygon.orient(f, 1.0).exterior
        niveles = [(FONDO - .1, 0x4fd98a), (-1.0, 0x4a8f78), (-.5, 0x707a92), (0, 0xa9b2c4)]
        for a, b in zip(ring.coords, ring.coords[1:]):
            n = max(1, round(math.dist(a, b) / .7))
            P = [np.array(a) + (np.array(b) - a) * i / n for i in range(n + 1)]
            for p, q in zip(P, P[1:]):
                for (y0, c0), (y1, c1) in zip(niveles, niveles[1:]):
                    c0_, c1_ = C.color(c0), C.color(c1)
                    muro.tri([[(p[0], y0, p[1]), (q[0], y0, q[1]), (q[0], y1, q[1])], [(p[0], y0, p[1]), (q[0], y1, q[1]), (p[0], y1, p[1])]],
                             np.array([[c0_, c0_, c1_], [c0_, c1_, c1_]]))
        niebla = lambda x, z: mezcla(C.color(0x1f7a50), C.color(0x7af0a8), ruido(x, z + 5, .9) * 1.5 - .3)
        luz.suelo(f.buffer(.02), niebla, y=FONDO, paso=.35)
        muro.poligono(f.buffer(.11, join_style='mitre').difference(f).intersection(C.PISTA), .02, 0xd5dbe4)
    # la tierra que sostiene el árbol de rebote, sus raíces y un ataúd abierto
    tierra = m('nocast_tierra', 'tierra')
    tierra.torno([(1.0, FONDO - .05), (.85, -.8), (.6, -.25), (.5, -.02), (0, .0)], 9, (-3.3, 0, 14.3), 0xa58a74)
    arboles, madera = m('vis_arboles', 'liso'), m('nocast_madera', 'madera')
    for i in range(7):
        a = i * .9
        c, s = math.cos(a), math.sin(a)
        arboles.tubo([(-3.3 + c * .4, -.08, 14.3 + s * .4), (-3.3 + c * .72, -.35, 14.3 + s * .72), (-3.3 + c * .8, -1.45, 14.3 + s * .86)], .1, .04, 4, 0x7a6d86)
    caja = C.malla('madera')
    caja.prisma(Polygon([(-.2, -.8), (.2, -.8), (.36, -.35), (.22, .8), (-.22, .8), (-.36, -.35)]), 0, .3, 0xa07a58)
    pon(madera, caja, (-5.1, -1.35, 13.0), 1.0, rz=.12)
    pon(madera, caja, (-3.0, -1.42, 15.6), 1.75, (.8, .25, .8), rx=.25)
    # restos del puente en la orilla del este, siempre bajo el suelo
    for i, z in enumerate((5.55, 6.35, 7.3, 8.05, 8.85)):
        L, cae = A.uniform(.3, .62), A.uniform(.1, .45)
        viga = C.malla('madera').caja(-L, -.09, -.11, .1, .05, .11, 0xb08a62)
        viga.tri([[(-L, -.09, -.11), (-L, -.09, .11), (-L - .16, 0, .05)], [(-L, .05, .11), (-L, .05, -.11), (-L - .16, 0, .05)]], 0xd8b98c)
        pon(madera, viga, (-2.52, -.16 - .05 * (i % 2), z), A.uniform(-.15, .15), rz=cae)
    for z in (5.75, 8.6):
        pon(madera, C.malla('madera').caja(-.62, -.05, -.14, .62, .02, .14, 0x9c7852), (-2.95, FONDO + .1, z), .8, rz=.35)
        x = [(-2.52, -.14, z), (-2.68, -.4, z + .1), (-2.72, -.85, z + .02), (-2.85, -1.42, z + .16)]
        arboles.tubo(x, .028, .02, 4, 0xd0b98a)

    # ---------- terreno y riscos ----------
    huecos, plano = [], C.malla('piedra')
    for x, z, r in TUMBAS:
        c, s = math.cos(r), math.sin(r)
        huecos.append(Polygon([(x + a * c + b * s, z - a * s + b * c) for a, b in ((-.42, -.95), (.42, -.95), (.42, .95), (-.42, .95))]))
    tierras = orilla.difference(unary_union([nucleo, *huecos]))
    prado = C.malla('cesped').suelo(tierras, 0xffffff, y=alto, paso=1.0)
    alisa(prado, alto)
    p, n, uv = (np.concatenate(v) for v in (prado.p, prado.n, prado.uv))
    x, z = p[..., 0].ravel(), p[..., 2].ravel()
    q = shapely.points(x, z)
    c = hierba(x, z, .74)
    d = shapely.distance(C.PISTA, q)
    c = mezcla(c, C.color(0x8f8368) * .8, suave(ruido(x + 5, z + 31, 2.2) * 3 - 1.7) * .8)
    c = c * (.7 + .3 * suave(d / .8))[:, None]
    c = luces(x, z, c).reshape(-1, 3, 3)
    nn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); nn /= np.linalg.norm(nn, axis=1)[:, None]
    roca = (nn[:, 1] < .8) | (p[..., 1].mean(1) < -.7)
    m('nocast_terreno', 'cesped').tri(p[~roca], c[~roca], n[~roca], uv[~roca])
    alt = suave((p[roca][..., 1] + 2.2) / 2.2)[..., None]
    m('nocast_riscos', 'piedra').tri(p[roca], C.color(0x3a4668) * (1 - alt) + C.color(0x8f98ae) * alt)
    rocas = [E.roca(i) for i in range(4)]
    riscos = M['nocast_riscos'][0]
    for i, s in enumerate(np.arange(0, borde.length, 2.9)):
        p_ = borde.interpolate(s + A.uniform(-1, 1))
        v = np.array([p_.x, p_.y]) - [nucleo.centroid.x, nucleo.centroid.y]
        v = np.array([p_.x, p_.y]) - v / np.linalg.norm(v) * A.uniform(.2, 2.4)
        k = A.uniform(.5, 1.25)
        pon(riscos, rocas[i % 4], (v[0], float(alto(*v)) + .1 * k, v[1]), A.uniform(0, 6), (k, k * A.uniform(.6, 1.2), k), tono=A.uniform(.6, .95))
    # fosas abiertas: paredes de tierra, montón y pala
    hierro, detalle = m('vis_hierro', 'metal'), m('nocast_lod1_detalle', 'liso')
    ph, pw = E.pala()
    monton = E.roca(1, col=0xb08f74)
    for (x, z, r), h in zip(TUMBAS, huecos):
        y = float(alto(x, z))
        r4 = list(shapely.geometry.polygon.orient(h, 1.0).exterior.coords)
        for a, b in zip(r4, r4[1:]):
            ya, yb = float(alto(*a)) + .03, float(alto(*b)) + .03
            tierra.cara([(a[0], y - 1.1, a[1]), (b[0], y - 1.1, b[1]), (b[0], yb, b[1]), (a[0], ya, a[1])], 0x9a7f68)
        tierra.poligono(h, y - 1.05, 0x4a3c3a)
        lado = lambda a, b: (x + a * math.cos(r) + b * math.sin(r), z - a * math.sin(r) + b * math.cos(r))
        for a, b, k in ((.95, .3, .55), (.9, -.5, .42)):
            X, Z = lado(a, b)
            pon(tierra, monton, (X, float(alto(X, Z)) + .02, Z), r, (k, k * .55, k * 1.2), tono=1.1)
        X, Z = lado(.95, .25)
        for g, dst in ((ph, hierro), (pw, detalle)):
            pon(dst, g, (X, float(alto(X, Z)) + .25, Z), r + .6, .75, rx=.3, rz=.15)

    # ---------- panteones ----------
    teja = m('vis_teja', 'teja')

    def panteon(en, ry, *t):
        for g, dst in zip(E.mausoleo(*t), (piedra, teja, hierro, luz)):
            pon(dst, g, en, ry)
    panteon((4.4, 0, 20.08), math.pi, 1.72, 4.2, .72, .27, .3)
    panteon((-16.6, float(alto(-16.6, 16.6)) + .05, 16.6), math.pi / 2, 2.5, 3.0, 2.1, .9, .7)
    # copas con fuego en las esquinas de la fosa del árbol
    copa = C.malla('piedra').torno([(.1, 0), (.06, .06), (.13, .16), (.12, .2), (0, .17)], 7, col=0xc2cad6)
    for x, z in ((-4.4, 16.45), (-2.4, 16.45)):
        pon(lisa, copa, (x, .36, z)); C.fuego(x, .53, z, .13)

    # ---------- lápidas ----------
    L = E.lapidas()
    puestas = []

    def lapida(k, x, z, ry, s=1.0, cae=1.0):
        y = float(alto(x, z))
        t = A.uniform(.8, 1.12)
        pon(lisa, L[k], (x, y, z), ry + A.uniform(-.25, .25), s, rx=A.uniform(-.16, .1) * cae, rz=A.uniform(-.15, .15) * cae, ao=.45, tono=t)
        puestas.append((x, z))

    ocupado = unary_union([nucleo.buffer(.75), *[h.buffer(1.0) for h in huecos], box(-18.6, 14.9, -14.4, 18.3), box(-14.2, 15.8, -12.4, 17.4),
                           *[Point(x, z).buffer(.6) for x, z, *_ in POSTES], *[Point(x, z).buffer(.45) for x, z in BAJOS]])
    ARBOLES = [(-15.6, 13.0, 0, 1.15, .4), (-15.3, 21.6, 1, 1.0, 2.0), (-16.4, 6.6, 2, .75, 4), (-15.8, 1.4, 0, 1.0, 3.4), (-5.4, 29.6, 2, 1.0, .5), (8.6, 29.2, 0, 1.1, 1.2),
               (18.0, 18.6, 1, 1.05, 1.0), (16.4, 7.4, 2, 1.15, 5.4), (15.4, -.6, 1, .8, 3.0), (-15.8, -16, 2, 1.1, 1), (6, -29.3, 1, .9, 2), (16.2, -13, 0, .9, 4), (-8, -29, 2, .9, 3)]
    ocupado = ocupado.union(unary_union([Point(x, z).buffer(.9) for x, z, *_ in ARBOLES]))
    zonas = [(-18.5, 12.6, -11.9, 23.5, math.pi / 2, 1.05, 24), (-10, 23.6, 11, 30.5, 0.0, .72, 30), (12.2, 9.8, 18.8, 23, -math.pi / 2, .78, 22), (12.6, 1.4, 17.5, 9, -math.pi / 2, .85, 8),
             (13.4, -23, 19, 0, 0, 1.0, 10), (-19, -23, -13.4, 0, 0, 1.0, 10)]
    for x0, z0, x1, z1, ry, s, n in zonas:
        for _ in range(n * 7):
            if n <= 0:
                break
            x, z = A.uniform(x0, x1), A.uniform(z0, z1)
            w = Point(x, z)
            if ocupado.intersects(w) or borde.distance(w) < 3.0 or not orilla.contains(w) or any(math.hypot(x - a, z - b) < 1.35 for a, b in puestas):
                continue
            k = A.choice([0, 0, 1, 1, 2, 3, 4, 4, 5, 6, 7])
            if s < .8 and k in (2, 5, 6):
                k = A.choice([0, 1, 3])
            lapida(k, x, z, ry, s * A.uniform(.85, 1.12)); n -= 1
    for _ in range(26):                                      # peñas sueltas, sobre todo a los lados y detrás de la casa
        x, z = A.choice([(A.uniform(13.6, 20), A.uniform(-24, 0)), (A.uniform(-20, -13.6), A.uniform(-24, 0)), (A.uniform(-12, 12), A.uniform(-32, -26))])
        if borde.distance(Point(x, z)) > 1.5 and orilla.contains(Point(x, z)):
            k = A.uniform(.25, .8)
            pon(lisa, rocas[A.randrange(4)], (x, float(alto(x, z)), z), A.uniform(0, 6), (k, k * .8, k))
    y = float(alto(-13.3, 16.6))
    pon(lisa, E.angel(), (-13.3, y, 16.6), math.pi / 2, 1.05, ao=.5)

    # ---------- verja del cementerio ----------
    fe = 0x8490b0
    barrote = C.malla('metal').torno([(.018, 0), (.018, .88), (.04, .9), (0, 1)], 3, col=fe)
    poste = C.malla('metal').torno([(.05, 0), (.05, .96), (.09, .99), (.07, 1.06), (0, 1.12)], 4, col=fe, fase=math.pi / 4)

    def verja(pts, h, rota=.1):
        l = LineString(pts)
        tramos = max(1, round(l.length / 2.0))
        nudos = sorted({*np.linspace(0, l.length, tramos + 1).round(3), *(round(l.project(Point(q)), 3) for q in pts)})
        nudos = [a for i, a in enumerate(nudos) if i == 0 or a - nudos[i - 1] > .35]
        for i, a in enumerate(nudos):
            P = l.interpolate(a)
            pon(hierro, poste, (P.x, float(alto(P.x, P.y)), P.y), 0, (1, h, 1), rx=A.uniform(-.05, .05), rz=A.uniform(-.05, .05))
            if i + 1 == len(nudos):
                break
            Q, caida = l.interpolate(nudos[i + 1]), A.random() < rota
            ya, yb = float(alto(P.x, P.y)), float(alto(Q.x, Q.y))
            for k in (.16, .78):
                hierro.tubo([(P.x, ya + h * k, P.y), (Q.x, yb + h * k * (.35 if caida else 1), Q.y)], .022, .022, 4, fe)
            n = max(2, round((nudos[i + 1] - a) / .25))
            for j in range(1, n):
                t = j / n
                if A.random() < .05 or (caida and t > .45 and A.random() < .5):
                    continue
                pon(hierro, barrote, (P.x + (Q.x - P.x) * t, ya + (yb - ya) * t, P.y + (Q.y - P.y) * t), 0,
                    (1, h * (.95 - .55 * t * caida), 1), rx=A.uniform(-.06, .06), rz=A.uniform(-.06, .06) + caida * .15)
    verja([(9.3, 11.9), (11.42, 13.6), (11.42, 21.4), (9.97, 22.82), (-7.55, 22.82), (-11.42, 19.6)], .8)
    verja([(-11.42, 19.6), (-11.42, 13.6), (-10.2, 12.3)], 1.3, .15)
    verja([(-6.6, 11.8), (9.3, 11.9)], .78, .15)
    verja([(-10.2, 11.82), (-11.42, 11.7), (-11.42, 5.6), (-10.2, 4.4)], .75, .2)
    # la entrada: dos pilares y el arco de hierro, libre hasta 2,5 m
    pilar = C.malla('piedra')
    pilar.caja(-.25, -.2, -.25, .25, .3, .25, 0xb0b8c6, sin='b').caja(-.2, .3, -.2, .2, 2.3, .2, 0x98a2b2, sin='ab').caja(-.27, 2.3, -.27, .27, 2.44, .27, 0xc2cad6)
    for y in (.8, 1.35, 1.9):
        pilar.caja(-.23, y, -.23, .23, y + .16, .23, 0xb0b8c6)
    cm_, cz = E.calabaza()
    calabazas = m('vis_calabazas', 'liso')

    def calabaza(x, y, z, r, ry):
        pon(calabazas, cm_, (x, y, z), ry, r); pon(luz, cz, (x, y, z), ry, r)
    for x in (-9.85, -6.95):
        pon(piedra, pilar, (x, -.02, 11.8), ao=.6)
        calabaza(x, 2.42, 11.8, .24, A.uniform(-.2, .2))
        C.fuego(x, 2.69, 11.8, .17)
    xc, R = -8.4, 1.3
    for r, y0, g in ((1.3, 2.5, .04), (1.05, 2.66, .03)):
        hierro.tubo([(xc + r * math.cos(t), y0 + .85 * r / 1.3 * math.sin(t), 11.8) for t in np.linspace(0, math.pi, 13)], g, g, 5, fe)
    hierro.tubo([(xc - 1.3, 2.55, 11.8), (xc + 1.3, 2.55, 11.8)], .03, .03, 4, fe)
    for t in np.linspace(.35, math.pi - .35, 9):
        hierro.tubo([(xc + 1.05 * math.cos(t), 2.66 + .68 * math.sin(t), 11.8), (xc + 1.52 * math.cos(t), 2.5 + 1.0 * math.sin(t), 11.8)], .02, .006, 3, fe)
    for s in (-1, 1):                                        # volutas
        hierro.tubo([(xc + s * (.5 + .26 * (1 - a / 9) * math.cos(a)), 2.86 + .26 * (1 - a / 9) * math.sin(a), 11.8) for a in np.linspace(0, 7, 12)], .02, .015, 3, fe)
    E.extruye(hierro, [(-8.4 + a, b) for a, b in E.cruz(.36, .55, .04, 3.3)], .06, 0x8a93a8, z=11.8)

    # ---------- faroles ----------
    for x, z, h, r in POSTES:
        a, b, (fx, fy) = E.farol(h)
        y = float(alto(x, z))
        pon(hierro, a, (x, y, z), r); pon(luz, b, (x, y, z), r)
        C.fuego(x + fx * math.cos(r), y + fy, z - fx * math.sin(r), .16)
    a, b, (_, fy) = E.farol(0)
    for x, z in BAJOS:
        y, r = float(alto(x, z)), A.uniform(0, 1.5)
        pon(hierro, a, (x, y, z), r); pon(luz, b, (x, y, z), r)
        C.fuego(x, y + fy, z, .13)
    for x, z in FATUOS:
        C.fuego(x, float(alto(x, z)) + 1.0, z, .24, 1)

    # ---------- árboles, zarzas y jardín ----------
    T = [E.arbol(12, 6.2), E.arbol(5, 5.2), E.arbol(31, 4.4)]
    for x, z, k, s, ry in ARBOLES:
        pon(arboles, T[k], (x, float(alto(x, z)), z), ry, s)
    f = E.fuente()
    pon(lisa, f, (-7.2, float(alto(-7.2, 2.4)), 2.4), .5, .92, ao=.4)
    luz.torno([(1.05, 0), (0, .01)], 10, (-7.2, float(alto(-7.2, 2.4)) + .23, 2.4), 0x3f94a8)
    C.VIDA['fuente'] = [-7.2, round(float(alto(-7.2, 2.4)), 3), 2.4]            # chorros, gotas y ondas: el motor
    setos = m('vis_setos', 'liso')

    def seto(x0, z0, x1, z1, h, g=.3):
        """Seto muerto: bulto irregular con ramas que asoman."""
        a, b = np.array([x0, z0]), np.array([x1, z1])
        n = max(2, round(math.dist(a, b) / .32)); u = (b - a) / math.dist(a, b); v = np.array([-u[1], u[0]])
        filas = []
        for i in range(n + 1):
            p, k = a + (b - a) * i / n, (.72 if i in (0, n) else 1) * A.uniform(.75, 1.15)
            y = float(alto(*p)) - .05
            filas.append([(*(q := p + v * w * g * A.uniform(.8, 1.2)),) + (y + hh * h * k * A.uniform(.88, 1.1),) for w, hh in ((-1, 0), (-1.1, .55), (-.7, .95), (.1, 1.05), (.75, .92), (1.1, .5), (1, 0))])
        P = [[(q[0], q[2], q[1]) for q in f_] for f_ in filas]
        c0, c1 = C.color(0x2f3d38), C.color(0x5f7258)
        t = lambda j: c0 + (c1 - c0) * (0, .5, .9, 1, .9, .5, 0)[j]
        for i in range(n):
            for j in range(6):
                k = A.uniform(.8, 1.2)
                setos.tri([[P[i][j], P[i][j + 1], P[i + 1][j + 1]], [P[i][j], P[i + 1][j + 1], P[i + 1][j]]], np.array([[t(j), t(j + 1), t(j + 1)], [t(j), t(j + 1), t(j)]]) * k)
        setos.cara(P[0][::-1], c0); setos.cara(P[-1], c0)
        for _ in range(n * 42):                              # hojarasca que rompe el bulto
            i, j, t0, t1 = A.randrange(n), A.randrange(6), A.random(), A.random()
            q = [np.array(P[i + a][j + b]) for a, b in ((0, 0), (0, 1), (1, 0), (1, 1))]
            o = (q[0] * (1 - t1) + q[1] * t1) * (1 - t0) + (q[2] * (1 - t1) + q[3] * t1) * t0
            f1, f2 = (np.array([A.uniform(-1, 1), A.uniform(-.3, 1), A.uniform(-1, 1)]) * .17 for _ in range(2))
            setos.tri([[o, o + f1, o + f2]], C.color(A.choice([0x6f8a5c, 0x93a268, 0x55705a, 0xa8834e])) * (.5 + .1 * j if j < 5 else .7))
        for i in range(0, n, 2):
            q = np.array(P[i][3])
            detalle.tubo([q - [0, .1, 0], q + [A.uniform(-.12, .12), A.uniform(.12, .24), A.uniform(-.12, .12)]], .014, .004, 3, 0x8a7566)
    for s in ((-10.0, 4.05, -8.6, 4.05), (-6.0, 4.05, -4.3, 4.05), (-9.6, 1.2, -9.6, 3.0), (-4.9, 1.1, -4.9, 2.9), (11.65, 5.9, 11.65, 8.0), (11.65, 2.9, 11.65, 4.6), (10.7, 9.1, 9.2, 10.6)):
        seto(*s, .55 if s[0] > 0 else .62)
    Z = [E.zarza(i) for i in range(3)]
    for i, (x, z) in enumerate(((-12.4, 14.9), (-12.3, 20.3), (-11.9, 3.0), (-3.2, 2.2), (12.4, 11.2), (12.3, 19.6), (4.0, 23.5), (-6.2, 23.9), (12.4, 1.8), (-13.6, 5.0), (-8.9, 24.0), (9.6, 24.2), (-10.8, 1.4))):
        pon(detalle, Z[i % 3], (x, float(alto(x, z)), z), i, A.uniform(.8, 1.15))
    for x, z, r, ry in ((-12.0, 16.9, .3, 1.4), (-12.2, 18.4, .2, 1.1), (1.95, 1.75, .27, .1), (2.55, 1.9, .18, -.4), (-2.75, 1.85, .28, .2), (-3.25, 1.35, .19, .5), (-5.9, 3.45, .3, .3), (-10.4, 4.0, .22, .7),
                         (10.2, .95, .28, -.4), (12.0, 16.7, .24, -1.3), (-1.2, 23.4, .26, -2.9), (4.5, 11.8, .2, .1)):
        calabaza(x, float(alto(x, z)) - .01, z, r, ry)
    C.VIDA['fosas'] = [[x, round(float(alto(x + 1.6, z)), 3), z, r] for x, z, r in TUMBAS]
    for x, y, z, ry in ((-8.0, 3.36, 11.8, .9), (-7.2 + .55, 1.27, 2.4, .8), (-11.42, 1.42, 15.6, 1.5), (4.4, 1.03, 19.3, 2.5), (3.4, .82, 11.86, .4), (11.42, .86, 19.4, -1.2), (-16.0, 3.05, 16.6, 1.8)):
        if x < -11.5:
            y += float(alto(x, z)) + .05
        C.VIDA.setdefault('cuervos', []).append([round(float(v), 3) for v in (x, y, z, ry)])   # los dibuja y mueve el motor
    # matas secas al pie de los muros y hojas sueltas
    briznas = m('nocast_lod1_hierba', 'liso')
    n = 0
    while n < 420:
        x, z = A.uniform(-19, 19), A.uniform(.8, 31)
        w = Point(x, z)
        dd = nucleo.distance(w)
        if dd < .3 or not tierras.contains(w) or borde.distance(w) < 2.6 or (dd > 1.6 and A.random() < .6):
            continue
        n += 1
        y, a = float(alto(x, z)) - .03, A.uniform(0, 3)
        for k in range(3):
            t, h = a + k * 1.1, A.uniform(.16, .34)
            c, s = math.cos(t), math.sin(t)
            q = [(x - c * .05, y, z - s * .05), (x + c * .05, y, z + s * .05), (x + c * .12 + s * .06, y + h, z + s * .12 - c * .06)]
            col = np.array([[C.color(0x4c6650)] * 2 + [C.color(0xb9bd84)]])
            briznas.tri([q], col); briznas.tri([q[::-1]], col[:, ::-1])
    n = 0
    while n < 170:
        x, z = A.uniform(-18, 18), A.uniform(1, 28)
        w = Point(x, z)
        dentro = campo.contains(w) and campo.exterior.distance(w) > .2
        if not dentro and not (tierras.contains(w) and borde.distance(w) > 3) or (dentro and A.random() < .6):
            continue
        n += 1
        y, t, s = (float(C.altura(x, z)) if dentro else float(alto(x, z)) + .02) + .02, A.uniform(0, 6), A.uniform(.05, .09)
        c, d = math.cos(t) * s, math.sin(t) * s
        briznas.cara([(x - c, y, z - d), (x - d * .6, y + .012, z + c * .6), (x + c, y, z + d), (x + d * .6, y + .012, z - c * .6)], A.choice([0xd98a3e, 0xb5653a, 0xc9a24e]))

    for nombre, (g, tipo) in M.items():
        C.nodo(nombre + '_ext', g, tipo)       # el sufijo evita chocar con los nodos de la casa
    print('exterior:', {k: g.tris for k, (g, _) in M.items()}, 'total', sum(g.tris for g, _ in M.values()), 'fuegos', len(C.FUEGOS))
