"""Texturas de La Tumba del Faraón, con numpy y Pillow (sin ficheros de fuera). A todo color: el color de vértice es un tinte.

    python texturas.py carpeta     -> sillar, losa, arena, cesped, friso (.png) y los relieves sillar_n, losa_n, friso_n

METROS: lado en metros de cada textura que se repite. 'friso' es un atlas (tiras de piezas.BANDAS): sus uv vienen hechas.
Las figuras de los frisos son dibujos propios y adornos sin significado: no hay texto ni nombres.
"""
import math
import sys
from pathlib import Path

import numpy as np

from piezas import METROS, N_PETALOS  # noqa: F401  (METROS se reexporta)

suave = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
rgb = lambda h: np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255
mezcla = lambda a, b, t: a * (1 - t[..., None]) + b * t[..., None]


def malla(N, M=None):
    Y, X = np.mgrid[0:N, 0:(M or N)] / N
    return X, Y


def ruido(N, beta, seed, sx=1.0, sy=1.0, M=None):
    M = M or N
    f = np.fft.fft2(np.random.default_rng(seed).normal(size=(N, M)))
    k = np.hypot(np.fft.fftfreq(N)[:, None] * N * sy, np.fft.fftfreq(M)[None] * M * sx * N / M); k[0, 0] = 1
    a = k ** -beta; a[0, 0] = 0
    v = np.real(np.fft.ifft2(f * a))
    return np.clip(.5 + v / v.std() * .2, 0, 1)


def hiladas(N, filas, rnd, lo, hi, irregular, fija=None):
    """Hiladas de piedra: distancia a la junta por lado (izq, der, abajo, arriba) e índice de cada piedra."""
    X, Y = malla(N)
    X = X + (ruido(N, 1.6, 71) - .5) * irregular; Y = Y + (ruido(N, 1.6, 72) - .5) * irregular
    ys = np.r_[0, np.cumsum(filas)]; D = np.zeros((4, N, N)); idx = np.zeros((N, N), int); k = 0; y = Y % 1
    for r in range(len(filas)):
        if fija is not None and r == 0:
            c = np.array(fija)
        else:
            w = []
            while sum(w) < 1 - lo * .6:
                w.append(rnd.uniform(lo, hi))
            c = np.sort((np.cumsum(w) / sum(w) + rnd.random()) % 1)
        m = (y >= ys[r]) & (y < ys[r + 1]); x = X[m] % 1; i = np.searchsorted(c, x) % len(c)
        D[0][m], D[1][m], D[2][m], D[3][m] = (x - c[i - 1]) % 1, (c[i] - x) % 1, y[m] - ys[r], ys[r + 1] - y[m]
        idx[m] = k + i; k += len(c)
    return D, idx, k


def normales(h, k):
    N = len(h)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * N / 2 * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 2 * k
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5


def piedra(N, D, i, n, rnd, base, frio, junta, seed, redondo, lisa=None):
    """Piedra pintada: tono por pieza, canto alto iluminado, canto bajo en sombra, grietas y junta oscura."""
    tono, matiz = rnd.random(n)[i], rnd.random(n)[i]
    d = np.minimum.reduce(D); gx, gy = np.minimum(D[0], D[1]), np.minimum(D[2], D[3])
    d = np.where((gx < redondo) & (gy < redondo), redondo - np.hypot(redondo - gx, redondo - gy), d)      # esquinas romas
    d = d + (ruido(N, 1.1, seed) - .5) * .007
    j = suave(.0015, .0055, d); g, f, m = ruido(N, 1.1, seed + 1), ruido(N, .5, seed + 2), ruido(N, 1.7, seed + 3)
    r = 1.0 if lisa is None else np.where(lisa, .35, 1.0)
    c = mezcla(base, frio, np.clip(matiz * .7 + (m - .5) * .9 * r, 0, 1)) * (.86 + .2 * tono + r * (.3 * (m - .5) + .2 * (g - .5) + .12 * (f - .5)))[..., None]
    canto = 1 - suave(.004, .013, d); luz = np.where((D[3] < D[2]) & (D[3] < gx * 1.2) | (D[0] < np.minimum(D[1], gy)), 1.17, .84)
    c = c * (1 + (luz - 1) * canto)[..., None]
    v = np.abs(ruido(N, 1.5, seed + 4) - .5); u = suave(.56, .68, ruido(N, 1.6, seed + 5)) * r * (1 - suave(.0, .0045, v)) * j
    c = c * (1 - .42 * u)[..., None]
    alto = .7 * suave(0, .014, d) + .2 * (m - .5) * r + .1 * (g - .5) * r - .2 * u + .08 * tono
    return mezcla(junta * (.9 + .3 * g[..., None]), c, j), alto


# ---------- dibujo de los frisos ----------
ARENA, LAPIS, TURQ, ROJO, ORO, TINTA, CREMA = '#d8ae72', '#2c55a4', '#2f9f94', '#b04a34', '#e2b03c', '#4a2c16', '#f0e2c4'
S = 2                                                            # se pinta al doble y se reduce


class Tira:
    """Lienzo de una tira del atlas: unidades = altos de tira, y hacia arriba, x se repite."""
    def __init__(self, W, H, fondo=ARENA):
        from PIL import Image, ImageDraw
        self.W, self.H = W * S, H * S; self.im = Image.new('RGB', (self.W, self.H), fondo); self.d = ImageDraw.Draw(self.im)
        self.mk = Image.new('L', self.im.size, 0); self.m = ImageDraw.Draw(self.mk); self.a = W / H
        self.t = (0, 0, 1, 1)

    def en(self, x, y=0, e=1, flip=False):
        self.t = (x, y, e, -1 if flip else 1); return self

    def _p(self, q):
        x, y, e, s = self.t
        return [((x + u * e * s) * self.H, self.H - (y + v * e) * self.H) for u, v in q]

    @staticmethod
    def curva(q, n=2, cerrada=True):
        q = np.asarray(q, float)
        for _ in range(n):
            a = q if cerrada else q[:-1]; b = np.roll(q, -1, 0) if cerrada else q[1:]
            r = np.stack([a * .75 + b * .25, a * .25 + b * .75], 1).reshape(-1, 2)
            q = r if cerrada else np.r_[q[:1], r, q[-1:]]
        return q

    def _rep(self, q):
        xs = [p[0] for p in q]
        for k in (-1, 0, 1):
            if max(xs) + k * self.W > -20 and min(xs) + k * self.W < self.W + 20:
                yield [(x + k * self.W, y) for x, y in q]

    def forma(self, q, col, n=2, borde=.014, tinta=TINTA):
        for p in self._rep(self._p(self.curva(q, n) if n else q)):
            w = max(1, round(borde * self.H * self.t[2] ** .5))
            self.d.polygon(p, fill=col); self.m.polygon(p, fill=255)
            if borde:
                self.d.line(p + p[:2], fill=tinta, width=w, joint='curve'); self.m.line(p + p[:2], fill=90, width=w, joint='curve')

    def trazo(self, q, g, col, n=2, borde=.012, tinta=TINTA):
        q = self.curva(q, n, False)
        for w, c, m in ((g + 2 * borde, tinta, 90), (g, col, 255)) if borde else ((g, col, 60),):
            for p in self._rep(self._p(q)):
                k = max(1, round(w * self.H * self.t[2])); self.d.line(p, fill=c, width=k, joint='curve'); self.m.line(p, fill=m, width=k, joint='curve')
                for x, y in (p[0], p[-1]):
                    self.d.ellipse((x - k / 2, y - k / 2, x + k / 2, y + k / 2), fill=c); self.m.ellipse((x - k / 2, y - k / 2, x + k / 2, y + k / 2), fill=m)

    def disco(self, x, y, r, col, ry=None, borde=.012):
        a = np.linspace(0, math.tau, 25)[:-1]; self.forma([(x + math.cos(b) * r, y + math.sin(b) * (ry or r)) for b in a], col, 1, borde)

    def ojo(self, x, y, r=.022):
        self.disco(x, y, r, ORO, r * .7, .008); self.disco(x, y, r * .4, '#1a1210', None, 0)

    def bloques(self, y, h, n, cols=(LAPIS, ROJO, TURQ, ORO)):
        """Cenefa de bloques de color entre dos hilos de oro."""
        w = self.a / n
        for i in range(n):
            self.en(0).forma([(i * w + w * .08, y), ((i + 1) * w - w * .08, y), ((i + 1) * w - w * .08, y + h), (i * w + w * .08, y + h)], cols[i % len(cols)], 0, .01)
        for v in (y - h * .28, y + h * 1.28):
            self.en(0).trazo([(-.1, v), (self.a + .1, v)], h * .14, ORO, 0, .006)

    def matriz(self, seed):
        """Relieve suave a la figura, desgaste de la pintura y grano de la piedra. Fila 0 abajo."""
        from PIL import Image, ImageFilter
        R = lambda im: np.asarray(im.resize((self.W // S, self.H // S), Image.LANCZOS), float)[::-1] / 255
        c = R(self.im); m = R(self.mk); h = R(self.mk.filter(ImageFilter.GaussianBlur(4 * S))); N, M = m.shape
        luz = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) - (np.roll(h, -1, 0) - np.roll(h, 1, 0)); hueco = np.clip(h - m, 0, 1)
        g, f = ruido(N, 1.1, seed, M=M), ruido(N, .4, seed + 1, M=M); gasta = suave(.7, .8, ruido(N, .9, seed + 2, M=M)) * m * .45
        c = mezcla(c, rgb(int(ARENA[1:], 16)) * .96, gasta)
        return c * ((1 + 1.6 * luz) * (1 - .32 * hueco) * (.9 + .24 * (g - .5) + .14 * (f - .5) + .08))[..., None], h


def loto(t, x, e, flip=False):
    """Mata de papiro de tallo largo con dos capullos."""
    t.en(x, .13, e, flip)
    t.trazo([(-.02, 0), (-.05, .2), (-.13, .38)], .018, TURQ); t.trazo([(.02, 0), (.05, .16), (.12, .28)], .018, TURQ)
    for u, v, c in ((-.14, .42, ROJO), (.13, .32, LAPIS)):
        t.forma([(u, v - .06), (u + .045, v), (u, v + .1), (u - .045, v)], c, 2)
    t.trazo([(0, 0), (0, .55)], .026, TURQ); flor(t, 0, .5, .3)


def flor(t, x, y, h, w=None):
    """Flor de loto en abanico (en las unidades en curso)."""
    w = w or h * .62
    t.forma([(x - .05 * h, y), (x + .05 * h, y), (x + w * .45, y + h * .5), (x + w, y + h * .95), (x + w * .5, y + h * 1.08), (x, y + h * 1.12), (x - w * .5, y + h * 1.08), (x - w, y + h * .95), (x - w * .45, y + h * .5)], ORO, 1)
    for k, c in ((-.72, LAPIS), (.72, LAPIS), (-.42, TURQ), (.42, TURQ), (0, LAPIS)):
        q = x + k * w; m = x + k * w * .55
        t.forma([(x + k * w * .06, y + h * .12), (m + w * .13, y + h * .6), (q, y + h * (1.0 - .1 * abs(k))), (m - w * .13, y + h * .6)], c, 1, .008)
    t.forma([(x - .07 * h, y - .02 * h), (x + .07 * h, y - .02 * h), (x + .17 * h, y + .26 * h), (x + .06 * h, y + .17 * h), (x, y + .32 * h), (x - .06 * h, y + .17 * h), (x - .17 * h, y + .26 * h)], ORO, 1, .009)


def chacal(t, x, e, f, col=LAPIS):
    t.en(x, .13, e, f)
    t.trazo([(-.3, .03), (-.42, .03), (-.5, .0)], .03, col)
    t.forma([(-.36, 0), (-.4, .12), (-.33, .28), (-.19, .4), (-.09, .54), (-.06, .66), (-.05, .78), (-.075, .98), (-.07, 1.0), (.0, .86), (.02, .84), (.045, .99), (.055, .99), (.08, .82), (.13, .76), (.27, .7), (.32, .68), (.31, .645), (.18, .62), (.1, .6), (.09, .5), (.13, .4), (.1, .26), (.1, .06), (.17, .035), (.17, 0), (.02, 0), (.02, .2), (-.04, .22), (-.04, .07), (.0, .03), (.0, 0)], col, 1)
    t.trazo([(-.3, .24), (-.18, .28), (-.09, .2), (-.06, .08)], .012, TINTA, 2, 0)
    t.forma([(-.075, .62), (.1, .56), (.115, .48), (.04, .44), (-.07, .5), (-.1, .54)], ORO, 1); t.forma([(.02, .46), (.1, .49), (.08, .3)], ORO, 0, .009)
    t.ojo(.1, .735); t.forma([(-.055, .82), (-.035, .84), (-.06, .95)], ORO, 0, 0)


def gato(t, x, e, f):
    t.en(x, .13, e, f)
    t.trazo([(-.24, .04), (-.32, .06), (-.3, .2), (-.36, .3)], .035, TURQ)
    t.forma([(-.24, 0), (-.27, .14), (-.2, .3), (-.08, .42), (-.05, .52), (-.06, .6), (-.05, .76), (.01, .69), (.07, .69), (.12, .76), (.13, .62), (.16, .56), (.11, .51), (.08, .47), (.11, .34), (.1, .05), (.16, .03), (.16, 0)], TURQ, 1)
    t.trazo([(-.19, .2), (-.09, .25), (-.01, .17), (-.02, .05)], .012, TINTA, 2, 0); t.trazo([(-.06, .46), (.02, .43), (.1, .45)], .035, ORO, 1, .008); t.ojo(.085, .605)


def sierpe(t, x, e, f):
    t.en(x, .13, e, f)
    t.trazo([(-.34, .36), (-.3, .2), (-.36, .1), (-.24, .04), (-.05, .05), (.02, .1), (-.1, .15), (-.18, .1), (-.05, .035), (.08, .06), (.1, .2), (.04, .35), (.03, .6), (.08, .7)], .07, TURQ, 3)
    t.forma([(.0, .28), (-.09, .45), (-.09, .6), (.0, .73), (.1, .73), (.14, .6), (.13, .45), (.08, .28)], TURQ, 2); t.forma([(.01, .36), (-.05, .5), (.02, .64), (.09, .6), (.09, .45)], LAPIS, 2)
    for i in range(5):
        t.trazo([(.03, .34 + .065 * i), (.115, .35 + .065 * i)], .02, ORO, 0, .005)
    t.forma([(-.01, .7), (.03, .8), (.13, .81), (.24, .75), (.23, .71), (.1, .69)], TURQ, 2); t.ojo(.13, .76, .018)


def halcon(t, x, e, f):
    t.en(x, .13, e, f)
    for u in (0, .1):
        t.trazo([(u, .16), (u, .02), (u + .08, .01)], .024, ORO, 0)
    t.forma([(-.36, .02), (-.24, .22), (-.12, .4), (-.04, .6), (.0, .72), (.08, .78), (.17, .74), (.2, .68), (.25, .63), (.19, .62), (.17, .55), (.19, .42), (.15, .26), (.08, .14), (-.04, .15), (-.12, .22), (-.22, .1)], CREMA, 1)
    t.forma([(-.36, .02), (-.24, .24), (-.12, .42), (-.03, .58), (.05, .54), (.07, .38), (-.02, .24), (-.14, .2), (-.27, .06)], TURQ, 1)
    for i in range(4):
        t.trazo([(.05 - .035 * i, .44 - .07 * i), (-.12 - .05 * i, .33 - .075 * i)], .012, LAPIS, 1, 0)
    t.forma([(-.02, .62), (.0, .72), (.08, .78), (.17, .74), (.15, .67), (.08, .67), (.05, .6)], LAPIS, 1); t.ojo(.13, .7, .02); t.forma([(.18, .7), (.25, .63), (.18, .63)], ORO, 0, .008)


def leon(t, x, e, f, col=ORO):
    t.en(x, .13, e, f)
    t.trazo([(-.46, .5), (-.58, .4), (-.56, .2), (-.64, .12)], .03, col); t.disco(-.65, .1, .04, ROJO, .05)
    for u, c in ((-.3, '#b98a2c'), (.17, '#b98a2c')):
        t.forma([(u - .06, .3), (u + .08, .3), (u + .07, .06), (u + .13, .03), (u + .13, 0), (u - .02, 0), (u - .02, .1)], c, 1)
    t.forma([(-.5, .42), (-.42, .54), (-.1, .53), (.2, .6), (.3, .42), (.24, .27), (.28, .06), (.35, .03), (.35, 0), (.18, 0), (.17, .08), (.12, .26), (-.12, .24), (-.28, .27), (-.38, .18), (-.38, .06), (-.31, .03), (-.31, 0), (-.47, 0), (-.47, .16), (-.51, .3)], col, 1)
    t.forma([(.08, .5), (.12, .7), (.22, .82), (.34, .8), (.42, .68), (.36, .5), (.3, .38), (.2, .34), (.1, .4)], ROJO, 1)
    t.forma([(.26, .66), (.28, .75), (.36, .76), (.46, .66), (.52, .62), (.5, .54), (.38, .52), (.29, .56)], col, 1); t.disco(.27, .74, .032, col); t.ojo(.4, .66, .02); t.forma([(.49, .63), (.53, .62), (.5, .59)], TINTA, 0, 0)


def ibis(t, x, e, f):
    t.en(x, .13, e, f)
    for u in (-.02, .06):
        t.trazo([(u, .24), (u + .02, .12), (u, .01), (u + .07, .01)], .018, ROJO, 0, .008)
    t.forma([(-.34, .16), (-.2, .36), (-.02, .46), (.08, .42), (.12, .32), (.04, .22), (-.12, .2)], CREMA, 1); t.forma([(-.38, .12), (-.2, .3), (-.06, .3), (-.14, .19)], LAPIS, 1)
    t.trazo([(.06, .36), (.13, .5), (.05, .62), (.1, .74)], .06, CREMA); t.trazo([(.13, .76), (.25, .72), (.31, .58)], .022, TINTA, 2, 0); t.disco(.11, .75, .045, CREMA); t.ojo(.12, .76, .014)


def tiras():
    """Las seis tiras del atlas, de abajo arriba: cintas, escamas, pétalos, alas, loto y animales."""
    W = 2048; R = []
    t = Tira(W, 64); t.bloques(.3, .4, 40); R.append(t.matriz(300))
    # escamas de piedra: 64 por ancho, 6 hileras
    N = 128; n = 64; f = 6; Y, X = np.mgrid[0:N, 0:W] + .5; X = X / W * n; Y = Y / N * f; ton = np.random.default_rng(3).random((f, n))
    k = np.floor(Y).astype(int); y = Y - k; x = lambda r: (X - .5 * (r % 2)) % 1 - .5
    q = np.hypot(x(k) / .5, 1 - y); ar = q < 1; r = np.where(ar, k, k - 1)          # cada escama cuelga y tapa a la de debajo
    tono = ton[r % f, np.floor(X - .5 * (r % 2)).astype(int) % n]
    luz = np.where(ar, 1.08 - .12 * y, .96 - .3 * (1 - suave(1, 1.3, q))) * (1 - .55 * np.exp(-((q - 1) / .07) ** 2)) * (1 + .14 * np.exp(-((q - .84) / .07) ** 2)) * (.86 + .22 * tono)
    luz = luz * (.93 + .3 * (ruido(N, 1.0, 310, M=W) - .5)); R.append((rgb(0xdfb475) * luz[..., None], np.where(ar, 1 - .4 * q, .3)))
    # pétalos para basas y capiteles
    t = Tira(W, 128); w = t.a / N_PETALOS
    for i in range(N_PETALOS):
        x = i * w; t.en(0).forma([(x - w * .3, 0), (x + w * .3, 0), (x + w * .26, .5), (x, .97), (x - w * .26, .5)], TURQ if i % 2 else ROJO, 1, .016, ORO)
    for i in range(N_PETALOS):
        x = (i + .5) * w; t.en(0).forma([(x - w * .47, -.1), (x + w * .47, -.1), (x + w * .45, .3), (x + w * .3, .58), (x, .9), (x - w * .3, .58), (x - w * .45, .3)], ORO, 1, .012)
        t.forma([(x - w * .35, -.1), (x + w * .35, -.1), (x + w * .32, .3), (x + w * .2, .54), (x, .76), (x - w * .2, .54), (x - w * .32, .3)], LAPIS, 1, .008); t.forma([(x - w * .16, -.1), (x + w * .16, -.1), (x + w * .13, .28), (x, .5), (x - w * .13, .28)], TURQ, 1, .014, ORO)
    R.append(t.matriz(320))
    # escarabajo alado y signos de adorno
    t = Tira(W, 240); a = t.a; t.bloques(.045, .035, 96); t.bloques(.92, .035, 96); c = a / 2; e = .78
    for s in (-1, 1):
        t.en(c, .5, e, s < 0)
        for col, n, r0, r1, a0, a1, g in ((LAPIS, 13, .3, 1.75, -.34, .1, .062), (TURQ, 11, .2, 1.18, -.36, .12, .052), (ORO, 7, .15, .68, -.34, .16, .055)):
            for i in range(n):
                u = i / (n - 1); b = a0 + (a1 - a0) * u; r = r1 * (.62 + .38 * u); d = np.array([math.cos(b), math.sin(b)]); k = np.array([-d[1], d[0]])
                P = lambda r, v: tuple(d * r + k * v + np.array([0, .13]))
                t.forma([P(r0, -g * .5), P(r - g, -g * .7), P(r, 0), P(r - g, g * .7), P(r0, g * .5)], col, 1, .009)
                if col != ORO: t.forma([P(r - g * 1.9, -g * .5), P(r - g, -g * .55), P(r, 0), P(r - g, g * .55), P(r - g * 1.9, g * .5)], ORO, 1, 0)
        t.trazo([(.15, .19), (.7, .3), (1.2, .35), (1.72, .31)], .05, ORO, 2, .009)
        for q in ([(.1, .15), (.24, .28), (.12, .42)], [(.16, -.05), (.3, -.12), (.26, -.28)], [(.14, -.25), (.26, -.36), (.2, -.5)]):
            t.trazo(q, .032, ORO, 1, .009)
    t.en(c, .5, e); t.disco(0, .42, .12, ROJO); t.disco(0, .2, .1, LAPIS); t.disco(0, -.13, .21, ORO, .31); t.disco(0, .1, .185, ORO, .12); t.trazo([(-.19, .03), (0, .0), (.19, .03)], .02, LAPIS, 1, .006); t.trazo([(0, .0), (0, -.43)], .02, LAPIS, 0, .006)
    for s in (-1, 1):                                          # a los lados: óvalos con loto, ojos, plumas y ondas
        t.en(0)
        for k, x in enumerate((1.68, 2.02, 2.62, 2.96, 3.56, 3.92)):
            X = c + s * x
            if k % 2 == 0:
                t.en(X, .5, 1)
                t.forma([(-.14, -.26), (.14, -.26), (.17, -.1), (.17, .2), (.1, .32), (-.1, .32), (-.17, .2), (-.17, -.1)], LAPIS, 2); t.forma([(-.1, -.21), (.1, -.21), (.125, -.08), (.125, .18), (.07, .275), (-.07, .275), (-.125, .18), (-.125, -.08)], ORO, 2, .008)
                flor(t, 0, -.16, .24); t.disco(0, .19, .045, ROJO, None, .008); t.trazo([(-.17, -.32), (.17, -.32)], .04, LAPIS, 0)
            else:
                t.en(X, .5, 1); t.disco(0, .26, .09, CREMA, .045); t.disco(0, .26, .035, LAPIS, None, 0); t.trazo([(-.12, .33), (0, .36), (.12, .33)], .016, TINTA, 1, 0)
                for v in (.1, .03): t.trazo([(-.13 + .043 * i, v + (.035 if i % 2 else 0)) for i in range(7)], .014, TURQ, 0, .005)
                for u in (-.07, .07): t.forma([(u - .035, -.34), (u + .015, -.34), (u + .045, -.14), (u + .01, -.04), (u - .04, -.1)], TURQ if u < 0 else ROJO, 1); t.trazo([(u - .01, -.33), (u, -.08)], .008, TINTA, 0, 0)
        for x in (1.85, 2.29, 2.79, 3.23, 3.74):
            t.en(c + s * x, .5, 1).trazo([(0, -.36), (0, .36)], .012, '#a87b45', 0, 0)
    R.append(t.matriz(330))
    # cenefa de lotos
    t = Tira(W, 224); n = 20; w = t.a / n; t.bloques(.05, .045, 80); t.bloques(.905, .045, 80)
    for i in range(n):
        x = (i + .5) * w; t.en(0).trazo([(x - w * .5, .32), (x - w * .3, .2), (x, .17), (x + w * .3, .2), (x + w * .5, .32)], .035, LAPIS if i % 2 else TURQ, 2)
    for i in range(n):
        x = i * w; t.en(0)
        if i % 2 == 0:
            flor(t, x, .33, .47, .26)
        else:
            t.trazo([(x, .3), (x, .52)], .024, TURQ); t.forma([(x, .5), (x + .075, .6), (x, .8), (x - .075, .6)], ROJO, 2); t.forma([(x, .47), (x + .08, .6), (x + .02, .56), (x, .63), (x - .02, .56), (x - .08, .6)], ORO, 1, .009)
            for s in (-1, 1): t.trazo([(x, .33), (x + s * .08, .42), (x + s * .13, .34)], .022, ORO, 2)
    R.append(t.matriz(340))
    # animales: cada cuarto de tira es una escena entera
    t = Tira(W, 240); a = t.a; t.bloques(.045, .035, 96); t.bloques(.92, .035, 96); t.en(0).trazo([(-.1, .115), (a + .1, .115)], .012, TINTA, 0, 0)
    for k in range(4):
        x0 = a / 4 * k; q = a / 4; f = k % 2 == 1; X = lambda u: x0 + (q - u if f else u); esc = .74
        loto(t, X(.0) if not f else X(q), .8) if k % 2 == 0 else loto(t, X(0), .8)
        if k in (0, 3): chacal(t, X(.68), esc, f); sierpe(t, X(1.24), esc, f); halcon(t, X(1.8), esc, f)
        else: gato(t, X(.5), esc, f); leon(t, X(1.12), esc, f); ibis(t, X(1.78), esc, f)
    R.append(t.matriz(350))
    return np.concatenate([r[0] for r in R]), np.concatenate([r[1] for r in R])


def genera(out):
    from PIL import Image
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    def guarda(nombre, v, mitad=False):
        im = Image.fromarray((np.clip(v, 0, 1)[::-1] * 255 + .5).astype(np.uint8))
        (im.resize((im.width // 2, im.height // 2), Image.LANCZOS) if mitad else im).save(out / f'{nombre}.png')
    rnd = np.random.default_rng(4); N = 1024
    # sillar de arenisca: la hilada de abajo son cuatro piedras lisas para molduras (piezas.PARCHES)
    filas = np.array([.125, .125, .11, .135, .12, .13, .115, .14]); filas[1:] *= .875 / filas[1:].sum()
    D, i, n = hiladas(N, filas, rnd, .17, .3, .009, fija=[.25, .5, .75, 1.0]); Y = malla(N)[1]
    c, h = piedra(N, D, i, n, rnd, rgb(0xe0b170), rgb(0xcf9852), rgb(0x7d5230), 10, .016, Y < .125)
    guarda('sillar', c); guarda('sillar_n', normales(h, .012), True)
    # losa: más grande, gastada y parda
    filas = np.array([.19, .15, .17, .2, .14, .15])
    D, i, n = hiladas(N, filas, rnd, .14, .32, .02)
    c, h = piedra(N, D, i, n, rnd, rgb(0xb08a5e), rgb(0x8d7459), rgb(0x4c3624), 30, .02)
    guarda('losa', c); guarda('losa_n', normales(h, .009), True)
    # arena con ondas
    N = 512; X, Y = malla(N); w1, w2 = ruido(N, 2.0, 51) - .5, ruido(N, 1.5, 52) - .5
    f = (Y * 6 + X * 2 + w1 * 1.5 + w2 * .35 + .09 * np.sin(math.tau * (X * 3 - Y))) % 1
    o = np.where(f < .7, suave(0, .7, f), 1 - suave(.7, 1, f)); g = ruido(N, .3, 53)
    guarda('arena', mezcla(rgb(0xcb9a5c), rgb(0xeac88f), np.clip(.15 + .75 * np.where(f < .7, o, o * .55) + .5 * w2, 0, 1)) * (.95 + .2 * (g - .5) + .05)[..., None])
    # césped corto
    a, b, m = ruido(N, .25, 61, 1, .6), ruido(N, .6, 62, .6, 1), ruido(N, 1.6, 63)
    guarda('cesped', mezcla(rgb(0x2b7a35), rgb(0x57b04f), np.clip(.5 + .9 * (a - .5) + .5 * (b - .5) + .35 * (m - .5), 0, 1)))
    c, h = tiras(); guarda('friso', c)
    guarda('friso_n', np.clip(normales(np.pad(h, ((0, 1024), (0, 0)), mode='edge'), .004)[:1024], 0, 1), True)


if __name__ == '__main__':
    genera(sys.argv[1])
