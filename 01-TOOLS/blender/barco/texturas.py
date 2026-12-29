"""Texturas de El Barco del Kraken, con numpy y Pillow (sin ficheros de fuera). Claras y casi neutras: el tono lo pone el
vértice. La bandera va a color.

    python texturas.py carpeta        (lo llama build_barco.py)
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
N = 512
Y, X = np.mgrid[0:N, 0:N] / N
suave = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def ruido(beta, seed, sx=1.0, sy=1.0):
    f = np.fft.fft2(np.random.default_rng(seed).normal(size=(N, N)))
    k = np.hypot(np.fft.fftfreq(N)[:, None] * N * sy, np.fft.fftfreq(N)[None] * N * sx); k[0, 0] = 1
    a = k ** -beta; a[0, 0] = 0
    v = np.real(np.fft.ifft2(f * a))
    return np.clip(0.5 + v / v.std() * 0.2, 0, 1)


def guarda(nombre, v):
    Image.fromarray((np.clip(np.repeat(v[..., None], 3, 2), 0, 1)[::-1] * 255 + 0.5).astype(np.uint8)).save(OUT / f'{nombre}.png')


def tablas(filas, cols, junta, seed):
    """Tablas a lo largo de u: 0 en la junta y 1 dentro, un azar por tabla y los clavos de las puntas."""
    f = np.floor(Y * filas).astype(int)
    corre = np.random.default_rng(seed + 9).random(filas)[f % filas]
    u = X * cols + corre
    c = np.floor(u).astype(int) % cols
    dx, dy = np.minimum(u % 1, 1 - u % 1) / cols, np.minimum(Y * filas % 1, 1 - Y * filas % 1) / filas
    j = suave(junta * 0.35, junta, np.minimum(dx, dy))
    v = (Y * filas % 1)
    clavo = np.minimum(np.hypot(dx - 0.018, (v - .28) / filas), np.hypot(dx - 0.018, (v - .72) / filas))
    return j, np.random.default_rng(seed).random((filas, cols))[f % filas, c], suave(0.002, 0.0045, clavo)


f, g = ruido(0.4, 2), ruido(1.0, 1)
veta = ruido(1.0, 3, 1, 16)
fina = ruido(0.6, 4, 1, 26)
# cubierta: ocho tablas, con brea en las juntas
j, r, c = tablas(8, 2, 0.0075, 6)
guarda('cubierta', (0.3 + 0.7 * j) * (0.55 + 0.45 * c) * (0.74 + 0.2 * r + 0.36 * (veta - .5) + 0.18 * (fina - .5)))
# casco y muebles: tablones más anchos y más gastados
j, r, c = tablas(5, 2, 0.011, 16)
guarda('madera', (0.34 + 0.66 * j) * (0.6 + 0.4 * c) * (0.74 + 0.22 * r + 0.4 * (veta - .5) + 0.2 * (fina - .5)))
# viga de una pieza: solo veta
guarda('viga', 0.84 + 0.36 * (veta - .5) + 0.2 * (fina - .5))
# moqueta
guarda('cesped', 0.72 + 0.3 * (f - .5) + 0.3 * (ruido(0.2, 5) - .5) + 0.1 * (g - .5))
# lona: trama y manchas de sal
trama = 0.5 + 0.25 * np.sin(X * 2 * np.pi * 64) + 0.25 * np.sin(Y * 2 * np.pi * 64)
guarda('tela', 0.9 + 0.05 * trama + 0.12 * (g - .5))

# bandera: calavera y tibias
E = 4
im = Image.new('RGB', (384 * E, 256 * E), (22, 20, 26)); d = ImageDraw.Draw(im)
P = lambda *v: [q * E for q in v]
hueso, negro = (236, 228, 208), (22, 20, 26)
for a, b in (((112, 176), (272, 226)), ((272, 176), (112, 226))):
    d.line(P(*a, *b), fill=hueso, width=15 * E)
    for x, y in (a, b):
        for dy in (-8, 8):
            d.ellipse(P(x - 11, y + dy - 11, x + 11, y + dy + 11), fill=hueso)
d.ellipse(P(130, 22, 254, 142), fill=hueso); d.rounded_rectangle(P(158, 112, 226, 172), 12 * E, fill=hueso)
for s in (-1, 1):
    d.ellipse(P(192 + s * 28 - 18, 72, 192 + s * 28 + 18, 110), fill=negro)
d.polygon(P(192, 108, 182, 128, 202, 128), fill=negro)
for x in (176, 192, 208):
    d.line(P(x, 144, x, 172), fill=negro, width=4 * E)
im = im.resize((384, 256), Image.LANCZOS)
im.save(OUT / 'bandera.png')
