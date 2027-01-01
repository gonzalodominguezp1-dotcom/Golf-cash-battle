# Atlas de rótulos, público, fachadas y pantallas del Circuito de Montmeló: una textura con recorte y otra pequeña con lo que
# brilla. Usa las piezas de ../nurburgring/atlas.py y rellena su REG (de ahí salen las uv). Textos en español y publicidad solo
# de Golf Cash Battle (../nurburgring/publi.py): ni patrocinadores, ni escuderías, ni banderas de equipos.
import math
import os
import random

from PIL import Image, ImageDraw

import atlas as A
from atlas import N, REG, fuente, persona, rgb, texto
from publi import anuncio

# la fuente de atlas.py es una ruta de Linux: la primera que exista
A.F_BOLD = next((f for f in ('C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/verdanab.ttf', A.F_BOLD) if os.path.exists(f)), A.F_BOLD)

ROJO, OCRE, BLANCO, NEGRO = 0xc8201a, 0xe8a92c, 0xf4f4f0, 0x16181b
PUESTOS = [('BOCADILLOS', ROJO, 0xffffff), ('HORCHATA', 0xfff2d8, 0x7a4a1c), ('ZUMOS', 0xe0702a, 0xffffff), ('TIENDA', NEGRO, 0xf2c94c),
           ('GORRAS', 0x1f6fd6, 0xffffff), ('AGUA FRESCA', 0x35b6c9, 0xffffff), ('CAFETERÍA', 0x5a3a24, 0xffe8c0), ('PUNTO INFO', 0x2f8f4e, 0xffffff)]
PANCARTAS = [('¡AÚPA MONTMELÓ!', BLANCO, ROJO), ('FRENA EN LA CHICANE', 0xf2c94c, NEGRO), ('PEÑA CURVA 3', ROJO, 0xffffff), ('¡A FONDO EN LA RECTA!', 0x1b4fa8, 0xffffff)]
TRIBUNAS = ['G', 'B', 'C', 'H', 'I', 'N', 'S', 'L', 'M', 'A', 'T1', 'F', 'E', 'K', 'J', 'V']


def pinta():
    REG.clear()
    im, luz = Image.new('RGBA', (N, N), (0, 0, 0, 0)), Image.new('RGB', (N, N), (0, 0, 0))
    d, e = ImageDraw.Draw(im), ImageDraw.Draw(luz)
    rng = random.Random(27)

    def reg(n, x, y, w, h, brillo=0, fondo=None):
        REG[n] = (x, y, w, h)
        if brillo:
            e.rectangle([x, y, x + w - 1, y + h - 1], fill=(brillo,) * 3)
        if fondo is not None:
            d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(fondo))
        return x, y, w, h

    # público sentado (3 tiras de 36) y gente de pie (24)
    for s in range(3):
        x, y, w, h = reg(f'grada{s}', 0, s * 72, N, 72, 30)
        for i in range(36):
            if rng.random() < 0.95:
                persona(d, rng, 14 + i * 28.4 + rng.randint(-3, 3), y + h, 60 + rng.randint(-3, 3), False)
    x, y, w, h = reg('gente', 0, 216, N, 84, 24)
    for i in range(24):
        if i % 6 != 5:
            persona(d, rng, 21 + i * 42.6 + rng.randint(-8, 8), y + h, 76 + rng.randint(-6, 5), True)
    for i in range(8):
        x, y, w, h = reg(f'marca{i}', (i % 4) * 256, 300 + (i // 4) * 56, 256, 56, 30)
        im.paste(anuncio(w, h, i, fuente), (x, y))
    # rótulos grandes
    x, y, w, h = reg('montmelo', 0, 412, 640, 72, 50, ROJO)
    d.rectangle([x, y + h - 9, x + w - 1, y + h - 1], fill=rgb(BLANCO))
    for a in range(0, w, 24):
        d.rectangle([x + a, y + h - 9, x + a + 11, y + h - 1], fill=rgb(NEGRO))
    texto(d, (x + 8, y + 2, w - 16, h - 12), 'CIRCUITO DE MONTMELÓ', 0xffffff, 0.04)
    x, y, w, h = reg('corto', 640, 412, 192, 72, 50, BLANCO)
    d.rectangle([x, y, x + w - 1, y + 7], fill=rgb(ROJO)), d.rectangle([x, y + h - 8, x + w - 1, y + h - 1], fill=rgb(ROJO))
    texto(d, (x + 4, y + 8, w - 8, h - 16), 'MONTMELÓ', ROJO, 0.04)
    x, y, w, h = reg('turbo', 832, 412, 192, 72, 70, 0x0f3a8a)
    d.rectangle([x + 3, y + 3, x + w - 4, y + h - 4], outline=rgb(0x7fe0ff), width=4)
    texto(d, (x + 6, y + 4, w - 12, h - 8), 'TURBO', 0xffffff)
    # número de las 16 curvas: negro sobre blanco con esquina roja
    for i in range(16):
        x, y, w, h = reg(f'curva{i + 1}', i * 64, 484, 64, 64, 46, BLANCO)
        d.rectangle([x + 2, y + 2, x + w - 3, y + h - 3], outline=rgb(NEGRO), width=3)
        d.polygon([(x + 2, y + 2), (x + 20, y + 2), (x + 2, y + 20)], fill=rgb(ROJO))
        texto(d, (x + 8, y + 9, w - 16, h - 16), str(i + 1), 0x111111, 0.03)
    # pantallas gigantes
    x, y, w, h = reg('pantalla0', 0, 548, 256, 144, 95, 0x141820)
    d.rectangle([x, y, x + w - 1, y + 24], fill=rgb(ROJO))
    texto(d, (x, y + 1, w, 23), 'MEJORES VUELTAS', 0xffffff)
    for i, (n, t) in enumerate([('BOGEY', '0:39.2'), ('EAGLE', '0:39.8'), ('PUTTER', '0:40.5'), ('BIRDIE', '0:41.1'), ('WEDGE', '0:42.7')]):
        yy = y + 30 + i * 22
        d.rectangle([x + 6, yy, x + 24, yy + 17], fill=rgb([0xf2c94c, 0xc8ccd2, 0xc07a3a, 0x3a4250, 0x3a4250][i]))
        texto(d, (x + 6, yy, 18, 17), str(i + 1), 0x111111 if i < 3 else 0xffffff)
        d.text((x + 34, yy), n, font=fuente(16), fill=rgb(0xffffff)), d.text((x + 186, yy), t, font=fuente(16), fill=rgb(0x9ff0b0))
    x, y, w, h = reg('pantalla1', 256, 548, 256, 144, 95)  # la carrera en directo: la recta, la tribuna y dos bolas
    for i in range(h):
        d.line([x, y + i, x + w - 1, y + i], fill=(120 + i, 180 + i // 2, 235, 255) if i < 58 else (132, 150, 70, 255))
    d.polygon([(x, y + 30), (x + 100, y + 52), (x + 100, y + 62), (x, y + 92)], fill=rgb(0xe8e6e0)), d.polygon([(x, y + 44), (x + 100, y + 55), (x + 100, y + 60), (x, y + 76)], fill=rgb(ROJO))
    d.polygon([(x + 108, y + 58), (x + 140, y + 58), (x + 250, y + h), (x + 10, y + h)], fill=rgb(0x3a3c42))
    for k in range(7):
        q = k * k * 1.7
        d.polygon([(x + 140 + q * 1.28, y + 58 + q), (x + 143 + q * 1.4, y + 58 + q), (x + 150 + q * 1.5, y + 64 + q * 1.15), (x + 146 + q * 1.4, y + 64 + q * 1.15)], fill=rgb(ROJO if k % 2 else 0xffffff))
    for cx, cy, r, c in ((98, 112, 22, 0xffffff), (150, 88, 13, 0xf2c94c), (124, 70, 6, 0x35b6c9)):
        d.ellipse([x + cx - r, y + cy - r, x + cx + r, y + cy + r], fill=rgb(c), outline=rgb(0x33353c))
    d.rectangle([x + 8, y + 8, x + 92, y + 26], fill=rgb(ROJO)), texto(d, (x + 8, y + 8, 84, 18), 'EN DIRECTO', 0xffffff)
    # naves industriales: chapa clara con muelles de carga (2), fachada de la masía y cristalera de la torre
    for i, c in enumerate((0xe6e8ea, 0xd6dade)):
        x, y, w, h = reg(f'nave{i}', 512 + i * 128, 548, 128, 72, 0, c)
        for a in range(0, 128, 8):
            d.line([x + a, y, x + a, y + h - 1], fill=(206, 210, 214, 255))
        d.rectangle([x, y + 8, x + w - 1, y + 17], fill=rgb([0x3a6ea8, 0xc8743a][i]))
        for a in (8, 48, 88):
            d.rectangle([x + a, y + 36, x + a + 30, y + h - 1], fill=rgb(0x6a727a)), d.rectangle([x + a + 3, y + 39, x + a + 27, y + h - 1], fill=rgb(0x8d959c))
            for b in range(44, 72, 6):
                d.line([x + a + 3, y + b, x + a + 27, y + b], fill=rgb(0x747c84))
        for a in range(6, 120, 20):
            d.rectangle([x + a, y + 22, x + a + 12, y + 29], fill=rgb(0x4a6274))
    x, y, w, h = reg('masia', 768, 548, 128, 96, 0, 0xe2c49a)
    for _ in range(150):
        a, b, t = rng.randint(0, 120), rng.randint(0, 90), rng.randint(-14, 14)
        d.rectangle([x + a, y + b, x + a + rng.randint(3, 7), y + b + rng.randint(2, 4)], fill=(212 + t, 180 + t, 136 + t, 255))
    for a in (12, 54, 96):
        d.rectangle([x + a - 2, y + 14, x + a + 22, y + 42], fill=rgb(0xcdb48c)), d.rectangle([x + a, y + 16, x + a + 20, y + 40], fill=rgb(0x3c4a50))
        for g in (a - 6, a + 20):
            d.rectangle([x + g, y + 16, x + g + 6, y + 40], fill=rgb(0x3f6a4c))
    for a in (12, 96):
        d.rectangle([x + a, y + 56, x + a + 20, y + 78], fill=rgb(0xffcf7a)), e.rectangle([x + a, y + 56, x + a + 20, y + 78], fill=(150, 104, 46))
    d.pieslice([x + 46, y + 50, x + 82, y + 86], 180, 360, fill=rgb(0x5a3a24)), d.rectangle([x + 46, y + 68, x + 82, y + 95], fill=rgb(0x5a3a24))
    d.arc([x + 42, y + 46, x + 86, y + 90], 180, 360, fill=rgb(0xb89a70), width=5)
    x, y, w, h = reg('cristal', 896, 548, 128, 64, 0, 0x2f4456)
    for a in range(8):
        d.rectangle([x + a * 16 + 1, y + 3, x + a * 16 + 14, y + 60], fill=rgb([0x4a6a80, 0x587c94, 0x40596c][a % 3]))
        d.polygon([(x + a * 16 + 1, y + 30), (x + a * 16 + 14, y + 8), (x + a * 16 + 14, y + 16), (x + a * 16 + 1, y + 38)], fill=rgb(0x9cc0d4))
    e.rectangle([x, y, x + w - 1, y + h - 1], fill=(26, 30, 32))
    # letras de las tribunas
    for i, t in enumerate(TRIBUNAS):
        x, y, w, h = reg(f'trib_{t}', 512 + (i % 8) * 32, 620 + (i // 8) * 32, 32, 32, 40, 0xf2c94c if i % 2 else ROJO)
        texto(d, (x + 3, y + 3, w - 6, h - 6), t, NEGRO if i % 2 else 0xffffff, 0.02)
    x, y, w, h = reg('tribppal', 768, 644, 192, 32, 40, NEGRO)
    texto(d, (x + 2, y + 2, w - 4, h - 4), 'TRIBUNA PRINCIPAL', 0xf2c94c, 0.03)
    reg('blanco', 976, 628, 32, 32, 0, 0xffffff)
    # garajes de boxes (3) y tráileres (3)
    for i, c in enumerate((ROJO, 0x1b4fa8, OCRE)):
        x, y, w, h = reg(f'garaje{i}', i * 128, 692, 128, 96, 0, 0xf2f1ec)
        im.paste(anuncio(122, 18, i, fuente, logo=False), (x + 3, y + 2))
        q = [x + 7, y + 24, x + w - 8, y + h - 1]
        d.rectangle(q, fill=rgb(0x33373e)), e.rectangle(q, fill=(30, 28, 24))
        d.rectangle([q[0], q[1], q[2], q[1] + 4], fill=rgb(0xffffff)), e.rectangle([q[0], q[1], q[2], q[1] + 4], fill=(240, 240, 230))
        d.rectangle([x + 9, y + 34, x + 26, y + h - 2], fill=rgb(0x5c646e)), d.rectangle([x + w - 27, y + 34, x + w - 10, y + h - 2], fill=rgb(c))
        for b in (44, 56, 68, 80):
            d.line([x + 9, y + b, x + 26, y + b], fill=rgb(0x3a4048), width=2), d.line([x + w - 27, y + b, x + w - 10, y + b], fill=rgb(0xffffff), width=1)
        d.ellipse([x + 44, y + 52, x + 84, y + 92], fill=rgb(0xf4f4f0), outline=rgb(0xb0b4b8), width=2)  # la bola en su box
        for a, b in ((56, 62), (68, 62), (62, 72), (74, 72), (54, 76), (66, 82)):
            d.ellipse([x + a - 2, y + b - 2, x + a + 2, y + b + 2], fill=rgb(0xc8ccd0))
        for a in (36, 92):  # mecánicos
            d.rectangle([x + a - 4, y + 66, x + a + 4, y + h - 2], fill=rgb(c)), d.ellipse([x + a - 4, y + 56, x + a + 4, y + 65], fill=rgb(0xe0a880))
    for i in range(3):
        x, y, w, h = reg(f'camion{i}', 384 + i * 213, 692, 213, 48, 20)
        im.paste(anuncio(w, h, (0, 6, 2)[i], fuente), (x, y))
    # bus lanzadera, ventanas del edificio de boxes, chapa de tribuna vista por detrás
    x, y, w, h = reg('bus', 384, 740, 213, 48, 0, BLANCO)
    d.rectangle([x, y + 34, x + w - 1, y + h - 1], fill=rgb(ROJO))
    for a in range(7):
        q = [x + 6 + a * 29, y + 6, x + 30 + a * 29, y + 25]
        d.rectangle(q, fill=rgb(0x33465c)), e.rectangle(q, fill=(40, 34, 24))
    texto(d, (x + 30, y + 34, 150, 14), 'LANZADERA', 0xffffff, 0.02)
    x, y, w, h = reg('ventanas', 597, 740, 256, 48, 0, 0xf4f4f0)
    for a in range(8):
        q = [x + 2 + a * 32, y + 6, x + 29 + a * 32, y + 41]
        on = rng.random() < 0.4
        d.rectangle(q, fill=rgb(0xf0c888 if on else 0x46627a)), e.rectangle(q, fill=(150, 104, 50) if on else (10, 14, 18))
        d.line([q[0], q[1] + 14, q[2], q[1]], fill=rgb(0xfff2d0 if on else 0x9cc0d4), width=3)
    x, y, w, h = reg('andamio', 853, 740, 171, 48, 0, 0x3a3f46)
    for a in range(0, 171, 19):
        d.line([x + a, y, x + a, y + h - 1], fill=rgb(0x8a9098), width=2)
        d.line([x + a, y + h - 1, x + min(170, a + 19), y], fill=rgb(0x6a7078), width=1), d.line([x + a, y, x + min(170, a + 19), y + h - 1], fill=rgb(0x6a7078), width=1)
    for b in (0, 24, 47):
        d.line([x, y + b, x + w - 1, y + b], fill=rgb(0x8a9098), width=2)
    # teja (se tiñe con el color del vértice) y bandera a cuadros
    x, y, w, h = reg('teja', 0, 788, 128, 48, 0, 0xffffff)
    for b in range(4):
        for a in range(16):
            for k in range(8):
                v = int(255 * (0.62 + 0.38 * math.sin((k + 0.5) / 8 * math.pi)))
                d.line([x + a * 8 + k, y + b * 12, x + a * 8 + k, y + b * 12 + 9], fill=(v, v, v, 255))
            d.line([x + a * 8, y + b * 12 + 10, x + a * 8 + 7, y + b * 12 + 10], fill=(120, 120, 120, 255), width=2)
    x, y, w, h = reg('cuadros', 128, 788, 72, 48, 30)
    for a in range(6):
        for b in range(4):
            d.rectangle([x + a * 12, y + b * 12, x + a * 12 + 11, y + b * 12 + 11], fill=rgb(BLANCO if (a + b) % 2 else 0x111111))
    x, y, w, h = reg('cruz', 208, 788, 48, 48, 50, BLANCO)
    d.rectangle([x + 18, y + 6, x + 29, y + 41], fill=rgb(0x2f8f4e)), d.rectangle([x + 6, y + 18, x + 41, y + 29], fill=rgb(0x2f8f4e))
    for i, (t, f, c) in enumerate(PUESTOS):
        x, y, w, h = reg(f'puesto{i}', 512 + (i % 4) * 128, 788 + (i // 4) * 40, 128, 40, 60, f)
        d.rectangle([x + 2, y + 2, x + w - 3, y + h - 3], outline=rgb(c), width=2), texto(d, (x + 4, y + 3, w - 8, h - 6), t, c)
    # banderolas de dos colores (ni países ni equipos) y luces
    for i, (a, b) in enumerate([(ROJO, BLANCO), (OCRE, ROJO), (0x1f6fd6, BLANCO), (0x2f8f4e, 0xf2c94c)]):
        x, y, w, h = reg(f'bandera{i}', 260 + i * 62, 788, 60, 40, 30, a)
        d.polygon([(x, y + h - 1), (x + w - 1, y), (x + w - 1, y + h - 1)], fill=rgb(b))
    for i, c in enumerate([0xfff0c4, 0xff3a24, 0x54e07a, 0x4aa8ff, 0xffc23a, 0xff7ad0]):
        x, y, w, h = reg(f'luz{i}', i * 40, 876, 40, 40, 0, c)
        e.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(c)[:3])
    for i, (t, f, c) in enumerate(PANCARTAS):
        x, y, w, h = reg(f'pancarta{i}', 512 + (i % 2) * 256, 868 + (i // 2) * 44, 256, 44, 30, f)
        texto(d, (x + 4, y, w - 8, h), t, c)
    # panel de la carretera
    x, y, w, h = reg('panel', 256, 840, 192, 76, 40, 0x1457b0)
    d.rounded_rectangle([x + 3, y + 3, x + w - 4, y + h - 4], 6, outline=rgb(0xffffff), width=3)
    texto(d, (x + 10, y + 8, 172, 32), 'MONTMELÓ', 0xffffff, 0.02), texto(d, (x + 10, y + 42, 172, 24), 'CIRCUITO 1 km', 0xf2c94c, 0.02)
    # neumáticos (3 bandas) y su tapa
    for i, b in enumerate((0x2c2e33, ROJO, BLANCO)):
        x, y, w, h = reg(f'rueda{i}', i * 48, 920, 48, 96)
        for k in range(3):
            for yy in range(32):
                v = int(20 + 46 * math.sin((yy + 0.5) / 32 * math.pi) ** 1.5)
                d.line([x, y + k * 32 + yy, x + w - 1, y + k * 32 + yy], fill=(v, v, v + 4, 255))
            if k != 1 or i == 0:
                d.rectangle([x, y + k * 32 + 9, x + w - 1, y + k * 32 + 22], fill=rgb(b))
    x, y, w, h = reg('rueda_tapa', 144, 920, 96, 96, 0, 0x2c2e33)
    d.ellipse([x + 8, y + 8, x + 87, y + 87], fill=rgb(0x3c3f45)), d.ellipse([x + 26, y + 26, x + 69, y + 69], fill=rgb(0x0c0c0e))
    # lona larga del anfiteatro
    x, y, w, h = reg('estadio', 256, 960, 512, 56, 40, 0xf2c94c)
    texto(d, (x + 8, y + 3, w - 16, h - 6), 'ESTADIO DE MONTMELÓ', ROJO, 0.03)
    return A.acaba(im, luz, list(range(0, 300)))


if __name__ == '__main__':
    import sys
    a, b = pinta()
    f = Image.new('RGB', a.size, (90, 130, 90))
    f.paste(a, (0, 0), a)
    f.save(sys.argv[1]), b.save(sys.argv[2])
