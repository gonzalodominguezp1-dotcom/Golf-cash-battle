"""Suelos: losa mojada a la altura exacta de groundHeight, ribete claro en los bordes, líneas (cuestas, círculo, desagüe) y los
cortes verticales bajo el borde del agua. Todas las capas planas son nocast_floor_* (el motor las ordena por altura)."""
import math

import numpy as np
import shapely
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

import comun as C
import trazado as T
from comun import JUNTO, OSCURA

AGUA = unary_union([Polygon(l['poly']) for l in T.hoyo['lava']])
FOSO = unary_union([Polygon(l['poly']) for l in T.hoyo['pits']])
PISO = T.suelo.difference(AGUA).difference(FOSO)


def tono(x, z):
    p = np.stack([x, np.zeros_like(x), z], -1)
    a, b = C.fbm(p, .5, 60), C.fbm(p, 1.7, 63, 2)
    c = C.color(0x9aa6af) * (.72 + .55 * a)[..., None] * (.85 + .3 * b)[..., None]
    m = C.ss(.56, .74, C.fbm(p, .8, 66))[..., None] * .4            # losas mojadas, más oscuras y azules
    c = c * (1 - m) + C.color(0x5f7483) * m
    gal = np.where((x < -7.7) & (z < 9), C.ss(1, -12, z), 0) + np.where(z < -13, .35, 0) + np.where((np.abs(x) < 4.6) & (z > .1) & (z < 8.3), .3, 0)
    e = (C.ss(1.02 - gal * .6, 1.3 - gal * .6, C.fbm(p, 1.2, 70) + .25) * np.clip(gal * 1.4, 0, .75))[..., None]
    return c * (1 - e) + C.color(0xd2e6f0) * e


COPA = .237              # el radio del hoyo (CUP_R, 0,24) menos 3 mm: la piedra vuela sobre el filo, sin aro ni rendija


def construye():
    m = C.Malla('losa')
    fino = unary_union([box(s['x'] - s['w'] / 2, s['z'] - s['d'] / 2, s['x'] + s['w'] / 2, s['z'] + s['d'] / 2) for s in T.hoyo['slopes']] + [Point(q['x'], q['z']).buffer(q['base'] + .05) for q in T.hoyo['mounds']])
    copa = Point(*T.HOYO).buffer(COPA, 16)
    m.suelo(PISO.difference(fino).difference(copa), tono, C.altura, .75); m.suelo(PISO.intersection(fino), tono, C.altura, .3)
    # capa: orden de pintado. Por altura media saldría mal (la losa abarca tres pisos) y taparía la alcantarilla, la salida y la sombra de la bola
    C.nodo('nocast_floor_losa', m, dict(capa=0))
    # ribete: claro junto a los muros; helado y más ancho donde hay caída. Troceado con la misma cuadrícula que la losa: en las
    # cuestas, con otra, se hundiría en ella a trozos
    m = C.Malla('labra'); alto = lambda x, z: C.altura(x, z) + .006
    visto = PISO.intersection(T.suelo.buffer(-JUNTO, join_style=2))
    b2 = visto.intersection(unary_union([AGUA, FOSO]).buffer(.1, join_style=2))
    borde = visto.difference(visto.buffer(-.055, join_style=2)).difference(b2)
    for g, col in ((borde, C.color(0xb9c5cd) * .7), (b2, C.color(0xd8edf7))):
        m.suelo(g.difference(fino), col, alto, .75); m.suelo(g.intersection(fino), col, alto, .3)
    C.nodo('nocast_floor_ribete', m, dict(capa=1), ao=0, limpio=True)          # sin pátina: el musgo de los muros lo teñía de verde
    # desagüe del patio: aro y barrotes
    m = C.Malla('labra'); al2 = lambda x, z: C.altura(x, z) + .009
    d = T.hoyo['mounds'][0]; c = Point(d['x'], d['z'])
    aro = c.buffer(.5, 10).difference(c.buffer(.42, 10)); rej = unary_union([box(d['x'] - .5, d['z'] + q - .025, d['x'] + .5, d['z'] + q + .025) for q in np.arange(-.36, .4, .12)]).intersection(c.buffer(.45, 10))
    m.suelo(c.buffer(.42, 10).difference(rej), C.color(0x10151a), al2, .3); m.suelo(unary_union([aro, rej]), C.color(0x6e4a36), al2, .3)
    C.nodo('nocast_floor_lines', m, dict(capa=2), ao=0)
    # cortes bajo el borde del agua de la mazmorra y de la calzada
    m = C.Malla('sillar')
    for q in C.partes(PISO):
        q = shapely.geometry.polygon.orient(q, 1.0)
        for an in [q.exterior, *q.interiors]:
            e = np.array(an.coords)
            for a, b in zip(e, e[1:]):
                L = np.linalg.norm(b - a)
                medio = Point((a + b) / 2)
                if L < .02 or T.suelo.exterior.distance(medio) < .03 or min([r.distance(medio) for r in T.suelo.interiors] + [9]) < .03 or medio.x < 6 or medio.y > 10:
                    continue
                k = max(1, round(L / .6)); dn = np.array([b[1] - a[1], -(b[0] - a[0])]) / L * -.004
                for i in range(k):
                    p, r = a + (b - a) * i / k, a + (b - a) * (i + 1) / k
                    y0, y1 = C.altura(*(p + dn)), C.altura(*(r + dn))
                    m.cara([(r[0], -1.3, r[1]), (p[0], -1.3, p[1]), (p[0], y0, p[1]), (r[0], y1, r[1])], 0x76828b)
    C.nodo('vis_muelle', m)
    # relleno: tapa el grueso de los muros (se ve cuando uno se aclara, y desde el aire) y las juntas del suelo por debajo
    m = C.Malla('sillar'); base = [Polygon(l['poly']) for l in T.hoyo['levels']]; hondos = unary_union([AGUA, FOSO, fino, copa.buffer(.05)])
    cima, maz = PISO.intersection(base[0]), PISO.intersection(base[1])
    fuera = box(-13, -21, 13, 21.6).difference(T.suelo.buffer(-.1, join_style=2)).difference(box(-6, -5.4, 6.1, .2)).difference(box(-12.6, -13.2, -6.1, 9)).difference(cima.buffer(-.1)).difference(box(6.3, -12.9, 10.7, 8.9)).difference(PISO)
    lejos = T.suelo.buffer(-.1, join_style=2); maz_o = box(4.7, -12.9, 13, 8.9)
    m.poligono(fuera.difference(maz_o), .87, 0x3c454d)
    # junto a la mazmorra, a su altura (más alto taparía la bola), con su escalón hacia el patio; y a los lados de la grieta
    m.poligono(unary_union([maz_o, box(3.7, -5.4, 4.7, .2)]).difference(box(6.3, -12.9, 10.7, 8.9)).difference(box(10.6, 3.0, 13, 5.8)).difference(lejos), -.06, 0x3c454d)
    for x0, x1 in ((4.7, 6.4), (10.5, 13)):
        m.cara([(x0, -.06, 8.9), (x0, .88, 8.9), (x1, .88, 8.9), (x1, -.06, 8.9)], 0x3c454d); m.cara([(x1, -.06, -12.9), (x1, .88, -12.9), (x0, .88, -12.9), (x0, -.06, -12.9)], 0x3c454d)
    for x, z0, z1, d in ((4.42, -12.9, -5.2, 1), (6.42, -12.9, 8.9, -1), (10.58, -12.9, 8.9, 1)):                      # costado de las cuestas
        for p, q in zip(np.linspace(z0, z1, 25), np.linspace(z0, z1, 25)[1:]):
            h0, h1 = (float(C.altura(x - d * .02, z)) - .012 for z in (p, q)); e = [(x, -.06, q), (x, -.06, p), (x, h0, p), (x, h1, q)]
            if min(h0, h1) > -.05:
                m.cara(e if d > 0 else e[::-1], 0x4a555e)
    m.poligono(unary_union([box(-12.9, -13.6, -5.8, 9.4), box(-6.1, -5.4, -3.9, .2)]).difference(lejos), .8, 0x2c343b)      # bajo las celdas: sin él se ve el mar
    for g, y in ((PISO.difference(base[0]).difference(base[1]), .87), (cima, 2.17), (maz, -.03)):
        m.poligono(g.difference(hondos), y, 0x5b666f)
    C.nodo('nocast_relleno', m, ao=0, limpio=True)
