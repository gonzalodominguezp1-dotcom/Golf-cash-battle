"""Construye public/models/fortaleza-blender.glb. Las mallas salen de Python con shapely y scipy; Blender monta, hornea la oclusión y exporta:

    python 01-TOOLS/blender/fortaleza/build_fortaleza.py [--glb fichero] [--tmp carpeta] [--fotos carpeta] [--vistas a,b] [--sin-ao]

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
ap = argparse.ArgumentParser()
ap.add_argument('--glb', default=str(HERE.parents[2] / 'public/models/fortaleza-blender.glb'))
ap.add_argument('--tmp', default=os.path.join(tempfile.gettempdir(), 'fortaleza'))
ap.add_argument('--fotos'); ap.add_argument('--vistas'); ap.add_argument('--solo'); ap.add_argument('--sin-ao', action='store_true')
a = ap.parse_args()
blender = os.environ.get('BLENDER') or next(iter(sorted(glob.glob('C:/Program Files/Blender Foundation/*/blender.exe'), reverse=True)), 'blender')
if not os.path.exists(os.path.join(a.tmp, 'tex', 'mancha.png')) or os.path.getmtime(HERE / 'texturas.py') > os.path.getmtime(os.path.join(a.tmp, 'tex', 'mancha.png')):
    subprocess.run([sys.executable, str(HERE / 'texturas.py'), os.path.join(a.tmp, 'tex')], check=True)
import comun as C  # noqa: E402

PARTES = [('interior', 'construye'), ('patio', 'construye'), ('exterior', 'murallas'), ('exterior', 'calzada'), ('exterior', 'torre_alta'), ('exterior', 'arbotantes'), ('isla', 'construye'), ('suelos', 'construye')]
antes = 0
for mod, fn in PARTES:
    if a.solo and mod not in a.solo.split(','):
        continue
    getattr(__import__(mod), fn)()
    t = sum(len(v['t']) // 3 for v in C.NODOS.values()); print(f'{mod}.{fn}: {t - antes} triángulos'); antes = t
C.cierra()
total = C.guarda(a.tmp, {'fortaleza': json.dumps(C.DATOS, separators=(',', ':'))})
fallo = None
if not a.solo:
    import comprueba
    try:
        comprueba.todo(a.tmp)
    except AssertionError as e:          # las fotos salen igual: ayudan a encontrarlo
        fallo = e
nuevo = os.path.join(a.tmp, 'nuevo.glb')          # solo sustituye al bueno si pasa todo
orden = [blender, '-b', '--factory-startup', '-P', str(HERE / 'monta.py'), '--', a.tmp, nuevo]
if a.sin_ao:
    orden += ['--sin-ao']
if a.fotos:
    orden += ['--fotos', a.fotos] + (['--vistas', a.vistas] if a.vistas else [])
r = subprocess.run(orden, capture_output=True, text=True, encoding='utf8', errors='replace')
if 'Error' in r.stderr + r.stdout or r.returncode:
    print((r.stdout + r.stderr)[-3000:])
print(*[q for q in r.stdout.splitlines() if q.startswith('oclusión')])
peso = os.path.getsize(nuevo)
muros = sum(k.startswith('vis_wall') for k in C.NODOS)
print(f'{total} triángulos, {len(C.NODOS)} nodos ({muros} de muros), {peso / 1e6:.2f} MB')
assert fallo is None, fallo
assert total <= 250000 and peso <= 5e6, 'pasa del presupuesto'
shutil.copyfile(nuevo, a.glb)
