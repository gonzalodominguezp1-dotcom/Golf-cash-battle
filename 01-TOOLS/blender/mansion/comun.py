"""Lo común del modelo de La Mansión Encantada: trazado, alturas, mallas, materiales y nodos.

Todo en coordenadas del juego: (x, y, z) con y = altura y -z = norte. Los colores son 0xRRGGBB.
casa.py y exterior.py solo tienen `construye(C)`, con C = este módulo.
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
import shapely
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'islas'))
import kit  # noqa: E402

HOYO = json.loads((HERE / 'trazado.json').read_text(encoding='utf8'))
PISTA = Polygon(HOYO['outline'])
FOSOS = [Polygon(p['poly']) for p in HOYO['pits']]
COPA = Point(HOYO['cup']).buffer(0.24, 24)
Z_CASA = 0.6            # la casa ocupa z < Z_CASA; el resto es exterior
TIPOS = ['cesped', 'tierra', 'piedra', 'ladrillo', 'madera', 'panel', 'papel', 'teja', 'losa', 'parque']   # con textura
METROS = dict(cesped=2.5, tierra=3, piedra=2, ladrillo=1.8, madera=1.6, panel=1.5, papel=2, teja=2, losa=3.5, parque=2.6)   # lado de la textura
MATS, NODOS, FUEGOS = {}, {}, []
VIDA = {}               # sitios de lo que anima el motor (src/game/render/assets/vidaMansion.js)
azar = random.Random(1307)


def _tabla():
    t = json.loads((HERE / 'alturas.json').read_text())
    return np.array(t['h']), t['x0'], t['z0'], t['paso']


_H, _X0, _Z0, _P = _tabla()


def altura(x, z):
    """Altura del suelo del juego (groundHeight), interpolada de una rejilla de 10 cm. Ojo: salta en los cambios de nivel."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    u, v = np.clip((x - _X0) / _P, 0, _H.shape[1] - 1.001), np.clip((z - _Z0) / _P, 0, _H.shape[0] - 1.001)
    i, j = np.floor(v).astype(int), np.floor(u).astype(int)
    a, b = v - i, u - j
    return _H[i, j] * (1 - a) * (1 - b) + _H[i, j + 1] * (1 - a) * b + _H[i + 1, j] * a * (1 - b) + _H[i + 1, j + 1] * a * b


def color(h, k=1.0):
    return np.array([((h >> s) & 255) / 255 for s in (16, 8, 0)]) ** 2.2 * k      # a lineal


def giro(ry):
    c, s = math.cos(ry), math.sin(ry)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


class Malla:
    """Acumula triángulos planos. Las caras van en sentido antihorario vistas desde fuera; el UV sale de los metros."""

    def __init__(self, lado=2.0):
        self.lado, self.p, self.n, self.uv, self.c = lado, [], [], [], []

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
        """Caja recta. `sin`: caras que no se ven, de 'abajo arriba norte sur este oeste' por su inicial ('b' = abajo)."""
        A = lambda x, y, z: (x, y, z)
        F = {'a': [A(x0, y1, z1), A(x1, y1, z1), A(x1, y1, z0), A(x0, y1, z0)], 'b': [A(x0, y0, z0), A(x1, y0, z0), A(x1, y0, z1), A(x0, y0, z1)],
             's': [A(x0, y0, z1), A(x1, y0, z1), A(x1, y1, z1), A(x0, y1, z1)], 'n': [A(x1, y0, z0), A(x0, y0, z0), A(x0, y1, z0), A(x1, y1, z0)],
             'e': [A(x1, y0, z1), A(x1, y0, z0), A(x1, y1, z0), A(x1, y1, z1)], 'o': [A(x0, y0, z0), A(x0, y0, z1), A(x0, y1, z1), A(x0, y1, z0)]}
        for k, f in F.items():
            if k not in sin:
                self.cara(f, col)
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

    def prisma(self, g, y0, y1, col, tapa=True, fondo=False, lados=True):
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
            if fondo:
                self.poligono(q, y0, col, abajo=True)
        return self

    def suelo(self, g, col, y=altura, paso=0.5):
        """Suelo que sigue la altura: troceado en celdas de `paso`. col puede ser función(x, z) -> rgb lineal (N, 3)."""
        x0, z0, x1, z1 = g.bounds
        for x in np.arange(math.floor(x0 / paso) * paso, x1, paso):
            for z in np.arange(math.floor(z0 / paso) * paso, z1, paso):
                q = g.intersection(box(x, z, x + paso, z + paso))
                for w in partes(q):
                    m = Malla(self.lado).poligono(w, y, 0xffffff)
                    if not m.p:
                        continue
                    p = np.concatenate(m.p)
                    self.tri(p, col(p[..., 0].ravel(), p[..., 2].ravel()).reshape(-1, 3, 3) if callable(col) else col)
        return self

    def torno(self, perfil, lados, en=(0, 0, 0), col=0xffffff, fase=0.0):
        """Revolución de [(radio, y)] de abajo arriba, con caras planas."""
        a = np.arange(lados + 1) * math.tau / lados + fase
        P = lambda r, y: [(en[0] + r * math.cos(t), en[1] + y, en[2] - r * math.sin(t)) for t in a]
        for (r0, y0), (r1, y1) in zip(perfil, perfil[1:]):
            A, B = P(r0, y0), P(r1, y1)
            for i in range(lados):
                self.cara([A[i], A[i + 1], B[i + 1], B[i]], col)
        return self

    def tubo(self, pts, r0, r1, lados, col):
        """Tubo que se afina por una línea quebrada, con normales suaves."""
        q = np.asarray(pts, float)
        d = np.gradient(q, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]
        anillos, N = [], []
        for i, (c, t) in enumerate(zip(q, d)):
            e = np.array([1.0, 0, 0]) if abs(t[0]) < .8 else np.array([0, 0, 1.0])
            u = np.cross(t, e); u /= np.linalg.norm(u); w = np.cross(t, u)
            r = r0 + (r1 - r0) * i / (len(q) - 1)
            nn = np.array([u * math.cos(a) + w * math.sin(a) for a in np.arange(lados + 1) * math.tau / lados])
            anillos.append(c + nn * r); N.append(nn)
        for i in range(len(q) - 1):
            for k in range(lados):
                for t in (((i, k), (i, k + 1), (i + 1, k + 1)), ((i, k), (i + 1, k + 1), (i + 1, k))):
                    self.tri([[anillos[a][b] for a, b in t]], col, n=[[N[a][b] for a, b in t]])
        return self

    def mete(self, otra, en=(0, 0, 0), ry=0.0, esc=1.0, tono=1.0):
        """Copia otra malla girada ry (rad, alrededor de y), escalada y movida a `en`."""
        R = giro(ry)
        e = np.broadcast_to(np.asarray(esc, float), (3,))
        for p, n, uv, c in zip(otra.p, otra.n, otra.uv, otra.c):
            self.p.append((p * e) @ R.T + np.asarray(en, float)); self.n.append(n @ R.T); self.uv.append(uv); self.c.append(c * tono)
        return self

    @property
    def tris(self):
        return sum(len(p) for p in self.p)


def partes(g):
    """Polígonos con área de lo que devuelva shapely."""
    if g.is_empty:
        return []
    return [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == 'Polygon' and q.area > 1e-5]


def malla(tipo):
    """Malla nueva con el tamaño de textura de ese material."""
    return Malla(METROS.get(tipo, 1.0))


def nodo(nombre, m, tipo, extras=None):
    """Crea el objeto. tipo: uno de TIPOS, o 'liso' (color de vértice), 'metal' o 'luz' (brilla solo, sin luces).

    Prefijos del motor: vis_ (con sombra), nocast_ (sin sombra), nocast_lod1_ (no sale en Baja), nocast_ceil_ (techo: se
    oculta en la vista aérea), wall_NN (pared alta: usar pared()). Cada nodo es una llamada de dibujo: juntar mucho."""
    if not m.p:
        return
    assert nombre not in NODOS, nombre
    p, n, uv, c = (np.concatenate(v).reshape(-1, k) for v, k in ((m.p, 3), (m.n, 3), (m.uv, 2), (m.c, 3)))
    # suelda vértices iguales
    _, i, inv = np.unique(np.round(np.c_[p * 1e4, n * 50, uv * 1e4, c * 255]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    p, n, uv2, c = p[i], n[i], uv[i], c[i]
    t = inv.reshape(-1).astype(np.int32)
    me = bpy.data.meshes.new(nombre)
    bl = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1).astype(np.float32)
    me.vertices.add(len(p)); me.vertices.foreach_set('co', bl(p).ravel())
    me.loops.add(len(t)); me.loops.foreach_set('vertex_index', t)
    me.polygons.add(len(t) // 3); me.polygons.foreach_set('loop_start', np.arange(0, len(t), 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv2[t].astype(np.float32).ravel())
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.c_[np.clip(c, 0, 1), np.ones(len(c))].astype(np.float32).ravel()); me.color_attributes.active_color = at
    me.polygons.foreach_set('use_smooth', np.ones(len(t) // 3, bool)); me.normals_split_custom_set_from_vertices(bl(n))
    me.materials.append(MATS[tipo])
    ob = bpy.data.objects.new(nombre, me)
    for k, v in (extras or {}).items():
        ob[k] = v
    kit.COLL.objects.link(ob); ob.parent = kit.ROOT_OB
    NODOS[nombre] = len(t) // 3


def pared(k, m, tipo, a, b, h):
    """Pared alta que se transparenta cuando queda entre la cámara y la bola. k: nº único; a, b: extremos (x, z); h: alto sobre el suelo."""
    # con vis_: sin él, el motor lee las banderas del nodo padre (vis_mansion_root) y no la trata como muro
    nodo(f'vis_wall_{k:02d}', m, tipo, dict(seg=[float(a[0]), float(a[1]), float(b[0]), float(b[1])], h=float(h)))


def fuego(x, y, z, esc=0.15, tono=0):
    """Llama animada del motor. tono: 0 fuego, 1 azul, 2 violeta. esc 0.12-0.2 = vela, 0.4-0.6 = brasero."""
    FUEGOS.append([round(float(v), 3) for v in (x, y, z, esc)] + ([tono] if tono else []))


def empieza(tmp):
    kit.reset('mansion', str(tmp))
    for t in TIPOS:
        im = bpy.data.images.load(str(Path(tmp) / 'tex' / f'{t}.png')); im.name = f'mansion_{t}'
        MATS[t] = kit.mat_pbr(f'mansion_{t}', rough=0.92, img=im)
    MATS['liso'] = kit.mat_pbr('mansion_liso', rough=0.85)
    MATS['metal'] = kit.mat_pbr('mansion_metal', rough=0.45, metal=0.35)
    MATS['luz'] = kit.mat_pbr('mansion_luz', rough=1.0)
