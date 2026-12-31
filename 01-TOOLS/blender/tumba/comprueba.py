"""Comprobaciones del modelo antes de montarlo: altura del suelo, muros dibujados, y pista y paso de los bloques libres."""
import json
import subprocess

import numpy as np
from shapely import contains_xy
from shapely.geometry import LineString, Point, box
from shapely.ops import unary_union

import comun as C
import pista as Q
import trazado as T


def muestras(p, paso=.12):
    """Puntos repartidos por los triángulos (T, 3, 3)."""
    o = []; L = np.linalg.norm(p - np.roll(p, 1, 1), axis=2).max(1); n = np.clip(np.ceil(L / paso), 1, 60).astype(int)
    for k in np.unique(n):
        i, j = np.meshgrid(np.arange(k + 1), np.arange(k + 1)); s = i + j <= k; a, b = i[s] / k, j[s] / k
        o.append(np.einsum('kv,tvc->tkc', np.stack([a, b, 1 - a - b], 1), p[n == k]).reshape(-1, 3))
    return np.concatenate(o) if o else np.zeros((0, 3))


def todo():
    malo = []
    xz = [[float(x), float(z)] for x in np.arange(-20.5, 18.7, .37) for z in np.arange(-8.4, 10.4, .37) if Q.PISTA.buffer(-.02).contains(Point(x, z))]
    js = "import('./src/game/render/terrain.js').then(async t=>{const c=JSON.parse((await import('node:fs')).readFileSync('01-TOOLS/blender/tumba/trazado.json','utf8'));let d='';for await(const q of process.stdin)d+=q;console.log(JSON.stringify(JSON.parse(d).map(([x,z])=>t.groundHeight(c,x,z))))})"
    o = subprocess.run(['node', '-e', js], input=json.dumps(xz), capture_output=True, text=True, cwd=T.ROOT); assert not o.returncode, o.stderr[-800:]
    e = np.abs(np.array(json.loads(o.stdout)) - C.altura(*np.array(xz).T)).max(); print(f'alturas: {len(xz)} puntos, error máximo {e * 1000:.2f} mm')
    if e > .004: malo.append('alturas')
    # nada en la pista (la cobra tiene su sitio, y las columnas chocan con su propio octógono)
    muros = unary_union([Q.ANILLO.buffer(.16, join_style=2), Q.MUROS, LineString(T.BORDILLO).buffer(.17, cap_style=3)]); jambas = box(-11.5, -8.3, -8.7, -5.9).difference(box(-12, -7.8, -8, -6.4))      # las esquinas de la puerta van achaflanadas 7 cm
    pista = Q.PISTA.difference(unary_union([muros, jambas, *[Point(*c).buffer(.36) for c in T.COLUMNAS], box(-5.6, 4.3, -2.9, 7.2)])).buffer(-.02); cerca = []
    for k, v in C.NODOS.items():
        if k.startswith('nocast_floor'):
            continue
        p = v['p'][v['t']].reshape(-1, 3, 3); q = muestras(p[(p[..., 1].min(1) < 6) & (p[..., 1].max(1) > -.4)]); h = C.altura(q[:, 0], q[:, 2])
        cerca.append(q[(q[:, 1] > h + .1) & (q[:, 1] < h + .45)][:, [0, 2]])
        w = (q[:, 1] > h + .012) & (q[:, 1] < h + 3.0) & contains_xy(pista, q[:, 0], q[:, 2]) & ~((np.abs(q[:, 2] - T.BOCA[1]) < .8) & (q[:, 0] < -2) & (q[:, 1] > 1.0))      # el morro de la cobra vuela por encima
        if w.any():
            print(f'INVADE {k}: {w.sum()} puntos, p. ej. {np.round(q[w][w.sum() // 2], 2).tolist()}'); malo.append(k)
        for b, m in zip(T.BLOQUES, T.hoyo['movers']):       # por donde corre cada bloque, hasta 0,95 m de alto
            r = m['range'] + m['d'] / 2; boca = T.ZC + b['lado'] * T.HW_CORREDOR
            w = (np.abs(q[:, 0] - m['x']) < .4) & (np.abs(q[:, 2] - m['z']) < r) & (q[:, 1] > .0) & (q[:, 1] < .95) & (np.abs(q[:, 2] - boca) > .16)
            if w.any():
                print(f'BLOQUE {m["x"]} choca con {k}: {np.round(q[w][0], 2).tolist()}'); malo.append(k)
    from scipy.spatial import cKDTree
    arbol = cKDTree(np.concatenate(cerca)); faltan = []
    for s in map(LineString, Q.SEGS):
        for d in np.arange(.1, max(.11, s.length), .3):
            p = s.interpolate(d)
            if arbol.query((p.x, p.y))[0] > .22: faltan.append((round(p.x, 2), round(p.y, 2)))
    if faltan:
        print('MUROS SIN PIEZA:', faltan[:20]); malo.append('muros')
    return malo
