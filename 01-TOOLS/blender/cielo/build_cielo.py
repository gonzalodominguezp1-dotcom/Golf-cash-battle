# Modelo visual del hoyo 'El Santuario Celestial' (tema heaven), hecho con bpy.
#
# Lee el trazado de layout.json (lo vuelca export_layout.mjs desde courses.js: la física manda) y construye lo que
# rodea la pista: la isla flotante de piedra (y el islote de la salida), sus cascadas y lianas, el aro dorado sobre el
# vacío, el Árbol de la Vida (donde rebota la bola: trees de courses.js), los islotes de alrededor con templete, ángeles
# y columnas, el santuario griego del fondo, las montañas flotantes lejanas y el mar de nubes. Las piezas de mármol y
# oro, el árbol, las islas y las nubes son mallas suaves (decor.py). Sin haces de luz ni halos transparentes: parpadeaban. El césped, los muros, las rampas, el looping y todo lo que mueve la física los pone el motor.
#
# Uso (dentro de Blender, sin interfaz):
#   blender -b -P 01-TOOLS/blender/cielo/build_cielo.py -- [--layout x.json] [--glb out.glb] [--blend out.blend]
#                                                            [--render dir] [--only-render overview,tee,...]
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
# Nombres de nodo: vis_ (normal), anim_ (el motor lo anima: anim_water_fall* desplaza su textura a lo largo de V,
# anim_leaves* se balancea), nocast_ (sin sombra).
# Cámara del juego: va 3,5 m detrás de la bola a 1,6 m de altura. Lo que está a menos de 4,5 m del contorno no pasa de
# ~0,6 m, salvo el aro (sobre el vacío, por debajo de 1,12 m), los haces de luz (empiezan a 2,5 m) y el árbol (como el
# roble de El Viejo Roble). Lo alto va en islotes aparte, lejos de la pista.
import argparse
import json
import math
import os
import random
import sys

import bpy  # antes que bmesh/mathutils
import bmesh
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import decor  # noqa: E402  (decorado con mallas suaves)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))

# ---------- paleta (sRGB) ----------
ROCK = [0xe6d2ae, 0xd6bc92, 0xc9a97c, 0xeedcb8, 0xbf9e74]  # arenisca clara, a franjas
ROCK_DEEP = 0x8e93b4  # la panza de la isla, a la sombra azulada del cielo
MOSS = [0x8ccf6a, 0x7cc25c, 0x9fd97a, 0xb4e08a]
FLOWER = [0xfff3c4, 0xffd66b, 0xffffff, 0xffc2d6]
MARBLE = [0xfbf8f1, 0xf4eee0, 0xece4d2]
GOLD = [0xf6c64e, 0xe9b23a, 0xffd970]
LEAF_GOLD = [0xffe9a6, 0xffd66b, 0xfff4cf, 0xf7c64a, 0xffffff]
BARK = [0xf6efe0, 0xebdfc6, 0xfffaf0]
VINE = [0x6fbf5a, 0x5fae4c, 0x84cc66]
CLOUD_TOP, CLOUD_BELLY, CLOUD_SHADE = 0xffffff, 0xffe6d2, 0xdcd6ee
FAR_ROCK = [0xb9b2c8, 0xc9bfd0, 0xa9a6c2]
FAR_GREEN = [0x9cc79a, 0x8fbf92]

RING = {'x': 0.0, 'z': 14.6, 'y': 0.95, 'r': 0.74}  # el aro (courses.js: CIELO_RING_PTS): la bola pasa por dentro hacia 0,7 m
WELL = (-3.1, -1.6)  # pozo de luz del centro de la espiral (portal)
TEMPLE = (-4.0, 47.0, 5.0)  # santuario griego (Blender x, y, altura): detrás del hoyo, visible desde la salida
STATS = {}


def lin(c):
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
    return math.hypot(px - (a[0] + vx * t), py - (a[1] + vy * t))


def signed_dist(poly, x, y):
    """>0 fuera del polígono, <0 dentro."""
    d = min(seg_dist(x, y, poly[i], poly[(i + 1) % len(poly)]) for i in range(len(poly)))
    return -d if point_in_poly(x, y, poly) else d


class Layout:
    """El hoyo en coordenadas de Blender (x, y = -z del juego)."""

    def __init__(self, data):
        self.d = data
        bl = lambda p: (p[0], -p[1])
        self.outline = [bl(p) for p in data['outline']]
        self.segments = [(bl(a), bl(b)) for a, b in data['segments']]
        self.cup = bl(data['cup'])
        self.tee = bl(data['tee'])
        self.trees = [(t['x'], -t['z'], t['r'], t['h']) for t in data.get('trees', [])]
        self.pits = [[bl(p) for p in pit['poly']] for pit in data.get('pits', [])]
        xs = [p[0] for p in self.outline]
        ys = [p[1] for p in self.outline]
        self.box = (min(xs), max(xs), min(ys), max(ys))
        self.center = ((self.box[0] + self.box[1]) / 2, (self.box[2] + self.box[3]) / 2)
        # el vacío entre el islote de la salida y la isla (y del pit, en Blender)
        p = self.pits[0]
        # el vacío entre el islote de la salida (y más negativa) y la isla: (borde del islote, borde de la isla)
        self.gap = (min(q[1] for q in p), max(q[1] for q in p))

    def outside(self, x, y):
        return signed_dist(self.outline, x, y)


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


def torus(R, r, n=40, m=8):
    """Toro en el plano XZ (su eje es Y): el aro mira hacia la salida."""
    v, f = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        for j in range(m):
            b = 2 * math.pi * j / m
            rr = R + r * math.cos(b)
            v.append((rr * c, r * math.sin(b), rr * s))
    for i in range(n):
        for j in range(m):
            a0, a1 = i * m + j, i * m + (j + 1) % m
            b0, b1 = ((i + 1) % n) * m + j, ((i + 1) % n) * m + (j + 1) % m
            f.append((a0, b0, b1, a1))
    return v, f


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


def radial_tex(name, color, a0=0.7):
    """Degradado a lo largo de U (0 = dentro, brillo; 1 = fuera, transparente): halos y aros de luz."""
    r, g, b = [((color >> s) & 255) / 255 for s in (16, 8, 0)]

    def px(u, v):
        t = 1 - u
        return (r, g, b, a0 * t * t)
    return make_image(name, 64, 4, px)


def fade_tex(name, color, a0=0.55):
    """Degradado a lo largo de V (0 = abajo, opaco; 1 = arriba, transparente) con franjas suaves: haces de sol."""
    r, g, b = [((color >> s) & 255) / 255 for s in (16, 8, 0)]

    def px(u, v):
        s = 0.75 + 0.25 * math.sin(u * math.pi * 2 * 5)
        e = math.sin(math.pi * u)  # bordes suaves
        return (r, g, b, a0 * (1 - v) ** 1.6 * s * e)
    return make_image(name, 32, 64, px)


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


def setup_materials():
    return {
        'rock': mat_vc('cielo_rock', 0.92),
        'moss': mat_vc('cielo_moss', 0.95),
        'marble': mat_vc('cielo_marble', 0.45),
        'gold': mat_vc('cielo_gold', 0.3, metal=0.85, emit=0xffcf6a, strength=0.45),
        'leaves': mat_vc('cielo_leaves', 0.7, double=True, emit=0xfff0b0, strength=0.35),
        'plants': mat_vc('cielo_plants', 0.9, double=True),
        'cloud': mat_vc('cielo_cloud', 1.0, emit=0xfff4ea, strength=0.35),
        'far': mat_vc('cielo_far', 1.0),
        'water': mat_tex('cielo_water', streak_tex('cielo_water', 0xd8f3ff, (0.55, 0.95), 3), 0.35),
    }


# ---------- escena ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COLL, ROOT_OB
    COLL = bpy.data.collections.new('cielo')
    bpy.context.scene.collection.children.link(COLL)
    ROOT_OB = bpy.data.objects.new('vis_cielo_root', None)
    COLL.objects.link(ROOT_OB)


def evaluated_mesh(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    return bpy.data.meshes.new_from_object(ob.evaluated_get(dg))


# ---------- islas flotantes (metabolas fundidas) ----------
def island_mesh(tag, elems, res=0.42, decimate=0.5, top=-0.03, clamp=None):
    """elems: [(x, y, z, sx, sy, sz)] elipsoides de metabola. Devuelve (verts, faces) con la cara de arriba allanada en
    `top` y, si se pasa clamp(v) -> v, recortada (el corte del vacío)."""
    mb = bpy.data.metaballs.new('mb' + tag)
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = 0.6
    for x, y, z, sx, sy, sz in elems:
        e = mb.elements.new()
        e.type = 'ELLIPSOID'
        e.co = (x, y, z)
        e.radius = 1.0
        e.size_x, e.size_y, e.size_z = sx, sy, sz
    ob = bpy.data.objects.new('mb' + tag, mb)
    bpy.context.scene.collection.objects.link(ob)
    me = evaluated_mesh(ob)
    bpy.data.objects.remove(ob)
    tmp = bpy.data.objects.new('tmp' + tag, me)
    bpy.context.scene.collection.objects.link(tmp)
    if decimate < 1:
        mod = tmp.modifiers.new('dec', 'DECIMATE')
        mod.ratio = decimate
        me2 = evaluated_mesh(tmp)
    else:
        me2 = me
    bm = bmesh.new()
    bm.from_mesh(me2)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    verts = []
    for v in bm.verts:
        p = v.co.copy()
        if p.z > top:
            p.z = top
        if clamp:
            p = clamp(p)
        verts.append(p)
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    bpy.data.objects.remove(tmp)
    return verts, faces


def rock_color(rng, top_z, depth):
    """Color de la roca: musgo arriba, arenisca a franjas en los lados y la panza azulada abajo."""
    bands = [lin(c) for c in ROCK]
    deep = lin(ROCK_DEEP)

    def color(i, ctr, nrm, pts):
        z = ctr.z
        if z > top_z - 0.06 and nrm.z > 0.5:
            c = pick(rng, MOSS)
            if rng.random() < 0.08:
                c = pick(rng, FLOWER)
            return jit(rng, c, 0.08)
        n = noise.noise(Vector((ctr.x * 0.15, ctr.y * 0.15, z * 0.9)))
        k = int(abs(z * 2.2 + n * 2.5)) % len(bands)
        c = bands[k]
        c = mix(c, deep, min(1, (-z / depth) ** 1.3))
        if nrm.z < -0.3:
            c = shade(c, 0.82)
        # musgo que cuelga del borde de arriba
        if z > top_z - 0.5 and rng.random() < 0.55:
            c = mix(c, pick(rng, MOSS), 0.7)
        return jit(rng, c, 0.05)
    return color


def strata(verts, top, amp=0.22, seed=0):
    """Franjas horizontales de roca: empuja los vértices de los lados en horizontal según su altura."""
    for p in verts:
        if p.z > top - 0.12:
            continue
        n = noise.noise(Vector((p.x * 0.35 + seed, p.y * 0.35, p.z * 2.6)))
        r = Vector((p.x, p.y, 0))
        k = amp * n
        p.x += k * (1 if (p.x * 7.1 + p.y * 3.3) % 2 > 1 else -1) * 0.4
        p.y += k * (1 if (p.x * 2.9 + p.y * 6.7) % 2 > 1 else -1) * 0.4
        p.z += 0.15 * noise.noise(Vector((p.x * 0.5, p.y * 0.5, seed)))


def poly_samples(poly, step, inside=-0.0, outside=0.55, jitter=0.25, rng=None):
    """Puntos de una rejilla dentro del polígono (o a menos de `outside` m de él) con su distancia al borde."""
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    out = []
    y = min(ys) - outside
    while y <= max(ys) + outside:
        x = min(xs) - outside
        while x <= max(xs) + outside:
            jx = x + (rng.random() - 0.5) * jitter if rng else x
            jy = y + (rng.random() - 0.5) * jitter if rng else y
            d = signed_dist(poly, jx, jy)
            if d <= outside:
                out.append((jx, jy, -d))
            x += step
        y += step
    return out


def island_elems(rng, poly, depth, step=0.95, rim=0.55, spires=4, extra=(), keep=None):
    sz = max(0.95, step * 1.25)  # con pasos largos, bolas más gordas para que se fundan
    """Elipsoides de una isla: columnas que bajan más cuanto más dentro (montaña al revés) y agujas colgando."""
    el = []
    for x, y, e in poly_samples(poly, step, outside=rim, rng=rng):
        if keep and not keep(x, y):
            continue
        e = max(0.0, e)
        D = 1.6 + min(e, 6.0) / 6.0 * depth + rng.random() * 1.4
        el.append((x, y, -D / 2 + 0.35, sz, sz, D / 2 + 0.35))
    inner = [p for p in poly_samples(poly, step * 1.7, outside=-1.5, rng=rng) if not keep or keep(p[0], p[1])]
    rng.shuffle(inner)
    for x, y, e in inner[:spires]:
        L = 2.5 + rng.random() * depth * 0.6
        el.append((x, y, -depth - L * 0.4, sz * 0.58, sz * 0.58, L * 0.6))
    el.extend(extra)
    return el


def build_island(L, M, name, poly, depth, rng, clamp=None, extra=(), spires=4, step=0.95, rim=0.55, res=0.42, dec=0.5, keep=None):
    v, f = island_mesh(name, island_elems(rng, poly, depth, step=step, rim=rim, spires=spires, extra=extra, keep=keep), res=res, decimate=dec, clamp=clamp)
    strata(v, -0.03, seed=rng.random() * 10)
    # malla suave (vértices compartidos): roca orgánica y la mitad de datos que con caras planas
    nrm = [Vector() for _ in v]
    for fc in f:
        n = (v[fc[1]] - v[fc[0]]).cross(v[fc[2]] - v[fc[0]])
        for k in fc:
            nrm[k] += n
    color = rock_color(rng, -0.03, depth + 4)
    cols = [color(i, p, (n.normalized() if n.length > 1e-12 else Vector((0, 0, 1))), None) for i, (p, n) in enumerate(zip(v, nrm))]
    S = decor.Smooth()
    S.add(v, f, lambda p, i: cols[i])
    return S.build(name, M['rock'], COLL, ROOT_OB)


def circle_poly(cx, cy, r, n=14, rng=None, wob=0.18):
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n
        rr = r * (1 + ((rng.random() - 0.5) * 2 * wob if rng else 0))
        out.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    return out


# ---------- agua, lianas y flores ----------
def waterfall(acc, rng, x, y, nx, ny, w=1.2, drop=16.0, top=0.0):
    """Lámina de agua que cae del borde (x, y) hacia fuera (nx, ny): cuatro tramos que se abren y se curvan."""
    tx, ty = -ny, nx
    rows = []
    for k in range(7):
        t = k / 6
        out = 0.15 + 1.6 * t * t
        z = top - drop * t
        ww = w * (1 + 0.8 * t)
        cx, cy = x + nx * out, y + ny * out
        rows.append(((cx - tx * ww / 2, cy - ty * ww / 2, z), (cx + tx * ww / 2, cy + ty * ww / 2, z)))
    for k in range(6):
        a, b = rows[k], rows[k + 1]
        v0, v1 = k / 6 * 2.5, (k + 1) / 6 * 2.5
        acc.face([a[0], a[1], b[1], b[0]], lin(0xffffff), [(0, v0), (1, v0), (1, v1), (0, v1)])
    # el arroyo que llega al borde por encima del musgo
    a0 = (x - tx * w / 2 - nx * 0.6, y - ty * w / 2 - ny * 0.6, top + 0.01)
    a1 = (x + tx * w / 2 - nx * 0.6, y + ty * w / 2 - ny * 0.6, top + 0.01)
    b0, b1 = rows[0]
    acc.face([a0, a1, b1, b0], lin(0xffffff), [(0, -0.4), (1, -0.4), (1, 0), (0, 0)])


def vine(acc, rng, top, length):
    x, y, z = top
    pts = [Vector((x, y, z))]
    for k in range(1, 6):
        t = k / 5
        pts.append(Vector((x + math.sin(t * 3 + x) * 0.18, y + math.cos(t * 2.5 + y) * 0.18, z - length * t)))
    c = pick(rng, VINE)
    for a, b in zip(pts, pts[1:]):
        acc.face([a + Vector((-0.05, 0, 0)), a + Vector((0.05, 0, 0)), b + Vector((0.04, 0, 0)), b + Vector((-0.04, 0, 0))], jit(rng, c))
        if rng.random() < 0.6:
            m = (a + b) / 2
            s = 0.16
            col = pick(rng, VINE) if rng.random() < 0.8 else pick(rng, FLOWER)
            acc.face([m, m + Vector((s, s * 0.3, -s * 0.4)), m + Vector((s * 0.4, -s * 0.2, -s))], col)


def flowers(acc, rng, x, y, n=5, r=0.35, top=-0.03):
    for _ in range(n):
        a, d = rng.random() * 6.283, rng.random() * r
        px, py = x + math.cos(a) * d, y + math.sin(a) * d
        h = 0.08 + rng.random() * 0.22
        stem = pick(rng, VINE)
        acc.face([(px - 0.01, py, top), (px + 0.01, py, top), (px, py, top + h)], stem)
        c = pick(rng, FLOWER)
        s = 0.05 + rng.random() * 0.04
        for k in range(5):
            b = k * 2 * math.pi / 5
            acc.face([(px, py, top + h), (px + math.cos(b) * s, py + math.sin(b) * s, top + h + 0.02),
                      (px + math.cos(b + 0.6) * s, py + math.sin(b + 0.6) * s, top + h + 0.02)], c)


def rim_points(L, off, step=0.9):
    """Puntos a `off` m por fuera del contorno, con su normal hacia fuera (para cascadas, lianas y flores)."""
    out = []
    P = L.outline
    n = len(P)
    sgn = 1.0
    # orientación del contorno: normal hacia fuera según el área con signo
    area = sum(P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1] for i in range(n))
    sgn = 1.0 if area < 0 else -1.0
    for i in range(n):
        a, b = Vector(P[i]), Vector(P[(i + 1) % n])
        d = b - a
        Lseg = d.length
        if Lseg < 1e-6:
            continue
        t = d / Lseg
        nrm = Vector((t.y, -t.x)) * sgn
        k = 0.0
        while k < Lseg:
            for nn in (nrm, -nrm):
                p = a + t * k + nn * off
                if L.outside(p.x, p.y) > off * 0.6:
                    out.append((p.x, p.y, nn.x, nn.y))
                    break
            k += step
    return out


# ---------- el aro de luz, el pozo y los halos ----------
def build_ring(M):
    cx, cy, cz, R = RING['x'], -RING['z'], RING['y'], RING['r']
    acc = Acc()
    rng = random.Random(11)
    v, f = torus(R, 0.055, 48, 8)
    acc.mesh(v, f, lambda *a: jit(rng, pick(rng, GOLD), 0.05), TRS((cx, cy, cz)))
    # filigrana: un segundo aro fino por dentro y 12 rayos cortos hacia fuera
    v, f = torus(R - 0.09, 0.018, 40, 5)
    acc.mesh(v, f, lin(0xfff0b8), TRS((cx, cy, cz)))
    for k in range(12):
        a = 2 * math.pi * k / 12
        c, s = math.cos(a), math.sin(a)
        p0 = Vector((cx + c * (R + 0.05), cy, cz + s * (R + 0.05)))
        p1 = Vector((cx + c * (R + 0.22), cy, cz + s * (R + 0.22)))
        side = Vector((-s, 0, c)) * 0.025
        acc.face([p0 - side, p0 + side, p1], lin(0xffe08a))
        acc.face([p0 + side, p0 - side, p1], lin(0xffe08a))
    # alas de ángel a los lados del aro (bajas: no pasan de 1,1 m)
    for sgn in (-1, 1):
        for k in range(7):
            t = k / 6
            ang = math.radians(15 + 70 * t)
            length = 0.75 - 0.32 * t
            base = Vector((cx + sgn * (R + 0.02), cy, cz + 0.05 - 0.07 * k))
            tip = base + Vector((sgn * math.cos(ang) * length, 0, math.sin(ang) * length * 0.9 - 0.1))
            wv = Vector((0, 0.05, 0))
            mid = (base + tip) / 2 + Vector((0, 0, 0.07))
            col = lin(0xffffff) if k % 2 == 0 else lin(0xfff6dc)
            for s2 in (1, -1):
                acc.face([base + wv * s2 * 0.2, mid + Vector((0, 0, 0.06)), tip, mid - Vector((0, 0, 0.06))], col)
    ring = acc.build('vis_ring', M['gold'])
    # halo del aro: corona de luz en su plano (U de dentro a fuera)
    h = Acc()
    n = 48
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        r0, r1 = R + 0.05, R + 0.75
        p = lambda r, a: (cx + r * math.cos(a), cy, cz + r * math.sin(a))
        h.face([p(r0, a0), p(r1, a0), p(r1, a1), p(r0, a1)], lin(0xffffff), [(0, 0), (1, 0), (1, 1), (0, 1)])
    h.build('nocast_ring_halo', M['halo'])
    # el haz que baja del cielo sobre el aro (empieza a 2,5 m) y sigue por el vacío hasta las nubes
    beam(M, 'nocast_anim_water_fall_beam_ring', cx, cy, 0.3, 2.5, 34)
    beam(M, 'nocast_anim_water_fall_beam_gap', cx, cy, 0.55, -16, -0.3)
    return ring


def beam(M, name, x, y, r, z0, z1, n=12, rep=4.0):
    acc = Acc()
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        u0, u1 = k / n, (k + 1) / n
        p = lambda a, z: (x + r * math.cos(a), y + r * math.sin(a), z)
        acc.face([p(a0, z0), p(a1, z0), p(a1, z1), p(a0, z1)], lin(0xffffff), [(u0, 0), (u1, 0), (u1, rep), (u0, rep)])
    return acc.build(name, M['beam'])


def halo(M, name, x, y, z, r):
    acc = Acc()
    v, f = torus(r, 0.03, 32, 6)
    acc.mesh(v, f, lin(0xffd970), TRS((x, y, z), tilt=(math.pi / 2, 0)))
    acc.build('vis_' + name, M['gold'])
    h = Acc()
    n = 32
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        p = lambda rr, a: (x + rr * math.cos(a), y + rr * math.sin(a), z)
        h.face([p(r + 0.02, a0), p(r + 0.5, a0), p(r + 0.5, a1), p(r + 0.02, a1)], lin(0xffffff), [(0, 0), (1, 0), (1, 1), (0, 1)])
    h.build('nocast_' + name + '_glow', M['halo'])


# ---------- el Árbol de la Vida ----------
def build_tree(M, x, y, r, rng):
    """Tronco blanco retorcido (radio ~r a la altura de la bola, como el tronco de la física) y copa dorada."""
    acc = Acc()
    rings = []
    H = 3.0
    for k in range(9):
        t = k / 8
        z = -0.25 + H * t
        rr = r * (1.25 - 0.55 * t) if t < 0.85 else r * 0.45
        if k == 0:
            rr = r * 1.6  # raíces
        tw = t * 1.4
        off = Vector((math.sin(t * 2.2) * 0.18 * t, math.cos(t * 1.7) * 0.12 * t, 0))
        ring = []
        for j in range(10):
            a = 2 * math.pi * j / 10 + tw
            wob = 1 + 0.12 * math.sin(a * 3 + t * 5)
            ring.append(Vector((x + off.x + math.cos(a) * rr * wob, y + off.y + math.sin(a) * rr * wob, z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        for j in range(10):
            a, b = rings[k][j], rings[k][(j + 1) % 10]
            c, d = rings[k + 1][(j + 1) % 10], rings[k + 1][j]
            col = jit(rng, pick(rng, BARK), 0.05)
            if (j + k) % 3 == 0:
                col = mix(col, lin(0xffd970), 0.35)  # vetas de oro
            acc.face([a, b, c, d], col)
    # raíces que se agarran a la roca
    for j in range(6):
        a = 2 * math.pi * j / 6 + 0.3
        p0 = Vector((x + math.cos(a) * r * 0.9, y + math.sin(a) * r * 0.9, 0.25))
        p1 = Vector((x + math.cos(a) * r * 2.4, y + math.sin(a) * r * 2.4, -0.05))
        p2 = Vector((x + math.cos(a) * r * 3.2, y + math.sin(a) * r * 3.2, -0.5))
        sd = Vector((-math.sin(a), math.cos(a), 0)) * 0.1
        col = pick(rng, BARK)
        acc.face([p0 - sd, p0 + sd, p1 + sd * 0.6, p1 - sd * 0.6], col)
        acc.face([p1 - sd * 0.6, p1 + sd * 0.6, p2], col)
    # ramas
    top = Vector((x, y, H - 0.4))
    tips = []
    for j in range(7):
        a = 2 * math.pi * j / 7 + rng.random() * 0.4
        L = 1.4 + rng.random() * 0.8
        tip = top + Vector((math.cos(a) * L, math.sin(a) * L, 0.6 + rng.random() * 0.9))
        tips.append(tip)
        sd = Vector((-math.sin(a), math.cos(a), 0)) * 0.12
        col = pick(rng, BARK)
        acc.face([top - sd, top + sd, tip + sd * 0.3, tip - sd * 0.3], col)
        acc.face([top + sd + Vector((0, 0, 0.1)), top - sd + Vector((0, 0, 0.1)), tip - sd * 0.3, tip + sd * 0.3], col)
    acc.build('vis_tree_trunk', M['marble'])
    # copa: racimos de hojas doradas (anim_leaves: se balancean) y sauce de luz que cuelga
    leaves = Acc()
    iv, iff = ico(1)
    for tip in tips + [top + Vector((0, 0, 1.6))]:
        for _ in range(3):
            c = tip + Vector(((rng.random() - 0.5) * 1.0, (rng.random() - 0.5) * 1.0, (rng.random() - 0.3) * 0.6))
            s = 0.55 + rng.random() * 0.45
            leaves.mesh(iv, iff, lambda *a: jit(rng, pick(rng, LEAF_GOLD), 0.08), TRS(c, rng.random() * 6, (s, s, s * 0.75)))
        for _ in range(4):
            a = rng.random() * 6.283
            p = tip + Vector((math.cos(a) * 0.6, math.sin(a) * 0.6, -0.2))
            L = 0.8 + rng.random() * 1.2
            leaves.face([p, p + Vector((0.06, 0, 0)), p + Vector((0.03, 0.02, -L))], lin(0xfff3c8))
    ob = leaves.build('anim_leaves_tree', M['leaves'])
    return ob


# ---------- arquitectura de mármol ----------
def column(acc, rng, loc, h=3.0, r=0.28, broken=False):
    x, y, z = loc
    v, f = prism(8, r * 1.35, r * 1.35, 0.22, z)
    acc.mesh(v, f, pick(rng, MARBLE), TRS((x, y, 0)))
    v, f = prism(12, r, r * 0.88, h, z + 0.22)
    acc.mesh(v, f, lambda i, c, n, p: jit(rng, pick(rng, MARBLE), 0.04) if i % 2 else shade(pick(rng, MARBLE), 0.93), TRS((x, y, 0)))
    if not broken:
        v, f = prism(8, r * 1.1, r * 1.45, 0.22, z + 0.22 + h)
        acc.mesh(v, f, lin(0xffe39a), TRS((x, y, 0)))


def temple(acc, gold, rng, loc, r=2.2, n=8, h=3.2):
    """Templo redondo (tholos): zócalo, columnas, arquitrabe y cúpula dorada."""
    x, y, z = loc
    v, f = prism(24, r + 0.6, r + 0.4, 0.35, z)
    acc.mesh(v, f, pick(rng, MARBLE), TRS((x, y, 0)))
    for k in range(n):
        a = 2 * math.pi * k / n
        column(acc, rng, (x + math.cos(a) * r, y + math.sin(a) * r, z + 0.35), h=h, r=0.22)
    v, f = prism(24, r + 0.35, r + 0.35, 0.4, z + 0.35 + 0.22 + h + 0.22)
    acc.mesh(v, f, pick(rng, MARBLE), TRS((x, y, 0)))
    zt = z + 0.35 + 0.22 + h + 0.62
    for k in range(6):
        t0, t1 = k / 6, (k + 1) / 6
        r0 = (r + 0.3) * math.cos(t0 * math.pi / 2)
        r1 = (r + 0.3) * math.cos(t1 * math.pi / 2)
        z0 = zt + (r + 0.3) * 0.8 * math.sin(t0 * math.pi / 2)
        z1 = zt + (r + 0.3) * 0.8 * math.sin(t1 * math.pi / 2)
        v, f = prism(24, max(r0, 0.01), max(r1, 0.01), z1 - z0, z0, cap=False)
        gold.mesh(v, f, lambda *a: jit(rng, pick(rng, GOLD), 0.05), TRS((x, y, 0)))
    v, f = prism(8, 0.08, 0.0, 0.9, zt + (r + 0.3) * 0.8)
    gold.mesh(v, f, lin(0xffe08a), TRS((x, y, 0)))


def arch(acc, gold, rng, loc, yaw=0.0, w=4.0, h=5.0):
    """Puerta del cielo: dos pilares, arco de medio punto y frontón; el arco lleva una línea de oro."""
    x, y, z = loc
    M = TRS((x, y, z), yaw)
    for s in (-1, 1):
        v, f = box(s * w / 2 - 0.4, s * w / 2 + 0.4, -0.4, 0.4, 0, h)
        acc.mesh(v, f, lambda *a: jit(rng, pick(rng, MARBLE), 0.03), M)
    n = 12
    R = w / 2
    for k in range(n):
        a0, a1 = math.pi * k / n, math.pi * (k + 1) / n
        p = lambda r, a, yy: M @ Vector((r * math.cos(a), yy, h + r * math.sin(a)))
        for yy0, yy1 in ((-0.4, 0.4),):
            acc.face([p(R - 0.4, a0, yy0), p(R + 0.4, a0, yy0), p(R + 0.4, a1, yy0), p(R - 0.4, a1, yy0)], pick(rng, MARBLE))
            acc.face([p(R - 0.4, a1, yy1), p(R + 0.4, a1, yy1), p(R + 0.4, a0, yy1), p(R - 0.4, a0, yy1)], pick(rng, MARBLE))
            acc.face([p(R + 0.4, a0, yy0), p(R + 0.4, a0, yy1), p(R + 0.4, a1, yy1), p(R + 0.4, a1, yy0)], pick(rng, MARBLE))
            acc.face([p(R - 0.4, a1, yy0), p(R - 0.4, a1, yy1), p(R - 0.4, a0, yy1), p(R - 0.4, a0, yy0)], shade(pick(rng, MARBLE), 0.9))
            gold.face([p(R + 0.42, a0, -0.42), p(R + 0.52, a0, -0.42), p(R + 0.52, a1, -0.42), p(R + 0.42, a1, -0.42)], lin(0xffd970))
    # frontón
    v, f = box(-R - 0.7, R + 0.7, -0.5, 0.5, h + R + 0.3, h + R + 0.75)
    acc.mesh(v, f, pick(rng, MARBLE), M)
    acc.face([M @ Vector((-R - 0.7, -0.5, h + R + 0.75)), M @ Vector((R + 0.7, -0.5, h + R + 0.75)), M @ Vector((0, -0.5, h + R + 1.7))], pick(rng, MARBLE))
    acc.face([M @ Vector((R + 0.7, 0.5, h + R + 0.75)), M @ Vector((-R - 0.7, 0.5, h + R + 0.75)), M @ Vector((0, 0.5, h + R + 1.7))], pick(rng, MARBLE))


def angel(acc, gold, rng, loc, yaw=0.0, s=1.0):
    """Estatua de ángel estilizada: túnica, cabeza, aureola y alas abiertas de plumas."""
    x, y, z = loc
    M = TRS((x, y, z), yaw, s)
    v, f = prism(10, 0.75, 0.32, 2.4, 0.0)
    acc.mesh(v, f, lambda *a: jit(rng, pick(rng, MARBLE), 0.03), M)
    v, f = prism(10, 0.34, 0.3, 0.5, 2.4)
    acc.mesh(v, f, pick(rng, MARBLE), M)
    iv, iff = ico(1)
    acc.mesh(iv, iff, pick(rng, MARBLE), M @ TRS((0, 0, 3.15), 0, 0.3))
    v, f = torus(0.32, 0.035, 24, 5)
    gold.mesh(v, f, lin(0xffd970), M @ TRS((0, -0.05, 3.62), 0, 1.0, (math.pi / 2 - 0.25, 0)))
    for sgn in (-1, 1):
        for k in range(9):
            t = k / 8
            ang = math.radians(-5 + 95 * t)
            length = 2.6 - 1.4 * t
            base = Vector((sgn * 0.3, 0.15, 2.5 - 0.1 * k))
            tip = base + Vector((sgn * math.cos(ang) * length, 0.25 + 0.15 * t, math.sin(ang) * length))
            mid = (base + tip) / 2 + Vector((0, 0.1, 0.18))
            col = pick(rng, MARBLE)
            acc.face([M @ base, M @ (mid + Vector((0, 0, 0.16))), M @ tip, M @ (mid - Vector((0, 0, 0.16)))], col)
            acc.face([M @ (mid - Vector((0, 0, 0.16))), M @ tip, M @ (mid + Vector((0, 0, 0.16))), M @ base], col)
    # trompeta dorada
    v, f = prism(8, 0.05, 0.2, 1.3, 0.0)
    gold.mesh(v, f, lin(0xffd970), M @ TRS((0.15, -0.35, 2.9), 0, 1.0, (math.radians(-60), 0)))


def small_trees(acc_trunk, acc_leaf, rng, x, y, n=3, r=1.2, top=-0.03):
    iv, iff = ico(1)
    for _ in range(n):
        a, d = rng.random() * 6.283, rng.random() * r
        px, py = x + math.cos(a) * d, y + math.sin(a) * d
        h = 1.2 + rng.random() * 1.4
        v, f = prism(6, 0.1, 0.06, h, top)
        acc_trunk.mesh(v, f, pick(rng, BARK), TRS((px, py, 0)))
        for _ in range(2):
            c = Vector((px + (rng.random() - 0.5) * 0.5, py + (rng.random() - 0.5) * 0.5, top + h + rng.random() * 0.4))
            s = 0.5 + rng.random() * 0.4
            acc_leaf.mesh(iv, iff, lambda *a: jit(rng, pick(rng, LEAF_GOLD + [0x9fd98a, 0x8acb78]), 0.08), TRS(c, rng.random() * 6, (s, s, s * 0.8)))


# ---------- fondo: islotes, montañas flotantes, haces de sol y nubes ----------
def far_pillar(S, rng, x, y, z, h, r):
    """Montaña flotante «aleluya» (suave): aguja de roca que se afila hacia abajo, con la cima verde."""
    rock = [lin(c) for c in FAR_ROCK]
    deep, green = lin(ROCK_DEEP), lin(FAR_GREEN[0])
    prof = [(0, z - h * 0.75)]
    for k in range(1, 9):
        t = k / 8
        prof.append((r * (0.12 + 0.95 * t ** 0.7), z - h * 0.75 + h * 0.8 * t))
    prof += [(r * 1.02, z + h * 0.1), (r * 0.8, z + h * 0.2), (0, z + h * 0.24)]
    seed = rng.random() * 50
    wave = lambda a, zz, rr: rr * (1 + 0.22 * noise.noise(Vector((math.cos(a) * 1.5 + seed, math.sin(a) * 1.5, zz * 0.12))))
    v, f = decor.lathe([prof], 12, wave)
    base = rng.choice(rock)

    def col(p, i):
        t = (p.z - (z - h * 0.75)) / (h * 0.99)
        if p.z > z + h * 0.12:
            return mix(green, lin(0xbfe0a8), noise.noise(p * 0.3) * 0.5 + 0.3)
        c = mix(deep, base, min(1.0, t * 1.4))
        band = noise.noise(Vector((p.x * 0.05, p.y * 0.05, p.z * 0.6)))
        return shade(c, 0.94 + 0.08 * band)
    S.add(v, f, col, Matrix.Translation((x, y, 0)))


def cloud(S, rng, x, y, z, s, flat=0.45):
    """Nube esponjosa: cuatro bolas suaves y abolladas; blanca arriba, melocotón en los lados y lila debajo."""
    top, belly, sh = lin(CLOUD_TOP), lin(CLOUD_BELLY), lin(CLOUD_SHADE)
    for k in range(4):
        c = Vector((x + (rng.random() - 0.5) * s * 1.6, y + (rng.random() - 0.5) * s * 1.6, z + (rng.random() - 0.3) * s * 0.4))
        r = s * (0.55 + rng.random() * 0.5)

        def col(p, i, c=c, r=r):
            nz = max(-1.0, min(1.0, (p.z - c.z) / (r * flat)))
            return mix(belly, top, (nz + 0.2) / 0.6) if nz > -0.2 else mix(belly, sh, (-nz - 0.2) / 0.6)
        S.add(*decor.sphere(1.0, 8, 4, bump=0.14, seed=rng.random() * 9, freq=2.0), col, TRS(c, rng.random() * 6, (r * 1.3, r, r * flat)))


def sun_rays(M, rng, center, n=6):
    acc = Acc()
    cx, cy = center
    for k in range(n):
        a = rng.random() * 6.283
        d = 35 + rng.random() * 50
        x, y = cx + math.cos(a) * d, cy + math.sin(a) * d
        w = 3 + rng.random() * 5
        h = 60
        lean = Vector((0.35, 0.35, 1)).normalized()
        base = Vector((x, y, -14))
        top = base + lean * h
        side = Vector((-math.sin(a), math.cos(a), 0)) * w
        acc.face([base - side, base + side, top + side * 1.8, top - side * 1.8], lin(0xffffff), [(0, 0), (1, 0), (1, 1), (0, 1)])
    return acc.build('nocast_sun_rays', M['rays'])


# ---------- todo ----------
def build_all(L, M):
    rng = random.Random(2026)
    tee_edge, isl_edge = L.gap  # y (Blender) del cantil del islote de la salida y del de la isla
    mid = (tee_edge + isl_edge) / 2

    def keep(x, y):  # sin roca en el vacío (con 0,4 m de margen) para que queden dos islas
        return not (tee_edge - 0.4 < y < isl_edge + 0.4 and abs(x) < 3.0)

    def clamp(p):  # cantiles rectos a los dos lados del vacío
        if abs(p.x) < 3.0:
            if mid <= p.y < isl_edge:
                p.y = isl_edge
            elif tee_edge < p.y < mid:
                p.y = tee_edge
        return p

    tree_ledge = [(t[0], t[1], -0.6, 1.2, 1.2, 0.9) for t in L.trees] + [(t[0] - 0.6, t[1], -1.6, 1.1, 1.1, 1.6) for t in L.trees]
    build_island(L, M, 'vis_island_main', L.outline, 12.0, rng, clamp=clamp, extra=tree_ledge, spires=12, keep=keep,
                 step=0.8, rim=0.85, res=0.28, dec=0.45)

    # ---- cascadas, lianas y flores alrededor ----
    water = Acc()
    rim = rim_points(L, 0.95, 1.1)
    falls = []
    for target in ((-8.6, -8.0), (8.6, 4.0), (4.5, 21.6), (-7.0, 1.6), (-2.4, -20.5)):
        best = min(rim, key=lambda q: (q[0] - target[0]) ** 2 + (q[1] - target[1]) ** 2)
        falls.append(best)
    for x, y, nx, ny in falls:
        waterfall(water, rng, x, y, nx, ny, w=0.9 + rng.random() * 0.6, drop=12 + rng.random() * 8)
    water.build('nocast_anim_water_fall_islands', M['water'])
    plants = Acc()
    for x, y, nx, ny in rim_points(L, 1.0, 0.8):
        if rng.random() < 0.5:
            vine(plants, rng, (x - nx * 0.15, y - ny * 0.15, -0.3 - rng.random() * 0.8), 1.5 + rng.random() * 4.5)
    for x, y, nx, ny in rim_points(L, 0.55, 1.3):
        if rng.random() < 0.6:
            flowers(plants, rng, x, y, n=4, r=0.3)
    plants.build('vis_plants', M['plants'])

    # ---- el aro de luz (sin haces ni halos: parpadeaban y se veían raros) ----
    rg, rw = decor.Smooth(), decor.Smooth()
    # las alas de la física: mismos puntos (x, altura) que CIELO_WING en courses.js
    decor.ring(rw, rg, RING['x'], -RING['z'], RING['y'], RING['r'], [(0.64, 0.58), (1.2, 0.36), (1.7, 0.12)], wing_r=0.08)
    # el oro gira sobre su eje: el origen del nodo es el centro del aro (anim_spin_* en el motor)
    rg.build('anim_spin_ring', M['gold'], COLL, ROOT_OB, origin=(RING['x'], -RING['z'], RING['y']))
    rw.build('vis_ring_wings', M['marble'], COLL, ROOT_OB)
    STATS['aro'] = rg.tris() + rw.tris()

    # ---- el Árbol de la Vida (la copa se balancea alrededor de la base del árbol) ----
    for x, y, r, h in L.trees:
        tb, tl, tv = decor.Smooth(), decor.Smooth(), decor.Smooth()
        decor.tree_of_life(tb, tl, tv, x, y, r, random.Random(77))
        tb.build('vis_tree_trunk', M['marble'], COLL, ROOT_OB, origin=(x, y, 0))
        tv.build('vis_tree_gold', M['gold'], COLL, ROOT_OB, origin=(x, y, 0))
        tl.build('anim_leaves_tree', M['leaves'], COLL, ROOT_OB, origin=(x, y, 0))
        STATS['árbol'] = tb.tris() + tl.tris() + tv.tris()

    # ---- islotes de alrededor (lejos de la pista: más de 4,5 m del contorno) ----
    marble, gold = Acc(), Acc()
    trunks = Acc()
    sm, sg = decor.Smooth(), decor.Smooth()  # mármol y oro suaves: templete, ángeles, columnas, santuario
    islets = [
        # (x, y Blender, altura de la cara de arriba, radio, profundidad, qué lleva)
        (-15.5, -7.0, 0.6, 3.6, 7, 'temple'),
        (15.5, 1.5, 0.2, 3.0, 6, 'angel'),
        (0.0, -29.0, 1.6, 4.4, 9, 'arch'),
        (-13.0, 14.0, -1.8, 2.6, 5, 'trees'),
        (14.0, 17.0, -1.2, 2.2, 5, 'angel2'),
        (-12.5, 24.5, 0.8, 2.0, 4, 'trees'),
        (12.0, -22.0, -0.6, 2.6, 6, 'trees'),
        (-16.0, -24.0, 2.4, 2.2, 5, 'column'),
        (6.0, -38.0, 4.0, 3.0, 7, 'trees'),
        (-7.0, -40.0, 6.0, 2.6, 7, 'column'),
    ]
    for i, (x, y, z, r, d, what) in enumerate(islets):
        poly = circle_poly(x, y, r, 12, rng)
        ob = build_island(L, M, f'vis_islet_{i}', poly, d, rng, spires=2, step=1.0, rim=0.3, res=0.55, dec=0.45)
        ob.location.z = z + 0.03
        top = z
        face = math.atan2(-y, -x) + math.pi / 2  # el ángel mira hacia la isla (su frente es -y local)
        if what == 'temple':
            decor.tholos(sm, sg, (x, y, top), r=2.0, n=10, h=3.0)
        elif what in ('angel', 'angel2'):
            decor.angel(sm, sg, (x, y, top), yaw=face, s=1.3 if what == 'angel' else 1.0, pose='pray' if what == 'angel' else 'trumpet')
        elif what == 'arch':
            arch(marble, gold, rng, (x, y, top), yaw=0.0, w=4.6, h=5.0)
        elif what == 'column':
            decor.fluted_column(sm, (x, y, top), 4.5, 0.35, flutes=16, gold_S=sg)
            decor.fluted_column(sm, (x + 1.1, y + 0.6, top), 4.5, 0.3, flutes=16, broken=0.45, rng=rng)
        else:
            lv = Acc()
            small_trees(trunks, lv, rng, x, y, n=4, r=r * 0.6, top=top)
            lv.build(f'anim_leaves_islet_{i}', M['leaves'], origin=(x, y, top))
        flowers(marble if False else trunks, rng, x, y, n=8, r=r * 0.8, top=top)
        if rng.random() < 0.7:
            water2 = Acc()
            a = rng.random() * 6.283
            waterfall(water2, rng, x + math.cos(a) * r * 0.95, y + math.sin(a) * r * 0.95, math.cos(a), math.sin(a), w=0.7, drop=8 + d, top=top)
            water2.build(f'nocast_anim_water_fall_islet_{i}', M['water'])
    # puerta de la salida: arco a lo lejos, detrás del islote del tee
    # ---- el santuario griego del fondo: detrás del hoyo, en su propia isla, a 30-60 m de la pista ----
    tx, ty, tz = TEMPLE
    poly = circle_poly(tx, ty, 15.5, 18, rng, wob=0.08)
    ob = build_island(L, M, 'vis_islet_sanctuary', poly, 16, rng, spires=6, step=1.5, rim=0.3, res=0.75, dec=0.5)
    ob.location.z = tz + 0.03
    decor.greek_temple(sm, sg, (tx, ty, tz), yaw=0.0)
    for sx in (-1, 1):  # dos ángeles que guardan la escalinata
        decor.angel(sm, sg, (tx + sx * 9.5, ty - 11.0, tz), yaw=0.0, s=1.25, pose='trumpet' if sx > 0 else 'pray')
    for sx in (-1, 1):
        decor.fluted_column(sm, (tx + sx * 13, ty - 4, tz), 6.5, 0.45, flutes=12, n=24, gold_S=sg)
    lv = Acc()
    small_trees(trunks, lv, rng, tx - 11, ty + 6, n=4, r=2.0, top=tz)
    small_trees(trunks, lv, rng, tx + 11, ty + 7, n=4, r=2.0, top=tz)
    lv.build('anim_leaves_sanctuary', M['leaves'], origin=(tx, ty, tz))
    marble.build('vis_marble', M['marble'])
    gold.build('vis_gold', M['gold'])
    sm.build('vis_marble_smooth', M['marble'], COLL, ROOT_OB)
    sg.build('vis_gold_smooth', M['gold'], COLL, ROOT_OB)
    STATS['mármol y oro'] = sm.tris() + sg.tris()
    trunks.build('vis_islet_trees', M['marble'])

    # ---- montañas flotantes lejanas ----
    far = decor.Smooth()
    for k in range(16):
        a = 2 * math.pi * k / 16 + rng.random() * 0.25
        d = 55 + rng.random() * 55
        x, y = L.center[0] + math.cos(a) * d, L.center[1] + math.sin(a) * d
        if math.hypot(x - TEMPLE[0], y - TEMPLE[1]) < 26:  # no tapar el santuario
            continue
        h = 14 + rng.random() * 26
        far_pillar(far, rng, x, y, -6 + rng.random() * 14, h, 3 + rng.random() * 5)
    far.build('nocast_far_pillars', M['far'], COLL, ROOT_OB)

    # ---- mar de nubes (abajo) y nubes sueltas ----
    clouds = decor.Smooth()
    for k in range(38):
        a = rng.random() * 6.283
        d = 6 + rng.random() * 95
        x, y = L.center[0] + math.cos(a) * d, L.center[1] + math.sin(a) * d
        cloud(clouds, rng, x, y, -15 - rng.random() * 6, 5 + rng.random() * 7, flat=0.4)
    for k in range(10):
        a = rng.random() * 6.283
        d = 25 + rng.random() * 30
        cloud(clouds, rng, L.center[0] + math.cos(a) * d, L.center[1] + math.sin(a) * d, -4 - rng.random() * 6, 2 + rng.random() * 2)
    clouds.build('nocast_clouds', M['cloud'], COLL, ROOT_OB)


# ---------- render de comprobación ----------
def render_checks(L, outdir, tag='cielo', only=''):
    """Imágenes de comprobación con un césped y unos muros provisionales (los del motor no están en Blender)."""
    sc = bpy.context.scene
    tmp = []
    # césped y muros provisionales
    acc = Acc()
    P = L.outline
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, 0.0)) for x, y in P]
    bm.faces.new(vs)
    for f in list(bm.faces):
        bm.faces.remove(f)
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=bm.edges)
    for f in list(bm.faces):
        c = f.calc_center_median()
        if any(point_in_poly(c.x, c.y, pit) for pit in L.pits):
            bm.faces.remove(f)
    me = bpy.data.meshes.new('floor_preview')
    bm.to_mesh(me)
    bm.free()
    gm = bpy.data.materials.new('floor_preview')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = lin(0x9fd98a)
    me.materials.append(gm)
    fo = bpy.data.objects.new('floor_preview', me)
    sc.collection.objects.link(fo)
    tmp.append(fo)
    for a, b in L.segments:
        A, B = Vector((*a, 0)), Vector((*b, 0))
        d = B - A
        if d.length < 1e-6:
            continue
        n = Vector((-d.y, d.x, 0)).normalized() * 0.15
        acc.face([A - n, B - n, B + n, A + n], lin(0xfbf6ea))
        for s in (-1, 1):
            acc.face([A + n * s, B + n * s, B + n * s + Vector((0, 0, 0.36)), A + n * s + Vector((0, 0, 0.36))], lin(0xefe6d2))
        acc.face([A - n + Vector((0, 0, 0.36)), B - n + Vector((0, 0, 0.36)), B + n + Vector((0, 0, 0.36)), A + n + Vector((0, 0, 0.36))], lin(0xffffff))
    wo = acc.build('walls_preview', mat_vc('walls_preview', 0.6, double=True))
    tmp.append(wo)
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 800
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes['Background']
    grad = nt.nodes.new('ShaderNodeTexGradient')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = lin(0xffe9cf)
    ramp.color_ramp.elements[1].position = 0.6
    ramp.color_ramp.elements[1].color = lin(0x6fa8ec)
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 3.5
    sun.angle = 0.08
    sun.color = lin(0xfff0c8)[:3]
    so = bpy.data.objects.new('sun', sun)
    sc.collection.objects.link(so)
    d = Vector((0.5, 0.5, 0.7)).normalized()  # sunDir del tema (x, y, z del juego) -> Blender (x, -z, y)
    so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('cam')
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    cx, cy = L.center
    tx, ty = L.tee
    shots = [
        ('overview', Vector((cx + 6, L.box[3] + 22, 26)), Vector((cx, cy - 2, -2)), 55),
        ('tee', Vector((tx, ty - 3.5, 1.6)), Vector((tx, ty + 5, 0.3)), 60),
        ('plaza', Vector((0.5, -8.5, 1.9)), Vector((1.0, 1.5, 0.0)), 62),
        ('side', Vector((-30, cy + 4, 4)), Vector((cx, cy, -4)), 50),
        ('tree', Vector((3.5, 6.5, 1.7)), Vector((8.8, 9.8, 1.0)), 62),
        ('below', Vector((cx - 22, cy - 18, -14)), Vector((cx, cy, -2)), 55),
        ('ring', Vector((1.4, -17.4, 1.15)), Vector((0.0, -14.6, 0.55)), 55),
        ('temple', Vector((6.6, 17.5, 1.8)), Vector((-4.0, 47.0, 7.0)), 50),
        ('angel', Vector((11.0, -1.5, 2.2)), Vector((15.5, 1.5, 2.6)), 55),
        ('treeclose', Vector((5.0, 7.5, 1.6)), Vector((8.8, 9.8, 1.6)), 65),
    ]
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
    return out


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


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'cielo-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'cielo.blend'))
    ap.add_argument('--render', default='')
    ap.add_argument('--only-render', default='')
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    global TMP
    TMP = a.tmp
    os.makedirs(TMP, exist_ok=True)
    with open(a.layout, encoding='utf-8') as fh:
        L = Layout(json.load(fh))
    reset()
    M = setup_materials()
    build_all(L, M)
    tris = 0
    meshes = [o for o in COLL.objects if o.type == 'MESH']
    for ob in meshes:
        tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for ob in sorted(meshes, key=lambda o: -len(o.data.polygons))[:14]:
        print('  ', ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons))
    print(f'triangulos: {tris}  nodos: {len(meshes)}')
    for k, n in STATS.items():
        print(f'  {k}: {n} triángulos')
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
    if a.render:
        for p in render_checks(L, a.render, only=a.only_render):
            print('render', p)


if __name__ == '__main__':
    main()
