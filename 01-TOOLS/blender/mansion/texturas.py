"""Texturas de La Mansión Encantada, con numpy y Pillow (sin ficheros de fuera). Claras y casi neutras: el tono lo pone el vértice.

    python texturas.py carpeta        (lo llama build_mansion.py)
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
N = 384
Y, X = np.mgrid[0:N, 0:N] / N
suave = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def ruido(beta, seed, sx=1.0, sy=1.0):
    f = np.fft.fft2(np.random.default_rng(seed).normal(size=(N, N)))
    k = np.hypot(np.fft.fftfreq(N)[:, None] * N * sy, np.fft.fftfreq(N)[None] * N * sx); k[0, 0] = 1
    a = k ** -beta; a[0, 0] = 0
    v = np.real(np.fft.ifft2(f * a))
    return np.clip(0.5 + v / v.std() * 0.2, 0, 1)


def guarda(nombre, v, tinte=(1, 1, 1)):
    c = np.clip(v[..., None] * np.array(tinte), 0, 1) if v.ndim == 2 else np.clip(v, 0, 1)
    Image.fromarray((c[::-1] * 255 + 0.5).astype(np.uint8)).save(OUT / f'{nombre}.png')


def hiladas(filas, cols, junta, seed, corrido=0.5):
    """Ladrillos o tablas: 0 en la junta y 1 dentro, y un azar por pieza."""
    f = np.floor(Y * filas).astype(int)
    u = X * cols + (f % 2) * corrido
    c = np.floor(u).astype(int) % cols
    d = np.minimum(np.minimum(u % 1, 1 - u % 1) / cols, np.minimum(Y * filas % 1, 1 - Y * filas % 1) / filas)
    return suave(junta * 0.3, junta, d), np.random.default_rng(seed).random((filas, cols))[f % filas, c]


def celdas(n, seed):
    p = np.random.default_rng(seed).random((n, 2))
    w = 0.05
    q = np.stack([(X + w * (ruido(1.8, seed + 1) - .5)) % 1, (Y + w * (ruido(1.8, seed + 2) - .5)) % 1], -1).reshape(-1, 2) % 1
    d, i = cKDTree(p, boxsize=1).query(q, k=2)
    return (d[:, 1] - d[:, 0]).reshape(N, N), np.random.default_rng(seed + 3).random(n)[i[:, 0]].reshape(N, N)


g = ruido(1.0, 1); f = ruido(0.5, 2); veta = ruido(1.1, 3, 1, 14)
guarda('cesped', 0.62 + 0.3 * f + 0.25 * (ruido(0.35, 5, 3, 0.7) - .5) + 0.2 * (g - .5))
guarda('tierra', 0.55 + 0.5 * (g - .5) + 0.35 * f)
j, r = hiladas(4, 2, 0.02, 4); guarda('piedra', (0.45 + 0.55 * j) * (0.72 + 0.2 * r + 0.3 * (g - .5) + 0.15 * f))
j, r = hiladas(12, 5, 0.008, 5); guarda('ladrillo', (0.5 + 0.5 * j) * (0.68 + 0.25 * r + 0.25 * (f - .5) + .1 * g))
# tablas de tarima: a lo largo de u
j, r = hiladas(8, 2, 0.006, 6); guarda('madera', (0.35 + 0.65 * j) * (0.68 + 0.26 * r + 0.55 * (veta - .5)))
# parqué en espiga: listones de 4 x 1 celdas, en rejilla de 16
K = 16
ci, cj = np.floor(X * K).astype(int), np.floor(Y * K).astype(int)
fx, fy = X * K % 1, Y * K % 1
q = (ci - cj) % 8
tumb = q < 4
largo = np.where(tumb, q + fx, 7 - q + fy) / 4
ancho = np.where(tumb, fy, fx)
ident = np.where(tumb, (ci - q) % K * 31 + cj, 977 + ci * 31 + (cj - (7 - q)) % K)
azar = np.random.default_rng(12).random(4096)[ident % 4096]
borde = np.minimum(np.minimum(ancho, 1 - ancho), np.minimum(largo, 1 - largo) * 4)
hilo = np.where(tumb, veta, veta.T)
guarda('parque', (0.42 + 0.58 * suave(0.01, 0.07, borde)) * (0.7 + 0.24 * azar + 0.45 * (hilo - .5)))
guarda('panel', 0.74 + 0.55 * (ruido(1.1, 8, 14, 1) - .5))
# papel pintado: rayas y rombos con flor
a, b = (X * 4) % 1 - .5, (Y * 4) % 1 - .5
rombo = np.abs(a) + np.abs(b)
flor = np.hypot(a, b) < 0.13 + 0.07 * np.cos(6 * np.arctan2(b, a))
guarda('papel', 0.7 + 0.16 * ((X * 16) % 1 < .5) + 0.22 * ((rombo > .42) & (rombo < .47)) + 0.24 * flor + 0.35 * (g - .5))
# tejas de escama: hilada con sombra arriba
v = Y * 10; u = X * 8 + (np.floor(v).astype(int) % 2) * .5
arco = suave(0.0, 0.12, (v % 1) - (0.45 - np.sqrt(np.clip(.25 - ((u % 1) - .5) ** 2, 0, 1))) * .8)
guarda('teja', (0.4 + 0.6 * arco) * (0.7 + 0.25 * np.random.default_rng(9).random((10, 8))[np.floor(v).astype(int) % 10, np.floor(u).astype(int) % 8] + .15 * f))
d, r = celdas(26, 11); guarda('losa', (0.35 + 0.65 * suave(0.01, 0.05, d)) * (0.68 + 0.22 * r + 0.35 * (g - .5) + 0.1 * f))
