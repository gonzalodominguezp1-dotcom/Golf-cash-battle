"""Dentro de Blender: monta los nodos con sus materiales, hornea la oclusión en el color de vértice y exporta el glb. Lo llama build_ventas.py.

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
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'islas')); sys.dont_write_bytecode = True
import kit  # noqa: E402

arg = sys.argv[sys.argv.index('--') + 1:]
TMP, GLB = Path(arg[0]), arg[1]
op = lambda k: arg[arg.index(k) + 1] if k in arg else None
bl = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1).astype(np.float32)
meta = json.loads((TMP / 'nodos.json').read_text(encoding='utf8')); datos = np.load(TMP / 'nodos.npz')
kit.reset('ventas', str(TMP / 'kit'))
# material: rugosidad, fuerza de normales, metal
MAT = dict(ladrillo=(.86, 1), sebka=(.84, 1), greca=(.22, .9), azulejo=(.24, .6), teja=(.8, 1), granito=(.82, .7), albero=(.96, 1), madera=(.48, .8), losa=(.72, .7), revoco=(.9, 0),
           asfalto=(.93, 0), liso=(.55, 0), negro=(1, 0), rotulos=(.25, 0), hoja=(.8, 0), ciudad0=(1, .8), ciudad1=(1, .8), ciudad2=(1, .8), ciudad3=(1, .8))
MATS = {}


def imagen(n):
    f = TMP / 'tex' / f'{n}.png'
    if not f.exists():
        return None
    im = bpy.data.images.load(str(f)); im.name = f'ventas_{n}'
    return im


for t, (ru, k) in MAT.items():
    MATS[t] = m = kit.mat_pbr(f'ventas_{t}', rough=ru, img=imagen(t), nrm=imagen(f'{t}_n') if k else None, nrm_k=k or 1)
    r = imagen(f'{t}_r')
    if r:
        r.colorspace_settings.name = 'Non-Color'; nt = m.node_tree; n = nt.nodes.new('ShaderNodeTexImage'); n.image = r
        s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(n.outputs['Color'], s.inputs['Color']); nt.links.new(s.outputs['Green'], next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED').inputs['Roughness'])
nt = MATS['hoja'].node_tree; b = next(q for q in nt.nodes if q.type == 'BSDF_PRINCIPLED'); nt.links.new(next(q for q in nt.nodes if q.type == 'TEX_IMAGE').outputs['Alpha'], b.inputs['Alpha']); MATS['hoja'].use_backface_culling = False


def matriz(e):
    """(x, y, z, giro, escala) del juego -> matriz de Blender (z hacia arriba)."""
    x, y, z, g, s = e
    return Matrix.Translation((x, -z, y)) @ Matrix.Rotation(g, 4, 'Z') @ Matrix.Scale(s, 4)


def mundo(p, e):
    x, y, z, g, s = e; c, q = math.cos(g), math.sin(g)
    return np.stack([(p[:, 0] * c + p[:, 2] * q) * s + x, p[:, 1] * s + y, (-p[:, 0] * q + p[:, 2] * c) * s + z], 1)


def oclusion():
    """Cuánto cielo ve cada vértice (rayos en semiesfera), con toda la escena delante. Lo repetido se mide en su primer sitio."""
    t0 = time.time(); V, T, base = [], [], 0
    for q in meta['nodos']:
        if not q['ao'] or q['tipo'] == 'negro' or 'rayas' in q['nombre']:
            continue
        p, t = datos[f"{q['nombre']}/p"], datos[f"{q['nombre']}/t"].reshape(-1, 3)
        for e in q['en'] or [(0, 0, 0, 0, 1)]:
            V.append(mundo(p, e)); T.append(t + base); base += len(p)
    arbol = BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(T).tolist(), all_triangles=True)
    N = 12; z = 1 - (np.arange(N) + .5) / N * .96; a = np.arange(N) * 2.39996; H = np.stack([np.sqrt(1 - z * z) * np.cos(a), z, np.sqrt(1 - z * z) * np.sin(a)], 1); R = {}
    for q in meta['nodos']:
        k = q['ao']
        if not k or q['tipo'] in ('negro', 'rotulos'):
            continue
        p, n = datos[f"{q['nombre']}/p"], datos[f"{q['nombre']}/n"]; e = (q['en'] or [(0, 0, 0, 0, 1)])[0]
        _, i, inv = np.unique(np.round(np.c_[p * 100, n * 6]).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        PW, NW = mundo(p[i], e), mundo(n[i], (0, 0, 0, e[3], 1)); lejos = 1.6; o = np.ones(len(i))
        for j, (P, M) in enumerate(zip(PW, NW)):
            M = M / (np.linalg.norm(M) or 1); f = np.array([1.0, 0, 0]) if abs(M[0]) < .8 else np.array([0, 0, 1.0]); u = np.cross(M, f); u /= np.linalg.norm(u); w = np.cross(M, u)
            D = H[:, :1] * u + H[:, 1:2] * M + H[:, 2:] * w; org = Vector(P + M * .02); s = 0.0
            for d in D:
                r = arbol.ray_cast(org, Vector(d), lejos)
                if r[3] is not None:
                    s += 1 - (r[3] / lejos) ** .7
            o[j] = 1 - s / N
        # en los paños grandes la oclusión de una esquina mancharía la pared entera: cuenta menos cuanto más largo es el triángulo
        t = datos[f"{q['nombre']}/t"].reshape(-1, 3); L = np.max([np.linalg.norm(p[t[:, a]] - p[t[:, b]], axis=1) for a, b in ((0, 1), (1, 2), (2, 0))], 0); mx = np.zeros(len(p)); [np.maximum.at(mx, t[:, a], L) for a in range(3)]
        k = k * np.clip(1 - (mx - .7) / 1.3, .12, 1)
        R[q['nombre']] = (1 - k) + k * np.clip(.28 + .8 * o[inv.reshape(-1)] ** 1.2, .28, 1.0)
    print(f'oclusión: {sum(len(v) for v in R.values())} vértices en {time.time() - t0:.0f} s')
    return R


AO = {} if '--sin-ao' in arg else oclusion()
for q in meta['nodos']:
    p, n, uv, c, t = (datos[f"{q['nombre']}/{k}"] for k in ('p', 'n', 'uv', 'c', 't')); nom = q['nombre']
    if nom in AO:
        c = c * AO[nom][:, None]
    me = bpy.data.meshes.new(nom); me.vertices.add(len(p)); me.vertices.foreach_set('co', bl(p).ravel()); me.loops.add(len(t)); me.loops.foreach_set('vertex_index', t)
    me.polygons.add(len(t) // 3); me.polygons.foreach_set('loop_start', np.arange(0, len(t), 3, dtype=np.int32)); me.update(calc_edges=True)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[t].astype(np.float32).ravel()); at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.c_[c, np.ones(len(c))].astype(np.float32).ravel()); me.color_attributes.active_color = at
    me.polygons.foreach_set('use_smooth', np.ones(len(t) // 3, bool)); me.normals_split_custom_set_from_vertices(bl(n)); me.materials.append(MATS[q['tipo']])
    for k, e in enumerate(q['en'] or [None]):
        ob = bpy.data.objects.new(nom if e is None else f"{'gpu_' if q['gpu'] and k not in q['sueltos'] else ''}{nom}_{k:03d}", me); kit.COLL.objects.link(ob); ob.parent = kit.ROOT_OB
        for a, v in q['extras'].items():
            ob[a] = v
        if '_alto_' in nom:                          # todos los materiales de un sector (o de la fachada) se aclaran a la vez
            ob['pieza'] = f"{nom.removesuffix('_' + q['tipo'])}_{k}"
        if e is not None:
            ob.matrix_local = matriz(e)
for k, v in meta['raiz'].items():
    kit.ROOT_OB[k] = v
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_yup=True, export_apply=False, export_vertex_color='MATERIAL', export_draco_mesh_compression_enable=False,
                          export_extras=True, export_image_format='WEBP', export_image_quality=50, export_tangents=False, export_animations=False)


def lee():
    raw = open(GLB, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]
    return json.loads(raw[20:20 + n]), raw[28 + n:]


def escribe(j, data):
    data = bytes(data) + b'\0' * (-len(data) % 4); j['buffers'] = [{'byteLength': len(data)}]; js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    open(GLB, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(data)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(data), b'BIN\0') + data)


j, data = lee()
for m in j['materials']:
    if m['name'] == 'ventas_hoja':
        m['alphaMode'], m['alphaCutoff'], m['doubleSided'] = 'MASK', .5, True
escribe(j, data); kit.pack_glb(GLB)
# posiciones que pack_glb deja en coma flotante (mallas repetidas, con giro): a 16 bits, con la escala y el centro en cada nodo
j, data = lee(); usos = {}
for nd in j['nodes']:
    if 'mesh' in nd:
        usos.setdefault(nd['mesh'], []).append(nd)
partes = [bytearray(data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]) for v in j['bufferViews']]
for mi, nds in usos.items():
    accs = {p['attributes']['POSITION'] for p in j['meshes'][mi]['primitives']}
    if len(accs) != 1 or j['accessors'][min(accs)]['componentType'] != 5126:
        continue
    ac = j['accessors'][min(accs)]; bv = j['bufferViews'][ac['bufferView']]; assert not ac.get('byteOffset') and bv.get('byteStride', 12) == 12
    v = np.frombuffer(bytes(partes[ac['bufferView']]), np.float32).reshape(-1, 3); lo, hi = v.min(0), v.max(0); mid = (lo + hi) / 2; k = float(max(hi - lo)) / 2 / 32767
    q = np.zeros((len(v), 4), np.int16); q[:, :3] = np.round((v - mid) / k); partes[ac['bufferView']] = bytearray(q.tobytes()); bv['byteStride'] = 8
    ac.update(componentType=5122, min=[int(x) for x in q[:, :3].min(0)], max=[int(x) for x in q[:, :3].max(0)]); ac.pop('normalized', None)
    for nd in nds:
        s = nd.get('scale', [1, 1, 1])[0]; x, y, z, w = nd.get('rotation', [0, 0, 0, 1]); u = np.array([x, y, z]); m = mid * s
        g_ = m + 2 * np.cross(u, np.cross(u, m) + w * m); nd['translation'] = [float(a + b) for a, b in zip(nd.get('translation', [0, 0, 0]), g_)]; nd['scale'] = [s * k] * 3
data = bytearray()
for v, b in zip(j['bufferViews'], partes):
    data.extend(b'\0' * (-len(data) % 4)); v['byteOffset'], v['byteLength'] = len(data), len(b); data.extend(b)
j['extensionsUsed'] = sorted({*j.get('extensionsUsed', []), 'KHR_mesh_quantization'}); j['extensionsRequired'] = sorted({*j.get('extensionsRequired', []), 'KHR_mesh_quantization'})
escribe(j, data)
# instancias de GPU para árboles, farolas y coches; los sectores se quedan como nodos sueltos: se desvanecen de uno en uno
j, data = lee(); data = bytearray(data); g = {}
for i, nd in enumerate(j['nodes']):
    if nd['name'].startswith('gpu_') and 'mesh' in nd:
        g.setdefault(nd['mesh'], []).append(i)
fuera = set()
for L in g.values():
    nds = [j['nodes'][i] for i in L]; at = {}
    for nom, clave, defe, tipo in (('TRANSLATION', 'translation', [0, 0, 0], 'VEC3'), ('ROTATION', 'rotation', [0, 0, 0, 1], 'VEC4'), ('SCALE', 'scale', [1, 1, 1], 'VEC3')):
        while len(data) % 4:
            data.append(0)
        b = np.array([nd.get(clave, defe) for nd in nds], np.float32).tobytes(); j['bufferViews'].append(dict(buffer=0, byteOffset=len(data), byteLength=len(b))); data.extend(b)
        j['accessors'].append(dict(bufferView=len(j['bufferViews']) - 1, componentType=5126, count=len(nds), type=tipo)); at[nom] = len(j['accessors']) - 1
    for k in ('translation', 'rotation', 'scale'):
        nds[0].pop(k, None)
    # sin `alto_`: en grupo no se puede desvanecer
    nds[0]['name'] = nds[0]['name'][4:].rsplit('_', 1)[0].replace('vis_alto_', 'vis_'); nds[0]['extensions'] = {'EXT_mesh_gpu_instancing': {'attributes': at}}; fuera |= set(L[1:])
mapa = {}; nodos = []
for i, nd in enumerate(j['nodes']):
    if i not in fuera:
        mapa[i] = len(nodos); nodos.append(nd)
for nd in nodos:
    if 'children' in nd:
        nd['children'] = [mapa[c] for c in nd['children'] if c in mapa]
j['nodes'] = nodos
for s in j['scenes']:
    s['nodes'] = [mapa[c] for c in s['nodes'] if c in mapa]
for k in ('extensionsUsed', 'extensionsRequired'):
    j[k] = sorted({*j.get(k, []), 'EXT_mesh_gpu_instancing'})
escribe(j, data)

# ---------- fotos de comprobación (no van al juego) ----------
if op('--fotos'):
    fotos = Path(op('--fotos')); fotos.mkdir(parents=True, exist_ok=True); S = bpy.context.scene
    S.render.engine = 'BLENDER_EEVEE'; S.render.resolution_x, S.render.resolution_y = 1280, 720; S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = .25
    S.eevee.taa_render_samples = 16
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (.33, .5, .78, 1); bg.inputs['Strength'].default_value = .75
    sol = bpy.data.lights.new('sol', 'SUN'); sol.energy = 4.6; sol.color = (1, .9, .74); sol.angle = .01; so = bpy.data.objects.new('sol', sol); S.collection.objects.link(so)
    so.rotation_euler = Vector((.78, .36, .56)).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); S.collection.objects.link(co); S.camera = co; V = json.loads((HERE / 'vistas.json').read_text(encoding='utf8'))
    for k in (op('--vistas').split(',') if op('--vistas') else V):
        a, b, f = V[k]; A, B = Vector((a[0], -a[2], a[1])), Vector((b[0], -b[2], b[1])); co.location = A; co.rotation_euler = (B - A).to_track_quat('-Z', 'Y').to_euler()
        cam.angle = math.radians(f); cam.clip_end = 700; cam.clip_start = .05; S.render.filepath = str(fotos / f'{k}.png'); bpy.ops.render.render(write_still=True)
