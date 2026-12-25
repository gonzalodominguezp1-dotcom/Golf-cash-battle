# Atlas de rótulos, público y pantallas del circuito «Nürburgring corto»: una sola textura (con recorte) para todo lo que
# lleva dibujo, y otra pequeña con lo que brilla. Todas las marcas son inventadas. Lo usa build_nurburgring.py.
import math
import random

from PIL import Image, ImageDraw, ImageFilter, ImageFont

N = 1024
F_BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
REG = {}  # nombre -> (x, y, w, h) en píxeles, y hacia abajo

MARCAS = [  # (texto, fondo, letra, detalle)
    ('TURBOLINO', 0xd8261c, 0xffffff, 0xf2c94c), ('EIFELQUELL', 0x1f6fd6, 0xffffff, 0x9fe0ff),
    ('BIRDIE OIL', 0xf2c94c, 0x16181b, 0xd8261c), ('KURVENKÖNIG', 0x16181b, 0xf2c94c, 0xf2c94c),
    ('PUTTOMATIC', 0x2f8f4e, 0xffffff, 0xf2c94c), ('BREZELBLITZ', 0xe0702a, 0xffffff, 0x5a2a10),
    ('NORDWIND', 0xf4f4f0, 0x1b2f7a, 0xd8261c), ('GUMMI+CO', 0x5b2a86, 0xffffff, 0x3ecf6e),
]
ROPA = [0xd8261c, 0x1f6fd6, 0xf4f4f0, 0xf2c94c, 0x2f8f4e, 0xe0702a, 0x2b2f36, 0x8a3fb0, 0x35b6c9, 0xe86a9a]
PIEL = [0xf0c4a0, 0xe0a880, 0xc68a60, 0x8a5a3c]
PELO = [0x2a1c14, 0x5a3a20, 0xc99a4a, 0x8a8a8a, 0x1a1a1a, 0xa04a20]


def rgb(c, a=255):
    return ((c >> 16) & 255, (c >> 8) & 255, c & 255, a)


def fuente(alto):
    return ImageFont.truetype(F_BOLD, alto)


def texto(d, caja, s, col, margen=0.12, inclina=False):
    """Texto centrado y lo más grande que quepa en la caja (x, y, w, h)."""
    x, y, w, h = caja
    t = int(h)
    while t > 6:
        b = d.textbbox((0, 0), s, font=fuente(t))
        if b[2] - b[0] <= w * (1 - margen) and b[3] - b[1] <= h * (1 - margen * 1.6):
            break
        t -= 1
    d.text((x + (w - b[2] - b[0]) / 2, y + (h - b[3] - b[1]) / 2), s, font=fuente(t), fill=rgb(col) if isinstance(col, int) else col)


def persona(d, rng, cx, y1, alto, pie):
    """Hincha visto de frente. pie: de cuerpo entero (los que pasean) o solo el torso (los de la grada)."""
    ropa, piel, pelo = rgb(rng.choice(ROPA)), rgb(rng.choice(PIEL)), rgb(rng.choice(PELO))
    k = alto / 100
    r = lambda x0, ya, x1, yb, c: d.rounded_rectangle([cx + x0 * k, y1 - yb * k, cx + x1 * k, y1 - ya * k], radius=max(1, 5 * k), fill=c)
    if pie:
        pant = rgb(rng.choice([0x2b3550, 0x3a3f46, 0x6a5a44, 0x1c2030]))
        r(-13, 0, -2, 46, pant), r(2, 0, 13, 46, pant)
        b, t, c = 40, 76, 88
    else:
        b, t, c = 0, 58, 74
    r(-17, b, 17, t, ropa)
    if rng.random() < 0.3:
        r(-17, b + 12, 17, b + 20, rgb(rng.choice(ROPA)))
    brazos = rng.random()
    for s in (-1, 1):
        if brazos < 0.42 or (brazos < 0.6 and s > 0):  # brazos arriba
            d.line([cx + s * 15 * k, y1 - (t - 6) * k, cx + s * 23 * k, y1 - (t + 26) * k], fill=ropa, width=max(2, int(8 * k)))
            d.ellipse([cx + (s * 24 - 4) * k, y1 - (t + 32) * k, cx + (s * 24 + 4) * k, y1 - (t + 23) * k], fill=piel)
        else:
            r(s * 18 - 4, b + 8, s * 18 + 4, t - 3, ropa)
    d.ellipse([cx - 11 * k, y1 - (c + 13) * k, cx + 11 * k, y1 - (c - 12) * k], fill=piel)
    if rng.random() < 0.45:  # gorra
        g = rgb(rng.choice(ROPA))
        d.pieslice([cx - 12 * k, y1 - (c + 15) * k, cx + 12 * k, y1 - (c - 9) * k], 180, 360, fill=g)
    else:
        d.pieslice([cx - 12 * k, y1 - (c + 15) * k, cx + 12 * k, y1 - (c - 7) * k], 180, 360, fill=pelo)


def acaba(im, luz, filas):
    """Recorte limpio (sin halo negro en los bordes de lo recortado, que está en esas filas) y brillo a la mitad de tamaño."""
    # el color bajo lo transparente: sin halo negro en los bordes recortados
    fondo = im.convert('RGB').filter(ImageFilter.GaussianBlur(3))
    a = im.getchannel('A')
    ab = a.filter(ImageFilter.GaussianBlur(3))
    base = Image.new('RGB', im.size, (120, 90, 80))
    px, pa, pb = fondo.load(), ab.load(), base.load()
    for yy in filas:
        for xx in range(N):
            if pa[xx, yy] > 8:
                k = 255 / pa[xx, yy]
                pb[xx, yy] = tuple(min(255, int(v * k)) for v in px[xx, yy])
    base.paste(im.convert('RGB'), (0, 0), a.point(lambda v: 255 if v > 200 else 0))
    a = a.point(lambda v: 255 if v > 110 else 0)
    base.putalpha(a)
    return base, luz.resize((N // 2, N // 2))


def pinta():
    """(imagen RGBA con recorte, imagen RGB de brillo). Rellena REG."""
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    luz = Image.new('RGB', (N, N), (0, 0, 0))
    d, e = ImageDraw.Draw(im), ImageDraw.Draw(luz)
    rng = random.Random(4)

    def reg(n, x, y, w, h, brillo=0):
        REG[n] = (x, y, w, h)
        if brillo:
            e.rectangle([x, y, x + w - 1, y + h - 1], fill=(brillo, brillo, brillo))
        return (x, y, w, h)

    # público de la grada: 3 tiras de 30 hinchas
    for s in range(3):
        x, y, w, h = reg(f'grada{s}', 0, s * 72, N, 72, 46)
        d.rectangle([x, y + h - 9, x + w, y + h], fill=rgb([0x8a1f18, 0x1b3f86, 0x9a9a94][s]))
        for i in range(30):
            if rng.random() < 0.93:
                persona(d, rng, 17 + i * 34 + rng.randint(-4, 4), y + h - 5 - rng.randint(0, 3), 58, False)
    # gente de pie: 24 personas de cuerpo entero
    x, y, w, h = reg('gente', 0, 216, N, 84, 34)
    for i in range(24):
        if i % 6 != 5:
            persona(d, rng, 21 + i * 42.6 + rng.randint(-8, 8), y + h, 76 + rng.randint(-6, 5), True)
    # vallas con las marcas: 4 por fila, 2 filas
    for i, (t, f, c, k) in enumerate(MARCAS):
        x, y, w, h = reg(f'marca{i}', (i % 4) * 256, 300 + (i // 4) * 56, 256, 56, 40)
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(f))
        d.polygon([(x, y), (x + 34, y), (x + 14, y + h), (x, y + h)], fill=rgb(k))
        d.rectangle([x, y + h - 6, x + w - 1, y + h - 1], fill=rgb(k))
        texto(d, (x + 30, y + 2, w - 36, h - 10), t, c)
    # rótulos grandes
    x, y, w, h = reg('nurburgring', 0, 412, 640, 72, 60)
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0x0f1b4a))
    d.rectangle([x, y, x + w - 1, y + 5], fill=rgb(0xd8261c)), d.rectangle([x, y + h - 6, x + w - 1, y + h - 1], fill=rgb(0xd8261c))
    texto(d, (x, y + 4, w, h - 8), 'NÜRBURGRING', 0xffffff, 0.06)
    x, y, w, h = reg('ring', 640, 412, 192, 72, 50)
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0xd8261c))
    texto(d, (x, y, w, h), 'RING', 0xffffff)
    x, y, w, h = reg('turbo', 832, 412, 192, 72, 70)
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0x0f3a8a))
    d.rectangle([x + 3, y + 3, x + w - 4, y + h - 4], outline=rgb(0x7fe0ff), width=4)
    texto(d, (x + 6, y + 4, w - 12, h - 8), 'TURBO', 0xffffff)
    # tableros de curva 1..15 (el 16.º, bandera a cuadros)
    for i in range(16):
        x, y, w, h = reg(f'curva{i + 1}', i * 64, 484, 64, 64, 60)
        if i < 15:
            d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0xf4f4f0))
            d.rectangle([x + 3, y + 3, x + w - 4, y + h - 4], outline=rgb(0xd8261c), width=5)
            texto(d, (x + 8, y + 8, w - 16, h - 16), str(i + 1), 0x111111, 0.05)
        else:
            for a in range(8):
                for b in range(8):
                    d.rectangle([x + a * 8, y + b * 8, x + a * 8 + 7, y + b * 8 + 7], fill=rgb(0xf4f4f0 if (a + b) % 2 else 0x111111))
    REG['cuadros'] = REG.pop('curva16')
    # pantallas gigantes: la clasificación y la carrera en directo
    x, y, w, h = reg('pantalla0', 0, 548, 256, 144, 95)
    d.rectangle([x, y, x + w, y + h - 1], fill=rgb(0x0b1430))
    d.rectangle([x, y, x + w - 1, y + 24], fill=rgb(0xd8261c))
    texto(d, (x, y + 1, w, 23), 'RING LIVE · BESTZEIT', 0xffffff)
    for i, (n, t) in enumerate([('BOGEY', '1:42.8'), ('EAGLE', '1:43.1'), ('BIRDIE', '1:43.9'), ('PUTTER', '1:45.0'), ('WEDGE', '1:46.7')]):
        yy = y + 30 + i * 22
        d.rectangle([x + 6, yy, x + 24, yy + 17], fill=rgb([0xf2c94c, 0xc8ccd2, 0xc07a3a, 0x33415c, 0x33415c][i]))
        texto(d, (x + 6, yy, 18, 17), str(i + 1), 0x111111 if i < 3 else 0xffffff)
        d.text((x + 34, yy), n, font=fuente(16), fill=rgb(0xffffff)), d.text((x + 170, yy), t, font=fuente(16), fill=rgb(0x7fe0ff))
    x, y, w, h = reg('pantalla1', 256, 548, 256, 144, 95)
    for i in range(h):
        d.line([x, y + i, x + w - 1, y + i], fill=(255 - i // 2, 150 - i // 2, 90 + i // 3, 255) if i < 62 else (90, 120, 50, 255))
    d.polygon([(x + 95, y + 62), (x + 150, y + 62), (x + 256, y + h), (x, y + h)], fill=rgb(0x33353c))
    for i in range(6):
        k = i * i * 2.6
        d.polygon([(x + 122 - i, y + 64 + k), (x + 126 + i, y + 64 + k), (x + 128 + i * 2, y + 68 + k + i * 2), (x + 121 - i * 2, y + 68 + k + i * 2)], fill=rgb(0xf4f4f0))
    for cx, cy, r, c in ((92, 104, 22, 0xffffff), (158, 84, 13, 0xf2c94c), (120, 72, 7, 0xe86a9a)):
        d.ellipse([x + cx - r, y + cy - r, x + cx + r, y + cy + r], fill=rgb(c), outline=rgb(0x33353c))
    d.rectangle([x + 8, y + 8, x + 62, y + 26], fill=rgb(0xd8261c)), texto(d, (x + 8, y + 8, 54, 18), 'LIVE', 0xffffff)
    # graffiti para el borde de la pista (letras gruesas con contorno, fondo transparente)
    for i, (t, c, o) in enumerate([('VOLLGAS!', 0xf2c94c, 0xd8261c), ('RING 15', 0x3ecf6e, 0xf4f4f0), ('GO GO GO', 0xe86a9a, 0xf4f4f0), ('PEDAL!', 0x35b6c9, 0xf4f4f0)]):
        x, y, w, h = reg(f'graffiti{i}', 512 + (i % 2) * 256, 548 + (i // 2) * 72, 256, 72)
        d.text((x + 128, y + 36), t, font=fuente(40), fill=rgb(c), anchor='mm', stroke_width=6, stroke_fill=rgb(o))
        for _ in range(10):
            a, b = x + rng.randint(12, 244), y + rng.randint(8, 64)
            r = rng.randint(1, 3)
            d.ellipse([a - r, b - r, a + r, b + r], fill=rgb(o))
    # fachadas: entramado de madera (2), portón de garaje con su equipo (3), autobús, camión (3)
    for i, (pared, viga) in enumerate(((0xf3ead6, 0x4a2c1a), (0xe8cfa0, 0x5a2f1c))):
        x, y, w, h = reg(f'casa{i}', i * 128, 692, 128, 96, 0)
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(pared))
        for a in (2, 32, 64, 96, 125):
            d.line([x + a, y, x + a, y + h], fill=rgb(viga), width=5)
        for b in (2, 48, 93):
            d.line([x, y + b, x + w - 1, y + b], fill=rgb(viga), width=5)
        d.line([x, y + 48, x + 32, y], fill=rgb(viga), width=4), d.line([x + 96, y, x + 127, y + 48], fill=rgb(viga), width=4)
        for a, b in ((40, 12), (72, 12), (8, 58), (104, 58)):
            d.rectangle([x + a, y + b, x + a + 16, y + b + 24], fill=rgb(0xffd37a), outline=rgb(viga), width=2)
            e.rectangle([x + a + 2, y + b + 2, x + a + 14, y + b + 22], fill=(150, 104, 46))
        d.rectangle([x + 52, y + 56, x + 76, y + 95], fill=rgb([0x7a3a20, 0x2f5a3a][i]), outline=rgb(viga), width=2)
    for i, (a, b, c) in enumerate(((0xd8261c, 0xf4f4f0, 'A'), (0x1f6fd6, 0xf2c94c, 'B'), (0x2f8f4e, 0xf4f4f0, 'C'))):
        x, y, w, h = reg(f'garaje{i}', 256 + i * 96, 692, 96, 96, 0)
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0xe9e6de))
        d.rectangle([x + 3, y + 3, x + w - 4, y + 19], fill=rgb(a)), texto(d, (x + 3, y + 3, 90, 17), ['TURBOLINO', 'NORDWIND', 'PUTTOMATIC'][i], b)
        d.rectangle([x + 8, y + 24, x + w - 9, y + h - 1], fill=rgb(0x2a2d33))
        e.rectangle([x + 8, y + 24, x + w - 9, y + h - 1], fill=(26, 22, 16))
        d.rectangle([x + 10, y + 26, x + w - 11, y + 31], fill=rgb(0xfff0c4)), e.rectangle([x + 10, y + 26, x + w - 11, y + 31], fill=(255, 232, 180))
        d.rectangle([x + 14, y + 62, x + 34, y + h - 2], fill=rgb(a)), d.rectangle([x + 60, y + 54, x + 80, y + h - 2], fill=rgb(0x8e969f))  # taller
        d.ellipse([x + 38, y + 68, x + 58, y + 88], fill=rgb(0xf4f4f0))  # la bola en el foso
        for yy in (70, 80):
            d.line([x + 60, y + yy, x + 80, y + yy], fill=rgb(0x4a5058), width=2)
    for i, (a, b, t) in enumerate(((0xd8261c, 0xf2c94c, 'TURBOLINO RACING'), (0xf4f4f0, 0x1f6fd6, 'NORDWIND TEAM'), (0x16181b, 0xe0702a, 'KURVENKÖNIG'))):
        x, y, w, h = reg(f'camion{i}', 544 + (i % 2) * 240, 692 + (i // 2) * 48, 240, 48, 26)
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(a))
        d.polygon([(x + w - 70, y), (x + w - 30, y), (x + w - 60, y + h), (x + w - 100, y + h)], fill=rgb(b))
        d.rectangle([x, y + h - 8, x + w - 1, y + h - 1], fill=rgb(b))
        texto(d, (x + 4, y + 2, w - 60, h - 12), t, 0xffffff if a != 0xf4f4f0 else 0x1b2f7a)
    x, y, w, h = reg('bus', 784, 740, 240, 48, 0)
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0xf2c94c)), d.rectangle([x, y + 34, x + w - 1, y + h - 1], fill=rgb(0xd8261c))
    for a in range(8):
        d.rectangle([x + 6 + a * 29, y + 6, x + 30 + a * 29, y + 25], fill=rgb(0x33465c))
        e.rectangle([x + 6 + a * 29, y + 6, x + 30 + a * 29, y + 25], fill=(70, 56, 34))
    # ventanas corridas (boxes, torre), helipuerto, sillería, piedra
    x, y, w, h = reg('ventanas', 0, 788, 256, 48, 0)
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0xe9e6de))
    for a in range(8):
        q = [x + 3 + a * 32, y + 5, x + 28 + a * 32, y + 42]
        on = rng.random() < 0.6
        d.rectangle(q, fill=rgb(0xffcf7a if on else 0x3c5468)), e.rectangle(q, fill=(190, 130, 60) if on else (10, 14, 20))
        d.line([q[0], q[1] + 10, q[2], q[1]], fill=rgb(0xfff2d0 if on else 0x8fb0c8), width=2)
    x, y, w, h = reg('heli', 256, 788, 128, 128, 20)
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0x55585e))
    d.ellipse([x + 6, y + 6, x + 121, y + 121], outline=rgb(0xf4f4f0), width=6)
    texto(d, (x + 20, y + 20, 88, 88), 'H', 0xf2c94c, 0.02)
    x, y, w, h = reg('piedra', 384, 788, 128, 128, 0)
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0x6a6055))
    for fy in range(8):
        a = -rng.randint(0, 14)
        while a < 128:
            an = rng.randint(14, 30)
            t = rng.randint(-16, 20)
            d.rectangle([max(x, x + a + 1), y + fy * 16 + 1, min(x + 127, x + a + an - 2), y + fy * 16 + 13], fill=(158 + t, 142 + t, 122 + t, 255))
            a += an
    # carteles de los puestos y del recinto
    for i, (t, f, c) in enumerate([('BRATWURST', 0xd8261c, 0xffffff), ('BREZEL', 0xf2c94c, 0x5a2a10), ('EIS', 0xe86a9a, 0xffffff), ('POMMES', 0xe0702a, 0xffffff),
                                   ('FAN SHOP', 0x1f6fd6, 0xffffff), ('CAMPING', 0x2f8f4e, 0xffffff), ('PARKPLATZ P', 0x1f6fd6, 0xffffff), ('KAFFEE', 0x5a2f1c, 0xffe8c0)]):
        x, y, w, h = reg(f'puesto{i}', 512 + (i % 4) * 128, 788 + (i // 4) * 40, 128, 40, 90)
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(f)), d.rectangle([x + 2, y + 2, x + w - 3, y + h - 3], outline=rgb(c), width=2)
        texto(d, (x + 4, y + 3, w - 8, h - 6), t, c)
    # banderas y luces de color
    for i, cs in enumerate([(0x111111, 0xd8261c, 0xf2c94c), (0xd8261c, 0xf4f4f0, 0xd8261c), (0x1f6fd6, 0xf4f4f0, 0x1f6fd6), (0x2f8f4e, 0xf2c94c, 0x2f8f4e)]):
        x, y, w, h = reg(f'bandera{i}', i * 64, 836, 64, 40, 40)
        for k in range(3):
            d.rectangle([x, y + k * 13, x + w - 1, y + (k + 1) * 13 + 1], fill=rgb(cs[k]))
    for i, c in enumerate([0xfff0c4, 0xff3a24, 0x54e07a, 0x4aa8ff, 0xffc23a, 0xff7ad0]):
        x, y, w, h = reg(f'luz{i}', i * 40, 876, 40, 40)
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(c)), e.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(c)[:3])
    # lona de la carpa vip y pancartas de aficionados
    for i, (t, f, c) in enumerate([('EIFEL FANS', 0xf4f4f0, 0xd8261c), ('ICH LIEBE KURVE 7', 0xf2c94c, 0x16181b), ('BOGEY ♥', 0x3ecf6e, 0x16181b), ('HOLE IN RING', 0x35b6c9, 0xffffff)]):
        x, y, w, h = reg(f'pancarta{i}', 512 + (i % 2) * 256, 868 + (i // 2) * 44, 256, 44, 40)
        d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(f)), texto(d, (x, y, w, h), t, c)
    # pilas de neumáticos (3 bandas de color) y su tapa
    for i, b in enumerate((0x2c2e33, 0xd8261c, 0xf4f4f0)):
        x, y, w, h = reg(f'rueda{i}', i * 48, 920, 48, 96)
        for k in range(3):
            for yy in range(32):
                s = math.sin((yy + 0.5) / 32 * math.pi)
                v = int(20 + 46 * s ** 1.5)
                d.line([x, y + k * 32 + yy, x + w - 1, y + k * 32 + yy], fill=(v, v, v + 4, 255))
            if k == 1 or i == 0:
                d.rectangle([x, y + k * 32 + 11, x + w - 1, y + k * 32 + 20], fill=rgb(b))
            for a in range(0, 48, 8):
                d.line([x + a, y + k * 32 + 5, x + a + 3, y + k * 32 + 10], fill=(24, 24, 26, 255), width=2)
    x, y, w, h = reg('rueda_tapa', 144, 920, 96, 96)
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgb(0x2c2e33))
    d.ellipse([x + 8, y + 8, x + 87, y + 87], fill=rgb(0x3c3f45)), d.ellipse([x + 26, y + 26, x + 69, y + 69], fill=rgb(0x0c0c0e))
    return acaba(im, luz, list(range(0, 300)) + list(range(548, 692)))


def uv(nombre, m=1.0):
    """Esquinas uv (u0, v0, u1, v1) de una región, con v hacia arriba y m píxeles de margen."""
    x, y, w, h = REG[nombre]
    return ((x + m) / N, 1 - (y + h - m) / N, (x + w - m) / N, 1 - (y + m) / N)


if __name__ == '__main__':
    import sys
    a, b = pinta()
    f = Image.new('RGB', a.size, (90, 130, 90))
    f.paste(a, (0, 0), a)
    f.save(sys.argv[1]), b.save(sys.argv[2])
    print(math.ceil(len(REG)), 'regiones')
