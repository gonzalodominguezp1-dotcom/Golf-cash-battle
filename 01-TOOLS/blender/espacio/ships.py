# Naves espaciales del hoyo 22 «La Estación Orbital» (agente NAVES). Diseños ORIGINALES de estética space-opera:
# casco con paneles, «greebles», tuberías, toberas encendidas, cabinas, torretas, luces de posición y metal gastado.
#
# Lo importa build_espacio.py. Cada make_* crea una nave en el origen con el morro hacia +Y de Blender y devuelve un
# EMPTY raíz con la malla (multimaterial) y sus estelas como hijos. populate_traffic() reparte una flota alrededor de
# la estación con los nodos `anim_orbit*`, `anim_fly*` y `anim_bob*` que anima el motor (courseModel.js).
#
# Presupuesto: ≤ 50k triángulos y ≤ ~0,6 MB de texturas para todo el módulo. Las mallas se cachean por (tipo, semilla,
# opciones): dos naves iguales comparten malla (duplicado enlazado, una sola malla en el glb). Las texturas (paneles,
# su relieve, ventanas, estela) son pequeñas, se hornean una vez con numpy y las usan todas las naves; cada material
# solo cambia el tinte (factor de color) sobre la misma imagen. UV por proyección de caja en metros (densidad por nave).
#
# Reglas que se cuidan: normales hacia fuera (recalculadas por pieza conexa) y caras traseras ocultas; nada de capas
# planas superpuestas (las estelas son un solo cono abierto por tobera, sin planos cruzados: ver
# 02-DOCS/wiki/harness/capas-planas-parpadeo.md); materiales Principled exportables a glTF.
import math
import os
import random
import tempfile

import bpy  # antes que bmesh/mathutils
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

TEX_DIR = os.path.join(tempfile.gettempdir(), 'naves_tex')

# ---------------------------------------------------------------------------------------------------------------------
# texturas horneadas (numpy, tileables)
# ---------------------------------------------------------------------------------------------------------------------


def _periodic_noise(rng, n, scale, aniso=(1.0, 1.0)):
    """Ruido tileable n×n con detalle de tamaño ~`scale` px (filtro gaussiano en frecuencia). Media 0, desviación 1."""
    w = rng.standard_normal((n, n))
    fy = np.fft.fftfreq(n)[:, None] * aniso[1]
    fx = np.fft.fftfreq(n)[None, :] * aniso[0]
    filt = np.exp(-((fx ** 2 + fy ** 2) * (scale ** 2)) * 2.0)
    r = np.real(np.fft.ifft2(np.fft.fft2(w) * filt))
    r -= r.mean()
    return r / (r.std() + 1e-9)


def _save_image(name, arr, fmt='JPEG', srgb=True, quality=82):
    """arr (alto, ancho, 3|4) en 0..1 con la fila 0 ARRIBA. Se guarda, se empaqueta y entra tal cual en el glb."""
    img = bpy.data.images.get(name)
    if img is not None:
        return img
    os.makedirs(TEX_DIR, exist_ok=True)
    arr = np.clip(arr, 0.0, 1.0)
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones(arr.shape[:2] + (1,))], axis=2)
    arr = np.flipud(arr)
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=(fmt == 'PNG'), is_data=not srgb)
    if not srgb:
        img.colorspace_settings.name = 'Non-Color'  # antes de los píxeles: cambiarlo después los borra
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    ext = 'jpg' if fmt == 'JPEG' else 'png'
    path = os.path.join(TEX_DIR, f'{name}.{ext}')
    img.filepath_raw = path
    img.file_format = fmt
    sc = bpy.context.scene
    old = sc.render.image_settings.quality
    sc.render.image_settings.quality = quality
    img.save()
    sc.render.image_settings.quality = old
    img.pack()
    return img


def _panel_maps(n=512, seed=7):
    """Planchas de casco: color (gris neutro que tiñe el material) y altura. Rejilla de 16 px partida a lo loco en
    paneles; cada panel con su tono, algunos hundidos o con rejillas; juntas oscuras, remaches, suciedad y chorretones."""
    rng = np.random.default_rng(seed)
    pr = random.Random(seed)
    g = 16
    cells = n // g
    tone = np.zeros((n, n))
    height = np.zeros((n, n))
    seam = np.zeros((n, n))
    detail = np.zeros((n, n))

    rects = []

    def split(x0, y0, x1, y1, depth):
        w, h = x1 - x0, y1 - y0
        if depth > 0 and (w * h > 6 or (w * h > 2 and pr.random() < 0.55)) and (w > 1 or h > 1):
            if (w >= h and w > 1) or h == 1:
                c = pr.randint(x0 + 1, x1 - 1)
                split(x0, y0, c, y1, depth - 1)
                split(c, y0, x1, y1, depth - 1)
            else:
                c = pr.randint(y0 + 1, y1 - 1)
                split(x0, y0, x1, c, depth - 1)
                split(x0, c, x1, y1, depth - 1)
        else:
            rects.append((x0, y0, x1, y1))
    split(0, 0, cells, cells, 9)

    yy, xx = np.mgrid[0:n, 0:n]
    for (x0, y0, x1, y1) in rects:
        X0, Y0, X1, Y1 = x0 * g, y0 * g, x1 * g, y1 * g
        sl = (slice(Y0, Y1), slice(X0, X1))
        tone[sl] = rng.normal(0.0, 0.11)
        kind = pr.random()
        area = (x1 - x0) * (y1 - y0)
        if kind < 0.18:
            height[sl] = -0.35  # panel hundido
        elif kind < 0.30:
            height[sl] = 0.25  # placa añadida
        if area <= 3 and pr.random() < 0.45:
            # rejilla de ventilación: listones finos
            ph = (yy[sl] - Y0) % 6
            vent = (ph < 3).astype(float)
            m = (xx[sl] > X0 + 3) & (xx[sl] < X1 - 3) & (yy[sl] > Y0 + 3) & (yy[sl] < Y1 - 3)
            height[sl] = np.where(m, -0.5 + 0.4 * vent, height[sl])
            detail[sl] = np.where(m, -0.25 * (1 - vent), detail[sl])
        # juntas (2 px en el borde superior e izquierdo: las del vecino cierran el resto; con el tileado casa)
        seam[Y0:Y0 + 2, X0:X1] = 1.0
        seam[Y0:Y1, X0:X0 + 2] = 1.0
        # remaches a lo largo de algunos bordes
        if pr.random() < 0.5:
            for x in range(X0 + 5, X1 - 3, 7):
                detail[Y0 + 4:Y0 + 6, x:x + 2] += 0.6
                height[Y0 + 4:Y0 + 6, x:x + 2] += 0.4
        if pr.random() < 0.3:
            for y in range(Y0 + 5, Y1 - 3, 7):
                detail[y:y + 2, X0 + 4:X0 + 6] += 0.6
                height[y:y + 2, X0 + 4:X0 + 6] += 0.4
    # suciedad y desgaste
    grime = _periodic_noise(rng, n, 40)
    fine = _periodic_noise(rng, n, 4)
    streak = _periodic_noise(rng, n, 10, aniso=(1.0, 0.08))  # chorretones verticales (V = altura en los costados)
    scorch = np.clip(_periodic_noise(rng, n, 50) - 1.8, 0, None)
    # borde gastado: más claro junto a las juntas
    edge = np.zeros((n, n))
    for s in (1, 2, 3):
        edge = np.maximum(edge, np.roll(seam, s, 0) * (1 - s / 4))
        edge = np.maximum(edge, np.roll(seam, s, 1) * (1 - s / 4))
    edge *= (1 - seam)
    wear = np.clip(fine * 0.5 + 0.3, 0, 1) * edge

    base = 0.62 + tone + 0.035 * fine
    base *= 1.0 - 0.07 * np.clip(grime, 0, None)
    base *= 1.0 - 0.08 * np.clip(streak - 0.5, 0, None)
    base *= 1.0 - 0.35 * np.clip(scorch, 0, 1)
    base += 0.10 * wear + 0.12 * np.clip(detail, 0, None) + 0.18 * np.clip(detail, None, 0)
    base = np.where(seam > 0, base * 0.3, base)
    base = np.clip(base, 0.04, 1.0)
    # un pelín de color: suciedad cálida, gris frío en lo limpio
    col = np.stack([base * (1.0 + 0.04 * grime.clip(0)), base, base * (1.02 - 0.05 * grime.clip(0))], axis=2)

    h = height - seam * 0.8 + 0.06 * fine
    return col, h


def _normal_from_height(h, k=2.0):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * k
    nz = np.ones_like(h)
    # fila 0 arriba: V crece hacia abajo en el array → el signo de Y se invierte
    nrm = np.stack([-dx, dy, nz], axis=2)
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    return nrm * 0.5 + 0.5


def _window_maps(n=256, seed=11):
    """Banda de ventanas: fondo de casco oscuro con filas de ventanitas (color) y solo las encendidas (emisión)."""
    rng = np.random.default_rng(seed)
    pr = random.Random(seed)
    col = np.zeros((n, n, 3))
    emit = np.zeros((n, n, 3))
    fine = _periodic_noise(rng, n, 3)
    base = 0.16 + 0.015 * fine
    col[:] = base[..., None]
    rows = 8
    rh = n // rows
    for r in range(rows):
        y0 = r * rh
        col[y0:y0 + 2] *= 0.45  # junta entre cubiertas
        col[y0 + rh - 5:y0 + rh - 3] *= 1.25  # cornisa clara
        x = 0
        lit_run = pr.random() < 0.8
        while x < n:
            if pr.random() < 0.08:
                lit_run = not lit_run
            ww = 4
            wy = y0 + rh // 2 - 2
            if lit_run and pr.random() < 0.9:
                t = pr.random()
                c = (1.0, 0.82, 0.55) if t < 0.6 else ((0.75, 0.88, 1.0) if t < 0.9 else (1.0, 0.6, 0.35))
                k = 0.6 + 0.4 * pr.random()
                emit[wy:wy + 4, x + 1:x + 1 + ww] = [ci * k for ci in c]
                col[wy:wy + 4, x + 1:x + 1 + ww] = [0.35 + 0.65 * ci * k for ci in c]
            else:
                col[wy:wy + 4, x + 1:x + 1 + ww] = 0.05
            x += 8
    return col, emit


def _trail_map(w=16, h=64):
    """Estela: degradado a lo largo de V (0 = tobera, brillante y opaco; 1 = cola, transparente). PNG con alfa."""
    v = (np.arange(h)[:, None] + 0.5) / h  # fila 0 arriba = cola
    v = 1.0 - v  # 0 en la fila de abajo (tobera)
    v = np.repeat(v, w, axis=1)
    core = np.clip(1.0 - v * 2.2, 0, 1)
    a = (1.0 - v) ** 2.2 * 0.85
    r = 0.45 + 0.55 * core
    g = 0.70 + 0.30 * core
    b = np.ones_like(v)
    return np.stack([r, g, b, a], axis=2)


_TEX = {}


def textures():
    """Imágenes compartidas por todas las naves (se crean una vez)."""
    if _TEX and all(i.name in bpy.data.images for i in _TEX.values()):
        return _TEX
    col, h = _panel_maps()
    _TEX['panel'] = _save_image('nave_paneles', col, 'JPEG', quality=80)
    _TEX['panel_n'] = _save_image('nave_paneles_n', _normal_from_height(h, 1.6), 'JPEG', srgb=False, quality=82)
    wc, we = _window_maps()
    _TEX['win'] = _save_image('nave_ventanas', wc, 'JPEG', quality=85)
    _TEX['win_e'] = _save_image('nave_ventanas_luz', we, 'JPEG', quality=85)
    _TEX['trail'] = _save_image('nave_estela', _trail_map(), 'PNG')
    return _TEX


# ---------------------------------------------------------------------------------------------------------------------
# materiales (Principled, exportables a glTF: imagen × tinte, mapa de normales, emisión)
# ---------------------------------------------------------------------------------------------------------------------

def _srgb(c):
    def ch(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch(((c >> 16) & 255) / 255), ch(((c >> 8) & 255) / 255), ch((c & 255) / 255), 1.0)


# clave: (tinte, metálico, rugosidad, imagen, normal, emisión (color, fuerza) o None, imagen de emisión)
MAT_SPECS = {
    'hull': (0xe4ded0, 0.2, 0.55, 'panel', True, None, None),
    'dark': (0x4a4f56, 0.35, 0.5, 'panel', True, None, None),
    'accent': (0xa8432a, 0.2, 0.55, 'panel', True, None, None),
    'accent2': (0xc8a03c, 0.2, 0.5, 'panel', True, None, None),
    'blue': (0x4a6788, 0.25, 0.5, 'panel', True, None, None),
    'greeble': (0x8c8f92, 0.45, 0.45, 'panel', True, None, None),
    'cont_a': (0xc56a28, 0.3, 0.6, 'panel', True, None, None),
    'cont_b': (0x3f6f8f, 0.3, 0.6, 'panel', True, None, None),
    'cont_c': (0xb8b4a8, 0.3, 0.6, 'panel', True, None, None),
    'cont_d': (0x5d7a3c, 0.3, 0.6, 'panel', True, None, None),
    'window': (0xffffff, 0.3, 0.4, 'win', False, (0xffffff, 12.0), 'win_e'),
    'glass': (0x081219, 0.3, 0.04, None, False, (0x1f5a70, 0.15), None),
    'engine': (0x9fd4ff, 0.0, 0.3, None, False, (0x8fd0ff, 60.0), None),
    'engine_hot': (0xffd9a0, 0.0, 0.3, None, False, (0xffb86a, 50.0), None),
    'hangar': (0xffc890, 0.0, 0.5, None, False, (0xffb870, 3.0), None),
    'light_r': (0xff2a1a, 0.0, 0.3, None, False, (0xff2a1a, 25.0), None),
    'light_g': (0x2aff5a, 0.0, 0.3, None, False, (0x2aff5a, 25.0), None),
    'light_w': (0xffffff, 0.0, 0.3, None, False, (0xf2f6ff, 25.0), None),
    'inner': (0x16181a, 0.6, 0.6, 'panel', True, None, None),
}


def material(key):
    name = 'nave_' + key
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    tint, metal, rough, img, nrm, emit, emit_img = MAT_SPECS[key]
    tex = textures()
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    if img:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = tex[img]
        t.location = (-700, 300)
        if tint != 0xffffff:
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1.0
            mix.inputs[7].default_value = _srgb(tint)
            nt.links.new(t.outputs['Color'], mix.inputs[6])
            nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
        else:
            nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = _srgb(tint)
    if nrm:
        tn = nt.nodes.new('ShaderNodeTexImage')
        tn.image = tex['panel_n']
        tn.location = (-700, -100)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = 1.0
        nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if emit:
        ec, es = emit
        if emit_img:
            te = nt.nodes.new('ShaderNodeTexImage')
            te.image = tex[emit_img]
            te.location = (-700, -400)
            nt.links.new(te.outputs['Color'], bsdf.inputs['Emission Color'])
        else:
            bsdf.inputs['Emission Color'].default_value = _srgb(ec)
        bsdf.inputs['Emission Strength'].default_value = es
    m.use_backface_culling = True
    return m


def trail_material(key='trail', tint=0x9fd4ff, strength=9.0):
    """Estela translúcida (mezcla con alfa en el glb), con la imagen de degradado como color, alfa y emisión."""
    name = 'nave_' + key
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = textures()['trail']
    t.extension = 'EXTEND'  # sin repetir: la cola (V = 1) no toma el borde opaco de la tobera (CLAMP_TO_EDGE en el glb)
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    mix.inputs[7].default_value = _srgb(tint)
    nt.links.new(t.outputs['Color'], mix.inputs[6])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    nt.links.new(mix.outputs[2], bsdf.inputs['Emission Color'])
    nt.links.new(t.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Emission Strength'].default_value = strength
    bsdf.inputs['Roughness'].default_value = 1.0
    if hasattr(m, 'surface_render_method'):
        m.surface_render_method = 'BLENDED'
    m.use_backface_culling = False
    return m


# ---------------------------------------------------------------------------------------------------------------------
# geometría: acumulador de piezas y primitivas
# ---------------------------------------------------------------------------------------------------------------------

def T(loc=(0, 0, 0), rot=(0, 0, 0), s=1.0):
    """Matriz traslación·rotación(XYZ, grados)·escala (escala uniforme o (sx, sy, sz))."""
    if isinstance(s, (int, float)):
        s = (s, s, s)
    S = Matrix.Diagonal((s[0], s[1], s[2], 1.0))
    R = Euler([math.radians(a) for a in rot], 'XYZ').to_matrix().to_4x4()
    return Matrix.Translation(loc) @ R @ S


def look_axis(p0, p1):
    """Matriz que lleva el eje +Y local de p0 a p1 (para cilindros y tubos entre dos puntos). Devuelve (M, largo)."""
    a, b = Vector(p0), Vector(p1)
    d = b - a
    L = d.length
    q = Vector((0, 1, 0)).rotation_difference(d.normalized())
    return Matrix.Translation(a) @ q.to_matrix().to_4x4(), L


class Acc:
    """Piezas (vértices propios, caras, material) que se juntan en una sola malla multimaterial."""

    def __init__(self, tile=4.0, win_tile=16.0):
        self.v, self.f, self.mat, self.uvo = [], [], [], []
        self.mats = []
        self.tile = tile
        self.win_tile = win_tile
        self.rng = random.Random(1)

    def mi(self, key):
        if key not in self.mats:
            self.mats.append(key)
        return self.mats.index(key)

    def add(self, verts, faces, mat='hull', M=None, mats=None):
        """mats: material por cara (lista paralela a faces) en lugar de uno solo."""
        base = len(self.v)
        M = M or Matrix.Identity(4)
        for p in verts:
            self.v.append(M @ Vector(p))
        off = (self.rng.random(), self.rng.random())
        for i, f in enumerate(faces):
            self.f.append(tuple(base + k for k in f))
            self.mat.append(self.mi(mats[i] if mats else mat))
            self.uvo.append(off)

    def mirror(self, fn, *a, **k):
        """Llama fn(acc, ...) dos veces: tal cual y reflejado en X."""
        n0v, n0f = len(self.v), len(self.f)
        fn(self, *a, **k)
        n1v, n1f = len(self.v), len(self.f)
        for i in range(n0v, n1v):
            p = self.v[i]
            self.v.append(Vector((-p.x, p.y, p.z)))
        d = n1v - n0v
        for i in range(n0f, n1f):
            self.f.append(tuple(k + d for k in reversed(self.f[i])))
            self.mat.append(self.mat[i])
            self.uvo.append(self.uvo[i])

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def build(self, name, coll, parent=None, sharp=35.0):
        me = bpy.data.meshes.new(name)
        bm = bmesh.new()
        bv = [bm.verts.new(p) for p in self.v]
        bm.verts.ensure_lookup_table()
        faces = []
        for f, mi, uo in zip(self.f, self.mat, self.uvo):
            try:
                bf = bm.faces.new([bv[k] for k in f])
            except ValueError:
                continue  # cara repetida
            bf.material_index = mi
            faces.append((bf, uo))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        uv = bm.loops.layers.uv.new('UVMap')
        win = self.mats.index('window') if 'window' in self.mats else -1
        for bf, uo in faces:
            n = bf.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            tile = self.win_tile if bf.material_index == win else self.tile
            for lp in bf.loops:
                p = lp.vert.co
                if ax == 0:
                    u, v = p.y * (1 if n.x > 0 else -1), p.z
                elif ax == 1:
                    u, v = p.x * (-1 if n.y > 0 else 1), p.z
                else:
                    u, v = p.x, p.y * (1 if n.z > 0 else -1)
                if bf.material_index == win:
                    lp[uv].uv = (u / tile, v / tile)
                else:
                    lp[uv].uv = (u / tile + uo[0], v / tile + uo[1])
        bm.to_mesh(me)
        bm.free()
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(sharp))
        for k in self.mats:
            me.materials.append(material(k))
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        ob.parent = parent
        return ob


def ring(shape, sx, sz, y, cx=0.0, cz=0.0):
    return [(cx + px * sx, y, cz + pz * sz) for px, pz in shape]


def circle(n, rot=0.0):
    return [(math.cos(rot + 2 * math.pi * k / n), math.sin(rot + 2 * math.pi * k / n)) for k in range(n)]


def poly_shape(pts):
    """Forma 2D (x, z) ordenada por ángulo (antihorario en XZ)."""
    return sorted(pts, key=lambda p: math.atan2(p[1], p[0]))


def chamfer_rect(c=0.25):
    """Rectángulo unidad con chaflanes (octógono): sección de casco de ciencia ficción."""
    return poly_shape([(1, 1 - c), (1 - c, 1), (-1 + c, 1), (-1, 1 - c), (-1, -1 + c), (-1 + c, -1), (1 - c, -1), (1, -1 + c)])


HEX = poly_shape([(1, 0.25), (0.55, 1), (-0.55, 1), (-1, 0.25), (-0.75, -0.8), (0.75, -0.8)])
HULL8 = poly_shape([(1, 0.15), (0.72, 0.8), (0.28, 1), (-0.28, 1), (-0.72, 0.8), (-1, 0.15), (-0.78, -0.62), (-0.3, -0.85), (0.3, -0.85), (0.78, -0.62)])
BOX = chamfer_rect(0.0001)


def loft(sections, cap0=True, cap1=True):
    """Superficie entre secciones (listas de puntos 3D con el mismo número) y tapas planas en los extremos."""
    v, f = [], []
    n = len(sections[0])
    for s in sections:
        v.extend(s)
    for i in range(len(sections) - 1):
        a, b = i * n, (i + 1) * n
        for k in range(n):
            k1 = (k + 1) % n
            f.append((a + k, b + k, b + k1, a + k1))
    if cap0:
        f.append(tuple(range(n)))
    if cap1:
        last = (len(sections) - 1) * n
        f.append(tuple(last + k for k in reversed(range(n))))
    return v, f


def hull(stations, shape=HULL8):
    """Casco a lo largo de Y: stations = [(y, medio_ancho, medio_alto, z_centro[, x_centro])]."""
    secs = [ring(shape, s[1], s[2], s[0], s[4] if len(s) > 4 else 0.0, s[3]) for s in stations]
    return loft(secs)


def cbox(sx, sy, sz, c=0.15):
    """Caja (medidas completas) centrada con aristas achaflanadas (bisel de una cara)."""
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    c = min(c, hx * 0.45, hy * 0.45, hz * 0.45)
    sh = chamfer_rect(c / min(hx, hz)) if c > 0 else BOX
    # chaflán también en los extremos (Y): secciones encogidas
    shp = [(px * hx, pz * hz) for px, pz in sh]
    shp_in = [(px * (hx - c) / hx if hx > 0 else 0, pz * (hz - c) / hz if hz > 0 else 0) for px, pz in shp]
    secs = [[(x, -hy, z) for x, z in shp_in], [(x, -hy + c, z) for x, z in shp],
            [(x, hy - c, z) for x, z in shp], [(x, hy, z) for x, z in shp_in]]
    return loft(secs)


def box(sx, sy, sz):
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    v = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz), (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)]
    return v, f


def cyl(r0, r1, L, n=12, cap0=True, cap1=True, rot=0.0):
    """Cilindro/cono a lo largo de +Y desde y=0 hasta y=L."""
    c = circle(n, rot)
    return loft([ring(c, r0, r0, 0.0), ring(c, r1, r1, L)], cap0, cap1)


def lathe(profile, n=16, cap0=False, cap1=False):
    """Revolución alrededor de Y: profile = [(r, y)]."""
    c = circle(n)
    return loft([ring(c, r, r, y) for r, y in profile], cap0, cap1)


def nozzle(acc, M, r, L, n=16, mat='dark', glow='engine'):
    """Tobera mirando a -Y: campana con borde, interior oscuro y núcleo encendido al fondo."""
    prof = [(r * 0.86, 0.0), (r, -0.15 * L), (r * 1.06, -L * 0.9), (r * 1.08, -L), (r * 0.94, -L), (r * 0.8, -L * 0.35)]
    v, f = lathe(prof, n)
    acc.add(v, f, mat, M)
    # núcleo: disco cerrado (tapa del interior) con un cono emisivo
    v, f = lathe([(r * 0.8, -L * 0.35), (r * 0.55, -L * 0.4), (0.0001, -L * 0.6)], n, cap0=True)
    acc.add(v, f, glow, M)


def ico(r, M=None):
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    k = r / math.sqrt(1 + t * t)
    v = [(a * k, b * k, c * k) for a, b, c in v]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    return v, f


def light(acc, p, r, mat):
    v, f = ico(r)
    acc.add(v, f, mat, Matrix.Translation(p))


def tube(acc, pts, r, n=6, mat='greeble'):
    """Tubería por una polilínea (tramos rectos con codos simples)."""
    for a, b in zip(pts, pts[1:]):
        M, L = look_axis(a, b)
        v, f = cyl(r, r, L + r, n)
        acc.add(v, f, mat, M @ Matrix.Translation((0, -r / 2, 0)))


def greebles(acc, rng, origin, ax_u, ax_v, normal, size_u, size_v, count, scale=1.0, mats=('greeble', 'dark', 'hull')):
    """Detalle mecánico en un parche rectangular: cajas achaflanadas, cilindros (tanques, válvulas) y rejillas.
    origin = esquina; ax_u, ax_v = direcciones del parche; normal = hacia fuera; tamaños en m; scale = tamaño típico."""
    o, U, V, N = Vector(origin), Vector(ax_u).normalized(), Vector(ax_v).normalized(), Vector(normal).normalized()
    basis = Matrix((U, N, V)).transposed().to_4x4()  # local X = U, Y = N (altura), Z = V
    for _ in range(count):
        u = rng.uniform(0, size_u)
        v = rng.uniform(0, size_v)
        p = o + U * u + V * v
        k = rng.random()
        mat = rng.choice(mats)
        s = scale * rng.uniform(0.4, 1.4)
        base = Matrix.Translation(p) @ basis
        if k < 0.6:
            w, d, h = s * rng.uniform(0.6, 2.4), s * rng.uniform(0.6, 2.4), s * rng.uniform(0.15, 0.7)
            v_, f_ = box(w, h * 2, d)
            acc.add(v_, f_, mat, base)
        elif k < 0.82:
            r = s * rng.uniform(0.2, 0.5)
            L = s * rng.uniform(0.8, 3.0)
            v_, f_ = cyl(r, r, L, 6, rot=math.pi / 6)
            acc.add(v_, f_, mat, base @ T((0, r * 0.6, -L / 2), (90, 0, 0)))
        else:
            r = s * rng.uniform(0.25, 0.6)
            h = s * rng.uniform(0.2, 0.9)
            v_, f_ = cyl(r, r * 0.8, h, 6, cap0=False)
            acc.add(v_, f_, mat, base @ T((0, -0.05 * s, 0)))


def turret(acc, M, s=1.0, mat='dark', barrels=2):
    """Torreta: base cilíndrica, cuerpo achaflanado y cañones hacia +Y."""
    v, f = cyl(1.1 * s, 0.95 * s, 0.45 * s, 8, cap0=False)
    acc.add(v, f, 'greeble', M @ T((0, 0, -0.1 * s), (-90, 0, 0)))
    v, f = cbox(1.5 * s, 1.7 * s, 0.75 * s, 0.2 * s)
    acc.add(v, f, mat, M @ T((0, -0.1 * s, 0.75 * s)))
    for b in range(barrels):
        x = (b - (barrels - 1) / 2) * 0.45 * s
        v, f = cyl(0.11 * s, 0.09 * s, 2.2 * s, 5, cap0=False, cap1=False)
        acc.add(v, f, 'greeble', M @ T((x, 0.6 * s, 0.75 * s)))
        v, f = cyl(0.16 * s, 0.16 * s, 0.3 * s, 5)
        acc.add(v, f, 'dark', M @ T((x, 2.6 * s, 0.75 * s)))


# ---------------------------------------------------------------------------------------------------------------------
# raíz, estelas y caché
# ---------------------------------------------------------------------------------------------------------------------

def _coll(coll):
    return coll or bpy.context.scene.collection


def _root(name, coll):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = 'ARROWS'
    _coll(coll).objects.link(ob)
    return ob


def _mesh_obj(key, name, acc_fn, coll, parent):
    """Malla cacheada por clave: la segunda nave igual comparte la malla (duplicado enlazado)."""
    me = bpy.data.meshes.get(key)
    if me is None:
        acc = acc_fn()
        ob = acc.build(key, _coll(coll), parent)
        ob.name = name
        return ob
    ob = bpy.data.objects.new(name, me)
    _coll(coll).objects.link(ob)
    ob.parent = parent
    return ob


def _trail_mesh(r, L, n=8):
    """Cono abierto de estela: base en y=0 (tobera), punta en y=-L. V = 0 en la tobera, 1 en la cola."""
    key = f'nave_estela_{r:.2f}_{L:.1f}'
    me = bpy.data.meshes.get(key)
    if me:
        return me
    verts, faces, uvs = [], [], []
    rings = [(r, 0.0, 0.02), (r * 0.75, -L * 0.35, 0.35), (r * 0.35, -L, 0.98)]
    for rr, y, _ in rings:
        for k in range(n + 1):
            a = 2 * math.pi * k / n
            verts.append((rr * math.cos(a), y, rr * math.sin(a)))
    for i in range(len(rings) - 1):
        for k in range(n):
            a, b = i * (n + 1) + k, (i + 1) * (n + 1) + k
            faces.append((a, a + 1, b + 1, b))
            uvs.append([(k / n, rings[i][2]), ((k + 1) / n, rings[i][2]), ((k + 1) / n, rings[i + 1][2]), (k / n, rings[i + 1][2])])
    me = bpy.data.meshes.new(key)
    me.from_pydata(verts, [], faces)
    uvl = me.uv_layers.new(name='UVMap')
    li = 0
    for fi, poly in enumerate(me.polygons):
        for j, _ in enumerate(poly.loop_indices):
            uvl.data[poly.loop_start + j].uv = uvs[fi][j]
            li += 1
    me.shade_smooth()
    me.materials.append(trail_material())
    return me


def add_trails(root, nozzles, length_k=6.0, coll=None, prefix='nocast_'):
    """Estelas (conos translúcidos) detrás de las toberas: nozzles = [(x, y, z, r)] en coordenadas de la nave."""
    out = []
    for i, (x, y, z, r) in enumerate(nozzles):
        me = _trail_mesh(round(r * 0.9, 2), round(r * length_k, 1))
        ob = bpy.data.objects.new(f'{prefix}estela_{_bare(root.name)}_{i}', me)
        _coll(coll).objects.link(ob)
        ob.parent = root
        ob.location = (x, y, z)
        out.append(ob)
    return out


def _bare(name):
    """Nombre sin los prefijos del motor (nocast_, nofog_, vis_), para no repetirlos al componer el de los hijos."""
    while True:
        for p in ('nocast_', 'nofog_', 'vis_'):
            if name.lower().startswith(p):
                name = name[len(p):]
                break
        else:
            return name


def _finish(root, body, prefix, nozzles, trails, trail_k, coll):
    body.name = f'{prefix}{_bare(root.name)}_casco'
    if trails:
        add_trails(root, nozzles, trail_k, coll, 'nocast_')
    return root


# ---------------------------------------------------------------------------------------------------------------------
# caza (8–14 m)
# ---------------------------------------------------------------------------------------------------------------------

FIGHTER_NOZZLES = [(0.52, -4.95, 0.2, 0.36), (-0.52, -4.95, 0.2, 0.36)]


def _fighter_acc(seed, gear):
    rng = random.Random(seed)
    a = Acc(tile=3.2, win_tile=4.0)
    a.rng = random.Random(seed + 1)
    accent = rng.choice(['accent', 'accent2', 'blue'])
    # fuselaje
    st = [(6.3, 0.04, 0.04, 0.05), (5.6, 0.3, 0.26, 0.08), (4.4, 0.55, 0.45, 0.14), (3.0, 0.72, 0.58, 0.22),
          (1.2, 0.92, 0.68, 0.26), (-0.6, 1.05, 0.72, 0.24), (-2.6, 1.12, 0.72, 0.2), (-4.2, 1.06, 0.66, 0.18), (-4.6, 0.98, 0.6, 0.18)]
    v, f = hull(st, HULL8)
    a.add(v, f, 'hull')
    # morro oscuro (radomo) y franja de color
    v, f = hull([(6.35, 0.03, 0.03, 0.05), (5.9, 0.2, 0.17, 0.065), (5.5, 0.33, 0.29, 0.085)], HULL8)
    a.add(v, f, 'dark', T(s=(1.04, 1, 1.04)))
    v, f = hull([(2.2, 0.85, 0.66, 0.25), (1.5, 0.92, 0.69, 0.26)], HULL8)
    a.add(v, f, accent, T(s=(1.03, 1, 1.03)))
    # cabina: burbuja de cristal y marco
    can = [(4.0, 0.02, 0.02, 0.62), (3.5, 0.34, 0.2, 0.68), (2.6, 0.46, 0.33, 0.72), (1.5, 0.46, 0.34, 0.72), (0.4, 0.36, 0.24, 0.7), (-0.3, 0.12, 0.08, 0.68)]
    canopy_shape = poly_shape([(1, 0), (0.85, 0.55), (0.45, 0.92), (0, 1), (-0.45, 0.92), (-0.85, 0.55), (-1, 0), (0, -0.3)])
    v, f = hull(can, canopy_shape)
    a.add(v, f, 'glass')
    for y in (2.75, 1.45):
        M = T((0, y, 0.72))
        v, f = loft([ring(canopy_shape, 0.49, 0.37, -0.06), ring(canopy_shape, 0.49, 0.37, 0.06)])
        a.add(v, f, 'dark', M)
    v, f = loft([ring(canopy_shape, 0.1, 0.36, -2.2, 0, 0), ring(canopy_shape, 0.1, 0.36, 1.4, 0, 0)])
    a.add(v, f, 'dark', T((0, 2.4, 0.72), s=(0.25, 1, 1.03)))
    # lomo detrás de la cabina (sensores, antena)
    v, f = hull([(0.6, 0.02, 0.02, 0.66), (-0.4, 0.32, 0.2, 0.7), (-3.2, 0.38, 0.22, 0.72), (-4.3, 0.3, 0.16, 0.66)], HEX)
    a.add(v, f, 'dark')
    greebles(a, rng, (-0.28, -3.6, 0.9), (1, 0, 0), (0, 1, 0), (0, 0, 1), 0.56, 3.4, 9, 0.12, ('greeble', 'dark', accent))
    v, f = cyl(0.015, 0.008, 0.9, 4)
    a.add(v, f, 'greeble', T((0.15, -2.0, 0.9), (-70, 0, 0)))
    light(a, (0, -4.1, 0.92), 0.06, 'light_w')
    # tomas de aire laterales
    def intake(acc):
        v, f = hull([(1.6, 0.32, 0.36, 0.05, 1.0), (0.4, 0.38, 0.4, 0.05, 1.08), (-1.6, 0.34, 0.38, 0.05, 1.05), (-2.4, 0.1, 0.25, 0.05, 0.95)], chamfer_rect(0.3))
        acc.add(v, f, 'hull')
        v, f = cbox(0.5, 0.1, 0.55, 0.05)
        acc.add(v, f, 'inner', T((1.02, 1.6, 0.05)))
        v, f = cbox(0.08, 0.06, 0.52, 0.0)
        acc.add(v, f, 'greeble', T((0.96, 1.66, 0.05), (0, 0, 0)))
        v, f = cbox(0.08, 0.06, 0.52, 0.0)
        acc.add(v, f, 'greeble', T((1.1, 1.66, 0.05), (0, 0, 0)))
    a.mirror(intake)

    # alas acodadas en flecha con anhedro y puntas de color
    def wing(acc):
        def sec(x, y_le, chord, t, z):
            return [(x, y_le, z), (x, y_le - 0.18 * chord, z + t / 2), (x, y_le - 0.85 * chord, z + t / 3),
                    (x, y_le - chord, z), (x, y_le - 0.85 * chord, z - t / 3), (x, y_le - 0.18 * chord, z - t / 2)]
        s0 = sec(0.8, 0.6, 4.4, 0.26, 0.0)
        s1 = sec(3.0, -1.3, 2.4, 0.15, -0.16)
        s2 = sec(5.0, -2.25, 1.35, 0.09, -0.3)
        v, f = loft([s0, s1])
        acc.add(v, f, 'hull')
        v, f = loft([s1, s2])
        acc.add(v, f, accent)
        # flap oscuro en el borde de salida
        v, f = loft([sec(1.2, -3.45, 0.42, 0.08, -0.02), sec(2.9, -3.3, 0.4, 0.06, -0.15)])
        acc.add(v, f, 'dark', T((0, -0.02, 0)))
        # vaina de la punta con su luz y una aleta baja
        v, f = hull([(-1.6, 0.03, 0.03, -0.3), (-1.9, 0.13, 0.13, -0.3), (-3.6, 0.13, 0.13, -0.3), (-3.9, 0.08, 0.08, -0.3)], circle(8))
        acc.add(v, f, 'dark', T((5.05, 0, 0)))
        v, f = loft([[(5.05, -2.7, -0.35), (5.08, -3.0, -0.35), (5.08, -3.7, -0.35), (5.05, -3.8, -0.35)],
                     [(5.05, -3.3, -0.85), (5.07, -3.45, -0.85), (5.07, -3.75, -0.85), (5.05, -3.82, -0.85)]])
        acc.add(v, f, 'dark')
        # soporte y misiles bajo el ala
        v, f = cbox(0.14, 1.6, 0.3, 0.04)
        acc.add(v, f, 'greeble', T((2.3, -1.6, -0.28)))
        for dx in (-0.2, 0.2):
            v, f = hull([(0.9, 0.0, 0.0, 0), (0.6, 0.08, 0.08, 0), (-1.0, 0.08, 0.08, 0), (-1.1, 0.06, 0.06, 0)], circle(8))
            acc.add(v, f, 'hull', T((2.3 + dx, -1.4, -0.52)))
            v, f = hull([(0.9, 0.0, 0.0, 0), (0.6, 0.085, 0.085, 0)], circle(8))
            acc.add(v, f, 'accent', T((2.3 + dx, -1.395, -0.52)))
            for ang in (45, 135):
                v, f = cbox(0.32, 0.25, 0.01, 0)
                acc.add(v, f, 'dark', T((2.3 + dx, -2.35, -0.52), (0, ang, 0)))
        # canard
        v, f = loft([sec(0.5, 3.7, 0.95, 0.07, 0.2), sec(1.9, 3.0, 0.38, 0.04, 0.24)])
        acc.add(v, f, 'hull')
    a.mirror(wing)

    # derivas gemelas inclinadas hacia fuera
    def fin(acc):
        def secz(z, y_le, chord, t):
            return [(0, y_le, z), (t / 2, y_le - 0.2 * chord, z), (t / 3, y_le - 0.85 * chord, z),
                    (0, y_le - chord, z), (-t / 3, y_le - 0.85 * chord, z), (-t / 2, y_le - 0.2 * chord, z)]
        v, f = loft([secz(0.0, -1.5, 3.0, 0.16), secz(1.6, -3.35, 1.2, 0.07)])
        acc.add(v, f, 'hull', T((0.72, 0, 0.62), (0, 22, 0)))
        v, f = loft([secz(1.2, -2.86, 1.55, 0.085), secz(1.62, -3.35, 1.2, 0.072)])
        acc.add(v, f, accent, T((0.72, 0, 0.62), (0, 22, 0)) @ T(s=(1.08, 1, 1)))
        light(acc, (1.36, -4.45, 2.1), 0.05, 'light_w')
    a.mirror(fin)
    # luces de posición en las puntas: roja a babor (-X), verde a estribor (+X)
    light(a, (5.05, -1.55, -0.3), 0.07, 'light_g')
    light(a, (-5.05, -1.55, -0.3), 0.07, 'light_r')
    # cañones bajo el morro
    def gun(acc):
        v, f = cbox(0.3, 1.8, 0.3, 0.07)
        acc.add(v, f, 'dark', T((0.42, 2.6, -0.42)))
        v, f = cyl(0.05, 0.05, 2.6, 8)
        acc.add(v, f, 'greeble', T((0.42, 3.4, -0.42)))
        for k in range(3):
            v, f = cyl(0.08, 0.08, 0.12, 8)
            acc.add(v, f, 'dark', T((0.42, 5.4 + k * 0.2, -0.42)))
    a.mirror(gun)
    # motores: carenado trasero y dos toberas
    v, f = hull([(-3.8, 1.0, 0.5, 0.2), (-4.7, 1.02, 0.48, 0.2)], chamfer_rect(0.45))
    a.add(v, f, 'dark')
    for x, y, z, r in FIGHTER_NOZZLES:
        nozzle(a, T((x, -4.55, z)), r, 0.5, 14, 'greeble', 'engine')
    # paneles de servicio y tuberías en los costados
    def side(acc):
        tube(acc, [(1.12, -0.5, -0.25), (1.16, -2.2, -0.2), (1.08, -3.8, -0.12)], 0.045, 6)
        tube(acc, [(1.0, 0.8, -0.42), (1.08, -2.8, -0.38)], 0.035, 6, 'dark')
        greebles(acc, rng, (0.95, -3.9, -0.55), (0, 1, 0), (0, 0, 1), (1, 0, -0.3), 1.6, 0.3, 4, 0.1)
    a.mirror(side)
    # vientre: carenado ventral
    v, f = hull([(1.6, 0.02, 0.02, -0.5), (0.8, 0.35, 0.14, -0.52), (-2.6, 0.42, 0.14, -0.52), (-3.4, 0.1, 0.06, -0.48)], HEX)
    a.add(v, f, 'dark')
    light(a, (0, -1.0, -0.68), 0.05, 'light_r')
    if gear:
        for x, y, h in ((0, 3.6, 1.1), (1.7, -2.2, 0.95), (-1.7, -2.2, 0.95)):
            v, f = cyl(0.06, 0.06, h, 6)
            a.add(v, f, 'greeble', T((x, y, -0.45), (90, 0, 0)))
            v, f = cyl(0.17, 0.17, 0.14, 10)
            a.add(v, f, 'dark', T((x - 0.07, y, -0.45 - h), (0, 0, -90)))
    return a


def make_fighter(name='caza', seed=1, coll=None, prefix='', trails=False, gear=False):
    """Caza monoplaza (≈11 m): fuselaje con cabina de burbuja, alas acodadas con anhedro y puntas de color, canards,
    derivas gemelas inclinadas, cañones bajo el morro, misiles bajo el ala y dos toberas. gear=True: tren de aterrizaje
    (para aparcarlo); su parte más baja queda a z ≈ -1,6 (ponlo a esa altura sobre la cubierta)."""
    root = _root(name, coll)
    body = _mesh_obj(f'nave_caza_{seed}_{int(gear)}', name + '_casco', lambda: _fighter_acc(seed, gear), coll, root)
    return _finish(root, body, prefix, FIGHTER_NOZZLES, trails, 9.0, coll)


# ---------------------------------------------------------------------------------------------------------------------
# lanzadera (15–25 m) con alas plegables
# ---------------------------------------------------------------------------------------------------------------------

SHUTTLE_NOZZLES = [(1.1, -9.3, 1.0, 0.62), (-1.1, -9.3, 1.0, 0.62)]


def _shuttle_body(seed, gear):
    rng = random.Random(seed)
    a = Acc(tile=4.0, win_tile=3.0)
    a.rng = random.Random(seed + 1)
    sh = chamfer_rect(0.3)
    st = [(10.6, 0.5, 0.35, 0.25), (9.6, 1.6, 0.9, 0.45), (7.6, 2.35, 1.6, 0.85), (5.0, 2.55, 1.85, 1.0),
          (-5.8, 2.6, 1.9, 1.0), (-8.0, 2.45, 1.8, 1.0), (-8.8, 2.2, 1.6, 1.0)]
    v, f = hull(st, sh)
    a.add(v, f, 'hull')
    # franja de color a media altura (anillo un poco mayor: no es coplanar)
    v, f = hull([(4.2, 2.6, 1.9, 1.0), (3.2, 2.6, 1.9, 1.0)], sh)
    a.add(v, f, 'accent2', T(s=(1.02, 1, 1.02)))
    v, f = hull([(-4.4, 2.65, 1.94, 1.0), (-5.0, 2.65, 1.94, 1.0)], sh)
    a.add(v, f, 'dark', T(s=(1.01, 1, 1.01)))
    # cabina: cristal inclinado sobre el morro
    v, f = hull([(9.85, 0.9, 0.2, 1.0), (9.0, 1.55, 0.45, 1.45), (7.7, 1.75, 0.5, 2.0), (7.0, 1.6, 0.3, 2.3)], chamfer_rect(0.4))
    a.add(v, f, 'glass')
    for y, w, z in ((8.95, 1.6, 1.45), (8.1, 1.78, 1.85)):
        v, f = cbox(w * 2.05, 0.12, 0.95, 0.04)
        a.add(v, f, 'dark', T((0, y, z), (-38, 0, 0)))
    # techo: carenado dorsal con sensores y antena
    v, f = hull([(6.5, 0.1, 0.1, 2.8), (5.6, 1.2, 0.35, 2.95), (-6.0, 1.4, 0.4, 3.0), (-7.6, 1.0, 0.3, 2.85)], HEX)
    a.add(v, f, 'dark')
    greebles(a, rng, (-1.2, -6.8, 3.3), (1, 0, 0), (0, 1, 0), (0, 0, 1), 2.4, 11.5, 16, 0.3)
    v, f = cyl(0.03, 0.015, 1.6, 4)
    a.add(v, f, 'greeble', T((0.6, -6.6, 3.3), (-80, 0, 0)))
    light(a, (0, -7.3, 3.4), 0.1, 'light_w')
    # costados: escotilla, ventanillas, tuberías y bisagra de las alas
    def side(acc):
        v, f = cbox(0.2, 2.2, 2.2, 0.08)
        acc.add(v, f, 'dark', T((2.55, 3.6, 0.6)))
        v, f = cbox(0.2, 1.9, 1.9, 0.05)
        acc.add(v, f, 'inner', T((2.6, 3.6, 0.6)))
        for k in range(4):
            v, f = cbox(0.12, 0.55, 0.35, 0.05)
            acc.add(v, f, 'window', T((2.58, 0.8 - k * 1.2, 1.55)))
        tube(acc, [(2.62, 6.0, -0.4), (2.66, -7.5, -0.4)], 0.07, 6)
        tube(acc, [(2.6, 5.0, -0.65), (2.64, -7.0, -0.65)], 0.05, 6, 'dark')
        v, f = cyl(0.28, 0.28, 9.5, 10)
        acc.add(v, f, 'greeble', T((2.45, -7.2, 2.55)))
        greebles(acc, rng, (2.55, -8.2, -0.6), (0, 1, 0), (0, 0, 1), (1, 0, 0), 3.0, 1.4, 6, 0.25)
        # aletas ventrales
        v, f = loft([[(1.6, -4.5, -0.7), (1.72, -5.0, -0.7), (1.72, -8.3, -0.7), (1.6, -8.6, -0.7)],
                     [(2.3, -7.0, -2.0), (2.35, -7.2, -2.0), (2.35, -8.4, -2.0), (2.3, -8.6, -2.0)]])
        acc.add(v, f, 'hull')
        light(acc, (2.33, -8.4, -2.0), 0.08, 'light_w')
        # propulsores de maniobra
        v, f = cbox(0.5, 0.8, 0.5, 0.1)
        acc.add(v, f, 'dark', T((2.55, 7.4, 1.6)))
    a.mirror(side)
    # vientre
    v, f = hull([(8.0, 1.2, 0.2, -0.85), (6.0, 1.8, 0.3, -0.95), (-7.5, 1.8, 0.3, -0.95), (-8.4, 1.4, 0.2, -0.85)], HEX)
    a.add(v, f, 'dark')
    light(a, (0, 0, -1.3), 0.09, 'light_r')
    # popa: bloque de motores
    v, f = cbox(4.6, 1.2, 2.8, 0.3)
    a.add(v, f, 'dark', T((0, -9.1, 1.0)))
    for x, y, z, r in SHUTTLE_NOZZLES:
        nozzle(a, T((x, -9.55, z)), r, 0.8, 16, 'greeble', 'engine')
    for x in (-1.9, 1.9):
        for z in (0.0, 2.0):
            v, f = cyl(0.18, 0.24, 0.35, 8)
            a.add(v, f, 'greeble', T((x, -9.7, z), (0, 0, 180)))
    if gear:
        for x, y in ((0, 7.0), (1.6, -5.5), (-1.6, -5.5)):
            v, f = cyl(0.09, 0.09, 1.1, 6)
            a.add(v, f, 'greeble', T((x, y, -0.9), (90, 0, 0)))
            v, f = cbox(0.5, 0.9, 0.12, 0.03)
            a.add(v, f, 'dark', T((x, y, -2.0)))
    return a


def _shuttle_wing(seed, side):
    """Ala izquierda o derecha en su sistema de bisagra: el eje de giro es el eje Y local y el ala sale hacia ±X."""
    a = Acc(tile=4.0)
    a.rng = random.Random(seed + 7 + side)
    s = 1 if side > 0 else -1

    def sec(x, y_le, chord, t):
        return [(x, y_le, 0), (x, y_le - 0.15 * chord, t / 2), (x, y_le - 0.85 * chord, t / 3),
                (x, y_le - chord, 0), (x, y_le - 0.85 * chord, -t / 3), (x, y_le - 0.15 * chord, -t / 2)]
    v, f = loft([sec(-0.1 * s, 3.0, 9.6, 0.5), sec(4.2 * s, -1.6, 5.4, 0.3)])
    a.add(v, f, 'hull')
    v, f = loft([sec(4.2 * s, -1.6, 5.4, 0.3), sec(6.6 * s, -3.6, 3.4, 0.2)])
    a.add(v, f, 'accent2')
    # bisagra
    v, f = cyl(0.3, 0.3, 9.0, 10)
    a.add(v, f, 'greeble', T((0, -6.4, 0)))
    # carenado de la punta con luz de posición
    v, f = hull([(-3.0, 0.05, 0.05, 0), (-3.4, 0.2, 0.2, 0), (-6.8, 0.2, 0.2, 0), (-7.2, 0.12, 0.12, 0)], circle(8))
    a.add(v, f, 'dark', T((6.7 * s, 0, 0)))
    light(a, (6.7 * s, -2.95, 0), 0.1, 'light_g' if s > 0 else 'light_r')
    greebles(a, random.Random(seed + side), (0.8 * s, -5.5, 0.15), (s, 0, 0), (0, 1, 0), (0, 0, 1), 2.5, 5.5, 8, 0.2)
    return a


def make_shuttle(name='lanzadera', seed=1, coll=None, prefix='', trails=False, gear=False, fold=0.0):
    """Lanzadera (≈20 m) con dos alas plegables. fold: 0 = alas abiertas (vuelo), 1 = plegadas hacia arriba (aparcada).
    Las alas son hijos `<name>_ala_izq` / `<name>_ala_der` con el origen en su bisagra: girar su rotation_euler.y
    (−/+ grados) las pliega. gear=True: tren de aterrizaje (parte baja a z ≈ -2,1)."""
    root = _root(name, coll)
    body = _mesh_obj(f'nave_lanzadera_{seed}_{int(gear)}', name + '_casco', lambda: _shuttle_body(seed, gear), coll, root)
    ang = -8.0 + 86.0 * max(0.0, min(1.0, fold))  # ligero anhedro en vuelo; casi vertical plegada
    for side, tag in ((1, 'der'), (-1, 'izq')):
        w = _mesh_obj(f'nave_lanzadera_ala_{seed}_{side}', f'{prefix}{_bare(name)}_ala_{tag}', lambda: _shuttle_wing(seed, side), coll, root)
        w.location = (2.45 * side, 1.0, 2.55)
        w.rotation_euler = (0.0, math.radians(-ang * side), 0.0)
    return _finish(root, body, prefix, SHUTTLE_NOZZLES, trails, 9.0, coll)


# ---------------------------------------------------------------------------------------------------------------------
# carguero (40–80 m)
# ---------------------------------------------------------------------------------------------------------------------

FREIGHTER_NOZZLES = [(x, -34.6, z, 2.0) for x in (-3.2, 3.2) for z in (-2.6, 2.6)]


def _freighter_acc(seed):
    rng = random.Random(seed)
    a = Acc(tile=7.0, win_tile=5.0)
    a.rng = random.Random(seed + 1)
    # módulo de mando delantero
    v, f = hull([(33.5, 1.0, 0.8, 1.6), (31.5, 4.2, 3.0, 1.4), (27.0, 5.8, 4.4, 1.0), (19.0, 6.0, 4.6, 1.0), (17.0, 5.2, 4.0, 1.0)], HULL8)
    a.add(v, f, 'hull')
    v, f = hull([(32.2, 3.3, 0.5, 3.1), (30.4, 4.4, 0.8, 4.1), (28.8, 4.4, 0.6, 4.75)], chamfer_rect(0.4))
    a.add(v, f, 'glass')
    v, f = hull([(25.5, 6.05, 1.0, 1.6), (20.0, 6.05, 1.0, 1.6)], HULL8)
    a.add(v, f, 'window', T(s=(1.0, 1, 1)))
    v, f = hull([(26.5, 6.1, 4.65, 1.0), (25.8, 6.1, 4.65, 1.0)], HULL8)
    a.add(v, f, 'accent')
    greebles(a, rng, (-3.5, 18.0, 5.4), (1, 0, 0), (0, 1, 0), (0, 0, 1), 7.0, 8.0, 14, 0.6)
    v, f = lathe([(0.0001, 0.6), (1.6, 0.0), (1.7, -0.3), (0.2, -0.5)], 12, cap1=True)
    a.add(v, f, 'greeble', T((0, 22.0, 7.4), (60, 0, 0)))  # antena de plato
    # columna (celosía): cuatro largueros y riostras
    for x in (-2.2, 2.2):
        for z in (-2.2, 2.2):
            v, f = box(0.6, 40.0, 0.6)
            a.add(v, f, 'dark', T((x, -2.0, z)))
    for y in range(-20, 18, 6):
        for (p, q) in (((-2.2, -2.2), (2.2, 2.2)), ((2.2, -2.2), (-2.2, 2.2))):
            tube(a, [(p[0], y, p[1]), (q[0], y + 3, q[1])], 0.14, 5, 'greeble')
        v, f = box(5.0, 0.5, 5.0)
        a.add(v, f, 'greeble', T((0, y, 0)))
    # contenedores alrededor de la columna (algunos huecos)
    cmats = ['cont_a', 'cont_b', 'cont_c', 'cont_d', 'cont_a', 'cont_c']
    slots = [(x, z) for x in (-4.6, 4.6) for z in (-2.6, 2.6)] + [(-1.6, 5.0), (1.6, 5.0), (-1.6, -5.0), (1.6, -5.0)]
    for i in range(6):
        y = 13.5 - i * 6.6
        for (x, z) in slots:
            if rng.random() < 0.12:
                continue
            sx, sz = (2.6, 2.6) if abs(x) > 3 else (2.6, 2.4)
            v, f = box(sx, 5.5, sz)
            a.add(v, f, rng.choice(cmats), T((x, y, z)))
            # marcos de los extremos (un poco mayores: sobresalen, sin caras coplanarias)
            for e in (-2.85, 2.85):
                v, f = box(sx + 0.16, 0.5, sz + 0.16)
                a.add(v, f, 'dark', T((x, y + e, z)))
    # bloque de motores y tanques
    v, f = hull([(-21.0, 4.0, 3.0, 0.0), (-23.0, 7.5, 5.8, 0.0), (-32.0, 7.8, 6.0, 0.0), (-34.0, 7.0, 5.3, 0.0)], chamfer_rect(0.3))
    a.add(v, f, 'hull')
    v, f = hull([(-26.0, 7.85, 6.05, 0.0), (-27.5, 7.85, 6.05, 0.0)], chamfer_rect(0.3))
    a.add(v, f, 'accent')
    for x, y, z, r in FREIGHTER_NOZZLES:
        nozzle(a, T((x, -33.8, z)), r, 2.0, 16, 'greeble', 'engine_hot')
    def tanks(acc):
        v, f = hull([(-19.0, 0.2, 0.2, 0, 9.6), (-19.8, 1.6, 1.6, 0, 9.6), (-31.0, 1.6, 1.6, 0, 9.6), (-31.8, 0.2, 0.2, 0, 9.6)], circle(12))
        acc.add(v, f, 'hull')
        for y in (-21.5, -28.5):
            v, f = cbox(3.2, 0.6, 3.6, 0.1)
            acc.add(v, f, 'dark', T((9.0, y, 0)))
        # radiador en brazo
        v, f = cbox(0.25, 7.0, 5.5, 0.05)
        acc.add(v, f, 'dark', T((8.5, -25.0, 7.5), (0, 20, 0)))
        tube(acc, [(7.0, -22.0, 4.0), (8.0, -22.0, 5.5)], 0.25, 6)
        greebles(acc, rng, (7.7, -33.0, -5.0), (0, 1, 0), (0, 0, 1), (1, 0, 0), 9.0, 10.0, 12, 0.6)
    a.mirror(tanks)
    light(a, (11.3, -25.0, 0.0), 0.3, 'light_g')
    light(a, (-11.3, -25.0, 0.0), 0.3, 'light_r')
    greebles(a, rng, (-6.0, -33.0, 6.0), (1, 0, 0), (0, 1, 0), (0, 0, 1), 12.0, 9.5, 18, 0.7)
    # grúas sobre los contenedores
    for y0 in (10.0, -8.0):
        tube(a, [(0, y0, 2.6), (0, y0, 8.6), (3.5, y0 - 4.0, 9.0)], 0.3, 6, 'accent2')
        v, f = cbox(1.4, 1.4, 1.4, 0.2)
        a.add(v, f, 'dark', T((0, y0, 3.2)))
        tube(a, [(3.5, y0 - 4.0, 9.0), (3.5, y0 - 4.0, 6.0)], 0.06, 4, 'dark')
    light(a, (0, 33.4, 1.6), 0.2, 'light_w')
    light(a, (0, -21.5, 6.3), 0.25, 'light_w')
    return a


def make_freighter(name='carguero', seed=1, coll=None, prefix='', trails=False):
    """Carguero industrial (≈68 m): módulo de mando con puente acristalado, columna de celosía con contenedores de
    colores, grúas, bloque de motores con tanques laterales, radiadores y cuatro toberas de llama cálida."""
    root = _root(name, coll)
    body = _mesh_obj(f'nave_carguero_{seed}', name + '_casco', lambda: _freighter_acc(seed), coll, root)
    return _finish(root, body, prefix, FREIGHTER_NOZZLES, trails, 5.0, coll)


# ---------------------------------------------------------------------------------------------------------------------
# crucero / escolta (120–200 m)
# ---------------------------------------------------------------------------------------------------------------------

CRUISER_NOZZLES = [(-5.5, -80.0, 0.0, 4.6), (5.5, -80.0, 0.0, 4.6), (-25.0, -66.0, -3.0, 3.8), (25.0, -66.0, -3.0, 3.8)]


def _cruiser_acc(seed):
    rng = random.Random(seed)
    a = Acc(tile=14.0, win_tile=10.0)
    a.rng = random.Random(seed + 1)
    # casco principal: proa afilada y cuerpo hexagonal
    v, f = hull([(88.0, 0.6, 0.6, -1.0), (70.0, 8.0, 4.5, -0.5), (40.0, 14.0, 8.0, 0.0), (0.0, 16.5, 10.0, 0.0),
                 (-50.0, 17.0, 10.5, 0.0), (-72.0, 15.5, 10.0, 0.0), (-76.0, 13.5, 9.0, 0.0)], HEX)
    a.add(v, f, 'hull')
    # quilla ventral (cuchilla) bajo la proa
    v, f = loft([[(0, 72.0, -3.0), (1.2, 60.0, -3.0), (1.2, 10.0, -6.0), (0, 0.0, -6.0), (-1.2, 10.0, -6.0), (-1.2, 60.0, -3.0)],
                 [(0, 66.0, -9.5), (0.6, 58.0, -10.5), (0.6, 14.0, -12.5), (0, 8.0, -12.0), (-0.6, 14.0, -12.5), (-0.6, 58.0, -10.5)]])
    a.add(v, f, 'dark')
    # franjas de color en la proa (anillos algo mayores)
    v, f = hull([(52.0, 12.2, 7.1, 0.0), (47.0, 13.1, 7.6, 0.0)], HEX)
    a.add(v, f, 'accent', T(s=(1.03, 1, 1.03)))
    # superestructura escalonada con bandas de ventanas (banda hundida bajo un techo que vuela)
    terr = [(36.0, -10.0, 9.0, 8.5, 4.0), (24.0, -26.0, 7.0, 12.0, 4.0), (8.0, -42.0, 5.0, 15.5, 4.0)]
    for y0, y1, hw, z, h in terr:
        v, f = hull([(y0, hw - 0.6, h * 0.5, z + h * 0.5), (y1, hw - 0.6, h * 0.5, z + h * 0.5)], chamfer_rect(0.2))
        a.add(v, f, 'window')
        v, f = hull([(y0 + 0.5, hw, 0.8, z + h + 0.6), (y1 - 0.5, hw, 0.8, z + h + 0.6)], chamfer_rect(0.4))
        a.add(v, f, 'hull')
        greebles(a, rng, (-hw + 1, y1 + 1, z + h + 1.4), (1, 0, 0), (0, 1, 0), (0, 0, 1), hw * 2 - 2, y0 - y1 - 2, 12, 1.0)
    # torre del puente
    v, f = hull([(-24.0, 4.0, 4.0, 22.0), (-34.0, 4.5, 5.0, 23.0), (-40.0, 3.5, 4.0, 22.0)], chamfer_rect(0.3))
    a.add(v, f, 'hull')
    v, f = hull([(-26.0, 9.0, 1.2, 28.0), (-34.0, 9.5, 1.4, 28.0)], chamfer_rect(0.5))
    a.add(v, f, 'window')
    v, f = hull([(-25.5, 9.6, 0.6, 30.0), (-34.5, 10.0, 0.6, 30.0)], chamfer_rect(0.5))
    a.add(v, f, 'dark')
    v, f = cyl(0.25, 0.1, 12.0, 6)
    a.add(v, f, 'greeble', T((2.5, -31.0, 30.5), (-90, 0, 0)))
    v, f = cyl(0.2, 0.08, 8.0, 6)
    a.add(v, f, 'greeble', T((-3.0, -33.0, 30.5), (-90, 0, 0)))
    light(a, (2.5, -31.0, 42.6), 0.45, 'light_r')
    v, f = lathe([(0.0001, 1.2), (3.2, 0.0), (3.4, -0.5), (0.4, -0.8)], 14, cap1=True)
    a.add(v, f, 'greeble', T((-6.0, -46.0, 21.5), (35, 0, 25)))  # plato de comunicaciones
    # torretas
    for y, z, s, flip in ((55.0, 6.0, 1.6, 1), (30.0, 13.4, 1.4, 1), (-48.0, 12.0, 1.8, 1), (40.0, -8.0, 1.5, -1), (-20.0, -10.8, 1.8, -1)):
        M = T((0, y, z)) if flip > 0 else T((0, y, z), (0, 180, 0))
        turret(a, M, s, 'dark', 2)
    def side(acc):
        # aletas de radiador en el lomo
        for k in range(7):
            v, f = cbox(0.5, 4.0, 3.5, 0.05)
            acc.add(v, f, 'dark', T((12.5, -46.0 - k * 3.2, 11.0), (0, 30, 0)))
        # barquilla de motor en brazo
        v, f = hull([(-40.0, 0.5, 0.5, -3.0, 25.0), (-44.0, 4.8, 4.8, -3.0, 25.0), (-62.0, 5.0, 5.0, -3.0, 25.0), (-66.0, 4.4, 4.4, -3.0, 25.0)], circle(14))
        acc.add(v, f, 'hull')
        v, f = hull([(-47.0, 5.15, 5.15, -3.0, 25.0), (-49.0, 5.15, 5.15, -3.0, 25.0)], circle(14))
        acc.add(v, f, 'accent')
        v, f = loft([[(14.0, -44.0, -1.5), (14.0, -46.0, 0.0), (14.0, -60.0, 0.0), (14.0, -62.0, -1.5), (14.0, -60.0, -2.6), (14.0, -46.0, -2.6)],
                     [(21.0, -48.0, -2.5), (21.0, -49.0, -2.0), (21.0, -57.0, -2.0), (21.0, -58.0, -2.5), (21.0, -57.0, -3.0), (21.0, -49.0, -3.0)]])
        acc.add(v, f, 'dark')
        greebles(acc, rng, (25.0, -63.0, 1.5), (0, 1, 0), (1, 0, 0), (0, 0, 1), 18.0, 0.1, 6, 0.8)
        light(acc, (25.0, -40.2, -3.0), 0.5, 'light_g')
        # tuberías y paneles a lo largo del costado
        tube(acc, [(16.8, 30.0, -2.0), (17.4, -10.0, -2.0), (17.4, -60.0, -2.5)], 0.5, 6)
        tube(acc, [(15.8, 20.0, -5.0), (16.6, -64.0, -5.0)], 0.35, 6, 'dark')
        greebles(acc, rng, (16.6, -68.0, -6.5), (0, 1, 0), (0, 0, 1), (1, 0, 0), 70.0, 5.0, 26, 0.9)
        # luz de hangar lateral
        v, f = cbox(1.0, 12.0, 3.2, 0.2)
        acc.add(v, f, 'hangar', T((16.7, 4.0, -5.5)))
        v, f = cbox(1.2, 13.4, 0.5, 0.1)
        acc.add(v, f, 'dark', T((16.8, 4.0, -3.7)))
        v, f = cbox(1.2, 13.4, 0.5, 0.1)
        acc.add(v, f, 'dark', T((16.8, 4.0, -7.3)))
        for dy in (-4.5, -1.5, 1.5, 4.5):
            v, f = box(1.3, 0.5, 3.4)
            acc.add(v, f, 'dark', T((16.75, 4.0 + dy, -5.5)))
    a.mirror(side)
    # la luz de la barquilla de babor (-X) es roja: se añade otra encima para distinguirla
    light(a, (-25.0, -40.0, -3.0), 0.55, 'light_r')
    # popa: bloque y toberas principales
    v, f = cbox(22.0, 3.0, 14.0, 1.0)
    a.add(v, f, 'dark', T((0, -76.5, 0.0)))
    for x, y, z, r in CRUISER_NOZZLES:
        nozzle(a, T((x, y + 2.0, z)), r, 3.0, 16, 'greeble', 'engine')
    greebles(a, rng, (-10.0, -40.0, 10.6), (1, 0, 0), (0, 1, 0), (0, 0, 1), 20.0, 30.0, 18, 1.0)
    greebles(a, rng, (-12.0, -70.0, -10.8), (1, 0, 0), (0, 1, 0), (0, 0, -1), 24.0, 60.0, 22, 1.2)
    light(a, (0, 88.2, -1.0), 0.4, 'light_w')
    return a


def make_cruiser(name='crucero', seed=1, coll=None, prefix='', trails=False):
    """Crucero de escolta (≈165 m): proa afilada con quilla, superestructura escalonada con bandas de ventanas, torre
    de puente, torretas dorsales y ventrales, barquillas de motor en brazos, radiadores y hangar lateral iluminado."""
    root = _root(name, coll)
    body = _mesh_obj(f'nave_crucero_{seed}', name + '_casco', lambda: _cruiser_acc(seed), coll, root)
    return _finish(root, body, prefix, [(x, y + 2.0 - 3.0, z, r) for x, y, z, r in CRUISER_NOZZLES], trails, 5.0, coll)


# ---------------------------------------------------------------------------------------------------------------------
# nave capital (600–900 m): trimarán en forma de lanza
# ---------------------------------------------------------------------------------------------------------------------

CAPITAL_NOZZLES = [(-15.0, -384.0, 14.0, 17.0), (15.0, -384.0, 14.0, 17.0), (0.0, -384.0, -14.0, 13.0),
                   (-60.0, -372.0, 0.0, 11.0), (60.0, -372.0, 0.0, 11.0)]


def _band(acc, stations, shape, mat, grow=1.012):
    """Anillo algo mayor que el casco en ese tramo (franja de color, blindaje o ventanas): nunca coplanario."""
    v, f = hull([(y, w * grow, h * grow, z, x) for y, w, h, z, x in stations], shape)
    acc.add(v, f, mat)


def _capital_acc(seed):
    rng = random.Random(seed)
    a = Acc(tile=40.0, win_tile=22.0)
    a.rng = random.Random(seed + 1)
    # lanza central (hueso claro)
    core = [(410.0, 2.0, 2.0, 0.0), (330.0, 16.0, 11.0, 0.0), (200.0, 32.0, 20.0, 1.0), (40.0, 44.0, 28.0, 3.0),
            (-200.0, 48.0, 32.0, 4.0), (-340.0, 46.0, 32.0, 4.0), (-372.0, 40.0, 28.0, 4.0)]
    v, f = hull(core, HULL8)
    a.add(v, f, 'hull')

    def core_at(y):
        for (ya, wa, ha, za), (yb, wb, hb, zb) in zip(core, core[1:]):
            if yb <= y <= ya:
                t = (ya - y) / (ya - yb)
                return wa + (wb - wa) * t, ha + (hb - ha) * t, za + (za - za) * t
        return core[-1][1], core[-1][2], core[-1][3]
    # cinturones de blindaje oscuro y franjas de ventanas a lo largo de la lanza
    for y0, y1, mat, k in ((300.0, 286.0, 'accent', 1.02), (270.0, 262.0, 'accent', 1.02), (232.0, 180.0, 'dark', 1.012),
                           (150.0, 70.0, 'dark', 1.012), (30.0, -60.0, 'dark', 1.012), (-120.0, -220.0, 'dark', 1.012)):
        w0, h0, z0 = core_at(y0)
        w1, h1, z1 = core_at(y1)
        _band(a, [(y0, w0, h0, z0, 0.0), (y1, w1, h1, z1, 0.0)], HULL8, mat, k)
    for y0, y1 in ((176.0, 154.0), (66.0, 34.0), (-64.0, -116.0), (-224.0, -330.0)):
        for zf in (0.15, -0.3):
            w0, h0, z0 = core_at(y0)
            w1, h1, z1 = core_at(y1)
            v, f = hull([(y0, w0 * 1.016, h0 * 0.09, z0 + h0 * zf, 0.0), (y1, w1 * 1.016, h1 * 0.09, z1 + h1 * zf, 0.0)], chamfer_rect(0.1))
            a.add(v, f, 'window')
    # trinchera dorsal en la proa con luces al fondo
    for s in (-1, 1):
        v, f = loft([[(s * 5.0, 320.0, 9.0), (s * 7.0, 320.0, 9.0), (s * 7.0, 320.0, 11.0), (s * 5.0, 320.0, 11.0)],
                     [(s * 5.0, 120.0, 25.5), (s * 8.0, 120.0, 25.5), (s * 8.0, 120.0, 31.0), (s * 5.0, 120.0, 31.0)]])
        a.add(v, f, 'dark')
    v, f = loft([[(-5.0, 318.0, 8.6), (5.0, 318.0, 8.6), (5.0, 318.0, 9.6), (-5.0, 318.0, 9.6)],
                 [(-5.0, 122.0, 26.0), (5.0, 122.0, 26.0), (5.0, 122.0, 27.4), (-5.0, 122.0, 27.4)]])
    a.add(v, f, 'engine')

    # costados (sponsons) pegados a la lanza: escalón lateral con tres franjas de ventanas, trinchera y bahías
    def sponson(acc):
        x0 = 54.0
        st = [(130.0, 2.0, 2.0, -2.0, x0 - 10), (90.0, 12.0, 14.0, -2.0, x0 - 4), (-40.0, 18.0, 20.0, -2.0, x0),
              (-330.0, 18.0, 20.0, -2.0, x0), (-360.0, 15.0, 17.0, -2.0, x0)]
        v, f = hull(st, chamfer_rect(0.3))
        acc.add(v, f, 'hull')
        for zz in (8.0, -0.5, -9.0):
            v, f = hull([(70.0, 16.3, 1.6, zz, x0 - 1.5), (-345.0, 18.35, 1.6, zz, x0)], chamfer_rect(0.2))
            acc.add(v, f, 'window')
        v, f = hull([(20.0, 18.4, 20.4, -2.0, x0), (-6.0, 18.4, 20.4, -2.0, x0)], chamfer_rect(0.3))
        acc.add(v, f, 'dark')
        # trinchera en el lomo: dos muros y un fondo con luz
        for dx in (-6.0, 6.0):
            v, f = box(2.4, 380.0, 6.0)
            acc.add(v, f, 'dark', T((x0 + dx, -155.0, 19.0)))
        v, f = box(9.0, 376.0, 0.8)
        acc.add(v, f, 'hangar', T((x0, -155.0, 18.3)))
        greebles(acc, rng, (x0 - 4.5, -340.0, 18.8), (1, 0, 0), (0, 1, 0), (0, 0, 1), 9.0, 370.0, 14, 2.4, ('dark', 'greeble'))
        greebles(acc, rng, (x0 + 8.0, -340.0, 18.2), (1, 0, 0), (0, 1, 0), (0, 0, 1), 9.0, 380.0, 12, 3.5)
        # bahías de hangar: marco que sobresale y luz cálida dentro
        for yc in (-80.0, -170.0, -260.0):
            v, f = box(2.0, 34.0, 10.0)
            acc.add(v, f, 'hangar', T((x0 + 18.4, yc, -4.5)))
            for dz, hz in ((6.0, 2.0), (-15.0, 2.0)):
                v, f = cbox(5.0, 40.0, hz, 0.4)
                acc.add(v, f, 'dark', T((x0 + 18.5, yc, -4.5 + dz + (hz / 2 if dz > 0 else hz / 2 + 4.0))))
            for dy in (-19.0, -9.0, 0.0, 9.0, 19.0):
                v, f = box(4.0 if abs(dy) < 19 else 5.0, 3.0 if abs(dy) == 19 else 1.2, 14.0)
                acc.add(v, f, 'dark', T((x0 + 18.5, yc + dy, -4.5)))
            v, f = box(3.4, 34.0, 0.8)
            acc.add(v, f, 'dark', T((x0 + 18.6, yc, -1.5)))
        # torres laterales con ventanas y bulbo de sensores
        for yc, h in ((-30.0, 34.0), (-210.0, 44.0)):
            v, f = hull([(yc + 10, 7.0, h / 2, 18.0 + h / 2, x0), (yc - 10, 7.0, h / 2, 18.0 + h / 2, x0)], chamfer_rect(0.3))
            acc.add(v, f, 'hull')
            for zz in (18.0 + h * 0.55, 18.0 + h * 0.8):
                v, f = hull([(yc + 10.3, 7.2, 1.6, zz, x0), (yc - 10.3, 7.2, 1.6, zz, x0)], chamfer_rect(0.3))
                acc.add(v, f, 'window')
            v, f = ico(5.0)
            acc.add(v, f, 'hull', T((x0, yc, 18.0 + h + 3.0)))
            v, f = cyl(0.8, 0.3, 26.0, 6)
            acc.add(v, f, 'greeble', T((x0 + 3.0, yc - 4.0, 18.0 + h), (-90, 0, 0)))
            light(acc, (x0 + 3.0, yc - 4.0, 18.0 + h + 26.5), 1.6, 'light_w')
        turret(acc, T((x0, 60.0, 14.0)), 3.6, 'dark', 2)
        tube(acc, [(x0 + 17.5, 60.0, 12.0), (x0 + 18.6, -340.0, 12.0)], 1.4, 6)
        v, f = cbox(34.0, 10.0, 38.0, 3.0)
        acc.add(v, f, 'dark', T((x0, -364.0, -2.0)))
    a.mirror(sponson)
    light(a, (73.0, 100.0, -2.0), 2.6, 'light_g')
    light(a, (-73.0, 100.0, -2.0), 2.6, 'light_r')

    # terrazas dorsales escalonadas (banda de ventanas hundida bajo un techo que vuela)
    z = 28.0
    for y0, y1, hw, h in ((250.0, 120.0, 12.0, 8.0), (200.0, 0.0, 22.0, 9.0), (80.0, -130.0, 32.0, 10.0),
                          (-40.0, -230.0, 38.0, 10.0), (-150.0, -330.0, 30.0, 12.0)):
        v, f = hull([(y0, hw - 1.5, h * 0.5, z + h * 0.5), (y1, hw - 1.5, h * 0.5, z + h * 0.5)], chamfer_rect(0.15))
        a.add(v, f, 'window')
        v, f = hull([(y0 + 2.0, hw * 0.6, 1.6, z + h + 1.6), (y0 - 6.0, hw, 1.6, z + h + 1.6), (y1 - 2.0, hw, 1.6, z + h + 1.6)], chamfer_rect(0.4))
        a.add(v, f, 'hull')
        # placas oscuras en el techo
        v, f = box(hw * 0.9, (y0 - y1) * 0.35, 0.8)
        a.add(v, f, 'dark', T((0, y1 + (y0 - y1) * 0.4, z + h + 3.4)))
        greebles(a, rng, (-hw + 3, y1 + 4, z + h + 3.2), (1, 0, 0), (0, 1, 0), (0, 0, 1), hw * 2 - 6, y0 - y1 - 14, 10, 4.5)
        turret(a, T((rng.choice((-1, 1)) * hw * 0.6, y1 + (y0 - y1) * 0.7, z + h + 3.2)), 3.2, 'dark', 2)
        z += h * 0.6
    # torre de mando a popa: dos pisos de ventanas, puente ancho, mástiles en horquilla y bulbos de sensores
    v, f = hull([(-235.0, 12.0, 16.0, 72.0), (-262.0, 16.0, 20.0, 74.0), (-290.0, 14.0, 18.0, 72.0)], chamfer_rect(0.35))
    a.add(v, f, 'hull')
    for zz in (66.0, 78.0):
        v, f = hull([(-236.0, 12.6, 1.8, zz), (-289.0, 14.6, 1.8, zz)], chamfer_rect(0.35))
        a.add(v, f, 'window')
    v, f = hull([(-240.0, 28.0, 4.0, 96.0), (-282.0, 32.0, 4.5, 96.0)], chamfer_rect(0.45))
    a.add(v, f, 'window')
    v, f = hull([(-238.0, 31.0, 2.0, 101.5), (-284.0, 35.0, 2.4, 101.5)], chamfer_rect(0.5))
    a.add(v, f, 'dark')
    v, f = hull([(-236.0, 29.0, 1.6, 90.5), (-284.0, 33.0, 1.6, 90.5)], chamfer_rect(0.5))
    a.add(v, f, 'dark')
    for s in (-1, 1):
        v, f = cyl(2.2, 0.6, 46.0, 6)
        a.add(v, f, 'greeble', T((s * 18.0, -268.0, 103.0), (-90, s * 14, 0)))
        light(a, (s * 29.2, -268.0, 147.6), 2.4, 'light_r')
        v, f = ico(6.5)
        a.add(v, f, 'hull', T((s * 30.0, -248.0, 106.0)))
    v, f = lathe([(0.0001, 4.0), (11.0, 0.0), (11.8, -1.8), (1.4, -3.0)], 14, cap1=True)
    a.add(v, f, 'greeble', T((0, -292.0, 90.0), (40, 0, 0)))
    v, f = cyl(0.6, 0.2, 40.0, 5)
    a.add(v, f, 'greeble', T((4.0, -262.0, 103.0), (-90, 0, 0)))
    greebles(a, rng, (-28.0, -282.0, 103.6), (1, 0, 0), (0, 1, 0), (0, 0, 1), 56.0, 40.0, 8, 3.0)
    # vientre: quilla con hangar central y bulbos
    v, f = hull([(150.0, 2.0, 2.0, -30.0), (90.0, 16.0, 8.0, -32.0), (-300.0, 22.0, 10.0, -34.0), (-340.0, 16.0, 8.0, -32.0)], HEX)
    a.add(v, f, 'dark')
    v, f = box(26.0, 90.0, 3.0)
    a.add(v, f, 'hangar', T((0, -120.0, -42.2)))
    for yy in (40.0, -220.0):
        v, f = ico(7.0)
        a.add(v, f, 'hull', T((0, yy, -43.0)))
    greebles(a, rng, (-30.0, -330.0, -30.0), (1, 0, 0), (0, 1, 0), (0, 0, -1), 60.0, 320.0, 14, 4.5)
    for yy in (180.0, -10.0):
        turret(a, T((0, yy, -36.0), (0, 180, 0)), 3.4, 'dark', 3)
    # popa: bloque de motores con grandes toberas azules
    v, f = cbox(90.0, 16.0, 70.0, 6.0)
    a.add(v, f, 'dark', T((0, -372.0, 0.0)))
    for x, y, z_, r in CAPITAL_NOZZLES:
        nozzle(a, T((x, y + 8.0, z_)), r, 9.0, 16, 'greeble', 'engine')
    greebles(a, rng, (-44.0, -380.5, -34.0), (1, 0, 0), (0, 0, 1), (0, -1, 0), 88.0, 68.0, 8, 4.0)
    light(a, (0, 411.0, 0.0), 2.4, 'light_w')
    return a


def make_capital_ship(name='capital', seed=1, coll=None, prefix='', trails=False):
    """Nave capital (≈800 m): lanza central hueso claro con cinturones de blindaje oscuro, cinco terrazas escalonadas,
    costados (sponsons) con tres franjas de ventanas, trinchera iluminada y bahías de hangar, torres laterales con
    bulbos de sensores, torre de mando a popa con mástiles en horquilla y cinco grandes toberas azules."""
    root = _root(name, coll)
    body = _mesh_obj(f'nave_capital_{seed}', name + '_casco', lambda: _capital_acc(seed), coll, root)
    return _finish(root, body, prefix, [(x, y - 1.0, z, r) for x, y, z, r in CAPITAL_NOZZLES], trails, 3.0, coll)


# ---------------------------------------------------------------------------------------------------------------------
# flota alrededor de la estación
# ---------------------------------------------------------------------------------------------------------------------

def _empty(name, coll, loc=(0, 0, 0), yaw=0.0, parent=None, **props):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = 'PLAIN_AXES'
    ob.empty_display_size = 10.0
    _coll(coll).objects.link(ob)
    ob.parent = parent
    ob.location = loc
    ob.rotation_euler = (0.0, 0.0, math.radians(yaw))
    for k, v in props.items():
        ob[k] = float(v)
    return ob


def _place(ob, loc, yaw=0.0, roll=0.0, pitch=0.0, parent=None):
    ob.parent = parent
    ob.location = loc
    ob.rotation_euler = Euler((math.radians(pitch), math.radians(roll), math.radians(yaw)), 'ZXY')
    return ob


def heading_yaw(dx, dy):
    """Yaw (grados, giro sobre Z) que lleva el morro (+Y) a la dirección (dx, dy)."""
    return math.degrees(math.atan2(-dx, dy))


def populate_traffic(collection=None, rng=None, sun_dir=None):
    """Flota alrededor de la estación (en el origen; la pista ocupa ~25×50 m y la cámara de juego mira a -Y).
    Devuelve la lista de nodos raíz creados. Todo queda a ≥ 60 m de la pista y a < 560 m del origen (los planetas
    están a 600–1500 m), salvo la nave capital, lejos al fondo (-Y), quieta con un balanceo lento.

    - `nofog_nocast_anim_bob_capital`: nave capital a ~850 m (alta, al fondo), bob_amp 4 m, bob_period 40 s.
    - `anim_orbit_patrulla` (pivote en el origen, orbit_speed 0,012 rad/s): dos cruceros `nofog_crucero_1/2` a 330 y
      420 m de radio (z +70 / +35), con el morro en la tangente (sentido antihorario visto desde arriba).
    - `nocast_anim_fly_escuadron`: 4 cazas en flecha cruzando el cielo de -X a +X a y = -150, z ≈ 45 (por delante
      de la cámara de juego), fly_speed 55 m/s, fly_dist 1000 m (el salto ocurre a 500 m, fuera de la vista).
    - `nocast_anim_fly_pareja`: 2 cazas más altos en sentido contrario (y = -260, z ≈ 95), fly_speed 70, fly_dist 1100,
      fly_offset 500.
    - `nofog_nocast_anim_fly_carguero_1/2`: cargueros lentos (7 y 5 m/s, fly_dist 1000), uno por debajo de la cubierta
      al fondo y otro por encima a la espalda de la salida.
    - `anim_orbit_lanzadera` (pivote en el origen, 0,035 rad/s): una lanzadera dando vueltas a 110 m, z +28.
    Las estelas (`nocast_estela_*`) van como hijas de cada nave que se mueve."""
    coll = _coll(collection)
    rng = rng or random.Random(22)
    out = []
    # si el sol cae justo detrás de la capital, se refleja la escena en X (que no quede a contraluz del disco solar)
    flip = 1.0
    cap_pos = Vector((40.0, -820.0, 230.0))
    if sun_dir is not None and Vector(sun_dir).normalized().dot(cap_pos.normalized()) > 0.9:
        flip = -1.0
    cap_pos.x *= flip

    # 1) nave capital lejana, casi quieta
    cap_root = _empty('nofog_nocast_anim_bob_capital', coll, cap_pos, heading_yaw(flip * 1.0, 0.25), bob_amp=4.0, bob_period=40.0)
    cap = make_capital_ship('capital_ship', seed=5, coll=coll, prefix='nofog_nocast_', trails=True)
    _place(cap, (0, 0, 0), 0.0, roll=-4.0 * flip, parent=cap_root)
    out.append(cap_root)

    # 2) cruceros patrullando (hijos de un pivote que gira)
    piv = _empty('anim_orbit_patrulla', coll, (0, 0, 0), 0.0, orbit_speed=0.012)
    for i, (ang, R, z, seed) in enumerate(((-132.0, 330.0, 60.0, 2), (-42.0, 420.0, 30.0, 2))):
        a = math.radians(ang)
        cr = make_cruiser(f'nofog_crucero_{i + 1}', seed=seed, coll=coll, prefix='nofog_nocast_', trails=True)
        _place(cr, (R * math.cos(a), R * math.sin(a), z), ang, roll=-6.0, parent=piv)
    out.append(piv)

    # 3) escuadrón de cazas en flecha (un solo nodo que vuela; los cazas son hijos y comparten malla)
    sq = _empty('nocast_anim_fly_escuadron', coll, (-500.0 * flip, -150.0, 45.0), heading_yaw(flip, 0.0),
                fly_speed=55.0, fly_dist=1000.0, fly_offset=0.0)
    for j, (dx, dy, dz) in enumerate(((0, 0, 0), (-9, -14, -2.5), (9, -14, 1.5), (-18, -28, -4))):
        f = make_fighter(f'nocast_caza_{j + 1}', seed=3, coll=coll, prefix='nocast_', trails=True)
        _place(f, (dx, dy, dz), 0.0, roll=rng.uniform(-6, 6), pitch=rng.uniform(-2, 2), parent=sq)
    out.append(sq)
    pair = _empty('nocast_anim_fly_pareja', coll, (550.0 * flip, -260.0, 95.0), heading_yaw(-flip, 0.05),
                  fly_speed=70.0, fly_dist=1100.0, fly_offset=500.0)
    for j, (dx, dy, dz) in enumerate(((0, 0, 0), (11, -16, 3))):
        f = make_fighter(f'nocast_caza_p{j + 1}', seed=3, coll=coll, prefix='nocast_', trails=True)
        _place(f, (dx, dy, dz), 0.0, roll=25.0 * flip, parent=pair)
    out.append(pair)

    # 4) cargueros lentos
    for i, (p, d, sp, off) in enumerate((((520.0, -380.0, -55.0), (-1.0, 0.1), 7.0, 0.0),
                                         ((-500.0, 330.0, 120.0), (1.0, -0.05), 5.0, 600.0))):
        root = _empty(f'nofog_nocast_anim_fly_carguero_{i + 1}', coll, (p[0] * flip, p[1], p[2]), heading_yaw(d[0] * flip, d[1]),
                      fly_speed=sp, fly_dist=1000.0, fly_offset=off)
        fr = make_freighter(f'nofog_carguero_{i + 1}', seed=6, coll=coll, prefix='nofog_nocast_', trails=True)
        _place(fr, (0, 0, 0), 0.0, roll=rng.uniform(-5, 5), parent=root)
        out.append(root)

    # 5) lanzadera en órbita corta alrededor de la estación
    piv2 = _empty('anim_orbit_lanzadera', coll, (0, 0, 0), 0.0, orbit_speed=0.035)
    ang = -70.0
    a = math.radians(ang)
    sh = make_shuttle('nocast_lanzadera_1', seed=4, coll=coll, prefix='nocast_', trails=True, fold=0.0)
    _place(sh, (110.0 * math.cos(a), 110.0 * math.sin(a), 28.0), ang, roll=-12.0, parent=piv2)
    out.append(piv2)
    return out


def stats(objs):
    """(triángulos de mallas únicas, triángulos dibujados, nº de mallas) de los nodos dados y sus hijos."""
    seen, uniq, drawn = set(), 0, 0
    for r in objs:
        for o in [r] + list(r.children_recursive):
            if o.type != 'MESH':
                continue
            me = o.data
            me.calc_loop_triangles()
            t = len(me.loop_triangles)
            drawn += t
            if me.name not in seen:
                seen.add(me.name)
                uniq += t
    return uniq, drawn, len(seen)
