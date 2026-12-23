"""Renders de comprobación de galaxia.blend, con piezas provisionales de lo que pone el motor. No toca el .blend ni el glb.

    blender -b galaxia.blend -P ver_galaxia.py -- --out DIR [--vistas tee,cup] [--muestras 48] [--res 1280x720]
"""
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--vistas', default='')
ap.add_argument('--muestras', type=int, default=48)
ap.add_argument('--res', default='1280x720')
ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
with open(os.path.join(a.tmp, 'malla.json'), encoding='utf-8') as fh:
    d = json.load(fh)
P = [Vector((x, -z, h)) for x, z, h, _, _ in d['puntos']]
h = d['hoyo']
sc = bpy.context.scene


def alto(x, y):
    return min(P, key=lambda q: (q.x - x) ** 2 + (q.y - y) ** 2).z


def mat(n, c, e=0.0):
    m = bpy.data.materials.new(n)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Emission Color'].default_value = (*c, 1)
    b.inputs['Emission Strength'].default_value = e
    b.inputs['Roughness'].default_value = 0.35
    return m


blanco, oscuro, oro, rojo = mat('v_b', (0.9, 0.9, 0.9)), mat('v_o', (0.02, 0.025, 0.06)), mat('v_l', (0.9, 0.55, 0.12), 0.3), mat('v_r', (0.8, 0.05, 0.05))


def pinta(m):
    bpy.context.object.data.materials.append(m)


def caja(x, y, z, sx, sy, sz, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z), rotation=rot)
    bpy.context.object.scale = (sx, sy, sz)
    pinta(m)


# bola, copa, bandera, rampas, looping y aceleradores: solo bultos
tx, ty = h['tee'][0], -h['tee'][1]
cx, cy = h['cup'][0], -h['cup'][1]
hz = alto(cx, cy)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.07, location=(tx, ty, alto(tx, ty) + 0.07))
pinta(blanco)
bpy.ops.mesh.primitive_cylinder_add(radius=0.24, depth=0.4, end_fill_type='NOTHING', location=(cx, cy, hz - 0.2))
pinta(oscuro)
bpy.ops.mesh.primitive_cylinder_add(radius=0.015, depth=1.6, location=(cx, cy, hz + 0.6))
pinta(blanco)
caja(cx + 0.25, cy, hz + 1.22, 0.5, 0.01, 0.32, rojo)
for r in h['ramps']:
    dx, dy = r['dir'][0], -r['dir'][1]
    c = Vector((r['x'], -r['z'], alto(r['x'], -r['z'])))
    s = Vector((-dy, dx, 0)) * r['w'] / 2
    f = Vector((dx, dy, 0)) * r['d'] / 2
    up = Vector((0, 0, r['h']))
    me = bpy.data.meshes.new('rampa')
    me.from_pydata([c - f - s, c - f + s, c + f + s, c + f - s, c + f + s + up, c + f - s + up], [], [(0, 1, 4, 5), (3, 5, 4, 2), (0, 5, 3), (1, 2, 4)])
    me.materials.append(oro)
    sc.collection.objects.link(bpy.data.objects.new('rampa', me))
for l in h['loops']:
    bpy.ops.mesh.primitive_torus_add(major_radius=l['radius'], minor_radius=0.06, location=(l['x'], -l['z'], alto(l['x'], -l['z']) + l['radius'] + 0.05), rotation=(math.pi / 2, 0, 0))
    pinta(oro)
for b in h['boosts']:
    z = alto(b['x'], -b['z'])
    caja(b['x'], -b['z'], z + 0.02, b['w'], b['d'], 0.02, oscuro)
    caja(b['x'], -b['z'], z + 0.035, b['w'] * 0.4, b['d'] * 0.4, 0.01, oro, (0, 0, math.pi / 4))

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
sc.cycles.samples = a.muestras
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.cycles.transparent_max_bounces = 16
sc.render.resolution_x, sc.render.resolution_y = (int(v) for v in a.res.split('x'))
sc.view_settings.view_transform = 'Standard'


def lampara(n, color, w, hacia, ang=0.01):
    li = bpy.data.lights.new(n, 'SUN')
    li.energy, li.color, li.angle = w, color, ang
    o = bpy.data.objects.new(n, li)
    sc.collection.objects.link(o)
    o.rotation_euler = Vector(hacia).to_track_quat('Z', 'Y').to_euler()


# luces del tema `galaxia` (src/game/themes.js): sol, relleno turquesa y cielo/suelo del ambiente
lampara('sol', (1.0, 0.95, 0.88), 2.6, (0.4, 0.48, 0.78))
lampara('relleno', (0.43, 0.89, 1.0), 0.5, (-10, -7, 5), 0.5)
lampara('cielo', (0.62, 0.71, 1.0), 0.55, (0, 0, 1), 3.0)
lampara('suelo', (0.35, 0.25, 0.62), 0.45, (0.1, -0.2, -1), 3.0)
for ob in bpy.data.objects:
    q = ob
    while q:
        if q.name.startswith('nofog_'):
            ob.visible_shadow = ob.visible_diffuse = False
            break
        q = q.parent
cam = bpy.data.cameras.new('cam')
co = bpy.data.objects.new('cam', cam)
sc.collection.objects.link(co)
sc.camera = co
cam.clip_start, cam.clip_end = 0.05, 5000
cam.lens_unit = 'FOV'
te = alto(tx, ty)
ramp = h['ramps'][-1]
rx, ry = ramp['x'], -ramp['z']
rz = alto(rx, ry)
vistas = {
    # nombre: posición, mira, campo vertical
    'overview': ((3, -50, 40), (2, -2.0, 0), 42),
    'cenital': ((1, -3.5, 62), (1, -3.4, 0), 40),
    'tee': ((tx - 3.5, ty, te + 1.6), (tx + 6.5, ty, te + 1.6 - 10 * math.tan(math.radians(14.6))), 55),
    'side': ((33, -26, 9), (1, -3, -0.5), 42),
    'below': ((-15, 13, -8), (3, 2, 0.5), 55),
    'cup': ((cx + 1.0, cy - 3.6, hz + 1.7), (cx, cy + 3.0, hz + 0.35), 55),
    'salto': ((rx + 0.6, ry - 4.2, rz + 1.8), (rx + 0.4, ry + 4, rz - 0.2), 55),
    'ola': ((3.6, -14.8, 2.2), (-3.5, -9.5, -0.4), 50),
    'suelo': ((-1.5, -6.3, 1.1), (2.5, -4.6, 0), 45),
}
for n in (a.vistas.split(',') if a.vistas else vistas):
    pos, mira, fov = vistas[n]
    co.location = pos
    co.rotation_euler = (Vector(mira) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    cam.sensor_fit = 'VERTICAL'
    cam.angle = math.radians(fov)
    sc.render.filepath = os.path.join(a.out, n + '.png')
    bpy.ops.render.render(write_still=True)
    print('render', sc.render.filepath)
