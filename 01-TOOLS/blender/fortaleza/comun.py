"""Lo común del modelo de La Fortaleza de los Espectros: alturas, mallas, planos de pared y nodos. Python normal con shapely,
sin Blender: los nodos se guardan en un .npz y monta.py (dentro de Blender) los convierte en objetos.

Todo en coordenadas del juego: (x, y, z) con y = altura y -z = norte. Los colores son 0xRRGGBB.
"""
import json
import math
import random
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon, box
from shapely.prepared import prep

import trazado as T

HERE = Path(__file__).resolve().parent
HOYO = json.loads(json.dumps(T.hoyo))
TEXTURA = ['sillar', 'losa', 'roca', 'pizarra', 'hielo', 'mancha']
METROS = dict(sillar=3.6, labra=3.6, hierro=3.6, talla=3.6, losa=3.6, roca=5.0, pizarra=2.4, hielo=2.0)   # lado de la textura
# 'labra' (molduras) y 'hierro' (rejas, madera, cadenas) usan la textura de sillar, pero cada cara cae dentro de una sola
# piedra (sin juntas): así todo un macizo es un material y una llamada de dibujo
MISMO = dict(labra='sillar', hierro='sillar', talla='sillar')
# hierros y tallas menudas (gárgolas, garras, canecillos): un solo punto de textura y normales suaves, para compartir vértices
SOLDADO = ('hierro', 'talla')
PARCHES = [(0.125, 0.0625), (0.375, 0.0625), (0.625, 0.0625), (0.875, 0.0625)]   # centros (u, v) de las piedras lisas de texturas.py
PARCHE = (0.2, 0.09)
azar = random.Random(77)
NODOS = {}               # nombre -> dict(tipo, p, n, uv, c, t, extras)
LUCES = []               # (punto, radio, rgb lineal): claridad de rendijas y antorchas, horneada en el color de vértice
DATOS = dict(antorchas=[], braseros=[], rendijas=[], almenas=[], fijos=[], rompientes=[], agua=[], goteras=[])
r2 = lambda *v: [round(float(q), 3) for q in v]

TONO = .92              # la piedra de muros y torres, más oscura que los suelos
PIEDRA, CLARA, OSCURA, RIBETE = 0x8b959e, 0xa3adb5, 0x565f68, 0xd3dce2
HIERRO, OXIDO, MADERA, HIELO, NEGRO = 0x453a35, 0x74492f, 0x5c4a3a, 0xcfe6f2, 0x0b0e12
JUNTO = 0.15             # la física para la bola a 0,15 m del eje de cada muro: ahí va la cara visible


# ---------- alturas: la misma cuenta que groundHeight (se comprueba con node en build_fortaleza.py) ----------
def _sube(b, L):
    e = min(.6, L / 4)
    f = lambda t: e * (t ** 3 - t ** 4 / 2)
    b = np.asarray(b, float)
    return np.select([b <= 0, b <= e, b <= L - e, b >= L], [0 * b, f(b / e), e / 2 + (b - e), 0 * b + L - e], L - e - f((L - b) / e))


def altura(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float)
    h = np.zeros(np.broadcast(x, z).shape)
    for l in HOYO['levels'][::-1]:
        (x0, z0), (x1, z1) = l['poly'][0], l['poly'][2]
        h = np.where((x >= x0) & (x <= x1) & (z >= z0) & (z <= z1), l['h'], h)
    for s in HOYO['slopes'][::-1]:
        b = s['d'] / 2 - (z - s['z']) * s['dir'][1]
        dentro = (np.abs(x - s['x']) <= s['w'] / 2 + .16) & (b >= -1e-6) & (b <= s['d'] + 1e-6)
        h = np.where(dentro, s['base'] + s['accel'] / 9.8 * _sube(b, s['d']), h)
    for m in HOYO['mounds']:
        h = h + m['accel'] / 9.8 * _sube(m['base'] - np.hypot(x - m['x'], z - m['z']), m['base'] - m['top'])
    return h


# ---------- color y ruido ----------
def color(h, k=1.0):
    if not isinstance(h, int):
        return np.asarray(h, float) * k
    return np.array([((h >> s) & 255) / 255 for s in (16, 8, 0)]) ** 2.2 * k      # a lineal


def vario(h, k=0.12):
    return color(h) * (1 + azar.uniform(-k, k))


def ss(a, b, v):
    t = np.clip((np.asarray(v, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


_R = np.random.default_rng(5).random((32, 32, 32))


def ruido(p, f=1.0, s=0.0):
    """Ruido suave 0..1 en el punto p (..., 3)."""
    q = np.asarray(p, float) * f + s * 7.31 + 1000
    i = np.floor(q).astype(int); t = q - i; t = t * t * (3 - 2 * t)
    o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (t[..., 0] if a else 1 - t[..., 0]) * (t[..., 1] if b else 1 - t[..., 1]) * (t[..., 2] if c else 1 - t[..., 2])
                o = o + w * _R[(i[..., 0] + a) % 32, (i[..., 1] + b) % 32, (i[..., 2] + c) % 32]
    return o


def fbm(p, f=1.0, s=0.0, n=3):
    return sum(ruido(p, f * 2 ** k, s + k) * .5 ** k for k in range(n)) / sum(.5 ** k for k in range(n))


def giro(ry):
    c, s = math.cos(ry), math.sin(ry)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


class Malla:
    """Acumula triángulos. Las caras van en sentido antihorario vistas desde fuera; el UV sale de los metros."""

    def __init__(self, tipo='labra'):
        self.tipo, self.lado, self.p, self.n, self.uv, self.c = tipo, METROS.get(tipo, 1.0), [], [], [], []
        self.pieza = tipo in MISMO          # cada cara, dentro de una piedra

    def tri(self, p, col, n=None, uv=None):
        """p: (T, 3, 3). col: 0xRRGGBB, rgb lineal o (T, 3, 3)."""
        p = np.asarray(p, float).reshape(-1, 3, 3)
        nn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        L = np.linalg.norm(nn, axis=1)
        ok = L > 1e-8
        p, nn = p[ok], nn[ok] / L[ok, None]
        if not len(p):
            return self
        if uv is None:
            ax = np.abs(nn).argmax(1)[:, None]
            u = np.where(ax == 0, p[..., 2], p[..., 0])
            v = np.where(ax == 1, p[..., 2], p[..., 1])
            uv = np.stack([u, v], -1) / self.lado
            if self.pieza:
                a, b = uv.reshape(-1, 2).min(0), uv.reshape(-1, 2).max(0)
                k = min(1, *(PARCHE / np.maximum(b - a, 1e-6)))
                uv = (uv - (a + b) / 2) * k + PARCHES[azar.randrange(4)]
        else:
            uv = np.asarray(uv, float).reshape(-1, 3, 2)[ok]
        c = color(col) if isinstance(col, int) else np.asarray(col, float)
        if c.ndim == 3:
            c = c[ok]
        self.p.append(p); self.uv.append(uv)
        self.n.append(np.repeat(nn[:, None], 3, 1) if n is None else np.asarray(n, float).reshape(-1, 3, 3)[ok])
        self.c.append(np.broadcast_to(c, p.shape).copy())
        return self

    def cara(self, pts, col, uv=None):
        """Polígono convexo plano."""
        k = len(pts)
        idx = [(0, i, i + 1) for i in range(1, k - 1)]
        q = np.asarray(pts, float)
        return self.tri([q[list(t)] for t in idx], col, uv=None if uv is None else [np.asarray(uv, float)[list(t)] for t in idx])

    def caja(self, x0, y0, z0, x1, y1, z1, col, sin='', arriba=None):
        """Caja recta. `sin`: caras que no se ven, por su inicial: abajo (b), arriba (a), norte, sur, este, oeste."""
        A = lambda x, y, z: (x, y, z)
        F = {'a': [A(x0, y1, z1), A(x1, y1, z1), A(x1, y1, z0), A(x0, y1, z0)], 'b': [A(x0, y0, z0), A(x1, y0, z0), A(x1, y0, z1), A(x0, y0, z1)],
             's': [A(x0, y0, z1), A(x1, y0, z1), A(x1, y1, z1), A(x0, y1, z1)], 'n': [A(x1, y0, z0), A(x0, y0, z0), A(x0, y1, z0), A(x1, y1, z0)],
             'e': [A(x1, y0, z1), A(x1, y0, z0), A(x1, y1, z0), A(x1, y1, z1)], 'o': [A(x0, y0, z0), A(x0, y0, z1), A(x0, y1, z1), A(x0, y1, z0)]}
        for k, f in F.items():
            if k not in sin:
                self.cara(f, arriba if k == 'a' and arriba is not None else col)
        return self

    def liston(self, a, b, ancho, alto, col, arriba=(0, 1, 0), tapas=True):
        """Viga de sección rectangular entre dos puntos."""
        a, b, u = (np.asarray(v, float) for v in (a, b, arriba))
        d = b - a; L = np.linalg.norm(d); d = d / L
        if abs(d @ u) > .99 * np.linalg.norm(u):
            u = np.array([1.0, 0, 0])
        s = np.cross(d, u); s /= np.linalg.norm(s); u = np.cross(s, d)
        s, u = s * ancho / 2, u * alto / 2
        r = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        A, B = [a + s * i + u * j for i, j in r], [b + s * i + u * j for i, j in r]
        for k in range(4):
            q = (k + 1) % 4
            self.cara([A[k], A[q], B[q], B[k]][::-1], col)
        if tapas:
            self.cara(A, col); self.cara(B[::-1], col)
        return self

    def barra(self, a, b, r, col, lados=5):
        """Barrote redondo sin tapas, con normales suaves."""
        return self.tubo([a, b], r, r, lados, col)

    def poligono(self, g, y, col, abajo=False):
        """Tapa horizontal de un polígono shapely (con huecos). y: número o función(x, z) por vértice."""
        for q in partes(g):
            for r in triangula(q):
                r = r[::-1]
                if abajo:
                    r = r[::-1]
                h = y(r[:, 0], r[:, 1]) if callable(y) else np.full(3, y)
                self.tri([np.c_[r[:, 0], h, r[:, 1]]], col)
        return self

    def prisma(self, g, y0, y1, col, tapa=True, lados=True, arriba=None):
        """Polígono shapely levantado de y0 a y1."""
        for q in partes(g):
            q = shapely.geometry.polygon.orient(q, 1.0)
            if lados:
                for an in [q.exterior, *q.interiors]:
                    c = np.array(an.coords)
                    for a, b in zip(c, c[1:]):
                        self.cara([(b[0], y0, b[1]), (a[0], y0, a[1]), (a[0], y1, a[1]), (b[0], y1, b[1])], col)
            if tapa:
                self.poligono(q, y1, col if arriba is None else arriba)
        return self

    def suelo(self, g, col, y=0.0, paso=0.6):
        """Suelo troceado en celdas de `paso`. y: número o función. col puede ser función(x, z) -> rgb lineal (N, 3).
        La altura se mira 1 mm hacia dentro de cada celda: en los saltos de nivel no se mezclan los dos lados."""
        if g.is_empty:
            return self
        x0, z0, x1, z1 = g.bounds
        pg = prep(g)
        for x in np.arange(math.floor(x0 / paso) * paso, x1, paso):
            for z in np.arange(math.floor(z0 / paso) * paso, z1, paso):
                b = box(x, z, x + paso, z + paso)
                if not pg.intersects(b):
                    continue
                for w in ([b] if pg.contains(b) else partes(g.intersection(b))):
                    for r in ([np.array(b.exterior.coords)[[0, 1, 2]], np.array(b.exterior.coords)[[0, 2, 3]]] if w is b else triangula(w)):
                        r = r[::-1] if cruz2(r) > 0 else r
                        h = alto_de(y, r) if callable(y) else np.full(3, y)
                        self.tri([np.c_[r[:, 0], h, r[:, 1]]], col(r[:, 0], r[:, 1]).reshape(1, 3, 3) if callable(col) else col)
        return self

    def torno(self, perfil, lados, en=(0, 0, 0), col=0xffffff, suave=True, fase=0.0):
        """Revolución de [(radio, y[, color])] de abajo arriba."""
        a = np.arange(lados + 1) * math.tau / lados + fase
        P = lambda r, y: np.stack([en[0] + r * np.cos(a), np.full_like(a, en[1] + y), en[2] - r * np.sin(a)], 1)
        for q0, q1 in zip(perfil, perfil[1:]):
            r0, y0, r1, y1 = q0[0], q0[1], q1[0], q1[1]
            c = q1[2] if len(q1) > 2 else col
            A, B = P(r0, y0), P(r1, y1)
            L = math.hypot(r1 - r0, y1 - y0) or 1
            N = np.stack([np.cos(a) * (y1 - y0) / L, np.full_like(a, (r0 - r1) / L), -np.sin(a) * (y1 - y0) / L], 1)
            for i in range(lados):
                k = i + 1
                self.tri([[A[i], A[k], B[k]], [A[i], B[k], B[i]]], c, n=[[N[i], N[k], N[k]], [N[i], N[k], N[i]]] if suave else None)
        return self

    def tubo(self, pts, r0, r1, lados, col, radios=None):
        """Tubo que se afina por una línea quebrada, con normales suaves."""
        q = np.asarray(pts, float)
        d = np.gradient(q, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]
        e = np.array([1.0, 0, 0]) if abs(d[0][0]) < .8 else np.array([0, 0, 1.0])
        anillos, N = [], []
        for i, (c, t) in enumerate(zip(q, d)):
            u = np.cross(t, e); u /= np.linalg.norm(u); w = np.cross(t, u); e = np.cross(u, t)
            r = radios[i] if radios is not None else r0 + (r1 - r0) * i / (len(q) - 1)
            nn = np.array([u * math.cos(a) + w * math.sin(a) for a in np.arange(lados + 1) * math.tau / lados])
            anillos.append(c + nn * r); N.append(nn)
        for i in range(len(q) - 1):
            for k in range(lados):
                I = [(i, k), (i, k + 1), (i + 1, k + 1), (i, k), (i + 1, k + 1), (i + 1, k)]
                self.tri([anillos[a][b] for a, b in I], col, n=[N[a][b] for a, b in I])
        return self

    def mete(self, otra, en=(0, 0, 0), ry=0.0, esc=1.0, tono=1.0, M=None):
        """Copia otra malla girada ry (rad, alrededor de y; o con la matriz M), escalada y movida a `en`."""
        R = giro(ry) if M is None else np.asarray(M, float)
        e = np.broadcast_to(np.asarray(esc, float), (3,))
        for p, n, uv, c in zip(otra.p, otra.n, otra.uv, otra.c):
            self.p.append((p * e) @ R.T + np.asarray(en, float)); self.n.append(n @ R.T); self.uv.append(uv); self.c.append(c * tono)
        return self


ALTURAS = {}             # función -> {(x, z): altura}: los triángulos que comparten un punto comparten su altura, sin rendijas


def alto_de(y, r):
    c = r + (r.mean(0) - r) * .004; h = np.array(y(c[:, 0], c[:, 1]), float); t = ALTURAS.setdefault(y, {})
    for i, q in enumerate(r):
        k = (round(q[0], 3), round(q[1], 3)); v = t.setdefault(k, h[i])
        if abs(v - h[i]) < .02:
            h[i] = v
    return h


def cruz2(r):
    return (r[1, 0] - r[0, 0]) * (r[2, 1] - r[0, 1]) - (r[1, 1] - r[0, 1]) * (r[2, 0] - r[0, 0])


def triangula(q):
    """Triángulos (antihorarios en el plano) de un polígono con huecos."""
    o = []
    for t in shapely.constrained_delaunay_triangles(q).geoms:
        r = np.array(t.exterior.coords)[:3]
        o.append(r if cruz2(r) > 0 else r[::-1])
    return o


class Pieza(dict):
    """Un macizo hecho de varios tipos: tipo -> Malla."""

    def __missing__(self, tipo):
        self[tipo] = Malla(tipo)
        return self[tipo]

    def pon(self, otra, en=(0, 0, 0), ry=0.0, esc=1.0, M=None, tono=1.0):
        for k, m in otra.items():
            self[k].mete(m, en, ry, esc, tono, M)
        return self


class Plano:
    """Pared vertical. Quien la mira ve a la izquierda el punto a y a la derecha el b (x, z); u = metros desde a, v = altura
    del mundo, w = hacia quien mira."""

    def __init__(self, a, b, w=0.0):
        self.a, self.b = np.array(a, float), np.array(b, float)
        self.L = float(np.linalg.norm(self.b - self.a))
        d = (self.b - self.a) / self.L
        self.d, self.n = np.array([d[0], 0, d[1]]), np.array([-d[1], 0, d[0]])
        self.o = np.array([a[0], 0, a[1]], float) + self.n * w

    def P(self, u, v, w=0.0):
        return self.o + self.d * u + self.n * w + np.array([0, v, 0])

    def panel(self, m, g, w, col, paso=1.0):
        """Cara plana (polígono shapely en u, v) troceada para que la luz horneada tenga dónde ir."""
        if g.is_empty:
            return
        u0, v0, u1, v1 = g.bounds
        nu, nv = max(1, round((u1 - u0) / paso)), max(1, round((v1 - v0) / paso))
        U, V = np.linspace(u0, u1, nu + 1), np.linspace(v0, v1, nv + 1)
        pg = prep(g.buffer(1e-7))
        for a, b in zip(U, U[1:]):
            for c, d in zip(V, V[1:]):
                q = box(a, c, b, d)
                if pg.contains(q):
                    m.cara([self.P(a, c, w), self.P(b, c, w), self.P(b, d, w), self.P(a, d, w)], col)
                elif pg.intersects(q):
                    for r in partes(g.intersection(q)):
                        for t in triangula(r):
                            m.tri([[self.P(*p, w) for p in t]], col)

    def rect(self, m, u0, v0, u1, v1, w, col, paso=1.0):
        self.panel(m, box(u0, v0, u1, v1), w, col, paso)

    def cantos(self, m, g, w0, w1, col, hueco=False, sin_base=None):
        """Costados de un polígono entre w0 (fondo) y w1 (frente). hueco: se ven por dentro (jambas)."""
        for q in partes(g):
            q = shapely.geometry.polygon.orient(q, 1.0)
            for an in [q.exterior, *q.interiors]:
                c = np.array(an.coords)
                for a, b in zip(c, c[1:]):
                    if sin_base is not None and abs(a[1] - sin_base) < 1e-4 and abs(b[1] - sin_base) < 1e-4:
                        continue
                    f = [self.P(*a, w0), self.P(*b, w0), self.P(*b, w1), self.P(*a, w1)]
                    m.cara(f[::-1] if hueco else f, col)

    def bulto(self, m, g, w0, w1, col, sin_base=None, paso=9):
        """Polígono en relieve: frente y costados."""
        self.panel(m, g, w1, col, paso); self.cantos(m, g, w0, w1, col, sin_base=sin_base)

    def caja(self, m, u0, v0, w0, u1, v1, w1, col, sin=''):
        """Caja pegada a la pared, sin cara trasera. sin: a(rriba), b(ase), i, d."""
        P = self.P
        m.cara([P(u0, v0, w1), P(u1, v0, w1), P(u1, v1, w1), P(u0, v1, w1)], col)
        if 'a' not in sin:
            m.cara([P(u0, v1, w1), P(u1, v1, w1), P(u1, v1, w0), P(u0, v1, w0)], col)
        if 'b' not in sin:
            m.cara([P(u0, v0, w0), P(u1, v0, w0), P(u1, v0, w1), P(u0, v0, w1)], col)
        if 'd' not in sin:
            m.cara([P(u1, v0, w1), P(u1, v0, w0), P(u1, v1, w0), P(u1, v1, w1)], col)
        if 'i' not in sin:
            m.cara([P(u0, v0, w0), P(u0, v0, w1), P(u0, v1, w1), P(u0, v1, w0)], col)

    def perfil(self, m, u0, u1, pts, col, tapas=True, cerrado=True, paso=9.0):
        """Moldura: polígono [(w, v)] antihorario (w hacia la derecha) que corre de u0 a u1. cerrado=False: sin la última cara."""
        k = max(1, math.ceil((u1 - u0) / paso))
        U = np.linspace(u0, u1, k + 1)
        for a, b in list(zip(pts, [*pts[1:], pts[0]]))[:None if cerrado else -1]:
            for x0, x1 in zip(U, U[1:]):
                m.cara([self.P(x1, a[1], a[0]), self.P(x1, b[1], b[0]), self.P(x0, b[1], b[0]), self.P(x0, a[1], a[0])], col)
        if tapas:
            for t in triangula(Polygon(pts)):
                m.tri([[self.P(u0, v, w) for w, v in t]], col); m.tri([[self.P(u1, v, w) for w, v in t[::-1]]], col)


def ojiva(c, v0, an, imp, al, n=5):
    """Hueco de arco apuntado: centro c, base v0, ancho an, imposta en v = imp y clave en imp + al."""
    a = an / 2; h = a * 1.25
    R = (a * a + h * h) / (2 * a)
    t = np.linspace(0, math.asin(min(1, h / R)), n + 1)
    x, y = -a + R - R * np.cos(t), R * np.sin(t) * al / h
    izq = [(c + q, imp + w) for q, w in zip(x, y)]
    der = [(2 * c - q, w) for q, w in izq[::-1][1:]]
    return Polygon([(c - a, v0), (c + a, v0), *der[::-1], *izq[::-1][1:]] if v0 < imp - 1e-6 else [*der[::-1], *izq[::-1][1:]]).buffer(0)


def medio(c, v0, an, imp, n=8):
    """Hueco de arco de medio punto."""
    a = an / 2
    return Polygon([(c - a, v0), (c + a, v0)] + [(c + a * math.cos(t), imp + a * math.sin(t)) for t in np.linspace(0, math.pi, n + 1)]).buffer(0)


def partes(g):
    """Polígonos con área de lo que devuelva shapely."""
    if g.is_empty:
        return []
    return [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == 'Polygon' and q.area > 1e-5]


# ---------- pátina: tono, salitre, musgo y escarcha según el sitio ----------
def escarcha(p):
    """Cuánto hielo hay en cada sitio, de 0 a 1."""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    dentro = y < 5.6
    gal = ((x < -5.7) & (x > -12.4) & (z < 9)) * ss(3, -11.5, z)
    sala = (z < -12.9) * np.where(x < -5, .8, .5)
    torre = ((np.abs(x) < 4.8) & (z > -12.9) & (z < -5.3)) * .38
    return np.where(dentro, np.maximum.reduce([gal, sala, torre]), .0) + ((np.abs(x) < 6) & (z > .1) & (z < 8.3) & (y > 2.1) & (y < 8)) * .3


def patina(p, n, c, musgo=1.0):
    r, g = fbm(p, .42, 1), fbm(p, 1.9, 4, 2)
    c = c * (.78 + .5 * r)[..., None] * (.86 + .28 * g)[..., None]
    y = p[..., 1]
    fuera = np.clip((np.abs(p[..., 0]) - 11.8) / .5, 0, 1) + (p[..., 2] > 9.05) + (p[..., 2] < -21) + (y > 5.6)
    # musgo: en lo que mira arriba y hacia los pies, por manchas
    w = ss(.5, .74, fbm(p, .55, 9)) * np.clip(.25 + .9 * np.clip(n[..., 1], 0, 1) + .5 * ss(3.4, -4, y), 0, 1) * np.clip(fuera, 0, 1) * musgo
    c = c * (1 - w[..., None] * .8) + color(0x4d5434) * w[..., None] * .8
    s = ss(.6, .82, fbm(p * [1, .35, 1], 1.1, 14)) * .4 * (n[..., 1] < .5)
    c = c * (1 - s[..., None]) + color(0xb8c2c8) * s[..., None]
    e = escarcha(p); e = ss(1.02 - e, 1.28 - e, fbm(p, 1.3, 21) + .22) * np.clip(e * 1.5, 0, .85)
    return c * (1 - e[..., None]) + color(0xc4dbe8) * e[..., None]


def oxido(p, c):
    r = fbm(p, 3.1, 30, 2)[..., None]
    q = c * (.75 + .5 * r)
    w = ss(.5, .7, r)
    return q * (1 - w) + color(OXIDO) * w * np.clip(q.sum(-1, keepdims=True) / .12, .4, 1.3)


def hornea(p, n, c):
    f = np.ones(p.shape)
    for q, r, k in LUCES:
        d = q - p
        D = np.linalg.norm(d, axis=-1, keepdims=True) + 1e-6
        if D.min() > 4 * r:
            continue
        lado = np.clip((d * n).sum(-1, keepdims=True) / D * .75 + .3, 0, 1)
        f = f + k * lado / (1 + (D / r) ** 2) ** 2
    return c * f


def luz(x, y, z, r=1.8, i=1.6, col=0xc4dcf0):
    LUCES.append((np.array([x, y, z], float), r, color(col) * i))


def suelda(p, n, c):
    """Vértices en el mismo sitio y del mismo color: normal media (si no se anulan, como en una chapa de dos caras)."""
    q = p.reshape(-1, 3); m = n.reshape(-1, 3)
    _, inv = np.unique(np.round(np.c_[q * 1e3, c.reshape(-1, 3) * 40]).astype(np.int64), axis=0, return_inverse=True); inv = inv.reshape(-1)
    s = np.stack([np.bincount(inv, m[:, k]) for k in range(3)], 1); L = np.linalg.norm(s, axis=1, keepdims=True); s = (s / np.maximum(L, 1e-9))[inv]
    ok = ((s * m).sum(1) > .3)[:, None]
    return np.where(ok, s, m).reshape(p.shape)


def nodo(nombre, que, extras=None, ao=1.0, limpio=False):
    """que: Malla o Pieza. Lo que comparte textura de sillar va en un solo nodo; los demás tipos, con su sufijo.

    Prefijos del motor: vis_ (con sombra), nocast_ (sin sombra), nocast_ceil_ (se oculta en la vista aérea), vis_wall_NN (se
    transparenta delante de la bola, con `seg` y `h`), vis_alto_ (se desvanece si tapa), nocast_lod1_ (sobra en Baja)."""
    if isinstance(que, Malla):
        que = {que.tipo: que}
    grupos = {}
    for t, m in que.items():
        if m.p:
            grupos.setdefault(MISMO.get(t, t), []).append(m)
    for j, (tipo, ms) in enumerate(grupos.items()):
        P, N, U, K = [], [], [], []
        for m in ms:
            p, n, uv, c = (np.concatenate(v) for v in (m.p, m.n, m.uv, m.c))
            if m.tipo in SOLDADO:
                n = suelda(p, n, c); uv = np.broadcast_to(np.array(PARCHES[0]), uv.shape)
            if m.tipo in ('sillar', 'labra', 'talla') and not limpio:
                c = patina(p, n, c * TONO)
            elif m.tipo == 'hierro':
                c = oxido(p, c)
            if tipo not in ('luz', 'mancha', 'roca'):
                c = hornea(p, n, c)
            P.append(p); N.append(n); U.append(uv); K.append(c)
        p, n, uv, c = (np.concatenate(v).reshape(-1, k) for v, k in ((P, 3), (N, 3), (U, 2), (K, 3)))
        c = np.clip(c, 0, 1)
        _, i, inv = np.unique(np.round(np.c_[p * 2e3, n * 40, uv * 2e3, c * 90]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        nom = nombre if len(grupos) == 1 else f'{nombre}{"abcdef"[j]}' if 'vis_wall' in nombre else nombre if tipo == 'sillar' else f'{nombre}_{tipo}'
        assert nom not in NODOS, nom
        NODOS[nom] = dict(tipo=tipo, p=p[i], n=n[i], uv=uv[i], c=c[i], t=inv.reshape(-1).astype(np.int32), extras=extras or {}, ao=ao)


JUNTOS = {}


def comun_a(nombre, tipo):
    """Malla que llenan varias piezas y sale como un solo nodo (cierra)."""
    return JUNTOS.setdefault(nombre, Malla(tipo))


def apoya_manchas():
    """Cada mancha necesita pared entera detrás, a menos de 6 cm y en su plano. Si no la tiene se corre a los lados; si tampoco, se quita:
    sobre una reja, un arco o el canto de un muro se vería flotar."""
    from shapely.ops import unary_union
    T_, N_ = [], []
    for k, v in NODOS.items():
        if v['tipo'] in ('sillar', 'roca'):
            t = v['p'][v['t']].reshape(-1, 3, 3); n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); L = np.linalg.norm(n, axis=1); ok = (L > 1e-6) & (np.abs(n[:, 1]) < .1 * L)
            T_.append(t[ok]); N_.append(n[ok] / L[ok, None])
    t, n = np.concatenate(T_), np.concatenate(N_); lo, hi = t.min(1), t.max(1); azar_ = np.random.default_rng(7); movidas = quitadas = 0
    for m in (m for m in JUNTOS.values() if m.tipo == 'mancha'):
        P, buenas = [np.asarray(q, float) for q in m.p], []
        # las caras llegan de dos en dos triángulos
        q = np.concatenate([x.reshape(-1, 3, 3) for x in P]); nn = np.concatenate([x.reshape(-1, 3, 3) for x in m.n]); uv = np.concatenate([x.reshape(-1, 3, 2) for x in m.uv]); c = np.concatenate([x.reshape(-1, 3, 3) for x in m.c])
        for i in range(0, len(q), 2):
            w = nn[i, 0]; u = np.array([w[2], 0, -w[0]]); u /= np.linalg.norm(u)
            for intento in range(16):
                d = np.zeros(3) if not intento else u * azar_.uniform(-.25, .25) * (1 + intento / 3) + np.array([0, azar_.uniform(-.1, .1) * (1 + intento / 4), 0])
                e = q[i:i + 2].reshape(-1, 3) + d; a, b = e.min(0) - .1, e.max(0) + .1
                j = np.where((lo < b).all(1) & (hi > a).all(1) & (n @ w > .985))[0]; h = ((e[0] - t[j, 0]) * w).sum(1); j = j[(h > -.004) & (h < .06)]
                if not len(j):
                    continue
                en2 = lambda x: np.stack([x @ u, x[..., 1]], -1)
                pared_ = unary_union([Polygon(x).buffer(.004) for x in en2(t[j])]); yo = Polygon(en2(e)[[0, 1, 2, 5]])
                if yo.difference(pared_).area < .01 * yo.area:
                    buenas.append((i, d)); movidas += intento > 0; break
            else:
                quitadas += 1
        ii = [k for i, _ in buenas for k in (i, i + 1)]; D = np.array([d for _, d in buenas for _ in (0, 1)]).reshape(-1, 1, 3)
        m.p[:], m.n[:], m.uv[:], m.c[:] = ([x] for x in (q[ii] + D, nn[ii], uv[ii], c[ii]))
    print(f'manchas: {movidas} recolocadas, {quitadas} quitadas por no tener pared detrás')


def cierra():
    apoya_manchas()
    for k, m in JUNTOS.items():
        nodo(k, m)


_n = [0]


def pared(pieza, a, b, h, **extras):
    """Muro junto a la pista: se transparenta cuando queda entre la cámara y la bola. a, b: extremos (x, z); h: alto sobre el suelo.
    g: medio grueso de lo dibujado; el motor aclara el muro también con la cámara dentro y lo pinta antes que luces y brumas."""
    assert 'mancha' not in pieza, 'una mancha en un muro que se aclara escribe profundidad y agujerea la pared'
    f = frente(pieza, a, b)
    if f:
        extras['f'] = f
    nodo(f'vis_wall_{_n[0]:02d}', pieza, dict(seg=r2(*a, *b), h=float(h), g=.32, **extras)); _n[0] += 1


def frente(pieza, a, b):
    """Hacia dónde mira un muro de una sola cara: (nx, nz), o None si tiene dos. Por detrás no hay piedra, solo el revés de sus rejas y arcos:
    el motor lo quita entero cuando la cámara está a ese lado (extra `f`)."""
    u = np.array([b[0] - a[0], 0, b[1] - a[1]], float); N = np.array([-u[2], 0, u[0]]) / np.linalg.norm(u); s = [0.0, 0.0]
    for k in ('sillar', 'labra'):
        for t in (pieza[k].p if k in pieza else []):
            t = np.asarray(t, float).reshape(-1, 3, 3); n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); L = np.linalg.norm(n, axis=1); c = (n @ N) / np.maximum(L, 1e-9)
            s[0] += L[c > .9].sum() / 2; s[1] += L[c < -.9].sum() / 2
    return None if min(s) > .04 * max(s) else r2(*(N[[0, 2]] * (1 if s[0] > s[1] else -1)))


def guarda(tmp, raiz):
    np.savez(Path(tmp) / 'nodos.npz', **{f'{k}/{q}': v[q] for k, v in NODOS.items() for q in ('p', 'n', 'uv', 'c', 't')})
    meta = dict(raiz=raiz, textura=TEXTURA, nodos=[dict(nombre=k, tipo=v['tipo'], extras=v['extras'], ao=v['ao']) for k, v in NODOS.items()])
    (Path(tmp) / 'nodos.json').write_text(json.dumps(meta), encoding='utf8')
    return sum(len(v['t']) // 3 for v in NODOS.values())
