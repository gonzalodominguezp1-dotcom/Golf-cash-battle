"""Dentro de Blender: monta los nodos de nodos.npz con sus materiales y exporta el glb. Lo llama build_barco.py.

    blender -b -P monta.py -- carpeta_tmp salida.glb [--fotos carpeta] [--extra otros.npz]
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'islas')); sys.dont_write_bytecode = True
import kit  # noqa: E402

arg = sys.argv[sys.argv.index('--') + 1:]
TMP, GLB = Path(arg[0]), arg[1]
op = lambda k: arg[arg.index(k) + 1] if k in arg else None
bl = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1).astype(np.float32)
meta = json.loads((TMP / 'nodos.json').read_text(encoding='utf8'))
datos = np.load(TMP / 'nodos.npz')

kit.reset('barco', str(TMP / 'kit'))
MATS = {}
for t in meta['textura']:
    im = bpy.data.images.load(str(TMP / 'tex' / f'{t}.png')); im.name = f'barco_{t}'
    MATS[t] = kit.mat_pbr(f'barco_{t}', rough=dict(cubierta=0.72, madera=0.75, viga=0.62).get(t, 0.95), img=im, double=t in ('tela', 'bandera'))
MATS['liso'] = kit.mat_pbr('barco_liso', rough=0.8)
MATS['piel'] = kit.mat_pbr('barco_piel', rough=0.42)
MATS['metal'] = kit.mat_pbr('barco_metal', rough=0.38, metal=0.55)
MATS['luz'] = kit.mat_pbr('barco_luz', rough=1.0)


def objeto(nombre, p, n, uv, c, t, mat, padre=None, extras=None):
    me = bpy.data.meshes.new(nombre)
    me.vertices.add(len(p)); me.vertices.foreach_set('co', bl(p).ravel())
    me.loops.add(len(t)); me.loops.foreach_set('vertex_index', t)
    me.polygons.add(len(t) // 3); me.polygons.foreach_set('loop_start', np.arange(0, len(t), 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[t].astype(np.float32).ravel())
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.c_[c, np.ones(len(c))].astype(np.float32).ravel()); me.color_attributes.active_color = at
    me.polygons.foreach_set('use_smooth', np.ones(len(t) // 3, bool)); me.normals_split_custom_set_from_vertices(bl(n))
    me.materials.append(mat)
    ob = bpy.data.objects.new(nombre, me)
    for k, v in (extras or {}).items():
        ob[k] = v
    kit.COLL.objects.link(ob); ob.parent = padre or kit.ROOT_OB
    return ob


ejes = {k: kit.pivot(k, (x, -z, y)) for k, (x, y, z) in meta['ejes'].items()}
for q in meta['nodos']:
    objeto(q['nombre'], *(datos[f"{q['nombre']}/{k}"] for k in ('p', 'n', 'uv', 'c', 't')), MATS[q['tipo']], ejes.get(q['padre']), q['extras'])
for k, v in meta['raiz'].items():
    kit.ROOT_OB[k] = v
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL',
                          export_draco_mesh_compression_enable=False, export_extras=True, export_image_format='WEBP', export_image_quality=82,
                          export_tangents=False, export_animations=False)
# 'luz' sin luces: brilla igual en todas las calidades
raw = open(GLB, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + n]); resto = raw[20 + n:]
for m in j['materials']:
    if m['name'] == 'barco_luz':
        m['extensions'] = {'KHR_materials_unlit': {}}
        j['extensionsUsed'] = sorted({*j.get('extensionsUsed', []), 'KHR_materials_unlit'})
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(GLB, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(js) + len(resto)) + struct.pack('<I4s', len(js), b'JSON') + js + resto)
kit.pack_glb(GLB)

# ---------- fotos de comprobación (no van al juego) ----------
if op('--fotos'):
    fotos = Path(op('--fotos')); fotos.mkdir(parents=True, exist_ok=True)
    CUADROS = []             # (cuadro del golpe o None, quieto, objeto)
    if op('--extra'):       # tentáculos y mar, tal como los coloca assets/kraken.js (fotos.mjs)
        x = json.loads(Path(op('--extra')).read_text())
        for k, q in enumerate(x):
            p, nn, c = (np.array(q[a], float).reshape(-1, 3) for a in ('p', 'n', 'c'))
            CUADROS.append((q.get('cuadro'), q.get('quieto'), f'extra_{k}'))
            objeto(f'extra_{k}', p, nn, np.zeros((len(p), 2)), c, np.array(q['t'], np.int32), kit.mat_pbr(f'extra_{k}', rough=0.35 if q.get('mar') else 0.42))
    nt = MATS['luz'].node_tree; b = next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED')
    nt.links.new(next(q for q in nt.nodes if q.type == 'VERTEX_COLOR').outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.4
    S = bpy.context.scene
    S.render.engine = 'BLENDER_EEVEE'; S.render.resolution_x, S.render.resolution_y = 1120, 630
    S.view_settings.view_transform = 'AgX'; S.view_settings.exposure = 0.35
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.55, 0.42, 0.42, 1); bg.inputs['Strength'].default_value = 0.9
    sol = bpy.data.lights.new('sol', 'SUN'); sol.energy = 4.2; sol.color = (1, 0.78, 0.55); sol.angle = 0.03
    so = bpy.data.objects.new('sol', sol); S.collection.objects.link(so)
    d = Vector((-0.62, 0.5, 0.5)); so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()     # sunDir del tema, en ejes de Blender
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); S.collection.objects.link(co); S.camera = co
    # (posición, punto al que mira, campo de visión, con velas) en ejes del juego
    V = dict(general=((30, 17, 30), (0, 0, -2), 48, 1), salida=((0, 2.6, 29.6), (0, 0.8, 20), 60, 1), cubierta=((-4.2, 1.7, 12.4), (-3.6, 0.2, 5), 62, 1),
             brecha=((-3.4, 1.7, 2.6), (-2.4, 0, -5), 62, 1), pasarela=((3.4, 1.7, 0.8), (3.0, 0, -6), 62, 1), escalera=((-3.4, 1.7, -6.6), (-3.4, 0.8, -14), 62, 1),
             popa=((3.4, 3.1, -17.2), (0.4, 1.5, -23), 60, 1), planta=((0, 58, 0.01), (0, 0, 0), 56, 0), aerea=((-17, 16, 10), (0, 0, -4), 50, 0), kraken=((2, 3.5, -4), (14, 0.5, -13.5), 50, 1),
             mapa=((0, 45, 40), (0, 0, 0.4), 55, 0), mapa_velas=((0, 45, 40), (0, 0, 0.4), 55, 1), mapa_lado=((40, 45, 0.4), (0, 0, 0.4), 55, 1), rosca=((-5.2, 4.6, -0.6), (-9.0, 4.6, -5), 75, 0), punta=((0.9, 1.5, 8.2), (-1.2, .3, 5.6), 45, 1))
    n_golpe = 1 + max([q[0] for q in CUADROS if q[0] is not None], default=-1)
    for i in range(n_golpe):   # el golpe cuadro a cuadro: de lado, a lo largo del barco, y desde la cámara de juego
        V[f'golpe_{i:02d}'] = ((-6.2, 3.4, 17.5), (-5.2, 2.0, 5.6), 50, 1); V[f'golpeb_{i:02d}'] = ((-3.6, 1.9, 11), (-4.2, 1.2, 5.6), 65, 1)
    pide = (op('--vistas') or '').split(',') if op('--vistas') else list(V)
    pide = [k for q in pide for k in (sorted(v for v in V if v.startswith(q[:-1])) if q.endswith('*') else [q])]
    for k in pide:
        a, b, f, velas = V[k]
        cuadro = int(k[-2:]) if k.startswith('golpe') else None
        for c, quieto, nombre in CUADROS:
            bpy.data.objects[nombre].hide_render = (c is not None and c != cuadro) or bool(quieto and cuadro is not None)
        for o in bpy.data.objects:
            if o.name.startswith(('nocast_velas', 'nocast_cabos')):
                o.hide_render = not velas
        A, B = Vector((a[0], -a[2], a[1])), Vector((b[0], -b[2], b[1]))
        co.location = A; co.rotation_euler = (B - A).to_track_quat('-Z', 'Y').to_euler() if k != 'planta' else (0, 0, math.radians(90))
        cam.angle = math.radians(f if k != 'planta' else 62); cam.clip_end = 600
        S.render.filepath = str(fotos / f'{k}.png'); bpy.ops.render.render(write_still=True)
