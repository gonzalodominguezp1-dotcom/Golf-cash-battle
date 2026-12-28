"""Construye public/models/mansion-blender.glb. Con el módulo bpy (pip install bpy numpy scipy shapely pillow):

    python 01-TOOLS/blender/mansion/build_mansion.py [--solo casa|exterior] [--glb fichero] [--tmp carpeta]
"""
import argparse
import json
import os
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.dont_write_bytecode = True
ap = argparse.ArgumentParser()
ap.add_argument('--solo'); ap.add_argument('--glb', default=str(HERE.parents[2] / 'public/models/mansion-blender.glb'))
ap.add_argument('--tmp', default=os.path.join(tempfile.gettempdir(), 'mansion'))
a = ap.parse_args()
subprocess.run([sys.executable, str(HERE / 'texturas.py'), os.path.join(a.tmp, 'tex')], check=True)
subprocess.run(['node', str(HERE / 'alturas.mjs')], check=True)
import bpy  # noqa: E402
import comun as C  # noqa: E402

C.empieza(a.tmp)
antes = 0
for parte in ('exterior', 'casa'):
    if a.solo in (None, parte):
        __import__(parte).construye(C)
        t = sum(C.NODOS.values()); print(f'{parte}: {t - antes} triángulos'); antes = t
C.kit.ROOT_OB['fires'] = json.dumps(C.FUEGOS, separators=(',', ':'))
C.kit.ROOT_OB['vida'] = json.dumps(C.VIDA, separators=(',', ':'))
bpy.ops.export_scene.gltf(filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL',
                          export_draco_mesh_compression_enable=False, export_extras=True, export_image_format='WEBP', export_image_quality=80,
                          export_tangents=False, export_animations=False)
# 'luz' sin luces: brilla igual en todas las calidades
raw = open(a.glb, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + n]); resto = raw[20 + n:]
for m in j['materials']:
    if m['name'] == 'mansion_luz':
        m['extensions'] = {'KHR_materials_unlit': {}}
        j['extensionsUsed'] = sorted({*j.get('extensionsUsed', []), 'KHR_materials_unlit'})
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(a.glb, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(js) + len(resto)) + struct.pack('<I4s', len(js), b'JSON') + js + resto)
C.kit.pack_glb(a.glb)
total, peso = sum(C.NODOS.values()), os.path.getsize(a.glb)
print(f'{total} triángulos, {len(C.NODOS)} nodos, {len(C.FUEGOS)} llamas, {peso / 1e6:.2f} MB')
assert total <= 150000 and peso <= 5e6, 'pasa del presupuesto'
