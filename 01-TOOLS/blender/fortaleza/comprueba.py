"""Comprobaciones del modelo antes de montarlo: cada muro de la física tiene pieza, nada visible invade la pista y los sitios
que lee el juego están completos."""
import json
import subprocess

import numpy as np
from shapely import contains_xy
from shapely.geometry import LineString, Point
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


def rendijas():
    """Recorre el pie de todos los muros mirando hacia fuera: un tramo corto sin cara delante, entre dos con cara, es una rendija."""
    usa = [(k, v['p'][v['t']].reshape(-1, 3, 3)) for k, v in C.NODOS.items() if not k.startswith(('nocast_floor', 'nocast_lod1', 'nocast_relleno', 'vis_roca'))]
    tri = np.concatenate([t for _, t in usa]); quien = np.concatenate([np.full(len(t), k) for k, t in usa])
    nor = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); q = T.suelo.buffer(-C.JUNTO, join_style=2); malas = []
    reves = {}; ejes = unary_union([LineString(s) for s in T.muros] + [LineString([a, b]) for a, b in zip(T.contorno, T.contorno[1:] + T.contorno[:1])])
    for an in [q.exterior, *q.interiors]:
        L = an.length; s = np.arange(0, L, .02); p = np.array([an.interpolate(x).coords[0] for x in s]); r = np.array([an.interpolate((x + .004) % L).coords[0] for x in s])
        d = r - p; d /= np.linalg.norm(d, axis=1)[:, None]; f = np.stack([d[:, 1], -d[:, 0]], 1)
        if q.contains(Point(*(p[5] + f[5] * .05))):
            f = -f
        alt = np.round(C.altura(p[:, 0] - f[:, 0] * .1, p[:, 1] - f[:, 1] * .1), 1); o = p - f * .1
        dentro = np.array([ejes.distance(Point(*x)) < C.JUNTO - .02 for x in p])         # la línea se mete en la piedra de otro muro
        for dh in (.237, .973, 1.713):          # alturas que no caen justo en una junta
            libre = np.ones(len(s), bool)
            for h in np.unique(alt):
                y = h + dh; mask = (tri[:, :, 1].min(1) < y) & (tri[:, :, 1].max(1) > y); t, m = tri[mask], nor[mask]
                S = []
                for a, b in ((0, 1), (1, 2), (2, 0)):
                    k = (y - t[:, a, 1]) / np.where(t[:, b, 1] == t[:, a, 1], 1e9, t[:, b, 1] - t[:, a, 1]); ok = (k > 0) & (k < 1) & (t[:, b, 1] != t[:, a, 1])
                    S.append(np.where(ok[:, None], t[:, a][:, [0, 2]] + (t[:, b] - t[:, a])[:, [0, 2]] * k[:, None], np.nan))
                S = np.stack(S, 1)
                orden = np.argsort(np.isnan(S[:, :, 0]), axis=1); A, B_ = S[np.arange(len(S)), orden[:, 0]], S[np.arange(len(S)), orden[:, 1]]
                for i in np.where(alt == h)[0]:
                    e = B_ - A; den = f[i, 0] * e[:, 1] - f[i, 1] * e[:, 0]; den = np.where(np.abs(den) < 1e-9, np.nan, den); w = A - o[i]
                    x = (w[:, 0] * e[:, 1] - w[:, 1] * e[:, 0]) / den; u = (w[:, 0] * f[i, 1] - w[:, 1] * f[i, 0]) / den
                    da = (x > 0) & (x < 2.6) & (u > -1e-4) & (u < 1.0001); cara = m[:, 0] * f[i, 0] + m[:, 2] * f[i, 1]
                    if da.any():
                        j = np.where(da)[0][np.argmin(x[da])]
                        if cara[j] > 0 and x[j] > .02:
                            reves.setdefault((quien[mask][j], dh), []).append((round(float(p[i, 0]), 2), round(float(p[i, 1]), 2)))
                    libre[i] = not (da & (x < 1) & (cara < 0)).any()          # más lejos no vale: tras la rendija puede asomar otro muro
            libre &= ~dentro; pie = libre if dh < .3 else pie                   # abierto a ras de suelo: más arriba solo, es una almena
            c = np.where(libre)[0]
            for g in np.split(c, np.where(np.diff(c) > 1)[0] + 1) if len(c) else []:
                # con 30 cm de muro seguido a cada lado: entre barrotes no los hay
                if len(g) <= 25 and pie[g].any() and g[0] >= 15 and g[-1] + 15 < len(s) and not libre[g[0] - 15:g[0]].any() and not libre[g[-1] + 1:g[-1] + 16].any():
                    malas.append((round(float(p[g[0], 0]), 2), round(float(p[g[0], 1]), 2), f'{len(g) * 2} cm', f'a {dh} m'))
    for (k, dh), v in sorted(reves.items(), key=lambda e: -len(e[1])):
        if len(v) > 2:
            print(f'DEL REVÉS {k} a {dh} m: {len(v) * 2} cm, p. ej. {v[len(v) // 2]}')
    return malas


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
    huecos = rendijas()
    if huecos:
        print('RENDIJAS:', len(huecos), huecos[:30])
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
    assert not huecos, 'hay rendijas entre muros'
