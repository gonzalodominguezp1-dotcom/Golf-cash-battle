"""Texturas del casino, generadas con numpy + Pillow (sin ficheros de entrada: se regeneran en cada pasada).

Todas son teselables (ruido en el dominio de Fourier, patrones periódicos). Cada función devuelve un array
(alto, ancho, 4) float32 en 0..1 sRGB con la fila 0 ARRIBA (como una imagen); build_casino.py lo voltea para Blender.
Los mapas de normales salen de la altura del mismo patrón (`normal_from_height`).
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT_SERIF = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
FONT_SANS = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def rgb(c):
    return np.array([((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255], np.float32)


def fnoise(n, beta=2.0, seed=0, stretch=None):
    """Ruido periódico 1/f^beta normalizado a 0..1. stretch=(sx, sy) alarga el grano (más grande = más alargado)."""
    rng = np.random.default_rng(seed)
    fx = np.fft.fftfreq(n)[:, None]
    fy = np.fft.fftfreq(n)[None, :]
    f = np.sqrt(fx ** 2 + fy ** 2)
    f[0, 0] = 1.0
    spec = (rng.normal(size=(n, n)) + 1j * rng.normal(size=(n, n))) / f ** beta
    if stretch:
        spec *= np.exp(-((fx * stretch[0]) ** 2 + (fy * stretch[1]) ** 2))
    spec[0, 0] = 0
    a = np.real(np.fft.ifft2(spec))
    return (a - a.min()) / (a.max() - a.min() + 1e-9)


def smooth(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def mixc(a, b, t):
    return a * (1 - t[..., None]) + b * t[..., None]


def to_rgba(c):
    return np.concatenate([np.clip(c, 0, 1), np.ones(c.shape[:2] + (1,), np.float32)], axis=2).astype(np.float32)


def normal_from_height(h, strength=2.0):
    """Mapa de normales (alto, ancho, 4) 0..1 de una altura periódica."""
    gx = np.roll(h, -1, 1) - np.roll(h, 1, 1)
    gy = np.roll(h, -1, 0) - np.roll(h, 1, 0)
    nx, ny, nz = -gx * strength * 8, gy * strength * 8, np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / ln, ny / ln, nz / ln], axis=2) * 0.5 + 0.5
    return to_rgba(n)


def grid(n):
    u = (np.arange(n, dtype=np.float32) + 0.5) / n
    return np.meshgrid(u, u)  # (U, V): U crece hacia la derecha, V hacia abajo


# ---------------------------------------------------------------------------------------------------------------------
def carpet(n=512, seed=1):
    """Moqueta de casino: rombos burdeos y verde botella con roseta crema y filete de oro. Devuelve (color, altura)."""
    U, V = grid(n)
    cells = 4
    x, y = (U * cells) % 1.0, (V * cells) % 1.0
    r = np.abs(x - 0.5) + np.abs(y - 0.5)  # distancia en L1 al centro de la celda: rombo
    th = np.arctan2(y - 0.5, x - 0.5)
    petal = 0.10 + 0.055 * np.cos(8 * th)
    dist = np.sqrt((x - 0.5) ** 2 + (y - 0.5) ** 2)
    burg, teal, gold, cream, ink = rgb(0x4d0b18), rgb(0x0c3a37), rgb(0xbe9a45), rgb(0xe3d4a6), rgb(0x2a0610)
    col = np.where((r < 0.5)[..., None], teal, burg)  # el rombo es verde botella sobre fondo burdeos
    col = np.broadcast_to(col, U.shape + (3,)).copy()
    col = mixc(col, gold, smooth(-np.abs(r - 0.5), -0.035, -0.02))  # filete de oro del rombo
    col = mixc(col, gold, smooth(-np.abs(r - 0.38), -0.012, -0.004) * 0.9)  # segundo filete interior
    col = mixc(col, cream, smooth(-(dist - petal), -0.015, 0.0))  # roseta
    col = mixc(col, ink, smooth(-(dist - petal * 0.42), -0.01, 0.0))  # centro de la roseta
    # florecillas en las esquinas de la celda (donde se juntan los rombos)
    cx = np.minimum(np.minimum(x, 1 - x), 0.5)
    cy = np.minimum(np.minimum(y, 1 - y), 0.5)
    corner = np.sqrt(cx ** 2 + cy ** 2)
    col = mixc(col, gold, smooth(-corner, -0.075, -0.06) * 0.85)
    col = mixc(col, burg, smooth(-corner, -0.04, -0.03) * 0.9)
    pile = fnoise(n, 0.6, seed)  # grano del pelo
    fiber = fnoise(n, 0.2, seed + 1)
    col = col * (0.84 + 0.2 * pile[..., None] + 0.08 * (fiber[..., None] - 0.5))
    height = 0.55 * pile + 0.45 * smooth(-np.abs(r - 0.5), -0.035, -0.02) * 0.4 + 0.2 * fiber
    return to_rgba(col), height


def wallpaper(n=512, seed=2):
    """Papel pintado damasquinado burdeos: medallones tono sobre tono en rejilla al tresbolillo con filo de oro."""
    U, V = grid(n)
    base, lite, gold = rgb(0x5a0f20), rgb(0x741a30), rgb(0xa27b30)
    col = np.broadcast_to(base, U.shape + (3,)).copy()
    mask = np.zeros(U.shape, np.float32)
    edge = np.zeros(U.shape, np.float32)
    for ox, oy in ((0.0, 0.0), (0.5, 0.5)):
        x = ((U - ox + 0.5) % 1.0) - 0.5
        y = ((V - oy + 0.5) % 1.0) - 0.5
        th = np.arctan2(y, x)
        d = np.sqrt(x * x + (y * 0.78) ** 2)
        shape = 0.26 + 0.05 * np.cos(2 * th) * 0 + 0.045 * np.cos(4 * th + 0.0) - 0.07 * np.cos(2 * th)
        # medallón en forma de lágrima/flor de lis: un lóbulo vertical y dos laterales
        petals = 0.20 + 0.06 * np.cos(6 * th) * (np.abs(np.sin(th)) > 0.0)
        inside = d < petals * (1.15 - 0.35 * np.abs(np.cos(th)))
        hole = d < 0.06
        mask = np.maximum(mask, (inside & ~hole).astype(np.float32))
        edge = np.maximum(edge, smooth(-np.abs(d - petals * (1.15 - 0.35 * np.abs(np.cos(th)))), -0.012, -0.004))
    col = mixc(col, lite, smooth(mask, 0.2, 0.9))
    col = mixc(col, gold, edge * 0.55)
    # rayado vertical muy sutil y moteado del papel
    col = col * (1.0 + 0.04 * np.sin(2 * math.pi * U * 32)[..., None])
    grain = fnoise(n, 1.1, seed)
    col = col * (0.9 + 0.2 * grain[..., None])
    return to_rgba(col), 0.5 * grain + 0.5 * mask


def wood(n=512, seed=3, dark=0x2b0d07, light=0x7d3a20):
    """Caoba lacada: vetas largas en horizontal (la veta corre a lo largo de U) con poros y brillo."""
    U, V = grid(n)
    warp = fnoise(n, 2.4, seed, stretch=(0, 0))
    long_noise = fnoise(n, 1.6, seed + 1, stretch=(14, 0))  # grano muy alargado a lo largo de x
    t = V * 9 + 2.5 * warp + 1.2 * long_noise
    rings = 0.5 + 0.5 * np.sin(2 * math.pi * t)
    rings = rings ** 1.4
    pores = fnoise(n, 0.4, seed + 2, stretch=(20, 0))
    a, b = rgb(dark), rgb(light)
    k = np.clip(0.18 + 0.55 * rings + 0.35 * (long_noise - 0.5) + 0.1 * (pores - 0.5), 0, 1)
    col = mixc(np.broadcast_to(a, U.shape + (3,)).copy(), b, k)
    col = col * (0.92 + 0.14 * pores[..., None])
    return to_rgba(col), 0.5 * rings + 0.3 * pores


def marble(n=512, seed=4):
    """Mármol blanco roto con venas grises y un hilo dorado."""
    U, V = grid(n)
    warp = fnoise(n, 2.2, seed)
    warp2 = fnoise(n, 1.8, seed + 7)
    v1 = np.abs(np.sin(2 * math.pi * (U * 2 + V * 1 + 1.7 * warp)))
    v2 = np.abs(np.sin(2 * math.pi * (U * 1 - V * 3 + 2.4 * warp2)))
    veins = smooth(-v1, -0.06, -0.0) * 0.8 + smooth(-v2, -0.035, -0.0) * 0.5
    cloud = fnoise(n, 2.6, seed + 3)
    base, grey, goldc = rgb(0xece6d8), rgb(0x7b7973), rgb(0xb89d5e)
    col = mixc(np.broadcast_to(base, U.shape + (3,)).copy(), rgb(0xcfc8b8), smooth(cloud, 0.3, 0.9) * 0.5)
    col = mixc(col, grey, np.clip(veins, 0, 1) * 0.75)
    col = mixc(col, goldc, smooth(-v2, -0.012, 0.0) * 0.5)
    return to_rgba(col), 0.5 * cloud


def leather(n=256, seed=5, color=0x5c0c18):
    """Cuero granate con grano de poro (celdas de Voronoi periódicas)."""
    rng = np.random.default_rng(seed)
    g = 14
    pts = (np.stack(np.meshgrid(np.arange(g), np.arange(g)), -1) + rng.random((g, g, 2))) / g
    U, V = grid(n)
    d1 = np.full(U.shape, 9.0, np.float32)
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1):
            px = pts[..., 0].ravel()[None, None, :] + ox
            py = pts[..., 1].ravel()[None, None, :] + oy
            dd = np.sqrt((U[..., None] - px) ** 2 + (V[..., None] - py) ** 2).min(axis=2)
            d1 = np.minimum(d1, dd)
    cell = smooth(d1, 0.0, 0.5 / g * 1.05)
    h = 1.0 - cell ** 1.6
    base = rgb(color)
    mott = fnoise(n, 1.8, seed)
    col = np.broadcast_to(base, U.shape + (3,)).copy() * (0.72 + 0.4 * h[..., None]) * (0.92 + 0.16 * mott[..., None])
    return to_rgba(col), h


def felt_grain(n=256, seed=6):
    """Pelusa de paño para los repetidores del glb (luz del paño); no se usa en el suelo del motor."""
    a = fnoise(n, 0.5, seed)
    return a


# ---------------------------------------------------------------------------------------------------------------------
def _font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def digits_atlas(cell=192, cols=8):
    """Atlas de los números 0-36 (blanco sobre transparente, serifa gruesa), uno por celda; 37 casillas más "00"-libres.
    Devuelve (array, rects): rects[n] = (u0, v0, u1, v1) con v hacia ARRIBA (convención de uv de Blender)."""
    rows = math.ceil(37 / cols)
    W, H = cell * cols, cell * rows
    img = Image.new('RGBA', (W, H), (255, 255, 255, 0))
    d = ImageDraw.Draw(img)
    rects = {}
    for n in range(37):
        r, c = divmod(n, cols)
        txt = str(n)
        size = int(cell * (0.86 if n < 10 else 0.72))
        f = _font(FONT_SERIF, size)
        bb = d.textbbox((0, 0), txt, font=f)
        tw, th = bb[2] - bb[0], bb[3] - bb[1]
        x = c * cell + (cell - tw) / 2 - bb[0]
        y = r * cell + (cell - th) / 2 - bb[1]
        d.text((x, y), txt, font=f, fill=(255, 255, 255, 255))
        rects[n] = (c * cell / W, 1 - (r + 1) * cell / H, (c + 1) * cell / W, 1 - r * cell / H)
    return np.asarray(img, np.float32) / 255.0, rects


def signs_atlas():
    """Rótulos LED dorados, uno por fila (512x160): 0, 1-12, 13-24, 25-36, LA RULETA y CASINO (emisivo)."""
    labels = ['0', '1-12', '13-24', '25-36', 'LA RULETA', 'CASINO']
    W, RH = 512, 160
    img = Image.new('RGBA', (W, RH * len(labels)), (14, 6, 8, 255))
    d = ImageDraw.Draw(img)
    for i, txt in enumerate(labels):
        f = _font(FONT_SERIF, 112 if len(txt) < 7 else 76)
        y0 = i * RH
        d.rounded_rectangle((6, y0 + 6, W - 7, y0 + RH - 7), radius=18, outline=(214, 168, 70, 255), width=6)
        d.rounded_rectangle((16, y0 + 16, W - 17, y0 + RH - 17), radius=12, outline=(120, 22, 36, 255), width=3)
        bb = d.textbbox((0, 0), txt, font=f)
        d.text(((W - (bb[2] - bb[0])) / 2 - bb[0], y0 + (RH - (bb[3] - bb[1])) / 2 - bb[1] - 4), txt, font=f, fill=(255, 224, 150, 255))
    glow = img.filter(ImageFilter.GaussianBlur(3))
    img = Image.blend(img, glow, 0.25)
    rects = {i: (0.0, 1 - (i + 1) / len(labels), 1.0, 1 - i / len(labels)) for i in range(len(labels))}
    return np.asarray(img, np.float32) / 255.0, rects


def slot_screens():
    """Pantallas de tragaperras: 8 diseños de 256x512 en un atlas de 1024x1024. Devuelve (array, rects)."""
    W = H = 1024
    img = Image.new('RGBA', (W, H), (8, 6, 14, 255))
    d = ImageDraw.Draw(img)
    big, mid = _font(FONT_SERIF, 74), _font(FONT_SANS, 34)
    themes = [
        ('LUCKY', (255, 70, 60), '777'), ('GOLD', (255, 196, 60), 'BAR'), ('DIAMONDS', (90, 200, 255), '♦'),
        ('JACKPOT', (255, 90, 190), '777'), ('RUBY', (230, 40, 70), '7'), ('CASH', (80, 230, 120), '$'),
        ('ROYAL', (180, 120, 255), 'BAR'), ('FORTUNE', (255, 150, 40), '7'),
    ]
    rects = {}
    for i, (title, tint, sym) in enumerate(themes):
        c, r = i % 4, i // 4
        x0, y0 = c * 256, r * 512
        rects[i] = (x0 / W, 1 - (y0 + 512) / H, (x0 + 256) / W, 1 - y0 / H)
        # fondo degradado y marco
        for yy in range(512):
            k = yy / 512
            col = (int(tint[0] * 0.18 * (1 - k) + 8), int(tint[1] * 0.18 * (1 - k) + 6), int(tint[2] * 0.22 * (1 - k) + 14))
            d.line((x0, y0 + yy, x0 + 255, y0 + yy), fill=col + (255,))
        d.rounded_rectangle((x0 + 5, y0 + 5, x0 + 250, y0 + 506), radius=16, outline=tint + (255,), width=5)
        tb = d.textbbox((0, 0), title, font=mid)
        d.text((x0 + (256 - (tb[2] - tb[0])) / 2 - tb[0], y0 + 20), title, font=mid, fill=(255, 235, 190, 255))
        # tres rodillos
        for k in range(3):
            rx = x0 + 22 + k * 71
            d.rounded_rectangle((rx, y0 + 90, rx + 64, y0 + 330), radius=8, fill=(244, 238, 222, 255), outline=(60, 40, 20, 255), width=3)
            for j in range(3):
                cy = y0 + 114 + j * 78
                kind = (i + k * 2 + j * 3) % 4
                if kind == 0:  # cerezas
                    d.ellipse((rx + 10, cy + 6, rx + 30, cy + 26), fill=(210, 20, 40, 255))
                    d.ellipse((rx + 34, cy + 10, rx + 54, cy + 30), fill=(200, 16, 36, 255))
                    d.line((rx + 20, cy + 8, rx + 38, cy - 12), fill=(40, 110, 40, 255), width=3)
                    d.line((rx + 44, cy + 12, rx + 38, cy - 12), fill=(40, 110, 40, 255), width=3)
                elif kind == 1:  # siete
                    ff = _font(FONT_SERIF, 62)
                    bb = d.textbbox((0, 0), '7', font=ff)
                    d.text((rx + 32 - (bb[2] - bb[0]) / 2 - bb[0], cy - 6 - bb[1]), '7', font=ff, fill=(220, 24, 30, 255))
                elif kind == 2:  # diamante
                    d.polygon([(rx + 32, cy - 6), (rx + 54, cy + 24), (rx + 32, cy + 52), (rx + 10, cy + 24)], fill=tint + (255,), outline=(30, 30, 60, 255))
                else:  # BAR
                    d.rectangle((rx + 6, cy + 12, rx + 58, cy + 40), fill=(20, 20, 24, 255))
                    ff = _font(FONT_SANS, 22)
                    d.text((rx + 12, cy + 15), 'BAR', font=ff, fill=(255, 220, 90, 255))
        # línea de premio
        d.line((x0 + 14, y0 + 208, x0 + 242, y0 + 208), fill=(255, 40, 40, 255), width=3)
        # botón y marcador
        d.rounded_rectangle((x0 + 24, y0 + 360, x0 + 232, y0 + 420), radius=10, fill=(20, 12, 14, 255), outline=tint + (255,), width=3)
        tb = d.textbbox((0, 0), '00000', font=mid)
        d.text((x0 + 128 - (tb[2] - tb[0]) / 2 - tb[0], y0 + 372), '88888', font=mid, fill=tint + (255,))
        d.ellipse((x0 + 96, y0 + 440, x0 + 160, y0 + 504), fill=tint + (255,), outline=(255, 255, 255, 255), width=3)
    img = img.filter(ImageFilter.GaussianBlur(0.6))
    return np.asarray(img, np.float32) / 255.0, rects


def painting(n=256, seed=9, hue=0):
    """Cuadro abstracto cálido para las paredes (óleo de bandas y manchas)."""
    U, V = grid(n)
    a, b = fnoise(n, 2.0, seed), fnoise(n, 1.5, seed + 1)
    pals = [(0x1c2b4a, 0xd9b36a, 0x8d2f2f), (0x24402f, 0xe6d3a0, 0xa4552a), (0x3a2038, 0xe2a76a, 0x2c5a6a)]
    p = pals[hue % len(pals)]
    col = mixc(np.broadcast_to(rgb(p[0]), U.shape + (3,)).copy(), rgb(p[1]), smooth(a, 0.35, 0.65))
    col = mixc(col, rgb(p[2]), smooth(b, 0.5, 0.7) * 0.8)
    return to_rgba(col)
