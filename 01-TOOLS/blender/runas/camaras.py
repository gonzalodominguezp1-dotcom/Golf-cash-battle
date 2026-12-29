"""Poses de la cámara de juego (#followTarget de src/game/GolfGame.js) y altura máxima que dejan a la piedra.

Lo usan build_runas.py, para colocar pilares y peñascos, y comprobar.py, para medir el resultado. Solo numpy.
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
RUTA = [tuple(H['tee'])] + [tuple(w) for w in H['waypoints']] + [tuple(H['cup'])]
# la otra vuelta, por el puente del oeste y la terraza
OESTE = [(-5.0, 10.0), (-9.5, 9.5), (-11.0, 6.5), (-11.0, -8.0), (-9.0, -11.6), (1.0, -11.4)]
TRAMOS = [*zip(RUTA, RUTA[1:]), *zip(OESTE, OESTE[1:])]


def siguiente(p):
    """El punto de paso al que se tira desde p: el final del tramo más cercano."""
    mejor = (1e9, None)
    for u, v in TRAMOS:
        u, v = np.array(u, float), np.array(v, float)
        t = np.clip(np.dot(p - u, v - u) / max(np.dot(v - u, v - u), 1e-6), 0, 1)
        d = np.linalg.norm(u + (v - u) * t - p)
        if d < mejor[0] - 1e-6 and np.linalg.norm(v - p) > 0.6:
            mejor = (d, v)
    return mejor[1]


def poses(en_calle, altura, paso=1.0, grados=(-35, 0, 35), zooms=None):
    """Genera (bola, altura del suelo, cámara (x, y, z), grados, formato, zoom) por los puntos de paso y una malla."""
    zooms = zooms or ((1, 0), (1, 1), (ZOOM[0], 0), (ZOOM[1], 0))
    pts = [np.array(p, float) for p in RUTA[:-1]]
    portal = H['portals'][0]
    pts += [np.array([x, z]) for x in np.arange(-14, 15, paso) for z in np.arange(-16, 15, paso) if en_calle(x, z)]
    for k, p in enumerate([*pts, np.array(portal['b'], float)]):
        m = siguiente(p)
        base = math.atan2(portal['face'][0], -portal['face'][1]) if k == len(pts) else math.atan2(m[0] - p[0], -(m[1] - p[1]))
        y = altura(*p)
        for g in grados:
            f = np.array([math.sin(base + math.radians(g)), -math.cos(base + math.radians(g))])
            for forma, atras, arriba in FORMATOS:
                for zoom, fuerza in zooms:
                    q = p - f * (atras * zoom + 0.7 * fuerza)
                    yield p, y, (q[0], y + arriba * (0.85 + 0.15 * zoom) + 0.35 * fuerza, q[1]), g, forma, zoom


class Techo:
    """Rejilla con la altura máxima de piedra: 0,6 m por debajo de toda cámara cercana y por debajo de la vista a la bola."""
    L, P = 22.0, 0.1

    def __init__(self, en_calle, altura, zooms=None, aire=0.68):
        n = int(2 * self.L / self.P) + 1
        self.t = np.full((n, n), 99.0)
        r = int(math.ceil(aire / self.P))
        dx, dz = np.meshgrid(np.arange(-r, r + 1), np.arange(-r, r + 1))
        ok = np.hypot(dx, dz) * self.P <= aire
        dx, dz = dx[ok], dz[ok]
        for p, y, c, *_ in poses(en_calle, altura, 0.5, (-35, -17, 0, 17, 35), zooms):
            i, j = self._ij(c[0], c[2])
            self._baja(i + dx, j + dz, c[1] - aire)
            s = np.linspace(0.10, 1, 45)
            x, z, h = p[0] + (c[0] - p[0]) * s, p[1] + (c[2] - p[1]) * s, y + 0.2 + (c[1] - y - 0.2) * s
            i, j = self._ij(x, z)
            for a in (-1, 0, 1):
                for b in (-1, 0, 1):
                    self._baja(i + a, j + b, np.maximum(h - 0.06, y + 0.42))      # nunca menos que un muro del motor

    def _ij(self, x, z):
        return np.round((np.asarray(x) + self.L) / self.P).astype(int), np.round((np.asarray(z) + self.L) / self.P).astype(int)

    def _baja(self, i, j, h):
        ok = (i >= 0) & (j >= 0) & (i < len(self.t)) & (j < len(self.t))
        np.minimum.at(self.t, (j[ok], i[ok]), np.broadcast_to(h, i.shape)[ok])

    def __call__(self, x, z, rx, rz=None):
        """Altura máxima (absoluta) de algo de semiancho rx × rz centrado en (x, z)."""
        rz = rx if rz is None else rz
        i0, j0 = self._ij(x - rx, z - rz)
        i1, j1 = self._ij(x + rx, z + rz)
        q = self.t[max(j0, 0):max(j1 + 1, 0), max(i0, 0):max(i1 + 1, 0)]
        return float(q.min()) if q.size else 99.0
