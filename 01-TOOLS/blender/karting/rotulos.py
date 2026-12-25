# Atlas de rótulos, público, fachadas y pantallas del circuito Ángel Burgueño: una textura con recorte y otra pequeña con lo
# que brilla. Usa las piezas de ../nurburgring/atlas.py y rellena su REG (de ahí salen las uv). Todas las marcas son inventadas.
import math
import random

from PIL import Image, ImageDraw

import atlas as A
from atlas import N, REG, fuente, persona, rgb, texto

MARCAS = [  # (texto, fondo, letra, detalle)
    ('CHURROGÁS', 0xe0702a, 0xffffff, 0x5a2a10), ('SIESTA COLA', 0xc0281e, 0xfff2c4, 0xf2c94c),
    ('OLIVAR 18', 0x55702c, 0xfff2c4, 0xc9d46a), ('BURGUEÑO', 0xf2c94c, 0x7a1a14, 0xc0281e),
    ('RUEDALOCA', 0x16181b, 0xf2c94c, 0xc0281e), ('GAZPACHO GT', 0x2f8f4e, 0xffffff, 0xd8261c),
    ('BOLA Y OLÉ', 0xf4f4f0, 0xc0281e, 0x1f6fd6), ('KARTING', 0x1b4fa8, 0xffffff, 0xf2c94c),
]
PUESTOS = [('CHURROS', 0xd8261c, 0xffffff), ('PAELLA', 0xf2c94c, 0x7a1a14), ('HELADOS', 0xe86a9a, 0xffffff), ('TÓMBOLA', 0xe0702a, 0xffffff),
           ('BOCATAS', 0x1f6fd6, 0xffffff), ('LIMONADA', 0x2f8f4e, 0xffffff), ('TAQUILLA', 0x1f6fd6, 0xfff2c4), ('MIEL', 0x8a5a34, 0xffe8c0)]


def pinta():
    REG.clear()
    im, luz = Image.new('RGBA', (N, N), (0, 0, 0, 0)), Image.new('RGB', (N, N), (0, 0, 0))
    d, e = ImageDraw.Draw(im), ImageDraw.Draw(luz)
    rng = random.Random(9)

    def reg(n, x, y, w, h, brillo=0, fondo=None):
        REG[n] = (x, y, w, h)
        if brillo:
            e.rectangle([x, y, x + w - 1, y + h - 1], fill=(brillo,) * 3)
        if fondo is not None:
            d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(fondo))
        return x, y, w, h

    # público: tres tiras de tendido (sin zócalo: los asientos son de verdad) y una de gente de pie
    for s in range(3):
        x, y, w, h = reg(f'grada{s}', 0, s * 72, N, 72, 46)
        for i in range(32):
            if i % 4 != 3 or rng.random() < 0.8:
                persona(d, rng, 16 + i * 32 + rng.randint(-3, 3), y + h, 62 + rng.randint(-3, 3), False)
        # sombrillas de mano y banderines en algunas manos
        for i in range(3, 32, 9):
            cx, cy = x + 16 + i * 32, y + 13
            d.pieslice([cx - 15, cy - 11, cx + 15, cy + 15], 180, 360, fill=rgb(rng.choice([0xd8261c, 0xf2c94c, 0xf4f4f0])))
    x, y, w, h = reg('gente', 0, 216, N, 84, 34)
    for i in range(24):
        if i % 6 != 5:
            persona(d, rng, 21 + i * 42.6 + rng.randint(-8, 8), y + h, 76 + rng.randint(-6, 5), True)
    # vallas
    for i, (t, f, c, k) in enumerate(MARCAS):
        x, y, w, h = reg(f'marca{i}', (i % 4) * 256, 300 + (i // 4) * 56, 256, 56, 40)
        q = Image.new('RGBA', (w, h), rgb(f))
        dq = ImageDraw.Draw(q)
        dq.ellipse([-24, 4, 22, h - 5], fill=rgb(k)), dq.ellipse([w - 23, 4, w + 23, h - 5], fill=rgb(k))
        dq.rectangle([0, 0, w, 4], fill=rgb(k)), dq.rectangle([0, h - 5, w, h], fill=rgb(k))
        texto(dq, (26, 4, w - 52, h - 8), t, c, 0.04)
        im.paste(q, (x, y))
    # rótulos grandes
    x, y, w, h = reg('burgueno', 0, 412, 640, 72, 70, 0x9a1f16)
    d.rectangle([x + 4, y + 4, x + w - 5, y + h - 5], outline=rgb(0xf2c94c), width=4)
    texto(d, (x + 8, y + 6, w - 16, h - 12), 'CIRCUITO ÁNGEL BURGUEÑO', 0xfff2c4, 0.05)
    x, y, w, h = reg('karting', 640, 412, 192, 72, 90, 0xa8231a)
    texto(d, (x + 4, y + 2, w - 8, h - 4), 'KARTING', 0xfff2c4, 0.06)
    x, y, w, h = reg('turbo', 832, 412, 192, 72, 70, 0x0f3a8a)
    d.rectangle([x + 3, y + 3, x + w - 4, y + h - 4], outline=rgb(0x7fe0ff), width=4)
    texto(d, (x + 6, y + 4, w - 12, h - 8), 'TURBO', 0xffffff)
    # números de los turbos (azulejo pintado: marco azul con flores) y bandera a cuadros
    for i in range(9):
        x, y, w, h = reg(f'num{i + 1}', i * 64, 484, 64, 64, 60, 0xfbf6ea)
        d.rectangle([x + 2, y + 2, x + w - 3, y + h - 3], outline=rgb(0x1b4fa8), width=5)
        for a in (0, 1):
            for b in (0, 1):
                d.ellipse([x + a * 50 + 1, y + b * 50 + 1, x + a * 50 + 12, y + b * 50 + 12], fill=rgb(0xf2c94c), outline=rgb(0x1b4fa8), width=2)
        texto(d, (x + 9, y + 9, w - 18, h - 18), str(i + 1), 0x9a1f16, 0.02)
    x, y, w, h = reg('cuadros', 576, 484, 64, 64, 40)
    for a in range(8):
        for b in range(8):
            d.rectangle([x + a * 8, y + b * 8, x + a * 8 + 7, y + b * 8 + 7], fill=rgb(0xf4f4f0 if (a + b) % 2 else 0x111111))
    # panel de autovía
    x, y, w, h = reg('panel', 640, 484, 192, 64, 60, 0x1457b0)
    d.rounded_rectangle([x + 3, y + 3, x + w - 4, y + h - 4], 6, outline=rgb(0xffffff), width=3)
    texto(d, (x + 10, y + 7, 128, 26), 'BURGUEÑO', 0xffffff, 0.02), texto(d, (x + 10, y + 34, 128, 22), 'KARTING 1 km', 0xf2c94c, 0.02)
    d.polygon([(x + 162, y + 10), (x + 178, y + 28), (x + 168, y + 28), (x + 168, y + 54), (x + 156, y + 54), (x + 156, y + 28), (x + 146, y + 28)], fill=rgb(0xffffff))
    x, y, w, h = reg('azulejo', 832, 484, 192, 32, 14, 0xf4f0e4)
    for a in range(12):
        cx = x + a * 16 + 8
        d.rectangle([cx - 8, y, cx + 7, y + 31], outline=rgb(0x1b4fa8))
        for b in (8, 24):
            d.polygon([(cx, y + b - 7), (cx + 7, y + b), (cx, y + b + 7), (cx - 7, y + b)], fill=rgb([0x1b4fa8, 0xe0a02a][(a + b // 16) % 2]))
            d.ellipse([cx - 2, y + b - 2, cx + 2, y + b + 2], fill=rgb(0xf4f0e4))
    x, y, w, h = reg('avion', 832, 516, 192, 32, 60, 0xfff2c4)
    texto(d, (x + 2, y + 1, w - 4, 30), '¡OLÉ, BURGUEÑO!', 0xc0281e, 0.02)
    # pantallas
    x, y, w, h = reg('pantalla0', 0, 548, 256, 144, 95, 0x2a0d10)
    d.rectangle([x, y, x + w - 1, y + 24], fill=rgb(0xc0281e))
    texto(d, (x, y + 1, w, 23), 'MEJORES VUELTAS', 0xfff2c4)
    for i, (n, t) in enumerate([('ÁNGEL', '0:58.2'), ('BOGEY', '0:58.9'), ('BIRDIE', '0:59.4'), ('EL RUBIO', '1:00.1'), ('PUTTER', '1:01.7')]):
        yy = y + 30 + i * 22
        d.rectangle([x + 6, yy, x + 24, yy + 17], fill=rgb([0xf2c94c, 0xc8ccd2, 0xc07a3a, 0x5c3333, 0x5c3333][i]))
        texto(d, (x + 6, yy, 18, 17), str(i + 1), 0x111111 if i < 3 else 0xffffff)
        d.text((x + 34, yy), n, font=fuente(16), fill=rgb(0xffffff)), d.text((x + 170, yy), t, font=fuente(16), fill=rgb(0xf2c94c))
    x, y, w, h = reg('pantalla1', 256, 548, 256, 144, 95)
    for i in range(h):
        d.line([x, y + i, x + w - 1, y + i], fill=(255, 190 - i, 90 + i // 3, 255) if i < 58 else (196, 160, 80, 255))
    d.polygon([(x + 100, y + 58), (x + 140, y + 58), (x + 256, y + h), (x, y + h)], fill=rgb(0x33353c))
    for cx, cy, r, c in ((86, 106, 24, 0xffffff), (160, 84, 14, 0x35b6c9), (118, 68, 7, 0xe86a9a)):
        d.ellipse([x + cx - r, y + cy - r, x + cx + r, y + cy + r], fill=rgb(c), outline=rgb(0x33353c))
    d.polygon([(x + 200, y + 58), (x + 206, y + 26), (x + 216, y + 26), (x + 222, y + 58)], fill=rgb(0xf4f0e4))  # un molino al fondo
    for a in range(4):
        t = a * math.pi / 2 + 0.5
        d.line([x + 211, y + 28, x + 211 + 24 * math.cos(t), y + 28 + 24 * math.sin(t)], fill=rgb(0x5a3a24), width=4)
    d.rectangle([x + 8, y + 8, x + 92, y + 26], fill=rgb(0xc0281e)), texto(d, (x + 8, y + 8, 84, 18), 'EN DIRECTO', 0xffffff)
    # pintadas en el asfalto
    for i, (t, c, o) in enumerate([('¡A FONDO!', 0xf2c94c, 0xc0281e), ('¡OLÉ!', 0xe0702a, 0xf4f4f0), ('BURGUEÑO', 0xf4f4f0, 0xc0281e), ('¡DALE!', 0x35b6c9, 0xf4f4f0)]):
        x, y, w, h = reg(f'graffiti{i}', 512 + (i % 2) * 256, 548 + (i // 2) * 72, 256, 72)
        d.text((x + 128, y + 36), t, font=fuente(38 if len(t) > 7 else 46), fill=rgb(c), anchor='mm', stroke_width=6, stroke_fill=rgb(o))
    # fachadas encaladas (3), garajes (3) y camiones (3)
    for i, (puerta, zocalo) in enumerate(((0x1b4fa8, 0x1b4fa8), (0x2f6a3a, 0xd9a03a), (0x6a3a20, 0xb5583a))):
        x, y, w, h = reg(f'casa{i}', i * 128, 692, 128, 96, 0, 0xf8f3e8)
        d.rectangle([x, y + 80, x + w - 1, y + h - 1], fill=rgb(zocalo))
        d.rectangle([x, y, x + w - 1, y + 3], fill=rgb(0xd8cdb8))
        for a in (10, 88):
            d.rectangle([x + a - 3, y + 10, x + a + 33, y + 42], fill=rgb(zocalo))
            on = (a > 50) == (i % 2 == 0)
            d.rectangle([x + a, y + 13, x + a + 30, y + 39], fill=rgb(0xffcf7a if on else 0x3c4a56))
            if on:
                e.rectangle([x + a, y + 13, x + a + 30, y + 39], fill=(170, 116, 52))
            for b in range(6, 30, 6):
                d.line([x + a + b, y + 13, x + a + b, y + 39], fill=rgb(0x2a2d33), width=1)
            d.rectangle([x + a - 4, y + 42, x + a + 34, y + 46], fill=rgb(0xb5583a))  # macetas con geranios
            for b in range(-2, 34, 5):
                d.ellipse([x + a + b - 3, y + 36 + rng.randint(0, 3), x + a + b + 4, y + 43], fill=rgb(rng.choice([0xd8261c, 0xe86a9a, 0x3f7a34, 0x3f7a34])))
        d.rectangle([x + 48, y + 48, x + 80, y + 95], fill=rgb(puerta)), d.pieslice([x + 48, y + 34, x + 80, y + 64], 180, 360, fill=rgb(puerta))
        d.arc([x + 45, y + 31, x + 83, y + 67], 180, 360, fill=rgb(zocalo), width=4)
        d.line([x + 64, y + 36, x + 64, y + 95], fill=rgb(0x1c1410), width=2)
        d.rectangle([x + 100, y + 56, x + 116, y + 70], fill=rgb(0xf4f0e4), outline=rgb(0x1b4fa8), width=2)
    for i, (a, b, t) in enumerate(((0xc0281e, 0xfff2c4, 'CHURROGÁS'), (0x1b4fa8, 0xf2c94c, 'RUEDALOCA'), (0x55702c, 0xfff2c4, 'OLIVAR 18'))):
        x, y, w, h = reg(f'garaje{i}', 384 + i * 96, 692, 96, 96, 0, 0xf4ede0)
        d.rectangle([x + 3, y + 3, x + w - 4, y + 19], fill=rgb(a)), texto(d, (x + 3, y + 3, 90, 17), t, b)
        d.pieslice([x + 8, y + 22, x + w - 9, y + 66], 180, 360, fill=rgb(0x3a332c)), d.rectangle([x + 8, y + 43, x + w - 9, y + h - 1], fill=rgb(0x3a332c))
        e.pieslice([x + 8, y + 22, x + w - 9, y + 66], 180, 360, fill=(70, 46, 24)), e.rectangle([x + 8, y + 43, x + w - 9, y + h - 1], fill=(60, 40, 20))
        d.arc([x + 5, y + 19, x + w - 6, y + 69], 180, 360, fill=rgb(0xb5583a), width=4)
        d.line([x + 34, y + 31, x + 62, y + 31], fill=rgb(0xfff0c4), width=4), e.line([x + 34, y + 31, x + 62, y + 31], fill=(255, 232, 180), width=4)
        d.rounded_rectangle([x + 22, y + 74, x + 74, y + 86], 4, fill=rgb(a)), d.rectangle([x + 40, y + 62, x + 54, y + 76], fill=rgb(0x16181b))  # un kart
        d.ellipse([x + 18, y + 78, x + 34, y + 94], fill=rgb(0x0c0c0e)), d.ellipse([x + 62, y + 78, x + 78, y + 94], fill=rgb(0x0c0c0e))
        d.ellipse([x + 41, y + 50, x + 54, y + 64], fill=rgb(b))
        for yy in (52, 60, 68):  # estantería
            d.line([x + 76, y + yy, x + 86, y + yy], fill=rgb(0xa08a68), width=3)
    for i, (a, b, t) in enumerate(((0xc0281e, 0xf2c94c, 'CHURROGÁS RACING'), (0xf4f4f0, 0x1f6fd6, 'KARTING BURGUEÑO'), (0x16181b, 0xe0702a, 'RUEDALOCA'))):
        x, y, w, h = reg(f'camion{i}', 672 + (i % 2) * 176, 692 + (i // 2) * 48, 176, 48, 26, a)
        d.polygon([(x + w - 40, y), (x + w - 14, y), (x + w - 34, y + h), (x + w - 60, y + h)], fill=rgb(b))
        d.rectangle([x, y + h - 8, x + w - 1, y + h - 1], fill=rgb(b))
        texto(d, (x + 3, y + 2, w - 34, h - 12), t, 0xffffff if a != 0xf4f4f0 else 0x1b2f7a)
    x, y, w, h = reg('bar', 848, 740, 176, 48, 90, 0x2f5a3a)
    d.rectangle([x + 3, y + 3, x + w - 4, y + h - 4], outline=rgb(0xf2c94c), width=3), texto(d, (x + 8, y + 5, w - 16, h - 10), 'BAR LA CURVA', 0xfff2c4, 0.02)
    # ventanas corridas, arcos de la plaza de toros, piedra seca
    x, y, w, h = reg('ventanas', 0, 788, 256, 48, 0, 0xf4ede0)
    for a in range(8):
        q = [x + 4 + a * 32, y + 8, x + 27 + a * 32, y + 47]
        on = rng.random() < 0.65
        c = rgb(0xffcf7a if on else 0x3c5468)
        d.pieslice([q[0], y + 3, q[2], y + 26], 180, 360, fill=c), d.rectangle([q[0], y + 14, q[2], y + 40], fill=c)
        d.arc([q[0] - 2, y + 1, q[2] + 2, y + 28], 180, 360, fill=rgb(0xb5583a), width=3)
        d.rectangle([q[0] - 2, y + 41, q[2] + 2, y + 45], fill=rgb(0xb5583a)), d.line([q[0] + 11, y + 4, q[0] + 11, y + 40], fill=rgb(0x5a3a24), width=2)
        if on:
            e.rectangle([q[0], y + 14, q[2], y + 40], fill=(190, 130, 60)), e.pieslice([q[0], y + 3, q[2], y + 26], 180, 360, fill=(190, 130, 60))
    x, y, w, h = reg('arcos', 256, 788, 128, 64, 0, 0xf6e8c8)
    d.rectangle([x, y, x + w - 1, y + 5], fill=rgb(0x9a1f16)), d.rectangle([x, y + 57, x + w - 1, y + h - 1], fill=rgb(0x9a1f16))
    for a in range(4):
        d.pieslice([x + 5 + a * 32, y + 12, x + 26 + a * 32, y + 34], 180, 360, fill=rgb(0x4a2a1c)), d.rectangle([x + 5 + a * 32, y + 22, x + 26 + a * 32, y + 56], fill=rgb(0x4a2a1c))
        d.arc([x + 2 + a * 32, y + 9, x + 29 + a * 32, y + 38], 180, 360, fill=rgb(0x9a1f16), width=4)
        e.rectangle([x + 9 + a * 32, y + 26, x + 22 + a * 32, y + 56], fill=(60, 36, 14))
    x, y, w, h = reg('feria', 256, 852, 256, 56, 110, 0x9a1f16)
    d.rectangle([x + 3, y + 3, x + w - 4, y + h - 4], outline=rgb(0xf2c94c), width=3), texto(d, (x + 66, y + 6, w - 132, h - 12), '¡FERIA!', 0xfff2c4, 0.02)
    for a in range(6):
        for cx in (x + 14 + a * 9, x + w - 14 - a * 9):
            d.ellipse([cx - 3, y + 24 + (a % 2) * 8, cx + 3, y + 30 + (a % 2) * 8], fill=rgb(0xffd37a))
    x, y, w, h = reg('piedra', 384, 788, 128, 64, 0, 0x6a5a48)
    for fy in range(5):
        a = -rng.randint(0, 14)
        while a < 128:
            an, t = rng.randint(12, 26), rng.randint(-18, 18)
            d.rounded_rectangle([max(x, x + a + 1), y + fy * 13 + 1, max(x, min(x + 127, x + a + an - 2)), min(y + 63, y + fy * 13 + 12)], 3, fill=(180 + t, 158 + t, 126 + t, 255))
            a += an
    for i, (t, f, c) in enumerate(PUESTOS):
        x, y, w, h = reg(f'puesto{i}', 512 + (i % 4) * 128, 788 + (i // 4) * 40, 128, 40, 100, f)
        d.rectangle([x + 2, y + 2, x + w - 3, y + h - 3], outline=rgb(c), width=2), texto(d, (x + 4, y + 3, w - 8, h - 6), t, c)
    # banderas y luces de color
    for i, cs in enumerate([(0xc0281e, 0xf2c94c, 0xc0281e), (0x2f8f4e, 0xf4f4f0, 0x2f8f4e), (0x1f6fd6, 0xf4f4f0, 0x1f6fd6), (0xe0702a, 0xf2c94c, 0xe0702a)]):
        x, y, w, h = reg(f'bandera{i}', i * 64, 836, 64, 40, 40)
        for k in range(3):
            d.rectangle([x, y + k * 13, x + w - 1, y + min(39, (k + 1) * 13 + 1)], fill=rgb(cs[k]))
    for i, c in enumerate([0xfff0c4, 0xff3a24, 0x54e07a, 0x4aa8ff, 0xffc23a, 0xff7ad0]):
        x, y, w, h = reg(f'luz{i}', i * 40, 876, 40, 40, 0, c)
        e.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(c)[:3])
    for i, (t, f, c) in enumerate([('¡ÁNIMO, BURGUEÑO!', 0xf4f4f0, 0xc0281e), ('¡QUÉ ARTE DE CURVA!', 0xf2c94c, 0x7a1a14), ('PEÑA EL ACELERÓN', 0x2f8f4e, 0xffffff), ('HOYO NO, ¡GAS!', 0x35b6c9, 0xffffff)]):
        x, y, w, h = reg(f'pancarta{i}', 512 + (i % 2) * 256, 868 + (i // 2) * 44, 256, 44, 40, f)
        texto(d, (x + 4, y, w - 8, h), t, c)
    # gasolinera, blanco liso y teja (se tiñen con el color del vértice)
    x, y, w, h = reg('gasolina', 0, 920, 192, 48, 100, 0xf4f4f0)
    d.rectangle([x, y + 34, x + w - 1, y + h - 1], fill=rgb(0xe0702a)), texto(d, (x + 4, y + 2, w - 8, 32), 'GASOLINA', 0x1b4fa8, 0.02)
    reg('blanco', 192, 920, 32, 32, 0, 0xffffff)
    x, y, w, h = reg('taquilla', 240, 912, 128, 48, 60, 0x1f6fd6)
    texto(d, (x + 4, y + 3, w - 8, h - 6), 'BOXES', 0xffffff)
    x, y, w, h = reg('agua', 368, 912, 144, 48, 50, 0xf4f4f0)
    texto(d, (x + 2, y + 3, w - 4, h - 6), 'BURGUEÑO', 0xc0281e, 0.02)
    x, y, w, h = reg('teja', 0, 976, 128, 48, 0, 0xffffff)
    for b in range(4):
        for a in range(16):
            for k in range(8):
                v = int(255 * (0.62 + 0.38 * math.sin((k + 0.5) / 8 * math.pi)))
                d.line([x + a * 8 + k, y + b * 12, x + a * 8 + k, y + b * 12 + 9], fill=(v, v, v, 255))
            d.line([x + a * 8, y + b * 12 + 10, x + a * 8 + 7, y + b * 12 + 10], fill=(120, 120, 120, 255), width=2)
    return A.acaba(im, luz, list(range(0, 300)) + list(range(548, 692)))


if __name__ == '__main__':
    import sys
    a, b = pinta()
    f = Image.new('RGB', a.size, (90, 130, 90))
    f.paste(a, (0, 0), a)
    f.save(sys.argv[1]), b.save(sys.argv[2])
