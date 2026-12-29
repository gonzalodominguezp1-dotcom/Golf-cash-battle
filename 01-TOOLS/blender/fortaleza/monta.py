"""Dentro de Blender: monta los nodos de nodos.npz con sus materiales, hornea la oclusión en el color de vértice y exporta el glb.
Lo llama build_fortaleza.py.

    blender -b -P monta.py -- carpeta_tmp salida.glb [--fotos carpeta] [--vistas a,b] [--sin-ao]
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
meta = json.loads((TMP / 'nodos.json').read_text(encoding='utf8'))
datos = np.load(TMP / 'nodos.npz')

kit.reset('fortaleza', str(TMP / 'kit'))
MATS = {}
def imagen(n):
    im = bpy.data.images.load(str(TMP / 'tex' / f'{n}.png')); im.name = f'fort_{n}'
    return im
for t, rough, k in (('sillar', .72, 1.0), ('losa', .5, 1.0), ('roca', .68, 1.0), ('pizarra', .6, .8)):
    MATS[t] = kit.mat_pbr(f'fort_{t}', rough=rough, img=imagen(t), nrm=imagen(f'{t}_n'), nrm_k=k)
MATS['hielo'] = kit.mat_pbr('fort_hielo', rough=.16, img=imagen('hielo'))
MATS['luz'] = kit.mat_pbr('fort_luz', rough=1.0)
im = imagen('mancha')
MATS['mancha'] = m = kit.mat_pbr('fort_mancha', rough=.85, img=im, alpha=1.0)
nt = m.node_tree; b = next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED'); t = next(q for q in nt.nodes if q.type == 'TEX_IMAGE')
nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])


def oclusion():
    """Cuánto cielo ve cada vértice (rayos cortos en semiesfera): se multiplica en su color."""
    t0 = time.time(); V, T, base = [], [], 0
    for q in meta['nodos']:
        if q['tipo'] in ('mancha', 'luz') or q['nombre'].startswith(('nocast_floor_ribete', 'nocast_floor_hielo', 'nocast_floor_lines')):
            continue
        p, t = datos[f"{q['nombre']}/p"], datos[f"{q['nombre']}/t"]
        V.append(p); T.append(t.reshape(-1, 3) + base); base += len(p)
    arbol = BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(T).tolist(), all_triangles=True)
    rnd = np.random.default_rng(1); N = 14
    z = 1 - (np.arange(N) + .5) / N * .96; a = np.arange(N) * 2.39996; H = np.stack([np.sqrt(1 - z * z) * np.cos(a), z, np.sqrt(1 - z * z) * np.sin(a)], 1)
    R = {}
    for q in meta['nodos']:
        k = q['ao']
        if q['tipo'] in ('mancha', 'luz') or not k:
            continue
        p, n = datos[f"{q['nombre']}/p"], datos[f"{q['nombre']}/n"]
        # mismo punto y normal: una sola cuenta
        _, i, inv = np.unique(np.round(np.c_[p * 200, n * 6]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        lejos = 3.2 if 'roca' in q['nombre'] else 1.5
        o = np.ones(len(i))
        for j, (P, M) in enumerate(zip(p[i], n[i])):
            M = M / (np.linalg.norm(M) or 1)
            e = np.array([1.0, 0, 0]) if abs(M[0]) < .8 else np.array([0, 0, 1.0]); u = np.cross(M, e); u /= np.linalg.norm(u); w = np.cross(M, u)
            D = H[:, :1] * u + H[:, 1:2] * M + H[:, 2:] * w; org = Vector(P + M * .03); s = 0.0
            for d in D:
                r = arbol.ray_cast(org, Vector(d), lejos)
                if r[3] is not None:
                    s += 1 - (r[3] / lejos) ** .8
            o[j] = 1 - s / N
        R[q['nombre']] = (1 - k) + k * np.clip(.24 + .84 * o[inv.reshape(-1)] ** 1.25, .24, 1.0)
    print(f'oclusión: {sum(len(v) for v in R.values())} vértices en {time.time() - t0:.0f} s')
    return R


AO = {} if '--sin-ao' in arg else oclusion()


def objeto(nombre, p, n, uv, c, t, mat, extras=None):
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
    kit.COLL.objects.link(ob); ob.parent = kit.ROOT_OB
    return ob


for q in meta['nodos']:
    p, n, uv, c, t = (datos[f"{q['nombre']}/{k}"] for k in ('p', 'n', 'uv', 'c', 't'))
    if q['nombre'] in AO:
        c = c * AO[q['nombre']][:, None]
    objeto(q['nombre'], p, n, uv, c, t, MATS[q['tipo']], q['extras'])
for k, v in meta['raiz'].items():
    kit.ROOT_OB[k] = v
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL',
                          export_draco_mesh_compression_enable=False, export_extras=True, export_image_format='WEBP', export_image_quality=74,
                          export_tangents=False, export_animations=False)
# 'luz' sin luces: brilla igual en todas las calidades
raw = open(GLB, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + n]); resto = raw[20 + n:]
for m in j['materials']:
    if m['name'] == 'fort_luz':
        m['extensions'] = {'KHR_materials_unlit': {}}
        j['extensionsUsed'] = sorted({*j.get('extensionsUsed', []), 'KHR_materials_unlit'})
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(GLB, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(js) + len(resto)) + struct.pack('<I4s', len(js), b'JSON') + js + resto)
kit.pack_glb(GLB)

# ---------- fotos de comprobación (no van al juego) ----------
if op('--fotos'):
    fotos = Path(op('--fotos')); fotos.mkdir(parents=True, exist_ok=True)
    nt = MATS['luz'].node_tree; b = next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED')
    nt.links.new(next(q for q in nt.nodes if q.type == 'VERTEX_COLOR').outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.6
    N = 220; g = np.linspace(-150, 150, N); X, W = np.meshgrid(g, g)       # mar de mentira
    h = .5 * np.sin((X * .8 + W * .6) * .22) + .3 * np.sin((-X * .45 + W * .89) * .4) + .16 * np.sin((X * .97 - W * .26) * .9)
    p = np.stack([X, -13 + h, W], -1).reshape(-1, 3); i = np.arange(N * N).reshape(N, N); q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1)
    dz, dx = np.gradient(h, g[1] - g[0]); nn = np.stack([-dx, np.ones_like(h), -dz], -1).reshape(-1, 3); nn /= np.linalg.norm(nn, axis=1)[:, None]
    c = np.clip(np.array([.05, .085, .095]) * (1 + 1.1 * h.reshape(-1, 1)), .01, 1)
    objeto('extra_mar', p, nn, np.zeros((len(p), 2)), c, q.astype(np.int32), kit.mat_pbr('extra_mar', rough=.25))
    for k, (x0, z0, x1, z1, y) in enumerate(json.loads(meta['raiz']['fortaleza'])['agua']):
        p = np.array([(x0, y, z0), (x0, y, z1), (x1, y, z1), (x1, y, z0)], float)
        objeto(f'extra_agua{k}', p, np.tile([0, 1.0, 0], (4, 1)), np.zeros((4, 2)), np.tile([.05, .12, .13], (4, 1)), np.array([0, 1, 2, 0, 2, 3], np.int32), kit.mat_pbr(f'extra_agua{k}', rough=.12))
    S = bpy.context.scene
    S.render.engine = 'BLENDER_EEVEE'; S.render.resolution_x, S.render.resolution_y = 1280, 720
    S.view_settings.view_transform = 'AgX'; S.view_settings.exposure = .55
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (.42, .5, .58, 1); bg.inputs['Strength'].default_value = 1.0
    sol = bpy.data.lights.new('sol', 'SUN'); sol.energy = 2.6; sol.color = (.86, .93, 1); sol.angle = .2
    so = bpy.data.objects.new('sol', sol); S.collection.objects.link(so)
    so.rotation_euler = Vector((-.5, -.45, .75)).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); S.collection.objects.link(co); S.camera = co
    # (posición, punto al que mira, campo de visión, con techos) en ejes del juego
    V = json.loads((HERE / 'vistas.json').read_text(encoding='utf8'))
    for k in (op('--vistas').split(',') if op('--vistas') else V):
        a, b, f, techo = V[k]
        for o in bpy.data.objects:
            if o.name.startswith('nocast_ceil'):
                o.hide_render = not techo
        A, B = Vector((a[0], -a[2], a[1])), Vector((b[0], -b[2], b[1]))
        co.location = A; co.rotation_euler = (B - A).to_track_quat('-Z', 'Y').to_euler() if 'cenital' not in k else (0, 0, math.radians(90))
        cam.angle = math.radians(f); cam.clip_end = 700; cam.clip_start = .05
        S.render.filepath = str(fotos / f'{k}.png'); bpy.ops.render.render(write_still=True)
