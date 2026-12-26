"""Piezas del Salón Arcade con numpy: caras con celda del atlas, cajas biseladas, tubos, perfiles y muebles.

Metros y ejes del juego (x este, y arriba, z sur). Malla.objeto() pasa a los de Blender (x, -z, y).
Cada cara lleva su trozo de atlas; la luz va aparte, en el segundo juego de UV (lo hace build_arcade.py).
"""
import math

import bpy
import numpy as np

TAU = math.tau


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def giro(ry=0.0, rx=0.0, rz=0.0):
    c, s = math.cos, math.sin
    Y = np.array([[c(ry), 0, s(ry)], [0, 1, 0], [-s(ry), 0, c(ry)]])
    X = np.array([[1, 0, 0], [0, c(rx), -s(rx)], [0, s(rx), c(rx)]])
    Z = np.array([[c(rz), -s(rz), 0], [s(rz), c(rz), 0], [0, 0, 1]])
    return Y @ X @ Z


class Marco:
    """Sitio, giro y escala. El frente de las piezas mira a +z local; ry = atan2(dx, dz) las orienta hacia (dx, dz)."""

    def __init__(self, o=(0, 0, 0), ry=0.0, rx=0.0, rz=0.0, esc=1.0, R=None):
        self.o, self.R = np.asarray(o, float), (giro(ry, rx, rz) if R is None else R) * esc

    def __call__(self, p):
        return np.asarray(p, float) @ self.R.T + self.o

    def por(self, o=(0, 0, 0), ry=0.0, rx=0.0, rz=0.0, esc=1.0):
        return Marco(self(np.asarray(o, float)[None])[0], R=self.R @ giro(ry, rx, rz) * esc)


YO = Marco()


class Malla:
    ATLAS = {}

    def __init__(self):
        self.v, self.f, self.uv, self.s, self.k = [], [], [], [], 0

    def celda(self, c, u0=0.0, v0=0.0, u1=1.0, v1=1.0):
        a = self.ATLAS[c]
        return a[0] + (a[2] - a[0]) * u0, a[1] + (a[3] - a[1]) * v0, a[0] + (a[2] - a[0]) * u1, a[1] + (a[3] - a[1]) * v1

    def mete(self, p, caras, uvs, liso=False):
        """p (n, 3); caras: tuplas de índices antihorarias vistas de fuera; uvs: una lista de (u, v) por cara."""
        self.v.append(np.asarray(p, float))
        for c, u in zip(caras, uvs):
            self.f.append(tuple(i + self.k for i in c))
            self.uv.append(u)
            self.s.append(liso)
        self.k += len(p)

    def cara(self, M, pts, c, rec=(0, 0, 1, 1), uv=None):
        """Polígono convexo. Con cuatro puntos: abajo izq., abajo der., arriba der., arriba izq. mirando de frente."""
        u0, v0, u1, v1 = self.celda(c, *rec)
        if uv is not None:
            q = [(u0 + (u1 - u0) * a, v0 + (v1 - v0) * b) for a, b in uv]
        elif len(pts) == 4:
            q = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        else:
            q = [((u0 + u1) / 2, (v0 + v1) / 2)] * len(pts)
        self.mete(M(pts), [tuple(range(len(pts)))], [q])

    def pared(self, M, pts, c, tw=4.0, th=4.0, varia=None):
        """Cara de cuatro puntos con la celda repetida cada tw x th m (el atlas no se puede repetir solo)."""
        a, b, d, e = (np.asarray(p, float) for p in pts)
        n, m = max(1, round(np.linalg.norm(b - a) / tw)), max(1, round(np.linalg.norm(e - a) / th))
        en = lambda s, t: (a * (1 - s) + b * s) * (1 - t) + (e * (1 - s) + d * s) * t
        for i in range(n):
            for j in range(m):
                self.cara(M, [en(i / n, j / m), en((i + 1) / n, j / m), en((i + 1) / n, (j + 1) / m), en(i / n, (j + 1) / m)], varia() if varia else c)

    def caja(self, M, a, b, c, bisel=0.0, canto='canto_osc', sin=(), **caras):
        """Caja de la esquina a a la b. c: celda; mx, px, my, py, mz, pz: celda de una cara; sin: caras que no van."""
        (x0, y0, z0), (x1, y1, z1), q = a, b, bisel
        d = {k: caras.get(k, c) for k in ('mx', 'px', 'my', 'py', 'mz', 'pz')}
        X0, X1, Y0, Y1, Z0, Z1 = x0 + q, x1 - q, y0 + (0 if 'my' in sin else q), y1 - q, z0 + q, z1 - q
        F = {'pz': [(X0, Y0, z1), (X1, Y0, z1), (X1, Y1, z1), (X0, Y1, z1)], 'mz': [(X1, Y0, z0), (X0, Y0, z0), (X0, Y1, z0), (X1, Y1, z0)],
             'px': [(x1, Y0, Z1), (x1, Y0, Z0), (x1, Y1, Z0), (x1, Y1, Z1)], 'mx': [(x0, Y0, Z0), (x0, Y0, Z1), (x0, Y1, Z1), (x0, Y1, Z0)],
             'py': [(X0, y1, Z1), (X1, y1, Z1), (X1, y1, Z0), (X0, y1, Z0)], 'my': [(X0, y0, Z0), (X1, y0, Z0), (X1, y0, Z1), (X0, y0, Z1)]}
        for k, p in F.items():
            if k not in sin and d[k]:
                self.cara(M, p, d[k])
        if not q:
            return
        E = [[(X0, Y1, z1), (X1, Y1, z1), (X1, y1, Z1), (X0, y1, Z1)], [(X1, Y1, z0), (X0, Y1, z0), (X0, y1, Z0), (X1, y1, Z0)],
             [(x1, Y1, Z1), (x1, Y1, Z0), (X1, y1, Z0), (X1, y1, Z1)], [(x0, Y1, Z0), (x0, Y1, Z1), (X0, y1, Z1), (X0, y1, Z0)],
             [(X1, Y0, z1), (x1, Y0, Z1), (x1, Y1, Z1), (X1, Y1, z1)], [(x0, Y0, Z1), (X0, Y0, z1), (X0, Y1, z1), (x0, Y1, Z1)],
             [(x1, Y0, Z0), (X1, Y0, z0), (X1, Y1, z0), (x1, Y1, Z0)], [(X0, Y0, z0), (x0, Y0, Z0), (x0, Y1, Z0), (X0, Y1, z0)],
             [(X1, Y1, z1), (x1, Y1, Z1), (X1, y1, Z1)], [(x0, Y1, Z1), (X0, Y1, z1), (X0, y1, Z1)], [(x1, Y1, Z0), (X1, Y1, z0), (X1, y1, Z0)], [(X0, Y1, z0), (x0, Y1, Z0), (X0, y1, Z0)]]
        if 'my' not in sin:
            E += [[(X0, y0, Z1), (X1, y0, Z1), (X1, Y0, z1), (X0, Y0, z1)], [(X1, y0, Z0), (X0, y0, Z0), (X0, Y0, z0), (X1, Y0, z0)],
                  [(X1, y0, Z1), (X1, y0, Z0), (x1, Y0, Z0), (x1, Y0, Z1)], [(X0, y0, Z0), (X0, y0, Z1), (x0, Y0, Z1), (x0, Y0, Z0)]]
        for p in E:
            self.cara(M, p, canto)

    def torno(self, M, perfil, n, c, liso=True, tapa=None, fondo=None):
        """Perfil [(r, y), ...] de abajo arriba girado alrededor de y. c: celda o una por tramo."""
        g = np.arange(n) / n * TAU
        for i in range(len(perfil) - 1):
            (r0, y0), (r1, y1) = perfil[i], perfil[i + 1]
            cc = c if isinstance(c, str) else c[i]
            u0, v0, u1, v1 = self.celda(cc)
            m = ((u0 + u1) / 2, (v0 + v1) / 2)
            P = [(math.sin(a) * r, y, math.cos(a) * r) for r, y in ((r0, y0), (r1, y1)) for a in g]
            F = [(k, (k + 1) % n, (k + 1) % n + n, k + n) for k in range(n)]
            if r1 < 1e-6:
                F = [(k, (k + 1) % n, k + n) for k in range(n)]
            elif r0 < 1e-6:
                F = [(k, (k + 1) % n + n, k + n) for k in range(n)]
            self.mete(M(P), F, [[m] * len(f) for f in F], liso)
        for (r, y), cc, s in ((perfil[-1], tapa, 1), (perfil[0], fondo, -1)):
            if cc and r > 1e-6:
                p = [(math.sin(a) * r, y, math.cos(a) * r) for a in g[::s]]
                self.cara(M, p, cc, uv=[(0.5 + q[0] / r / 2, 0.5 - q[2] / r / 2) for q in p])

    def bola(self, M, o, r, c, n=10, m=6):
        p = [(math.cos(-math.pi / 2 + math.pi * i / m) * r, math.sin(-math.pi / 2 + math.pi * i / m) * r) for i in range(m + 1)]
        p[0], p[-1] = (0, -r), (0, r)
        # una sola malla de vértices compartidos: el brillo sale suave
        P, F = [(0, -r, 0)], []
        for q, y in p[1:-1]:
            P += [(math.sin(TAU * k / n) * q, y, math.cos(TAU * k / n) * q) for k in range(n)]
        P.append((0, r, 0))
        at = lambda i, k: 1 + (i - 1) * n + k % n
        for k in range(n):
            F.append((0, at(1, k + 1), at(1, k)))
            F.append((at(m - 1, k), at(m - 1, k + 1), len(P) - 1))
            F += [(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)) for i in range(1, m - 1)]
        u0, v0, u1, v1 = self.celda(c)
        if c.startswith('b_'):                             # dibujo con brillo, proyectado desde arriba en los ejes del mundo
            d = unit(np.asarray(P) @ M.R.T)
            q = d[:, [0, 2]] * np.where(d[:, 1:2] > 0, 1, 1 / np.maximum(np.hypot(d[:, :1], d[:, 2:]), 1e-6)) * 0.94
            uv = [(u0 + (u1 - u0) * (a + 1) / 2, v0 + (v1 - v0) * (1 - b) / 2) for a, b in q]
        else:
            uv = [((u0 + u1) / 2, (v0 + v1) / 2)] * len(P)
        self.mete(M(np.asarray(P) + np.asarray(o, float)), F, [[uv[i] for i in f] for f in F], True)

    def tubo(self, puntos, r, n, c, cerrado=False, tapas=False):
        """Tubo por una lista de puntos (ya en el mundo)."""
        P = np.asarray(puntos, float)
        T = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if cerrado else unit(np.gradient(P, axis=0))
        ref = np.where(np.abs(T[:, 1:2]) > 0.93, [[1.0, 0, 0]], [[0, 1.0, 0]])
        if (np.abs(T[:, 1]) > 0.93).any():
            ref = np.broadcast_to([[1.0, 0.0, 0.013]], T.shape)
        A = unit(np.cross(T, ref))
        B = np.cross(A, T)
        g = np.arange(n) / n * TAU
        V = (P[:, None] + (A[:, None] * np.cos(g)[None, :, None] + B[:, None] * np.sin(g)[None, :, None]) * r).reshape(-1, 3)
        L = len(P)
        F = []
        for i in range(L if cerrado else L - 1):
            j = (i + 1) % L
            F += [(i * n + (k + 1) % n, i * n + k, j * n + k, j * n + (k + 1) % n) for k in range(n)]
        u0, v0, u1, v1 = self.celda(c)
        m = ((u0 + u1) / 2, (v0 + v1) / 2)
        self.mete(V, F, [[m] * 4] * len(F), n > 4)
        if tapas and not cerrado:
            self.cara(YO, V[:n], c)
            self.cara(YO, V[-n:][::-1], c)

    def viga(self, a, b, g, c, h=None, sin=()):
        """Barra de sección g x h entre dos puntos del mundo."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        d = b - a
        L = np.linalg.norm(d)
        t = d / L
        up = np.array([0, 1.0, 0]) if abs(t[1]) < 0.95 else np.array([1.0, 0, 0])
        x = unit(np.cross(up, t))
        y = np.cross(t, x)
        h = h or g
        self.caja(Marco(a, R=np.stack([x, y, t], 1)), (-g / 2, -h / 2, 0), (g / 2, h / 2, L), c, sin=sin)

    def prisma(self, M, perfil, x0, x1, lado, borde, dentro=None):
        """Perfil [(z, y), ...] (antihorario mirando desde +x, con z hacia la izquierda) extruido en x."""
        p = np.asarray(perfil, float)
        lo, hi = p.min(0), p.max(0)
        uv = (p - lo) / (hi - lo)
        tri = orejas(p[::-1])
        k = len(p) - 1
        for x, c, s in ((x1, lado, 1), (x0, dentro or lado, -1)):
            if c is None:
                continue
            for t in tri:
                q = [k - i for i in t]
                q = q[::-1] if s < 0 else q
                self.cara(M, [(x, p[i][1], p[i][0]) for i in q], c, uv=[(1 - uv[i][0] if s > 0 else uv[i][0], uv[i][1]) for i in q])
        for i in range(len(p)):
            a, b = p[i], p[(i + 1) % len(p)]
            c = borde if isinstance(borde, str) else borde[i]
            if c:
                self.cara(M, [(x0, a[1], a[0]), (x0, b[1], b[0]), (x1, b[1], b[0]), (x1, a[1], a[0])][::-1], c)

    def junta(self):
        if len(self.v) > 1:
            self.v = [np.concatenate(self.v)]
        return self.v[0] if self.v else np.zeros((0, 3))

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def copia(self, m, M):
        if m.k:
            self.v.append(M(m.junta()))
            self.f += [tuple(i + self.k for i in f) for f in m.f]
            self.uv += m.uv
            self.s += m.s
            self.k += m.k

    def objeto(self, nombre, mat, padre=None, origen=(0, 0, 0), extras=None):
        if not self.f:
            return None
        o = np.asarray(origen, float)
        p = self.junta() - o
        me = bpy.data.meshes.new(nombre)
        me.vertices.add(len(p))
        me.vertices.foreach_set('co', np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).astype(np.float32).ravel())
        ln = np.array([len(f) for f in self.f])
        me.loops.add(int(ln.sum()))
        me.loops.foreach_set('vertex_index', np.concatenate([np.asarray(f) for f in self.f]).astype(np.int32))
        me.polygons.add(len(ln))
        me.polygons.foreach_set('loop_start', np.r_[0, np.cumsum(ln)[:-1]].astype(np.int32))
        me.update(calc_edges=True)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.concatenate([np.asarray(u, float) for u in self.uv]).astype(np.float32).ravel())
        me.polygons.foreach_set('use_smooth', np.array(self.s, bool))
        me.materials.append(mat)
        ob = bpy.data.objects.new(nombre, me)
        for k, v in (extras or {}).items():
            ob[k] = v
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = padre
        ob.location = (o[0], -o[2], o[1])
        return ob


def orejas(p):
    """Triángulos de un polígono simple (recorte de orejas); p antihorario."""
    p = np.asarray(p, float)
    cr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    n = len(p)
    area = sum(p[i][0] * p[(i + 1) % n][1] - p[(i + 1) % n][0] * p[i][1] for i in range(n))
    ix = list(range(n)) if area > 0 else list(range(n))[::-1]
    out = []
    while len(ix) > 3:
        for k in range(len(ix)):
            a, b, c = ix[k - 1], ix[k], ix[(k + 1) % len(ix)]
            if cr(p[a], p[b], p[c]) <= 1e-12:
                continue
            if any(cr(p[a], p[b], p[q]) >= 0 and cr(p[b], p[c], p[q]) >= 0 and cr(p[c], p[a], p[q]) >= 0 for q in ix if q not in (a, b, c)):
                continue
            out.append((a, b, c))
            ix.pop(k)
            break
        else:
            break
    out.append(tuple(ix[:3]))
    return out if area > 0 else [t[::-1] for t in out]


def curva(ctrl, paso=0.6, cerrada=False):
    """Catmull-Rom por los puntos de control, a paso casi constante."""
    c = np.asarray(ctrl, float)
    n = len(c)
    out = []
    for i in range(n if cerrada else n - 1):
        if cerrada:
            a, b, d, e = c[i - 1], c[i], c[(i + 1) % n], c[(i + 2) % n]
        else:
            b, d = c[i], c[i + 1]
            a, e = (c[i - 1] if i else 2 * b - d), (c[i + 2] if i + 2 < n else 2 * d - b)
        for t in np.linspace(0, 1, 24, endpoint=False):
            out.append(0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3))
    out.append(out[0] if cerrada else c[-1])
    out = np.array(out)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]
    m = max(3, int(round(s[-1] / paso)))
    q = np.linspace(0, s[-1], m + 1)
    if cerrada:
        q = q[:-1]
    return np.stack([np.interp(q, s, out[:, k]) for k in range(3)], 1)


# ---------- muebles ----------
PERFIL = [(0.0, 0.0), (0.80, 0.0), (0.80, 0.42), (0.98, 0.52), (0.98, 0.58), (0.70, 0.655), (0.56, 0.985), (0.74, 1.03), (0.76, 1.185), (0.66, 1.235), (0.0, 1.235)]


def mando(G, M, r, palo, bola, base='carbon'):
    G.torno(M, [(r * 1.5, 0), (r * 1.35, r * 0.35)], 10, base, tapa=base)
    G.torno(M, [(r * 0.30, r * 0.3), (r * 0.30, palo)], 6, 'acero')
    G.bola(M, (0, palo + r * 0.55, 0), r, 'b_' + bola if bola in ('rojo', 'coral') else bola, 10, 6)


def boton(G, M, r, c, n=8, aro='metal'):
    G.torno(M, [(r * 1.28, 0), (r * 1.2, r * 0.22)], n, aro, tapa=aro)
    G.torno(M, [(r, r * 0.2), (r, r * 0.48), (r * 0.82, r * 0.62)], n, c, tapa=c)


def recreativa(G, M, neon='n_rosa', lado='lado_0', pan='pan_0', marq='marq_0', bola='rojo', bot='rojo', ancho=0.76, detalle=2):
    """Mueble de 1,235 de alto con el frente hacia +z y centrado en x; M lleva la escala. detalle: 0 lejos, 2 cerca."""
    w, g = ancho / 2, 0.045
    P = np.array(PERFIL) - [0.45, 0]
    borde = [None] + [neon] * 8 + ['mueble2', 'mueble2']
    for s in (-1, 1):
        a, b = sorted((s * w, s * (w - g)))
        G.prisma(M, P[::1], a, b, lado if s > 0 else 'mueble', borde, lado if s < 0 else 'mueble')
    q = 0.028                                          # el cuerpo va metido entre los costados
    x = w - g
    z = lambda i, d=q: (P[i][0] - d, P[i][1])
    fr = lambda a, b, c, **k: G.cara(M, [(-x, a[1], a[0]), (x, a[1], a[0]), (x, b[1], b[0]), (-x, b[1], b[0])], c, **k)
    fr(z(1), z(2), 'mueble')
    fr(z(2), z(3), 'mueble2')
    fr(z(3), z(4), 'canto_osc')
    a, b = np.array(z(4)), np.array(z(5))
    a[1] -= 0.012
    b[1] -= 0.012
    fr(a, b, 'mueble2')
    c, d = np.array(z(5)), np.array(z(6))
    # marco del tubo, hundido
    fr(c, c + (d - c) * 0.07, 'carbon')
    fr(d - (d - c) * 0.07, d, 'carbon')
    i0, i1 = c + (d - c) * 0.07, d - (d - c) * 0.07
    n = np.array([-(d - c)[1], (d - c)[0]]) * -1.0
    n = n / np.linalg.norm(n) * 0.03
    n = n if n[0] < 0 else -n
    j0, j1, xi = i0 + n + (d - c) * 0.05, i1 + n - (d - c) * 0.05, x - 0.055
    V = lambda p, xx: (xx, p[1], p[0])
    for p in ([V(i0, -x), V(i0, x), V(j0, xi), V(j0, -xi)], [V(j1, -xi), V(j1, xi), V(i1, x), V(i1, -x)], [V(i0, x), V(i1, x), V(j1, xi), V(j0, xi)], [V(i1, -x), V(i0, -x), V(j0, -xi), V(j1, -xi)]):
        G.cara(M, p, 'negro')
    G.cara(M, [V(j0, -xi), V(j0, xi), V(j1, xi), V(j1, -xi)], pan)
    fr(d, z(7), 'n_calido' if detalle > 1 else 'mueble')
    e, f = np.array(z(7)), np.array(z(8))
    fr(e, f, marq)
    fr(f, z(9), 'mueble2')
    G.cara(M, [(-x, P[9][1] - q, P[9][0]), (x, P[9][1] - q, P[9][0]), (x, P[10][1] - q, P[10][0]), (-x, P[10][1] - q, P[10][0])], 'tejado')
    G.cara(M, [(x, 0, P[0][0] + q), (-x, 0, P[0][0] + q), (-x, P[10][1], P[0][0] + q), (x, P[10][1], P[0][0] + q)], 'mueble')
    zf = P[1][0] - q + 0.006
    G.cara(M, [(-0.11, 0.10, zf), (0.11, 0.10, zf), (0.11, 0.36, zf), (-0.11, 0.36, zf)], 'puerta')
    if detalle < 1:
        return
    # mandos sobre el tablero inclinado
    m = (a + b) / 2
    inc = math.atan2(b[1] - a[1], a[0] - b[0])
    T = M.por((0, m[1], m[0]), rx=inc)
    mando(G, T.por((-0.19, 0, 0.01)), 0.040, 0.085, bola)
    for i in range(3):
        for k in range(2):
            boton(G, T.por((0.03 + i * 0.085, 0, -0.045 + k * 0.085 - i * 0.012)), 0.027, bot, 8 if detalle > 1 else 6)
