"""Renders de comprobación: el GLB exportado, con bultos en lugar de lo que dibuja el motor. No toca nada más.

    blender -b -P ver_arcade.py -- --glb F --tmp DIR --out DIR [--vistas a,b] [--muestras 48] [--escala 1] [--webp]

Repite el material de src/game/render/assets/ciudadArcade.js (atlas x mapa de luz + luz propia + bruma) y el revelado del
motor (ACES, exposición y un resplandor corto). Las luces del campo salen del tema `neon` (src/game/themes.js).
`iso`, `salida`, `planta` y `pinball` imitan las referencias 5, 7, 8 y 9; el resto son cámaras de juego.
"""
import argparse
import json
import math
import os
import re
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from piezas import Malla, Marco, YO, curva, recreativa, unit  # noqa: E402,F401
from tono import aces, hexa, a_lineal  # noqa: E402
ap = argparse.ArgumentParser()
ap.add_argument('--glb', required=True)
ap.add_argument('--tmp', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--vistas', default='')
ap.add_argument('--muestras', type=int, default=48)
ap.add_argument('--escala', type=float, default=1.0)
ap.add_argument('--t', type=float, default=3.0, help='segundo de la animación')
ap.add_argument('--webp', action='store_true', help='además, render-<vista>.webp')
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
TEX = os.path.join(a.tmp, 'tex')
with open(os.path.join(HERE, 'trazado.json'), encoding='utf-8') as fh:
    H = json.load(fh)
D = np.load(os.path.join(a.tmp, 'planta', 'planta.npz'))
alto = lambda x, z: float(D['alto'][int(np.argmin(np.abs(D['zs'] - z))), int(np.argmin(np.abs(D['xs'] - x)))])
B = lambda x, y, z: Vector((x, -z, y))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=a.glb)
V = json.loads(next(o for o in bpy.data.objects if 'ciudad' in o.keys())['ciudad'])
A_, N_ = V['aire'], V['bruma']
# pack_glb guarda las UV a 16 bits, con su escala en cada material (KHR_texture_transform)
raw = open(a.glb, 'rb').read()
TR = {}
for m in json.loads(raw[20:20 + int.from_bytes(raw[12:16], 'little')])['materials']:
    t = m['pbrMetallicRoughness'].get('baseColorTexture', {}).get('extensions', {}).get('KHR_texture_transform')
    if t:
        TR[m['name']] = ((t['scale'][0], t['scale'][1], 1), (t['offset'][0], 1 - t['scale'][1] - t['offset'][1], 0))


# ---------- materiales de la ciudad ----------
class Nodos:
    """Un poco de álgebra sobre nodos: para no escribir cada enlace."""

    def __init__(self, m):
        m.use_nodes = True
        self.t = m.node_tree
        self.t.nodes.clear()

    def n(self, tipo, **k):
        q = self.t.nodes.new(tipo)
        for c, v in k.items():
            setattr(q, c, v)
        return q

    def une(self, s, e):
        if hasattr(s, 'links'):
            self.t.links.new(s, e)
        else:
            e.default_value = (*s, 1.0) if e.type == "RGBA" and len(s) == 3 else s

    def f(self, op, *v, fija=False):
        q = self.n('ShaderNodeMath', operation=op, use_clamp=fija)
        for i, x in enumerate(v):
            self.une(x, q.inputs[i])
        return q.outputs[0]

    def v(self, op, x, y=None, escala=None):
        q = self.n('ShaderNodeVectorMath', operation=op)
        self.une(x, q.inputs[0])
        if y is not None:
            self.une(y, q.inputs[1])
        if escala is not None:
            self.une(escala, q.inputs['Scale'])
        return q.outputs[0]

    def mezcla(self, k, x, y):
        return self.v('ADD', self.v('SCALE', x, escala=self.f('SUBTRACT', 1.0, k)), self.v('SCALE', y, escala=k))

    def paso(self, x, lo, hi):
        t = self.f('DIVIDE', self.f('SUBTRACT', x, lo), hi - lo, fija=True)
        return self.f('MULTIPLY', self.f('MULTIPLY', t, t), self.f('SUBTRACT', 3.0, self.f('MULTIPLY', 2.0, t)))

    def imagen(self, im, uv, mueve=None, tr=None):
        t = self.n('ShaderNodeTexImage')
        t.image = im
        u = self.n('ShaderNodeUVMap')
        u.uv_map = uv
        s = u.outputs[0]
        if tr:
            s = self.v('ADD', self.v('MULTIPLY', s, tr[0]), tr[1])
        if mueve:
            s = self.v('ADD', s, mueve)
        self.une(s, t.inputs[0])
        return t

    def bruma(self, c, cuanta=1.0):
        g = self.n('ShaderNodeNewGeometry')
        s = self.n('ShaderNodeSeparateXYZ')
        self.une(g.outputs['Position'], s.inputs[0])
        x, z, y = s.outputs[0], self.f('MULTIPLY', s.outputs[1], -1.0), s.outputs[2]
        r = self.f('SQRT', self.f('ADD', self.f('MULTIPLY', x, x), self.f('MULTIPLY', z, z)))
        f1 = self.f('MULTIPLY', self.paso(r, N_['r0'], N_['r1']), N_['tope'])
        b = self.f('EXPONENT', self.f('DIVIDE', self.f('SUBTRACT', N_['suelo'], self.f('MAXIMUM', y, N_['suelo'])), N_['alto']))
        f2 = self.f('MULTIPLY', b, self.f('ADD', N_['bajo0'], self.f('MULTIPLY', N_['bajo1'], self.paso(r, N_['b0'], N_['b1']))))
        f = self.f('SUBTRACT', 1.0, self.f('MULTIPLY', self.f('SUBTRACT', 1.0, f1), self.f('SUBTRACT', 1.0, f2)))
        f = self.f('MULTIPLY', f, cuanta)
        k = self.f('POWER', self.f('MAXIMUM', self.f('SUBTRACT', 0.5, self.f('MULTIPLY', 0.5, self.f('DIVIDE', z, self.f('MAXIMUM', r, 0.01)))), 0.0), 1.6)
        col = self.mezcla(self.paso(r, N_['c0'], N_['c1']), tuple(A_['bajo']), self.mezcla(k, tuple(A_['sur']), tuple(A_['norte'])))
        return self.mezcla(f, c, col)

    def sale(self, c, alfa=None, dos=False):
        e, o = self.n('ShaderNodeEmission'), self.n('ShaderNodeOutputMaterial')
        self.une(c, e.inputs[0])
        g, tr = self.n('ShaderNodeNewGeometry'), self.n('ShaderNodeBsdfTransparent')
        k = 1.0 if alfa is None else alfa
        if not dos:                                             # el motor no dibuja los reversos
            k = self.f('MULTIPLY', self.f('SUBTRACT', 1.0, g.outputs['Backfacing']), k)
        if not hasattr(k, 'links') and k == 1.0:
            self.une(e.outputs[0], o.inputs[0])
            return
        x = self.n('ShaderNodeMixShader')
        self.une(k, x.inputs[0])
        self.t.links.new(tr.outputs[0], x.inputs[1])
        self.t.links.new(e.outputs[0], x.inputs[2])
        self.t.links.new(x.outputs[0], o.inputs[0])


def carga(n, dato=False):
    im = bpy.data.images.load(os.path.join(TEX, n))
    im.colorspace_settings.name = 'Non-Color' if dato else 'sRGB'
    im.alpha_mode = 'CHANNEL_PACKED'
    return im


ATLAS, LUZ = carga('atlas.png'), carga('luz.png', True)
for m in list(bpy.data.materials):
    n = m.name.split('.')[0]
    if n not in ('arcade_ciudad', 'arcade_rio', 'arcade_cascada', 'arcade_cromo', 'arcade_vidrio', 'arcade_sol', 'arcade_cielo'):
        continue
    if n == 'arcade_cromo':
        color = None
    q = Nodos(m)
    if n == 'arcade_ciudad':
        t, l = q.imagen(ATLAS, 'UVMap', tr=TR.get(n)), q.imagen(LUZ, 'UVMap.001')
        irr = q.v('SCALE', q.v('MULTIPLY', l.outputs[0], l.outputs[0]), escala=float(V['luz']))
        k = q.f('DIVIDE', q.f('SUBTRACT', t.outputs[1], 0.1), 0.9, fija=True)
        q.sale(q.bruma(q.mezcla(k, q.v('MULTIPLY', t.outputs[0], irr), q.v('SCALE', t.outputs[0], escala=float(V['gan'])))))
    elif n in ('arcade_rio', 'arcade_cascada', 'arcade_sol', 'arcade_cielo'):
        k = n.split('_')[1]
        t = q.imagen(carga(k + '.png'), 'UVMap', (0, -a.t * 0.45, 0) if k in ('rio', 'cascada') else None, TR.get(n))
        c = q.v('SCALE', t.outputs[0], escala=1.0 if k == 'cielo' else float(V['gan']))
        q.sale(q.bruma(c, N_['oro']) if k in ('rio', 'cascada') else c, t.outputs[1] if k in ('cascada', 'sol') else None, k == 'cascada')
    elif n == 'arcade_vidrio':
        q.sale((0.62, 0.85, 1.0), 0.07)
    else:                                                       # cromo: el mismo cielo falso que el motor
        g = q.n('ShaderNodeNewGeometry')
        r = q.n('ShaderNodeVectorMath', operation='REFLECT')
        q.une(q.v('SCALE', g.outputs['Incoming'], escala=-1.0), r.inputs[0])
        q.une(g.outputs['Normal'], r.inputs[1])
        s = q.n('ShaderNodeSeparateXYZ')
        q.une(r.outputs[0], s.inputs[0])
        y, nor = s.outputs[2], s.outputs[1]
        c = q.mezcla(q.paso(y, -0.5, 0.0), (0.05, 0.035, 0.085), (0.27, 0.15, 0.27))
        c = q.mezcla(q.paso(y, 0.02, 0.45), c, (0.10, 0.105, 0.20))
        c = q.v('ADD', c, q.v('SCALE', (0.95, 0.92, 1.1), escala=q.paso(q.f('ADD', q.f('MULTIPLY', y, 0.75), q.f('MULTIPLY', nor, -0.45)), 0.62, 0.86)))
        c = q.v('ADD', c, q.v('SCALE', (0.7, 0.2, 0.3), escala=q.f('MULTIPLY', q.paso(nor, 0.8, 0.98), q.paso(y, -0.1, 0.1))))
        q.sale(q.bruma(c))


# ---------- lo que pone el motor ----------
def mat(c, luz=0.0, rug=0.6, metal=0.0):
    m = bpy.data.materials.new('b')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*a_lineal(hexa(c)), 1)
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = rug, metal
    b.inputs['Emission Color'].default_value = (*a_lineal(hexa(c)), 1)
    b.inputs['Emission Strength'].default_value = luz
    return m


with open(os.path.join(TEX, 'atlas.json'), encoding='utf-8') as fh:
    Malla.ATLAS = json.load(fh)
MURO = Malla()
TUBOS = {}
NEON = {'cian': 0x45CFFF, 'rosa': 0xFF55DC, 'violeta': 0x9A5CFF, 'ambar': 0xFFC070, 'verde': 0x4DFFB0}
vacio = [(-4.5, 4.5, -6.75, 1.05)]


def tono_muro(x, z):
    if math.hypot(x - H['cup'][0], z - H['cup'][1]) < 3.2:
        return 'verde'
    if z < -6.2:
        return 'rosa'
    if 0.9 < z < 2.7 and abs(x) < 4.5:
        return 'ambar'
    return 'cian' if x < 0 else 'violeta'


def en_vacio(x, z):
    """El motor no dibuja los muros que caen dentro de un vacío (openEdges)."""
    for p in (v['poly'] for v in H['pits']):
        if sum((a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0] for a, b in zip(p, p[1:] + p[:1])) % 2:
            return True
    return False


o_ = H['outline']
for p, q in [*zip(o_, o_[1:] + o_[:1]), *H['walls']]:
    if en_vacio((p[0] + q[0]) / 2, (p[1] + q[1]) / 2):
        continue
    L = math.dist(p, q)
    n = max(1, round(L / 0.5))
    d = np.array([q[0] - p[0], q[1] - p[1]]) / L
    nrm = np.array([-d[1], d[0]])
    pts = [np.array(p) + d * L * i / n for i in range(n + 1)]
    y = [alto(*(c + 0 * nrm)) for c in pts]
    y = [max(alto(*(c + nrm * 0.3)), alto(*(c - nrm * 0.3))) if -14 < c[1] < 13 else v for c, v in zip(pts, y)]
    for i in range(n):
        for s in (1, -1):
            A, C = pts[i] + nrm * 0.15 * s, pts[i + 1] + nrm * 0.15 * s
            f = [(A[0], y[i], A[1]), (C[0], y[i + 1], C[1]), (C[0], y[i + 1] + 0.30, C[1]), (A[0], y[i] + 0.30, A[1])]
            MURO.cara(YO, f if s > 0 else f[::-1], 'noche')
        A, C, E_, F = pts[i] + nrm * 0.15, pts[i + 1] + nrm * 0.15, pts[i + 1] - nrm * 0.15, pts[i] - nrm * 0.15
        MURO.cara(YO, [(A[0], y[i] + 0.3, A[1]), (C[0], y[i + 1] + 0.3, C[1]), (E_[0], y[i + 1] + 0.3, E_[1]), (F[0], y[i] + 0.3, F[1])], 'canto_osc')
    c = tono_muro((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
    TUBOS.setdefault(c, Malla()).tubo([(k[0], v + 0.32, k[1]) for k, v in zip(pts, y)], 0.045, 8, 'n_cian')
MURO.objeto('muros', mat(0x2B3357, 0, 0.5, 0.35))
for k, m in TUBOS.items():
    m.objeto('tubo_' + k, mat(NEON[k], 1.5))
X = {}


def suelto(c, luz=0.0):
    return X.setdefault((c, luz), Malla())


for i, b in enumerate(H['bumpers']):
    c = (0x35B8E8, 0xE050C8, 0xF0C848)[i % 3]
    M = Marco((b['x'], alto(b['x'], b['z']), b['z']))
    suelto(0x9A9CB0).torno(M, [(0.58, 0), (0.54, 0.05)], 24, 'metal', tapa='metal')
    suelto(c, 1.6).torno(M, [(0.4, 0.05), (0.4, 0.24)], 24, 'metal')
    suelto(c).torno(M, [(0.4, 0.24), (0.5, 0.27), (0.5, 0.38), (0.3, 0.47)], 24, 'metal')
    suelto(c, 1.4).torno(M.por((0, 0.47, 0)), [(0.3, 0), (0.26, 0.02)], 24, 'metal', tapa='metal')
for b in H['movers']:
    M = Marco((b['x'], alto(b['x'], b['z']), b['z']))
    suelto(0x4A4E78).caja(M, (-b['w'] / 2, 0.02, -b['d'] / 2), (b['w'] / 2, 0.4, b['d'] / 2), 'metal', 0.05)
    suelto(0x15161F).caja(M, (-1.5, 0.004, -0.32), (1.5, 0.012, 0.32), 'metal')
for b in H['boosts']:
    M = Marco((b['x'], alto(b['x'], b['z']), b['z']), math.atan2(*b['dir']))
    suelto(0x6A6C80).caja(M, (-b['d'] / 2, 0.002, -b['w'] / 2), (b['d'] / 2, 0.02, b['w'] / 2), 'metal')
    for k in range(3):
        z = -0.42 + k * 0.3
        suelto(0xFFD090, 0.6 + 0.6 * k).mete(M(np.array([(-0.32, 0.024, z), (0, 0.024, z + 0.26), (0.32, 0.024, z), (0.32, 0.024, z + 0.15), (0, 0.024, z + 0.41), (-0.32, 0.024, z + 0.15)])), [(0, 1, 4, 5), (1, 2, 3, 4)], [[(0, 0)] * 4] * 2)
tx, tz = H['tee']
M = Marco((tx, 0, tz))
suelto(0x3A3F55).torno(M, [(0.78, 0), (0.75, 0.03)], 40, 'metal', tapa='metal')
suelto(0x55FF80, 1.4).torno(M.por((0, 0.03, 0)), [(0.68, 0), (0.66, 0.006)], 40, 'metal', tapa='metal')
suelto(0x2E8A3C).torno(M.por((0, 0.036, 0)), [(0.58, 0), (0.58, 0.004)], 40, 'metal', tapa='metal')
hx, hz = H['cup']
M = Marco((hx, 0, hz))
suelto(0x101010).torno(M, [(0.24, -0.4), (0.24, 0.004)], 24, 'metal', liso=False)
suelto(0x101010).torno(M.por((0, -0.2, 0)), [(0.001, 0), (0.24, 0)], 24, 'metal', tapa='metal')
suelto(0xE8E8F0, 0.2).torno(M, [(0.02, 0), (0.02, 1.7)], 8, 'metal')
suelto(0x9FE8E0, 0.2).caja(M, (0, 1.3, -0.01), (0.55, 1.68, 0.01), 'metal')
# bolas de acero, fichas: la misma cuenta que ciudadArcade.js, en el segundo --t
for q in V['vias']:
    P = np.array(q['p'])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([P, P[:1]]), axis=0), axis=1))]
    for k in range(q['n']):
        d = (a.t * q['v'] + s[-1] * k / q['n']) % s[-1]
        c = [np.interp(d, s, np.r_[P[:, i], P[0, i]]) for i in range(3)]
        X.setdefault('cromo', Malla()).bola(Marco(c), (0, 0, 0), 0.62, 'metal', 24, 16)
for k, m in X.items():
    m.objeto(str(k), bpy.data.materials['arcade_cromo'] if k == 'cromo' else mat(k[0], k[1]))
fichas = Malla()
rng = np.random.default_rng(3)
E = np.array(V['rio']['eje'])
for _ in range(240):
    i = rng.uniform(0, len(E) - 1.01)
    p = E[int(i)] + (E[int(i) + 1] - E[int(i)]) * (i % 1)
    g = rng.uniform(0, math.tau)
    r = p[2] * 0.85 * rng.uniform(-1, 1)
    fichas.torno(Marco((p[0] + r, V['rio']['y'], p[1]), g, rng.normal(0, 0.35)), [(0.4, 0), (0.4, 0.09)], 14, 'n_oro', liso=False, tapa='ficha')
c = V['cascada']
b0, b1, la = np.array(c['boca']), np.array(c['fin']), np.array(c['lado'])
for _ in range(80):
    t = rng.random()
    p = np.array([b0[0] + (b1[0] - b0[0]) * t, b0[1] + (b1[1] - b0[1]) * t ** c['exp'], b0[2] + (b1[2] - b0[2]) * t]) + la * rng.normal(0, 0.45) * (c['ancho'][0] + (c['ancho'][1] - c['ancho'][0]) * t) + [0, 0.25, 0]
    fichas.torno(Marco(p, rng.uniform(0, 6), rng.uniform(0, 6)), [(0.36, 0), (0.36, 0.08)], 14, 'n_oro', liso=False, tapa='ficha', fondo='ficha')
fm = bpy.data.materials.new('fichas')
q = Nodos(fm)
t = q.imagen(ATLAS, 'UVMap')
q.sale(q.bruma(q.v('SCALE', t.outputs[0], escala=float(V['gan'])), N_['oro']), dos=True)
fichas.objeto('fichas', fm)

# ---------- luces del tema, solo para el campo y los bultos ----------
with open(os.path.join(HERE, '..', '..', '..', 'src', 'game', 'themes.js'), encoding='utf-8') as fh:
    tema = re.search(r'\n  neon: \{(.*?)\n  \},', fh.read(), re.S).group(1)
num = lambda k, d: (lambda m: float(m.group(1)) if m else d)(re.search(k + r':\s*([\d.]+)[,\s]', tema))
hx_ = lambda k, d: (lambda m: int(m.group(1), 16) if m else d)(re.search(k + r':\s*0x([0-9a-fA-F]{6})', tema))
sd = [float(v) for v in re.search(r'sunDir:\s*\[([^\]]+)\]', tema).group(1).split(',')]
li = bpy.data.lights.new('sol', 'SUN')
li.energy, li.color, li.angle = num('sunIntensity', 1.2), a_lineal(hexa(hx_('sunColor', 0xffffff))), 0.05
o = bpy.data.objects.new('sol', li)
sc.collection.objects.link(o)
o.rotation_euler = B(*sd).to_track_quat('Z', 'Y').to_euler()
for c_, d_ in zip(re.findall(r'0x([0-9a-f]{6})', re.search(r'rim:\s*\[([^\]]+)\]', tema).group(1)), ((-12, 6, -10), (12, 6, 8))):   # contraluces de environment.js
    li = bpy.data.lights.new('rim', 'SUN')
    li.energy, li.color, li.use_shadow = 1.4, a_lineal(hexa(int(c_, 16))), False
    o = bpy.data.objects.new('rim', li)
    sc.collection.objects.link(o)
    o.rotation_euler = B(*d_).to_track_quat('Z', 'Y').to_euler()
w = bpy.data.worlds.new('w')
sc.world = w
w.use_nodes = True
bg = w.node_tree.nodes['Background']
bg.inputs[0].default_value = (*a_lineal(hexa(hx_('hemiSky', hx_('skyHorizon', 0x8A2F86)))), 1)
bg.inputs[1].default_value = num('ambient', 0.6) / math.pi

bpy.ops.preferences.addon_enable(module='cycles')
sc.render.engine = 'CYCLES'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'OPTIX'
    pr.get_devices()
    for q in pr.devices:
        q.use = q.type == 'OPTIX'
    sc.cycles.device = 'GPU'
except Exception as e:  # noqa: BLE001
    print('sin GPU:', e)
sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces, sc.cycles.transparent_max_bounces = a.muestras, False, 1, 24
sc.view_settings.view_transform = 'Raw'
sc.render.image_settings.file_format = 'OPEN_EXR'
sc.render.image_settings.color_depth = '16'
cam = bpy.data.cameras.new('cam')
co = bpy.data.objects.new('cam', cam)
sc.collection.objects.link(co)
sc.camera = co
cam.clip_start, cam.clip_end, cam.sensor_fit = 0.05, 600, 'VERTICAL'


def juego(x, z, mx, mz, zoom=1.0):
    y, d = alto(x, z), Vector((mx - x, mz - z)).normalized()
    return (x - d.x * 3.5 * zoom, y + 1.6 * (0.85 + 0.15 * zoom), z - d.y * 3.5 * zoom), (x + d.x * 2.2, y + 0.15, z + d.y * 2.2), 55, (1600, 900), (x, z)


vistas = {
    'iso': ((13.0, 16.5, 30.0), (-0.6, 2.2, -4.0), 54, (1600, 900), None), 'salida': ((-5.4, 4.2, 14.4), (-3.9, 1.6, 2.0), 62, (1600, 900), H['tee']),
    'planta': ((0, 66, 1.5), (0, 0, 0.2), 46, (1400, 1400), H['tee']), 'pinball': ((7.0, 11.5, 4.0), (-4.6, 0.8, -15.0), 58, (1600, 900), None),
    'tee': juego(tx, tz, tx, 0), 'tee_puente': juego(tx, tz, 2, 2), 'puente': juego(-5.6, 1.8, 6, 1.8), 'mesa': juego(-6.15, -9.5, 6, -9.5), 'mesa_sur': juego(6.15, -9.5, 6.15, 0),
    'green': juego(6.15, 4.5, 6.15, 9.3), 'este': juego(6.15, 1.8, 6.15, 8), 'oeste': juego(-6.15, 0, -6.15, -8), 'general': ((0, 24.5, 21.5), (0, 0, 0), 55, (1600, 900), H['tee']),
}
for n in (a.vistas.split(',') if a.vistas else vistas):
    pos, mira, fov, (rx, ry), bola = vistas[n]
    b = None
    if bola:
        bm = Malla()
        bm.bola(Marco((bola[0], alto(*bola) + 0.17, bola[1])), (0, 0, 0), 0.13, 'metal', 24, 16)
        b = bm.objeto('bola', mat(0xFFFFFF, 0.15))
    p, q = B(*pos), B(*mira)
    co.location = p
    co.rotation_euler = (q - p).to_track_quat('-Z', 'Y').to_euler() if n != 'planta' else (math.atan2(1.3, 66), 0, 0)
    cam.angle = math.radians(fov)
    sc.render.resolution_x, sc.render.resolution_y = int(rx * a.escala), int(ry * a.escala)
    sc.render.filepath = os.path.join(a.out, n + '.exr')
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath)
    W, Hh = im.size
    px = np.zeros(W * Hh * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(Hh, W, 4)[..., :3].astype(float)
    # resplandor corto del motor (UnrealBloomPass 0,14, umbral 0,85)
    br = px * (px.max(-1, keepdims=True) > 0.85)
    br = np.minimum(br, 4)
    halo = np.zeros_like(br)
    for s_ in (3, 8, 20):
        s_ = s_ * W / 1600
        z = int(s_ * 3)
        ext = np.pad(br, ((z, z), (z, z), (0, 0)))
        eh, ew = ext.shape[:2]
        fy, fx = np.fft.fftfreq(eh)[:, None], np.fft.rfftfreq(ew)[None]
        k = np.exp(-2 * (math.pi * s_) ** 2 * (fx ** 2 + fy ** 2))
        halo += np.stack([np.fft.irfft2(np.fft.rfft2(ext[..., c]) * k, (eh, ew))[z:z + Hh, z:z + W] for c in range(3)], -1)
    px = aces(px + 0.14 * halo)
    out = bpy.data.images.new('s', W, Hh)
    out.colorspace_settings.name = 'Non-Color'
    out.pixels.foreach_set(np.concatenate([px, np.ones((Hh, W, 1))], -1).astype(np.float32).ravel())
    for fmt, f in (('PNG', n + '.png'), *([('WEBP', f'render-{n}.webp')] if a.webp else [])):
        out.file_format = fmt
        out.filepath_raw = os.path.join(a.out, f)
        out.save(quality=88) if fmt == 'WEBP' else out.save()
    bpy.data.images.remove(im)
    bpy.data.images.remove(out)
    os.remove(sc.render.filepath)
    if b:
        bpy.data.objects.remove(b)
    print('render', n)
