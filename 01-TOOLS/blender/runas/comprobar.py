"""Mide el GLB y comprueba que no estorba. Sale con error si algo se pasa.

    blender -b -P comprobar.py -- --glb F --tmp DIR [--contra OTRO.glb]

Muestrea la superficie de cada triángulo (no solo los vértices): nada en el volumen de la calle, huecos de los portales
libres y rayos de las cámaras de juego a la bola, el hoyo y los bordes. --contra: segundo GLB para ver si sale igual.
"""
import argparse
import hashlib
import json
import math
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
from camaras import poses  # noqa: E402
ap = argparse.ArgumentParser()
ap.add_argument('--glb', required=True)
ap.add_argument('--tmp', required=True)
ap.add_argument('--contra', default='')
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
with open(os.path.join(HERE, 'trazado.json'), encoding='utf-8') as fh:
    H = json.load(fh)
D = np.load(os.path.join(a.tmp, 'planta', 'planta.npz'))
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
total, baja = sum(map(tri, nodos)), sum(tri(q) for q in nodos if 'lod1_' not in q['name'])
print(f'triángulos {total} (sin lod1_: {baja}) · {len(raw) / 1e6:.2f} MB · {len(nodos)} nodos con malla · {len(j["materials"])} materiales · {len(j["images"])} imágenes')
print('  ', {q['name']: tri(q) for q in nodos})
mira(total <= 150000, 'triángulos <= 150.000')
mira(len(raw) <= 5e6, 'peso <= 5 MB')
ext = j.get('extensionsUsed', [])
mira('KHR_mesh_quantization' in ext and not any('draco' in e for e in ext), f'extensiones {ext}')
mira(all(re.match(r'(vis_|nocast_|anim_)', q['name']) for q in nodos) and not any('wall_' in q['name'] for q in nodos), 'nombres de nodo del contrato')
raiz = [q for q in j['nodes'] if 'fires' in q.get('extras', {})]
fires = json.loads(raiz[0]['extras']['fires']) if raiz else []
mira(len(fires) == 7, f'fires: {json.dumps(fires)}')
if a.contra:
    h = [hashlib.sha256(open(f, 'rb').read()).hexdigest() for f in (a.glb, a.contra)]
    mira(h[0] == h[1], f'dos exportaciones iguales, sha256 {h[0][:16]}')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a.glb)
rng = np.random.default_rng(1)
V, T, k = [], [], 0
P, quien, nombres = [], [], []
bpy.context.view_layer.update()
for o in bpy.data.objects:
    if o.type != 'MESH' or 'floor' in o.name or 'fondo' in o.name:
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
    cerca = (np.abs(v[t][..., [0, 2]]).min(1) < 18).all(1)
    if cerca.any():
        q = v[t[cerca]]
        ar = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1) / 2
        c = np.clip(np.ceil(ar * 900).astype(int), 3, 4000)
        i = np.repeat(np.arange(len(q)), c)
        r1, r2 = np.sqrt(rng.random(len(i))), rng.random(len(i))
        w = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], 1)
        P += [v[t[cerca]].reshape(-1, 3), (q[i] * w[..., None]).sum(1)]
        quien += [len(nombres)] * (cerca.sum() * 3 + len(i))
        nombres.append(o.name)
    if not re.search('halo|water|copa|hiedra|helechos', o.name):      # las hojas se difuminan junto a la cámara
        V.append(v)
        T.append(t + k)
        k += len(v)
P, quien = np.concatenate(P), np.array(quien)
print(f'{len(P)} puntos de muestra')

# ---------- volumen de la calle ----------
ix, iz = np.round((P[:, 0] + 15) / 0.1).astype(int), np.round((P[:, 2] + 17) / 0.1).astype(int)
g = D['en_calle']
ok = (ix >= 0) & (iz >= 0) & (iz < g.shape[0]) & (ix < g.shape[1])
d = ok.copy()
d[ok] = g[iz[ok], ix[ok]]
(ax, az), (bx, bz) = (11, 3.4), (1, -14.8)
en_arco = ((np.abs(np.abs(P[:, 0] - ax) - 0.985) < 0.37) & (np.abs(P[:, 2] - az) < 0.42)) | ((np.abs(np.abs(P[:, 0] - bx) - 0.985) < 0.40) & (np.abs(P[:, 2] - bz) < 0.52))
dovela = ((np.abs(P[:, 0] - ax) < 1.5) & (np.abs(P[:, 2] - az) < 0.42) & (P[:, 1] > 1.2)) | ((np.abs(P[:, 0] - bx) < 1.5) & (np.abs(P[:, 2] - bz) < 0.52) & (P[:, 1] > 3.6))
i = np.flatnonzero(d & ~en_arco & ~dovela)
PT, AL = D['pts'], D['alt']
alto = lambda x, z: float(AL[np.argmin((PT[:, 0] - x) ** 2 + (PT[:, 1] - z) ** 2)])
piso = BVHTree.FromPolygons(np.stack([PT[:, 0], AL, PT[:, 1]], 1).tolist(), np.concatenate([D['t_cesped'], D['t_losas'], D['t_tablero']]).tolist(), all_triangles=True)


def altura(x, z):
    c = piso.ray_cast(Vector((x, 20, z)), Vector((0, -1, 0)))[0]
    return c.y if c else alto(x, z)


suelo = np.array([altura(x, z) for x, z in P[i][:, [0, 2]]])
s = P[i, 1] - suelo
mal = i[(s > 0.03) & (s < 2.6)]
print('   ', {nombres[q]: int((quien[mal] == q).sum()) for q in np.unique(quien[mal])}, np.round(P[mal][:6], 2).tolist())
zonas = {}
for q in mal:
    c = (nombres[quien[q]], round(P[q, 0]), round(P[q, 2]))
    zonas.setdefault(c, []).append(P[q])
for c, l in sorted(zonas.items(), key=lambda w: -len(w[1]))[:25]:
    l = np.array(l)
    print('    ', c, len(l), 'de', np.round(l.min(0), 2).tolist(), 'a', np.round(l.max(0), 2).tolist())
mira(len(mal) == 0, f'nada invade la calle hasta 2,6 m de alto ({len(mal)} puntos)')

# ---------- huecos de los portales ----------
for n_, (x, z), y, f in (('entrada', (ax, az), 0.0, 0.5), ('salida', (bx, bz), 2.4, 0.6)):
    q = (((P[:, 0] - x) / 0.68) ** 2 + ((P[:, 1] - y - 1) / 1.0) ** 2 < 1) & (np.abs(P[:, 2] - z) < f) & (P[:, 1] > y + 0.02)
    print('   ', {nombres[w]: int((quien[q] == w).sum()) for w in np.unique(quien[q])})
    mira(not q.any(), f'hueco de 1,36 x 2 libre en el arco de {n_}')
    # la piedra tapa los jirones: hay piedra a los lados y arriba del hueco
q = (np.abs(P[:, 0] - bx) < 0.55) & (P[:, 2] < -15.35) & (P[:, 2] > -18.6) & (P[:, 1] > 2.6) & (P[:, 1] < 5.2)
mira(not q.any(), f'pasillo de la cámara tras el arco de salida libre ({int(q.sum())} puntos {[nombres[w] for w in np.unique(quien[q])]})')

# ---------- cámaras de juego ----------
bvh = BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(T).tolist(), all_triangles=True)


def tapado(o, q):
    o, q = Vector(o), Vector(q)
    d_ = q - o
    loc, _, _, l = bvh.ray_cast(o, d_.normalized(), d_.length - 0.12)
    return None if loc is None else [round(v, 2) for v in loc]


tee, copa, yaw = H['tee'], H['cup'], H['aimYaw']
tiros = [(tee, (tee[0] + math.sin(yaw), tee[1] - math.cos(yaw))), (tee, (-6.2, 9.6)), ((-3.6, 10), (9.6, 9.6)), ((3, 9.7), (9.6, 9.6)), ((9.6, 9.6), (11, 3.4)), ((11, 7.6), (11, 3.4)), ((13, 5.5), (12.6, -2)), ((11, 0), (11, -9)),
         ((9.2, -12), (1, -11.9)), ((1, -14.1), (1, -11.4)), ((1, -11.4), (1, -3.6)), ((1, -3.6), copa), ((-8, -12), (1, -12)), ((-11, -8), (-11, 0)), ((-11, 3), (-11, -6)), ((-11, 7.2), (-11, 0))]
tapan = 0
for b, m in tiros:
    f = np.array([m[0] - b[0], m[1] - b[1]], float)
    f /= np.linalg.norm(f)
    y, lado = alto(*b), np.array([-f[1], f[0]])
    for forma, atras, arriba in (('apaisado', 3.5, 1.6), ('vertical', 3.2, 1.45)):
        cam = (b[0] - f[0] * atras, y + arriba, b[1] - f[1] * atras)
        metas = {'bola': (b[0], y + 0.2, b[1])}
        for s_ in (-0.7, 0.7):
            q = np.array(b) + f * 1.5 + lado * s_
            if D['en_calle'][int(np.clip(round((q[1] + 17) / 0.1), 0, 339)), int(np.clip(round((q[0] + 15) / 0.1), 0, 299))]:
                metas[f'calle {s_:+}'] = (q[0], alto(*q) + 0.05, q[1])
        if math.dist(b, copa) < 5:
            metas['hoyo'] = (copa[0], alto(copa[0] + 0.3, copa[1]) + 0.1, copa[1])
        for k_, q in metas.items():
            c = tapado(cam, q)
            if c:
                tapan += 1
                print(f'    tapa {k_} desde {b} hacia {tuple(m)} en {forma}: {c}')
mira(tapan == 0, f'cámaras de juego: {tapan} rayos tapados en {len(tiros)} poses x 2 formatos')

# ---------- cámara detrás de la bola en todo el recorrido ----------
# poses de camaras.py: cada punto de paso y una malla de 1 m, hacia el siguiente y a ±35°, zoom mínimo, normal y máximo
en = lambda x, z: bool(D['en_calle'][int(np.clip(round((z + 17) / 0.1), 0, 339)), int(np.clip(round((x + 15) / 0.1), 0, 299))])
junto_arco = lambda q: any(abs(q[0] - ex) < 1.6 and abs(q[2] - ez) < 0.75 for ex, ez in ((ax, az), (bx, bz)))
cerca_, tapa_, arco_, canto_, n_poses = {}, {}, {}, {}, 0
for p, y, c_, grados, forma, zoom in poses(en, altura):
    n_poses += 1
    cam = Vector(c_)
    q, _, _, dd = bvh.find_nearest(cam)
    _, na, _, _ = bvh.ray_cast(cam, Vector((0.01, 1, 0.013)).normalized(), 6)
    dentro = na is not None and na.y > 0.2                       # hacia arriba se ve una cara por detrás
    if dd < 0.6 or dentro:
        # el canto de un suelo (terraza a 2,4 m, plaza a 1 m) no es un pilar: va aparte
        canto = not dentro and cam.y > q.y + 0.12 and any(v - 0.3 < q.y < v + 0.06 for v in (1.0, 2.4))
        # tampoco el pretil del puente de piedra, que mide lo que los muros del motor (0,42 m)
        canto = canto or (not dentro and 3.8 < q.x < 8.3 and min(abs(q.z + 13.1), abs(q.z + 10.9)) < 0.4 and q.y < 2.4 + 0.46)
        (arco_ if junto_arco(q) else canto_ if canto else cerca_).setdefault((round(q.x), round(q.z), zoom == 1), []).append((round(dd, 2), p.tolist(), grados, forma, zoom, round(q.y, 1)))
    c = tapado(cam, (p[0], y + 0.2, p[1]))
    if c and c[1] > y + 0.45:                                    # más bajo que eso ya tapan los muros del motor
        (arco_ if junto_arco(c) else tapa_).setdefault((round(c[0]), round(c[2]), zoom == 1), []).append((p.tolist(), grados, forma, zoom, c[1]))
print(f'{n_poses} poses de cámara')
for nombre, d_ in (('cerca', cerca_), ('tapa', tapa_), ('canto', canto_), ('arcos', arco_)):
    for k_, l in sorted(d_.items(), key=lambda w: (not w[0][2], -len(w[1]))):
        print(f'    {nombre} {k_[:2]} {"zoom normal" if k_[2] else "zoom extremo"}: {len(l)}, p. ej. {min(l, key=str)}')
suma = lambda d_, n: sum(len(l) for k_, l in d_.items() if k_[2] == n)
mira(not cerca_, f'cámara a 0,6 m o más de la piedra (sin contar los arcos): {suma(cerca_, True)} poses mal con zoom normal, {suma(cerca_, False)} con zoom extremo')
mira(not tapa_, f'nada tapa la bola (sin contar los arcos): {suma(tapa_, True)} con zoom normal, {suma(tapa_, False)} con zoom extremo')
print(f'  AVISO  a menos de 0,6 m del canto de la terraza o la plaza, o del pretil bajo del puente: {suma(canto_, True)} y {suma(canto_, False)}')
print(f'  AVISO  arcos de los portales, que son fijos: {suma(arco_, True)} poses con zoom normal y {suma(arco_, False)} con zoom extremo')
print('RESULTADO:', 'todo bien' if not fallos else f'{len(fallos)} fallos: {fallos}')
sys.exit(1 if fallos else 0)
