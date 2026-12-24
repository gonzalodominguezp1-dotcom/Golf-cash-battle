"""Renders de comprobación de canon.blend con piezas provisionales de lo que pone el motor (muros, tonel, rampas, arena,
bandera, bola) y su misma luz y niebla. No toca el .blend ni el glb.

    blender -b canon.blend -P ver_canon.py -- --out DIR [--vistas ref1,ref2,plaza] [--res 1280x720] [--muestras 24]
"""
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--vistas', default='')
ap.add_argument('--muestras', type=int, default=24)
ap.add_argument('--res', default='1280x720')
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'islas')]
import terreno as T  # noqa: E402

L = T.Trazado(json.load(open(os.path.join(HERE, 'layout.json'), encoding='utf-8')))
d, sc = L.d, bpy.context.scene
C = bpy.data.collections.new('ver')
sc.collection.children.link(C)


def mat(n, c, e=0.0, img=None):
    m = bpy.data.materials.new('v_' + n)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = T.lin(c)
    b.inputs['Roughness'].default_value = 0.8
    b.inputs['Emission Color'].default_value = T.lin(c)
    b.inputs['Emission Strength'].default_value = e
    return m


def malla(n, v, f, m):
    me = bpy.data.meshes.new(n)
    me.from_pydata([tuple(p) for p in v], [], f)
    me.materials.append(m)
    ob = bpy.data.objects.new(n, me)
    C.objects.link(ob)
    return ob


piedra, tapa, arena, duela, hierro, rojo, blanco, tablon = (mat(*q) for q in (('piedra', 0x9c8064), ('tapa', 0xae9474), ('arena', 0xe8d0a0), ('duela', 0x9c6236), ('hierro', 0x50565f), ('rojo', 0xc8452c), ('blanco', 0xf4f4f4), ('tablon', 0xa8703f)))
verde = mat('verde', 0x4b9a2e)
caja = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
for p0, p1 in L.segs:
    A, B = Vector((*p0, 0)), Vector((*p1, 0))
    m = (A + B) / 2
    if L.zona_puentes.contains(T.Point(m.xy)) or (L.vacios.buffer(-0.05).contains(T.Point(m.xy))):
        continue
    if any(T.Point(m.xy).within(q) for q in [T.pol((-13.2, -9.4), (-8.8, -9.4), (-8.8, -7), (-13.2, -7))]):
        continue
    e = (B - A).normalized()
    s = Vector((-e.y, e.x, 0)) * 0.15
    n = max(1, int((B - A).length / 0.4))
    for i in range(n):
        p, q = A.lerp(B, i / n), A.lerp(B, (i + 1) / n)
        for h0, h1, k, mt in ((-0.02, 0.29, 0.93, piedra), (0.29, 0.37, 1.0, tapa)):
            z = lambda w: Vector((0, 0, L.suelo(w.x, w.y)))
            u = Vector((0, 0, 1))
            g = e * (0.008 if n > 1 else 0)
            v = [p - s * k + z(p) + u * h0 + g, q - s * k + z(q) + u * h0 - g, q + s * k + z(q) + u * h0 - g, p + s * k + z(p) + u * h0 + g]
            v += [w + u * (h1 - h0) for w in v]
            malla('muro', v, caja, mt)
for q in d['sand']:
    n, x, y = 28, q['x'], -q['z']
    malla('arena', [(x + math.cos(math.tau * i / n) * q['w'] / 2, y + math.sin(math.tau * i / n) * q['d'] / 2, L.suelo(x, y) + 0.03) for i in range(n)], [tuple(range(n))], arena)
for r in d['ramps']:
    x, y, w, l = r['x'], -r['z'], r['w'] / 2, r['d'] / 2
    z = L.suelo(x, y - l + 0.1)
    malla('rampa', [(x - w, y - l, z), (x + w, y - l, z), (x + w, y + l, z), (x - w, y + l, z), (x - w, y - l, z + 0.01), (x + w, y - l, z + 0.01), (x + w, y + l, z + r['h']), (x - w, y + l, z + r['h'])], caja, tablon)
for l in d['loops']:
    R, w, n = l['radius'], 1.2, 48
    for r0, r1, mt, w0, w1 in ((R, R + 0.02, verde, -w, w), (R + 0.02, R + 0.16, duela, -w, w), (R - 0.02, R + 0.2, hierro, -w - 0.05, -w + 0.1), (R - 0.02, R + 0.2, hierro, w - 0.1, w + 0.05), (R + 0.05, R + 0.2, hierro, -0.1, 0.1)):
        v, f = [], []
        for i in range(n):
            t = math.tau * i / n
            for rr, ww in ((r0, w0), (r0, w1), (r1, w1), (r1, w0)):
                v.append((l['x'] + ww, -l['z'] + math.sin(t) * rr, R + 0.0 - math.cos(t) * rr))
        for i in range(n):
            j = (i + 1) % n
            f += [(i * 4 + k, i * 4 + (k + 1) % 4, j * 4 + (k + 1) % 4, j * 4 + k) for k in range(4)]
        malla('tonel', v, f, mt)
for b in d['bumpers']:
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=b['r'], location=(b['x'], -b['z'], L.suelo(b['x'], -b['z']) + 0.1))
    bpy.context.object.data.materials.append(piedra)
cx, cy = L.copa
cz = L.suelo(cx, cy)
malla('palo', [(cx + dx, cy + dy, cz + h) for h in (-0.2, 2.0) for dx, dy in ((-0.02, -0.02), (0.02, -0.02), (0.02, 0.02), (-0.02, 0.02))], caja, blanco)
malla('bandera', [(cx, cy, cz + 2), (cx, cy, cz + 1.5), (cx + 0.7, cy, cz + 1.75)], [(0, 1, 2)], rojo)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.13, location=(*L.tee, L.suelo(*L.tee) + 0.13))
bpy.context.object.data.materials.append(blanco)

# luz y niebla del tema granCanon (themes.js)
sol = bpy.data.objects.new('sol', bpy.data.lights.new('sol', 'SUN'))
sol.data.energy, sol.data.color, sol.data.angle = 4.6, T.lin(0xffd6a4)[:3], 0.01
sol.rotation_euler = Vector((-0.7, -0.34, 0.56)).to_track_quat('Z', 'Y').to_euler()
C.objects.link(sol)
w = bpy.data.worlds.new('w')
sc.world = w
w.use_nodes = True
nt = w.node_tree
bg = nt.nodes['Background']
bg.inputs['Color'].default_value = T.lin(0xe6c0a4)
bg.inputs['Strength'].default_value = 0.75
for mt in list(bpy.data.materials):  # niebla lineal de 48 a 230 m
    if not mt.node_tree or mt.name in ('lamp_glow',):
        continue
    nt = mt.node_tree
    out = next((q for q in nt.nodes if q.type == 'OUTPUT_MATERIAL'), None)
    if not out or not out.inputs['Surface'].links:
        continue
    src = out.inputs['Surface'].links[0].from_socket
    cam, mr, em, mx = (nt.nodes.new(k) for k in ('ShaderNodeCameraData', 'ShaderNodeMapRange', 'ShaderNodeEmission', 'ShaderNodeMixShader'))
    mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 48, 230
    em.inputs['Color'].default_value = T.lin(0xe2a27a)
    nt.links.new(cam.outputs['View Z Depth'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], mx.inputs['Fac'])
    nt.links.new(src, mx.inputs[1]), nt.links.new(em.outputs['Emission'], mx.inputs[2])
    nt.links.new(mx.outputs['Shader'], out.inputs['Surface'])

sc.render.engine = 'BLENDER_EEVEE'
sc.eevee.taa_render_samples = a.muestras
sc.view_settings.view_transform = 'AgX'
try:
    sc.view_settings.look = 'AgX - Medium High Contrast'
except TypeError:
    pass
sc.view_settings.exposure = 0.35
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.clip_end = 700
C.objects.link(cam)
sc.camera = cam
sc.render.resolution_x, sc.render.resolution_y = (int(v) for v in a.res.split('x'))
VISTAS = {  # cámara y mira en coordenadas del juego (x, y, z), lente
    'ref1': ((-4, 25, 33), (0.6, -2.5, 0.5), 36),
    'ref2': ((29, 21, 24), (-0.5, -2.5, -0.5), 36),
    'cenital': ((0.5, 62, 0.01), (0.5, 0, 0), 50),
    'plaza': ((12.5, 6.5, 14.5), (3, 0, 5.4), 32),
    'viaducto': ((-9.5, 4.2, 20.5), (-5.8, 0, 9.2), 34),
    'puentes': ((20, 6.5, 9.5), (10, 0, 0.5), 34),
    'green': ((-3, 6.0, -3.5), (-9.6, 0.8, -12.5), 32),
    'roca': ((13.5, 1.8, 19), (4.5, -3.2, 10.5), 34),
    'arco': ((-20, 5.2, 8.5), (-7, -0.3, 3), 36),
    'molino': ((-2.5, 4.5, -8.4), (-7.6, 0.9, -1.5), 32),
    'torre': ((21.5, 5.5, 6.5), (13.5, 0.8, -3), 34),
    'cueva': ((2.6, 3.4, 12.6), (-1.0, 0.2, 5.6), 34),
    'juego': ((-14.6, 4.4, 20.5), (-13.2, 0.8, 8), 30),
    'vuelta': ((12, 5, 1), (7, 0, -8), 32),
}
for k, (c, m, f) in VISTAS.items():
    if a.vistas and k not in a.vistas.split(','):
        continue
    p, q = Vector((c[0], -c[2], c[1])), Vector((m[0], -m[2], m[1]))
    cam.location = p
    cam.rotation_euler = (q - p).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = f
    sc.render.filepath = os.path.join(a.out, k + '.png')
    bpy.ops.render.render(write_still=True)
    print('vista', k)
