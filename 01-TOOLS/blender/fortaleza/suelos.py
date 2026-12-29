"""Suelos: losa mojada a la altura exacta de groundHeight, ribete claro en los bordes, líneas (cuestas, círculo, desagüe) y los
cortes verticales bajo el borde del agua. Todas las capas planas son nocast_floor_* (el motor las ordena por altura)."""
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box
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


def construye():
    m = C.Malla('losa')
    fino = unary_union([box(s['x'] - s['w'] / 2, s['z'] - s['d'] / 2, s['x'] + s['w'] / 2, s['z'] + s['d'] / 2) for s in T.hoyo['slopes']] + [Point(q['x'], q['z']).buffer(q['base'] + .05) for q in T.hoyo['mounds']])
    copa = Point(*T.HOYO).buffer(.2, 12)
    m.suelo(PISO.difference(fino), tono, C.altura, .75); m.suelo(PISO.intersection(fino).difference(copa), tono, C.altura, .3)
    C.nodo('nocast_floor_losa', m)
    # ribete: claro junto a los muros; helado y más ancho donde hay caída
    m = C.Malla('labra'); alto = lambda x, z: C.altura(x, z) + .004
    visto = PISO.intersection(T.suelo.buffer(-JUNTO, join_style=2))
    borde = visto.difference(visto.buffer(-.055, join_style=2))
    caida = unary_union([AGUA, FOSO])
    b2 = visto.intersection(caida.buffer(.1, join_style=2))
    m.suelo(borde.difference(b2), C.color(0xb9c5cd) * .8, alto, .5); m.suelo(b2, C.color(0xd8edf7), alto, .5)
    C.nodo('nocast_floor_ribete', m, ao=0)
    # líneas: peldaños pintados en las cuestas, gradas del círculo, desagüe del patio
    m = C.Malla('labra'); al2 = lambda x, z: C.altura(x, z) + .007; dibujo = []
    for s in T.hoyo['slopes']:
        for z in np.arange(s['z'] - s['d'] / 2 + .3, s['z'] + s['d'] / 2 - .1, .42):
            dibujo.append(box(s['x'] - s['w'] / 2 + .2, z - .02, s['x'] + s['w'] / 2 - .2, z + .02))
    hx, hz = T.HOYO
    for r in (2.5, 2.1, 1.7, 1.3):
        dibujo.append(Point(hx, hz).buffer(r + .025, 14).difference(Point(hx, hz).buffer(r - .025, 14)))
    m.suelo(unary_union(dibujo).intersection(visto), C.color(0x3a454e), al2, .5)
    d = T.hoyo['mounds'][0]; c = Point(d['x'], d['z'])          # rejilla: aro y barrotes
    aro = c.buffer(.5, 10).difference(c.buffer(.42, 10)); rej = unary_union([box(d['x'] - .5, d['z'] + q - .025, d['x'] + .5, d['z'] + q + .025) for q in np.arange(-.36, .4, .12)]).intersection(c.buffer(.45, 10))
    m.suelo(c.buffer(.42, 10).difference(rej), C.color(0x10151a), al2, .5); m.suelo(unary_union([aro, rej]), C.color(0x6e4a36), al2, .5)
    C.nodo('nocast_floor_lines', m, ao=0)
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
    # relleno del grueso de los muros: se ve cuando un muro se aclara, y desde el aire
    m = C.Malla('sillar'); g = box(-13, -21, 13, 21.6).difference(T.suelo).difference(box(-6, -5.4, 6.1, .2)).difference(box(-12.6, -13.2, -6.1, 9))
    m.poligono(g, .86, 0x3c454d)
    C.nodo('nocast_relleno', m, ao=0)
