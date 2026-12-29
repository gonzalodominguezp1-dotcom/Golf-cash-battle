"""La ciudad del Salón Arcade, según la planta 02-DOCS/attachments/salon-arcade/8.webp: máquinas, edificios, calles y río.

Solo geometría (piezas.py): build_arcade.py la ilumina y la exporta. G: mallas por finura del mapa de luz
(heroe, edif, suelo, lejos), cromo (raíles) y vidrio. VIDA: lo que mueve el motor (src/game/render/assets/ciudadArcade.js).
"""
import math
import random

import numpy as np

from piezas import TAU, YO, Malla, Marco, boton, curva, mando, recreativa, unit

SUELO = -16.0
GIRO = math.radians(42)                       # las calles van en diagonal
MANZANA, CALLE = 11.4, 5.6
G = {k: Malla() for k in ('campo', 'heroe', 'edif', 'suelo', 'lejos', 'cromo', 'vidrio', 'garra', 'rio', 'cascada', 'coche')}
VIDA = {'vias': [], 'rio': None, 'cascada': None, 'coches': []}
rnd = random.Random(77)
OCUPA = []                                    # (x, z, r): sitios de las piezas grandes
CIUDAD = Marco((0, SUELO, 0), GIRO)


def ocupa(x, z, r):
    OCUPA.append((x, z, r))


# ---------- río ----------
# del nordeste, por detrás del pinball, bajo los dos vacíos y al sur
RIO = curva([(20, 0, -78), (13, 0, -60), (3, 0, -47), (5.0, 0, -35), (0.5, 0, -26), (-3.2, 0, -18), (-7.6, 0, -11), (-5.2, 0, -4.4), (-2.6, 0, 0.0), (-2.7, 0, 4.6), (0.3, 0, 9.5), (1.6, 0, 14.5), (-0.6, 0, 20.5), (-4.4, 0, 26.5), (-5.8, 0, 33), (-4.6, 0, 41), (0.5, 0, 50), (7, 0, 62), (10, 0, 80)], 1.0)
Y_RIO = SUELO + 0.55


def ancho_rio(p):
    d = math.hypot(p[0] + 7.9, p[2] + 10.2)
    return 2.25 + 1.4 * math.exp(-(d / 5.5) ** 2)


T_RIO = unit(np.gradient(RIO, axis=0))
N_RIO = np.stack([-T_RIO[:, 2], 0 * T_RIO[:, 0], T_RIO[:, 0]], 1)     # a la derecha de la corriente
S_RIO = np.r_[0, np.cumsum(np.linalg.norm(np.diff(RIO, axis=0), axis=1))]
W_RIO = np.array([ancho_rio(p) for p in RIO])


def lejos_del_rio(x, z):
    d = np.hypot(RIO[:, 0] - x, RIO[:, 2] - z)
    i = int(np.argmin(d))
    return float(d[i] - W_RIO[i])


def rio():
    g, REP = G['rio'], 4.2
    y = np.array([0, 1.0, 0])
    for i in range(len(RIO) - 1):
        F = []
        for k in (-1, 0, 1):
            alza = y * (Y_RIO + (0.16 if k == 0 else 0))
            F.append([RIO[j] + N_RIO[j] * W_RIO[j] * k + alza for j in (i, i + 1)])
        for k in (0, 1):
            a, b = F[k], F[k + 1]                                  # izquierda -> derecha de la corriente
            u = lambda j, q: ((q - 1) * W_RIO[j] / REP + 0.5, S_RIO[j] / REP)
            g.mete([b[0], b[1], a[1], a[0]], [(0, 1, 2, 3)], [[u(i, k + 1), u(i + 1, k + 1), u(i + 1, k), u(i, k)]], True)
        # orillas: bordillo de losas
        for s in (-1, 1):
            q = [(RIO[j] + N_RIO[j] * (W_RIO[j] - 0.12) * s, RIO[j] + N_RIO[j] * (W_RIO[j] + 0.75) * s, RIO[j] + N_RIO[j] * (W_RIO[j] + 0.95) * s) for j in (i, i + 1)]
            h = lambda p, yy: p + y * yy
            top, pie = SUELO + 0.95, SUELO
            for a, b, c in (([h(q[0][0], Y_RIO - 0.2), h(q[1][0], Y_RIO - 0.2)], [h(q[0][0], top), h(q[1][0], top)], 'hormigon'), ([h(q[0][0], top), h(q[1][0], top)], [h(q[0][1], top), h(q[1][1], top)], 'canto_osc'), ([h(q[0][1], top), h(q[1][1], top)], [h(q[0][2], pie), h(q[1][2], pie)], 'acera')):
                p = [a[0], a[1], b[1], b[0]]
                G['suelo'].cara(YO, p if s > 0 else p[::-1], c)
    VIDA['rio'] = {'eje': [[round(float(v), 2) for v in (p[0], p[2], w)] for p, w in zip(RIO[::2], W_RIO[::2])], 'y': Y_RIO + 0.2, 'rep': REP}


# ---------- pinball ----------
PX, PZ, PG = -14.6, -20.6, math.radians(27)
PIN = Marco((PX, 0.9, PZ), PG)


def pinball():
    g, M = G['heroe'], PIN
    ocupa(PX, PZ, 7.2)
    W, F, B = 3.6, 5.4, -5.4                      # semiancho, frente y fondo
    yt = lambda z: 0.45 + (F - z) * 0.235         # borde de arriba, en cuesta
    fd = -4.9
    for s in (-1, 1):                             # costados con su dibujo
        x = s * W
        p = [(x, fd, F), (x, fd + 0.9, B), (x, yt(B), B), (x, yt(F), F)]
        p = p if s > 0 else [p[1], p[0], p[3], p[2]]
        n = 4
        for i in range(n):
            q = [np.array(v, float) for v in p]
            L = lambda a, b, t: a * (1 - t) + b * t
            t0, t1 = i / n, (i + 1) / n
            u0, u1 = (t0, t1) if s > 0 else (1 - t0, 1 - t1)
            g.cara(M, [L(q[0], q[1], t0), L(q[0], q[1], t1), L(q[3], q[2], t1), L(q[3], q[2], t0)], 'lado_pin', (u0, 0, u1, 1))
    g.cara(M, [(-W, fd, F), (W, fd, F), (W, yt(F), F), (-W, yt(F), F)], 'frente_pin')
    g.cara(M, [(W, fd + 0.9, B), (-W, fd + 0.9, B), (-W, yt(B), B), (W, yt(B), B)], 'mueble')
    g.cara(M, [(-W, fd, F), (-W, fd + 0.9, B), (W, fd + 0.9, B), (W, fd, F)], 'carbon')
    # tablero hundido con sus paredes
    w, h = W - 0.28, 0.95
    z0, z1 = F - 0.45, B + 0.2
    n = 6
    for i in range(n):
        a, b = z0 + (z1 - z0) * i / n, z0 + (z1 - z0) * (i + 1) / n
        for k in range(3):
            xa, xb = -w + 2 * w * k / 3, -w + 2 * w * (k + 1) / 3
            g.cara(M, [(xa, yt(a) - h, a), (xb, yt(a) - h, a), (xb, yt(b) - h, b), (xa, yt(b) - h, b)], 'tablero_pin', (k / 3, i / n, (k + 1) / 3, (i + 1) / n))
        g.cara(M, [(-w, yt(a) - h, a), (-w, yt(b) - h, b), (-w, yt(b), b), (-w, yt(a), a)], 'purpura')
        g.cara(M, [(w, yt(b) - h, b), (w, yt(a) - h, a), (w, yt(a), a), (w, yt(b), b)], 'purpura')
    g.cara(M, [(w, yt(z0) - h, z0), (-w, yt(z0) - h, z0), (-w, yt(z0), z0), (w, yt(z0), z0)], 'purpura')
    # molduras de metal
    inc = math.atan(0.235)
    for s in (-1, 1):
        R = M.por((s * (W - 0.12), yt(0), 0), rx=inc)
        g.caja(R, (-0.24, -0.05, B / math.cos(inc)), (0.24, 0.16, F / math.cos(inc)), 'metal', 0.05, 'acero')
    g.caja(M.por((0, yt(F), F - 0.2)), (-W - 0.12, -0.22, -0.32), (W + 0.12, 0.2, 0.34), 'acero', 0.08, 'canto')
    T = lambda x, z: M.por((x, yt(z) - h, z), rx=inc)
    # setas, guías, triángulos y palas
    for x, z, c, l in ((-1.35, -2.3, 'magenta', 'n_rosa'), (0.45, -3.2, 'pel_crema', 'n_calido'), (-0.1, -1.5, 'turquesa', 'n_cian')):
        t = T(x, z)
        g.torno(t, [(0.72, 0), (0.66, 0.1), (0.5, 0.12), (0.5, 0.42)], 14, ['acero', 'acero', l], liso=False)
        g.torno(t, [(0.5, 0.42), (0.78, 0.46), (0.76, 0.62), (0.42, 0.74)], 14, c, tapa=l)
    for q in ([(-2.6, 1.0), (-2.75, -1.0), (-2.7, -3.0), (-1.9, -4.3), (-0.4, -4.7), (0.6, -4.6)], [(1.3, -4.5), (2.2, -3.7), (2.5, -2.4), (2.45, -0.4), (2.3, 0.6)]):
        c = curva([(a, 0, b) for a, b in q], 0.6)
        P = np.array([T(a, b)(np.zeros((1, 3)))[0] for a, _, b in c])
        up = T(0, 0)(np.array([[0, 0.5, 0]]))[0] - T(0, 0)(np.zeros((1, 3)))[0]
        for a, b in zip(P, P[1:]):
            g.cara(YO, [a, b, b + up, a + up], 'metal')
            g.cara(YO, [b, a, a + up, b + up], 'metal')
        g.tubo(P + up, 0.055, 5, 'acero')
    for s in (-1, 1):
        t = T(s * 1.75, 1.6)
        q = [(0, -0.75), (0.0, 0.55), (s * -0.75, 0.95)]
        q = q if s < 0 else q[::-1]
        g.cara(t, [(x, 0.4, z) for x, z in q][::-1], 'pel_lila')
        for (ax, az), (bx, bz) in zip(q, q[1:] + q[:1]):
            g.cara(t, [(ax, 0, az), (ax, 0.4, az), (bx, 0.4, bz), (bx, 0, bz)][::-1], 'n_rosa')
            g.cara(t, [(ax, 0, az), (ax, 0.4, az), (bx, 0.4, bz), (bx, 0, bz)], 'n_rosa')
        f = T(s * 1.45, 3.35).por(ry=s * math.radians(28))
        g.caja(f, (min(0, -s * 1.25), 0.05, -0.15), (max(0, -s * 1.25), 0.36, 0.15), 'blanco', 0.07, 'n_rosa')
        g.torno(f, [(0.2, 0.36), (0.2, 0.42)], 8, 'acero', tapa='acero')
    # puerta de monedas y boca de la cascada
    g.caja(M, (-1.75, -3.95, F), (1.75, -0.65, F + 0.14), 'metal_osc', 0.06, 'canto_osc', sin=('mz',), pz='puerta_pin')
    y0, y1, xb = -3.7, -2.35, 1.25
    zb = F + 0.15
    g.cara(M, [(-xb, y0, zb), (xb, y0, zb), (xb, y1, zb), (-xb, y1, zb)], 'negro')
    for a, b in (((-xb - 0.2, y1, F), (xb + 0.2, y1 + 0.2, F + 0.42)), ((-xb - 0.2, y0 - 0.2, F), (xb + 0.2, y0, F + 0.42)), ((-xb - 0.2, y0, F), (-xb, y1, F + 0.42)), ((xb, y0, F), (xb + 0.2, y1, F + 0.42))):
        g.caja(M, a, b, 'acero', 0.03, 'canto')
    boton(g, M.por((-2.75, -0.55, F), rx=math.pi / 2), 0.26, 'n_coral_luz', 10)
    g.caja(M, (2.45, -1.0, F), (3.25, -0.2, F + 0.12), 'metal', 0.04)
    g.torno(M.por((2.85, -0.6, F + 0.1), rx=math.pi / 2), [(0.16, 0), (0.16, 0.45), (0.3, 0.5), (0.3, 0.72), (0.16, 0.8)], 10, 'acero', tapa='acero')
    for s in (-1, 1):
        boton(g, M.por((s * W, -0.55, F - 0.9), rz=-s * math.pi / 2), 0.24, 'rojo', 10)
    # aro de neón por donde entra el raíl
    g.torno(M.por((-W - 0.01, -1.55, -0.2), rz=math.pi / 2), [(1.05, 0), (1.05, 0.12), (0.82, 0.12)], 20, ['n_violeta', 'n_violeta'], tapa='negro')
    # patas
    for sx in (-1, 1):
        for z, yy in ((F - 0.35, -2.9), (B + 0.45, -1.4)):
            a = M(np.array([[sx * (W - 0.02), yy, z]]))[0]
            b = M(np.array([[sx * (W + 0.45), SUELO - 0.4, z + (0.45 if z > 0 else -0.45)]]))[0]
            g.viga(a, b, 0.62, 'metal', 0.62)
            g.caja(Marco((b[0], SUELO, b[2]), PG), (-0.75, 0, -0.75), (0.75, 0.5, 0.75), 'metal_osc', 0.08, sin=('my',))
            for k in (0.25, 0.9, 1.55):
                g.bola(M, (sx * (W + 0.32), yy - k + 1.4, z), 0.14, 'acero', 6, 4)
    # cabezal
    C = M.por((0, yt(B) - 0.2, B - 0.2), rx=-0.05)
    w, hh = 4.05, 8.3
    g.caja(C, (-w, 0, -1.7), (w, hh, 0.2), 'mueble2', 0.16, 'canto_osc', sin=('pz',), mx='lado_2', px='lado_2')
    e = 0.42
    zf, zi = 0.2, 0.0
    m = [(-w + 0.16, 0.16), (w - 0.16, hh - 0.16)]
    i = [(-w + e, e), (w - e, hh - e)]
    for p in ([(m[0][0], m[0][1], zf), (m[1][0], m[0][1], zf), (i[1][0], i[0][1], zf), (i[0][0], i[0][1], zf)], [(i[0][0], i[1][1], zf), (i[1][0], i[1][1], zf), (m[1][0], m[1][1], zf), (m[0][0], m[1][1], zf)],
              [(m[0][0], m[0][1], zf), (i[0][0], i[0][1], zf), (i[0][0], i[1][1], zf), (m[0][0], m[1][1], zf)], [(i[1][0], i[0][1], zf), (m[1][0], m[0][1], zf), (m[1][0], m[1][1], zf), (i[1][0], i[1][1], zf)]):
        g.cara(C, p, 'mueble2')
    yc = 2.75                                       # debajo, altavoces y marcador; encima, el cristal
    g.cara(C, [(i[0][0], i[0][1], zi), (i[1][0], i[0][1], zi), (i[1][0], yc, zi), (i[0][0], yc, zi)], 'carbon')
    g.caja(C, (i[0][0], yc - 0.12, zi), (i[1][0], yc + 0.12, zf), 'mueble2', 0.03, 'canto_osc', sin=('mz',))
    g.cara(C, [(i[0][0], yc + 0.12, zi + 0.02), (i[1][0], yc + 0.12, zi + 0.02), (i[1][0], i[1][1], zi + 0.02), (i[0][0], i[1][1], zi + 0.02)], 'cristal_pin')
    g.caja(C, (-1.75, 0.95, zi), (1.75, 2.2, zi + 0.12), 'metal_osc', 0.05, sin=('mz',))
    g.cara(C, [(-1.6, 1.1, zi + 0.13), (1.6, 1.1, zi + 0.13), (1.6, 2.05, zi + 0.13), (-1.6, 2.05, zi + 0.13)], 'puntos_pin')
    for s in (-1, 1):
        t = C.por((s * 2.7, 1.58, zi), rx=math.pi / 2)
        g.torno(t, [(0.78, 0), (0.78, 0.12), (0.62, 0.12)], 20, ['n_cian', 'n_cian'], tapa='noche_osc')
    # isla donde pisa
    I = Marco((PX - 0.6, SUELO, PZ - 1.0), PG)
    G['suelo'].torno(I, [(8.9, 0), (8.9, 0.45), (8.6, 0.6)], 40, 'canto_osc', tapa='hormigon')
    boca = M(np.array([[0, (y0 + y1) / 2 - 0.3, zb + 0.25]]))[0]
    return boca, M(np.array([[1.0, 0, 0]]))[0] - M(np.zeros((1, 3)))[0]


def cascada(boca, lado):
    """Lámina que sale de la boca y cae al río en parábola, con bastante arco para verse por el vacío del norte."""
    g = G['cascada']
    fin = np.array([-8.6, Y_RIO + 0.1, -9.6])
    n = 22
    t = np.linspace(0, 1, n + 1)
    P = np.stack([boca[0] + (fin[0] - boca[0]) * t, boca[1] + (fin[1] - boca[1]) * t ** 1.9, boca[2] + (fin[2] - boca[2]) * t], 1)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    REP = 7.5
    for capa, (ab, cae, u0) in enumerate(((1.0, 0.0, 0.0), (0.72, 0.34, 0.27))):
        w = 1.12 + 0.75 * t
        Q = P + np.array([0, cae, 0]) * np.sin(t * math.pi)[:, None]
        m = 4
        for i in range(n):
            for k in range(m):
                pt = lambda j, q: Q[j] + lado * w[j] * ab * (q / m * 2 - 1) - np.array([0, 0.28 * ((q / m * 2 - 1) ** 2), 0]) * t[j]
                uv = lambda j, q: (q / m, s[j] / REP + u0)           # el motor suma a la V de glTF: la corriente va hacia s creciente
                g.mete([pt(i + 1, k), pt(i + 1, k + 1), pt(i, k + 1), pt(i, k)], [(0, 1, 2, 3)], [[uv(i + 1, k), uv(i + 1, k + 1), uv(i, k + 1), uv(i, k)]], True)
    VIDA['cascada'] = {'boca': [round(float(v), 2) for v in boca], 'fin': [round(float(v), 2) for v in fin], 'lado': [round(float(v), 3) for v in lado], 'exp': 1.9, 'ancho': [1.05, 1.7]}


# ---------- tiras de neón y remates ----------
def neon_h(g, M, x0, x1, z0, z1, y, c, a=0.10, lados='pz mz px mx'):
    """Tira de luz alrededor de una caja, a la altura y."""
    e = 0.07
    if 'pz' in lados:
        g.caja(M, (x0 - e, y - a, z1), (x1 + e, y + a, z1 + e), c, sin=('mz',))
    if 'mz' in lados:
        g.caja(M, (x0 - e, y - a, z0 - e), (x1 + e, y + a, z0), c, sin=('pz',))
    if 'px' in lados:
        g.caja(M, (x1, y - a, z0 - e), (x1 + e, y + a, z1 + e), c, sin=('mx',))
    if 'mx' in lados:
        g.caja(M, (x0 - e, y - a, z0 - e), (x0, y + a, z1 + e), c, sin=('px',))


def neon_v(g, M, x, z, y0, y1, c, eje='z', r=0.07):
    """Tubo vertical pegado a una cara."""
    d = (r, r * 1.3) if eje == 'z' else (r * 1.3, r)
    g.caja(M, (x - d[0], y0, z - d[1]), (x + d[0], y1, z + d[1]), c, sin=('my',))


def azotea(g, M, x0, x1, z0, z1, y, cosas=3, borde=0.3, alto=0.42, celda='azotea', antena=0.0, neon=None):
    """Pretil, suelo de losas y aparatos."""
    b = borde
    for p, q, s in (((x0, z0), (x1, z0 + b), 'mz'), ((x0, z1 - b), (x1, z1), 'pz'), ((x0, z0 + b), (x0 + b, z1 - b), 'mx'), ((x1 - b, z0 + b), (x1, z1 - b), 'px')):
        g.caja(M, (p[0], y - 0.05, p[1]), (q[0], y + alto, q[1]), 'tejado2', py='canto_osc', sin=('my',) + (('mz', 'pz') if s in ('mx', 'px') else ()))
    n = max(1, round((x1 - x0) / 5)), max(1, round((z1 - z0) / 5))
    X, Z = np.linspace(x0 + b, x1 - b, n[0] + 1), np.linspace(z0 + b, z1 - b, n[1] + 1)
    for i in range(n[0]):
        for k in range(n[1]):
            g.cara(M, [(X[i], y, Z[k + 1]), (X[i + 1], y, Z[k + 1]), (X[i + 1], y, Z[k]), (X[i], y, Z[k])], celda)
    if neon:
        neon_h(g, M, x0, x1, z0, z1, y + alto - 0.16, neon)
    puestos = []
    for _ in range(cosas * 6):
        if len(puestos) >= cosas:
            break
        w, d, h = rnd.uniform(0.6, 1.7), rnd.uniform(0.6, 1.5), rnd.uniform(0.25, 0.8)
        x, z = rnd.uniform(x0 + b + w, x1 - b - w) if x1 - x0 > 2 * (b + w) else (x0 + x1) / 2, rnd.uniform(z0 + b + d, z1 - b - d) if z1 - z0 > 2 * (b + d) else (z0 + z1) / 2
        if any(abs(x - a) < (w + p) * 0.62 and abs(z - c) < (d + q) * 0.62 for a, c, p, q in puestos):
            continue
        puestos.append((x, z, w, d))
        g.caja(M, (x - w / 2, y, z - d / 2), (x + w / 2, y + h, z + d / 2), 'tejado2', 0.05, 'canto_osc', sin=('my',), pz='rejilla')
    if antena:
        x, z = (x0 + x1) / 2, (z0 + z1) / 2
        g.torno(M.por((x, y, z)), [(0.13, 0), (0.05, antena)], 5, 'metal')
        g.bola(M, (x, y + antena, z), 0.17, 'n_rojo_luz', 6, 4)


def cuerpo(g, M, x0, x1, z0, z1, y0, y1, f, tw=4.0, th=4.0):
    varia = (lambda: rnd.choice(f)) if isinstance(f, (list, tuple)) else None
    c = f if isinstance(f, str) else f[0]
    for p in ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
              [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)]):
        g.pared(M, p, c, tw, th, varia)


# ---------- torre del joystick ----------
def joystick():
    g = G['heroe']
    M = Marco((-22.6, 0, -2.8), GIRO)
    ocupa(-22.6, -2.8, 5.4)
    w, t = 3.0, -3.0
    cuerpo(g, M, -w, w, -w, w, SUELO, t, 'fach_torre2', 3.0, 3.4)
    for s in (-1.6, -0.75, 0.75, 1.6):
        neon_v(g, M, s, w + 0.04, SUELO + 2.4, t - 0.7, 'n_rosa')
        neon_v(g, M, -w - 0.04, s, SUELO + 2.4, t - 0.7, 'n_cian', 'x')
        neon_v(g, M, w + 0.04, s, SUELO + 2.4, t - 0.7, 'n_violeta', 'x')
    g.caja(M, (-w - 0.5, SUELO, -w - 0.5), (w + 0.5, SUELO + 1.5, w + 0.5), 'mueble', 0.12, sin=('my',))
    neon_h(g, M, -w - 0.5, w + 0.5, -w - 0.5, w + 0.5, SUELO + 1.25, 'n_cian')
    g.caja(M, (-w * 0.86, t, -w * 0.86), (w * 0.86, t + 0.6, w * 0.86), 'carbon')
    q = w + 0.55
    g.caja(M, (-q, t + 0.5, -q), (q, t + 2.0, q), 'mueble', 0.3, 'canto_osc')
    g.caja(M, (-q + 0.15, t + 1.95, -q + 0.15), (q - 0.15, t + 2.3, q - 0.15), 'negro')
    g.caja(M, (-q, t + 2.2, -q), (q, t + 3.9, q), 'mueble2', 0.34, 'canto_osc')
    y = t + 3.9
    g.torno(M.por((0, y, 0)), [(1.75, 0), (1.6, 0.16), (1.2, 0.2), (1.1, 0.42), (0.55, 0.62)], 20, ['negro', 'metal_osc', 'metal_osc', 'metal_osc'], tapa='negro')
    g.torno(M.por((0, y, 0)), [(0.34, 0.5), (0.34, 3.6)], 10, 'acero')
    g.bola(M, (0, y + 4.55, 0), 1.45, 'b_rojo', 28, 18)
    for x, z, c in ((-2.4, 2.4, 'rojo'), (2.4, 2.4, 'rojo'), (2.4, -2.4, 'mueble'), (-2.4, -2.4, 'mueble')):
        boton(g, M.por((x, y, z)), 0.5, c, 14, 'metal_osc')


# ---------- máquina de la garra ----------
def garra():
    g = G['heroe']
    M = Marco((23.8, 0, -4.6), GIRO - math.pi / 2, esc=0.94)     # el frente mira al suroeste, hacia el campo
    ocupa(23.8, -4.6, 6.8)
    w, p = 3.5, -3.6
    # zócalo, edificio y mandos
    cuerpo(g, M, -w - 0.6, w + 0.6, -w - 0.6, w + 0.6, SUELO / 0.94, -10.2, ['circuito', 'fach_poca', 'fach_mix'], 4.2, 2.9)
    g.caja(M, (-w - 0.75, -10.2, -w - 0.75), (w + 0.75, -9.8, w + 0.75), 'metal', 0.08)
    g.caja(M, (-w, -9.8, -w), (w, p, w), 'mueble', 0.12, 'canto_osc', sin=('my',))
    g.caja(M, (0.3, -8.6, w), (w - 0.4, -5.0, w + 0.07), 'mueble2', 0.05, sin=('mz',))
    g.caja(M, (-w, -9.8, w), (0.2, -5.4, w + 2.4), 'mueble2', 0.14, 'canto_osc', sin=('my', 'mz'))
    T = M.por((-1.65, -5.4, w + 1.2))
    mando(g, T.por((-0.95, 0, 0.1)), 0.32, 0.72, 'rojo')
    boton(g, T.por((0.1, 0, 0.1)), 0.3, 'rojo', 12)
    boton(g, T.por((1.05, 0, 0.1)), 0.3, 'azul', 12)
    z = w + 2.41
    g.cara(M, [(-2.75, -9.0, z), (-1.0, -9.0, z), (-1.0, -6.7, z), (-2.75, -6.7, z)], 'negro')
    for a, b in (((-2.95, -9.2), (-0.8, -9.0)), ((-2.95, -6.7), (-0.8, -6.5)), ((-2.95, -9.0), (-2.75, -6.7)), ((-1.0, -9.0), (-0.8, -6.7))):
        g.caja(M, (*a, z - 0.02), (*b, z + 0.12), 'metal', 0.03)
    g.caja(M, (0.75, -7.2, w), (2.35, -5.6, w + 0.9), 'mueble', 0.1, 'canto_osc', sin=('mz',))
    g.cara(M, [(1.05, -6.9, w + 0.91), (2.05, -6.9, w + 0.91), (2.05, -6.2, w + 0.91), (1.05, -6.2, w + 0.91)], 'n_coral_luz')
    for k in range(3):
        g.tubo(M(curva([(w + 0.1, -9.6 + 0 * k, -2 + k * 1.1), (w + 0.5, -10.2, -2 + k * 1.1), (w + 0.95, -11.2, -2 + k * 1.1), (w + 0.95, -14, -2 + k * 1.1)], 0.7)), 0.18, 7, 'metal')
    # urna
    t = 5.4
    q = 0.17
    for sx in (-1, 1):
        for sz in (-1, 1):
            g.caja(M, (sx * w - (q if sx > 0 else -0.0) - (0 if sx > 0 else 0), p, sz * w - (q if sz > 0 else 0)), (sx * w + (0 if sx > 0 else q), t, sz * w + (0 if sz > 0 else q)), 'metal', 0.03, 'acero', sin=('my', 'py'))
    for y in (p, t - 0.1):
        for a, b in (((-w, w - q), (w, w)), ((-w, -w), (w, -w + q)), ((-w, -w), (-w + q, w)), ((w - q, -w), (w, w))):
            g.caja(M, (a[0], y, a[1]), (b[0], y + 0.2, b[1]), 'metal', 0.03, 'acero')
    g.cara(M, [(-w, p + 0.05, w), (w, p + 0.05, w), (w, p + 0.05, -w), (-w, p + 0.05, -w)], 'mueble')
    v = G['vidrio']
    i = w - 0.05
    for a, b in (((-i, i), (i, i)), ((i, i), (i, -i)), ((i, -i), (-i, -i)), ((-i, -i), (-i, i))):
        v.cara(M, [(a[0], p, a[1]), (b[0], p, b[1]), (b[0], t, b[1]), (a[0], t, a[1])], 'blanco')
        e = lambda s, y: (a[0] + (b[0] - a[0]) * s, y, a[1] + (b[1] - a[1]) * s)       # reflejo en diagonal
        v.cara(M, [e(0.10, p + 0.3), e(0.32, p + 0.3), e(0.62, t - 0.3), e(0.40, t - 0.3)], 'blanco')
        v.cara(M, [e(0.38, p + 0.3), e(0.44, p + 0.3), e(0.74, t - 0.3), e(0.68, t - 0.3)], 'blanco')
    # techo con luz dentro
    g.cara(M, [(-w, t, -w), (w, t, -w), (w, t, w), (-w, t, w)], 'metal_osc')
    for s in (-1, 1):
        g.caja(M, (-w + 0.4, t - 0.2, s * (w - 0.55) - 0.12), (w - 0.4, t - 0.02, s * (w - 0.55) + 0.12), 'n_blanco_luz')
    r = w + 0.25
    g.caja(M, (-r, t + 0.05, -r), (r, t + 2.1, r), 'mueble2', 0.18, 'canto')
    for M2 in (M, M.por(ry=math.pi / 2), M.por(ry=math.pi), M.por(ry=-math.pi / 2)):
        g.cara(M2, [(-r + 0.5, t + 0.45, r + 0.02), (r - 0.5, t + 0.45, r + 0.02), (r - 0.5, t + 1.7, r + 0.02), (-r + 0.5, t + 1.7, r + 0.02)], 'marq_1')
    g.caja(M, (-1.3, t + 2.1, -1.0), (1.3, t + 2.5, 1.0), 'metal_osc', 0.08, sin=('my',))
    g.torno(M.por((0, t + 2.5, 0)), [(0.6, 0), (0.6, 0.12)], 12, 'metal', tapa='metal')
    # carro y bolas
    g.caja(M, (-w + 0.2, t - 0.55, 0.3), (w - 0.2, t - 0.35, 0.5), 'acero')
    g.caja(M, (-0.7, t - 1.15, -0.2), (0.7, t - 0.3, 1.0), 'metal', 0.08, 'acero')
    g.tubo(M(curva([(-2.6, t - 0.4, 0.3), (-2.7, t - 2.2, 0.2), (-1.9, t - 2.9, 0.3), (-1.1, t - 2.0, 0.4), (-0.6, t - 0.8, 0.4)], 0.5)), 0.07, 5, 'negro')
    R = 0.52
    cs = ['b_rosa', 'b_azul', 'b_verde', 'b_lila', 'b_crema', 'b_cian', 'b_coral', 'b_rosa', 'b_lila']
    B = []
    for y, n in ((p + 0.5, 34), (p + 1.25, 30), (p + 2.0, 20), (p + 2.7, 9), (p + 3.3, 3)):
        lim = (w - R - 0.12) * (1.0 if y < p + 1.5 else 0.82 if y < p + 2.4 else 0.55 if y < p + 3 else 0.3)
        for _ in range(n):
            for _ in range(40):
                x, zz = rnd.uniform(-lim, lim), rnd.uniform(-lim, lim)
                yy = y + rnd.uniform(-0.16, 0.16)
                if all((x - a) ** 2 + (yy - b) ** 2 + (zz - c) ** 2 > (1.62 * R) ** 2 for a, b, c in B):
                    B.append((x, yy, zz))
                    break
    for b in B:
        g.bola(M, b, R, rnd.choice(cs), 9, 6)
    # la garra, aparte: cuelga del carro y se mece
    k = G['garra']
    o = np.array([0, t - 1.15, 0.4])
    k.torno(M.por(o), [(0.05, -2.3), (0.05, 0)], 5, 'acero')
    k.torno(M.por(o + [0, -2.9, 0]), [(0.3, 0), (0.42, 0.1), (0.42, 0.45), (0.2, 0.62)], 10, 'acero', fondo='metal', tapa='metal')
    for i in range(4):
        N = M.por(o + [0, -2.8, 0], ry=TAU * i / 4 + 0.4)
        k.tubo(N(np.array([(0.25, 0.1, 0), (0.75, -0.25, 0), (0.92, -0.95, 0), (0.62, -1.6, 0), (0.2, -1.85, 0)])), 0.075, 5, 'acero', tapas=True)
    return M(o[None])[0]


# ---------- recreativas-rascacielos ----------
def mueble(x, z, ry, alto, pie, estilo, zocalo=None, detalle=2, g=None, neon_z='n_rosa', solar=True):
    """Mueble de `alto` m apoyado a la altura `pie`; zocalo: edificio debajo (celdas) o None."""
    g = g or G['heroe']
    e = alto / 1.235
    M = Marco((x, pie, z), ry)
    b = 0.62 * e
    if zocalo:
        cuerpo(g, M, -b, b, -b, b, SUELO - pie, -0.35, zocalo, 4.4, 3.4)
        g.caja(M, (-b - 0.15, -0.4, -b - 0.15), (b + 0.15, 0, b + 0.15), 'tejado', 0.06, 'canto_osc')
        neon_h(g, M, -b - 0.15, b + 0.15, -b - 0.15, b + 0.15, -0.2, neon_z, 0.09)
    else:
        for k, q in enumerate((0.16, 0.08)):
            g.caja(M, (-b - q * 2, -0.9 + k * 0.45, -b - q * 2), (b + q * 2, -0.45 + k * 0.45, b + q * 2), 'mueble', 0.05, 'canto_osc', sin=('my',))
            neon_h(g, M, -b - q * 2, b + q * 2, -b - q * 2, b + q * 2, -0.66 + k * 0.45, neon_z if k else 'n_cian', 0.07)
        cuerpo(g, M, -b - 0.2, b + 0.2, -b - 0.2, b + 0.2, SUELO - pie, -0.9, ['fach_poca', 'fach_mix'], 4.4, 3.4)
    recreativa(g, M.por(esc=e), detalle=detalle, **estilo)
    if solar:
        ocupa(x, z, b * 1.25 + 0.4)


def muebles():
    r = math.radians
    mueble(-16.0, -9.2, r(38), 6.2, -7.4, dict(neon='n_coral_luz', lado='lado_1', pan='pan_1', marq='marq_3', bola='coral', bot='pel_lila'), ['circuito', 'circuito'], neon_z='n_rosa')
    mueble(-19.6, 7.2, r(36), 7.4, -9.6, dict(neon='n_rosa', lado='lado_0', pan='pan_0', marq='marq_0', bola='rojo', bot='rojo'))
    mueble(-13.6, 5.2, r(30), 5.2, -10.6, dict(neon='mueble2', lado='lado_2', pan='pan_7', marq='marq_1', bola='mueble', bot='pel_lila'))
    mueble(-29.5, -15.5, r(35), 7.0, -5.5, dict(neon='mueble2', lado='lado_3', pan='pan_0', marq='marq_0', bola='mueble', bot='mueble'), ['fach_mix', 'fach_poca'])
    mueble(19.6, -16.2, r(-42), 6.4, -6.4, dict(neon='mueble2', lado='lado_1', pan='pan_0', marq='marq_4', bola='rojo', bot='azul'), ['fach_poca', 'fach_calida'], neon_z='n_cian')
    mueble(22.2, 9.0, r(-40), 7.2, -9.2, dict(neon='n_violeta', lado='lado_2', pan='pan_2', marq='marq_2', bola='mueble', bot='azul'), neon_z='n_rosa')
    mueble(18.6, 15.8, r(-46), 5.4, -11.4, dict(neon='n_verde_luz', lado='lado_3', pan='pan_4', marq='marq_0', bola='turquesa', bot='azul'))
    mueble(-2.6, -31.5, r(14), 5.0, -6.0, dict(neon='mueble2', lado='lado_0', pan='pan_0', marq='marq_4', bola='rojo', bot='mueble'), ['fach_poca', 'fach_mix'], detalle=1)
    mueble(33.0, -19.5, r(-35), 8.2, -6.0, dict(neon='mueble2', lado='lado_2', pan='pan_3', marq='marq_3', bola='mueble', bot='rojo'), ['fach_calida', 'fach_poca'], detalle=1)
    mueble(36.5, 1.5, r(-62), 6.4, -8.5, dict(neon='mueble2', lado='lado_3', pan='pan_6', marq='marq_1', bola='mueble', bot='rojo'), ['fach_mix'], detalle=1)
    mueble(-34.0, 2.0, r(60), 6.4, -9.0, dict(neon='n_violeta', lado='lado_1', pan='pan_5', marq='marq_2', bola='rojo', bot='azul'), ['fach_mix'], detalle=1)
    # caseta con pantalla (este de la planta)
    g = G['heroe']
    M = Marco((30.2, 0, 5.0), GIRO - math.pi / 2)
    ocupa(30.2, 5.0, 3.6)
    cuerpo(g, M, -2.4, 2.4, -2.4, 2.4, SUELO, -7.2, ['fach_rosa', 'fach_torre2'], 4.8, 2.9)
    for k in range(5):
        g.caja(M, (-2.6, -14.5 + k * 1.4, -2.6), (2.6, -14.2 + k * 1.4, 2.6), 'metal_osc', py='canto_osc')
    g.caja(M, (-2.7, -7.2, -2.7), (2.7, -6.7, 2.7), 'mueble', 0.08)
    neon_h(g, M, -2.7, 2.7, -2.7, 2.7, -6.95, 'n_cian', 0.1)
    g.caja(M, (-1.2, -6.7, -1.2), (1.2, -4.2, 0.7), 'mueble2', 0.2, 'canto_osc', sin=('my',))
    g.cara(M, [(-0.9, -6.2, 0.71), (0.9, -6.2, 0.71), (0.9, -4.7, 0.71), (-0.9, -4.7, 0.71)], 'pan_6')
    boton(g, M.por((-1.7, -6.7, 1.9)), 0.3, 'turquesa', 10)
    boton(g, M.por((1.4, -6.7, 1.9)), 0.3, 'rojo', 10)


# ---------- azoteas de mandos ----------
def cruceta(g, M, r):
    a = r * 0.36
    for q in ([(-a, 0, -r), (a, 0.34, -a)], [(-a, 0, a), (a, 0.34, r)], [(-r, 0, -a), (-a, 0.34, a)], [(a, 0, -a), (r, 0.34, a)]):
        g.caja(M, q[0], q[1], 'mueble2', 0.06, 'canto', sin=('my',))
    g.cara(M, [(-a, 0.34, a), (a, 0.34, a), (a, 0.34, -a), (-a, 0.34, -a)], 'mueble2')
    g.torno(M.por((0, 0.34, 0)), [(a * 0.7, 0), (a * 0.6, 0.05)], 14, 'canto_osc', tapa='mueble')
    for k in range(4):
        N = M.por((0, 0.345, 0), ry=k * math.pi / 2)
        g.cara(N, [(-0.16, 0, r * 0.62), (0.16, 0, r * 0.62), (0, 0, r * 0.84)][::1], 'negro')


def azoteas():
    g = G['heroe']

    def base(x, z, ry, w, d, y, neon, fach, lados='pz px mx mz'):
        M = Marco((x, y, z), ry)
        ocupa(x, z, max(w, d) * 1.1)
        cuerpo(g, M, -w, w, -d, d, SUELO - y, 0, fach, 4.4, 3.4)
        azotea(g, M, -w, w, -d, d, 0.0, 0, 0.42, 0.55)
        neon_h(g, M, -w, w, -d, d, 0.22, neon, 0.11, lados)
        # celosía bajo el borde
        for s in (-1, 1):
            for k in range(int(w * 2 / 2.2)):
                a = -w + 0.2 + k * 2.2
                g.viga(M(np.array([[a, -0.35, s * d + s * 0.1]]))[0], M(np.array([[a + 1.1, -1.6, s * d + s * 0.1]]))[0], 0.12, 'metal_osc')
                g.viga(M(np.array([[a + 1.1, -1.6, s * d + s * 0.1]]))[0], M(np.array([[a + 2.2, -0.35, s * d + s * 0.1]]))[0], 0.12, 'metal_osc')
            g.caja(M, (-w, -1.75, s * d - 0.12), (w, -1.55, s * d + 0.2), 'metal_osc', 0.02) if s > 0 else g.caja(M, (-w, -1.75, -d - 0.2), (w, -1.55, -d + 0.12), 'metal_osc', 0.02)
        return M
    # suroeste: mueble, dos botones, cruceta y tubería
    M = base(-17.6, 24.5, math.radians(-30), 6.8, 5.6, -9.4, 'n_violeta', ['fach_poca', 'fach_mix'])
    recreativa(g, M.por((-3.4, 0, -2.2), ry=math.radians(62), esc=4.6 / 1.235), 'n_violeta', 'lado_2', 'pan_0', 'marq_3', 'mueble', 'rojo')
    boton(g, M.por((0.9, 0, -2.6)), 1.05, 'azul', 22)
    boton(g, M.por((3.9, 0, -1.5)), 1.05, 'rojo', 22)
    cruceta(g, M.por((0.8, 0, 2.2), ry=0.05), 1.75)
    g.tubo(M(curva([(-6.0, 0, 1.6), (-6.0, 1.5, 1.6), (-5.4, 2.2, 1.6), (-4.6, 2.2, 1.6), (-4.0, 1.6, 1.6), (-4.0, 0, 1.6)], 0.45)), 0.34, 9, 'metal')
    # oeste: joystick pequeño y aparatos
    M = base(-29.5, 15.0, GIRO, 5.6, 6.4, -9.8, 'n_cian_osc', ['fach_rosa', 'fach_poca'], 'pz px')
    mando(g, M.por((-1.6, 0, 3.0)), 0.95, 1.9, 'rojo')
    g.caja(M, (0.6, 0, -4.4), (3.0, 1.5, -2.4), 'mueble2', 0.12, 'canto_osc', sin=('my',))
    g.cara(M, [(0.9, 1.51, -2.7), (2.7, 1.51, -2.7), (2.7, 1.51, -4.1), (0.9, 1.51, -4.1)], 'n_cian_osc')
    g.caja(M, (-3.6, 0, -2.0), (-2.0, 0.4, -0.8), 'metal', 0.08, 'canto', sin=('my',))
    # sureste: dos botones y cuatro teclas
    M = base(16.6, 25.6, math.radians(36), 6.4, 5.6, -9.4, 'n_rosa', ['fach_calida', 'fach_mix'])
    boton(g, M.por((-3.8, 0, 0.2)), 1.05, 'magenta', 22)
    boton(g, M.por((-1.0, 0, -2.4)), 1.05, 'turquesa', 22)
    for i in range(2):
        for k in range(2):
            g.caja(M, (0.7 + i * 2.1, 0, -0.6 + k * 2.1), (2.6 + i * 2.1, 0.4, 1.3 + k * 2.1), 'mueble2', 0.1, 'canto', sin=('my',))
            g.cara(M, [(1.0 + i * 2.1, 0.41, 1.0 + k * 2.1), (2.3 + i * 2.1, 0.41, 1.0 + k * 2.1), (2.3 + i * 2.1, 0.41, -0.3 + k * 2.1), (1.0 + i * 2.1, 0.41, -0.3 + k * 2.1)], ['mueble', 'n_cian_osc', 'purpura', 'mueble'][i + 2 * k])
    # este: almohadilla roja y cajas
    M = base(30.5, 18.5, GIRO, 5.6, 6.2, -8.6, 'n_coral_luz', ['fach_grande', 'fach_calida'], 'mx')
    g.caja(M, (-3.6, 0, -1.6), (-1.6, 0.45, 0.4), 'rojo', 0.12, 'coral', sin=('my',))
    g.caja(M, (0.6, 0, 1.2), (2.6, 0.9, 3.2), 'mueble2', 0.1, 'canto_osc', sin=('my',))
    g.caja(M, (1.2, 0, -4.2), (3.2, 0.6, -2.2), 'metal', 0.1, 'canto', sin=('my',))
    g.torno(M.por((2.2, 0.6, -3.2)), [(0.14, 0), (0.14, 1.6)], 6, 'metal', tapa='metal')


# ---------- torres grandes ----------
def torres():
    g = G['edif']

    def torre(x, z, ry, w, y, luz, fach, ala=True, r=None):
        M = Marco((x, 0, z), ry)
        ocupa(x, z, r or w * 1.75)
        cuerpo(g, M, -w, w, -w, w, SUELO, y, fach, 3.2, 3.6)
        g.caja(M, (-w - 0.12, y - 0.1, -w - 0.12), (w + 0.12, y + 0.35, w + 0.12), 'tejado2', 0.06, 'canto_osc')
        neon_h(g, M, -w, w, -w, w, y - 0.4, luz, 0.14)
        for k, (q, h) in enumerate(((0.72, 0.7), (0.42, 0.7))):
            g.caja(M, (-w * q, y + 0.35 + k * 0.7, -w * q), (w * q, y + 1.05 + k * 0.7, w * q), 'tejado2', 0.06, 'canto_osc', sin=('my',))
        g.torno(M.por((0, y + 1.75, 0)), [(0.16, 0), (0.05, 4.2)], 5, 'metal')
        g.bola(M, (0, y + 6.0, 0), 0.2, 'n_rojo_luz', 6, 4)
        if ala:
            h = SUELO + (y - SUELO) * 0.55
            cuerpo(g, M, w - 0.01, w + 1.7, -w * 0.8, w * 0.5, SUELO, h, fach, 3.2, 3.6)
            g.caja(M, (w, h, -w * 0.8), (w + 1.7, h + 0.3, w * 0.5), 'tejado2', 0.05, 'canto_osc', sin=('my', 'mx'))
        return M
    M = torre(-25.6, -20.5, math.radians(36), 2.6, 5.2, 'n_cian', ['fach_torre', 'fach_torre', 'fach_torre2'])
    for k in (-1.6, -0.9, -0.2):
        neon_v(g, M, k, 2.66, SUELO + 1, SUELO + 8, 'n_cian')
    torre(17.4, -34.6, math.radians(30), 2.5, 10.0, 'n_cian', ['fach_torre', 'fach_torre2'], r=4.6)
    torre(-14.5, -39.0, math.radians(18), 2.4, 4.6, 'n_cian_osc', ['fach_torre2', 'fach_calida'], False)
    torre(8.2, -41.0, math.radians(18), 2.3, 6.0, 'n_rosa', ['fach_rosa', 'fach_torre2'], False)
    torre(33.0, -33.0, math.radians(18), 2.6, 7.0, 'n_cian_osc', ['fach_torre2', 'fach_calida'], False)
    # azul con tubos doblados
    M = Marco((24.6, 0, -27.0), math.radians(-28))
    ocupa(24.6, -27, 3.6)
    cuerpo(g, M, -2.0, 2.0, -1.8, 1.8, SUELO, 2.4, 'noche', 4, 4)
    g.caja(M, (-2.1, 2.4, -1.9), (2.1, 2.8, 1.9), 'tejado2', 0.06, 'canto_osc')
    for k in range(3):
        d = k * 0.42
        g.tubo(M(curva([(-1.5 + d, SUELO + 1, 1.86), (-1.5 + d, -2, 1.86), (-1.5 + d, 0.6 - d, 1.86), (-1.2 + d, 1.5 - d, 1.86), (-0.4 + d * 0.8, 1.8 - d, 1.86), (1.6, 1.8 - d, 1.86)], 0.8)), 0.1, 5, 'n_cian')
    # rosa con las aristas encendidas
    for x, z, ry, y in ((35.0, -10.6, -30, 0.2), (-37.5, -11, 30, 0.8)):
        M = Marco((x, 0, z), math.radians(ry))
        ocupa(x, z, 3.2)
        cuerpo(g, M, -1.8, 1.8, -1.8, 1.8, SUELO, y, 'fach_rosa', 3.6, 3.6)
        g.caja(M, (-1.95, y, -1.95), (1.95, y + 0.35, 1.95), 'tejado2', 0.06, 'canto_osc')
        neon_h(g, M, -1.8, 1.8, -1.8, 1.8, y - 0.2, 'n_rosa', 0.12)
        for sx in (-1, 1):
            neon_v(g, M, sx * 1.75, 1.84, SUELO + 1, y - 0.2, 'n_rosa')
        neon_v(g, M, 0, 1.84, SUELO + 1, y - 2, 'n_rosa')


# ---------- raíles ----------
def via(nombre, ctrl, bolas, v=3.4, soportes=6):
    P = curva([(x, y, z) for x, z, y in ctrl], 0.62, True)
    g = G['cromo']
    T = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0))
    N = unit(np.cross(T, [0, 1.0, 0]))
    for s in (-1, 1):
        g.tubo(P + N * 0.42 * s, 0.085, 6, 'acero', cerrado=True)
    g.tubo(P - [0, 0.42, 0], 0.07, 5, 'acero', cerrado=True)
    for i in range(0, len(P), 3):
        a, b, c = P[i] + N[i] * 0.42, P[i] - [0, 0.42, 0], P[i] - N[i] * 0.42
        q = np.array([a, P[i] + N[i] * 0.3 - [0, 0.29, 0], b, P[i] - N[i] * 0.3 - [0, 0.29, 0], c])
        g.tubo(q, 0.05, 4, 'acero')
    L = len(P)
    for k in range(soportes):
        i = int((k + 0.5) * L / soportes)
        p = P[i] - [0, 0.45, 0]
        d = math.hypot(p[0] - PX, p[2] - PZ)
        if d < 6.6 or lejos_del_rio(p[0], p[2]) < 0.9 or any(math.hypot(p[0] - x, p[2] - z) < r * 0.62 for x, z, r in OCUPA):
            continue
        G['edif'].torno(Marco((p[0], SUELO, p[2])), [(0.5, 0), (0.42, 0.3), (0.17, 0.4), (0.15, p[1] - SUELO)], 7, 'metal', tapa='acero')
    VIDA['vias'].append({'p': [[round(float(v), 2) for v in (q[0], q[1] + 0.33, q[2])] for q in P], 'n': bolas, 'v': v})


def vias():
    # x, z, altura
    via('ne', [(6.8, -21.5, 3.0), (8.6, -26.4, 3.3), (13.2, -29.6, 3.4), (19.6, -29.4, 3.8), (26, -25.0, 3.6), (28.6, -18.6, 3.0), (27.4, -12.6, 2.2), (23.6, -10.4, 2.0), (20.4, -13.6, 2.4), (17.0, -18.6, 2.8), (12.4, -18.4, 2.8)], 3, 3.8, 9)
    via('no', [(-9.8, -30.6, 5.4), (-5.2, -29.4, 5.2), (-3.0, -26.0, 4.7), (-5.2, -23.0, 3.8), (-11.0, -22.4, 1.4), (-18.2, -18.8, -0.7), (-23.4, -14.6, -1.8), (-30, -11.6, -2.6), (-37, -15.0, -2.8), (-37.5, -24, -0.8), (-31, -30.5, 2.0), (-20, -33.0, 4.8)], 4, 3.8, 10)
    via('o', [(-9.6, -6.6, -4.6), (-9.8, -1.2, -5.0), (-12.8, 2.0, -5.2), (-19.0, 3.4, -5.4), (-26.6, 2.6, -5.2), (-30.5, -4.0, -4.8), (-28.6, -9.4, -4.4), (-22.4, -12.6, -4.2), (-16.4, -14.2, -4.4), (-11.0, -11.6, -4.6)], 3, 3.0, 8)
    via('e', [(9.8, -5.6, -5.2), (9.6, 0.4, -5.4), (12.6, 5.0, -5.8), (18.0, 6.0, -5.8), (25.0, 4.6, -5.4), (30.6, -1.0, -5.0), (30.4, -9.4, -4.8), (23.0, -11.9, -4.8), (14.4, -10.2, -5.0)], 3, 3.0, 7)


# ---------- calles y edificios ----------
def en_ciudad(a, b):
    p = CIUDAD(np.array([[a, 0, b]]))[0]
    return float(p[0]), float(p[2])


PLANTAS = []                                  # (x, z, radio) de cada edificio ya puesto


def rellena(R=46, intentos=16000):
    """Edificios pequeños en los huecos de las manzanas: los solares que tapaban las piezas grandes quedan vacíos."""
    paso = MANZANA + CALLE
    for _ in range(intentos):
        a, b = rnd.uniform(-R, R), rnd.uniform(-R, R)
        w, d = rnd.uniform(1.15, 2.7), rnd.uniform(1.15, 2.7)
        u, v = (a + paso * 0.36) % paso, (b - paso * 0.18) % paso        # desde el centro del cruce
        m = CALLE / 2 + 0.15
        if not (m + w < u < paso - m - w and m + d < v < paso - m - d):
            continue
        x, z = en_ciudad(a, b)
        r = math.hypot(w, d)
        if math.hypot(x, z) > R or lejos_del_rio(x, z) < r * 0.80 + 0.9 or any(math.hypot(x - p, z - q) < s * 0.92 + r * 0.76 for p, q, s in OCUPA) or any(math.hypot(x - p, z - q) < s * 0.78 + r * 0.78 for p, q, s in PLANTAS):
            continue
        PLANTAS.append((x, z, r))
        h = math.hypot(x, z)
        edificio(Marco((x, SUELO, z), GIRO), -w, w, -d, d, rnd.uniform(1.8, 5.2) if h < 20 else rnd.uniform(2.4, 7.5), h)


def calles_y_edificios(R=74):
    g, paso = G['suelo'], MANZANA + CALLE
    n = int(R / paso) + 2
    c2 = CALLE / 2
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            a0, b0 = i * paso - paso * 0.36, j * paso + paso * 0.18       # cruce (i, j)
            x, z = en_ciudad(a0, b0)
            r = math.hypot(x, z)
            if r > R + 12:
                continue
            q = lambda u0, v0, u1, v1, y=0.0: [(a0 + u0, y, b0 + v1), (a0 + u1, y, b0 + v1), (a0 + u1, y, b0 + v0), (a0 + u0, y, b0 + v0)]
            g.cara(CIUDAD, q(-c2, -c2, c2, c2), 'cruce')
            for k in range(2):
                m = MANZANA / 2
                g.cara(CIUDAD, q(-c2, c2 + k * m, c2, c2 + (k + 1) * m), f'calle_{rnd.randrange(3)}')
                p = q(c2 + k * m, -c2, c2 + (k + 1) * m, c2)
                g.cara(CIUDAD, [p[1], p[2], p[3], p[0]], f'calle_{rnd.randrange(3)}')
            M = Marco(CIUDAD(np.array([[a0 + paso / 2, 0, b0 + paso / 2]]))[0], GIRO)
            h = MANZANA / 2
            g.caja(M, (-h, 0, -h), (h, 0.18, h), 'acera', sin=('my', 'py'))
            for u in range(2):
                for v in range(2):
                    g.cara(M, [(-h + u * h, 0.18, -h + (v + 1) * h), (-h + (u + 1) * h, 0.18, -h + (v + 1) * h), (-h + (u + 1) * h, 0.18, -h + v * h), (-h + u * h, 0.18, -h + v * h)], 'manzana')
            manzana(M, h, R)
            if r < 46:
                trafico(a0, b0, c2)


def trafico(a0, b0, c2):
    """Coches de la calle, con sus faros, pilotos y la luz en el asfalto."""
    g = G['edif']
    for eje in (0, 1):
        for s in (-1, 1):
            if rnd.random() < 0.35:
                continue
            u = c2 + rnd.uniform(1.4, MANZANA - 1.4)
            x, z = (a0 + s * 1.1, b0 + u) if eje == 0 else (a0 + u, b0 + s * 1.1)
            p = en_ciudad(x, z)
            if lejos_del_rio(*p) < 1.8 or any(math.hypot(p[0] - q, p[1] - w) < r * 0.8 for q, w, r in OCUPA):
                continue
            M = Marco((p[0], SUELO + 0.02, p[1]), GIRO + (0 if eje == 0 else math.pi / 2) + (math.pi if (s > 0) == (eje == 0) else 0))
            g.caja(M, (-0.42, 0.1, -0.95), (0.42, 0.42, 0.95), rnd.choice(['metal', 'mueble2', 'purpura', 'noche']), sin=('my',))
            g.caja(M, (-0.34, 0.42, -0.6), (0.34, 0.68, 0.3), 'negro', sin=('my',))
            g.cara(M, [(-0.4, 0.2, 0.96), (0.4, 0.2, 0.96), (0.4, 0.34, 0.96), (-0.4, 0.34, 0.96)], 'n_blanco_luz')
            g.cara(M, [(0.4, 0.2, -0.96), (-0.4, 0.2, -0.96), (-0.4, 0.34, -0.96), (0.4, 0.34, -0.96)], 'n_rojo_luz')
            for k in (-0.3, 0.3):                           # visto desde arriba: los faros y pilotos asoman en el morro y la cola
                g.cara(M, [(k - 0.09, 0.43, 0.95), (k + 0.09, 0.43, 0.95), (k + 0.09, 0.43, 0.72), (k - 0.09, 0.43, 0.72)], 'n_calido')
                g.cara(M, [(k - 0.09, 0.43, -0.72), (k + 0.09, 0.43, -0.72), (k + 0.09, 0.43, -0.95), (k - 0.09, 0.43, -0.95)], 'n_rojo_luz')


def farola(M, x, z, s):
    g = G['edif']
    g.torno(M.por((x, 0.18, z)), [(0.07, 0), (0.05, 2.5)], 4, 'metal')
    g.caja(M, (min(x, x + s * 0.8), 2.62, z - 0.05), (max(x, x + s * 0.8), 2.7, z + 0.05), 'metal')
    g.caja(M, (x + s * 0.8 - 0.14, 2.52, z - 0.1), (x + s * 0.8 + 0.14, 2.62, z + 0.1), 'n_calido')


def manzana(M, h, R):
    c = M(np.zeros((1, 3)))[0]
    r = math.hypot(c[0], c[2])
    if r < 34:
        farola(M, h - 0.35, h - 0.35, 1)
        farola(M, -h + 0.35, -h + 0.35, -1)
    tipo = rnd.choice([1, 2, 2, 4, 4]) if r > 14 else rnd.choice([2, 4, 4])
    lotes = {1: [(-h, h, -h, h)], 2: [(-h, 0, -h, h), (0, h, -h, h)] if rnd.random() < 0.5 else [(-h, h, -h, 0), (-h, h, 0, h)], 4: [(-h, 0, -h, 0), (0, h, -h, 0), (-h, 0, 0, h), (0, h, 0, h)]}[tipo]
    for x0, x1, z0, z1 in lotes:
        m = rnd.uniform(0.7, 1.15)
        X0, X1, Z0, Z1 = x0 + m, x1 - m * rnd.uniform(0.8, 1.2), z0 + m, z1 - m * rnd.uniform(0.8, 1.2)
        for _ in range(3):                                  # si choca, se encoge hacia el centro del solar
            p = M(np.array([[(X0 + X1) / 2, 0, (Z0 + Z1) / 2]]))[0]
            rad = math.hypot(X1 - X0, Z1 - Z0) / 2
            if lejos_del_rio(p[0], p[2]) > rad * 0.86 + 1.0 and all(math.hypot(p[0] - a, p[2] - b) > q + rad * 0.72 for a, b, q in OCUPA):
                break
            s = 0.8
            X0, X1, Z0, Z1 = [(X0 + X1) / 2 + v * (X1 - X0) / 2 * s for v in (-1, 1)] + [(Z0 + Z1) / 2 + v * (Z1 - Z0) / 2 * s for v in (-1, 1)]
        else:
            continue
        if min(X1 - X0, Z1 - Z0) < 1.9:
            continue
        x, z = float(p[0]), float(p[2])
        d = math.hypot(x, z)
        bajo = abs(x) < 13 and abs(z) < 17
        if bajo:
            y = rnd.uniform(2.4, 6.4)
        elif d < 33:
            y = rnd.uniform(3.0, 8.4) * (0.8 if z > 8 else 1.05)
        elif d < 52:
            y = rnd.uniform(4, 10.5) * (1.35 if rnd.random() < 0.2 else 1)
        else:
            y = rnd.uniform(6, 15) * (1.35 if rnd.random() < 0.2 else 1)
        PLANTAS.append((x, z, math.hypot(X1 - X0, Z1 - Z0) / 2))
        edificio(M, X0, X1, Z0, Z1, y, d)


def edificio(M, x0, x1, z0, z1, y, d):
    g = G['edif'] if d < 58 else G['lejos']
    alta = y > 10.5
    f = rnd.choice([['fach_torre', 'fach_torre2'], ['fach_torre2'], ['fach_rosa', 'fach_torre2'], ['fach_mix', 'fach_poca']]) if alta else rnd.choice([['fach_calida', 'fach_poca'], ['fach_mix', 'fach_poca'], ['fach_grande', 'fach_calida'], ['fach_poca'], ['fach_rosa', 'fach_poca'], ['fach_mix', 'fach_calida']])
    t = 3.4 if d < 34 else 5.0
    cuerpo(g, M, x0, x1, z0, z1, 0.18, y, f, t, t * 0.92)
    neon = rnd.choice(['n_rosa', 'n_cian', 'n_violeta', 'n_coral_luz', 'n_verde_luz'])
    if d < 58:
        azotea(g, M, x0, x1, z0, z1, y, rnd.randint(1, 3) if d < 45 else 0, 0.24, 0.36, antena=rnd.uniform(1.4, 3) if alta and rnd.random() < 0.6 else 0, neon=neon if rnd.random() < 0.24 else None)
    else:
        g.caja(M, (x0, y - 0.01, z0), (x1, y + 0.01, z1), 'tejado', sin=('my',))
        if rnd.random() < 0.5:
            q, w = (x0 + x1) / 2, (x1 - x0) / 4
            u = (z0 + z1) / 2
            g.caja(M, (q - w, y, u - w), (q + w, y + rnd.uniform(0.8, 3), u + w), 'tejado', sin=('my',))
    if d < 34:
        # escaparates a pie de calle y algún rótulo de luz
        for s in range(4):
            if rnd.random() < 0.45:
                N = M.por(((x0 + x1) / 2, 0, (z0 + z1) / 2), ry=s * math.pi / 2)
                w, q = ((x1 - x0) / 2, (z1 - z0) / 2) if s % 2 == 0 else ((z1 - z0) / 2, (x1 - x0) / 2)
                g.cara(N, [(-w * 0.8, 0.3, q + 0.04), (w * 0.8, 0.3, q + 0.04), (w * 0.8, 1.35, q + 0.04), (-w * 0.8, 1.35, q + 0.04)], 'escaparate')
                g.caja(N, (-w * 0.85, 1.4, q), (w * 0.85, 1.52, q + 0.5), 'tejado2', py='canto_osc', sin=('mz',))
        if y > 4 and rnd.random() < 0.35:
            q = z1 + 0.05
            for k in range(rnd.randint(2, 4)):
                neon_v(g, M, x0 + 0.5 + k * 0.4, q, 1.8, y - 0.8, neon, r=0.06)


def silueta():
    """Rascacielos lejanos, hasta el horizonte: la bruma del material se los come."""
    g = G['lejos']
    for k in range(190):
        a = rnd.uniform(0, TAU)
        r = rnd.uniform(82, 150)
        w, d = rnd.uniform(3, 6.5), rnd.uniform(3, 6.5)
        y = rnd.uniform(9, 22) * (0.8 + 0.4 * (r - 82) / 68)
        x, z = math.sin(a) * r, -math.cos(a) * r
        if abs(a if a < math.pi else a - TAU) < 0.24:
            y = min(y, 15)                                    # delante del sol, bajos
        M = Marco((x, SUELO, z), rnd.uniform(0, 1.5))
        cuerpo(g, M, -w, w, -d, d, 0, y, 'fach_lejos', 9, 9)
        g.cara(M, [(-w, y, d), (w, y, d), (w, y, -d), (-w, y, -d)], 'tejado')
        if rnd.random() < 0.45:
            h = rnd.uniform(1, 5)
            cuerpo(g, M, -w * 0.5, w * 0.5, -d * 0.5, d * 0.5, y, y + h, 'tejado', 20, 20)
            if rnd.random() < 0.6:
                g.torno(M.por((0, y + h, 0)), [(0.2, 0), (0.06, rnd.uniform(3, 7))], 3, 'tejado')
    n = 40
    for i in range(n):                                        # suelo hasta la bruma
        p = [(math.sin(TAU * k / n) * r, SUELO - 0.05, math.cos(TAU * k / n) * r) for r, k in ((60, i), (170, i), (170, i + 1), (60, i + 1))]
        g.cara(YO, p, 'acera')


# ---------- coches voladores ----------
def coches():
    """Un coche (se repite en varios nodos) y sus rutas: por encima de las calles, de bruma a bruma."""
    g = G['coche']
    M = Marco(ry=math.pi)                                     # el morro hacia -z (el -Z local que usa el motor)
    g.caja(M, (-0.62, 0.0, -1.5), (0.62, 0.36, 1.45), 'metal', 0.1, 'canto')
    g.caja(M, (-0.5, 0.36, -0.95), (0.5, 0.74, 0.45), 'noche_osc', 0.14, 'canto')
    for s in (-1, 1):
        g.caja(M, (s * 0.42 - 0.14, 0.12, 1.45), (s * 0.42 + 0.14, 0.25, 1.5), 'n_blanco_luz')
        g.torno(M.por((s * 0.72, 0.18, -1.1), rx=math.pi / 2), [(0.2, -0.45), (0.24, 0.4)], 8, 'metal', fondo='n_cian', tapa='metal_osc')
        g.caja(M, (s * 0.72 - 0.03, 0.3, -1.6), (s * 0.72 + 0.03, 0.85, -1.05), 'metal_osc')
        g.caja(M, (s * 0.63 - 0.02, 0.06, -1.2), (s * 0.63 + 0.02, 0.12, 1.2), 'n_rosa')
        # estela
        g.cara(M, [(s * 0.72 - 0.12, 0.18, -1.6), (s * 0.72 + 0.12, 0.18, -1.6), (s * 0.72, 0.18, -4.4)][::-1], 'n_cian_osc')
        g.cara(M, [(s * 0.72 - 0.12, 0.18, -1.6), (s * 0.72 + 0.12, 0.18, -1.6), (s * 0.72, 0.18, -4.4)], 'n_cian_osc')
    paso = MANZANA + CALLE
    k = 0
    for eje in (0, 1):
        for i in range(-4, 5):
            s = 1 if (k + i) % 2 else -1
            c = i * paso + (-paso * 0.36 if eje == 0 else paso * 0.18) + s * 1.2
            y = -11.2 + (k * 1.7) % 3.6
            ruta = [en_ciudad(*((c, q) if eje == 0 else (q, c))) for q in range(-64, 65)]
            if any(math.hypot(x - p, z - q) < r * 0.72 + 1.0 for x, z in ruta for p, q, r in OCUPA):
                continue                                      # esa calle la corta una máquina
            a, b = ((c, 64 * s), (c, -64 * s)) if eje == 0 else ((64 * s, c), (-64 * s, c))
            (x0, z0), (x1, z1) = en_ciudad(*a), en_ciudad(*b)
            VIDA['coches'].append(dict(x=x0, y=y, z=z0, dx=(x1 - x0) / 128, dz=(z1 - z0) / 128, dist=128.0, v=7.0 + (k * 2.3) % 5, sale=(k * 47.0) % 128))
            k += 1


def monta():
    rio()
    boca, lado = pinball()
    cascada(boca, lado)
    joystick()
    o = garra()
    muebles()
    azoteas()
    torres()
    vias()
    calles_y_edificios()
    rellena()
    silueta()
    coches()
    return o
