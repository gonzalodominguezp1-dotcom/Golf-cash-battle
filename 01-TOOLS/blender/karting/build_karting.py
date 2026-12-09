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
        """Malla con vértices compartidos (para suavizar: árboles). col: un color para todos."""
        base = len(self.v)
        self.v.extend(M @ Vector(v) for v in verts)
        for f in faces:
            self.f.append(tuple(base + k for k in f))
            self.c.append([col] * len(f))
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
ASPHALT_TINT = 0xffffff
KERB_RED, KERB_WHITE, KERB_BLUE = 0xd8261c, 0xf4f4f0, 0x1f6fd6
BARRIER_RED, BARRIER_WHITE = 0xc8201a, 0xf0efe8
TIRE = 0x1b1c1f
CONCRETE = 0xc9c4b8
WALL_CREAM = 0xe9dcc0
ROOF_RED = [0xb5452c, 0xa63d27, 0xc04e33]
STEEL = 0x8e969f
DARK = 0x23262b
GLASS = 0x5d7f9a
LEAF = [0x3f6b2e, 0x4b7a34, 0x587f3a, 0x35602b]
CAR = [0xd8261c, 0x1f6fd6, 0xf4f4f0, 0x2b2f36, 0xf2c94c, 0x9aa3ae, 0x3ecf6e]

FINISH_W = 0.6  # ancho de la franja de meta a cuadros
BARRIER_HALF = 0.15  # = WALL_HALF de la física
BARRIER_H = 0.34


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

    def tangent(self, i):
        a, b = self.center[(i + 2) % self.n], self.center[(i - 2) % self.n]
        t = a - b
        return t / np.linalg.norm(t)

    def dist_to_center(self, x, z):
        return float(np.min(np.hypot(self.center[:, 0] - x, self.center[:, 1] - z)))

    def off_track(self, x, z, margin):
        return self.dist_to_center(x, z) > self.width / 2 + margin


def poly_faces(acc, rings, h, col, uv_scale=None):
    """Polígono (con agujeros) del juego, triangulado y mirando arriba."""
    vs = [[B(p, h) for p in r] for r in rings]
    flat = [v for r in vs for v in r]
    for tri in tessellate_polygon(vs):
        pts = [flat[k] for k in tri]
        uvs = [(q.x / uv_scale, q.y / uv_scale) for q in pts] if uv_scale else None
        oface(acc, pts, col, (0, 0, 1), uvs)


def strip(acc, pts, off0, off1, h, col_fn, normals=None, closed=False, uv_len=None):
    """Banda a lo largo de una polilínea del juego entre dos desplazamientos laterales (m)."""
    P = np.array(pts, float)
    n = len(P)
    if normals is None:
        t = np.roll(P, -1, axis=0) - np.roll(P, 1, axis=0)
        if not closed:
            t[0], t[-1] = P[1] - P[0], P[-1] - P[-2]
        t /= np.linalg.norm(t, axis=1)[:, None]
        normals = np.c_[-t[:, 1], t[:, 0]]
    N = np.array(normals, float)
    along = 0.0
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        a0, a1 = P[i] + N[i] * off0, P[i] + N[i] * off1
        b0, b1 = P[j] + N[j] * off0, P[j] + N[j] * off1
        seg = float(np.hypot(*(P[j] - P[i])))
        col = col_fn(i)
        if col is None:
            along += seg
            continue
        uvs = None
        if uv_len:
            u0, u1 = along / uv_len, (along + seg) / uv_len
            uvs = [(u0, 0), (u0, 1), (u1, 1), (u1, 0)]
        oface(acc, [B(a0, h), B(a1, h), B(b1, h), B(b0, h)], col, (0, 0, 1), uvs)
        along += seg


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
    """Campo seco de la meseta: hierba agostada ocre con calvas de tierra y matas algo más verdes."""
    big = noise2(n, n, 3, 21)
    mid = noise2(n, n, 10, 22)
    rng = np.random.default_rng(5)
    grain = rng.random((n, n)).astype(np.float32)
    straw = np.array(srgb_rgb(0xb79a5e), np.float32)
    dirt = np.array(srgb_rgb(0x9a7a52), np.float32)
    green = np.array(srgb_rgb(0x7f8545), np.float32)
    t_dirt = np.clip((mid - 0.55) * 4, 0, 1)[..., None]
    t_green = np.clip((0.42 - big) * 4, 0, 1)[..., None]
    c = straw * (1 - t_dirt) + dirt * t_dirt
    c = c * (1 - t_green * 0.6) + green * t_green * 0.6
    c = c * (0.86 + grain[..., None] * 0.22)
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
        'field': mat_tex('karting_field', field_tile(), 1.0),
        'paint': mat_vc('karting_paint', 0.6),
        'plastic': mat_vc('karting_plastic', 0.45),
        'rubber': mat_vc('karting_rubber', 0.9),
        'concrete': mat_vc('karting_concrete', 0.9),
        'roof': mat_tex('karting_roof', roof_tile(), 0.8),
        'steel': mat_vc('karting_steel', 0.45, metal=0.6),
        'glass': mat_vc('karting_glass', 0.12, metal=0.4),
        'lamp': mat_vc('karting_lamp', 0.3, emit=0xfff6dc, strength=1.4),
        'red_lamp': mat_vc('karting_redlamp', 0.3, emit=0xff2a14, strength=2.5),
        'leaves': mat_vc('karting_leaves', 0.9),
        'car': mat_vc('karting_car', 0.35, metal=0.3),
    }


# ---------- suelo, asfalto y pintura ----------
def build_ground(L, M):
    acc = Acc()
    R = 140.0
    n = 28
    rng = random.Random(4)
    for i in range(n):
        for j in range(n):
            x0, x1 = -R + 2 * R * i / n, -R + 2 * R * (i + 1) / n
            y0, y1 = -R + 2 * R * j / n, -R + 2 * R * (j + 1) / n
            pts = [Vector((x0, y0, -0.09)), Vector((x1, y0, -0.09)), Vector((x1, y1, -0.09)), Vector((x0, y1, -0.09))]
            col = jit(rng, lin(0xffffff), 0.05)
            oface(acc, pts, col, (0, 0, 1), [(p.x / 9, p.y / 9) for p in pts])
    acc.build('nocast_floor_field', M['field'])


def build_asphalt(L, M):
    acc = Acc()
    for poly in L.d['track_poly']:
        poly_faces(acc, poly, 0.0, lin(ASPHALT_TINT), uv_scale=4.0)
    # calle de boxes
    for poly in L.d['pit_poly']:
        poly_faces(acc, poly, 0.0, lin(0xe4e4e4), uv_scale=4.0)
    acc.build('nocast_floor_asphalt', M['asphalt'])

    # goma en la trazada: banda algo más oscura que se va hacia el vértice de cada curva
    acc = Acc()
    curv = L.curv
    shift = np.clip(curv * 2.2, -0.45, 0.45)
    pts = L.center + L.normal * shift[:, None]
    strip(acc, pts.tolist(), -0.32, 0.32, 0.002, lambda i: lin(0xb8b8b8), closed=True, uv_len=None)
    for f in range(len(acc.uv)):
        acc.uv[f] = [(p.x / 4.0, p.y / 4.0) for p in acc.v[acc.f[f][0]:acc.f[f][-1] + 1]]
    acc.build('nocast_floor_rubber', M['asphalt'])

    # líneas blancas de borde
    acc = Acc()
    for poly in L.d['edge_line']:
        poly_faces(acc, poly, 0.003, lin(0xeeeeea))
    acc.build('nocast_floor_lines', M['paint'])


def build_kerbs(L, M):
    acc = Acc()
    for ring in L.rings:
        pts, nrm, kerb, blue = ring['pts'], ring['nrm'], ring['kerb'], ring['blue']
        n = len(pts)

        def col(i):
            if not (kerb[i] and kerb[(i + 1) % n]):
                return None
            stripe = (i // 2) % 2
            return lin(KERB_WHITE if stripe else (KERB_BLUE if blue[i] else KERB_RED))
        strip(acc, pts, BARRIER_HALF - 0.01, BARRIER_HALF + 0.34, 0.006, col, normals=nrm, closed=True)
    acc.build('nocast_floor_kerbs', M['paint'])


def build_finish(L, M):
    """Meta a cuadros, parrilla y pórtico con el semáforo y el cartel."""
    acc = Acc()
    c, nv = L.center[0], L.normal[0]
    t = L.tangent(0)
    half = L.width / 2
    cols, rows = 12, 3
    for a in range(cols):
        for b in range(rows):
            o0 = -half + 2 * half * a / cols
            o1 = -half + 2 * half * (a + 1) / cols
            s0 = -FINISH_W / 2 + FINISH_W * b / rows
            s1 = -FINISH_W / 2 + FINISH_W * (b + 1) / rows
            p = lambda o, s_: c + nv * o + t * s_
            colr = lin(0x111111 if (a + b) % 2 else 0xf6f6f6)
            oface(acc, [B(p(o0, s0), 0.004), B(p(o1, s0), 0.004), B(p(o1, s1), 0.004), B(p(o0, s1), 0.004)], colr, (0, 0, 1))
    # casillas de la parrilla: corchete blanco detrás de cada bola
    for g in L.d['grid']:
        i = int(np.argmin(np.hypot(L.center[:, 0] - g[0], L.center[:, 1] - g[1])))
        t = L.tangent(i)
        nv = np.array([-t[1], t[0]])
        g = np.array(g)
        for (o0, o1, s0, s1) in [(-0.3, 0.3, -0.32, -0.27), (-0.3, -0.25, -0.32, 0.05), (0.25, 0.3, -0.32, 0.05)]:
            p = lambda o, s_: g + nv * o + t * s_
            oface(acc, [B(p(o0, s0), 0.004), B(p(o1, s0), 0.004), B(p(o1, s1), 0.004), B(p(o0, s1), 0.004)], lin(0xf2f2ee), (0, 0, 1))
    acc.build('nocast_floor_finish', M['paint'])

    # pórtico: dos postes fuera de las barreras y una viga en celosía con el cartel META y el semáforo
    st, pl, rl = Acc(), Acc(), Acc()
    c, nv, t = L.center[0], L.normal[0], L.tangent(0)
    ang = math.atan2(-t[1], t[0])  # dirección de carrera en Blender
    span = half + 0.55
    for sgn in (-1, 1):
        p = c + nv * span * sgn
        v, f = box(-0.09, 0.09, -0.09, 0.09, 0, 3.1)
        st.mesh(v, f, lambda i, ctr, nrm, pts: lit(nrm, lin(STEEL)), TRS(B(p), ang))
        v, f = box(-0.25, 0.25, -0.25, 0.25, 0, 0.12)
        st.mesh(v, f, lambda i, ctr, nrm, pts: lit(nrm, lin(CONCRETE)), TRS(B(p), ang))
    mid = B(c, 0)
    rot = Matrix.Translation(mid) @ Matrix.Rotation(ang, 4, 'Z')
    # viga: dos cordones y diagonales
    for zc in (2.75, 3.05):
        v, f = box(-0.06, 0.06, -span, span, zc - 0.05, zc + 0.05)
        st.mesh(v, f, lambda i, ctr, nrm, pts: lit(nrm, lin(STEEL)), rot)
    k = 10
    for i in range(k):
        y0 = -span + 2 * span * i / k
        y1 = -span + 2 * span * (i + 1) / k
        a, b = Vector((0, y0, 2.75)), Vector((0, y1, 3.05)) if i % 2 == 0 else Vector((0, y1, 2.75))
        if i % 2:
            a, b = Vector((0, y0, 3.05)), Vector((0, y1, 2.75))
        d = (b - a)
        L_ = d.length
        q = d.to_track_quat('Z', 'X').to_matrix().to_4x4()
        v, f = box(-0.025, 0.025, -0.025, 0.025, 0, L_)
        st.mesh(v, f, lambda i_, ctr, nrm, pts: lit(nrm, lin(STEEL)), rot @ Matrix.Translation(a) @ q)
    # cartel: banda a cuadros con META en las dos caras
    bits = text_bits('META', 1)
    H, W = len(bits), len(bits[0])
    px = 0.07
    tw = W * px
    for face in (1, -1):
        x = 0.07 * face
        # fondo
        oface(pl, [rot @ Vector((x, -span + 0.1, 2.1)), rot @ Vector((x, span - 0.1, 2.1)), rot @ Vector((x, span - 0.1, 2.7)), rot @ Vector((x, -span + 0.1, 2.7))],
              lin(0x0f1b4a), (rot.to_3x3() @ Vector((face, 0, 0))))
        # cuadros arriba y abajo
        nq = 22
        for a in range(nq):
            for zc in (2.1, 2.62):
                y0 = -span + 0.1 + (2 * span - 0.2) * a / nq
                y1 = -span + 0.1 + (2 * span - 0.2) * (a + 1) / nq
                for b in range(2):
                    z0, z1 = zc + 0.04 * b, zc + 0.04 * (b + 1)
                    colr = lin(0x111111 if (a + b) % 2 else 0xffffff)
                    oface(pl, [rot @ Vector((x * 1.05, y0, z0)), rot @ Vector((x * 1.05, y1, z0)), rot @ Vector((x * 1.05, y1, z1)), rot @ Vector((x * 1.05, y0, z1))], colr,
                          (rot.to_3x3() @ Vector((face, 0, 0))))
        for r in range(H):
            for cc in range(W):
                if not bits[r][cc]:
                    continue
                y0 = -tw / 2 + cc * px
                y1 = y0 + px
                z1 = 2.18 + (H - r) * px * 0.88 + 0.02
                z0 = z1 - px * 0.88
                if face < 0:
                    y0, y1 = -y1, -y0
                oface(pl, [rot @ Vector((x * 1.1, y0, z0)), rot @ Vector((x * 1.1, y1, z0)), rot @ Vector((x * 1.1, y1, z1)), rot @ Vector((x * 1.1, y0, z1))], lin(0xffffff),
                      (rot.to_3x3() @ Vector((face, 0, 0))))
    # semáforo: caja negra con 5 luces rojas mirando a la parrilla (en el sentido de carrera, +x local)
    v, f = box(0.08, 0.22, -0.55, 0.55, 3.12, 3.4)
    st.mesh(v, f, lambda i, ctr, nrm, pts: lit(nrm, lin(DARK)), rot)
    for k5 in range(5):
        y = -0.44 + k5 * 0.22
        v, f = prism(10, 0.07, 0.07, 0.03, 0, True)
        M_ = rot @ Matrix.Translation(Vector((0.22, y, 3.26))) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
        rl.mesh(v, f, lin(0xff3020), M_)
    st.build('vis_gantry', M['steel'])
    pl.build('nocast_gantry_banner', M['paint'])
    rl.build('nocast_start_lights', M['red_lamp'])


def build_barriers(L, M):
    """Barreras de plástico rojas y blancas sobre cada muro de la física (anillos del borde), en tramos de ~0,75 m."""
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
            ln = float(np.hypot(*d))
            if ln < 1e-3:
                continue
            tdir = d / ln
            side = (nrm[i] + nrm[j]) / 2
            side /= np.linalg.norm(side)
            gap = 0.025
            a2, b2 = a + tdir * gap, b - tdir * gap
            colr = lin(BARRIER_RED if k % 2 == 0 else BARRIER_WHITE)
            k += 1
            # sección trapezoidal: abajo 0,3 de ancho, arriba 0,18; mira hacia la pista y hacia fuera
            hb, ht = BARRIER_HALF, 0.09
            prof = [(-hb, 0.0), (hb, 0.0), (ht, BARRIER_H), (-ht, BARRIER_H)]
            P = lambda base, o, h: B(base + side * o, h)
            # caras: dentro (hacia la pista, +side), arriba, fuera
            inner = [P(a2, hb, 0), P(b2, hb, 0), P(b2, ht, BARRIER_H), P(a2, ht, BARRIER_H)]
            outer = [P(a2, -hb, 0), P(b2, -hb, 0), P(b2, -ht, BARRIER_H), P(a2, -ht, BARRIER_H)]
            top = [P(a2, ht, BARRIER_H), P(b2, ht, BARRIER_H), P(b2, -ht, BARRIER_H), P(a2, -ht, BARRIER_H)]
            sv = Vector((side[0], -side[1], 0))
            oface(acc, inner, lit(sv, colr), sv + Vector((0, 0, 0.3)))
            oface(acc, outer, lit(-sv, colr), -sv + Vector((0, 0, 0.3)))
            oface(acc, top, shade(colr, 1.05), (0, 0, 1))
            for base, w in ((a2, -1), (b2, 1)):
                cap = [P(base, -hb, 0), P(base, hb, 0), P(base, ht, BARRIER_H), P(base, -ht, BARRIER_H)]
                tv = Vector((tdir[0], -tdir[1], 0)) * w
                oface(acc, cap, shade(colr, 0.8), tv)
            # franja de la marca: banda oscura en la cara de la pista
    acc.build('vis_barriers', M['plastic'])


def build_tires(L, M):
    """Muros de neumáticos detrás de las barreras en las curvas cerradas (hacia fuera de la pista)."""
    acc = Acc()
    v, f = prism(8, 0.27, 0.27, 0.2, 0, True)
    f = f[:-1]  # sin la tapa de abajo (no se ve)
    rng = random.Random(9)
    for ring in L.rings:
        pts, nrm, kerb = np.array(ring['pts']), np.array(ring['nrm']), ring['kerb']
        n = len(pts)
        for i in range(0, n, 3):
            if not kerb[i]:
                continue
            p = pts[i] - nrm[i] * (BARRIER_HALF + 0.32)
            if not L.off_track(p[0], p[1], 0.4):
                continue
            stack = 2 + (i // 3) % 2
            for s_ in range(stack):
                band = (s_ == stack - 1) and ((i // 3) % 4 == 0)
                colr = lin(0xf4f4f0 if band else TIRE)
                acc.mesh(v, f, lambda k, ctr, nn, pp: lit(nn, jit(rng, colr, 0.05)), TRS(B(p, s_ * 0.2), 0.0))
    acc.build('vis_tires', M['rubber'])


def build_pit(L, M):
    """Calle de boxes: líneas, muro del lado de la pista y los garajes del otro lado."""
    pit = np.array(L.d['pit'])
    t = np.roll(pit, -1, axis=0) - np.roll(pit, 1, axis=0)
    t[0], t[-1] = pit[1] - pit[0], pit[-1] - pit[-2]
    t /= np.linalg.norm(t, axis=1)[:, None]
    nrm = np.c_[-t[:, 1], t[:, 0]]
    # qué lado mira a la pista
    mid = len(pit) // 2
    side = 1 if L.dist_to_center(*(pit[mid] + nrm[mid] * 1.5)) < L.dist_to_center(*(pit[mid] - nrm[mid] * 1.5)) else -1
    lines = Acc()
    strip(lines, pit.tolist(), -0.9, -0.84, 0.003, lambda i: lin(0xf0f0ea))
    strip(lines, pit.tolist(), 0.84, 0.9, 0.003, lambda i: lin(0xf0f0ea))
    # rayas de los boxes en el suelo
    lines.build('nocast_floor_pitlines', M['paint'])
    wall = Acc()
    for i in range(len(pit) - 1):
        a = pit[i] + nrm[i] * side * 1.05
        b = pit[i + 1] + nrm[i + 1] * side * 1.05
        o = nrm[i] * side
        for (h0, h1, colr) in ((0, 0.62, CONCRETE), (0.62, 0.72, KERB_BLUE)):
            for sgn in (1, -1):
                off = 0.1 * sgn
                q = [B(a + o * off, h0), B(b + o * off, h0), B(b + o * off, h1), B(a + o * off, h1)]
                nv = Vector((o[0], -o[1], 0)) * sgn
                oface(wall, q, lit(nv, lin(colr)), nv)
            oface(wall, [B(a + o * 0.1, 0.72), B(b + o * 0.1, 0.72), B(b - o * 0.1, 0.72), B(a - o * 0.1, 0.72)], lin(0xdedad0), (0, 0, 1))
    wall.build('vis_pitwall', M['concrete'])
    # garajes: un bloque de boxes con persianas, en el lado de fuera
    gar, glass = Acc(), Acc()
    idx = list(range(10, len(pit) - 12, 9))
    for k, i in enumerate(idx):
        p = pit[i] - nrm[i] * side * (1.0 + 1.7)
        ang = math.atan2(-t[i][1], t[i][0])
        R = TRS(B(p), ang)
        v, f = box(-1.1, 1.1, -1.7, 1.7, 0, 2.4)
        gar.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0xf2f0ea)), R)
        # persiana (hacia la calle de boxes)
        face_y = 1.7 * side
        door = [Vector((-0.9, face_y * 1.01, 0.02)), Vector((0.9, face_y * 1.01, 0.02)), Vector((0.9, face_y * 1.01, 1.95)), Vector((-0.9, face_y * 1.01, 1.95))]
        nv = R.to_3x3() @ Vector((0, side, 0))
        for sl in range(8):
            z0, z1 = 0.02 + sl * 0.24, 0.02 + (sl + 1) * 0.24
            q = [R @ Vector((-0.9, face_y * 1.01, z0)), R @ Vector((0.9, face_y * 1.01, z0)), R @ Vector((0.9, face_y * 1.01, z1)), R @ Vector((-0.9, face_y * 1.01, z1))]
            oface(gar, q, lin(0x9aa1a8 if sl % 2 else 0x8b9299), nv)
        # rótulo con el número del box encima de la puerta
        sign = [R @ Vector((-0.5, face_y * 1.02, 2.0)), R @ Vector((0.5, face_y * 1.02, 2.0)), R @ Vector((0.5, face_y * 1.02, 2.3)), R @ Vector((-0.5, face_y * 1.02, 2.3))]
        oface(gar, sign, lin(KERB_RED if k % 2 else KERB_BLUE), nv)
        # tejadillo blanco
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
        uvs = [(p.x * 1.2 + p.y * 0.0, p.z * 3.0 + (p.y if abs(want[1]) else p.x) * 0.0) for p in pts]
        # teja: u a lo largo del alero, v hacia la cumbrera
        if abs(want[1]) > 0:
            uvs = [(p.x * 1.5, (abs(p.y)) * -2.2) for p in pts]
        else:
            uvs = [(p.y * 1.5, (abs(p.x)) * -2.2) for p in pts]
        oface(acc, P, lit(nv, colr), nv, uvs)
    # bajo el alero
    oface(acc, [R @ a, R @ b, R @ c, R @ dd], shade(colr, 0.5), R.to_3x3() @ Vector((0, 0, -1)), [(0, 0)] * 4)


def house(walls, roofs, glass, M_, w, d, h, rise, wall_col, roof_col, windows=True, door_side=-1):
    v, f = box(-w / 2, w / 2, -d / 2, d / 2, 0, h)
    walls.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(wall_col)), M_)
    hip_roof(roofs, M_, w, d, h, rise, 0.35, lin(roof_col))
    if not windows:
        return
    # ventanas en las cuatro fachadas
    for axis, half, length in (('y', d / 2, w), ('x', w / 2, d)):
        nwin = max(1, int(length / 1.6))
        for sgn in (-1, 1):
            for k in range(nwin):
                u = -length / 2 + (k + 0.5) * length / nwin
                for z0, z1 in ((0.9, 1.9),) if h < 4 else ((0.9, 1.9), (3.3, 4.3)):
                    if axis == 'y':
                        q = [Vector((u - 0.4, sgn * (half + 0.01), z0)), Vector((u + 0.4, sgn * (half + 0.01), z0)), Vector((u + 0.4, sgn * (half + 0.01), z1)), Vector((u - 0.4, sgn * (half + 0.01), z1))]
                        want = (0, sgn, 0)
                    else:
                        q = [Vector((sgn * (half + 0.01), u - 0.4, z0)), Vector((sgn * (half + 0.01), u + 0.4, z0)), Vector((sgn * (half + 0.01), u + 0.4, z1)), Vector((sgn * (half + 0.01), u - 0.4, z1))]
                        want = (sgn, 0, 0)
                    nv = M_.to_3x3() @ Vector(want)
                    oface(glass, [M_ @ p for p in q], lin(GLASS), nv)


def build_buildings(L, M):
    walls, roofs, glass, steel = Acc(), Acc(), Acc(), Acc()
    bd = L.d['buildings']
    # casa del parque interior, de tejado rojo a cuatro aguas
    hb = bd['house']
    c = hb['center']
    house(walls, roofs, glass, TRS(B(c), math.radians(hb['angle'])), 6.2, 4.4, 3.0, 1.7, WALL_CREAM, ROOF_RED[0])
    # edificio de boxes / cronometraje (abajo) con torre de control acristalada
    pb = bd['pits']
    c = pb['center']
    R = TRS(B(c), math.radians(pb['angle']))
    house(walls, roofs, glass, R, 11.0, 5.4, 5.6, 2.2, 0xf1ece2, ROOF_RED[1])
    tw = R @ Matrix.Translation(Vector((-3.2, 0.6, 5.6)))
    v, f = box(-1.3, 1.3, -1.3, 1.3, 0, 2.2)
    glass.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0x7fa6c4)), tw)
    v, f = box(-1.5, 1.5, -1.5, 1.5, 2.2, 2.45)
    steel.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0xf4f4f4)), tw)
    walls.build('vis_buildings', M['concrete'])
    roofs.build('vis_roofs', M['roof'])
    glass.build('nocast_windows', M['glass'])
    steel.build('vis_tower_roof', M['steel'])


def build_lights(L, M):
    poles, lamps = Acc(), Acc()
    for p in L.d['lights']:
        if not L.off_track(p[0], p[1], 1.4):
            print('  foco fuera (pisa la pista):', p)
            continue
        v, f = prism(8, 0.13, 0.07, 8.5, 0, True)
        poles.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(STEEL)), TRS(B(p)))
        v, f = box(-0.06, 0.06, -0.9, 0.9, 8.3, 8.42)
        ang = math.atan2(-p[0], p[1]) if abs(p[0]) + abs(p[1]) > 1 else 0
        poles.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(STEEL)), TRS(B(p), ang))
        for k in range(4):
            y = -0.75 + k * 0.5
            R = TRS(B(p), ang) @ Matrix.Translation(Vector((0.12, y, 8.55))) @ Matrix.Rotation(-0.5, 4, 'Y')
            v, f = box(-0.05, 0.05, -0.2, 0.2, -0.14, 0.14)
            poles.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(DARK)), R)
            q = [R @ Vector((0.051, -0.17, -0.11)), R @ Vector((0.051, 0.17, -0.11)), R @ Vector((0.051, 0.17, 0.11)), R @ Vector((0.051, -0.17, 0.11))]
            oface(lamps, q, lin(0xfff6dc), R.to_3x3() @ Vector((1, 0, 0)))
    poles.build('vis_light_poles', M['steel'])
    lamps.build('nocast_lamps', M['lamp'])


def build_surroundings(L, M):
    rng = random.Random(17)
    # carretera de arriba a la izquierda (diagonal de la foto) con su raya discontinua
    road, paint, cars, trees, trunks = Acc(), Acc(), Acc(), Acc(), Acc()
    a = np.array([-40.0, -0.5])
    b = np.array([-6.0, -26.0])
    d = (b - a) / np.linalg.norm(b - a)
    a, b = a - d * 60, b + d * 60
    pts = [a + (b - a) * k / 40 for k in range(41)]
    strip(road, [p.tolist() for p in pts], -3.4, 3.4, -0.02, lambda i: lin(0xd0d0d0), uv_len=None)
    for f in range(len(road.uv)):
        road.uv[f] = [(p.x / 4.0, p.y / 4.0) for p in road.v[road.f[f][0]:road.f[f][-1] + 1]]
    strip(paint, [p.tolist() for p in pts], -0.06, 0.06, -0.012, lambda i: lin(0xf0f0ea) if i % 2 == 0 else None)
    strip(paint, [p.tolist() for p in pts], 3.0, 3.1, -0.012, lambda i: lin(0xf0f0ea))
    strip(paint, [p.tolist() for p in pts], -3.1, -3.0, -0.012, lambda i: lin(0xf0f0ea))
    # aparcamiento junto al edificio de boxes, con coches
    pb = L.d['buildings']['pits']['center']
    lot_c = np.array([pb[0] - 11.5, pb[1] + 1.5])
    lot = [[lot_c[0] - 6, lot_c[1] - 4], [lot_c[0] + 6, lot_c[1] - 4], [lot_c[0] + 6, lot_c[1] + 4], [lot_c[0] - 6, lot_c[1] + 4]]
    poly_faces(road, [lot], -0.02, lin(0xd8d8d8), uv_scale=4.0)
    for k in range(9):
        x = lot_c[0] - 5.4 + k * 1.35
        for zz in (lot_c[1] - 3.6, lot_c[1] + 1.0):
            strip(paint, [[x, zz], [x, zz + 2.6]], -0.04, 0.04, -0.012, lambda i: lin(0xf0f0ea))
            if k < 8 and rng.random() < 0.7:
                cx, cz = x + 0.67, zz + 1.3
                colr = lin(rng.choice(CAR))
                R = TRS(B((cx, cz)), math.pi / 2 + (rng.random() - 0.5) * 0.06)
                v, f = box(-1.05, 1.05, -0.45, 0.45, 0.12, 0.62)
                cars.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, colr), R)
                v, f = box(-0.55, 0.45, -0.4, 0.4, 0.62, 0.98)
                cars.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0x2a3440) if abs(nn.z) < 0.5 else colr), R)
    road.build('nocast_floor_road', M['asphalt'])
    paint.build('nocast_floor_roadpaint', M['paint'])
    cars.build('vis_cars', M['car'])
    # árboles: chopos y pinos alrededor del recinto, nunca cerca de la pista ni de la carretera
    cv, cf = ico(1)
    placed = 0
    tries = 0
    while placed < 70 and tries < 5000:
        tries += 1
        x, z = rng.uniform(-75, 75), rng.uniform(-55, 55)
        if abs(x) < 42 and abs(z) < 30 and rng.random() < 0.85:
            continue  # pocos dentro del recinto
        if not L.off_track(x, z, 5.0):
            continue
        dl = abs((np.array([x, z]) - a) @ np.array([-d[1], d[0]]))
        if dl < 6.5:
            continue
        if any(math.hypot(x - q[0], z - q[1]) < 9 for q in L.d['lights'] + [L.d['buildings'][k]['center'] for k in L.d['buildings']]):
            continue
        kind = rng.random()
        hgt = rng.uniform(4.5, 8.0)
        v, f = prism(6, 0.16, 0.1, hgt * 0.45, 0, False)
        trunks.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(0x6b4f35)), TRS(B((x, z))))
        leaf = lin(rng.choice(LEAF))
        if kind < 0.5:  # chopo: copa alta y estrecha
            S = (1.1, 1.1, hgt * 0.42)
            M_ = TRS(B((x, z), hgt * 0.55), rng.random() * 6, S)
        else:  # pino piñonero: copa ancha y plana
            S = (2.4, 2.4, 1.2)
            M_ = TRS(B((x, z), hgt * 0.62), rng.random() * 6, S)
        trees.mesh(cv, cf, lambda j, ctr, nn, pp: lit(nn, jit(rng, leaf, 0.12), amb=0.55), M_)
        placed += 1
    trees.build('vis_leaves_trees', M['leaves'])
    trunks.build('vis_trunks', M['concrete'])
    # banderas de colores junto a la meta
    fl = Acc()
    c, nv = L.center[6], L.normal[6]
    for k, colr in enumerate([0xd8261c, 0xf4f4f0, 0x1f6fd6, 0xf2c94c]):
        p = c - nv * (L.width / 2 + 0.6 + 0.0) + L.tangent(6) * (k * 1.4 + 1.0)
        if not L.off_track(p[0], p[1], 0.4):
            continue
        v, f = prism(6, 0.03, 0.03, 3.2, 0, True)
        fl.mesh(v, f, lambda j, ctr, nn, pp: lit(nn, lin(STEEL)), TRS(B(p)))
        q = [B(p, 2.4) + Vector((0.02, 0, 0)), B(p, 2.4) + Vector((0.02, 0.9, 0)), B(p, 3.15) + Vector((0.02, 0.9, 0)), B(p, 3.15) + Vector((0.02, 0, 0))]
        oface(fl, q, lin(colr), (1, 0, 0))
        oface(fl, [x + Vector((-0.04, 0, 0)) for x in q], lin(colr), (-1, 0, 0))
    fl.build('vis_flags', M['paint'])


def build_all(L, M):
    build_ground(L, M)
    build_asphalt(L, M)
    build_kerbs(L, M)
    build_finish(L, M)
    build_barriers(L, M)
    build_tires(L, M)
    build_pit(L, M)
    build_buildings(L, M)
    build_lights(L, M)
    build_surroundings(L, M)


# ---------- escena ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COLL, ROOT_OB
    COLL = bpy.data.collections.new('karting')
    bpy.context.scene.collection.children.link(COLL)
    ROOT_OB = bpy.data.objects.new('vis_karting_root', None)
    COLL.objects.link(ROOT_OB)


def render_aerial(path, size=(1600, 1000), samples=32):
    """Imagen de comprobación (Cycles, CPU): el circuito desde arriba en diagonal con sol de tarde."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = size
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.55, 0.72, 0.95, 1)
    bg.inputs['Strength'].default_value = 0.9
    sc.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4.0
    sun.rotation_euler = (math.radians(40), 0, math.radians(-35))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = 28
    cam.data.clip_end = 1000
    cam.location = (6, -50, 40)
    cam.rotation_euler = (math.radians(50), 0, math.radians(5))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'karting-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'karting.blend'))
    ap.add_argument('--render', default='')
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
        render_aerial(os.path.join(a.render, 'karting_aerial.png'))


if __name__ == '__main__':
    main()
