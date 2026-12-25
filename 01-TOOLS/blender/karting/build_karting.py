# Piezas comunes de los circuitos del modo carrera (módulo, no se ejecuta solo): acumulador de mallas, luz horneada, texturas,
# la pista de layout.json (asfalto con su goma, líneas, pianos, barreras sobre los muros de la física, pórtico de meta) y el
# aligerado del glb. Lo usan build_burgueno.py (circuito Ángel Burgueño) y ../nurburgring/build_nurburgring.py.
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender. El suelo del juego es 0.
# Física (solo para medir): barrera = segmento de la física ± 0,15 m, alto 0,36 (WALL_TOP). La bola mide 0,13 de radio.
import json
import math
import os

import bpy  # antes que bmesh/mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

TMP = '.'  # carpeta de los PNG intermedios (la pone quien importa)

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


def shade(c, k):
    return (c[0] * k, c[1] * k, c[2] * k, c[3])


def jit(rng, c, a=0.06):
    return shade(c, 1 + (rng.random() - 0.5) * 2 * a)


# ---------- geometría ----------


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


# ---------- texturas y materiales ----------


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
CONCRETE = 0xc9c4b8
STEEL = 0x8e969f
DARK = 0x23262b

BARRIER_HALF = 0.15  # = WALL_HALF de la física
BARRIER_H = 0.34

# alturas (m) de las capas planas: el suelo va todo a 0 sin solapes (trace.py lo parte con shapely); lo demás se
# separa por encima con holgura de sobra para el z-buffer del juego (near 0,05 / far 400)
H_KERB = 0.014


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
