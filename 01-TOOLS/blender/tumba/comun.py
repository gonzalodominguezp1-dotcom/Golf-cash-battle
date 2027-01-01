"""Lo común del modelo de La Tumba del Faraón: alturas, mallas y nodos. Python con numpy y shapely, sin Blender.

Las mallas (Malla, Pieza, Plano) son las de ../fortaleza/comun.py; aquí se cambian las texturas, las alturas y el horneado.
Todo en coordenadas del juego: (x, y, z), y hacia arriba, -z al norte. El color de lo que lleva textura es un tinte lineal.
"""
import importlib.util
import json
import math
import random
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, unary_union

import piezas as Z
import trazado as T

HERE = Path(__file__).resolve().parent
_s = importlib.util.spec_from_file_location('fort_comun', HERE.parent / 'fortaleza/comun.py')
F = importlib.util.module_from_spec(_s); _s.loader.exec_module(F)
for d, n in ((F.METROS, {**Z.METROS, 'labra': Z.METROS['sillar']}), (F.MISMO, {'labra': 'sillar'})):     # 'labra': cada cara, dentro de una piedra
    d.clear(); d.update(n)
Malla, Pieza, Plano, partes, triangula, medio, fbm, ss = F.Malla, F.Pieza, F.Plano, F.partes, F.triangula, F.medio, F.fbm, F.ss
HOYO = json.loads(json.dumps(T.hoyo))
H0 = T.ALTURAS[0]                 # altura del patio
TEXTURAS = ('sillar', 'losa', 'arena', 'cesped', 'friso')
azar = random.Random(35)
NODOS, FUEGOS, LUCES = {}, [], []
r3 = lambda *v: [round(float(q), 3) for q in v]
gris = lambda k, t=(1, 1, 1): np.array(t, float) * k


# ---------- alturas: la misma cuenta que groundHeight (se comprueba con node en build_tumba.py) ----------
def _sube(b, L):
    e = min(.6, L / 4); f = lambda t: e * (t ** 3 - t ** 4 / 2); b = np.asarray(b, float)
    return np.select([b <= 0, b <= e, b <= L - e, b >= L], [0 * b, f(b / e), e / 2 + (b - e), 0 * b + L - e], L - e - f((L - b) / e))


def altura(x, z):
    x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float)); h = np.zeros(x.shape)
    for l in HOYO['levels'][::-1]:
        (x0, z0), (x1, z1) = l['poly'][0], l['poly'][2]
        h = np.where((x > x0) & (x < x1) & (z > z0) & (z < z1), l['h'], h)
    for s in HOYO['slopes'][::-1]:
        b = s['w'] / 2 - (x - s['x']) * s['dir'][0]
        h = np.where((np.abs(z - s['z']) <= s['d'] / 2 + .16) & (b >= -1e-6) & (b <= s['w'] + 1e-6), s['base'] + s['accel'] / 9.8 * _sube(b, s['w']), h)
    return h


def hx(x, z=None):
    """Altura del suelo de la galería a esa x: para lo que va a los lados de la pista."""
    return altura(x, np.full(np.shape(x), T.ZG))


def duna(x, z):
    """Altura del desierto: meseta a la altura del patio, que baja hacia el sur y el este; lejos, dunas."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    t = np.maximum(ss(-1.5, 8, z), ss(-9, -3, x)); y = (H0 - .1) * (1 - t) - .36 * t
    d = np.hypot(np.maximum(np.maximum(-22 - x, x - 25.5), 0), np.maximum(np.maximum(-26 - z, z - 12.5), 0))
    w = ss(0, 24, d); u, v = x * .8 + z * .6, -x * .6 + z * .8
    a = np.stack([x, 0 * x, z], -1); q = (u + 9 * (fbm(a, .03, 3) - .5)) / 26 % 1
    cresta = np.where(q < .72, ss(0, .72, q), 1 - ss(.72, 1, q)) * (.45 + 1.1 * fbm(a, .022, 8))
    return y + w * (7.5 * cresta - 1.2) + ss(.2, 5, d) * .8 * (fbm(a, .16, 5) - .5) + .12 * (fbm(a, .5, 2) - .5) * ss(0, 1.5, d + .6)


# ---------- luz horneada ----------
def luz(x, y, z, r=2.4, i=1.0, col=(1.0, .56, .2)):
    LUCES.append((np.array([x, y, z], float), r, np.array(col) * i))


def dentro(p):
    """1 en la penumbra de la pirámide, la cámara y el abismo; 0 al aire libre."""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    pir = ss(-9.6, -7.5, x) * (1 - ss(20.3, 21.2, x)) * (1 - ss(7, 9, z))
    cam = (1 - ss(5.2, 6.2, np.hypot(x - T.HOYO[0], z - T.HOYO[1]))) * (y < 3.6) + (np.abs(x - T.HOYO[0]) < 3.3) * (z > 7) * (z < 11.6)
    return np.clip(np.maximum(pir, cam), 0, 1) * (1 - ss(9, 14, y) * .4)


def hornea(p, n, c, k=1.0):
    w = (dentro(p) * k)[..., None]; c = c * (1 - w + w * np.array([.4, .44, .68]))
    f = np.zeros(p.shape)
    for q, r, i in LUCES:
        d = q - p; D = np.linalg.norm(d, axis=-1, keepdims=True) + 1e-6
        f += i * np.clip((d * n).sum(-1, keepdims=True) / D * .7 + .3, 0, 1) / (1 + (D / r) ** 2) ** 2
    return c * (1 + f)


# ---------- nodos ----------
GRUPO = lambda t: 'sillar' if t == 'labra' else t if t in TEXTURAS or t in ('oro', 'luz') else 'liso'


def nodo(nombre, que, extras=None, ao=1.0, tal=False):
    """Un nodo por material. tal: sin variar el tono ni hornear."""
    que = {que.tipo: que} if isinstance(que, Malla) else que
    g = {}
    for t, m in que.items():
        if m.p:
            g.setdefault(GRUPO(t), []).append((t, m))
    for j, (mat, ms) in enumerate(g.items()):
        P, N, U, K = [], [], [], []
        for t, m in ms:
            p, n, uv, c = (np.concatenate([np.asarray(x, float) for x in v]) for v in (m.p, m.n, m.uv, m.c))
            if not tal and mat != 'luz':
                if t in ('labra', 'sillar', 'losa'):
                    c = c * (.86 + .28 * fbm(p, .45, 1))[..., None]
                c = hornea(p, n, c, .3 if t == 'cesped' else 1)
            P.append(p); N.append(n * 0 + (0, 1, 0) if mat == 'luz' else n); U.append(uv); K.append(c)
        p, n, uv, c = (np.concatenate(v).reshape(-1, k) for v, k in ((P, 3), (N, 3), (U, 2), (K, 3)))
        c = np.clip(c, 0, 1)
        _, i, inv = np.unique(np.round(np.c_[p * 2e3, n * 40, uv * 2e3 * (mat in TEXTURAS), c * 90]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1, 3); inv = inv[(inv[:, 0] != inv[:, 1]) & (inv[:, 1] != inv[:, 2]) & (inv[:, 0] != inv[:, 2])]
        nom = nombre if len(g) == 1 else f'{nombre}_{mat}'
        assert nom not in NODOS, nom
        NODOS[nom] = dict(tipo=mat, p=p[i], n=n[i], uv=uv[i], c=c[i], t=inv.reshape(-1).astype(np.int32), extras=extras or {}, ao=ao)


_n = [0]


def tapa(nombre, pieza, a, b, h, g=.2, f=None):
    """Lo alto junto a la pista: se transparenta entre la cámara y la bola (muro vis_wall del motor). a-b: segmento que lo resume;
    g: medio grueso; f: hacia dónde mira si solo tiene una cara (con la cámara detrás, no se dibuja)."""
    e = dict(seg=r3(*a, *b), h=round(float(h), 3), g=g)
    if f:
        e['f'] = r3(*f)
    nodo(f'vis_wall_{_n[0]:02d}_{nombre}', pieza, e); _n[0] += 1


def pon(P, lista, en, ry=0.0, esc=1.0, tono=1.0):
    """Mete en la Pieza P lo que devuelve piezas.py, girado ry y escalado."""
    R = F.giro(ry); e = np.broadcast_to(np.asarray(esc, float), (3,))
    for q in lista:
        t = np.asarray(q['t']).reshape(-1); m = P[q['tipo']]; n = np.nan_to_num(q['n'][t]) / e; n = np.where(np.abs(n).sum(1, keepdims=True) < 1e-6, (0, 1.0, 0), n)
        m.p.append(((q['p'][t] * e) @ R.T + en).reshape(-1, 3, 3)); m.n.append(((n / np.linalg.norm(n, axis=1, keepdims=True)) @ R.T).reshape(-1, 3, 3))
        m.uv.append(q['uv'][t].reshape(-1, 3, 2)); m.c.append((q['c'][t] * tono).reshape(-1, 3, 3))
    return P


def brasero(P, x, y, z, esc=1.0, bajo=False):
    pon(P, Z.brasero(bajo), (x, y, z), azar.uniform(0, 6), esc); _, fy, _, fe = Z.FUEGO['brasero_bajo' if bajo else 'brasero']
    FUEGOS.append(r3(x, y + fy * esc, z, fe * esc)); luz(x, y + fy * esc + .35, z, 2.1, 3.2)


# ---------- suelos y bordillos ----------
def suelo(m, g, y, px=.6, pz=.6, col=(1, 1, 1), n=None):
    """Suelo en cuadrícula. y: número o función(x, z); n: función(x, z) -> normales."""
    if g.is_empty:
        return
    x0, z0, x1, z1 = g.bounds; xs = np.arange(math.floor(x0 / px + 1e-6), math.ceil(x1 / px - 1e-6) + 1) * px if np.isscalar(px) else px
    zs = np.arange(math.floor(z0 / pz + 1e-6), math.ceil(z1 / pz - 1e-6) + 1) * pz if np.isscalar(pz) else pz
    from shapely.prepared import prep
    q = prep(g); o = []
    for a, b in zip(xs, xs[1:]):
        for c, d in zip(zs, zs[1:]):
            w = box(a, c, b, d)
            if not q.intersects(w):
                continue
            for r in ([np.array([(a, c), (b, c), (b, d)]), np.array([(a, c), (b, d), (a, d)])] if q.contains(w) else [t for k in partes(g.intersection(w)) for t in triangula(k)]):
                o.append(r if F.cruz2(r) < 0 else r[::-1])
    r = np.array(o); h = y(r[..., 0], r[..., 1]) if callable(y) else np.full(r.shape[:2], float(y))
    c = col(r[..., 0], r[..., 1]) if callable(col) else np.array(col, float)
    m.tri(np.stack([r[..., 0], h, r[..., 1]], -1), c, n=None if n is None else n(r[..., 0], r[..., 1]))


def bordillo(m, linea, alto=.24, semi=.15, bajo=-.3, largo=.72, alt=None, tono=1.0):
    """Hilera de piedras biseladas sobre una línea (cerrada o no), con un alma más baja que tapa las juntas."""
    alt = alt or altura; q = np.array(linea.coords, float); cerr = linea.is_ring
    if cerr:
        q = q[:-1]
    k = len(q); d = np.roll(q, -1, 0) - q; L = np.linalg.norm(d, axis=1); d = d / np.maximum(L, 1e-9)[:, None]
    if not cerr:
        L = L[:-1]; d[-1] = d[-2]
    nor = np.stack([-d[:, 1], d[:, 0]], 1); prev = np.roll(nor, 1, 0)
    if not cerr:
        prev[0] = nor[0]; nor[-1] = nor[-2] if k > 2 else nor[0]; prev[-1] = nor[-1]
    mit = nor + prev; mit /= np.maximum((mit * mit).sum(1, keepdims=True) / 2, .55)
    s = np.r_[0, np.cumsum(L)]; tot = s[-1]
    if cerr:
        q, mit = np.r_[q, q[:1]], np.r_[mit, mit[:1]]
    N = max(1, round(tot / largo)); cor = np.linspace(0, tot, N + 1)
    if N > 2:
        cor[1:-1] += np.array([azar.uniform(-.16, .16) for _ in range(N - 1)]) * tot / N
    # los cortes no caen pegados a una esquina
    for i in range(1, N):
        j = np.abs(s - cor[i]).argmin()
        if abs(s[j] - cor[i]) < .07:
            cor[i] = s[j]
    def est(v):
        i = min(np.searchsorted(s, v, 'right') - 1, len(L) - 1); t = (v - s[i]) / max(L[i], 1e-9)
        if t < 1e-6: return q[i], mit[i]
        if t > 1 - 1e-6: return q[i + 1], mit[i + 1]
        return q[i] + (q[i + 1] - q[i]) * t, nor[i]
    def tira(vs, sec, col, tapas=True):
        A = []
        for v, w, y in vs:
            p, n = est(v); h = float(alt(*p)); A.append([(p[0] + n[0] * a * semi * w, h + b + (y if b > 0 else 0), p[1] + n[1] * a * semi * w) for a, b in sec])
        A = np.array(A); o, uv = [], []; cu, cv = Z.PARCHES[azar.randrange(4)]; r = np.r_[0, np.cumsum(np.hypot(*np.diff(np.array(sec) * [semi, 1], axis=0).T))]
        U = cu + np.clip((np.array([v[0] for v in vs]) - (vs[0][0] + vs[-1][0]) / 2) / 3.6, -.11, .11); V = cv + (r / r[-1] - .5) * Z.PARCHE[1]      # la piedra entera, dentro de una lisa
        for k in range(len(A) - 1):
            a, b = A[k], A[k + 1]
            for i in range(len(sec) - 1):
                o += [(a[i], b[i + 1], b[i]), (a[i], a[i + 1], b[i + 1])]; uv += [((U[k], V[i]), (U[k + 1], V[i + 1]), (U[k + 1], V[i])), ((U[k], V[i]), (U[k], V[i + 1]), (U[k + 1], V[i + 1]))]
        o = np.array(o); n = np.cross(o[:, 1] - o[:, 0], o[:, 2] - o[:, 0]); n = np.repeat(n[::2] + n[1::2], 2, 0); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)      # una normal por cara
        m.tri(o, col, n=np.repeat(n[:, None], 3, 1), uv=uv)
        if tapas:
            for a, inv in ((A[0], True), (A[-1], False)):
                m.cara(list(a[::-1] if inv else a), col)
    sec = [(-1, bajo), (-1, alto - .04), (-.76, alto), (.76, alto), (1, alto - .04), (1, bajo)]
    # el alma se corta donde el suelo cambia de pendiente: en la galería, una recta de punta a punta asomaba sobre las piedras
    fino = np.linspace(0, tot, max(2, round(tot / .1) + 1)); fino = [v for v, _ in LineString([(v, float(alt(*est(v)[0]))) for v in fino]).simplify(.02).coords]
    tira([(v, 1, 0) for v in sorted({*np.round(s, 5), *np.round(fino, 5), 0.0, round(tot, 5)}) if v <= tot + 1e-6], [(-.86, bajo), (-.86, alto - .06), (.86, alto - .06), (.86, bajo)], gris(.5 * tono), not cerr)
    for a, b in zip(cor, cor[1:]):
        e = min(.045, (b - a) / 4); vs = [v for v in s if a + e + .01 < v < b - e - .01]; dy = azar.uniform(-.012, .012); g = .008
        c = gris(azar.uniform(.84, 1.06) * tono, (1, azar.uniform(.96, 1.0), azar.uniform(.9, 1.0)))
        tira([(a + g, .94, dy - .035), (a + e, 1, dy), *[(v, 1, dy) for v in vs], (b - e, 1, dy), (b - g, .94, dy - .035)], sec, c)


def faja(P, q, h, banda='petalos', tono=.72):
    """Tira pintada del atlas de frisos sobre el rectángulo q (abajo-izquierda y en sentido antihorario), de h metros de alto."""
    v0, v1 = Z.BANDAS[banda]; n = max(1, round(np.linalg.norm(np.subtract(q[1], q[0])) / h / .9)) / Z.N_PETALOS
    P['friso'].cara(q, gris(tono), uv=[(0, v0), (n, v0), (n, v1), (0, v1)])


def lineas(g):
    if g.is_empty:
        return []
    g = linemerge(g) if g.geom_type == 'MultiLineString' else g
    return [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type in ('LineString', 'LinearRing') and q.length > .03]


def guarda(tmp):
    np.savez(Path(tmp) / 'nodos.npz', **{f'{k}/{q}': v[q] for k, v in NODOS.items() for q in ('p', 'n', 'uv', 'c', 't')})
    meta = dict(raiz=dict(fires=json.dumps(FUEGOS)), nodos=[dict(nombre=k, tipo=v['tipo'], extras=v['extras'], ao=v['ao']) for k, v in NODOS.items()])
    (Path(tmp) / 'nodos.json').write_text(json.dumps(meta), encoding='utf8')
    return sum(len(v['t']) // 3 for v in NODOS.values())
