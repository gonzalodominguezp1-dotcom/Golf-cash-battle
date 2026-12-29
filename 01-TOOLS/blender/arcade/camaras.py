"""Poses de la cámara de juego y de la vista general (GolfGame.js: #followTarget y overview). Solo numpy.

El giro es libre: por cada punto del campo se prueban todos los rumbos, los dos formatos y el zoom mínimo, normal y máximo.
"""
import json
import math
import os
import re

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, 'trazado.json'), encoding='utf-8') as fh:
    H = json.load(fh)
with open(os.path.join(HERE, '..', '..', '..', 'src', 'game', 'gestureRules.js'), encoding='utf-8') as fh:
    TXT = fh.read()
ZOOM = [float(re.search(r'PLAY_ZOOM = .*?' + k + r':\s*([\d.]+)', TXT).group(1)) for k in ('min', 'max')]
FORMATOS = (('apaisado', 3.5, 1.6), ('vertical', 3.2, 1.45))
CABECEO, FOV = 0.85, 55


def poses(puntos, rumbos=24):
    """(bola (x, y, z), cámara (x, y, z), rumbo en grados, formato, zoom) de cada punto (x, y del suelo, z)."""
    for x, y, z in puntos:
        for k in range(rumbos):
            a = math.tau * k / rumbos
            for forma, atras, arriba in FORMATOS:
                for zoom, fuerza in ((1, 0), (1, 1), (ZOOM[0], 0), (ZOOM[1], 0), (ZOOM[1], 1)):
                    d = atras * zoom + 0.7 * fuerza
                    yield (x, y, z), (x - math.sin(a) * d, y + arriba * (0.85 + 0.15 * zoom) + 0.35 * fuerza, z + math.cos(a) * d), round(math.degrees(a)), forma, zoom


def general():
    """Cámaras de la vista de todo el mapa: desde el sur, a 0,85 rad, a la distancia en que cabe el hoyo (y el doble)."""
    q = np.array(H['outline'])
    c, medio = (q.min(0) + q.max(0)) / 2, (q.max(0) - q.min(0)) / 2
    d = max(medio) / math.tan(math.radians(FOV / 2)) * 1.1
    return [(c[0], math.sin(CABECEO) * d * k, c[1] + math.cos(CABECEO) * d * k) for k in (1.0, 1.5, 2.0)]
