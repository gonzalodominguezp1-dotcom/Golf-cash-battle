"""La ciudad: edificios del catastro con sus plantas, calles, árboles, farolas y coches."""
import json
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.strtree import STRtree

import comun as C
from comun import HERE, T

PLANTA = 1.12                                    # 3,1 m reales
CENT = Point(*T.CENTRO)


def edificios():
    B = json.loads((HERE / 'barrio.json').read_text(encoding='utf8')); L = []
    for e in B['edificios']:
        if e['d'] > 185 or (e['d'] > 95 and e['n'] < 3) or (e['d'] > 135 and e['n'] < 5):
            continue
        p = Polygon(e['p'], e['h'] if e['d'] < 90 else []).buffer(0)
        if e['d'] > 95:
            p = p.simplify(.5)
        for q in C.partes(p):
            if q.area > (2 if e['d'] < 95 else 7) and q.distance(CENT) > 27:
                L.append((q, e['n'], e['d']))
    arbol = STRtree([q for q, _, _ in L]); P = C.Pieza(); muros = 0
    from shapely.prepared import prep
    pre = [prep(q) for q, _, _ in L]
    for i, (q, n, d) in enumerate(L):
        q = shapely.geometry.polygon.orient(q, 1.0); r = np.random.default_rng(int(abs(q.centroid.x * 131 + q.centroid.y * 977)) % 99991); H = n * PLANTA + .2
        est = 3 if n >= 8 and r.random() < .6 else int(r.choice([0, 1, 2, 2])); m = P[f'ciudad{est}']; tono = C.color(C.BLANCO2) * r.uniform(.78, 1.05) * np.array([1, r.uniform(.95, 1.02), r.uniform(.9, 1.0)])
        for an in [q.exterior, *q.interiors]:
            c = np.array(an.coords)
            for a, b in zip(c, c[1:]):
                W = float(np.hypot(*(b - a)))
                if W < .12:
                    continue
                # hasta dónde lo tapa el vecino
                k = (a + b) / 2; t = (b - a) / W; f = Point(k[0] + t[1] * .22, k[1] - t[0] * .22); tapa = max((L[j][1] for j in arbol.query(f) if j != i and pre[j].contains(f)), default=0)
                if tapa >= n:
                    continue
                y0 = tapa * PLANTA; nb = max(1, round(W / 1.12)) / 4 if W > .7 else W / 4.48; u0 = r.integers(0, 4) / 4; v = lambda y: y / 4.48
                sombra = C.color(C.BLANCO2) * 0 + (tono * .72 if not tapa else tono * .9)
                # poly antihorario en (x, z) visto con z hacia abajo: por fuera, b queda a la izquierda
                P0, P1 = (b[0], y0, b[1]), (a[0], y0, a[1]); Q0, Q1 = (b[0], H, b[1]), (a[0], H, a[1]); q4 = np.array([P0, P1, Q1, Q0], float); nn = np.cross(q4[1] - q4[0], q4[2] - q4[0]); fuera = np.array([t[1], 0, -t[0]])
                uv = np.array([(u0, v(y0)), (u0 + nb, v(y0)), (u0 + nb, v(H)), (u0, v(H))]); col = np.array([sombra, sombra, tono, tono])
                if nn @ fuera < 0:
                    q4 = np.array([P1, P0, Q0, Q1], float); uv = np.array([(u0, v(y0)), (u0 + nb, v(y0)), (u0 + nb, v(H)), (u0, v(H))])
                m.tri(q4[[0, 1, 2, 0, 2, 3]].reshape(2, 3, 3), col[[0, 1, 2, 0, 2, 3]].reshape(2, 3, 3), uv=uv[[0, 1, 2, 0, 2, 3]].reshape(2, 3, 2)); muros += 1
        rojo = n <= 7 and r.random() < .72; P['teja' if rojo and d < 95 else 'revoco'].poligono(q, H, C.color(0xb9623e if rojo else 0x9a948a, r.uniform(.8, 1.1)))
        if d < 110 and q.area > 12:                              # cajas de escalera y chimeneas en la azotea
            for _ in range(int(min(5, q.area // 14))):
                x0, z0, x1, z1 = q.bounds; x, z = r.uniform(x0, x1), r.uniform(z0, z1); w = r.uniform(.25, .8)
                if q.contains(box(x - w, z - w, x + w, z + w)):
                    P['revoco'].caja(x - w, H, z - w * .7, x + w, H + r.uniform(.4, 1.0), z + w * .7, C.color(0xb8a894, r.uniform(.8, 1.1)), 'b')
    print(f'barrio: {len(L)} edificios, {muros} muros')
    C.nodo('nocast_barrio', P, ao=.0)
    return L


def calles(L):
    manz = unary_union([q.buffer(3.2, join_style=2) for q, _, d in L if d < 150]).buffer(-1.4, join_style=2).simplify(.4); tierra = Point(*T.CENTRO).buffer(190, 40); plaza = CENT.buffer(52.0, 36)
    P = C.Pieza(); y = -.03
    paseo = CENT.buffer(66, 40).difference(plaza.buffer(5.2)).difference(unary_union([q.buffer(.4) for q, _, d in L if d < 90]))      # acera ancha con árboles al otro lado de la calle
    aceras = manz.difference(plaza.buffer(5.2)).union(paseo); P['losa'].poligono(aceras, .02, C.color(0xa9a297)); P['asfalto'].poligono(tierra.difference(plaza).difference(aceras), y, C.color(0x5d5f62))
    # jardines: detrás de los corrales y hacia la M-30
    par = [Polygon([C.polar(r, b) for r, b in q]) for q in ([(57, 150), (57, 215), (78, 212), (84, 180), (76, 152)], [(58, -112), (58, -72), (84, -70), (88, -108)], [(60, 28), (60, 62), (74, 58), (74, 32)])]
    zonas = unary_union(par).difference(manz.buffer(.8)).difference(plaza.buffer(4)); P['albero'].poligono(zonas, .03, C.color(0x5f7238))
    # marcas viales: la calle que rodea la explanada
    m = P['liso']
    for k in range(0, 120):
        if k % 2 == 0:
            a = [C.polar(r, 3 * (k + q)) for r, q in ((54.6, 0), (54.75, 0), (54.75, .8), (54.6, .8))]; m.poligono(Polygon(a), -.012, C.color(0xd8d6cc))
    for b in (0, 60, 118, 236, 300):                             # pasos de cebra
        for j in range(-5, 6):
            a = [C.polar(r, b + (j + q) * .55) for r, q in ((52.6, -.26), (56, -.26), (56, .26), (52.6, .26))]; m.poligono(Polygon(a), -.01, C.color(0xe2e0d6))
    C.nodo('nocast_floor_calles', P, dict(capa=0), ao=.0)
    return zonas, aceras


def arbol():
    """Copa de planos con hojas recortadas y tronco."""
    P = C.Pieza(); r = np.random.default_rng(4); P['liso'].tubo([(0, 0, 0), (.02, .7, .01), (.0, 1.5, .03)], .085, .05, 6, 0x5b4a3a); h = P['hoja']
    for i in range(20):
        v = r.normal(size=3); v /= np.linalg.norm(v); c = np.array([0, 2.25, 0]) + v * np.array([.62, .6, .62]) * r.uniform(.45, 1); u = np.cross(v, [0, 1, .2]); u /= np.linalg.norm(u); w = np.cross(u, v); s = r.uniform(.5, .72)
        q = np.array([c - u * s - w * s, c + u * s - w * s, c + u * s + w * s, c - u * s + w * s]); nn = q - np.array([0, 1.9, 0]); nn /= np.linalg.norm(nn, axis=1)[:, None]; k = .62 + .45 * (c[1] - 1.6) / 1.3
        I = [0, 1, 2, 0, 2, 3]; h.tri(q[I].reshape(2, 3, 3), C.color(C.BLANCO2) * k, n=nn[I].reshape(2, 3, 3), uv=np.array([(0, 0), (1, 0), (1, 1), (0, 1)])[I].reshape(2, 3, 2))
    return P


def farola():
    P = C.Pieza(); m = P['liso']; H = C.HIERRO
    m.torno([(.13, 0), (.13, .12), (.07, .2), (.045, .5), (.035, 2.1), (.05, 2.14), (.03, 2.2), (0, 2.34)], 8, (0, 0, 0), H)
    for s in (-1, 1):
        m.tubo([(0, 1.95, 0), (s * .15, 2.12, 0), (s * .3, 2.08, 0)], .02, .016, 5, H); m.torno([(.02, .0), (.05, -.02), (.062, -.1), (.04, -.17), (0, -.18)][::-1], 8, (s * .3, 2.07, 0), 0xe9e4d0)
    return P


def coche(c):
    P = C.Pieza(); m = P['liso']; v = 0x1b2127
    m.caja(-.31, .09, -.76, .31, .3, .76, c); a = [(-.29, .3, -.42), (.29, .3, -.42), (.29, .3, .62), (-.29, .3, .62)]; b = [(-.23, .52, -.12), (.23, .52, -.12), (.23, .52, .42), (-.23, .52, .42)]
    for i in range(4):
        k = (i + 1) % 4; m.cara([a[k], a[i], b[i], b[k]], v)
    m.cara(b[::-1], c)
    for x in (-.31, .31):
        for z in (-.46, .46):
            t = np.arange(9) * math.tau / 8; s = 1 if x > 0 else -1; q = [(x + s * .012, .11 + .115 * math.sin(e), z + .115 * math.cos(e)) for e in t[:-1]]; m.cara(q[::-1] if s > 0 else q, 0x141414)
    return P


def reparte(L, zonas, aceras):
    r = np.random.default_rng(21); libre = unary_union([q.buffer(1.3) for q, _, d in L if d < 130]); A, F, K = [], [], []
    juego = unary_union([T.suelo.buffer(2.2), Point(0, T.Z_FACHADA).buffer(6)])
    corrales = [Polygon(p['p']) for p in json.loads((HERE / 'barrio.json').read_text(encoding='utf8'))['plaza'] if len(p['p']) >= 4 and Polygon(p['p']).buffer(0).centroid.distance(CENT) > 28]
    libre = unary_union([libre, *[q.buffer(1.2) for q in corrales]])
    for g in C.partes(zonas) if zonas.geom_type != 'Polygon' else [zonas]:
        x0, z0, x1, z1 = g.bounds
        for _ in range(int(g.area / 11)):
            p = Point(r.uniform(x0, x1), r.uniform(z0, z1))
            if g.contains(p) and not libre.contains(p):
                A.append((p.x, p.y, r.uniform(.95, 1.6)))
    for b in np.arange(0, 360, 5.0):                            # alineaciones de la explanada
        for rad in (49.0, 59.5, 63.5):
            x, z = C.polar(rad, b + (2.5 if rad > 50 else 0)); p = Point(x, z)
            if not libre.contains(p) and not juego.contains(p) and r.random() < .8:
                A.append((x, z, r.uniform(.8, 1.15)))
    borde = aceras.buffer(-.6).boundary; s = 6.0
    while s < borde.length:                                      # arbolado de calle
        p = borde.interpolate(s); s += r.uniform(4.5, 8)
        if not libre.buffer(-.5).contains(p) and 56 < p.distance(CENT) < 115:
            A.append((p.x, p.y, r.uniform(.7, 1.05)))
    for b in np.arange(7, 367, 15.0):
        for rad in (29.5, 42.0):
            x, z = C.polar(rad, b)
            if not juego.contains(Point(x, z)) and not libre.contains(Point(x, z)):
                F.append((x, z, -math.radians(b))); C.DATOS['farolas'].append(C.r2(x, 1.95, z))
    borde = aceras.buffer(.75).boundary; s = 2.0
    while s < borde.length:                                      # coches aparcados
        p, q = borde.interpolate(s), borde.interpolate(s + .5); s += r.uniform(1.75, 4.5)
        if 57 < p.distance(CENT) < 105 and r.random() < .75:
            K.append((p.x, p.y, math.atan2(q.x - p.x, q.y - p.y)))
    for b in np.arange(0, 360, 1.0):                            # y circulando
        if r.random() < .13:
            rad = r.choice([53.6, 55.8]); x, z = C.polar(rad, b); K.append((x, z, -math.radians(b) + math.pi / 2))
    C.nodo('nocast_arboles_lejos', arbol(), en=[(x, 0, z, float(r.uniform(0, 6.28)), e) for x, z, e in A], gpu=True, ao=0)
    C.nodo('nocast_farolas', farola(), en=[(x, 0, z, g, 1) for x, z, g in F], gpu=True, ao=0); [C.nodo(f'nocast_coches{i}', coche(c), en=[(x, 0, z, g, 1) for x, z, g in K[i::5]], gpu=True, ao=0) for i, c in enumerate((0xdcdcda, 0x2a2d31, 0x8d9297, 0x7c1f1f, 0x26405f))]
    print(f'{len(A)} árboles, {len(F)} farolas, {len(K)} coches')
    # corrales y patios de la plaza (catastro), tras los toriles
    P = C.Pieza()
    for q in corrales:
        q = shapely.geometry.polygon.orient(q.buffer(0), 1.0); h = 2.4
        for w in C.partes(q):
            c = np.array(w.exterior.coords)
            for a, b in zip(c, c[1:]):
                if math.dist(a, b) < .1:
                    continue
                pl = C.Plano(tuple(b), tuple(a)); k = (a + b) / 2 + pl.n[[0, 2]] * .1
                if w.contains(Point(k)):
                    pl = C.Plano(tuple(a), tuple(b))
                C.rect(P['ladrillo'], pl, 0, 0, pl.L, h, 0, C.LADRILLO); pl.caja(P['ladrillo'], 0, h - .12, 0, pl.L, h, .08, C.LADRILLO2)
            P['teja'].poligono(w, h, C.color(C.TEJA))
    C.nodo('vis_corrales', P, ao=.4)


def construye():
    L = edificios(); z, a = calles(L); reparte(L, z, a)
