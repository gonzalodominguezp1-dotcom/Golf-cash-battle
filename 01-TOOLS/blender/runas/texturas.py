"""Texturas de El Umbral Rúnico, calculadas con numpy y Pillow (sin ficheros de fuera).

    python texturas.py carpeta        (lo llama build_runas.py; el Python de Blender no trae Pillow)

La piedra, el terreno y la corteza son claras y casi neutras: el tono (musgo, tierra, sombra) lo pone el vértice.
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
rgb = lambda h: np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255
suave = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def ruido(h, w, beta, seed, sx=1.0, sy=1.0, corte=0):
    """Ruido que se repite, 0..1: espectro 1/f^beta, estirado sx, sy."""
    f = np.fft.fft2(np.random.default_rng(seed).normal(size=(h, w)))
    ky, kx = np.fft.fftfreq(h)[:, None] * h * sy, np.fft.fftfreq(w)[None] * w * sx
    k = np.hypot(kx, ky)
    k[0, 0] = 1
    a = k ** (-beta)
    a[k < corte] = 0
    a[0, 0] = 0
    v = np.real(np.fft.ifft2(f * a))
    return np.clip(0.5 + v / v.std() * 0.2, 0, 1)


def celdas(n, count, seed, warp=0.0):
    """Voronoi que se repite: distancia al borde (en lados de la imagen) y azar de la celda."""
    r = np.random.default_rng(seed)
    p = r.random((count, 2))
    y, x = np.mgrid[0:n, 0:n] / n
    x, y = (x + warp * (ruido(n, n, 1.8, seed + 1) - 0.5)) % 1, (y + warp * (ruido(n, n, 1.8, seed + 2) - 0.5)) % 1
    d, i = cKDTree(p, boxsize=1).query(np.stack([x, y], -1).reshape(-1, 2) % 1, k=2)
    return (d[:, 1] - d[:, 0]).reshape(n, n), r.random(count)[i[:, 0]].reshape(n, n), d[:, 0].reshape(n, n)


def guarda(nombre, c, a=None):
    c = np.clip(c, 0, 1)
    if a is not None:
        c = np.dstack([c, np.clip(a, 0, 1)])
    # la fila 0 de la matriz es la de abajo (v = 0)
    Image.fromarray((c[::-1] * 255 + 0.5).astype(np.uint8)).save(OUT / f'{nombre}.png')


def normales(nombre, h, k):
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.dstack([-gx, -gy, np.ones_like(h)])
    guarda(nombre, n / np.linalg.norm(n, axis=2, keepdims=True) * 0.5 + 0.5)


def mezcla(a, b, t):
    return a * (1 - t[..., None]) + b * t[..., None]


def piedra(N=768):
    g, m, f = ruido(N, N, 1.6, 1), ruido(N, N, 1.1, 2), ruido(N, N, 0.5, 3)
    d1, r1, _ = celdas(N, 7, 4, 0.22)
    d2, _, _ = celdas(N, 26, 5, 0.16)
    grieta = (1 - suave(0.0, 0.006, d1)) * suave(0.45, 0.62, ruido(N, N, 1.5, 6))
    fina = (1 - suave(0.0, 0.004, d2)) * suave(0.5, 0.68, ruido(N, N, 1.5, 7)) * 0.7
    poro = suave(0.70, 0.82, ruido(N, N, 0.75, 8, corte=20))
    escama = suave(0.47, 0.53, ruido(N, N, 1.45, 9))          # lascas: escalones suaves en la cara
    t = 0.60 + 0.30 * (g - 0.5) + 0.34 * (m - 0.5) + 0.16 * (f - 0.5) + 0.07 * escama
    t = t * (1 - 0.6 * grieta) * (1 - 0.4 * fina) * (1 - 0.28 * poro)
    c = mezcla(rgb(0x565B61) * 1.0, rgb(0xAEB4B9) * 1.0, np.clip((t - 0.25) / 0.6, 0, 1))
    liq = suave(0.62, 0.72, ruido(N, N, 1.25, 10)) * suave(0.35, 0.6, m)      # liquen pálido
    c = mezcla(c, rgb(0x9FAA94) * (0.75 + 0.45 * f[..., None]), 0.38 * liq)
    c = mezcla(c, c * np.array([1.06, 0.98, 0.88]), suave(0.6, 0.8, ruido(N, N, 1.7, 11)) * 0.7)
    guarda('piedra', c)
    normales('piedra_n', 1.5 * g + 0.9 * m + 0.14 * f + 0.30 * escama - 0.55 * grieta - 0.28 * fina - 0.30 * poro, 7.0)


def losas(N=512):
    """Enlosado irregular con musgo en las juntas (2,4 m)."""
    d, r, _ = celdas(N, 17, 21, 0.05)
    g, m = ruido(N, N, 1.4, 22), ruido(N, N, 0.8, 23)
    t = 0.42 + 0.26 * (r - 0.5) + 0.36 * (g - 0.5) + 0.22 * (m - 0.5)
    c = mezcla(rgb(0x3E434A), rgb(0x8A8F98), np.clip(t, 0, 1))
    ancho = 0.012 + 0.012 * g
    j = 1 - suave(ancho * 0.6, ancho * 1.5, d)
    c = mezcla(c, mezcla(rgb(0x2B2A20), rgb(0x4A5F38), suave(0.35, 0.7, m)) * (0.7 + 0.5 * m[..., None]), j)
    guarda('losas', c)
    normales('losas_n', suave(0, 0.035, d) * 0.9 + 0.5 * g + 0.25 * m + 0.35 * r * suave(0.0, 0.03, d), 5.0)


def terreno(N=512):
    """Suelo de musgo, hojarasca y tierra (3 m); neutro: el color lo pone el vértice."""
    g, f = ruido(N, N, 1.2, 31), ruido(N, N, 0.35, 32)
    d, r, c1 = celdas(N, 520, 33)
    bola = np.clip(1 - c1 * 30, 0, 1)
    t = 0.60 + 0.42 * (g - 0.5) + 0.45 * (f - 0.5) + 0.22 * (bola - 0.4) + 0.12 * (r - 0.5)
    c = np.clip(t, 0, 1)[..., None] * np.array([1.0, 1.0, 0.94]) * 1.12
    guarda('terreno', c)
    normales('terreno_n', 0.9 * g + 0.35 * f + 0.55 * bola, 4.2)


def cesped(N=384):
    """Césped corto y húmedo (1,6 m), sobre #3C6A42."""
    a, b = ruido(N, N, 0.35, 41, 1.6, 0.6), ruido(N, N, 0.35, 42, 0.6, 1.6)
    g, h = ruido(N, N, 1.5, 43), np.maximum(a, b)
    t = 0.5 + 0.75 * (h - 0.6) + 0.45 * (g - 0.5)
    c = mezcla(rgb(0x274E30), rgb(0x57885A), np.clip(t, 0, 1))
    c = mezcla(c, rgb(0x5E7F45), suave(0.62, 0.85, ruido(N, N, 1.3, 44)) * 0.35)
    guarda('cesped', c)
    normales('cesped_n', h + 0.4 * g, 2.2)


def corteza(N=512):
    g = ruido(N, N, 1.25, 51, 1.0, 5.0)
    s = 1 - np.abs(ruido(N, N, 1.35, 52, 1.0, 6.0) * 2 - 1)
    f = ruido(N, N, 0.6, 53)
    t = 0.30 + 0.55 * (g - 0.3) + 0.2 * (f - 0.5) + 0.32 * (0.75 - s ** 4)
    c = mezcla(rgb(0x3A3129), rgb(0xA0917C), np.clip(t, 0, 1))
    guarda('corteza', c)
    normales('corteza_n', 1.2 * g - 0.8 * s ** 4 + 0.15 * f, 5.0)


# ---------- hojas (atlas 4 x 4; celda (columna, fila) contando desde abajo) ----------
def hojas(N=1024, S=2):
    M = N * S
    im = Image.new('RGBA', (M, M), (70, 104, 48, 0))
    d = ImageDraw.Draw(im)
    q = M // 4
    rnd = random.Random(7)

    def tono(base, a=0.22):
        k = 1 + rnd.uniform(-a, a)
        return tuple(int(min(255, v * k)) for v in base) + (255,)

    def hoja(x, y, ang, l, w, col):
        c, s = math.cos(ang), math.sin(ang)
        pts = [(0, 0), (0.25, 0.42), (0.55, 0.5), (0.85, 0.22), (1, 0), (0.85, -0.22), (0.55, -0.5), (0.25, -0.42)]
        P = [(x + c * a * l - s * b * w, y + s * a * l + c * b * w) for a, b in pts]
        d.polygon(P, fill=col)
        d.line([P[0], P[4]], fill=tuple(int(v * 0.72) for v in col[:3]) + (255,), width=max(1, int(w * 0.07)))

    cell = lambda i, j: (i * q, (3 - j) * q)      # esquina de arriba a la izquierda, en píxeles
    verde, claro, oscuro, seco = (84, 122, 52), (120, 160, 66), (50, 84, 44), (110, 104, 62)
    # (0,0) y (1,0): frondas de helecho, raíz abajo
    for n, (ci, base) in enumerate(((0, verde), (1, (66, 108, 56)))):
        x0, y0 = cell(ci, 0)
        cx = x0 + q / 2
        d.line([(cx, y0 + q), (cx, y0 + q * 0.04)], fill=tono((74, 84, 40)), width=int(q * 0.014))
        for k in range(23):
            t = k / 23
            y, l = y0 + q * (0.93 - 0.9 * t), q * 0.40 * min(1, 0.45 + t * 2.4) * (1 - t) ** 0.75 + q * 0.03
            for s in (-1, 1):
                hoja(cx, y, math.pi / 2 - s * (math.pi / 2 + 0.38), l, q * 0.034, tono(base))
    # (2,0) y (3,0): matas de hierba
    for ci, base in ((2, claro), (3, seco)):
        x0, y0 = cell(ci, 0)
        for k in range(46):
            x = x0 + q * rnd.uniform(0.3, 0.7)
            h, l = q * rnd.uniform(0.45, 0.94), (x - x0 - q / 2) * rnd.uniform(0.3, 1.0) + q * rnd.uniform(-0.12, 0.12)
            w = q * rnd.uniform(0.008, 0.017)
            c = tono(base, 0.35)
            P = [(x + l * t * t, y0 + q - h * t) for t in (0, 0.35, 0.7, 1)]
            d.polygon([(P[0][0] - w, P[0][1]), (P[1][0] - w, P[1][1]), (P[2][0] - w * 0.7, P[2][1]), P[3], (P[2][0] + w * 0.7, P[2][1]), (P[1][0] + w, P[1][1]), (P[0][0] + w, P[0][1])], fill=c)
    # (0,1) y (1,1): hiedra que cuelga (arriba, el borde del que cae)
    for ci in (0, 1):
        x0, y0 = cell(ci, 1)
        for k in range(7):
            x, largo = x0 + q * (0.12 + 0.76 * k / 6), q * rnd.uniform(0.5, 0.97)
            y, dx = y0, 0
            pts = []
            while y < y0 + largo:
                pts.append((x + dx, y))
                y += q * 0.03
                dx += rnd.uniform(-1, 1) * q * 0.012
            d.line(pts, fill=(62, 58, 34, 255), width=int(q * 0.007))
            for p in pts:
                if rnd.random() < 0.9:
                    hoja(p[0], p[1], rnd.uniform(0.2, 2.9), q * rnd.uniform(0.05, 0.085), q * rnd.uniform(0.045, 0.07), tono(verde if rnd.random() < 0.6 else oscuro, 0.3))
    # (2,1) y (3,1): musgo que cuelga de las ramas, en hebras
    for ci in (2, 3):
        x0, y0 = cell(ci, 1)
        for k in range(120):
            x = x0 + q * rnd.uniform(0.08, 0.92)
            u = abs((x - x0) / q - 0.5) * 2
            l = q * rnd.uniform(0.35, 0.98) * (1 - 0.55 * u * u)
            c = tono((104, 126, 58), 0.32)
            pts = [(x + math.sin(t * 5 + k) * q * 0.012, y0 + l * t) for t in (0, 0.25, 0.5, 0.75, 1)]
            d.line(pts, fill=c, width=max(2, int(q * rnd.uniform(0.006, 0.014))))
    # (0..3,2): ramos de hojas para las copas
    for ci in range(4):
        x0, y0 = cell(ci, 2)
        cx, cy = x0 + q / 2, y0 + q / 2
        base = ((62, 92, 46), (78, 108, 50), (52, 80, 50), (92, 110, 56))[ci]
        for k in range(7):
            a = rnd.uniform(0, math.tau)
            d.line([(cx, cy), (cx + math.cos(a) * q * 0.4, cy + math.sin(a) * q * 0.4)], fill=(58, 48, 36, 255), width=int(q * 0.012))
        for k in range(210):
            a, r = rnd.uniform(0, math.tau), q * 0.43 * math.sqrt(rnd.random())
            k2 = 0.7 + 0.5 * (r / q / 0.43)
            hoja(cx + math.cos(a) * r, cy + math.sin(a) * r, a + rnd.uniform(-0.9, 0.9), q * rnd.uniform(0.05, 0.09), q * rnd.uniform(0.03, 0.045), tono(tuple(v * k2 for v in base), 0.25))
    # (0,3): cojín de hojas pequeñas; (1,3): flor pálida de umbría; (2,3): ramita seca
    x0, y0 = cell(0, 3)
    for k in range(260):
        a, r = rnd.uniform(0, math.tau), q * 0.42 * math.sqrt(rnd.random())
        hoja(x0 + q / 2 + math.cos(a) * r, y0 + q / 2 + math.sin(a) * r, rnd.uniform(0, 6.3), q * 0.05, q * 0.04, tono(claro, 0.3))
    x0, y0 = cell(1, 3)
    for k in range(9):
        x, h = x0 + q * rnd.uniform(0.35, 0.65), q * rnd.uniform(0.5, 0.86)
        ex = x + (x - x0 - q / 2) * 1.1
        d.line([(x, y0 + q), ((x + ex) / 2, y0 + q - h * 0.6), (ex, y0 + q - h)], fill=(70, 100, 60, 255), width=int(q * 0.01))
        for a in range(5):
            hoja(ex, y0 + q - h, a * math.tau / 5, q * 0.055, q * 0.035, tono((170, 205, 214), 0.1))
    x0, y0 = cell(2, 3)

    def ramita(x, y, a, l, w):
        if l < q * 0.05:
            return
        x2, y2 = x + math.cos(a) * l, y + math.sin(a) * l
        d.line([(x, y), (x2, y2)], fill=(74, 62, 48, 255), width=max(2, int(w)))
        ramita(x2, y2, a + rnd.uniform(0.15, 0.6), l * 0.72, w * 0.66)
        ramita(x2, y2, a - rnd.uniform(0.15, 0.6), l * 0.66, w * 0.66)
    ramita(x0 + q / 2, y0 + q, -math.pi / 2, q * 0.28, q * 0.03)
    # el color se extiende por debajo del borde: sin halo negro al alejarse
    a = im.getchannel('A')
    col = im.convert('RGB')
    base = Image.new('RGB', im.size, (70, 98, 50))
    base.paste(col, mask=a)
    ext = base.filter(ImageFilter.GaussianBlur(10))
    ext.paste(col, mask=a)
    out = ext.convert('RGBA')
    out.putalpha(a)
    out.resize((N, N), Image.LANCZOS).save(OUT / 'hojas.png')


def agua(N=256):
    """Lámina del arroyo: ondas y venas de espuma."""
    d, _, _ = celdas(N, 26, 61, 0.12)
    g, m = ruido(N, N, 1.4, 62), ruido(N, N, 0.9, 63)
    vena = (1 - suave(0.0, 0.03, d)) * suave(0.4, 0.62, g)
    c = mezcla(rgb(0x2A5355), rgb(0x5FA3A0), np.clip(0.42 + 0.9 * (g - 0.5) + 0.3 * (m - 0.5), 0, 1))
    c = mezcla(c, rgb(0xBFE9EC), np.clip(vena * 0.75 + 0.35 * suave(0.68, 0.8, m), 0, 1))
    guarda('agua', c, 0.74 + 0.24 * vena)


def cascada(H=512, W=256):
    """Agua que cae: hebras largas; v es la caída."""
    a, b = ruido(H, W, 1.05, 71, 1.0, 7.0), ruido(H, W, 0.8, 72, 1.0, 3.4)
    t = np.clip(0.36 + 1.25 * (a - 0.45) + 0.6 * (b - 0.5), 0, 1)
    c = mezcla(rgb(0x4B8F92), rgb(0xE3F8FA), t)
    guarda('cascada', c, 0.42 + 0.58 * suave(0.25, 0.75, t))
    t2 = suave(0.52, 0.78, 0.6 * b + 0.4 * a)
    guarda('espuma', mezcla(rgb(0xBFE9EC), rgb(0xF6FFFF), t2), t2 * 0.9)


def fondo(W=2048, H=512):
    """Siluetas que se repiten: bosque de árboles torcidos (arriba) y ruinas entre troncos (abajo)."""
    im = Image.new('L', (W, H * 2), 0)
    d = ImageDraw.Draw(im)
    rnd = random.Random(12)

    def linea(p, q, w):
        for o in (-W, 0, W):
            d.line([(p[0] + o, p[1]), (q[0] + o, q[1])], fill=255, width=max(1, int(w)))

    def rama(x, y, a, l, w, n, top):
        for _ in range(4):
            x2, y2 = x + math.cos(a) * l / 4, max(top, y + math.sin(a) * l / 4)
            linea((x, y), (x2, y2), w)
            x, y, w = x2, y2, w * 0.9
            a += rnd.uniform(-0.22, 0.22)
        if n > 0:
            for s in (-1, 1):
                rama(x, y, a + s * rnd.uniform(0.25, 0.75), l * rnd.uniform(0.55, 0.8), w * 0.62, n - 1, top)

    for fila in (0, 1):
        y0 = H * (fila + 1)
        for k in range(26 if fila == 0 else 15):
            x, g = rnd.uniform(0, W), rnd.uniform(9, 30)
            for s in (-1, 1):
                linea((x, y0 - 34), (x + s * g * 1.8, y0), g * 0.6)
            rama(x, y0, -math.pi / 2 + rnd.uniform(-0.12, 0.12), rnd.uniform(140, 260), g, 5, y0 - H + 6)
        for o in range(0, W, 3):      # matorral al pie
            h = 30 + 16 * math.sin(o * math.tau / W * 5) + 9 * math.sin(o * math.tau / W * 13)
            d.rectangle([o, y0 - h, o + 3, y0], fill=255)
            if rnd.random() < 0.4:
                e, l = rnd.uniform(-16, 16), h + rnd.uniform(10, 44)
                d.polygon([(o - 5, y0 - h + 6), (o + e, y0 - l), (o + 5, y0 - h + 6)], fill=255)
    y0 = H * 2
    for x, w, h in ((180, 26, 190), (300, 26, 150), (760, 34, 250), (900, 34, 240), (1330, 30, 130), (1400, 28, 210), (1780, 40, 170)):
        d.polygon([(x - w / 2, y0), (x - w / 2 + 3, y0 - h), (x + w / 2 - 5, y0 - h - 12), (x + w / 2, y0)], fill=255)
        d.rectangle([x - w * 0.8, y0 - h - 4, x + w * 0.8, y0 - h + 14], fill=255)
    d.arc([752, y0 - 330, 908, y0 - 170], 180, 292, fill=255, width=26)
    d.rectangle([166, y0 - 214, 320, y0 - 186], fill=255)
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(0.8)).resize((W // 2, H), Image.LANCZOS)) / 255
    n = ruido(H, W // 2, 2.0, 81)
    c = np.clip(0.55 + 0.25 * (n - 0.5), 0, 1)[..., None] * np.array([0.92, 1.0, 0.97])
    guarda('fondo', c[::-1], a[::-1])


def halo(N=64):
    y, x = (np.mgrid[0:N, 0:N] + 0.5) / N * 2 - 1
    r = np.hypot(x, y)
    guarda('halo', np.ones((N, N, 3)), np.clip(1 - r, 0, 1) ** 2.2)


for f in (piedra, losas, terreno, cesped, corteza, hojas, agua, cascada, fondo, halo):
    f()
print('texturas en', OUT)
