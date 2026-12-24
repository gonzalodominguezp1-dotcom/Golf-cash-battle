# Terreno de El Gran Cañón: trazado, planta de las mesas, mallas soldadas (césped, tierra, sillares y roca) y texturas.
# Coordenadas de Blender: x, y = -z del juego, z = altura. Lo usa build_canon.py.
import math
import os
import random
import sys

if os.environ.get('CANON_LIBS'):
    sys.path.insert(0, os.environ['CANON_LIBS'])  # carpeta con shapely (ver README)

import bpy  # antes que mathutils
import numpy as np
from mathutils import Vector, noise
from mathutils.geometry import delaunay_2d_cdt
from shapely import contains_xy, prepare
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points, unary_union

import kit
from kit import TAU, jit, lin, mix, shade, smooth

MURO = 0.145     # hasta aquí llega la obra bajo el muro del motor (WALL_HALF 0,15): no asoma. El césped acaba en el eje
CUP_R = 0.24
BRUMA = 0xb5683f  # bruma del fondo del cañón: la niebla del tema (fogColor) en sombra
FONDO = -15.0    # cota a la que la roca ya es bruma
TIERRA = (0xd4824f, 0xc77343, 0xdc9562)
ROCA_ALTA = (0xe08a5e, 0xd57b52, 0xe8986c, 0xcf7650)
ROCA_BAJA = (0xb86a4b, 0xa95e45, 0xc27554)
CESPED = (0x4d8c39, 0x56983f, 0x498536)  # con la textura encima quedan en los 45832f y 3e782a del tema
CLARO = (0x7cc04c, 0x70b644)


def ruido(x, y, k=1.0, s=0.0):
    return noise.noise(Vector((x * k + s, y * k - s, 3.7 + s)))


def partes(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1e-4]


def pol(*pts):
    """Polígono en coordenadas del juego → Blender."""
    return Polygon([(x, -z) for x, z in pts]).buffer(0)


# ---------- trazado ----------
class Trazado:
    def __init__(self, d):
        bl = lambda p: (p[0], -p[1])
        self.d = d
        self.contorno = Polygon([bl(p) for p in d['outline']])
        self.vacios = unary_union([Polygon([bl(q) for q in p['poly']]).buffer(0) for p in d['pits']])
        o = d['outline']
        segs = d.get('segments') or [[a, b] for a, b in zip(o, o[1:] + o[:1])] + d['walls']
        self.segs = [(bl(a), bl(b)) for a, b in segs]
        self.puentes = [{**k, 'a': bl(k['a']), 'b': bl(k['b'])} for k in (d.get('model') or d)['decks']]
        self.tee, self.copa = bl(d['tee']), bl(d['cup'])
        self.pista = self.contorno.difference(self.vacios).buffer(0)
        self.zona_puentes = unary_union([LineString([k['a'], k['b']]).buffer(k['w'] / 2 + 0.3, cap_style='flat') for k in self.puentes])
        self.firme = self.pista.difference(self.zona_puentes).buffer(0)
        self.dentro = self.firme.buffer(-0.1)
        self.dentro_p = self.pista.buffer(-0.1)
        for g in (self.pista, self.firme, self.dentro, self.dentro_p):
            prepare(g)

    @staticmethod
    def _sube(b, n):
        e = min(0.6, n / 4)
        parte = lambda t: e * (t ** 3 - t ** 4 / 2)
        if b <= 0:
            return 0.0
        if b <= e:
            return parte(b / e)
        if b <= n - e:
            return e / 2 + b - e
        return n - e if b >= n else n - e - parte((n - b) / e)

    def motor(self, x, y):
        """groundHeight de render/terrain.js para lo que tiene este hoyo: niveles y cuestas locales (con `base`)."""
        z = -y
        for s in self.d['slopes']:
            dx, dz = s['dir']
            largo = s['w'] if dx else s['d']
            if (abs(z - s['z']) > s['d'] / 2 + 0.16) if dx else (abs(x - s['x']) > s['w'] / 2 + 0.16):
                continue
            b = largo / 2 - ((x - s['x']) * dx + (z - s['z']) * dz)
            if -1e-6 <= b <= largo + 1e-6:
                return s['base'] + s['accel'] / 9.8 * self._sube(b, largo)
        for lv in self.d['levels']:
            p, dentro = lv['poly'], False
            for (ax, az), (bx, bz) in zip(p, p[-1:] + p[:-1]):
                if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
                    dentro = not dentro
            if dentro:
                return lv['h']
        return 0.0

    def suelo(self, x, y, puente=False):
        """La del motor; bajo el muro, la de la pista de al lado."""
        g = self.dentro_p if puente else self.dentro
        if not contains_xy(g, x, y):
            q = nearest_points(g, Point(x, y))[0]
            x, y = q.x, q.y
        return self.motor(x, y)


# ---------- mallas soldadas ----------
class Malla:
    """Caras con vértices compartidos; color, UV y bruma (0..1) por esquina."""

    def __init__(self):
        self.v, self.f, self.c, self.uv, self.m, self.t = [], [], [], [], [], []
        self.pie = set()  # vértices del borde de abajo: abiertos a propósito (bruma o dentro de otra pieza)

    def vert(self, p):
        self.v.append(Vector(p))
        return len(self.v) - 1

    def cara(self, ids, cols, uvs, mist=None, tapa=False):
        ids = list(ids)
        keep = [i for i, k in enumerate(ids) if k not in ids[:i]]
        if len(keep) < 3:
            return
        P = [self.v[ids[i]] for i in keep]
        n = Vector()
        for i in range(1, len(P) - 1):
            n += (P[i] - P[0]).cross(P[i + 1] - P[0])
        if n.length < 1e-7:
            return
        self.f.append(tuple(ids[i] for i in keep))
        self.c.append([cols[i] for i in keep])
        self.uv.append([uvs[i] for i in keep])
        self.m.append([mist[i] for i in keep] if mist else [0.0] * len(keep))
        self.t.append(tapa and not any(self.m[-1]))

    def sin_espaldas(self, r=45):
        """Quita las caras lejanas que nunca se ven: las que miran hacia fuera del cañón."""
        q = []
        for i, f in enumerate(self.f):
            a, b, c = (self.v[k] for k in f[:3])
            n = (b - a).cross(c - a).normalized()
            o = a.xy.length
            q.append(o < r or (n.x * a.x + n.y * a.y) / o < 0.35)
        self.pie.update(k for f, ok in zip(self.f, q) if not ok for k in f)
        for w in ('f', 'c', 'uv', 'm', 't'):
            setattr(self, w, [x for x, ok in zip(getattr(self, w), q) if ok])

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def saca_tapas(self, k):
        """Separa las tapas llanas (van con el material de la tierra: la veta de la roca, vista desde arriba, parece madera)."""
        T = Malla()
        T.v = self.v
        for w in ('f', 'c', 'uv', 'm', 't'):
            q = getattr(self, w)
            setattr(T, w, [x for x, t in zip(q, self.t) if t])
            if w != 't':
                setattr(self, w, [x for x, t in zip(q, self.t) if not t])
        self.t = [False] * len(self.f)
        T.uv = [[(u * k, v * k) for u, v in c] for c in T.uv]
        return T

    def trozos(self, clave):
        """Parte la malla por clave(centro) → {clave: Malla}."""
        out = {}
        for f, c, u, m in zip(self.f, self.c, self.uv, self.m):
            k = clave(sum((self.v[i] for i in f), Vector()) / len(f))
            t, mapa = out.setdefault(k, (Malla(), {}))
            ids = []
            for i in f:
                if i not in mapa:
                    mapa[i] = t.vert(self.v[i])
                ids.append(mapa[i])
            t.f.append(tuple(ids)), t.c.append(c), t.uv.append(u), t.m.append(m), t.t.append(False)
        return {k: t for k, (t, _) in out.items()}

    def construir(self, nombre, mat, angulo=32, bruma=False, normales=None):
        """normales: {(x, y, z) redondeado: normal}, para que los trozos de una malla partida no dejen costura de luz."""
        if not self.f:
            return None
        me = bpy.data.meshes.new(nombre)
        me.from_pydata([tuple(v) for v in self.v], [], self.f)
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        at.data.foreach_set('color', np.array([x for cs in self.c for c in cs for x in c], np.float32))
        me.color_attributes.active_color = at
        uv = me.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', np.array([x for us in self.uv for u in us for x in u], np.float32))
        if bruma:
            uv = me.uv_layers.new(name='Bruma')
            uv.data.foreach_set('uv', np.array([x for ms in self.m for m in ms for x in (0.5, 0.004 + 0.992 * m)], np.float32))
        me.materials.append(mat)
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(angulo))
        ob = bpy.data.objects.new(nombre, me)
        kit.COLL.objects.link(ob)
        ob.parent = kit.ROOT_OB
        return ob


def triangular(lineas, puntos, eps=1e-5):
    """CDT de líneas (listas de puntos) y puntos sueltos: (vértices 2D, triángulos antihorarios)."""
    idx, V, E = {}, [], []

    def pon(p):
        k = (round(p[0], 4), round(p[1], 4))
        if k not in idx:
            idx[k] = len(V)
            V.append(Vector(k))
        return idx[k]

    for ln in lineas:
        ids = [pon(p) for p in ln]
        E += [(a, b) for a, b in zip(ids, ids[1:]) if a != b]
    for p in puntos:
        pon(p)
    v, _, f, *_ = delaunay_2d_cdt(V, E, [], 0, eps)
    out = []
    for t in f:
        a, b, c = (v[i] for i in t)
        s = (b - a).cross(c - a)
        if abs(s) > 1e-9:
            out.append(tuple(t) if s > 0 else tuple(reversed(t)))
    return v, out


def cadenas(aristas):
    """Aristas dirigidas → cadenas de vértices [(ids, cerrada)]."""
    sig = {}
    for a, b in aristas:
        sig.setdefault(a, []).append(b)
    entra = {}
    for a, b in aristas:
        entra[b] = entra.get(b, 0) + 1
    out = []
    ini = [a for a in sig if entra.get(a, 0) < len(sig[a])]
    while sig:
        a = ini.pop() if ini else next(iter(sig))
        if a not in sig:
            continue
        cad = [a]
        while cad[-1] in sig:
            u = cad[-1]
            b = sig[u].pop(0)
            if not sig[u]:
                del sig[u]
            cad.append(b)
            if b == cad[0]:
                break
        out.append((cad[:-1], True) if cad[0] == cad[-1] else (cad, False))
    return out


# ---------- planta ----------
def bloque(rng, x, y, r):
    """Planta de una columna de arenisca: polígono convexo irregular de 6 a 8 lados."""
    n, a0 = rng.choice((6, 7, 7, 8)), rng.random() * TAU
    sx, sy, t = rng.uniform(0.9, 1.15), rng.uniform(0.85, 1.05), rng.random() * TAU
    pts = []
    for k in range(n):
        a = a0 + TAU * (k + rng.uniform(-0.24, 0.24)) / n
        px, py = math.cos(a) * sx * r, math.sin(a) * sy * r
        pts.append((x + px * math.cos(t) - py * math.sin(t), y + px * math.sin(t) + py * math.cos(t)))
    return Polygon(pts).convex_hull


def planta(rng, base, paso=(1.5, 2.9), fuera=0.4):
    """Borde de bloques alrededor de `base`: (planta, [(x, y, r)])."""
    cen, polis = [], [base.buffer(-0.35)]
    for p in partes(base):
        ring, s = p.exterior, 0.0
        while s < ring.length - paso[0] * 0.4:
            w = rng.uniform(*paso)
            a, b, c = (ring.interpolate((s + w * t) % ring.length) for t in (0.0, 0.5, 1.0))
            n = Vector((c.y - a.y, a.x - c.x)) if ring.is_ccw else Vector((a.y - c.y, c.x - a.x))
            n = n.normalized() if n.length > 1e-6 else Vector((0, 0))
            r = w * 0.62
            x, y = b.x - n.x * r * (0.72 - fuera * rng.random()), b.y - n.y * r * (0.72 - fuera * rng.random())
            polis.append(bloque(rng, x, y, r))
            cen.append((x, y, r))
            s += w
    return unary_union(polis), cen


def limpia(g, k=0.13, fino=0.05):
    """Cantos en chaflán y sin picos ni rendijas."""
    return g.buffer(-k, join_style='mitre').buffer(k, quad_segs=1).buffer(k * 0.4, join_style='mitre').buffer(-k * 0.4, quad_segs=1).simplify(fino)


def bruma_en(z):
    return smooth(-5.5, FONDO, z) if z < -5.5 else 0.0


# ---------- acantilado ----------
ESTRATOS = (1.05, 1.7, 1.5, 2.3, 3.2, 4.4)
_rs = random.Random(77)
TONO_ESTRATO = [(_rs.uniform(0.8, 1.12), _rs.choice(ROCA_ALTA)) for _ in range(40)]


def acantilado(M, anillo, cen, seed, zbot=-15.0, rep=4.0, esc=1.0, z0=None, nest=None, borde=None, neblina=0.0, vuelo=0.16, cerrado=True, tono=1.0):
    """
    Pared de roca que cuelga de `anillo` [(índice en M.v)], antihorario: chaflán arriba, bloques (uno por centro de `cen`)
    y estratos escalonados con surco. El primer aro es el propio anillo: queda soldado a lo que haya encima.
    """
    P = [M.v[i] for i in anillo]
    n = len(P)
    xy = [Vector((p.x, p.y)) for p in P]

    def vecino(i, s):
        j = i
        for _ in range(n):
            j = (j + s) % n
            if (xy[j] - xy[i]).length > 1e-4:
                return j
        return i

    nor, muesca, canto = [], [], []
    for i in range(n):
        a, b, c = xy[vecino(i, -1)], xy[i], xy[vecino(i, 1)]
        u, w = (b - a).normalized(), (c - b).normalized()
        k = Vector((u.y + w.y, -u.x - w.x))
        k = k.normalized() if k.length > 1e-3 else Vector((u.y, -u.x))
        nor.append(k)
        muesca.append(max(0.0, min(1.0, -u.cross(w) * 1.6)))
        canto.append(max(0.0, min(1.0, u.cross(w) * 1.5)))
    # la grieta oscurece también a sus vecinos
    sombra = [max([muesca[i]] + [muesca[(i + d) % n] * max(0, 1 - (xy[(i + d) % n] - xy[i]).length / 0.75) for d in (-2, -1, 1, 2)]) for i in range(n)]
    if cen:
        C = np.array([(x, y) for x, y, _ in cen])
        R = np.array([r for _, _, r in cen])
        quien = [int(np.argmin(np.hypot(C[:, 0] - p.x, C[:, 1] - p.y) - R)) for p in xy]
    else:
        quien = [0] * n
    z0 = max(p.z for p in P) if z0 is None else z0
    grosor = [e * esc for e in ESTRATOS][:nest or 99]
    nivel, z = [], z0
    for g in grosor:
        z -= g
        if z < zbot + 0.8 * esc:
            break
        nivel.append(z)
    dat = {}
    for q in set(quien):
        r = random.Random(f'{seed}:{q}')
        dat[q] = ([zz + r.uniform(-0.3, 0.3) * esc for zz in nivel], [(r.uniform(-0.1, vuelo) + (0.2 if r.random() < 0.25 else 0) + 0.05 * j) * esc for j in range(len(nivel) + 1)],
                  r.uniform(0.9, 1.1), lin(r.choice(ROCA_ALTA)), lin(r.choice(ROCA_BAJA)))
    rnd = random.Random(f'v{seed}')
    s = [0.0]
    for i in range(n):
        s.append(s[-1] + (P[(i + 1) % n].xy - P[i].xy).length)
    vueltas = max(1, round(s[-1] / rep)) / s[-1] if s[-1] else 1 / rep
    filas = []  # por aro: (ids, colores, v, bruma)

    def aro(fn):
        ids, cols, vs, ms = [], [], [], []
        for i in range(n):
            o, z, k = fn(i)
            ant = filas[-1] if filas else None
            if filas:
                z = min(z, M.v[ant[0][i]].z - 0.012)
                g = 1 - 0.8 * muesca[i]
                oo = o * g if o > 0 else o
                q = Vector((P[i].x + nor[i].x * oo, P[i].y + nor[i].y * oo, z))
                q.x += rnd.uniform(-0.035, 0.035) * esc
                q.y += rnd.uniform(-0.035, 0.035) * esc
                ids.append(M.vert(q))
                vs.append(ant[2][i] - (q - M.v[ant[0][i]]).length / rep)
            else:
                q = P[i]
                ids.append(anillo[i])
                vs.append(q.z / rep)
            d = dat[quien[i]]
            hondo = z0 - q.z
            tz = TONO_ESTRATO[int((z0 - q.z) / 0.62 / esc) % 40]
            c = mix(d[3], lin(tz[1]), 0.45)
            c = mix(c, d[4], smooth(0.8, 7.0, hondo / max(esc, 0.6)))
            c = shade(c, tz[0] * d[2] * k * tono * (1 - 0.62 * sombra[i] * smooth(0, 0.5, hondo)) * (1 + 0.13 * canto[i]) * (1 - 0.22 * smooth(3, 11, hondo)))
            m = max(bruma_en(q.z), neblina)
            c = mix(c, (0, 0, 0, 1), m)
            cols.append(c)
            ms.append(m)
        filas.append((ids, cols, vs, ms))

    e = esc
    aro(lambda i: (0, P[i].z, 1.16))
    if not neblina:
        aro(lambda i: (0.075 * e, P[i].z - 0.055 * e, 1.2))
    aro(lambda i: (0.15 * e + dat[quien[i]][1][0] * 0.5, P[i].z - 0.2 * e, 1.08))
    for j in range(len(nivel)):
        L = lambda i, j=j: dat[quien[i]][0][j]
        O = lambda i, j=j: dat[quien[i]][1][j]
        if j > 2:  # lo más hondo, un solo quiebro
            aro(lambda i: (0.15 * e + O(i), L(i), 0.92))
            continue
        if j > 1 or neblina:  # abajo, ya en la bruma, basta un escalón sin surco
            aro(lambda i: (0.15 * e + O(i), L(i) + 0.05 * e, 0.8))
            aro(lambda i: (0.15 * e + dat[quien[i]][1][j + 1], L(i) - 0.12 * e, 1.0))
            continue
        aro(lambda i: (0.15 * e + O(i), L(i) + 0.13 * e, 0.98))
        aro(lambda i: (0.09 * e + min(O(i), dat[quien[i]][1][j + 1]), L(i), 0.5))
        aro(lambda i: (0.15 * e + dat[quien[i]][1][j + 1], L(i) - 0.12 * e, 1.1))
    aro(lambda i: (0.2 * e + dat[quien[i]][1][len(nivel)], zbot, 0.8))
    for A, B in zip(filas, filas[1:]):
        for i in range(n if cerrado else n - 1):
            j = (i + 1) % n
            u0, u1 = s[i] * vueltas, s[i + 1] * vueltas
            M.cara((B[0][i], B[0][j], A[0][j], A[0][i]), (B[1][i], B[1][j], A[1][j], A[1][i]), ((u0, B[2][i]), (u1, B[2][j]), (u1, A[2][j]), (u0, A[2][i])), (B[3][i], B[3][j], A[3][j], A[3][i]))
    M.pie.update(filas[-1][0])
    return filas[-1][0]


def anillo_de(p, paso):
    q = p.exterior.segmentize(paso)
    pts = list(q.coords)[:-1]
    return pts if q.is_ccw else pts[::-1]


def peña(M, rng, x, y, r, ztop, zbot=-15.0, esc=1.0, neblina=0.0, rep=4.0, tierra=0.35, tono=1.0, nest=None):
    """Columna suelta de arenisca con la cabeza redondeada (aros concéntricos, como en las referencias)."""
    c = limpia(bloque(rng, x, y, r), 0.12 * min(1, r))
    c = partes(c)[0]
    pts = anillo_de(c, max(0.7, r * 0.8))
    ctr = c.centroid
    z = lambda q: ztop + 0.05 * esc * ruido(q[0], q[1], 0.9)
    aros = []
    for k, dz in ((1.0, 0.0), (0.72, 0.1), (0.66, 0.075), (0.3, 0.12)):
        ids = []
        for q in pts:
            px, py = ctr.x + (q[0] - ctr.x) * k, ctr.y + (q[1] - ctr.y) * k
            ids.append(M.vert((px + rng.uniform(-0.03, 0.03) * r * (k < 1), py + rng.uniform(-0.03, 0.03) * r * (k < 1), z(q) + dz * min(1.3, r) * esc)))
        aros.append(ids)
    cen = M.vert((ctr.x, ctr.y, ztop + 0.13 * min(1.3, r) * esc))
    alta, terr = lin(rng.choice(ROCA_ALTA)), lin(rng.choice(TIERRA))
    m = max(bruma_en(ztop), neblina)
    tinte = lambda k: mix(shade(mix(alta, terr, tierra), k * tono), (0, 0, 0, 1), m)
    cc = [tinte(k) for k in (1.12, 1.14, 0.96, 1.08)]
    uv = lambda i: (M.v[i].x / rep, M.v[i].y / rep)
    n = len(pts)
    for a, (A, B) in enumerate(zip(aros, aros[1:])):
        for i in range(n):
            j = (i + 1) % n
            q = (A[i], A[j], B[j], B[i])
            M.cara(q, (cc[a], cc[a], cc[a + 1], cc[a + 1]), [uv(k) for k in q], [m] * 4, a > 0)
    for i in range(n):
        q = (aros[-1][i], aros[-1][(i + 1) % n], cen)
        M.cara(q, [cc[3]] * 3, [uv(k) for k in q], [m] * 3, True)
    acantilado(M, aros[0], [(x, y, r)], f'p{x:.2f}{y:.2f}', zbot, rep, esc, neblina=neblina, tono=tono, nest=nest)
    return c


def meseta(M, rng, base, ztop, zbot, esc=1.0, neblina=0.0, rep=4.0, paso=(1.8, 3.2), seg=0.8, tono=1.0, nest=None, onda=0.12):
    """Mesa lejana o vecina: planta de bloques, tapa de tierra ondulada y acantilado. Devuelve (planta, altura(x, y))."""
    g, cen = planta(rng, base, paso)
    g = max(partes(limpia(g, 0.13 * esc, 0.09 * esc if neblina else 0.1)), key=lambda p: p.area)
    pts = anillo_de(g, seg)
    g = Polygon(pts)
    h = lambda x, y: ztop + onda * esc * (ruido(x, y, 0.35 / esc) + 0.6 * ruido(x, y, 1.1 / esc, 5))
    x0, y0, x1, y1 = g.bounds
    paso_g = seg * (3.2 if neblina else 1.9)
    dentro = g.buffer(-seg * 0.6)
    gr = [(x0 + (i + rng.uniform(0.2, 0.8)) * paso_g, y0 + (j + rng.uniform(0.2, 0.8)) * paso_g) for i in range(int((x1 - x0) / paso_g) + 1) for j in range(int((y1 - y0) / paso_g) + 1)]
    V, T = triangular([pts + pts[:1]], [q for q in gr if dentro.contains(Point(q))])
    ids = [M.vert((v.x, v.y, h(v.x, v.y))) for v in V]
    m = max(neblina, bruma_en(ztop))
    col = [mix(shade(mix(lin(TIERRA[0]), lin(TIERRA[1]), 0.5 + 0.8 * ruido(v.x, v.y, 0.8 / esc)), tono * (0.94 + 0.12 * ruido(v.x, v.y, 2.3 / esc))), (0, 0, 0, 1), m) for v in V]
    ar = {}
    for t in T:
        c = sum((Vector(V[i]) for i in t), Vector((0, 0))) / 3
        if not contains_xy(g, c.x, c.y):
            continue
        M.cara([ids[i] for i in t], [col[i] for i in t], [(V[i].x / rep, V[i].y / rep) for i in t], [m] * 3, True)
        for a, b in zip(t, t[1:] + t[:1]):
            ar[a, b] = 1
    for cad, _ in cadenas([(a, b) for a, b in ar if (b, a) not in ar]):
        acantilado(M, [ids[i] for i in cad], cen, f'm{ztop}{x0:.1f}', zbot, rep, esc, neblina=neblina, tono=tono, nest=nest)
    return g, h


# ---------- texturas ----------
def _linea(n, freq, seed, pos):
    """Ruido 1D que se repite, muestreado en pos (0..1)."""
    r = np.random.default_rng(seed).random(freq)
    t = (pos % 1.0) * freq
    i = np.floor(t).astype(int) % freq
    u = t - np.floor(t)
    u = u * u * (3 - 2 * u)
    return r[i] * (1 - u) + r[(i + 1) % freq] * u


def tex_roca(n=1024):
    """Arenisca: capas horizontales onduladas, lajas, grietas y grano. 4 m por repetición."""
    y, _ = np.mgrid[0:n, 0:n] / n
    onda = (kit.fbm(n, 2, 4, 201) - 0.5) * 0.09
    v = y + onda
    capas = 0.5 * _linea(n, 9, 203, v) + 0.32 * _linea(n, 26, 205, v + onda * 0.6) + 0.18 * _linea(n, 80, 207, v)
    e, cel = kit.cells(n, 16, 209, 0.45, 1.25)
    e2, cel2 = kit.cells(n, 90, 211, 0.35, 1.6)
    grieta = 1 - (1 - (e / 0.008).clip(0, 1)) * 0.4 * ((kit.fbm(n, 5, 3, 213) - 0.47) / 0.08).clip(0, 1)
    fina = 1 - (1 - (e2 / 0.007).clip(0, 1)) * 0.22 * ((kit.fbm(n, 5, 3, 215) - 0.52) / 0.06).clip(0, 1)
    grano = kit.fbm(n, 16, 5, 217, 0.6)
    h = (0.58 * capas + 0.13 * cel + 0.06 * cel2 + 0.23 * grano) * grieta * fina
    h = (h - h.min()) / (h.max() - h.min())
    surco = np.exp(-((_linea(n, 9, 203, v) - 0.12) / 0.1).clip(0, 9) ** 2)
    h = h * (1 - 0.35 * surco)
    col = (0.12 + 1.15 * h).clip(0, 1)
    rgb = kit.tint(col, 0x94685a, 0xffffff)
    # manchas más rosadas y más ocres, muy suaves
    k = ((kit.fbm(n, 3, 4, 219) - 0.5) * 0.3)[..., None]
    rgb = rgb * (1 + k * np.array([0.1, -0.15, -0.35]))
    return kit.image('canon_roca', rgb.clip(0, 1)), kit.image('canon_roca_n', kit.normal_from(h, 13))


def tex_tierra(n=512):
    """Tierra apisonada con chinas y ronchas. 3 m por repetición."""
    h = 0.55 * kit.fbm(n, 5, 6, 231) + 0.25 * kit.fbm(n, 40, 3, 233)
    e, v = kit.cells(n, 260, 235)
    china = (v > 0.8) * (e / 0.02).clip(0, 1)
    h = h + 0.2 * china
    rgb = kit.tint((0.05 + 1.15 * h).clip(0, 1), 0xb08c78, 0xffffff)
    rgb = rgb * (1 - 0.14 * (china * (v > 0.9)))[..., None]
    return kit.image('canon_tierra', rgb), kit.image('canon_tierra_n', kit.normal_from(h, 4))


def tex_sillar(n=512, hiladas=8):
    """Sillares a matajunta con cantos gastados. 2 m por repetición: hiladas de 25 cm. Los tonos son los de los muros del motor."""
    piedra = [np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255]) / 255 for c in (0x9c8064, 0xa68a6c, 0x8e7258, 0xae9274, 0x96785c)]
    junta = np.array([0x5e, 0x48, 0x36]) / 255
    rng = np.random.default_rng(241)
    y, x = np.mgrid[0:n, 0:n] / n
    x = x + (kit.fbm(n, 12, 3, 243) - 0.5) * 0.02
    y = y + (kit.fbm(n, 12, 3, 245) - 0.5) * 0.016
    fila = np.floor(y * hiladas).astype(int) % hiladas
    ly = (y * hiladas) % 1.0
    rgb, d = np.zeros((n, n, 3)), np.zeros((n, n))
    for r in range(hiladas):
        k = 5
        w = rng.uniform(0.75, 1.3, k)
        j = np.concatenate([[0], np.cumsum(w / w.sum())])
        px = (x + (r % 2) * 0.1 + rng.random() * 0.04) % 1.0
        b = np.clip(np.searchsorted(j, px, 'right') - 1, 0, k - 1)
        dx = np.minimum(px - j[b], j[b + 1] - px) * hiladas
        dd = np.minimum(dx, np.minimum(ly, 1 - ly))
        tonos = np.array([piedra[rng.integers(5)] * rng.uniform(0.88, 1.1) for _ in range(k)])
        q = fila == r
        rgb[q] = tonos[b[q]]
        d[q] = dd[q]
    grano = kit.fbm(n, 12, 5, 247)
    canto = ((d - 0.035) / 0.13).clip(0, 1)
    canto = canto * canto * (3 - 2 * canto)
    h = 0.75 * canto + 0.25 * grano * canto
    m = (d < 0.04)[..., None]
    rgb = np.where(m, junta, rgb * (0.82 + 0.36 * grano)[..., None] * (0.8 + 0.2 * canto)[..., None])
    return kit.image('canon_sillar', rgb), kit.image('canon_sillar_n', kit.normal_from(h, 6))


def tex_cesped(n=512):
    h = 0.55 * kit.fbm(n, 64, 3, 51, 0.8) + 0.45 * kit.fbm(n, 6, 4, 57)
    return kit.image('canon_cesped', kit.tint((-0.3 + 1.6 * h).clip(0, 1), 0x9ab07c, 0xffffff)), kit.image('canon_cesped_n', kit.normal_from(kit.fbm(n, 64, 3, 51, 0.8), 3))


def con_bruma(m):
    """Suma al material la bruma del cañón: un degradado que brilla con el color de la niebla según la UV «Bruma»."""
    img = bpy.data.images.get('canon_bruma')
    if not img:
        t = np.linspace(0, 1, 64)[:, None].repeat(4, 1)
        c = np.array([(BRUMA >> 16) & 255, (BRUMA >> 8) & 255, BRUMA & 255]) / 255
        # t es luz lineal: a sRGB
        s = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)
        L = np.array([lin(BRUMA)[i] for i in range(3)])
        img = kit.image('canon_bruma', s(t[..., None] * L))
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'Bruma'
    tx = nt.nodes.new('ShaderNodeTexImage')
    tx.image = img
    nt.links.new(uv.outputs['UV'], tx.inputs['Vector'])
    nt.links.new(tx.outputs['Color'], b.inputs['Emission Color'])
    tx.extension = 'EXTEND'
    b.inputs['Emission Strength'].default_value = 1.0
    # la textura de color y la de relieve van con la primera UV
    u0 = nt.nodes.new('ShaderNodeUVMap')
    u0.uv_map = 'UVMap'
    for t in nt.nodes:  # el relieve, con la tangente de su UV y no la de la bruma
        if t.type == 'NORMAL_MAP':
            t.uv_map = 'UVMap'
    for t in [t for t in nt.nodes if t.type == 'TEX_IMAGE' and t is not tx]:
        nt.links.new(u0.outputs['UV'], t.inputs['Vector'])
    return m
