"""Dentro de Blender: monta los nodos de nodos.npz con sus materiales, hornea la oclusión en el color de vértice y exporta el glb.
Lo llama build_tumba.py.   blender -b -P monta.py -- carpeta_tmp salida.glb [--fotos carpeta] [--vistas a,b] [--sin-ao]
"""
import json
import math
import struct
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'islas')); sys.dont_write_bytecode = True
import kit  # noqa: E402

arg = sys.argv[sys.argv.index('--') + 1:]
TMP, GLB = Path(arg[0]), arg[1]
op = lambda k: arg[arg.index(k) + 1] if k in arg else None
bl = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1).astype(np.float32)
meta = json.loads((TMP / 'nodos.json').read_text(encoding='utf8')); datos = np.load(TMP / 'nodos.npz')
kit.reset('tumba', str(TMP / 'kit'))


def imagen(n):
    im = bpy.data.images.load(str(TMP / 'tex' / f'{n}.png')); im.name = f'tumba_{n}'
    return im


MATS = {t: kit.mat_pbr(f'tumba_{t}', rough=r, img=imagen(t), nrm=imagen(f'{t}_n') if n else None, nrm_k=.8) for t, r, n in (('sillar', .85, 1), ('losa', .8, 1), ('arena', .95, 0), ('cesped', .92, 0), ('friso', .7, 1))}
MATS['liso'] = kit.mat_pbr('tumba_liso', rough=.5); MATS['oro'] = kit.mat_pbr('tumba_oro', rough=.34, metal=.55); MATS['luz'] = kit.mat_pbr('tumba_luz', rough=1.0)


def oclusion():
    """Cuánto cielo ve cada vértice (rayos cortos en semiesfera): se multiplica en su color."""
    t0 = time.time(); V, T, base = [], [], 0
    for q in meta['nodos']:
        if q['nombre'].startswith('nocast_floor_hilo'):
            continue
        p, t = datos[f"{q['nombre']}/p"], datos[f"{q['nombre']}/t"]; V.append(p); T.append(t.reshape(-1, 3) + base); base += len(p)
    arbol = BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(T).tolist(), all_triangles=True)
    N = 12; z = 1 - (np.arange(N) + .5) / N * .96; a = np.arange(N) * 2.39996; H = np.stack([np.sqrt(1 - z * z) * np.cos(a), z, np.sqrt(1 - z * z) * np.sin(a)], 1); R = {}
    for q in meta['nodos']:
        if not q['ao'] or q['tipo'] == 'luz':
            continue
        p, n = datos[f"{q['nombre']}/p"], datos[f"{q['nombre']}/n"]
        _, i, inv = np.unique(np.round(np.c_[p * 60, n * 4]).astype(np.int64), axis=0, return_index=True, return_inverse=True); o = np.ones(len(i)); lejos = 1.3
        for j, (P, M) in enumerate(zip(p[i], n[i])):
            M = M / (np.linalg.norm(M) or 1); e = np.array([1.0, 0, 0]) if abs(M[0]) < .8 else np.array([0, 0, 1.0]); u = np.cross(M, e); u /= np.linalg.norm(u); w = np.cross(M, u); org = Vector(P + M * .03); s = 0.0
            for d in H[:, :1] * u + H[:, 1:2] * M + H[:, 2:] * w:
                r = arbol.ray_cast(org, Vector(d), lejos)
                if r[3] is not None:
                    s += 1 - (r[3] / lejos) ** .8
            o[j] = 1 - s / N
        R[q['nombre']] = 1 - q['ao'] + q['ao'] * np.clip(.3 + .78 * o[inv.reshape(-1)] ** 1.2, .3, 1.0)
    print(f'oclusión: {sum(len(v) for v in R.values())} vértices en {time.time() - t0:.0f} s')
    return R


AO = {} if '--sin-ao' in arg else oclusion()
for q in meta['nodos']:
    p, n, uv, c, t = (datos[f"{q['nombre']}/{k}"] for k in ('p', 'n', 'uv', 'c', 't'))
    if q['nombre'] in AO:
        c = c * AO[q['nombre']][:, None]
    me = bpy.data.meshes.new(q['nombre'])
    me.vertices.add(len(p)); me.vertices.foreach_set('co', bl(p).ravel()); me.loops.add(len(t)); me.loops.foreach_set('vertex_index', t)
    me.polygons.add(len(t) // 3); me.polygons.foreach_set('loop_start', np.arange(0, len(t), 3, dtype=np.int32)); me.update(calc_edges=True)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[t].astype(np.float32).ravel())
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.c_[c, np.ones(len(c))].astype(np.float32).ravel()); me.color_attributes.active_color = at
    me.polygons.foreach_set('use_smooth', np.ones(len(t) // 3, bool)); me.normals_split_custom_set_from_vertices(bl(n)); me.materials.append(MATS[q['tipo']])
    ob = bpy.data.objects.new(q['nombre'], me)
    for k, v in q['extras'].items():
        ob[k] = v
    kit.COLL.objects.link(ob); ob.parent = kit.ROOT_OB
for k, v in meta['raiz'].items():
    kit.ROOT_OB[k] = v
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL', export_draco_mesh_compression_enable=False,
                          export_extras=True, export_image_format='WEBP', export_image_quality=int(op('--calidad') or 55), export_tangents=False, export_animations=False)
raw = open(GLB, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + n]); resto = raw[20 + n:]
for m in j['materials']:
    if m['name'] == 'tumba_luz':                 # las brasas brillan igual en todas las calidades
        m['extensions'] = {'KHR_materials_unlit': {}}; j['extensionsUsed'] = sorted({*j.get('extensionsUsed', []), 'KHR_materials_unlit'})
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(GLB, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(js) + len(resto)) + struct.pack('<I4s', len(js), b'JSON') + js + resto)
kit.pack_glb(GLB)

if op('--fotos'):                                # fotos de comprobación (no van al juego)
    fotos = Path(op('--fotos')); fotos.mkdir(parents=True, exist_ok=True); S = bpy.context.scene
    S.render.engine = 'BLENDER_EEVEE'; S.render.resolution_x, S.render.resolution_y = 1280, 720; S.view_settings.view_transform = 'AgX'; S.view_settings.exposure = .5
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (.62, .5, .52, 1); bg.inputs['Strength'].default_value = .9
    sol = bpy.data.lights.new('sol', 'SUN'); sol.energy = 3.2; sol.color = (1, .82, .6); sol.angle = .05; so = bpy.data.objects.new('sol', sol); S.collection.objects.link(so); so.rotation_euler = Vector((-.6, -.55, .6)).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); S.collection.objects.link(co); S.camera = co
    V = json.loads((HERE / 'vistas.json').read_text(encoding='utf8'))
    for k in (op('--vistas').split(',') if op('--vistas') else V):
        a, b, f = V[k]; A, B = Vector((a[0], -a[2], a[1])), Vector((b[0], -b[2], b[1]))
        co.location = A; co.rotation_euler = (B - A).to_track_quat('-Z', 'Y').to_euler(); cam.angle = math.radians(f); cam.clip_end = 700; cam.clip_start = .05
        S.render.filepath = str(fotos / f'{k}.png'); bpy.ops.render.render(write_still=True)
