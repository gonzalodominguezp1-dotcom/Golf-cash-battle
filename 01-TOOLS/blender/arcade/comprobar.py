"""Mide el GLB y comprueba que no estorba. Sale con error si algo se pasa.

    blender -b -P comprobar.py -- --glb F --tmp DIR [--contra OTRO.glb]

Muestrea la superficie de cada triángulo (no solo los vértices): nada en el campo ni encima, el suelo a la altura del
motor, aire alrededor de todas las cámaras de juego y el río a la vista por los dos vacíos.
"""
import argparse
import hashlib
import json
import os
import re
import struct
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from camaras import H, general, poses  # noqa: E402
ap = argparse.ArgumentParser()
ap.add_argument('--glb', required=True)
ap.add_argument('--tmp', required=True)
ap.add_argument('--contra', default='')
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
D = np.load(os.path.join(a.tmp, 'planta', 'planta.npz'))
with open(os.path.join(a.tmp, 'planta', 'planta.json'), encoding='utf-8') as fh:
    J = json.load(fh)
fallos = []


def mira(ok, texto):
    print(('  bien  ' if ok else '  MAL   ') + texto)
    if not ok:
        fallos.append(texto)


raw = open(a.glb, 'rb').read()
n = struct.unpack('<I', raw[12:16])[0]
j = json.loads(raw[20:20 + n])
nodos = [q for q in j['nodes'] if 'mesh' in q]
tri = lambda q: sum(j['accessors'][p['indices']]['count'] // 3 for p in j['meshes'][q['mesh']]['primitives'])
total = sum(map(tri, nodos))
print(f'triángulos {total} · {len(raw) / 1e6:.2f} MB · {len(nodos)} nodos con malla · {len(j["materials"])} materiales · {len(j["images"])} imágenes')
print('  ', {q['name']: tri(q) for q in nodos})
print('  ', [m['name'] for m in j['materials']])
mira(total <= 150000, 'triángulos <= 150.000')
mira(len(raw) <= 5e6, 'peso <= 5 MB')
mira(len(j['materials']) <= 12 and len(j['images']) <= 8, 'materiales <= 12 e imágenes <= 8')
ext = j.get('extensionsUsed', [])
mira('KHR_mesh_quantization' in ext and not any('draco' in e or 'meshopt' in e for e in ext), f'extensiones {ext}')
mira(all(re.match(r'(vis_|nocast_|anim_)', q['name']) for q in j['nodes']) and not any('wall_' in q['name'] for q in nodos), 'nombres de nodo del contrato')
raiz = [q for q in j['nodes'] if 'ciudad' in q.get('extras', {})]
V = json.loads(raiz[0]['extras']['ciudad']) if raiz else {}
mira(len(V.get('vias', [])) == 4 and all(k in V for k in ('rio', 'cascada', 'bruma', 'aire', 'ficha', 'pantallas')), f'datos de la ciudad: {sum(v["n"] for v in V.get("vias", []))} bolas en {len(V.get("vias", []))} raíles')
if a.contra:
    def trozos(f):
        r = open(f, 'rb').read()
        k = struct.unpack('<I', r[12:16])[0]
        q = json.loads(r[20:20 + k])
        luz = {i['bufferView'] for i in q['images'] if i['name'] == 'arcade_luz'}
        d = [hashlib.sha256(r[28 + k + v.get('byteOffset', 0):][:v['byteLength']]).hexdigest() for v in q['bufferViews']]
        return [v for i, v in enumerate(d) if i not in luz], [v for i, v in enumerate(d) if i in luz]
    (g0, l0), (g1, l1) = trozos(a.glb), trozos(a.contra)
    mira(g0 == g1, 'dos exportaciones con la misma geometría y las mismas texturas (sin contar el mapa de luz)')
    print('  AVISO  mapa de luz: ' + ('idéntico' if l0 == l1 else 'cambia en el ruido de Cycles, que en la tarjeta gráfica no se repite bit a bit'))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a.glb)
bpy.context.view_layer.update()
rng = np.random.default_rng(1)
MA, P, quien, nombres = {}, [], [], []
for o in bpy.data.objects:
    if o.type != 'MESH' or 'nofog' in o.name or 'coche' in o.name:
        continue
    me = o.data
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', v)
    m = np.array(o.matrix_world)
    v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    t = np.empty(len(me.loop_triangles) * 3, int)
    me.loop_triangles.foreach_get('vertices', t)
    t = t.reshape(-1, 3)
    MA[o.name] = (v, t)
    if 'nocast_suelo' in o.name:
        continue
    q = v[t]
    q = q[(q[..., 0].min(1) < 11) & (q[..., 0].max(1) > -11) & (q[..., 2].min(1) < 15) & (q[..., 2].max(1) > -15) & (q[..., 1].max(1) > -3)]
    if not len(q):
        continue
    ar = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1) / 2
    c = np.clip(np.ceil(ar * 900).astype(int), 3, 20000)
    i = np.repeat(np.arange(len(q)), c)
    r1, r2 = np.sqrt(rng.random(len(i))), rng.random(len(i))
    w = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], 1)
    P += [q.reshape(-1, 3), (q[i] * w[..., None]).sum(1)]
    quien += [len(nombres)] * (len(q) * 3 + len(i))
    nombres.append(o.name)
P, quien = np.concatenate(P), np.array(quien)
print(f'{len(P)} puntos de muestra')


def arbol(filtro):
    vs, ts, k = [], [], 0
    for nom, (v, t) in MA.items():
        if filtro(nom):
            vs.append(v)
            ts.append(t + k)
            k += len(v)
    return BVHTree.FromPolygons(np.concatenate(vs).tolist(), np.concatenate(ts).tolist(), all_triangles=True)


# ---------- suelo ----------
xs, zs, calle, alto = D['xs'], D['zs'], D['en_calle'].astype(bool), D['alto']
# la franja de 0,15 m del borde la ocupa el muro del motor: se mide lo jugable (dos celdas menos por lado)
for _ in range(2):
    c = np.pad(calle, 1)
    calle = c[1:-1, 1:-1] & c[:-2, 1:-1] & c[2:, 1:-1] & c[1:-1, :-2] & c[1:-1, 2:]
piso = arbol(lambda q: q in ('nocast_suelo_campo', 'nocast_suelo_green'))
dif, huecos, falta = [], 0, []
for iz, ix in np.argwhere(calle)[::3]:
    c = piso.ray_cast(Vector((xs[ix], 5, zs[iz])), Vector((0, -1, 0)))[0]
    if c is None and np.hypot(xs[ix] - H['cup'][0], zs[iz] - H['cup'][1]) < 0.3:
        continue                                                 # el agujero del hoyo
    if c is None:
        huecos += 1
        falta.append((round(float(xs[ix]), 2), round(float(zs[iz]), 2)))
    else:
        dif.append(abs(c.y - alto[iz, ix]))
print('   ', falta[:20])
mira(huecos == 0, f'suelo en toda la calle ({huecos} huecos en {len(dif) + huecos} puntos)')
mira(max(dif) < 0.02, f'altura del suelo igual que la del motor (diferencia máxima {max(dif) * 1000:.1f} mm)')

# ---------- el campo y su aire ----------
ix, iz = np.round((P[:, 0] - xs[0]) / (xs[1] - xs[0])).astype(int), np.round((P[:, 2] - zs[0]) / (zs[1] - zs[0])).astype(int)
ok = (ix >= 0) & (iz >= 0) & (iz < len(zs)) & (ix < len(xs))
d, y = np.zeros(len(P), bool), np.zeros(len(P))
d[ok], y[ok] = calle[iz[ok], ix[ok]], alto[iz[ok], ix[ok]]
mal = d & (P[:, 1] > y + 0.03)
print('   ', np.round(np.c_[P[mal], (P[:, 1] - y)[mal]][:20], 2).tolist())
mira(not mal.any(), f'nada en el campo ni encima, a ninguna altura ({int(mal.sum())} puntos {[nombres[q] for q in np.unique(quien[mal])]})')
via = np.concatenate([np.array(v['p']) for v in V['vias']])
pts = np.argwhere(calle)
pts = np.stack([xs[pts[:, 1]], alto[calle], zs[pts[:, 0]]], 1)
dv = min(float(np.hypot(pts[:, 0] - p[0], pts[:, 2] - p[2]).min()) for p in via)
mira(dv > 1.2, f'los raíles pasan a {dv:.1f} m del campo, en planta')

# ---------- cámaras ----------
bvh = arbol(lambda q: 'nocast_suelo' not in q and 'plataforma' not in q)
todo = arbol(lambda q: 'nocast_suelo' not in q)
m = pts[(np.round(pts[:, 0] * 10).astype(int) % 7 == 0) & (np.round(pts[:, 2] * 10).astype(int) % 7 == 0)]
cerca, tapa, npos = {}, {}, 0


def canto(x, z):
    """Altura del campo más alta a menos de 0,7 m."""
    q = pts[np.hypot(pts[:, 0] - x, pts[:, 2] - z) < 0.7]
    return float(q[:, 1].max()) if len(q) else -99.0


for b, c, g_, forma, zoom in poses(m):
    npos += 1
    q, _, k, dd = bvh.find_nearest(Vector(c))
    dd = min(dd, float(np.linalg.norm(via - c, axis=1).min()) - 0.62)
    if dd < 0.6:
        cerca.setdefault((round(q.x), round(q.z), zoom == 1), []).append((round(dd, 2), np.round(b, 1).tolist(), g_, forma, zoom))
    o, f = Vector(c), Vector((b[0], b[1] + 0.2, b[2])) - Vector(c)
    h = todo.ray_cast(o, f.normalized(), f.length - 0.12)[0]
    # el borde de la mesa y de las rampas queda siempre por debajo del muro que el motor pone encima
    if h is not None and h.y > float(alto[int(np.argmin(np.abs(zs - h.z))), int(np.argmin(np.abs(xs - h.x)))]) + 0.05 and h.y > canto(h.x, h.z) + 0.05:
        tapa.setdefault((round(h.x), round(h.z), zoom == 1), []).append((np.round(b, 1).tolist(), g_, forma, zoom, round(h.y, 2)))
for nom, q in (('cerca', cerca), ('tapa', tapa)):
    for k, l in sorted(q.items(), key=lambda w: -len(w[1]))[:12]:
        print(f'    {nom} {k}: {len(l)}, p. ej. {min(l, key=str)}')
mira(not cerca, f'cámara a 0,6 m o más de todo en {npos} poses, con giro y zoom libres')
mira(not tapa, 'nada se cruza entre la cámara y la bola')
tapados = [(np.round(c, 1).tolist(), np.round(p, 1).tolist()) for c in general() for p in m
           if todo.ray_cast(Vector(c), (Vector(p) + Vector((0, 0.1, 0)) - Vector(c)).normalized(), (Vector(p) - Vector(c)).length - 0.2)[0] is not None]
print('   ', tapados[:4])
mira(not tapados, f'vista general: el campo entero a la vista ({len(tapados)} rayos tapados)')

# ---------- el río por los vacíos ----------
es_rio = arbol(lambda q: 'rio' in q or 'cascada' in q)
abajo = lambda t, x, z: t.ray_cast(Vector((x, 6, z)), Vector((0, -1, 0)))[0]
for k, poli in enumerate(J['vacios']):
    q = np.array(poli)
    vis = tot = 0
    for x in np.linspace(q[:, 0].min() + 0.3, q[:, 0].max() - 0.3, 24):
        for z in np.linspace(q[:, 1].min() + 0.3, q[:, 1].max() - 0.3, 24):
            r, c = abajo(es_rio, x, z), abajo(todo, x, z)
            tot += 1
            vis += r is not None and c is not None and c.y < r.y + 0.05
    mira(vis / tot > 0.2, f'vacío {k + 1}: el río ocupa el {100 * vis / tot:.0f} % visto desde arriba')
print('RESULTADO:', 'todo bien' if not fallos else f'{len(fallos)} fallos: {fallos}')
sys.exit(1 if fallos else 0)
