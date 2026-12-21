# Modelo visual del hoyo 'La Ruta de las Cascadas' (tema meadowDay), hecho con bpy.
#
# Lee el trazado de layout.json (lo vuelca export_layout.mjs desde courses.js: la física manda) y construye solo el
# decorado que rodea el recorrido: las cascadas (el río del segundo tramo cae al vacío a una poza y sigue en arroyo
# hasta fuera; la gran cascada del fondo), las rocas al pie de los muros de contención, pinos, helechos y flores en
# los huecos entre tramos, la cabaña con su rueda de agua junto al valle, mojones de piedra y las montañas del fondo.
# El césped, los muros (de contención: suben con las terrazas), el agua del campo, rampas, setas, el roble y todo lo
# que mueve la física los pone el motor.
#
# Uso (bpy 5.x como módulo o dentro de Blender):
#   python3 01-TOOLS/blender/ruta/build_ruta.py [--layout x.json] [--glb out.glb] [--blend out.blend]
#   blender -b -P 01-TOOLS/blender/ruta/build_ruta.py -- [mismas opciones]
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
# Nombres de nodo: vis_ (normal), anim_ (el motor lo anima: anim_water_fall* desplaza su textura a lo largo de V,
# anim_water* en diagonal, anim_spin* gira sobre su Z), nocast_ (sin sombra).
# Cámara del juego: va ~3,5 m detrás de la bola a 1,6 m de altura. En los huecos entre tramos nada pasa de la altura
# del tramo de arriba; lo alto (cascada grande, cabaña, montañas) va a más de 4,5 m del contorno.
import argparse
import json
import math
import os
import random
import sys

import bpy  # antes que bmesh/mathutils
import bmesh
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
TMP = os.path.join(HERE, '.tmp')
STATS = {}

# ---------- paleta (sRGB) ----------
ROCK = [0x9a9488, 0x8a857a, 0xa8a294, 0x7d786e, 0xb3ac9c]
MOSS = [0x5f9e3c, 0x6fae44, 0x4f8f34]
PINE = [0x2f6b3a, 0x3a7a40, 0x285f34]
BARK = [0x6b4a2e, 0x5a3e26, 0x7a5636]
WOOD = [0x9a6a3a, 0x8a5a32, 0xa8783e]
ROOF = [0x7a3a2a, 0x8a4430, 0x6a3224]
FERN = [0x4f9a3a, 0x5fae40, 0x3f8a34]
FLOWER = [0xffffff, 0xffd84a, 0xff7aa8, 0xb08cff, 0xff9a3a]
FAR = [0x6f9a8a, 0x5f8a7c, 0x7faa96]
SNOW = 0xf4f8fb
GROUND = -0.4  # el terreno del motor dentro de la maqueta (terrainOffset de meadowDay)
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
        self.levels = [([bl(p) for p in lv['poly']], lv['h']) for lv in data.get('levels', [])]
        self.lava = [[bl(p) for p in l['poly']] for l in data.get('lava', [])]
        self.cup = bl(data['cup'])
        self.tee = bl(data['tee'])
        xs = [p[0] for p in self.outline]
        ys = [p[1] for p in self.outline]
        self.box = (min(xs), max(xs), min(ys), max(ys))
        self.center = ((self.box[0] + self.box[1]) / 2, (self.box[2] + self.box[3]) / 2)

    def outside(self, x, y):
        return signed_dist(self.outline, x, y)

    def level(self, x, y):
        """Altura de la terraza más cercana al punto (x, y) de Blender: para asentar lo que va al pie de un muro."""
        for poly, h in self.levels:
            if point_in_poly(x, y, poly):
                return h
        return 0.0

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

# ---------- escena ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COLL, ROOT_OB
    COLL = bpy.data.collections.new('ruta')
    bpy.context.scene.collection.children.link(COLL)
    ROOT_OB = bpy.data.objects.new('vis_ruta_root', None)
    COLL.objects.link(ROOT_OB)


def setup_materials():
    return {
        'rock': mat_vc('ruta_rock', 0.92),
        'plants': mat_vc('ruta_plants', 0.9, double=True),
        'wood': mat_vc('ruta_wood', 0.8),
        'roof': mat_vc('ruta_roof', 0.8, double=True),
        'far': mat_vc('ruta_far', 1.0),
        'water': mat_tex('ruta_water', streak_tex('ruta_water', 0x6cc4ea, (0.7, 0.95), 3), 0.25),
        'foam': mat_tex('ruta_foam', streak_tex('ruta_foam', 0xffffff, (0.35, 0.7), 7), 0.4),
    }


# ---------- piezas ----------
def rock(acc, rng, x, y, z, r, h=None, moss=True):
    """Roca redondeada (icosfera deformada) con musgo arriba; base en z, alto h (por defecto ~0,8 r)."""
    v, f = ico(1)
    h = h if h is not None else r * (0.6 + rng.random() * 0.5)
    seed = rng.random() * 100
    pts = []
    for (a, b, c) in v:
        k = 1 + 0.28 * noise.noise(Vector((a * 1.7 + seed, b * 1.7, c * 1.7)))
        pts.append((x + a * r * k * (0.9 + 0.2 * rng.random()), y + b * r * k, z + (c + 0.35) * h * k * 0.75))
    base = pick(rng, ROCK)
    mc = pick(rng, MOSS)

    def col(i, ctr, nrm, ps):
        c = jit(rng, base, 0.08)
        return mix(c, mc, 0.75) if moss and nrm.z > 0.55 else c
    acc.mesh(pts, f, col)


def pine(trunk, leaves, rng, x, y, z, h):
    """Pino de tres pisos: tronco y conos (alto total h)."""
    r = h * 0.28
    trunk.mesh(*prism(6, r * 0.18, r * 0.12, h * 0.3, z0=z), pick(rng, BARK))
    c = pick(rng, PINE)
    for k in range(3):
        z0 = z + h * (0.2 + 0.24 * k)
        rr = r * (1 - 0.25 * k)
        leaves.mesh(*prism(7, rr, 0.02, h * 0.42, z0=z0, rot=rng.random()), jit(rng, c, 0.1))


def fern(acc, rng, x, y, z, s):
    c = pick(rng, FERN)
    for k in range(6):
        a = 2 * math.pi * k / 6 + rng.random() * 0.4
        dx, dy = math.cos(a), math.sin(a)
        tx, ty = -dy * 0.12 * s, dx * 0.12 * s
        tip = (x + dx * s, y + dy * s, z + 0.25 * s)
        acc.face([(x + tx, y + ty, z), tip, (x - tx, y - ty, z)], jit(rng, c, 0.12))
        acc.face([(x, y, z + 0.05), (x + dx * s * 0.6 + tx, y + dy * s * 0.6 + ty, z + 0.32 * s), tip], jit(rng, c, 0.12))


def flower_patch(acc, rng, x, y, z, n=6, r=0.45):
    for _ in range(n):
        a, d = rng.random() * 6.283, rng.random() * r
        px, py = x + math.cos(a) * d, y + math.sin(a) * d
        h = 0.12 + rng.random() * 0.18
        acc.face([(px - 0.01, py, z), (px + 0.01, py, z), (px, py, z + h)], pick(rng, FERN))
        c = pick(rng, FLOWER)
        s = 0.05 + rng.random() * 0.03
        for k in range(5):
            b = 2 * math.pi * k / 5
            acc.face([(px, py, z + h), (px + math.cos(b) * s, py + math.sin(b) * s, z + h + 0.01),
                      (px + math.cos(b + 0.6) * s, py + math.sin(b + 0.6) * s, z + h + 0.01)], c)


def waterfall(acc, x, y, nx, ny, w, top, bottom, rows=6, spread=0.6):
    """Lámina de agua que cae de (x, y, top) hacia fuera (nx, ny) hasta bottom; se abre un poco al caer."""
    tx, ty = -ny, nx
    pts = []
    drop = top - bottom
    for k in range(rows + 1):
        t = k / rows
        out = 0.12 + 0.9 * t * t
        ww = w * (1 + spread * t)
        cx, cy = x + nx * out, y + ny * out
        pts.append(((cx - tx * ww / 2, cy - ty * ww / 2, top - drop * t), (cx + tx * ww / 2, cy + ty * ww / 2, top - drop * t)))
    rep = drop / 1.2
    for k in range(rows):
        a, b = pts[k], pts[k + 1]
        v0, v1 = k / rows * rep, (k + 1) / rows * rep
        acc.face([a[0], a[1], b[1], b[0]], lin(0xffffff), [(0, v0), (1, v0), (1, v1), (0, v1)])


def ribbon(acc, path, w, z, rep=1.5):
    """Arroyo: cinta de agua de ancho w a lo largo de path [(x, y)] a la altura z."""
    L = 0.0
    prev = None
    for i in range(len(path) - 1):
        (ax, ay), (bx, by) = path[i], path[i + 1]
        d = math.hypot(bx - ax, by - ay)
        nx, ny = -(by - ay) / d * w / 2, (bx - ax) / d * w / 2
        a0, a1 = (ax - nx, ay - ny, z), (ax + nx, ay + ny, z)
        b0, b1 = (bx - nx, by - ny, z), (bx + nx, by + ny, z)
        acc.face([a0, a1, b1, b0], lin(0xffffff), [(0, L / rep), (1, L / rep), (1, (L + d) / rep), (0, (L + d) / rep)])
        L += d


def pool(acc, x, y, rx, ry, z, n=16):
    c = (x, y, z)
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        p0 = (x + rx * math.cos(a0), y + ry * math.sin(a0), z)
        p1 = (x + rx * math.cos(a1), y + ry * math.sin(a1), z)
        acc.face([c, p0, p1], lin(0xffffff), [(0.5, 0.5), (0.5 + 0.5 * math.cos(a0), 0.5 + 0.5 * math.sin(a0)),
                                              (0.5 + 0.5 * math.cos(a1), 0.5 + 0.5 * math.sin(a1))])


# ---------- conjuntos ----------
def wall_rocks(L, acc, rng):
    """Rocas al pie de los muros de contención altos (por fuera del contorno, sobre el terreno)."""
    P = L.outline
    n = len(P)
    for i in range(n):
        (ax, ay), (bx, by) = P[i], P[(i + 1) % n]
        d = math.hypot(bx - ax, by - ay)
        if d < 1e-6:
            continue
        ux, uy = (bx - ax) / d, (by - ay) / d
        for s in range(max(1, int(d / 0.9))):
            t = (s + rng.random()) / max(1, int(d / 0.9))
            px, py = ax + (bx - ax) * t, ay + (by - ay) * t
            # hacia fuera: la normal que sale del polígono
            for sg in (1, -1):
                ox, oy = px + uy * sg * 0.6, py - ux * sg * 0.6
                if L.outside(ox, oy) > 0.35:
                    break
            else:
                continue
            ix, iy = px - (ox - px), py - (oy - py)
            h = L.level(ix, iy)
            if h < 0.7 or rng.random() < 0.25:
                continue
            r = 0.3 + rng.random() * 0.4
            top = min(h - 0.15, 0.4 + rng.random() * (h * 0.7))
            rock(acc, rng, ox + (ox - px) * 0.2 * rng.random(), oy + (oy - py) * 0.2 * rng.random(), GROUND - 0.15,
                 r, min(r * 1.2, max(0.3, top - GROUND) * 0.85))


def nearest_level(L, x, y):
    """Altura de la terraza del tramo más cercano (para no tapar la pista desde arriba)."""
    best, bd = 0.0, 1e9
    for poly, h in L.levels:
        d = signed_dist(poly, x, y)
        if d < bd:
            best, bd = h, d
    # cerca de un tramo sin terraza (valle) el límite es 0
    if L.outside(x, y) < bd:
        best = min(best, L.level(x, y))
    return best


def void_plants(L, trunk, leaves, plants, rocks, rng):
    """Huecos entre tramos y alrededores cercanos: pinos bajos, helechos, flores y piedras."""
    x0, x1, y0, y1 = L.box
    step = 1.15
    y = y0 - 3
    while y < y1 + 3:
        x = x0 - 3
        while x < x1 + 3:
            px, py = x + (rng.random() - 0.5) * 0.8, y + (rng.random() - 0.5) * 0.8
            d = L.outside(px, py)
            # el roble del hoyo queda despejado
            if any(math.hypot(px - t['x'], py + t['z']) < 2.6 for t in L.d.get('trees', [])):
                d = -1
            if 0.75 < d < 3.2:
                lim = nearest_level(L, px, py)
                r = rng.random()
                inside_box = x0 < px < x1 and y0 < py < y1
                if lim > 1.6 and r < 0.28 and d > 1.0:
                    pine(trunk, leaves, rng, px, py, GROUND, min(lim + 0.2, 1.4 + rng.random() * (lim - 0.4)))
                elif r < 0.55:
                    fern(plants, rng, px, py, GROUND, 0.35 + rng.random() * 0.3)
                elif r < 0.75:
                    flower_patch(plants, rng, px, py, GROUND)
                elif r < 0.85 and inside_box:
                    rock(rocks, rng, px, py, GROUND - 0.1, 0.25 + rng.random() * 0.25)
            x += step
        y += step


def forest(L, trunk, leaves, rng, n=60):
    """Pinar alrededor, lejos de la pista (más allá de 4,5 m): el monte por el que baja la ruta."""
    cx, cy = L.center
    placed = 0
    tries = 0
    while placed < n and tries < 4000:
        tries += 1
        a = rng.random() * 6.283
        r = 14 + rng.random() * 14
        x, y = cx + math.cos(a) * r * 0.9, cy + math.sin(a) * r * 1.1
        if L.outside(x, y) < 4.8:
            continue
        # sin tapar la cabaña ni la cascada grande
        if math.hypot(x - CABIN[0], y - CABIN[1]) < 4.5 or math.hypot(x - FALLS[0], y - FALLS[1]) < 5:
            continue
        # ni detrás del roble del hoyo (que se vea entero)
        if any(math.hypot(x - t['x'], y + t['z']) < 7 for t in L.d.get('trees', [])):
            continue
        pine(trunk, leaves, rng, x, y, GROUND - 0.2, 3.2 + rng.random() * 3.5)
        placed += 1


# la cascada grande del fondo (cantil a la izquierda, tras la curva del segundo al tercer tramo) y la cabaña del valle
FALLS = (-18.2, -10.5)  # Blender (x, y): el pie del cantil
CABIN = (-18.0, -2.6)  # junto al arroyo que baja de la cascada


def cliff(acc, rng, x, y, w, h, depth=3.0):
    """Cantil de roca: rocas grandes apiladas en hileras que retroceden al subir (de y - w/2 a y + w/2, mirando a +x).
    Devuelve la altura de su cima (llana, con hierba)."""
    rows = int(h / 1.1)
    for k in range(rows):
        z0 = GROUND - 0.4 + k * 1.1
        yy = -w / 2 - 0.4
        while yy < w / 2 + 0.4:
            r = 0.8 + rng.random() * 0.5
            inset = 0.22 * k + rng.random() * 0.3
            rock(acc, rng, x - inset - r * 0.6, y + yy + r * 0.5, z0, r, 1.35, moss=False)
            # el macizo de detrás
            rock(acc, rng, x - inset - depth * 0.7, y + yy + r * 0.5, z0, r * 1.4, 1.4, moss=False)
            yy += r * 1.1
    top = GROUND - 0.4 + rows * 1.1 + 0.1
    # la cima: un manto de hierba y musgo
    acc.mesh(*prism(10, 2.6, 2.3, 0.35, z0=top - 0.3, rot=0.2), jit(rng, pick(rng, MOSS)),
             Matrix.Translation((x - depth * 0.6 - 0.25 * rows, y, 0)) @ Matrix.Diagonal((0.9, w / 4.6, 1, 1)))
    return top


def cabin(wood, roof, rocks, rng, x, y):
    """Cabaña de troncos (3 x 2,4 m) con tejado a dos aguas y chimenea de piedra; mira a la pista (+x)."""
    w, d, h = 2.4, 3.0, 1.7
    for k in range(9):
        z = GROUND + k * h / 9
        c = jit(rng, pick(rng, WOOD), 0.07)
        r = h / 18
        # troncos a lo largo de y (fachadas de x) y de x (fachadas de y), que sobresalen en las esquinas
        for sx in (-1, 1):
            wood.mesh(*box(x + sx * w / 2 - r, x + sx * w / 2 + r, y - d / 2 - 0.15, y + d / 2 + 0.15, z, z + 2 * r), c)
        for sy in (-1, 1):
            wood.mesh(*box(x - w / 2 - 0.15, x + w / 2 + 0.15, y + sy * d / 2 - r, y + sy * d / 2 + r, z + r, z + 3 * r), c)
    # suelo, puerta y ventanas (oscuras)
    wood.mesh(*box(x + w / 2 - 0.02, x + w / 2 + 0.12, y - 0.4, y + 0.4, GROUND, GROUND + 1.25), lin(0x3a2616))
    for sy in (-1, 1):
        wood.mesh(*box(x + w / 2 - 0.02, x + w / 2 + 0.12, y + sy * 1.0 - 0.25, y + sy * 1.0 + 0.25, GROUND + 0.7, GROUND + 1.2), lin(0xffe6a0))
    # tejado: dos faldones
    z0, z1 = GROUND + h, GROUND + h + 1.1
    rc = pick(rng, ROOF)
    for s in (-1, 1):
        for dz in (0.0, 0.12):
            roof.mesh([(x + s * (w / 2 + 0.35), y - d / 2 - 0.3, z0 - 0.15 + dz), (x, y - d / 2 - 0.3, z1 + dz),
                       (x, y + d / 2 + 0.3, z1 + dz), (x + s * (w / 2 + 0.35), y + d / 2 + 0.3, z0 - 0.15 + dz)],
                      [(0, 1, 2, 3)], jit(rng, rc, 0.05))
    # hastiales
    for sy in (-1, 1):
        yy = y + sy * d / 2
        roof.mesh([(x - w / 2, yy, z0), (x + w / 2, yy, z0), (x, yy, z1 - 0.05)], [(0, 1, 2)], pick(rng, WOOD))
    # chimenea
    rocks.mesh(*box(x + 0.5, x + 0.95, y + 0.6, y + 1.05, GROUND, z1 + 0.5), jit(rng, pick(rng, ROCK)))


def water_wheel(M, rng, x, y, z, R=1.1, width=0.5):
    """Rueda de agua de la cabaña: eje local a lo largo de Y de Blender, que es el Z local del glTF (el motor la gira:
    anim_spin); el nodo va girado 90° para que la rueda quede junto a la pared de la cabaña."""
    acc = Acc()
    c = pick(rng, WOOD)
    n = 12
    for s in (-1, 1):
        yy = s * width / 2
        for k in range(n):
            a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            for rr0, rr1 in ((R - 0.12, R),):
                p = [(rr0 * math.cos(a0), yy, rr0 * math.sin(a0)), (rr1 * math.cos(a0), yy, rr1 * math.sin(a0)),
                     (rr1 * math.cos(a1), yy, rr1 * math.sin(a1)), (rr0 * math.cos(a1), yy, rr0 * math.sin(a1))]
                acc.face(p, jit(rng, c, 0.05))
                acc.face(p[::-1], jit(rng, c, 0.05))
        for k in range(4):
            a = math.pi * k / 4
            dx, dz = math.cos(a) * (R - 0.06), math.sin(a) * (R - 0.06)
            acc.mesh(*box(-0.04, 0.04, yy - 0.03, yy + 0.03, -R + 0.06, R - 0.06), jit(rng, c, 0.05),
                     Matrix.Rotation(-a, 4, 'Y'))
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        acc.mesh(*box(R - 0.35, R + 0.08, -width / 2, width / 2, -0.03, 0.03), jit(rng, c, 0.05), Matrix.Rotation(-a, 4, 'Y'))
    acc.mesh(*box(-0.08, 0.08, -width / 2 - 0.25, width / 2 + 0.25, -0.08, 0.08), lin(0x4a3420))
    ob = acc.build('vis_anim_spin_wheel', M['roof'], origin=(0, 0, 0))
    ob.location = (x, y, z)
    # eje a lo largo de X de Blender (la rueda mira al arroyo que corre a lo largo de Y)
    ob.rotation_euler = (0, 0, math.pi / 2)
    return ob


# ---------- todo ----------
def build_all(L, M):
    rng = random.Random(20261217)
    rocks, trunk, leaves, plants, wood, roof, far = Acc(), Acc(), Acc(), Acc(), Acc(), Acc(), Acc()
    falls, stream, foam = Acc(), Acc(), Acc()

    wall_rocks(L, rocks, rng)
    void_plants(L, trunk, leaves, plants, rocks, rng)
    forest(L, trunk, leaves, rng)

    # 1. el río del segundo tramo cae al vacío (juego x 0,5..1,9, z 12,3 -> Blender y -12,3, hacia +y) a una poza
    #    y sigue en arroyo por el hueco entre el segundo y el tercer tramo hasta fuera de la pista (+x)
    a2 = next(h for poly, h in L.levels if point_in_poly(1.2, -14.0, poly))
    waterfall(falls, 1.2, -12.15, 0, 1, 1.3, a2 - 0.05, GROUND + 0.02, rows=6, spread=0.5)
    pool(stream, 1.3, -10.6, 1.1, 0.8, GROUND + 0.03)
    pool(foam, 1.25, -11.1, 0.8, 0.45, GROUND + 0.05)
    path = [(1.8, -10.4), (3.5, -10.2), (5.5, -10.6), (7.5, -10.3), (9.5, -10.7), (12.0, -10.4), (14.5, -10.6), (16.5, -10.5)]
    ribbon(stream, path, 0.75, GROUND + 0.03)
    pool(stream, 17.0, -10.5, 1.4, 1.1, GROUND + 0.02)
    for k in range(12):
        a = 2 * math.pi * k / 12
        rock(rocks, rng, 1.3 + math.cos(a) * 1.35, -10.6 + math.sin(a) * 1.05, GROUND - 0.1, 0.22 + rng.random() * 0.15)
    for (px, py) in path[1:]:
        for s in (-1, 1):
            if rng.random() < 0.6:
                rock(rocks, rng, px + rng.random() * 0.6, py + s * (0.5 + rng.random() * 0.2), GROUND - 0.1, 0.15 + rng.random() * 0.15)

    # 2. la cascada grande del fondo: un cantil de roca a la izquierda, con su poza y un arroyo hacia el pinar
    fx, fy = FALLS
    top = cliff(rocks, rng, fx, fy, 9.0, 7.5)
    for k in range(6):
        yy = fy - 4.0 + k * 1.6
        pine(trunk, leaves, rng, fx - 2.5 - rng.random() * 1.5, yy + rng.random() * 0.6, top + 0.1, 2.4 + rng.random() * 1.6)
    waterfall(falls, fx - 0.2, fy, 1, 0, 1.8, top + 0.05, GROUND + 0.02, rows=8, spread=0.7)
    stream.face([(fx - 1.6, fy - 0.9, top + 0.08), (fx - 1.6, fy + 0.9, top + 0.08), (fx - 0.1, fy + 0.9, top + 0.08), (fx - 0.1, fy - 0.9, top + 0.08)],
                lin(0xffffff), [(0, 0), (1, 0), (1, 1), (0, 1)])
    pool(stream, fx + 1.6, fy, 1.8, 2.4, GROUND + 0.03)
    pool(foam, fx + 0.9, fy, 0.9, 1.4, GROUND + 0.05)
    for k in range(14):
        a = -math.pi / 2 + math.pi * k / 13
        rock(rocks, rng, fx + 1.6 + math.cos(a) * 2.0, fy + math.sin(a) * 2.6, GROUND - 0.1, 0.3 + rng.random() * 0.3)

    # 3. la cabaña, con su rueda de agua en el arroyo que baja de la poza de la cascada grande
    cx, cy = CABIN
    cabin(wood, roof, rocks, rng, cx, cy)
    water_wheel(M, rng, cx + 1.2 + 0.4, cy - 0.2, GROUND + 0.75)
    ribbon(stream, [(fx + 2.6, fy + 1.6), (cx + 1.75, cy - 4.0), (cx + 1.65, cy - 1.4), (cx + 1.65, cy + 1.0),
                    (cx + 2.4, cy + 4.0), (cx + 1.4, cy + 7.5), (cx - 1.0, cy + 10.5)], 0.7, GROUND + 0.04)
    # una valla junto a la cabaña
    for k in range(8):
        wood.mesh(*box(cx - 1.6 + k * 0.32, cx - 1.6 + k * 0.32 + 0.06, cy + 1.9, cy + 1.96, GROUND, GROUND + 0.7), pick(rng, WOOD))
    wood.mesh(*box(cx - 1.6, cx + 0.9, cy + 1.9, cy + 1.96, GROUND + 0.5, GROUND + 0.58), pick(rng, WOOD))

    STATS.update({'rocas': len(rocks), 'pinos': len(leaves), 'plantas': len(plants)})
    rocks.build('vis_rocks', M['rock'])
    trunk.build('vis_trunks', M['wood'])
    leaves.build('vis_pines', M['plants'])
    plants.build('nocast_plants', M['plants'])
    wood.build('vis_cabin', M['wood'])
    roof.build('vis_roof', M['roof'])
    falls.build('nocast_anim_water_fall_cascadas', M['water'])
    stream.build('nocast_anim_water_arroyos', M['water'])
    foam.build('nocast_anim_water_espuma', M['foam'])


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
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'ruta-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'ruta.blend'))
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
    for ob in sorted(meshes, key=lambda o: -len(o.data.polygons)):
        print('  ', ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons))
    print(f'triangulos: {tris}  nodos: {len(meshes)}', STATS)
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
