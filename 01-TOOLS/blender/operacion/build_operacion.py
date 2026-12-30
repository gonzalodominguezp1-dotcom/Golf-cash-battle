"""Construye public/models/operacion-blender.glb: mallas con numpy y shapely; Blender monta, hornea la oclusión y exporta.

    python 01-TOOLS/blender/operacion/build_operacion.py [--glb fichero] [--tmp carpeta] [--fotos carpeta] [--sin-ao]

Blender: variable BLENDER, o el que haya en Archivos de programa.
"""
import argparse
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.dont_write_bytecode = True
import numpy as np  # noqa: E402
from shapely import contains_xy  # noqa: E402

import campo  # noqa: E402
import mallas as M  # noqa: E402
import paciente  # noqa: E402
import trazado as T  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--glb', default=str(HERE.parents[2] / 'public/models/operacion-blender.glb')); ap.add_argument('--tmp', default=os.path.join(tempfile.gettempdir(), 'operacion')); ap.add_argument('--fotos'); ap.add_argument('--sin-ao', action='store_true')
a = ap.parse_args(); os.makedirs(a.tmp, exist_ok=True)


def comprueba():
    """El suelo dibujado está a la altura del juego y nada tapa la pista."""
    g = T.suelo.buffer(-.2); x, z = np.meshgrid(np.arange(-10, 11, .6), np.arange(-22, 30, .6)); x, z = x.ravel(), z.ravel(); w = contains_xy(g, x, z); x, z = x[w], z[w]
    js = "import('./src/game/render/terrain.js').then(async t=>{const c=(await import('./src/game/courses.js')).COURSE_SLOTS.find(c=>c?.name==='La Gran Operación');let d='';for await(const q of process.stdin)d+=q;console.log(JSON.stringify(JSON.parse(d).map(([x,z])=>t.groundHeight(c,x,z))))})"
    o = subprocess.run(['node', '-e', js], input=json.dumps(np.c_[x, z].tolist()), capture_output=True, text=True, cwd=T.ROOT); assert not o.returncode, o.stderr[-800:]
    e = np.abs(np.array(json.loads(o.stdout)) - M.altura(x, z)).max(); print(f'alturas: {len(x)} puntos, error máximo {e * 1000:.1f} mm'); assert e < .004
    libre = T.suelo.difference(campo.FOSO.buffer(.05)).buffer(-.36).difference(campo.box(-1.3, 16.6, 1.3, 17.4))   # sin los topes del asterisco
    segs = [*T.muros, *[[a, b] for a, b in zip(T.contorno, T.contorno[1:] + T.contorno[:1])]]; borde = np.concatenate([v['p'] for k, v in M.NODOS.items() if k.startswith('nocast_borde')])
    for (ax, az), (bx, bz) in segs:          # ningún muro de la física sin su malla
        cx, cz = (ax + bx) / 2, (az + bz) / 2; q = borde[np.hypot(borde[:, 0] - cx, borde[:, 2] - cz) < .4]; assert len(q) and q[:, 1].max() > float(M.altura(cx, cz)) + .2, f'muro sin dibujar en {cx:.2f}, {cz:.2f}'
    libre = libre.difference(campo.unary_union([campo.LineString([(T.SALTO['x'] + l * T.SALTO['w'] / 2, T.SALTO['z'] - T.SALTO['d'] / 2), (T.SALTO['x'] + l * T.SALTO['w'] / 2, T.SALTO['z'] + T.SALTO['d'] / 2)]).buffer(.2) for l in (-1, 1)]))
    for k, v in M.NODOS.items():
        if k.startswith('nocast_floor'):
            continue
        p = v['p'][v['t']].reshape(-1, 3, 3); q = np.concatenate([p.reshape(-1, 3), p.mean(1)]); h = M.altura(q[:, 0], q[:, 2]); w = contains_xy(libre, q[:, 0], q[:, 2]) & (q[:, 1] > h + .01) & (q[:, 1] < h + 6)
        assert not w.any(), f'{k} invade la pista en {np.round(q[w][:4], 2).tolist()}'


campo.construye(); paciente.construye()
Path(a.tmp, 'unidas.json').write_text(json.dumps(campo.O.UNIDAS), encoding='utf8')
total = M.guarda(a.tmp)
for k, v in M.NODOS.items():
    print(f"  {k}: {len(v['t']) // 3}")
comprueba()
blender = os.environ.get('BLENDER') or next(iter(sorted(glob.glob('C:/Program Files/Blender Foundation/*/blender.exe'), reverse=True)), 'blender')
nuevo = os.path.join(a.tmp, 'nuevo.glb')
r = subprocess.run([blender, '-b', '--factory-startup', '-P', str(HERE / 'monta.py'), '--', a.tmp, nuevo, *(['--sin-ao'] if a.sin_ao else []), *(['--fotos', a.fotos] if a.fotos else [])], capture_output=True, text=True, encoding='utf8', errors='replace')
if 'Error' in r.stderr + r.stdout or r.returncode:
    print((r.stdout + r.stderr)[-3000:])
print(*[q for q in r.stdout.splitlines() if q.startswith(('oclusión', 'choque'))], sep='\n')
assert 'choque: ' not in r.stdout, 'hay piezas que se atraviesan'
peso = os.path.getsize(nuevo); print(f'{total} triángulos, {len(M.NODOS)} nodos, {peso / 1e6:.2f} MB')
assert total <= 250000 and peso <= 5e6, 'pasa del presupuesto'
shutil.copyfile(nuevo, a.glb)
