"""El edificio: 20 sectores de graderío que comparten malla, anillo exterior, torres, palco, reloj y la Puerta Grande."""
import math

import numpy as np
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

import comun as C
from comun import BLANCO, BLANCO2, GRANATE, GRANITO, HIERRO, LADRILLO, LADRILLO2, NEGRO, OCRE, PIEDRA, ROJO, TEJA, T, herradura, hueco, plana, canto, relieve, rect

SECT, MED = 20, 9.0                              # sectores de 18 grados
R0, R1, R2_, RE, RG = 13.25, 18.0, 20.3, T.R_EDIFICIO, T.R_GALERIA
Y0, Y1, Y2, YA, YR = .62, 4.4, 6.5, 8.75, 9.45   # primer escalón, grada, andanada, alero y cumbrera
FILAS, PASO = 18, 9                              # escalones, y pasillo tras el noveno
OPUESTO = 180
tan = lambda g: math.tan(math.radians(g))


def arco(r, a):
    a = math.radians(a)
    return r * math.sin(a), -r * math.cos(a)


def fila(i):
    """Radio interior y altura del escalón i."""
    d = (R1 - R0 - .32) / FILAS
    return R0 + d * i + (.32 if i > PASO else 0), Y0 + (Y1 - Y0) * i / FILAS


def banda(m, r0, y0, r1, y1, a0, a1, col, n=4, dentro=True, v0=0.0):
    """Franja de revolución entre (r0, y0) y (r1, y1), de a0 a a1 grados. Mira al centro (o hacia fuera)."""
    A = np.linspace(a0, a1, n + 1); L = math.hypot(r1 - r0, y1 - y0)
    for a, b in zip(A, A[1:]):
        q = [(*arco(r0, a), y0), (*arco(r0, b), y0), (*arco(r1, b), y1), (*arco(r1, a), y1)]
        q = [(x, y, z) for x, z, y in q]; ra, rb = (math.radians(t) * (r0 + r1) / 2 / m.lado for t in (a, b)); uv = [(ra, v0), (rb, v0), (rb, v0 + L / m.lado), (ra, v0 + L / m.lado)]
        m.cara(q if dentro else q[::-1], col, uv=uv if dentro else uv[::-1])


def tramos(r, muesca, vom=None):
    """Tramos de ángulo de una fila, quitando la muesca central y el vomitorio (medio ancho en metros)."""
    h = max(muesca or 0, vom or 0)
    if not h:
        return [(-MED, MED)]
    a = math.degrees(math.asin(h / r))
    return [(-MED, -a), (a, MED)]


def pasamanos(P, pts, alto=.33, col=BLANCO):
    m = P['liso']; q = [np.array(p, float) for p in pts]; up = np.array([0, alto, 0])
    for a, b in zip(q, q[1:]):
        m.liston(a + up, b + up, .028, .028, col, tapas=False); m.liston(a + up * .55, b + up * .55, .016, .016, col, tapas=False)
    for p in q:
        m.liston(p, p + up, .024, .024, col, arriba=(1, 0, 0), tapas=False)


def graderio(muesca=None, hasta=0, vomitorio=True, puerta=None):
    """Un sector del interior, centrado en el norte y con el centro de la plaza en el origen.
    muesca: medio ancho del corte por el que pasa una puerta; hasta: filas que corta; puerta: 'tunel', 'toriles' o 'madera'."""
    P = C.Pieza(); g = P['granito']; rnd = np.random.default_rng(hasta + 3)
    for i in range(FILAS):
        r, y = fila(i); rs, ys = fila(i + 1); rs = R1 if i == FILAS - 1 else rs
        mu = muesca if i < hasta else None; vom = .42 if vomitorio and 11 <= i <= 14 else None
        alto = ys - y
        for a, b in tramos(r, mu, vom):
            n = 4 if (a, b) == (-MED, MED) else 2; k = rnd.uniform(.94, 1.05)
            banda(g, r, y - (alto if i else 0), r, y, a, b, C.color(GRANITO, .8 * k), n)             # tabica
            banda(g, r, y, rs, y, a, b, C.color(GRANITO, k), n)                                         # huella
            banda(g, r, y - .012, r - .02, y - .035, a, b, C.color(0xd8d4ca), n) if i % 3 == 0 else None
    if muesca:                                                   # costados de la muesca y su pretil
        for s in (-1, 1):
            for i in range(hasta):
                r, y = fila(i); rs, _ = fila(i + 1); z0, z1 = -math.sqrt(r * r - muesca ** 2), -math.sqrt(rs * rs - muesca ** 2)
                q = [(s * muesca, 0, z0), (s * muesca, 0, z1), (s * muesca, y, z1), (s * muesca, y, z0)]; uv = np.array([(z0, 0), (z1, 0), (z1, y), (z0, y)]) / g.lado
                g.cara(q if s < 0 else q[::-1], C.color(GRANITO, .85), uv=uv if s < 0 else uv[::-1])
            pasamanos(P, [(s * (muesca + .05), fila(i)[1], -math.sqrt(fila(i)[0] ** 2 - muesca ** 2) - .1) for i in range(0, hasta, 3)] + [(s * (muesca + .05), fila(hasta - 1)[1], -fila(hasta)[0] + .1)])
        r, y = fila(hasta); z = -math.sqrt(r * r - muesca ** 2); pl = C.Plano((-muesca, z), (muesca, z)); frente = box(0, 0, 2 * muesca, y)
        # el plano mira al sur (hacia el ruedo): a la izquierda, el oeste
        if puerta == 'tunel':
            v = herradura(muesca, 0, 2 * T.TUNEL[2] - .3, 1.0, 1.42); m = P['ladrillo']
            plana(m, pl, frente.difference(v), 0, LADRILLO); aro = v.buffer(.14).intersection(frente).difference(v).difference(box(-9, -1, 9, .9)); relieve(P['azulejo'], pl, aro, 0, .03, BLANCO2)
        else:
            an, al = (2 * muesca - .3, min(1.5, y - .15)); hoja = box(muesca - an / 2, 0, muesca + an / 2, al)
            plana(P['revoco'], pl, frente.difference(hoja), 0, BLANCO); relieve(P['liso'], pl, hoja.buffer(.05, join_style=2).difference(hoja).intersection(frente), 0, .05, BLANCO)
            plana(P['madera'], pl, hoja, -.05, ROJO); canto(P['liso'], pl, hoja, -.05, 0, BLANCO, hueco=True)
            for u in np.linspace(muesca - an / 2 + .15, muesca + an / 2 - .15, 4):
                pl.caja(P['liso'], u - .02, .06, -.05, u + .02, al - .06, -.015, HIERRO)
        pasamanos(P, [(-muesca, y, z - .06), (0, y, z - .06), (muesca, y, z - .06)])
    if vomitorio:                                                # boca de acceso en el tendido alto
        r, y = fila(11); rf, yf = fila(15); w = .42; z0, z1 = -math.sqrt(r * r - w * w), -rf; yp = y - .21
        for s in (-1, 1):
            for i in range(11, 15):
                a, ya = fila(i); b, _ = fila(i + 1); q = [(s * w, yp, -a), (s * w, yp, -b), (s * w, ya, -b), (s * w, ya, -a)]
                g.cara(q if s < 0 else q[::-1], C.color(GRANITO, .8))
            pasamanos(P, [(s * (w + .04), fila(11)[1], z0), (s * (w + .04), yf, z1)])
        pl = C.Plano((-w, z1), (w, z1)); v = box(.1, 0, .74, yp + .72)
        plana(P['revoco'], pl, box(0, yp, 2 * w, yf).difference(v), 0, OCRE); plana(P['negro'], pl, box(.1, yp, .74, yp + .72), -.02, NEGRO)
        g.cara([(-w, yp, z0), (w, yp, z0), (w, yp, z1), (-w, yp, z1)], C.color(GRANITO, .7)); pasamanos(P, [(-w, yf, z1 - .05), (w, yf, z1 - .05)])
    # barandilla blanca que separa tendidos, en un borde
    pasamanos(P, [(arco(fila(i)[0] + .1, -MED)[0], fila(i)[1], arco(fila(i)[0] + .1, -MED)[1]) for i in range(0, FILAS, 3)] + [(arco(R1 - .1, -MED)[0], Y1, arco(R1 - .1, -MED)[1])])
    # escaleras de servicio: dos peldaños por fila
    for ang in (-4.5, 4.5):
        for i in range(hasta if muesca else 0, FILAS - 1):
            r, y = fila(i); rs, ys = fila(i + 1); x, z = arco((r + rs) / 2 + (rs - r) / 4, ang)
            P['granito'].mete(_peldano(rs - r, ys - y), (x, y, z), -math.radians(ang))
    return P


def arqueria():
    """Grada y andanada cubiertas, y el tejado: igual en los 20 sectores."""
    P = C.Pieza()
    for k, (yb, yt) in enumerate(((Y1, Y2 - .1), (Y2, YA - .1))):
        banda(P['liso'], R1, yb - .14, R1, yb + .02, -MED, MED, BLANCO); banda(P['liso'], R1, yb + .02, R1 + .1, yb + .02, -MED, MED, BLANCO)
        for j in range(4):                                       # filas de asiento a cubierto
            ra, ya = R1 + .28 + j * .4, yb + j * .17
            banda(P['revoco'], ra, ya, ra, ya + .17, -MED, MED, C.color(GRANATE if k == 0 else 0x8d8f8c, .9)); banda(P['revoco'], ra, ya + .17, ra + .4, ya + .17, -MED, MED, C.color(0x7a3038 if k == 0 else 0x9a9c98))
        banda(P['revoco'], R1, yb + .02, R1 + .28, yb + .02, -MED, MED, C.color(GRANITO, .8))
        banda(P['revoco'], R2_ - .3, yb + .6, R2_ - .3, yt, -MED, MED, OCRE); banda(P['revoco'], R2_, yt, R1, yt, -MED, MED, C.color(OCRE, .95))
        # antepecho de hierro
        banda(P['liso'], R1 + .03, yb + .36, R1 + .03, yb + .385, -MED, MED, BLANCO, 5); banda(P['liso'], R1 + .03, yb + .1, R1 + .03, yb + .12, -MED, MED, BLANCO, 5)
        for a in np.linspace(-MED, MED, 26)[:-1]:
            x, z = arco(R1 + .03, a); P['liso'].liston((x, yb, z), (x, yb + .37, z), .012, .012, BLANCO, arriba=(1, 0, 0), tapas=False)
        # cinco vanos por sector: columnas de hierro fundido y arquillos
        an = 2 * R1 * tan(MED / 5); imp = yt - (.62 if k else .42)
        for i in range(5):
            a = -MED + MED / 5 * (2 * i + 1); p0, p1 = arco(R1 / math.cos(math.radians(MED / 5)), a - MED / 5), arco(R1 / math.cos(math.radians(MED / 5)), a + MED / 5)
            pl = C.Plano(p0, p1, .02); t = np.linspace(0, math.pi, 13); rx, ry = an / 2 - .05, (.5 if k else .26)
            vano = Polygon([(.05, yb), (an - .05, yb), *[(an / 2 + rx * math.cos(q), imp + ry * math.sin(q)) for q in t]]); pan = box(0, imp - .02, an, yt).difference(vano)
            relieve(P['liso'], pl, pan, -.05, 0, BLANCO); plana(P['liso'], C.Plano(p1, p0, .05), pan, 0, C.color(BLANCO, .8))
            aro = vano.buffer(.03).difference(vano).intersection(box(0, imp, an, yt)); relieve(P['liso'], pl, aro, 0, .025, BLANCO)
            pl.caja(P['liso'], 0, yt - .07, 0, an, yt, .05, BLANCO, 'id')
            x, z = p0; P['liso'].torno([(.075, 0), (.075, .05), (.045, .1), (.036, imp - yb - .12), (.075, imp - yb), (.075, imp - yb + .04)], 7, (x, yb, z), BLANCO)
    banda(P['liso'], R1 - .02, YA - .1, R1 - .16, YA - .02, -MED, MED, BLANCO, 5)
    # tejado de teja: alero al ruedo, cumbrera y faldón de fuera
    m = P['teja']; banda(m, R1 - .2, YA - .02, 19.2, YR, -MED, MED, TEJA, 4); banda(m, 19.2, YR, R2_, YA + .35, -MED, MED, C.color(TEJA, .95), 4)
    return P


def _peldano(d, h):
    m = C.Malla('granito'); m.caja(-.22, 0, -d / 4, .22, h / 2, d / 4, C.color(0xd6d2c6), sin='bn')
    return m


# ---------- exterior ----------
def almenas(P, pl, u0, u1, v, n, w=0.0, e=1.0):
    """Almenas escalonadas de ladrillo."""
    p = (u1 - u0) / n
    for i in range(n):
        c = u0 + p * (i + .5); a = p * .34
        g = Polygon([(c - a, v), (c + a, v), (c + a, v + .13 * e), (c + a * .55, v + .13 * e), (c + a * .55, v + .25 * e), (c - a * .55, v + .25 * e), (c - a * .55, v + .13 * e), (c - a, v + .13 * e)])
        relieve(P['ladrillo'], pl, g, w - .12, w, LADRILLO); plana(P['ladrillo'], C.Plano(pl.b, pl.a, .12 - w), C.F.shapely.affinity.scale(g, -1, 1, origin=(pl.L / 2, 0)), 0, LADRILLO)


def alero(P, pl, u0, u1, v, sale=.42, h=.24, w=0.0, can=True):
    """Alero de teja vidriada azul y blanca sobre canecillos."""
    m = P['greca']; A, B = pl.P(u0, v, w + sale), pl.P(u1, v, w + sale); D, E = pl.P(u0, v + h, w - .02), pl.P(u1, v + h, w - .02); s = np.array([(u0, 0), (u1, 0), (u1, .27), (u0, .27)]) / m.lado
    m.cara([A, B, E, D], BLANCO2, uv=s); pl.caja(P['liso'], u0, v - .035, w, u1, v, w + sale - .01, C.color(0x7a5a3c), 'a')
    if can:
        for u in np.arange(u0 + .15, u1 - .04, .32):
            pl.caja(P['ladrillo'], u - .035, v - .15, w, u + .035, v - .03, w + sale * .75, LADRILLO2, 'a')


def imposta(P, pl, u0, u1, v, sale=.06, h=.1, col=LADRILLO2, w=0.0, dientes=True):
    m = P['ladrillo']; pl.caja(m, u0, v, w, u1, v + h, w + sale, col); pl.caja(m, u0, v - .05, w, u1, v, w + sale * .5, col, 'a')
    for u in np.arange(u0 + .1, u1 - .04, .2) if dientes else ():
        pl.caja(m, u - .045, v - .11, w, u + .045, v - .05, w + sale * .5, col, 'ab')


def vano(P, pl, c, v0, an, imp, r=None, lob=0, fondo=.28, aro=.09, tile=None, alfiz=True, w=0.0):
    """Ventana de herradura con su rosca de ladrillo y, si se pide, enjutas de azulejo dentro de un alfiz. Devuelve el hueco."""
    g = herradura(c, v0, an, imp, r, 9 if not lob else 5, lob, .04); hueco(P, pl, g, fondo, w=w)
    h = g.bounds; fuera = g.buffer(aro).intersection(box(h[0] - 1, imp - .02, h[2] + 1, 99)).difference(g); relieve(P['ladrillo'], pl, fuera, w, w + .035, C.color(LADRILLO, 1.12))
    if tile:
        caja = box(h[0] - aro - .05, imp + .02, h[2] + aro + .05, h[3] + aro + .07); plana(P['azulejo'], pl, caja.difference(g.buffer(aro)), w + .012, BLANCO2)
    if alfiz:
        x0, x1, y1 = h[0] - aro - .05, h[2] + aro + .05, h[3] + aro + .07; m = P['ladrillo']
        for a in ((x0 - .05, imp - .1, x0, y1 + .05), (x1, imp - .1, x1 + .05, y1 + .05), (x0, y1, x1, y1 + .05)):
            pl.caja(m, a[0], a[1], w, a[2], a[3], w + .05, LADRILLO2)
    pl.caja(P['ladrillo'], c - an / 2 - .1, v0 - .07, w, c + an / 2 + .1, v0, w + .07, LADRILLO2)
    return g


def antepecho(P, pl, u0, u1, v0, v1, w=0.0):
    rect(P['sebka'], pl, u0, v0, u1, v1, w + .015, LADRILLO)


def anillo(galeria=True):
    """Un sector por fuera: tres vanos de tres plantas sobre la galería baja (o sobre un bajo liso, detrás)."""
    P = C.Pieza()
    for i in range(3):
        a = -6 + 6 * i; w = 2 * RE * tan(3); pl = C.Plano(arco(RE / math.cos(math.radians(3)), a + 3), arco(RE / math.cos(math.radians(3)), a - 3)); c = w / 2; H = []
        # planta primera: dos herraduras con azulejo
        for d in (-.46, .46):
            H.append(vano(P, pl, c + d, 3.72, .46, 4.3, .27, tile=True))
        # segunda: dos polilobulados bajo un gran arco de azulejo con botón
        gran = herradura(c, 5.35, 1.62, 6.0, .84, 12); dos = [vano(P, pl, c + d, 5.35, .5, 5.95, .29, lob=5, alfiz=False) for d in (-.38, .38)]; H += dos
        tim = gran.intersection(box(-9, 5.95, 9, 99)).difference(unary_union([q.buffer(.09) for q in dos])); plana(P['azulejo'], pl, tim, .012, BLANCO2)
        relieve(P['ladrillo'], pl, gran.buffer(.09).difference(gran).intersection(box(-9, 5.9, 9, 99)), 0, .05, LADRILLO)
        # tercera: grande en medio y dos pequeñas
        H.append(vano(P, pl, c, 7.42, .42, 7.86, .25, tile=True))
        for d in (-.6, .6):
            H.append(vano(P, pl, c + d, 7.42, .28, 7.74, .165, tile=True, aro=.06))
        plana(P['ladrillo'], pl, box(0, 0 if not galeria else 2.9, w, YA).difference(unary_union(H)), 0, LADRILLO)
        for v0, v1, an in ((3.42, 3.64, .72), (5.06, 5.27, .86), (7.12, 7.34, .86)):
            antepecho(P, pl, c - an, c + an, v0, v1)
        rect(P['azulejo'], pl, .1, 8.36, w - .1, 8.5, .012, BLANCO2)
        for v in (4.92, 6.98, 8.58):
            imposta(P, pl, 0, w, v, dientes=v > 8)
        for u in (0, w):                                         # pilastras entre vanos
            pl.caja(P['ladrillo'], max(0, u - .1), 0 if not galeria else 3.0, 0, min(w, u + .1), 8.6, .07, LADRILLO)
        alero(P, pl, 0, w, YA - .02, .36); almenas(P, pl, 0, w, YA + .2, 5, -.04)
        if galeria:
            wg = 2 * RG * tan(3); q = C.Plano(arco(RG / math.cos(math.radians(3)), a + 3), arco(RG / math.cos(math.radians(3)), a - 3)); c2 = wg / 2; arc = herradura(c2, 0, 1.36, 1.3, .79, 14); m = P['ladrillo']
            plana(m, q, box(0, 0, wg, 2.95).difference(arc), 0, LADRILLO); canto(m, q, arc, -.42, 0, LADRILLO2, hueco=True); relieve(m, q, arc.buffer(.16).difference(arc).intersection(box(0, 1.28, wg, 9)), 0, .05, C.color(LADRILLO, 1.1))
            plana(P['azulejo'], q, box(c2 - .95, 1.36, c2 + .95, 2.46).difference(arc.buffer(.16)), .012, BLANCO2); relieve(m, q, box(c2 - 1.0, 1.3, c2 + 1.0, 2.52).difference(box(c2 - .95, 1.2, c2 + .95, 2.46)), 0, .045, LADRILLO2)
            q.caja(P['granito'], 0, 0, 0, c2 - .68, .3, .05, PIEDRA); q.caja(P['granito'], c2 + .68, 0, 0, wg, .3, .05, PIEDRA)
            # dentro: fondo en penumbra, techo y verja
            f = C.Plano(arco(RE + .02, a + 3.2), arco(RE + .02, a - 3.2)); rect(P['revoco'], f, 0, 0, f.L, 2.9, 0, C.color(0x7a5b40, .55)); plana(P['negro'], f, herradura(f.L / 2, 0, .7, 1.1, .42), .02, NEGRO)
            for u in np.linspace(c2 - .64, c2 + .64, 12):
                q.caja(P['liso'], u - .012, 0, -.3, u + .012, 1.05 + .12 * abs(math.sin(u * 9)), -.276, HIERRO, 'b')
            q.caja(P['liso'], c2 - .68, .9, -.31, c2 + .68, .93, -.27, HIERRO)
            alero(P, q, 0, wg, 2.95, .3, .22); rect(P['sebka'], q, 0, 3.17, wg, 3.45, -.05, LADRILLO); q.caja(m, 0, 3.45, -.15, wg, 3.5, -.02, LADRILLO2)
    if galeria:                                                  # terraza roja y techo de la galería
        banda(P['revoco'], RE, 3.2, RG - .05, 3.2, -MED, MED, C.color(0x9a4632), 3); banda(P['revoco'], RG - .4, 2.72, RE, 2.72, -MED, MED, C.color(0x6b4a34, .5), 3)
        banda(P['losa'], RE, .008, RG + .1, .008, -MED, MED, C.color(0x9c8f82, .8), 3)
    return P


def pared_con_vanos(P, a, b, alto, cols, w=0.0, tile=True, base=True):
    """Pared de torre o de costado: columnas de ventanas (centros en u), en tres plantas."""
    pl = C.Plano(a, b, w); H = []
    for c in cols:
        H += [vano(P, pl, c, 3.72, .4, 4.45, .24, tile=tile), vano(P, pl, c, 5.7, .4, 6.4, .24, lob=5, tile=False), vano(P, pl, c, 7.5, .42, 8.1, .22)]
    plana(P['ladrillo'], pl, box(0, 0, pl.L, alto).difference(unary_union(H) if H else Polygon()), 0, LADRILLO)
    for v in (3.35, 5.25, 7.15, 8.95):
        if v < alto:
            imposta(P, pl, 0, pl.L, v, dientes=v > 8)
    if base:
        pl.caja(P['granito'], 0, 0, 0, pl.L, .42, .06, PIEDRA)
    return pl


def caja_torre(P, cx, cz, w, d, y0, y1, caras='nseo', sale=.42, panel=True):
    """Cuerpo alto de torre: paños de sebka, azulejo, alero vidriado, almenas y tejadillo."""
    e = [(cx + w / 2, cz - d / 2), (cx - w / 2, cz - d / 2), (cx - w / 2, cz + d / 2), (cx + w / 2, cz + d / 2)]
    for k, (a, b) in zip('nose', zip(e, [*e[1:], e[0]])):
        pl = C.Plano(a, b); L = pl.L
        if k not in caras:
            continue
        rect(P['ladrillo'], pl, 0, y0, L, y1, 0, LADRILLO)
        if panel:
            u0, u1, a_, b_ = .24, L - .24, y0 + .55, y1 - .72; rect(P['sebka'], pl, u0, a_, u1, b_, .02, LADRILLO); rect(P['azulejo'], pl, u0, y1 - .55, u1, y1 - .3, .02, BLANCO2); rect(P['azulejo'], pl, u0, y0 + .14, u1, y0 + .36, .02, BLANCO2)
            for q in ((u0 - .06, a_ - .05, u0, b_ + .05), (u1, a_ - .05, u1 + .06, b_ + .05), (u0, a_ - .05, u1, a_), (u0, b_, u1, b_ + .05)):
                pl.caja(P['ladrillo'], q[0], q[1], 0, q[2], q[3], .06, LADRILLO2)
        imposta(P, pl, -.05, L + .05, y1 - .2, .1); alero(P, pl, -sale, L + sale, y1, sale, .28)
        almenas(P, pl, .08, L - .08, y1 + .27, max(3, round(L / .42)), -.08)
    P['teja'].caja(cx - w / 2 + .1, y1 + .2, cz - d / 2 + .1, cx + w / 2 - .1, y1 + .3, cz + d / 2 - .1, TEJA, 'b')


def torres():
    """Las cuatro torres laterales, con las plantas del catastro (cada pareja comparte malla)."""
    for i, (b, an, r0, r1, h, cols) in enumerate(((107.5, 6.8, 19.3, 22.65, 9.9, 3), (55, 3.7, 19.6, 22.9, 10.3, 1))):
        P = C.Pieza(); e = [(an / 2, -r1), (-an / 2, -r1), (-an / 2, -r0), (an / 2, -r0)]
        us = [an * (k + .5) / cols for k in range(cols)]; pared_con_vanos(P, e[0], e[1], h, us)
        for a, c in ((e[1], e[2]), (e[3], e[0])):
            pared_con_vanos(P, a, c, h, [(r1 - r0) / 2] if cols == 3 else [1.9 if a == e[3] else r1 - r0 - 1.9])
        if cols == 3:                                            # dos cuerpos altos en las esquinas y cuerpo central
            for s in (-1, 1):
                caja_torre(P, s * (an / 2 - .75), -r1 + .75, 1.5, 1.5, h, h + 1.75, sale=.3)
            pl = C.Plano(e[0], e[1]); alero(P, pl, 1.5, an - 1.5, h, .36); almenas(P, pl, 1.6, an - 1.6, h + .22, 8)
            P['teja'].caja(-an / 2 + .05, h - .1, -r1 + .05, an / 2 - .05, h + .12, -r0, TEJA, 'b')
        else:
            caja_torre(P, 0, -(r0 + r1) / 2, an, r1 - r0, h - 1.7, h + .55)
        C.nodo(f'vis_alto_torre{i}', P, en=[(C.CX, 0, C.CZ, q * math.radians(b), 1) for q in (-1, 1)])


def palco():
    """Palco Real (este) y reloj (oeste), asomados al ruedo."""
    P = C.Pieza(); w, z0 = .95, -R1 + .55; L = P['liso']
    for yb, yt in ((Y1 - .1, Y2 + .15), (Y2 + .15, YA + .1)):
        e = [(-w, -R1 - .1), (-w, z0), (w, z0), (w, -R1 - .1)]
        for a, b in zip(e, e[1:]):
            pl = C.Plano(a, b); c = pl.L / 2; cent = pl.L > 1.5; vs = [herradura(c, yb + .45, .8, yb + 1.3, .44, 10)] + ([box(c + s * .68 - .13, yb + .45, c + s * .68 + .13, yb + 1.35) for s in (-1, 1)] if cent else []) if cent else [herradura(c, yb + .45, .34, yb + 1.3, .2)]
            g = unary_union(vs); relieve(L, pl, box(0, yb, pl.L, yt).difference(g), -.06, 0, BLANCO); canto(L, pl, g, -.06, 0, BLANCO, hueco=True)
            for v in (yb, yb + .38, yt - .12):
                pl.caja(L, -.04, v, 0, pl.L + .04, v + .07, .05, BLANCO)
            if yb < Y1:                                          # colgadura granate
                pl.caja(P['revoco'], .05, yb + .08, 0, pl.L - .05, yb + .5, .06, GRANATE)
                for u in np.arange(.1, pl.L - .06, .11):
                    pl.caja(P['revoco'], u, yb + .06, .06, u + .05, yb + .48, .085, C.color(GRANATE, .8), 'ab')
        P['revoco'].caja(-w, yb - .05, -R1 - .1, w, yb, z0, C.color(BLANCO, .8)); P['revoco'].caja(-w + .08, yt - .06, -R1 - .1, w - .08, yt, z0, OCRE)
    pl = C.Plano((-w - .1, z0 + .05), (w + .1, z0 + .05)); L.caja(-w - .1, YA + .1, -R1 - .2, w + .1, YA + .22, z0 + .06, BLANCO)
    relieve(L, pl, Polygon([(.1, YA + .22), (2 * w + .1, YA + .22), (w + .1, YA + .62)]), -.15, 0, BLANCO)
    C.nodo('vis_alto_palco', P, en=[(C.CX, 0, C.CZ, -math.radians(90), 1)])
    P = C.Pieza(); L = P['liso']; pl = C.Plano((-.5, -R1 + .12), (.5, -R1 + .12)); y = YA + .1
    relieve(L, pl, Polygon([(0, y), (1, y), (.92, y + .2), (.92, y + .95), (.72, y + 1.2), (.5, y + 1.38), (.28, y + 1.2), (.08, y + .95), (.08, y + .2)]), -.18, 0, BLANCO)
    from shapely.geometry import Point
    e = Point(.5, y + .62).buffer(.34, 12); relieve(L, pl, e, 0, .03, 0xfbfaf2); relieve(L, pl, e.difference(e.buffer(-.035)), 0, .05, HIERRO)
    for h in range(12):
        a = h * math.pi / 6; u, v = .5 + .27 * math.sin(a), y + .62 + .27 * math.cos(a); pl.caja(L, u - .012, v - .02, .03, u + .012, v + .02, .036, HIERRO, 'b')
    m0 = pl.P(.5, y + .62, .045)
    L.liston(m0, pl.P(.5 + .15 * math.sin(-2.62), y + .62 + .15 * math.cos(-2.62), .045), .02, .008, HIERRO); L.liston(m0, pl.P(.5, y + .86, .045), .014, .008, HIERRO)
    C.nodo('vis_alto_reloj', P, en=[(C.CX, 0, C.CZ, math.radians(90), 1)])


# ---------- Puerta Grande ----------
def bola(P, x, y, z, e=1.0):
    P['liso'].torno([(.07 * e, 0), (.03 * e, .08 * e), (.09 * e, .2 * e), (.105 * e, .28 * e), (.06 * e, .38 * e), (.02 * e, .5 * e), (0, .56 * e)], 9, (x, y, z), 0x5a2a20)


def puerta_grande():
    """El cuerpo central: 12 m de ancho (33 reales), fachada en z -18,75 y túnel de 3 m."""
    W, ZF, ZB, HW = 6.0, T.Z_FACHADA - .15, -12.9, 9.75
    P = C.Pieza(); L, TI = P['ladrillo'], P['azulejo']
    # calle central, algo adelantada, y dos laterales
    pl = C.Plano((W, ZF), (-W, ZF)); c = W; H = []
    puerta = herradura(c, 0, 2.7, 1.9, 1.45, 14, 17, .1)
    H.append(puerta)                                             # el túnel sigue detrás: solo la jamba
    canto(L, pl, puerta, -.75, 0, LADRILLO2, hueco=True)
    rosca = puerta.buffer(.3).difference(puerta).intersection(box(0, 1.86, 99, 99)); relieve(L, pl, rosca, 0, .06, C.color(LADRILLO, 1.12))
    alf = box(c - 2.1, 2.2, c + 2.1, 4.42); plana(TI, pl, alf.difference(puerta.buffer(.3)), .015, BLANCO2); relieve(L, pl, alf.buffer(.09, join_style=2).difference(alf).difference(puerta.buffer(.3)), 0, .07, LADRILLO2)
    for s in (-1, 1):                                            # paños de sebka a los lados de la puerta, y en lo alto
        for v0, v1 in ((2.2, 4.5), (6.55, 8.3)):
            u0, u1 = sorted((c + s * 2.25, c + s * 2.95)) if v0 < 3 else sorted((c + s * 1.55, c + s * 2.5)); rect(P['sebka'], pl, u0, v0, u1, v1, .02, LADRILLO); relieve(L, pl, box(u0, v0, u1, v1).buffer(.05, join_style=2).difference(box(u0, v0, u1, v1)), 0, .05, LADRILLO2)
    # balcón: gran arco y dos ajimeces con columnas de mármol rosa
    gran = herradura(c, 5.1, 1.75, 6.7, 1.0, 16); H.append(gran); hueco(P, pl, gran, .55, C.color(BLANCO, .8), C.color(0x2e2a26)); relieve(L, pl, gran.buffer(.16).difference(gran).intersection(box(0, 6.68, 99, 99)), 0, .06, C.color(LADRILLO, 1.12))
    alf = box(c - 1.35, 6.75, c + 1.35, 8.28); plana(TI, pl, alf.difference(gran.buffer(.16)), .015, 0xdfeee0); relieve(L, pl, alf.buffer(.06, join_style=2).difference(alf).difference(gran.buffer(.16)), 0, .06, LADRILLO2)
    for s in (-1, 1):
        H.append(vano(P, pl, c + s * 1.72, 5.1, .62, 6.1, .36, fondo=.4, alfiz=False))
        for u in (1.02, 1.22, 2.22):
            x, y, z = pl.P(c + s * u, 5.1, .09); P['liso'].torno([(.09, 0), (.09, .06), (.055, .12), (.05, .95), (.06, 1.0), (.1, 1.12), (.1, 1.17)], 9, (x, y, z), 0xd9a999)
    antepecho(P, pl, c - 2.5, c + 2.5, 4.74, 5.02); imposta(P, pl, c - 3, c + 3, 4.56, .1); pl.caja(L, c - 2.6, 5.0, 0, c + 2.6, 5.08, .14, LADRILLO2)
    # friso de nueve paños de azulejo
    pl.caja(TI, c - 2.7, 8.48, 0, c + 2.7, 8.6, .03, BLANCO2)
    for k in range(9):
        u = c - 2.4 + k * .6; g = herradura(u, 8.72, .4, 9.42, .2, 6, 5, .03); relieve(TI, pl, g, 0, .03, BLANCO2); relieve(L, pl, g.buffer(.05).difference(g), 0, .06, LADRILLO2)
    imposta(P, pl, c - 3, c + 3, 9.86, .16, .14)
    # rótulo, peto escalonado y remates
    peto = Polygon([(c - 3, 10), (c + 3, 10), (c + 3, 11.15), (c + 2.45, 11.15), (c + 2.45, 11.3), (c + 1.35, 11.3), (c + 1.35, 11.7), (c + .8, 11.7), (c + .8, 12.2), (c + .3, 12.45), (c - .3, 12.45), (c - .8, 12.2), (c - .8, 11.7), (c - 1.35, 11.7), (c - 1.35, 11.3), (c - 2.45, 11.3), (c - 2.45, 11.15), (c - 3, 11.15)])
    relieve(L, pl, peto, -.5, .06, LADRILLO); plana(L, C.Plano((-W, ZF + .5), (W, ZF + .5)), peto, 0, LADRILLO)
    ro = P['rotulos']; rect(ro, pl, c - 2.6, 10.3, c + 2.6, 10.95, .085, BLANCO2, (0, .5, 1, 1)); rect(ro, pl, c - .78, 11.02, c + .78, 11.4, .085, BLANCO2, (0, 0, .375, .5))
    pl.caja(L, c - 2.7, 10.22, .06, c + 2.7, 10.3, .12, LADRILLO2); pl.caja(L, c - 2.7, 10.95, .06, c + 2.7, 11.0, .12, LADRILLO2)
    esc = herradura(c, 11.5, .5, 11.75, .34, 10); relieve(TI, pl, esc, .06, .1, BLANCO2); relieve(L, pl, esc.buffer(.06).difference(esc), .06, .13, LADRILLO2)
    for u, v in ((-2.75, 11.15), (2.75, 11.15), (-1.08, 11.7), (1.08, 11.7), (-1.9, 11.3), (1.9, 11.3)):
        pl.caja(L, c + u - .2, v, -.45, c + u + .2, v + .3, .1, LADRILLO); pl.caja(L, c + u - .25, v + .3, -.5, c + u + .25, v + .38, .15, LADRILLO2); bola(P, *pl.P(c + u, v + .38, -.18), 1.05)
    pl.caja(L, c - .42, 12.45, -.45, c + .42, 12.55, .12, LADRILLO2)
    for u in (c - 3, c + 3):                                    # pilastras de la calle central
        pl.caja(L, u - .11, .5, 0, u + .11, 10.0, .1, LADRILLO)
    # calles laterales
    for s in (-1, 1):
        u = c + s * 3.72; H += [vano(P, pl, u, 3.72, .52, 4.6, .31, tile=True), vano(P, pl, u, 5.75, .5, 6.45, .3, lob=5), vano(P, pl, u, 7.62, .52, 8.3, .265)]
        for d in (-.32, .32):
            H.append(vano(P, pl, u + d, .62, .42, 1.42, .25, alfiz=False))
            for q in np.linspace(-.18, .18, 5):
                pl.caja(P['liso'], u + d + q - .009, .62, -.12, u + d + q + .009, 1.2, -.1, 0x5e1f1a, 'b')
        rect(P['sebka'], pl, u - .62, 1.86, u + .62, 2.5, .018, LADRILLO); rect(ro, pl, u - .66, 2.6, u + .66, 2.8, .03, BLANCO2, (.375, 0, 1, .5))
        for v0, v1 in ((3.36, 3.6), (5.4, 5.64), (7.26, 7.5)):
            antepecho(P, pl, u - .32, u + .32, v0, v1)
        a, b = sorted((c + s * 3.11, c + s * 4.36))
        for v in (3.12, 5.2, 7.08, 8.92):
            imposta(P, pl, a, b, v, dientes=v > 8)
        for k in range(3):
            e = box(a + .1 + k * .37, 9.08, a + .4 + k * .37, 9.48); relieve(TI, pl, e, 0, .02, 0xe6f2e2)
        rect(L, pl, a, 9.6, b, 9.75, .02, LADRILLO2); alero(P, pl, a, b, HW, .4); almenas(P, pl, a, b, HW + .22, 3)
        # cartelera sin marcas
        e = c + s * 2.6; pl.caja(P['madera'], e - .2, .62, 0, e + .2, 1.7, .03, 0xd8d2c0); pl.caja(P['liso'], e - .17, .66, .03, e + .17, 1.66, .035, 0xb3222a)
    muro = box(0, 0, 2 * W, 10).difference(unary_union(H)); plana(L, pl, muro, 0, LADRILLO)
    for u0, u1 in ((0, c - 1.45), (c + 1.45, 2 * W)):
        pl.caja(P['granito'], u0, 0, 0, u1, .5, .07, PIEDRA)
    # faroles de pared
    for u in (c - 2.95, c + 2.95, c - 5.1, c + 5.1):
        for d in (-.12, .12):
            a = pl.P(u, 2.1, 0); b = pl.P(u + d, 2.0, .3); P['liso'].liston(a, b, .025, .025, HIERRO); P['liso'].torno([(.03, 0), (.075, .05), (.06, .16), (.02, .2)], 7, tuple(b + np.array([0, -.2, 0])), 0xd9d6c4)
    # costados y espalda
    for a, b in (((-W, ZF), (-W, ZB)), ((W, ZB), (W, ZF))):
        q = pared_con_vanos(P, a, b, 10, [1.95, 3.25] if a[0] > 0 else [(ZB - ZF) - 1.95, (ZB - ZF) - 3.25]); alero(P, q, 0, q.L, HW, .4); almenas(P, q, .1, q.L - .1, HW + .22, 10)
    q = C.Plano((-W, ZB), (W, ZB)); rect(L, q, 0, 8.8, 2 * W, 10, 0, LADRILLO); almenas(P, q, .1, 2 * W - .1, 9.98, 20); rect(L, q, W - 2.2, 10, W + 2.2, 10.7, -.6, LADRILLO); almenas(P, q, W - 2.2, W + 2.2, 10.7, 8, -.6)
    P['revoco'].cara([(-W, 9.6, ZB), (W, 9.6, ZB), (W, 9.6, ZF), (-W, 9.6, ZF)], C.color(0x9b9a95)); P['teja'].caja(-1.9, 9.6, ZF + .5, 1.9, 10.6, ZB - .7, TEJA)
    for s in (-1, 1):                                            # torres de esquina
        caja_torre(P, s * (W - .82), ZF + .82, 1.64, 1.64, 9.0, 11.35, sale=.42)
        f = C.Plano((s * W if s > 0 else -W + 1.64, ZF), (W - 1.64 if s > 0 else -W, ZF)); m = f.L / 2
        for v0, v1 in ((7.5, 8.75),):
            for d in (-.24, .24):
                e = C.F.ojiva(m + d, v0, .34, v0 + .55, .3); plana(L, f, e, .012, C.color(LADRILLO2, .8)); relieve(L, f, e.buffer(.045).difference(e), 0, .05, LADRILLO)
            rect(TI, f, m - .48, 8.5, m + .48, 8.84, .014, BLANCO2)
        from shapely.geometry import Point
        cu = unary_union([Point(m + .13 * math.cos(k * math.pi / 2), 6.2 + .13 * math.sin(k * math.pi / 2)).buffer(.17, 6) for k in range(4)]); relieve(TI, f, cu, 0, .03, BLANCO2); relieve(L, f, cu.buffer(.05).difference(cu), 0, .06, LADRILLO2)
        for v in (3.12, 5.2, 7.08):
            imposta(P, f, 0, f.L, v, dientes=False)
        # mástil
        P['liso'].tubo([(s * (W - .82), 11.5, ZF + .82), (s * (W - .82), 14.2, ZF + .82)], .035, .018, 6, 0xdfe3e2); C.DATOS['banderas'].append(C.r2(s * (W - .82), 14.1, ZF + .82))
    P['liso'].tubo([(0, 12.5, ZF + .2), (0, 15.8, ZF + .2)], .045, .02, 6, 0xdfe3e2); C.DATOS['banderas'].insert(0, C.r2(0, 15.7, ZF + .2))
    # testero entre la puerta y la bóveda: por encima no se ve el graderío
    bov = Polygon([(c - 1.35, -.1), (c + 1.35, -.1), *[(c + 1.33 * math.cos(q), 1.95 + 1.82 * math.sin(q)) for q in np.linspace(0, math.pi, 17)]]); plana(L, pl, box(c - 1.9, 0, c + 1.9, 4.4).difference(bov), -.74, LADRILLO2)
    C.nodo('vis_alto_puerta', P)
    # ---------- túnel ----------
    z0, z1 = ZF + .02, C.CZ - math.sqrt(C_R(11) ** 2 - 1.65 ** 2) + .02; x = T.TUNEL[2] - .15
    B = C.Pieza(); t = np.linspace(0, math.pi, 13); n = 8; Z = np.linspace(z0, z1, n + 1)
    for a, b in zip(t, t[1:]):
        for za, zb in zip(Z, Z[1:]):
            q = [(x * math.cos(a), 1.95 + 1.85 * math.sin(a), za), (x * math.cos(b), 1.95 + 1.85 * math.sin(b), za), (x * math.cos(b), 1.95 + 1.85 * math.sin(b), zb), (x * math.cos(a), 1.95 + 1.85 * math.sin(a), zb)]
            B['revoco'].cara(q[::-1] if np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0]))[1] > 0 else q, C.color(0xcaa77c), uv=[(za / 2.2, a), (za / 2.2, b), (zb / 2.2, b), (zb / 2.2, a)])
    for z in np.linspace(z0 + 1.2, z1 - .6, 5):                 # fajones de ladrillo
        for a, b in zip(t, t[1:]):
            B['ladrillo'].liston((x * math.cos(a) * .98, 1.95 + 1.82 * math.sin(a), z), (x * math.cos(b) * .98, 1.95 + 1.82 * math.sin(b), z), .22, .07, LADRILLO, arriba=(0, 0, 1), tapas=False)
    C.nodo('nocast_ceil_tunel', B)
    for s in (-1, 1):
        W_ = C.Pieza(); pl = C.Plano((x, z0), (x, z1)) if s > 0 else C.Plano((-x, z1), (-x, z0))
        rect(W_['ladrillo'], pl, 0, .62, pl.L, 1.95, 0, LADRILLO); rect(W_['azulejo'], pl, 0, .5, pl.L, .62, .01, BLANCO2); rect(W_['granito'], pl, 0, 0, pl.L, .5, .012, PIEDRA)
        for u in np.linspace(1.2, pl.L - .6, 5):
            pl.caja(W_['ladrillo'], u - .11, .5, 0, u + .11, 1.95, .04, LADRILLO)
        C.nodo(f'vis_wall_tunel{(s + 1) // 2}', W_, dict(seg=C.r2(s * T.TUNEL[2], z0, s * T.TUNEL[2], z1), h=3.6, g=.4, f=[-s, 0]))


def C_R(i):
    return fila(i)[0]


def construye():
    en = lambda bs: [(C.CX, 0, C.CZ, -math.radians(b), 1) for b in bs]
    todos = [18 * i for i in range(SECT)]; corto = lambda b: (b + 180) % 360 - 180
    especial = {0, 180, 144, 216}
    C.nodo('vis_alto_arcos', arqueria(), en=en(todos), gpu=True, sueltos=[9, 10, 11])      # solo los del sur pueden tapar la salida
    C.nodo('vis_alto_grada', graderio(), en=en([b for b in todos if b not in especial]))
    C.nodo('vis_alto_grada_norte', graderio(1.65, 11, False, 'tunel'), en=en([0]))
    C.nodo('vis_alto_grada_sur', graderio(1.75, 5, True, 'toriles'), en=en([180]))
    C.nodo('vis_alto_grada_puerta', graderio(.95, 5, True, 'madera'), en=en([144, 216]))
    # la galería baja va de torre grande a torre grande, por delante (catastro); en el centro la tapa la Puerta Grande
    C.nodo('vis_anillo', anillo(True), en=en([b for b in todos if 0 < abs(corto(b)) < 105]), gpu=True)
    C.nodo('vis_detras', anillo(False), en=en([b for b in todos if abs(corto(b)) > 105]), gpu=True)
    torres(); palco(); puerta_grande()
    # asientos para el público: más gente a la sombra (este)
    rnd = np.random.default_rng(12)
    for i in range(1, FILAS):
        r, y = fila(i)
        for a in np.arange(0, 360, math.degrees(.3 / r)):
            b = a + rnd.uniform(-.3, .3); d = abs(corto(b)); s = abs((b + 9) % 18 - 9)
            if (d < 9.5 and i < 9) or (abs(d - 180) < 8 and i < 6) or (abs(d - 144) < 5 and i < 6) or (s < 2.2 and 10 <= i <= 15) or 3.6 < s < 5.4 or s > 8.5:
                continue
            if rnd.random() < (.95 if 20 < b % 360 < 165 else .62) * (.8 if i > 9 else 1):
                x, z = C.polar(r + .15, b); C.DATOS['publico'].append([round(x, 2), round(y, 2), round(z, 2), round(math.atan2(C.CX - x, C.CZ - z), 2)])
