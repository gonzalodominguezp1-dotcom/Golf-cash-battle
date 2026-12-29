# Herramientas de build_islas.py: acumulador de mallas, piezas básicas, texturas que se repiten, materiales y
# aligerado del glb. Coordenadas de Blender: x, y = -z del juego, z = altura.
import json
import math
import os
import random
import struct

import bpy  # antes que mathutils
import numpy as np
from mathutils import Matrix, Vector

TAU = math.pi * 2
TMP = '.tmp'
COLL = None
ROOT_OB = None


# ---------- color ----------
def lin(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch((c >> 16) & 255), ch((c >> 8) & 255), ch(c & 255), 1.0)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(4))


def shade(c, k):
    return (min(1, c[0] * k), min(1, c[1] * k), min(1, c[2] * k), c[3])


def jit(rng, c, a=0.06):
    return shade(c, 1 + (rng.random() - 0.5) * 2 * a)


def smooth(a, b, v):
    t = max(0.0, min(1.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------- acumulador ----------
class Acc:
    """Caras sueltas con color por esquina y UV. `rep`: metros por repetición de la textura (proyección en caja)."""

    def __init__(self, rep=1.0):
        self.v, self.f, self.c, self.uv, self.n = [], [], [], [], []
        self.rep = rep

    def face(self, pts, col, uvs=None, normals=None):
        base = len(self.v)
        pts = [Vector(p) for p in pts]
        if uvs is None:
            n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            a = (abs(n.x), abs(n.y), abs(n.z))
            k = self.rep
            if a[2] >= a[0] and a[2] >= a[1]:
                uvs = [(p.x / k, p.y / k) for p in pts]
            elif a[0] >= a[1]:
                uvs = [(p.y / k, p.z / k) for p in pts]
            else:
                uvs = [(p.x / k, p.z / k) for p in pts]
        # las UV de las caras planas, pegadas al origen (la textura se repite): así caben en 16 bits. En las suaves no:
        # dejarían de compartir vértices con sus vecinas
        if not normals:
            du, dv = math.floor(min(u for u, _ in uvs) + 1e-6), math.floor(min(v for _, v in uvs) + 1e-6)
            uvs = [(u - du, v - dv) for u, v in uvs]
        self.v.extend(pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.c.append(col if isinstance(col, list) else [col] * len(pts))
        self.uv.append(uvs)
        self.n.append(normals)

    def mesh(self, verts, faces, color, M=None):
        M = M or Matrix.Identity(4)
        V = [M @ Vector(v) for v in verts]
        for i, f in enumerate(faces):
            pts = [V[k] for k in f]
            nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            if nrm.length < 1e-9:
                continue
            col = color(i, sum(pts, Vector()) / len(pts), nrm.normalized(), pts) if callable(color) else color
            self.face(pts, col)

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def build(self, name, mat, origin=(0.0, 0.0, 0.0), extras=None):
        if not self.f:
            return None
        o = Vector(origin)
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v - o) for v in self.v], [], [list(f) for f in self.f])
        attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        attr.data.foreach_set('color', np.array([x for cs in self.c for c in cs for x in c], np.float32))
        uv = me.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', np.array([x for us in self.uv for u in us for x in u], np.float32))
        me.color_attributes.active_color = attr
        me.materials.append(mat)
        # normales propias (suelo y hojas) o cara plana
        if any(n for n in self.n):
            loops = []
            for poly, n in zip(me.polygons, self.n):
                loops.extend([tuple(x) for x in n] if n else [tuple(poly.normal)] * len(poly.vertices))
            for p in me.polygons:
                p.use_smooth = True
            me.normals_split_custom_set(loops)
        ob = bpy.data.objects.new(name, me)
        for k, val in (extras or {}).items():
            ob[k] = val
        COLL.objects.link(ob)
        ob.parent = ROOT_OB
        ob.location = o
        return ob


def TRS(loc, rot_z=0.0, scale=1.0, tilt=(0.0, 0.0)):
    s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    return (Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Rotation(tilt[0], 4, 'X')
            @ Matrix.Rotation(tilt[1], 4, 'Y') @ Matrix.Diagonal((*s, 1)))


# ---------- piezas ----------
def prism(n, r0, r1, h, z0=0.0, cap=True, rot=0.0):
    v = [(r * math.cos(rot + TAU * k / n), r * math.sin(rot + TAU * k / n), z) for r, z in ((r0, z0), (r1, z0 + h)) for k in range(n)]
    f = [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    if cap:
        f += [tuple(range(n, 2 * n)), tuple(range(n - 1, -1, -1))]
    return v, f


def lathe(n, prof, rot=0.0):
    """Perfil [(r, z)...] de abajo arriba girado n lados (r = 0 cierra en punta)."""
    v, f, rows = [], [], []
    for r, z in prof:
        if r < 1e-6:
            rows.append([len(v)] * n)
            v.append((0, 0, z))
        else:
            rows.append(list(range(len(v), len(v) + n)))
            v += [(r * math.cos(rot + TAU * k / n), r * math.sin(rot + TAU * k / n), z) for k in range(n)]
    for a, b in zip(rows, rows[1:]):
        for k in range(n):
            j = (k + 1) % n
            q = [a[k], a[j], b[j], b[k]]
            q = [x for i, x in enumerate(q) if x not in q[:i]]
            if len(q) > 2:
                f.append(tuple(q))
    return v, f


def stone(rng, sx, sy, sz, bevel=0.05, wear=0.02):
    """Sillar de sx × sy × sz (base en z = 0, centrado) con las aristas gastadas: caras metidas y esquinas en chaflán."""
    hx, hy = sx / 2, sy / 2
    b = min(bevel, sx * 0.3, sy * 0.3, sz * 0.3)
    j = lambda: (rng.random() - 0.5) * 2 * wear
    v, f = [], []
    # tres aros de 8 vértices: abajo, arriba y tapa metida
    def ring(ix, z):
        for cx, cy, first in ((1, -1, 0), (1, 1, 1), (-1, 1, 0), (-1, -1, 1)):
            ex, ey = cx * (hx - ix), cy * (hy - ix)
            a, c = (ex - cx * b, ey), (ex, ey - cy * b)
            for p in ((a, c) if first == 0 else (c, a)):
                v.append((p[0] + j(), p[1] + j(), z + j() * 0.6))
    ring(0, 0)
    ring(0, sz - b)
    ring(b, sz)
    for r in range(2):
        for k in range(8):
            f.append((r * 8 + k, r * 8 + (k + 1) % 8, r * 8 + 8 + (k + 1) % 8, r * 8 + 8 + k))
    f.append(tuple(range(16, 24)))  # sin tapa de abajo: siempre apoya en algo
    return v, f


def box8(p):
    """Caja de 8 puntos: abajo 0..3 (antihorario visto desde arriba) y arriba 4..7."""
    return p, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def beam(a, b, w, h, up=Vector((0, 0, 1))):
    """Viga recta de a a b, de sección w × h."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    s = d.cross(up)
    s = s.normalized() if s.length > 1e-6 else Vector((1, 0, 0))
    u = s.cross(d)
    pts = []
    for q in (-1, 1):
        for p in (a, b):
            pass
    lo, hi = -u * h / 2, u * h / 2
    l, r = -s * w / 2, s * w / 2
    return box8([a + l + lo, a + r + lo, b + r + lo, b + l + lo, a + l + hi, a + r + hi, b + r + hi, b + l + hi])


def tube(path, r, n=5, r1=None):
    """Tubo por una lista de puntos (cuerdas, ramas)."""
    P = [Vector(p) for p in path]
    v, f = [], []
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        s = d.cross(Vector((0, 0, 1)))
        s = s.normalized() if s.length > 1e-4 else Vector((1, 0, 0))
        u = s.cross(d)
        rr = r if r1 is None else r + (r1 - r) * i / (len(P) - 1)
        for k in range(n):
            a = TAU * k / n
            v.append(tuple(p + s * math.cos(a) * rr + u * math.sin(a) * rr))
    for i in range(len(P) - 1):
        for k in range(n):
            j = (k + 1) % n
            f.append((i * n + k, (i + 1) * n + k, (i + 1) * n + j, i * n + j))
    return v, f


def gem(r, lo, hi, n=6, waist=0.0, mid=None):
    """Cristal: doble punta de n caras con cintura de alto `waist`."""
    prof = [(0, -lo), (r, -waist / 2), (r if mid is None else mid, waist / 2), (0, hi)]
    return lathe(n, prof)


# ---------- texturas que se repiten ----------
def _wrap_noise(n, freq, seed):
    """Ruido suave que se repite, 0..1."""
    r = np.random.default_rng(seed).random((freq, freq))
    t = np.arange(n) * freq / n
    i = t.astype(int)
    u = t - i
    u = u * u * (3 - 2 * u)
    i1 = (i + 1) % freq
    a = r[np.ix_(i, i)] * (1 - u)[None, :] + r[np.ix_(i, i1)] * u[None, :]
    b = r[np.ix_(i1, i)] * (1 - u)[None, :] + r[np.ix_(i1, i1)] * u[None, :]
    return a * (1 - u)[:, None] + b * u[:, None]


def fbm(n, freq, octaves, seed, gain=0.5):
    out, amp, tot = np.zeros((n, n)), 1.0, 0.0
    for o in range(octaves):
        if freq > n // 2:
            break
        out += amp * _wrap_noise(n, freq, seed + o)
        tot += amp
        amp *= gain
        freq *= 2
    return out / tot


def cells(n, count, seed, sx=1.0, sy=1.0):
    """Celdas de Voronoi que se repiten: (distancia al borde entre celdas, valor al azar de la celda)."""
    rng = np.random.default_rng(seed)
    p = rng.random((count, 2))
    val = rng.random(count)
    y, x = np.mgrid[0:n, 0:n] / n
    d1, d2, who = np.full((n, n), 9.0), np.full((n, n), 9.0), np.zeros((n, n), int)
    for k in range(count):
        dx = np.abs(x - p[k, 0])
        dy = np.abs(y - p[k, 1])
        d = np.hypot(np.minimum(dx, 1 - dx) * sx, np.minimum(dy, 1 - dy) * sy)
        near = d < d1
        d2 = np.where(near, d1, np.minimum(d2, d))
        who = np.where(near, k, who)
        d1 = np.minimum(d1, d)
    return d2 - d1, val[who]


def normal_from(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.dstack([-gx, -gy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


def image(name, rgb, alpha=None):
    """Matriz alto × ancho × 3 en 0..1 (sRGB, fila 0 abajo) → imagen de Blender guardada en .tmp y empaquetada."""
    h, w = rgb.shape[:2]
    buf = np.ones((h, w, 4), np.float32)
    buf[:, :, :3] = np.clip(rgb, 0, 1)
    if alpha is not None:
        buf[:, :, 3] = np.clip(alpha, 0, 1)
    img = bpy.data.images.new(name, w, h, alpha=alpha is not None)
    img.pixels.foreach_set(buf.ravel())
    img.filepath_raw = os.path.join(TMP, name + '.png')
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def tint(gray, lo, hi):
    """Gris 0..1 → degradado entre dos colores sRGB (hex)."""
    c = lambda x: np.array([(x >> 16) & 255, (x >> 8) & 255, x & 255]) / 255
    return c(lo) * (1 - gray[..., None]) + c(hi) * gray[..., None]


# ---------- materiales ----------
def _bsdf(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes.get('Principled BSDF')


def mat_pbr(name, rough=0.9, img=None, nrm=None, nrm_k=1.0, double=False, emit=0.0, emit_color=None, metal=0.0, alpha=None):
    """Color de vértice × textura, con mapa de normales; `emit`: brillo propio con el color de vértice o emit_color."""
    m, nt, b = _bsdf(name)
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    out = vc.outputs['Color']
    if img:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        mx = nt.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        mx.blend_type = 'MULTIPLY'
        mx.inputs['Factor'].default_value = 1.0
        nt.links.new(t.outputs['Color'], mx.inputs['A'])
        nt.links.new(vc.outputs['Color'], mx.inputs['B'])
        out = mx.outputs['Result']
    nt.links.new(out, b.inputs['Base Color'])
    if nrm:
        nrm.colorspace_settings.name = 'Non-Color'
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = nrm
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = nrm_k
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = lin(emit_color if emit_color is not None else 0xffffff)
        b.inputs['Emission Strength'].default_value = emit
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        _blend(m)
    m.use_backface_culling = not double
    return m


def _blend(m):
    if hasattr(m, 'surface_render_method'):
        m.surface_render_method = 'BLENDED'


def mat_glow(name, img, strength=1.0, double=True, base=0.0):
    """Material translúcido que brilla con su textura (agua que cae, remolino, runas). Alfa de la textura."""
    m, nt, b = _bsdf(name)
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = strength
    b.inputs['Roughness'].default_value = 0.6
    _blend(m)
    m.use_backface_culling = not double
    return m


# ---------- escena ----------
def reset(name, tmp):
    global COLL, ROOT_OB, TMP
    TMP = tmp
    os.makedirs(tmp, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    COLL = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(COLL)
    ROOT_OB = bpy.data.objects.new(f'vis_{name}_root', None)
    COLL.objects.link(ROOT_OB)
    return ROOT_OB


def pivot(name, loc, extras=None, parent=None):
    ob = bpy.data.objects.new(name, None)
    COLL.objects.link(ob)
    ob.parent = parent or ROOT_OB
    ob.location = loc
    for k, v in (extras or {}).items():
        ob[k] = v
    return ob


# ---------- glb ----------
def pack_glb(path):
    """Aligera el glb sin WebAssembly (KHR_mesh_quantization): normales a BYTE, colores a UNSIGNED_BYTE."""
    raw = open(path, 'rb').read()
    jlen = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + jlen])
    b0 = 20 + jlen + 8
    data = raw[b0:b0 + struct.unpack('<I', raw[20 + jlen:24 + jlen])[0]]
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    role = {}
    for m in j['meshes']:
        for p in m['primitives']:
            for k, a in p['attributes'].items():
                role[a] = k
    # sin textura no hacen falta UV
    for m in j['meshes']:
        for p in m['primitives']:
            if 'Texture"' not in json.dumps(j['materials'][p['material']]) and p['attributes'].pop('TEXCOORD_0', None) is not None:
                pass
    used = sorted({a for m in j['meshes'] for p in m['primitives'] for a in [*p['attributes'].values(), p['indices']]})
    j['accessors'] = [j['accessors'][a] for a in used]
    at = {a: i for i, a in enumerate(used)}
    for m in j['meshes']:
        for p in m['primitives']:
            p['indices'] = at[p['indices']]
            p['attributes'] = {k: at[a] for k, a in p['attributes'].items()}
    role = {a: k for m in j['meshes'] for p in m['primitives'] for k, a in p['attributes'].items()}
    # posiciones a SHORT: el nodo de la malla lleva la escala (uniforme) y el centro. Los tipos (`proto`) y los nodos que
    # se mueven se quedan como están
    big = {}
    for nd in j['nodes']:
        if 'mesh' not in nd or 'proto' in nd['name'] or any(k in nd for k in ('rotation', 'scale', 'translation', 'children')) or 'crystal' in nd['name'] or 'shards' in nd['name']:
            continue
        prims = [p['attributes']['POSITION'] for p in j['meshes'][nd['mesh']]['primitives']]
        lo = np.min([j['accessors'][a]['min'] for a in prims], 0)
        hi = np.max([j['accessors'][a]['max'] for a in prims], 0)
        mid, k = (lo + hi) / 2, float(max(hi - lo)) / 2 / 32767
        nd['translation'], nd['scale'] = [float(v) for v in mid], [k] * 3
        big.update({a: (mid, k) for a in prims})
    # UV a USHORT normalizado, con la escala en la textura (KHR_texture_transform). El agua no: el motor mueve su textura
    uv = {}
    for mi, mat in enumerate(j['materials']):
        accs = {p['attributes']['TEXCOORD_0'] for m in j['meshes'] for p in m['primitives'] if p['material'] == mi and 'TEXCOORD_0' in p['attributes']}
        if not accs or mat.get('alphaMode') == 'BLEND':
            continue
        # el exportador da la vuelta a V (1 - v): también hay valores negativos, por eso escala y desplazamiento
        lo, hi = np.full(2, np.inf), np.full(2, -np.inf)
        for a in accs:
            acc = j['accessors'][a]
            bv = j['bufferViews'][acc['bufferView']]
            q = np.frombuffer(data, np.float32, acc['count'] * 2, bv.get('byteOffset', 0) + acc.get('byteOffset', 0)).reshape(-1, 2)
            lo, hi = np.minimum(lo, q.min(0)), np.maximum(hi, q.max(0))
        size = np.maximum(hi - lo, 1e-6)
        uv.update({a: (lo, size) for a in accs})
        for t in (mat['pbrMetallicRoughness'].get('baseColorTexture'), mat.get('normalTexture')):
            if t:
                t['extensions'] = {'KHR_texture_transform': {'offset': [float(x) for x in lo], 'scale': [float(x) for x in size]}}
    out, views = bytearray(), []

    def add(blob, stride=None, target=None):
        while len(out) % 4:
            out.append(0)
        v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(blob)}
        if stride:
            v['byteStride'] = stride
        if target:
            v['target'] = target
        out.extend(blob)
        views.append(v)
        return len(views) - 1

    blobs = {}
    for ai, acc in enumerate(j['accessors']):
        bv = j['bufferViews'][acc['bufferView']]
        n, nc = acc['count'], NC[acc['type']]
        off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        arr = np.frombuffer(data, DT[acc['componentType']], n * nc, off).reshape(n, nc)
        r = role.get(ai, '')
        if r == 'NORMAL' and acc['componentType'] == 5126:
            q = np.zeros((n, 4), np.int8)
            q[:, :3] = np.clip(np.round(arr * 127), -127, 127)
            acc.update(componentType=5120, normalized=True)
        elif ai in uv:
            q = np.clip(np.round((arr - uv[ai][0]) / uv[ai][1] * 65535), 0, 65535).astype(np.uint16)
            acc.update(componentType=5123, normalized=True)
            acc.pop('min', None)
            acc.pop('max', None)
        elif ai in big:
            q = np.zeros((n, 4), np.int16)
            q[:, :3] = np.round((arr - big[ai][0]) / big[ai][1])
            acc.update(componentType=5122, min=q[:, :3].min(0).tolist(), max=q[:, :3].max(0).tolist())
        elif r.startswith('COLOR_'):
            k = arr if acc['componentType'] == 5126 else arr / np.iinfo(arr.dtype).max
            q = np.full((n, 4), 255, np.uint8)
            q[:, :nc] = np.clip(np.round(k * 255), 0, 255)
            acc.update(componentType=5121, normalized=True, type='VEC4')
            acc.pop('min', None)
            acc.pop('max', None)
        else:
            q = arr
        blobs[ai] = q
        acc.pop('byteOffset', None)
    # soldar: el exportador separa vértices por diferencias de normal o color que ya no se distinguen
    prims = [p for m in j['meshes'] for p in m['primitives']]
    shared = [a for p in prims for a in p['attributes'].values()]
    # el exportador comparte los índices entre mallas de igual topología: aquí cada una suelda los suyos, así que se separan
    seen = set()
    for p in prims:
        a = p['indices']
        if a in seen:
            j['accessors'].append(dict(j['accessors'][a]))
            p['indices'] = len(j['accessors']) - 1
            blobs[p['indices']] = blobs[a]
        seen.add(p['indices'])
    for p in prims:
        attrs = p['attributes']
        if any(shared.count(a) > 1 for a in attrs.values()):
            continue
        step = lambda k, q: np.round(q.astype(np.float64) / (5 if k == 'NORMAL' or k.startswith('COLOR_') else 2 if k == 'TEXCOORD_0' and q.dtype == np.uint16 else 1), 5)
        key = np.concatenate([step(k, blobs[a]) for k, a in attrs.items()], 1)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        # se conserva el orden de aparición (caché de vértices)
        order = np.argsort(first)
        rank = np.empty_like(order)
        rank[order] = np.arange(len(order))
        for a in attrs.values():
            blobs[a] = blobs[a][first[order]]
            j['accessors'][a]['count'] = len(order)
        ix = rank[inv.reshape(-1)][blobs[p['indices']].reshape(-1)]
        small = len(order) < 65535
        blobs[p['indices']] = ix.astype(np.uint16 if small else np.uint32)
        j['accessors'][p['indices']]['componentType'] = 5123 if small else 5125
    for ai, acc in enumerate(j['accessors']):
        q = blobs[ai]
        vertex = ai in role
        acc['bufferView'] = add(q.tobytes(), q.shape[1] * q.itemsize if vertex else None, 34962 if vertex else 34963)
    for img in j.get('images', []):
        bv = j['bufferViews'][img['bufferView']]
        o = bv.get('byteOffset', 0)
        img['bufferView'] = add(data[o:o + bv['byteLength']])
    while len(out) % 4:
        out.append(0)
    j['bufferViews'] = views
    j['buffers'] = [{'byteLength': len(out)}]
    for key in ('extensionsUsed', 'extensionsRequired'):
        j[key] = sorted(set(j.get(key, [])) | {'KHR_mesh_quantization', 'KHR_texture_transform'})
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)))
        fh.write(struct.pack('<I4s', len(js), b'JSON') + js)
        fh.write(struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out))
