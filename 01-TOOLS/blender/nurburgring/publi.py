# Publicidad de los circuitos de carrera: todas las vallas, portones y tráileres anuncian solo Golf Cash Battle.
# La usan atlas.py (Nürburgring) y ../karting/rotulos.py (Ángel Burgueño).
import os

from PIL import Image, ImageDraw, ImageFont

LOGO = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'public', 'logo-header.png')
MARCA = 'GOLF CASH BATTLE'
# (fondo, letra, detalle)
VARIANTES = [
    (0x0b3d24, 0xffffff, 0xf2c94c), (0xf2c94c, 0x0b3d24, 0x0b3d24), (0x16181b, 0xf2c94c, 0x2f8f4e), (0xf4f4f0, 0x0b3d24, 0xf2c94c),
    (0x1b4fa8, 0xffffff, 0xf2c94c), (0x2f8f4e, 0xffffff, 0x0b3d24), (0xc0281e, 0xffffff, 0xf2c94c), (0x0f1b4a, 0xf2c94c, 0xf4f4f0),
]


def _rgb(c):
    return ((c >> 16) & 255, (c >> 8) & 255, c & 255, 255)


def anuncio(w, h, variante, fuente, logo=True):
    """Imagen RGBA de w x h con el logo (si cabe) y el nombre del juego. fuente(alto) -> ImageFont."""
    fondo, letra, detalle = VARIANTES[variante % len(VARIANTES)]
    im = Image.new('RGBA', (w, h), _rgb(fondo))
    d = ImageDraw.Draw(im)
    franja = max(2, h // 12)
    d.rectangle([0, h - franja, w - 1, h - 1], fill=_rgb(detalle))
    alto, x = h - franja, 4
    if logo:
        lg = Image.open(LOGO).convert('RGBA')
        lg = lg.resize((round(lg.width * (alto - 2) / lg.height), alto - 2), Image.Resampling.LANCZOS)
        im.alpha_composite(lg, (x, 1))
        x += lg.width + 4
    ancho = w - x - 4
    t = alto
    while t > 6:
        b = d.textbbox((0, 0), MARCA, font=fuente(t))
        if b[2] - b[0] <= ancho and b[3] - b[1] <= alto * 0.8:
            break
        t -= 1
    b = d.textbbox((0, 0), MARCA, font=fuente(t))
    d.text((x + (ancho - b[2] - b[0]) / 2, (alto - b[3] - b[1]) / 2), MARCA, font=fuente(t), fill=_rgb(letra))
    return im
