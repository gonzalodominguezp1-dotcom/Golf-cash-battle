"""Piezas sueltas de La Tumba del Faraón: chacal, cobra, sarcófago, tesoro, columnas, braseros, palmeras y relieves.
Solo numpy (vale en Python normal y dentro de Blender).

Cada función devuelve [dict(tipo, p, n, uv, c, t)], local, base en y=0, centrada en x y z, mirando a +z.
- Texturas a todo color: en 'sillar', 'losa', 'arena', 'cesped' y 'friso' el color c es un TINTE (1, 1, 1 = tal cual). En los
  tipos lisos c es el color final. Siempre lineal.
- uv de 'sillar', 'losa', 'arena', 'cesped' = metros / texturas.METROS[tipo], v hacia arriba. La hilada de abajo de 'sillar' lleva
  cuatro piedras lisas (PARCHES): ahí caen molduras y piezas menudas, sin juntas.
- 'friso' es un atlas: BANDAS da el tramo (v0, v1) de cada tira; en u se repite sin costura.
- Las piezas de pared, friso() y escarabajo_alado(), tienen la pared en z=0: entran 4 cm hacia atrás y asoman hacia +z.
- FUEGO: base de la llama de cada brasero y su escala, para los puntos de fuego de fuegoModelo.js.
"""
import math

import numpy as np

TIPOS = ('sillar', 'losa', 'arena', 'cesped', 'friso', 'lapis', 'turquesa', 'oro', 'ebano', 'rojo', 'verde', 'oscuro', 'luz')
PARCHES = [(.125, .0625), (.375, .0625), (.625, .0625), (.875, .0625)]      # centro (u, v) de las piedras lisas de 'sillar'
PARCHE = (.19, .085)                                                        # y su ancho y alto útiles
METROS = dict(sillar=3.6, losa=3.6, arena=4.0, cesped=2.0)                   # lado en metros de cada textura que se repite
BANDAS = dict(animales=(784, 1024), loto=(560, 784), alas=(320, 560), petalos=(192, 320), escamas=(64, 192), cintas=(0, 64))   # px de 1024, desde abajo
BANDAS = {k: ((a + 1.5) / 1024, (b - 1.5) / 1024) for k, (a, b) in BANDAS.items()}
N_PETALOS = 32                                                              # pétalos en todo el ancho del atlas
FUEGO = dict(brasero=(0, 1.2, 0, .62), brasero_bajo=(0, .58, 0, .62))       # (x, y, z, escala)
TAU = math.tau


def lin(h, k=1.0):
    c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) * k


ORO, BRONCE, LAPIS, TURQUESA, EBANO, ROJO = lin(0xeab23a), lin(0xa8692c), lin(0x2450b0), lin(0x2ba89c), lin(0x23242c), lin(0xb0402e)
MADERA, OSCURO, HUESO, HOJA = lin(0x6e4026), lin(0x120c0a), lin(0xf3e6c8), lin(0x6f9a35)
CLARA, PIEDRA, SOMBRA = np.array([1.12, 1.1, 1.06]), np.ones(3), np.array([.66, .62, .6])
norma = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


# ---------- malla ----------
def suelda(P, T, e=1e-5):
    P = np.asarray(P, float); T = np.asarray(T, int).reshape(-1, 3)
    _, i, inv = np.unique(np.round(P / e).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return P[i], inv.reshape(-1)[T], i


def volumen(P, T):
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    return float(np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6)


def aristas(P, T, crease):
    """Normal de cada esquina: media de las caras vecinas que forman menos de `crease` grados."""
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    A = np.cross(b - a, c - a); F = norma(A)
    v = T.reshape(-1); f = np.repeat(np.arange(len(T)), 3)
    o = np.argsort(v, kind='stable'); v, fo = v[o], f[o]
    ini = np.r_[0, np.flatnonzero(np.diff(v)) + 1]; cuantos = np.diff(np.r_[ini, len(v)])
    g = np.repeat(np.arange(len(ini)), cuantos)
    k = cuantos[g]; i = np.repeat(np.arange(len(v)), k)
    j = ini[g][i] + (np.arange(len(i)) - np.repeat(np.r_[0, np.cumsum(k)[:-1]], k))
    ok = np.einsum('ij,ij->i', F[fo[i]], F[fo[j]]) > math.cos(math.radians(crease)) - 1e-6
    S = np.zeros((len(v), 3)); np.add.at(S, i[ok], A[fo[j[ok]]])
    R = np.empty_like(S); R[o] = norma(S)
    return R.reshape(-1, 3, 3)


class Malla:
    def __init__(self):
        self.d = {}

    def pon(self, tipo, forma, col=PIEDRA, crease=35, M=None, en=(0, 0, 0), uv=None, metros=False, semilla=0):
        """forma: (P, T) o (P, T, uv por esquina). col: color, (V, 3) o función de los puntos ya colocados."""
        P, T = np.asarray(forma[0], float), np.asarray(forma[1], int).reshape(-1, 3)
        U = forma[2] if len(forma) > 2 and uv is None else uv
        if M is not None:
            P = P @ np.asarray(M).T
        P = P + np.asarray(en, float)
        C = col(P) if callable(col) else np.asarray(col, float)
        C = np.broadcast_to(C, P.shape) if C.ndim == 1 else C
        Q, T2, i = suelda(P, T); C = C[i]
        vivo = (T2[:, 0] != T2[:, 1]) & (T2[:, 1] != T2[:, 2]) & (T2[:, 0] != T2[:, 2])
        T2 = T2[vivo]; U = None if U is None else np.asarray(U, float)[vivo]
        if volumen(Q - Q.mean(0), T2) < 0:
            T2 = T2[:, ::-1]; U = None if U is None else U[:, ::-1]
        N = aristas(Q, T2, crease)
        if U is None:
            U = self._uv(tipo, Q, T2, metros, semilla)
        self.d.setdefault(tipo, []).append((Q[T2].reshape(-1, 3), N.reshape(-1, 3), U.reshape(-1, 2), C[T2].reshape(-1, 3)))
        return self

    @staticmethod
    def _uv(tipo, P, T, metros, semilla):
        if tipo not in ('sillar', 'losa', 'arena', 'cesped'):
            return np.zeros((len(T), 3, 2))
        q = P[T]; n = np.abs(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])); e = n.argmax(1)
        s = np.where((e == 0)[:, None], q[..., 2], q[..., 0]); t = np.where((e == 1)[:, None], q[..., 2], q[..., 1])
        if tipo != 'sillar' or metros:
            return np.stack([s, t], -1) / METROS[tipo]
        R = np.empty((len(T), 3, 2)); cu, cv = PARCHES[semilla % 4]
        for w, c, a in ((s, cu, PARCHE[0]), (t, cv, PARCHE[1])):
            for k in range(3):
                m = e == k
                if m.any():
                    lo, hi = w[m].min(), w[m].max()
                    R[m, :, 0 if a == PARCHE[0] else 1] = c + (w[m] - (lo + hi) / 2) * min(1 / METROS['sillar'], a / max(hi - lo, 1e-6))
        return R

    def lista(self):
        L = []
        for tipo, q in self.d.items():
            p, n, uv, c = (np.concatenate([w[k] for w in q]) for k in range(4))
            _, i, inv = np.unique(np.round(np.c_[p * 1e4, n * 200, uv * 8192, c * 512]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
            L.append(dict(tipo=tipo, p=p[i], n=n[i], uv=uv[i], c=np.maximum(c[i], 0), t=inv.reshape(-1, 3)))
        return L


# ---------- formas cerradas ----------
def anillos(R, tapas=True, cerrado=False, uv=None):
    """Une anillos (m, k, 3). cerrado: el último se une con el primero. uv: (u por lado k+1, v por anillo m[+1])."""
    R = np.asarray(R, float); m, k = R.shape[:2]; P = R.reshape(-1, 3); T = []; U = []
    for i in range(m if cerrado else m - 1):
        a, b = i * k, ((i + 1) % m) * k
        for j in range(k):
            q = (j + 1) % k; T += [(a + j, a + q, b + q), (a + j, b + q, b + j)]
            if uv is not None:
                (u0, u1), (v0, v1) = (uv[0][j], uv[0][j + 1]), (uv[1][i], uv[1][i + 1]); U += [((u0, v0), (u1, v0), (u1, v1)), ((u0, v0), (u1, v1), (u0, v1))]
    if tapas and not cerrado:
        for i, inv in ((0, True), (m - 1, False)):
            o = i * k
            for j in range(1, k - 1):
                T.append((o, o + j + 1, o + j) if inv else (o, o + j, o + j + 1))
                if uv is not None:
                    U.append(((uv[0][0], uv[1][i]),) * 3)
    return (P, np.array(T)) if uv is None else (P, np.array(T), np.array(U, float))


def torno(q, n=16, anillo=False, uv=None, sx=1.0, sz=1.0, giro=0.0):
    """Perfil (radio, y) de abajo arriba. anillo: el perfil es un lazo cerrado. uv: (u0, u1, v por punto)."""
    a = giro + np.arange(n) * TAU / n
    R = np.array([[(r * math.sin(b) * sx, y, r * math.cos(b) * sz) for b in a] for r, y in q])
    if uv is not None:
        uv = (np.linspace(uv[0], uv[1], n + 1), list(uv[2]) + ([uv[2][0]] if anillo else []))
    return anillos(R, True, anillo, uv)


def aro(r, y, g, h, n=16, **k):
    """Anillo macizo de sección rectangular: radio exterior r, grueso g, alto h desde y."""
    return torno([(r - g, y), (r, y), (r, y + h), (r - g, y + h)], n, True, **k)


def caja(w, d, y0, y1, b=.02, w1=None, d1=None):
    """Caja (o tronco de pirámide) con todas las aristas biseladas, centrada en x, z."""
    w1, d1 = w if w1 is None else w1, d if d1 is None else d1
    if not b:
        return anillos([[(-x / 2, y, z / 2), (x / 2, y, z / 2), (x / 2, y, -z / 2), (-x / 2, y, -z / 2)] for x, z, y in ((w, d, y0), (w1, d1, y1))])
    def an(w, d, b):
        x, z = w / 2, d / 2
        return [(-x + b, z), (x - b, z), (x, z - b), (x, -z + b), (x - b, -z), (-x + b, -z), (-x, -z + b), (-x, z - b)]
    h = y1 - y0; L = lambda t: (w + (w1 - w) * t, d + (d1 - d) * t)
    R = []
    for y, t, q in ((y0, 0, b), (y0 + b, b / h, 0), (y1 - b, 1 - b / h, 0), (y1, 1, b)):
        a, c = L(t); R.append([(x, y, z) for x, z in an(a - 2 * q, c - 2 * q, b * (.6 if q else 1))])
    return anillos(R)


def orejas(q):
    """Triangula un polígono simple (sentido antihorario)."""
    q = np.asarray(q, float); i = list(range(len(q))); T = []
    cr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(i) > 3:
        for k in range(len(i)):
            a, b, c = i[k - 1], i[k], i[(k + 1) % len(i)]
            if cr(q[a], q[b], q[c]) <= 1e-12:
                continue
            if any(cr(q[a], q[b], q[o]) >= 0 and cr(q[b], q[c], q[o]) >= 0 and cr(q[c], q[a], q[o]) >= 0 for o in i if o not in (a, b, c)):
                continue
            T.append((a, b, c)); i.pop(k); break
        else:
            i.pop(0)
    return T + [tuple(i)]


def prisma(q, z0, z1, b=0.0):
    """Contorno (x, y) levantado de z0 a z1, con el canto de delante biselado b."""
    q = np.asarray(q, float)
    if np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]) < 0:
        q = q[::-1]
    k = len(q); an = [(q, z0), (q, z1 - b)]
    if b:
        e = norma(np.roll(q, -1, 0) - q); n = np.stack([-e[:, 1], e[:, 0]], 1); m = n + np.roll(n, 1, 0)
        m = m / np.maximum((m * m).sum(1, keepdims=True) / 2, .5); an.append((q + m * b, z1))
    P = np.concatenate([np.c_[w, np.full(k, z)] for w, z in an]); T = []; o = (len(an) - 1) * k
    for i in range(len(an) - 1):
        for j in range(k):
            a, c = i * k + j, i * k + (j + 1) % k; T += [(a, c, c + k), (a, c + k, a + k)]
    W = orejas(q)
    return P, np.array(T + [(c, b_, a) for a, b_, c in W] + [(a + o, b_ + o, c + o) for a, b_, c in W])


def tubo(pts, r, n=6, sec=None):
    """Tubo por una línea con radio por punto (0 en la punta: acaba en pico). sec: (alto, ancho) de la sección."""
    q = np.asarray(pts, float); r = np.broadcast_to(np.asarray(r, float), len(q)); d = norma(np.gradient(q, axis=0)); R = []
    x = np.cross(d[0], (0, 1, 0) if abs(d[0][1]) < .9 else (0, 0, 1)); x = norma(x)
    s = sec or (1, 1)
    for p, e, w in zip(q, d, r):
        x = norma(x - e * (x @ e)); y = np.cross(x, e)
        R.append([p + w * (x * math.cos(a) * s[1] + y * math.sin(a) * s[0]) for a in np.arange(n) * TAU / n])
    return anillos(R)


def bola(rx, ry, rz, n=12, m=7):
    return torno([(math.sin(a), -math.cos(a)) for a in np.linspace(0, math.pi, m)], n)[0] * (rx, ry, rz), torno([(math.sin(a), -math.cos(a)) for a in np.linspace(0, math.pi, m)], n)[1]


def giro(x=0, y=0, z=0):
    c, s = math.cos, math.sin
    return (np.array([[c(y), 0, s(y)], [0, 1, 0], [-s(y), 0, c(y)]]) @ np.array([[1, 0, 0], [0, c(x), -s(x)], [0, s(x), c(x)]])
            @ np.array([[c(z), -s(z), 0], [s(z), c(z), 0], [0, 0, 1]]))


# ---------- formas orgánicas: campo de distancia y malla por superficie ----------
def capsula(P, a, b, r0, r1=None):
    a, b = np.asarray(a, float), np.asarray(b, float); r1 = r0 if r1 is None else r1
    d = b - a; h = np.clip((P - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(P - a - h[..., None] * d, axis=-1) - (r0 + (r1 - r0) * h)


def elipse(P, c, r):
    q = (P - np.asarray(c, float)); r = np.asarray(r, float); k = np.linalg.norm(q / r, axis=-1)
    return k * (k - 1) / np.maximum(np.linalg.norm(q / r ** 2, axis=-1), 1e-6)


def une(k, *d):
    r = d[0]
    for e in d[1:]:
        h = np.clip(.5 + .5 * (e - r) / k, 0, 1); r = e + (r - e) * h - k * h * (1 - h)
    return r


def superficie(f, lo, hi, h):
    """Malla cerrada de f=0 (dentro, negativo) por redes de superficie."""
    lo = np.asarray(lo, float); m = np.ceil((np.asarray(hi) - lo) / h).astype(int) + 1
    g = np.stack(np.meshgrid(*[lo[i] + np.arange(m[i]) * h for i in range(3)], indexing='ij'), -1)
    v = f(g); v[[0, -1]] = v[:, [0, -1]] = v[:, :, [0, -1]] = np.maximum(h, 1e-3); D = v < 0
    S = np.zeros(tuple(m - 1) + (3,)); C = np.zeros(tuple(m - 1))
    E = [((0, 0, 0), a) for a in range(3)]
    for a in range(3):
        o = [i for i in range(3) if i != a]
        for i in (0, 1):
            for j in (0, 1):
                s0 = [0, 0, 0]; s0[o[0]], s0[o[1]] = i, j; s1 = list(s0); s1[a] = 1
                A = v[tuple(slice(s, s + n - 1) for s, n in zip(s0, m))]; B = v[tuple(slice(s, s + n - 1) for s, n in zip(s1, m))]
                x = (A < 0) != (B < 0); t = np.where(x, A / np.where(x, A - B, 1), 0)
                q = np.array(s0, float)[None, None, None] + np.zeros(A.shape + (3,)); q[..., a] += t
                S += q * x[..., None]; C += x
    act = C > 0; idx = np.full(C.shape, -1); idx[act] = np.arange(act.sum())
    P = lo + (np.argwhere(act) + S[act] / C[act][:, None]) * h
    T = []
    for a in range(3):
        o = [i for i in range(3) if i != a]
        if a == 1:
            o = o[::-1]
        A = np.take(D, range(m[a] - 1), a); B = np.take(D, range(1, m[a]), a)
        w = np.argwhere(A != B); w = w[(w[:, o[0]] > 0) & (w[:, o[1]] > 0) & (w[:, o[0]] < m[o[0]] - 1) & (w[:, o[1]] < m[o[1]] - 1)]
        e0, e1 = np.eye(3, dtype=int)[o[0]], np.eye(3, dtype=int)[o[1]]
        c = [idx[tuple((w - k).T)] for k in (0 * e0, e0, e0 + e1, e1)]
        fuera = A[tuple(w.T)]
        c = [np.where(fuera, c[0], c[0]), np.where(fuera, c[1], c[3]), c[2], np.where(fuera, c[3], c[1])]
        corta = np.linalg.norm(P[c[0]] - P[c[2]], axis=1) <= np.linalg.norm(P[c[1]] - P[c[3]], axis=1)
        T += [np.where(corta[:, None], np.stack([c[0], c[1], c[2]], 1), np.stack([c[0], c[1], c[3]], 1)),
              np.where(corta[:, None], np.stack([c[0], c[2], c[3]], 1), np.stack([c[1], c[2], c[3]], 1))]
    T = np.concatenate(T)
    for _ in range(2):                                      # acerca los vértices a la superficie de verdad
        e = h * .05; G = np.stack([f(P + e * u) - f(P - e * u) for u in np.eye(3)], -1) / (2 * e)
        P = P - np.clip(f(P), -h * .3, h * .3)[:, None] * G / np.maximum((G * G).sum(1, keepdims=True), .25)
    return P, T


def corta(P, T, t):
    """Parte los triángulos por los valores enteros del campo t (uno por vértice): cada trozo cae en una sola repetición."""
    P, t = list(map(np.asarray, P)), list(t); fin = []; medio = {}
    def punto(a, b, k):
        q = (min(a, b), max(a, b), k)
        if q not in medio:
            w = (k - t[q[0]]) / (t[q[1]] - t[q[0]]); medio[q] = len(P); P.append(P[q[0]] + (P[q[1]] - P[q[0]]) * w); t.append(float(k))
        return medio[q]
    cola = [tuple(x) for x in T]
    while cola:
        f = cola.pop(); v = [t[i] for i in f]; k = math.floor(min(v) + 1e-9) + 1
        if max(v) <= k + 1e-9:
            fin.append(f); continue
        lado = [0 if abs(x - k) < 1e-9 else (1 if x > k else -1) for x in v]
        ab, ar = [], []
        for i in range(3):
            j = (i + 1) % 3
            if lado[i] <= 0: ab.append(f[i])
            if lado[i] >= 0: ar.append(f[i])
            if lado[i] * lado[j] < 0:
                m = punto(f[i], f[j], k); ab.append(m); ar.append(m)
        for g in (ab, ar):
            for i in range(1, len(g) - 1):
                cola.append((g[0], g[i], g[i + 1]))
    return np.array(P), np.array(fin), np.array(t)


def escamas(P, T, baldosa=.5):
    """uv de la tira de escamas del atlas para una malla orgánica: hileras a lo alto, sin costuras abiertas."""
    P, T, i = suelda(P, T)
    P, T, t = corta(P, T, (P[:, 1] - .7 * P[:, 2]) / 1.22 / baldosa)
    q = P[T]; n = np.abs(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])); lado = n[:, 0] > 1.25 * np.maximum(n[:, 1], n[:, 2])
    s = np.where(lado[:, None], (q[..., 2] + .7 * q[..., 1]) / 1.22, q[..., 0]) / (16 * baldosa)
    v0, v1 = BANDAS['escamas']; k = np.floor(t[T].mean(1))[:, None]
    return P, T, np.stack([s, v0 + np.clip(t[T] - k, 0, 1) * (v1 - v0)], -1)


def pared(P, alto, bajo=.62):
    """Sombra suave hacia el suelo."""
    return (bajo + (1 - bajo) * np.clip(P[:, 1] / alto, 0, 1) ** .7)[:, None]


# ---------- piezas ----------
def moneda(M, rnd, p, r, inclina, col=ORO, R=None):
    R = giro(rnd.normal(0, inclina), rnd.uniform(0, TAU), rnd.normal(0, inclina)) if R is None else R @ giro(0, rnd.uniform(0, TAU))
    M.pon('oro', torno([(r, -.004), (r * .92, r * .24)], 7), col * rnd.uniform(.62, 1.25), 25, R, p)


def copa(M, p, R, e=1.0):
    M.pon('oro', np_(torno([(.13, 0), (.13, .03), (.035, .07), (.03, .16), (.1, .21), (.15, .3), (.16, .42), (.135, .42), (.1, .26), (0, .24)], 8), e), ORO, 40, R, p)


np_ = lambda f, e: (f[0] * e,) + tuple(f[1:])


def gema(M, p, r, tipo, col, R=None):
    M.pon(tipo, torno([(0, 0), (r, r * .9), (r * .6, r * 1.35), (0, r * 1.35)], 6), col, 1, R, p)


def monton_oro(r=1.0, semilla=0):
    rnd = np.random.default_rng(semilla); M = Malla(); H = r * .52
    f1, f2 = rnd.uniform(0, TAU, 2)
    radio = lambda a: r * (.88 + .07 * math.sin(2 * a + f1) + .05 * math.sin(3 * a + f2))
    alto = lambda q: H * (1 - q) ** 1.05 * (1 - .35 * q * (1 - q))
    n, qs = 18, (1, .82, .6, .38, .18)
    R = [[(math.sin(a) * radio(a) * q, alto(q) * rnd.uniform(.92, 1.08) if q < 1 else 0, math.cos(a) * radio(a) * q) for a in np.arange(n) * TAU / n] for q in qs]
    R.append([(0, H, 0)] * n)
    M.pon('oro', anillos(R), lambda P: ORO * (.36 + .3 * P[:, 1:2] / H), 60)
    N = int(np.clip(88 * r ** .5, 30, 96))
    for i in range(N):
        a, q = i * 2.39996 + rnd.normal(0, .2), math.sqrt((i + .5) / N) * 1.03
        s = radio(a) * q; pe = math.atan2(H, r)
        h = alto(min(q, 1)) - .004 if q < .97 else 0
        t = np.array([math.sin(a), 0, math.cos(a)]); x = np.cross((0, 1, 0), t)
        k = pe * (1 if q < .93 else 0) + rnd.normal(0, .22 if q < .93 else 0); up = norma(np.array([0, 1, 0]) * math.cos(k) + t * math.sin(k)); b = np.cross(x, up)
        w = .118 * rnd.uniform(.85, 1.15) * min(1.4, max(.6, r ** .7))
        moneda(M, rnd, t * s + (0, h + .012, 0), w, 0, R=np.stack([x, up, b], 1))
    e = min(1.0, .55 + .3 * r)
    copa(M, (0, H * .9, 0), giro(.3, 1, .25), e)
    if r > .7:
        copa(M, (r * .62, .1 * e, r * .42), giro(1.45, 2.4), e); copa(M, (-r * .66, .12 * e, r * .3), giro(1.5, -.8), e)
    for i, (t, c) in enumerate((('verde', lin(0x1fa05c)), ('turquesa', lin(0x57c4d8)), ('rojo', lin(0xc52a4a)))):
        a = f1 + i * 2.1; q = .5; gema(M, (math.sin(a) * radio(a) * q, alto(q) - .01, math.cos(a) * radio(a) * q), .075, t, c)
    return M.lista()


def cofre(abierto=True):
    M = Malla(); W, D, H = .96, .62, .4; rnd = np.random.default_rng(5)
    M.pon('ebano', caja(W, D, .03, H, .015), lambda P: MADERA * pared(P, H, .6))
    for x in (-1, 1):
        for z in (-1, 1):
            M.pon('oro', caja(.12, .12, 0, H + .012, 0), ORO, en=(x * (W / 2 - .045), 0, z * (D / 2 - .045)))
        M.pon('oro', caja(.07, D + .03, .02, H - .02, 0), ORO * .85, en=(x * .2, 0, 0))
    for z in (-1, 1):
        M.pon('oro', caja(W - .1, .04, H - .07, H + .008, 0), ORO, en=(0, 0, z * (D / 2)))
        M.pon('oro', caja(W - .1, .04, .02, .08, 0), ORO, en=(0, 0, z * (D / 2)))
    M.pon('oro', caja(.17, .06, H - .19, H + .03, .015), ORO * 1.1, en=(0, 0, D / 2 + .02))
    M.pon('oscuro', caja(.035, .02, H - .13, H - .05, 0), OSCURO, en=(0, 0, D / 2 + .052))
    n = 6; arco = lambda r, k=1.0: [(-math.cos(a) * r, math.sin(a) * r * k) for a in np.linspace(0, math.pi, n)]
    G = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0.]])                       # perfil (z, y) a lo largo de x
    tapa = giro(-1.95) if abierto else np.eye(3); bis = np.array([0, H, -D / 2 + .01])
    def pt(q, x0, x1, tipo, col):
        P, T = prisma([(u + D / 2 - .01, v) for u, v in q], x0, x1); M.pon(tipo, (P[:, [2, 1, 0]], T), col, 30, tapa, bis)
    if abierto:                                                             # tapa hueca: bóveda con grueso
        pt(arco(D / 2) + arco(D / 2 - .035)[::-1], -W / 2 + .02, W / 2 - .02, 'ebano', MADERA * .9)
        for x in (-1, 1):
            pt(arco(D / 2 - .01), x * (W / 2 - .022) - .012, x * (W / 2 - .022) + .012, 'ebano', MADERA * .75)
    else:
        pt(arco(D / 2), -W / 2 + .02, W / 2 - .02, 'ebano', MADERA)
    for x, a in ((-W / 2 + .04, .09), (W / 2 - .04, .09), (-.2, .07), (.2, .07)):
        pt(arco(D / 2 + .018) + arco(D / 2 - .02)[::-1], x - a / 2, x + a / 2, 'oro', ORO)
    if abierto:
        R = [[(math.cos(a) * (W / 2 - .03) * q * (1 if abs(math.cos(a)) > .7 else 1.0), h, math.sin(a) * (D / 2 - .03) * q) for a in np.arange(12) * TAU / 12] for q, h in ((1.0, H - .02), (.97, H + .03), (.6, H + .1), (.25, H + .13))]
        M.pon('oro', anillos(R), ORO * .45, 50)
        for i in range(11):
            a, q = i * 2.4, math.sqrt((i + .5) / 11) * .85
            moneda(M, rnd, (math.cos(a) * W * .42 * q, H + .125 - .08 * q, math.sin(a) * D * .4 * q), .1, .2)
        gema(M, (.12, H + .11, .06), .05, 'turquesa', lin(0x57c4d8)); gema(M, (-.2, H + .085, .1), .045, 'rojo', lin(0xc52a4a))
    return M.lista()


def vasija():
    M = Malla()
    M.pon('sillar', torno([(.13, 0), (.15, .03), (.21, .14), (.25, .3), (.25, .42), (.19, .55), (.12, .61), (.115, .66), (.165, .7), (.165, .73), (.1, .73), (.09, .64), (0, .62)], 14), lambda P: np.array([1.08, 1.0, .9]) * pared(P, .4, .6), 45)
    v = BANDAS['petalos']
    M.pon('friso', torno([(.225, .2), (.262, .3), (.262, .4), (.225, .4)], 14, True, uv=(0, 14 / N_PETALOS, (v[0], v[0], v[1], v[1]))), PIEDRA, 45)
    M.pon('lapis', aro(.2, .53, .05, .035, 14), LAPIS); M.pon('oro', aro(.267, .4, .04, .025, 14), ORO); M.pon('oro', aro(.172, .7, .03, .025, 14), ORO)
    return M.lista()


def columna(alto=3.0, r=.28):
    """r: radio de la basa (lo que choca); el capitel vuela hasta 1,25 r."""
    M = Malla(); k = r / .28; n = 16; H = alto; c = .52 * k; a = .1 * k                 # alto del capitel y del ábaco
    b = .13 * k; f0, f1 = r * .8, r * .7; rf = lambda y: f0 + (f1 - f0) * (y - b) / (H - c - b)
    def junta(y):
        return [(rf(y - .012), y - .012), (rf(y) - .012 * k, y), (rf(y + .012), y + .012)]
    q = [(r * .97, 0), (r, .02), (r, b * .7), (r * .93, b), (rf(b), b)] + junta(b + (H - c - b) * .4) + junta(b + (H - c - b) * .66) + [(rf(H - c), H - c), (f1 * .9, H - a - .02)]
    M.pon('sillar', torno(q, n), lambda P: PIEDRA * pared(P, H * .35, .72), 40, semilla=1)
    def faja(y0, y1, banda, m, sale=.012):
        v = BANDAS[banda]; w = sale * k
        M.pon('friso', torno([(rf(y0) - .03 * k, y0), (rf(y0) + w, y0 + .004), (rf(y1) + w, y1 - .004), (rf(y1) - .03 * k, y1)], n, True, uv=(0, m, (v[0], v[0], v[1], v[1]))), PIEDRA, 40)
    faja(b - .01, b + .34 * k, 'petalos', 8 / N_PETALOS)
    faja(H - c - .3 * k, H - c - .06 * k, 'cintas', .125)
    M.pon('oro', aro(f1 + .025 * k, H - c - .02 * k, .05 * k, .05 * k, n), ORO)
    y0, y1 = H - c + .02 * k, H - a; v = BANDAS['petalos']; R = [(f1 * .8, y0 - .02 * k)]
    for t in (0, .25, .5, .75, 1):
        R.append((f1 * (1.02 + .06 * t) + r * .43 * t ** 2.2, y0 + (y1 - y0) * t))
    M.pon('friso', torno(R, n, uv=(0, 8 / N_PETALOS, [v[0]] + [v[0] + (v[1] - v[0]) * t for t in (0, .25, .5, .75, 1)])), PIEDRA, 50)
    M.pon('sillar', torno([(r * 1.1, y1 - .01), (r * 1.24, y1 + a * .25), (r * 1.25, y1 + a * .7), (r * 1.16, H)], n), CLARA, 30, semilla=2)
    return M.lista()


def brasero(bajo=False):
    """Cuenco de bronce sobre pedestal (lámina 10), o con patas (bajo=True, lámina 08). Sin llama: ver FUEGO."""
    M = Malla(); y = .34 if bajo else .98
    if bajo:
        for i in range(4):
            a = i * TAU / 4 + TAU / 8; s = np.array([math.sin(a), 0, math.cos(a)])
            M.pon('oro', tubo([s * .4 + (0, .02, 0), s * .36 + (0, .12, 0), s * .25 + (0, .36, 0)], [.045, .035, .045], 6), BRONCE * .7)
        M.pon('sillar', caja(.7, .7, 0, .05, .015), PIEDRA)
        y = .2
    else:
        M.pon('sillar', caja(.84, .84, 0, .16, .03), PIEDRA * .92, semilla=1)
        M.pon('sillar', caja(.68, .68, .14, .82, .02, .5, .5), PIEDRA, semilla=2)
        M.pon('sillar', caja(.64, .64, .8, .94, .025), CLARA, semilla=3)
        for i in range(4):                                                  # flor de loto en relieve
            R = giro(0, i * TAU / 4) @ giro(-math.atan2(.09, .68))
            for x, w, h, t, col in ((-.085, .045, .26, 'turquesa', TURQUESA), (.085, .045, .26, 'turquesa', TURQUESA), (0, .06, .34, 'lapis', LAPIS)):
                M.pon(t, prisma([(x * .3 - .015, 0), (x * .3 + .015, 0), (x + w, h * .55), (x * 1.25, h), (x - w, h * .55)], -.02, .014, .008), col, 25, R, R @ np.array([0, .08, 0]) + giro(0, i * TAU / 4) @ np.array([0, .2, .332]))
        y = .82
    def cu(p): return [(a, b + y) for a, b in p]
    M.pon('oro', torno(cu([(.16, .1), (.17, .13), (.3, .18), (.41, .28), (.45, .38), (.47, .4), (.47, .43), (.41, .43), (.37, .34), (0, .3)]), 16), lambda P: BRONCE * (.75 + .5 * np.clip((P[:, 1:2] - y - .1) / .33, 0, 1)), 40)
    M.pon('oscuro', torno(cu([(.36, .3), (.38, .35), (.2, .39), (0, .4)]), 10), lin(0x2a1009), 50)
    rnd = np.random.default_rng(2)
    for i in range(6):
        a = i * 2.4; s = .06 + .035 * i
        M.pon('luz', caja(.1, .08, 0, .06, .012), lin(0xff7a1c) * rnd.uniform(.6, 1), 20, giro(rnd.normal(0, .4), a), (math.sin(a) * s, y + .37, math.cos(a) * s))
    return M.lista()


def palmera(alto=4.0, semilla=0):
    rnd = np.random.default_rng(semilla); M = Malla(); a0 = rnd.uniform(0, TAU); lad = alto * rnd.uniform(.1, .2); k = (alto / 4) ** .6
    dx, dz = math.sin(a0), math.cos(a0); m = 9; eje = lambda t: np.array([dx * lad * (t ** 1.8 - .35), alto * .84 * t, dz * lad * (t ** 1.8 - .35)])
    R = []
    for i in range(m):                                                      # tronco de conos encajados
        for t, w in ((i / m, .8), ((i + .82) / m, 1.12)):
            r = (.19 - .08 * t) * k * w * (1.35 if i == 0 and w < 1 else 1); c = eje(t)
            R.append([c + (r * math.sin(b), 0, r * math.cos(b)) for b in np.arange(7) * TAU / 7])
    R.append([eje(1.0) + (.06 * k * math.sin(b), 0, .06 * k * math.cos(b)) for b in np.arange(7) * TAU / 7])
    M.pon('ebano', anillos(R), lambda P: lin(0x8a5f38) * pared(P, alto * .8, .6), 25)
    c0 = eje(1.0) - (0, .03, 0); n = 11
    for i in range(n):                                                      # hojas: nervio en caballete y borde dentado
        a = a0 + i * 2.39996 + rnd.normal(0, .12); up = [1.2, .8, .4][i % 3] + rnd.normal(0, .06); L = alto * rnd.uniform(.36, .44)
        t_ = np.array([math.sin(a), 0, math.cos(a)]); x = np.cross((0, 1, 0), t_); R = []; s = 10
        for j in range(s + 1):
            t = j / s; p = c0 + t_ * L * (t * math.cos(up * (1 - t * .5))) + np.array([0, L * (math.sin(up) * t - (.85 + .3 * up) * t * t), 0])
            w = L * .17 * math.sin(math.pi * min(1, t * .86 + .1)) ** .8 * (1.35 if j % 2 else .6) * (.02 if j == s else 1)
            g = .035 * k * (1 - t * .9)
            R.append([p + x * w - (0, w * .55, 0), p + (0, g, 0), p - x * w - (0, w * .55, 0), p - (0, g * .6, 0)])
        u = rnd.uniform(.8, 1.15); M.pon('verde', anillos(R), HOJA * (u, u, u * .9), 20)
    for i in range(3):
        a = a0 + i * 2.1; M.pon('ebano', bola(.075 * k, .09 * k, .075 * k, 6, 4), lin(0x7a4a22), 60, en=c0 + (math.sin(a) * .11 * k, -.06, math.cos(a) * .11 * k))
    return M.lista()


def escarabajo(M, e, z, y0=0, cuerpo=('lapis', LAPIS), borde=('oro', ORO)):
    """Cuerpo del escarabajo visto desde arriba, con la cabeza hacia +y. e: largo del cuerpo."""
    def bulto(c, rx, ry, rz, tipo, col, n=14, m=8):
        P, T = bola(rx, ry, rz, n, m); M.pon(tipo, (P, T), col, 60, en=(c[0], c[1] + y0, z + c[2]))
    for s in (-1, 1):
        for q, r in (([(.2, .16), (.36, .3), (.3, .5)], .035), ([(.24, -.02), (.44, .0), (.5, -.14)], .032), ([(.22, -.22), (.38, -.36), (.32, -.56)], .035)):
            M.pon(borde[0], tubo([(s * x * e, y0 + y * e, z + .03 * e) for x, y in q], [r * e, r * e * 1.15, r * e * .5], 6), borde[1], 50)
        # élitros: dos medias cáscaras que se tocan bajo el nervio
        bulto((s * .125 * e, -.13 * e, .02 * e), .16 * e, .34 * e, .17 * e, *cuerpo)
    bulto((0, .22 * e, .02 * e), .25 * e, .13 * e, .16 * e, *borde)
    bulto((0, .37 * e, .02 * e), .13 * e, .1 * e, .11 * e, *cuerpo, n=10, m=6)
    M.pon(borde[0], tubo([(0, y0 + .14 * e, z + .17 * e), (0, y0 - .1 * e, z + .2 * e), (0, y0 - .36 * e, z + .13 * e), (0, y0 - .48 * e, z + .02 * e)], [.022 * e] * 4, 6), borde[1], 50)


def escarabajo_alado(ancho=2.0):
    """Relieve de pared: escarabajo de lapislázuli con alas de tres filas y el sol. Alto: 0,58 del ancho."""
    M = Malla(); A = ancho; cy = .16 * A
    for s in (-1, 1):
        def pluma(a, r0, r1, w, z0, z1, tipo, col, punta):
            d = np.array([math.cos(a) * s, math.sin(a)]); n = np.array([-d[1], d[0]]); o = np.array([s * .05 * A, cy + .035 * A])
            q = lambda r, v: o + d * r * A + n * v * A
            M.pon(tipo, prisma([q(r0, -w * .6), q(r1 - w * .8, -w), q(r1 - w * .8, w), q(r0, w * .6)], -.04, z1 * A, .004 * A), col, 20)
            M.pon('oro', prisma([q(r1 - w * .8 - .001, -w), q(r1 - w * .1, -w * .75), q(r1, 0), q(r1 - w * .1, w * .75), q(r1 - w * .8 - .001, w)], -.04, z1 * A + .003 * A, .004 * A), ORO, 20)
        for n, a0, a1, r0, r1, w, z, tipo, col in ((9, -.62, .24, .1, .44, .0185, .012, 'lapis', LAPIS), (7, -.56, .26, .07, .3, .0185, .022, 'turquesa', TURQUESA)):
            for i in range(n):
                t = i / (n - 1); pluma(a0 + (a1 - a0) * t, r0, r1 * (.72 + .28 * t), w, 0, z + .0012 * (i % 2), tipo, col, 0)
        o = np.array([s * .05 * A, cy + .035 * A]); arc = [o + A * r * np.array([s * math.cos(a), math.sin(a)]) for r, a in ((.02, -.7), (.13, -.6), (.17, -.25), (.2, .1), (.21, .3), (.05, .42))]
        M.pon('oro', prisma(arc, -.04, .032 * A, .006 * A), ORO * .95, 20)
    P, T = torno([(.056 * A, -.04), (.056 * A, .02 * A), (.045 * A, .045 * A), (0, .055 * A)], 16)
    M.pon('rojo', (P[:, [0, 2, 1]], T), ROJO * 1.2, 50, en=(0, cy + .185 * A, 0))
    P, T = aro(.066 * A, -.04, .014 * A, .04 + .03 * A, 16); M.pon('oro', (P[:, [0, 2, 1]], T), ORO, 40, en=(0, cy + .185 * A, 0))
    escarabajo(M, .27 * A, .03 * A, cy)
    L = M.lista(); y = min(q['p'][:, 1].min() for q in L)
    for q in L:
        q['p'][:, 1] -= y
    return L


def friso(ancho=3.0, alto=1.0, cual=0):
    """Panel de pared con marco. cual: 0 animales, 1 lotos, 2 alas y signos. Asoma 9 cm."""
    M = Malla(); b = min(.09, alto * .1); v0, v1 = BANDAS[('animales', 'loto', 'alas')[cual % 3]]
    w, h = ancho - 2 * b, alto - 2 * b; prop = 2048 / ((v1 - v0) * 1024)
    n = w / (h * prop); entero = [i / 4 for i in range(1, 20)] if cual % 3 == 0 else [.345, .54, .757, 1, 2, 3, 4] if cual % 3 == 2 else [i / 10 for i in range(2, 60)]
    n = min(entero, key=lambda q: abs(math.log(q / n))) if n < 5 else round(n)
    u0 = {0: 0, 1: 0, 2: .5 - n / 2}[cual % 3]
    P, T = caja(w + .04, .1, b - .02, alto - b + .02, .01); P = P + (0, 0, .0)
    q = P[T]; U = np.stack([u0 + n * np.clip(q[..., 0] / w + .5, 0, 1), v0 + (v1 - v0) * np.clip((q[..., 1] - b) / h, 0, 1)], -1)
    P[:, 2] += .01                                                          # cara pintada a 6 cm de la pared
    M.pon('friso', (P, T, U), PIEDRA, 20)
    for y in (0, alto - b):
        M.pon('sillar', caja(ancho, .13, y, y + b, .014), CLARA, en=(0, 0, .025), semilla=0)
    for x in (-1, 1):
        M.pon('sillar', caja(b, .12, b - .02, alto - b + .02, .014), CLARA * .97, en=(x * (ancho - b) / 2, 0, .025), semilla=3)
    return M.lista()


def _piedra(semilla, m, achata):
    """Poliedro irregular de caras planas: envolvente convexa de puntos al azar."""
    rnd = np.random.default_rng(semilla); i = np.arange(m); y = 1 - 2 * (i + .5) / m; a = i * 2.39996 + rnd.uniform(0, TAU); k = np.sqrt(1 - y * y)
    q = norma(np.stack([k * np.cos(a), y, k * np.sin(a)], 1) + rnd.normal(0, .2, (m, 3)))
    q = np.sign(q) * np.abs(q) ** .6; q = q / np.abs(q).max(0) * (1, achata, 1)
    T = []; c = q.mean(0)
    from itertools import combinations
    for a, b, d in combinations(range(m), 3):
        n = np.cross(q[b] - q[a], q[d] - q[a]); l = np.linalg.norm(n)
        if l < 1e-9: continue
        s = (q - q[a]) @ (n / l)
        if s.max() < 1e-9 or s.min() > -1e-9:
            T.append((a, b, d) if n @ (q[a] - c) > 0 else (a, d, b))
    return q, np.array(T), rnd


def roca(r=.6, semilla=0):
    M = Malla(); q, T, rnd = _piedra(semilla, 18, .8)
    q = q * r * (1, 1, rnd.uniform(.75, 1.0)); q[:, 1] -= q[:, 1].min(); q[:, 1] *= .92
    M.pon('sillar', (q, T), lambda P: PIEDRA * rnd.uniform(.85, 1.0) * pared(P, r, .65), 18, semilla=semilla)
    return M.lista()


def cascote(semilla=0):
    """Sillar partido y dos trozos sueltos: 0,7 m."""
    M = Malla(); rnd = np.random.default_rng(100 + semilla)
    M.pon('sillar', caja(.52, .34, 0, .28, .035, .46, .3), PIEDRA * rnd.uniform(.85, 1.05), 20, giro(0, rnd.uniform(-.5, .5)), (-.08, 0, -.05), semilla=semilla)
    for i, (x, z, e) in enumerate(((.24, .12, .11), (.02, .24, .075))):
        q, T, _ = _piedra(semilla * 7 + i, 10, .7); q[:, 1] -= q[:, 1].min()
        M.pon('sillar', (q * e, T), PIEDRA * rnd.uniform(.8, 1.0), 18, en=(x, 0, z), semilla=i)
    return M.lista()


def pedestal(M, w, d, h, v=.6):
    """Pedestal con zócalo, faja pintada y losa de remate."""
    M.pon('sillar', caja(w, d, 0, h * .26, .025), PIEDRA * .92, semilla=0)
    M.pon('sillar', caja(w - .12, d - .12, h * .2, h * .8, .01), PIEDRA * .85, semilla=1)
    M.pon('sillar', caja(w, d, h * .74, h, .025), CLARA, semilla=2)
    v0, v1 = BANDAS['petalos']; g, y0, y1 = .02, h * .3, h * .7
    for k in range(4):                                                      # una faja de pétalos por lado, 1 cm por delante del cuerpo
        L = (w if k % 2 == 0 else d) - .2; f = (d if k % 2 == 0 else w) / 2 - .06
        P, T = caja(L, .04, y0, y1, .006); n = max(2, round(L / ((y1 - y0) * .9)))
        U = np.stack([(P[T][..., 0] / L + .5) * n / N_PETALOS, v0 + (v1 - v0) * (P[T][..., 1] - y0) / (y1 - y0)], -1)
        M.pon('friso', (P + (0, 0, f - .008), T, U), PIEDRA * (.95, .92, .88), 20, giro(0, k * TAU / 4))


def chacal():
    """Chacal tumbado de ébano y oro sobre pedestal de 2,4 x 1,0 m. Alto: 2,1 m."""
    M = Malla(); H = .56; pedestal(M, 1.0, 2.4, H)
    def f(P):
        X = P.copy(); X[..., 0] = np.abs(X[..., 0]); y = lambda *a: a
        tor = une(.12, capsula(X, (0, .3, -.6), (0, .33, -.1), .22, .2), capsula(X, (0, .33, -.1), (0, .4, .3), .2, .245))
        cue = capsula(X, (0, .5, .34), (0, .98, .46), .185, .115)
        cab = une(.06, elipse(X, (0, 1.08, .5), (.135, .125, .17)), capsula(X, (0, 1.05, .6), (0, 1.0, .88), .082, .048), capsula(X, (.05, 1.12, .56), (.03, 1.09, .68), .045, .03))
        anca = une(.08, elipse(X, (.2, .25, -.56), (.15, .26, .33)), capsula(X, (.3, .07, -.72), (.31, .055, -.2), .065, .055), elipse(X, (.31, .055, -.14), (.075, .055, .11)))
        pata = une(.06, capsula(X, (.17, .42, .32), (.22, .12, .22), .12, .085), capsula(X, (.22, .09, .22), (.22, .07, .9), .085, .06), elipse(X, (.22, .06, .98), (.082, .06, .13)))
        cola = capsula(P, (0, .32, -.76), (.0, .09, -1.0), .075, .062)
        return np.maximum(une(.09, une(.1, tor, cue, cab), une(.05, anca, pata), cola), -.02 - P[..., 1])
    P, T = superficie(f, (-.48, -.08, -1.14), (.48, 1.3, 1.16), .061)
    M.pon('ebano', (P, T), lambda P: EBANO * (.7 + .5 * np.clip((P[:, 1:2] - H) / 1.0, 0, 1)), 80, en=(0, H, 0))
    for s in (-1, 1):
        R = giro(-.1, s * .25, -s * .1); o = (s * .085, H + 1.13, .44)
        M.pon('ebano', tubo([(0, 0, 0), (0, .12, 0), (0, .27, 0), (0, .47, .01)], [.062, .08, .058, .004], 8, None), EBANO, 50, R @ np.diag([1, 1, .55]), o)
        M.pon('oro', prisma([(-.04, .06), (.04, .06), (.054, .14), (.034, .27), (0, .41), (-.034, .27), (-.054, .14)], .0, .05, .008), ORO, 20, R, o)
        M.pon('oro', prisma([(-.07, 0), (-.02, -.026), (.035, -.012), (.06, .012), (.02, .032), (-.03, .024)], -.03, .012, .005), ORO, 20, giro(0, s * 1.12) @ np.diag([s, 1, 1]), (s * .114, H + 1.085, .615))
        M.pon('oscuro', bola(.017, .014, .012, 8, 5), OSCURO, 60, giro(0, s * 1.12), (s * .124, H + 1.088, .622))
        for j in range(3):
            M.pon('oro', tubo([(s * .22 + (j - 1) * .045, H + .035, 1.06), (s * .22 + (j - 1) * .048, H + .012, 1.115)], [.016, .008], 5), ORO * .8, 50)
    M.pon('oscuro', bola(.034, .026, .03, 8, 5), OSCURO, 60, en=(0, H + 1.012, .925))
    e = np.array([0, .97, .24]); G = giro(.24)                               # collar siguiendo la caída del cuello
    M.pon('oro', torno([(.12, -.03), (.235, -.03), (.255, .0), (.2, .1), (.172, .14), (.12, .14)], 18, True), lambda P: ORO * .95, 30, G, (0, H + .655, .36))
    M.pon('lapis', torno([(.15, .03), (.246, .03), (.226, .062), (.15, .062)], 18, True), LAPIS, 30, G, (0, H + .655, .36))
    for j in range(-3, 4):
        a = j * .27; M.pon('oro', prisma([(-.022, 0), (.022, 0), (.026, -.13 + abs(j) * .015), (0, -.17 + abs(j) * .02), (-.026, -.13 + abs(j) * .015)], -.05, .014, .006), ORO, 20,
                           giro(0, a) @ giro(-.22), (math.sin(a) * .24, H + .65, .345 + math.cos(a) * .24))
    return M.lista()


BOCA = np.array([(.47, 0), (.475, .3), (.5, .6), (.55, .95), (.58, 1.25), (.56, 1.5), (.47, 1.73), (.28, 1.89), (0, 1.95)])   # media boca de la cobra


def cobra():
    """Cobra de arenisca, 2,9 m de alto: la entrada es la boca. Hueco libre de 0,9 m desde y=0, sin suelo dentro; colmillos por
    encima de y=1,1. La capucha baja a los lados como un aro de placas y el túnel acaba en un brillo dorado."""
    M = Malla(); hueco = lambda y, g=0: np.interp(y, np.r_[BOCA[:, 1], 2.2], np.r_[BOCA[:, 0], -.6]) + g
    contorno = np.r_[BOCA, BOCA[-2::-1] * (-1, 1)]
    ancho = lambda y: np.interp(y, [0, .4, .8, 1.25, 1.7, 2.1, 2.45, 2.7, 2.85], [.82, .88, 1.06, 1.26, 1.31, 1.18, .84, .36, -.3])
    vela = lambda x: .27 * np.abs(x) ** 2.2 - .02
    def f(P):
        x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]; k = .09
        a, b = np.abs(z - vela(x)) - .13, (x - ancho(y)) * .85
        capa = np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a + k, 0), np.maximum(b + k, 0)) - k
        lomo = une(.1, np.maximum((x - hueco(np.maximum(y - .1, 0), .24)) * .85, np.maximum(z - .1, -z - 1.05)), capsula(P, (0, 1.55, -.55), (0, 2.25, -.02), .56, .5))
        d = une(.2, capa, lomo)
        q = [(-.8, .29, .3), (-1.0, .28, .02), (-1.02, .27, -.45), (-.85, .26, -.95), (-.3, .24, -1.25), (.35, .21, -1.25), (.85, .17, -1.0), (1.08, .12, -.6), (1.12, .06, -.25)]
        r = [.27, .28, .27, .26, .24, .21, .17, .12, .05]
        d = une(.06, d, np.min([capsula(P, q[i], q[i + 1], r[i], r[i + 1]) for i in range(len(q) - 1)], 0))
        return np.maximum(np.maximum(d, -np.maximum((x - hueco(y, .035)) * .85, -z - .88)), -y)
    P, T = superficie(f, (-1.45, -.12, -1.65), (1.45, 3.0, .85), .138)
    P[:, 1] = np.maximum(P[:, 1], 0)
    def tono(P):
        dentro = (P[:, 2] > vela(P[:, 0]) + .03) & (P[:, 1] > .35) & (np.abs(P[:, 0]) < 1.22)          # la cara de dentro de la capucha, en sombra
        return np.array([1.06, .98, .88]) * (np.where(dentro, .66, 1) * pared(P, .9, .64)[:, 0])[:, None]
    M.pon('friso', escamas(P, T, 1.1), tono, 60)
    # túnel: dovelas en U que se apagan hacia dentro
    zs = np.linspace(.2, -.86, 5); R = []
    U = lambda g: contorno * (1 + g / .5, 1 + g / 1.95)
    for i in range(4):
        for z, g in ((zs[i], .012), (zs[i + 1] + .02, .0)):
            R.append([(x, y, z) for x, y in np.r_[U(.05), U(g)[::-1]]])
    P, T = anillos(R, False); k = len(R[0]); u = (len(R) - 1) * k          # tapas en U: el hueco queda abierto
    T = np.r_[T, [q for j in range(k // 2 - 1) for a, b, c, d in ((j, j + 1, k - 2 - j, k - 1 - j),) for q in ((a, c, b), (a, d, c), (u + a, u + b, u + c), (u + a, u + c, u + d))]]
    M.pon('sillar', (P, T), lambda P: np.array([1, .86, .7]) * np.clip(.62 + .8 * (P[:, 2:3] - .1), .05, 1), 25, semilla=1)
    # brillo del tesoro al fondo
    c = np.array([0, .4]); R = [[(x, y, -.875) for x, y in U(.02)]] + [[(x, y, -.85) for x, y in c + (U(.02) - c) * q] for q in (1, .72, .46, .22, .02)]
    M.pon('luz', anillos(R), lambda P: lin(0xffb545) * (.012 + .62 * np.clip(1 - np.hypot(P[:, 0] / .56, (P[:, 1] - .4) / .95), 0, 1) ** 1.7)[:, None], 60)
    # aro del vientre: placas lisas que bajan de la mandíbula al suelo bordeando la boca
    c = []
    for A, B in zip(contorno, contorno[1:]):
        c.append(A)
    c = np.array(c + [contorno[-1]]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]; n = 23
    t = np.linspace(0, L[-1], n + 1); c = np.stack([np.interp(t, L, c[:, k]) for k in (0, 1)], 1); tg = norma(np.gradient(c, axis=0)); R = []
    sec = ((-.018, -.12), (-.008, .16), (.06, .27), (.17, .3), (.27, .24), (.3, .06))
    for i in range(n):
        for q, e in ((.0, .86), (.1, 1), (.9, 1.02)):
            p = c[i] + (c[i + 1] - c[i]) * q; m = norma(tg[i] * (1 - q) + tg[i + 1] * q); m = np.array([m[1], -m[0]]); v = vela(p[0]) + .02
            R.append([(p[0] + m[0] * u * (e if u > .1 else 1), max(p[1] + m[1] * u, 0), v + w * (e if w > .1 else 1)) for u, w in sec])
    M.pon('sillar', anillos(R), lambda P: np.array([1.2, 1.14, 1.02]) * pared(P, .8, .75), 28, semilla=2)
    # cabeza ancha y plana: su mandíbula es el dintel
    def g(P):
        X = P.copy(); X[..., 0] = np.abs(X[..., 0]); x, y, z = X[..., 0], X[..., 1], X[..., 2]
        cr = une(.15, elipse(X, (0, 2.2, .26), (.68, .54, .56)), elipse(X, (0, 2.0, .85), (.51, .34, .6)), elipse(X, (.43, 1.92, .42), (.26, .27, .46)))
        cr = une(.05, cr, capsula(X, (.53, 2.41, .4), (.27, 2.26, 1.12), .125, .06), elipse(X, (0, 1.96, 1.22), (.34, .22, .24)))
        cr = np.maximum(cr, -elipse(X, (.555, 2.17, .86), (.11, .09, .2)))
        return np.maximum(cr, (1.77 + .06 * np.clip(x / .6, 0, 1) ** 2 - .05 * np.clip(z - .8, 0, 1) - y) * .97)
    P, T = superficie(g, (-.95, 1.55, -.6), (.95, 3.0, 1.62), .094)
    M.pon('sillar', (P, T), lambda P: np.array([1.14, 1.09, 1.0]) * np.where(P[:, 1:2] < 1.83, .42, 1), 55, semilla=1)
    eje = np.eye(3) * .02
    for i in range(6):                                                      # placas talladas de la frente y el hocico
        for x in ((-.36, 0, .36), (-.18, .18), (-.33, 0, .33), (-.15, .15), (0,), ())[i]:
            z = .12 + .2 * i; y = np.linspace(3.0, 1.9, 200); h = y[np.argmax(g(np.stack([np.full(200, x), y, np.full(200, z)], -1)) < 0)]; o = np.array([[x, h, z]])
            m = norma(np.array([(g(o + e) - g(o - e))[0] for e in eje])); t = norma(np.array([0, -m[2], m[1]])); G = np.stack([norma(np.cross(t, m)), t, m], 1); k = 1 - .05 * i
            M.pon('sillar', prisma(np.array([(-.155, -.06), (0, -.13), (.155, -.06), (.155, .06), (0, .13), (-.155, .06)]) * k, -.07, .02, .02), np.array([1.2, 1.15, 1.06]), 25, G, (x, h, z), semilla=2)
    for s in (-1, 1):
        G = giro(0, s * .32); M.pon('oro', bola(.065, .08, .15, 10, 6), lin(0xffc21e), 60, G, (s * .455, 2.185, .88))
        M.pon('oscuro', bola(.022, .066, .032, 6, 5), OSCURO, 60, G, (s * .515, 2.185, .92)); M.pon('oscuro', bola(.036, .026, .02, 6, 4), OSCURO, 60, en=(s * .13, 2.03, 1.44))
        M.pon('sillar', tubo([(s * .33, 1.86, 1.12), (s * .345, 1.65, 1.18), (s * .345, 1.42, 1.15), (s * .33, 1.12, 1.02)], [.1, .088, .058, .004], 7), np.array([1.35, 1.5, 1.9]), 50)
        M.pon('sillar', tubo([(s * .53, 1.88, .72), (s * .545, 1.7, .74), (s * .53, 1.56, .7)], [.055, .04, .003], 5), np.array([1.35, 1.5, 1.9]), 50)
    return M.lista()


def sarcofago():
    """Tarima de 2,4 x 1,2 m con tres escalones delante; encima, el arca y el sarcófago dorado, con la cabeza hacia +x."""
    M = Malla(); Z = -.18; Y = .84
    M.pon('sillar', caja(2.4, .84, 0, .3, .02), PIEDRA * .95, en=(0, 0, Z), semilla=1)
    for i in range(3):                                                      # escalones entre dos alfardas
        M.pon('sillar', caja(1.0, .12 * (3 - i) + .04, 0, .1 * (i + 1) - .012 * (i == 2), .01), CLARA * (.88 + .06 * i), en=(0, 0, .22 + .06 * (3 - i)), semilla=i)
    for s in (-1, 1):
        P, T = prisma([(.2, 0), (.6, 0), (.6, .08), (.3, .33), (.2, .33)], -.07, .07); M.pon('sillar', (P[:, [2, 1, 0]], T), PIEDRA, 25, en=(s * .56, 0, 0), semilla=3)
    D = ORO * .85
    M.pon('oro', caja(2.16, .74, .28, .36, .015), D, en=(0, 0, Z)); M.pon('oro', caja(2.04, .62, .34, .8, 0), D, en=(0, 0, Z)); M.pon('oro', caja(2.16, .74, .77, Y, .015), ORO, en=(0, 0, Z))
    v0, v1 = BANDAS['alas']
    for k in range(4):                                                      # paneles pintados con lisel de lapislázuli
        L, f = (1.86, .31) if k % 2 == 0 else (.5, 1.02); G = giro(0, k * TAU / 4); c = np.array([0, 0, Z])
        M.pon('lapis', caja(L + .06, .03, .39, .745, .005), LAPIS, 25, G, G @ np.array([0, 0, f]) + c)
        P, T = caja(L, .03, .42, .715, .005); n = L / .295 * .117; Q = P[T]
        M.pon('friso', (P, T, np.stack([.5 + Q[..., 0] / L * n, v0 + (v1 - v0) * (Q[..., 1] - .42) / .295], -1)), np.array([1.15, 1.0, .75]), 25, G, G @ np.array([0, 0, f + .01]) + c)
    # cuerpo: secciones (x, medio ancho, alto) con el lomo redondo
    q = np.array([(-1.02, .15, .3), (-1.0, .175, .36), (-.92, .18, .38), (-.84, .17, .33), (-.72, .165, .27), (-.4, .2, .26), (0, .245, .29), (.24, .29, .32), (.38, .3, .32), (.5, .24, .28), (.56, .15, .2)])
    n = 13; an = np.linspace(0, math.pi, n)
    sec = lambda x, g=0: (np.interp(x, q[:, 0], q[:, 1]) + g, np.interp(x, q[:, 0], q[:, 2]) + g)
    def gajo(x, w, h, y=0.0):
        c, s = np.cos(an), np.sin(an); return [(x, Y - .01 + y + h * b ** .8, Z - w * math.copysign(abs(a) ** .8, a)) for a, b in zip(c, s)]
    M.pon('oro', anillos([gajo(x, w, h) for x, w, h in q]), lambda P: ORO * (.7 + .4 * np.clip((P[:, 1:2] - Y) / .3, 0, 1)), 50)
    def faja(x0, x1, tipo, col, g=.012):
        M.pon(tipo, anillos([gajo(x, *sec(x, g)) for x in np.linspace(x0, x1, 2)]), col, 40)
    for x in (-.76, -.52, -.28, -.04):
        faja(x, x + .035, 'lapis', LAPIS); faja(x + .05, x + .075, 'turquesa', TURQUESA, .01)
    P, T = tubo([(x, Y + sec(x)[1] - .012, Z) for x in (-.8, -.5, -.2, .06)], [.04] * 4, 6, (.6, 1)); M.pon('oro', (P, T), ORO * 1.15, 40)
    for i, (t, c) in enumerate((('rojo', ROJO), ('turquesa', TURQUESA), ('lapis', LAPIS))):    # collar ancho
        faja(.33 + .035 * i, .355 + .035 * i, t, c, .014)
    # tocado de rayas: gajos alternos de oro y lapislázuli
    xs = np.linspace(.42, 1.04, 14); wn = lambda x: np.interp(x, [.42, .5, .66, .8, .92, 1.0, 1.04], [.27, .3, .29, .265, .22, .14, .06]); hn = lambda x: np.interp(x, [.42, .5, .66, .8, .92, 1.0, 1.04], [.3, .33, .345, .345, .3, .2, .09])
    for i in range(13):
        a, b = xs[i] - .001, xs[i + 1] + .001; g = .008 if i % 2 else 0; t = ('lapis', LAPIS) if i % 2 else ('oro', ORO)
        M.pon(t[0], anillos([gajo(a, wn(a) + g, hn(a) + g), gajo(b, wn(b) + g, hn(b) + g)]), t[1], 50)
    # cara hacia arriba: frente en +x
    def cara(P):
        X = P.copy(); X[..., 2] = np.abs(X[..., 2]); d = une(.03, elipse(X, (.72, .3, 0), (.165, .115, .125)), elipse(X, (.6, .31, 0), (.06, .075, .075)))
        d = une(.02, d, capsula(X, (.75, .4, 0), (.685, .432, 0), .012, .02), elipse(X, (.632, .398, 0), (.014, .018, .038)), elipse(X, (.72, .3, .128), (.035, .04, .014)))
        return d
    P, T = superficie(cara, (.5, .15, -.18), (.93, .48, .18), .0245); M.pon('oro', (P, T), ORO * 1.12, 80, en=(0, Y, Z))
    def sup(x, dz):                                                         # altura del lomo o del tocado en ese punto
        m = 0
        for w, h, ok in ((*sec(x), 1), (wn(x) + .008, hn(x) + .008, x > .42)):
            if ok and abs(dz) < w:
                m = max(m, h * (1 - (abs(dz) / w) ** 2.5) ** .4)
        return Y - .01 + m
    ap = lambda q, r, hunde=.01: [(x, sup(x, dz) + r - hunde, Z + dz) for x, dz in q]                   # vara apoyada en el lomo
    for s in (-1, 1):
        M.pon('oscuro', bola(.013, .008, .03, 8, 4), OSCURO, 60, giro(s * .35), (.748, Y + .4, Z + s * .052))
        M.pon('lapis', tubo([(.785, Y + .412, Z + s * .015), (.795, Y + .402, Z + s * .055), (.775, Y + .37, Z + s * .1)], [.006, .008, .005], 5), LAPIS * .6, 50)
        # brazos cruzados y pegados al pecho; el puño cierra sobre la vara
        alza = .012 if s > 0 else 0
        M.pon('oro', tubo([(x, y + alza, z) for x, y, z in ap([(.37, s * .2), (.22, s * .245), (.1, s * .225), (.11, s * .12), (.165, 0), (.215, -s * .09)], .05, .035)], [.03, .058, .056, .054, .046, .04], 8), ORO * 1.06, 50)
        p = ap([(.24, -s * .125)], .05, .03)[0]; M.pon('oro', bola(.056, .046, .05, 9, 6), ORO * 1.18, 60, en=p)
        if s > 0:                                                           # cayado
            M.pon('lapis', tubo(ap([(.165, -.108), (.24, -.125), (.34, -.148), (.42, -.165), (.47, -.158), (.485, -.12), (.46, -.09), (.43, -.1)], .02), .021, 6), LAPIS, 50)
        else:                                                               # mayal, con tres ramales caídos sobre el hombro
            M.pon('lapis', tubo(ap([(.165, .108), (.24, .125), (.34, .15), (.42, .168)], .02), .021, 6), LAPIS, 50)
            for j in (-1, 0, 1):
                M.pon('oro', tubo(ap([(.415, .165), (.41 + .045 * j, .205), (.38 + .065 * j, .25)], .016), [.017, .018, .025], 6), ORO * 1.1, 50)
    M.pon('lapis', tubo([(.6, Y + .37, Z), (.55, Y + .372, Z)] + ap([(.48, 0)], .022, .008), [.028, .025, .022], 7), LAPIS, 50)
    M.pon('oro', tubo([(.93, Y + .24, Z), (.895, Y + hn(.895) + .012, Z), (.855, Y + hn(.855) + .035, Z), (.83, Y + hn(.83) + .03, Z)], [.03, .032, .03, .008], 7), ORO * 1.1, 50)    # cobra de la frente
    return M.lista()
