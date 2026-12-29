"""Texturas de La Fortaleza de los Espectros, con numpy y Pillow (sin ficheros de fuera). Claras y casi neutras: el tono lo
pone el vértice. Cada piedra lleva su mapa de normales (_n). 'mancha' va a color con transparencia.

    python texturas.py carpeta        (lo llama build_fortaleza.py)
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
suave = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def malla(N):
    Y, X = np.mgrid[0:N, 0:N] / N
    return X, Y


def ruido(N, beta, seed, sx=1.0, sy=1.0):
    f = np.fft.fft2(np.random.default_rng(seed).normal(size=(N, N)))
    k = np.hypot(np.fft.fftfreq(N)[:, None] * N * sy, np.fft.fftfreq(N)[None] * N * sx); k[0, 0] = 1
    a = k ** -beta; a[0, 0] = 0
    v = np.real(np.fft.ifft2(f * a))
    return np.clip(0.5 + v / v.std() * 0.2, 0, 1)


MITAD = ('sillar_n', 'losa_n', 'roca', 'roca_n', 'pizarra')


def guarda(nombre, v):
    v = np.repeat(v[..., None], 3, 2) if v.ndim == 2 else v
    im = Image.fromarray((np.clip(v, 0, 1)[::-1] * 255 + 0.5).astype(np.uint8))
    (im.resize((im.width // 2, im.height // 2), Image.LANCZOS) if nombre in MITAD else im).save(OUT / f'{nombre}.png')


def normales(nombre, h, k):
    """h: relieve 0..1; k: fuerza. v crece hacia arriba."""
    N = len(h)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * N / 2 * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 2 * k
    n = np.stack([-dx, -dy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    guarda(nombre, n * .5 + .5)


def hiladas(N, filas, rnd, lo, hi, junta, irregular=0.0, fija=None):
    """Hiladas de piedra: distancia a la junta (en lados de textura) e índice de cada piedra. filas: alturas que suman 1."""
    X, Y = malla(N)
    if irregular:
        X = X + (ruido(N, 1.6, 71) - .5) * irregular; Y = Y + (ruido(N, 1.6, 72) - .5) * irregular
    ys = np.r_[0, np.cumsum(filas)]
    d, idx, k = np.zeros((N, N)), np.zeros((N, N), int), 0
    y = Y % 1
    for r in range(len(filas)):
        if fija is not None and r == 0:
            cortes = np.array(fija)
        else:
            w = []
            while sum(w) < 1 - lo * .6:
                w.append(rnd.uniform(lo, hi))
            cortes = np.cumsum(w) / sum(w); cortes = (cortes + rnd.random()) % 1; cortes.sort()
        m = (y >= ys[r]) & (y < ys[r + 1])
        x = X[m] % 1
        i = np.searchsorted(cortes, x) % len(cortes)
        a, b = cortes[i - 1], cortes[i]
        dx = np.minimum((x - a) % 1, (b - x) % 1)
        d[m] = np.minimum(dx, np.minimum(y[m] - ys[r], ys[r + 1] - y[m])); idx[m] = k + i; k += len(cortes)
    return suave(junta * .3, junta, d), d, idx, k


rnd = np.random.default_rng(4)
# ---------- sillar: hiladas desiguales; la de abajo, con cuatro piedras lisas para molduras y hierros (PARCHES de comun.py) ----------
N = 1024
filas = np.array([.125, .1, .135, .11, .1, .13, .095, .105, .1]); filas[1:] *= (1 - .125) / filas[1:].sum()
j, d, i, n = hiladas(N, filas, rnd, .1, .26, .0075, .016, fija=[.25, .5, .75, 1.0])
tono, inc = rnd.random(n)[i], rnd.normal(size=(n, 2))[i]
X, Y = malla(N)
g, f, m = ruido(N, 1.0, 1), ruido(N, .55, 2), ruido(N, 1.5, 3)
lisa = Y < .125
rugo = np.where(lisa, .35, 1.0)
alto = suave(0, .02, d) * .55 + .45 * j + rugo * (.34 * (m - .5) + .3 * (g - .5) + .16 * (f - .5)) + .1 * tono
guarda('sillar', (.46 + .54 * j) * (.68 + np.where(lisa, .16, .34 * tono) + rugo * (.34 * (g - .5) + .34 * (f - .5)) + .18 * (m - .5)))
normales('sillar_n', alto, .011)
# ---------- losa: losas grandes, gastadas y mojadas ----------
filas = np.array([.17, .14, .19, .15, .18, .17])
j, d, i, n = hiladas(N, filas, rnd, .13, .3, .006, .02)
tono = rnd.random(n)[i]
g, f, m = ruido(N, 1.0, 11), ruido(N, .6, 12), ruido(N, 1.6, 13)
grieta = suave(.0, .012, np.abs(ruido(N, 1.5, 15) - .5)) * .22 + .78
alto = suave(0, .014, d) * .5 + .5 * j + .3 * (m - .5) + .12 * (g - .5) + .05 * (f - .5) + .12 * tono
guarda('losa', (.48 + .52 * j) * grieta * (.72 + .22 * tono + .26 * (g - .5) + .16 * (f - .5) + .16 * (m - .5)))
normales('losa_n', alto, .008)
# ---------- roca volcánica: fracturas verticales ----------
N = 1024
v = ruido(N, 1.15, 21, .45, 1.0); w = np.abs(ruido(N, 1.3, 22, .5, 1.0) - .5) * 2; f = ruido(N, .6, 23)
alto = .7 * v + .5 * suave(0, .35, w) + .12 * f
guarda('roca', .42 + .3 * suave(0, .3, w) + .5 * (v - .5) + .34 * (f - .5) + .12)
normales('roca_n', alto, .016)
# ---------- pizarra ----------
N = 512
X, Y = malla(N)
F = 12; fila = np.floor(Y * F).astype(int); u = X * 9 + (fila % 2) * .5; c = np.floor(u).astype(int) % 9
t = rnd.random((F, 9))[fila, c]; y = Y * F % 1; dx = np.minimum(u % 1, 1 - u % 1)
j = suave(.02, .07, dx) * suave(.0, .1, 1 - y + .02 * t)
guarda('pizarra', (.35 + .65 * j) * (.6 + .3 * t + .16 * (1 - y) + .4 * (ruido(N, .8, 31) - .5)))
normales('pizarra_n', .5 * (1 - y) + .3 * j + .12 * t, .012)
# ---------- hielo: vetas blancas sobre placa lisa ----------
a, b = np.abs(ruido(N, 1.4, 41) - .5) * 2, np.abs(ruido(N, 1.25, 42) - .5) * 2
guarda('hielo', .74 + .34 * (1 - suave(0, .07, a)) + .2 * (1 - suave(0, .05, b)) + .3 * (ruido(N, 1.7, 43) - .5))
# ---------- manchas con transparencia, ocho en 4 x 2: óxido (2), salitre (2), musgo, escarcha (2), grieta ----------
N = 256
X, Y = malla(N)
filas = []
borde = suave(0, .16, X) * suave(0, .16, 1 - X)
def churrete(seed, dens):
    """Chorretones que caen desde arriba."""
    r = np.random.default_rng(seed); a = np.zeros((N, N))
    for _ in range(dens):
        x, an, L = r.uniform(.14, .86), r.uniform(.012, .05), r.uniform(.3, .95)
        e = an * (1 - .55 * (1 - Y) / L); dx = np.abs(X - x - .012 * np.sin(Y * 9 + x * 30))
        a = np.maximum(a, np.exp(-(dx / np.maximum(e, 1e-3)) ** 2) * suave(0, .3, L - (1 - Y)) * r.uniform(.5, 1))
    return a * (.45 + 1.1 * ruido(N, .9, seed + 1)) * suave(0, .05, 1 - Y)
def placa(seed, corte):
    c = 1 - np.hypot(X - .5, Y - .5) * 2
    return suave(corte, corte + .3, c * .75 + (ruido(N, 1.2, seed) - .5) * 1.5) * (.6 + .8 * ruido(N, .5, seed + 1)) * suave(0, .12, np.minimum.reduce([X, 1 - X, Y, 1 - Y]))
grieta = np.exp(-((X - .5 - .16 * (ruido(N, 1.7, 90)[:, :1] - .5) * 3) / .012) ** 2) * suave(0, .2, Y) * suave(0, .2, 1 - Y)
C = lambda *c: np.array(c) / 255
celdas = [(C(140, 72, 38), churrete(60, 15) * .95), (C(112, 58, 34), churrete(62, 9) * .9), (C(205, 214, 220), churrete(64, 16) * .8), (C(196, 206, 214), churrete(66, 10) * .75),
          (C(66, 74, 42), placa(70, .22) * .85), (C(214, 232, 242), placa(72, .3) * .9), (C(224, 238, 246), placa(74, .16) * .8), (C(14, 16, 20), grieta * .8)]
im = np.zeros((2 * N, 4 * N, 4))
for k, (c, a) in enumerate(celdas):
    y, x = divmod(k, 4)
    q = im[y * N:(y + 1) * N, x * N:(x + 1) * N]
    q[..., :3] = c * (.8 + .4 * ruido(N, .7, 80 + k)[..., None]); q[..., 3] = np.clip(a, 0, 1)
Image.fromarray((np.clip(im, 0, 1)[::-1] * 255 + .5).astype(np.uint8)).resize((2 * N, N), Image.LANCZOS).save(OUT / 'mancha.png')
