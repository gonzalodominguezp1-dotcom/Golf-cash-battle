"""Texturas del Salón Arcade: un atlas para toda la ciudad, y aparte lo que se repite (río, cascada, rejilla, césped).

    python texturas.py carpeta      (lo llama build_arcade.py; numpy, scipy y Pillow)

En el atlas, el alfa dice cuánto brilla cada texel: 0 = pared (la ilumina el mapa de luz), 1 = pantalla o neón.
Todos los dibujos son abstractos, a base de píxeles: ni texto, ni letras, ni logos, ni personajes.
"""
import json
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

from tono import a_srgb, des_aces, hexa, luz

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
R = np.random.default_rng(1984)
rnd = random.Random(1984)
LADO, MARGEN = 2048, 8
CELDAS = []


def h(c):
    return tuple(int(v) for v in ((c >> 16) & 255, (c >> 8) & 255, c & 255))


class Lienzo:
    """Dibujo con dos capas: pintura (la ilumina el mapa de luz) y luz (brilla sola). S: sobremuestreo."""

    def __init__(self, w, hh, fondo=0x2A2740, S=3):
        self.w, self.h, self.S = w, hh, S
        self.a = Image.new('RGB', (w * S, hh * S), h(fondo))
        self.e = Image.new('RGBA', (w * S, hh * S), (0, 0, 0, 0))
        self.da, self.de = ImageDraw.Draw(self.a), ImageDraw.Draw(self.e)

    def _p(self, pts):
        return [(x * self.S, y * self.S) for x, y in pts]

    def poli(self, pts, c, luz_=False):
        (self.de if luz_ else self.da).polygon(self._p(pts), fill=h(c) + ((255,) if luz_ else ()))

    def rect(self, x0, y0, x1, y1, c, luz_=False, r=0, alfa=255):
        d = self.de if luz_ else self.da
        q = [x0 * self.S, y0 * self.S, x1 * self.S - 1, y1 * self.S - 1]
        if q[2] < q[0] or q[3] < q[1]:
            return
        f = h(c) + ((alfa,) if luz_ else ())
        d.rounded_rectangle(q, r * self.S, fill=f) if r else d.rectangle(q, fill=f)

    def linea(self, pts, c, g, luz_=False, alfa=255):
        d = self.de if luz_ else self.da
        f = h(c) + ((alfa,) if luz_ else ())
        d.line(self._p(pts), fill=f, width=max(1, round(g * self.S)), joint='curve')
        for x, y in (pts[0], pts[-1]):
            d.ellipse([(x - g / 2) * self.S, (y - g / 2) * self.S, (x + g / 2) * self.S, (y + g / 2) * self.S], fill=f)

    def disco(self, x, y, r, c, luz_=False, alfa=255):
        d = self.de if luz_ else self.da
        d.ellipse([(x - r) * self.S, (y - r) * self.S, (x + r) * self.S, (y + r) * self.S], fill=h(c) + ((alfa,) if luz_ else ()))

    def aro(self, x, y, r, g, c, luz_=False):
        d = self.de if luz_ else self.da
        d.ellipse([(x - r) * self.S, (y - r) * self.S, (x + r) * self.S, (y + r) * self.S], outline=h(c) + ((255,) if luz_ else ()), width=round(g * self.S))

    def imagen(self, resplandor=0.0):
        a = np.asarray(self.a.resize((self.w, self.h), Image.LANCZOS), float) / 255
        e = np.asarray(self.e, float) / 255
        # premultiplicado al reducir: el borde del neón no se ensucia de negro
        pm = np.concatenate([e[..., :3] * e[..., 3:], e[..., 3:]], -1)
        S = self.S
        pm = pm.reshape(self.h, S, self.w, S, 4).mean((1, 3))
        al = pm[..., 3:]
        col = pm[..., :3] / np.maximum(al, 1e-4)
        if resplandor:                                                # halo pintado alrededor del neón
            g = ndimage.gaussian_filter(pm, (resplandor, resplandor, 0))
            k = np.clip(g[..., 3:] * 1.3, 0, 0.55) * (1 - al)
            a = a * (1 - k) + (g[..., :3] / np.maximum(g[..., 3:], 1e-4)) * k
        return np.concatenate([a * (1 - al) + luz(col) * al, al], -1)


def celda(nombre, im):
    CELDAS.append((nombre, im.imagen() if isinstance(im, Lienzo) else im))


# ---------- muestras lisas ----------
PINTURA = {
    'noche': 0x343855, 'noche_osc': 0x262941, 'purpura': 0x4A3452, 'verde': 0x2C8A5B, 'metal_osc': 0x35323F, 'metal': 0x5A5766, 'acero': 0x9A98A8,
    'canto': 0x8B87A6, 'canto_osc': 0x625E78, 'tejado': 0x3A3A48, 'tejado2': 0x444452, 'hormigon': 0x58525F, 'acera': 0x534F5C, 'negro': 0x14121C, 'carbon': 0x201E2A,
    'mueble': 0x2E2D3C, 'mueble2': 0x3A384A, 'rojo': 0xE0252B, 'azul': 0x3E9BE8, 'magenta': 0xC552D8, 'turquesa': 0x3FC9C4, 'coral': 0xF0705C, 'blanco': 0xE8E6F0, 'marfil': 0xD9CFC8,
    'pel_rosa': 0xF08BB4, 'pel_azul': 0x6FB6F0, 'pel_verde': 0x74D8A8, 'pel_lila': 0xB08AE8, 'pel_crema': 0xF2DFA0, 'pel_cian': 0x7FE0E4, 'oro': 0xF0B33A, 'bronce': 0x7A5C4A,
}
NEON = {'oro': 0xC87A1C, 'cian': 0x74E4FF, 'rosa': 0xFF6CE0, 'violeta': 0xB678FF, 'verde_luz': 0x7CFFC0, 'coral_luz': 0xFF7A66, 'blanco_luz': 0xDDF4FF, 'rojo_luz': 0xFF4048, 'calido': 0xFFD9A0, 'ambar': 0xFFD07A, 'cian_osc': 0x2A8FB8, 'pantalla': 0xBFEAF8, 'azul_luz': 0x5C8CFF}
for k, v in PINTURA.items():
    celda(k, np.broadcast_to(np.r_[hexa(v), 0.0], (16, 16, 4)))
for k, v in NEON.items():
    celda('n_' + k, np.broadcast_to(np.r_[luz(hexa(v)), 1.0], (16, 16, 4)))


# ---------- fachadas: 4 x 4 m ----------
def fachada(cols, filas, tono, colores, p, forma=(0.62, 0.56), muro=0x4A4560, junta=True, tiras=False, brillo=(0.45, 1)):
    L = Lienzo(256, 256, muro, 2)
    cw, ch = 256 / cols, 256 / filas
    for j in range(filas):
        if junta:
            L.rect(0, j * ch, 256, j * ch + 2.2, 0x38344A)
            L.rect(0, j * ch + 2.2, 256, j * ch + 3.6, 0x5C5674)
        i = 0
        while i < cols:
            n = 1
            if tiras:
                n = min(cols - i, rnd.randint(1, 4))
            x0, y0 = i * cw + cw * (1 - forma[0]) / 2, j * ch + ch * (1 - forma[1]) / 2 + 1.5
            x1, y1 = (i + n) * cw - cw * (1 - forma[0]) / 2, y0 + ch * forma[1]
            L.rect(x0 - 2, y0 - 2, x1 + 2, y1 + 2, 0x2A2638)
            L.rect(x0, y0, x1, y1, tono)
            L.poli([(x0, y0), (x0 + (x1 - x0) * 0.55, y0), (x0, y0 + (y1 - y0) * 0.6)], 0x45425E)
            if rnd.random() < p:
                c = np.array(h(rnd.choice(colores))) * rnd.uniform(*brillo)
                L.rect(x0, y0, x1, y1, int(c[0]) << 16 | int(c[1]) << 8 | int(c[2]), True)
            i += n
    return L


MIX = [0x7FE8FF, 0x4FC3E8, 0x9BF0D0, 0xFFE0A8, 0xE27BFF, 0x5FA8FF]
CALIDO = [0xFFD79A, 0xFFC98A, 0xFFE7C0, 0xFF9E7A]
celda('fach_torre', fachada(12, 12, 0x232842, [0x7FE8FF, 0x58C8F0, 0x9BF0D0, 0x4A90D8, 0xCFF6FF], 0.30, (0.74, 0.60), junta=False, brillo=(0.2, 0.85)))
celda('fach_torre2', fachada(12, 14, 0x252440, [0x5FE0F0, 0x3FA8D8, 0x7FF0D0, 0xFFE0A8], 0.19, (0.76, 0.52), junta=False, brillo=(0.2, 0.85)))
celda('fach_calida', fachada(6, 4, 0x26233A, CALIDO, 0.34, (0.58, 0.58)))
celda('fach_mix', fachada(6, 5, 0x26233A, MIX, 0.40, (0.62, 0.56)))
celda('fach_rosa', fachada(10, 14, 0x282238, [0xFF5FC8, 0xE858B8, 0xB850E0], 0.22, (0.9, 0.40), junta=False, tiras=True, brillo=(0.25, 0.8)))
celda('fach_poca', fachada(5, 4, 0x26233A, CALIDO + MIX, 0.14, (0.55, 0.6)))
celda('fach_grande', fachada(4, 3, 0x26233A, CALIDO + [0x9BE8E0], 0.36, (0.7, 0.62)))
celda('fach_lejos', fachada(16, 16, 0x453E5C, [0xFFB8D8, 0xFFD0B0, 0x9FD8F0], 0.13, (0.6, 0.6), junta=False, muro=0x4A4460))


# ---------- pantallas (sin texto) ----------
def pixeles(w, hh, px):
    """Pantalla de tubo de w x hh píxeles gordos: px es una matriz hh x w de colores (float RGB)."""
    k = 256 // w
    a = np.kron(px, np.ones((k, k, 1)))
    H_, W_ = a.shape[:2]
    y, x = np.mgrid[0:H_, 0:W_]
    a = a * (0.90 + 0.10 * ((y % k) < k - 1))[..., None]
    u, v = x / W_ * 2 - 1, y / H_ * 2 - 1
    vi = np.clip(1.08 - 0.22 * (u ** 4 + v ** 4), 0, 1)
    a = a * vi[..., None] + 0.05 * np.clip(1 - np.hypot(u + 0.5, v + 0.55), 0, 1)[..., None]
    return np.concatenate([luz(np.clip(a, 0, 1)), np.ones((H_, W_, 1))], -1)


def pan(c, w=32, hh=24):
    return np.broadcast_to(hexa(c), (hh, w, 3)).copy()


def simetrica(n, m, p):
    q = R.random((m, n // 2)) < p
    return np.concatenate([q, q[:, ::-1]], 1)


def pantallas():
    out = []
    # 0 bloques pálidos
    a = pan(0x9CD8EE)
    for _ in range(95):
        x, y, w = R.integers(0, 30), R.integers(0, 23), R.integers(1, 4)
        a[y:y + rnd.choice([1, 1, 2]), x:x + w] = hexa(rnd.choice([0xE8FBFF, 0x6CB8DC, 0x4C94C4, 0xC8F0FA]))
    out.append(a)
    # 1 bloques que caen
    a = pan(0x18204A)
    alt = np.clip(6 + np.cumsum(R.integers(-2, 3, 32)), 2, 11)
    for x in range(0, 32, 2):
        for y in range(alt[x]):
            a[23 - y, x:x + 2] = hexa(rnd.choice([0xE86AD0, 0x58C8F0, 0xF08060, 0x7A6CF0]))
    for x, y, c in ((8, 4, 0x58E0F0), (18, 8, 0xE86AD0), (24, 3, 0xF08060)):
        a[y:y + 2, x:x + 4] = hexa(c)
        a[y + 2:y + 4, x + 2:x + 4] = hexa(c)
    out.append(a)
    # 2 barras de ecualizador
    a = pan(0x1E1A48)
    for i in range(10):
        n = int(6 + 14 * abs(math.sin(i * 0.9)) * rnd.uniform(0.6, 1))
        for y in range(n):
            t = y / 20
            a[22 - y, 1 + i * 3:3 + i * 3] = hexa(0x48E0F0) * (1 - t) + hexa(0xFF5AC0) * t
    out.append(a)
    # 3 laberinto
    a = pan(0x141C40)
    m = np.zeros((24, 32), bool)
    for y in range(1, 24, 3):
        m[y] = R.random(32) < 0.8
    for x in range(1, 32, 4):
        m[:, x] |= np.repeat(R.random(8) < 0.55, 3)
    a[m] = hexa(0x4C8CF0)
    for _ in range(9):
        y, x = R.integers(0, 23), R.integers(0, 31)
        a[y:y + 2, x:x + 2] = hexa(rnd.choice([0xFF7AD0, 0xFFE6B0, 0x7CFFC0]))
    out.append(a)
    # 4 anillos
    y, x = np.mgrid[0:24, 0:32]
    d = np.hypot(x - 15.5, (y - 11.5) * 1.1)
    t = (np.sin(d * 1.1) * 0.5 + 0.5)[..., None]
    out.append(hexa(0x20134C) * (1 - t) + (hexa(0x50D8F0) * (1 - d / 22)[..., None] + hexa(0xFF60C8) * (d / 22)[..., None]) * t)
    # 5 horizonte de rejilla
    a = pan(0x1A1242)
    for y in range(12):
        a[y] = hexa(0x1A1242) * (1 - y / 12) + hexa(0xC04098) * y / 12
    a[13:] = hexa(0x120C38)
    for y in (13, 14, 16, 19, 23):
        a[y] = hexa(0x48D0F0)
    for k in range(-7, 8):
        for y in range(13, 24):
            xx = int(round(15.5 + k * (0.9 + (y - 12) * 0.42)))
            if 0 <= xx < 32:
                a[y, xx] = hexa(0x48D0F0)
    a[3:9, 12:20] = hexa(0xFF9068)
    a[[5, 7], 12:20] = hexa(0x8A2F80)
    out.append(a)
    # 6 plasma
    y, x = np.mgrid[0:24, 0:32]
    t = np.round((np.sin(x * 0.45) + np.sin(y * 0.6 + 1) + np.sin((x + y) * 0.3)) / 6 * 5 + 2.5) / 5
    out.append(np.clip(hexa(0x2A1C70) * (1 - t)[..., None] + hexa(0xFF70B8) * t[..., None] + hexa(0x208898) * np.sin(t * 6)[..., None] ** 2 * 0.6, 0, 1))
    # 7 rombos
    a = pan(0x101A3C)
    for cx, cy, r, c in ((8, 7, 5, 0x58E0F0), (22, 9, 6, 0xB070FF), (14, 17, 5, 0xFF6CB8), (27, 19, 3, 0x7CFFC0)):
        q = np.abs(x - cx) + np.abs(y - cy)
        a[q == r] = hexa(c)
        a[q == r - 2] = hexa(c) * 0.55
        a[q <= 1] = hexa(0xF0FAFF)
    out.append(a)
    return out


for i, a in enumerate(pantallas()):
    celda(f'pan_{i}', pixeles(32, 24, a))

# marquesinas: brochazos de píxeles de colores
for i, (f, cs) in enumerate(((0x7A2A6A, [0xFF7AC8, 0xFFB08A, 0xE050C0, 0xFFE0D0]), (0x3A2A80, [0x8A70FF, 0xFF7AD8, 0x70D8FF, 0xC8B0FF]), (0x1C5A78, [0x60F0F0, 0x9CFFD8, 0xFF90C8, 0x50A8F0]),
                             (0x5A2070, [0xFF60B0, 0x70E0FF, 0xE8D0FF, 0x9048E0]), (0x1C4A60, [0x7CFFC0, 0x50C8E8, 0xD8FFF0, 0x4070D0]))):
    a = pan(f, 64, 16)
    v = ndimage.gaussian_filter(R.random((16, 64)), (1.2, 2.6))
    v = (v - v.min()) / np.ptp(v)
    q = np.abs(np.mgrid[0:16, 0:64][1] - 31.5) / 32 + np.abs(np.mgrid[0:16, 0:64][0] - 7.5) / 9
    for t, c in zip((0.5, 0.6, 0.7, 0.8), cs):
        a[v - q * 0.25 + 0.12 > t] = hexa(c)
    a[(q < 0.35) & (R.random((16, 64)) < 0.7)] = hexa(cs[3])
    celda(f'marq_{i}', pixeles(64, 16, a))

# costados de los muebles: nubes de píxeles y rayas
for i, (cs, b) in enumerate((([0xE050C8, 0xFF8A70, 0x9048D8], 0), ([0x28A0A8, 0xC83CA0, 0x6A40D0, 0xE07060], 1), ([0x4A7CE8, 0xB060F0, 0x50D8E0], 2), ([0x40B890, 0x4080D8, 0xC858C0], 3))):
    L = Lienzo(192, 384, 0x2E2844, 1)
    a = np.asarray(L.a, float) / 255
    a = np.concatenate([a, np.zeros((384, 192, 1))], -1)
    n = 24
    v = ndimage.gaussian_filter(R.random((n * 2, n)), 2.0)
    v = (v - v.min()) / np.ptp(v)
    yy, xx = np.mgrid[0:n * 2, 0:n]
    dens = (0.55 * v + 0.65 * np.exp(-((yy - 34) / 15.0) ** 2) * np.clip(1.15 - xx / n * 0.9, 0, 1))
    for y in range(n * 2):
        for xq in range(n):
            if R.random() < (dens[y, xq] - 0.42) * 2.2:
                c = hexa(cs[int(np.clip(v[y, xq] * len(cs) + R.normal(0, 0.5), 0, len(cs) - 1))]) * R.uniform(0.6, 1)
                e = R.random() < 0.45
                a[y * 8:y * 8 + 7, xq * 8:xq * 8 + 7] = np.r_[luz(c), 1] if e else np.r_[c, 0]
    if i >= 2:
        L = Lienzo(192, 384, 0x2E2844, 3)
        for k, c in enumerate((0x74E4FF, 0xFF6CE0, 0xFF7A66, 0xB678FF) if i == 2 else (0x7CFFC0, 0x74E4FF, 0xB678FF)):
            x0 = 40 + k * 32
            L.linea([(x0, 60 + k * 34), (x0, 372)] if i == 2 else [(x0, 40), (x0, 170 + k * 26), (x0 + 50, 220 + k * 26), (x0 + 50, 372)], c, 5, True)
        a = L.imagen(7)
    celda(f'lado_{i}', a)

# ---------- pinball ----------
L = Lienzo(640, 416, 0x150C3A, 2)
for y in range(230):
    t = y / 230
    c = hexa(0x140A3C) * (1 - t) + hexa(0xA02C98) * t
    L.rect(0, y, 640, y + 1, int(c[0] * 255) << 16 | int(c[1] * 255) << 8 | int(c[2] * 255), True)
for k in range(16):
    g = math.radians(rnd.uniform(195, 345))
    r0, r1 = rnd.uniform(170, 230), rnd.uniform(260, 420)
    L.linea([(320 + math.cos(g) * r0, 210 + math.sin(g) * r0), (320 + math.cos(g) * r1, 210 + math.sin(g) * r1)], rnd.choice([0x74E4FF, 0xFF6CE0, 0xB678FF]), 3, True)
for y in range(-105, 105):
    w = math.sqrt(max(0, 105 ** 2 - y * y))
    if y > -8 and ((y + 8) % 17) < 5:
        continue
    t = (y + 105) / 210
    c = hexa(0xFFC060) * (1 - t) + hexa(0xFF4C88) * t
    L.rect(320 - w, 135 + y, 320 + w, 136 + y, int(c[0] * 255) << 16 | int(c[1] * 255) << 8 | int(c[2] * 255), True)
for lado in (-1, 1):
    p = [(320 + lado * 105, 232)]
    for k in range(7):
        p += [(320 + lado * (125 + k * 32), 232 - rnd.uniform(28, 88) * min(1, 0.45 + k * 0.12)), (320 + lado * (142 + k * 32), 232 - rnd.uniform(10, 34))]
    p += [(320 + lado * 340, 232)]
    L.poli(p, 0x24205C, True)
    L.linea(p, 0x58B8F0, 2.2, True)
L.rect(0, 230, 640, 416, 0x130B40, True)
for k in range(9):
    y = 232 + 184 * (k / 8.5) ** 1.8
    L.linea([(0, y), (640, y)], 0x48D8F8, 2.4, True)
for k in range(-13, 14):
    L.linea([(320 + k * 24, 232), (320 + k * 92, 416)], 0xA45CF8, 2.2, True)
for lado in (-1, 1):
    L.linea([(320 + lado * 170, 330), (320 + lado * 80, 350)], 0xFF78E0, 24, True)
    L.linea([(320 + lado * 168, 331), (320 + lado * 84, 349)], 0x5A2A78, 13, True)
celda('cristal_pin', L)
a = pan(0x1C0A10, 64, 12)
for x in range(4, 60):
    if x % 9 < 7:
        n = int(3 + 7 * abs(math.sin(x * 0.5)) * R.random())
        a[11 - n:11, x] = hexa(0xFF8A48)
    if R.random() < 0.5:
        a[R.integers(1, 5), x] = hexa(0xD05A30)
celda('puntos_pin', pixeles(64, 12, a))

L = Lienzo(448, 768, 0x2A2148, 2)                     # tablero del pinball
L.poli([(0, 768), (0, 560), (120, 768)], 0x3A2860)
L.poli([(448, 768), (448, 560), (330, 768)], 0x3A2860)
for k in range(24):
    x, y = rnd.uniform(20, 420), rnd.uniform(10, 740)
    L.linea([(x, y), (x + rnd.uniform(-70, 70), y + rnd.uniform(40, 110))], rnd.choice([0x3E2F68, 0x34285C, 0x4A3478]), rnd.uniform(3, 14))
for j, (n, y) in enumerate(((2, 418), (3, 452), (2, 486), (3, 520), (2, 556))):
    for i in range(n):
        x = 224 + (i - (n - 1) / 2) * 44
        c = [0xFF6CE0, 0xFFE6B0, 0x74E4FF][(i + j) % 3]
        L.disco(x, y, 14, 0x5A4A80)
        L.disco(x, y, 11, c, True)
for x, y, c, g in ((70, 330, 0xFF9A6A, 0.4), (110, 380, 0xFF9A6A, 0.4), (370, 300, 0xFF9A6A, -0.3), (330, 250, 0x74E4FF, 0), (90, 240, 0x74E4FF, 0)):
    q = [(x + math.cos(g + a_) * 20, y + math.sin(g + a_) * 20) for a_ in (-1.57, 0.52, 2.62)]
    L.poli(q, c, True)
for lado in (-1, 1):
    L.linea([(224 + lado * 190, 520), (224 + lado * 190, 640), (224 + lado * 110, 700)], 0xFF6CE0, 5, True)
    L.linea([(224 + lado * 214, 90), (224 + lado * 214, 480)], 0x74E4FF, 4, True)
    L.linea([(224 + lado * 60, 758), (224 + lado * 190, 726)], 0xB678FF, 4, True)
L.aro(224, 190, 92, 4, 0xB678FF, True)
celda('tablero_pin', L.imagen(8))

L = Lienzo(640, 256, 0x2C2442, 2)                      # costado del pinball: líneas de neón
L.aro(210, 104, 62, 6, 0xC668FF, True)
for k in range(4):
    L.linea([(300 + k * 14, 118 + k * 17), (410 + k * 10, 150 + k * 17), (628, 150 + k * 17)], 0x58C8FF if k % 2 == 0 else 0x5C7CF8, 5, True)
L.linea([(8, 40), (90, 40), (140, 150), (250, 214), (330, 214)], 0x58C8FF, 5, True)
L.linea([(8, 66), (74, 66), (124, 172), (230, 236)], 0xFF6CE0, 5, True)
L.linea([(420, 30), (520, 96), (632, 96)], 0xFF6CE0, 5, True)
L.linea([(470, 26), (540, 72), (632, 72)], 0xB678FF, 4, True)
celda('lado_pin', L.imagen(9))
L = Lienzo(384, 224, 0x33293F, 2)                      # frontal
for lado in (-1, 1):
    for k in range(3):
        x = 192 + lado * (158 - k * 17)
        L.poli([(x, 36 + k * 44), (x + lado * 13, 28 + k * 44), (x - lado * 12, 128 + k * 34), (x - lado * 20, 128 + k * 34)], [0xFF5CA8, 0xB868FF, 0xFF6CE0][k], True)
celda('frente_pin', L.imagen(8))
L = Lienzo(192, 128, 0x3A3646, 2)                      # puerta de las monedas
L.rect(4, 4, 188, 124, 0x625C72, r=14)
L.rect(9, 9, 183, 119, 0x2E2A38, r=11)
for x in (52, 124):
    L.rect(x - 14, 20, x + 14, 58, 0x14121C, r=4)
    L.rect(x - 7, 27, x + 7, 51, 0xFF7A48, True, r=2)
    L.rect(x - 1.5, 30, x + 1.5, 48, 0x30140C)
celda('puerta_pin', L)
L = Lienzo(96, 128, 0x232030, 2)                       # puerta pequeña de los muebles
L.rect(5, 5, 91, 123, 0x4A4560, r=8)
L.rect(9, 9, 87, 119, 0x2A2638, r=6)
for x in (32, 62):
    L.rect(x - 10, 24, x + 10, 58, 0x14121C, r=3)
    L.rect(x - 6, 30, x + 6, 52, 0xFF4A48, True, r=2)
L.rect(48, 78, 76, 106, 0x14121C, r=3)
L.disco(28, 84, 6, 0x8A86A0)
celda('puerta', L)
L = Lienzo(96, 32, 0x201D2B, 2)                        # escaparate de los zócalos
for i in range(5):
    L.rect(4 + i * 18, 5, 18 + i * 18, 27, [0x74E4FF, 0x58C0F0, 0xFFD9A0, 0x74E4FF, 0xFF7AC8][i], True, r=1)
celda('escaparate', L)


# ---------- suelo de la ciudad ----------
def trazas(L, n, cs, zona, largo=(40, 130), g=1.8, p=0.55):
    x0, y0, x1, y1 = zona
    for _ in range(n):
        x, y = rnd.uniform(x0, x1), rnd.uniform(y0, y1)
        d = rnd.randrange(8)
        q = [(x, y)]
        for _ in range(rnd.randint(2, 4)):                 # siempre a 45 grados: se para antes de salirse
            l = rnd.uniform(*largo)
            dx, dy = round(math.cos(d * math.pi / 4)), round(math.sin(d * math.pi / 4))
            while l > 8 and not (x0 <= x + l * dx <= x1 and y0 <= y + l * dy <= y1):
                l *= 0.7
            if l <= 8:
                d = (d + 3) % 8
                continue
            x, y = x + l * dx, y + l * dy
            q.append((x, y))
            d = (d + rnd.choice([-1, 1])) % 8
        if len(q) < 2:
            continue
        c = rnd.choice(cs)
        e = rnd.random() < p
        L.linea(q, c if e else 0x5E6A84, g, e, 130)
        for r in (q[0], q[-1]):
            L.disco(*r, g * 1.7, c if e else 0x5E6A84, e, 170)


TRAZA = [0x3FC8C0, 0x3F9CD8, 0x58D8A8, 0xC05AD0]
for i in range(3):                                     # calzada: la calle va a lo largo de Y
    L = Lienzo(256, 256, 0x3C384E, 2)
    L.rect(0, 0, 9, 256, 0x5A5470)
    L.rect(247, 0, 256, 256, 0x5A5470)
    trazas(L, 4, TRAZA, (22, 0, 100, 256), p=0.4)
    trazas(L, 4, TRAZA, (156, 0, 234, 256), p=0.4)
    for k in range(4):
        L.rect(125.5, 12 + k * 64, 130.5, 44 + k * 64, 0xA8A4BC)
    celda(f'calle_{i}', L.imagen(3))
L = Lienzo(256, 256, 0x3C384E, 2)                      # cruce con pasos de cebra
trazas(L, 7, TRAZA, (62, 62, 194, 194), p=0.5)
for k in range(9):
    q = 30 + k * 22.5
    for a0, a1 in ((16, 46), (210, 240)):
        L.rect(q, a0, q + 11, a1, 0x9C98B0)
        L.rect(a0, q, a1, q + 11, 0x9C98B0)
celda('cruce', L.imagen(3))
L = Lienzo(256, 256, 0x564F68, 2)                      # manzana: losas y pistas de circuito
for k in range(9):
    L.linea([(k * 32, 0), (k * 32, 256)], 0x474058, 1.2)
    L.linea([(0, k * 32), (256, k * 32)], 0x474058, 1.2)
trazas(L, 11, TRAZA, (8, 8, 248, 248), p=0.35)
celda('manzana', L.imagen(3))
L = Lienzo(256, 256, 0x3E3A50, 2)                      # azotea
for k in range(1, 5):
    L.linea([(k * 51.2, 0), (k * 51.2, 256)], 0x302D40, 1.8)
    L.linea([(0, k * 51.2), (256, k * 51.2)], 0x302D40, 1.8)
for _ in range(9):
    i, j = rnd.randrange(5), rnd.randrange(5)
    L.rect(i * 51.2 + 2, j * 51.2 + 2, i * 51.2 + 49, j * 51.2 + 49, rnd.choice([0x444058, 0x39354A, 0x413C54]))
celda('azotea', L)
L = Lienzo(256, 192, 0x4A4358, 2)                      # pared con tuberías y placas de circuito
for _ in range(16):
    x, y, w, q = rnd.uniform(4, 210), rnd.uniform(4, 150), rnd.uniform(20, 56), rnd.uniform(14, 44)
    L.rect(x, y, x + w, y + q, 0x2C283A, r=3)
    L.rect(x + 2, y + 2, x + w - 2, y + q - 2, rnd.choice([0x5C5470, 0x413B52, 0x353044]), r=2)
for _ in range(9):
    x = rnd.uniform(10, 240)
    y = rnd.uniform(10, 90)
    L.linea([(x, y), (x, y + 50), (x + rnd.choice([-24, 24]), y + 74), (x + rnd.choice([-24, 24]), y + 96)], 0x7A728E, 3)
for _ in range(7):
    x, y = rnd.uniform(10, 230), rnd.uniform(10, 170)
    L.rect(x, y, x + 13, y + 9, rnd.choice([0x74E4FF, 0xFF6CE0, 0xFF8A70, 0xB678FF]), True, r=1)
celda('circuito', L)
L = Lienzo(192, 64, 0x2A2638, 2)                       # rejilla de ventilación
for k in range(7):
    L.rect(8, 6 + k * 8, 184, 10 + k * 8, 0x5A5470)
celda('rejilla', L)


def ficha(d, claro):
    """Una ficha vista de frente, d px: canto, bisel y un rombo en relieve (sin cifras)."""
    s = 4
    y, x = np.mgrid[0:d * s, 0:d * s]
    u, v = (x + 0.5) / (d * s) * 2 - 1, (y + 0.5) / (d * s) * 2 - 1
    r = np.hypot(u, v)
    k = 0.60 + 0.24 * (-0.7 * u - 0.7 * v)
    aro_ = (r > 0.74) & (r < 0.97)
    k = np.where(aro_, k + 0.22, k)
    k = np.where((r > 0.68) & (r <= 0.74), k - 0.22, k)
    rombo = np.abs(u) * 1.15 + np.abs(v)
    k = np.where(rombo < 0.42, k + 0.16 - 0.10 * (u + v), k)
    k = np.where(np.abs(rombo - 0.44) < 0.05, k - 0.16, k)
    k = np.clip((k + claro) * 1.0, 0, 1)
    c = np.stack([np.interp(k, [0, 0.35, 0.65, 0.88, 1], q) for q in ([0.24, 0.66, 0.96, 1, 1], [0.10, 0.36, 0.70, 0.90, 0.99], [0.03, 0.08, 0.22, 0.52, 0.86])], -1)
    a = (r < 0.985).astype(float)[..., None]
    return np.concatenate([c, a], -1).reshape(d, s, d, s, 4).mean((1, 3))


q = ficha(96, 0.02)
celda('ficha', np.concatenate([luz(q[..., :3] * [0.97, 0.9, 0.78]), np.ones((96, 96, 1))], -1))
# bolas con su brillo: se proyectan desde arriba; el destello cae del lado de la luz (oeste-sur)
for k, c in (('rojo', 0xC61F28), ('rosa', 0xD04E8C), ('azul', 0x2F7FD0), ('verde', 0x2FA873), ('lila', 0x7747C4), ('crema', 0xD8A94A), ('cian', 0x33AEBE), ('coral', 0xD84634)):
    n = 72
    y, x = (np.mgrid[0:n, 0:n] + 0.5) / n * 2 - 1
    d = np.hypot(x + 0.40, y - 0.42)
    f = np.clip(1 - d / 0.34, 0, 1) ** 1.5 * 0.85
    s = np.clip(1 - np.hypot(x + 0.25, y - 0.25) / 1.3, 0, 1) * 0.22
    col = hexa(c) * (1 - s[..., None]) + s[..., None]
    celda('b_' + k, np.concatenate([col * (1 - f[..., None]) + f[..., None], np.zeros((n, n, 1))], -1))


# ---------- montaje del atlas ----------
# los dibujos de píxeles gordos caben a la mitad sin perder nada
CELDAS = [(n, im[::2, ::2] if n.startswith(('pan_', 'marq_', 'puntos')) else im) for n, im in CELDAS]


def monta():
    A = np.zeros((LADO, LADO, 4))
    A[..., :3] = hexa(0x2A2740)
    m, x, y, alto_ = {}, 0, 0, 0
    for n, im in sorted(CELDAS, key=lambda q: (-q[1].shape[0], q[0])):
        hh, w = im.shape[:2]
        W_, H_ = w + 2 * MARGEN, hh + 2 * MARGEN
        if x + W_ > LADO:
            x, y, alto_ = 0, y + alto_, 0
        if y + H_ > LADO:
            raise SystemExit(f'el atlas no da para {n}')
        A[y:y + H_, x:x + W_] = np.pad(im, ((MARGEN, MARGEN), (MARGEN, MARGEN), (0, 0)), 'edge')
        m[n] = [(x + MARGEN) / LADO, 1 - (y + MARGEN + hh) / LADO, (x + MARGEN + w) / LADO, 1 - (y + MARGEN) / LADO]     # u0, v0 (abajo), u1, v1
        x, alto_ = x + W_, max(alto_, H_)
    print(f'atlas: {len(m)} celdas, {100 * (y + alto_) / LADO:.0f} % de alto')
    return A, m


def guarda(n, a):
    Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255 + 0.5)).save(OUT / f'{n}.png')


A, MAPA = monta()
A[..., 3] = np.clip(A[..., 3], 0.02, 1)                # nunca alfa 0: WebP borraría el color
guarda('atlas', A)
(OUT / 'atlas.json').write_text(json.dumps(MAPA), encoding='utf8')


# ---------- montones de fichas que se repiten ----------
def monton(w, hh, n, d, fondo, sombra=0.62):
    """n fichas de unos d px, de abajo arriba; se repite por los cuatro lados."""
    im = np.broadcast_to(np.asarray(fondo, float), (hh, w, 3)).copy()
    base = [Image.fromarray(np.uint8(ficha(d, q) * 255)) for q in (-0.16, -0.05, 0.04, 0.15)]
    for i in range(n):
        t = i / n
        e = base[min(3, int(t * 2 + R.random() * 2))]
        f = e.resize((max(8, int(d * R.uniform(0.86, 1.05))), max(8, int(d * R.uniform(0.55, 1.05)))), Image.LANCZOS).rotate(R.uniform(-40, 40) + (90 if R.random() < 0.3 else 0), Image.BICUBIC, expand=True)
        q = np.asarray(f, float) / 255
        hh_, w_ = q.shape[:2]
        x, y = R.integers(0, w), R.integers(0, hh)
        ix, iy = (x + np.arange(w_)) % w, (y + np.arange(hh_)) % hh
        g = ndimage.gaussian_filter(np.pad(q[..., 3], 0), 2.5)
        z = np.ix_((iy + int(d * 0.07) + 1) % hh, (ix + 2) % w)
        im[z] *= (1 - sombra * g)[..., None]
        z = np.ix_(iy, ix)
        im[z] = im[z] * (1 - q[..., 3:]) + q[..., :3] * q[..., 3:] * (0.72 + 0.28 * t)
    return im


guarda('rio', luz(monton(768, 768, 620, 92, hexa(0x8A3C0C)) * [0.97, 0.88, 0.72]))
# cascada: hebras de luz con fichas; el alfa se deshace en los bordes
W_, H_ = 512, 1024
y, x = np.mgrid[0:H_, 0:W_]
s = ndimage.gaussian_filter(R.random((H_, W_)), (90, 3.0), mode='wrap')
s = (s - s.min()) / np.ptp(s)
c = np.stack([np.interp(s, [0, 0.5, 0.75, 1], q) for q in ([0.70, 0.95, 1, 1], [0.32, 0.62, 0.82, 0.97], [0.05, 0.14, 0.38, 0.80])], -1)
u = np.abs(x / W_ * 2 - 1)
al = np.clip((1.06 - u) * 3.2 + (s - 0.55) * 1.6, 0, 1) * (0.62 + 0.38 * s)
for i in range(105):
    d = int(R.uniform(64, 104))
    f = np.asarray(Image.fromarray(np.uint8(ficha(d, R.uniform(-0.05, 0.16)) * 255)).resize((d, max(10, int(d * R.uniform(0.35, 1)))), Image.LANCZOS).rotate(R.uniform(0, 180), Image.BICUBIC, expand=True), float) / 255
    hh_, w_ = f.shape[:2]
    x0, y0 = int(np.clip(R.normal(W_ / 2, W_ * 0.22), w_ / 2, W_ - w_ / 2) - w_ / 2), R.integers(0, H_)
    x0 = max(0, min(W_ - w_, x0))
    z = np.ix_((y0 + np.arange(hh_)) % H_, x0 + np.arange(w_))
    c[z] = c[z] * (1 - f[..., 3:]) + f[..., :3] * f[..., 3:]
    al[z] = np.maximum(al[z], f[..., 3])
guarda('cascada', np.concatenate([luz(c), al[..., None]], -1))

# rejilla del campo: 1,5 m por repetición, línea en el borde del azulejo
n = 512
y, x = np.mgrid[0:n, 0:n] / n
d = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)) * 1.5
v = ndimage.gaussian_filter(R.random((n, n)), 1.1, mode='wrap')
v = (v - v.mean()) / v.std()
w = ndimage.gaussian_filter(R.random((n, n)), 60, mode='wrap')
w = (w - w.mean()) / w.std()
base = hexa(0x2F3B48) * (1 + 0.022 * v + 0.03 * w)[..., None]
li = np.clip((0.016 - d) / 0.005, 0, 1)[..., None]
guarda('rejilla_campo', base * (1 - li) + hexa(0x6F8294) * li)
# césped: briznas cortas, 1 m por repetición
v = sum(ndimage.gaussian_filter(R.random((n, n)), q, mode='wrap') * k for q, k in (((2.2, 0.8), 1), ((0.8, 2.2), 1), ((5, 5), 2.2)))
v = (v - v.min()) / np.ptp(v)
guarda('cesped', hexa(0x2C8A3E) * (1 - v)[..., None] + hexa(0x5FC45A) * v[..., None])

# sol a franjas, con su resplandor
n = 768
y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
r = np.hypot(x, y) / 0.66
t = np.clip((y / 0.66 + 1) / 2, 0, 1)[..., None]
c = hexa(0xFF9C78) * np.clip(1 - t * 1.7, 0, 1) + hexa(0xFF7A6E) * np.clip(1 - np.abs(t - 0.5) * 2.0, 0, 1) + hexa(0xF2437E) * np.clip(t * 2 - 1, 0, 1) * 1.0
c = np.where(t < 0.5, hexa(0xFF9C78) * (1 - t * 2) + hexa(0xFF7F6C) * t * 2, hexa(0xFF7F6C) * (2 - t * 2) + hexa(0xF04A80) * (t * 2 - 1))
dentro = np.clip((1 - r) * 0.66 * n / 2 / 1.5, 0, 1)
k = (y / 0.66 + 0.48) / 0.155
fr = np.where(k > 0, np.clip((np.abs((k % 1) - 0.5) - (0.5 - np.interp(k, [0, 9], [0.09, 0.24]))) * 60, 0, 1), 0)
halo = np.clip(1 - (r - 1) / 0.5, 0, 1) ** 2.4 * 0.62
al = np.where(r < 1, np.maximum(dentro * (1 - fr * 0.86), 0), 0)
al = np.maximum(al, halo * (r >= 0.995))
col = np.where((r < 1)[..., None], c, hexa(0xE0407E))
guarda('sol', np.concatenate([luz(col), al[..., None]], -1))

# ---------- aire: colores de la bruma y del cielo (los mismos para el material de la ciudad) ----------
AIRE = {'bajo': 0x74506F, 'norte': 0x9A5488, 'sur': 0x5E4678, 'medio': 0x35244F, 'alto': 0x0D0E2A}
n, m = 512, 128
el = np.interp(np.linspace(0, 1, n), [0.002, 0.998], [-0.12, math.pi / 2])[:, None, None]
az = np.arange(m) / m * 2 * math.pi                    # 0 = sur
k = ((0.5 - 0.5 * np.cos(az)) ** 1.6)[None, :, None]
hor = hexa(AIRE['sur']) * (1 - k) + hexa(AIRE['norte']) * k
s = np.clip(np.sin(el), 0, 1)
t1, t2 = np.clip(s / 0.18, 0, 1), np.clip((s - 0.09) / 0.36, 0, 1)
t1, t2 = 1 - (1 - t1) ** 1.6, t2 * t2 * (3 - 2 * t2)
c = (hor * (1 - t1) + hexa(AIRE['medio']) * t1) * (1 - t2) + hexa(AIRE['alto']) * t2
c = a_srgb(np.clip(des_aces(c), 0, 1)) + R.uniform(-0.5, 0.5, (n, m, 1)) / 255
guarda('cielo', c[::-1])
(OUT / 'aire.json').write_text(json.dumps({q: [round(float(v), 5) for v in des_aces(hexa(w))] for q, w in AIRE.items()}), encoding='utf8')
print('texturas en', OUT)
