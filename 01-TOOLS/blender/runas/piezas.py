"""Piezas de El Umbral Rúnico con numpy: mallas que comparten vértices, sillares biselados en lote, tubos, matas y runas.

Todo en metros y en los ejes del juego (x, y arriba, z hacia el sur); Malla.objeto() pasa a los de Blender (x, -z, y).
"""
import math

import bpy
import numpy as np

TAU = math.tau
# tintes de vértice (lineales) sobre la textura clara de la piedra y del terreno
PIEDRA, OSCURA = (0.84, 0.86, 0.90), (0.55, 0.57, 0.60)
MUSGO, MUSGO_CLARO, TIERRA, TIERRA_OSC = (0.20, 0.32, 0.11), (0.36, 0.48, 0.17), (0.34, 0.23, 0.15), (0.16, 0.11, 0.075)

_R = np.random.default_rng(99).random((32, 32, 32))


def ruido(p, f=1.0):
    """Ruido suave 0..1 en puntos (n, 3)."""
    q = np.asarray(p) * f + 500.0
    i = np.floor(q).astype(int)
    t = q - i
    t = t * t * (3 - 2 * t)
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
                out = out + w * _R[(i[:, 0] + a) % 32, (i[:, 1] + b) % 32, (i[:, 2] + c) % 32]
    return out


def suave(a, b, v):
    t = np.clip((np.asarray(v) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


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
    """Sitio y giro: m(p) lleva puntos locales al mundo."""

    def __init__(self, o=(0, 0, 0), ry=0.0, rx=0.0, rz=0.0, esc=1.0, R=None):
        self.o, self.R = np.asarray(o, float), (giro(ry, rx, rz) if R is None else R) * esc

    def __call__(self, p):
        return np.asarray(p, float) @ self.R.T + self.o

    def v(self, p):
        return unit(np.asarray(p, float) @ self.R.T)

    def por(self, o=(0, 0, 0), ry=0.0, rx=0.0, rz=0.0, esc=1.0):
        return Marco(self(np.asarray(o, float)[None])[0], R=self.R @ giro(ry, rx, rz) * esc)


class Malla:
    def __init__(self):
        self.p, self.n, self.uv, self.c, self.t, self.k = [], [], [], [], [], 0

    def mete(self, p, n, uv, c, t):
        p = np.asarray(p, float)
        if not len(p) or not len(t):
            return
        c = np.asarray(c, float)
        self.p.append(p)
        self.n.append(np.asarray(n, float))
        self.uv.append(np.asarray(uv, float))
        self.c.append(np.broadcast_to(c, (len(p), 3)).copy())
        self.t.append(np.asarray(t, int) + self.k)
        self.k += len(p)

    def junta(self):
        if len(self.p) > 1:
            self.p, self.n, self.uv, self.c, self.t = [[np.concatenate(v)] for v in (self.p, self.n, self.uv, self.c, self.t)]
        return self.p[0], self.n[0], self.uv[0], self.c[0], self.t[0]

    def tris(self):
        return sum(len(t) for t in self.t)

    def copia(self, m, marco, tono=1.0):
        """Mete aquí otra malla, colocada."""
        if not m.k:
            return
        p, n, uv, c, t = m.junta()
        self.mete(marco(p), marco.v(n), uv, c * tono, t)

    def reparte(self, zona):
        """Trozos por zona(centroide) -> {nombre: Malla}."""
        p, n, uv, c, t = self.junta()
        z = np.array(zona(p[t].mean(1)))
        out = {}
        for k in sorted(set(z)):
            tt = t[z == k]
            u, inv = np.unique(tt, return_inverse=True)
            m = Malla()
            m.mete(p[u], n[u], uv[u], c[u], inv.reshape(-1, 3))
            out[k] = m
        return out

    def objeto(self, nombre, mat, padre, extras=None, origen=(0, 0, 0)):
        if not self.k:
            return None
        p, n, uv, c, t = self.junta()
        a, b, d = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
        t = t[np.linalg.norm(np.cross(b - a, d - a), axis=1) > 1e-8]
        o = np.asarray(origen, float)
        bl = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1)
        me = bpy.data.meshes.new(nombre)
        me.vertices.add(len(p))
        me.vertices.foreach_set('co', bl(p - o).astype(np.float32).ravel())
        me.loops.add(t.size)
        me.loops.foreach_set('vertex_index', t.ravel().astype(np.int32))
        me.polygons.add(len(t))
        me.polygons.foreach_set('loop_start', np.arange(0, t.size, 3, dtype=np.int32))
        me.update(calc_edges=True)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[t.ravel()].astype(np.float32).ravel())
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.c_[np.clip(c, 0, 1), np.ones(len(c))].astype(np.float32).ravel())
        me.color_attributes.active_color = at
        me.polygons.foreach_set('use_smooth', np.ones(len(t), bool))
        me.normals_split_custom_set_from_vertices(bl(unit(n)).astype(np.float32))
        me.materials.append(mat)
        ob = bpy.data.objects.new(nombre, me)
        for k, v in (extras or {}).items():
            ob[k] = v
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = padre
        ob.location = (o[0], -o[2], o[1])
        return ob


# ---------- sillares ----------
# esquinas: 0..3 abajo (frente-izq, frente-der, atrás-der, atrás-izq) y 4..7 arriba; frente = +z local
CARAS = {'frente': (0, 1, 5, 4), 'der': (1, 2, 6, 5), 'atras': (2, 3, 7, 6), 'izq': (3, 0, 4, 7), 'arriba': (4, 5, 6, 7), 'abajo': (3, 2, 1, 0)}
_plant = {}


# caras cuyo mapa sigue sin corte de una a otra (ver `vacia`); en las demás aristas el bisel lleva vértices propios
SIGUEN = {('frente', 'der'), ('der', 'atras'), ('izq', 'frente'), ('frente', 'arriba'), ('frente', 'abajo')}


def _plantilla(quita, liso=False, unido=True):
    """Sillar biselado sin las caras de `quita`: (caras, triángulos, copias). Vértices: 4 por cara, en el orden de
    `caras`, y luego las copias (vértice de origen, cara en cuyo mapa se mide su UV), para que el bisel no estire la textura."""
    if (quita, liso, unido) in _plant:
        return _plant[quita, liso, unido]
    caras = [k for k in CARAS if k not in quita]
    at = {(k, v): i * 4 + j for i, k in enumerate(caras) for j, v in enumerate(CARAS[k])}
    copias = []

    def en(k, v, base):
        """Vértice v de la cara k con la UV en el mapa de `base`."""
        if not unido or k == base or (k, base) in SIGUEN or (base, k) in SIGUEN:
            return at[k, v]
        c = (at[k, v], caras.index(base))
        if c not in copias:
            copias.append(c)
        return len(caras) * 4 + copias.index(c)
    tr = []
    for i in range(len(caras)):
        tr += [(i * 4, i * 4 + 1, i * 4 + 2), (i * 4, i * 4 + 2, i * 4 + 3)]
    orden = ['frente', 'atras', 'der', 'izq', 'arriba', 'abajo']      # la primera de la arista pone el mapa
    for k in () if liso else caras:
        f = CARAS[k]
        for j in range(4):
            a, b = f[j], f[(j + 1) % 4]
            for g in caras:
                if orden.index(g) <= orden.index(k):
                    continue
                q = CARAS[g]
                if a in q and b in q:
                    Fa, Fb, Ga, Gb = at[k, a], at[k, b], en(g, a, k), en(g, b, k)
                    tr += [(Fb, Fa, Ga), (Fb, Ga, Gb)]
    for v in () if liso else range(8):
        fs = sorted((k for k in caras if v in CARAS[k]), key=orden.index)
        if len(fs) == 3:
            ids = [en(k, v, fs[0]) for k in fs]
            c = np.array([[-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], float)
            nn = {k: np.cross(c[CARAS[k][1]] - c[CARAS[k][0]], c[CARAS[k][2]] - c[CARAS[k][0]]) for k in fs}
            if np.dot(np.cross(nn[fs[1]] - nn[fs[0]], nn[fs[2]] - nn[fs[0]]), c[v]) < 0:
                ids = [ids[0], ids[2], ids[1]]
            tr.append(tuple(ids))
    _plant[quita, liso, unido] = (caras, np.array(tr), copias)
    return _plant[quita, liso, unido]


class Cantera:
    """Acumula sillares y los mete en lote en una Malla."""

    def __init__(self, malla, rng, rep=1.15, lejos=0):
        self.lejos = lejos
        self.m, self.rng, self.rep, self.lote = malla, rng, rep, {}

    def esquinas(self, C, tinte=PIEDRA, musgo=0.0, b=0.035, quita=(), tierra=0.0, var=0.16):
        k = 1 + self.rng.uniform(-var, var)
        w = self.rng.uniform(-0.03, 0.03)
        C = np.asarray(C, float)
        lejos = self.lejos and np.hypot(C[:, 0].mean(), C[:, 2].mean()) > self.lejos      # al fondo, sin bisel
        b = 0.0 if lejos else b
        self.lote.setdefault((tuple(sorted(quita)), lejos, C[:, 1].max() > -1.0), []).append((np.asarray(C, float), b, (tinte[0] * k * (1 + w), tinte[1] * k, tinte[2] * k * (1 - w)), musgo, tierra))

    def sillar(self, M, sx, sy, sz, tinte=PIEDRA, musgo=0.0, b=0.035, jit=0.02, quita=('abajo',), centro=False, **k):
        """Bloque de sx (ancho) × sy (alto) × sz (fondo), apoyado en y = 0 local (o centrado)."""
        x, z, y0 = sx / 2, sz / 2, -sy / 2 if centro else 0
        C = np.array([[-x, y0, z], [x, y0, z], [x, y0, -z], [-x, y0, -z], [-x, y0 + sy, z], [x, y0 + sy, z], [x, y0 + sy, -z], [-x, y0 + sy, -z]])
        C += self.rng.uniform(-1, 1, (8, 3)) * jit
        self.esquinas(M(C), tinte, musgo, b, quita, **k)

    def roca(self, p, sx, sy, sz, ry=None, tinte=OSCURA, musgo=0.6, quita=('abajo',), jit=0.17, **k):
        """Peñasco: bloque muy irregular con el canto ancho."""
        r = self.rng
        M = Marco(p, r.uniform(0, TAU) if ry is None else ry, r.uniform(-0.16, 0.16), r.uniform(-0.16, 0.16))
        self.sillar(M, sx, sy, sz, tinte, musgo, b=0.17 * min(sx, sy, sz), jit=jit * min(sx, sy, sz), quita=quita, **k)

    def vacia(self):
        for (quita, liso, unido), l in self.lote.items():
            caras, tr, copias = _plantilla(quita, liso, unido)
            C = np.array([q[0] for q in l])
            det = np.einsum('ij,ij->i', np.cross(C[:, 1] - C[:, 0], C[:, 4] - C[:, 0]), C[:, 0] - C[:, 3])
            mal = det < 0
            C[mal] = C[mal][:, [1, 0, 3, 2, 5, 4, 7, 6]]
            N, F = len(C), len(caras)
            b = np.array([q[1] for q in l])[:, None, None, None]
            col = np.array([q[2] for q in l])
            mus = np.array([q[3] for q in l])
            tie = np.array([q[4] for q in l])
            V = C[:, [CARAS[k] for k in caras]]                    # N, F, 4, 3
            sig, ant = np.roll(V, -1, 2) - V, np.roll(V, 1, 2) - V
            ls, la = np.linalg.norm(sig, axis=3, keepdims=True), np.linalg.norm(ant, axis=3, keepdims=True)
            bb = np.minimum(b, 0.3 * np.minimum(ls, la))
            P = V + sig / np.maximum(ls, 1e-6) * bb + ant / np.maximum(la, 1e-6) * bb
            nrm = unit(np.cross(V[:, :, 2] - V[:, :, 0], V[:, :, 3] - V[:, :, 1]))
            ex = unit(V[:, :, 1] - V[:, :, 0])
            ey = np.cross(nrm, ex)
            d = P - V[:, :, :1]
            # un solo despliegue por bloque: las caras de alrededor en fila y las de arriba y abajo pegadas al frente
            ancho = lambda p, q: np.linalg.norm(C[:, p] - C[:, q], axis=1)
            w0, w1, w2, w3, h0 = ancho(0, 1), ancho(1, 2), ancho(2, 3), ancho(3, 0), ancho(0, 4)
            cero = np.zeros(N)
            org = {'frente': (cero, cero), 'der': (w0, cero), 'atras': (w0 + w1, cero), 'izq': (-w3, cero), 'arriba': (cero, h0), 'abajo': (cero, -w3)}
            of = np.stack([np.stack(org[k], 1) for k in caras], 1)[:, :, None] + self.rng.random((N, 1, 1, 2)) * self.rep
            uv = (np.stack([np.einsum('nfvk,nfk->nfv', d, ex), np.einsum('nfvk,nfk->nfv', d, ey)], -1) + of) / self.rep
            nv = np.repeat(nrm[:, :, None], 4, 2)
            P, nv, uv = P.reshape(N, -1, 3), nv.reshape(N, -1, 3), uv.reshape(N, -1, 2)
            if copias:
                o_, b_ = np.array([q[0] for q in copias]), np.array([q[1] for q in copias])
                e_ = P[:, o_] - V[:, b_, 0]
                u_ = np.stack([np.einsum('nvk,nvk->nv', e_, ex[:, b_]), np.einsum('nvk,nvk->nv', e_, ey[:, b_])], -1)
                P, nv, uv = np.concatenate([P, P[:, o_]], 1), np.concatenate([nv, nv[:, o_]], 1), np.concatenate([uv, (u_ + of[:, b_, 0]) / self.rep], 1)
            K = P.shape[1]
            pf, nf = P.reshape(-1, 3), nv.reshape(-1, 3)
            c = np.repeat(col, K, 0)
            mu, ti = np.repeat(mus, K), np.repeat(tie, K)
            y = pf[:, 1]
            top = np.repeat(C[:, 4:, 1].max(1), K)
            g = ruido(pf, 1.3)
            c = c * (0.86 + 0.28 * ruido(pf, 0.45))[:, None]
            # la tierra tiñe por abajo; el musgo, las caras de arriba y lo que escurre por el canto alto
            kt = np.clip(ti * (0.4 + g), 0, 1)[:, None]
            c = c * (1 - kt) + np.array(TIERRA) * kt
            km = mu * np.where(nf[:, 1] > 0.55, 0.35 + 1.0 * g, 0.55 * suave(0.45, 0.8, g) * suave(-0.5, 0.0, y - top))
            km = np.clip(km, 0, 0.95)[:, None]
            ver = np.array(MUSGO) + (np.array(MUSGO_CLARO) - np.array(MUSGO)) * (ruido(pf, 2.1)[:, None] * 0.7)
            c = c * (1 - km) + ver * km
            # humedad: más oscura y verdosa cerca del agua
            h = (1 - suave(-2.7, -0.4, y))[:, None] * 0.55
            c = c * (1 - h) + c * np.array([0.42, 0.62, 0.55]) * h
            idx = (tr[None] + (np.arange(N) * K)[:, None, None]).reshape(-1, 3)
            self.m.mete(pf, nf, uv.reshape(-1, 2), c, idx)
        self.lote = {}


# ---------- superficies ----------
def tubo(m, pts, r, lados=6, col=(1, 1, 1), rep=1.0, tapa=False, aplasta=None):
    """Tubo por una línea de puntos; r: radio por punto. col: un tinte o uno por punto."""
    P = np.asarray(pts, float)
    n = len(P)
    r = np.broadcast_to(np.asarray(r, float), (n,))
    T = unit(np.gradient(P, axis=0))
    ref = np.array([0.0, 0, 1]) if abs(T[0][1]) > 0.8 else np.array([0.0, 1, 0])
    U = [unit(np.cross(T[0], ref))]
    for i in range(1, n):
        U.append(unit(U[-1] - T[i] * np.dot(U[-1], T[i])))
    U = np.array(U)
    W = np.cross(T, U)
    a = np.linspace(0, TAU, lados + 1)
    N = U[:, None] * np.cos(a)[None, :, None] + W[:, None] * np.sin(a)[None, :, None]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    rr = r[:, None, None] * (1 if aplasta is None else aplasta(a, s)[..., None])
    V = P[:, None] + N * rr
    vu = max(1, round(TAU * r.max() / rep))
    uv = np.stack(np.broadcast_arrays((a / TAU * vu)[None], (s / rep)[:, None]), -1)
    c = np.asarray(col, float)
    c = np.repeat(c, lados + 1, 0) if c.ndim == 2 else c
    k = lados + 1
    i, j = np.meshgrid(np.arange(n - 1), np.arange(lados), indexing='ij')
    q = (i * k + j).ravel()
    t = np.concatenate([np.stack([q, q + 1, q + k + 1], 1), np.stack([q, q + k + 1, q + k], 1)])
    v = V.reshape(-1, 3)
    nn = np.repeat(P, k, 0)
    a0, b0, c0 = v[t[0]]
    if np.dot(np.cross(b0 - a0, c0 - a0), a0 - nn[t[0][0]]) < 0:
        t = t[:, ::-1]
    m.mete(v, N.reshape(-1, 3), uv.reshape(-1, 2), c, t)


def torno(m, M, perfil, lados=12, col=(1, 1, 1), rep=0.6):
    """Perfil [(r, y)...] girado sobre y."""
    pf = np.asarray(perfil, float)
    d = np.gradient(pf, axis=0)
    nr = unit(np.stack([d[:, 1], -d[:, 0]], 1))
    a = np.linspace(0, TAU, lados + 1)
    V = np.stack([pf[:, :1] * np.cos(a), np.repeat(pf[:, 1:], lados + 1, 1), pf[:, :1] * np.sin(a)], -1)
    N = np.stack([nr[:, :1] * np.cos(a), np.repeat(nr[:, 1:], lados + 1, 1), nr[:, :1] * np.sin(a)], -1)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pf, axis=0), axis=1))]
    uv = np.stack(np.broadcast_arrays((a / TAU * 2)[None], (s / rep)[:, None]), -1)
    k = lados + 1
    i, j = np.meshgrid(np.arange(len(pf) - 1), np.arange(lados), indexing='ij')
    q = (i * k + j).ravel()
    t = np.concatenate([np.stack([q, q + k, q + k + 1], 1), np.stack([q, q + k + 1, q + 1], 1)])
    c = np.asarray(col, float)
    c = np.repeat(c, k, 0) if c.ndim == 2 else c
    m.mete(M(V.reshape(-1, 3)), M.v(N.reshape(-1, 3)), uv.reshape(-1, 2), c, t)


def cojin(m, rng, p, r, alto=0.05, n=6, col=MUSGO, cae=0.05, normal=(0, 1, 0)):
    """Cojín de musgo: domo bajo de borde irregular que se vence por fuera."""
    a = np.arange(n) / n * TAU + rng.uniform(0, 1)
    rr = r * rng.uniform(0.65, 1.2, n)
    up = unit(normal)
    ref = unit(np.cross(up, [0.31, 0.2, 0.93]))
    ot = np.cross(up, ref)
    dirr = np.cos(a)[:, None] * ref + np.sin(a)[:, None] * ot
    P = np.concatenate([[np.asarray(p) + up * alto], p + dirr * rr[:, None] * 0.62 + up * alto * 0.75, p + dirr * rr[:, None] - up * cae])
    N = unit(np.concatenate([[up], up * 0.85 + dirr * 0.5, up * 0.35 + dirr]))
    i = np.arange(n)
    j = (i + 1) % n
    t = np.concatenate([np.stack([0 * i, 1 + j, 1 + i], 1), np.stack([1 + i, 1 + j, 1 + n + j], 1), np.stack([1 + i, 1 + n + j, 1 + n + i], 1)])[:, ::-1]
    c = np.array(col) * rng.uniform(0.75, 1.25)
    C = np.concatenate([[c * 1.25], np.repeat([c * 1.1], n, 0), np.repeat([c * 0.6], n, 0)])
    q = P - np.asarray(p)
    m.mete(P, N, np.stack([q @ ref, q @ ot], 1) / 0.9 + rng.random(2), C, t)


# ---------- plantas (atlas de hojas 4 × 4) ----------
def celda(i, j, m=0.01):
    return i / 4 + m, j / 4 + m, (i + 1) / 4 - m, (j + 1) / 4 - m


def lamina(m, filas, cel, col=(1, 1, 1), normal=None):
    """Tira de cartel: filas [(izq, der)] desde v = abajo de la celda hasta arriba."""
    L = np.asarray(filas, float)
    n = len(L)
    u0, v0, u1, v1 = celda(*cel)
    v = np.linspace(v0, v1, n)
    P = L.reshape(-1, 3)
    uv = np.stack([np.tile([u0, u1], n), np.repeat(v, 2)], 1)
    if normal is None:
        k = unit(np.cross(L[1][0] - L[0][0], L[0][1] - L[0][0]))
        normal = unit(k * (1 if k[1] >= 0 else -1) * 0.5 + np.array([0, 1, 0]))
    N = np.broadcast_to(normal, P.shape)
    i = np.arange(n - 1) * 2
    t = np.concatenate([np.stack([i, i + 1, i + 3], 1), np.stack([i, i + 3, i + 2], 1)])
    c = np.asarray(col, float)
    m.mete(P, N, uv, np.repeat(c, 2, 0) if c.ndim == 2 else c, t)


def helecho(m, rng, p, r=0.7, n=8, tono=1.0):
    for k in range(n):
        a = TAU * k / n + rng.uniform(-0.3, 0.3)
        d, s = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
        l = r * rng.uniform(0.8, 1.2)
        alza = rng.uniform(0.55, 0.85)
        f = []
        for t, w in ((0, 0.6), (0.4, 1), (0.75, 1), (1.0, 0.9)):
            c = np.asarray(p) + d * l * t * (0.95 + 0.1 * t) + np.array([0, l * (alza * t * 1.5 - 1.15 * t * t), 0])
            f.append((c - s * w * l * 0.27, c + s * w * l * 0.27))
        g = tono * rng.uniform(0.75, 1.1)
        lamina(m, f, (k % 2, 0), [np.array([0.62, 0.72, 0.6]) * g * q for q in (0.45, 0.8, 1, 1.1)])


def mata(m, rng, p, h=0.3, cel=(2, 0), n=2, tono=1.0, ancho=1.0):
    a0 = rng.uniform(0, math.pi)
    for k in range(n):
        a = a0 + math.pi * k / n
        s = np.array([math.cos(a), 0, math.sin(a)]) * h * 0.55 * ancho
        q = np.asarray(p, float)
        lean = rng.uniform(-0.12, 0.12, 3) * h * [1, 0, 1]
        g = np.array([0.40, 0.42, 0.36]) * tono * rng.uniform(0.8, 1.15)
        lamina(m, [(q - s, q + s), (q - s + lean + [0, h, 0], q + s + lean + [0, h, 0])], cel, [g * 0.55, g * 1.1], normal=(0, 1, 0))


def cuelga(m, rng, p, fuera, ancho, largo, cel, tono=(0.7, 0.8, 0.65), sep=0.05):
    """Hiedra o musgo que cae de un canto: sale un poco hacia fuera y se pega abajo."""
    f = unit(np.array([fuera[0], 0, fuera[2]]))
    s = np.array([-f[2], 0, f[0]]) * ancho / 2
    q = np.asarray(p, float)
    fi = [(q + f * o + [0, -largo * t, 0] - s, q + f * o + [0, -largo * t, 0] + s) for t, o in ((1, sep + 0.02), (0.5, sep + 0.05), (0.08, sep + 0.03), (0, -0.05))]
    k = np.array(tono) * rng.uniform(0.75, 1.15)
    lamina(m, fi, cel, [k * 0.7, k * 0.9, k, k * 1.1], normal=unit(f + [0, 0.7, 0]))


# ---------- runas ----------
# trazos en una caja 0..1 × 0..1,4: angulosos, como en las fotos
GLIFOS = [
    [((.5, 0), (.5, .5)), ((.5, .5), (.15, .95)), ((.15, .95), (.5, 1.4)), ((.5, 1.4), (.85, .95)), ((.85, .95), (.5, .5))],
    [((.15, 0), (.85, .45)), ((.85, .45), (.15, .9)), ((.15, .9), (.85, 1.4))],
    [((.2, 0), (.2, 1.4)), ((.2, 1.4), (.85, 1.0)), ((.85, 1.0), (.2, .7)), ((.5, .55), (.85, .1))],
    [((.5, 0), (.5, 1.4)), ((.5, .7), (.1, 1.2)), ((.5, .7), (.9, 1.2))],
    [((.15, .1), (.85, 1.3)), ((.85, .1), (.15, 1.3))],
    [((.2, 0), (.2, 1.4)), ((.8, 0), (.8, 1.4)), ((.2, .5), (.8, .9))],
    [((.15, .2), (.5, 1.2)), ((.5, 1.2), (.85, .2)), ((.5, .1), (.5, .45))],
    [((.8, 1.4), (.2, 1.1)), ((.2, 1.1), (.8, .75)), ((.8, .75), (.2, .4)), ((.2, .4), (.8, 0))],
    [((.2, .2), (.2, 1.2)), ((.2, 1.2), (.8, 1.2)), ((.8, 1.2), (.8, .55)), ((.8, .55), (.5, .55))],
    [((.15, 1.3), (.5, .8)), ((.5, .8), (.85, 1.3)), ((.5, .8), (.5, 0))],
]
ROMBO = [((.5, 0), (0, .7)), ((0, .7), (.5, 1.4)), ((.5, 1.4), (1, .7)), ((1, .7), (.5, 0)), ((.5, .4), (.5, 1.0))]


def runa(luz, surco, M, x, y, alto, glifo, grueso=0.13):  # luz None: solo tallada
    """Glifo en el plano z = 0 de M (mira a +z local), con centro (x, y): surco oscuro debajo y luz encima."""
    e = alto / 1.4
    for a, b in glifo:
        A, B = [np.array([x + (q[0] - 0.5) * e, y + (q[1] - 0.7) * e]) for q in (a, b)]
        d = unit(B - A)
        s = np.array([-d[1], d[0]])
        for m, w, z, l in ((surco, grueso * 1.95, 0.004, 0.09), (luz, grueso, 0.010, 0.045)):
            if m is None:
                continue
            w, l = w * e / 2, l * e
            q = [A - d * l - s * w, B + d * l - s * w, B + d * l + s * w, A - d * l + s * w]
            P = np.array([[v[0], v[1], z] for v in q])
            m.mete(M(P), M.v(np.tile([0, 0, 1.0], (4, 1))), np.zeros((4, 2)) + 0.5, (1, 1, 1) if m is luz else (0.10, 0.105, 0.12), [(0, 1, 2), (0, 2, 3)])


def resplandor(m, M, x, y, sx, sy, z=0.006):
    P = np.array([[x - sx, y - sy, z], [x + sx, y - sy, z], [x + sx, y + sy, z], [x - sx, y + sy, z]])
    m.mete(M(P), M.v(np.tile([0, 0, 1.0], (4, 1))), [(0, 0), (1, 0), (1, 1), (0, 1)], (1, 1, 1), [(0, 1, 2), (0, 2, 3)])
