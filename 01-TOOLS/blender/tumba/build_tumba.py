"""Construye public/models/tumba-blender.glb: mallas con numpy y shapely; Blender monta, hornea la oclusión y exporta.

    python 01-TOOLS/blender/tumba/build_tumba.py [--glb fichero] [--tmp carpeta] [--fotos carpeta] [--vistas a,b] [--sin-ao] [--calidad 41] [--fuerza]

Falla (y no sustituye el glb bueno) si algo invade la pista, si falta un muro, si la altura no es la del juego o si pasa del
presupuesto. Blender: variable BLENDER, o el que haya en Archivos de programa.
"""
import argparse
import glob
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.dont_write_bytecode = True
ap = argparse.ArgumentParser()
ap.add_argument('--glb', default=str(HERE.parents[2] / 'public/models/tumba-blender.glb')); ap.add_argument('--tmp', default=os.path.join(tempfile.gettempdir(), 'tumba'))
ap.add_argument('--fotos'); ap.add_argument('--vistas'); ap.add_argument('--sin-ao', action='store_true'); ap.add_argument('--calidad', default='41'); ap.add_argument('--fuerza', action='store_true')
a = ap.parse_args(); os.makedirs(a.tmp, exist_ok=True)
tex = Path(a.tmp, 'tex', 'friso_n.png')
if not tex.exists() or tex.stat().st_mtime < max((HERE / q).stat().st_mtime for q in ('texturas.py', 'piezas.py')):
    subprocess.run([sys.executable, str(HERE / 'texturas.py'), str(tex.parent)], check=True)
import comprueba  # noqa: E402
import comun as C  # noqa: E402
import pista  # noqa: E402
import salas  # noqa: E402

con_luz = [salas.patio, salas.muro_norte, salas.muro_este, salas.corredor, salas.cobra, salas.camara, salas.tesoro]
PARTES = [*con_luz, salas.puerta, salas.columnas, pista.guias, pista.suelos, pista.bordillos, pista.tarima, pista.abismo, salas.piramide, salas.desierto]
# ensayo sin guardar nodos: así están todas las luces antes de hornear la primera pieza
nodo, C.nodo = C.nodo, lambda *k, **q: None
for f in con_luz:
    f()
C.nodo = nodo; C.FUEGOS.clear(); C._n[0] = 0; C.azar.seed(35); luces = list(C.LUCES); antes = 0
for f in PARTES:
    C.LUCES[:] = luces; f(); t = sum(len(v['t']) // 3 for v in C.NODOS.values()); print(f'  {f.__name__}: {t - antes}'); antes = t
total = C.guarda(a.tmp); fallos = comprueba.todo()
blender = os.environ.get('BLENDER') or next(iter(sorted(glob.glob('C:/Program Files/Blender Foundation/*/blender.exe'), reverse=True)), 'blender')
nuevo = os.path.join(a.tmp, 'nuevo.glb')
r = subprocess.run([blender, '-b', '--factory-startup', '-P', str(HERE / 'monta.py'), '--', a.tmp, nuevo, '--calidad', a.calidad, *(['--sin-ao'] if a.sin_ao else []), *(['--fotos', a.fotos] if a.fotos else []), *(['--vistas', a.vistas] if a.vistas else [])], capture_output=True, text=True, encoding='utf8', errors='replace')
if 'Error' in r.stderr + r.stdout or r.returncode:
    print((r.stdout + r.stderr)[-3000:])
print(*[q for q in r.stdout.splitlines() if q.startswith('oclusión')])
peso = os.path.getsize(nuevo); print(f"{total} triángulos, {len(C.NODOS)} nodos, {peso / 1e6:.2f} MB, {len(C.FUEGOS)} fuegos")
assert a.fuerza or not fallos, fallos
assert total <= 250000 and peso <= 5e6, 'pasa del presupuesto'
shutil.copyfile(nuevo, a.glb)
