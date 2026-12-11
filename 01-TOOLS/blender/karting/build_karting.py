# Modelo visual del circuito de karting Ángel Burgueño (modo carrera), hecho con bpy.
#
# La pista sale de la foto aérea del circuito (trace.py -> layout.json): asfalto con su goma en la trazada, líneas
# blancas de borde, pianos rojos/blancos y azules/blancos en las curvas, barreras de plástico rojas y blancas
# (son los muros de la física), muros de neumáticos en las curvas, meta a cuadros con pórtico y semáforo, parrilla,
# calle de boxes con su muro y los garajes, la casa del parque de tejado rojo, el edificio de boxes con la torre de
# control, aparcamiento con coches, carretera, torres de focos, árboles y el campo seco de alrededor.
#
# Uso (Blender sin interfaz o el módulo bpy de PyPI):
#   blender -b -P 01-TOOLS/blender/karting/build_karting.py -- [--layout x.json] [--glb out.glb] [--render dir]
#   python3 01-TOOLS/blender/karting/build_karting.py [...]              (con `pip install bpy numpy`)
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender. El suelo del juego es 0.
# Física (solo para medir): barrera = segmento de la física ± 0,15 m, alto 0,36 (WALL_TOP). La bola mide 0,13 de radio.
import argparse
import json
import math
import os
import random
import sys

import bpy  # antes que bmesh/mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
STATS = {}

# Fuente de 5x7 de los paneles LED, las letras de la grada y el marcador
FONT = {
    'A': '.###.#...##...#######...##...##...#', 'B': '####.#...##...#####.#...##...#####.',
    'C': '.#####....#....#....#....#.....####', 'D': '####.#...##...##...##...##...#####.',
    'E': '######....#....####.#....#....#####', 'F': '######....#....####.#....#....#....',
    'G': '.#####....#....#.####...##...#.###.', 'H': '#...##...##...#######...##...##...#',
    'I': '#####..#....#....#....#....#..#####', 'J': '..###...#....#....#....##..#..##...',
    'K': '#...##..#.#.#..##...#.#..#..#.#...#', 'L': '#....#....#....#....#....#....#####',
    'M': '#...###.###.#.##.#.##...##...##...#', 'N': '#...###..##.#.##..###...##...##...#',
    'O': '.###.#...##...##...##...##...#.###.', 'P': '####.#...##...#####.#....#....#....',
    'Q': '.###.#...##...##...##.#.##..#..##.#', 'R': '####.#...##...#####.#.#..#..#.#...#',
    'S': '.#####....#.....###.....#....#####.', 'T': '#####..#....#....#....#....#....#..',
    'U': '#...##...##...##...##...##...#.###.', 'V': '#...##...##...##...##...#.#.#...#..',
    'W': '#...##...##...##.#.##.#.##.#.#.#.#.', 'X': '#...##...#.#.#...#...#.#.#...##...#',
    'Y': '#...##...#.#.#...#....#....#....#..', 'Z': '#####....#...#...#...#...#....#####',
    '0': '.###.#...##..###.#.###..##...#.###.', '1': '..#...##....#....#....#....#...###.',
    '2': '.###.#...#....#...#...#...#...#####', '3': '####.....#....#.###.....#....#####.',
    '4': '...#...##..#.#.#..#.#####...#....#.', '5': '######....####.....#....##...#.###.',
    '6': '.###.#....#....####.#...##...#.###.', '7': '#####....#...#...#...#....#....#...',
    '8': '.###.#...##...#.###.#...##...#.###.', '9': '.###.#...##...#.####....#....#.###.',
    '!': '..#....#....#....#....#.........#..', '¡': '..#.........#....#....#....#....#..',
    '%': '##..###..#...#...#...#...#..###..##', '-': '...............#####...............',
    '.': '................................#..', ':': '.......#..............#............',
    '*': '..#....#..#####.###..###..#.#.#...#', ' ': '.' * 35,
}


def glyph(ch):
    g = FONT.get(ch.upper(), FONT[' '])
    return [[g[r * 5 + c] == '#' for c in range(5)] for r in range(7)]


def text_bits(text, gap=1):
    """Mapa de bits (filas de arriba abajo) de un texto en la fuente de 5x7."""
    cols = []
    for i, ch in enumerate(text):
        g = glyph(ch)
        for c in range(5):
            cols.append([g[r][c] for r in range(7)])
        if i < len(text) - 1:
            cols.extend([[False] * 7 for _ in range(gap)])
    return [[cols[c][r] for c in range(len(cols))] for r in range(7)]




# ---------- color ----------
def lin1(v):
    v /= 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def lin(c):
    return (lin1((c >> 16) & 255), lin1((c >> 8) & 255), lin1(c & 255), 1.0)


def srgb_rgb(c):
    return (((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(4))


def shade(c, k):
    return (c[0] * k, c[1] * k, c[2] * k, c[3])


def jit(rng, c, a=0.06):
    return shade(c, 1 + (rng.random() - 0.5) * 2 * a)


def pick(rng, hexes):
    return lin(rng.choice(hexes))


WHITE_C = (1.0, 1.0, 1.0, 1.0)


# ---------- geometría ----------
def point_in_poly(x, y, poly):
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


class Acc:
    """Acumula caras con color por esquina (y uv opcional) y las vuelca en una malla."""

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

    def shared(self, verts, faces, col, M):
        """Malla con vértices compartidos (para suavizar y ahorrar vértices: árboles, neumáticos). col: un color para
        todos, o una función (vértice local, vértice ya transformado) -> color."""
        base = len(self.v)
        W = [M @ Vector(v) for v in verts]
        self.v.extend(W)
        for f in faces:
            self.f.append(tuple(base + k for k in f))
            self.c.append([col(Vector(verts[k]), W[k]) if callable(col) else col for k in f])
            self.uv.append(None)

    def __len__(self):
        return len(self.f)

    def build(self, name, mat, smooth=False, origin=(0.0, 0.0, 0.0)):
        o = Vector(origin)
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v - o) for v in self.v], [], [list(f) for f in self.f])
        attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        flat = []
        for cols in self.c:
            for col in cols:
                flat.extend(col)
        attr.data.foreach_set('color', flat)
        if any(self.uv):
            uv = me.uv_layers.new(name='UVMap')
            uvf = []
            for f, uvs in zip(self.f, self.uv):
                for j in range(len(f)):
                    uvf.extend(uvs[j] if uvs else (0.5, 0.5))
            uv.data.foreach_set('uv', uvf)
        me.color_attributes.active_color = attr
        for p in me.polygons:
            p.use_smooth = smooth
        me.materials.append(mat)
        me.validate()
        ob = bpy.data.objects.new(name, me)
        COLL.objects.link(ob)
        ob.parent = ROOT_OB
        ob.location = o
        STATS[name] = STATS.get(name, 0) + sum(len(f) - 2 for f in self.f)
        return ob


def oface(acc, pts, col, want, uvs=None):
    """Cara orientada: si su normal no mira hacia want, se invierte el orden (y las uv). El motor descarta las caras
    de espaldas: cada cara tiene que mirar hacia donde se ve."""
    pts = [Vector(p) for p in pts]
    nrm = (pts[1] - pts[0]).cross(pts[-1] - pts[0])
    if nrm.dot(Vector(want)) < 0:
        pts = pts[::-1]
        uvs = uvs[::-1] if uvs else None
    acc.face(pts, col, uvs)


def box(x0, x1, y0, y1, z0, z1):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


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


_ICO = {}


def ico(sub=1):
    if sub not in _ICO:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        _ICO[sub] = ([tuple(v.co) for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces])
        bm.free()
    return _ICO[sub]


def TRS(loc, rot_z=0.0, scale=1.0):
    s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    return Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Diagonal((*s, 1))


def lit(nrm, c, sun=Vector((-0.35, -0.3, 0.85)).normalized(), amb=0.62):
    """Luz horneada suave en el color del vértice: las caras al sol algo más claras."""
    k = amb + (1 - amb) * max(0.0, nrm.dot(sun))
    return shade(c, k)


# ---------- el anillo de la grada (rectángulo redondeado) ----------


def make_image(name, arr):
    """arr: (alto, ancho, 4) en 0..1 sRGB, fila 0 = abajo. Se empaqueta en el glb como PNG."""
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    path = os.path.join(TMP, name + '.png')
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def hexrgb(c):
    return np.array(srgb_rgb(c), np.float32)


def _vc(nt):
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    return vc


def mat_vc(name, rough=0.85, metal=0.0, double=False, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    nt.links.new(_vc(nt).outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit is not None:
        bsdf.inputs['Emission Color'].default_value = lin(emit)
        bsdf.inputs['Emission Strength'].default_value = strength
    m.use_backface_culling = not double
    return m


def mat_tex(name, img, rough=0.8, emit_img=None, strength=0.0, emit_self=False, alpha_clip=False, double=False,
            interp='Linear'):
    """Textura (por el color del vértice, como en three: map x color). emit_self: la misma textura brilla."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = interp
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    nt.links.new(tex.outputs['Color'], mul.inputs['A'])
    nt.links.new(_vc(nt).outputs['Color'], mul.inputs['B'])
    nt.links.new(mul.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    if emit_self:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = strength
    elif emit_img is not None:
        et = nt.nodes.new('ShaderNodeTexImage')
        et.image = emit_img
        nt.links.new(et.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = strength
    if alpha_clip:
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
        if hasattr(m, 'surface_render_method'):
            m.surface_render_method = 'DITHERED'
        if hasattr(m, 'blend_method'):
            try:
                m.blend_method = 'CLIP'
            except Exception:
                pass
    m.use_backface_culling = not double
    return m



def pack_glb(path):
    """Aligera el glb sin WebAssembly: normales a BYTE (KHR_mesh_quantization) y colores a UNSIGNED_BYTE."""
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
            if nc == 3:
                q[:, 3] = 255
            acc.update(componentType=5121, normalized=True, type='VEC4' if nc == 3 else acc['type'])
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
    # la red de las porterías: recorte (MASK), no mezcla; sin ordenar transparencias
    for m in j.get('materials', []):
        if m.get('name', '').endswith('_clip'):
            m['alphaMode'] = 'MASK'
            m['alphaCutoff'] = 0.5
    for key in ('extensionsUsed', 'extensionsRequired'):
        j[key] = sorted(set(j.get(key, [])) | {'KHR_mesh_quantization'})
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, total))
        fh.write(struct.pack('<I4s', len(js), b'JSON') + js)
        fh.write(struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out))



# =====================================================================================================================
# Circuito
# =====================================================================================================================
# ---------- paleta (sRGB) ----------
KERB_WHITE, KERB_BLUE = 0xf4f4f0, 0x1f6fd6  # los pianos son SIEMPRE azul y blanco
BARRIER_RED, BARRIER_WHITE = 0xc8201a, 0xf0efe8
TIRE = 0x1b1c1f
CONCRETE = 0xc9c4b8
WALL_CREAM = 0xeadfc6
WALL_WHITE = 0xf1ece2
ROOF_RED = [0xb5452c, 0xa63d27, 0xc04e33]
STEEL = 0x8e969f
DARK = 0x23262b
GLASS = 0x5d7f9a
PAD_BLUE = 0x1456c8
CAR = [0xd8261c, 0x1f6fd6, 0xf4f4f0, 0x2b2f36, 0xf2c94c, 0x9aa3ae, 0x3ecf6e]

BARRIER_HALF = 0.15  # = WALL_HALF de la física
BARRIER_H = 0.34

# alturas (m) de las capas planas: el suelo va todo a 0 sin solapes (trace.py lo parte con shapely); lo demás se
# separa por encima con holgura de sobra para el z-buffer del juego (near 0,05 / far 400)
# Los árboles ya no van en el glb: los pone el motor (decor del tema, con viento, ver raceCourse.js). True = los de antes.
BAKED_TREES = False
H_KERB = 0.014
H_CHEVRON = 0.02
H_ROAD = 0.03
H_ROADPAINT = 0.06


def B(p, h=0.0):
    """Punto del juego (x, z) -> Blender (x, -z, h)."""
    return Vector((p[0], -p[1], h))


class Layout:
    def __init__(self, d):
        self.d = d
        self.center = np.array(d['center'], float)  # cada 0,25 m, en el sentido de carrera; 0 = meta
        self.normal = np.array(d['normal'], float)
        self.curv = np.array(d['curv'], float)
        self.width = d['width']
        self.rings = d['rings']
        self.n = len(self.center)
        self.pit = np.array(d['pit'], float)

    def tangent(self, i):
        a, b = self.center[(i + 2) % self.n], self.center[(i - 2) % self.n]
        t = a - b
        return t / np.linalg.norm(t)

    def dist_to_center(self, x, z):
        return float(np.min(np.hypot(self.center[:, 0] - x, self.center[:, 1] - z)))

    def off_track(self, x, z, margin):
        return self.dist_to_center(x, z) > self.width / 2 + margin

    def in_building(self, x, z, margin):
        for b in self.d['buildings'].values():
            a = math.radians(b['angle'])
            dx, dz = x - b['center'][0], z - b['center'][1]
            u, v = dx * math.cos(a) + dz * math.sin(a), -dx * math.sin(a) + dz * math.cos(a)
            if abs(u) < b['size'][0] / 2 + margin and abs(v) < b['size'][1] / 2 + margin:
                return True
        return False


def poly_faces(acc, rings, h, col, uv_scale=None):
    """Polígono (con agujeros) del juego, triangulado y mirando arriba."""
    vs = [[B(p, h) for p in r] for r in rings]
    flat = [v for r in vs for v in r]
    for tri in tessellate_polygon(vs):
        pts = [flat[k] for k in tri]
        uvs = [(q.x / uv_scale, q.y / uv_scale) for q in pts] if uv_scale else None
        oface(acc, pts, col, (0, 0, 1), uvs)


def polys_faces(acc, polys, h, col, uv_scale=None):
    for rings in polys:
        poly_faces(acc, rings, h, col, uv_scale)


def rect_poly(x0, z0, x1, z1):
    return [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]]


def beam(acc, a, b, r, col, sides=3):
    """Viga delgada (prisma sin tapas) entre dos puntos de Blender."""
    a, b = Vector(a), Vector(b)
    d = b - a
    if d.length < 1e-6:
        return
    up = 'Y' if abs(d.normalized().y) < 0.9 else 'X'
    q = d.to_track_quat('Z', up).to_matrix().to_4x4()
    v, f = prism(sides, r, r, d.length, 0, False)
    acc.mesh(v, f, lambda i, ctr, nrm, pts: lit(nrm, col), Matrix.Translation(a) @ q)


def ao(z, k=0.45, span=1.2):
    """Oclusión horneada: más oscuro al pie de lo alto (z en m)."""
    return 1.0 - k * max(0.0, 1.0 - z / span)


# ---------- texturas ----------
def noise2(w, h, scale, seed, octaves=4):
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        s = max(2, int(scale * 2 ** o))
        g = rng.random((s + 1, s + 1)).astype(np.float32)
        g[-1, :] = g[0, :]
        g[:, -1] = g[:, 0]  # se repite sin costura
        ys = np.linspace(0, s, h, endpoint=False)
        xs = np.linspace(0, s, w, endpoint=False)
        y0, x0 = ys.astype(int), xs.astype(int)
        fy, fx = (ys - y0)[:, None], (xs - x0)[None, :]
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0] * (1 - fx) + g[y0][:, x0 + 1] * fx
        b = g[y0 + 1][:, x0] * (1 - fx) + g[y0 + 1][:, x0 + 1] * fx
        out += (a * (1 - fy) + b * fy) * amp
        tot += amp
        amp *= 0.5
    return out / tot


def asphalt_tile(n=512):
    base = noise2(n, n, 6, 11)
    rng = np.random.default_rng(3)
    grain = rng.random((n, n)).astype(np.float32)
    v = 0.17 + (base - 0.5) * 0.05 + (grain - 0.5) * 0.06
    v += (grain > 0.985) * 0.12  # áridos claros
    v -= (grain < 0.01) * 0.05
    arr = np.zeros((n, n, 4), np.float32)
    arr[..., 0] = v * 0.98
    arr[..., 1] = v * 1.0
    arr[..., 2] = v * 1.06
    arr[..., 3] = 1
    return make_image('karting_asphalt', np.clip(arr, 0, 1))


def field_tile(n=512):
    """Prado de hora dorada: hierba verde oliva con manchas doradas al sol, parches más oscuros y algo de tierra suelta
    (el motor pone encima las matas de hierba con viento, de colores a juego: tema goldenHour)."""
    big = noise2(n, n, 2, 21, 3)
    mid = noise2(n, n, 7, 22)
    fine = noise2(n, n, 24, 23, 2)
    blades = noise2(n, n, 160, 24, 1)
    rng = np.random.default_rng(5)
    grain = rng.random((n, n)).astype(np.float32)
    grass = np.array(srgb_rgb(0x7d9a3c), np.float32)
    gold = np.array(srgb_rgb(0xb8b04c), np.float32)
    deep = np.array(srgb_rgb(0x56742f), np.float32)
    dirt = np.array(srgb_rgb(0x9a7a4e), np.float32)
    t_gold = np.clip((big - 0.50) * 4, 0, 1)[..., None]
    t_deep = np.clip((0.42 - mid) * 4, 0, 1)[..., None]
    t_dirt = np.clip((mid - 0.66) * 6, 0, 1)[..., None]
    c = grass * (1 - t_gold * 0.8) + gold * t_gold * 0.8
    c = c * (1 - t_deep * 0.6) + deep * t_deep * 0.6
    c = c * (1 - t_dirt * 0.7) + dirt * t_dirt * 0.7
    # briznas: trazos finos claros y oscuros que dan textura de césped de cerca
    c = c * (0.82 + blades[..., None] * 0.32 + fine[..., None] * 0.12 + grain[..., None] * 0.1)
    arr = np.ones((n, n, 4), np.float32)
    arr[..., :3] = np.clip(c, 0, 1)
    return make_image('karting_field', arr)


def roof_tile(n=128):
    """Teja árabe: filas de canales con sombra."""
    y = np.arange(n)[:, None] / n
    x = np.arange(n)[None, :] / n
    ch = 0.75 + 0.25 * np.cos(x * 2 * np.pi * 4) ** 2
    row = 0.82 + 0.18 * np.clip((y * 6) % 1 * 1.4, 0, 1)
    v = (ch * row).astype(np.float32)
    arr = np.ones((n, n, 4), np.float32)
    arr[..., 0], arr[..., 1], arr[..., 2] = v, v, v
    return make_image('karting_roof', arr)


def setup_materials():
    return {
        'asphalt': mat_tex('karting_asphalt', asphalt_tile(), 0.92),
        'field': mat_tex('karting_field', field_tile(1024), 1.0),
        'paint': mat_vc('karting_paint', 0.6),
        'plastic': mat_vc('karting_plastic', 0.45),
        'rubber': mat_vc('karting_rubber', 0.9),
        'concrete': mat_vc('karting_concrete', 0.9),
        'roof': mat_tex('karting_roof', roof_tile(), 0.8),
        'steel': mat_vc('karting_steel', 0.45, metal=0.6),
        'glass': mat_vc('karting_glass', 0.12, metal=0.4),
        'lamp': mat_vc('karting_lamp', 0.3, emit=0xfff6dc, strength=2.0),
        'red_lamp': mat_vc('karting_redlamp', 0.3, emit=0xff2a14, strength=2.5),
        'boost': mat_vc('karting_boost', 0.3, emit=0x9fe4ff, strength=2.2),
        'leaves': mat_vc('karting_leaves', 0.9),
        'car': mat_vc('karting_car', 0.35, metal=0.3),
    }


# ---------- suelo, asfalto y pintura (polígonos que no se solapan, todos a z = 0) ----------
def build_floor(L, M):
    F = L.d['floor']
    acc = Acc()
    polys_faces(acc, F['field'], 0.0, lin(0xffffff), uv_scale=8.0)
    acc.build('nocast_floor_field', M['field'])

    acc = Acc()
    polys_faces(acc, F['asphalt'], 0.0, lin(0xffffff), uv_scale=4.0)
    polys_faces(acc, F['rubber'], 0.0, lin(0xa8a8a8), uv_scale=4.0)  # goma en la trazada
    polys_faces(acc, F['pit'], 0.0, lin(0xe4e4e4), uv_scale=4.0)
    acc.build('nocast_floor_asphalt', M['asphalt'])

    acc = Acc()
    polys_faces(acc, F['white'], 0.0, lin(0xeeeeea))
    polys_faces(acc, F['pit_white'], 0.0, lin(0xf0f0ea))
    polys_faces(acc, F['black'], 0.0, lin(0x141414))
    polys_faces(acc, F['pads'], 0.0, lin(PAD_BLUE))
    acc.build('nocast_floor_paint', M['paint'])


def build_kerbs(L, M):
    """Pianos azul y blanco (siempre) en las curvas cerradas, sobre el borde interior de la pista."""
    acc = Acc()
    for ring in L.rings:
        pts, nrm, kerb = np.array(ring['pts']), np.array(ring['nrm']), ring['kerb']
        n = len(pts)
        for i in range(0, n - 1, 2):
            j = (i + 2) % n
            if not (kerb[i] and kerb[(i + 1) % n] and kerb[j]):
                continue
            colr = lin(KERB_WHITE if (i // 2) % 2 else KERB_BLUE)
            q = [B(pts[i] + nrm[i] * (BARRIER_HALF - 0.01), H_KERB), B(pts[i] + nrm[i] * (BARRIER_HALF + 0.34), H_KERB),
                 B(pts[j] + nrm[j] * (BARRIER_HALF + 0.34), H_KERB), B(pts[j] + nrm[j] * (BARRIER_HALF - 0.01), H_KERB)]
            oface(acc, q, colr, (0, 0, 1))
    acc.build('nocast_floor_kerbs', M['paint'])


def build_boosts(L, M):
    """Chevrones luminosos delante y detrás de cada placa de turbo (la placa del motor va en el centro)."""
    acc = Acc()
    for b in L.d['boosts']:
        t = np.array(b['dir'], float)
        nv = np.array([-t[1], t[0]])
        c = np.array([b['x'], b['z']])
        wv, th, hh = 1.05, 0.2, 0.42  # medio ancho, grosor y avance de la punta del chevrón
        for sgn in (1, -1):
            for k in range(2):
                u = sgn * (b['d'] / 2 + 0.12 + k * 0.5) if sgn > 0 else sgn * (b['d'] / 2 + 0.12 + hh + th + k * 0.5)
                P = lambda uu, vv: B(c + t * (u + uu) + nv * vv, H_CHEVRON)
                oface(acc, [P(0, -wv), P(th, -wv), P(th + hh, 0), P(hh, 0)], lin(0xe8f8ff), (0, 0, 1))
                oface(acc, [P(hh, 0), P(th + hh, 0), P(th, wv), P(0, wv)], lin(0xe8f8ff), (0, 0, 1))
    acc.build('nocast_boost_chevrons', M['boost'])


def build_gantry(L, M):
    """Pórtico de meta: postes fuera de las barreras y una viga en celosía con el cartel META y el semáforo, que mira a
    la parrilla (el sentido de carrera, +x local)."""
    st, pl, rl = Acc(), Acc(), Acc()
    c, nv, t = L.center[0], L.normal[0], L.tangent(0)
    half = L.width / 2
    ang = math.atan2(-t[1], t[0])  # dirección de carrera en Blender
    span = half + 0.6
    top = 3.4
    for sgn in (-1, 1):
        p = c + nv * span * sgn
        v, f = box(-0.1, 0.1, -0.1, 0.1, 0, top)
        st.mesh(v, f, lambda i, ctr, nrm, pts: lit(nrm, lin(STEEL)), TRS(B(p), ang))
        v, f = box(-0.3, 0.3, -0.3, 0.3, 0, 0.14)
        st.mesh(v, f, lambda i, ctr, nrm, pts: lit(nrm, lin(CONCRETE)), TRS(B(p), ang))
    rot = Matrix.Translation(B(c, 0)) @ Matrix.Rotation(ang, 4, 'Z')
    z_lo, z_hi = top - 0.4, top
    for zc in (z_lo, z_hi):
        v, f = box(-0.07, 0.07, -span - 0.1, span + 0.1, zc - 0.05, zc + 0.05)
        st.mesh(v, f, lambda i, ctr, nrm, pts: lit(nrm, lin(STEEL)), rot)
    k = 12
    for i in range(k):
        y0 = -span + 2 * span * i / k
        y1 = -span + 2 * span * (i + 1) / k
        a_, b_ = (Vector((0, y0, z_lo)), Vector((0, y1, z_hi))) if i % 2 == 0 else (Vector((0, y0, z_hi)), Vector((0, y1, z_lo)))
        beam(st, rot @ a_, rot @ b_, 0.03, lin(STEEL), 3)
    # cartel: banda azul con cuadros arriba y abajo y META en las dos caras
    bits = text_bits('META', 1)
    H, W = len(bits), len(bits[0])
    px = 0.085
    tw = W * px
    zb0, zb1 = 2.3, 3.0
    for face in (1, -1):
        x = 0.08 * face
        wantv = rot.to_3x3() @ Vector((face, 0, 0))
        oface(pl, [rot @ Vector((x, -span + 0.1, zb0)), rot @ Vector((x, span - 0.1, zb0)), rot @ Vector((x, span - 0.1, zb1)), rot @ Vector((x, -span + 0.1, zb1))], lin(0x0f1b4a), wantv)
        nq = 24
        for a in range(nq):
            for zc in (zb0, zb1 - 0.1):
                y0 = -span + 0.1 + (2 * span - 0.2) * a / nq
                y1 = -span + 0.1 + (2 * span - 0.2) * (a + 1) / nq
                for b in range(2):
                    z0, z1 = zc + 0.05 * b, zc + 0.05 * (b + 1)
                    oface(pl, [rot @ Vector((x * 1.04, y0, z0)), rot @ Vector((x * 1.04, y1, z0)), rot @ Vector((x * 1.04, y1, z1)), rot @ Vector((x * 1.04, y0, z1))],
                          lin(0x111111 if (a + b) % 2 else 0xffffff), wantv)
        for r in range(H):
            for cc in range(W):
                if not bits[r][cc]:
                    continue
                y0 = -tw / 2 + cc * px
                y1 = y0 + px
                z1 = zb0 + 0.12 + (H - r) * px * 0.9 + 0.02
                z0 = z1 - px * 0.9
                if face < 0:
                    y0, y1 = -y1, -y0
                oface(pl, [rot @ Vector((x * 1.08, y0, z0)), rot @ Vector((x * 1.08, y1, z0)), rot @ Vector((x * 1.08, y1, z1)), rot @ Vector((x * 1.08, y0, z1))], lin(0xffffff), wantv)
    # semáforo: caja negra con 5 luces rojas mirando a la parrilla
    v, f = box(0.08, 0.24, -0.6, 0.6, top + 0.02, top + 0.34)
    st.mesh(v, f, lambda i, ctr, nrm, pts: lit(nrm, lin(DARK)), rot)
    for k5 in range(5):
        y = -0.48 + k5 * 0.24
        v, f = prism(10, 0.08, 0.08, 0.03, 0, True)
        rl.mesh(v, f, lin(0xff3020), rot @ Matrix.Translation(Vector((0.24, y, top + 0.18))) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
    st.build('vis_gantry', M['steel'])
    pl.build('nocast_gantry_banner', M['paint'])
    rl.build('nocast_start_lights', M['red_lamp'])


def build_barriers(L, M):
    """Barreras de plástico rojas y blancas sobre cada muro de la física (anillos del borde), en tramos de 0,75 m."""
    acc = Acc()
    for ring in L.rings:
        pts = np.array(ring['pts'])
        nrm = np.array(ring['nrm'])
        n = len(pts)
        step = 3
        k = 0
        for i in range(0, n - n % step, step):
            j = (i + step) % n
            a, b = pts[i], pts[j]
            d = b - a
            if float(np.hypot(*d)) < 1e-3:
                continue
            side = (nrm[i] + nrm[j]) / 2
            side /= np.linalg.norm(side)
            colr = lin(BARRIER_RED if k % 2 == 0 else BARRIER_WHITE)
            k += 1
            # sección trapezoidal: abajo 0,3 de ancho, arriba 0,18; sin tapas (los tramos van seguidos)
            hb, ht = BARRIER_HALF, 0.09
            P = lambda base, o, h: B(base + side * o, h)
            inner = [P(a, hb, 0), P(b, hb, 0), P(b, ht, BARRIER_H), P(a, ht, BARRIER_H)]
            outer = [P(a, -hb, 0), P(b, -hb, 0), P(b, -ht, BARRIER_H), P(a, -ht, BARRIER_H)]
            top = [P(a, ht, BARRIER_H), P(b, ht, BARRIER_H), P(b, -ht, BARRIER_H), P(a, -ht, BARRIER_H)]
            sv = Vector((side[0], -side[1], 0))
            oface(acc, inner, lit(sv, colr), sv + Vector((0, 0, 0.3)))
            oface(acc, outer, lit(-sv, colr), -sv + Vector((0, 0, 0.3)))
            oface(acc, top, shade(colr, 1.05), (0, 0, 1))
    acc.build('vis_barriers', M['plastic'])


def build_tires(L, M):
    """Muros de neumáticos detrás de las barreras en las curvas cerradas (hacia fuera de la pista)."""
    acc = Acc()
    v, f = prism(6, 0.27, 0.27, 0.2, 0, True)
    f = f[:-1]  # sin la tapa de abajo (no se ve)
    rng = random.Random(9)
    for ring in L.rings:
        pts, nrm, kerb = np.array(ring['pts']), np.array(ring['nrm']), ring['kerb']
        n = len(pts)
        for i in range(0, n, 4):
            if not kerb[i]:
                continue
            p = pts[i] - nrm[i] * (BARRIER_HALF + 0.32)
            if not L.off_track(p[0], p[1], 0.4) or L.in_building(p[0], p[1], 1.0):
                continue
            stack = 2 + (i // 4) % 2
            for s_ in range(stack):
                band = (s_ == stack - 1) and ((i // 4) % 4 == 0)
                colr = lin(0xf4f4f0 if band else TIRE)
                tc = jit(rng, colr, 0.05)
                acc.shared(v, f, lambda lv, wv: shade(lit(Vector((lv.x, lv.y, 0.35 if lv.z > 0.1 else 0.0)).normalized(), tc), 1.0 if s_ else 0.7), TRS(B(p, s_ * 0.2), rng.random() * 3))
    acc.build('vis_tires', M['rubber'], smooth=True)


def build_pit(L, M):
    """Calle de boxes: muro del lado de la pista y los garajes del otro lado."""
    pit = L.pit
    t = np.roll(pit, -1, axis=0) - np.roll(pit, 1, axis=0)
    t[0], t[-1] = pit[1] - pit[0], pit[-1] - pit[-2]
    t /= np.linalg.norm(t, axis=1)[:, None]
    nrm = np.c_[-t[:, 1], t[:, 0]]
    mid = len(pit) // 2
    side = 1 if L.dist_to_center(*(pit[mid] + nrm[mid] * 1.5)) < L.dist_to_center(*(pit[mid] - nrm[mid] * 1.5)) else -1
    wall = Acc()
    for i in range(4, len(pit) - 8, 4):
        i1 = i + 4
        a = pit[i] + nrm[i] * side * 1.05
        b = pit[i1] + nrm[i1] * side * 1.05
        o = nrm[i] * side
        for (h0, h1, colr) in ((0, 0.62, CONCRETE), (0.62, 0.72, KERB_BLUE)):
            for sgn in (1, -1):
                off = 0.1 * sgn
                q = [B(a + o * off, h0), B(b + o * off, h0), B(b + o * off, h1), B(a + o * off, h1)]
                nv = Vector((o[0], -o[1], 0)) * sgn
                oface(wall, q, lit(nv, lin(colr)), nv)
        oface(wall, [B(a + o * 0.1, 0.72), B(b + o * 0.1, 0.72), B(b - o * 0.1, 0.72), B(a - o * 0.1, 0.72)], lin(0xdedad0), (0, 0, 1))
    wall.build('vis_pitwall', M['concrete'])
    gar = Acc()
    idx = list(range(12, len(pit) - 14, 9))
    for k, i in enumerate(idx):
        p = pit[i] - nrm[i] * side * (1.0 + 1.7)
        ang = math.atan2(-t[i][1], t[i][0])
        R = TRS(B(p), ang)
        v, f = box(-1.1, 1.1, -1.7, 1.7, 0, 2.4)
        gar.mesh(v, f, lambda j, ctr, nn, pp: shade(lit(nn, lin(0xf2f0ea)), ao(ctr.z)), R)
        face_y = 1.7 * side
        nv = R.to_3x3() @ Vector((0, side, 0))
        for sl in range(6):
            z0, z1 = 0.02 + sl * 0.32, 0.02 + (sl + 1) * 0.32
            q = [R @ Vector((-0.9, face_y * 1.01, z0)), R @ Vector((0.9, face_y * 1.01, z0)), R @ Vector((0.9, face_y * 1.01, z1)), R @ Vector((-0.9, face_y * 1.01, z1))]
            oface(gar, q, lin(0x9aa1a8 if sl % 2 else 0x8b9299), nv)
        sign = [R @ Vector((-0.5, face_y * 1.02, 2.0)), R @ Vector((0.5, face_y * 1.02, 2.0)), R @ Vector((0.5, face_y * 1.02, 2.3)), R @ Vector((-0.5, face_y * 1.02, 2.3))]
        oface(gar, sign, lin(KERB_BLUE if k % 2 else BARRIER_RED), nv)
        v, f = box(-1.15, 1.15, -1.75, 1.75 + 0.6 * side, 2.4, 2.5)
        gar.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0xffffff)), R if side > 0 else R @ Matrix.Diagonal((1, -1, 1, 1)))
    gar.build('vis_garages', M['concrete'])


def hip_roof(acc, R, w, d, h0, rise, over, colr):
    """Tejado a cuatro aguas sobre un rectángulo w x d (centrado), con alero."""
    W, D = w / 2 + over, d / 2 + over
    ridge = max(0.0, W - D)
    a, b, c, dd = Vector((-W, -D, h0)), Vector((W, -D, h0)), Vector((W, D, h0)), Vector((-W, D, h0))
    r0, r1 = Vector((-ridge, 0, h0 + rise)), Vector((ridge, 0, h0 + rise))
    faces = [([a, b, r1, r0], (0, -1, 1)), ([b, c, r1], (1, 0, 1)), ([c, dd, r0, r1], (0, 1, 1)), ([dd, a, r0], (-1, 0, 1))]
    for pts, want in faces:
        P = [R @ p for p in pts]
        nv = (R.to_3x3() @ Vector(want)).normalized()
        if abs(want[1]) > 0:
            uvs = [(p.x * 1.5, (abs(p.y)) * -2.2) for p in pts]
        else:
            uvs = [(p.y * 1.5, (abs(p.x)) * -2.2) for p in pts]
        oface(acc, P, lit(nv, colr), nv, uvs)
    oface(acc, [R @ a, R @ b, R @ c, R @ dd], shade(colr, 0.5), R.to_3x3() @ Vector((0, 0, -1)), [(0, 0)] * 4)


def windows(glass, M_, w, d, floors, skip=()):
    for axis, half, length in (('y', d / 2, w), ('x', w / 2, d)):
        nwin = max(1, int(length / 1.8))
        for sgn in (-1, 1):
            if (axis, sgn) in skip:
                continue
            for k in range(nwin):
                u = -length / 2 + (k + 0.5) * length / nwin
                for z0, z1 in floors:
                    if axis == 'y':
                        q = [Vector((u - 0.5, sgn * (half + 0.01), z0)), Vector((u + 0.5, sgn * (half + 0.01), z0)), Vector((u + 0.5, sgn * (half + 0.01), z1)), Vector((u - 0.5, sgn * (half + 0.01), z1))]
                        want = (0, sgn, 0)
                    else:
                        q = [Vector((sgn * (half + 0.01), u - 0.5, z0)), Vector((sgn * (half + 0.01), u + 0.5, z0)), Vector((sgn * (half + 0.01), u + 0.5, z1)), Vector((sgn * (half + 0.01), u - 0.5, z1))]
                        want = (sgn, 0, 0)
                    oface(glass, [M_ @ p for p in q], lin(GLASS), M_.to_3x3() @ Vector(want))


def wall_box(walls, M_, w, d, h, col):
    v, f = box(-w / 2, w / 2, -d / 2, d / 2, 0, h)
    walls.mesh(v, f, lambda j, ctr, nn, pp: shade(lit(nn, lin(col)), ao(ctr.z)), M_)


def build_buildings(L, M):
    walls, roofs, glass, steel, deco = Acc(), Acc(), Acc(), Acc(), Acc()
    bd = L.d['buildings']
    # casa del parque (en la isla): blanca, tejado rojo a cuatro aguas, puerta y ventanas
    hb = bd['house']
    R = TRS(B(hb['center']), -math.radians(hb['angle']))
    w, d, h = hb['size'][0], hb['size'][1], 2.8
    wall_box(walls, R, w, d, h, WALL_WHITE)
    hip_roof(roofs, R, w, d, h, 1.5, 0.35, lin(ROOF_RED[0]))
    windows(glass, R, w, d, ((0.9, 1.9),))
    # edificio principal: cuerpo crema de dos plantas, tejado rojo, porche y cartel KARTING
    mb = bd['main']
    R = TRS(B(mb['center']), 0)
    w, d, h = mb['size'][0], mb['size'][1], 5.6
    wall_box(walls, R, w, d, h, WALL_CREAM)
    hip_roof(roofs, R, w, d, h, 2.6, 0.5, lin(ROOF_RED[1]))
    windows(glass, R, w, d, ((0.9, 2.1), (3.2, 4.5)), skip=(('y', -1),))
    fy = -(d / 2)  # fachada de pista (+z del juego = -y de Blender)
    south = R.to_3x3() @ Vector((0, -1, 0))
    oface(glass, [R @ Vector((-1.0, fy - 0.02, 0.05)), R @ Vector((1.0, fy - 0.02, 0.05)), R @ Vector((1.0, fy - 0.02, 2.4)), R @ Vector((-1.0, fy - 0.02, 2.4))], lin(0x41596e), south)
    v, f = box(-3.2, 3.2, fy - 1.7, fy, 2.7, 2.85)
    steel.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0xf4f4f4)), R)
    for sx in (-3.0, 3.0):
        v, f = box(sx - 0.08, sx + 0.08, fy - 1.65, fy - 1.5, 0, 2.7)
        steel.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0xf4f4f4)), R)
    for wx0, wx1 in ((-8.2, -4.2), (4.2, 8.2)):
        for z0, z1 in ((0.9, 2.1), (3.2, 4.5)):
            oface(glass, [R @ Vector((wx0, fy - 0.02, z0)), R @ Vector((wx1, fy - 0.02, z0)), R @ Vector((wx1, fy - 0.02, z1)), R @ Vector((wx0, fy - 0.02, z1))], lin(GLASS), south)
    bits = text_bits('KARTING', 1)
    H, W = len(bits), len(bits[0])
    px = 0.14
    oface(deco, [R @ Vector((-W * px / 2 - 0.3, fy - 0.04, 5.0 - H * px - 0.3)), R @ Vector((W * px / 2 + 0.3, fy - 0.04, 5.0 - H * px - 0.3)), R @ Vector((W * px / 2 + 0.3, fy - 0.04, 5.2)), R @ Vector((-W * px / 2 - 0.3, fy - 0.04, 5.2))], lin(0xa8231a), south)
    for r in range(H):
        for cc in range(W):
            if bits[r][cc]:
                x0 = -W * px / 2 + cc * px
                z1 = 5.0 - r * px
                oface(deco, [R @ Vector((x0, fy - 0.06, z1 - px)), R @ Vector((x0 + px, fy - 0.06, z1 - px)), R @ Vector((x0 + px, fy - 0.06, z1)), R @ Vector((x0, fy - 0.06, z1))], lin(0xfff2c4), south)
    # nave gris con marquesina hacia el aparcamiento
    hl = bd['hall']
    R = TRS(B(hl['center']), 0)
    w, d, h = hl['size'][0], hl['size'][1], 5.0
    wall_box(walls, R, w, d, h, 0x9ea4aa)
    rz = 1.2  # cubierta a dos aguas de chapa (cumbrera a lo largo de x)
    gcol = lin(0x7e868e)
    for sy in (-1, 1):
        q = [R @ Vector((-w / 2 - 0.3, sy * (d / 2 + 0.3), h)), R @ Vector((w / 2 + 0.3, sy * (d / 2 + 0.3), h)), R @ Vector((w / 2 + 0.3, 0, h + rz)), R @ Vector((-w / 2 - 0.3, 0, h + rz))]
        nv = R.to_3x3() @ Vector((0, sy * 0.45, 1)).normalized()
        oface(deco, q, lit(nv, gcol), nv)
    for sx in (-1, 1):
        q = [R @ Vector((sx * (w / 2 + 0.3), -d / 2 - 0.3, h)), R @ Vector((sx * (w / 2 + 0.3), d / 2 + 0.3, h)), R @ Vector((sx * (w / 2 + 0.3), 0, h + rz))]
        nv = R.to_3x3() @ Vector((sx, 0, 0))
        oface(deco, q, lit(nv, gcol), nv)
    fy = -(d / 2)
    south = R.to_3x3() @ Vector((0, -1, 0))
    for k in range(3):  # portones
        x0 = -w / 2 + 2.5 + k * 6.5
        oface(glass, [R @ Vector((x0, fy - 0.03, 0.05)), R @ Vector((x0 + 4.0, fy - 0.03, 0.05)), R @ Vector((x0 + 4.0, fy - 0.03, 3.4)), R @ Vector((x0, fy - 0.03, 3.4))], lin(0x6c747c), south)
    # marquesina: losa plana sobre postes, con canto rojo
    v, f = box(-w / 2, w / 2, fy - 3.4, fy, 3.9, 4.05)
    steel.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0xd9dde0)) if abs(nn.z) > 0.5 else lit(nn, lin(BARRIER_RED)), R)
    for k in range(5):
        sx = -w / 2 + 0.5 + k * (w - 1.0) / 4
        v, f = box(sx - 0.07, sx + 0.07, fy - 3.3, fy - 3.15, 0, 3.9)
        steel.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(STEEL)), R)
    # terraza: mesas con sombrillas delante del edificio principal, a los lados del porche
    for k, off in enumerate((-7.8, -5.2, 5.2, 7.8)):
        tx, tz = mb['center'][0] + off, mb['center'][1] + mb['size'][1] / 2 + 2.0
        T_ = TRS(B((tx, tz)), 0)
        v, f = prism(8, 0.45, 0.45, 0.05, 0.74, True)
        deco.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0xe8e2d4)), T_)
        v, f = prism(4, 0.05, 0.05, 0.74, 0, False)
        steel.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(STEEL)), T_)
        v, f = prism(4, 0.03, 0.03, 2.1, 0, False)
        steel.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(STEEL)), T_)
        ucol = lin([0xd8261c, 0xf4f4f0, 0x1f6fd6, 0xf2c94c][k])
        v, f = prism(8, 1.25, 0.05, 0.45, 2.0, True)
        deco.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, ucol), T_)
        for s_ in range(4):
            a_ = s_ * math.pi / 2 + 0.4
            v, f = box(-0.17, 0.17, -0.17, 0.17, 0.0, 0.42)
            deco.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0x3a3f46)), TRS(B((tx + 0.95 * math.cos(a_), tz + 0.95 * math.sin(a_))), a_))
    walls.build('vis_buildings', M['concrete'])
    roofs.build('vis_roofs', M['roof'])
    glass.build('nocast_windows', M['glass'])
    steel.build('vis_building_steel', M['steel'])
    deco.build('vis_building_deco', M['paint'])


def build_lights(L, M):
    """Torres de focos de celosía de acero: tres patas con travesaños y diagonales, plataforma con barandilla y un
    banco de 6 proyectores con cristal emisivo, mirando a la pista."""
    poles, lamps = Acc(), Acc()
    H = 9.6
    steel_c, dark_c = lin(STEEL), lin(DARK)
    for lt in L.d['lights']:
        p = (lt['x'], lt['z'])
        aim = Vector((lt['aim'][0], -lt['aim'][1], 0))  # hacia la pista (Blender)
        ang = math.atan2(aim.y, aim.x)
        R = TRS(B(p), ang)
        r0, r1 = 0.7, 0.28
        levels = [0.0, 3.2, 6.4, H]
        rad = lambda z: r0 + (r1 - r0) * z / H
        corner = lambda k, z: Vector((rad(z) * math.cos(math.radians(90 + 120 * k)), rad(z) * math.sin(math.radians(90 + 120 * k)), z))
        for k in range(3):
            beam(poles, R @ corner(k, 0), R @ corner(k, H), 0.05, steel_c, 4)
        for z in levels:
            for k in range(3):
                beam(poles, R @ corner(k, z), R @ corner((k + 1) % 3, z), 0.03, steel_c, 3)
        for s_ in range(3):
            for k in range(3):
                if (s_ + k) % 2 == 0:
                    a_, b_ = corner(k, levels[s_]), corner((k + 1) % 3, levels[s_ + 1])
                else:
                    a_, b_ = corner((k + 1) % 3, levels[s_]), corner(k, levels[s_ + 1])
                beam(poles, R @ a_, R @ b_, 0.025, steel_c, 3)
        # plataforma y barandilla
        v, f = prism(6, 0.62, 0.62, 0.08, H, True)
        poles.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0x6d747c)), R)
        for k in range(3):
            a_ = Vector((0.62 * math.cos(math.radians(90 + 120 * k)), 0.62 * math.sin(math.radians(90 + 120 * k)), H + 0.08))
            b_ = Vector((0.62 * math.cos(math.radians(90 + 120 * (k + 1))), 0.62 * math.sin(math.radians(90 + 120 * (k + 1))), H + 0.08))
            up = Vector((0, 0, 0.9))
            beam(poles, R @ (a_ + up), R @ (b_ + up), 0.02, steel_c, 3)
            beam(poles, R @ a_, R @ (a_ + up), 0.02, steel_c, 3)
        v, f = box(-0.5, 0.5, -0.5, 0.5, 0, 0.15)
        poles.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(CONCRETE)), R @ Matrix.Rotation(math.radians(30), 4, 'Z'))
        # banco de proyectores: bastidor y 2 filas x 3, inclinados hacia abajo, delante de la plataforma (+x local)
        v, f = box(-0.06, 0.06, -0.85, 0.85, H + 0.2, H + 1.5)
        poles.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, steel_c), R @ Matrix.Translation(Vector((0.42, 0, 0))))
        for row in range(2):
            for col in range(3):
                y, z = -0.55 + col * 0.55, H + 0.45 + row * 0.55
                RP = R @ Matrix.Translation(Vector((0.55, y, z))) @ Matrix.Rotation(0.45, 4, 'Y')
                v, f = box(-0.1, 0.1, -0.22, 0.22, -0.2, 0.2)
                poles.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, dark_c), RP)
                q = [RP @ Vector((0.101, -0.19, -0.17)), RP @ Vector((0.101, 0.19, -0.17)), RP @ Vector((0.101, 0.19, 0.17)), RP @ Vector((0.101, -0.19, 0.17))]
                oface(lamps, q, lin(0xfff2cf), RP.to_3x3() @ Vector((1, 0, 0)))
    poles.build('vis_light_poles', M['steel'])
    lamps.build('nocast_lamps', M['lamp'])


# ---------- el entorno ----------
def build_environment(L, M):
    d = L.d
    rng = random.Random(17)
    road, paint, cars, guard = Acc(), Acc(), Acc(), Acc()
    RZ = d['road_z']
    RX = 110.0
    # carretera / autovía de arriba: dos carriles con raya central discontinua, líneas de borde y quitamiedos
    polys_faces(road, [rect_poly(-RX, RZ - 4.2, RX, RZ + 4.2)], H_ROAD, lin(0xcfcfcf), uv_scale=4.0)
    lot = d['lot']
    lx0, lx1 = lot['center'][0] - lot['size'][0] / 2, lot['center'][0] + lot['size'][0] / 2
    lz0, lz1 = lot['center'][1] - lot['size'][1] / 2, lot['center'][1] + lot['size'][1] / 2
    polys_faces(road, [rect_poly(lx0, lz0, lx1, lz1)], H_ROAD, lin(0xd8d8d8), uv_scale=4.0)
    cx0, cx1 = lx1, lx1 + 4.0  # acceso del aparcamiento a la carretera
    polys_faces(road, [rect_poly(cx0, RZ + 4.2, cx1, lz1)], H_ROAD, lin(0xcfcfcf), uv_scale=4.0)
    for k in range(int(2 * RX / 6)):
        x0 = -RX + k * 6.0
        polys_faces(paint, [rect_poly(x0, RZ - 0.07, x0 + 3.0, RZ + 0.07)], H_ROADPAINT, lin(0xf0f0ea))
    for zz in (RZ - 3.7, RZ + 3.7):
        polys_faces(paint, [rect_poly(-RX, zz - 0.07, RX, zz + 0.07)], H_ROADPAINT, lin(0xf0f0ea))
    # plazas del aparcamiento y coches
    for k in range(10):
        x = lx0 + 0.9 + k * 2.4
        for zz in (lz0 + 0.4, lz1 - 3.0):
            polys_faces(paint, [rect_poly(x - 0.05, zz, x + 0.05, zz + 2.6)], H_ROADPAINT, lin(0xf0f0ea))
            if k < 9 and rng.random() < 0.7:
                cx, cz = x + 1.2, zz + 1.3
                colr = lin(rng.choice(CAR))
                R = TRS(B((cx, cz)), math.pi / 2 + (rng.random() - 0.5) * 0.06)
                zb = H_ROAD
                v, f = box(-1.05, 1.05, -0.45, 0.45, zb + 0.12, zb + 0.62)
                cars.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, colr), R)
                v, f = box(-0.55, 0.45, -0.4, 0.4, zb + 0.62, zb + 0.98)
                cars.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0x2a3440)) if abs(nn.z) < 0.5 else lit(nn, colr), R)
                v, f = box(-0.85, 0.85, -0.5, 0.5, zb, zb + 0.14)
                cars.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0x16181b)), R)
    road.build('nocast_floor_road', M['asphalt'])
    paint.build('nocast_floor_roadpaint', M['paint'])
    cars.build('vis_cars', M['car'])
    # quitamiedos a los dos lados de la carretera: cinta de acero sobre postes cada 5 m
    for zz in (RZ - 4.9, RZ + 4.9):
        for k in range(int(2 * RX / 5)):
            x0 = -RX + k * 5.0
            if zz > RZ and cx0 - 0.5 < x0 + 2.5 < cx1 + 0.5:
                continue  # el acceso al aparcamiento
            v, f = box(-0.05, 0.05, -0.05, 0.05, 0, 0.7)
            guard.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(STEEL)), TRS(B((x0, zz))))
            for sg in (1, -1):
                zs = zz + 0.06 * sg
                oface(guard, [B((x0, zs), 0.45), B((x0 + 5.0, zs), 0.45), B((x0 + 5.0, zs), 0.75), B((x0, zs), 0.75)], lin(0xb8bec4), (0, -sg, 0))
    guard.build('vis_guardrail', M['steel'])

    # valla perimetral: postes cada ~4 m y cuerdas; vallas publicitarias hacia la pista
    fence = np.array(d['fence'], float)
    fpost, frail, ads = Acc(), Acc(), Acc()
    n = len(fence)
    ad_cols = [0xd8261c, 0x1f6fd6, 0xf2c94c, 0x2f8f4e, 0xf4f4f0, 0xe0702a]
    ad_k = 0
    walked = 0.0
    nxt = 0.0
    in_gate = lambda q: cx0 - 1.5 < q[0] < cx1 + 1.5 and q[1] < lz1 + 1
    for i in range(n):
        a, b = fence[i], fence[(i + 1) % n]
        seg = b - a
        ln = float(np.hypot(*seg))
        if ln < 1e-6:
            continue
        tdir = seg / ln
        pos = nxt
        while pos < ln:
            q = a + tdir * pos
            if not in_gate(q):
                v, f = prism(4, 0.04, 0.04, 1.7, 0, True)
                fpost.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0x6b7078)), TRS(B(q)))
            pos += 4.0
        nxt = pos - ln
        if not in_gate(a):
            for zc in (0.6, 1.5):
                for sgn in (1, -1):
                    nrm = np.array([-tdir[1], tdir[0]]) * sgn * 0.01
                    oface(frail, [B(a + nrm, zc), B(b + nrm, zc), B(b + nrm, zc + 0.04), B(a + nrm, zc + 0.04)], lin(0x8a9097), (nrm[0], -nrm[1], 0))
        walked += ln
        if walked > 26 and ln > 3.2 and not in_gate(a):
            walked = 0.0
            m = (a + b) / 2
            j = int(np.argmin(np.hypot(L.center[:, 0] - m[0], L.center[:, 1] - m[1])))
            nin = np.array([-tdir[1], tdir[0]])
            if np.dot(L.center[j] - m, nin) < 0:
                nin = -nin
            colr = lin(ad_cols[ad_k % len(ad_cols)])
            ad_k += 1
            w = 1.5
            for sgn, cc in ((1, colr), (-1, lin(0x3a3f46))):
                off = nin * 0.06 * sgn
                A_, B_ = m - tdir * w + off, m + tdir * w + off
                oface(ads, [B(A_, 0.5), B(B_, 0.5), B(B_, 1.45), B(A_, 1.45)], cc, (nin[0] * sgn, -nin[1] * sgn, 0))
            A_, B_ = m - tdir * w + nin * 0.07, m + tdir * w + nin * 0.07
            oface(ads, [B(A_, 0.95), B(B_, 0.95), B(B_, 1.05), B(A_, 1.05)], lin(0xffffff), (nin[0], -nin[1], 0))
    fpost.build('vis_fence_posts', M['steel'])
    frail.build('nocast_fence_rails', M['steel'])
    ads.build('vis_adboards', M['paint'])

    # árboles en rodales y sueltos: chopos, cipreses, pinos piñoneros, olivos y retamas, más densos hacia el borde
    cv, cf = ico(1)
    trees, trunks = Acc(), Acc()
    lights = [(q['x'], q['z']) for q in d['lights']]

    def ok(x, z, margin=0.0):
        if not L.off_track(x, z, 7.2 + margin):
            return False
        if abs(z - RZ) < 8.5 + margin or L.in_building(x, z, 3.5 + margin):
            return False
        if lx0 - 3 - margin < x < cx1 + 3 + margin and RZ < z < lz1 + 3:
            return False
        if any(math.hypot(x - q[0], z - q[1]) < 5.0 for q in lights):
            return False
        return abs(x) < 112 and abs(z) < 112

    def blob(center, sx, sy, sz, colr, base_z, height, amb=0.55):
        M_ = TRS(center, rng.random() * 6, (sx, sy, sz))
        tint = 1 + (rng.random() - 0.5) * 0.2
        trees.shared(cv, cf, lambda lv, wv: lit(lv.normalized(), shade(colr, tint * (0.62 + 0.5 * min(1.0, max(0.0, (wv.z - base_z) / height)))), amb=amb), M_)

    def trunk(x, z, h, r, colr=0x6b4f35):
        v, f = prism(6, r, r * 0.65, h, 0, False)
        trunks.shared(v, f, lambda lv, wv: shade(lit(Vector((lv.x, lv.y, 0.0)).normalized(), lin(colr)), 0.7 + 0.3 * min(1.0, wv.z / max(h, 0.1))), TRS(B((x, z))))

    def plant(x, z, kind):
        # paisaje de hora dorada (tema del modo carrera): chopos con hoja de otoño, cipreses oscuros y esbeltos, pinos
        # piñoneros de copa plana, olivos plateados y retamas secas. El sol bajo naranja los pinta más cálidos.
        if kind == 'chopo':
            h = rng.uniform(7.0, 10.0)
            trunk(x, z, h * 0.4, 0.13, 0x8a6a48)
            colr = lin(rng.choice([0xd9a93c, 0xc9a23a, 0xe0b44c, 0xb8982f]))
            blob(B((x, z), h * 0.6), 0.85, 0.85, h * 0.42, colr, h * 0.18, h * 0.8)
        elif kind == 'cipres':
            h = rng.uniform(6.0, 9.0)
            trunk(x, z, h * 0.2, 0.1, 0x5a4330)
            colr = lin(rng.choice([0x2c4a2e, 0x34523a, 0x27402a]))
            blob(B((x, z), h * 0.55), 0.62, 0.62, h * 0.48, colr, h * 0.08, h * 0.95, amb=0.6)
        elif kind == 'pino':
            h = rng.uniform(5.5, 8.0)
            trunk(x, z, h * 0.85, 0.17, 0x8a5a38)
            colr = lin(rng.choice([0x4f6a34, 0x5b7438, 0x46602f]))
            blob(B((x, z), h * 0.9), 3.1, 3.1, 0.85, colr, h * 0.78, 1.7)
            blob(B((x + rng.uniform(-1.0, 1.0), z + rng.uniform(-1.0, 1.0)), h * 0.98), 2.0, 2.0, 0.6, colr, h * 0.78, 1.7)
        elif kind == 'olivo':
            h = rng.uniform(2.8, 4.0)
            trunk(x, z, h * 0.5, 0.22, 0x7a6a58)
            colr = lin(rng.choice([0x8d9a64, 0x7f8f5c, 0x9aa46c]))
            for _ in range(4):
                blob(B((x + rng.uniform(-1.0, 1.0), z + rng.uniform(-1.0, 1.0)), h * rng.uniform(0.6, 0.85)), 1.3, 1.3, 0.7, colr, h * 0.35, h * 0.55)
        else:  # retama seca
            colr = lin(rng.choice([0xc9a24a, 0xb8923c, 0xa88a44, 0x8f8a3c]))
            blob(B((x, z), 0.4), rng.uniform(0.6, 1.0), rng.uniform(0.6, 1.0), rng.uniform(0.45, 0.7), colr, 0.0, 1.0)

    kinds = ['chopo'] * 3 + ['cipres'] * 3 + ['pino'] * 2 + ['olivo'] * 4 + ['arbusto'] * 4
    placed = 0
    clusters = 0
    tries = 0
    while clusters < (34 if BAKED_TREES else 0) and tries < 6000:  # rodales: más probables cuanto más lejos del recinto
        tries += 1
        x, z = rng.uniform(-105, 105), rng.uniform(-105, 105)
        dist = L.dist_to_center(x, z)
        if dist < 11 or dist > 85 or rng.random() > min(1.0, dist / 40):
            continue
        if not ok(x, z, 2.0):
            continue
        clusters += 1
        main_kind = rng.choice(['chopo', 'cipres', 'pino', 'olivo'])
        for _ in range(rng.randint(6, 11)):
            xx, zz = x + rng.gauss(0, 4.2), z + rng.gauss(0, 4.2)
            if ok(xx, zz):
                plant(xx, zz, main_kind if rng.random() < 0.65 else rng.choice(kinds))
                placed += 1
    tries = 0
    singles = 0
    while singles < (60 if BAKED_TREES else 0) and tries < 6000:  # sueltos y matas
        tries += 1
        x, z = rng.uniform(-100, 100), rng.uniform(-100, 100)
        if ok(x, z):
            plant(x, z, rng.choice(kinds))
            singles += 1
    print(f'  arboles: {placed} en rodales + {singles} sueltos')
    if len(trees):
        trees.build('vis_leaves_trees', M['leaves'], smooth=True)
        trunks.build('vis_trunks', M['concrete'], smooth=True)

    # banderas de colores junto a la meta, en el lado de la isla (lejos de los boxes)
    fl = Acc()
    c, nv = L.center[10], L.normal[10]
    dp = lambda q: float(np.min(np.hypot(L.pit[:, 0] - q[0], L.pit[:, 1] - q[1])))
    sgn = 1 if dp(c + nv * 3) > dp(c - nv * 3) else -1
    for k, colr in enumerate([0xd8261c, 0xf4f4f0, 0x1f6fd6, 0xf2c94c, 0xd8261c, 0xf4f4f0]):
        idx = (10 + k * 7) % L.n
        c, nv, t = L.center[idx], L.normal[idx], L.tangent(idx)
        p = c + nv * sgn * (L.width / 2 + 0.7)
        if not L.off_track(p[0], p[1], 0.4):
            continue
        v, f = prism(6, 0.03, 0.03, 3.2, 0, True)
        fl.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(STEEL)), TRS(B(p)))
        tb = Vector((t[0], -t[1], 0))
        q = [B(p, 2.4), B(p, 2.4) + tb * 0.95, B(p, 3.15) + tb * 0.95, B(p, 3.15)]
        nrmv = tb.cross(Vector((0, 0, 1)))
        oface(fl, q, lin(colr), nrmv)
        oface(fl, q, lin(colr), -nrmv)
    fl.build('vis_flags', M['paint'])


def build_racing_props(L, M):
    """Assets del tema carrera (hora dorada): conos naranjas y rótulo TURBO antes de cada placa de turbo, y una tribuna
    cubierta frente a la recta de meta, en el lado contrario a los boxes."""
    d = L.d
    cones, signs, stand, steps = Acc(), Acc(), Acc(), Acc()
    half = L.width / 2
    # --- conos y rótulos: en el lado exterior de la pista, 3,5 m y 6 m antes de la placa (en sentido de carrera) ---
    cv, cf = prism(10, 0.15, 0.025, 0.42, 0.04, False)
    bits = text_bits('TURBO', 1)
    H, W = len(bits), len(bits[0])
    px = 0.045
    for b in d['boosts']:
        i0 = b['i']
        for side in (1, -1):
            for back in (14, 22):  # muestras de 0,25 m antes de la placa
                i = (i0 - back) % L.n
                p = L.center[i] + L.normal[i] * side * (half + 0.55)
                if not L.off_track(p[0], p[1], 0.4) or L.in_building(p[0], p[1], 0.5):
                    continue
                cones.shared(cv, cf, lin(0xf26a1b), TRS(B(p)))
                v, f = box(-0.19, 0.19, -0.19, 0.19, 0.0, 0.04)
                cones.mesh(v, f, lambda k, ctr, nrm, pts: lit(nrm, lin(0x1a1a1a)), TRS(B(p)))
                # banda blanca
                bv, bf = prism(10, 0.105, 0.075, 0.07, 0.2, False)
                cones.shared(bv, bf, lin(0xf4f4f0), TRS(B(p)))
        # rótulo: poste con tablero azul y letras blancas, mirando a la pista, a 7 m de la placa
        i = (i0 - 28) % L.n
        t = L.tangent(i)
        side = 1 if L.off_track(*(L.center[i] + L.normal[i] * (half + 1.2)), 0.4) and not L.in_building(*(L.center[i] + L.normal[i] * (half + 1.2)), 1.0) else -1
        c = L.center[i] + L.normal[i] * side * (half + 1.2)
        if not L.off_track(c[0], c[1], 0.6) or L.in_building(c[0], c[1], 1.0):
            continue
        ang = math.atan2(-t[1], t[0])  # +x local = sentido de carrera: el rótulo mira hacia atrás (a los karts que llegan)
        rot = Matrix.Translation(B(c)) @ Matrix.Rotation(ang, 4, 'Z')
        v, f = box(-0.04, 0.04, -0.04, 0.04, 0, 1.1)
        signs.mesh(v, f, lambda k, ctr, nrm, pts: lit(nrm, lin(STEEL)), rot)
        tw, th = W * px, H * px
        zc = 1.1 + 0.12
        wantv = rot.to_3x3() @ Vector((-1, 0, 0))
        x = -0.06
        oface(signs, [rot @ Vector((x, -tw / 2 - 0.1, zc - 0.1)), rot @ Vector((x, tw / 2 + 0.1, zc - 0.1)), rot @ Vector((x, tw / 2 + 0.1, zc + th + 0.1)), rot @ Vector((x, -tw / 2 - 0.1, zc + th + 0.1))], lin(0x0f3a8a), wantv)
        for r in range(H):
            for cc in range(W):
                if not bits[r][cc]:
                    continue
                y1 = tw / 2 - cc * px
                y0 = y1 - px
                z1 = zc + th - r * px
                z0 = z1 - px
                oface(signs, [rot @ Vector((x * 1.2, y0, z0)), rot @ Vector((x * 1.2, y1, z0)), rot @ Vector((x * 1.2, y1, z1)), rot @ Vector((x * 1.2, y0, z1))], lin(0xffffff), wantv)
    # --- tribuna frente a la meta, en el lado de la isla contrario a los boxes ---
    dp = lambda q: float(np.min(np.hypot(L.pit[:, 0] - q[0], L.pit[:, 1] - q[1])))
    placed = False
    for idx in list(range(24, 160, 6)) + list(range(-24, -160, -6)):
        i = idx % L.n
        c, nv = L.center[i], L.normal[i]
        for sgn in ((1, -1) if dp(c + nv * 3) > dp(c - nv * 3) else (-1, 1)):
            away = nv * sgn
            base = c + away * (half + 3.2)
            corners = [base + L.tangent(i) * u + away * w for u in (-6.5, 6.5) for w in (0.0, 4.8)]
            if all(L.off_track(q[0], q[1], 2.0) and not L.in_building(q[0], q[1], 1.5) and dp(q) > 9.0 for q in corners):
                placed = True
                break
        if placed:
            break
    if placed:
        ey = Vector((away[0], -away[1], 0))
        ex = Vector((ey.y, -ey.x, 0))
        R = Matrix(((ex.x, ey.x, 0, 0), (ex.y, ey.y, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
        R.translation = B(base)
        n_t = 5
        cols = [0xd8261c, 0xf4f4f0, 0x1f6fd6]
        for k in range(n_t):
            y0, y1 = 0.95 * k, 0.95 * (k + 1)
            zt = 0.42 * (k + 1)
            v, f = box(-6.5, 6.5, y0, y1, 0.0, zt)
            steps.mesh(v, f, lambda q, ctr, nrm, pts: lit(nrm, lin(0xb9b4a8)), R)
            # asientos: bloques de 0,5 m en bandas de los colores de equipo
            for j in range(26):
                xs = -6.5 + 0.5 * j
                v, f = box(xs + 0.05, xs + 0.45, y0 + 0.5, y0 + 0.82, zt, zt + 0.22)
                stand.mesh(v, f, lambda q, ctr, nrm, pts, cc=cols[(j // 3 + k) % 3]: lit(nrm, lin(cc)), R)
        # cubierta: postes atrás y chapa inclinada con el canto blanco
        zr = 3.4
        for xs in (-6.3, -2.1, 2.1, 6.3):
            v, f = box(xs - 0.07, xs + 0.07, 4.55, 4.69, 0.0, zr + 0.4)
            stand.mesh(v, f, lambda q, ctr, nrm, pts: lit(nrm, lin(STEEL)), R)
        roof = [Vector((-6.8, 0.2, zr)), Vector((6.8, 0.2, zr)), Vector((6.8, 4.9, zr + 0.5)), Vector((-6.8, 4.9, zr + 0.5))]
        oface(stand, [R @ q for q in roof], lin(0x2a4a9a), Vector((0, 0, 1)))
        oface(stand, [R @ q for q in roof], lin(0x10204a), Vector((0, 0, -1)))
        v, f = box(-6.8, 6.8, 0.1, 0.22, zr - 0.16, zr + 0.04)
        stand.mesh(v, f, lambda q, ctr, nrm, pts: lit(nrm, lin(0xf4f4f0)), R)
        _c = [R @ Vector(q) for q in ((-6.8, 0.0, 0), (6.8, 0.0, 0), (6.8, 4.9, 0), (-6.8, 4.9, 0))]
        print('  tribuna en', [round(float(q), 1) for q in base], 'caja del juego x', round(min(c.x for c in _c), 1), round(max(c.x for c in _c), 1), 'z', round(min(-c.y for c in _c), 1), round(max(-c.y for c in _c), 1))
    else:
        print('  AVISO: sin sitio para la tribuna')
    cones.build('vis_cones', M['paint'], smooth=False)
    signs.build('vis_turbo_signs', M['paint'])
    stand.build('vis_grandstand', M['paint'])
    steps.build('vis_grandstand_steps', M['concrete'])


def build_all(L, M):
    build_floor(L, M)
    build_kerbs(L, M)
    build_boosts(L, M)
    build_gantry(L, M)
    build_barriers(L, M)
    build_tires(L, M)
    build_pit(L, M)
    build_buildings(L, M)
    build_lights(L, M)
    build_environment(L, M)
    build_racing_props(L, M)


# ---------- escena ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COLL, ROOT_OB
    COLL = bpy.data.collections.new('karting')
    bpy.context.scene.collection.children.link(COLL)
    ROOT_OB = bpy.data.objects.new('vis_karting_root', None)
    COLL.objects.link(ROOT_OB)


def render_views(outdir, L, size=(1400, 880), samples=24):
    """Imágenes de comprobación (Cycles, CPU) con sol bajo anaranjado: vista aérea, vista cenital y la salida."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = size
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.62, 0.74, 0.95, 1)
    bg.inputs['Strength'].default_value = 0.8
    sc.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4.5
    sun.data.color = (1.0, 0.78, 0.55)
    sun.rotation_euler = (math.radians(68), 0, math.radians(-40))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.clip_end = 1000
    sc.collection.objects.link(cam)
    sc.camera = cam
    c0, t0 = L.center[0], L.tangent(0)
    views = {
        'aerial': ((4, -58, 50), (math.radians(52), 0, math.radians(2)), 26),
        'top': ((0, -1, 95), (0, 0, 0), 28),
        'start': ((c0[0] - t0[0] * 7 + 2, -(c0[1] - t0[1] * 7) - 3, 3.2), None, 30),
    }
    for name, (loc, rot, lens) in views.items():
        cam.data.lens = lens
        cam.location = loc
        if rot is None:  # mira a la parrilla, en el sentido de carrera
            tgt = Vector((c0[0] + t0[0] * 8, -(c0[1] + t0[1] * 8), 0.5))
            cam.rotation_euler = (tgt - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        else:
            cam.rotation_euler = rot
        sc.render.filepath = os.path.join(outdir, f'karting_{name}.png')
        bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'karting-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'karting.blend'))
    ap.add_argument('--render', default='')
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))  # PNG intermedios de las texturas (en .gitignore)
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
    for ob in sorted(meshes, key=lambda o: -len(o.data.polygons))[:12]:
        print('  ', ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons))
    print(f'triangulos: {tris}  nodos: {len(meshes)}')
    os.makedirs(os.path.dirname(a.glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_lights=False, export_cameras=False,
        export_draco_mesh_compression_enable=False, export_extras=False, export_image_format='JPEG', export_tangents=False,
    )
    pack_glb(a.glb)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
    print('glb', a.glb, os.path.getsize(a.glb))
    if a.render:
        os.makedirs(a.render, exist_ok=True)
        render_views(a.render, L)


if __name__ == '__main__':
    main()
