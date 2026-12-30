"""Barrera, burladero, bordillos y suelos: todo lo que toca la bola. Sale de trazado.py."""
import math

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

import comun as C
from plaza import fila
from comun import ALBERO, BLANCO, GRANITO, HIERRO, LADRILLO, PIEDRA, ROJO, T

COPA = .245                                      # hueco de la copa en el suelo
dist = lambda p: math.dist(p, T.CENTRO)


def barrera(a, b, doble=False, alto=.6):
    """Tabla roja con estribo blanco: 0,30 m de grueso total, centrada en el muro de la física."""
    P = C.Pieza(); L = math.dist(a, b); m = P['madera']
    for A, B, estribo in ((a, b, True), (b, a, doble)):
        pl = C.Plano(A, B); C.rect(m, pl, 0, .02, L, alto, .1, ROJO)
        for v0, v1 in ((.2, .24), (.42, .46)):
            pl.caja(m, 0, v0, .1, L, v1, .115, C.color(ROJO, .8), 'id')
        for u in np.arange(.35, L - .1, .9):
            pl.caja(m, u - .035, 0, .1, u + .035, alto, .13, C.color(ROJO, .85), 'b')
        if estribo:                                               # el estribo, por donde salta el torero
            C.pintura(P, pl, 0, .13, .1, L, .175, .15, col=C.color(BLANCO, 1.2)); pl.caja(m, 0, 0, .1, L, .13, .125, C.color(ROJO, .6), 'b')
        else:
            pl.caja(m, 0, 0, .1, L, .1, .15, C.color(ROJO, .6), 'b')
    pl = C.Plano(a, b); pl.caja(m, 0, alto, -.12, L, alto + .035, .12, C.color(ROJO, 1.15)); pl2 = C.Plano(b, a); pl2.caja(m, 0, alto, -.12, L, alto + .035, .12, C.color(ROJO, 1.15), 'a')
    return P


DENTRO = T.fuera.union(T.suelo)


def tendido(a, b):
    """Muro del callejón: zócalo rojo y remate de granito, por cada cara que da a la pista (el de la salida tiene pista a los dos lados)."""
    P = C.Pieza(); m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    caras = [pl for pl in (C.Plano(a, b), C.Plano(b, a)) if DENTRO.contains(Point(m[0] + pl.n[0] * .3, m[1] + pl.n[2] * .3))]
    for k, pl in enumerate(caras):
        L = pl.L
        C.rect(P['madera'], pl, 0, 0, L, .56, .15, C.color(ROJO, .92)); C.pintura(P, pl, 0, .5, .15, L, .53, .16, col=C.color(BLANCO, 1.2), sin='id')
        pl.caja(P['granito'], 0, .56, 0 if len(caras) > 1 else -.15, L, .74, .17, GRANITO)
        for u in np.arange(.5, L, 1.0):
            C.pintura(P, pl, u - .1, .3, .15, u + .1, .44, .16, col=0xe8e2d2)
    return P


def tapa(P, clase, p, q):
    """Cierra el extremo suelto p del muro p -> q: sin ella se ve hueco."""
    ancho, alto = dict(barrera=(.115, .6), burladero=(.115, .66), tendido=(.15, .56)).get(clase, (0, 0))
    if ancho:
        d = np.subtract(q, p) / math.dist(p, q); n = np.array([-d[1], d[0]]) * ancho; e = np.array(p) + d * .001
        C.rect(P['madera'], C.Plano(e - n, e + n), 0, 0, 2 * ancho, alto, 0, C.color(ROJO, .85))


def bordillo(a, b, alto=.38):
    """Murete de granito con albardilla."""
    P = C.Pieza(); L = math.dist(a, b); g = P['granito']
    for A, B in ((a, b), (b, a)):
        pl = C.Plano(A, B); C.rect(g, pl, 0, 0, L, alto - .07, .125, PIEDRA); pl.caja(g, 0, alto - .07, 0, L, alto, .15, C.color(PIEDRA, 1.12)); pl.caja(g, L - .01, 0, -.125, L, alto - .07, .125, PIEDRA, 'aib')
    return P


def poste(P, x, z, alto=.78):
    P['liso'].torno([(.11, 0), (.11, .05), (.09, .07), (.09, alto - .1), (.12, alto - .08), (.12, alto - .02), (.05, alto + .04), (0, alto + .05)], 10, (x, 0, z), 0xece7da)


MEDIA_FACHADA = 5.9                              # la fachada de la Puerta Grande tapa la física hasta aquí; más allá, bordillo


def muros():
    postes = C.Pieza(); lista = []                               # (clase, a, b): primero todos, para saber qué muro sigue a cuál
    cont = T.contorno; seg = [(a, b, True) for a, b in zip(cont, [*cont[1:], cont[0]])] + [(a, b, False) for a, b in T.muros]
    for a, b, borde in seg:
        m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); d = dist(m)
        if abs(m[1] - T.Z_FACHADA) < .05 and borde:
            # la plaza es redonda y se aleja: de la fachada a la esquina de la explanada, el bordillo sigue
            for s in (-1, 1):
                x0, x1 = sorted((a[0], b[0])); x0, x1 = (x0, min(x1, -MEDIA_FACHADA)) if s < 0 else (max(x0, MEDIA_FACHADA), x1)
                if x1 - x0 > .1:
                    lista.append(('bordillo', (x0, a[1]), (x1, a[1])))
            continue
        if abs(abs(a[0]) - 1.5) < .02 and abs(abs(b[0]) - 1.5) < .02 and a[0] == b[0] and m[1] < -8:
            # los costados del túnel los pone plaza.py; aquí, el tramo entre el callejón y la boca
            z, zb = max(a[1], b[1]), T.CENTRO[1] - math.sqrt(fila(11)[0] ** 2 - 1.65 ** 2)
            lista.append(('tendido', (a[0], z), (a[0], zb)))
        elif m[1] < T.Z_FACHADA - .05:                          # explanada, también los dos lados de la rampa
            lista.append(('bordillo', a, b))
        elif borde and d > 12.4 or (borde and m[1] > 18):      # muro del tendido y chiquero de salida
            lista.append(('tendido', a, b))
        elif d < 9.8:
            lista.append(('burladero', a, b))
        else:
            dentro = (T.CENTRO[0] - a[0]) * -(b[1] - a[1]) + (T.CENTRO[1] - a[1]) * (b[0] - a[0]) > 0      # el estribo, hacia el ruedo
            lista.append(('barrera', a, b) if dentro else ('barrera', b, a))
    # la barrera del este sigue hasta el callejón que no se juega: su muro del tendido
    este = list(T.fuera.exterior.coords)
    lista += [('tendido', a, b) for a, b in zip(este, este[1:]) if min(a[0], b[0]) > 1.4]
    hace = dict(tendido=(tendido, .74), bordillo=(bordillo, .38), barrera=(barrera, .64), burladero=(lambda a, b: barrera(a, b, True, .66), .7))
    igual = lambda p, q: math.dist(p, q) < .02

    def vecino(k, p):
        """El otro extremo del único muro de la misma clase que toca p, si la esquina no es de vuelta entera."""
        clase, a, b = lista[k]; v = [y if igual(x, p) else x for j, (c, x, y) in enumerate(lista) if j != k and c == clase and (igual(x, p) or igual(y, p))]
        if len(v) != 1:
            return None
        o = b if igual(a, p) else a; e, f = np.subtract(p, o), np.subtract(v[0], p)
        return np.array(v[0], float) if e @ f > -.35 * np.hypot(*e) * np.hypot(*f) else None
    for k, (clase, a, b) in enumerate(lista):
        f, h = hace[clase]; va, vb = vecino(k, a), vecino(k, b); P = C.inglete(f(a, b), a, b, va, vb)
        for v, p, q in ((va, a, b), (vb, b, a)):
            if v is None:
                tapa(P, clase, p, q)
        C.nodo(f'vis_wall_{k:02d}', P, dict(seg=C.r2(*a, *b), h=h, g=.3))
    for x, z in ((-1.45, 16.9), (1.45, 16.9), (-1.45, -4.9), (1.45, -4.9)):
        poste(postes, x, z)
    C.nodo('vis_postes', postes)
    for b in (158, 203, 232, 96, 128, 318):                      # capotes de adorno en la barrera, a caballo del borde
        k = math.radians((b + 7.5) % 15 - 7.5); x, z = C.polar(T.R_BARRERA * math.cos(math.radians(7.5)) / math.cos(k), b); C.DATOS['capotes'].append([*C.r2(x, .635, z), round(math.atan2(C.CX - x, C.CZ - z) , 3)])


def discos(m, g, y, col, paso=1.6):
    """Suelo llano a la altura y, troceado; col puede ser función(x, z)."""
    m.suelo(g, col, y, paso)


def suelos():
    P = C.Pieza(); arena = T.ruedo.buffer(.12); copa = Point(*T.HOYO).buffer(COPA, 20)
    tono = lambda x, z: C.color(ALBERO) * (.94 + .1 * np.clip((np.hypot(x - C.CX, z - C.CZ) - 4) / 8, 0, 1))[:, None]
    m = P['albero']; m.suelo(arena, tono, 0.0, 1.5)
    # callejón entero (el del este también se ve), chiquero y paso a la puerta: cemento claro
    anillo_ = T.fuera.buffer(.2).difference(arena); paso = unary_union([box(-1.62, 16.5, 1.62, 20.6), box(-1.6, -10.6, 1.6, -4.5)]).difference(arena)
    P['revoco'].suelo(unary_union([anillo_, paso]).difference(box(-1.35, -10.6, 1.35, -6.8)), C.color(0xcdb893), 0.0, 1.5)
    P['losa'].suelo(box(-1.6, T.Z_FACHADA - .02, 1.6, -6.8).difference(box(-9, -10.2, 9, 0).difference(box(-1.35, -10.6, 1.35, -6.8))), C.color(0xb9a894), 0.0, 1.2)
    # solera bajo el edificio: se ve cuando la Puerta Grande o un sector se aclaran
    P['revoco'].suelo(Point(*T.CENTRO).buffer(T.R_EDIFICIO, 40).union(box(-6, T.Z_FACHADA, 6, -10)).difference(unary_union([T.fuera.buffer(.2), paso, box(-1.6, T.Z_FACHADA, 1.6, -6.8)])), C.color(0x8f7d66), -.01, 2.5)
    C.nodo('nocast_floor_ruedo', P, dict(capa=0), ao=.8)
    # rayas de picar, a 7 y 10 m reales de la barrera, algo gastadas
    R = C.Malla('albero')
    for r in (T.R_BARRERA - 2.52, T.R_BARRERA - 3.6):
        g = Point(*T.CENTRO).buffer(r + .035, 48).difference(Point(*T.CENTRO).buffer(r - .035, 48)); R.suelo(g, lambda x, z: C.color(0xfdfaf0) * (.72 + .28 * C.ss(.3, .5, C.fbm(np.stack([x, z, z * 0], -1), .9, 40)))[:, None], .006, 1.2)
    C.nodo('nocast_floor_rayas', R, dict(capa=1), ao=0)
    # ---------- explanada: anillos de ladrillo y cuñas grises y terrosas alternas ----------
    E = C.Pieza(); m = E['losa']; RE = [T.R_EDIFICIO - .1, 24.2, 24.5, 27.6, 27.9, 31.4, 31.7, 35.6, 35.9, 40.4, 40.7, 46, 46.4, 52]
    tapa = unary_union([box(-1.6, T.Z_FACHADA - .02, 1.6, 0), copa]); N = 72
    for i, (r0, r1) in enumerate(zip(RE, RE[1:])):
        for k in range(N):
            a0, a1 = (math.tau * (k + q * .5) / N for q in (0, 2)); raya = i % 2 == 1
            q = Polygon([C.polar(r, math.degrees(a)) for r, a in ((r0, a0), (r1, a0), (r1, a1), (r0, a1))])
            c = 0xb8654a if raya else (0xc3c2ba if (k // 2 + i // 2) % 2 else 0xcf9f86)
            j = (hash((i, k // 2)) % 97) / 97; col = C.color(c, .92 + .14 * j)
            if q.intersects(tapa):
                for w in C.partes(q.difference(tapa)):
                    for t in C.triangula(w):
                        m.tri([[(t[2 - e, 0], 0, t[2 - e, 1]) for e in range(3)]], col)
            else:
                p = [(x, 0, z) for x, z in list(q.exterior.coords)[:4]]; m.cara(p[::-1] if np.cross(np.subtract(p[1], p[0]), np.subtract(p[2], p[0]))[1] < 0 else p, col)
    C.nodo('nocast_floor_explanada', E, dict(capa=0), ao=.9)


def construye():
    muros(); suelos()
