"""Construye public/models/ventas-blender.glb: las mallas salen de Python con shapely; Blender monta, hornea la oclusión y exporta.

    python 01-TOOLS/blender/ventas/build_ventas.py [--glb fichero] [--tmp carpeta] [--fotos carpeta] [--vistas a,b] [--sin-ao] [--solo plaza,pista,barrio]
"""
import argparse
import glob
import hashlib
import json
import os
import pickle
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.dont_write_bytecode = True
ap = argparse.ArgumentParser()
ap.add_argument('--glb', default=str(HERE.parents[2] / 'public/models/ventas-blender.glb')); ap.add_argument('--tmp', default=os.path.join(tempfile.gettempdir(), 'ventas'))
ap.add_argument('--fotos'); ap.add_argument('--vistas'); ap.add_argument('--solo'); ap.add_argument('--modulo'); ap.add_argument('--sin-ao', action='store_true')
a = ap.parse_args(); tex = Path(a.tmp) / 'tex'
if not (tex / 'listo').exists() or (HERE / 'texturas.py').stat().st_mtime > (tex / 'listo').stat().st_mtime:
    subprocess.run([sys.executable, str(HERE / 'texturas.py'), str(tex)], check=True)
import comun as C  # noqa: E402



def modulo(mod):
    """Construye un módulo, o lo saca de la caché si no han cambiado sus fuentes."""
    fuentes = [HERE / f for f in ('comun.py', 'trazado.py', 'barrio.json', 'plaza.py', f'{mod}.py')] + [HERE.parent / 'fortaleza/comun.py']
    clave = hashlib.sha1(b''.join(f.read_bytes() for f in fuentes)).hexdigest()[:16]; f = Path(a.tmp) / f'cache_{mod}_{clave}.pkl'
    if not f.exists():
        t = time.time(); C.NODOS.clear(); [v.clear() for v in C.DATOS.values()]; __import__(mod).construye(); print(f'{mod}: {time.time() - t:.0f} s', flush=True)
        for q in Path(a.tmp).glob(f'cache_{mod}_*.pkl'):
            q.unlink()
        f.write_bytes(pickle.dumps((C.NODOS, C.DATOS)))
    return pickle.loads(f.read_bytes())


MODULOS = [m for m in ('plaza', 'pista', 'barrio') if not a.solo or m in a.solo.split(',')]
if a.modulo:
    modulo(a.modulo); sys.exit()
for p in [subprocess.Popen([sys.executable, __file__, '--tmp', a.tmp, '--modulo', m]) for m in MODULOS]:      # a la vez
    assert p.wait() == 0
partes = [modulo(m) for m in MODULOS]
C.NODOS.clear(); [v.clear() for v in C.DATOS.values()]
for n, d in partes:
    C.NODOS.update(n); [C.DATOS[k].extend(v) for k, v in d.items()]
C.T.comprueba()
propios, dibujados = C.guarda(a.tmp, {'ventas': json.dumps(C.DATOS, separators=(',', ':'))})
blender = os.environ.get('BLENDER') or next(iter(sorted(glob.glob('C:/Program Files/Blender Foundation/*/blender.exe'), reverse=True)), 'blender')
nuevo = os.path.join(a.tmp, 'nuevo.glb')          # solo sustituye al bueno si todo va bien
orden = [blender, '-b', '--factory-startup', '-P', str(HERE / 'monta.py'), '--', a.tmp, nuevo] + (['--sin-ao'] if a.sin_ao else []) + (['--fotos', a.fotos] + (['--vistas', a.vistas] if a.vistas else []) if a.fotos else [])
r = subprocess.run(orden, capture_output=True, text=True, encoding='utf8', errors='replace')
if 'Traceback' in r.stderr + r.stdout or r.returncode:
    raise SystemExit((r.stdout + r.stderr)[-3000:])
print(*[q for q in r.stdout.splitlines() if q.startswith('oclusión')]); peso = os.path.getsize(nuevo)
print(f'{propios} triángulos propios, {dibujados} dibujados, {len(C.NODOS)} mallas, {peso / 1e6:.2f} MB, público {len(C.DATOS["publico"])}')
if not a.solo:
    assert peso <= 5e6, 'pasa de 5 MB'
shutil.copyfile(nuevo, a.glb)
