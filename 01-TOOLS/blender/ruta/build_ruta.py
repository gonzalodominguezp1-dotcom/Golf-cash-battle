# Modelo visual de 'La Ruta de las Cascadas' (tema cascadas), hecho con bpy.
#
# Lee layout.json (lo vuelca export_layout.mjs desde courses.js: la física manda) y construye todo el escenario: el
# suelo de cada zona a su altura (levels y el embudo del hoyo), los cantiles, el agua del río y del barranco, los
# muros y pretiles, la cueva tras la cortina de agua, las dos grandes cascadas, el templo, el pinar y las montañas.
# El motor pone lo que mueve la física (rampas, setas, molino, tobogán, troncos móviles, arena, hielo) y el hoyo.
#
# Uso (bpy 5.x como módulo o dentro de Blender; necesita shapely 2.1+):
#   python3 01-TOOLS/blender/ruta/build_ruta.py [--layout x.json] [--glb out.glb] [--blend out.blend]
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
# Nombres de nodo: vis_ (normal), nocast_ (sin sombra), nocast_floor_field (suelo), *anim_water_fall* (cae),
# *anim_water* (corre). Todo el suelo jugable va en una sola malla, sin capas superpuestas (no parpadea).
import argparse
import json
import math
import os
import random
import sys

import bpy  # antes que bmesh/mathutils
import bmesh
import shapely
from mathutils import Matrix, Vector
from shapely.geometry import Point, Polygon, box as sbox
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
TMP = os.path.join(HERE, '.tmp')
CUP_R = 0.24
WALL_HALF = 0.15
BOTTOM = -5.0  # el valle al pie de la montaña
GORGE_DEPTH = 1.7


def lin(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch((c >> 16) & 255), ch((c >> 8) & 255), ch(c & 255), 1.0)


def shade(c, k):
    return (c[0] * k, c[1] * k, c[2] * k, c[3])


def G(x, z, h=0.0):
    """Punto del juego (x, z, altura) -> Vector de Blender."""
    return Vector((x, -z, h))


# ---------- acumulador de mallas (color por esquina, sombreado plano) ----------
class Acc:
    def __init__(self):
        self.v, self.f, self.c, self.uv = [], [], [], []

    def face(self, pts, col, uvs=None):
        base = len(self.v)
        self.v.extend(Vector(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.c.append(col if isinstance(col, list) else [col] * len(pts))
        self.uv.append(uvs)

    def mesh(self, verts, faces, color, M=None):
        M = M or Matrix.Identity(4)
        V = [M @ Vector(v) for v in verts]
        for i, f in enumerate(faces):
            pts = [V[k] for k in f]
            ctr = sum(pts, Vector()) / len(pts)
            nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            nrm = nrm.normalized() if nrm.length > 1e-12 else Vector((0, 0, 1))
            col = color(i, ctr, nrm, pts) if callable(color) else color
            self.face(pts, col)

    def __len__(self):
        return len(self.f)

    def build(self, name, mat, smooth=False, origin=(0.0, 0.0, 0.0)):
        o = Vector(origin)
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v - o) for v in self.v], [], [list(f) for f in self.f])
        attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        for poly, cols in zip(me.polygons, self.c):
            for li, col in zip(poly.loop_indices, cols):
                attr.data[li].color = col
        if any(self.uv):
            uv = me.uv_layers.new(name='UVMap')
            for poly, uvs in zip(me.polygons, self.uv):
                for j, li in enumerate(poly.loop_indices):
                    uv.data[li].uv = uvs[j] if uvs else (0.5, 0.5)
        me.color_attributes.active_color = attr
        for p in me.polygons:
            p.use_smooth = smooth
        me.materials.append(mat)
        me.validate()
        ob = bpy.data.objects.new(name, me)
        COLL.objects.link(ob)
        ob.parent = ROOT_OB
        ob.location = o
        return ob


# ---------- primitivas ----------
def prism(n, r0, r1, h, z0=0.0, cap=True, rot=0.0):
    v, f = [], []
    for k in range(n):
        a = rot + 2 * math.pi * k / n
        v.append((r0 * math.cos(a), r0 * math.sin(a), z0))
    for k in range(n):
        a = rot + 2 * math.pi * k / n
        v.append((r1 * math.cos(a), r1 * math.sin(a), z0 + h))
    for k in range(n):
        f.append((k, (k + 1) % n, n + (k + 1) % n, n + k))
    if cap:
        f.append(tuple(range(n, 2 * n)))
        f.append(tuple(range(n - 1, -1, -1)))
    return v, f


def box(x0, x1, y0, y1, z0, z1):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


_ICO = {}


def ico(sub=1):
    if sub not in _ICO:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        _ICO[sub] = ([tuple(v.co) for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces])
        bm.free()
    return _ICO[sub]


def TRS(loc, rot_z=0.0, scale=1.0, tilt=(0.0, 0.0)):
    s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    return (Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Rotation(tilt[0], 4, 'X')
            @ Matrix.Rotation(tilt[1], 4, 'Y') @ Matrix.Diagonal((*s, 1)))


def jit(rng, c, a=0.06):
    k = 1 + (rng.random() - 0.5) * 2 * a
    return shade(c, k)


def pick(rng, hexes):
    return lin(rng.choice(hexes))

# ---------- texturas generadas ----------
def make_image(name, w, h, px):
    """px(u, v) -> (r, g, b, a) en 0..1 (sRGB). Se guarda como PNG y se empaqueta en el glb."""
    img = bpy.data.images.new(name, w, h, alpha=True)
    buf = []
    for j in range(h):
        for i in range(w):
            buf.extend(px((i + 0.5) / w, (j + 0.5) / h))
    img.pixels = buf
    path = os.path.join(TMP, name + '.png')
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def streak_tex(name, base, alpha=(0.55, 0.9), seed=1, fade=None):
    """Franjas verticales (para el agua que cae y los haces de luz). fade(v) -> factor de alfa a lo alto."""
    rng = random.Random(seed)
    cols = [rng.random() for _ in range(32)]
    r, g, b, _ = [((base >> s) & 255) / 255 for s in (16, 8, 0)] + [1]

    def px(u, v):
        k = cols[int(u * 32) % 32]
        n = 0.5 + 0.5 * math.sin(v * math.pi * 2 * 3 + k * 9)
        a = alpha[0] + (alpha[1] - alpha[0]) * (0.6 * k + 0.4 * n)
        if fade:
            a *= fade(v)
        w = 0.82 + 0.18 * k
        return (min(1, r * w + 0.1 * n), min(1, g * w + 0.1 * n), min(1, b * w + 0.1 * n), a)
    return make_image(name, 32, 128, px)


# ---------- materiales ----------
def mat_vc(name, rough=0.85, metal=0.0, double=False, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit is not None:
        bsdf.inputs['Emission Color'].default_value = lin(emit)
        bsdf.inputs['Emission Strength'].default_value = strength
    m.use_backface_culling = not double
    return m


def mat_tex(name, img, strength=1.0, double=True):
    """Material translúcido que brilla con su textura (agua, haces, halos). Mezcla con alfa (BLEND en el glb)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = strength
    bsdf.inputs['Roughness'].default_value = 1.0
    if hasattr(m, 'surface_render_method'):
        m.surface_render_method = 'BLENDED'
    if hasattr(m, 'blend_method'):
        try:
            m.blend_method = 'BLEND'
        except Exception:
            pass
    m.use_backface_culling = not double
    return m


# ---------- el hoyo ----------
def eased_rise(b, length):
    """La misma integral que terrain.js (easedRise)."""
    e = min(0.6, length / 4)
    part = lambda t: e * (t ** 3 - t ** 4 / 2)
    if b <= 0:
        return 0.0
    if b <= e:
        return part(b / e)
    if b <= length - e:
        return e / 2 + (b - e)
    if b >= length:
        return length - e
    return length - e - part((length - b) / e)


def polys(geom):
    if geom.is_empty:
        return []
    if geom.geom_type == 'Polygon':
        return [geom] if geom.area > 1e-4 else []
    return [p for g in getattr(geom, 'geoms', []) for p in polys(g)]


class Hole:
    def __init__(self, d):
        self.d = d
        self.outline = Polygon(d['outline'])
        self.water = unary_union([Polygon(p).buffer(0) for p in d['water']]).intersection(self.outline)
        self.levels = [(Polygon(lv['poly']), lv['h']) for lv in d['levels']]
        self.cup = d['cup']
        self.mound = d['mounds'][0]
        north = lambda x: 17.6 + 0.22 * x
        self.gorge = Polygon([(-13, north(-13)), (8.8, north(8.8)), (8.8, 8), (-13, 8)])

    def level(self, x, z):
        p = Point(x, z)
        for poly, h in self.levels:
            if poly.covers(p):
                return h
        return 0.0

    def height(self, x, z):
        m = self.mound
        d = math.hypot(x - m['x'], z - m['z'])
        return self.level(x, z) + (m['accel'] / 9.8) * eased_rise(m['base'] - d, m['base'] - m['top'])

    def level_pieces(self, area):
        """Parte `area` por las terrazas: [(polígono, altura)], sin solapes (la primera que contiene manda)."""
        out, rest = [], area
        for poly, h in self.levels:
            out += [(p, h) for p in polys(rest.intersection(poly))]
            rest = rest.difference(poly)
        return out + [(p, 0.0) for p in polys(rest)]

    def water_y(self, x, z):
        h = self.level(x, z)
        return h - GORGE_DEPTH if self.gorge.covers(Point(x, z)) else h - 0.14


def zone_of(x, z):
    if x < -9.6 and -4 < z < 6.6:
        return 'stairs'
    if z > 23:
        return 'summit'
    if z > 6.6:
        return 'gorge'
    if z > -1:
        return 'ledge'
    if z > -15.5:
        return 'meander'
    if z > -29.5:
        return 'pool'
    return 'temple'


FLOOR = {
    'summit': [0xc6d9e8, 0xbbd0e2, 0xd0e0ec], 'gorge': [0xcdb48a, 0xc3a97e, 0xd6bf97], 'ledge': [0x93a99a, 0x879e90, 0x9db3a3],
    'stairs': [0xb9b4a6, 0xaca799, 0xc4bfb1], 'meander': [0x7ec457, 0x73ba4f, 0x88ce61], 'pool': [0x63ad64, 0x59a25c, 0x6eb76c],
    'temple': [0xdacda4, 0xcebf94, 0xe5dab5],
}
CLIFF = {
    'summit': [0x8d98a6, 0x7c8796, 0x9aa5b2], 'gorge': [0x8a6a4c, 0x775a40, 0x9a7a58], 'ledge': [0x5f6e68, 0x53615c, 0x6e7d75],
    'stairs': [0x77736a, 0x6a665e, 0x848076], 'meander': [0x6b5a40, 0x5c4e38, 0x7a684a], 'pool': [0x56624a, 0x4a5640, 0x637056],
    'temple': [0x9a8c6c, 0x877a5e, 0xaa9c7a],
}
# muro por zona: (cuerpo, remate)
WALLS = {
    'summit': ([0x8e9cb0, 0x8392a6], 0xeaf4fc), 'gorge': ([0xa5845e, 0x96764f], 0xc9ab80), 'ledge': ([0x6d766c, 0x60695f], 0x5f9a48),
    'stairs': ([0x8b8678, 0x7d786b], 0xaaa594), 'meander': ([0x8a5c34, 0x7a502c], 0xb98a54), 'pool': ([0x6e4a2c, 0x5f4026], 0x94683c),
    'temple': ([0xa99a76, 0x998a68], 0xf0e2b4),
}
# tablas: el colgante, la balsa del salto y el paso de los troncos de la poza
WOOD_AREAS = [
    Polygon([(-0.96, 17.39), (-0.24, 17.55), (-2.04, 10.35), (-2.76, 10.19)]),
    sbox(3.2, 10, 7.2, 13.4),
    Polygon([(-1.3, -18.4), (1.0, -17.0), (3.2, -22.8), (1.6, -28.4), (-1.0, -27.6), (0.4, -22.8)]),
]
PLANK = [0xb98a54, 0xa77a46, 0xc69862, 0x9a6e3e]


# ---------- suelo y cantiles ----------
def tri_faces(acc, poly, height, color, uv=None):
    for t in shapely.constrained_delaunay_triangles(poly).geoms:
        c = list(t.exterior.coords)[:3]
        # normal hacia arriba: antihorario en el plano de Blender (x, -z)
        area = (c[1][0] - c[0][0]) * (-c[2][1] + c[0][1]) - (-c[1][1] + c[0][1]) * (c[2][0] - c[0][0])
        if area < 0:
            c = [c[0], c[2], c[1]]
        acc.face([G(x, z, height(x, z) if callable(height) else height) for x, z in c], color,
                 [uv(x, z) for x, z in c] if uv else None)


def floor(H, floor_acc, rng):
    m = H.mound
    centre = Point(m['x'], m['z'])
    area = H.outline.difference(H.water).difference(centre.buffer(m['base'], 8))
    wood = unary_union(WOOD_AREAS)
    for piece, h in H.level_pieces(area):
        planks = piece.intersection(wood)
        ground = piece.difference(wood)
        x0, z0, x1, z1 = piece.bounds
        cell = 1.5
        for i in range(math.floor(x0 / cell), math.floor(x1 / cell) + 1):
            for j in range(math.floor(z0 / cell), math.floor(z1 / cell) + 1):
                for q in polys(ground.intersection(sbox(i * cell, j * cell, (i + 1) * cell, (j + 1) * cell))):
                    c = q.representative_point()
                    zone = zone_of(c.x, c.y)
                    col = shade(lin(rng.choice(FLOOR[zone])), 1.04 if (i + j) % 2 else 0.97)
                    tri_faces(floor_acc, q, h, col)
        if not planks.is_empty:
            _, pz0, _, pz1 = planks.bounds
            for j in range(math.floor(pz0 / 0.36), math.floor(pz1 / 0.36) + 1):
                for q in polys(planks.intersection(sbox(-14, j * 0.36, 14, (j + 1) * 0.36))):
                    tri_faces(floor_acc, q, h, lin(PLANK[j % len(PLANK)]))
    # el embudo del hoyo: una roseta de piedra en anillos, con la boca recortada
    radii = [CUP_R] + [r for r in (0.36, 0.52, 0.7, 0.9, 1.1, 1.3) if r < m['base'] - 0.05] + [m['base']]
    n = 32
    for k in range(len(radii) - 1):
        col = lin(0xf0e2b4 if k % 2 else 0xc7b68a)
        for s in range(n):
            a0, a1 = 2 * math.pi * s / n, 2 * math.pi * (s + 1) / n
            pts = [(m['x'] + r * math.cos(a), m['z'] + r * math.sin(a)) for r, a in ((radii[k], a0), (radii[k], a1), (radii[k + 1], a1), (radii[k + 1], a0))]
            v = [G(x, z, H.height(x, z)) for x, z in pts]
            if (v[1] - v[0]).cross(v[2] - v[0]).z < 0:
                v = v[::-1]
            floor_acc.face(v, shade(col, 1.06 if s % 4 < 2 else 0.95))


def cliffs(H, acc, rng):
    m = H.mound
    centre = Point(m['x'], m['z'])
    area = H.outline.difference(H.water)
    for piece, h in H.level_pieces(area):
        for ring in [piece.exterior, *piece.interiors]:
            pts = list(ring.coords)
            for (ax, az), (bx, bz) in zip(pts, pts[1:]):
                length = math.hypot(bx - ax, bz - az)
                if length < 0.02:
                    continue
                n = max(1, math.ceil(length / 1.6))
                nx, nz = -(bz - az) / length, (bx - ax) / length
                if piece.covers(Point((ax + bx) / 2 + nx * 0.03, (az + bz) / 2 + nz * 0.03)):
                    nx, nz = -nx, -nz
                for k in range(n):
                    p = (ax + (bx - ax) * k / n, az + (bz - az) * k / n)
                    q = (ax + (bx - ax) * (k + 1) / n, az + (bz - az) * (k + 1) / n)
                    ox, oz = (p[0] + q[0]) / 2 + nx * 0.06, (p[1] + q[1]) / 2 + nz * 0.06
                    o = Point(ox, oz)
                    outer = not H.outline.covers(o)
                    if outer:
                        low = BOTTOM
                    elif H.water.covers(o):
                        low = H.water_y(ox, oz) - 0.2
                    elif centre.distance(o) < m['base'] + 0.1:
                        continue
                    else:
                        low = H.level(ox, oz)
                    if low > h - 0.02:
                        continue
                    zone = zone_of((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
                    col = lin(rng.choice(CLIFF[zone]))
                    if outer:
                        # cantil de roca: una repisa irregular a media altura
                        mid = h - (h - low) * (0.3 + 0.3 * rng.random())
                        out = 0.25 + rng.random() * 0.6
                        mp = G(p[0] + nx * out, p[1] + nz * out, mid)
                        mq = G(q[0] + nx * out, q[1] + nz * out, mid)
                        acc.face([G(*p, h), mp, mq, G(*q, h)], col)
                        acc.face([mp, G(p[0] + nx * 0.2, p[1] + nz * 0.2, low), G(q[0] + nx * 0.2, q[1] + nz * 0.2, low), mq], shade(col, 0.7))
                    else:
                        acc.face([G(*p, h), G(*p, low), G(*q, low), G(*q, h)], col)


# ---------- agua ----------
def waters(H, river, foam):
    uv = lambda x, z: (x / 2.4, z / 2.4)
    deep = H.water.intersection(H.gorge)
    for p in polys(deep):
        tri_faces(river, p, H.level(0, 14) - GORGE_DEPTH, lin(0xffffff), uv)
    for p, h in H.level_pieces(H.water.difference(H.gorge)):
        tri_faces(river, p, h - 0.14, lin(0xffffff), uv)


def sheet(acc, p0, p1, top, bottom, bulge=(0.0, 0.0), rows=5):
    """Lámina de agua que cae entre los puntos (x, z) p0 y p1, abombada hacia `bulge`."""
    def at(p, t):
        k = math.sin(t * math.pi / 2)
        return G(p[0] + bulge[0] * k, p[1] + bulge[1] * k, top + (bottom - top) * t * t)
    w = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    for r in range(rows):
        t0, t1 = r / rows, (r + 1) / rows
        u1 = max(1.0, w / 1.2)
        acc.face([at(p0, t0), at(p0, t1), at(p1, t1), at(p1, t0)], lin(0xffffff), [(0, 1 - t0 * 2), (0, 1 - t1 * 2), (u1, 1 - t1 * 2), (u1, 1 - t0 * 2)])


def froth(foam, rng, x, z, y, rx, rz, n=14):
    for _ in range(n):
        v, f = ico(1)
        foam.mesh(v, f, lin(0xf2fbff), TRS((x + (rng.random() - 0.5) * 2 * rx, -(z + (rng.random() - 0.5) * 2 * rz), y), 0, (0.22 + rng.random() * 0.25, 0.22 + rng.random() * 0.25, 0.1)))


# ---------- muros ----------
def seg_box(acc, a, b, half, z0, z1, col, cap=None):
    """Caja a lo largo del segmento a-b (juego), de z0 a z1 de alto. Sin cara de abajo."""
    dx, dz = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dz) or 1.0
    nx, nz = -dz / length * half, dx / length * half
    c = [(a[0] + nx, a[1] + nz), (b[0] + nx, b[1] + nz), (b[0] - nx, b[1] - nz), (a[0] - nx, a[1] - nz)]
    lo = [G(x, z, z0) for x, z in c]
    hi = [G(x, z, z1) for x, z in c]
    top = [hi[0], hi[1], hi[2], hi[3]]
    if (top[1] - top[0]).cross(top[2] - top[0]).z < 0:
        lo, hi = lo[::-1], hi[::-1]
        top = hi
    acc.face(top, cap or col)
    for i in range(4):
        j = (i + 1) % 4
        acc.face([lo[i], lo[j], hi[j], hi[i]], shade(col, 0.92))


def is_mill(H, a, b):
    return all(abs(p[0]) <= 0.81 and -10.9 < p[1] < -8.3 for p in (a, b))


PILLARS = [(-3.2, 6.8, 0.9), (3.4, 6.4, 0.8)]
COLUMNS = [(-2.9, -29.6), (4.0, -29.6)]


def walls(H, shared, rng):
    """Muros y pretiles. Los de la escalera van uno por nodo (vis_wall_N): el motor los transparenta si tapan la bola."""
    own = []
    out = H.d['outline']
    segs = [(out[i], out[(i + 1) % len(out)]) for i in range(len(out))] + [(a, b) for a, b in H.d['walls']]
    ends = {}
    for a, b in segs:
        if is_mill(H, a, b):
            continue
        round_thing = any(math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - z) < r + 0.1 for x, z, r in PILLARS)
        round_thing = round_thing or any(math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - z) < 0.6 for x, z in COLUMNS)
        if round_thing:
            continue
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        if length < 0.01:
            continue
        ux, uz = (b[0] - a[0]) / length, (b[1] - a[1]) / length
        for p, d in ((a, (ux, uz)), (b, (-ux, -uz))):
            ends.setdefault((round(p[0], 2), round(p[1], 2)), []).append(d)
        mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        acc = shared
        if zone_of(mx, mz) == 'stairs':
            acc = Acc()
            own.append(acc)
        n = max(1, round(length / 0.8))
        for k in range(n):
            gap = 0.025
            p = (a[0] + ux * (length * k / n + gap), a[1] + uz * (length * k / n + gap))
            q = (a[0] + ux * (length * (k + 1) / n - gap), a[1] + uz * (length * (k + 1) / n - gap))
            cx, cz = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
            hs = [H.level(cx - uz * 0.22, cz + ux * 0.22), H.level(cx + uz * 0.22, cz - ux * 0.22)]
            zone = zone_of(cx, cz)
            body, cap = WALLS[zone]
            top = max(hs) + 0.22 + rng.random() * 0.04
            # en un desnivel el cantil ya tapa la cara de abajo: el pretil va solo arriba
            low = max(hs) - 0.05 if max(hs) - min(hs) > 0.3 else min(hs) - 0.05
            seg_box(acc, p, q, WALL_HALF - 0.02, low, top, lin(rng.choice(body)))
            seg_box(acc, p, q, WALL_HALF, top, top + 0.07, shade(lin(cap), 0.94 + rng.random() * 0.12))
    for (x, z), dirs in ends.items():
        if len(dirs) == 2 and dirs[0][0] * dirs[1][0] + dirs[0][1] * dirs[1][1] < -0.766:
            continue
        acc = shared
        hs = [H.level(x + dx, z + dz) for dx in (-0.2, 0.2) for dz in (-0.2, 0.2)]
        body, cap = WALLS[zone_of(x, z)]
        acc.mesh(*prism(6, 0.19, 0.17, max(hs) - min(hs) + 0.4, min(hs) - 0.05), lin(body[0]), Matrix.Translation(G(x, z)))
        acc.mesh(*prism(6, 0.2, 0.06, 0.12, max(hs) + 0.35), lin(cap), Matrix.Translation(G(x, z)))
    return own


# ---------- piezas ----------
def rock(acc, rng, x, z, y, r, hexes=(0x7d8078, 0x8b8e84, 0x6e726b), squash=0.8, moss=0.35):
    v, f = ico(1)
    jv = [tuple(c * (0.8 + rng.random() * 0.4) for c in p) for p in v]
    base = lin(rng.choice(hexes))
    top = lin(0x5f9a48)
    mossy = rng.random() < moss
    acc.mesh(jv, f, lambda i, ctr, n, pts: shade(top if mossy and n.z > 0.6 else base, 0.9 + 0.2 * max(0, n.z)),
             TRS((x, -z, y), rng.random() * 6.28, (r, r, r * squash)))


def pine(acc, rng, x, z, y, h):
    acc.mesh(*prism(5, h * 0.05, h * 0.03, h * 0.3, 0), lin(0x5a3e26), Matrix.Translation(G(x, z, y)))
    col = lin(rng.choice([0x2f6b3a, 0x3a7a40, 0x285f34, 0x447f46]))
    rot = rng.random() * 6.28
    for k, (at, r) in enumerate(((0.18, 0.3), (0.42, 0.23), (0.66, 0.16))):
        acc.mesh(*prism(6, h * r, 0.0, h * 0.34, h * at, cap=False, rot=rot + k), shade(col, 1 + k * 0.1), Matrix.Translation(G(x, z, y)))


def peak(acc, rng, x, z, y, r, h):
    n = 9
    ring = lambda k, rr, hh: [G(x + rr * math.cos(2 * math.pi * i / n + k), z + rr * math.sin(2 * math.pi * i / n + k), y + hh) for i in range(n)]
    base = ring(0, r, 0)
    mid = [p + Vector(((rng.random() - 0.5) * r * 0.12, (rng.random() - 0.5) * r * 0.12, (rng.random() - 0.5) * h * 0.12)) for p in ring(0, r * 0.42, h * 0.62)]
    tip = G(x, z, y + h)
    for i in range(n):
        j = (i + 1) % n
        col = lin(rng.choice([0x5d7a86, 0x6b8793, 0x52707c]))
        for pts, c in (([base[i], base[j], mid[j], mid[i]], col), ([mid[i], mid[j], tip], lin(0xeef6fb) if h > 14 else shade(col, 1.15))):
            nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            if nrm.dot(pts[0] - G(x, z, y)) < 0:
                pts = pts[::-1]
            acc.face(pts, c)


def block(acc, x0, x1, z0, z1, y0, y1, col, top=None):
    v, f = box(x0, x1, -z1, -z0, y0, y1)
    acc.mesh(v, f, lambda i, ctr, n, pts: (top or col) if n.z > 0.5 else shade(col, 0.85 if abs(n.x) > 0.5 else 1.0))


def cliff_block(rocks, rng, x0, x1, z0, z1, top):
    """Un peñasco del que cae una cascada: prisma de roca con pedruscos en la cara y la cima."""
    nx, nz = max(1, round((x1 - x0) / 2.6)), max(1, round((z1 - z0) / 2.6))
    for i in range(nx):
        for j in range(nz):
            a, b = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
            c, d = z0 + (z1 - z0) * j / nz, z0 + (z1 - z0) * (j + 1) / nz
            h = top - rng.random() * 0.7
            block(rocks, a, b, c, d, BOTTOM, h, lin(rng.choice([0x6f7570, 0x7d827a, 0x626862])), lin(0x5f9a48))
            rock(rocks, rng, (a + b) / 2, (c + d) / 2, h, 0.8 + rng.random() * 0.7)


# ---------- decorado ----------
def scenery(H, M):
    rng = random.Random(23)
    h1, h2 = H.level(-1, 30), H.level(0, 3)
    rocks, trees, peaks, ground, wood, stone, falls, foam, river, veil, bow = [Acc() for _ in range(11)]
    # el valle
    step = 7.0
    def gy(i, j):
        r = random.Random(i * 913 + j * 71)
        return BOTTOM - 0.2 + r.random() * 0.5
    for i in range(-11, 11):
        for j in range(-14, 13):
            pts = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            col = shade(lin(rng.choice([0x4a8a4a, 0x488647, 0x4c8e4c])), 1.0)
            v = [G(a * step, b * step, gy(a, b)) for a, b in pts]
            ground.face(v[::-1], col)
    # peñascos de las dos grandes cascadas
    cliff_block(rocks, rng, 13.6, 19.0, -8.0, 4.0, 5.5)
    cliff_block(rocks, rng, -12.0, 13.0, -53.0, -48.5, 5.0)
    # la catarata grande, junto a la Gran Caída
    sheet(falls, (13.4, 1.6), (13.4, -4.2), 5.4, BOTTOM + 0.2, (-1.1, 0))
    froth(foam, rng, 12.2, -1.3, BOTTOM + 0.25, 1.4, 3.2, 26)
    # la cascada del templo, con su arcoíris
    sheet(falls, (-4.0, -48.3), (5.5, -48.3), 4.9, BOTTOM + 0.2, (0, 1.4))
    froth(foam, rng, 0.7, -46.6, BOTTOM + 0.25, 5.0, 1.0, 30)
    for k, c in enumerate([0xff5a5a, 0xffa23c, 0xffe14d, 0x6fe06a, 0x4fc8ff, 0x8a7cff]):
        r = 8.6 - k * 0.3
        n = 26
        for s in range(n):
            a0, a1 = math.pi * s / n, math.pi * (s + 1) / n
            bow.face([G(0.7 + rr * math.cos(a), -46.0, -3.2 + rr * math.sin(a)) for rr, a in ((r, a0), (r, a1), (r - 0.3, a1), (r - 0.3, a0))], lin(c))
    # el río del este cae del barranco a la poza del meandro
    sheet(falls, (8.85, -1.02), (10.35, -1.02), h2 - 0.14, -0.14, (0, -0.35))
    froth(foam, rng, 9.6, -1.6, -0.1, 0.65, 0.3, 8)
    # y por el fondo se despeña de la montaña
    sheet(falls, (11.55, -8.6), (11.55, -5.6), -0.14, BOTTOM + 0.2, (0.7, 0))
    # caídas menudas en los escalones del manantial
    sheet(falls, (-2.35, 23.02), (-1.2, 23.02), h1 - 0.14, h2 - 0.14, (0, -0.1), 2)
    # la cueva: arco de roca y cortina de agua sobre la boca
    for x in (-3.05, -0.35):
        for k in range(4):
            rock(rocks, rng, x + (rng.random() - 0.5) * 0.15, -1.15, h2 + 0.15 + k * 0.45, 0.42 - k * 0.02, squash=0.9)
    for k in range(5):  # el fondo de la cueva: peña detrás de la boca
        rock(rocks, rng, -2.9 + k * 0.6, -3.0, h2 - 0.2, 0.55, squash=1.5, moss=0.5)
        rock(rocks, rng, -2.6 + k * 0.45, -3.0, h2 + 0.75, 0.45, moss=0.8)
    for k in range(6):
        rock(rocks, rng, -2.9 + k * 0.48, -1.25, h2 + 1.85 + math.sin(k / 5 * math.pi) * 0.3, 0.42)
    sheet(veil, (-2.55, -0.92), (-0.85, -0.92), h2 + 1.8, h2 + 0.05, (0, 0.12))
    froth(foam, rng, -1.7, -0.75, h2 + 0.03, 0.8, 0.12, 6)
    # la salida del tobogán
    for dx in (-0.75, 0.75):
        rock(rocks, rng, 2 + dx, -5.3, 0.15, 0.4)
    # la roca ante la cueva y los dos pilares del paso a la cornisa
    for k in range(5):
        rock(rocks, rng, -3.2 + k * 0.6, 0.7, h2 + 0.12, 0.3, squash=1.0)
    for x, z, r in PILLARS:
        rock(rocks, rng, x, z, h2 + 0.2, r * 1.05, (0x8a7256, 0x9a8264), 0.9, 0.6)
        rock(rocks, rng, x + 0.1, z, h2 + 0.85, r * 0.55, (0x8a7256, 0x9a8264), 0.9, 0.8)
    # columnas talladas del templo
    for x, z in COLUMNS:
        M0 = Matrix.Translation(G(x, z))
        stone.mesh(*prism(8, 0.58, 0.56, 0.3, -0.05), lin(0x998a68), M0)
        stone.mesh(*prism(10, 0.4, 0.34, 1.5, 0.25), lin(0xd8c9a0), M0)
        stone.mesh(*prism(8, 0.55, 0.55, 0.22, 1.75), lin(0xf0e2b4), M0)
        stone.mesh(*prism(8, 0.3, 0.0, 0.4, 1.97, cap=False), lin(0xe8b93c), M0)
    # el templo, detrás del hoyo, al pie de la cascada
    block(stone, -6.5, 7.5, -46.5, -41.6, BOTTOM, 0.0, lin(0x9a8c6c), lin(0xc7b68a))
    for k in range(3):
        block(stone, -4.2 + k * 0.35, 5.2 - k * 0.35, -45.6 + k * 0.1, -42.3 - k * 0.3, k * 0.25, (k + 1) * 0.25, lin(0xa99a76), lin(0xdacda4))
    for x in (-3.0, -1.15, 2.15, 4.0):
        stone.mesh(*prism(8, 0.26, 0.22, 2.1, 0.75), lin(0xd8c9a0), Matrix.Translation(G(x, -43.3)))
        stone.mesh(*prism(8, 0.3, 0.3, 2.1, 0.75), lin(0xc7b68a), Matrix.Translation(G(x, -44.9)))
    block(stone, -3.5, 4.5, -45.3, -42.9, 2.85, 3.2, lin(0x8f8162), lin(0xa99a76))
    for k in range(4):
        block(stone, -3.0 + k * 0.7, 4.0 - k * 0.7, -45.0 + k * 0.1, -43.2 - k * 0.1, 3.2 + k * 0.32, 3.52 + k * 0.32, lin(0x2f8f78 if k % 2 == 0 else 0x3aa088))
    block(stone, -0.25, 1.25, -43.6, -43.3, 0.75, 2.1, lin(0x2a2418))
    # el manantial: peñas detrás de la cumbre
    for k in range(9):
        a = math.radians(40 + k * 12.5)
        x, z = -1 + math.cos(a) * 9.2, 29 + math.sin(a) * 9.2
        cliff_block(rocks, rng, x - 1.2, x + 1.2, z - 1.0, z + 1.0, 2.6 + math.sin(k / 8 * math.pi) * 2.2 + rng.random())
    for k in range(40):
        a = math.radians(30 + rng.random() * 120)
        rock(rocks, rng, -1 + math.cos(a) * 8.6, 29 + math.sin(a) * 8.6, 3.0 + rng.random() * 0.5, 0.35 + rng.random() * 0.4, (0xd8e4ee, 0xf4f9fd), moss=0)
    # pedruscos al pie de los cantiles
    pts = H.d['outline']
    for (ax, az), (bx, bz) in zip(pts, pts[1:] + pts[:1]):
        length = math.hypot(bx - ax, bz - az)
        for k in range(int(length / 1.8) + (rng.random() < 0.4)):
            t = rng.random()
            x, z = ax + (bx - ax) * t, az + (bz - az) * t
            p = Point(x, z)
            for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                if not H.outline.covers(Point(x + dx, z + dz)) and H.outline.exterior.distance(p) < 0.1:
                    rock(rocks, rng, x + dx * (1.0 + rng.random()), z + dz * (1.0 + rng.random()), BOTTOM + 0.3, 0.6 + rng.random() * 0.9)
                    break
    # pinar
    taken = [sbox(12.5, -9, 20, 5), sbox(-12.5, -54, 13.5, -40.5)]
    placed = 0
    while placed < 330:
        x, z = -36 + rng.random() * 72, -62 + rng.random() * 104
        p = Point(x, z)
        d = H.outline.distance(p)
        if d < 2.2 or d > 22 or any(r.covers(p) for r in taken):
            continue
        h = 1.8 + rng.random() * (2.4 if d < 6 else 4.0)
        pine(trees, rng, x, z, BOTTOM - 0.1, h)
        placed += 1
    # montañas
    for k in range(17):
        a = math.radians(k * 21.2 + rng.random() * 9)
        x, z = math.cos(a) * (72 + rng.random() * 18), -6 + math.sin(a) * (90 + rng.random() * 18)
        peak(peaks, rng, x, z, BOTTOM - 0.5, 15 + rng.random() * 9, (21 if z > 20 else 12) + rng.random() * 9)
    # troncos flotando a los lados de los pasos de la poza
    for x, z, ang, length in [(3.9, -19.6, 0.5, 2.2), (4.6, -24.0, -0.3, 2.4), (3.0, -27.3, 0.9, 1.7), (-0.6, -23.0, 1.45, 1.8), (-6.1, -19.0, -0.9, 1.6), (-1.6, -29.0, 0.2, 1.5)]:
        v, f = prism(8, 0.2, 0.19, length, -length / 2)
        wood.mesh(v, f, lambda i, ctr, n, pts: lin(0xd8b078) if i >= 8 else lin(0x6e4a2c), Matrix.Translation(G(x, z, -0.1)) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    # postes y sogas en las cabeceras del puente colgante
    for x, z, y in [(-1.2, 17.6, h2), (0.0, 17.85, h2), (-3.0, 9.9, h2), (-1.8, 10.2, h2)]:
        wood.mesh(*prism(6, 0.09, 0.08, 1.0, y), lin(0x6e4a2c), Matrix.Translation(G(x, z)))
        wood.mesh(*prism(6, 0.13, 0.13, 0.1, y + 0.72), lin(0xd8b078), Matrix.Translation(G(x, z)))
    # pilotes bajo el colgante y la balsa
    for x, z in [(-1.2, 15.6), (-1.6, 13.8), (-2.0, 12.0), (3.5, 10.3), (6.9, 10.3), (3.5, 13.1), (6.9, 13.1)]:
        wood.mesh(*prism(6, 0.14, 0.14, h2 - 0.1, -0.1), lin(0x5f4026), Matrix.Translation(G(x, z)))

    rocks.build('vis_rocks', M['stone'])
    trees.build('nocast_pines', M['plants'])
    peaks.build('nocast_peaks', M['stone'])
    ground.build('nocast_valley', M['stone'])
    wood.build('vis_wood', M['wood'])
    stone.build('vis_temple', M['stone'])
    falls.build('nocast_anim_water_fall_grandes', M['fall'])
    veil.build('nocast_anim_water_fall_cortina', M['veil'])
    foam.build('nocast_foam', M['foam'])
    bow.build('nocast_rainbow', M['rainbow'])


def build_all(H, M):
    rng = random.Random(7)
    floor_acc, sides, wall_acc, river, foam = Acc(), Acc(), Acc(), Acc(), Acc()
    floor(H, floor_acc, rng)
    cliffs(H, sides, rng)
    own_walls = walls(H, wall_acc, rng)
    waters(H, river, foam)
    floor_acc.build('nocast_floor_field', M['floor'])
    sides.build('vis_cliffs', M['cliff'])
    wall_acc.build('vis_parapets', M['stone'])
    for i, one in enumerate(own_walls):
        c = sum(one.v, Vector()) / len(one.v)
        one.build(f'vis_wall_{i + 1:02d}', M['stone'], origin=tuple(c))
    river.build('nocast_anim_water_rios', M['river'])
    scenery(H, M)


def pack_glb(path):
    """Aligera el glb sin WebAssembly: normales a BYTE (KHR_mesh_quantization) y colores a UNSIGNED_BYTE."""
    import numpy as np
    import struct
    raw = open(path, 'rb').read()
    jlen = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + jlen])
    bstart = 20 + jlen + 8
    bin_ = raw[bstart:bstart + struct.unpack('<I', raw[20 + jlen:24 + jlen])[0]]
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    role = {}
    for m in j['meshes']:
        for p in m['primitives']:
            for k, a in p['attributes'].items():
                role[a] = k
            if 'indices' in p:
                role[p['indices']] = 'indices'
    out = bytearray()
    views = []

    def add_view(data, stride=None, target=None):
        while len(out) % 4:
            out.append(0)
        v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)}
        if stride:
            v['byteStride'] = stride
        if target:
            v['target'] = target
        out.extend(data)
        views.append(v)
        return len(views) - 1

    for ai, acc in enumerate(j['accessors']):
        bv = j['bufferViews'][acc['bufferView']]
        assert not bv.get('byteStride'), 'se esperaban vistas sin entrelazar'
        n, nc = acc['count'], NC[acc['type']]
        off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        arr = np.frombuffer(bin_, DT[acc['componentType']], n * nc, off).reshape(n, nc)
        r = role.get(ai)
        if r == 'NORMAL' and acc['componentType'] == 5126:
            q = np.zeros((n, 4), np.int8)
            q[:, :3] = np.clip(np.round(arr * 127), -127, 127)
            acc.update(componentType=5120, normalized=True)
            acc['bufferView'] = add_view(q.tobytes(), 4, 34962)
        elif r and r.startswith('COLOR_') and acc['componentType'] == 5126:
            q = np.zeros((n, 4), np.uint8)
            q[:, :nc] = np.clip(np.round(arr * 255), 0, 255)
            acc.update(componentType=5121, normalized=True)
            acc['bufferView'] = add_view(q.tobytes(), 4, 34962)
        else:
            acc['bufferView'] = add_view(arr.tobytes(), None, bv.get('target'))
        acc.pop('byteOffset', None)
    for img in j.get('images', []):
        bv = j['bufferViews'][img['bufferView']]
        o = bv.get('byteOffset', 0)
        img['bufferView'] = add_view(bin_[o:o + bv['byteLength']])
    while len(out) % 4:
        out.append(0)
    j['bufferViews'] = views
    j['buffers'] = [{'byteLength': len(out)}]
    for key in ('extensionsUsed', 'extensionsRequired'):
        j[key] = sorted(set(j.get(key, [])) | {'KHR_mesh_quantization'})
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, total))
        fh.write(struct.pack('<I4s', len(js), b'JSON') + js)
        fh.write(struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out))


def setup_materials():
    def water(name, base, alpha, emit, seed):
        return mat_tex(name, streak_tex(name, base, alpha, seed), emit)
    bow = mat_vc('cascadas_rainbow', 1.0, double=True, emit=0x666666, strength=0.6)
    bsdf = bow.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Alpha'].default_value = 0.34
    bow.surface_render_method = 'BLENDED'
    return {
        'floor': mat_vc('cascadas_floor', 0.95),
        'cliff': mat_vc('cascadas_cliff', 0.95, double=True),
        'stone': mat_vc('cascadas_stone', 0.9),
        'plants': mat_vc('cascadas_plants', 0.9, double=True),
        'wood': mat_vc('cascadas_wood', 0.8),
        'foam': mat_vc('cascadas_foam', 0.6, emit=0x9fc8d8, strength=0.35),
        'river': water('cascadas_river', 0x2f9fd6, (0.9, 0.98), 0.12, 3),
        'fall': water('cascadas_fall', 0x9fdcf2, (0.65, 0.95), 0.3, 5),
        'veil': water('cascadas_veil', 0xbfeaf8, (0.18, 0.55), 0.3, 9),
        'rainbow': bow,
    }


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COLL, ROOT_OB
    COLL = bpy.data.collections.new('ruta')
    bpy.context.scene.collection.children.link(COLL)
    ROOT_OB = bpy.data.objects.new('vis_ruta_root', None)
    COLL.objects.link(ROOT_OB)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'ruta-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'ruta.blend'))
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    global TMP
    TMP = a.tmp
    os.makedirs(TMP, exist_ok=True)
    with open(a.layout, encoding='utf-8') as fh:
        H = Hole(json.load(fh))
    reset()
    build_all(H, setup_materials())
    meshes = [o for o in COLL.objects if o.type == 'MESH']
    count = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes}
    for name, n in sorted(count.items(), key=lambda kv: -kv[1]):
        print('  ', name, n)
    print(f'triangulos: {sum(count.values())}  nodos: {len(meshes)}')
    os.makedirs(os.path.dirname(a.glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True,
        export_vertex_color='MATERIAL', export_all_vertex_colors=False, export_lights=False, export_cameras=False,
        export_draco_mesh_compression_enable=False, export_extras=False, export_image_format='AUTO', export_tangents=False,
    )
    pack_glb(a.glb)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
    print('glb', a.glb, os.path.getsize(a.glb))


if __name__ == '__main__':
    main()
