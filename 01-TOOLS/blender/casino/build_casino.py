"""La Ruleta (tema casino): modelo visual del hoyo en Blender, reproducible.

Sale en public/models/casino-blender.glb, que el hoyo carga con `model: { url, hide }` en src/game/roulette/rouletteCourse.js.
Solo es dibujo: la física la define rouletteCourse.js (layout.json sale de ahí con export_layout.mjs).

Blender hace la SALA (suelo, paredes, techo, columnas, lámparas, tragaperras, rueda de ruleta), el cuerpo de la MESA
(borde y faldón) y los DIBUJOS del paño (casillas rojas y negras, números, filetes de oro). El motor pone el paño
(con el hoyo recortado), las barandillas, las fichas, los rastrillos, los dados y el terciopelo.

Reglas del contrato con el motor (ver 01-TOOLS/blender/estadio/README.md):
- ejes del juego (x, z) = Blender (x, -z); +Y arriba al exportar. El paño es z = 0; el suelo de la sala, z = -0,8.
- cada cara mira hacia donde se ve (el motor descarta las de espaldas); nodos `nocast_*`: la sala no proyecta sombra
  (la luz del motor viene de arriba y el techo taparía el paño); `nocast_floor_*` son capas planas a milímetros del paño.
- el hoyo cambia en cada giro: las casillas llevan un agujero de r = HOLE_R en su centro (por él se ve el paño y el
  hoyo del motor) y un aro de oro alrededor.
- el rotor de la rueda es `anim_spin_wheel`: el motor lo gira sobre su eje local Z (se monta con el eje rotado).
- sin Draco ni meshopt (la CSP no deja wasm): normales a BYTE y colores a UNSIGNED_BYTE (pack_glb).

Uso:
  node 01-TOOLS/blender/casino/export_layout.mjs
  blender -b -P 01-TOOLS/blender/casino/build_casino.py --                # glb + .blend
  blender -b -P ... -- --render <carpeta> [--only-render aerial,table,wheel,lounge]   (comprobación con Cycles)
(también vale `python build_casino.py` con el módulo bpy: pip install bpy)
"""
import argparse
import json
import math
import os
import random
import struct
import sys

import bpy  # antes que bmesh/mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, HERE)
import textures as T  # noqa: E402

TMP = os.path.join(HERE, '.tmp')
STATS = {}
COLL = None
ROOT_OB = None

# ---------- medidas (m) ----------
HX, HY = 5.4, 22.4          # semicampo del paño (x e y de Blender)
HOLE_R = 0.5                # agujero de cada casilla (el hoyo del motor va dentro)
FZ = -0.8                   # suelo de la sala
CZ = 7.4                    # techo
RX, RY = 20.0, 38.0         # semisala
LEDGE = 0.8                 # borde de la mesa desde el contorno
DECAL_Z = 0.012             # altura de los dibujos del paño sobre el paño

# ---------- paleta (sRGB) ----------
BRASS, BRASS_HI = 0xc79a3c, 0xf0cf83
MAHOGANY, MAHOGANY_DK = 0x5a2a18, 0x2f130b
BURGUNDY, BURGUNDY_DK = 0x6a1020, 0x3a0710
CREAM, IVORY = 0xe7dcc2, 0xf3ecd8
RED, BLACK, GREEN = 0xb3131b, 0x121010, 0x0b7a3c
WARM = 0xffc27a


# ---------- color ----------
def lin1(v):
    v /= 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def lin(c):
    return (lin1((c >> 16) & 255), lin1((c >> 8) & 255), lin1(c & 255), 1.0)


def shade(c, k):
    return (c[0] * k, c[1] * k, c[2] * k, c[3])


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(4))


WHITE_C = (1.0, 1.0, 1.0, 1.0)


def bake(nrm, c=WHITE_C, lo=0.66):
    """Luz horneada suave: las caras que miran arriba (a las lámparas del techo) algo más claras."""
    return shade(c, lo + (1 - lo) * max(0.0, min(1.0, nrm.z * 0.5 + 0.5)))


# ---------- geometría ----------
def oface(acc, pts, col, want, uvs=None):
    """Cara orientada: si su normal no mira hacia want, se invierte el orden (y las uv)."""
    pts = [Vector(p) for p in pts]
    nrm = (pts[1] - pts[0]).cross(pts[-1] - pts[0])
    if nrm.dot(Vector(want)) < 0:
        pts = pts[::-1]
        uvs = uvs[::-1] if uvs else None
        if isinstance(col, list):
            col = col[::-1]
    acc.face(pts, col, uvs)


def box(x0, x1, y0, y1, z0, z1):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def TRS(loc, rot_z=0.0, scale=1.0):
    s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    return Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Diagonal((*s, 1))


_ICO = {}


def ico(sub=1):
    if sub not in _ICO:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        _ICO[sub] = ([tuple(v.co) for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces])
        bm.free()
    return _ICO[sub]


class Acc:
    """Acumula caras con color por esquina (y uv opcional) y las vuelca en una malla. xform: del mundo al espacio local
    del padre (para el rotor de la rueda)."""

    def __init__(self):
        self.v, self.f, self.c, self.uv, self.smooth = [], [], [], [], []

    def face(self, pts, col, uvs=None, smooth=False):
        base = len(self.v)
        self.v.extend(Vector(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.c.append(col if isinstance(col, list) else [col] * len(pts))
        self.uv.append(uvs)
        self.smooth.append(smooth)

    def mesh(self, verts, faces, color, M=None, uv=None):
        M = M or Matrix.Identity(4)
        V = [M @ Vector(v) for v in verts]
        for i, f in enumerate(faces):
            pts = [V[k] for k in f]
            ctr = sum(pts, Vector()) / len(pts)
            nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            nrm = nrm.normalized() if nrm.length > 1e-12 else Vector((0, 0, 1))
            col = color(i, ctr, nrm, pts) if callable(color) else color
            self.face(pts, col, uv(i, ctr, nrm, pts) if uv else None)

    def lathe(self, profile, sides, col, M=None, smooth=True, closed_top=False, rot=0.0):
        """Sólido de revolución. profile: [(r, z), ...] de abajo arriba por la cara que se ve. Un punto repetido deja
        una arista viva. col: color o función (r, z) -> color."""
        M = M or Matrix.Identity(4)
        rings = []
        for r, z in profile:
            rings.append([M @ Vector((r * math.cos(rot + 2 * math.pi * k / sides), r * math.sin(rot + 2 * math.pi * k / sides), z)) for k in range(sides)])
        axis = M.to_3x3() @ Vector((0, 0, 1))
        for i in range(len(profile) - 1):
            (r0, z0), (r1, z1) = profile[i], profile[i + 1]
            if abs(r0 - r1) < 1e-9 and abs(z0 - z1) < 1e-9:
                continue
            dr, dz = r1 - r0, z1 - z0
            for k in range(sides):
                k2 = (k + 1) % sides
                a, b, c2, d = rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]
                am = rot + 2 * math.pi * (k + 0.5) / sides
                radial = M.to_3x3() @ Vector((math.cos(am), math.sin(am), 0))
                want = radial * dz - axis * dr  # normal de la superficie del perfil (r, z) -> (dz, -dr)
                cc = col((r0 + r1) / 2, (z0 + z1) / 2) if callable(col) else col
                pts = [a, b, c2, d]
                if abs(r0) < 1e-9:  # punta: triángulo
                    pts = [a, c2, d] if False else [b, c2, d] if False else [a, b, c2, d]
                oface(self, pts, cc, want)
                self.smooth[-1] = smooth
        if closed_top:
            top = rings[-1]
            oface(self, top, col((profile[-1][0]), profile[-1][1]) if callable(col) else col, axis)

    def __len__(self):
        return len(self.f)

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def build(self, name, mat, origin=(0.0, 0.0, 0.0), parent=None, xform=None):
        o = Vector(origin)
        xf = xform or Matrix.Identity(4)
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple((xf @ (v - o)) if xform else (v - o)) for v in self.v], [], [list(f) for f in self.f])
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
        for p, sm in zip(me.polygons, self.smooth):
            p.use_smooth = sm
        me.materials.append(mat)
        me.validate()
        ob = bpy.data.objects.new(name, me)
        COLL.objects.link(ob)
        ob.parent = parent or ROOT_OB
        ob.location = (0, 0, 0) if parent is not None else o
        STATS[name] = STATS.get(name, 0) + self.tris()
        return ob


ACC = {}


def A(key):
    if key not in ACC:
        ACC[key] = Acc()
    return ACC[key]


def Q(acc, p0, p1, p2, p3, col, want, uv=None):
    oface(acc, [p0, p1, p2, p3], col, want, uv)


def frame_matrix(t, n, origin):
    """Marco local de una pared: x = tangente, y = hacia dentro de la sala, z = arriba (rotación propia)."""
    t, n = Vector(t), Vector(n)
    up = t.cross(n)
    m = Matrix.Identity(4)
    m.col[0][:3] = t
    m.col[1][:3] = n
    m.col[2][:3] = up
    m.col[3][:3] = Vector(origin)
    return m


def lbox(acc, F, s0, s1, d0, d1, z0, z1, col, uvscale=None, skip=()):
    """Caja en el marco F. col: color o función (nrm, ctr) -> color. skip: caras a omitir ('back' = la de d0)."""
    v, f = box(s0, s1, d0, d1, z0, z1)
    names = ['bottom', 'top', 'back', 'right', 'front', 'left']  # (0,3,2,1) abajo, (4,5,6,7) arriba, (0,1,5,4) d0, ...
    keep = [i for i, n in enumerate(names) if n not in skip]
    V = [F @ Vector(p) for p in v]
    for i in keep:
        pts = [V[k] for k in f[i]]
        nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized()
        c = col(nrm, sum(pts, Vector()) / 4) if callable(col) else col
        uvs = None
        if uvscale:
            su, sv = uvscale
            lp = [Vector(v[k]) for k in f[i]]
            ax = [(0, 2), (0, 2), (0, 2), (1, 2), (0, 2), (1, 2)][i]
            if i in (0, 1):
                ax = (0, 1)
            uvs = [(p[ax[0]] * su, p[ax[1]] * sv) for p in lp]
        acc.face(pts, c, uvs)


# ---------- imágenes y materiales ----------
def make_image(name, arr, fmt='PNG', srgb=True):
    """arr: (alto, ancho, 4) con fila 0 ARRIBA en 0..1. Se empaqueta en el glb (PNG o JPEG)."""
    arr = np.flipud(arr)
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    ext = 'jpg' if fmt == 'JPEG' else 'png'
    path = os.path.join(TMP, f'{name}.{ext}')
    img.filepath_raw = path
    img.file_format = fmt
    if not srgb:
        img.colorspace_settings.name = 'Non-Color'
    bpy.context.scene.render.image_settings.quality = 88
    img.save()
    img.pack()
    return img


def _vc(nt):
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    return vc


def mat_vc(name, rough=0.85, metal=0.0, double=False, emit=None, strength=0.0, emit_vc=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    vcn = _vc(nt)
    nt.links.new(vcn.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit_vc:
        nt.links.new(vcn.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = strength
    elif emit is not None:
        bsdf.inputs['Emission Color'].default_value = lin(emit)
        bsdf.inputs['Emission Strength'].default_value = strength
    m.use_backface_culling = not double
    return m


def mat_tex(name, img, rough=0.8, metal=0.0, normal=None, normal_k=1.0, emit_self=False, strength=0.0, alpha='OPAQUE',
            double=False, interp='Linear', emit_base=0.0):
    """Textura x color de vértice (como en three: map x color). normal: imagen de normales. alpha: OPAQUE | MASK | BLEND."""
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
    bsdf.inputs['Metallic'].default_value = metal
    if normal is not None:
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = normal_k
        nimg = nt.nodes.new('ShaderNodeTexImage')
        nimg.image = normal
        nimg.interpolation = interp
        nt.links.new(nimg.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if emit_self:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = strength
    elif emit_base > 0:
        nt.links.new(mul.outputs['Result'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = emit_base
    if alpha != 'OPAQUE':
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
        if hasattr(m, 'surface_render_method'):
            m.surface_render_method = 'DITHERED' if alpha == 'MASK' else 'BLENDED'
        if hasattr(m, 'blend_method'):
            try:
                m.blend_method = 'CLIP' if alpha == 'MASK' else 'BLEND'
            except Exception:
                pass
    m.use_backface_culling = not double
    return m


def glow_tex(n=128):
    """Mancha de luz radial (blanco con alfa decreciente): charcos de luz de las lámparas."""
    u = (np.arange(n) + 0.5) / n * 2 - 1
    X, Y = np.meshgrid(u, u)
    r = np.sqrt(X * X + Y * Y)
    a = np.clip(1 - r, 0, 1) ** 2.2
    out = np.ones((n, n, 4), np.float32)
    out[..., 3] = a
    return out


DIG_RECT = {}
SIGN_RECT = {}
SLOT_RECT = {}
M = {}


def setup_materials():
    global DIG_RECT, SIGN_RECT, SLOT_RECT
    os.makedirs(TMP, exist_ok=True)
    carpet, carpet_h = T.carpet()
    wall, wall_h = T.wallpaper()
    wood, wood_h = T.wood()
    marble, marble_h = T.marble()
    leather, leather_h = T.leather()
    dig, DIG_RECT = T.digits_atlas()
    sign, SIGN_RECT = T.signs_atlas()
    slots, SLOT_RECT = T.slot_screens()
    paints = [T.painting(256, 20 + i, i) for i in range(3)]
    M.update({
        'lines': mat_vc('casino_lines', 0.78, emit=0xffffff, strength=0.05),
        'digits': mat_tex('casino_digits', make_image('digits', dig), 0.7, alpha='BLEND', double=False, emit_base=0.08),
        'carpet': mat_tex('casino_carpet', make_image('carpet', carpet, 'JPEG'), 0.96, normal=make_image('carpet_n', T.normal_from_height(carpet_h, 1.6), 'JPEG', False), normal_k=0.8),
        'wallpaper': mat_tex('casino_wallpaper', make_image('wallpaper', wall, 'JPEG'), 0.85, normal=make_image('wallpaper_n', T.normal_from_height(wall_h, 1.0), 'JPEG', False), normal_k=0.6),
        'wood': mat_tex('casino_wood', make_image('wood', wood, 'JPEG'), 0.34, normal=make_image('wood_n', T.normal_from_height(wood_h, 1.0), 'JPEG', False), normal_k=0.5),
        'marble': mat_tex('casino_marble', make_image('marble', marble, 'JPEG'), 0.22, normal=make_image('marble_n', T.normal_from_height(marble_h, 0.5), 'JPEG', False), normal_k=0.4),
        'leather': mat_tex('casino_leather', make_image('leather', leather, 'JPEG'), 0.5, normal=make_image('leather_n', T.normal_from_height(leather_h, 2.0), 'JPEG', False), normal_k=0.9),
        'brass': mat_vc('casino_brass', 0.26, metal=1.0),
        'plaster': mat_vc('casino_plaster', 0.92),
        'dark': mat_vc('casino_dark', 0.5, metal=0.3),
        'bulb': mat_vc('casino_bulb', 0.4, emit=0xffd9a0, strength=7.0),
        'shade': mat_vc('casino_shade', 0.9, emit_vc=True, strength=1.5, double=True),
        'glass': mat_vc('casino_glass', 0.08, metal=0.2, emit_vc=True, strength=0.45),
        'slot_body': mat_vc('casino_slot_body', 0.45, metal=0.55),
        'slot_led': mat_vc('casino_slot_led', 0.4, emit_vc=True, strength=2.4),
        'slot_screen': mat_tex('casino_slot_screen', make_image('slots', slots), 0.35, emit_self=True, strength=1.5),
        'sign': mat_tex('casino_sign', make_image('signs', sign), 0.4, emit_self=True, strength=1.4, double=True),
        'glow': mat_tex('casino_glow', make_image('glow', glow_tex()), 0.9, alpha='BLEND', double=True, emit_base=1.0),
        'paint0': mat_tex('casino_paint0', make_image('paint0', paints[0], 'JPEG'), 0.6),
        'paint1': mat_tex('casino_paint1', make_image('paint1', paints[1], 'JPEG'), 0.6),
        'paint2': mat_tex('casino_paint2', make_image('paint2', paints[2], 'JPEG'), 0.6),
        'pockets': mat_vc('casino_pockets', 0.35),
        'bottle': mat_vc('casino_bottle', 0.1, metal=0.1, emit_vc=True, strength=0.5),
        'chip': mat_vc('casino_chip', 0.5),
    })


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COLL, ROOT_OB
    COLL = bpy.data.collections.new('casino')
    bpy.context.scene.collection.children.link(COLL)
    ROOT_OB = bpy.data.objects.new('vis_casino_root', None)
    COLL.objects.link(ROOT_OB)


# ---------- layout ----------
class Layout:
    """El hoyo en coordenadas de Blender (x, y = -z del juego)."""

    def __init__(self, d):
        self.d = d
        bl = lambda p: (p[0], -p[1])
        self.outline = [bl(p) for p in d['outline']]
        self.cells = [dict(n=c['n'], c=bl(c['c']), color=c['color']) for c in d['cells']]
        self.cell = d['cell']
        self.zones = [dict(id=z['id'], label=z['label'], tee=bl(z['tee'])) for z in d['zones']]
        self.wheel_order = d['wheelOrder']


def offset_convex(pts, d):
    """Polígono convexo desplazado d hacia fuera (intersección de las aristas desplazadas)."""
    n = len(pts)
    area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n))
    sgn = 1.0 if area > 0 else -1.0  # antihorario = +
    lines = []
    for i in range(n):
        a, b = Vector(pts[i]), Vector(pts[(i + 1) % n])
        t = (b - a).normalized()
        nr = Vector((t.y, -t.x)) * sgn  # normal hacia fuera
        lines.append((a + nr * d, t))
    out = []
    for i in range(n):
        p0, t0 = lines[i - 1]
        p1, t1 = lines[i]
        den = t0.x * t1.y - t0.y * t1.x
        if abs(den) < 1e-9:
            out.append(tuple(p1))
            continue
        s = ((p1.x - p0.x) * t1.y - (p1.y - p0.y) * t1.x) / den
        q = p0 + t0 * s
        out.append((q.x, q.y))
    return out


# =====================================================================================================================
# El paño: casillas, números y filetes
# =====================================================================================================================
def superellipse_r(theta, a, b, p=6.0):
    c, s = abs(math.cos(theta)), abs(math.sin(theta))
    return (c / a) ** p + (s / b) ** p


def radial_band(acc, cx, cy, z, r_in, bound, col, n=44, uv=None):
    """Franja entre el círculo r_in y la curva `bound(theta)` (radio de la curva), mirando arriba."""
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        pts = []
        for a, r in ((a0, r_in), (a1, r_in)):
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
        for a in (a1, a0):
            r = bound(a)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
        oface(acc, pts, col, (0, 0, 1))


def tile_bound(a, b, p=6.0, grow=1.0, pad=0.0):
    return lambda th: (superellipse_r(th, a, b, p)) ** (-1.0 / p) * grow + pad


def build_felt(L):
    lines = A('lines')
    dig = A('digits')
    cw, cd = L.cell
    for cell in L.cells:
        n = cell['n']
        cx, cy = cell['c']
        col = {'red': RED, 'black': BLACK, 'green': GREEN}[cell['color']]
        if n == 0:
            a, b, p = HX - 0.55, 1.85, 8.0
        else:
            a, b, p = cw / 2 - 0.2, cd / 2 - 0.2, 6.0
        bound = tile_bound(a, b, p)
        # el rombo de color con su agujero central
        radial_band(lines, cx, cy, DECAL_Z, HOLE_R + 0.07, bound, lin(col))
        # filete de oro por fuera y aro de oro alrededor del agujero
        radial_band(lines, cx, cy, DECAL_Z + 0.002, tile_bound(a, b, p, 1.0, 0.0)(0) * 0 + 0.0 + 0.0 or 0.0, lambda th: 0.0, lin(BRASS)) if False else None
        outer = tile_bound(a, b, p, 1.0, 0.07)
        inner_line = tile_bound(a, b, p, 1.0, 0.0)
        # filete exterior: entre el contorno del rombo y +0.07
        for i in range(44):
            a0, a1 = 2 * math.pi * i / 44, 2 * math.pi * (i + 1) / 44
            pts = [(cx + inner_line(t) * math.cos(t), cy + inner_line(t) * math.sin(t), DECAL_Z + 0.002) for t in (a0, a1)]
            pts += [(cx + outer(t) * math.cos(t), cy + outer(t) * math.sin(t), DECAL_Z + 0.002) for t in (a1, a0)]
            oface(lines, pts, lin(BRASS), (0, 0, 1))
        # aro del agujero: oro de r = HOLE_R a HOLE_R + 0.07
        radial_band(lines, cx, cy, DECAL_Z + 0.004, HOLE_R, lambda th: HOLE_R + 0.07, lin(BRASS_HI), n=36)
        # un segundo filete interior fino del rombo
        inner2 = tile_bound(a, b, p, 1.0, -0.14)
        inner3 = tile_bound(a, b, p, 1.0, -0.17)
        for i in range(44):
            a0, a1 = 2 * math.pi * i / 44, 2 * math.pi * (i + 1) / 44
            pts = [(cx + inner2(t) * math.cos(t), cy + inner2(t) * math.sin(t), DECAL_Z + 0.002) for t in (a0, a1)]
            pts += [(cx + inner3(t) * math.cos(t), cy + inner3(t) * math.sin(t), DECAL_Z + 0.002) for t in (a1, a0)]
            oface(lines, pts, lin(BRASS), (0, 0, 1), None)
        # número (la cara de arriba mira hacia +y de Blender: los números se leen de frente al entrar por el 0)
        if n == 0:
            for sx in (-1, 1):
                _digit(dig, 0, cx + sx * 3.25, cy, 2.1, lin(BRASS_HI))
        else:
            _digit(dig, n, cx, cy + 1.0, 1.05, WHITE_C)
    # filete corrido dentro de la barandilla
    ring = offset_convex(L.outline, -0.42)
    ring2 = offset_convex(L.outline, -0.5)
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        c, d = ring2[(i + 1) % len(ring)], ring2[i]
        oface(lines, [(a[0], a[1], DECAL_Z), (b[0], b[1], DECAL_Z), (c[0], c[1], DECAL_Z), (d[0], d[1], DECAL_Z)], lin(BRASS), (0, 0, 1))


def _digit(acc, n, cx, cy, size, col):
    u0, v0, u1, v1 = DIG_RECT[n]
    h = size / 2
    pts = [(cx - h, cy - h, DECAL_Z + 0.006), (cx + h, cy - h, DECAL_Z + 0.006), (cx + h, cy + h, DECAL_Z + 0.006), (cx - h, cy + h, DECAL_Z + 0.006)]
    oface(acc, pts, col, (0, 0, 1), [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])


# =====================================================================================================================
# El cuerpo de la mesa: reposabrazos, borde y faldón
# =====================================================================================================================
def ring_strip(acc, poly_a, za, poly_b, zb, col, want_fn, uvscale=None):
    n = len(poly_a)
    for i in range(n):
        j = (i + 1) % n
        p = [(poly_a[i][0], poly_a[i][1], za), (poly_a[j][0], poly_a[j][1], za), (poly_b[j][0], poly_b[j][1], zb), (poly_b[i][0], poly_b[i][1], zb)]
        mid = Vector(((poly_a[i][0] + poly_a[j][0]) / 2, (poly_a[i][1] + poly_a[j][1]) / 2, 0))
        uvs = None
        if uvscale:
            # a lo largo del perímetro: u = distancia acumulada, v = altura
            du = (Vector(poly_a[j]) - Vector(poly_a[i])).length
            u0 = acc._perim if hasattr(acc, '_perim') else 0
            uvs = [(u0 * uvscale, za * uvscale), ((u0 + du) * uvscale, za * uvscale), ((u0 + du) * uvscale, zb * uvscale), (u0 * uvscale, zb * uvscale)]
            acc._perim = u0 + du
        oface(acc, p, col if not callable(col) else col(mid), want_fn(mid), uvs)


def build_table(L):
    out = L.outline
    leather, wood, brass, dark = A('leather'), A('wood'), A('brass'), A('dark')
    c_lea = lin(0xffffff)
    # reposabrazos de cuero acolchado (con un escalón de lomo)
    o1, o2, o3 = offset_convex(out, 0.15), offset_convex(out, 0.42), offset_convex(out, 0.58)
    outward = lambda m: Vector((m.x, m.y, 0)).normalized() if m.length > 0 else Vector((0, 0, 1))
    up = lambda m: Vector((0, 0, 1))
    ring_strip(leather, o1, 0.0, o1, 0.0, c_lea, up) if False else None
    # tapa de cuero: del filo de la barandilla a 0.42, con un lomo redondeado a 0.58
    leather._perim = 0
    ring_strip(leather, o1, 0.025, o2, 0.07, c_lea, up, uvscale=0.9)
    ring_strip(leather, o2, 0.07, o3, 0.03, shade(c_lea, 0.85), up, uvscale=0.9)
    # filete de latón entre el cuero y la madera
    o4 = offset_convex(out, 0.64)
    ring_strip(brass, o3, 0.03, o4, 0.04, lin(BRASS_HI), up)
    # borde de caoba lacada (tapa) hasta LEDGE
    o5 = offset_convex(out, LEDGE)
    wood._perim = 0
    ring_strip(wood, o4, 0.04, o5, 0.0, bake(Vector((0, 0, 1)), WHITE_C, 0.9), up, uvscale=0.5)
    # faldón: caoba con un resalte de latón arriba y abajo y un zócalo oscuro retranqueado
    o6 = offset_convex(out, LEDGE + 0.02)
    wood._perim = 0
    ring_strip(wood, o5, 0.0, o5, -0.08, WHITE_C, outward, uvscale=0.5)
    ring_strip(brass, offset_convex(out, LEDGE + 0.0), -0.08, offset_convex(out, LEDGE + 0.05), -0.12, lin(BRASS), outward)
    wood._perim = 0
    skirt_in = offset_convex(out, LEDGE - 0.1)
    ring_strip(wood, o5, -0.12, o5, FZ + 0.32, shade(WHITE_C, 0.88), outward, uvscale=0.5)
    ring_strip(brass, o5, FZ + 0.32, offset_convex(out, LEDGE + 0.04), FZ + 0.28, lin(BRASS), outward)
    ring_strip(dark, offset_convex(out, LEDGE + 0.04), FZ + 0.28, offset_convex(out, LEDGE - 0.15), FZ + 0.28, lin(MAHOGANY_DK), lambda m: Vector((0, 0, -1)))
    ring_strip(dark, offset_convex(out, LEDGE - 0.15), FZ + 0.28, offset_convex(out, LEDGE - 0.15), FZ, lin(0x1b0a06), outward)
    # paneles hundidos en el faldón (un filete de latón cada 1,6 m)
    n = len(o5)
    for i in range(n):
        a, b = Vector(o5[i]), Vector(o5[(i + 1) % n])
        ln = (b - a).length
        if ln < 1.0:
            continue
        t = (b - a) / ln
        nr = Vector((t.y, -t.x, 0)) * (1 if sum(o5[k][0] * o5[(k + 1) % n][1] - o5[(k + 1) % n][0] * o5[k][1] for k in range(n)) > 0 else -1)
        k = int(ln / 1.6)
        for q in range(k + 1):
            s = ln * (q / max(k, 1))
            if q in (0, k):
                continue
            p0 = Vector((a.x + t.x * s + nr.x * 0.012, a.y + t.y * s + nr.y * 0.012, -0.14))
            p1 = Vector((p0.x, p0.y, FZ + 0.36))
            q0 = p0 + Vector((t.x, t.y, 0)) * 0.035
            q1 = p1 + Vector((t.x, t.y, 0)) * 0.035
            oface(brass, [p0, q0, q1, p1], lin(BRASS), Vector((nr.x, nr.y, 0)))
    # carpeta de la mesa sobre el suelo (el zócalo hace de sombra): hecho arriba


# =====================================================================================================================
# La sala
# =====================================================================================================================
def build_carpet(L):
    acc = A('carpet')
    fx, fy = HX + LEDGE + 0.2, HY + LEDGE + 0.2
    z = FZ
    s = 1.0 / 2.0
    zones = [(-RX, RX, -RY, -fy), (-RX, RX, fy, RY), (-RX, -fx, -fy, fy), (fx, RX, -fy, fy)]
    for x0, x1, y0, y1 in zones:
        n_x = max(1, int((x1 - x0) / 4))
        n_y = max(1, int((y1 - y0) / 4))
        for i in range(n_x):
            for j in range(n_y):
                xa, xb = x0 + (x1 - x0) * i / n_x, x0 + (x1 - x0) * (i + 1) / n_x
                ya, yb = y0 + (y1 - y0) * j / n_y, y0 + (y1 - y0) * (j + 1) / n_y
                # sombra de los bordes de la sala (rincones más oscuros) horneada en el vértice
                def shd(x, y):
                    d = min(RX - abs(x), RY - abs(y))
                    k = 0.62 + 0.38 * min(1.0, d / 5.0)
                    return shade(WHITE_C, k)
                pts = [(xa, ya, z), (xb, ya, z), (xb, yb, z), (xa, yb, z)]
                cols = [shd(p[0], p[1]) for p in pts]
                oface(acc, pts, cols, (0, 0, 1), [(p[0] * s, p[1] * s) for p in pts])
    # alfombra de entrada: pasillo rojo con filetes de oro del portón a la mesa
    rug = A('lines')
    ry0, ry1, rx = -RY + 1.3, -fy - 0.1, 1.6
    for xa, xb, col in ((-rx, rx, lin(0x6a0c18)), (-rx, -rx + 0.12, lin(BRASS)), (rx - 0.12, rx, lin(BRASS)), (-rx + 0.3, -rx + 0.36, lin(BRASS)), (rx - 0.36, rx - 0.3, lin(BRASS))):
        oface(rug, [(xa, ry0, FZ + 0.01), (xb, ry0, FZ + 0.01), (xb, ry1, FZ + 0.01), (xa, ry1, FZ + 0.01)], col, (0, 0, 1))


WALLS = {
    'S': dict(t=(1, 0, 0), n=(0, 1, 0), o=(0, -RY, 0), L=RX),     # pared del 0 (entrada)
    'N': dict(t=(-1, 0, 0), n=(0, -1, 0), o=(0, RY, 0), L=RX),    # pared del 36 (barra)
    'E': dict(t=(0, 1, 0), n=(-1, 0, 0), o=(RX, 0, 0), L=RY),
    'W': dict(t=(0, -1, 0), n=(1, 0, 0), o=(-RX, 0, 0), L=RY),
}
WAIN = 1.55   # alto del zócalo de madera sobre el suelo
CROWN = 0.7   # alto del cornisón


def wall_quad(acc, F, s0, s1, z0, z1, col, uvscale, d=0.0):
    pts = [F @ Vector(p) for p in ((s0, d, z0), (s1, d, z0), (s1, d, z1), (s0, d, z1))]
    uvs = [(s0 * uvscale[0], z0 * uvscale[1]), (s1 * uvscale[0], z0 * uvscale[1]), (s1 * uvscale[0], z1 * uvscale[1]), (s0 * uvscale[0], z1 * uvscale[1])]
    cols = col if isinstance(col, list) else [col] * 4
    oface(acc, pts, cols, F.to_3x3() @ Vector((0, 1, 0)), uvs)


def build_walls(L):
    wp, wood, brass = A('wallpaper'), A('wood'), A('brass')
    stone = A('marble')
    for key, w in WALLS.items():
        F = frame_matrix(w['t'], w['n'], w['o'])
        Ls = w['L']
        z_w, z_top = FZ + WAIN, CZ - CROWN
        # papel pintado con la sombra de abajo (rincón) y arriba (cornisa)
        segs = int(Ls * 2 / 3)
        for i in range(segs):
            s0, s1 = -Ls + 2 * Ls * i / segs, -Ls + 2 * Ls * (i + 1) / segs
            for za, zb in ((z_w, z_w + 1.2), (z_w + 1.2, z_top - 0.9), (z_top - 0.9, z_top)):
                k = lambda z: 0.66 + 0.34 * min(1.0, (z - z_w) / 1.6) * (1.0 if z < z_top - 0.2 else 0.88)
                cols = [shade(WHITE_C, k(za)), shade(WHITE_C, k(za)), shade(WHITE_C, k(zb)), shade(WHITE_C, k(zb))]
                wall_quad(wp, F, s0, s1, za, zb, cols, (1 / 1.6, 1 / 1.6))
        # zócalo de madera: fondo y paneles resaltados con filete de latón
        wall_quad(wood, F, -Ls, Ls, FZ, z_w, shade(WHITE_C, 0.9), (0.5, 0.5))
        wp_n = int(Ls * 2 / 1.9)
        for i in range(wp_n):
            c = -Ls + (i + 0.5) * (2 * Ls / wp_n)
            hw = 0.8
            lbox(wood, F, c - hw, c + hw, 0.0, 0.05, FZ + 0.22, z_w - 0.2, lambda nr, ct: bake(nr, WHITE_C, 0.8), uvscale=(0.5, 0.5), skip=('back',))
            for (a, b, z0, z1) in ((c - hw, c + hw, FZ + 0.22, FZ + 0.245), (c - hw, c + hw, z_w - 0.225, z_w - 0.2), (c - hw, c - hw + 0.025, FZ + 0.22, z_w - 0.2), (c + hw - 0.025, c + hw, FZ + 0.22, z_w - 0.2)):
                lbox(brass, F, a, b, 0.045, 0.058, z0, z1, lin(BRASS), skip=('back',))
        # zócalo bajo y moldura de latón superior
        lbox(wood, F, -Ls, Ls, 0.0, 0.07, FZ, FZ + 0.18, shade(WHITE_C, 0.8), uvscale=(0.5, 0.5), skip=('back', 'bottom'))
        lbox(brass, F, -Ls, Ls, 0.0, 0.085, z_w - 0.05, z_w + 0.02, lin(BRASS), skip=('back',))
        lbox(wood, F, -Ls, Ls, 0.0, 0.1, z_w + 0.02, z_w + 0.12, shade(WHITE_C, 0.95), uvscale=(0.5, 0.5), skip=('back', 'bottom'))
        # cornisón: tres escalones de madera y oro
        lbox(wood, F, -Ls, Ls, 0.0, 0.12, z_top, CZ - 0.22, shade(WHITE_C, 0.85), uvscale=(0.5, 0.5), skip=('back',))
        lbox(brass, F, -Ls, Ls, 0.0, 0.2, CZ - 0.22, CZ - 0.16, lin(BRASS), skip=('back',))
        lbox(wood, F, -Ls, Ls, 0.0, 0.3, CZ - 0.16, CZ - 0.0, shade(WHITE_C, 0.9), uvscale=(0.5, 0.5), skip=('back', 'top'))
        # pilastras de mármol cada ~9 m
        for i in range(int(Ls * 2 // 9.5) + 1):
            c = -Ls + 2 * Ls * (i + 0.5) / (int(Ls * 2 // 9.5) + 1) if False else -Ls + 4.75 + 9.5 * i
            if abs(c) > Ls - 2.0:
                continue
            lbox(stone, F, c - 0.35, c + 0.35, 0.0, 0.22, FZ + 0.25, z_top, lambda nr, ct: bake(nr, WHITE_C, 0.8), uvscale=(0.6, 0.6), skip=('back',))
            lbox(brass, F, c - 0.42, c + 0.42, 0.0, 0.28, FZ, FZ + 0.25, lin(BRASS), skip=('back',))
            lbox(brass, F, c - 0.42, c + 0.42, 0.0, 0.28, z_top - 0.2, z_top + 0.05, lin(BRASS), skip=('back',))


def build_doors(L):
    """Portón doble de caoba y latón en la pared del 0, con rótulo luminoso encima."""
    wood, brass, marble, sign = A('wood'), A('brass'), A('marble'), A('sign')
    F = frame_matrix(*[WALLS['S'][k] for k in ('t', 'n', 'o')])
    z0, z1 = FZ, FZ + 4.1
    # marco de mármol
    for (a, b, c, d) in ((-1.95, -1.7, z0, z1 + 0.25), (1.7, 1.95, z0, z1 + 0.25), (-1.95, 1.95, z1, z1 + 0.25)):
        lbox(marble, F, a, b, 0.0, 0.3, c, d, lambda nr, ct: bake(nr, WHITE_C, 0.85), uvscale=(0.6, 0.6), skip=('back',))
    lbox(brass, F, -2.05, 2.05, 0.0, 0.36, z1 + 0.25, z1 + 0.33, lin(BRASS), skip=('back',))
    for sx in (-1, 1):
        s0, s1 = (0.02, 1.7) if sx > 0 else (-1.7, -0.02)
        lbox(wood, F, s0, s1, 0.02, 0.12, z0, z1, lambda nr, ct: bake(nr, WHITE_C, 0.8), uvscale=(0.5, 0.5), skip=('back',))
        # cuarterones
        for (ca, cb) in ((0.2, 1.5),):
            for (za, zb) in ((z0 + 0.25, z0 + 1.75), (z0 + 2.0, z1 - 0.3)):
                lbox(wood, F, sx * ca if sx > 0 else -cb, sx * cb if sx > 0 else -ca, 0.12, 0.17, za, zb, lambda nr, ct: bake(nr, WHITE_C, 0.75), uvscale=(0.5, 0.5), skip=('back',))
        # tiradores de latón (barras verticales)
        hx = 0.2 * sx
        lbox(brass, F, hx - 0.035, hx + 0.035, 0.12, 0.22, z0 + 1.0, z0 + 1.9, lin(BRASS_HI), skip=('back',))
    # rótulo "CASINO" (fila 5) sobre la puerta: panel con marco de latón
    sg = A('sign')
    u0, v0, u1, v1 = SIGN_RECT[5]
    pts = [F @ Vector(p) for p in ((-2.2, 0.14, z1 + 0.6), (2.2, 0.14, z1 + 0.6), (2.2, 0.14, z1 + 1.9), (-2.2, 0.14, z1 + 1.9))]
    oface(sg, pts, WHITE_C, F.to_3x3() @ Vector((0, 1, 0)), [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    lbox(brass, F, -2.3, 2.3, 0.0, 0.1, z1 + 0.5, z1 + 0.6, lin(BRASS), skip=('back',))
    lbox(brass, F, -2.3, 2.3, 0.0, 0.1, z1 + 1.9, z1 + 2.0, lin(BRASS), skip=('back',))
    lbox(brass, F, -2.3, -2.2, 0.0, 0.1, z1 + 0.6, z1 + 1.9, lin(BRASS), skip=('back',))
    lbox(brass, F, 2.2, 2.3, 0.0, 0.1, z1 + 0.6, z1 + 1.9, lin(BRASS), skip=('back',))


def build_paintings(L):
    brass = A('brass')
    for key in ('E', 'W', 'N'):
        w = WALLS[key]
        F = frame_matrix(w['t'], w['n'], w['o'])
        Ls = w['L']
        pos = [-27, -17, -7, 7, 17, 27] if key in ('E', 'W') else [-9, 9]
        for i, c in enumerate(pos):
            if key in ('E', 'W') and abs(c) > Ls - 6:
                continue
            m = M[f'paint{(i + (0 if key == "E" else 1)) % 3}']
            wd, ht = 2.4, 1.6
            zc = FZ + WAIN + 1.95
            key_m = f'paint{(i + (0 if key == "E" else 1)) % 3}'
            acc = A(key_m)
            pts = [F @ Vector(p) for p in ((c - wd / 2, 0.075, zc - ht / 2), (c + wd / 2, 0.075, zc - ht / 2), (c + wd / 2, 0.075, zc + ht / 2), (c - wd / 2, 0.075, zc + ht / 2))]
            oface(acc, pts, WHITE_C, F.to_3x3() @ Vector((0, 1, 0)), [(0, 0), (1, 0), (1, 1), (0, 1)])
            fw = 0.11
            for (a, b, z0, z1) in ((c - wd / 2 - fw, c + wd / 2 + fw, zc + ht / 2, zc + ht / 2 + fw), (c - wd / 2 - fw, c + wd / 2 + fw, zc - ht / 2 - fw, zc - ht / 2), (c - wd / 2 - fw, c - wd / 2, zc - ht / 2, zc + ht / 2), (c + wd / 2, c + wd / 2 + fw, zc - ht / 2, zc + ht / 2)):
                lbox(brass, F, a, b, 0.0, 0.1, z0, z1, lin(BRASS), skip=('back',))
            # lámpara de cuadro
            lbox(brass, F, c - 0.5, c + 0.5, 0.0, 0.16, zc + ht / 2 + fw + 0.12, zc + ht / 2 + fw + 0.2, lin(BRASS), skip=('back',))
            lb = A('bulb')
            lbox(lb, F, c - 0.45, c + 0.45, 0.04, 0.14, zc + ht / 2 + fw + 0.1, zc + ht / 2 + fw + 0.12, lin(0xffe2b0), skip=('back',))


def build_sconces(L):
    """Apliques de pared con pantalla cálida y mancha de luz sobre el papel (el aire 'cozy' de las paredes)."""
    brass, shade_a, glow = A('brass'), A('shade'), A('glow')
    for key in ('E', 'W', 'N', 'S'):
        w = WALLS[key]
        F = frame_matrix(w['t'], w['n'], w['o'])
        Ls = w['L']
        pos = [-32, -22, -12, 0, 12, 22, 32] if key in ('E', 'W') else [-14, -5, 5, 14] if key == 'N' else [-14, -9, 9, 14]
        for c in pos:
            if abs(c) > Ls - 1.5:
                continue
            zc = FZ + WAIN + 1.35
            lbox(brass, F, c - 0.06, c + 0.06, 0.0, 0.05, zc - 0.25, zc + 0.25, lin(BRASS), skip=('back',))
            lbox(brass, F, c - 0.03, c + 0.03, 0.0, 0.28, zc - 0.03, zc + 0.03, lin(BRASS), skip=('back',))
            # pantalla: cono truncado hacia arriba, abierta
            sh = Acc()
            prof = [(0.10, 0.0), (0.17, 0.3)]
            Mx = F @ Matrix.Translation(Vector((c, 0.28, zc - 0.02)))
            sh.lathe(prof, 12, lin(WARM), M=Mx, smooth=True)
            shade_a.v.extend(sh.v)
            base = len(shade_a.f)
            for f, cc, sm in zip(sh.f, sh.c, sh.smooth):
                pass
            _merge(shade_a, sh)
            # mancha de luz en el papel (arriba y abajo)
            for (dz, hh, a) in ((0.55, 1.6, 0.34), (-0.7, 1.2, 0.2)):
                pts = [F @ Vector(p) for p in ((c - hh * 0.8, 0.012, zc + dz - hh), (c + hh * 0.8, 0.012, zc + dz - hh), (c + hh * 0.8, 0.012, zc + dz + hh), (c - hh * 0.8, 0.012, zc + dz + hh))]
                oface(glow, pts, (*lin(WARM)[:3], 1.0), F.to_3x3() @ Vector((0, 1, 0)), [(0, 0), (1, 0), (1, 1), (0, 1)])
                glow.c[-1] = [(*lin(WARM)[:3], a)] * 4


def _merge(dst, src):
    """Vuelca las caras de src en dst (sus vértices ya están en coordenadas finales)."""
    for f, c, uv, sm in zip(src.f, src.c, src.uv, src.smooth):
        dst.face([src.v[k] for k in f], c, uv, sm)


def build_ceiling(L):
    plaster, wood, brass, bulb = A('plaster'), A('wood'), A('brass'), A('bulb')
    ceil_col = lin(0xe9d9b8)
    # plano del techo (mirando abajo) en casetones
    bx = [-RX, -12, -4, 4, 12, RX]
    by = [-RY] + [-28.5 + 9.5 * i for i in range(7)] + [RY]
    for i in range(len(bx) - 1):
        for j in range(len(by) - 1):
            x0, x1, y0, y1 = bx[i], bx[i + 1], by[j], by[j + 1]
            z = CZ - 0.02
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            oface(plaster, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], shade(ceil_col, 0.82), (0, 0, -1))
            # luz empotrada (disco) en el centro de cada casetón
            rr = 0.3
            prof = [(rr, 0.0), (rr * 0.82, -0.04)]
            tmp = Acc()
            tmp.lathe([(0.0001, -0.06), (rr * 0.8, -0.06), (rr * 0.8, -0.06)], 14, lin(0xffe7b8), M=Matrix.Translation(Vector((cx, cy, CZ))), smooth=False)
            disc = [(cx + rr * math.cos(2 * math.pi * k / 14), cy + rr * math.sin(2 * math.pi * k / 14), CZ - 0.05) for k in range(14)]
            oface(bulb, disc, lin(0xfff0d0), (0, 0, -1))
            ring = [(cx + (rr + 0.07) * math.cos(2 * math.pi * k / 14), cy + (rr + 0.07) * math.sin(2 * math.pi * k / 14), CZ - 0.04) for k in range(14)]
            for k in range(14):
                k2 = (k + 1) % 14
                oface(brass, [disc[k], disc[k2], ring[k2], ring[k]], lin(BRASS), (0, 0, -1))
    # vigas de caoba (bajan 0,32) con filete de oro
    for x in (-12, -4, 4, 12):
        lbox(wood, Matrix.Identity(4), x - 0.28, x + 0.28, -RY, RY, CZ - 0.34, CZ - 0.02, lambda nr, ct: bake(nr, WHITE_C, 0.7), uvscale=(0.45, 0.45), skip=('top',))
        lbox(brass, Matrix.Identity(4), x - 0.3, x + 0.3, -RY, RY, CZ - 0.38, CZ - 0.34, lin(BRASS), skip=('top',))
    for y in (-28.5 + 9.5 * i for i in range(7)):
        lbox(wood, Matrix.Identity(4), -RX, RX, y - 0.28, y + 0.28, CZ - 0.34, CZ - 0.02, lambda nr, ct: bake(nr, WHITE_C, 0.7), uvscale=(0.45, 0.45), skip=('top',))
        lbox(brass, Matrix.Identity(4), -RX, RX, y - 0.3, y + 0.3, CZ - 0.38, CZ - 0.34, lin(BRASS), skip=('top',))


def build_chandeliers(L):
    brass, bulb, glass = A('brass'), A('bulb'), A('glass')
    rng = random.Random(5)
    for cy in (-23.75, -4.75, 4.75, 23.75):
        cx = 0.0
        z_top = CZ - 0.34
        zr = CZ - 2.5
        # cadena y rosetón
        brass.lathe([(0.35, z_top), (0.35, z_top - 0.12), (0.12, z_top - 0.2), (0.04, z_top - 0.3), (0.04, zr + 0.5), (0.04, zr + 0.5)], 12, lin(BRASS), M=Matrix.Translation(Vector((cx, cy, 0))))
        # cuerpo: copa central + dos aros con brazos
        brass.lathe([(0.04, zr + 0.5), (0.22, zr + 0.35), (0.26, zr + 0.1), (0.1, zr - 0.2), (0.14, zr - 0.5), (0.04, zr - 0.8)], 14, lin(BRASS_HI), M=Matrix.Translation(Vector((cx, cy, 0))))
        for (R, zz, nb) in ((1.25, zr, 12), (0.75, zr - 0.55, 8)):
            # aro
            brass.lathe([(R - 0.05, zz - 0.05), (R + 0.05, zz - 0.05), (R + 0.05, zz + 0.05), (R - 0.05, zz + 0.05), (R - 0.05, zz - 0.05)], 28, lin(BRASS), M=Matrix.Translation(Vector((cx, cy, 0))), smooth=False)
            for k in range(nb):
                a = 2 * math.pi * k / nb
                px, py = cx + R * math.cos(a), cy + R * math.sin(a)
                # brazo curvo (dos tramos) hasta el aro
                for (t0, t1) in ((0.0, 0.5), (0.5, 1.0)):
                    r0, r1 = 0.15 + (R - 0.15) * t0, 0.15 + (R - 0.15) * t1
                    z0, z1 = zr + 0.1 - 0.4 * (1 - t0) ** 2 * 0 + (-0.25 * (t0 - 0.0)), zr + 0.1 - 0.25 * t1
                    p0, p1 = Vector((cx + r0 * math.cos(a), cy + r0 * math.sin(a), z0 - (zr - zz) * 0)), Vector((cx + r1 * math.cos(a), cy + r1 * math.sin(a), z1 - (zr - zz) * 0))
                    _tube(brass, p0, p1, 0.025, lin(BRASS))
                # vela (cilindro de marfil) + llama (bombilla) + gota de cristal
                brass.mesh(*_prism(10, 0.035, 0.035, 0.18, px, py, zz + 0.05), lin(IVORY), None)
                bm = Matrix.Translation(Vector((px, py, zz + 0.27))) @ Matrix.Diagonal((0.05, 0.05, 0.09, 1))
                bulb.mesh(*ico(1), lin(0xfff3d6), bm)
                drop = Matrix.Translation(Vector((px, py, zz - 0.2))) @ Matrix.Diagonal((0.04, 0.04, 0.12, 1))
                glass.mesh(*ico(0), lambda i, ct, nr, pts: lin(0xdfeeff), drop)
        # lágrimas de cristal colgando entre los aros
        for k in range(18):
            a = 2 * math.pi * k / 18 + rng.random() * 0.2
            R = 0.5 + rng.random() * 0.9
            zz = zr - 0.3 - rng.random() * 0.9
            gm = Matrix.Translation(Vector((cx + R * math.cos(a), cy + R * math.sin(a), zz))) @ Matrix.Diagonal((0.05, 0.05, 0.16, 1))
            glass.mesh(*ico(0), lambda i, ct, nr, pts: lin(0xcfe6ff), gm)
        # lámpara del centro (esfera de luz)
        bm = Matrix.Translation(Vector((cx, cy, zr - 0.85))) @ Matrix.Diagonal((0.16, 0.16, 0.16, 1))
        bulb.mesh(*ico(1), lin(0xfff3d6), bm)


def _prism(n, r0, r1, h, cx, cy, z0):
    v, f = [], []
    for k in range(n):
        a = 2 * math.pi * k / n
        v.append((cx + r0 * math.cos(a), cy + r0 * math.sin(a), z0))
    for k in range(n):
        a = 2 * math.pi * k / n
        v.append((cx + r1 * math.cos(a), cy + r1 * math.sin(a), z0 + h))
    for k in range(n):
        f.append((k, (k + 1) % n, n + (k + 1) % n, n + k))
    f.append(tuple(range(n, 2 * n)))
    f.append(tuple(range(n - 1, -1, -1)))
    return v, f


def _tube(acc, p0, p1, r, col, sides=6):
    d = p1 - p0
    ln = d.length
    if ln < 1e-6:
        return
    z = d.normalized()
    x = z.cross(Vector((0, 0, 1))) if abs(z.z) < 0.99 else Vector((1, 0, 0))
    x.normalize()
    y = z.cross(x)
    Mx = Matrix(((x.x, y.x, z.x, p0.x), (x.y, y.y, z.y, p0.y), (x.z, y.z, z.z, p0.z), (0, 0, 0, 1)))
    v, f = _prism(sides, r, r, ln, 0, 0, 0)
    f = f[:-2]
    acc.mesh(v, f, col, Mx)


def build_columns(L):
    marble, brass = A('marble'), A('brass')
    for sx in (-1, 1):
        for y in (-33.0, -20.0, -7.0, 7.0, 20.0, 33.0):
            cx = sx * 14.6
            Mx = Matrix.Translation(Vector((cx, y, 0)))
            r = 0.46
            # fuste de mármol acanalado (24 lados) con éntasis ligera
            prof = [(r * 1.0, FZ + 0.55), (r * 1.02, FZ + 1.6), (r * 0.97, CZ - 0.9)]
            marble.lathe(prof, 20, bake(Vector((0, 0, 1)), WHITE_C, 0.8), M=Mx, smooth=True)
            # base y capitel de latón
            brass.lathe([(r * 1.55, FZ), (r * 1.55, FZ + 0.12), (r * 1.3, FZ + 0.2), (r * 1.15, FZ + 0.35), (r * 1.1, FZ + 0.55), (r * 1.0, FZ + 0.55)], 20, lin(BRASS), M=Mx, smooth=True)
            brass.lathe([(r * 0.97, CZ - 0.9), (r * 1.1, CZ - 0.8), (r * 1.25, CZ - 0.55), (r * 1.7, CZ - 0.4), (r * 1.7, CZ - 0.02), (r * 1.7, CZ - 0.02)], 20, lin(BRASS), M=Mx, smooth=True)
            # tope del capitel (mira abajo)
            # focos de pie del suelo (uplight) en la base, mancha cálida
            glow = A('glow')
            for hh in (1.8,):
                pts = [(cx - hh, y - hh, FZ + 0.02), (cx + hh, y - hh, FZ + 0.02), (cx + hh, y + hh, FZ + 0.02), (cx - hh, y + hh, FZ + 0.02)]
                oface(glow, pts, (*lin(WARM)[:3], 1.0), (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])
                glow.c[-1] = [(*lin(0xffd9a0)[:3], 0.14)] * 4


# =====================================================================================================================
# Tragaperras y taburetes
# =====================================================================================================================
def slot_machine(cx, cy, face_dir, idx):
    """Tragaperras mirando hacia face_dir (+1 = +x). Ancho 0.8 (a lo largo de y)."""
    body, led, scr, leather, brass = A('slot_body'), A('slot_led'), A('slot_screen'), A('leather'), A('brass')
    fd = face_dir
    w = 0.4
    Fm = Matrix(((fd, 0, 0, cx), (0, fd, 0, cy), (0, 0, 1, 0), (0, 0, 0, 1)))  # rotación 0 o 180° sobre z
    hues = [0x7a1020, 0x1a2f6a, 0x1a5a3a, 0x5a2a7a, 0x806018, 0x1a1a22, 0x7a3a10, 0x20486a]
    col = lin(hues[idx % len(hues)])

    def lb(acc, x0, x1, y0, y1, z0, z1, c, **kw):
        # x hacia delante (cara), y a lo ancho; Fm hace de marco
        v, f = box(x0, x1, y0, y1, z0, z1)
        V = [Fm @ Vector(p) for p in v]
        for k, ff in enumerate(f):
            pts = [V[q] for q in ff]
            nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized()
            acc.face(pts, c(nrm) if callable(c) else c, None)

    zb = FZ
    # cuerpo (el frente está en x = +depth hacia la sala)
    lb(body, -0.5, 0.0, -w, w, zb, zb + 1.2, lambda nr: bake(nr, col, 0.6))
    lb(body, -0.45, 0.02, -w + 0.03, w - 0.03, zb + 1.2, zb + 1.72, lambda nr: bake(nr, shade(col, 0.9), 0.6))
    # botonera inclinada (cuero oscuro) y bandeja de latón
    deck = [(0.02, -w + 0.03, zb + 0.95), (0.02, w - 0.03, zb + 0.95), (0.26, w - 0.03, zb + 0.85), (0.26, -w + 0.03, zb + 0.85)]
    oface(body, [Fm @ Vector(p) for p in deck], lin(0x15151a), Fm.to_3x3() @ Vector((0.4, 0, 1)))
    lb(brass, 0.02, 0.28, -w + 0.05, w - 0.05, zb + 0.78, zb + 0.84, lin(BRASS))
    for k in range(3):
        by = -0.2 + 0.2 * k
        bm = Fm @ Matrix.Translation(Vector((0.14, by, zb + 0.93))) @ Matrix.Diagonal((0.05, 0.05, 0.02, 1))
        led.mesh(*ico(0), lambda i, ct, nr, pts: lin([0xff3030, 0x30ff60, 0xffd030][k]), bm)
    # pantalla con marco luminoso
    u0, v0, u1, v1 = SLOT_RECT[idx % 8]
    sx0, sx1, sz0, sz1 = -w + 0.08, w - 0.08, zb + 1.02, zb + 1.62
    sp = [(0.025, sx0, sz0), (0.025, sx1, sz0), (0.025, sx1, sz1), (0.025, sx0, sz1)]
    oface(scr, [Fm @ Vector(p) for p in sp], WHITE_C, Fm.to_3x3() @ Vector((1, 0, 0)), [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    lb(led, 0.022, 0.03, sx0 - 0.03, sx1 + 0.03, sz1, sz1 + 0.03, shade(col, 2.2) if False else lin(0xffb040))
    lb(led, 0.022, 0.03, sx0 - 0.03, sx1 + 0.03, sz0 - 0.03, sz0, lin(0xffb040))
    lb(led, 0.022, 0.03, sx0 - 0.03, sx0, sz0, sz1, lin(0xffb040))
    lb(led, 0.022, 0.03, sx1, sx1 + 0.03, sz0, sz1, lin(0xffb040))
    # rótulo luminoso de arriba
    lb(body, -0.4, 0.0, -w, w, zb + 1.72, zb + 1.98, lambda nr: bake(nr, shade(col, 0.8), 0.6))
    lb(led, 0.0, 0.02, -w + 0.05, w - 0.05, zb + 1.76, zb + 1.94, lin(hues[(idx + 3) % 8]) if False else lin(0xffe7a8))
    for k in range(5):
        bm = Fm @ Matrix.Translation(Vector((0.04, -w + 0.12 + k * (2 * w - 0.24) / 4, zb + 2.0))) @ Matrix.Diagonal((0.05, 0.05, 0.05, 1))
        led.mesh(*ico(0), lambda i, ct, nr, pts: lin([0xff4040, 0xffd040, 0x40ff80, 0x40c0ff, 0xff60e0][k]), bm)
    # taburete: asiento de cuero sobre pie cromado
    stool = Fm @ Matrix.Translation(Vector((0.8, 0, zb)))
    brass.lathe([(0.22, 0.0), (0.22, 0.03), (0.05, 0.06), (0.04, 0.5), (0.04, 0.55)], 10, lin(BRASS), M=stool, smooth=True)
    leather.lathe([(0.0001, 0.62), (0.19, 0.6), (0.2, 0.55), (0.18, 0.5)], 14, WHITE_C, M=stool, smooth=True)
    oface(leather, [stool @ Vector((0.19 * math.cos(2 * math.pi * k / 14), 0.19 * math.sin(2 * math.pi * k / 14), 0.62)) for k in range(14)], WHITE_C, (0, 0, 1), [(0.5 + 0.4 * math.cos(2 * math.pi * k / 14), 0.5 + 0.4 * math.sin(2 * math.pi * k / 14)) for k in range(14)])


def build_slots(L):
    idx = 0
    for sx in (-1, 1):
        # bancos de 4 máquinas pegados a la pared, mirando a la sala
        for y0 in (-27.0, -9.0, 9.0, 27.0):
            for k in range(4):
                cy = y0 + (k - 1.5) * 0.82
                # la cara va hacia el centro de la sala (-sx)
                slot_machine(sx * (RX - 0.55), cy, -sx, idx)
                idx += 1


# =====================================================================================================================
# Salón: sillones, mesitas y lámparas de pie (el rincón cozy)
# =====================================================================================================================
def armchair(cx, cy, yaw):
    leather, brass, wood = A('leather'), A('brass'), A('wood')
    Fm = Matrix.Translation(Vector((cx, cy, FZ))) @ Matrix.Rotation(yaw, 4, 'Z')

    def lb(acc, x0, x1, y0, y1, z0, z1, c, uvs=True):
        v, f = box(x0, x1, y0, y1, z0, z1)
        V = [Fm @ Vector(p) for p in v]
        for k, ff in enumerate(f):
            pts = [V[q] for q in ff]
            nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized()
            lp = [Vector(v[q]) for q in ff]
            ax = (0, 1) if k in (0, 1) else (1, 2) if k in (3, 5) else (0, 2)
            uv = [(p[ax[0]] * 1.2, p[ax[1]] * 1.2) for p in lp]
            acc.face(pts, c(nrm) if callable(c) else c, uv)
    cb = lambda nr: bake(nr, WHITE_C, 0.6)
    lb(leather, -0.45, 0.42, -0.5, 0.5, 0.18, 0.5, cb)          # asiento
    lb(leather, -0.45, -0.28, -0.5, 0.5, 0.18, 1.0, cb)         # respaldo
    lb(leather, -0.45, 0.42, -0.66, -0.46, 0.18, 0.72, cb)      # brazos
    lb(leather, -0.45, 0.42, 0.46, 0.66, 0.18, 0.72, cb)
    for sx, sy in ((-0.4, -0.55), (0.35, -0.55), (-0.4, 0.55), (0.35, 0.55)):
        lb(wood, sx - 0.04, sx + 0.04, sy - 0.04, sy + 0.04, 0.0, 0.18, lambda nr: bake(nr, WHITE_C, 0.7))
    # tachuelas de latón en el respaldo
    for k in range(9):
        y = -0.4 + 0.1 * k
        bm = Fm @ Matrix.Translation(Vector((-0.27, y, 0.92))) @ Matrix.Diagonal((0.018, 0.018, 0.018, 1))
        brass.mesh(*ico(0), lin(BRASS_HI), bm)


def side_table(cx, cy):
    marble, brass = A('marble'), A('brass')
    Mx = Matrix.Translation(Vector((cx, cy, FZ)))
    brass.lathe([(0.2, 0.0), (0.2, 0.03), (0.04, 0.08), (0.04, 0.55), (0.07, 0.6)], 12, lin(BRASS), M=Mx, smooth=True)
    marble.lathe([(0.0001, 0.62), (0.34, 0.62), (0.34, 0.6), (0.3, 0.58)], 20, bake(Vector((0, 0, 1)), WHITE_C, 0.85), M=Mx, smooth=False)
    oface(marble, [Mx @ Vector((0.34 * math.cos(2 * math.pi * k / 20), 0.34 * math.sin(2 * math.pi * k / 20), 0.62)) for k in range(20)], WHITE_C, (0, 0, 1),
          [(0.5 + 0.5 * math.cos(2 * math.pi * k / 20), 0.5 + 0.5 * math.sin(2 * math.pi * k / 20)) for k in range(20)])


def standing_lamp(cx, cy):
    brass, shd, glow = A('brass'), A('shade'), A('glow')
    Mx = Matrix.Translation(Vector((cx, cy, FZ)))
    brass.lathe([(0.26, 0.0), (0.26, 0.05), (0.16, 0.12), (0.05, 0.2), (0.025, 0.26), (0.025, 1.55), (0.04, 1.62), (0.04, 1.62)], 14, lin(BRASS), M=Mx, smooth=True)
    # pantalla de tela cálida (tambor abierto; se ve por dentro) con su bombilla
    sh = Acc()
    sh.lathe([(0.3, 1.62), (0.2, 1.62 + 0.42)], 18, lin(0xffd29a), M=Mx, smooth=True)
    _merge(shd, sh)
    brass.lathe([(0.2, 2.04), (0.2, 2.06), (0.03, 2.06)], 18, lin(BRASS), M=Mx, smooth=False)
    bulb = A('bulb')
    bulb.mesh(*ico(1), lin(0xfff0d0), Mx @ Matrix.Translation(Vector((0, 0, 1.84))) @ Matrix.Diagonal((0.08, 0.08, 0.1, 1)))
    # charco de luz sobre la moqueta
    hh = 3.0
    pts = [(cx - hh, cy - hh, FZ + 0.015), (cx + hh, cy - hh, FZ + 0.015), (cx + hh, cy + hh, FZ + 0.015), (cx - hh, cy + hh, FZ + 0.015)]
    oface(glow, pts, (*lin(WARM)[:3], 1.0), (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])
    glow.c[-1] = [(*lin(WARM)[:3], 0.36)] * 4


LAMP_SPOTS = []


def build_lounge(L):
    for sx in (-1, 1):
        for y in (-14.0, 14.0):
            cx = sx * 11.6
            yaw = math.pi if sx < 0 else 0.0
            # dos sillones frente a frente y mesita en medio, lámpara detrás
            armchair(cx, y - 1.5, math.pi / 2 if True else 0)  # mira hacia +y
            armchair(cx, y + 1.5, -math.pi / 2)
            side_table(cx, y)
            standing_lamp(sx * 12.7, y + 2.6)
            standing_lamp(sx * 12.7, y - 2.6)
            LAMP_SPOTS.append((sx * 12.7, y + 2.6))
            LAMP_SPOTS.append((sx * 12.7, y - 2.6))


# =====================================================================================================================
# Rótulos de las franjas
# =====================================================================================================================
def build_signs(L):
    brass, sg = A('brass'), A('sign')
    # (fila del atlas, y del centro de la franja)
    spots = [(0, -20.4), (1, -11.6), (2, 2.0), (3, 15.6)]
    for sx in (-1, 1):
        x = sx * 10.2
        for row, y in spots:
            # dos postes de latón y panel doble cara
            zb, zt = FZ, 0.55 + 0.9
            for dy in (-0.9, 0.9):
                brass.lathe([(0.07, zb), (0.07, zb + 0.06), (0.03, zb + 0.1), (0.03, zt), (0.03, zt)], 10, lin(BRASS), M=Matrix.Translation(Vector((x, y + dy, 0))), smooth=True)
            u0, v0, u1, v1 = SIGN_RECT[row]
            toward = Vector((-sx, 0, 0))
            for off, flip in ((0.0, False),):
                pts = [(x, y - 1.15, 0.55), (x, y + 1.15, 0.55), (x, y + 1.15, 1.35), (x, y - 1.15, 1.35)]
                oface(sg, pts, WHITE_C, toward, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)] if sx < 0 else [(u1, v0), (u0, v0), (u0, v1), (u1, v1)])
            # marco de latón
            for (y0, y1, z0, z1) in ((y - 1.2, y + 1.2, 1.35, 1.4), (y - 1.2, y + 1.2, 0.5, 0.55), (y - 1.2, y - 1.15, 0.55, 1.35), (y + 1.15, y + 1.2, 0.55, 1.35)):
                v, f = box(x - 0.03, x + 0.03, y0, y1, z0, z1)
                brass.mesh(v, f, lin(BRASS))


# =====================================================================================================================
# La rueda de ruleta (un showpiece en el fondo del 36) y la barra
# =====================================================================================================================
def build_wheel(L):
    cx, cy = 0.0, 29.3
    wood, brass, pockets, dig = A('wood'), A('brass'), A('pockets'), A('digits')
    # plataforma y cuerpo (fijos)
    wood.lathe([(2.6, FZ), (2.6, -0.45), (2.35, -0.4), (2.3, -0.1), (2.05, 0.05)], 36, bake(Vector((0, 0, 1)), WHITE_C, 0.85), M=Matrix.Translation(Vector((cx, cy, 0))), smooth=True)
    brass.lathe([(2.65, FZ), (2.65, FZ + 0.12), (2.6, FZ + 0.12), (2.62, FZ + 0.12)], 36, lin(BRASS), M=Matrix.Translation(Vector((cx, cy, 0))), smooth=False)
    brass.lathe([(2.4, -0.46), (2.42, -0.4), (2.36, -0.38), (2.36, -0.46), (2.4, -0.46)], 36, lin(BRASS), M=Matrix.Translation(Vector((cx, cy, 0))), smooth=False)
    # aro de latón del borde y pista de la bola (madera lacada oscura inclinada)
    brass.lathe([(2.1, 0.0), (2.14, 0.06), (2.08, 0.16), (1.98, 0.14), (1.98, 0.04)], 36, lin(BRASS_HI), M=Matrix.Translation(Vector((cx, cy, 0))), smooth=True)
    wood.lathe([(1.98, 0.1), (1.7, 0.0), (1.42, -0.1)], 36, shade(WHITE_C, 0.9), M=Matrix.Translation(Vector((cx, cy, 0))), smooth=True)
    # ---- el rotor (anim_spin_wheel): eje Z local; se monta con el eje rotado (el motor gira sobre su Z local) ----
    rot = Matrix.Rotation(-math.pi / 2, 4, 'X')  # el Z local del nodo = arriba del mundo
    inv = rot.inverted()
    center = Vector((cx, cy, 0.0))
    # geometría del rotor en coordenadas de mundo, centrada en el origen del rotor (se desplaza luego)
    rw, rb, rp, rd = Acc(), Acc(), Acc(), Acc()
    rw.lathe([(1.42, -0.1), (1.2, -0.08), (1.2, -0.02), (0.62, -0.02), (0.62, -0.02)], 36, lin(0x2a0f08), smooth=False)
    # anillo de números (madera oscura) con los números en oro
    # bolsillos: 37 cuñas entre r 0.62 y 1.2
    order = L.wheel_order
    n = len(order)
    colmap = {'red': lin(RED), 'black': lin(0x15110f), 'green': lin(GREEN)}
    cell_col = {c['n']: c['color'] for c in L.cells}
    for i, num in enumerate(order):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        r0, r1 = 0.62, 1.2
        z0, z1 = -0.0, -0.045
        pts = [(r0 * math.cos(a0), r0 * math.sin(a0), z0), (r1 * math.cos(a0), r1 * math.sin(a0), z1), (r1 * math.cos(a1), r1 * math.sin(a1), z1), (r0 * math.cos(a1), r0 * math.sin(a1), z0)]
        oface(rp, pts, colmap[cell_col[num]], (0, 0, 1))
        # separador de latón (tira estrecha en el borde de la cuña)
        fp = [(0.62 * math.cos(a0 - 0.012), 0.62 * math.sin(a0 - 0.012), 0.012), (0.62 * math.cos(a0 + 0.012), 0.62 * math.sin(a0 + 0.012), 0.012), (1.2 * math.cos(a0 + 0.012), 1.2 * math.sin(a0 + 0.012), -0.033), (1.2 * math.cos(a0 - 0.012), 1.2 * math.sin(a0 - 0.012), -0.033)]
        oface(rb, fp, lin(BRASS_HI), (0, 0, 1))
        # número en oro, sobre el anillo exterior, de pie hacia dentro
        am = (a0 + a1) / 2
        rr = 1.31
        px, py = rr * math.cos(am), rr * math.sin(am)
        h = 0.095
        ux, uy = math.cos(am), math.sin(am)       # hacia fuera
        vx, vy = -math.sin(am), math.cos(am)      # tangente
        u0, v0, u1, v1 = DIG_RECT[num]
        q = [(px - ux * h - vx * h, py - uy * h - vy * h, -0.07), (px - ux * h + vx * h, py - uy * h + vy * h, -0.07), (px + ux * h + vx * h, py + uy * h + vy * h, -0.07), (px + ux * h - vx * h, py + uy * h - vy * h, -0.07)]
        oface(rd, q, lin(BRASS_HI), (0, 0, 1), [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    # cono central y torreta
    rw.lathe([(0.62, -0.02), (0.55, 0.0), (0.3, 0.13), (0.12, 0.2)], 24, lin(0x3a160c), smooth=True)
    rb.lathe([(0.12, 0.2), (0.14, 0.22), (0.07, 0.3), (0.05, 0.55), (0.05, 0.62)], 14, lin(BRASS), smooth=True)
    rb.lathe([(0.1, 0.55), (0.13, 0.6), (0.07, 0.68), (0.0001, 0.72)], 12, lin(BRASS_HI), smooth=True)
    for k in range(4):
        a = math.pi / 2 * k
        _tube(rb, Vector((0, 0, 0.5)), Vector((0.55 * math.cos(a), 0.55 * math.sin(a), 0.42)), 0.018, lin(BRASS_HI))
        rb.mesh(*ico(1), lin(BRASS_HI), Matrix.Translation(Vector((0.55 * math.cos(a), 0.55 * math.sin(a), 0.42))) @ Matrix.Diagonal((0.04, 0.04, 0.04, 1)))
    # la bola
    ba = 2 * math.pi * 11.5 / n
    rb.mesh(*ico(1), lin(0xf8f6f0), Matrix.Translation(Vector((1.0 * math.cos(ba), 1.0 * math.sin(ba), 0.0))) @ Matrix.Diagonal((0.05, 0.05, 0.05, 1)))
    # empaquetado: rotor como padre (vacío) con los hijos con los vértices en el espacio rotado
    parent = bpy.data.objects.new('anim_spin_wheel', None)
    COLL.objects.link(parent)
    parent.parent = ROOT_OB
    parent.matrix_world = Matrix.Translation(Vector((cx, cy, 0.0))) @ rot
    for acc, name, key in ((rw, 'nocast_wheel_wood', 'wood'), (rb, 'nocast_wheel_brass', 'brass'), (rp, 'nocast_wheel_pockets', 'pockets'), (rd, 'nocast_wheel_digits', 'digits')):
        acc.build(name, M[key], parent=parent, xform=inv)


def build_bar(L):
    """Barra al fondo (pared del 36): mueble con estantes de botellas iluminadas, mostrador de caoba con cuero y latón."""
    wood, brass, leather, bottle, bulb = A('wood'), A('brass'), A('leather'), A('bottle'), A('bulb')
    w = WALLS['N']
    F = frame_matrix(w['t'], w['n'], w['o'])
    rng = random.Random(11)
    # mueble trasero
    lbox(wood, F, -8.5, 8.5, 0.0, 0.7, FZ, FZ + 1.1, lambda nr, ct: bake(nr, WHITE_C, 0.75), uvscale=(0.5, 0.5), skip=('back',))
    lbox(wood, F, -8.5, 8.5, 0.0, 0.3, FZ + 1.1, FZ + 4.4, lambda nr, ct: bake(nr, WHITE_C, 0.7), uvscale=(0.5, 0.5), skip=('back', 'front'))
    lbox(brass, F, -8.5, 8.5, 0.0, 0.8, FZ + 1.1, FZ + 1.16, lin(BRASS), skip=('back',))
    lbox(wood, F, -8.6, 8.6, 0.0, 0.78, FZ + 4.4, FZ + 4.7, lambda nr, ct: bake(nr, WHITE_C, 0.8), uvscale=(0.5, 0.5), skip=('back',))
    # estantes con botellas
    cols_b = [0xc47a1a, 0x2a6a2a, 0xd8d4c8, 0x1a3a8a, 0x8a1a1a, 0xe0b040, 0x3a8a6a]
    for sz in (FZ + 1.95, FZ + 2.8, FZ + 3.65):
        lbox(wood, F, -8.4, 8.4, 0.05, 0.5, sz, sz + 0.05, lambda nr, ct: bake(nr, WHITE_C, 0.8), uvscale=(0.5, 0.5), skip=('back',))
        # tira de luz bajo cada estante
        lbox(bulb, F, -8.3, 8.3, 0.08, 0.14, sz - 0.03, sz, lin(0xffd9a0), skip=('back',))
        s = -8.2
        while s < 8.2:
            r = 0.05 + rng.random() * 0.025
            hgt = 0.3 + rng.random() * 0.18
            c = lin(rng.choice(cols_b))
            v, f = _prism(8, r, r, hgt, 0, 0, 0)
            Mb = F @ Matrix.Translation(Vector((s, 0.26, sz + 0.05)))
            bottle.mesh(v, f, lambda i, ct, nr, pts: shade(c, 0.9 + 0.2 * max(0.0, nr.z)), Mb)
            # cuello
            v2, f2 = _prism(6, r * 0.38, r * 0.3, hgt * 0.35, 0, 0, hgt)
            bottle.mesh(v2, f2, lambda i, ct, nr, pts: shade(c, 0.9), Mb)
            s += 0.22 + rng.random() * 0.1
    # mostrador
    lbox(wood, F, -7.0, 7.0, 1.7, 2.7, FZ, FZ + 1.05, lambda nr, ct: bake(nr, WHITE_C, 0.7), uvscale=(0.5, 0.5), skip=('back',))
    lbox(leather, F, -7.0, 7.0, 2.7 - 0.02, 2.72, FZ + 0.25, FZ + 0.95, lambda nr, ct: bake(nr, WHITE_C, 0.8), uvscale=(1.0, 1.0), skip=('back',))
    lbox(wood, F, -7.2, 7.2, 1.55, 2.95, FZ + 1.05, FZ + 1.13, lambda nr, ct: bake(nr, WHITE_C, 0.9), uvscale=(0.5, 0.5), skip=('back',))
    lbox(brass, F, -7.0, 7.0, 2.72, 2.78, FZ + 0.05, FZ + 0.12, lin(BRASS), skip=('back',))  # barra para los pies
    # taburetes de barra
    for i in range(7):
        s = -6.0 + 2.0 * i
        stool = F @ Matrix.Translation(Vector((s, 3.4, FZ)))
        brass.lathe([(0.24, 0.0), (0.24, 0.03), (0.05, 0.06), (0.04, 0.7), (0.04, 0.75)], 10, lin(BRASS), M=stool, smooth=True)
        leather.lathe([(0.0001, 0.84), (0.21, 0.82), (0.22, 0.76), (0.2, 0.7)], 14, WHITE_C, M=stool, smooth=True)
        oface(leather, [stool @ Vector((0.21 * math.cos(2 * math.pi * k / 14), 0.21 * math.sin(2 * math.pi * k / 14), 0.84)) for k in range(14)], WHITE_C, (0, 0, 1), [(0.5 + 0.4 * math.cos(2 * math.pi * k / 14), 0.5 + 0.4 * math.sin(2 * math.pi * k / 14)) for k in range(14)])


# =====================================================================================================================
def build_all(L):
    build_felt(L)
    build_table(L)
    build_carpet(L)
    build_walls(L)
    build_doors(L)
    build_paintings(L)
    build_sconces(L)
    build_ceiling(L)
    build_chandeliers(L)
    build_columns(L)
    build_slots(L)
    build_lounge(L)
    build_signs(L)
    build_wheel(L)
    build_bar(L)
    # volcado de las mallas acumuladas (un nodo por material)
    names = {
        'lines': 'nocast_floor_lines', 'digits': 'nocast_floor_digits', 'carpet': 'nocast_carpet', 'wallpaper': 'nocast_wallpaper',
        'wood': 'nocast_wood', 'marble': 'nocast_marble', 'leather': 'nocast_leather', 'brass': 'nocast_brass',
        'plaster': 'nocast_plaster', 'dark': 'nocast_dark', 'bulb': 'nocast_bulbs', 'shade': 'nocast_shades',
        'glass': 'nocast_crystal', 'slot_body': 'nocast_slot_body', 'slot_led': 'nocast_slot_led', 'slot_screen': 'nocast_slot_screens',
        'sign': 'nocast_signs', 'glow': 'nocast_glow', 'paint0': 'nocast_paint0', 'paint1': 'nocast_paint1', 'paint2': 'nocast_paint2',
        'bottle': 'nocast_bottles',
    }
    for key, acc in ACC.items():
        if not len(acc):
            continue
        ob = acc.build(names[key], M[key])
        # las capas planas del paño van en `nocast_floor_*`: el motor las separa a milímetros (z-fighting)
    return ACC


# ---------- exportación ----------
def pack_glb(path):
    """Aligera el glb sin WebAssembly: normales a BYTE (KHR_mesh_quantization) y colores a UNSIGNED_BYTE."""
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
    for m in j.get('materials', []):
        if m.get('name') in ('casino_glow',):
            m['alphaMode'] = 'BLEND'
        elif m.get('name') in ('casino_digits',):
            m['alphaMode'] = 'BLEND'
    for key in ('extensionsUsed', 'extensionsRequired'):
        j[key] = sorted(set(j.get(key, [])) | {'KHR_mesh_quantization'})
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, total))
        fh.write(struct.pack('<I4s', len(js), b'JSON') + js)
        fh.write(struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out))


# ---------- comprobaciones con Cycles ----------
def setup_gpu(sc):
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                devs = [d for d in prefs.devices if d.type == kind]
                if devs:
                    for d in prefs.devices:
                        d.use = d.type == kind
                    sc.cycles.device = 'GPU'
                    return
            except Exception:
                continue
    except Exception:
        pass
    sc.cycles.device = 'CPU'


def render_checks(L, outdir, only='', gpu=False):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.render.image_settings.file_format = 'PNG'
    if gpu:
        setup_gpu(sc)
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.015, 0.012, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    # luz de relleno cálida desde el techo (las lámparas del glb son emisivos, que Cycles sí ilumina)
    cam_data = bpy.data.cameras.new('cam')
    cam = bpy.data.objects.new('cam', cam_data)
    bpy.context.scene.collection.objects.link(cam)
    sc.camera = cam
    shots = {
        'aerial': ((0.0, -33.0, 6.2), (0.0, 6.0, 0.5), 38),
        'table': ((-2.5, -24.5, 1.5), (0.0, 6.0, 0.2), 46),
        'wheel': ((0.0, 17.0, 1.3), (0.0, 29.0, 0.0), 40),
        'lounge': ((8.0, -4.0, 1.6), (13.5, 12.0, 0.8), 40),
        'slots': ((9.0, 20.0, 1.5), (19.0, 24.0, 1.0), 42),
        'ceiling': ((0.0, -30.0, 2.0), (0.0, 0.0, 6.0), 55),
    }
    wanted = [s for s in only.split(',') if s] or list(shots)
    paths = []
    for name in wanted:
        if name not in shots:
            continue
        loc, look, fov = shots[name]
        cam.location = loc
        d = Vector(look) - Vector(loc)
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        cam_data.angle = math.radians(fov)
        p = os.path.join(outdir, f'casino_{name}.png')
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        paths.append(p)
    return paths


def main():
    global TMP
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'casino-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'casino.blend'))
    ap.add_argument('--render', default='')
    ap.add_argument('--only-render', default='')
    ap.add_argument('--gpu', action='store_true')
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    TMP = a.tmp
    os.makedirs(TMP, exist_ok=True)
    with open(a.layout, encoding='utf-8') as fh:
        L = Layout(json.load(fh))
    reset()
    setup_materials()
    build_all(L)
    tris = sum(v for v in STATS.values())
    for k, v in sorted(STATS.items(), key=lambda kv: -kv[1])[:20]:
        print('  ', k, v)
    print(f'triangulos: {tris}  nodos: {len(STATS)}')
    os.makedirs(os.path.dirname(a.glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_lights=False, export_cameras=False,
        export_draco_mesh_compression_enable=False, export_extras=False, export_image_format='AUTO', export_tangents=False,
    )
    pack_glb(a.glb)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
    print('glb', a.glb, os.path.getsize(a.glb))
    if a.render:
        os.makedirs(a.render, exist_ok=True)
        for p in render_checks(L, a.render, only=a.only_render, gpu=a.gpu):
            print('render', p)


if __name__ == '__main__':
    main()
