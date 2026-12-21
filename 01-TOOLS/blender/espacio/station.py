# La estación orbital del hoyo 22 (tema space): kit de geometría y todas las piezas de la plataforma.
#
# Lo usa build_espacio.py (que ensambla, exporta y renderiza). Aquí solo hay geometría y materiales de la estación:
# - la cubierta (nocast_floor_*): paneles de metal con juntas (atlas), franjas de aviso, marcas pintadas y luces
#   empotradas, con huecos exactos en la copa y en los pits (el vacío);
# - el canto de la plataforma con ojos de buey, la panza y la estructura de debajo (vigas, celosías, tanques,
#   tuberías, núcleo del reactor, antenas, propulsores de posición y motores principales);
# - barandillas bajas y balizas en el borde (<= 0,55 m), cajas y equipos bajos en el delantal;
# - lo alto y lejos (a más de 4,5 m del contorno): el hangar de la salida (techo nocast_ceil_*), la torre de control,
#   la bahía con nave aparcada, los módulos habitables, las parabólicas, el radar, la grúa, los paneles solares, los
#   brazos de atraque y el anillo habitable que gira a lo lejos.
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender. La cara de arriba de la
# cubierta está en Z = 0 (la altura del suelo del motor). Cada cara mira hacia donde se ve (el motor descarta las de
# espaldas): las piezas cerradas se hacen con primitivas bien orientadas y las caras sueltas con oface.
import math
import os
import random

import bpy  # antes que bmesh/mathutils
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

STATS = {}
CTX = {'coll': None, 'root': None, 'tmp': '/tmp'}

# ---------- medidas ----------
APRON = 3.6       # delantal de cubierta alrededor del contorno (m): ahí solo cosas bajas
CLEAR = 4.5       # lo alto, a más de esto del contorno (cámara del juego)
PANEL = 2.0       # lado de un panel de la cubierta (una tesela del atlas)
SLAB = 2.4        # grosor del canto (la panza está a -SLAB)
CUP_R = 0.26      # hueco de la copa (el motor pone su cilindro de r 0,24 y su aro)
LOW = 0.55        # alto máximo de lo que va cerca de la pista

# ---------- paleta (sRGB) ----------
DECK_PLAY = 0x4a5566     # calle de juego: metal pizarra azulado (la bola blanca resalta)
DECK_PLAY_ALT = 0x55627a
DECK_APRON = 0x9aa1aa    # delantal: gris claro
DECK_APRON_ALT = 0x868e98
HULL = [0xc9ced6, 0xb8bec8, 0xd8dce2]   # casco claro (space-opera limpio)
HULL_DARK = [0x3a3f48, 0x2f343c, 0x454b55]
GUNMETAL = 0x5a616c
TRIM_ORANGE = 0xe0661a
TRIM_RED = 0xb0262a
TRIM_BLUE = 0x2a5fb8
YELLOW = 0xf2c014
WHITE = 0xf4f6f8
WARM = 0xffc88a
CYAN = 0x6fe8ff
RED = 0xff3030
THRUST = 0x58a8ff


def lin1(v):
    v /= 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def lin(c):
    if isinstance(c, tuple):
        return c
    return (lin1((c >> 16) & 255), lin1((c >> 8) & 255), lin1(c & 255), 1.0)


def srgb_rgb(c):
    return (((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255)


def shade(c, k):
    c = lin(c)
    return (min(1.0, c[0] * k), min(1.0, c[1] * k), min(1.0, c[2] * k), 1.0)


def mix(a, b, t):
    a, b = lin(a), lin(b)
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3)) + (1.0,)


def jit(rng, c, a=0.06):
    return shade(c, 1 + (rng.random() - 0.5) * 2 * a)


def pick(rng, hexes):
    return lin(hexes[rng.randrange(len(hexes))])


def hsh(*a):
    """Ruido fijo (0..1) a partir de números: la misma entrada da siempre lo mismo."""
    v = math.sin(sum(x * k for x, k in zip(a, (12.9898, 78.233, 37.719, 4.581)))) * 43758.5453
    return v - math.floor(v)


# =====================================================================================================================
# Geometría 2D
# =====================================================================================================================
def area2(poly):
    return sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly))) / 2


def ccw(poly):
    return list(poly) if area2(poly) > 0 else list(poly)[::-1]


def point_in_poly(x, y, poly):
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def seg_dist(px, py, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    t = 0.0 if L2 < 1e-12 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def poly_dist(poly, x, y):
    """Distancia al contorno del polígono (0 dentro)."""
    if point_in_poly(x, y, poly):
        return 0.0
    return min(seg_dist(x, y, poly[i], poly[(i + 1) % len(poly)]) for i in range(len(poly)))


def convex_hull(pts):
    pts = sorted(set((round(p[0], 5), round(p[1], 5)) for p in pts))
    if len(pts) < 3:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 1e-9:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 1e-9:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def offset_poly(poly, d, limit=3.0):
    """Desplaza un polígono CCW d metros hacia fuera (d < 0: hacia dentro), con inglete (recortado a limit*d)."""
    n = len(poly)
    out = []
    for i in range(n):
        p0, p1, p2 = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        e0 = (p1 - p0).normalized()
        e1 = (p2 - p1).normalized()
        n0 = Vector((e0.y, -e0.x))
        n1 = Vector((e1.y, -e1.x))
        m = n0 + n1
        if m.length < 1e-6:
            m = n0
        m.normalize()
        k = d / max(0.2, m.dot(n0))
        k = max(-abs(d) * limit, min(abs(d) * limit, k))
        q = p1 + m * k
        out.append((q.x, q.y))
    return out


def chamfer(poly, c):
    """Achaflana cada vértice de un polígono convexo (corta c metros por cada lado, como mucho el 40 % del lado)."""
    n = len(poly)
    out = []
    for i in range(n):
        p0, p1, p2 = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        a = min(c, (p1 - p0).length * 0.4)
        b = min(c, (p2 - p1).length * 0.4)
        q0 = p1 + (p0 - p1).normalized() * a
        q1 = p1 + (p2 - p1).normalized() * b
        out += [(q0.x, q0.y), (q1.x, q1.y)]
    # quita puntos repetidos
    clean = []
    for p in out:
        if not clean or math.hypot(p[0] - clean[-1][0], p[1] - clean[-1][1]) > 1e-3:
            clean.append(p)
    if math.hypot(clean[0][0] - clean[-1][0], clean[0][1] - clean[-1][1]) < 1e-3:
        clean.pop()
    return clean


def _clip(pts, inside, inter):
    out = []
    n = len(pts)
    for i in range(n):
        cur, prev = pts[i], pts[i - 1]
        ci, pi = inside(cur), inside(prev)
        if ci:
            if not pi:
                out.append(inter(prev, cur))
            out.append(cur)
        elif pi:
            out.append(inter(prev, cur))
    return out


def clip_rect(poly, x0, x1, y0, y1):
    """Sutherland-Hodgman: el polígono recortado por un rectángulo."""
    def ix(X):
        return lambda a, b: (X, a[1] + (X - a[0]) / (b[0] - a[0]) * (b[1] - a[1]))

    def iy(Y):
        return lambda a, b: (a[0] + (Y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]), Y)
    p = list(poly)
    for ins, it in ((lambda q: q[0] >= x0, ix(x0)), (lambda q: q[0] <= x1, ix(x1)),
                    (lambda q: q[1] >= y0, iy(y0)), (lambda q: q[1] <= y1, iy(y1))):
        if not p:
            return []
        p = _clip(p, ins, it)
    return p


def clip_convex(poly, win):
    """El polígono recortado por un polígono CONVEXO CCW."""
    p = list(poly)
    n = len(win)
    for i in range(n):
        a, b = win[i], win[(i + 1) % n]
        ex, ey = b[0] - a[0], b[1] - a[1]

        def ins(q, a=a, ex=ex, ey=ey):
            return ex * (q[1] - a[1]) - ey * (q[0] - a[0]) >= -1e-9

        def it(p0, p1, a=a, ex=ex, ey=ey):
            d0 = ex * (p0[1] - a[1]) - ey * (p0[0] - a[0])
            d1 = ex * (p1[1] - a[1]) - ey * (p1[0] - a[0])
            t = d0 / (d0 - d1)
            return (p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1]))
        if not p:
            return []
        p = _clip(p, ins, it)
    return p


def tess(loops):
    """Triángulos de un polígono con agujeros (el primer lazo es el de fuera): [(a, b, c), ...] en 2D."""
    vl = [[Vector((x, y, 0.0)) for x, y in lp] for lp in loops]
    flat = [p for lp in vl for p in lp]
    tris = tessellate_polygon(vl)
    return [tuple((flat[i].x, flat[i].y) for i in t) for t in tris]


def circle(cx, cy, r, n=32, a0=0.0):
    return [(cx + r * math.cos(a0 + 2 * math.pi * k / n), cy + r * math.sin(a0 + 2 * math.pi * k / n)) for k in range(n)]


def line_convex(poly, p, d):
    """Tramo de la recta p + t d dentro del polígono convexo: (t0, t1) o None."""
    t0, t1 = -1e9, 1e9
    n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        ex, ey = b[0] - a[0], b[1] - a[1]
        # dentro: ex*(y-ay) - ey*(x-ax) >= 0
        num = ex * (p[1] - a[1]) - ey * (p[0] - a[0])
        den = ex * d[1] - ey * d[0]
        if abs(den) < 1e-12:
            if num < 0:
                return None
            continue
        t = -num / den
        if den > 0:
            t0 = max(t0, t)
        else:
            t1 = min(t1, t)
    return (t0, t1) if t1 > t0 else None


# =====================================================================================================================
# Mallas
# =====================================================================================================================
class Acc:
    """Acumula caras con color por esquina y uv opcional. add() comparte vértices (para suavizar por ángulo)."""

    def __init__(self):
        self.v, self.f, self.c, self.uv = [], [], [], []

    def face(self, pts, col, uvs=None):
        base = len(self.v)
        self.v.extend(Vector(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.c.append(col if isinstance(col, list) else [lin(col)] * len(pts))
        self.uv.append(uvs)

    def add(self, geo, col, M=None, uvs=None):
        """geo = (verts, faces). col: color, o función (i, centro, normal) -> color. uvs: función (i, pts) -> uvs."""
        verts, faces = geo
        M = M or Matrix.Identity(4)
        base = len(self.v)
        V = [M @ Vector(v) for v in verts]
        self.v.extend(V)
        for i, f in enumerate(faces):
            self.f.append(tuple(base + k for k in f))
            if callable(col):
                pts = [V[k] for k in f]
                ctr = sum(pts, Vector()) / len(pts)
                nrm = (pts[1] - pts[0]).cross(pts[-1] - pts[0])
                nrm = nrm.normalized() if nrm.length > 1e-12 else Vector((0, 0, 1))
                cc = lin(col(i, ctr, nrm))
            else:
                cc = lin(col)
            self.c.append([cc] * len(f))
            self.uv.append(uvs(i, [V[k] for k in f]) if uvs else None)

    def __len__(self):
        return len(self.f)

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def build(self, name, mat, origin=(0.0, 0.0, 0.0), smooth=35, parent=None):
        if not self.f:
            return None
        o = Vector(origin)
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v - o) for v in self.v], [], [list(f) for f in self.f])
        attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        flat = []
        for cols in self.c:
            for col in cols:
                flat.extend(col)
        attr.data.foreach_set('color', flat)
        if any(u is not None for u in self.uv):
            uv = me.uv_layers.new(name='UVMap')
            uvf = []
            for f, uvs in zip(self.f, self.uv):
                for j in range(len(f)):
                    uvf.extend(uvs[j] if uvs else (0.97, 0.97))
            uv.data.foreach_set('uv', uvf)
        me.color_attributes.active_color = attr
        if smooth:
            for p in me.polygons:
                p.use_smooth = True
            try:
                me.set_sharp_from_angle(angle=math.radians(smooth))
            except Exception:
                pass
        me.materials.append(mat)
        me.validate()
        ob = bpy.data.objects.new(name, me)
        CTX['coll'].objects.link(ob)
        ob.parent = parent or CTX['root']
        ob.location = o
        STATS[name] = STATS.get(name, 0) + sum(len(f) - 2 for f in self.f)
        return ob


def oface(acc, pts, col, want, uvs=None):
    """Cara suelta orientada: si su normal no mira hacia want, se invierte el orden (y las uv)."""
    pts = [Vector(p) for p in pts]
    nrm = Vector((0, 0, 0))
    for i in range(len(pts)):  # normal de Newell (vale para polígonos no convexos)
        a, b = pts[i], pts[(i + 1) % len(pts)]
        nrm += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
    if nrm.dot(Vector(want)) < 0:
        pts = pts[::-1]
        uvs = uvs[::-1] if uvs else None
    acc.face(pts, col, uvs)


def box(x0, x1, y0, y1, z0, z1):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def cbox(sx, sy, sz, z0=0.0):
    """Caja centrada en x, y, apoyada en z0."""
    return box(-sx / 2, sx / 2, -sy / 2, sy / 2, z0, z0 + sz)


def lathe(prof, n=16, rot=0.0, cap0=True, cap1=True):
    """Sólido de revolución alrededor de Z. prof: [(r, z), ...] de abajo arriba (caras hacia fuera).
    Un radio 0 cierra en punta; si los extremos tienen radio, se tapan (cap0 abajo, cap1 arriba)."""
    v, f = [], []
    rings = []
    for r, z in prof:
        if r < 1e-6:
            rings.append([len(v)])
            v.append((0.0, 0.0, z))
        else:
            ring = []
            for k in range(n):
                a = rot + 2 * math.pi * k / n
                ring.append(len(v))
                v.append((r * math.cos(a), r * math.sin(a), z))
            rings.append(ring)
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(n):
            k1 = (k + 1) % n
            if len(A) == 1 and len(B) == 1:
                continue
            if len(A) == 1:
                f.append((A[0], B[k1], B[k]) if False else (A[0], B[k], B[k1])[::-1])
            elif len(B) == 1:
                f.append((A[k], A[k1], B[0]))
            else:
                f.append((A[k], A[k1], B[k1], B[k]))
    if cap0 and len(rings[0]) > 1:
        f.append(tuple(rings[0][::-1]))
    if cap1 and len(rings[-1]) > 1:
        f.append(tuple(rings[-1]))
    return v, f


def cyl(r, h, n=12, z0=0.0, r1=None, caps=True, rot=0.0):
    return lathe([(r, z0), (r if r1 is None else r1, z0 + h)], n, rot, caps, caps)


def sphere(r, n=12, m=6):
    prof = [(0.0, -r)] + [(r * math.sin(math.pi * k / m), -r * math.cos(math.pi * k / m)) for k in range(1, m)] + [(0.0, r)]
    return lathe(prof, n)


def capsule(r, L, n=12, m=3):
    """Cápsula a lo largo de Z, de 0 a L (tanques)."""
    prof = [(0.0, 0.0)]
    for k in range(1, m + 1):
        a = math.pi / 2 * k / m
        prof.append((r * math.sin(a), r - r * math.cos(a)))
    for k in range(m - 1, -1, -1):
        a = math.pi / 2 * k / m
        prof.append((r * math.sin(a), L - r + r * math.cos(a)))
    prof[-1] = (0.0, L)
    return lathe(prof, n)


def torus(R, r, n=48, m=8):
    v, f = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        for j in range(m):
            b = 2 * math.pi * j / m
            rr = R + r * math.cos(b)
            v.append((rr * math.cos(a), rr * math.sin(a), r * math.sin(b)))
    for i in range(n):
        for j in range(m):
            a0, a1 = i * m + j, ((i + 1) % n) * m + j
            b0, b1 = i * m + (j + 1) % m, ((i + 1) % n) * m + (j + 1) % m
            f.append((a0, a1, b1, b0))
    return v, f


def TRS(loc, rot_z=0.0, scale=1.0, rot_x=0.0, rot_y=0.0):
    s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    return (Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Rotation(rot_y, 4, 'Y')
            @ Matrix.Rotation(rot_x, 4, 'X') @ Matrix.Diagonal((*s, 1)))


def aim(p0, p1):
    """Matriz que lleva el eje Z de 0 a 1 por el tramo p0 -> p1 (Y local hacia arriba si se puede). Devuelve (M, L)."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    L = d.length
    if L < 1e-9:
        return Matrix.Translation(p0), 0.0
    up = 'Y' if abs(d.normalized().z) < 0.95 else 'X'
    q = d.normalized().to_track_quat('Z', up)
    return Matrix.Translation(p0) @ q.to_matrix().to_4x4(), L


def pbox(acc, x0, x1, y0, y1, z0, z1, col, M=None, size=2.5):
    """Caja con chapas: cada cara partida en paneles de ~size m con la tesela del panel del atlas (material deck).
    col: color o función (i, centro, normal) -> color, como en Acc.add."""
    M = M or Matrix.Identity(4)
    R = M.to_3x3()
    V = lambda x, y, z: M @ Vector((x, y, z))
    faces = [  # (origen, eje u, eje v, normal local)
        ((x0, y0, z1), (x1 - x0, 0, 0), (0, y1 - y0, 0), (0, 0, 1)),
        ((x0, y1, z0), (x1 - x0, 0, 0), (0, y0 - y1, 0), (0, 0, -1)),
        ((x0, y0, z0), (x1 - x0, 0, 0), (0, 0, z1 - z0), (0, -1, 0)),
        ((x1, y1, z0), (x0 - x1, 0, 0), (0, 0, z1 - z0), (0, 1, 0)),
        ((x1, y0, z0), (0, y1 - y0, 0), (0, 0, z1 - z0), (1, 0, 0)),
        ((x0, y1, z0), (0, y0 - y1, 0), (0, 0, z1 - z0), (-1, 0, 0)),
    ]
    for fi, (o, u, v, nl) in enumerate(faces):
        o, u, v = Vector(o), Vector(u), Vector(v)
        nu = max(1, round(u.length / size))
        nv = max(1, round(v.length / size))
        nw = (R @ Vector(nl)).normalized()
        for a in range(nu):
            for b in range(nv):
                p0 = o + u * (a / nu) + v * (b / nv)
                du, dv = u / nu, v / nv
                pts = [M @ p0, M @ (p0 + du), M @ (p0 + du + dv), M @ (p0 + dv)]
                ctr = sum(pts, Vector()) / 4
                cc = col(fi, ctr, nw) if callable(col) else col
                cc = shade(cc, 0.94 + 0.1 * hsh(a, b, fi, ctr.x))
                fu, fv = min(1.0, du.length / 2.0), min(1.0, dv.length / 2.0)
                oface(acc, pts, cc, nw, [atlas_uv('plate', 0, 0), atlas_uv('plate', fu, 0), atlas_uv('plate', fu, fv), atlas_uv('plate', 0, fv)])


def rod(acc, p0, p1, r, col, n=6, caps=False):
    M, L = aim(p0, p1)
    if L > 1e-6:
        acc.add(cyl(r, L, n, caps=caps), col, M)


def beam(acc, p0, p1, w, h, col, caps=True):
    M, L = aim(p0, p1)
    if L > 1e-6:
        v, f = box(-w / 2, w / 2, -h / 2, h / 2, 0, L)
        acc.add((v, f if caps else f[2:]), col, M)


def truss(acc, p0, p1, w, col, bay=1.6, r=0.05, n=4):
    """Celosía de sección cuadrada (4 largueros, travesaños y diagonales) de p0 a p1."""
    M, L = aim(p0, p1)
    if L < 1e-6:
        return
    h = w / 2
    corners = [(-h, -h), (h, -h), (h, h), (-h, h)]
    for cx, cy in corners:
        acc.add(cyl(r, L, n, caps=False), col, M @ Matrix.Translation((cx, cy, 0)))
    nb = max(1, round(L / bay))
    for b in range(nb + 1):
        z = L * b / nb
        for k in range(4):
            a, c = corners[k], corners[(k + 1) % 4]
            pa = M @ Vector((a[0], a[1], z))
            pc = M @ Vector((c[0], c[1], z))
            rod(acc, pa, pc, r * 0.7, col, 4)
        if b < nb:
            z1 = L * (b + 1) / nb
            for k in range(4):
                a, c = corners[k], corners[(k + 1) % 4]
                pa = M @ Vector((a[0], a[1], z if k % 2 == 0 else z1))
                pc = M @ Vector((c[0], c[1], z1 if k % 2 == 0 else z))
                rod(acc, pa, pc, r * 0.6, col, 4)


# =====================================================================================================================
# Texturas y materiales
# =====================================================================================================================
ATLAS = 1024
TILE = {'plate': 0, 'grate': 1, 'hazard': 2, 'solar': 3}
PAD = 3 / ATLAS


def atlas_uv(tile, fu, fv, rot=0):
    """Coordenadas (fu, fv en 0..1 dentro de la tesela) -> uv del atlas 2x2 (con un margen para no sangrar)."""
    if rot % 2:
        fu, fv = fv, 1 - fu
    if rot >= 2:
        fu, fv = 1 - fu, 1 - fv
    t = TILE[tile] if isinstance(tile, str) else tile
    u0, v0 = (t % 2) * 0.5, (t // 2) * 0.5
    fu = min(1.0, max(0.0, fu))
    fv = min(1.0, max(0.0, fv))
    return (u0 + PAD + fu * (0.5 - 2 * PAD), v0 + PAD + fv * (0.5 - 2 * PAD))


def _vnoise(rng, h, w, cell):
    gh, gw = h // cell + 2, w // cell + 2
    g = rng.random((gh, gw))
    yy = np.arange(h) / cell
    xx = np.arange(w) / cell
    y0 = np.floor(yy).astype(int)
    x0 = np.floor(xx).astype(int)
    ty = (yy - y0)[:, None]
    tx = (xx - x0)[None, :]
    ty = ty * ty * (3 - 2 * ty)
    tx = tx * tx * (3 - 2 * tx)
    a = g[y0][:, x0]
    b = g[y0][:, x0 + 1]
    c = g[y0 + 1][:, x0]
    d = g[y0 + 1][:, x0 + 1]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty


def _fbm(rng, h, w, cells=(64, 24, 8, 3), amps=(0.5, 0.28, 0.15, 0.07)):
    out = np.zeros((h, w))
    for c, a in zip(cells, amps):
        out += a * _vnoise(rng, h, w, c)
    return out


def make_atlas():
    """Atlas 2x2 de 512 px: panel de cubierta (2 m), rejilla, franjas de aviso (4 m) y células solares."""
    S = ATLAS // 2
    rng = np.random.default_rng(22)
    img = np.ones((ATLAS, ATLAS, 3))
    yy, xx = np.mgrid[0:S, 0:S]

    # --- 0: panel de cubierta (2 m): borde con junta, bisel, remaches, dos chapas y una tapa de registro
    t = 0.78 + 0.10 * (_fbm(rng, S, S) - 0.5)
    brushed = _vnoise(rng, S, S, 2)[:, :] * 0.5 + _vnoise(rng, S, S, 1) * 0.5
    t += 0.035 * (np.repeat(brushed[:, :1], S, 1) - 0.5) + 0.02 * (brushed - 0.5)
    grime = _fbm(rng, S, S, (96, 40, 12), (0.6, 0.3, 0.1))
    t *= 0.9 + 0.12 * grime
    edge = np.minimum(np.minimum(xx, S - 1 - xx), np.minimum(yy, S - 1 - yy))
    t = np.where(edge < 4, 0.16, t)
    t = np.where((edge >= 4) & (edge < 7), t * 1.12, t)
    t *= np.clip(0.82 + edge / 60, 0, 1)  # suciedad en las juntas
    # junta interior: dos chapas de 1 x 2 m
    mid = np.abs(xx - S // 2)
    t = np.where(mid < 2, 0.2, t)
    t = np.where((mid >= 2) & (mid < 4), t * 1.1, t)
    # remaches
    for k in range(8, S - 4, 32):
        for (cx, cy) in ((k, 11), (k, S - 12), (11, k), (S - 12, k), (S // 2 - 9, k), (S // 2 + 9, k)):
            d = np.hypot(xx - cx, yy - cy)
            t = np.where(d < 3.2, np.where(d < 2.0, 0.92, 0.3), t)
    # tapa de registro con tornillos en una chapa
    rx0, ry0 = 60, 300
    box_ = (xx >= rx0) & (xx < rx0 + 120) & (yy >= ry0) & (yy < ry0 + 120)
    rim = box_ & ~((xx >= rx0 + 3) & (xx < rx0 + 117) & (yy >= ry0 + 3) & (yy < ry0 + 117))
    t = np.where(rim, 0.25, np.where(box_, t * 0.93, t))
    # rayones
    for _ in range(40):
        x0, y0 = rng.integers(0, S, 2)
        ang = rng.random() * math.pi
        ln = rng.integers(10, 60)
        for s in range(ln):
            px, py = int(x0 + math.cos(ang) * s), int(y0 + math.sin(ang) * s)
            if 0 <= px < S and 0 <= py < S:
                t[py, px] = min(1.0, t[py, px] * 1.25)
    img[0:S, 0:S] = t[..., None] * np.array([1.0, 1.0, 1.02])

    # --- 1: rejilla (2 m): marco y pletinas con huecos oscuros
    g = np.full((S, S), 0.05)
    bars = ((xx % 16) < 9)
    g = np.where(bars, 0.55 + 0.1 * (_vnoise(rng, S, S, 20) - 0.5), g)
    cross = ((yy % 128) < 10)
    g = np.where(cross, 0.62, g)
    g = np.where(edge < 22, 0.6 + 0.08 * (_vnoise(rng, S, S, 30) - 0.5), g)
    g = np.where(edge < 3, 0.15, g)
    g *= 0.9 + 0.15 * grime
    img[0:S, S:] = g[..., None]

    # --- 2: franjas de aviso (4 m): amarillo y negro a 45 grados (periodo 0,5 m), gastadas
    per = 64
    s = ((xx + yy) % per) < per / 2
    wear = _fbm(rng, S, S, (40, 12, 4), (0.5, 0.35, 0.15))
    yel = np.array(srgb_rgb(YELLOW))
    blk = np.array([0.07, 0.07, 0.075])
    h_ = np.where(s[..., None], yel, blk)
    worn = (wear > 0.62)[..., None]
    h_ = np.where(worn, h_ * 0.55 + 0.25 * np.array([0.6, 0.6, 0.62]), h_)
    img[S:, 0:S] = h_

    # --- 3: células solares: azul profundo con rejilla plateada y barras colectoras
    cell = 32
    cu = (xx % cell)
    cv = (yy % cell)
    base = np.array([0.05, 0.12, 0.32]) + 0.05 * (_vnoise(rng, S, S, 64) - 0.5)[..., None]
    grad = (1 - cv / cell)[..., None] * 0.08
    sol = base + grad * np.array([0.3, 0.5, 1.0])
    gap = (cu < 2) | (cv < 2)
    sol = np.where(gap[..., None], np.array([0.72, 0.74, 0.78]), sol)
    bus = ((cu == cell // 2) | (cu == cell // 4) | (cu == 3 * cell // 4))
    sol = np.where(bus[..., None], sol * 0.6 + 0.25, sol)
    img[S:, S:] = np.clip(sol, 0, 1)

    rgba = np.ones((ATLAS, ATLAS, 4), np.float32)
    rgba[..., :3] = np.clip(img, 0, 1)
    return make_image('espacio_atlas', rgba)


def make_image(name, rgba, fmt='JPEG'):
    """rgba: (alto, ancho, 4) en 0..1 sRGB, fila 0 = abajo. Se empaqueta en el glb como JPEG."""
    h, w = rgba.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    ext = '.jpg' if fmt == 'JPEG' else '.png'
    path = os.path.join(CTX['tmp'], name + ext)
    img.filepath_raw = path
    img.file_format = fmt
    sc = bpy.context.scene
    sc.render.image_settings.quality = 80
    img.save()
    img.pack()
    return img


def _vc(nt):
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    return vc


def mat_vc(name, rough=0.6, metal=0.3, double=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    nt.links.new(_vc(nt).outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    m.use_backface_culling = not double
    return m


def mat_glow(name, color, strength):
    """Luz: color fijo que brilla (el glb no lleva emisión por vértice)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    c = lin(color)
    bsdf.inputs['Base Color'].default_value = c
    bsdf.inputs['Emission Color'].default_value = c
    bsdf.inputs['Emission Strength'].default_value = strength
    bsdf.inputs['Roughness'].default_value = 0.4
    m.use_backface_culling = True
    return m


def mat_tex(name, img, rough=0.55, metal=0.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.extension = 'EXTEND'
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    nt.links.new(tex.outputs['Color'], mul.inputs['A'])
    nt.links.new(_vc(nt).outputs['Color'], mul.inputs['B'])
    nt.links.new(mul.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    m.use_backface_culling = True
    return m


def setup_materials():
    atlas = make_atlas()
    return {
        'deck': mat_tex('espacio_deck', atlas, 0.5, 0.35),
        'paint': mat_vc('espacio_paint', 0.65, 0.0),
        'hull': mat_vc('espacio_hull', 0.42, 0.45),
        'dark': mat_vc('espacio_dark', 0.7, 0.25),
        'glass': mat_vc('espacio_glass', 0.08, 0.7),
        'glow_cyan': mat_glow('espacio_glow_cyan', CYAN, 5.0),
        'glow_warm': mat_glow('espacio_glow_warm', WARM, 3.0),
        'glow_white': mat_glow('espacio_glow_white', 0xf2f6ff, 6.0),
        'glow_red': mat_glow('espacio_glow_red', RED, 6.0),
        'glow_blue': mat_glow('espacio_glow_blue', THRUST, 7.0),
        'glow_amber': mat_glow('espacio_glow_amber', 0xffa630, 5.0),
    }


# =====================================================================================================================
# El sitio: el trazado y las huellas de lo que pone el motor
# =====================================================================================================================
class Site:
    """El hoyo en coordenadas de Blender (x, y = -z del juego) y la planta de la estación."""

    def __init__(self, data):
        self.d = data
        bl = lambda p: (p[0], -p[1])
        self.outline = ccw([bl(p) for p in data['outline']])
        self.cup = bl(data['cup'])
        self.tee = bl(data['tee'])
        xs = [p[0] for p in self.outline]
        ys = [p[1] for p in self.outline]
        self.box = (min(xs), max(xs), min(ys), max(ys))
        # pits: el rectángulo que recorta el motor (pitRect de course.js), en Blender
        self.pits = []
        for p in data.get('pits', []):
            px = [q[0] for q in p['poly']]
            pz = [q[1] for q in p['poly']]
            gx0 = max(min(px), min(xs) + 0.06)
            gx1 = min(max(px), max(xs) - 0.06)
            gz0 = max(min(pz), min(-y for y in ys) + 0.06)
            gz1 = min(max(pz), max(-y for y in ys) - 0.06)
            self.pits.append((gx0, gx1, -gz1, -gz0))
        # huellas de las piezas del motor sobre la cubierta (para no pintar debajo)
        self.foot = []
        for k in ('sand', 'boosts', 'ramps'):
            for r in data.get(k, []):
                w, d = r.get('w', 1), r.get('d', 1)
                self.foot.append(('rect', r['x'] - w / 2 - 0.15, r['x'] + w / 2 + 0.15, -r['z'] - d / 2 - 0.15, -r['z'] + d / 2 + 0.15))
        for m in data.get('movers', []):
            w, d = m.get('w', 1), m.get('d', 1)
            rx = m.get('range', 1) if m.get('axis') == 'x' else 0
            rz = m.get('range', 1) if m.get('axis') == 'z' else 0
            self.foot.append(('rect', m['x'] - w / 2 - rx - 0.15, m['x'] + w / 2 + rx + 0.15, -m['z'] - d / 2 - rz - 0.15, -m['z'] + d / 2 + rz + 0.15))
        for b in data.get('bumpers', []):
            self.foot.append(('circ', b['x'], -b['z'], b.get('r', 0.4) + 0.2))
        for s in data.get('spinners', []):
            self.foot.append(('circ', s['x'], -s['z'], s.get('len', 2) / 2 + 0.2))
        for p in data.get('portals', []):
            for e in ('a', 'b'):
                self.foot.append(('circ', p[e][0], -p[e][1], p.get('r', 0.42) + 0.35))
        # la planta: envolvente del contorno con el delantal, más el hangar de la salida
        self.hangar = self._hangar()
        pts = []
        for x, y in self.outline:
            for k in range(16):
                a = 2 * math.pi * (k + 0.5) / 16
                pts.append((x + APRON * math.cos(a) / math.cos(math.pi / 16), y + APRON * math.sin(a) / math.cos(math.pi / 16)))
        if self.hangar:
            hx0, hx1, hy0, hy1 = self.hangar['outer']
            pts += [(hx0, hy0), (hx1, hy0), (hx1, hy1), (hx0, hy1)]
        self.deck = ccw(chamfer(convex_hull(pts), 1.8))
        self.under = ccw(offset_poly(self.deck, -1.3))
        dx = [p[0] for p in self.deck]
        dy = [p[1] for p in self.deck]
        self.dbox = (min(dx), max(dx), min(dy), max(dy))

    def _hangar(self):
        """Hangar de la salida: si la salida está en un entrante estrecho del contorno (la bocana), la nave
        cubierta la rodea con las paredes a CLEAR m del contorno; el techo va alto (nocast_ceil_*)."""
        tx, ty = self.tee
        x0, x1, y0, y1 = self.box
        # ¿la salida está en un extremo en y?
        back = -1 if ty < (y0 + y1) / 2 else 1
        # anchura del contorno a la altura de la salida
        xs = []
        n = len(self.outline)
        for i in range(n):
            (ax, ay), (bx, by) = self.outline[i], self.outline[(i + 1) % n]
            if (ay > ty) != (by > ty):
                xs.append(ax + (ty - ay) / (by - ay) * (bx - ax))
        if len(xs) < 2:
            return None
        wx0, wx1 = min(xs), max(xs)
        if wx1 - wx0 > 0.75 * (x1 - x0):
            return None  # la salida no está en una bocana: sin hangar
        edge = y0 if back < 0 else y1
        # la boca del hangar: donde el contorno se ensancha (último punto con la anchura de la bocana)
        mouth = None
        for (ax, ay) in self.outline:
            if abs(ax) > max(abs(wx0), abs(wx1)) + 0.5 and (ay - ty) * back < 0:
                d = abs(ay - ty)
                if mouth is None or d < abs(mouth - ty):
                    mouth = ay
        mouth = mouth if mouth is not None else ty - back * 6
        ix0, ix1 = wx0 - CLEAR - 0.5, wx1 + CLEAR + 0.5     # caras de dentro de las paredes (costillas de 0,35 m)
        iyb = edge + back * (CLEAR + 0.1)                    # cara de dentro del fondo
        wall_front = mouth - back * (-CLEAR - 0.5)            # las paredes (y sus costillas) empiezan pasado CLEAR
        roof_front = mouth - back * (-1.5)                    # el techo vuela hasta 1,5 m de la boca
        T = 0.8
        return {
            'back': back, 'inner': (ix0, ix1), 'iyb': iyb, 'wall_front': wall_front, 'roof_front': roof_front,
            'outer': (ix0 - T, ix1 + T, min(iyb + back * T, roof_front), max(iyb + back * T, roof_front)),
            'T': T, 'H': 7.0, 'mouth': mouth,
        }

    def track_dist(self, x, y):
        return poly_dist(self.outline, x, y)

    def clear(self, x, y, r=0.0, need=CLEAR):
        return self.track_dist(x, y) >= need + r

    def in_pit(self, x, y, pad=0.0):
        return any(x0 - pad <= x <= x1 + pad and y0 - pad <= y <= y1 + pad for x0, x1, y0, y1 in self.pits)

    def on_engine(self, x, y):
        for f in self.foot:
            if f[0] == 'rect':
                if f[1] <= x <= f[2] and f[3] <= y <= f[4]:
                    return True
            elif math.hypot(x - f[1], y - f[2]) <= f[3]:
                return True
        return False

    def deck_center(self):
        x0, x1, y0, y1 = self.dbox
        return ((x0 + x1) / 2, (y0 + y1) / 2)


# =====================================================================================================================
# La cubierta
# =====================================================================================================================
def _cells_of(tri, C):
    xs = [p[0] for p in tri]
    ys = [p[1] for p in tri]
    for i in range(math.floor(min(xs) / C), math.floor(max(xs) / C) + 1):
        for j in range(math.floor(min(ys) / C), math.floor(max(ys) / C) + 1):
            yield i, j


def _fan(acc, poly, z, colf, uvf):
    if len(poly) < 3 or abs(area2(poly)) < 1e-5:
        return
    pts = [(x, y, z) for x, y in poly]
    oface(acc, pts, [colf(x, y) for x, y in poly], (0, 0, 1), [uvf(x, y) for x, y in poly])


def build_deck(S, M):
    """nocast_floor_field: paneles de 2 m (atlas) en la calle de juego (pizarra) y el delantal (gris claro, con
    rejillas), con huecos exactos en la copa y los pits. El hangar de la salida va en el mismo suelo."""
    C = PANEL
    acc = Acc()
    holes_play = [[(x0, y0), (x1, y0), (x1, y1), (x0, y1)] for x0, x1, y0, y1 in S.pits]
    cup = circle(S.cup[0], S.cup[1], CUP_R, 40)
    play = tess([S.outline] + holes_play + [cup])
    apron = tess([S.deck, S.outline])

    def panel(i, j, is_play):
        h = hsh(i, j, 3.3)
        if is_play:
            base = DECK_PLAY_ALT if h < 0.12 else DECK_PLAY
        else:
            base = DECK_APRON_ALT if h < 0.18 else DECK_APRON
        return shade(base, 0.94 + 0.12 * hsh(i, j, 7.1))

    for region, is_play in ((play, True), (apron, False)):
        for tri in region:
            for i, j in _cells_of(tri, C):
                x0, y0 = i * C, j * C
                piece = clip_rect(tri, x0, x0 + C, y0, y0 + C)
                if len(piece) < 3 or abs(area2(piece)) < 1e-5:
                    continue
                grate = (not is_play) and hsh(i, j, 1.7) < 0.16
                rot = int(hsh(i, j, 9.9) * 4)
                col = panel(i, j, is_play)
                if grate:
                    col = shade(0xb0b6be, 1.0)
                tile = 'grate' if grate else 'plate'
                _fan(acc, piece, 0.0, lambda x, y, c=col: c,
                     lambda x, y, x0=x0, y0=y0, t=tile, r=rot: atlas_uv(t, (x - x0) / C, (y - y0) / C, r))
    return acc.build('nocast_floor_field', M['deck'], smooth=0)


def band_pieces(p0, p1, w0, w1, nrm, step=4.0):
    """Tiras (cuadriláteros) a lo largo de p0 -> p1 desplazadas w0..w1 por nrm, en trozos de <= step m."""
    p0, p1, n = Vector(p0), Vector(p1), Vector(nrm)
    L = (p1 - p0).length
    k = max(1, math.ceil(L / step))
    out = []
    for i in range(k):
        a = p0 + (p1 - p0) * (i / k)
        b = p0 + (p1 - p0) * ((i + 1) / k)
        out.append(([a + n * w0, b + n * w0, b + n * w1, a + n * w1], L / k))
    return out


def hazard_quad(acc, quad, length, width, col=WHITE):
    """Cuadrilátero de franjas de aviso (tesela de 4 m): u a lo largo, v a lo ancho, misma escala (45 grados)."""
    fu = length / 4.0
    fv = width / 4.0
    uvs = [atlas_uv('hazard', 0, 0), atlas_uv('hazard', fu, 0), atlas_uv('hazard', fu, fv), atlas_uv('hazard', 0, fv)]
    oface(acc, [(p.x, p.y, p.z) if isinstance(p, Vector) else p for p in quad], col, (0, 0, 1), uvs)


def build_paint(S, M):
    """Capas planas sobre la cubierta, cada una en su nodo y a su altura (capas-planas-parpadeo.md):
    nocast_floor_roadpaint (+1,2 cm): franjas de aviso del borde del delantal y del hangar;
    nocast_floor_lines (+2,4 cm): marcas pintadas (plataforma de salida con su número, diana de atraque de la copa,
    flechas y círculos de aterrizaje del delantal);
    nocast_floor_lights (+3,2 cm): luces empotradas (cian) en el delantal, alrededor de los pits y de la salida."""
    Z1, Z2, Z3 = 0.012, 0.024, 0.032
    haz = Acc()
    # franja de aviso a lo largo del borde de la cubierta (por dentro de la barandilla)
    D = S.deck
    n = len(D)
    for i in range(n):
        a, b = Vector((*D[i], Z1)), Vector((*D[(i + 1) % n], Z1))
        e = (b - a)
        if e.length < 1.0:
            continue
        nin = Vector((-e.y, e.x, 0)).normalized()
        # se recorta en las esquinas para que las tiras no se monten
        a2 = a + e.normalized() * 0.6
        b2 = b - e.normalized() * 0.6
        for quad, ln in band_pieces(a2, b2, 0.45, 0.85, nin):
            hazard_quad(haz, quad, ln, 0.4)
    # el umbral de la boca del hangar
    H = S.hangar
    if H:
        ix0, ix1 = H['inner']
        y = H['wall_front']
        dy = -H['back']
        for quad, ln in band_pieces(Vector((ix0 + 0.3, y, Z1)), Vector((S.box[0] - 0.4 if False else ix0 + 3.6, y, Z1)), 0.0, 0.5 * dy, (0, 1, 0)):
            hazard_quad(haz, quad, ln, 0.5)
        for quad, ln in band_pieces(Vector((ix1 - 3.6, y, Z1)), Vector((ix1 - 0.3, y, Z1)), 0.0, 0.5 * dy, (0, 1, 0)):
            hazard_quad(haz, quad, ln, 0.5)
    haz.build('nocast_floor_roadpaint', M['deck'], smooth=0)

    lines = Acc()
    WHITE_P, YEL_P, CYAN_P = shade(0xe8ecf0, 1.0), shade(YELLOW, 1.0), shade(0x5fd8f0, 1.0)

    def ring(cx, cy, r0, r1, col, n=48, gaps=0, gap_frac=0.35, z=Z2):
        for k in range(n):
            if gaps and (k % max(1, n // gaps)) < (n // gaps) * gap_frac:
                continue
            a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            pts = [(cx + r0 * math.cos(a0), cy + r0 * math.sin(a0), z), (cx + r0 * math.cos(a1), cy + r0 * math.sin(a1), z),
                   (cx + r1 * math.cos(a1), cy + r1 * math.sin(a1), z), (cx + r1 * math.cos(a0), cy + r1 * math.sin(a0), z)]
            if any(S.in_pit(p[0], p[1], 0.05) or S.on_engine(p[0], p[1]) or not point_in_poly(p[0], p[1], S.deck) for p in pts):
                continue
            oface(lines, pts, col, (0, 0, 1))

    def rect(cx, cy, w, h, col, ang=0.0, z=Z2, check=True):
        c, s = math.cos(ang), math.sin(ang)
        pts = [(cx + c * x - s * y, cy + s * x + c * y, z) for x, y in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]
        if check and any(S.in_pit(p[0], p[1], 0.05) or S.on_engine(p[0], p[1]) for p in pts):
            return
        oface(lines, pts, col, (0, 0, 1))

    # plataforma de salida: corchetes en las esquinas, círculo y el número del hoyo detrás de la bola
    tx, ty = S.tee
    fwd = Vector((S.cup[0] - tx, S.cup[1] - ty)).normalized()
    if H:
        fwd = Vector((0, -H['back']))
    ang = math.atan2(fwd.y, fwd.x) - math.pi / 2
    ring(tx, ty, 1.05, 1.15, YEL_P, 48)
    ring(tx, ty, 1.35, 1.40, WHITE_P, 48, gaps=12)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = tx + sx * 1.6, ty + sy * 1.6
            rect(cx - sx * 0.2, cy, 0.5, 0.1, YEL_P)
            rect(cx, cy - sy * 0.2, 0.1, 0.5, YEL_P)
    digits(lines, '22', Vector((tx, ty)) - fwd * 1.95, fwd, 0.7, WHITE_P, Z2)
    # diana de atraque en la copa: anillos discontinuos y marcas
    cx, cy = S.cup
    ring(cx, cy, 2.05, 2.15, CYAN_P, 64, gaps=16, gap_frac=0.3)
    ring(cx, cy, 2.6, 2.68, WHITE_P, 64)
    for k in range(8):
        a = 2 * math.pi * k / 8 + math.pi / 8
        rect(cx + 2.95 * math.cos(a), cy + 2.95 * math.sin(a), 0.42, 0.09, YEL_P, a)
    # flechas de dirección y círculos de aterrizaje en el delantal (sin pisar la pista)
    rng = random.Random(5)
    D = S.deck
    for i in range(len(D)):
        a, b = Vector(D[i]), Vector(D[(i + 1) % len(D)])
        e = b - a
        if e.length < 8:
            continue
        nin = Vector((-e.y, e.x)).normalized()
        for t in (0.3, 0.7):
            p = a + e * t + nin * 1.7
            if S.track_dist(p.x, p.y) < 1.0 or point_in_poly(p.x, p.y, S.outline):
                continue
            chevron(lines, p, e.normalized() * (1 if (i + int(t * 10)) % 2 else -1), 0.5, YEL_P, Z2)
    for p in landing_spots(S):
        ring(p[0], p[1], 1.0, 1.08, WHITE_P, 40)
        ring(p[0], p[1], 0.5, 0.56, YEL_P, 32)
        rect(p[0], p[1], 0.7, 0.1, WHITE_P, 0.785, check=False)
        rect(p[0], p[1], 0.7, 0.1, WHITE_P, -0.785, check=False)
    lines.build('nocast_floor_lines', M['paint'], smooth=0)

    # luces empotradas: puntos de luz cian por el delantal, junto al contorno y en el borde de la cubierta
    li = Acc()
    O = S.outline
    for i in range(len(O)):
        a, b = Vector(O[i]), Vector(O[(i + 1) % len(O)])
        e = b - a
        L = e.length
        if L < 0.8:
            continue
        nout = Vector((e.y, -e.x)).normalized()
        k = max(1, int(L / 1.6))
        for j in range(k):
            p = a + e * ((j + 0.5) / k) + nout * 0.55
            if point_in_poly(p.x, p.y, O) or S.track_dist(p.x, p.y) < 0.4:
                continue
            light_dash(li, p, e.normalized(), 0.32, 0.07, Z3)
    for i in range(len(D)):
        a, b = Vector(D[i]), Vector(D[(i + 1) % len(D)])
        e = b - a
        L = e.length
        if L < 1.2:
            continue
        nin = Vector((-e.y, e.x)).normalized()
        k = max(1, int(L / 2.0))
        for j in range(k):
            p = a + e * ((j + 0.5) / k) + nin * 1.15
            light_dash(li, p, e.normalized(), 0.22, 0.09, Z3)
    for x0, x1, y0, y1 in S.pits:
        # balizas a lo largo de los bordes del pit, fuera del remate del motor
        for (p0, p1, nrm) in (((x0, y0), (x1, y0), (0, -1)), ((x1, y0), (x1, y1), (1, 0)), ((x1, y1), (x0, y1), (0, 1)), ((x0, y1), (x0, y0), (-1, 0))):
            p0, p1, nv = Vector(p0), Vector(p1), Vector(nrm)
            L = (p1 - p0).length
            k = max(1, int(L / 1.0))
            for j in range(k):
                p = p0 + (p1 - p0) * ((j + 0.5) / k) + nv * 0.42
                if not point_in_poly(p.x, p.y, O) or S.in_pit(p.x, p.y, 0.3) or S.on_engine(p.x, p.y):
                    continue
                light_dash(li, p, (p1 - p0).normalized(), 0.2, 0.06, Z3)
    for k in range(8):
        a = 2 * math.pi * k / 8
        p = Vector((tx + 1.25 * math.cos(a), ty + 1.25 * math.sin(a)))
        light_dash(li, p, Vector((-math.sin(a), math.cos(a))), 0.1, 0.1, Z3)
    li.build('nocast_floor_lights', M['glow_cyan'], smooth=0)


def landing_spots(S):
    """Círculos de aterrizaje: en las esquinas anchas del delantal, lejos de la pista."""
    out = []
    for p in S.deck:
        c = Vector(S.deck_center())
        q = Vector(p) + (c - Vector(p)).normalized() * 2.2
        if S.track_dist(q.x, q.y) > 2.4 and not point_in_poly(q.x, q.y, S.outline):
            if all((q - Vector(o)).length > 6 for o in out):
                if not (S.hangar and _in_hangar(S, q.x, q.y, 1.0)):
                    out.append((q.x, q.y))
    return out[:4]


def _in_hangar(S, x, y, pad=0.0):
    H = S.hangar
    if not H:
        return False
    x0, x1, y0, y1 = H['outer']
    return x0 - pad <= x <= x1 + pad and y0 - pad <= y <= y1 + pad


def light_dash(acc, p, d, L, w, z):
    d = Vector(d).normalized()
    n = Vector((-d.y, d.x))
    c = Vector(p)
    pts = [c - d * L / 2 - n * w / 2, c + d * L / 2 - n * w / 2, c + d * L / 2 + n * w / 2, c - d * L / 2 + n * w / 2]
    oface(acc, [(q.x, q.y, z) for q in pts], WHITE, (0, 0, 1))


def chevron(acc, p, d, s, col, z):
    d = Vector(d).normalized()
    n = Vector((-d.y, d.x))
    for k in range(2):
        c = Vector(p) + d * (k * 0.45 * s * 2)
        for sg in (-1, 1):
            a = c + n * sg * s
            b = c + d * s * 0.9
            w = 0.14 * s
            pts = [a, b, b - d * w * 1.6, a - d * w * 1.6]
            oface(acc, [(q.x, q.y, z) for q in pts], col, (0, 0, 1))


FONT = {
    '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
}


def digits(acc, text, pos, fwd, h, col, z):
    """Número pintado en la cubierta, de pie mirando hacia fwd (se lee desde la salida)."""
    fwd = Vector(fwd).normalized()
    right = Vector((fwd.y, -fwd.x))
    px = h / 7
    w = (len(text) * 6 - 1) * px
    o = Vector(pos) - right * (w / 2)
    for ci, ch in enumerate(text):
        rows = FONT.get(ch)
        if not rows:
            continue
        for r, row in enumerate(rows):
            for c, bit in enumerate(row):
                if bit != '1':
                    continue
                q = o + right * ((ci * 6 + c) * px) + fwd * ((6 - r) * px) - fwd * h / 2
                pts = [q, q + right * px * 0.92, q + right * px * 0.92 + fwd * px * 0.92, q + fwd * px * 0.92]
                oface(acc, [(t.x, t.y, z) for t in pts], col, (0, 0, 1))


# =====================================================================================================================
# El canto de la plataforma y la panza
# =====================================================================================================================
EDGE_PROFILE = [(0.0, 0.0), (0.0, -0.32), (0.14, -0.44), (0.14, -1.55), (1.3, -SLAB)]


def build_edge(S, M):
    """Canto: labio con tira de luz, banda de chapas (atlas) con ojos de buey encendidos y chaflán hasta la panza.
    La panza (cara de abajo) con los agujeros de los pits y un collarín que asoma por debajo de cada pit."""
    D = S.deck
    n = len(D)
    rings = [offset_poly(D, -ins) for ins, z in EDGE_PROFILE]
    hull = Acc()
    plates = Acc()
    glow = Acc()
    win = Acc()
    for k in range(len(EDGE_PROFILE) - 1):
        z0, z1 = EDGE_PROFILE[k][1], EDGE_PROFILE[k + 1][1]
        A, B = rings[k], rings[k + 1]
        for i in range(n):
            j = (i + 1) % n
            a0, a1 = Vector((*A[i], z0)), Vector((*A[j], z0))
            b0, b1 = Vector((*B[i], z1)), Vector((*B[j], z1))
            e = a1 - a0
            out = Vector((e.y, -e.x, 0)).normalized()
            want = out + Vector((0, 0, -0.6 if k == 3 else 0))
            if k in (2, 3):
                # chapas de 2 m (tesela del panel), color del casco
                L = e.length
                m = max(1, round(L / 2.0))
                for s in range(m):
                    t0, t1 = s / m, (s + 1) / m
                    q = [a0.lerp(a1, t0), a0.lerp(a1, t1), b0.lerp(b1, t1), b0.lerp(b1, t0)]
                    hgt = (q[0] - q[3]).length
                    col = shade(0xc3c8d0 if k == 2 else 0x9ea5af, 0.95 + 0.1 * hsh(i, s, k))
                    oface(plates, q, col, want, [atlas_uv('plate', 0, 0), atlas_uv('plate', 1, 0), atlas_uv('plate', 1, min(1, hgt / 2)), atlas_uv('plate', 0, min(1, hgt / 2))])
                    if k == 2 and s % 2 == 0 and L > 2.5:
                        # ojos de buey (luz cálida) un pelo por fuera de la chapa
                        mid = a0.lerp(a1, (t0 + t1) / 2)
                        ed = e.normalized()
                        for wi in (-0.45, 0.0, 0.45):
                            c = mid + ed * wi + out * 0.012 + Vector((0, 0, -0.85))
                            pts = [c - ed * 0.14 - Vector((0, 0, 0.09)), c + ed * 0.14 - Vector((0, 0, 0.09)),
                                   c + ed * 0.14 + Vector((0, 0, 0.09)), c - ed * 0.14 + Vector((0, 0, 0.09))]
                            oface(win, pts, WHITE, out)
            else:
                col = 0xdfe3e8 if k == 0 else 0x2a2e35
                oface(hull, [a0, a1, b1, b0], col, want)
        if k == 0:
            # tira de luz cian en el labio, un pelo por fuera
            for i in range(n):
                j = (i + 1) % n
                a0, a1 = Vector((*A[i], -0.13)), Vector((*A[j], -0.13))
                e = a1 - a0
                if e.length < 0.3:
                    continue
                out = Vector((e.y, -e.x, 0)).normalized()
                ed = e.normalized()
                p0, p1 = a0 + ed * 0.05 + out * 0.012, a1 - ed * 0.05 + out * 0.012
                oface(glow, [p0, p1, p1 + Vector((0, 0, 0.07)), p0 + Vector((0, 0, 0.07))], WHITE, out)
    # panza: agujeros en los pits (un poco más anchos) y bandas oscuras
    U = rings[-1]
    zb = -SLAB
    holes = []
    for x0, x1, y0, y1 in S.pits:
        h = [(x0 - 0.05, y0 - 0.05), (x1 + 0.05, y0 - 0.05), (x1 + 0.05, y1 + 0.05), (x0 - 0.05, y1 + 0.05)]
        h = clip_convex(h, U)
        if len(h) >= 3:
            holes.append(ccw(h))
    for tri in tess([U] + holes):
        oface(hull, [(x, y, zb) for x, y in tri], shade(0x3a4049, 1.0), (0, 0, -1))
    # collarín de cada pit: del canto de abajo del pozo del motor (-2,2) hasta -2,9, con un aro de luz al final
    for x0, x1, y0, y1 in S.pits:
        pad = 0.0
        loop = [(x0 - pad, y0 - pad), (x1 + pad, y0 - pad), (x1 + pad, y1 + pad), (x0 - pad, y1 + pad)]
        loop_o = [(x0 - 0.35, y0 - 0.35), (x1 + 0.35, y0 - 0.35), (x1 + 0.35, y1 + 0.35), (x0 - 0.35, y1 + 0.35)]
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        for i in range(4):
            j = (i + 1) % 4
            a, b = Vector((*loop[i], 0)), Vector((*loop[j], 0))
            ao, bo = Vector((*loop_o[i], 0)), Vector((*loop_o[j], 0))
            inward = Vector((cx, cy, 0)) - (a + b) / 2
            inward = Vector((inward.x if abs(b.x - a.x) < 1e-6 else 0, inward.y if abs(b.y - a.y) < 1e-6 else 0, 0)).normalized()
            Z = lambda v, z: Vector((v.x, v.y, z))
            # cara de dentro del pozo, por debajo del pozo del motor (se ve al asomarse)
            oface(hull, [Z(a, -2.18), Z(b, -2.18), Z(b, -2.95), Z(a, -2.95)], 0x262a31, inward)
            # cara de fuera del collarín y su fondo
            oface(hull, [Z(ao, -2.4), Z(bo, -2.4), Z(bo, -2.95), Z(ao, -2.95)], 0x4a5059, -inward)
            oface(hull, [Z(a, -2.95), Z(b, -2.95), Z(bo, -2.95), Z(ao, -2.95)], 0x30353c, (0, 0, -1))
            # aro de luz en el borde de abajo, por dentro
            oface(glow, [Z(a, -2.8) + inward * 0.012, Z(b, -2.8) + inward * 0.012, Z(b, -2.72) + inward * 0.012, Z(a, -2.72) + inward * 0.012], WHITE, inward)
    hull.build('nocast_station_edge', M['hull'], smooth=0)
    plates.build('nocast_station_edge_plates', M['deck'], smooth=0)
    glow.build('nocast_station_edge_glow', M['glow_cyan'], smooth=0)
    win.build('nocast_station_portholes', M['glow_warm'], smooth=0)


# =====================================================================================================================
# Por debajo: vigas, celosías, tanques, tuberías, núcleo, antenas, propulsores y motores
# =====================================================================================================================
def _clear_below(S, x, y, r):
    """Nada bajo los pits (que se vea el espacio al asomarse): margen de 1,5 m alrededor del pozo."""
    return not S.in_pit(x, y, r + 1.5)


def build_under(S, M):
    rng = random.Random(9)
    st = Acc()      # estructura metálica (gris)
    dk = Acc()      # piezas oscuras (toberas, juntas)
    gl = Acc()      # luces del núcleo
    th = Acc()      # brillo de las toberas
    rd = Acc()      # balizas rojas
    U = S.under
    zb = -SLAB
    ux = [p[0] for p in U]
    uy = [p[1] for p in U]
    x0, x1, y0, y1 = min(ux), max(ux), min(uy), max(uy)

    def run(p, d, z, w, h, col, solid=True):
        """Viga a lo largo de una recta, recortada por la panza y partida en los pits."""
        seg = line_convex(U, p, d)
        if not seg:
            return
        t0, t1 = seg[0] + 0.6, seg[1] - 0.6
        t = t0
        cur = None
        step = 0.25
        while t <= t1:
            q = (p[0] + d[0] * t, p[1] + d[1] * t)
            ok = _clear_below(S, q[0], q[1], w / 2)
            if ok and cur is None:
                cur = t
            if (not ok or t + step > t1) and cur is not None:
                te = t if not ok else t1
                if te - cur > 1.0:
                    a = (p[0] + d[0] * cur, p[1] + d[1] * cur, z)
                    b = (p[0] + d[0] * te, p[1] + d[1] * te, z)
                    if solid:
                        beam(st, a, b, w, h, col)
                    else:
                        truss(st, a, b, w, col, bay=1.6, r=0.05)
                cur = None
            t += step

    # vigas de la retícula, pegadas a la panza
    gx = 6.0
    for k in range(int(x0 // gx), int(x1 // gx) + 1):
        run((k * gx, 0), (0, 1), zb - 0.35, 0.45, 0.7, 0x8a919b)
    for k in range(int(y0 // gx), int(y1 // gx) + 1):
        run((0, k * gx + 3), (1, 0), zb - 0.3, 0.35, 0.6, 0x7c838d)
    # celosías profundas a lo largo
    for xx in (x0 + 3.5, x1 - 3.5):
        run((xx, 0), (0, 1), zb - 1.6, 1.3, 0, 0xa7aeb8, solid=False)
    # núcleo del reactor: cono escalonado colgando en el sitio más despejado cerca del centro
    cx, cy = _best_spot(S, U, 6.0)
    if cx is not None:
        prof = [(0.0, -14.5), (0.12, -14.5), (0.12, -10.2), (0.5, -10.0), (1.3, -9.0), (2.2, -7.8), (2.6, -6.6),
                (3.2, -5.4), (3.4, -4.6), (4.6, -3.6), (5.0, zb - 0.2), (5.0, zb + 0.05)]
        st.add(lathe(prof, 24, cap1=False), lambda i, c, n: shade(0xb5bcc6 if c.z > -6 else 0x8c939d, 0.85 + 0.15 * max(0, -n.z)), TRS((cx, cy, 0)))
        for zr, rr in ((-5.0, 3.32), (-7.2, 2.42), (-9.5, 0.95)):
            gl.add(lathe([(rr, zr - 0.12), (rr, zr + 0.12)], 24, cap0=False, cap1=False), WHITE, TRS((cx, cy, 0)))
        for k in range(8):
            a = 2 * math.pi * k / 8
            # costillas
            p0 = (cx + 4.7 * math.cos(a), cy + 4.7 * math.sin(a), zb - 0.3)
            p1 = (cx + 3.0 * math.cos(a), cy + 3.0 * math.sin(a), -5.8)
            beam(dk, p0, p1, 0.25, 0.35, 0x40464f)
        rd.add(sphere(0.25, 8, 4), RED, TRS((cx, cy, -14.6)))
    # tanques: dos grupos de tres cápsulas tumbadas con cinchas
    spots = []
    for side in (-1, 1):
        for along in (-0.3, 0.25):
            tx = (x0 + x1) / 2 + side * (x1 - x0) * 0.27
            ty = y0 + (y1 - y0) * (0.5 + along)
            if all(_clear_below(S, tx + dx, ty + dy, 1.2) for dx in (-2, 2) for dy in (-3, 3)) and (cx is None or math.hypot(tx - cx, ty - cy) > 8):
                spots.append((tx, ty))
    tank_cols = [0xe8eaee, 0xd9661f, 0xe8eaee]
    for si, (tx, ty) in enumerate(spots[:3]):
        for k in range(3):
            ox = (k - 1) * 1.55
            oz = zb - 1.4 - (0.6 if k == 1 else 0)
            col = tank_cols[(k + si) % 3]
            M_ = TRS((tx + ox, ty - 3.0, oz), rot_x=-math.pi / 2)
            st.add(capsule(0.72, 6.0, 14, 3), col, M_)
            for b in (1.2, 4.8):
                dk.add(lathe([(0.76, b), (0.76, b + 0.18)], 14, cap0=False, cap1=False), 0x3a3f47, M_)
            # soportes
            beam(dk, (tx + ox, ty - 1.5, oz + 0.6), (tx + ox, ty - 1.5, zb), 0.15, 0.15, 0x4a5059)
            beam(dk, (tx + ox, ty + 1.5, oz + 0.6), (tx + ox, ty + 1.5, zb), 0.15, 0.15, 0x4a5059)
        # tuberías al núcleo
        if cx is not None:
            for k, h in enumerate((-0.25, 0.25)):
                p = [(tx, ty + 3.2 + h, zb - 1.2), (tx, ty + 3.8 + h, zb - 1.2 - 0.4 * k)]
                mid = (cx + (tx - cx) * 0.5, cy + (ty - cy) * 0.5)
                pts = [(tx + (k - 0.5) * 0.6, ty + 3.0, zb - 1.0 - 0.3 * k), (tx + (k - 0.5) * 0.6, mid[1], zb - 1.0 - 0.3 * k),
                       (cx + 4.3 * (1 if tx > cx else -1), mid[1], zb - 1.0 - 0.3 * k)]
                if all(_clear_below(S, q[0], q[1], 0.3) for q in pts):
                    for a, b in zip(pts, pts[1:]):
                        rod(st, a, b, 0.14, 0x9aa1ab if k else 0xc87a2a, 8)
                    for q in pts[1:-1]:
                        st.add(sphere(0.2, 8, 4), 0x5a616c, TRS(q))
    # antenas colgantes en las esquinas de la panza, con baliza roja
    U8 = U[::max(1, len(U) // 6)]
    for (ax, ay) in U8:
        c = Vector(S.deck_center())
        p = Vector((ax, ay)) + (c - Vector((ax, ay))).normalized() * 1.5
        if not _clear_below(S, p.x, p.y, 0.5):
            continue
        L = 5 + 3 * rng.random()
        rod(st, (p.x, p.y, zb), (p.x, p.y, zb - L), 0.08, 0xb0b7c0, 6)
        for k in range(3):
            z = zb - 1.2 - k * (L - 1.8) / 3
            beam(st, (p.x - 0.6, p.y, z), (p.x + 0.6, p.y, z), 0.05, 0.05, 0xb0b7c0)
        rd.add(sphere(0.12, 6, 3), RED, TRS((p.x, p.y, zb - L - 0.1)))
    # propulsores de posición en las esquinas del canto (cuatro toberas cada uno)
    D = S.deck
    corners = _corners(D, 4)
    for (px, py), (nx, ny) in corners:
        o = Vector((px, py, -1.0)) + Vector((nx, ny, 0)) * 0.2
        yaw = math.atan2(ny, nx)
        Mb = TRS(o, yaw)
        st.add(box(0.0, 1.0, -0.6, 0.6, -0.55, 0.55), 0xbfc5cd, Mb)
        dk.add(box(0.95, 1.12, -0.5, 0.5, -0.45, 0.45), 0x2b3038, Mb)
        for d in ((1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, -1)):
            dv = Vector(d)
            base = Vector((0.55, 0, 0)) + dv * (0.6 if d[0] == 0 else 0.55)
            q = (Mb.to_3x3() @ dv).normalized()
            p0 = Mb @ base
            Mn, _ = aim(p0, p0 + q)
            dk.add(lathe([(0.16, 0.0), (0.22, 0.18), (0.3, 0.42)], 10, cap0=True, cap1=False), 0x50565f, Mn)
            th.add(cyl(0.15, 0.02, 10, z0=0.3), WHITE, Mn)
    # motores principales bajo la popa (detrás de la salida): tres toberas grandes con brillo azul
    back = -1 if S.tee[1] < (y0 + y1) / 2 else 1
    ye = (y0 if back < 0 else y1)
    for k, ex in enumerate((-4.5, 0.0, 4.5)):
        ex += (x0 + x1) / 2
        p0 = Vector((ex, ye + 2.0 * -back, zb - 1.6))
        p1 = p0 + Vector((0, back * 1.0, 0))
        st.add(cyl(1.5, 3.5, 16, z0=0.0, r1=1.3), 0x9ea5af, aim(p0 - Vector((0, back * 3.5, 0)), p0)[0])
        Mn, _ = aim(p0, p1)
        dk.add(lathe([(1.0, 0.0), (1.3, 0.8), (1.75, 2.2), (1.9, 2.6)], 20, cap0=True, cap1=False), 0x3d434b, Mn)
        th.add(cyl(0.95, 0.03, 20, z0=0.15), WHITE, Mn)
        # aro
        dk.add(lathe([(1.95, 2.45), (1.95, 2.65)], 20, cap0=False, cap1=False), 0x9a7a3a, Mn)
        beam(st, (ex, p0.y, zb - 0.2), (ex, p0.y, p0.z + 1.2), 0.6, 0.8, 0x7c838d)
    st.build('nocast_station_under', M['hull'])
    dk.build('nocast_station_under_dark', M['dark'])
    gl.build('nocast_station_core_glow', M['glow_cyan'], smooth=0)
    th.build('nocast_station_thrust_glow', M['glow_blue'], smooth=0)
    rd.build('nocast_station_beacons_low', M['glow_red'], smooth=0)


def _best_spot(S, U, r):
    """Punto de la panza lejos de los pits y del borde, cerca del centro."""
    c = Vector(S.deck_center())
    best, bd = (None, None), 1e9
    for i in range(-10, 11):
        for j in range(-14, 15):
            x, y = c.x + i * 1.0, c.y + j * 1.0
            if not point_in_poly(x, y, U):
                continue
            if any(poly_dist(U, x + dx, y + dy) > 0 or not point_in_poly(x + dx, y + dy, U) for dx, dy in ((r, 0), (-r, 0), (0, r), (0, -r))):
                continue
            if not _clear_below(S, x, y, r):
                continue
            d = math.hypot(x - c.x, (y - c.y) * 0.6)
            if d < bd:
                bd, best = d, (x, y)
    return best


def _corners(D, k):
    """Los k vértices más «de esquina» de la cubierta (los más lejos del centro) con su normal hacia fuera."""
    c = Vector((sum(p[0] for p in D) / len(D), sum(p[1] for p in D) / len(D)))
    n = len(D)
    out = []
    for i in range(0, n, 2):
        a, b = Vector(D[i]), Vector(D[(i + 1) % n])
        mid = (a + b) / 2
        e = b - a
        nrm = Vector((e.y, -e.x)).normalized()
        out.append(((mid - c).length, (mid.x, mid.y), (nrm.x, nrm.y)))
    out.sort(key=lambda t: -t[0])
    return [(p, nr) for _, p, nr in out[:k]]


# =====================================================================================================================
# Borde: barandilla baja, balizas y cosas bajas del delantal
# =====================================================================================================================
def build_rails(S, M, gaps=()):
    """Barandilla de 0,52 m a 0,25 m del borde, balizas de 0,45 m con luz y cajas bajas (todo <= LOW)."""
    rl = Acc()
    lt = Acc()
    lt2 = Acc()
    D = S.deck
    rail_line = offset_poly(D, -0.25)
    n = len(rail_line)

    def gapped(p):
        return any((Vector(p) - Vector(g[:2])).length < g[2] for g in gaps)

    for i in range(n):
        a, b = Vector(rail_line[i]), Vector(rail_line[(i + 1) % n])
        e = b - a
        L = e.length
        if L < 0.05:
            continue
        k = max(1, round(L / 2.4))
        pts = [a + e * (j / k) for j in range(k + 1)]
        for j in range(k):
            p, q = pts[j], pts[j + 1]
            if gapped(p) or gapped(q):
                continue
            beam(rl, (p.x, p.y, 0.47), (q.x, q.y, 0.47), 0.07, 0.06, 0xd7dbe0, caps=False)
            beam(rl, (p.x, p.y, 0.25), (q.x, q.y, 0.25), 0.035, 0.035, 0x9aa1ab, caps=False)
            # pie de chapa (zócalo) naranja
            beam(rl, (p.x, p.y, 0.05), (q.x, q.y, 0.05), 0.04, 0.1, 0xe0661a, caps=False)
        for j, p in enumerate(pts[:-1] if i < n else pts):
            if gapped(p):
                continue
            beam(rl, (p.x, p.y, 0.0), (p.x, p.y, 0.5), 0.06, 0.06, 0xb8bec8, caps=False)
    # balizas en los vértices de la cubierta
    for i, (x, y) in enumerate(offset_poly(D, -0.55)):
        if gapped((x, y)):
            continue
        rl.add(cyl(0.1, 0.36, 10), 0x3a3f48, TRS((x, y, 0)))
        rl.add(cyl(0.12, 0.04, 10), 0xd7dbe0, TRS((x, y, 0.36)))
        (lt if i % 2 else lt2).add(cyl(0.075, 0.1, 10, z0=0.4), WHITE, TRS((x, y, 0)))
        rl.add(cyl(0.1, 0.02, 10), 0x3a3f48, TRS((x, y, 0.5)))
    # cajas de carga y equipos bajos en el delantal (sin tapar la pista: <= 0,55 m)
    rng = random.Random(14)
    placed = []
    for p in landing_spots(S)[:0]:
        placed.append(p)
    D_in = offset_poly(D, -1.2)
    for i in range(len(D_in)):
        a, b = Vector(D_in[i]), Vector(D_in[(i + 1) % len(D_in)])
        e = b - a
        if e.length < 5:
            continue
        for t in (0.2, 0.5, 0.8):
            if rng.random() < 0.4:
                continue
            p = a + e * t
            if S.track_dist(p.x, p.y) < 1.4 or point_in_poly(p.x, p.y, S.outline) or gapped(p) or _in_hangar(S, p.x, p.y, -0.5):
                continue
            if any((p - q).length < 3.0 for q in placed):
                continue
            placed.append(p)
            yaw = math.atan2(e.y, e.x)
            kind = rng.random()
            if kind < 0.5:
                # pila de cajas (0,5 + 0,25)
                for (ox, oy, s, h, z) in ((0, 0, 0.55, 0.5, 0), (0.6, 0.05, 0.5, 0.45, 0), (0.25, 0.02, 0.4, 0.05, 0.5)):
                    col = [0xd9661f, 0x8a919b, 0x2a5fb8, 0xe8eaee][rng.randrange(4)]
                    Mx = TRS((p.x, p.y, 0), yaw) @ Matrix.Translation((ox, oy, 0))
                    rl.add(cbox(s, s, h, z), col, Mx)
                    rl.add(cbox(s + 0.04, s * 0.2, h * 0.8, z + h * 0.1), 0x3a3f48, Mx)
            elif kind < 0.8:
                # carro de mangueras
                Mx = TRS((p.x, p.y, 0), yaw)
                rl.add(cbox(0.9, 0.5, 0.18, 0.08), 0x5a616c, Mx)
                rl.add(cyl(0.22, 0.4, 12, z0=-0.2), 0xd9661f, Mx @ Matrix.Translation((0, 0, 0.3)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
                for sx in (-0.35, 0.35):
                    rl.add(cyl(0.08, 0.06, 8, z0=-0.03), 0x22252a, Mx @ Matrix.Translation((sx, 0.27, 0.08)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
            else:
                # toma de combustible con baliza
                Mx = TRS((p.x, p.y, 0), yaw)
                rl.add(cbox(0.6, 0.4, 0.42), 0xe8eaee, Mx)
                rl.add(cbox(0.5, 0.42, 0.06, 0.3), 0xf2c014, Mx)
                lt.add(cyl(0.05, 0.06, 8, z0=0.42), WHITE, Mx)
    rl.build('vis_station_rails', M['hull'])
    lt.build('nocast_station_bollard_glow', M['glow_amber'], smooth=0)
    lt2.build('nocast_station_bollard_glow2', M['glow_cyan'], smooth=0)


# =====================================================================================================================
# Lo alto y lejos
# =====================================================================================================================
def pod(acc, accp, S, cx, cy, r, z=-0.4, n=8, rot=math.pi / 8, thick=1.6):
    """Plataforma satélite octogonal (cubierta de paneles, canto y panza)."""
    top = [(cx + r * math.cos(rot + 2 * math.pi * k / n), cy + r * math.sin(rot + 2 * math.pi * k / n)) for k in range(n)]
    # cubierta en paneles de 2 m
    for tri in tess([top]):
        for i, j in _cells_of(tri, PANEL):
            x0, y0 = i * PANEL, j * PANEL
            piece = clip_rect(tri, x0, x0 + PANEL, y0, y0 + PANEL)
            col = shade(DECK_APRON, 0.92 + 0.12 * hsh(i, j, 5.5))
            _fan(accp, piece, z, lambda x, y, c=col: c, lambda x, y, x0=x0, y0=y0: atlas_uv('plate', (x - x0) / PANEL, (y - y0) / PANEL))
    acc.add(lathe([(r * 0.55, z - thick - 0.6), (r * 0.8, z - thick), (r / math.cos(math.pi / n), z - 0.25), (r / math.cos(math.pi / n), z - 0.001)], n, rot + 0, cap0=True, cap1=False),
            lambda i, c, nn: 0xdfe3e8 if c.z > z - 0.3 else 0x8a919b, TRS((0, 0, 0)) @ Matrix.Translation((cx, cy, 0)))


def bridge(acc, accp, glow, a, b, w=2.0, z=-0.4):
    """Pasarela cubierta de rejilla sobre una celosía, con barandilla baja y luces."""
    a, b = Vector((*a, z)), Vector((*b, z))
    e = b - a
    L = e.length
    d = e.normalized()
    n = Vector((-d.y, d.x, 0))
    k = max(1, round(L / PANEL))
    for s in range(k):
        p0 = a + e * (s / k)
        p1 = a + e * ((s + 1) / k)
        q = [p0 - n * w / 2, p1 - n * w / 2, p1 + n * w / 2, p0 + n * w / 2]
        oface(accp, q, 0xb0b6be, (0, 0, 1), [atlas_uv('grate', 0, 0), atlas_uv('grate', 1, 0), atlas_uv('grate', 1, 1), atlas_uv('grate', 0, 1)])
    # canto y panza de la pasarela
    for sg in (-1, 1):
        p0, p1 = a + n * sg * w / 2, b + n * sg * w / 2
        oface(acc, [p0, p1, p1 - Vector((0, 0, 0.3)), p0 - Vector((0, 0, 0.3))], 0xc9ced6, n * sg)
        beam(acc, p0 + Vector((0, 0, 0.47)), p1 + Vector((0, 0, 0.47)), 0.06, 0.06, 0xd7dbe0)
        for s in range(k + 1):
            p = p0.lerp(p1, s / k)
            beam(acc, p, p + Vector((0, 0, 0.5)), 0.05, 0.05, 0xb8bec8)
            if s % 2 == 0:
                glow.add(cyl(0.05, 0.03, 6, z0=0.0), WHITE, TRS(p + Vector((0, 0, 0.5))))
    oface(acc, [a - n * w / 2 - Vector((0, 0, 0.3)), b - n * w / 2 - Vector((0, 0, 0.3)), b + n * w / 2 - Vector((0, 0, 0.3)), a + n * w / 2 - Vector((0, 0, 0.3))], 0x3a4049, (0, 0, -1))
    truss(acc, a - Vector((0, 0, 1.2)), b - Vector((0, 0, 1.2)), 1.0, 0x9aa1ab, bay=1.8, r=0.05)


def build_hangar_tee(S, M):
    """El hangar de la salida: paredes a CLEAR m del contorno (cara de dentro con luces y puertas), cara de fuera con
    chapas y aletas, y el techo (nocast_ceil_hangar: el motor lo quita en la vista aérea) con focos y una grúa puente."""
    H = S.hangar
    if not H:
        return
    wl = Acc()
    wt = Acc()
    ct = Acc()
    dk = Acc()
    ceil = Acc()
    cglow = Acc()
    glow = Acc()
    warm = Acc()
    back = H['back']
    ix0, ix1 = H['inner']
    iyb = H['iyb']
    yf = H['wall_front']
    yr = H['roof_front']
    T = H['T']
    Ht = H['H']
    ylo, yhi = min(iyb, yf), max(iyb, yf)
    # paredes laterales y fondo (cajas gruesas: se ven por dentro, por fuera y por arriba)
    for x0, x1 in ((ix0 - T, ix0), (ix1, ix1 + T)):
        pbox(wt, x0, x1, ylo - (T if back < 0 else 0), yhi + (T if back > 0 else 0), 0, Ht, lambda i, c, n, x0=x0: 0x8f96a0 if abs(n.x) > 0.5 and ((n.x > 0) == (x0 < 0)) else 0xc9ced6)
    yb0, yb1 = (iyb - T, iyb) if back < 0 else (iyb, iyb + T)
    pbox(wt, ix0, ix1, yb0, yb1, 0, Ht, lambda i, c, n: 0x8f96a0 if (n.y * -back) > 0.5 else 0xc9ced6)
    # costillas en la cara de dentro, con tiras de luz entre ellas, y puertas de servicio con luz cálida
    nrib = 5
    for k in range(nrib + 1):
        y = ylo + (yhi - ylo) * k / nrib
        for sx, xw in ((1, ix0), (-1, ix1)):
            dk.add(box(min(xw, xw + sx * 0.35), max(xw, xw + sx * 0.35), y - 0.2, y + 0.2, 0, Ht), 0x4a5059)
            if k < nrib:
                ym = y + (yhi - ylo) / nrib / 2
                oface(glow, [(xw + sx * 0.012, ym - 0.6, 5.6), (xw + sx * 0.012, ym + 0.6, 5.6), (xw + sx * 0.012, ym + 0.6, 5.8), (xw + sx * 0.012, ym - 0.6, 5.8)], WHITE, (sx, 0, 0))
                if k % 2 == 1:
                    # puerta de servicio (marco oscuro y luz)
                    oface(dk, [(xw + sx * 0.01, ym - 0.8, 0), (xw + sx * 0.01, ym + 0.8, 0), (xw + sx * 0.01, ym + 0.8, 2.4), (xw + sx * 0.01, ym - 0.8, 2.4)], 0x23272d, (sx, 0, 0))
                    oface(warm, [(xw + sx * 0.02, ym - 0.6, 0.05), (xw + sx * 0.02, ym + 0.6, 0.05), (xw + sx * 0.02, ym + 0.6, 2.2), (xw + sx * 0.02, ym - 0.6, 2.2)], WHITE, (sx, 0, 0))
                    oface(glow, [(xw + sx * 0.02, ym - 0.8, 2.55), (xw + sx * 0.02, ym + 0.8, 2.55), (xw + sx * 0.02, ym + 0.8, 2.65), (xw + sx * 0.02, ym - 0.8, 2.65)], WHITE, (sx, 0, 0))
    # fondo: gran ventanal (el espacio detrás no se ve: es una sala de control encendida)
    wy = iyb + back * -0.012
    xs = np.linspace(ix0 + 2.0, ix1 - 2.0, 7)
    for a, b in zip(xs, xs[1:]):
        oface(warm, [(a + 0.08, wy, 3.2), (b - 0.08, wy, 3.2), (b - 0.08, wy, 5.0), (a + 0.08, wy, 5.0)], WHITE, (0, -back, 0))
    oface(dk, [(ix0 + 1.8, wy + back * 0.004, 3.0), (ix1 - 1.8, wy + back * 0.004, 3.0), (ix1 - 1.8, wy + back * 0.004, 5.2), (ix0 + 1.8, wy + back * 0.004, 5.2)], 0x23272d, (0, -back, 0))
    # paso de la cámara: franjas de luz en el suelo del fondo no (es cubierta); letrero: banda cian sobre el ventanal
    oface(glow, [(ix0 + 1.8, wy, 5.4), (ix1 - 1.8, wy, 5.4), (ix1 - 1.8, wy, 5.55), (ix0 + 1.8, wy, 5.55)], WHITE, (0, -back, 0))
    # techo: losa con nervios y focos; vuela hasta la boca
    ry0, ry1 = (min(yr, iyb - back * 0 + (T if back > 0 else -T)), max(yr, iyb + (T if back > 0 else -T)))
    rx0, rx1 = ix0 - T - 0.4, ix1 + T + 0.4
    pbox(ct, rx0, rx1, ry0, ry1, Ht, Ht + 0.6, lambda i, c, n: 0x5a616c if n.z < -0.5 else 0xc9ced6, size=3.0)
    # techo: unidades técnicas, rejillas de ventilación y antenas
    rng = random.Random(31)
    for k in range(9):
        gx = rx0 + 1.5 + (rx1 - rx0 - 3) * rng.random()
        gy = ry0 + 1.5 + (ry1 - ry0 - 3) * rng.random()
        sx_, sy_, sz_ = 1.0 + 2.0 * rng.random(), 1.0 + 1.5 * rng.random(), 0.4 + 0.8 * rng.random()
        pbox(ct, gx - sx_ / 2, gx + sx_ / 2, gy - sy_ / 2, gy + sy_ / 2, Ht + 0.6, Ht + 0.6 + sz_, [0xb0b7c0, 0x8a919b, 0xd9661f][k % 3], size=1.5)
    for k in range(3):
        gx = rx0 + 2 + k * (rx1 - rx0 - 4) / 2
        ceil.add(cyl(0.6, 0.3, 12, z0=Ht + 0.6), 0x5a616c, TRS((gx, ry0 + 1.5, 0)))
        rod(ceil, (gx, ry0 + 1.5, Ht + 0.9), (gx, ry0 + 1.5, Ht + 3.5), 0.05, 0xc9ced6, 4)
    nb = 7
    for k in range(nb + 1):
        y = ry0 + (ry1 - ry0) * k / nb
        ceil.add(box(rx0 + 0.3, rx1 - 0.3, y - 0.25, y + 0.25, Ht - 0.8, Ht), 0x4a5059)
        if k < nb:
            ym = y + (ry1 - ry0) / nb / 2
            for xx in np.linspace(ix0 + 1.5, ix1 - 1.5, 4):
                oface(cglow, [(xx - 0.5, ym - 0.35, Ht - 0.012), (xx + 0.5, ym - 0.35, Ht - 0.012), (xx + 0.5, ym + 0.35, Ht - 0.012), (xx - 0.5, ym + 0.35, Ht - 0.012)], WHITE, (0, 0, -1))
    # grúa puente bajo el techo (carro y gancho)
    gy = (ylo + yhi) / 2 + back * 1.5
    ceil.add(box(ix0, ix1, gy - 0.25, gy + 0.25, Ht - 1.5, Ht - 0.9), 0xf2c014)
    ceil.add(box(1.5 + ix0 + (ix1 - ix0) * 0.25, 2.7 + ix0 + (ix1 - ix0) * 0.25, gy - 0.5, gy + 0.5, Ht - 2.0, Ht - 1.5), 0x3a3f48)
    # canto de la boca del techo con tira de luz y aviso
    yedge = yr
    oface(cglow, [(rx0, yedge - back * 0.012, Ht + 0.2), (rx1, yedge - back * 0.012, Ht + 0.2), (rx1, yedge - back * 0.012, Ht + 0.35), (rx0, yedge - back * 0.012, Ht + 0.35)], WHITE, (0, -back, 0))
    # cara de fuera: aletas verticales y unidades técnicas en lo alto de las paredes
    for x0, sx in ((ix0 - T, -1), (ix1 + T, 1)):
        for k in range(6):
            y = ylo + (yhi - ylo) * (k + 0.5) / 6
            wl.add(box(min(x0, x0 + sx * 0.5), max(x0, x0 + sx * 0.5), y - 0.15, y + 0.15, 0.6, Ht - 0.3), 0xb0b7c0)
        for k in range(3):
            y = ylo + (yhi - ylo) * (k + 0.5) / 3
            wl.add(box(min(x0, x0 + sx * 1.6), max(x0, x0 + sx * 1.6), y - 0.9, y + 0.9, 2.0, 3.6), 0x8a919b)
            oface(glow, [(x0 + sx * 1.612, y - 0.6, 2.6), (x0 + sx * 1.612, y + 0.6, 2.6), (x0 + sx * 1.612, y + 0.6, 2.7), (x0 + sx * 1.612, y - 0.6, 2.7)], WHITE, (sx, 0, 0))
    wl.build('nocast_hangar_walls', M['hull'])
    wt.build('nocast_hangar_plates', M['deck'], smooth=0)
    dk.build('nocast_hangar_dark', M['dark'])
    glow.build('nocast_hangar_glow', M['glow_cyan'], smooth=0)
    warm.build('nocast_hangar_windows', M['glow_warm'], smooth=0)
    ceil.build('nocast_ceil_hangar', M['hull'])
    ct.build('nocast_ceil_hangar_plates', M['deck'], smooth=0)
    cglow.build('nocast_ceil_hangar_lights', M['glow_white'], smooth=0)


def build_tower(S, M, x, y):
    """Torre de control: fuste octogonal con tiras de luz, cuello, cabina de ventanales inclinados, techo, mástil y
    baliza roja; un ascensor exterior al lado."""
    st = Acc()
    gl = Acc()
    wm = Acc()
    rd = Acc()
    cy = Acc()
    base = -0.4
    n = 8
    rot = math.pi / 8
    st.add(lathe([(3.6, base - 1.0), (3.2, base), (2.6, base + 0.8), (2.2, base + 1.2), (2.2, 12.5), (3.0, 13.6), (3.7, 14.0)], n, rot, cap0=True, cap1=False),
           lambda i, c, nn: 0xd5d9df if c.z > 1 else 0x8a919b, TRS((x, y, 0)))
    # cabina: banda de ventanales inclinada hacia fuera (vidrio oscuro + paneles de luz)
    zc0, zc1 = 14.0, 16.6
    rr0, rr1 = 3.7, 4.3
    for k in range(n):
        a0 = rot + 2 * math.pi * k / n
        a1 = rot + 2 * math.pi * (k + 1) / n
        p = lambda a, r, z: Vector((x + r * math.cos(a), y + r * math.sin(a), z))
        out = Vector((math.cos((a0 + a1) / 2), math.sin((a0 + a1) / 2), 0))
        oface(st, [p(a0, rr0, zc0), p(a1, rr0, zc0), p(a1, rr1, zc1), p(a0, rr1, zc1)], 0x2a3a52, out)
        for f in range(3):
            t0, t1 = f / 3 + 0.03, (f + 1) / 3 - 0.03
            a, b = a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1
            oface(wm, [p(a, rr0 + 0.08, zc0 + 0.25), p(b, rr0 + 0.08, zc0 + 0.25), p(b, rr1 - 0.0 + 0.02, zc1 - 0.35), p(a, rr1 + 0.02, zc1 - 0.35)], WHITE, out)
    st.add(lathe([(4.3, 16.6), (4.5, 16.8), (4.0, 17.3), (2.6, 17.8), (1.2, 18.1)], n, rot, cap0=False, cap1=True), 0xdfe3e8, TRS((x, y, 0)))
    # tiras de luz verticales en el fuste
    for k in range(4):
        a = rot + 2 * math.pi * (2 * k + 0.5) / n
        c = Vector((x + 2.2 * math.cos(a) * math.cos(math.pi / n), y + 2.2 * math.sin(a) * math.cos(math.pi / n), 0))
        out = Vector((math.cos(a), math.sin(a), 0))
        tg = Vector((-out.y, out.x, 0))
        for z0 in np.arange(1.5, 12.0, 1.2):
            q = c + out * 0.02
            oface(gl, [q - tg * 0.08 + Vector((0, 0, z0)), q + tg * 0.08 + Vector((0, 0, z0)), q + tg * 0.08 + Vector((0, 0, z0 + 0.8)), q - tg * 0.08 + Vector((0, 0, z0 + 0.8))], WHITE, out)
    # mástil, crucetas, cúpula del radar y antenas
    rod(st, (x, y, 18.0), (x, y, 25.0), 0.12, 0xc9ced6, 8)
    for z, w in ((20.0, 1.6), (22.0, 1.1), (23.6, 0.7)):
        beam(st, (x - w, y, z), (x + w, y, z), 0.08, 0.08, 0xc9ced6)
        rd.add(sphere(0.09, 6, 3), RED, TRS((x - w, y, z)))
        rd.add(sphere(0.09, 6, 3), RED, TRS((x + w, y, z)))
    rd.add(sphere(0.25, 10, 5), RED, TRS((x, y, 25.1)))
    st.add(sphere(1.0, 14, 7), 0xf2f4f7, TRS((x + 2.0, y - 1.0, 18.0), scale=(1, 1, 0.8)))
    st.add(cyl(0.55, 0.4, 10), 0x8a919b, TRS((x + 2.0, y - 1.0, 17.3)))
    # ascensor exterior: caja de vidrio en un pozo de celosía
    ex, ey = x + 3.0 * math.cos(rot + math.pi), y + 3.0 * math.sin(rot + math.pi)
    truss(st, (ex, ey, base), (ex, ey, 14.0), 1.1, 0xb0b7c0, bay=1.4, r=0.05)
    cy.add(cbox(0.9, 0.9, 1.6, 6.0), 0x6fd8ff, TRS((ex, ey, 0)))
    st.build('nocast_tower', M['hull'])
    gl.build('nocast_tower_glow', M['glow_cyan'], smooth=0)
    wm.build('nocast_tower_windows', M['glow_warm'], smooth=0)
    rd.build('nocast_tower_beacons', M['glow_red'], smooth=0)
    cy.build('nocast_tower_lift', M['glow_cyan'], smooth=0)


def fallback_ship(acc, gl, M_, s=1.0):
    """Nave de reserva (si ships.py no está): lanzadera de casco en cuña con alas y dos toberas."""
    v = [(-1.2, -3.0, 0.0), (1.2, -3.0, 0.0), (0.0, 3.6, 0.2), (-1.0, -3.0, 1.0), (1.0, -3.0, 1.0), (0.0, 2.6, 0.7)]
    f = [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)]
    S_ = Matrix.Diagonal((s, s, s, 1))
    acc.add((v, f), 0xd8dce2, M_ @ S_)
    acc.add(box(-3.2, 3.2, -2.6, -0.8, 0.25, 0.45), 0xb0b7c0, M_ @ S_)
    acc.add(box(-0.5, 0.5, -2.8, -1.6, 0.9, 2.4), 0xd8dce2, M_ @ S_)
    acc.add(box(-0.6, 0.6, 0.6, 1.8, 0.6, 1.05), 0x2a3a52, M_ @ S_)
    for sx in (-0.6, 0.6):
        acc.add(cyl(0.38, 1.0, 10, z0=0), 0x5a616c, M_ @ S_ @ Matrix.Translation((sx, -3.0, 0.5)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
        gl.add(cyl(0.3, 0.02, 10, z0=0.0), WHITE, M_ @ S_ @ Matrix.Translation((sx, -3.05, 0.5)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    for sx in (-1.6, 1.6):
        acc.add(box(sx - 0.08, sx + 0.08, -1.4, -1.2, -0.6, 0.25), 0x3a3f48, M_ @ S_)


def place_ship(ships, kind, loc, yaw, scale, name):
    """Nave de ships.py (make_fighter/make_shuttle) puesta en loc con rumbo yaw (morro a +Y de Blender). None si no hay."""
    if ships is None:
        return None
    fn = getattr(ships, kind, None)
    if fn is None:
        return None
    try:
        try:
            kw = {'fold': 0.0} if kind == 'make_shuttle' else {}
            ob = fn(name=name, seed=7, coll=CTX['coll'], prefix='nocast_', gear=True, **kw)
        except TypeError:
            ob = fn(coll=CTX['coll'])
        if isinstance(ob, (list, tuple)):
            ob = ob[0]
        if ob is None:
            return None
        if CTX['coll'] not in ob.users_collection:
            for c in list(ob.users_collection):
                c.objects.unlink(ob)
            CTX['coll'].objects.link(ob)
        ob.location = loc
        ob.rotation_euler = (0, 0, yaw)
        ob.scale = (scale, scale, scale)
        ob.parent = CTX['root']
        return ob
    except Exception as e:  # noqa: BLE001
        print('aviso: ships.%s ha fallado (%s): nave de reserva' % (kind, e))
        return None


def build_bay(S, M, x, y, face, ships=None):
    """Bahía de hangar en una plataforma satélite: nave cubierta abierta hacia la pista, con interior iluminado,
    marcas de aterrizaje, grúa pórtico delante y una nave aparcada (ships.py o la de reserva)."""
    st = Acc()
    pl = Acc()
    dk = Acc()
    gl = Acc()
    wm = Acc()
    th = Acc()
    yaw = math.atan2(face[1], face[0])  # la boca mira hacia face
    Mb = TRS((x, y, 0), yaw - math.pi / 2)   # local: +Y = boca, X = ancho
    W, D_, H = 16.0, 14.0, 8.5
    z0 = -0.4
    # suelo de la bahía (paneles) y franjas de la boca
    for i in range(8):
        for j in range(7):
            x0, x1 = -W / 2 + i * 2, -W / 2 + (i + 1) * 2
            y0, y1 = -D_ / 2 + j * 2, -D_ / 2 + (j + 1) * 2
            pts = [Mb @ Vector((x0, y0, z0)), Mb @ Vector((x1, y0, z0)), Mb @ Vector((x1, y1, z0)), Mb @ Vector((x0, y1, z0))]
            col = shade(0x7c848e, 0.92 + 0.12 * hsh(i, j, 2.2))
            oface(pl, pts, col, (0, 0, 1), [atlas_uv('plate', 0, 0), atlas_uv('plate', 1, 0), atlas_uv('plate', 1, 1), atlas_uv('plate', 0, 1)])
    # paredes (cajas) y techo
    T = 0.7
    for xa, xb in ((-W / 2 - T, -W / 2), (W / 2, W / 2 + T)):
        pbox(pl, xa, xb, -D_ / 2 - T, D_ / 2, z0, H, lambda i, c, n, xa=xa: 0x7d848e if i in (4, 5) and ((i == 4) == (xa < 0)) else 0xd2d6dc, Mb)
    pbox(pl, -W / 2, W / 2, -D_ / 2 - T, -D_ / 2, z0, H, lambda i, c, n: 0x7d848e if i == 3 else 0xd2d6dc, Mb)
    pbox(pl, -W / 2 - T - 0.3, W / 2 + T + 0.3, -D_ / 2 - T - 0.3, D_ / 2 + 0.5, H, H + 0.9, lambda i, c, n: 0x5a616c if i == 1 else 0xd2d6dc, Mb, 3.0)
    rng = random.Random(41)
    for k in range(7):
        gx, gy = (rng.random() - 0.5) * (W - 3), (rng.random() - 0.5) * (D_ - 3)
        a_, b_, h_ = 1 + 2 * rng.random(), 1 + 1.5 * rng.random(), 0.4 + 0.9 * rng.random()
        pbox(pl, gx - a_ / 2, gx + a_ / 2, gy - b_ / 2, gy + b_ / 2, H + 0.9, H + 0.9 + h_, [0xb0b7c0, 0x8a919b, 0xe0661a][k % 3], Mb, 1.5)
    # aletas y unidades en los costados exteriores
    for sx in (-1, 1):
        xo = sx * (W / 2 + T)
        for k in range(5):
            yy = -D_ / 2 + 1.5 + k * (D_ - 3) / 4
            st.add(box(min(xo, xo + sx * 0.45), max(xo, xo + sx * 0.45), yy - 0.15, yy + 0.15, z0 + 0.5, H - 0.3), 0xb0b7c0, Mb)
    # marco de la boca con franjas de aviso
    for sx in (-1, 1):
        xa = sx * W / 2
        q = [Mb @ Vector((xa - sx * 0.0, D_ / 2 + 0.012, z0)), Mb @ Vector((xa - sx * 0.6, D_ / 2 + 0.012, z0)),
             Mb @ Vector((xa - sx * 0.6, D_ / 2 + 0.012, H)), Mb @ Vector((xa, D_ / 2 + 0.012, H))]
        oface(pl, q, WHITE, Mb.to_3x3() @ Vector((0, 1, 0)), [atlas_uv('hazard', 0, 0), atlas_uv('hazard', 0.15, 0), atlas_uv('hazard', 0.15, 2.0 / 4 * 1.0), atlas_uv('hazard', 0, 0.5)])
    q = [Mb @ Vector((-W / 2, D_ / 2 + 0.512, H - 0.5)), Mb @ Vector((W / 2, D_ / 2 + 0.512, H - 0.5)), Mb @ Vector((W / 2, D_ / 2 + 0.512, H + 0.6)), Mb @ Vector((-W / 2, D_ / 2 + 0.512, H + 0.6))]
    oface(dk, q, 0x30353c, Mb.to_3x3() @ Vector((0, 1, 0)))
    for k in range(6):
        xx = -W / 2 + 1.5 + k * (W - 3) / 5
        q = [Mb @ Vector((xx - 0.5, D_ / 2 + 0.52, H - 0.1)), Mb @ Vector((xx + 0.5, D_ / 2 + 0.52, H - 0.1)), Mb @ Vector((xx + 0.5, D_ / 2 + 0.52, H + 0.1)), Mb @ Vector((xx - 0.5, D_ / 2 + 0.52, H + 0.1))]
        oface(gl, q, WHITE, Mb.to_3x3() @ Vector((0, 1, 0)))
    # interior: tiras de luz en el techo, ventanal de control al fondo, marcas de aterrizaje
    for k in range(5):
        yy = -D_ / 2 + 1.5 + k * (D_ - 3) / 4
        for xx in (-4.5, 0, 4.5):
            q = [Mb @ Vector((xx - 1.2, yy - 0.2, H - 0.012)), Mb @ Vector((xx + 1.2, yy - 0.2, H - 0.012)), Mb @ Vector((xx + 1.2, yy + 0.2, H - 0.012)), Mb @ Vector((xx - 1.2, yy + 0.2, H - 0.012))]
            oface(gl, q, WHITE, (0, 0, -1))
    for k in range(5):
        xx = -6 + k * 3
        q = [Mb @ Vector((xx - 1.2, -D_ / 2 + 0.012, 4.0)), Mb @ Vector((xx + 1.2, -D_ / 2 + 0.012, 4.0)), Mb @ Vector((xx + 1.2, -D_ / 2 + 0.012, 5.6)), Mb @ Vector((xx - 1.2, -D_ / 2 + 0.012, 5.6))]
        oface(wm, q, WHITE, Mb.to_3x3() @ Vector((0, 1, 0)))
    for r0, r1 in ((3.6, 3.8), (5.0, 5.1)):
        for k in range(48):
            a0, a1 = 2 * math.pi * k / 48, 2 * math.pi * (k + 1) / 48
            q = [Mb @ Vector((r0 * math.cos(a0), r0 * math.sin(a0), z0 + 0.012)), Mb @ Vector((r0 * math.cos(a1), r0 * math.sin(a1), z0 + 0.012)),
                 Mb @ Vector((r1 * math.cos(a1), r1 * math.sin(a1), z0 + 0.012)), Mb @ Vector((r1 * math.cos(a0), r1 * math.sin(a0), z0 + 0.012))]
            oface(dk, q, 0xf2c014, (0, 0, 1))
    # nave aparcada
    ob = place_ship(ships, 'make_fighter', Mb @ Vector((0, 0.5, z0 + 1.6)), yaw, 1.0, 'bay_ship')
    if ob is None:
        fallback_ship(st, th, Mb @ Matrix.Translation((0, 0.5, z0 + 0.6)), 1.0)
    # grúa pórtico delante de la boca
    for sx in (-1, 1):
        p = Mb @ Vector((sx * (W / 2 + 1.2), D_ / 2 + 3.5, z0))
        beam(st, p, p + Vector((0, 0, 11.0)), 0.5, 0.5, 0xf2c014)
    a = Mb @ Vector((-(W / 2 + 1.6), D_ / 2 + 3.5, z0 + 11.0))
    b = Mb @ Vector(((W / 2 + 1.6), D_ / 2 + 3.5, z0 + 11.0))
    truss(st, a, b, 0.9, 0xf2c014, bay=1.5, r=0.06)
    c = Mb @ Vector((2.5, D_ / 2 + 3.5, z0 + 10.2))
    st.add(cbox(1.4, 1.2, 0.8), 0x3a3f48, TRS(c, yaw))
    rod(dk, c, c - Vector((0, 0, 4.5)), 0.03, 0x22252a, 4)
    st.add(cbox(0.6, 0.6, 0.5, -0.5), 0xd9661f, TRS(c - Vector((0, 0, 4.5)), yaw))
    st.build('nocast_bay', M['hull'])
    pl.build('nocast_bay_floor', M['deck'], smooth=0)
    dk.build('nocast_bay_dark', M['paint'], smooth=0)
    gl.build('nocast_bay_lights', M['glow_white'], smooth=0)
    wm.build('nocast_bay_windows', M['glow_warm'], smooth=0)
    th.build('nocast_bay_ship_glow', M['glow_blue'], smooth=0)


def build_habitat(S, M, x, y, sun):
    """Módulos habitables: nudo esférico con tres cilindros tumbados (filas de ventanas), una torre de literas con
    cúpula, una parabólica y un ala de paneles solares hacia fuera."""
    st = Acc()
    wm = Acc()
    gl = Acc()
    sol = Acc()
    z = 2.4
    st.add(sphere(2.6, 16, 8), 0xdfe3e8, TRS((x, y, z)))
    dirs = [0.0, 2.1, 4.2]
    for k, a in enumerate(dirs):
        d = Vector((math.cos(a), math.sin(a), 0))
        p0 = Vector((x, y, z)) + d * 2.0
        p1 = p0 + d * 9.0
        Mm, L = aim(p0, p1)
        st.add(lathe([(1.4, 0.0), (1.9, 0.6), (1.9, L - 0.8), (1.6, L - 0.2), (0.9, L)], 16), lambda i, c, n: 0xe3e6ea, Mm)
        for b in np.arange(1.2, L - 0.8, 1.8):
            st.add(lathe([(1.97, b), (1.97, b + 0.25)], 16, cap0=False, cap1=False), 0x8a919b, Mm)
        # ventanas: dos filas a los lados
        for side in (-1, 1):
            for b in np.arange(1.6, L - 1.2, 0.9):
                ang = side * 0.55 + (math.pi / 2 if True else 0)
                nrm = Mm.to_3x3() @ Vector((math.cos(ang), math.sin(ang), 0))
                c = Mm @ Vector((1.92 * math.cos(ang), 1.92 * math.sin(ang), b))
                tz = Mm.to_3x3() @ Vector((0, 0, 1))
                tg = nrm.cross(tz).normalized()
                q = [c - tz * 0.28 - tg * 0.18, c + tz * 0.28 - tg * 0.18, c + tz * 0.28 + tg * 0.18, c - tz * 0.28 + tg * 0.18]
                oface(wm, q, WHITE, nrm)
        gl.add(cyl(0.7, 0.03, 12, z0=L + 0.0), WHITE, Mm)
    # torre de literas con cúpula
    st.add(lathe([(2.0, 0.0), (2.0, 7.5), (1.6, 8.6), (0.8, 9.2), (0.0, 9.4)], 16), 0xd2d6dc, TRS((x, y, z + 1.6)))
    for zz in np.arange(z + 2.6, z + 8.2, 1.1):
        for k in range(10):
            a = 2 * math.pi * k / 10
            c = Vector((x + 2.02 * math.cos(a), y + 2.02 * math.sin(a), zz))
            nrm = Vector((math.cos(a), math.sin(a), 0))
            tg = Vector((-nrm.y, nrm.x, 0))
            oface(wm, [c - tg * 0.25, c + tg * 0.25, c + tg * 0.25 + Vector((0, 0, 0.4)), c - tg * 0.25 + Vector((0, 0, 0.4))], WHITE, nrm)
    # parabólica en un mástil
    dx, dy = x + 4.5, y + 4.0
    rod(st, (dx, dy, -0.4), (dx, dy, 5.0), 0.2, 0xb0b7c0, 8)
    dish(st, (dx, dy, 5.4), Vector((0.5, 0.3, 0.8)), 2.6)
    # piernas a la plataforma
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        beam(st, (x + 2.0 * math.cos(a), y + 2.0 * math.sin(a), z - 1.6), (x + 3.0 * math.cos(a), y + 3.0 * math.sin(a), -0.4), 0.3, 0.3, 0x8a919b)
    st.build('nocast_habitat', M['hull'])
    wm.build('nocast_habitat_windows', M['glow_warm'], smooth=0)
    gl.build('nocast_habitat_glow', M['glow_cyan'], smooth=0)


def dish(acc, c, d, R, n=20):
    """Parabólica (casquete con espesor) mirando hacia d, con bocina en trípode."""
    d = Vector(d).normalized()
    Mm, _ = aim(Vector(c), Vector(c) + d)
    m = 5
    prof_in = [(R * k / m, 0.25 * R * (k / m) ** 2) for k in range(m + 1)]
    # cara cóncava (dentro, mira hacia d) y cara convexa (fuera): un perfil cerrado
    prof = [(0.0, -0.15)] + [(r, z - 0.15 - 0.05 * (1 - r / R)) for r, z in prof_in[1:]] + [(r, z) for r, z in reversed(prof_in)]
    prof[-1] = (0.0, 0.0)
    # lathe con perfil que sube por fuera y vuelve por dentro: las caras de dentro miran hacia el eje (+Z)
    acc.add(lathe(prof, n, cap0=False, cap1=False), lambda i, cc, nn: 0xeef0f3 if nn.dot(d) > 0 else 0xa7aeb8, Mm)
    for k in range(3):
        a = 2 * math.pi * k / 3
        p0 = Mm @ Vector((R * 0.85 * math.cos(a), R * 0.85 * math.sin(a), 0.25 * R * 0.72))
        rod(acc, p0, Mm @ Vector((0, 0, R * 0.75)), 0.04, 0x9aa1ab, 4)
    acc.add(cyl(0.18, 0.5, 8, z0=R * 0.7), 0x5a616c, Mm)


def build_comms(S, M, x, y):
    """Plataforma de comunicaciones: gran parabólica en horquilla y un radar que gira (anim_orbit_radar)."""
    st = Acc()
    rd = Acc()
    st.add(cyl(1.6, 2.0, 12, z0=-0.4, r1=1.2), 0xb0b7c0, TRS((x, y, 0)))
    st.add(cyl(1.3, 0.8, 12, z0=1.6), 0x8a919b, TRS((x, y, 0)))
    for sx in (-1, 1):
        beam(st, (x + sx * 1.0, y, 2.2), (x + sx * 1.0, y, 5.5), 0.35, 0.6, 0xd2d6dc)
    dish(st, (x, y, 5.6), Vector((-0.35, 0.45, 0.82)), 5.5, 24)
    rd.add(sphere(0.18, 6, 3), RED, TRS((x, y, 9.3)))
    st.build('nocast_comms', M['hull'])
    rd.build('nocast_comms_beacon', M['glow_red'], smooth=0)
    # radar que gira: pivote en su eje (vertical), barra con panel
    rx, ry = x + 4.5, y - 3.0
    base = Acc()
    rod(base, (rx, ry, -0.4), (rx, ry, 6.0), 0.18, 0xb0b7c0, 8)
    base.add(cyl(0.45, 0.4, 10, z0=6.0), 0x5a616c, TRS((rx, ry, 0)))
    base.build('nocast_radar_mast', M['hull'])
    rad = Acc()
    rad.add(box(-3.0, 3.0, -0.12, 0.12, 0.0, 1.1), lambda i, c, n: 0xe8eaee if n.y < 0 else 0x6a717b, TRS((0, 0, 0.55)))
    rad.add(box(-0.25, 0.25, -0.2, 0.6, 0.0, 0.6), 0x3a3f48, Matrix.Identity(4))
    ob = rad.build('nocast_anim_orbit_radar', M['hull'], origin=(0, 0, 0))
    if ob:
        ob.location = (rx, ry, 6.4)
        ob['orbit_speed'] = 0.9


def build_solar(S, M, root, sun, length=30.0, side=-1, z=-1.0):
    """Ala de paneles solares: brazo de celosía desde el punto root hacia fuera, con pares de paneles al sol."""
    st = Acc()
    sp = Acc()
    rx, ry = root
    d = Vector((side, 0.0, 0.0))
    a = Vector((rx, ry, z))
    b = a + d * length
    truss(st, a, b, 1.0, 0xc9ced6, bay=2.0, r=0.06)
    # junta giratoria
    st.add(cyl(0.9, 1.2, 14), 0x8a919b, aim(a + d * 1.0, a + d * 2.2)[0])
    sunv = Vector(sun).normalized()
    # los paneles giran alrededor del brazo (x) para mirar al sol
    tilt = math.atan2(-sunv.y, sunv.z)
    pw, ph = 4.6, 7.0
    k = 0
    t = 4.0
    while t + pw <= length:
        for sg in (-1, 1):
            cx = rx + side * (t + pw / 2)
            Mx = TRS((cx, ry, z)) @ Matrix.Rotation(tilt, 4, 'X')
            y0, y1 = (0.7, 0.7 + ph) if sg > 0 else (-0.7 - ph, -0.7)
            q = [Mx @ Vector((-pw / 2, y0, 0)), Mx @ Vector((pw / 2, y0, 0)), Mx @ Vector((pw / 2, y1, 0)), Mx @ Vector((-pw / 2, y1, 0))]
            n_up = Mx.to_3x3() @ Vector((0, 0, 1))
            uvs = [atlas_uv('solar', 0, 0), atlas_uv('solar', 1, 0), atlas_uv('solar', 1, 1), atlas_uv('solar', 0, 1)]
            oface(sp, q, WHITE, n_up, uvs)
            # dorso y canto (un marco de chapa: la cara de las células va 1 cm por encima)
            qb = [p - n_up * 0.06 for p in q]
            oface(st, qb, 0x9aa1ab, -n_up)
            for p0, p1 in zip(q, q[1:] + q[:1]):
                out = (p1 - p0).cross(n_up).normalized()
                ctr = sum(q, Vector()) / 4
                if out.dot((p0 + p1) / 2 - ctr) < 0:
                    out = -out
                oface(st, [p0 + n_up * 0.0, p1, p1 - n_up * 0.06, p0 - n_up * 0.06], 0xb0b7c0, out)
            rod(st, Mx @ Vector((0, 0.0, 0)), Mx @ Vector((0, 0.7 * sg, 0)), 0.06, 0x8a919b, 4)
        t += pw + 0.5
        k += 1
    st.build('nocast_solar_%s' % ('w' if side < 0 else 'e'), M['hull'])
    sp.build('nocast_solar_cells_%s' % ('w' if side < 0 else 'e'), M['deck'], smooth=0)


def build_docking(S, M, start, direction, length, ships=None, tag='n'):
    """Brazo de atraque: celosía con pasillo cilíndrico hasta un collarín con luces, y una lanzadera atracada."""
    st = Acc()
    gl = Acc()
    wm = Acc()
    th = Acc()
    d = Vector((*direction, 0)).normalized()
    a = Vector((*start, -1.4))
    b = a + d * length
    truss(st, a - Vector((0, 0, 1.0)), b - Vector((0, 0, 1.0)), 1.2, 0xb0b7c0, bay=2.0, r=0.06)
    Mt, L = aim(a, b)
    st.add(lathe([(0.9, 0.0), (0.9, L)], 14, cap0=False, cap1=False), 0xdfe3e8, Mt)
    for s in np.arange(1.0, L, 2.0):
        st.add(lathe([(0.98, s), (0.98, s + 0.2)], 14, cap0=False, cap1=False), 0x8a919b, Mt)
        nrm = Mt.to_3x3() @ Vector((1, 0, 0))
        c = Mt @ Vector((0.93, 0, s + 1.0))
        tz = Mt.to_3x3() @ Vector((0, 0, 1))
        tg = Mt.to_3x3() @ Vector((0, 1, 0))
        oface(wm, [c - tz * 0.4 - tg * 0.15, c + tz * 0.4 - tg * 0.15, c + tz * 0.4 + tg * 0.15, c - tz * 0.4 + tg * 0.15], WHITE, nrm)
        oface(wm, [p - nrm * 1.86 for p in (c - tz * 0.4 - tg * 0.15, c + tz * 0.4 - tg * 0.15, c + tz * 0.4 + tg * 0.15, c - tz * 0.4 + tg * 0.15)], WHITE, -nrm)
    # collarín
    st.add(lathe([(0.9, L), (1.8, L + 0.2), (1.8, L + 1.0), (1.3, L + 1.3)], 20, cap0=False, cap1=True), 0xc9ced6, Mt)
    gl.add(lathe([(1.83, L + 0.45), (1.83, L + 0.7)], 20, cap0=False, cap1=False), WHITE, Mt)
    # nave atracada: morro hacia fuera
    tip = Mt @ Vector((0, 0, L + 1.3))
    yaw = math.atan2(d.y, d.x) - math.pi / 2
    ob = place_ship(ships, 'make_shuttle', tip + d * 4.0 - Vector((0, 0, 1.2)), yaw, 1.0, 'docked_ship_%s' % tag)
    if ob is None:
        fallback_ship(st, th, TRS(tip + d * 3.6 - Vector((0, 0, 0.5)), yaw), 1.0)
    st.build('nocast_dock_%s' % tag, M['hull'])
    gl.build('nocast_dock_%s_glow' % tag, M['glow_cyan'], smooth=0)
    wm.build('nocast_dock_%s_windows' % tag, M['glow_warm'], smooth=0)
    th.build('nocast_dock_%s_ship_glow' % tag, M['glow_blue'], smooth=0)


def build_ring(S, M, c, R=26.0, tilt=0.5):
    """Anillo habitable que gira a lo lejos (anim_orbit_ring): toro con módulos, radios y buje con ventanas."""
    st = Acc()
    wm = Acc()
    n = 48
    st.add(torus(R, 1.7, n, 10), 0xd8dce2)
    for k in range(n):
        if k % 2:
            continue
        a = 2 * math.pi * k / n
        Mk = Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((R, 0, 0))
        st.add(box(-2.1, 2.1, -1.0, 1.0, -2.0, 2.0), 0xc4c9d0, Mk)
        for zz in (-0.9, 0.0, 0.9):
            q = [Mk @ Vector((2.12, -0.6, zz - 0.25)), Mk @ Vector((2.12, 0.6, zz - 0.25)), Mk @ Vector((2.12, 0.6, zz + 0.25)), Mk @ Vector((2.12, -0.6, zz + 0.25))]
            oface(wm, q, WHITE, Mk.to_3x3() @ Vector((1, 0, 0)))
    for k in range(4):
        a = 2 * math.pi * k / 4 + math.pi / 4
        p1 = Vector((R * math.cos(a), R * math.sin(a), 0)) * 0.94
        rod(st, (0, 0, 0), p1, 0.7, 0xb0b7c0, 8)
    st.add(cyl(3.5, 6.0, 20, z0=-3.0), 0xdfe3e8)
    st.add(cyl(1.2, 16.0, 12, z0=-8.0), 0x9aa1ab)
    for zz in (-2.0, 0.0, 2.0):
        for k in range(16):
            a = 2 * math.pi * k / 16
            c_ = Vector((3.52 * math.cos(a), 3.52 * math.sin(a), zz))
            nrm = Vector((math.cos(a), math.sin(a), 0))
            tg = Vector((-nrm.y, nrm.x, 0))
            oface(wm, [c_ - tg * 0.3 - Vector((0, 0, 0.3)), c_ + tg * 0.3 - Vector((0, 0, 0.3)), c_ + tg * 0.3 + Vector((0, 0, 0.3)), c_ - tg * 0.3 + Vector((0, 0, 0.3))], WHITE, nrm)
    piv = bpy.data.objects.new('nocast_anim_orbit_ring', None)
    CTX['coll'].objects.link(piv)
    piv.parent = CTX['root']
    piv.location = c
    piv.rotation_euler = (math.pi / 2 - tilt, 0.0, 0.35)
    piv['orbit_speed'] = 0.06
    st.build('nocast_ring_hull', M['hull'], parent=piv)
    wm.build('nocast_ring_windows', M['glow_warm'], parent=piv, smooth=0)


def build_drone(S, M, x, y, z):
    """Dron de mantenimiento flotando (anim_bob_drone)."""
    acc = Acc()
    gl = Acc()
    acc.add(sphere(0.6, 12, 6), 0xe8eaee)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        rod(acc, (0, 0, 0), (1.1 * math.cos(a), 1.1 * math.sin(a), 0), 0.06, 0x8a919b, 4)
        acc.add(cyl(0.35, 0.12, 10, z0=-0.06), 0x3a3f48, TRS((1.1 * math.cos(a), 1.1 * math.sin(a), 0)))
    gl.add(sphere(0.15, 8, 4), WHITE, TRS((0.5, 0, 0)))
    piv = bpy.data.objects.new('nocast_anim_bob_drone', None)
    CTX['coll'].objects.link(piv)
    piv.parent = CTX['root']
    piv.location = (x, y, z)
    piv['bob_amp'] = 0.5
    piv['bob_period'] = 5.0
    acc.build('nocast_drone_body', M['hull'], parent=piv)
    gl.build('nocast_drone_eye', M['glow_cyan'], parent=piv, smooth=0)


# =====================================================================================================================
# Todo junto
# =====================================================================================================================
def build_station(S, M, ships=None, sun=(-0.6, 0.35, 0.45)):
    """Construye la estación entera. Devuelve el informe de piezas lejos/cerca (comprobación de CLEAR)."""
    build_deck(S, M)
    build_paint(S, M)
    build_edge(S, M)
    build_under(S, M)
    build_hangar_tee(S, M)
    x0, x1, y0, y1 = S.dbox
    cx, cy = S.deck_center()
    st = Acc()
    pl = Acc()
    gl = Acc()
    gaps = []
    # plataformas satélite y sus pasarelas (lo alto va ahí, lejos de la pista)
    # Desde la salida (cámara 3,5 m detrás de la bola mirando a +Y, campo vertical de 55 grados) el cielo de delante
    # queda libre para el Sol (arriba a la izquierda), el gigante anillado y la Tierra (a la derecha): lo alto va a
    # los lados y detrás (acimut de más de ~40 grados desde la salida).
    pods = {
        'tower': (x0 - 11.0, cy - 6.0, 7.0),
        'bay': (x1 + 14.0, cy - 14.0, 11.5),
        'habitat': (x0 - 13.0, y0 + 4.0, 8.0),
        'comms': (x1 + 12.0, y0 - 6.0, 6.0),
    }
    report = []
    for name, (px, py, r) in pods.items():
        pod(st, pl, S, px, py, r)
        # pasarela hasta el borde de la cubierta, por el camino más corto
        best = None
        D = S.deck
        for i in range(len(D)):
            a, b = Vector(D[i]), Vector(D[(i + 1) % len(D)])
            e = b - a
            t = max(0.1, min(0.9, (Vector((px, py)) - a).dot(e) / e.length_squared))
            q = a + e * t
            dist = (q - Vector((px, py))).length
            if best is None or dist < best[0]:
                best = (dist, q)
        q = best[1]
        dv = (Vector((px, py)) - q).normalized()
        pr = Vector((px, py)) - dv * (r * 0.9)
        bridge(st, pl, gl, (q.x, q.y), (pr.x, pr.y), 2.0, -0.4)
        gaps.append((q.x, q.y, 1.4))
        report.append((name, round(S.track_dist(px, py) - r, 2)))
    build_rails(S, M, gaps)
    st.build('nocast_pods', M['hull'])
    pl.build('nocast_pods_deck', M['deck'], smooth=0)
    gl.build('nocast_pods_glow', M['glow_amber'], smooth=0)
    px, py, _ = pods['tower']
    build_tower(S, M, px, py)
    px, py, _ = pods['bay']
    build_bay(S, M, px, py, (-1.0, 0.0), ships)
    px, py, _ = pods['habitat']
    build_habitat(S, M, px, py, sun)
    px, py, _ = pods['comms']
    build_comms(S, M, px, py)
    # alas solares a los lados (desde las plataformas de la torre y de la bahía, hacia fuera)
    build_solar(S, M, (pods['habitat'][0] - 6.0, pods['habitat'][1] - 6.0), sun, 34.0, -1, -1.2)
    build_solar(S, M, (pods['bay'][0] + 8.0, pods['bay'][1] - 12.0), sun, 30.0, 1, -1.2)
    # brazos de atraque por delante (más allá del hoyo)
    front = 1 if S.tee[1] < cy else -1
    yf = y1 if front > 0 else y0
    # en las esquinas de delante, abiertos hacia fuera: las naves atracadas no tapan el fondo desde la salida
    build_docking(S, M, (x0 + 6.0, yf - 1.5 * front), (-0.75, front), 18.0, ships, 'n')
    build_docking(S, M, (x1 - 6.0, yf - 1.5 * front), (0.45, front), 13.0, ships, 'e')
    # anillo habitable a lo lejos, por delante y a la derecha; dron de mantenimiento junto a la bahía
    build_ring(S, M, (cx + 110.0, yf + front * 20.0, 12.0), 26.0)
    build_drone(S, M, x1 + 4.0, cy - 9.0, 5.5)
    return report
