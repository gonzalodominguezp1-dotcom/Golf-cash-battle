"""Lo común del modelo de La Plaza de Las Ventas. Reutiliza las mallas y planos de La Fortaleza (../fortaleza/comun.py) con otros
materiales, otra pátina y nodos que se repiten (sectores que comparten malla e instancias de GPU).

Coordenadas del juego: (x, y, z), y = altura, -z = norte (donde está la Puerta Grande).
"""
import importlib.util
import json
import math
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path[:1]:
    sys.path.insert(0, str(HERE))
import trazado as T  # noqa: E402  (el de esta carpeta, antes que el de la Fortaleza)

_s = importlib.util.spec_from_file_location('fort_comun', HERE.parent / 'fortaleza/comun.py')
F = importlib.util.module_from_spec(_s); _s.loader.exec_module(F)
Malla, Pieza, Plano, partes, triangula, color, fbm, giro, ss, medio = F.Malla, F.Pieza, F.Plano, F.partes, F.triangula, F.color, F.fbm, F.giro, F.ss, F.medio

# lado de cada textura, en metros del juego
METROS = dict(ladrillo=.83, sebka=1.1, greca=.55, azulejo=.8, teja=.9, granito=1.7, albero=4.4, madera=1.0, losa=1.35, revoco=2.2, asfalto=7.0,
              ciudad0=4.48, ciudad1=4.48, ciudad2=4.48, ciudad3=4.48, liso=1.0, negro=1.0, rotulos=1.0, hoja=1.0)
F.METROS.clear(); F.METROS.update(METROS); F.MISMO.clear()

LADRILLO, LADRILLO2, TEJA, GRANITO, ALBERO, ROJO = 0xeaa87c, 0xd08c62, 0xee9560, 0xe0dbd0, 0xf0c786, 0x96281f
BLANCO, OCRE, HIERRO, NEGRO, GRANATE, PIEDRA, BLANCO2 = 0xf0ede4, 0xffc680, 0x24272a, 0x0c0b0b, 0x6d1f28, 0xb9b4a8, 0xffffff
CX, CZ = T.CENTRO
NODOS = {}
DATOS = dict(publico=[], banderas=[], farolas=[], capotes=[])
r2 = lambda *v: [round(float(q), 3) for q in v]


def polar(r, b, y=None):
    """b en grados desde la Puerta Grande, hacia el este."""
    a = math.radians(b); x, z = CX + r * math.sin(a), CZ - r * math.cos(a)
    return (x, z) if y is None else (x, y, z)


def tinte(tipo, p, n, c):
    """Suciedad y desgaste: manchas anchas, pies sucios y chorretones."""
    if tipo in ('liso', 'rotulos', 'hoja', 'negro') or tipo.startswith('ciudad'):
        return c
    r, g = fbm(p, .35, 1), fbm(p, 1.7, 4, 2); y = p[..., 1]
    k = {'albero': .22, 'losa': .3, 'greca': .16, 'azulejo': .16}.get(tipo, .34)
    c = c * (1 - k / 2 + k * r)[..., None] * (1 - k / 3 + k * .66 * g)[..., None]
    if tipo in ('ladrillo', 'sebka', 'revoco', 'granito'):
        s = ss(.55, .8, fbm(p * [1, .25, 1], 1.3, 14)) * .22 * (np.abs(n[..., 1]) < .5) + .2 * ss(.7, 0, y)
        c = c * (1 - s[..., None])
    return c


def nodo(nombre, que, extras=None, ao=1.0, en=None, gpu=False, sueltos=()):
    """que: Malla o Pieza (un nodo por material). en: [(x, y, z, giro, escala)]: sitios donde se repite la misma malla; con gpu=True
    salen como instancias de GPU (menos los sitios de `sueltos`, por su índice), y si no, como nodos `nombre_NNN`."""
    if isinstance(que, Malla):
        que = {que.tipo: que}
    for tipo, m in que.items():
        if not m.p:
            continue
        p, n, uv, c = (np.concatenate(v) for v in (m.p, m.n, m.uv, m.c))
        c = np.clip(tinte(tipo, p, n, c), 0, 1)
        p, n, uv, c = p.reshape(-1, 3), n.reshape(-1, 3), uv.reshape(-1, 2), c.reshape(-1, 3)
        _, i, inv = np.unique(np.round(np.c_[p * 2e3, n * 40, uv * 1e3, c * 60]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        t = inv.reshape(-1, 3); t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]       # al soldar quedan triángulos nulos: Blender se cae con ellos
        nom = f'{nombre}_{tipo}'
        assert nom not in NODOS, nom
        NODOS[nom] = dict(tipo=tipo, p=p[i], n=n[i], uv=uv[i], c=c[i], t=t.reshape(-1).astype(np.int32), extras=extras or {}, ao=ao, en=en, gpu=gpu, sueltos=list(sueltos))


# ---------- arcos ----------
def herradura(c, v0, an, imp, r=None, n=14, lob=0, k=.07):
    """Arco de herradura: jambas de ancho `an` hasta la imposta y círculo de radio r (algo mayor que an / 2). lob: lóbulos."""
    from shapely.geometry import Polygon, box
    a = an / 2; r = r or a * 1.13; cy = imp + math.sqrt(max(r * r - a * a, 0)); t0 = -math.acos(min(1, a / r))
    N = n * (3 if lob else 1); t = np.linspace(t0, math.pi - t0, N + 1)
    R = r - (k * np.abs(np.sin((t - t0) / (math.pi - 2 * t0) * math.pi * lob)) if lob else 0)
    g = Polygon(np.c_[c + R * np.cos(t), cy + R * np.sin(t)])
    return g.union(box(c - a, v0, c + a, imp + .002)).buffer(0) if v0 < imp else g.buffer(0)


def pintura(P, pl, *caja, col, sin=''):
    """Caja lisa dentro del material de madera: toda la cara cae en un punto limpio de una tabla. Ahorra una llamada de dibujo."""
    m = Malla('madera'); pl.caja(m, *caja, col, sin); m.uv = [np.zeros_like(u) + (.3, .085) for u in m.uv]; P['madera'].mete(m)


def rect(m, pl, u0, v0, u1, v1, w, col, uv=None):
    """Rectángulo de una pieza con la textura encajada en uv = (s0, t0, s1, t1); sin uv, a la escala del material."""
    s0, t0, s1, t1 = uv or (u0 / m.lado, v0 / m.lado, u1 / m.lado, v1 / m.lado)
    m.cara([pl.P(u0, v0, w), pl.P(u1, v0, w), pl.P(u1, v1, w), pl.P(u0, v1, w)], col, uv=[(s0, t0), (s1, t0), (s1, t1), (s0, t1)])


def plana(m, pl, g, w, col):
    """Cara plana de un polígono shapely (u, v), con la textura en metros de la propia pared (sirve a cualquier ángulo)."""
    for q in partes(g):
        for t in triangula(q):
            m.tri([[pl.P(u, v, w) for u, v in t]], col, uv=[t / m.lado])


def canto(m, pl, g, w0, w1, col, hueco=False):
    """Costados de un polígono, con textura en metros. hueco: por dentro (jambas)."""
    import shapely
    for q in partes(g):
        q = shapely.geometry.polygon.orient(q, 1.0)
        for an in [q.exterior, *q.interiors]:
            c = np.array(an.coords); s = 0.0
            for a, b in zip(c, c[1:]):
                L = float(np.hypot(*(b - a))); f = [pl.P(*a, w0), pl.P(*b, w0), pl.P(*b, w1), pl.P(*a, w1)]
                uv = np.array([(s, w0), (s + L, w0), (s + L, w1), (s, w1)]) / m.lado
                m.cara(f[::-1] if hueco else f, col, uv=uv[::-1] if hueco else uv); s += L


def relieve(m, pl, g, w0, w1, col):
    plana(m, pl, g, w1, col); canto(m, pl, g, w0, w1, col)


def hueco(P, pl, g, fondo, col=LADRILLO2, negro=NEGRO, w=0.0):
    """Vano: jambas de ladrillo y fondo oscuro."""
    canto(P['ladrillo'], pl, g, w - fondo, w, col, hueco=True); plana(P['negro'], pl, g, w - fondo, negro)


def guarda(tmp, raiz):
    np.savez(Path(tmp) / 'nodos.npz', **{f'{k}/{q}': v[q] for k, v in NODOS.items() for q in ('p', 'n', 'uv', 'c', 't')})
    meta = dict(raiz=raiz, nodos=[dict(nombre=k, tipo=v['tipo'], extras=v['extras'], ao=v['ao'], en=v['en'], gpu=v['gpu'], sueltos=v['sueltos']) for k, v in NODOS.items()])
    (Path(tmp) / 'nodos.json').write_text(json.dumps(meta), encoding='utf8')
    tri = lambda v: len(v['t']) // 3
    return sum(tri(v) for v in NODOS.values()), sum(tri(v) * len(v['en'] or [0]) for v in NODOS.values())
