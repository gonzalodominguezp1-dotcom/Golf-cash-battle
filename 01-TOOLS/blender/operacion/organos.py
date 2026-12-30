"""Los órganos del paciente: relieves sobre su silueta anatómica, recortados por los canales que se juegan. Cada órgano es un campo de
alturas con lóbulos, cisuras y vasos en relieve; los tubulares (asas, arterias) son tubos. Los nodos que el juego mueve (assets/vidaOperacion.js)
van sueltos: nocast_pulmones respira, nocast_corazon y vis_arterias laten, vis_asas hace la peristalsis."""
import math

import numpy as np
from shapely import contains_xy, distance, points
import shapely
from shapely.geometry import LineString, MultiLineString, Polygon, box
from shapely.ops import unary_union

import trazado as T
from mallas import Malla, color, gira, mezcla, nodo, ruido, ss

cupula = lambda k: np.sqrt(np.clip(1 - (1 - np.clip(k, 0, 1)) ** 2, 0, 1))


def celdas(x, z, f=1.0, s=0):
    """Ruido de celdas: (distancia al centro más cercano, distancia a la frontera), en celdas de lado 1/f."""
    x, z = np.asarray(x, float) * f, np.asarray(z, float) * f; i, j = np.floor(x), np.floor(z); a = np.full(x.shape, 9.0); b = a.copy()
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            u, v = i + di, j + dj; h = np.sin(u * 127.1 + v * 311.7 + s * 17.3) * 43758.5453; g = np.sin(u * 269.5 + v * 183.3 + s * 9.1) * 43758.5453
            d = np.hypot(u + .15 + .7 * (h - np.floor(h)) - x, v + .15 + .7 * (g - np.floor(g)) - z); b = np.where(d < a, a, np.minimum(b, d)); a = np.minimum(a, d)
    return a, b - a


def arbol(p, ang, largo, n=4, semilla=0, abre=.55, encoge=.76):
    """Vaso que se ramifica: [(línea, nivel)] desde p, con ángulo en el plano (0 = x +, pi/2 = z +)."""
    rnd = np.random.default_rng(semilla); o = []

    def crece(p, a, l, k):
        q = [p]
        for _ in range(4):
            a += rnd.normal(0, .13); q.append((q[-1][0] + math.cos(a) * l / 4, q[-1][1] + math.sin(a) * l / 4))
        o.append((LineString(q), k))
        if k + 1 < n:
            for s in (-1, 1):
                crece(q[-1], a + s * abre * rnd.uniform(.7, 1.25), l * encoge * rnd.uniform(.8, 1.1), k + 1)
            if k < 2:
                crece(q[2], a + rnd.choice([-1, 1]) * abre * 1.5, l * encoge * .7, k + 2)
    crece(p, ang, largo, 0); return o


def vasos(ramas, x, z, r=.07):
    """Relieve de 0 a 1 de un árbol de vasos: gordo en el tronco y fino en las puntas."""
    v = np.zeros(len(x)); P = points(x, z)
    for k in sorted({k for _, k in ramas}):
        d = distance(MultiLineString([l for l, n in ramas if n == k]), P); w = r * .74 ** k; v = np.maximum(v, np.exp(-(d / w) ** 2) * .86 ** k)
    return v


def libre():
    import campo as K
    return K.CAVIDAD.buffer(-.3).difference(T.suelo.buffer(.24)).difference(box(-20, 15.2, 20, 30))


def masa(m, silueta, alto, piel, borde=.8, base=.74, cisuras=(), hondo=.62, ancho=.4, relieve=None, paso=.11, zona=None):
    """Órgano macizo: cúpula desde el borde de la silueta, partida en lóbulos por las cisuras. relieve(x, z) suma altura; piel(x, z, q) da
    el color, con q = dict(d=distancia al borde, c=0 en la cisura y 1 fuera, r=relieve)."""
    g = silueta.intersection(zona if zona is not None else libre()).buffer(-.02).buffer(.02)
    for g in getattr(g, 'geoms', [g]):
        if g.area < .12:
            continue
        lin = MultiLineString([LineString(T.suave(c, 2)) for c in cisuras]) if cisuras else None
        w = min(borde, max(.25, _ancho(g)))

        def q(x, z):
            P = points(x, z); d = distance(g.exterior, P); c = 1 - np.exp(-(distance(lin, P) / (ancho * .62)) ** 2) if lin else np.ones(len(x))
            return dict(d=d, c=c, r=relieve(x, z) if relieve else np.zeros(len(x)))

        def y(x, z):
            k = q(x, z); e = cupula(k['d'] / w); return base + alto * min(1, w / borde + .25) * e * (1 - hondo * (1 - k['c'])) + k['r'] * ss(0, .25, k['d'])
        m.campo(g, paso, y, lambda x, z: piel(x, z, q(x, z)))


def _ancho(g):
    """Radio del mayor círculo que cabe, a ojo."""
    r = 0
    while not g.buffer(-(r + .1)).is_empty and r < 3:
        r += .1
    return r


def curva(L, n=24):
    L = np.array(L, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]; u = np.linspace(0, s[-1], n); o = np.stack([np.interp(u, s, L[:, k]) for k in range(3)], 1)
    for _ in range(max(3, min(n // 7, 26))):
        o[1:-1] = (o[:-2] + 2 * o[1:-1] + o[2:]) / 4
    return o


def vaso(m, L, r, h, n=24, lados=12, fin=1.0):
    """Arteria o vena: tubo con el grosor algo desigual y vetas."""
    p = curva(L, n); a = ruido(p[:, 0], p[:, 2], 1.7, 5, p[:, 1]); m.tubo(p, np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(np.atleast_1d(r))), np.atleast_1d(r)) * (.94 + .12 * a), color(h) * (.8 + .35 * a)[:, None], lados, fin=fin)


ROJO, AZUL = 0xc3202a, 0x4457a8
# piezas que nacen una de otra (o se tocan de verdad): las demás no pueden atravesarse
UNIDAS = [['aorta', 'ramas_aorta'], ['ramas_aorta', 'cuello'], ['vasos_rinon_d', 'rinon_d'], ['vasos_rinon_i', 'rinon_i'], ['vasos_rinon_i', 'aorta_abdomen'], ['vasos_rinon_i', 'cava_abdomen'],
          ['cabeza', 'cuello'], ['mangas', 'brazos'], ['apendice', 'muros'], ['vesicula', 'coledoco']]
# huellas: cada órgano le deja su sitio al de al lado
PIES = [(.95, -21.95, .31), (.05, -21.95, .31), (5.1, -21.6, .33), (-4.1, -21.6, .33)]          # por donde salen y entran los grandes vasos
VASOS = unary_union([shapely.Point(x, z).buffer(q + .13) for x, z, q in PIES])
MUSCULO = T.CORAZON.buffer(.72)
EJE_VES = [(-8.55, .98, -2.15), (-8.15, 1.08, -2.6), (-7.6, 1.16, -3.2), (-7.2, 1.12, -3.8)]
VESICULA = LineString([(x, z) for x, _, z in EJE_VES]).buffer(.6).union(LineString([(-7.2, -3.8), (-6.95, -4.6)]).buffer(.26))
# siluetas (se recortan solas contra los canales)
PULMON_D = Polygon(T.suave([(-3.4, -22.5), (-8.2, -22.4), (-10.9, -18.6), (-10.9, -10.9), (-9.6, -10.6), (-7.4, -10.9), (-5, -10.5), (-.6, -9.6), (-.6, -17.4), (-3.4, -19)], 2)).buffer(0)
PULMON_I = Polygon([(4.2, -22.6), (9, -22.4), (10.9, -18.6), (10.9, -10.4), (10.2, -9.7), (8.4, -10.6), (2, -11.6), (2, -17.4), (4.4, -18.6)])
HIGADO = Polygon(T.suave([(-10.9, -10.0), (-8.6, -10.5), (-6.3, -10.0), (-4.4, -9.6), (-5.6, -7), (-6.2, -4.6), (-7.6, -3.3), (-9.4, -2.7), (-10.9, -3.6), (-10.9, -10.0)], 2)).buffer(0)
BAZO = Polygon(T.suave([(8.6, -8.9), (10.1, -9.2), (10.9, -7.8), (10.9, -5.4), (9.9, -5.0), (8.9, -6.6), (8.1, -7.6), (8.6, -8.9)], 2)).buffer(0)
PANCREAS = LineString([(2.6, -8.1), (4.4, -7.95), (6.4, -8.05), (8.1, -8.0)]).buffer(.62).difference(BAZO.buffer(.09))
PULMON_D, PULMON_I = (g.difference(unary_union([MUSCULO.buffer(.1), VASOS])).buffer(-.06).buffer(.06) for g in (PULMON_D, PULMON_I)); HIGADO = HIGADO.difference(unary_union([VESICULA.buffer(.04), PULMON_D.buffer(.1)])).buffer(-.1).buffer(.1)


def pulmones():
    m = Malla(); vd = [*arbol((-1.2, -14.6), 2.75, 1.7, 5, 3), *arbol((-1.2, -13.2), 2.3, 1.5, 4, 5), *arbol((-6.4, -19.4), 3.3, 1.5, 4, 6), *arbol((-10, -13), -1.6, 1.6, 4, 7)]
    vi = [*arbol((2.3, -14.6), .15, 1.6, 5, 4), *arbol((2.4, -13.4), .5, 1.4, 4, 9), *arbol((6, -20.8), -.1, 1.4, 4, 8), *arbol((10.4, -13), 1.5, 1.6, 4, 2)]
    for sil, ramas, cis, s in ((PULMON_D, vd, [[(-5.6, -13.0), (-3.4, -13.2), (-.6, -15.2)], [(-5.4, -15.6), (-3.8, -15.4), (-2.5, -17.6)], [(-11, -15.6), (-9.4, -15.2)], [(-7.4, -22), (-6.4, -18.6)]], 1),
                               (PULMON_I, vi, [[(1.9, -12.9), (4.2, -14.0), (5.6, -15.2), (7.2, -17.2)], [(9.8, -15.8), (11, -15.0)], [(7.6, -22), (8.2, -19)]], 2)):
        rel = lambda x, z, r=ramas, s=s: .055 * vasos(r, x, z, .075) + .07 * (ruido(x, z, .9, s) - .5) + .018 * (1 - ss(0, .12, celdas(x, z, 2.6, s)[1])) * -1

        def piel(x, z, q, r=ramas, s=s):
            v = vasos(r, x, z, .06); c = mezcla(0xe07f8c, 0xf6b3b6, ruido(x, z, 1.3, s)); b = ss(0, .14, celdas(x, z, 2.6, s)[1])[:, None]       # lobulillos: mosaico fino
            c = c * (.86 + .14 * b); c = c * (1 - .55 * (1 - q['c']))[:, None] + color(0x8c2f42) * (.3 * (1 - q['c']))[:, None]; return c * (1 - .62 * v)[:, None] + color(0x9c2c4a) * (.62 * v)[:, None]
        masa(m, sil, .98, piel, borde=1.05, cisuras=cis, relieve=rel, paso=.12)
    m.marca('pulmones'); nodo('nocast_pulmones', m, 'carne', .85)


def abdomen():
    m = Malla(); ve = arbol((-10, -8.6), .7, 1.7, 4, 12)
    def higado(x, z, q):
        c = mezcla(0x74251d, 0xa3442f, ruido(x, z, 1.1, 4)); c = c * (.93 + .1 * ruido(x, z, 9, 2))[:, None]; f = (1 - q['c'])[:, None]; return c * (1 - .5 * f)
    masa(m, HIGADO, 1.0, higado, borde=1.25, cisuras=[[(-9.2, -10.7), (-8.9, -8), (-8.0, -5.8), (-7.7, -3.2)]], hondo=.34, ancho=.5, relieve=lambda x, z: .1 * (ruido(x, z, .7, 3) - .5) + .025 * vasos(ve, x, z, .08))
    m.marca('higado'); masa(m, BAZO, .85, lambda x, z, q: mezcla(0x5c2140, 0x8a3555, ruido(x, z, 1.6, 7)) * (.92 + .14 * ruido(x, z, 10, 1))[:, None] * (1 - .4 * (1 - q['c']))[:, None], borde=.8, cisuras=[[(8.3, -7.9), (9.2, -7.9)], [(8.9, -6.4), (9.7, -6.6)]], hondo=.4, ancho=.22)
    m.marca('bazo')
    # páncreas: racimo de lobulillos
    def bulto(x, z):
        a, b = celdas(x, z, 3.2, 5); return .15 * (1 - np.clip(a / .75, 0, 1) ** 2) - .06 * (1 - ss(0, .2, b))
    masa(m, PANCREAS, .42, lambda x, z, q: mezcla(0xc98a56, 0xf0c68d, ss(-.05, .15, q['r'])), borde=.5, relieve=bulto, paso=.085)
    m.marca('pancreas')
    # vesícula: pera verde en su hueco del hígado, y el colédoco, que se hunde en la grasa camino del estómago
    u = np.linspace(0, 1, 18); L = curva(EJE_VES, 18); g = ruido(L[:, 0], L[:, 2], 3, 1)
    m.tubo(L, .15 + .36 * np.sin(np.clip(1 - u, 0, 1) ** .9 * 2.2) ** 1.4, mezcla(0x3f6a35, 0x6f9440, g), 20); m.marca('vesicula'); vaso(m, [(-7.22, 1.12, -3.78), (-7.05, 1.05, -4.2), (-6.95, .6, -4.6)], [.15, .12], 0x57803a, 12, 10); m.marca('coledoco')
    # riñones: habichuela con hilio, glándula suprarrenal encima, vasos y uréter que salen del hilio y bajan por su lado
    for (cx, cz), s, g, k in (((-8.85, .75), 1, .1, 'd'), ((6.2, .15), -1, -.08, 'i')):
        def forma(D):
            hil = np.exp(-(((D[..., 0] - 1) / .42) ** 2 + (D[..., 2] / .3) ** 2)); return (1 - .46 * hil) * (1 + .05 * D[..., 0] * -1 + .05 * np.cos(D[..., 2] * 2.4)) * (1 + .012 * np.sin(D[..., 0] * 11 + 2) * np.sin(D[..., 2] * 13))
        R = gira(g if s > 0 else math.pi + g); piel = lambda D: mezcla(0x8a2f2a, 0xb9503f, ruido(D[..., 0], D[..., 2], 2.4, 3, D[..., 1])) * (1 - .45 * np.exp(-(((D[..., 0] - 1) / .3) ** 2 + (D[..., 2] / .26) ** 2)))[..., None]
        m.bola((cx, 1.08, cz), (.92, .74, 1.6), piel, 44, R=R, forma=forma); m.marca(f'rinon_{k}')
        cap = lambda D: 1 - .3 * np.clip(D[..., 2], 0, 1) + .05 * np.sin(D[..., 0] * 7) * np.sin(D[..., 2] * 6)       # gorro de grasa, aplastado contra el riñón
        m.bola((cx - s * .1, 1.02, cz - 2.06), (.62, .36, .36), lambda D: mezcla(0xd99b3e, 0xf3c96e, ruido(D[..., 0], D[..., 2], 3, 6)), 18, forma=cap); m.marca(f'suprarrenal_{k}')
        h = np.array([cx + s * .5, 1.12, cz])
        if s > 0:
            vaso(m, [h + [0, .16, -.14], (cx + 1.15, 1.24, cz - .3), (cx + 1.6, .95, cz - .5), (cx + 1.75, .5, cz - .6)], .115, ROJO, 14, 10); vaso(m, [h + [0, -.02, .1], (cx + 1.1, 1.0, cz + .06), (cx + 1.55, .85, cz + .02), (cx + 1.75, .45, cz)], .135, AZUL, 14, 10)
            uret = [h + [.05, -.1, .32], (cx + 1.12, .98, cz + .62), (cx + 1.12, .98, cz + 1.6), (-8.0, .98, 4.0), (-8.35, .96, 6.0), (-8.75, .9, 8.4), (-8.9, .5, 9.3)]
        else:
            vaso(m, [h + [0, .2, -.14], (cx - 1.05, 1.5, cz - .16), (4.75, 1.58, cz - .2), (4.35, 1.52, cz - .2)], .1, ROJO, 16, 10); vaso(m, [h + [0, -.02, .08], (cx - .95, .98, cz + .1), (5.0, 1.0, cz + .1)], .13, AZUL, 12, 10)
            uret = [h + [-.05, -.1, .3], (cx - 1.02, .92, cz + .72), (cx - .75, .95, cz + 1.75), (5.95, .95, 3.0), (6.45, .85, 4.2), (6.6, .4, 4.9)]
        vaso(m, uret, [.12, .09], 0xe9c468, 30, 9); m.marca(f'vasos_rinon_{k}')
    # apéndice: gusanito que cuelga del ciego
    vaso(m, [(-9.75, .85, 11.9), (-9.95, 1.05, 11.2), (-10.2, 1.05, 10.3), (-9.8, 1.05, 9.6), (-9.2, 1.0, 9.75)], [.3, .25, .2], 0xe58f80, 26, 12)
    m.marca('apendice'); nodo('vis_organos', m, 'carne', .9)


def asas():
    """Yeyuno e íleon de adorno, en el centro: asas en paralelo con curvas de verdad, sin que ninguna se meta en la de al lado."""
    m = Malla(); D, x0 = .98, -2.85; arr, aba = [1.55, -.55, -1.35], [3.3, 3.12, 3.3]; L = []                 # separación, primera asa, centro de cada curva de arriba y de abajo
    recto = lambda x, a, b: [(x, z) for z in np.linspace(a, b, max(3, int(abs(b - a) / .12)))]
    arco = lambda x, z, s: [(x + D / 2 - D / 2 * math.cos(q), z + s * D / 2 * math.sin(q)) for q in np.linspace(0, math.pi, 16)[1:-1]]
    z = 3.35
    for i in range(6):
        c = arr[i // 2] if i % 2 == 0 else aba[i // 2]; L += recto(x0 + i * D, z, c) + arco(x0 + i * D, c, -1 if i % 2 == 0 else 1); z = c
    L += recto(x0 + 6 * D, z, -1.9); L = np.array(L); L[:, 0] += .16 * np.sin(L[:, 1] * 1.5 + .6)                 # todas ondulan a la vez: guardan la distancia
    n = 420; s = np.r_[0, np.cumsum(np.hypot(*np.diff(L, axis=0).T))]; u = np.linspace(0, s[-1], n); x, z = np.interp(u, s, L[:, 0]), np.interp(u, s, L[:, 1])
    for q in (x, z):
        for _ in range(3):
            q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
    y = 1.02 + .07 * np.sin(u * .55) - .55 * (ss(.7, 0, u) + ss(s[-1] - .7, s[-1], u))                  # las dos puntas se hunden en la grasa
    r = .395 + .012 * np.sin(u * 9.5) + .03 * (ruido(u * 1.1, u * 0, 1, 8) - .5)
    m.tubo(np.c_[x, y, z], r, mezcla(0xe0806f, 0xf3ab95, ruido(x, z, 1.4, 3)) * (.93 + .07 * np.sin(u * 9.5))[:, None], 16); m.marca('asas')
    nodo('vis_asas', m, 'carne', 1)


def arterias():
    """Los grandes vasos: salen de la escotadura del corazón y saltan por encima del aro hasta su hueco junto al pulmón. Debajo, aorta y cava del abdomen."""
    m = Malla(); n = 44
    vaso(m, [(.95, .6, -21.95), (.97, 1.7, -21.95), (1.4, 2.55, -22.0), (2.7, 2.95, -22.05), (4.1, 2.6, -21.95), (5.0, 1.6, -21.7), (5.1, .6, -21.6)], [.3, .33, .36, .33, .3], ROJO, n, 18); m.marca('aorta')
    for L in ([(1.75, 2.75, -22.0), (1.6, 2.8, -22.6), (1.1, 2.1, -23.3), (.9, 1.35, -23.7)], [(2.6, 2.9, -22.05), (2.4, 2.85, -22.7), (1.75, 1.9, -23.4), (1.3, 1.2, -23.75)]):
        vaso(m, L, [.17, .14], ROJO, 20, 12)
    m.marca('ramas_aorta')
    vaso(m, [(.05, .6, -21.95), (.03, 1.6, -21.95), (-.4, 2.3, -22.0), (-1.7, 2.6, -22.05), (-3.1, 2.3, -21.95), (-4.0, 1.5, -21.7), (-4.1, .6, -21.6)], [.3, .32, .34, .32, .3], 0x5a62b8, n, 18); m.marca('pulmonar')
    # abdomen: la aorta por encima y la cava por debajo, así las ramas se cruzan sin tocarse
    vaso(m, [(4.2, .4, -3.55), (4.25, 1.45, -2.7), (4.3, 1.52, 0), (4.3, 1.52, 1.9)], .24, ROJO, 28, 14)
    for d in (-.6, .75):
        vaso(m, [(4.3, 1.52, 1.8), (4.3 + d * .5, 1.5, 2.7), (4.3 + d, 1.25, 3.5), (4.3 + d * 1.1, .75, 3.95), (4.3 + d * 1.12, .2, 4.12)], [.18, .14], ROJO, 18, 12)
    m.marca('aorta_abdomen')
    vaso(m, [(4.95, .3, -3.45), (4.95, .98, -2.6), (4.92, 1.0, 0), (4.85, 1.0, 1.5)], .25, AZUL, 28, 14)
    for d in (-.72, .88):
        vaso(m, [(4.85, 1.0, 1.4), (4.85 + d * .5, 1.0, 2.4), (4.85 + d, .98, 3.4), (4.85 + d * 1.1, .7, 3.9), (4.85 + d * 1.12, .15, 4.1)], [.19, .15], AZUL, 18, 12)
    m.marca('cava_abdomen'); nodo('vis_arterias', m, 'carne', .7)


def corazon():
    """El músculo que rodea la cámara roja que se juega: pared gruesa con grasa en el surco y las coronarias en relieve."""
    import campo as K
    m = Malla(); anillo = MUSCULO.difference(unary_union([T.suelo.buffer(.18), VASOS])).intersection(K.CAVIDAD.buffer(-.22)).buffer(-.05).buffer(.05)
    ramas = [*arbol((-3.9, -21.2), 1.9, 1.3, 4, 21), *arbol((4.9, -21.2), 1.2, 1.3, 4, 22), *arbol((-2.7, -17.0), .75, 1.0, 4, 23), *arbol((3.6, -17.0), 2.4, 1.0, 4, 24), *arbol((.5, -21.6), 1.6, .6, 3, 25)]

    def piel(x, z, q):
        v = vasos(ramas, x, z, .08); g = .5 * ss(.6, .8, ruido(x, z, 1.4, 12)) * ss(.4, .1, q['d']); c = mezcla(0x96141f, 0xc92a30, ruido(x, z, 1.8, 2)); c = c * (.9 + .12 * np.sin((x + z) * 14 + ruido(x, z, 1, 3) * 7))[:, None]
        c = c * (1 - .8 * g)[:, None] + color(0xf0c25e) * (.8 * g)[:, None]; return c * (1 - .75 * v)[:, None] + color(0xe8555a) * (.75 * v)[:, None]
    masa(m, anillo, .5, piel, borde=.4, relieve=lambda x, z: .07 * vasos(ramas, x, z, .09), paso=.09, zona=anillo)
    m.marca('corazon'); nodo('nocast_corazon', m, 'carne', .8)


def ocupado():
    """Lo que tapa la grasa: ahí no hace falta dibujarla."""
    return unary_union([PULMON_D, PULMON_I, HIGADO, BAZO, PANCREAS]).intersection(libre())


def construye():
    pulmones(); abdomen(); asas(); arterias(); corazon()
    import mallas as M
    malos = []
    for k in ('nocast_pulmones', 'vis_organos', 'vis_asas', 'vis_arterias', 'nocast_corazon'):
        q = M.NODOS[k]['p']; q = q[(q[:, 1] > .9) & (q[:, 1] < 2.1)]; w = contains_xy(T.suelo.buffer(-.1), q[:, 0], q[:, 2]); malos += [(k, *np.round(v, 1)) for v in q[w][::40]]
    assert not malos, f'órganos en la pista: {malos[:14]}'
