"""Construye public/models/barco-blender.glb. Las mallas salen de Python con shapely, scipy no hace falta; Blender solo monta y exporta:

    python 01-TOOLS/blender/barco/build_barco.py [--glb fichero] [--tmp carpeta] [--fotos carpeta] [--vistas a,b]

Blender: variable BLENDER, o el que haya en Archivos de programa.
"""
import argparse
import glob
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.dont_write_bytecode = True
ap = argparse.ArgumentParser()
ap.add_argument('--glb', default=str(HERE.parents[2] / 'public/models/barco-blender.glb'))
ap.add_argument('--tmp', default=os.path.join(tempfile.gettempdir(), 'barco'))
ap.add_argument('--fotos'); ap.add_argument('--vistas')
a = ap.parse_args()
blender = os.environ.get('BLENDER') or next(iter(sorted(glob.glob('C:/Program Files/Blender Foundation/*/blender.exe'), reverse=True)), 'blender')
subprocess.run([sys.executable, str(HERE / 'texturas.py'), os.path.join(a.tmp, 'tex')], check=True)
subprocess.run(['node', str(HERE / 'alturas.mjs')], check=True)
import casco  # noqa: E402
import comun as C  # noqa: E402
import cosas  # noqa: E402

vida = {}
casco.construye(C); cosas.construye(C, vida)
total = C.guarda(a.tmp, {'kraken': json.dumps(vida, separators=(',', ':'))})
orden = [blender, '-b', '--factory-startup', '-P', str(HERE / 'monta.py'), '--', a.tmp, a.glb]
if a.fotos:
    extra = os.path.join(a.tmp, 'extra.json')
    subprocess.run(['node', str(HERE / 'fotos.mjs'), extra, json.dumps(vida)], check=True)
    orden += ['--fotos', a.fotos, '--extra', extra] + (['--vistas', a.vistas] if a.vistas else [])
r = subprocess.run(orden, capture_output=True, text=True, encoding='utf8', errors='replace')
if 'Error' in r.stderr + r.stdout or r.returncode:
    print((r.stdout + r.stderr)[-3000:])
peso = os.path.getsize(a.glb)
print(f'{total} triángulos, {len(C.NODOS)} nodos, {peso / 1e6:.2f} MB')
assert total <= 150000 and peso <= 5e6, 'pasa del presupuesto'
