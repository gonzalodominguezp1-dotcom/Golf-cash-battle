"""Comprobaciones del modelo antes de montarlo: cada muro de la física tiene pieza, nada visible invade la pista y los sitios
que lee el juego están completos."""
import json
import subprocess

import numpy as np
from shapely import contains_xy
from shapely.geometry import LineString
from shapely.ops import unary_union

import comun as C
import trazado as T

NO = ('nocast_floor', 'nocast_lod1', 'nocast_luz', 'nocast_ceil', 'nocast_relleno')


def muestras(p, paso=.12):
    """Puntos repartidos por los triángulos (T, 3, 3)."""
    o = []
    L = np.linalg.norm(p - np.roll(p, 1, 1), axis=2).max(1); n = np.clip(np.ceil(L / paso), 1, 40).astype(int)
    for k in np.unique(n):
        i, j = np.meshgrid(np.arange(k + 1), np.arange(k + 1)); s = i + j <= k; a, b = i[s] / k, j[s] / k
        w = np.stack([a, b, 1 - a - b], 1); o.append(np.einsum('kv,tvc->tkc', w, p[n == k]).reshape(-1, 3))
    return np.concatenate(o) if o else np.zeros((0, 3))


def todo(tmp):
    import suelos
    segs = [LineString(s) for s in T.muros] + [LineString([a, b]) for a, b in zip(T.contorno, T.contorno[1:] + T.contorno[:1])]
    pista = suelos.PISO.difference(unary_union([s.buffer(.17, cap_style=3) for s in segs])).buffer(-.012)
    cuerpos = [unary_union([LineString([(b['x'], b['z']), (b['x'] + .001, b['z'])]).buffer(.56) for b in T.hoyo['bumpers']])]
    pista = pista.difference(unary_union(cuerpos + [LineString([(x - a, z), (x + a, z)]).buffer(b + .17, cap_style=3) for x, z, a, b in (T.TORNO, T.ALTAR)]))
    malos, cerca = {}, []
    for k, v in C.NODOS.items():
        if k.startswith(NO):
            continue
        p = v['p'][v['t']].reshape(-1, 3, 3); q = muestras(p[(p[..., 1].min(1) < 3.4) & (p[..., 1].max(1) > -.2)])
        h = C.altura(q[:, 0], q[:, 2])
        bajo = (q[:, 1] > h - .05) & (q[:, 1] < h + .45); cerca.append(q[bajo][:, [0, 2]])
        w = (q[:, 1] > h + .03) & (q[:, 1] < h + .7) & contains_xy(pista, q[:, 0], q[:, 2])
        if w.any():
            malos[k] = q[w]
    for k, q in malos.items():
        print(f'INVADE {k}: {len(q)} puntos, p. ej. {np.round(q[len(q) // 2], 2).tolist()}; x {q[:, 0].min():.2f}..{q[:, 0].max():.2f}, z {q[:, 2].min():.2f}..{q[:, 2].max():.2f}')
    from scipy.spatial import cKDTree
    arbol = cKDTree(np.concatenate(cerca)); faltan = []
    r = T.SALTO
    for s in segs:
        for d in np.arange(.15, max(.16, s.length - .1), .3):
            a = s.interpolate(d)
            if abs(abs(a.x - r['x']) - r['w'] / 2) < .01 and abs(a.y - r['z']) <= r['d'] / 2 + .01:
                continue                                  # costados de la rampa: los dibuja el juego
            if 25.4 <= a.y <= 27 and a.x > 1.6:
                continue                                  # pretil roto
            if arbol.query((a.x, a.y))[0] > .3:
                faltan.append((round(a.x, 2), round(a.y, 2)))
    if faltan:
        print('MUROS SIN PIEZA:', len(faltan), faltan[:24])
    vacias = [k for k, v in C.DATOS.items() if not v]
    # la altura de Python y la del juego
    xs = [[float(x), float(z)] for x in np.arange(-10, 11, .7) for z in np.arange(-19.4, 31, .7) if suelos.PISO.buffer(-.05).contains(LineString([(x, z), (x + .001, z)]))]
    js = "import('./src/game/render/terrain.js').then(async t=>{const c=(await import('./src/game/courses.js')).COURSE_SLOTS[30];let d='';for await(const q of process.stdin)d+=q;console.log(JSON.stringify(JSON.parse(d).map(([x,z])=>t.groundHeight(c,x,z))))})"
    o = subprocess.run(['node', '-e', js], input=json.dumps(xs), capture_output=True, text=True, cwd=T.ROOT); assert o.returncode == 0, o.stderr[-800:]
    e = np.abs(np.array(json.loads(o.stdout)) - C.altura(*np.array(xs).T)); print(f'alturas: {len(xs)} puntos, error máximo {e.max() * 1000:.1f} mm')
    assert e.max() < .004, xs[int(e.argmax())]
    assert not vacias, vacias
    assert len(C.DATOS['almenas']) >= 12
    assert not malos and not faltan, 'hay piezas en la pista o muros sin pieza'
