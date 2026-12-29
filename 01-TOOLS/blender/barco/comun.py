"""Lo común del modelo de El Barco del Kraken: trazado, alturas, mallas y nodos. Python normal con shapely, sin Blender:
los nodos se guardan en un .npz y monta.py (dentro de Blender) los convierte en objetos.

Todo en coordenadas del juego: (x, y, z) con y = altura y -z = popa. Los colores son 0xRRGGBB.
"""
import json
import math
import random
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon, box

HERE = Path(__file__).resolve().parent
HOYO = json.loads((HERE / 'trazado.json').read_text(encoding='utf8'))
TEXTURA = ['cubierta', 'madera', 'viga', 'cesped', 'tela', 'bandera']
METROS = dict(cubierta=2.6, madera=2.4, viga=1.5, cesped=1.6, tela=3.0)   # lado de la textura
# el sol bajo del tema aclara y amarillea la madera: aquí se compensa (medido en la miniatura, con el render del juego)
SOL = {k: np.array([.66, .54, .5]) for k in ('cubierta', 'madera', 'viga')}
azar = random.Random(77)
NODOS = {}               # nombre -> dict(tipo, p, n, uv, c, t, extras, padre)
EJES = {}                # nombre -> (x, y, z): nodos vacíos que mueve el motor


def _tabla():
    t = json.loads((HERE / 'alturas.json').read_text())
    return np.array(t['h']), t['x0'], t['z0'], t['paso']


_H, _X0, _Z0, _P = _tabla()


def altura(x, z):
    """Altura del suelo del juego (groundHeight), de una rejilla de 10 cm. Ojo: salta en los cambios de nivel."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    u, v = np.clip((x - _X0) / _P, 0, _H.shape[1] - 1.001), np.clip((z - _Z0) / _P, 0, _H.shape[0] - 1.001)
    i, j = np.floor(v).astype(int), np.floor(u).astype(int)
    a, b = v - i, u - j
    return _H[i, j] * (1 - a) * (1 - b) + _H[i, j + 1] * (1 - a) * b + _H[i + 1, j] * a * (1 - b) + _H[i + 1, j + 1] * a * b


def color(h, k=1.0):
    return np.array([((h >> s) & 255) / 255 for s in (16, 8, 0)]) ** 2.2 * k      # a lineal


def vario(h, k=0.12):
    """El color con un poco de azar en la luz."""
    return color(h) * (1 + azar.uniform(-k, k))


def giro(ry):
    c, s = math.cos(ry), math.sin(ry)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


class Malla:
    """Acumula triángulos. Las caras van en sentido antihorario vistas desde fuera; el UV sale de los metros."""

    def __init__(self, lado=2.0, a_lo_largo=False):
        # a_lo_largo: en lo horizontal, la textura corre por z (las tablas de la cubierta van de proa a popa)
        self.lado, self.largo, self.p, self.n, self.uv, self.c = lado, a_lo_largo, [], [], [], []

    def tri(self, p, col, n=None, uv=None):
        """p: (T, 3, 3). col: 0xRRGGBB, rgb lineal o (T, 3, 3)."""
        p = np.asarray(p, float).reshape(-1, 3, 3)
        nn = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        L = np.linalg.norm(nn, axis=1)
        ok = L > 1e-9
        p, nn = p[ok], nn[ok] / L[ok, None]
        if not len(p):
            return self
        if uv is None:
            ax = np.abs(nn).argmax(1)[:, None]
            u = np.where(ax == 0, p[..., 2], p[..., 0])
            v = np.where(ax == 1, p[..., 2], p[..., 1])
            if self.largo:
                u, v = np.where(ax == 1, v, u), np.where(ax == 1, u, v)
            uv = np.stack([u, v], -1) / self.lado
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

    def caja(self, x0, y0, z0, x1, y1, z1, col, sin=''):
        """Caja recta. `sin`: caras que no se ven, por su inicial: abajo (b), arriba (a), norte, sur, este, oeste."""
        A = lambda x, y, z: (x, y, z)
        F = {'a': [A(x0, y1, z1), A(x1, y1, z1), A(x1, y1, z0), A(x0, y1, z0)], 'b': [A(x0, y0, z0), A(x1, y0, z0), A(x1, y0, z1), A(x0, y0, z1)],
             's': [A(x0, y0, z1), A(x1, y0, z1), A(x1, y1, z1), A(x0, y1, z1)], 'n': [A(x1, y0, z0), A(x0, y0, z0), A(x0, y1, z0), A(x1, y1, z0)],
             'e': [A(x1, y0, z1), A(x1, y0, z0), A(x1, y1, z0), A(x1, y1, z1)], 'o': [A(x0, y0, z0), A(x0, y0, z1), A(x0, y1, z1), A(x0, y1, z0)]}
        for k, f in F.items():
            if k not in sin:
                self.cara(f, col)
        return self

    def liston(self, a, b, ancho, alto, col, arriba=(0, 1, 0)):
        """Viga de sección rectangular entre dos puntos. La textura corre a lo largo."""
        a, b, u = (np.asarray(v, float) for v in (a, b, arriba))
        d = b - a; L = np.linalg.norm(d); d = d / L
        if abs(d @ u) > .999 * np.linalg.norm(u):
            u = np.array([1.0, 0, 0])
        s = np.cross(d, u); s /= np.linalg.norm(s); u = np.cross(s, d)
        s, u = s * ancho / 2, u * alto / 2
        r = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        A, B = [a + s * i + u * j for i, j in r], [b + s * i + u * j for i, j in r]
        o = azar.random()
        for k in range(4):
            q, w = (k + 1) % 4, (ancho if k % 2 == 0 else alto) / self.lado
            self.cara([A[k], A[q], B[q], B[k]][::-1], col, uv=[(0, o), (0, o + w), (L / self.lado, o + w), (L / self.lado, o)][::-1])
        self.cara(A, col); self.cara(B[::-1], col)
        return self

    def poligono(self, g, y, col, abajo=False):
        """Tapa horizontal de un polígono shapely (con huecos). y: número o función(x, z) por vértice."""
        for q in partes(g):
            for t in shapely.constrained_delaunay_triangles(q).geoms:
                r = np.array(t.exterior.coords)[:3]
                if (r[1, 0] - r[0, 0]) * (r[2, 1] - r[0, 1]) - (r[1, 1] - r[0, 1]) * (r[2, 0] - r[0, 0]) > 0:
                    r = r[::-1]
                if abajo:
                    r = r[::-1]
                h = y(r[:, 0], r[:, 1]) if callable(y) else np.full(3, y)
                self.tri([np.c_[r[:, 0], h, r[:, 1]]], col)
        return self

    def prisma(self, g, y0, y1, col, tapa=True, lados=True):
        """Polígono shapely levantado de y0 a y1."""
        for q in partes(g):
            q = shapely.geometry.polygon.orient(q, 1.0)
            if lados:
                for an in [q.exterior, *q.interiors]:
                    c = np.array(an.coords)
                    for a, b in zip(c, c[1:]):
                        self.cara([(b[0], y0, b[1]), (a[0], y0, a[1]), (a[0], y1, a[1]), (b[0], y1, b[1])], col)
            if tapa:
                self.poligono(q, y1, col)
        return self

    def suelo(self, g, col, y=0.0, paso=0.6):
        """Suelo troceado en celdas de `paso`. y: número o función. col puede ser función(x, z) -> rgb lineal (N, 3)."""
        x0, z0, x1, z1 = g.bounds
        for x in np.arange(math.floor(x0 / paso) * paso, x1, paso):
            for z in np.arange(math.floor(z0 / paso) * paso, z1, paso):
                for w in partes(g.intersection(box(x, z, x + paso, z + paso))):
                    m = Malla(self.lado, self.largo).poligono(w, y, 0xffffff)
                    if m.p:
                        p = np.concatenate(m.p)
                        self.tri(p, col(p[..., 0].ravel(), p[..., 2].ravel()).reshape(-1, 3, 3) if callable(col) else col)
        return self

    def torno(self, perfil, lados, en=(0, 0, 0), col=0xffffff, suave=True):
        """Revolución de [(radio, y[, color])] de abajo arriba. suave: normales redondas (con los cantos vivos)."""
        a = np.arange(lados + 1) * math.tau / lados
        P = lambda r, y: np.stack([en[0] + r * np.cos(a), np.full_like(a, en[1] + y), en[2] - r * np.sin(a)], 1)
        for q0, q1 in zip(perfil, perfil[1:]):
            r0, y0, r1, y1 = q0[0], q0[1], q1[0], q1[1]
            c = q1[2] if len(q1) > 2 else col
            A, B = P(r0, y0), P(r1, y1)
            L = math.hypot(r1 - r0, y1 - y0) or 1
            N = np.stack([np.cos(a) * (y1 - y0) / L, np.full_like(a, (r0 - r1) / L), -np.sin(a) * (y1 - y0) / L], 1)
            U = a / math.tau * max(1, round(math.tau * max(r0, r1) / self.lado)) if self.lado else a
            for i in range(lados):
                k = i + 1
                uv = lambda s: [(y0 / self.lado, U[i]), (y0 / self.lado, U[k]), (y1 / self.lado, U[k]), (y1 / self.lado, U[i])]
                V = uv(0)
                self.tri([[A[i], A[k], B[k]], [A[i], B[k], B[i]]], c, n=[[N[i], N[k], N[k]], [N[i], N[k], N[i]]] if suave else None,
                         uv=[[V[0], V[1], V[2]], [V[0], V[2], V[3]]])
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
                for t in (((i, k), (i, k + 1), (i + 1, k + 1)), ((i, k), (i + 1, k + 1), (i + 1, k))):
                    self.tri([[anillos[a][b] for a, b in t]], col, n=[[N[a][b] for a, b in t]])
        return self

    def mete(self, otra, en=(0, 0, 0), ry=0.0, esc=1.0, tono=1.0, M=None):
        """Copia otra malla girada ry (rad, alrededor de y; o con la matriz M), escalada y movida a `en`."""
        R = giro(ry) if M is None else np.asarray(M, float)
        e = np.broadcast_to(np.asarray(esc, float), (3,))
        for p, n, uv, c in zip(otra.p, otra.n, otra.uv, otra.c):
            self.p.append((p * e) @ R.T + np.asarray(en, float)); self.n.append(n @ R.T); self.uv.append(uv); self.c.append(c * tono)
        return self


class Pieza(dict):
    """Un objeto hecho de varios materiales: tipo -> Malla."""

    def __missing__(self, tipo):
        self[tipo] = malla(tipo)
        return self[tipo]

    def pon(self, otra, en=(0, 0, 0), ry=0.0, esc=1.0, M=None, tono=1.0):
        for k, m in otra.items():
            self[k].mete(m, en, ry, esc, tono, M)
        return self

    def nodos(self, nombre, extras=None, padre=None):
        """Un nodo por material: nombre_tipo."""
        for k, m in self.items():
            nodo(f'{nombre}_{k}', m, k, extras, padre)


def partes(g):
    """Polígonos con área de lo que devuelva shapely."""
    if g.is_empty:
        return []
    return [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == 'Polygon' and q.area > 1e-5]


def malla(tipo):
    """Malla nueva con el tamaño de textura de ese material."""
    return Malla(METROS.get(tipo, 1.0), a_lo_largo=tipo == 'cubierta')


def nodo(nombre, m, tipo, extras=None, padre=None):
    """tipo: uno de TEXTURA, o 'liso' (color de vértice), 'metal', 'piel' (el kraken) o 'luz' (brilla solo, sin luces).

    Prefijos del motor: vis_ (con sombra), nocast_ (sin sombra), nocast_ceil_ (se oculta en la vista aérea), vis_wall_NN (se
    transparenta delante de la bola, con `seg` y `h`). Cada nodo es una llamada de dibujo: juntar mucho."""
    if not m.p:
        return
    assert nombre not in NODOS, nombre
    if tipo in SOL:
        m.c = [q * SOL[tipo] for q in m.c]
    p, n, uv, c = (np.concatenate(v).reshape(-1, k) for v, k in ((m.p, 3), (m.n, 3), (m.uv, 2), (m.c, 3)))
    _, i, inv = np.unique(np.round(np.c_[p * 1e4, n * 50, uv * 1e4, c * 255]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    NODOS[nombre] = dict(tipo=tipo, p=p[i], n=n[i], uv=uv[i], c=np.clip(c[i], 0, 1), t=inv.reshape(-1).astype(np.int32), extras=extras or {}, padre=padre)


def pared(k, pieza, a, b, h, **extras):
    """Lo alto que se transparenta cuando queda entre la cámara y la bola. a, b: extremos (x, z); h: alto sobre el suelo.
    solido=True: en la vista del mapa completo se queda opaco."""
    for j, (tipo, m) in enumerate(pieza.items()):
        nodo(f'vis_wall_{k:02d}{"abcdef"[j]}', m, tipo, dict(seg=[float(a[0]), float(a[1]), float(b[0]), float(b[1])], h=float(h), **extras))


def guarda(tmp, raiz):
    np.savez(Path(tmp) / 'nodos.npz', **{f'{k}/{q}': v[q] for k, v in NODOS.items() for q in ('p', 'n', 'uv', 'c', 't')})
    meta = dict(raiz=raiz, textura=TEXTURA, ejes={k: list(v) for k, v in EJES.items()},
                nodos=[dict(nombre=k, tipo=v['tipo'], extras=v['extras'], padre=v['padre']) for k, v in NODOS.items()])
    (Path(tmp) / 'nodos.json').write_text(json.dumps(meta), encoding='utf8')
    return sum(len(v['t']) // 3 for v in NODOS.values())
