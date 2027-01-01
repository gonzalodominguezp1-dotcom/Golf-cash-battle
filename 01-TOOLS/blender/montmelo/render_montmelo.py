# Imágenes de comprobación del Circuito de Montmeló (EEVEE) desde montmelo.blend, sin guardar nada en él.
#   blender --background montmelo.blend --python render_montmelo.py -- --out <carpeta> [--vistas a,b] [--ancho 960]
# Vistas: juego_<curva o metros>, aire_<zona A..F>, general, cenital, portada. La luz imita la hora dorada del motor; no es
# la del juego ni lleva su hierba, sus árboles ni los turbos.
import argparse
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--vistas', default='')
ap.add_argument('--ancho', type=int, default=960)
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
L = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'layout.json'), encoding='utf-8'))
C, T = np.array(L['center']), np.array(L['turns'])
n = len(C)
idx = [int(np.argmin(np.hypot(*(C - t).T))) for t in T]

sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'
sc.eevee.taa_render_samples = 24
sc.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('w')
w.use_nodes = True
bg = w.node_tree.nodes['Background']
bg.inputs['Color'].default_value, bg.inputs['Strength'].default_value = (0.62, 0.74, 0.95, 1), 0.75
sc.world = w
sol = bpy.data.objects.new('sol', bpy.data.lights.new('sol', 'SUN'))
sol.data.energy, sol.data.color, sol.data.angle = 3.6, (1.0, 0.86, 0.66), 0.02
sol.rotation_euler = Vector((0.62, 0.5, -0.5)).to_track_quat('-Z', 'Y').to_euler()
sc.collection.objects.link(sol)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.clip_end, cam.data.clip_start = 700, 0.05
sc.collection.objects.link(cam)
sc.camera = cam


def juego(i):
    """Como la cámara del juego: 3,5 m por detrás y 2,2 m por encima."""
    p, q = C[(i - 14) % n], C[(i + 22) % n]
    return (p[0], -p[1], 2.2), (q[0], -q[1], 0.5), 24


V = {f'juego_{k + 1}': juego(i - 16) for k, i in enumerate(idx)}
V.update({f'juego_m{m}': juego(int(m / 0.25)) for m in (0, 20, 45, 65, 150, 250, 270, 290, 350)})
V['juego_salida'] = juego(-24)
V.update({
    'aire_A': ((8, -52, 26), (16, -14, 0), 26), 'aire_B': ((-82, -34, 24), (-48, -6, 0), 28), 'aire_C': ((-44, 36, 24), (-32, 4, 0), 28),
    'aire_D': ((-34, 40, 22), (-4, 8, 0), 28), 'aire_E': ((66, -22, 22), (43, 9, 0), 26), 'aire_F': ((92, 12, 22), (56, -6, 0), 28),
    'aire_G': ((20, 44, 20), (12, -4, 0), 26),
    'general': ((20, -92, 66), (2, 0, 0), 28), 'norte': ((-20, 110, 60), (0, 0, 0), 28), 'portada': ((84, -50, 38), (18, 1, 0), 27),
})
os.makedirs(a.out, exist_ok=True)
for v in (a.vistas.split(',') if a.vistas else V):
    sc.render.resolution_x = a.ancho
    sc.render.resolution_y = a.ancho * 10 // 16 if v == 'portada' else a.ancho * 9 // 16
    if v == 'cenital':
        cam.data.type, cam.data.ortho_scale = 'ORTHO', 190
        cam.location, cam.rotation_euler = (0, 0, 200), (0, 0, 0)
    else:
        o, t, f = V[v]
        cam.data.type, cam.data.lens = 'PERSP', f
        cam.location = o
        cam.rotation_euler = (Vector(t) - Vector(o)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(a.out, f'{v}.png')
    bpy.ops.render.render(write_still=True)
