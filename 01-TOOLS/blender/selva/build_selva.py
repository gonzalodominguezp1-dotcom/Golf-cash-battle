# Modelo visual del hoyo 'La Selva Esmeralda' (tema jungle), hecho con bpy.
#
# Lee el trazado de layout.json (lo vuelca export_layout.mjs desde courses.js: la
# física manda) y construye: césped a cuadros sobre el outline, un muro por
# segmento, agua, arena, rampas y la selva de alrededor (palmeras, árboles,
# helechos, flores, rocas musgosas, ruinas del templo y una cascada). Exporta
# public/models/selva-blender.glb (+Y arriba) y guarda selva.blend.
#
# Uso (bpy 5.x como módulo o dentro de Blender):
#   python3 01-TOOLS/blender/selva/build_selva.py [--layout x.json] [--glb out.glb] [--blend out.blend] [--render dir]
#   blender -b -P 01-TOOLS/blender/selva/build_selva.py -- [mismas opciones]
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
# Nombres de nodo: vis_ (normal), anim_ (el motor lo anima), nocast_ (sin sombra).
import argparse
import json
import math
import os
import random
import sys

import bpy  # antes que bmesh/mathutils: con bpy como módulo los registra él
import bmesh
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))

WALL_TOP = 0.36
WALL_HALF = 0.15
CUP_R = 0.24
WATER_Y = -0.03
SAND_Y = 0.004

# ---------- paleta (sRGB, la del tema jungle algo más viva) ----------
GRASS_A, GRASS_B = 0x6cae36, 0x5b9c2b  # cuadros del fairway
STONE = [0xd99a4e, 0xcf8f44, 0xe0a458, 0xc88a48, 0xd4964a]  # arenisca de los muros
STONE_CAP = [0xf0bb6e, 0xe9b265, 0xf3c47c]
MOSS = [0x5a9e2f, 0x4f8f2a, 0x6aac36]
RUIN = [0xbfa27a, 0xb09470, 0xc9ad84, 0xa88d68]  # piedra vieja del templo
ROCK = [0x8f8a7a, 0x7d786a, 0x9c9584, 0x86806f]
LEAF = [0x2f8a3a, 0x3e9a32, 0x4fae38, 0x5fbf3c]
LEAF_DARK = [0x1f6b34, 0x27743a, 0x2f7d32]
LEAF_LIGHT = [0x7cc843, 0x8fd34a, 0x6fbf3f]
PALM = [0x3f9a35, 0x4fae3a, 0x5fbb3e]
TRUNK = [0x8a6a45, 0x6e5236, 0x7a5c3c]
BARK = [0x6b4a2e, 0x5a3e27, 0x7a5636]
WOOD = [0x8a5a32, 0x9a6a3a, 0x7e5230]
FLOWERS = [0xe8483a, 0xff6fa3, 0xff8a2e, 0xffd23f, 0x9b59d6, 0xff3d6e]
GROUND_NEAR = 0x3f7a2a
GROUND_MID = 0x31692a
GROUND_FAR = 0x2a5e2a
DIRT = 0x6b5034
WATER = 0x2aa6b8


def lin(c):
    """Hex sRGB -> RGBA lineal (lo que guarda un atributo de color FLOAT)."""
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch((c >> 16) & 255), ch((c >> 8) & 255), ch(c & 255), 1.0)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(4))


def shade(c, k):
    return (c[0] * k, c[1] * k, c[2] * k, c[3])


def G(x, z, h=0.0):
    """Punto del juego (x, z, altura) -> Vector de Blender."""
    return Vector((x, -z, h))


# ---------- geometría 2D ----------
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
    vx, vy = b[0] - a[0], b[1] - a[1]
    L = vx * vx + vy * vy
    t = 0 if L == 0 else max(0, min(1, ((px - a[0]) * vx + (py - a[1]) * vy) / L))
    dx, dy = px - (a[0] + vx * t), py - (a[1] + vy * t)
    return math.hypot(dx, dy)


class Layout:
    """El hoyo en coordenadas de Blender (x, y = -z del juego)."""

    def __init__(self, data):
        self.d = data
        bl = lambda p: (p[0], -p[1])
        self.outline = [bl(p) for p in data['outline']]
        self.segments = [(bl(a), bl(b)) for a, b in data['segments']]
        self.water = [[bl(p) for p in w['poly']] for w in data.get('lava', []) if w.get('water')]
        self.cup = bl(data['cup'])
        self.tee = bl(data['tee'])
        xs = [p[0] for p in self.outline]
        ys = [p[1] for p in self.outline]
        self.box = (min(xs), max(xs), min(ys), max(ys))
        self.center = ((self.box[0] + self.box[1]) / 2, (self.box[2] + self.box[3]) / 2)

    def outside(self, x, y):
        """Distancia con signo al contorno: >0 fuera, <0 dentro."""
        d = min(seg_dist(x, y, self.outline[i], self.outline[(i + 1) % len(self.outline)]) for i in range(len(self.outline)))
        return -d if point_in_poly(x, y, self.outline) else d

    def near_wall(self, x, y):
        return min(seg_dist(x, y, a, b) for a, b in self.segments)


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

    def mesh(self, verts, faces, color, M=None, shared=False):
        """Añade una malla (verts, faces); color(i, centro, normal, puntos) -> color o lista por esquina."""
        M = M or Matrix.Identity(4)
        V = [M @ Vector(v) for v in verts]
        if shared:
            base = len(self.v)
            self.v.extend(V)
        for i, f in enumerate(faces):
            pts = [V[k] for k in f]
            ctr = sum(pts, Vector()) / len(pts)
            nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            nrm = nrm.normalized() if nrm.length > 1e-12 else Vector((0, 0, 1))
            col = color(i, ctr, nrm, pts) if callable(color) else color
            if shared:
                self.f.append(tuple(base + k for k in f))
                self.c.append(col if isinstance(col, list) else [col] * len(f))
                self.uv.append(None)
            else:
                self.face(pts, col)

    def __len__(self):
        return len(self.f)

    def build(self, name, mat, origin=None, smooth=False, uv_scale=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.v], [], [list(f) for f in self.f])
        attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        k = 0
        for poly, cols in zip(me.polygons, self.c):
            for li, col in zip(poly.loop_indices, cols):
                attr.data[li].color = col
        if uv_scale or any(self.uv):
            uv = me.uv_layers.new(name='UVMap')
            for poly, uvs in zip(me.polygons, self.uv):
                for j, li in enumerate(poly.loop_indices):
                    if uvs:
                        uv.data[li].uv = uvs[j]
                    elif uv_scale:
                        p = me.vertices[me.loops[li].vertex_index].co
                        uv.data[li].uv = (p.x / uv_scale, p.y / uv_scale)
        me.color_attributes.active_color = attr
        for p in me.polygons:
            p.use_smooth = smooth
        me.materials.append(mat)
        me.validate()
        ob = bpy.data.objects.new(name, me)
        if origin is not None:
            o = Vector(origin)
            me.transform(Matrix.Translation(-o))
            ob.location = o
        COLL.objects.link(ob)
        ob.parent = ROOT_OB
        return ob


# ---------- primitivas (verts, faces) ----------
def box(x0, x1, y0, y1, z0, z1):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def prism(n, r0, r1, h, z0=0.0, cap=True, rot=0.0):
    """Cilindro de n lados que se estrecha de r0 a r1."""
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
        f.append(tuple(range(2 * n - 1, n - 1, -1))[::-1] if False else tuple(range(n, 2 * n)))
        f.append(tuple(range(n - 1, -1, -1)))
    return v, f


def octa():
    v = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
    f = [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
    return v, f


_ICO = {}


def ico(sub=1):
    if sub not in _ICO:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        _ICO[sub] = ([tuple(v.co) for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces])
        bm.free()
    return _ICO[sub]


def blob(rng, sub=1, rough=0.18, seed=0.0):
    v, f = ico(sub)
    out = []
    for p in v:
        P = Vector(p)
        k = 1 + rough * noise.noise(P * 1.7 + Vector((seed, seed * 0.7, 3.1)))
        out.append(tuple(P * k))
    return out, f


def TRS(loc, rot_z=0.0, scale=1.0, tilt=(0.0, 0.0)):
    s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    return (Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Rotation(tilt[0], 4, 'X')
            @ Matrix.Rotation(tilt[1], 4, 'Y') @ Matrix.Diagonal((*s, 1)))


def jit(rng, c, a=0.06):
    k = 1 + (rng.random() - 0.5) * 2 * a
    return shade(c, k)


def pick(rng, hexes):
    return lin(rng.choice(hexes))


def foliage_color(rng, light, mid, dark):
    """Color de hoja por orientación: arriba claro, lados medio, abajo oscuro (luz pintada, estilo low-poly)."""
    def fn(i, ctr, n, pts):
        if n.z > 0.45:
            c = pick(rng, light)
        elif n.z > -0.25:
            c = pick(rng, mid)
        else:
            c = pick(rng, dark)
        return jit(rng, c, 0.07)
    return fn


# ---------- materiales ----------
def mat_vc(name, rough=0.85, double=False, emissive=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    if emissive:
        nt.links.new(vc.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = emissive
    m.use_backface_culling = not double
    return m


def make_image(name, size, fn, alpha=False):
    img = bpy.data.images.new(name, size, size, alpha=alpha)
    px = []
    for j in range(size):
        for i in range(size):
            px.extend(fn(i / size, j / size))
    img.pixels = px
    img.file_format = 'PNG'
    img.pack()
    return img


def water_tex():
    # ondas suaves tileables (para que el motor desplace map.offset)
    def fn(u, v):
        a = math.sin(2 * math.pi * (u * 2 + 0.35 * math.sin(2 * math.pi * v * 2)))
        b = math.sin(2 * math.pi * (v * 3 + 0.3 * math.sin(2 * math.pi * u * 1)))
        w = max(0.0, a * b) ** 3
        c = lin(WATER)
        c = mix(c, lin(0x3fc3d0), 0.5 + 0.25 * math.sin(2 * math.pi * (u + v)))
        c = mix(c, (0.85, 0.97, 1.0, 1), w * 0.8)
        return c
    return make_image('water_ripples', 128, fn)


def fall_tex():
    # agua que cae: vetas verticales con espuma
    def fn(u, v):
        s = 0.5 + 0.5 * math.sin(2 * math.pi * (u * 4 + 0.15 * math.sin(2 * math.pi * v)))
        t = 0.5 + 0.5 * math.sin(2 * math.pi * (u * 9 + v * 2))
        k = (s * 0.6 + t * 0.4) ** 2
        return mix(lin(0x5fd0de), (0.92, 0.99, 1.0, 1), k)
    return make_image('waterfall_streaks', 64, fn)


def ao_tex():
    # degradado de sombra de contacto: negro opaco en el centro (v=0.5) que se desvanece
    def fn(u, v):
        d = abs(v - 0.5) * 2
        a = (1 - d) ** 2 * 0.55
        return (0, 0, 0, a)
    return make_image('wall_ao', 16, fn, alpha=True)


def mat_tex(name, img, color=None, alpha=1.0, rough=0.2, blend=False, emissive=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if img.name == 'wall_ao':
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    else:
        bsdf.inputs['Alpha'].default_value = alpha
    bsdf.inputs['Roughness'].default_value = rough
    if emissive:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = emissive
    if blend:
        m.surface_render_method = 'BLENDED'
    m.use_backface_culling = False
    return m


# ---------- escena ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COLL, ROOT_OB
    COLL = bpy.data.collections.new('selva')
    bpy.context.scene.collection.children.link(COLL)
    ROOT_OB = bpy.data.objects.new('vis_selva_root', None)
    COLL.objects.link(ROOT_OB)


# ---------- el campo ----------
def build_floor(L, M):
    """Césped a cuadros de 1 m sobre el outline (y = 0), con el agua y la copa recortadas."""
    # losa del contorno con la cara de arriba en 0: se recorta (booleano exacto) y luego se cuadricula
    ob = prism_from_poly(L.outline, -0.2, 0.0, 'floor_tmp')
    cutters = [prism_from_poly(poly, -1, 1, f'cut_w{i}') for i, poly in enumerate(L.water)]
    cutters.append(cyl_cutter(L.cup, CUP_R, 'cut_cup'))
    for c in cutters:
        b = ob.modifiers.new('b' + c.name, 'BOOLEAN')
        b.operation = 'DIFFERENCE'
        b.solver = 'EXACT'
        b.object = c
    apply_all(ob)
    for c in cutters:
        bpy.data.objects.remove(c)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < 0.9 or f.calc_center_median().z < -0.01], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    x0, x1, y0, y1 = L.box
    for k in range(math.floor(x0) + 1, math.ceil(x1)):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(k, 0, 0), plane_no=(1, 0, 0))
    for k in range(math.floor(y0) + 1, math.ceil(y1)):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, k, 0), plane_no=(0, 1, 0))
    bm.to_mesh(ob.data)
    bm.free()
    me = ob.data
    acc = Acc()
    rng = random.Random(3)
    cell_jit = {}
    for p in me.polygons:
        if p.normal.z < 0.9 or p.center.z < -0.01:
            continue
        pts = [me.vertices[v].co.copy() for v in p.vertices]
        cx, cy = math.floor(p.center.x), math.floor(p.center.y)
        if (cx, cy) not in cell_jit:
            cell_jit[(cx, cy)] = 1 + (rng.random() - 0.5) * 0.06
        base = lin(GRASS_A if (cx + cy) % 2 == 0 else GRASS_B)
        cols = []
        for q in pts:
            # sombra de contacto suave junto a los muros (el motor ya no pinta la suya)
            d = L.near_wall(q.x, q.y)
            k = cell_jit[(cx, cy)] * (0.82 + 0.18 * min(1, max(0, (d - WALL_HALF) / 0.5)))
            # orilla: el césped se oscurece junto al agua
            if L.water:
                dw = min(seg_dist(q.x, q.y, w[j], w[(j + 1) % len(w)]) for w in L.water for j in range(len(w)))
                k *= 0.84 + 0.16 * min(1, dw / 0.6)
            # manchas suaves (el césped nunca es de un verde plano)
            k *= 1 + 0.07 * noise.noise(Vector((q.x * 0.45, q.y * 0.45, 0.5)))
            cols.append(shade(base, k))
        acc.face(pts, cols)
    bpy.data.objects.remove(ob)
    return acc.build('nocast_floor', M['grass'], uv_scale=2.0)


def prism_from_poly(poly, z0, z1, name):
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, z0)) for x, y in poly]
    f = bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=[f])
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]:
        v.co.z = z1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    COLL.objects.link(ob)
    return ob


def cyl_cutter(c, r, name, n=48):
    poly = [(c[0] + r / math.cos(math.pi / n) * 0 + r * math.cos(2 * math.pi * k / n), c[1] + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    return prism_from_poly(poly, -1, 1, name)


def apply_all(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)


# segmentos (juego) que se visten de ruina; la física no cambia
RUIN_WALLS = [((0.2, -9.1), (0.2, -3.4))]


def close_seg(s, g, tol=0.02):
    (a, b) = s
    ga, gb = (g[0][0], -g[0][1]), (g[1][0], -g[1][1])
    near = lambda p, q: abs(p[0] - q[0]) < tol and abs(p[1] - q[1]) < tol
    return (near(a, ga) and near(b, gb)) or (near(a, gb) and near(b, ga))


def build_walls(L, M):
    """Un nodo por segmento: cuerpo de sillares de arenisca y remate con musgo, alto 0.36, medio grosor 0.15."""
    rng = random.Random(11)
    obs = []
    for i, (a, b) in enumerate(L.segments):
        A, B = Vector((*a, 0)), Vector((*b, 0))
        ln = (B - A).length
        if ln < 1e-6:
            continue
        # muros de ruinas (templo derruido): piedra vieja, más musgo y remate roto
        ruin = any(close_seg((a, b), r) for r in RUIN_WALLS)
        body_cols = RUIN if ruin else STONE
        cap_cols = [0xcdb48c, 0xc4a97e, 0xd8bf94] if ruin else STONE_CAP
        u = (B - A) / ln
        n = Vector((-u.y, u.x, 0))
        acc = Acc()
        P = lambda s, t, z: A + u * s + n * t + Vector((0, 0, z))
        rows = [(-0.06, 0.13), (0.13, 0.30)]
        for side in (1, -1):
            t = WALL_HALF * side
            for r, (z0, z1) in enumerate(rows):
                s = -rng.random() * 0.25 if r else 0.0
                while s < ln:
                    bl = 0.38 + rng.random() * 0.24
                    s0, s1 = max(0.0, s), min(ln, s + bl)
                    c = pick(rng, body_cols)
                    if rng.random() < (0.35 if ruin else (0.18 if r == 0 else 0)):
                        c = mix(c, pick(rng, MOSS), 0.55)
                    c = shade(c, 0.9 if r == 0 else 1.0)
                    q = [P(s0, t, z0), P(s1, t, z0), P(s1, t, z1), P(s0, t, z1)]
                    if side < 0:
                        q = q[::-1]
                    # la junta de abajo un poco más oscura (sombra entre hiladas)
                    acc.face(q, [shade(c, 0.86), shade(c, 0.86), c, c])
                    s += bl
        # remate: losas con musgo, algo más anchas que el cuerpo (1 cm)
        s = 0.0
        hc = WALL_HALF + 0.012
        while s < ln - 1e-6:
            bl = min(ln - s, 0.5 + rng.random() * 0.3)
            if ln - (s + bl) < 0.2:
                bl = ln - s
            c = pick(rng, cap_cols)
            if rng.random() < (0.45 if ruin else 0.22):
                c = mix(c, pick(rng, MOSS), 0.7)
            c = jit(rng, c, 0.04)
            z0, z1 = 0.30, WALL_TOP
            if ruin:
                # losas a distinta altura, alguna caída (se ve el sillar de abajo)
                z1 = WALL_TOP + rng.choice([-0.04, -0.02, 0.0, 0.0, 0.02, 0.04])
            top = [P(s, -hc, z1), P(s + bl, -hc, z1), P(s + bl, hc, z1), P(s, hc, z1)]
            acc.face(top, c)
            acc.face([P(s, hc, z0), P(s + bl, hc, z0), P(s + bl, hc, z1), P(s, hc, z1)][::-1], shade(c, 0.88))
            acc.face([P(s, -hc, z0), P(s + bl, -hc, z0), P(s + bl, -hc, z1), P(s, -hc, z1)], shade(c, 0.88))
            s += bl
        mid = (A + B) / 2
        obs.append(acc.build(f'vis_wall_{i:02d}', M['wall'], origin=(mid.x, mid.y, 0)))
    # pilares en los extremos (la física es un segmento con radio: el extremo es redondo)
    acc = Acc()
    pts = {}
    for a, b in L.segments:
        for p in (a, b):
            pts[(round(p[0], 3), round(p[1], 3))] = p
    for (x, y) in pts:
        n = 8
        r0 = 0.16 / math.cos(math.pi / n)
        c = pick(rng, STONE)
        v, f = prism(n, r0, r0, 0.40 + 0.06, z0=-0.06, rot=math.pi / n)
        acc.mesh(v, f, lambda i, ctr, nr, p: jit(rng, c, 0.05) if nr.z < 0.5 else pick(rng, STONE_CAP), TRS((x, y, 0)))
        r1 = 0.185 / math.cos(math.pi / n)
        v, f = prism(n, r1, r1 * 0.9, 0.05, z0=0.40, rot=math.pi / n)
        cc = pick(rng, STONE_CAP) if rng.random() > 0.3 else pick(rng, MOSS)
        acc.mesh(v, f, lambda i, ctr, nr, p: cc if nr.z > 0.5 else shade(cc, 0.85), TRS((x, y, 0)))
    obs.append(acc.build('vis_wallcorner_posts', M['wall']))
    # sombra de contacto al pie de los muros (por fuera del campo también)
    acc = Acc()
    for a, b in L.segments:
        A, B = Vector((*a, 0.003)), Vector((*b, 0.003))
        ln = (B - A).length
        u = (B - A) / ln
        n = Vector((-u.y, u.x, 0))
        w = WALL_HALF + 0.42
        e = u * 0.12
        acc.face([A - e - n * w, B + e - n * w, B + e + n * w, A - e + n * w], lin(0xffffff), uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    obs.append(acc.build('nocast_wall_ao', M['ao']))
    return obs


def build_water(L, M):
    """Agua (y = -0.03) con su cubeta: fondo verde azulado y orillas de barro."""
    obs = []
    for i, poly in enumerate(L.water):
        acc = Acc()
        acc.face([(x, y, WATER_Y) for x, y in poly], lin(0xffffff), uvs=[(x / 2, y / 2) for x, y in poly])
        ob = acc.build(f'nocast_anim_water_{i:02d}', M['water'])
        obs.append(ob)
        # cubeta
        bas = Acc()
        rng = random.Random(40 + i)
        ccw = poly_area(poly) > 0
        n = len(poly)
        for k in range(n):
            a, b = poly[k], poly[(k + 1) % n]
            q = [(a[0], a[1], 0.0), (b[0], b[1], 0.0), (b[0], b[1], -0.28), (a[0], a[1], -0.28)]
            if not ccw:
                q = q[::-1]
            mud = jit(rng, lin(0x5a4630), 0.08)
            bas.face(q[::-1] if True else q, [lin(0x6c5636), lin(0x6c5636), lin(0x1d4a44), lin(0x1d4a44)])
        bottom = [(x, y, -0.28) for x, y in poly]
        bas.face(bottom if ccw else bottom[::-1], lin(0x1b5a5c))
        obs.append(bas.build(f'nocast_water_basin_{i:02d}', M['vc']))
        # nenúfares (planos, sobre el agua: no son obstáculos)
        lil = Acc()
        cx = sum(p[0] for p in poly) / n
        cy = sum(p[1] for p in poly) / n
        for k in range(4):
            for _ in range(20):
                x = cx + (rng.random() - 0.5) * 6
                y = cy + (rng.random() - 0.5) * 4
                if point_in_poly(x, y, poly) and min(seg_dist(x, y, poly[j], poly[(j + 1) % n]) for j in range(n)) > 0.35:
                    break
            else:
                continue
            r = 0.16 + rng.random() * 0.1
            notch = rng.random() * 6.28
            ring = [(x + r * math.cos(notch + 0.5 + 5.6 * j / 9), y + r * math.sin(notch + 0.5 + 5.6 * j / 9), WATER_Y + 0.006) for j in range(10)]
            lil.face([(x, y, WATER_Y + 0.006)] + ring, pick(rng, [0x3f9a35, 0x4fae3a, 0x5a9e2f]))
            if rng.random() < 0.5:
                fc = pick(rng, [0xff6fa3, 0xfff0f5, 0xffd23f])
                pv, pf = prism(5, 0.05, 0.08, 0.05, z0=WATER_Y + 0.01, cap=False, rot=rng.random())
                lil.mesh(pv, pf, fc, TRS((x + 0.03, y, 0)))
        if len(lil):
            obs.append(lil.build(f'nocast_lilies_{i:02d}', M['leafds']))
    return obs


def build_fords(L, M):
    """Vado de tablas pintado a ras de suelo (y = 0.003) en el paso seco entre dos aguas: no es un obstáculo,
    solo marca por dónde se cruza el río sin mojarse."""
    acc = Acc()
    rng = random.Random(9)
    bb = [(min(p[0] for p in w), max(p[0] for p in w), min(p[1] for p in w), max(p[1] for p in w)) for w in L.water]
    for i in range(len(bb)):
        for j in range(len(bb)):
            a, b = bb[i], bb[j]
            gap = b[0] - a[1]
            y0, y1 = max(a[2], b[2]), min(a[3], b[3])
            if not (0.6 < gap < 2.6 and y1 - y0 > 0.6):
                continue
            x0, x1 = a[1] + 0.06, b[0] - 0.06
            k = max(3, round((y1 - y0) / 0.22))
            for t in range(k):
                q0 = y0 + (y1 - y0) * t / k + 0.015
                q1 = y0 + (y1 - y0) * (t + 1) / k - 0.015
                c = jit(rng, pick(rng, WOOD), 0.05)
                acc.face([(x0, q0, 0.003), (x1, q0, 0.003), (x1, q1, 0.003), (x0, q1, 0.003)], c)
    if len(acc):
        return [acc.build('nocast_ford', M['vc'])]
    return []


def poly_area(poly):
    return sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly))) / 2


def build_sand(L, M):
    acc = Acc()
    rng = random.Random(7)
    for s in L.d.get('sand', []):
        x, y, hw, hd = s['x'], -s['z'], s['w'] / 2, s['d'] / 2
        # rectángulo exacto (la física es un rectángulo), en rejilla para variar el tono
        nx, ny = max(1, round(s['w'] / 0.4)), max(1, round(s['d'] / 0.4))
        for i in range(nx):
            for j in range(ny):
                a0, a1 = x - hw + 2 * hw * i / nx, x - hw + 2 * hw * (i + 1) / nx
                b0, b1 = y - hd + 2 * hd * j / ny, y - hd + 2 * hd * (j + 1) / ny
                c = jit(rng, lin(rng.choice([0xdcbb7c, 0xd4b273, 0xe2c388])), 0.04)
                acc.face([(a0, b0, SAND_Y), (a1, b0, SAND_Y), (a1, b1, SAND_Y), (a0, b1, SAND_Y)], c)
        # hojas caídas sobre la arena
        for _ in range(int(s['w'] * s['d'] * 3)):
            px = x + (rng.random() - 0.5) * (2 * hw - 0.2)
            py = y + (rng.random() - 0.5) * (2 * hd - 0.2)
            a = rng.random() * 6.28
            L_ = 0.07 + rng.random() * 0.05
            u = Vector((math.cos(a), math.sin(a), 0))
            n = Vector((-u.y, u.x, 0))
            p = Vector((px, py, SAND_Y + 0.003))
            acc.face([p - u * L_, p + n * L_ * 0.35, p + u * L_, p - n * L_ * 0.35], pick(rng, [0x4f7a2c, 0x7a6a28, 0x5f8a30]))
    if len(acc):
        return [acc.build('nocast_sand', M['vc'])]
    return []


def build_ramps(L, M):
    """Rampas de tablas: suben h a lo largo de dir (lineal, como rampHeight)."""
    obs = []
    rng = random.Random(5)
    for i, r in enumerate(L.d.get('ramps', [])):
        dx, dz = r['dir']
        along_x = dx != 0
        ln = r['w'] if along_x else r['d']
        wd = r['d'] if along_x else r['w']
        u = Vector((dx, -dz, 0))  # a lo largo, en Blender
        n = Vector((-u.y, u.x, 0))
        c = Vector((r['x'], -r['z'], 0))
        foot = c - u * ln / 2
        h = r['h']
        P = lambda a, t, z=None: foot + u * a + n * t + Vector((0, 0, h * a / ln if z is None else z))
        acc = Acc()
        k = max(4, round(ln / 0.18))
        hw = wd / 2
        for j in range(k):
            a0, a1 = ln * j / k, ln * (j + 1) / k
            col = pick(rng, WOOD)
            if j == k - 1:
                col = lin(0xe9c46a)  # labio amarillo
            gap = 0.012
            acc.face([P(a0 + gap, -hw), P(a1, -hw), P(a1, hw), P(a0 + gap, hw)][::1], col)
            # junta oscura entre tablas
            acc.face([P(a0, -hw, h * a0 / ln - 0.008), P(a0 + gap, -hw), P(a0 + gap, hw), P(a0, hw, h * a0 / ln - 0.008)], lin(0x3a2616))
        # flechas (chevrons) pintadas
        for ac in (0.3, 0.55):
            a = ln * ac
            for s in (1, -1):
                p0 = P(a, s * hw * 0.55, h * a / ln + 0.004)
                p1 = P(a + 0.22, 0, h * (a + 0.22) / ln + 0.004)
                p2 = P(a + 0.32, 0, h * (a + 0.32) / ln + 0.004)
                p3 = P(a + 0.1, s * hw * 0.55, h * (a + 0.1) / ln + 0.004)
                q = [p0, p1, p2, p3]
                if s < 0:
                    q = q[::-1]
                acc.face(q if s > 0 else q, lin(0xe9c46a))
        # laterales y cara de atrás (oscuras)
        for s in (1, -1):
            tri = [P(0, s * hw, 0), P(ln, s * hw, 0), P(ln, s * hw, h)]
            acc.face(tri if s < 0 else tri[::-1], lin(0x6c4326))
        acc.face([P(ln, -hw, 0), P(ln, hw, 0), P(ln, hw, h), P(ln, -hw, h)][::-1], lin(0x2c1d12))
        # fix normales hacia arriba en la cubierta
        ob = acc.build(f'vis_ramp_{i:02d}', M['vc'], origin=tuple(c))
        fix_normals_up(ob)
        obs.append(ob)
    return obs


def fix_normals_up(ob):
    me = ob.data
    for p in me.polygons:
        pass
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()


# ---------- piezas de selva ----------
def palm(acc, rng, loc, height=4.0, yaw=0.0, lean=0.35, lod=False):
    """Palmera: tronco curvo anillado y 8 hojas que se doblan hacia abajo."""
    segs = 7
    dirv = Vector((math.cos(yaw), math.sin(yaw), 0))
    ring = []
    for s in range(segs + 1):
        t = s / segs
        ctr = Vector(loc) + dirv * lean * height * t * t + Vector((0, 0, height * t))
        r = 0.17 * (1 - 0.45 * t)
        ring.append((ctr, r))
    n = 6
    for s in range(segs):
        (c0, r0), (c1, r1) = ring[s], ring[s + 1]
        col = lin(TRUNK[s % 2])
        for k in range(n):
            a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            p = lambda c, r, a: c + Vector((r * math.cos(a), r * math.sin(a), 0))
            acc.face([p(c0, r0, a0), p(c0, r0, a1), p(c1, r1 * 1.12, a1), p(c1, r1 * 1.12, a0)], shade(col, 0.85 + 0.15 * math.cos(a0 - 2.4)))
    top = ring[-1][0]
    # cocos
    for k in range(3):
        a = yaw + k * 2.1
        v, f = octa()
        acc.mesh(v, f, lambda *_: pick(rng, [0x6b4a24, 0x7a5a2a]), TRS(top + Vector((0.13 * math.cos(a), 0.13 * math.sin(a), -0.14)), scale=0.1))
    nf = 6 if lod else 8
    for k in range(nf):
        a = yaw + 2 * math.pi * k / nf + rng.uniform(-0.2, 0.2)
        L_ = height * rng.uniform(0.42, 0.52)
        frond(acc, rng, top, a, L_, rng.uniform(0.35, 0.6), 0.36 * L_ / 2.0, sections=4 if lod else 6)


def frond(acc, rng, base, yaw, length, pitch0, width, sections=6, droop=1.6, cols=PALM, tip=LEAF_LIGHT):
    d = Vector((math.cos(yaw), math.sin(yaw), 0))
    side = Vector((-d.y, d.x, 0))
    pts = []
    p = Vector(base)
    for s in range(sections + 1):
        t = s / sections
        pitch = pitch0 - droop * t
        step = Vector((d.x * math.cos(pitch), d.y * math.cos(pitch), math.sin(pitch))) * (length / sections)
        w = width * (math.sin(math.pi * min(1, t * 1.15)) ** 0.6 if t < 1 else 0.0)
        pts.append((p.copy(), w))
        p = p + step
    base_c = pick(rng, cols)
    tip_c = pick(rng, tip)
    for s in range(sections):
        (p0, w0), (p1, w1) = pts[s], pts[s + 1]
        up = Vector((0, 0, 0.05 * length / 2))
        c0 = mix(base_c, tip_c, s / sections)
        c1 = mix(base_c, tip_c, (s + 1) / sections)
        L0, R0, C0 = p0 + side * w0 - up * 0.6, p0 - side * w0 - up * 0.6, p0 + up * 0.3
        L1, R1, C1 = p1 + side * w1 - up * 0.6, p1 - side * w1 - up * 0.6, p1 + up * 0.3
        acc.face([C0, L0, L1, C1], [c0, shade(c0, 0.82), shade(c1, 0.82), c1])
        acc.face([R0, C0, C1, R1], [shade(c0, 0.92), c0, c1, shade(c1, 0.92)])


def jungle_tree(acc, rng, loc, height=5.0, yaw=0.0, lod=False):
    """Árbol de selva: tronco con raíces de tabla y copa de varias bolas facetadas."""
    loc = Vector(loc)
    tv, tf = prism(6, 0.28 * height / 5, 0.14 * height / 5, height * 0.7, z0=-0.1, cap=False, rot=yaw)
    bark = lin(rng.choice(BARK))
    acc.mesh(tv, tf, lambda i, c, n, p: shade(bark, 0.8 + 0.25 * max(0, n.x * -0.5 + n.y * 0.3 + 0.6)), TRS(loc))
    # raíces de tabla
    for k in range(0 if lod else 4):
        a = yaw + k * math.pi / 2 + rng.uniform(-0.3, 0.3)
        u = Vector((math.cos(a), math.sin(a), 0))
        n = Vector((-u.y, u.x, 0)) * 0.05
        r0 = loc + u * 0.12
        r1 = loc + u * (0.75 * height / 5)
        top = loc + u * 0.1 + Vector((0, 0, 0.9 * height / 5))
        acc.face([r0 + n, r1 + n, top + n], shade(bark, 0.9))
        acc.face([r1 - n, r0 - n, top - n], shade(bark, 0.75))
    # copa
    fn = foliage_color(rng, LEAF_LIGHT, LEAF, LEAF_DARK)
    top = loc + Vector((0, 0, height * 0.72))
    blobs = [(Vector((0, 0, 0.25)), 1.25)]
    for k in range(2 if lod else rng.randint(3, 4)):
        a = yaw + k * 2 * math.pi / (2.5 if lod else 4) + rng.uniform(-0.4, 0.4)
        blobs.append((Vector((math.cos(a) * 0.95, math.sin(a) * 0.95, rng.uniform(-0.35, 0.15))), rng.uniform(0.8, 1.05)))
    s = height / 5
    for off, r in blobs:
        v, f = blob(rng, 1, 0.22, rng.random() * 50)
        acc.mesh(v, f, fn, TRS(top + off * s * 1.1, rng.random() * 6.28, (r * s * 1.15, r * s * 1.15, r * s * 0.78)))
        # rama hasta la bola
        if off.length > 0.5:
            b0 = loc + Vector((0, 0, height * 0.55))
            b1 = top + off * s * 0.9
            u = (b1 - b0).normalized()
            w = u.cross(Vector((0, 0, 1))).normalized() * 0.06 * s
            acc.face([b0 - w, b0 + w, b1 + w * 0.5, b1 - w * 0.5], bark)
            acc.face([b0 + w, b0 - w, b1 - w * 0.5, b1 + w * 0.5], shade(bark, 0.8))
    # lianas colgando de la copa
    for k in range(0 if lod else rng.randint(1, 3)):
        a = rng.random() * 6.28
        p = top + Vector((math.cos(a) * 1.1 * s, math.sin(a) * 1.1 * s, -0.6 * s))
        vine(acc, rng, p, rng.uniform(1.2, 2.2) * s)


def vine(acc, rng, top, length):
    """Liana que cuelga: cordón fino con hojitas."""
    n = max(3, int(length / 0.3))
    p = Vector(top)
    sway = rng.uniform(-0.15, 0.15)
    for k in range(n):
        q = p + Vector((sway * 0.3, sway * 0.2, -length / n))
        w = Vector((0.02, 0, 0))
        acc.face([p - w, p + w, q + w, q - w], lin(0x3f6a2a))
        if k % 1 == 0:
            a = rng.random() * 6.28
            d = Vector((math.cos(a), math.sin(a), -0.3)) * 0.14
            c = pick(rng, LEAF)
            m = (p + q) / 2
            side = Vector((-d.y, d.x, 0)).normalized() * 0.05
            acc.face([m, m + d * 0.5 + side, m + d, m + d * 0.5 - side], c)
        p = q


def fern(acc, rng, loc, size=0.6):
    nf = rng.randint(7, 10)
    yaw0 = rng.random() * 6.28
    for k in range(nf):
        a = yaw0 + 2 * math.pi * k / nf + rng.uniform(-0.15, 0.15)
        frond(acc, rng, Vector(loc) + Vector((0, 0, 0.02)), a, size * rng.uniform(0.8, 1.15), rng.uniform(0.9, 1.25), size * 0.16,
              sections=4, droop=2.0, cols=[0x3f9a35, 0x2f8a3a, 0x4fae3a], tip=[0x8fd34a, 0x7cc843])


def bush(acc, rng, loc, size=0.7):
    """Mata de hojas grandes (tipo monstera)."""
    nl = rng.randint(6, 8)
    yaw0 = rng.random() * 6.28
    loc = Vector(loc)
    for k in range(nl):
        a = yaw0 + 2 * math.pi * k / nl + rng.uniform(-0.2, 0.2)
        u = Vector((math.cos(a), math.sin(a), 0))
        n = Vector((-u.y, u.x, 0))
        h = size * rng.uniform(0.35, 0.7)
        base = loc + u * size * 0.25 + Vector((0, 0, h))
        acc.face([loc - n * 0.015, loc + n * 0.015, base + n * 0.015, base - n * 0.015], lin(0x3f7a2a))
        L_ = size * rng.uniform(0.55, 0.75)
        tipd = (u * math.cos(-0.35) + Vector((0, 0, math.sin(-0.35)))) * L_
        c = pick(rng, [0x2e7d3a, 0x3f9a45, 0x358a3c, 0x4fa83f])
        rim = []
        for j in range(7):
            t = j / 6
            w = math.sin(math.pi * t) * L_ * 0.45
            rim.append(base + tipd * t + n * w + Vector((0, 0, 0.06 * math.sin(math.pi * t))))
        rim2 = []
        for j in range(5, 0, -1):
            t = j / 6
            w = math.sin(math.pi * t) * L_ * 0.45
            rim2.append(base + tipd * t - n * w + Vector((0, 0, 0.06 * math.sin(math.pi * t))))
        mid = base + tipd * 0.5 + Vector((0, 0, 0.05))
        ring = rim + rim2
        for j in range(len(ring)):
            acc.face([mid, ring[j], ring[(j + 1) % len(ring)]], shade(c, 1.1 if j < 6 else 0.92))


def flower_clump(acc, rng, loc, n=3):
    loc = Vector(loc)
    col = rng.choice(FLOWERS)
    for k in range(n):
        p = loc + Vector((rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), 0))
        h = rng.uniform(0.18, 0.4)
        top = p + Vector((0, 0, h))
        acc.face([p + Vector((-0.012, 0, 0)), p + Vector((0.012, 0, 0)), top + Vector((0.012, 0, 0)), top + Vector((-0.012, 0, 0))], lin(0x3f8a2a))
        # dos hojitas en el tallo
        for s in (1, -1):
            m = p + Vector((0, 0, h * 0.4))
            acc.face([m, m + Vector((0.12 * s, 0.03, 0.06)), m + Vector((0.08 * s, -0.04, 0.0))], pick(rng, LEAF))
        # flor de 5 pétalos
        c = lin(col)
        r = rng.uniform(0.07, 0.1)
        a0 = rng.random() * 6.28
        tilt = Vector((rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), 1)).normalized()
        for j in range(5):
            a = a0 + 2 * math.pi * j / 5
            d = Vector((math.cos(a), math.sin(a), 0.25))
            e = Vector((math.cos(a + 0.6), math.sin(a + 0.6), 0.2))
            acc.face([top, top + d * r * 0.6 + Vector((0, 0, 0)) + (e - d) * r * 0.0 + Vector((math.cos(a - 0.5), math.sin(a - 0.5), 0.15)) * r * 0.7,
                      top + d * r, top + Vector((math.cos(a + 0.5), math.sin(a + 0.5), 0.15)) * r * 0.7], [shade(c, 0.8), c, shade(c, 1.15), c])
        v, f = octa()
        acc.mesh(v, f, lin(0xffe36b), TRS(top + Vector((0, 0, 0.02)), scale=0.028))


def heliconia(acc, rng, loc, h=0.8):
    """Heliconia: tallo con brácteas rojas de punta amarilla en zigzag y dos hojas largas."""
    loc = Vector(loc)
    top = loc + Vector((0, 0, h))
    acc.face([loc + Vector((-0.015, 0, 0)), loc + Vector((0.015, 0, 0)), top + Vector((0.01, 0, 0)), top + Vector((-0.01, 0, 0))], lin(0x3f8a2a))
    yaw = rng.random() * 6.28
    u = Vector((math.cos(yaw), math.sin(yaw), 0))
    for k in range(5):
        s = 1 if k % 2 else -1
        p = loc + Vector((0, 0, h * (0.5 + 0.1 * k)))
        tip = p + u * s * 0.14 + Vector((0, 0, 0.08))
        n = Vector((-u.y, u.x, 0)) * 0.035
        acc.face([p + n, tip, p - n], lin(0xe8382a))
        acc.face([p - n + Vector((0, 0, 0.05)), tip, p + n + Vector((0, 0, 0.05))], lin(0xffd23f))
        acc.face([p + n, p + n + Vector((0, 0, 0.05)), tip], lin(0xd02a20))
    for s in (1, -1):
        b = loc + Vector((0, 0, 0.05))
        d = Vector((-u.y * s, u.x * s, 0))
        t = b + d * 0.5 + Vector((0, 0, h * 0.7))
        w = u * 0.07
        acc.face([b, b + d * 0.25 + w + Vector((0, 0, h * 0.4)), t, b + d * 0.25 - w + Vector((0, 0, h * 0.4))], pick(rng, LEAF))


def rock(acc, rng, loc, size=0.5, flat=0.6):
    v, f = blob(rng, 1, 0.3, rng.random() * 80)
    moss_c = MOSS
    def fn(i, ctr, n, p):
        if n.z > 0.55:
            return jit(rng, pick(rng, moss_c), 0.06)
        return jit(rng, shade(pick(rng, ROCK), 0.82 + 0.2 * max(0, n.z + 0.4)), 0.05)
    acc.mesh(v, f, fn, TRS(Vector(loc) + Vector((0, 0, size * flat * 0.35)), rng.random() * 6.28, (size, size * rng.uniform(0.7, 1), size * flat)))


def stone_block(acc, rng, loc, sx, sy, sz, yaw=0.0, tilt=(0, 0), moss=0.5, cols=RUIN):
    v, f = box(-sx / 2, sx / 2, -sy / 2, sy / 2, 0, sz)
    c = pick(rng, cols)
    def fn(i, ctr, n, p):
        if n.z > 0.6 and rng.random() < moss:
            return jit(rng, pick(rng, MOSS), 0.05)
        return jit(rng, shade(c, 0.78 + 0.25 * max(0, n.z) + 0.08 * (n.x - n.y)), 0.03)
    acc.mesh(v, f, fn, TRS(loc, yaw, 1.0, tilt))


def column(acc, rng, loc, h=2.0, r=0.28, broken=True):
    loc = Vector(loc)
    z = 0
    stone_block(acc, rng, loc, r * 2.8, r * 2.8, 0.22, rng.random() * 0.2, moss=0.6)
    z = 0.22
    drums = max(2, int(h / 0.45))
    for k in range(drums):
        dh = h / drums
        last = broken and k == drums - 1
        v, f = prism(8, r, r * 0.96, dh * (0.6 if last else 0.98), z0=0, rot=rng.random())
        c = pick(rng, RUIN)
        tilt = (rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05))
        acc.mesh(v, f, lambda i, ctr, n, p: (pick(rng, MOSS) if (n.z > 0.5 and (last or rng.random() < 0.4)) else jit(rng, shade(c, 0.85 + 0.15 * (n.x * -0.6 + 0.6)), 0.03)),
                 TRS(loc + Vector((0, 0, z)), 0, 1.0, tilt))
        z += dh
    if not broken:
        stone_block(acc, rng, loc + Vector((0, 0, z)), r * 3, r * 3, 0.2, moss=0.8)
    # liana enroscada
    if rng.random() < 0.7:
        vine(acc, rng, loc + Vector((r * 0.9, 0, z - 0.05)), z * 0.7)


def temple(acc, rng, loc, yaw=0.0, scale=1.0):
    """Pirámide escalonada de la selva con escalinata y santuario arriba."""
    loc = Vector(loc)
    R = Matrix.Translation(loc) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((scale, scale, scale, 1))
    tiers = [(7.0, 1.1), (5.6, 1.0), (4.3, 0.95), (3.1, 0.9)]
    z = 0.0
    for k, (w, th) in enumerate(tiers):
        # cada grada en sillares (rejilla de colores) con musgo arriba
        v, f = box(-w / 2, w / 2, -w / 2, w / 2, z, z + th - 0.03)  # bajo la cornisa: sin caras coplanarias
        acc.mesh(v, f, lambda i, c, n, p: (jit(rng, pick(rng, MOSS), 0.06) if n.z > 0.6 else jit(rng, shade(pick(rng, RUIN), 0.8 + 0.2 * (0.5 - 0.5 * n.y)), 0.02)), R)
        # cornisa
        v, f = box(-w / 2 - 0.08, w / 2 + 0.08, -w / 2 - 0.08, w / 2 + 0.08, z + th - 0.14, z + th)
        acc.mesh(v, f, lambda i, c, n, p: jit(rng, pick(rng, MOSS) if n.z > 0.6 else lin(0xcdb48c), 0.05), R)
        # hiladas: una moldura oscura a media altura y musgo que cae por las esquinas
        v, f = box(-w / 2 - 0.03, w / 2 + 0.03, -w / 2 - 0.03, w / 2 + 0.03, z + th * 0.18, z + th * 0.26)
        acc.mesh(v, f, lambda i, c, n, p: jit(rng, lin(0x9c8462), 0.03), R)
        for sx in (-1, 1):
            for sy in (-1, 1):
                if rng.random() < 0.6:
                    v, f = box(-0.2, 0.2, -0.2, 0.2, z + th * rng.uniform(0.2, 0.6), z + th - 0.02)
                    acc.mesh(v, f, lambda *a_: jit(rng, pick(rng, MOSS), 0.05), R @ Matrix.Translation((sx * (w / 2 - 0.15), sy * (w / 2 - 0.15), 0)))
        # franja de glifos (turquesa y oro, como el aro del hoyo) en la cara de delante
        for g in range(int(w / 0.7)):
            gx = -w / 2 + 0.35 + g * 0.7
            if abs(gx) < 0.9:
                continue
            gc = lin(0xe8b93c if g % 2 else 0x2f8f78)
            v, f = box(gx - 0.2, gx + 0.2, w / 2, w / 2 + 0.03, z + th * 0.3, z + th * 0.65)
            acc.mesh(v, f, gc, R)
        z += th
    top_z = z
    # escalinata delante (eje -Y local)
    steps = 14
    for s in range(steps):
        t0 = s / steps
        y0 = 7.0 / 2 + 0.9 - (7.0 / 2 - 3.1 / 2 + 0.9) * t0
        v, f = box(-0.75, 0.75, -y0 - 0.0, -y0 + 0.5 + 0, 0, top_z * (s + 1) / steps)
        acc.mesh(v, f, lambda i, c, n, p: jit(rng, lin(0xd8bf94) if n.z > 0.6 else lin(0xb89c74), 0.04), R)
    # alfardas a los lados de la escalinata
    for sx in (-0.9, 0.9):
        v, f = box(sx - 0.15, sx + 0.15, -(7.0 / 2 + 0.9), -(3.1 / 2), 0, 0.3)
        acc.mesh(v, f, lambda i, c, n, p: jit(rng, lin(0xa88d68), 0.04), R @ Matrix.Translation((0, 0, 0)))
    # santuario arriba con puerta oscura
    sh = 1.5
    wq = 2.2
    for (x0, x1) in ((-wq / 2, -0.35), (0.35, wq / 2)):
        v, f = box(x0, x1, -wq / 2, wq / 2, top_z, top_z + sh)
        acc.mesh(v, f, lambda i, c, n, p: jit(rng, pick(rng, RUIN), 0.03), R)
    v, f = box(-0.35, 0.35, -wq / 2 + 0.3, wq / 2, top_z, top_z + sh)
    acc.mesh(v, f, lin(0x2a2016), R)
    v, f = box(-wq / 2 - 0.15, wq / 2 + 0.15, -wq / 2 - 0.15, wq / 2 + 0.15, top_z + sh, top_z + sh + 0.25)
    acc.mesh(v, f, lambda i, c, n, p: jit(rng, pick(rng, MOSS) if n.z > 0.6 else lin(0xcdb48c), 0.05), R)
    v, f = box(-wq / 2 + 0.25, wq / 2 - 0.25, -wq / 2 + 0.25, wq / 2 - 0.25, top_z + sh + 0.25, top_z + sh + 0.6)
    acc.mesh(v, f, lambda i, c, n, p: jit(rng, pick(rng, RUIN), 0.03), R)
    # cara de piedra sobre la puerta (dos ojos turquesa)
    for ex in (-0.3, 0.3):
        v, f = box(ex - 0.12, ex + 0.12, -wq / 2 - 0.05, -wq / 2 + 0.01, top_z + sh - 0.35, top_z + sh - 0.2)
        acc.mesh(v, f, lin(0x2fc4a0), R)
    return R, top_z


def stone_head(acc, rng, loc, yaw=0.0, s=1.0):
    """Cabeza de piedra (tótem) mirando al campo."""
    R = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((s, s, s, 1))
    c = pick(rng, RUIN)
    v, f = box(-0.5, 0.5, -0.45, 0.45, 0, 1.2)
    acc.mesh(v, f, lambda i, ctr, n, p: (pick(rng, MOSS) if n.z > 0.6 else jit(rng, shade(c, 0.82 + 0.2 * (-n.y * 0.5 + 0.5)), 0.02)), R)
    for ex in (-0.22, 0.22):
        v, f = box(ex - 0.14, ex + 0.14, -0.5, -0.43, 0.68, 0.84)
        acc.mesh(v, f, lin(0x3a2e22), R)
        v, f = box(ex - 0.05, ex + 0.05, -0.52, -0.49, 0.71, 0.8)
        acc.mesh(v, f, lin(0x2fc4a0), R)
    v, f = box(-0.1, 0.1, -0.58, -0.43, 0.42, 0.68)
    acc.mesh(v, f, lambda *a: shade(c, 0.9), R)
    v, f = box(-0.28, 0.28, -0.5, -0.43, 0.18, 0.3)
    acc.mesh(v, f, lin(0x3a2e22), R)
    v, f = box(-0.6, 0.6, -0.5, 0.5, 1.2, 1.38)
    acc.mesh(v, f, lambda i, ctr, n, p: pick(rng, MOSS) if n.z > 0.6 else lin(0xe8b93c), R)


def arch(acc, rng, loc, yaw=0.0, w=2.4, h=2.4):
    R = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(yaw, 4, 'Z')
    for sx in (-w / 2, w / 2):
        for k in range(4):
            v, f = box(sx - 0.32, sx + 0.32, -0.32, 0.32, k * h / 4, (k + 1) * h / 4 - 0.02)
            c = pick(rng, RUIN)
            acc.mesh(v, f, lambda i, ctr, n, p: jit(rng, shade(c, 0.8 + 0.2 * (0.5 - 0.5 * n.y)), 0.03) if n.z < 0.6 else pick(rng, MOSS), R)
    v, f = box(-w / 2 - 0.5, w / 2 + 0.5, -0.38, 0.38, h, h + 0.45)
    acc.mesh(v, f, lambda i, ctr, n, p: pick(rng, MOSS) if n.z > 0.6 else jit(rng, lin(0xc9ad84), 0.03), R)
    for g in range(5):
        gx = -w / 2 + 0.1 + g * (w + 0.0) / 4.5
        v, f = box(gx - 0.14, gx + 0.14, -0.41, -0.37, h + 0.1, h + 0.35)
        acc.mesh(v, f, lin(0xe8b93c if g % 2 else 0x2f8f78), R)
    vine(acc, rng, R @ Vector((-w / 4, -0.38, h)), 1.4)
    vine(acc, rng, R @ Vector((w / 3, -0.38, h)), 1.0)


def torch(acc, flames, rng, loc):
    loc = Vector(loc)
    v, f = prism(6, 0.05, 0.04, 1.05, z0=0, cap=False)
    acc.mesh(v, f, lambda i, c, n, p: jit(rng, lin(0xb98a4a), 0.05), TRS(loc))
    for k in range(3):
        v, f = prism(6, 0.06, 0.06, 0.04, z0=0.2 + k * 0.3)
        acc.mesh(v, f, lin(0x6b4423), TRS(loc))
    v, f = prism(6, 0.07, 0.15, 0.2, z0=1.0)
    acc.mesh(v, f, lambda i, c, n, p: lin(0xd9a760) if n.z > 0.5 else lin(0x7a4a24), TRS(loc))
    v, f = prism(5, 0.12, 0.0, 0.34, z0=1.15, cap=False)
    flames.mesh(v, f, lin(0xffa01e), TRS(loc))
    v, f = prism(5, 0.07, 0.0, 0.24, z0=1.17, cap=False, rot=0.6)
    flames.mesh(v, f, lin(0xfff1b0), TRS(loc + Vector((0.02, 0.0, 0))))


def waterfall(env, wfall, pool, rng, loc, yaw, M_h=4.5):
    """Acantilado de rocas con cascada que cae a una poza."""
    R = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(yaw, 4, 'Z')
    # rocas del acantilado (a ambos lados y detrás de la cortina)
    for k in range(16):
        x = rng.uniform(-3.4, 3.4)
        if abs(x) < 0.9:
            y = rng.uniform(0.6, 1.4)
        else:
            y = rng.uniform(-0.1, 1.2)
        h = M_h * (1 - 0.5 * min(1, abs(x) / 3.6)) * rng.uniform(0.6, 1.0)
        s = rng.uniform(1.0, 1.6)
        v, f = blob(rng, 1, 0.25, rng.random() * 30)
        def fn(i, ctr, n, p):
            if n.z > 0.5:
                return jit(rng, pick(rng, MOSS + [0x3e8e2f]), 0.05)
            return jit(rng, shade(pick(rng, ROCK), 0.75 + 0.25 * max(0, -n.y * 0.6 + 0.4)), 0.04)
        env.mesh(v, f, fn, R @ TRS((x, y + 0.4, h * 0.5), rng.random() * 6.28, (s, s * 0.9, h * 0.55)))
    # roca de arriba (labio)
    v, f = blob(rng, 1, 0.2, 4.0)
    env.mesh(v, f, foliage_color(rng, MOSS, ROCK, ROCK), R @ TRS((0, 1.1, M_h), 0, (1.4, 1.2, 0.5)))
    # cortina de agua: tira curva del labio a la poza (UV v a lo largo para que corra)
    cols = 6
    rows = 8
    W = 1.4
    for j in range(rows):
        for i in range(cols):
            def P(i, j):
                t = j / rows
                x = -W / 2 + W * i / cols
                y = 0.55 - 0.55 * math.sin(t * math.pi / 2) ** 0.5 * 1.0 - 0.15 * t
                z = M_h * (1 - t) - 0.05
                return R @ Vector((x * (1 + 0.15 * t), y, z))
            q = [P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j)]
            uv = [(i / cols, (j + 1) / rows * 2), ((i + 1) / cols, (j + 1) / rows * 2), ((i + 1) / cols, j / rows * 2), (i / cols, j / rows * 2)]
            wfall.face(q, lin(0xffffff), uvs=uv)
    # espuma
    for k in range(9):
        v, f = ico(1)
        s = rng.uniform(0.22, 0.4)
        env.mesh(v, f, lambda *a: jit(rng, lin(0xf4fbff), 0.03), R @ TRS((rng.uniform(-0.9, 0.9), rng.uniform(-0.6, 0.1), 0.0), 0, (s, s, s * 0.5)))
    # poza
    ring = [R @ Vector((2.6 * math.cos(2 * math.pi * k / 18), -1.2 + 1.8 * math.sin(2 * math.pi * k / 18), -0.12)) for k in range(18)]
    pool.face(ring, lin(0xffffff), uvs=[(p.x / 2, p.y / 2) for p in ring])
    for k in range(14):
        p = ring[k * 18 // 14]
        rock(env, rng, (p.x, p.y, -0.1), rng.uniform(0.3, 0.6), 0.55)
    return R


# ---------- suelo de alrededor ----------
def build_ground(L, M, extras):
    """Suelo de selva alrededor del campo (radio ~130 m) con el hueco exacto del outline."""
    cx, cy = L.center
    rings = [0.0]
    r = 0.0
    while r < 135:
        r += max(0.9, 0.085 * r)
        rings.append(r)
    nseg = 72
    bm = bmesh.new()
    center = bm.verts.new((cx, cy, 0))
    prev = None
    grid = []
    for ri, R in enumerate(rings[1:]):
        row = [bm.verts.new((cx + R * math.cos(2 * math.pi * k / nseg + ri * 0.04), cy + R * math.sin(2 * math.pi * k / nseg + ri * 0.04), 0)) for k in range(nseg)]
        grid.append(row)
    for k in range(nseg):
        bm.faces.new((center, grid[0][k], grid[0][(k + 1) % nseg]))
    for ri in range(len(grid) - 1):
        a, b = grid[ri], grid[ri + 1]
        for k in range(nseg):
            bm.faces.new((a[k], b[k], b[(k + 1) % nseg], a[(k + 1) % nseg]))
    me = bpy.data.meshes.new('ground_tmp')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('ground_tmp', me)
    COLL.objects.link(ob)
    sol = ob.modifiers.new('solid', 'SOLIDIFY')
    sol.thickness = 0.3
    sol.offset = -1
    cut = prism_from_poly(L.outline, -2, 2, 'cut_outline')
    b = ob.modifiers.new('b', 'BOOLEAN')
    b.operation = 'DIFFERENCE'
    b.solver = 'EXACT'
    b.object = cut
    apply_all(ob)
    bpy.data.objects.remove(cut)
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < 0.5 or f.calc_center_median().z < -0.05], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    rng = random.Random(21)
    heights = {}
    for v in bm.verts:
        v.co.z = ground_h(L, v.co.x, v.co.y, extras)
    bm.to_mesh(me)
    bm.free()
    # colores por vértice (sombreado suave)
    acc = Acc()
    verts = [v.co.copy() for v in me.vertices]
    faces = [tuple(p.vertices) for p in me.polygons]
    vc = [ground_color(L, p, extras) for p in verts]
    acc.mesh(verts, faces, lambda i, c, n, pts: [vc[k] for k in faces[i]], shared=True)
    bpy.data.objects.remove(ob)
    return acc.build('nocast_ground', M['ground'], smooth=True)


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def channel_k(x, y, extras):
    """0..1: cuánto cae (x, y) dentro de un cauce (1 dentro, baja hasta 0 a 0.9 m de la orilla)."""
    k = 0.0
    for poly, depth in extras.get('channels', []):
        if point_in_poly(x, y, poly):
            return 1.0, depth
        e = min(seg_dist(x, y, poly[j], poly[(j + 1) % len(poly)]) for j in range(len(poly)))
        if e < 0.9:
            return 1 - smooth(0.0, 0.9, e), depth
    return k, 0.0


def ground_h(L, x, y, extras):
    k, depth = channel_k(x, y, extras)
    h = ground_h0(L, x, y, extras)
    return h * (1 - k) + (-depth) * k


def ground_h0(L, x, y, extras):
    d = L.outside(x, y)
    if d <= 0.25:
        return -0.01
    n = noise.noise(Vector((x * 0.18, y * 0.18, 1.3)))
    n2 = noise.noise(Vector((x * 0.05, y * 0.05, 7.1)))
    h = -0.01 + smooth(0.3, 2.0, d) * 0.06 * n
    # lomas suaves a partir de 5 m (nada alto donde puede ir la cámara de seguimiento)
    h += smooth(5, 16, d) * (0.5 + 0.9 * (0.5 + 0.5 * n2))
    # anillo de colinas que cierra la escena a lo lejos
    r = math.hypot(x - L.center[0], y - L.center[1])
    h += smooth(38, 80, r) * (3 + 5 * (0.5 + 0.5 * noise.noise(Vector((x * 0.03, y * 0.03, 2.2)))))
    # pozas y cauces
    for (px, py, rad, depth) in extras.get('dips', []):
        k = 1 - smooth(rad * 0.6, rad * 1.6, math.hypot(x - px, y - py))
        h = h * (1 - k) + (-depth) * k
    return h


def ground_color(L, p, extras):
    d = L.outside(p.x, p.y)
    n = noise.noise(Vector((p.x * 0.3, p.y * 0.3, 4.2)))
    c = mix(lin(GROUND_NEAR), lin(GROUND_MID), smooth(2, 12, d) * 0.8 + 0.2 * n)
    c = mix(c, lin(GROUND_FAR), smooth(25, 70, d))
    # claros de tierra
    dirt = noise.noise(Vector((p.x * 0.22, p.y * 0.22, 9.0)))
    if d > 1.0:
        c = mix(c, lin(DIRT), smooth(0.35, 0.6, dirt) * 0.55)
    # pie de los muros: sombra
    c = shade(c, 0.78 + 0.22 * smooth(0.0, 0.7, d))
    for (px, py, rad, depth) in extras.get('dips', []):
        k = 1 - smooth(rad * 0.8, rad * 1.5, math.hypot(p.x - px, p.y - py))
        c = mix(c, lin(0x4a3c28), k * 0.8)
    k, _ = channel_k(p.x, p.y, extras)
    c = mix(c, lin(0x4a3c28), k * 0.85)
    return c


# ---------- reparto del decorado ----------
NOGO = []  # cauces: el decorado no cae dentro


def scatter(L, rng, n, dmin, dmax, spacing, taken, avoid=None, box_pad=None, tries=120):
    """Puntos fuera del contorno a distancia [dmin, dmax], separados entre sí."""
    out = []
    x0, x1, y0, y1 = L.box
    pad = dmax + 1
    for _ in range(n):
        for _t in range(tries):
            x = rng.uniform(x0 - pad, x1 + pad)
            y = rng.uniform(y0 - pad, y1 + pad)
            d = L.outside(x, y)
            if not (dmin <= d <= dmax):
                continue
            if avoid and avoid(x, y, d):
                continue
            if any(point_in_poly(x, y, poly) or min(seg_dist(x, y, poly[j], poly[(j + 1) % len(poly)]) for j in range(len(poly))) < 0.9
                   for poly, _ in NOGO):
                continue
            if any((x - a) ** 2 + (y - b) ** 2 < (spacing + r) ** 2 for a, b, r in taken):
                continue
            taken.append((x, y, spacing * 0.5))
            out.append((x, y, d))
            break
    return out


def river_streams(L):
    """Si un agua del hoyo toca el contorno por la izquierda (el río), devuelve su franja de entrada y,
    si sale por la derecha, la de salida: ((x, y0, y1), (x, y0, y1) | None)."""
    x0, x1 = L.box[0], L.box[1]
    left = right = None
    for w in L.water:
        xs = [p[0] for p in w]
        if min(xs) < x0 + 0.3:
            ys = [p[1] for p in w if p[0] < x0 + 0.3]
            left = (x0, min(ys), max(ys))
        if max(xs) > x1 - 0.3:
            ys = [p[1] for p in w if p[0] > x1 - 0.3]
            right = (x1, min(ys), max(ys))
    return (left, right) if left else None


def build_stream(acc, extras, rng, xa, xb, y0, y1, widen=0.0, depth=0.3):
    """Arroyo fuera del campo: franja de agua a y = -0.06 de xa a xb con orillas onduladas y su cauce."""
    n = max(4, int(abs(xb - xa) / 0.8))
    top, bot = [], []
    for k in range(n + 1):
        t = k / n
        x = xa + (xb - xa) * t
        # junto al campo la anchura es la del río; lejos se ensancha y serpentea
        far = min(1.0, abs(x - (xa if abs(xa) < abs(xb) else xb)) / 6)
        wob = 0.35 * far * math.sin(t * 7 + rng.random() * 0.3)
        g = widen * far
        top.append((x, y1 + g * 0.5 + wob))
        bot.append((x, y0 - g * 0.5 + wob))
    poly = top + bot[::-1]
    if poly_area(poly) < 0:
        poly = poly[::-1]
    acc.face([(x, y, -0.06) for x, y in poly], lin(0xffffff), uvs=[(x / 2, y / 2) for x, y in poly])
    extras.setdefault('channels', []).append((poly, depth))


def build_env(L, M):
    rng = random.Random(1234)
    obs = []
    x0, x1, y0, y1 = L.box
    cx = L.center[0]
    # lo alto, al fondo (más allá del hoyo, -z del juego = +y de Blender); detrás del tee, nada alto
    back_y = y1  # fondo (lado del hoyo)
    tee_side = lambda y: y < y0 + 3  # junto al tee
    taken = []
    extras = {'dips': []}
    env = Acc()     # rocas, ruinas, troncos
    flora = Acc()   # helechos, flores, matas (sin sombra)
    flames = Acc()
    wfall = Acc()
    poolw = Acc()

    # --- fondo: templo escalonado y cascada ---
    temple_pos = (cx + 5.5, back_y + 15.5)
    temple(env, rng, (*temple_pos, -0.2), yaw=-0.3, scale=1.25)
    taken.append((*temple_pos, 6.5))
    # la cascada que alimenta el río: a la izquierda, a la altura del río, mirando al campo
    streams = river_streams(L)
    if streams:
        (sx, sy0, sy1), right = streams
        ry = (sy0 + sy1) / 2
        wf_pos = (x0 - 9.8, ry)
        waterfall(env, wfall, poolw, rng, (*wf_pos, 0), yaw=math.pi / 2, M_h=4.6)
        extras['dips'].append((wf_pos[0] + 1.2, wf_pos[1], 2.6, 0.35))
        taken.append((*wf_pos, 4.0))
        # arroyo de la poza al río (llega al muro del contorno: el agua pasa por debajo)
        acc_s = Acc()
        build_stream(acc_s, extras, rng, x0 - 7.0, x0 + 0.1, sy0, sy1, widen=0.5)
        if right:
            (rx, ry0, ry1) = right
            build_stream(acc_s, extras, rng, x1 - 0.1, x1 + 26, ry0, ry1, widen=1.6)
        obs.append(acc_s.build('nocast_anim_water_stream', M['water']))
        NOGO.extend(extras['channels'])
        # rocas en las orillas
        for poly, _ in extras['channels']:
            for j in range(0, len(poly), 2):
                px, py = poly[j]
                if L.outside(px, py) > 0.8 and abs(px) < x1 + 14:
                    rock(env, rng, (px + rng.uniform(-0.3, 0.3), py + (0.35 if j < len(poly) / 2 else -0.35) * (1 if py > ry else -1), -0.1), rng.uniform(0.2, 0.4), 0.55)
    else:
        wf_pos = (cx - 7.5, back_y + 12.0)
        waterfall(env, wfall, poolw, rng, (*wf_pos, 0), yaw=0.45, M_h=4.6)
        extras['dips'].append((wf_pos[0] + 0.3, wf_pos[1] - 1.2, 2.6, 0.35))
        taken.append((*wf_pos, 4.0))
    # río que sale de la poza y se aleja hacia un lado
    # (columnas y arco del camino al templo)
    arch(env, rng, (cx + 4.2, back_y + 7.0, 0.0), yaw=-0.35, w=2.4, h=2.3)
    taken.append((cx + 4.2, back_y + 7.0, 2.2))
    for (px, py, hh) in ((cx + 1.0, back_y + 9.5, 1.6), (cx + 8.0, back_y + 9.0, 2.2), (cx + 10.5, back_y + 4.5, 1.2), (cx - 11.5, back_y + 3.5, 1.0)):
        column(env, rng, (px, py, 0), h=hh, r=0.3, broken=True)
        taken.append((px, py, 0.8))
    # cabezas de piedra a los lados, mirando al campo
    for (px, py, yaw) in ((x0 - 6.0, (y0 + y1) / 2 + 4, math.pi / 2), (x1 + 6.2, (y0 + y1) / 2 - 5, -math.pi / 2)):
        stone_head(env, rng, (px, py, 0), yaw=yaw, s=1.1)
        taken.append((px, py, 1.2))
    # bloques caídos y muretes en ruinas (bajos, cerca del campo)
    for (x, y, d) in scatter(L, rng, 14, 2.5, 9, 1.2, taken):
        if d < 4.5:
            stone_block(env, rng, (x, y, -0.05), rng.uniform(0.4, 0.7), rng.uniform(0.35, 0.6), rng.uniform(0.25, 0.45), rng.random() * 6, (rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15)), moss=0.8)
        else:
            stone_block(env, rng, (x, y, -0.05), rng.uniform(0.6, 1.1), rng.uniform(0.5, 0.9), rng.uniform(0.4, 0.8), rng.random() * 6, (rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2)), moss=0.7)
    # rocas musgosas
    for (x, y, d) in scatter(L, rng, 22, 0.9, 14, 0.9, taken):
        s = 0.25 + 0.35 * min(1, d / 6) * rng.uniform(0.6, 1.4)
        if d < 4.5:
            s = min(s, 0.4)
        rock(env, rng, (x, y, -0.02), s, rng.uniform(0.5, 0.8))
    # antorchas: a la vista junto al tee y al hoyo, fuera de la pista
    for (gx, gy) in (L.tee, L.cup):
        for _ in range(2):
            # nunca detrás del tee (ahí va la cámara al sacar)
            pts = scatter(L, rng, 1, 1.2, 2.0, 2.5, taken, avoid=lambda x, y, d, gx=gx, gy=gy: math.hypot(x - gx, y - gy) > 4.5 or y < L.tee[1] + 2.0)
            for (x, y, d) in pts:
                torch(env, flames, rng, (x, y, -0.02))

    # --- árboles y palmeras (anim_leaves_*: origen en la base del tronco) ---
    trees = []
    def far_enough(x, y, d):
        # junto al tee (y por detrás) solo lejos
        if y < y0 + 2 and d < 9:
            return True
        return False
    for (x, y, d) in scatter(L, rng, 22, 5.5, 11, 2.6, taken, avoid=far_enough):
        trees.append(('palm' if rng.random() < 0.55 else 'tree', x, y, d))
    for (x, y, d) in scatter(L, rng, 14, 11, 20, 4.0, taken, avoid=far_enough):
        trees.append(('tree' if rng.random() < 0.6 else 'palm', x, y, d))
    trees = trees[:36]
    for k, (kind, x, y, d) in enumerate(trees):
        acc = Acc()
        gz = ground_h(L, x, y, extras)
        if kind == 'palm':
            # se inclinan hacia fuera: las hojas no tapan la pista vista desde arriba
            yaw = math.atan2(y - L.center[1], x - L.center[0]) + rng.uniform(-0.7, 0.7)
            palm(acc, rng, (x, y, gz - 0.05), height=rng.uniform(3.6, 5.2) * (1 + 0.15 * min(1, d / 20)), yaw=yaw, lean=rng.uniform(0.15, 0.35))
        else:
            jungle_tree(acc, rng, (x, y, gz - 0.05), height=rng.uniform(4.5, 6.5) * (1 + 0.3 * min(1, d / 25)), yaw=rng.random() * 6)
        obs.append(acc.build(f'anim_leaves_{kind}_{k:02d}', M['leafds'], origin=(x, y, gz)))
    # árboles lejanos (estáticos, una sola malla)
    far = Acc()
    for (x, y, d) in scatter(L, rng, 26, 9, 24, 3.2, taken, avoid=far_enough):
        gz = ground_h(L, x, y, extras)
        if rng.random() < 0.6:
            jungle_tree(far, rng, (x, y, gz - 0.1), height=rng.uniform(5, 8), yaw=rng.random() * 6)
        else:
            palm(far, rng, (x, y, gz - 0.1), height=rng.uniform(4.5, 6.5), yaw=rng.random() * 6, lean=0.3)
    for (x, y, d) in scatter(L, rng, 60, 24, 62, 4.5, taken):
        gz = ground_h(L, x, y, extras)
        if rng.random() < 0.7:
            jungle_tree(far, rng, (x, y, gz - 0.1), height=rng.uniform(6, 10), yaw=rng.random() * 6, lod=True)
        else:
            palm(far, rng, (x, y, gz - 0.1), height=rng.uniform(5, 7), yaw=rng.random() * 6, lean=0.25, lod=True)
    obs.append(far.build('vis_env_far_trees', M['leafds']))

    # --- matorral: bolas de hojas medio enterradas que cierran la selva (bajas cerca del campo) ---
    fn = foliage_color(rng, LEAF_LIGHT, LEAF, LEAF_DARK)
    for (x, y, d) in scatter(L, rng, 70, 2.2, 16, 1.1, taken):
        gz = ground_h(L, x, y, extras)
        hmax = 0.55 if d < 4.5 else 1.3
        for j in range(rng.randint(1, 3)):
            r = rng.uniform(0.45, 0.8) * (1 if d > 4.5 else 0.8)
            v, f = blob(rng, 1, 0.25, rng.random() * 90)
            flora.mesh(v, f, fn, TRS((x + rng.uniform(-0.5, 0.5), y + rng.uniform(-0.5, 0.5), gz + hmax * 0.25), rng.random() * 6, (r * 1.2, r, min(hmax, r * 0.9) * 0.8)))

    # --- sotobosque ---
    for (x, y, d) in scatter(L, rng, 110, 0.45, 5.0, 0.5, taken):
        gz = ground_h(L, x, y, extras)
        r = rng.random()
        if r < 0.45:
            fern(flora, rng, (x, y, gz), size=rng.uniform(0.45, 0.7) if d < 2 else rng.uniform(0.6, 0.95))
        elif r < 0.68:
            flower_clump(flora, rng, (x, y, gz), n=rng.randint(2, 4))
        elif r < 0.82:
            heliconia(flora, rng, (x, y, gz), h=rng.uniform(0.45, 0.6) if d < 2 else rng.uniform(0.6, 0.9))
        else:
            bush(flora, rng, (x, y, gz), size=0.5 if d < 2 else rng.uniform(0.6, 0.9))
    for (x, y, d) in scatter(L, rng, 60, 5.0, 22, 1.2, taken):
        gz = ground_h(L, x, y, extras)
        r = rng.random()
        if r < 0.45:
            fern(flora, rng, (x, y, gz), size=rng.uniform(0.8, 1.3))
        elif r < 0.75:
            bush(flora, rng, (x, y, gz), size=rng.uniform(0.8, 1.4))
        else:
            flower_clump(flora, rng, (x, y, gz), n=4)
    obs.append(env.build('vis_env_ruins', M['vc']))
    obs.append(flora.build('nocast_env_flora', M['leafds']))
    obs.append(flames.build('nocast_torch_flames', M['flame']))
    obs.append(wfall.build('nocast_anim_water_fall', M['fall']))
    obs.append(poolw.build('nocast_anim_water_pool', M['water']))
    return obs, extras


def setup_materials():
    return {
        'grass': mat_vc('selva_grass', 0.92),
        'wall': mat_vc('selva_wall', 0.88),
        'vc': mat_vc('selva_stone', 0.9),
        'ground': mat_vc('selva_ground', 0.95),
        'leafds': mat_vc('selva_leaf', 0.8, double=True),
        'flame': mat_vc('selva_flame', 0.5, double=True, emissive=2.5),
        'water': mat_tex('selva_water', water_tex(), alpha=0.86, rough=0.12, blend=True),
        'fall': mat_tex('selva_fall', fall_tex(), alpha=0.9, rough=0.2, blend=True, emissive=0.3),
        'ao': mat_tex('selva_ao', ao_tex(), rough=1.0, blend=True),
    }


# ---------- render de comprobación ----------
def render_checks(L, outdir, tag='selva', only=''):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 16
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 800
    sc.render.film_transparent = False
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = lin(0xbfe6cf)
    bg.inputs['Strength'].default_value = 0.9
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 3.2
    sun.angle = 0.1
    so = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(so)
    d = Vector((-0.45, 0.3, 0.85))  # sunDir del tema (juego x, y, z) -> Blender (x, -z, y)
    d = Vector((-0.45, -0.3, 0.85)).normalized()
    so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('cam')
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    shots = []
    cx, cy = L.center
    # vista general desde detrás del tee (como el overview del juego)
    shots.append(('overview', Vector((cx, L.box[2] - 26, 31)), Vector((cx, cy + 1.5, 0)), 50))
    # cámara de juego detrás de la bola en el tee, mirando al primer tramo
    tx, ty = L.tee
    shots.append(('tee', Vector((tx - 0.6, ty - 3.4, 1.6)), Vector((tx + 2.5, ty + 4.0, 0.15)), 55))
    # cenital
    shots.append(('top', Vector((cx, cy, 60)), Vector((cx, cy + 0.01, 0)), 40))
    # el fondo con el templo
    shots.append(('back', Vector((cx + 2, L.box[3] - 4, 3.0)), Vector((cx + 1, L.box[3] + 12, 2.0)), 60))
    out = []
    for name, pos, look, fov in shots:
        if only and name not in only.split(','):
            continue
        co.location = pos
        co.rotation_euler = (look - pos).to_track_quat('-Z', 'Y').to_euler()
        cam.lens_unit = 'FOV'
        cam.angle = math.radians(fov)
        cam.clip_end = 400
        sc.render.filepath = os.path.join(outdir, f'{tag}_{name}.png')
        bpy.ops.render.render(write_still=True)
        out.append(sc.render.filepath)
    bpy.data.objects.remove(so)
    bpy.data.objects.remove(co)
    return out


def pack_glb(path):
    """Aligera el glb sin WebAssembly: normales a BYTE normalizado (KHR_mesh_quantization) y colores a
    UNSIGNED_BYTE normalizado (glTF básico). Las posiciones quedan en float para no tocar los nodos."""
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


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'selva-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'selva.blend'))
    ap.add_argument('--render', default='')
    ap.add_argument('--only-render', default='', help='lista de vistas: overview,tee,top,back')
    a = ap.parse_args(argv)
    with open(a.layout) as fh:
        L = Layout(json.load(fh))
    reset()
    M = setup_materials()
    build_floor(L, M)
    build_walls(L, M)
    build_water(L, M)
    build_sand(L, M)
    build_fords(L, M)
    build_ramps(L, M)
    env, extras = build_env(L, M)
    build_ground(L, M, extras)
    tris = 0
    for ob in COLL.objects:
        if ob.type == 'MESH':
            tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for ob in sorted((o for o in COLL.objects if o.type == 'MESH'), key=lambda o: -len(o.data.polygons))[:12]:
        print('  ', ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons))
    print(f'triangulos: {tris}  nodos: {sum(1 for o in COLL.objects if o.type == "MESH")}')
    os.makedirs(os.path.dirname(a.glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True,
        export_vertex_color='MATERIAL', export_all_vertex_colors=False, export_lights=False, export_cameras=False,
        export_draco_mesh_compression_enable=False, export_extras=False, export_image_format='AUTO', export_tangents=False,
    )
    pack_glb(a.glb)
    bpy.context.preferences.filepaths.save_version = 0  # sin selva.blend1
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
    print('glb', a.glb, os.path.getsize(a.glb))
    if a.render:
        for p in render_checks(L, a.render, only=a.only_render):
            print('render', p)


if __name__ == '__main__':
    main()
