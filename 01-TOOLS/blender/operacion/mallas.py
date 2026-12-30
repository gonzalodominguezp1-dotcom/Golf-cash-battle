"""Mallas del modelo de La Gran Operación: Python normal con numpy y shapely, sin Blender. Coordenadas del juego (x, y arriba, z sur),
colores 0xRRGGBB. Cada pieza se suelda sola: los puntos en el mismo sitio comparten una normal suave."""
import json
import math
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import Polygon, box
from shapely.prepared import prep

import trazado as T

NODOS, PIEZAS = {}, {}
TIPOS = ('mate', 'carne', 'acero', 'tela', 'luz')
_R = np.random.default_rng(3).random((32, 32, 32))


def color(h, k=1.0):
    if not isinstance(h, (int, np.integer)):
        return np.asarray(h, float) * k
    return np.array([((h >> s) & 255) / 255 for s in (16, 8, 0)]) ** 2.2 * k


def ss(a, b, v):
    t = np.clip((np.asarray(v, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mezcla(a, b, k):
    k = np.asarray(k, float)[..., None]
    return color(a) * (1 - k) + color(b) * k


def ruido(x, z, f=1.0, s=0.0, y=0.0):
    q = np.stack(np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float), np.asarray(z, float)), -1) * f + s * 7.31 + 1000
    i = np.floor(q).astype(int); t = q - i; t = t * t * (3 - 2 * t); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = np.prod(np.where([a, b, c], t, 1 - t), -1)
                o = o + w * _R[(i[..., 0] + a) % 32, (i[..., 1] + b) % 32, (i[..., 2] + c) % 32]
    return o


def _sube(b, L):
    e = min(.6, L / 4); f = lambda t: e * (t ** 3 - t ** 4 / 2); b = np.asarray(b, float)
    return np.select([b <= 0, b <= e, b <= L - e, b >= L], [0 * b, f(b / e), e / 2 + (b - e), 0 * b + L - e], L - e - f((L - b) / e))


def altura(x, z):
    """La misma cuenta que groundHeight (se comprueba con node en build_operacion.py)."""
    x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float)); s = T.hoyo['slopes'][0]
    h = np.where(z <= T.CUESTA[2], T.H_CUERPO, T.H_CAMA)
    b = s['d'] / 2 - (z - s['z']); dentro = (np.abs(x - s['x']) <= s['w'] / 2 + .3) & (b >= -1e-6) & (b <= s['d'] + 1e-6)
    return np.where(dentro, s['base'] + s['accel'] / 9.8 * _sube(b, s['d']), h)


class Malla:
    def __init__(self):
        self.p, self.n, self.c, self.t, self.k = [], [], [], [], 0; self.visto = 0

    def marca(self, nombre):
        """Da nombre a lo añadido desde la última marca: monta.py comprueba que las piezas con nombre no se atraviesan."""
        b = sum(len(p) for p in self.p[:self.visto]); assert nombre not in PIEZAS and len(self.p) > self.visto, nombre
        PIEZAS[nombre] = (np.concatenate(self.p[self.visto:]), np.concatenate(self.t[self.visto:]) - b); self.visto = len(self.p); return self

    def pon(self, p, t, col, mira=None, suave=True):
        """p (N, 3), t (M, 3). mira: punto del que las caras se alejan ('fuera' = centro), o vector hacia el que miran."""
        p = np.asarray(p, float).reshape(-1, 3); t = np.asarray(t, int).reshape(-1, 3)
        c = np.broadcast_to(color(col) if isinstance(col, (int, np.integer)) else np.asarray(col, float), p.shape)
        q = p[t]; f = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); ok = np.linalg.norm(f, axis=1) > 1e-10; t, f, q = t[ok], f[ok], q[ok]
        if mira is not None:
            if isinstance(mira, str):
                s = np.sign((f * (q.mean(1) - p.mean(0))).sum())
            else:
                s = np.sign((f @ np.asarray(mira, float)).sum())
            if s < 0:
                t, f = t[:, ::-1], -f
        if not suave:
            c = c[t].reshape(-1, 3); p = p[t].reshape(-1, 3); n = np.repeat(f / np.linalg.norm(f, axis=1)[:, None], 3, 0); t = np.arange(len(p)).reshape(-1, 3)
        else:
            _, inv = np.unique(np.round(p * 2e3).astype(np.int64), axis=0, return_inverse=True); inv = inv.reshape(-1)
            a = np.zeros((inv.max() + 1, 3))
            for k in range(3):
                np.add.at(a, inv[t[:, k]], f)
            n = a / np.maximum(np.linalg.norm(a, axis=1), 1e-12)[:, None]; n = n[inv]
        self.p.append(p); self.n.append(n); self.c.append(np.array(c)); self.t.append(t + self.k); self.k += len(p)
        return self

    def rejilla(self, G, col, cierra=False, mira=None):
        """Malla de una cuadrícula (n, m, 3). cierra: une la última fila con la primera."""
        G = np.asarray(G, float); n, m = G.shape[:2]; i, j = np.meshgrid(np.arange(n if cierra else n - 1), np.arange(m - 1), indexing='ij'); i2 = (i + 1) % n
        a, b, c, d = i * m + j, i2 * m + j, i2 * m + j + 1, i * m + j + 1
        t = np.stack([np.stack([a, b, c], -1), np.stack([a, c, d], -1)], 2).reshape(-1, 3)
        if not isinstance(col, (int, np.integer)):
            col = np.broadcast_to(np.asarray(col, float), G.shape).reshape(-1, 3)
        return self.pon(G.reshape(-1, 3), t, col, mira)

    def bola(self, c, r, col, n=14, R=None, forma=None):
        """Elipsoide de radios r. forma(dirección) -> factor del radio; col puede ser función(dirección)."""
        a = np.linspace(0, math.tau, n + 1); b = np.linspace(0, math.pi, max(4, n // 2) + 1); A, B = np.meshgrid(a, b, indexing='ij')
        D = np.stack([np.sin(B) * np.cos(A), np.cos(B), np.sin(B) * np.sin(A)], -1); G = D * np.broadcast_to(r, (3,))
        if forma:
            G = G * forma(D)[..., None]
        if R is not None:
            G = G @ np.asarray(R).T
        return self.rejilla(G + c, col(D) if callable(col) else col, mira='fuera')

    def tubo(self, pts, r, col, n=10, tapas=True, fin=1.0):
        """Tubo por una línea; r: número o radio por punto. Las puntas se redondean."""
        q = np.asarray(pts, float); r = np.broadcast_to(np.asarray(r, float), (len(q),)).copy()
        if tapas:
            d0, d1 = q[0] - q[1], q[-1] - q[-2]; d0 /= np.linalg.norm(d0); d1 /= np.linalg.norm(d1); s = [(1.0, .02), (.92, .4), (.7, .72), (.38, .93)]
            q = np.array([*[q[0] + d0 * r[0] * a * fin for a, _ in s], *q, *[q[-1] + d1 * r[-1] * a * fin for a, _ in s[::-1]]]); r = np.array([*[r[0] * b for _, b in s], *r, *[r[-1] * b for _, b in s[::-1]]])
        if not isinstance(col, (int, np.integer)) and np.ndim(col) == 2 and tapas:
            col = np.concatenate([np.repeat(col[:1], 4, 0), col, np.repeat(col[-1:], 4, 0)])
        d = np.gradient(q, axis=0); d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
        e = np.array([0, 1.0, 0]) if abs(d[0][1]) < .8 else np.array([1.0, 0, 0]); G = []; a = np.linspace(0, math.tau, n + 1)
        for c, t, k in zip(q, d, r):
            u = np.cross(t, e); u /= np.linalg.norm(u); w = np.cross(u, t); e = w; G.append(c + k * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w))
        G = np.array(G); m = len(self.p); self.rejilla(G, col if isinstance(col, (int, np.integer)) or np.ndim(col) == 1 else np.repeat(np.asarray(col)[:, None], n + 1, 1))
        # orientación: hacia fuera del eje
        t = self.t[m]; p, nn = self.p[m], self.n[m]; eje = np.repeat(q, n + 1, 0)
        if ((p - eje) * nn).sum() < 0:
            self.t[m] = t[:, ::-1]; self.n[m] = -nn
        return self

    def torno(self, perfil, col, en=(0, 0, 0), n=20, R=None):
        """Revolución de [(radio, y)] alrededor de y."""
        a = np.linspace(0, math.tau, n + 1); P = np.asarray(perfil, float)
        G = np.stack([P[:, 0] * np.cos(a)[:, None], np.broadcast_to(P[:, 1], (n + 1, len(P))), P[:, 0] * np.sin(a)[:, None]], -1)
        if R is not None:
            G = G @ np.asarray(R).T
        return self.rejilla(G + np.asarray(en, float), col, mira='fuera')

    def caja(self, a, b, col, R=None, en=(0, 0, 0)):
        (x0, y0, z0), (x1, y1, z1) = a, b
        p = np.array([[x, y, z] for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)], float)
        t = [[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]]
        if R is not None:
            p = p @ np.asarray(R).T
        return self.pon(p + np.asarray(en, float), t, col, 'fuera', suave=False)

    def campo(self, g, paso, y, col):
        """Superficie sobre un polígono, troceada a `paso`. y(x, z) o número; col(x, z) o color."""
        P, Tt, k = [], [], 0; x0, z0, x1, z1 = g.bounds; pg = prep(g)
        for x in np.arange(math.floor(x0 / paso) * paso, x1, paso):
            for z in np.arange(math.floor(z0 / paso) * paso, z1, paso):
                b = box(x, z, x + paso, z + paso)
                if not pg.intersects(b):
                    continue
                if pg.contains(b):
                    P += [(x, z), (x + paso, z), (x + paso, z + paso), (x, z + paso)]; Tt += [(k, k + 1, k + 2), (k, k + 2, k + 3)]; k += 4; continue
                w = g.intersection(b)
                for q in (w.geoms if hasattr(w, 'geoms') else [w]):
                    if q.geom_type != 'Polygon' or q.area < 1e-7:
                        continue
                    for t in shapely.constrained_delaunay_triangles(q).geoms:
                        P += list(t.exterior.coords)[:3]; Tt.append((k, k + 1, k + 2)); k += 3
        P, Tt = np.array(P), np.array(Tt)
        # todas las caras miran arriba
        q = P[Tt]; s = (q[:, 1, 0] - q[:, 0, 0]) * (q[:, 2, 1] - q[:, 0, 1]) - (q[:, 1, 1] - q[:, 0, 1]) * (q[:, 2, 0] - q[:, 0, 0]); Tt[s > 0] = Tt[s > 0][:, ::-1]
        h = y(P[:, 0], P[:, 1]) if callable(y) else np.full(len(P), y)
        return self.pon(np.c_[P[:, 0], h, P[:, 1]], Tt, col(P[:, 0], P[:, 1]) if callable(col) else col)

    def barrido(self, an, perfil, base, col, dentro=1):
        """Moldura por un anillo cerrado (N, 2). perfil: [(d hacia dentro, y sobre base)]. base(x, z) altura; col(x, z, i) color del punto i."""
        p = np.asarray(an, float); d = np.roll(p, -1, 0) - p; L = np.linalg.norm(d, axis=1); p, d, L = p[L > 1e-6], d[L > 1e-6], L[L > 1e-6]
        q = []
        for a, v, l in zip(p, d, L):          # tramos de 45 cm como mucho
            k = max(1, math.ceil(l / .45)); q += [a + v * i / k for i in range(k)]
        p = np.array(q); d = np.roll(p, -1, 0) - p; d /= np.linalg.norm(d, axis=1)[:, None]; n = np.stack([-d[:, 1], d[:, 0]], 1); a = np.roll(n, 1, 0); m = a + n
        m /= np.linalg.norm(m, axis=1)[:, None]; m /= np.maximum((m * n).sum(1), .55)[:, None]
        area = (p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum(); m = m * (1 if area > 0 else -1) * dentro
        P = np.asarray(perfil, float); h = base(p[:, 0], p[:, 1]); G = np.zeros((len(p), len(P), 3)); C = np.zeros_like(G)
        for i, (w, y) in enumerate(P):
            x = p + m * w; G[:, i] = np.stack([x[:, 0], h + y, x[:, 1]], 1); C[:, i] = col(p[:, 0], p[:, 1], i)
        k = len(self.p); self.rejilla(G, C, cierra=True)
        arriba = P[:, 1].argmax(); nn = self.n[k].reshape(len(p), len(P), 3)
        if nn[:, arriba, 1].mean() < 0:
            self.t[k] = self.t[k][:, ::-1]; self.n[k] = -self.n[k]
        return self


def nodo(nombre, malla, tipo, ao=1.0, **extras):
    assert tipo in TIPOS and nombre not in NODOS and malla.p, nombre
    p, n, c, t = (np.concatenate(v) for v in (malla.p, malla.n, malla.c, malla.t))
    _, i, inv = np.unique(np.round(np.c_[p * 2e3, n * 40, c * 200]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    t = inv.reshape(-1)[t]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]      # sin caras degeneradas: Blender se cierra
    usa, t = np.unique(t, return_inverse=True); i = i[usa]
    NODOS[nombre] = dict(tipo=tipo, p=p[i], n=n[i], c=np.clip(c[i], 0, 1), t=t.reshape(-1).astype(np.int32), extras=extras, ao=ao)


def guarda(tmp):
    np.savez(Path(tmp) / 'piezas.npz', **{f'{k}/{q}': v[i] for k, v in PIEZAS.items() for i, q in enumerate(('p', 't'))})
    np.savez(Path(tmp) / 'nodos.npz', **{f'{k}/{q}': v[q] for k, v in NODOS.items() for q in ('p', 'n', 'c', 't')})
    (Path(tmp) / 'nodos.json').write_text(json.dumps([dict(nombre=k, tipo=v['tipo'], extras=v['extras'], ao=v['ao']) for k, v in NODOS.items()]), encoding='utf8')
    return sum(len(v['t']) // 3 for v in NODOS.values())


def gira(ry=0.0, rx=0.0, rz=0.0):
    c, s = math.cos(ry), math.sin(ry); Y = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); c, s = math.cos(rx), math.sin(rx); X = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    c, s = math.cos(rz), math.sin(rz); return Y @ X @ np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
