# Modelo visual del hoyo 'La Selva Esmeralda' (tema jungle), hecho con bpy.
#
# Lee el trazado de layout.json (lo vuelca export_layout.mjs desde courses.js: la
# física manda) y construye solo el campo y las estructuras: césped a cuadros
# sobre el outline, el zócalo de la maqueta, un muro por segmento, la cubeta del
# agua, la rampa, el vado, y el templo con sus ruinas (arco, columnas, cabezas y
# bloques). El agua, los árboles, las plantas y el terreno de alrededor los pone el
# motor. Exporta public/models/selva-blender.glb (+Y arriba), las zonas ocupadas
# (selva-blender.keepout.json) y guarda selva.blend.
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

CUP_R = 0.24
SINK = 1.5  # zócalo enterrado de cada estructura: cubre las lomas del terreno del motor

# ---------- paleta (sRGB, la del tema jungle algo más viva) ----------
GRASS_A, GRASS_B = 0x6cae36, 0x5b9c2b  # cuadros del fairway
MOSS = [0x5a9e2f, 0x4f8f2a, 0x6aac36]
RUIN = [0xbfa27a, 0xb09470, 0xc9ad84, 0xa88d68]  # piedra vieja del templo
LEAF = [0x2f8a3a, 0x3e9a32, 0x4fae38, 0x5fbf3c]
WOOD = [0x8a5a32, 0x9a6a3a, 0x7e5230]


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
    # bajo el tablero del puente no hay césped (en los extremos irían a la misma altura y parpadearían)
    for i, br in enumerate(L.d.get('model', {}).get('bridges') or BRIDGES):
        za, zb = sorted((br['z0'], br['z1']))
        cutters.append(prism_from_poly([(br['x0'], -za), (br['x1'], -za), (br['x1'], -zb), (br['x0'], -zb)], -1, 1, f'cut_b{i}'))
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
            # (la sombra al pie de los muros la pinta el motor con sus muros)
            k = cell_jit[(cx, cy)]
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


# Puente del río si courses.js no trae model.bridges (los mismos valores que allí)
BRIDGES = [{'x0': 5.2, 'x1': 6.8, 'z0': 9.0, 'z1': 6.1, 'h': 0.25, 'axis': 'z'}]


def bridge_y(b, z):
    """Altura del tablero (superficie de rodadura) en z del juego: h·sin(π·t), t = (z - z0)/(z1 - z0). La misma
    función que usa el motor para subir la bola: el tablero la sigue al mm."""
    t = (z - b['z0']) / (b['z1'] - b['z0'])
    return b['h'] * math.sin(math.pi * t) if 0 <= t <= 1 else 0.0


def build_bridges(L, M):
    """Puente de madera arqueado sobre el paso del río: tablones sobre el perfil, largueros a los lados (enrasados
    con el tablero: no hacen de pretil), pilotes que bajan al agua y barandilla de postes finos con pasamanos alto
    (y + 0.58): la bola pasa por debajo, se ve que no es un muro. La física es plana."""
    rng = random.Random(9)
    acc = Acc()
    bridges = L.d.get('model', {}).get('bridges') or BRIDGES
    for b in bridges:
        assert b.get('axis', 'z') == 'z', 'solo puentes que se cruzan a lo largo de z'
        x0, x1 = b['x0'], b['x1']
        za, zb = sorted((b['z0'], b['z1']))
        Y = lambda z: bridge_y(b, z)
        P = lambda x, z, y: Vector((x, -z, y))  # juego -> Blender
        # tablones atravesados, con una junta oscura entre uno y otro
        n = max(6, round((zb - za) / 0.16))
        gap = 0.014
        for k in range(n):
            z0, z1 = za + (zb - za) * k / n, za + (zb - za) * (k + 1) / n
            c = jit(rng, pick(rng, [0x9a6a3a, 0x8a5a32, 0xa8784a, 0x946436]), 0.05)
            g0, g1 = z0 + gap / 2, z1 - gap / 2
            # algún tablón un poco más corto o más largo por los lados (hecho a mano)
            e0 = x0 - rng.uniform(0.0, 0.03)
            e1 = x1 + rng.uniform(0.0, 0.03)
            top = [P(e0, g0, Y(g0)), P(e1, g0, Y(g0)), P(e1, g1, Y(g1)), P(e0, g1, Y(g1))]
            acc.face(top if True else top, [c, shade(c, 0.95), shade(c, 0.9), c])
            th = 0.05
            for zz in (g0, g1):
                side = [P(e0, zz, Y(zz) - th), P(e1, zz, Y(zz) - th), P(e1, zz, Y(zz)), P(e0, zz, Y(zz))]
                acc.face(side if zz == g0 else side[::-1], shade(c, 0.7))
            # junta
            if k < n - 1:
                j0, j1 = g1, z1 + gap / 2
                acc.face([P(x0, j0, Y(j0) - 0.02), P(x1, j0, Y(j0) - 0.02), P(x1, j1, Y(j1) - 0.02), P(x0, j1, Y(j1) - 0.02)], lin(0x2e1d10))
        # largueros: vigas a los lados, por fuera del carril, con la cara de arriba enrasada con el tablero
        m = 24
        beam = lin(0x6c4326)
        for (bx0, bx1) in ((x0 - 0.11, x0 - 0.01), (x1 + 0.01, x1 + 0.11)):
            for k in range(m):
                z0, z1 = za + (zb - za) * k / m, za + (zb - za) * (k + 1) / m
                y0, y1 = Y(z0) + 0.005, Y(z1) + 0.005
                bot0, bot1 = min(-0.2, y0 - 0.16), min(-0.2, y1 - 0.16)
                acc.face([P(bx0, z0, y0), P(bx1, z0, y0), P(bx1, z1, y1), P(bx0, z1, y1)], shade(beam, 1.1))
                acc.face([P(bx0, z0, bot0), P(bx0, z0, y0), P(bx0, z1, y1), P(bx0, z1, bot1)], beam)
                acc.face([P(bx1, z1, bot1), P(bx1, z1, y1), P(bx1, z0, y0), P(bx1, z0, bot0)], shade(beam, 0.85))
            for zz in (za, zb):
                acc.face([P(bx0, zz, -0.2), P(bx1, zz, -0.2), P(bx1, zz, Y(zz) + 0.005), P(bx0, zz, Y(zz) + 0.005)], shade(beam, 0.8))
        # pilotes en el agua y postes de la barandilla (sobre los largueros)
        posts = [za + (zb - za) * f for f in (0.04, 0.27, 0.5, 0.73, 0.96)]
        rail_h = 0.58
        for xp in (x0 - 0.06, x1 + 0.06):
            for zp in posts:
                yt = Y(zp) + rail_h + 0.05
                v, f = prism(6, 0.04, 0.035, yt + 0.5, z0=-0.5, rot=rng.random())
                acc.mesh(v, f, lambda i, c, nr, p_: jit(rng, lin(0x7a4c2a) if nr.z < 0.5 else lin(0xb98a4a), 0.05), TRS(P(xp, zp, 0)))
                # atadura de cuerda bajo el pasamanos
                v, f = prism(6, 0.05, 0.05, 0.05, z0=Y(zp) + rail_h - 0.07)
                acc.mesh(v, f, lin(0xd9b77a), TRS(P(xp, zp, 0)))
            for zp in (za + (zb - za) * 0.385, za + (zb - za) * 0.615):
                # pilotes gruesos en mitad del río, de la viga al fondo
                v, f = prism(7, 0.07, 0.065, Y(zp) + 0.6, z0=-0.6, rot=rng.random())
                acc.mesh(v, f, lambda i, c, nr, p_: jit(rng, lin(0x5a3a20), 0.06), TRS(P(xp + (0.03 if xp > x1 else -0.03), zp, 0)))
            # pasamanos: listón que sigue el arco por encima de la bola
            k = 16
            for j in range(k):
                z0, z1 = posts[0] + (posts[-1] - posts[0]) * j / k, posts[0] + (posts[-1] - posts[0]) * (j + 1) / k
                y0, y1 = Y(z0) + rail_h, Y(z1) + rail_h
                w, h = 0.035, 0.03
                c = jit(rng, lin(0xa8784a), 0.04)
                q = lambda dx, dy, z, y: P(xp + dx, z, y + dy)
                acc.face([q(-w, h, z0, y0), q(w, h, z0, y0), q(w, h, z1, y1), q(-w, h, z1, y1)], shade(c, 1.1))
                acc.face([q(-w, -h, z0, y0), q(-w, h, z0, y0), q(-w, h, z1, y1), q(-w, -h, z1, y1)], c)
                acc.face([q(w, -h, z1, y1), q(w, h, z1, y1), q(w, h, z0, y0), q(w, -h, z0, y0)], shade(c, 0.85))
                acc.face([q(-w, -h, z1, y1), q(w, -h, z1, y1), q(w, -h, z0, y0), q(-w, -h, z0, y0)], shade(c, 0.6))
            # cuerda que cuelga entre poste y poste (por fuera, bajo el pasamanos)
            for zp0, zp1 in zip(posts, posts[1:]):
                k = 6
                pts = []
                for j in range(k + 1):
                    z = zp0 + (zp1 - zp0) * j / k
                    sag = 0.1 * math.sin(math.pi * j / k)
                    pts.append(P(xp + (0.035 if xp > x1 else -0.035), z, Y(z) + rail_h - 0.06 - sag))
                for p0, p1 in zip(pts, pts[1:]):
                    d = Vector((0, 0, 0.012))
                    acc.face([p0 - d, p1 - d, p1 + d, p0 + d], lin(0xc9a66a))
    if len(acc):
        # dentro del campo, en coordenadas del juego tal cual: no es vis_struct_ (el motor no lo asienta en su terreno)
        return [acc.build('vis_bridge', M['struct'])]
    return []


def poly_area(poly):
    return sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly))) / 2


# ---------- piezas de selva ----------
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
    stone_block(acc, rng, loc - Vector((0, 0, SINK)), r * 2.8, r * 2.8, 0.22 + SINK, rng.random() * 0.2, moss=0.6)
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
        v, f = box(-w / 2, w / 2, -w / 2, w / 2, -SINK if k == 0 else z, z + th - 0.03)  # bajo la cornisa: sin caras coplanarias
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
        v, f = box(-0.75, 0.75, -y0 - 0.0, -y0 + 0.5 + 0, -SINK, top_z * (s + 1) / steps)
        acc.mesh(v, f, lambda i, c, n, p: jit(rng, lin(0xd8bf94) if n.z > 0.6 else lin(0xb89c74), 0.04), R)
    # alfardas a los lados de la escalinata
    for sx in (-0.9, 0.9):
        v, f = box(sx - 0.15, sx + 0.15, -(7.0 / 2 + 0.9), -(3.1 / 2), -SINK, 0.3)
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
    v, f = box(-0.5, 0.5, -0.45, 0.45, -SINK, 1.2)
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
            v, f = box(sx - 0.32, sx + 0.32, -0.32, 0.32, -SINK if k == 0 else k * h / 4, (k + 1) * h / 4 - 0.02)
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


# ---------- reparto del decorado ----------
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
            if any((x - a) ** 2 + (y - b) ** 2 < (spacing + r) ** 2 for a, b, r in taken):
                continue
            taken.append((x, y, spacing * 0.5))
            out.append((x, y, d))
            break
    return out


def zone_poly(R, x0, x1, y0, y1, margin=0.5):
    """Huella (rectángulo local, con margen) en coordenadas del juego [[x, z], ...]."""
    out = []
    for x, y in ((x0 - margin, y0 - margin), (x1 + margin, y0 - margin), (x1 + margin, y1 + margin), (x0 - margin, y1 + margin)):
        p = R @ Vector((x, y, 0))
        out.append([round(p.x, 2), round(-p.y, 2)])
    return out


def struct_node(acc, name, M, loc, zone, zones):
    acc.build(name, M['struct'], origin=(loc[0], loc[1], 0.0))
    zones.append({'node': name, **zone})


# Dónde va cada estructura, en coordenadas del juego (x, z). Elegido con el terreno del motor para este hoyo
# (sin hoyo grounded: junto a la pista queda a -0.95 y sube en lomas): el templo, en la loma del fondo (≈1.6 m)
# con la escalinata a 5 m del contorno; nada en el río del motor (x 14..20); lo alto a más de 4.5 m del contorno.
TEMPLE = (5.0, -27.5, -0.3, 1.25)  # x, z, giro, escala
ARCH = (-3.0, -23.5, 0.25)
COLUMNS = [(-6.5, -24.0, 1.6), (11.0, -24.5, 2.2), (11.0, -21.0, 1.2), (-11.5, -20.5, 1.0)]
HEADS = [(-14.0, -4.0, math.pi / 2), (12.8, 5.0, -math.pi / 2)]


def build_structures(L, M):
    """Templo, arco, columnas, cabezas de piedra y bloques caídos. Cada uno es un nodo vis_struct_* con el origen en
    el centro de su base (y = 0): el motor lo asienta en su terreno (y = altura del terreno en el origen). Su zócalo
    se entierra SINK m para cubrir las lomas. Devuelve las zonas ocupadas para model.zones de courses.js."""
    rng = random.Random(1234)
    zones = []
    taken = []
    gx = lambda x, z: (x, -z)  # juego -> Blender
    # templo escalonado al fondo, mirando al campo (la escalinata hacia -y local = hacia el campo)
    x, z, yaw, sc = TEMPLE
    loc = gx(x, z)
    acc = Acc()
    temple(acc, rng, (*loc, 0.0), yaw=yaw, scale=sc)
    R = Matrix.Translation((*loc, 0)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((sc, sc, sc, 1))
    struct_node(acc, 'vis_struct_temple', M, loc, {'poly': zone_poly(R, -3.6, 3.6, -4.4, 3.6, 0.5 / sc), 'flat': True}, zones)
    taken.append((*loc, 6.5))
    # arco en ruinas, a un lado del camino al templo
    x, z, yaw = ARCH
    loc = gx(x, z)
    acc = Acc()
    arch(acc, rng, (*loc, 0.0), yaw=yaw, w=2.4, h=2.3)
    R = Matrix.Translation((*loc, 0)) @ Matrix.Rotation(yaw, 4, 'Z')
    struct_node(acc, 'vis_struct_arch', M, loc, {'poly': zone_poly(R, -1.8, 1.8, -0.45, 0.45), 'flat': True}, zones)
    taken.append((*loc, 2.4))
    # columnas rotas
    for k, (x, z, hh) in enumerate(COLUMNS):
        loc = gx(x, z)
        acc = Acc()
        column(acc, rng, (*loc, 0), h=hh, r=0.3, broken=True)
        struct_node(acc, f'vis_struct_column_{k:02d}', M, loc, {'x': x, 'z': z, 'r': 0.95, 'flat': True}, zones)
        taken.append((*loc, 0.9))
    # cabezas de piedra a los lados, mirando al campo
    for k, (x, z, yaw) in enumerate(HEADS):
        loc = gx(x, z)
        acc = Acc()
        stone_head(acc, rng, (*loc, 0), yaw=yaw, s=1.1)
        R = Matrix.Translation((*loc, 0)) @ Matrix.Rotation(yaw, 4, 'Z')
        struct_node(acc, f'vis_struct_head_{k:02d}', M, loc, {'poly': zone_poly(R, -0.66, 0.66, -0.64, 0.55), 'flat': True}, zones)
        taken.append((*loc, 1.3))
    # bloques caídos (bajos cerca del campo, para no tapar la cámara), fuera del río del motor
    river = lambda bx, by, d: bx > 13.0 or by > L.box[3] + 3.5  # al fondo ya está el templo
    for k, (bx, by, d) in enumerate(scatter(L, rng, 12, 2.5, 9, 1.4, taken, avoid=river)):
        acc = Acc()
        big = d >= 4.5
        sx, sy = rng.uniform(0.6, 1.1) if big else rng.uniform(0.4, 0.7), rng.uniform(0.5, 0.9) if big else rng.uniform(0.35, 0.6)
        sz = rng.uniform(0.4, 0.8) if big else rng.uniform(0.25, 0.45)
        yaw = rng.random() * 6
        stone_block(acc, rng, (bx, by, -SINK), sx, sy, sz + SINK, yaw, (rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12)), moss=0.75)
        r = round(math.hypot(sx, sy) / 2 + 0.5, 2)
        struct_node(acc, f'vis_struct_block_{k:02d}', M, (bx, by), {'x': round(bx, 2), 'z': round(-by, 2), 'r': r}, zones)
    return zones


def setup_materials():
    return {
        'grass': mat_vc('selva_grass', 0.92),
        'vc': mat_vc('selva_stone', 0.9),
        'struct': mat_vc('selva_ruins', 0.9, double=True),  # doble cara: las hojas de las lianas son planos
    }


# ---------- render de comprobación ----------
def render_checks(L, outdir, tag='selva', only='', heights=None):
    """Imágenes de comprobación. Sin el terreno del motor: un plano a -0.95 (su altura junto a la pista) y, si se
    pasa heights ({nodo: y}), cada vis_struct_* subido a la altura del terreno del motor en su origen."""
    sc = bpy.context.scene
    tmp = []
    if heights:
        for name, y in heights.items():
            ob = bpy.data.objects.get(name)
            if ob:
                ob.location.z = y
    me = bpy.data.meshes.new('ground_preview')
    cx0, cy0 = L.center
    me.from_pydata([(cx0 - 90, cy0 - 90, -0.95), (cx0 + 90, cy0 - 90, -0.95), (cx0 + 90, cy0 + 90, -0.95), (cx0 - 90, cy0 + 90, -0.95)], [], [(0, 1, 2, 3)])
    gm = bpy.data.materials.new('ground_preview')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(0x3f7f2f)
    me.materials.append(gm)
    gp = bpy.data.objects.new('ground_preview', me)
    sc.collection.objects.link(gp)
    tmp.append(gp)
    # agua del motor (a -0.12) bajo los huecos del césped, solo para ver el puente con su río
    x0, x1, y0, y1 = L.box
    me = bpy.data.meshes.new('water_preview')
    me.from_pydata([(x0, y0, -0.12), (x1, y0, -0.12), (x1, y1, -0.12), (x0, y1, -0.12)], [], [(0, 1, 2, 3)])
    wm = bpy.data.materials.new('water_preview')
    wm.use_nodes = True
    wm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(0x2aa6b8)
    wm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.15
    me.materials.append(wm)
    wp = bpy.data.objects.new('water_preview', me)
    sc.collection.objects.link(wp)
    tmp.append(wp)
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
    # el puente: desde atrás, como la cámara de juego, y de lado
    br = (L.d.get('model', {}).get('bridges') or BRIDGES)[0]
    bx, bz = (br['x0'] + br['x1']) / 2, (br['z0'] + br['z1']) / 2
    shots.append(('bridge', Vector((bx - 0.6, -(bz + 3.6), 1.5)), Vector((bx, -(bz - 0.5), 0.1)), 55))
    shots.append(('bridge_side', Vector((bx - 3.2, -(bz - 1.6), 1.0)), Vector((bx, -bz, 0.15)), 50))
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
    for ob in tmp:
        bpy.data.objects.remove(ob)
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
    ap.add_argument('--heights', default='', help='JSON {nodo: y} con la altura del terreno del motor (solo para el render)')
    a = ap.parse_args(argv)
    with open(a.layout) as fh:
        L = Layout(json.load(fh))
    reset()
    M = setup_materials()
    build_floor(L, M)
    build_bridges(L, M)
    zones = build_structures(L, M)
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
    # zonas ocupadas para model.zones de courses.js (el motor no planta encima y allana con flat)
    zf = os.path.join(HERE, 'zones.json')
    with open(zf, 'w') as fh:
        json.dump([{k: v for k, v in z.items() if k != 'node'} for z in zones], fh)
    print('zonas', zf, len(zones))
    bpy.context.preferences.filepaths.save_version = 0  # sin selva.blend1
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
    print('glb', a.glb, os.path.getsize(a.glb))
    if a.render:
        for p in render_checks(L, a.render, only=a.only_render, heights=json.load(open(a.heights)) if a.heights else None):
            print('render', p)


if __name__ == '__main__':
    main()
