"""Texturas de La Galaxia Arcoíris, todas calculadas con numpy (sin ficheros de fuera).

Reutiliza kit.py (islas) para lo que se repite y cosmos.py (espacio) para el ruido en la esfera. El cielo y el planeta
parten de _sky_base, tex_saturn y tex_rings de cosmos.py, con los colores de este mapa.
"""
import math
import os

import numpy as np

import cosmos
import kit
from cosmos import fbm2_tile, smoothstep, sphere_dirs

BANDAS = [0xE8456B, 0xF08A3C, 0xF2C94C, 0x3FC97C, 0x2FB4E0, 0x4A6CF0, 0x8B55E0]
LATON, LUZ, NUCLEO, METAL = 0xC9A45C, 0xEAF6FF, 0x6FE3FF, 0x2A2F4A


def rgb(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255


def rejilla(w, h):
    y, x = np.mgrid[0:h, 0:w]
    return (x + 0.5) / w, (y + 0.5) / h


def rombos(a, b, alto):
    """Teselas en rombo: a y b en unidades de media tesela. Da (distancia al canto 0..0.5, cuál de los 4 cantos, azar)."""
    p, q = a + b, a - b
    fp, fq = p % 1, q % 1
    d = np.stack([fp, 1 - fp, fq, 1 - fq])
    i, j = np.floor(p).astype(int), np.floor(q).astype(int)
    r = np.random.default_rng(41).random((997,))
    ident = ((i + j) * 131 + ((i - j) % (2 * alto)) * 17) % 997
    return d.min(0), d.argmin(0), r[ident]


def cinta(hw, banda, largo, W=1024, H=1408):
    """La cinta: siete bandas de vidrio esmaltado en teselas romboidales. Repite cada `largo` metros."""
    u, v = rejilla(W, H)
    x, y = (u * 2 - 1) * hw, v * largo
    ancho = 2 * banda / 7
    k = np.clip(np.floor((banda - x) / ancho).astype(int), 0, 6)     # la primera banda, a la izquierda
    col = np.array([rgb(c) for c in BANDAS])[k]
    a, b = (x + banda) / ancho, y / 0.5
    d, lado, azar = rombos(a, b, 8)
    m = d / math.hypot(1 / ancho, 1 / 0.5)                            # metros hasta la junta
    borde = np.abs(((banda - x) / ancho + 0.5) % 1 - 0.5) * ancho     # metros hasta el límite entre bandas
    m = np.minimum(m, borde)
    nube = fbm2_tile(W, H, 6, 5, seed=3)
    fino = fbm2_tile(W, H, 48, 3, seed=9)
    # luz: cada tesela con su tono, cuatro caras talladas y el centro más claro, como el vidrio sobre plata
    tono = 0.86 + 0.24 * (azar - 0.5) + np.array([0.07, -0.05, 0.04, -0.07])[lado] + 0.10 * nube + 0.05 * fino
    tono += 0.12 * smoothstep(0.02, 0.10, m)
    c = col * tono[..., None]
    gris = c.mean(2, keepdims=True)
    c = np.clip(gris + (c - gris) * 1.06, 0, 1)
    # destellos: motas de plata dentro del vidrio
    rng = np.random.default_rng(8)
    brillo = np.zeros((H, W))
    for cx, cy, r, f in zip(rng.integers(0, W, 900), rng.integers(0, H, 900), rng.uniform(0.6, 1.5, 900), rng.uniform(0.2, 0.75, 900)):
        ys, xs = np.mgrid[-4:5, -4:5]
        brillo[(cy + ys) % H, (cx + xs) % W] += f * np.exp(-(xs ** 2 + ys ** 2) / (r * r))
    for cx, cy in zip(rng.integers(0, W, 46), rng.integers(0, H, 46)):   # y unas pocas estrellas de cuatro puntas
        ys, xs = np.mgrid[-13:14, -13:14]
        s = np.exp(-np.abs(xs) / 3.6 - np.abs(ys) / 0.75) + np.exp(-np.abs(ys) / 3.6 - np.abs(xs) / 0.75)
        brillo[(cy + ys) % H, (cx + xs) % W] += 0.75 * s
    junta = 1 - smoothstep(0.004, 0.009, m)
    c = c * (1 - junta[..., None]) + (col * 0.16 + rgb(0x141A3C) * 0.6) * junta[..., None]
    c += (brillo * (1 - junta))[..., None] * (0.55 + 0.45 * col)
    alt = smoothstep(0.003, 0.024, m) + 0.35 * smoothstep(0.0, 0.12, m) + 0.05 * fino
    # línea transversal clara cada 4 m, con filo de latón
    dy = np.minimum(y, largo - y)
    lat = 1 - smoothstep(0.050, 0.056, dy)
    c = c * (1 - lat[..., None]) + rgb(LATON) * (0.85 + 0.2 * fino)[..., None] * lat[..., None]
    lin = 1 - smoothstep(0.034, 0.039, dy)
    c = c * (1 - lin[..., None]) + rgb(LUZ) * (0.95 + 0.06 * fino)[..., None] * lin[..., None]
    alt = np.where(lat > 0.5, 1.25, alt)
    # los 15 cm del borde: zócalo oscuro con filo de latón
    fuera = np.abs(x) - banda
    z = smoothstep(-0.002, 0.002, fuera)[..., None]
    c = c * (1 - z) + rgb(0x1B2148) * (0.95 + 0.25 * nube)[..., None] * z
    filo = (1 - smoothstep(0.010, 0.014, np.abs(fuera)))[..., None]
    c = c * (1 - filo) + rgb(LATON) * filo
    alt = np.where(fuera > 0, 0.6, alt)
    return kit.image('gal_cinta', c), kit.image('gal_cinta_n', kit.normal_from(alt, 2.3))


def faldon(lado=1.6, N=768):
    """Plataformas: esmalte añil con las mismas teselas, juntas de latón y estrellas embutidas."""
    u, v = rejilla(N, N)
    a, b = u * 4, v * 4
    d, cara, azar = rombos(a, b, 4)
    m = d * lado / 4 / math.sqrt(2)
    nube, fino = fbm2_tile(N, N, 4, 5, seed=5), fbm2_tile(N, N, 48, 3, seed=6)
    tono = 0.92 + 0.34 * (azar - 0.5) + np.array([0.10, -0.06, 0.05, -0.09])[cara] + 0.16 * nube + 0.07 * fino
    c = (rgb(0x2B3675) * (1 - nube[..., None] * 0.25) + rgb(0x3E3A8C) * nube[..., None] * 0.25) * tono[..., None]
    j = (1 - smoothstep(0.005, 0.009, m))[..., None]
    c = c * (1 - j) + rgb(LATON) * (0.72 + 0.2 * fino)[..., None] * j
    # estrella de cuatro puntas en el centro de una tesela de cada dos
    px, py = (u * 2) % 1 - 0.5, (v * 2) % 1 - 0.5
    est = np.sqrt(np.abs(px) + 1e-9) + np.sqrt(np.abs(py) + 1e-9)
    e = (1 - smoothstep(0.36, 0.38, est))[..., None]
    c = c * (1 - e) + rgb(0xE9D7A0) * e
    rng = np.random.default_rng(3)
    for cx, cy, f in zip(rng.integers(0, N, 420), rng.integers(0, N, 420), rng.uniform(0.15, 0.6, 420)):
        c[cy, cx] += f
    alt = smoothstep(0.003, 0.02, m) + 0.3 * smoothstep(0, 0.1, m) + e[..., 0] * 0.4 + 0.05 * fino
    return kit.image('gal_faldon', c), kit.image('gal_faldon_n', kit.normal_from(alt, 2.2))


def metal(N=512):
    """Planchas del casco (1 m): paneles con junta, remaches y desgaste. Gris: el color lo pone el vértice."""
    u, v = rejilla(N, N)
    fila = np.floor(v * 4)
    x = (u * 2 + 0.5 * (fila % 2)) % 1
    y = (v * 4) % 1
    m = np.minimum(np.minimum(x, 1 - x) * 0.5, np.minimum(y, 1 - y) * 0.25)
    nube, fino = kit.fbm(N, 4, 6, 12), kit.fbm(N, 64, 2, 13)
    r = np.random.default_rng(4).random(8)[(np.floor(u * 2 + 0.5 * (fila % 2)).astype(int) % 2 + 2 * fila.astype(int)) % 8]
    g = 0.62 + 0.30 * nube + 0.16 * (r - 0.5) + 0.10 * (fino - 0.5)
    canto = smoothstep(0.003, 0.008, m) * (1 - smoothstep(0.012, 0.02, m))
    g = g + 0.22 * canto * smoothstep(0.35, 0.65, nube)
    g = g * (0.35 + 0.65 * smoothstep(0.002, 0.006, m))
    rx, ry = np.minimum(x, 1 - x) * 0.5 - 0.03, np.minimum(y, 1 - y) * 0.25 - 0.03
    rem = 1 - smoothstep(0.006, 0.010, np.hypot(rx, ry))
    g = np.clip(g + 0.2 * rem, 0, 1)
    alt = smoothstep(0.0, 0.008, m) + 0.6 * rem + 0.08 * fino
    return kit.image('gal_metal', np.repeat(g[..., None], 3, 2)), kit.image('gal_metal_n', kit.normal_from(alt, 1.8))


def laton(N=256):
    """Latón cepillado (0,5 m), ya con su color."""
    raya = np.repeat(np.random.default_rng(6).random((N, 1)), N, 1)
    raya = 0.5 * raya + 0.5 * kit.fbm(N, 32, 3, 21)
    g = 0.80 + 0.16 * kit.fbm(N, 4, 4, 22) + 0.09 * (raya - 0.5)
    return kit.image('gal_laton', np.stack([g, g * 0.985, g * 0.95], 2) * rgb(LATON) * 1.08)


def roca(N=512):
    """Roca de asteroide: grietas, estratos y cráteres pequeños en malvas."""
    c1, r1 = kit.cells(N, 34, 31)
    c2, r2 = kit.cells(N, 150, 32)
    f = kit.fbm(N, 4, 7, 33)
    g = 0.30 + 0.55 * f + 0.12 * (r1 - 0.5) + 0.10 * (r2 - 0.5)
    g *= 0.55 + 0.45 * smoothstep(0.0, 0.035, c1)
    g *= 0.8 + 0.2 * smoothstep(0.0, 0.02, c2)
    alt = 0.9 * f + 0.5 * smoothstep(0, 0.05, c1) + 0.22 * smoothstep(0, 0.03, c2) + 0.15 * r2
    return kit.image('gal_roca', kit.tint(np.clip(g, 0, 1), 0x1C1A36, 0x9A8FC0)), kit.image('gal_roca_n', kit.normal_from(alt, 5.0))


def aviso(W=256, H=64):
    """Tira de aviso de los lados sin barandilla: ámbar y añil en diagonal, con filo claro."""
    u, v = rejilla(W, H)
    f = (u * 2 + v * 0.5) % 1
    m = smoothstep(0.0, 0.02, f) * (1 - smoothstep(0.5, 0.52, f))
    c = rgb(0x14182C) * (1 - m[..., None]) + rgb(0xFFB43A) * m[..., None]
    filo = ((v < 0.13) | (v > 0.93))[..., None]
    return kit.image('gal_aviso', np.where(filo, rgb(0xFFE7B0), c))


LUCES = [LUZ, NUCLEO, 0xFFB43A, *BANDAS, 0xFFF2C8, 0x0]


def luces():
    """Paleta de luces: una casilla de 8 px por color."""
    img = np.zeros((8, 8 * len(LUCES), 3))
    for i, c in enumerate(LUCES):
        img[:, i * 8:i * 8 + 8] = rgb(c)
    return kit.image('gal_luces', img)


def cristal(W=256, H=128):
    """Paleta del cristal: una columna por color, de la raíz oscura a la punta clara, con vetas."""
    u, v = rejilla(W, H)
    cols = np.array([rgb(c) for c in [*BANDAS, NUCLEO]])[np.minimum((u * 8).astype(int), 7)]
    veta = 0.5 + 0.5 * np.sin(v * 40 + 7 * np.sin(u * 100))
    t = v[..., None]
    c = cols * (0.30 + 0.75 * t) + (0.42 * t ** 3 + 0.05 * veta[..., None])
    return kit.image('gal_cristal', c)


def haz(W=128, H=32):
    """Haz del faro: claro en la raíz, se apaga a lo largo y hacia los lados."""
    u, v = rejilla(W, H)
    a = (1 - u) ** 1.6 * np.exp(-((v - 0.5) / 0.22) ** 2) * 0.6
    return kit.image('gal_haz', np.ones((H, W, 3)) * rgb(0xFFF2C8), a)


def cola(W=512, H=128):
    """Cola del cometa: hebras que se abren, del blanco al turquesa y al violeta."""
    u, v = rejilla(W, H)
    y = (v - 0.5) * 2
    ancho = 0.10 + 0.75 * u ** 0.8
    hebra = 0.0
    for k, (c, s) in enumerate(((0, 0.35), (0.45, 0.10), (-0.4, 0.12), (0.8, 0.07), (-0.75, 0.08), (0.2, 0.06))):
        hebra = hebra + np.exp(-((y / ancho - c - 0.06 * np.sin(u * 14 + k * 2)) / s) ** 2) * (0.85 if k == 0 else 0.6)
    a = np.clip(hebra, 0, 1) * (1 - u) ** 1.25 * smoothstep(1, 0.8, np.abs(y))
    t = u[..., None]
    c = rgb(0xF4FDFF) * (1 - t) + (rgb(NUCLEO) * (1 - t) + rgb(0x8B55E0) * t) * t
    return kit.image('gal_cola', np.clip(c * 1.1, 0, 1), a)


def punto(N=64):
    """Alfa de un punto redondo y suave: las estrellas."""
    u, v = rejilla(N, N)
    r = np.hypot(u - 0.5, v - 0.5) * 2
    return np.clip(1.25 * np.exp(-(r / 0.34) ** 2) + 0.30 * np.exp(-(r / 0.6) ** 2), 0, 1) * smoothstep(1.0, 0.8, r)


def estrellas(tintes, N=32):
    """Un punto redondo por tinte, en fila."""
    a = punto(N)
    c = np.concatenate([np.ones((N, N, 3)) * rgb(t) for t in tintes], 1)
    return kit.image('gal_estrellas', c, np.concatenate([a] * len(tintes), 1))


def manta(W=512, H=256):
    """Piel de la manta estelar: vidrio añil con nervios de luz, motas y el arcoíris en el borde de las alas."""
    u, v = rejilla(W, H)
    x = np.abs(u * 2 - 1)
    nube = fbm2_tile(W, H, 4, 5, seed=15)
    base = rgb(0x182A7A) * (1 - x[..., None]) + rgb(0x3C5BE0) * x[..., None]
    base = base * (0.8 + 0.5 * nube[..., None])
    nervio = np.exp(-(((x * 9 + (v - 0.5) * 3) % 1 - 0.5) / 0.10) ** 2) * smoothstep(0.08, 0.25, x)
    c = base + rgb(NUCLEO) * 0.45 * nervio[..., None]
    borde = smoothstep(0.80, 0.94, v)[..., None]
    pal = np.array([rgb(q) for q in BANDAS])
    t = x * 6
    i = np.clip(t.astype(int), 0, 5)
    f = (t - i)[..., None]
    c = c * (1 - borde) + (pal[i] * (1 - f) + pal[i + 1] * f) * 1.1 * borde
    espina = np.exp(-(x / 0.03) ** 2)[..., None]
    c = c * (1 - espina) + rgb(LUZ) * espina
    rng = np.random.default_rng(5)
    for cx, cy, r, k in zip(rng.integers(3, W - 3, 260), rng.integers(3, H - 3, 260), rng.uniform(0.6, 1.8, 260), rng.uniform(0.3, 1, 260)):
        ys, xs = np.mgrid[-3:4, -3:4]
        yy, xx = np.clip(cy + ys, 0, H - 1), np.clip(cx + xs, 0, W - 1)
        c[yy, xx] += (k * np.exp(-(xs ** 2 + ys ** 2) / (r * r)))[..., None]
    a = 0.66 + 0.22 * nervio + 0.35 * borde[..., 0] + 0.4 * espina[..., 0]
    return kit.image('gal_manta', c, a)


# ---------- cielo ----------
def cielo(gal_n, gal_c, nebulosas, tmp, W=2048, H=1024):
    """Cúpula: degradado #060818 a #101738, banda galáctica en diagonal y nebulosas tenues. Sin estrellas: van en malla."""
    w, h = W // 2, H // 2
    p, _ = sphere_dirs(w, h)
    d = p @ np.array(gal_n)
    ang = np.arccos(np.clip(p @ np.array(gal_c), -1, 1))
    sube = smoothstep(-0.5, 0.35, p[:, 2]) * (1 - smoothstep(0.35, 1.0, p[:, 2]) * 0.8)
    col = rgb(0x060818) + (rgb(0x101738) - rgb(0x060818)) * sube[:, None]
    grumo = 0.5 + 0.5 * cosmos.fbm(p * 3.0, 6, seed=71)
    banda = np.exp(-(d / 0.10) ** 2) * (0.45 + 0.9 * grumo) + 0.30 * np.exp(-(d / 0.28) ** 2)
    bulbo = np.exp(-(ang / 0.45) ** 2) * np.exp(-(d / 0.15) ** 2)
    polvo = smoothstep(0.02, 0.40, cosmos.fbm(p * 5.0 + 3.1, 6, seed=72)) * np.exp(-(d / 0.055) ** 2)
    luz = (banda * 0.62 + bulbo * 0.55) * (1 - 0.85 * polvo)
    col += luz[:, None] * (rgb(0x323E70) + (rgb(0x7A6A80) - rgb(0x323E70)) * np.clip(bulbo * 1.6, 0, 1)[:, None])
    tapa = np.zeros(len(p))
    for k, (c, rad, color, fuerza) in enumerate(nebulosas):
        c = np.array(c) / np.linalg.norm(c)
        a = np.arccos(np.clip(p @ c, -1, 1))
        env = np.exp(-(a / rad) ** 2)
        base = cosmos.fbm(p * 3.4 + k * 7.7, 7, seed=80 + k)
        nube = smoothstep(-0.15, 0.55, base + 0.25 * cosmos.fbm(p * 8 + base[:, None] * 1.5, 4, seed=95 + k))
        hilo = smoothstep(0.45, 0.95, cosmos.fbm(p * 7.0 + base[:, None], 5, seed=90 + k, ridged=True))
        v = env * (0.75 * nube + 0.45 * hilo * nube)
        tapa = np.maximum(tapa, v)
        col += v[:, None] * rgb(color) * fuerza
    peso = np.cos(np.pi / 2 - (np.repeat(np.arange(h), w) + 0.5) / h * np.pi)
    print('nebulosas: %.0f %% del cielo' % (100 * (peso * (tapa > 0.12)).sum() / peso.sum()))
    col = col.reshape(h, w, 3)
    up = np.repeat(np.repeat(col, 2, 0), 2, 1)
    up = 0.5 * up + 0.25 * np.roll(up, 1, 1) + 0.25 * np.roll(up, -1, 1)
    up[1:-1] = 0.5 * up[1:-1] + 0.25 * up[:-2] + 0.25 * up[2:]
    # tramado: sin escalones de color en los degradados oscuros
    up += (np.random.default_rng(2).random(up.shape[:2])[..., None] - 0.5) * 2.2 / 255
    return cosmos.make_image('gal_cielo', up, 'PNG')


def gigante(Rm, R, dentro, fuera, alfa, sol, W=1024, H=512):
    """Gigante anillado turquesa y marfil (de tex_saturn): bandas con turbulencia, tormenta, terminador y sombra del anillo."""
    p, lat = sphere_dirs(W, H)
    lon = np.arctan2(p[:, 1], p[:, 0])
    w1 = cosmos.fbm(p * np.array([2.2, 2.2, 9.0]), 6, seed=60)
    w2 = cosmos.fbm(p * np.array([7.0, 7.0, 22.0]) + w1[:, None] * 0.8, 5, seed=61)
    l = np.sin(lat) + 0.045 * w1 + 0.018 * w2
    pal = np.array([rgb(c) for c in (0x1C7F8C, 0xF3E9CF, 0x4FC3C4, 0x2A9AA6, 0xE9D9B4, 0x7FD8D0, 0xF7F0DC, 0x17697C, 0x5CCBC8, 0xD9C08F)])
    x = (l + 1) * 0.5 * 17
    i = np.floor(x).astype(int)
    f = smoothstep(0.30, 0.70, x - i)[:, None]
    c = pal[i % 10] * (1 - f) + pal[(i + 1) % 10] * f
    c *= (0.95 + 0.20 * w2)[:, None]
    # tormentas ovaladas
    for lo, la, rx, ry, tinta in ((-1.9, -0.32, 0.30, 0.11, 0xFFF6E2), (-2.6, 0.30, 0.17, 0.07, 0xF08A3C), (0.8, 0.12, 0.2, 0.08, 0xFFF6E2)):
        dl = (lon - lo + np.pi) % (2 * np.pi) - np.pi
        e = np.hypot(dl / rx, (lat - la) / ry)
        k = (np.exp(-e ** 4) * (0.65 + 0.35 * np.sin(e * 9 + 3 * np.arctan2((lat - la) / ry, dl / rx))))[:, None]
        c = c * (1 - 0.8 * k) + rgb(tinta) * 0.8 * k
    c = c * (1 - 0.45 * smoothstep(0.78, 0.97, np.abs(np.sin(lat))))[:, None]
    nw = p @ Rm.T
    lit = cosmos._lambert(nw, sol, 0.06)
    den = sol @ Rm[:, 2]
    t = -(nw * R @ Rm[:, 2]) / den
    rr = np.linalg.norm(nw * R + t[:, None] * sol, axis=1) / R
    sombra = np.where((t > 0) & (rr > dentro) & (rr < fuera), alfa(rr), 0)
    lit = lit * (1 - 0.82 * sombra)
    out = c * (0.05 + 1.0 * lit[:, None] ** 0.85) + rgb(0x1B4A66) * 0.10 * (1 - lit)[:, None]
    return cosmos.make_image('gal_gigante', out.reshape(H, W, 3), 'PNG')


def anillos(Rm, R, dentro, fuera, sol):
    """Anillos en marfil y turquesa (de tex_rings), con la sombra del planeta."""
    r, a, _ = cosmos.ring_profile(24)
    n = cosmos.vnoise(np.stack([r * 60, np.zeros(1024), np.zeros(1024)], 1), 77)
    t = smoothstep(0.2, 0.9, r + 0.12 * n)[:, None]
    col = rgb(0xF3E6C4) * (1 - t) + rgb(0x8FD9D6) * t
    col = col * (0.9 + 0.14 * n)[:, None]
    nv = 256
    ang = (np.arange(nv) + 0.5) / nv * 2 * np.pi
    A, RR = np.meshgrid(ang, dentro + (fuera - dentro) * r, indexing='ij')
    P = np.stack([np.cos(A) * RR * R, np.sin(A) * RR * R, np.zeros_like(A)], -1).reshape(-1, 3) @ Rm.T
    d2 = (P * P).sum(1) - (P @ sol) ** 2
    luz = 1 - ((P @ sol) < 0) * smoothstep(R * 1.03, R * 0.95, np.sqrt(np.clip(d2, 0, None)))
    out = col[None] * (0.05 + 0.95 * luz.reshape(nv, -1, 1))
    img = cosmos.make_image('gal_anillos', np.concatenate([out, np.broadcast_to(a[None, :, None], (nv, 1024, 1))], 2)[:, ::2], 'PNG')
    return img, lambda q: np.interp((q - dentro) / (fuera - dentro), r, a)


def halo(sol2, N=256, r0=0.62):
    """Halo del gigante, visto de cara: fino, y más vivo por el lado del sol."""
    u, v = rejilla(N, N)
    x, y = u * 2 - 1, v * 2 - 1
    r = np.hypot(x, y)
    lado = 0.5 + 0.5 * (x * sol2[0] + y * sol2[1]) / np.maximum(r, 1e-6)
    a = np.exp(-np.clip(r - r0, 0, None) / 0.085) * smoothstep(1.0, 0.75, r) * (0.10 + 0.75 * lado ** 1.5)
    return kit.image('gal_halo', np.ones((N, N, 3)) * rgb(0x7FEFF0), a)


def luna(Rm, sol, W=512, H=256):
    """Luna malva con mares y cráteres."""
    p, _ = sphere_dirs(W, H)
    f = cosmos.fbm(p * 2.2, 6, seed=31)
    g = 0.62 + 0.24 * f + 0.10 * cosmos.fbm(p * 14, 4, seed=32)
    g -= 0.16 * smoothstep(0.05, 0.3, cosmos.fbm(p * 1.4 + 4, 4, seed=33))
    rng = np.random.default_rng(12)
    for _ in range(70):
        c = rng.normal(size=3)
        c /= np.linalg.norm(c)
        rad = 0.03 + 0.17 * rng.random() ** 3
        e = np.arccos(np.clip(p @ c, -1, 1)) / rad
        g += 0.13 * np.exp(-((e - 1) / 0.16) ** 2) - 0.10 * np.exp(-e ** 4)
    lit = cosmos._lambert(p @ Rm.T, sol, 0.03)
    c = (rgb(0xC9BEDC) * g[:, None]) * (0.05 + 1.15 * lit[:, None])
    return cosmos.make_image('gal_luna', c.reshape(H, W, 3), 'PNG')


def galaxia(N=1024):
    """La galaxia espiral que se ve muy por debajo de la cinta."""
    u, v = rejilla(N, N)
    x, y = u * 2 - 1, v * 2 - 1
    r = np.hypot(x, y) + 1e-6
    th = np.arctan2(y, x)
    q = np.stack([x.ravel() * 5, y.ravel() * 5, np.zeros(N * N)], 1)
    n = cosmos.fbm(q, 6, seed=51).reshape(N, N)
    n2 = cosmos.fbm(q * 3.1, 5, seed=52).reshape(N, N)
    fase = 2 * th - 6.2 * np.log(r + 0.05) + 0.9 * n
    brazo = np.exp(-((1 - np.cos(fase)) / 0.55)) + 0.35 * np.exp(-((1 - np.cos(fase + 2.4)) / 0.35))
    cae = np.exp(-(r / 0.42) ** 1.7) * smoothstep(1.0, 0.7, r)
    polvo = np.exp(-((1 - np.cos(fase + 0.75)) / 0.10)) * smoothstep(0.08, 0.2, r)
    disco = (0.18 + brazo * (0.75 + 0.7 * n2)) * cae * (1 - 0.7 * polvo)
    nuc = np.exp(-(r / 0.085) ** 1.3)
    t = np.clip(r * 1.6, 0, 1)[..., None]
    c = (rgb(0xFFE9C4) * (1 - t) + rgb(0x6C8CFF) * t) * np.clip(disco * 0.62, 0, 0.7)[..., None]
    rosa = np.clip(brazo * smoothstep(0.25, 0.55, n2), 0, 1) * cae
    c += rosa[..., None] * rgb(0xE8456B) * 0.30 + nuc[..., None] * rgb(0xFFF2D8) * 0.55
    rng = np.random.default_rng(6)
    est = (rng.random((N, N)) < 0.035 * np.clip(disco, 0, 1)) * rng.random((N, N))
    c += est[..., None] * 0.6
    a = np.clip(c.max(2) * 1.25, 0, 1) * smoothstep(1.0, 0.8, r)
    k = np.maximum(c.max(2, keepdims=True), 1e-3)
    return kit.image('gal_espiral', np.clip(c / k, 0, 1), a * 0.9)
