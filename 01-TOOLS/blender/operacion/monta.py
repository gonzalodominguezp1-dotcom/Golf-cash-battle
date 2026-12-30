"""Dentro de Blender: monta los nodos de nodos.npz, hornea la oclusión en el color de vértice, exporta el glb y hace fotos de prueba.
Lo llama build_operacion.py:   blender -b -P monta.py -- carpeta_tmp salida.glb [--fotos carpeta] [--sin-ao]"""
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
bl = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1).astype(np.float32)
meta = json.loads((TMP / 'nodos.json').read_text(encoding='utf8')); datos = np.load(TMP / 'nodos.npz')
kit.reset('operacion', str(TMP / 'kit'))
MATS = {t: kit.mat_pbr(f'op_{t}', rough=r, metal=m) for t, r, m in (('mate', .62, 0), ('carne', .34, 0), ('acero', .36, .22), ('tela', .92, 0), ('luz', 1, 0))}


def oclusion():
    """Cuánto cielo ve cada vértice (rayos cortos): se multiplica en su color."""
    t0 = time.time(); V, F, base = [], [], 0
    for q in meta:
        if q['tipo'] == 'luz':
            continue
        p, t = datos[f"{q['nombre']}/p"], datos[f"{q['nombre']}/t"]; V.append(p); F.append(t.reshape(-1, 3) + base); base += len(p)
    arbol = BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(F).tolist(), all_triangles=True); N = 10; R = {}
    z = 1 - (np.arange(N) + .5) / N * .95; a = np.arange(N) * 2.39996; H = np.stack([np.sqrt(1 - z * z) * np.cos(a), z, np.sqrt(1 - z * z) * np.sin(a)], 1)
    for q in meta:
        k = q['ao']
        if not k or q['tipo'] == 'luz':
            continue
        p, n = datos[f"{q['nombre']}/p"], datos[f"{q['nombre']}/n"]; lejos = 3.0 if q['nombre'].startswith(('vis_cabeza', 'vis_sabana', 'vis_camilla', 'nocast_floor_sala')) else 1.1
        _, i, inv = np.unique(np.round(np.c_[p * 100, n * 5]).astype(np.int64), axis=0, return_index=True, return_inverse=True); o = np.ones(len(i))
        for j, (P, M) in enumerate(zip(p[i], n[i])):
            e = np.array([1.0, 0, 0]) if abs(M[0]) < .8 else np.array([0, 0, 1.0]); u = np.cross(M, e); u /= np.linalg.norm(u) or 1; w = np.cross(M, u); D = H[:, :1] * u + H[:, 1:2] * M + H[:, 2:] * w; org = Vector(P + M * .03); s = 0.0
            for d in D:
                r = arbol.ray_cast(org, Vector(d), lejos)
                if r[3] is not None:
                    s += 1 - (r[3] / lejos) ** .8
            o[j] = 1 - s / N
        R[q['nombre']] = (1 - k) + k * np.clip(.32 + .74 * o[inv.reshape(-1)] ** 1.1, .32, 1.0)
    print(f'oclusión: {sum(len(v) for v in R.values())} vértices en {time.time() - t0:.0f} s'); return R


def choques():
    """Piezas que se atraviesan sin deber. Sí pueden tocarse las que nacen una de otra: lo dice UNIDAS."""
    d = np.load(TMP / 'piezas.npz'); N = sorted({k.split('/')[0] for k in d.files}); A = {}
    for k in N:
        t = d[f'{k}/t']; A[k] = BVHTree.FromPolygons(d[f'{k}/p'].tolist(), t.tolist(), all_triangles=True)
    unidas = {frozenset(q) for q in json.loads((TMP / 'unidas.json').read_text(encoding='utf8'))}; malos = []
    for i, a in enumerate(N):
        for b in N[i + 1:]:
            if frozenset((a, b)) in unidas:
                continue
            q = A[a].overlap(A[b])
            if q:
                c = np.mean([d[f'{a}/p'][d[f'{a}/t'][x]].mean(0) for x, _ in q], 0); malos.append(f'{a} con {b}: {len(q)} caras cerca de {np.round(c, 1).tolist()}')
    print(f'choques: {len(N)} piezas, {len(malos)} parejas que se atraviesan'); print(*[f'choque: {m}' for m in malos], sep='\n')


choques()
AO = {} if '--sin-ao' in arg else oclusion()
for q in meta:
    p, n, c, t = (datos[f"{q['nombre']}/{k}"] for k in ('p', 'n', 'c', 't'))
    if q['nombre'] in AO:
        c = c * AO[q['nombre']][:, None]
    me = bpy.data.meshes.new(q['nombre']); me.vertices.add(len(p)); me.vertices.foreach_set('co', bl(p).ravel())
    me.loops.add(len(t)); me.loops.foreach_set('vertex_index', t); me.polygons.add(len(t) // 3); me.polygons.foreach_set('loop_start', np.arange(0, len(t), 3, dtype=np.int32)); me.update(calc_edges=True)
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.c_[c, np.ones(len(c))].astype(np.float32).ravel()); me.color_attributes.active_color = at
    me.polygons.foreach_set('use_smooth', np.ones(len(t) // 3, bool)); me.normals_split_custom_set_from_vertices(bl(n)); me.materials.append(MATS[q['tipo']])
    ob = bpy.data.objects.new(q['nombre'], me)
    for k, v in q['extras'].items():
        ob[k] = v
    kit.COLL.objects.link(ob); ob.parent = kit.ROOT_OB
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL', export_draco_mesh_compression_enable=False, export_extras=True, export_tangents=False, export_animations=False)
raw = open(GLB, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + n]); resto = raw[20 + n:]
for m in j['materials']:                       # 'luz' brilla igual en todas las calidades
    if m['name'] == 'op_luz':
        m['extensions'] = {'KHR_materials_unlit': {}}; j['extensionsUsed'] = sorted({*j.get('extensionsUsed', []), 'KHR_materials_unlit'})
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(GLB, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(js) + len(resto)) + struct.pack('<I4s', len(js), b'JSON') + js + resto)
kit.pack_glb(GLB)

if '--fotos' in arg:
    fotos = Path(arg[arg.index('--fotos') + 1]); fotos.mkdir(parents=True, exist_ok=True); S = bpy.context.scene
    S.render.engine = 'BLENDER_EEVEE'; S.render.resolution_x, S.render.resolution_y = 1100, 700; S.view_settings.view_transform = 'AgX'; S.view_settings.exposure = .4
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (.3, .5, .55, 1); bg.inputs['Strength'].default_value = .8
    sol = bpy.data.lights.new('sol', 'SUN'); sol.energy = 3; sol.angle = .1; so = bpy.data.objects.new('sol', sol); S.collection.objects.link(so); so.rotation_euler = Vector((-.34, -.38, .86)).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); S.collection.objects.link(co); S.camera = co; cam.clip_end = 400
    for k, (a, b, f) in dict(general=((26, 30, 40), (0, 0, -6), 50), colon=((3, 7, 19), (4, 0.5, 4), 60), pecho=((1, 6.5, -4), (.5, 0.5, -20), 62), estomago=((-6, 6, 3), (-1, .8, -8), 62), izquierda=((-13, 7, 4), (-6, .8, -8), 60), centro=((2, 7, 8), (2, .8, -1), 60), arriba=((0, 20, -10), (0, 0, -13), 70), cara=((0, 9, -14), (0, 2, -28), 50)).items():
        P, Q = Vector((a[0], -a[2], a[1])), Vector((b[0], -b[2], b[1])); co.location = P; co.rotation_euler = (Q - P).to_track_quat('-Z', 'Y').to_euler(); cam.angle = math.radians(f)
        S.render.filepath = str(fotos / f'{k}.png'); bpy.ops.render.render(write_still=True)
