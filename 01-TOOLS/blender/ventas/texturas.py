"""Texturas de La Plaza de Las Ventas, con numpy y Pillow (sin ficheros de fuera). Las grises las tiñe el color de vértice; las que
llevan color propio (azulejo, greca, panel, rótulos, ciudad, hoja) van con el vértice casi blanco. '_n' = normales, '_r' = rugosidad.

    python texturas.py carpeta        (lo llama build_ventas.py)
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('.')
suave = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
C = lambda h: np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255
mez = lambda a, b, k: a * (1 - k[..., None]) + b * k[..., None]


def malla(N, M=None):
    Y, X = np.mgrid[0:N, 0:(M or N)]
    return X / (M or N), Y / N


def ruido(N, beta, seed, sx=1.0, sy=1.0):
    f = np.fft.fft2(np.random.default_rng(seed).normal(size=(N, N)))
    k = np.hypot(np.fft.fftfreq(N)[:, None] * N * sy, np.fft.fftfreq(N)[None] * N * sx); k[0, 0] = 1
    a = k ** -beta; a[0, 0] = 0
    v = np.real(np.fft.ifft2(f * a))
    return np.clip(.5 + v / v.std() * .2, 0, 1)


def guarda(nombre, v, lado=None):
    """La fila 0 del cálculo es la de abajo (v crece hacia arriba)."""
    v = np.repeat(v[..., None], 3, 2) if v.ndim == 2 else v
    im = Image.fromarray((np.clip(v, 0, 1)[::-1] * 255 + .5).astype(np.uint8))
    if lado:
        im = im.resize((lado, lado * im.height // im.width), Image.LANCZOS)
    im.save(OUT / f'{nombre}.png')


def normales(nombre, h, k, lado=None):
    N, M = h.shape
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * M / 2 * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 2 * k
    n = np.stack([-dx, -dy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    guarda(nombre + '_n', n * .5 + .5, lado)


def ladrillo():
    """Aparejo de soga y tizón: 32 hiladas por lado (2,3 m reales), llaga clara y piezas de tonos distintos."""
    N, F, P = 1024, 32, 8
    X, Y = malla(N); r = np.random.default_rng(3)
    X = X + (ruido(N, 1.5, 5) - .5) * .003; Y = Y + (ruido(N, 1.5, 6) - .5) * .003
    f = np.floor(Y * F).astype(int) % F; y = Y * F % 1
    # hiladas alternas: sogas (8) y tizones (16)
    n = np.where(f % 2 == 0, P, P * 2); u = X * n + np.where(f % 2 == 0, 0, .5); i = np.floor(u).astype(int) % n; x = u % 1
    ancho = 1 / n
    d = np.minimum(np.minimum(x, 1 - x) * ancho, np.minimum(y, 1 - y) / F)
    j = suave(.0014, .0034, d)
    t = r.random((F, P * 2))[f, i]; tostado = (r.random((F, P * 2)) > .94)[f, i]
    g, m = ruido(N, .6, 7), ruido(N, 1.5, 8)
    pieza = (.74 + .2 * t - .16 * tostado) * (.86 + .3 * (g - .5) + .22 * (m - .5) + .14)
    guarda('ladrillo', np.where(j > .5, 1, .9) * (pieza * j + (.86 + .3 * (g - .5)) * (1 - j)))
    normales('ladrillo', .6 * j + .12 * t * j + .22 * (g - .5), .004, 512)


def sebka():
    """Paño de rombos de ladrillo en relieve (sebka mudéjar), 4 x 4 rombos."""
    N = 512; X, Y = malla(N); a, b = (X * 4 + Y * 4) % 1, (X * 4 - Y * 4) % 1
    d = np.minimum(np.minimum(a, 1 - a), np.minimum(b, 1 - b))
    d = d + .035 * np.cos(X * 8 * np.pi * 4) * np.cos(Y * 8 * np.pi * 4)      # canto lobulado
    red = 1 - suave(.1, .15, d); g = ruido(N, .7, 21); h = np.floor(Y * 48) % 2
    guarda('sebka', (.4 + .56 * red) * (.88 + .3 * (g - .5) + .05 * h))
    normales('sebka', red * .9 + .08 * g, .016)


def teja_vidriada():
    """Alero de teja vidriada: escamas blancas y azules en zigzag."""
    N = 256; X, Y = malla(N); f = np.floor(Y * 4).astype(int); u = X * 8 + (f % 2) * .5; c = np.floor(u).astype(int); x, y = u % 1 - .5, Y * 4 % 1
    canto = suave(.5, .36, np.hypot(x, (1 - y) * .45)); azul = ((c + f // 1) % 2 == 0)
    g = ruido(N, 1, 31)
    col = np.where(azul[..., None], C(0x24477f), C(0xe6e9e6)) * (.5 + .5 * canto)[..., None] * (.9 + .2 * g)[..., None]
    guarda('greca', col); normales('greca', canto * (.5 + .5 * np.cos(x * np.pi)), .02)


def azulejo():
    """Cenefa de lacería y roleos azules y verdes sobre blanco, en azulejos de 4 x 4."""
    N = 512; X, Y = malla(N); u, v = X * 4 % 1 - .5, Y * 4 % 1 - .5; r, a = np.hypot(u, v), np.arctan2(v, u); g = ruido(N, 1.1, 41)
    im = np.broadcast_to(C(0xcfdccb), (N, N, 3)).copy()
    pet = suave(.03, .0, np.abs(r - (.24 + .1 * np.cos(a * 8))) - .034); ani = suave(.02, 0, np.abs(r - .43) - .036); flor = suave(.02, 0, r - (.1 + .035 * np.cos(a * 6)))
    ro = suave(.02, 0, np.abs(np.hypot(np.abs(u) - .5, np.abs(v) - .5) - .2) - .045)
    im = mez(im, C(0x2a4f93), np.maximum(pet, ro)); im = mez(im, C(0x3f7d5c), ani * .95); im = mez(im, C(0xc99a35), flor)
    d = np.minimum(np.minimum(X * 8 % 1, 1 - X * 8 % 1), np.minimum(Y * 8 % 1, 1 - Y * 8 % 1)); j = suave(.01, .035, d)
    guarda('azulejo', im * (.7 + .3 * j)[..., None] * (.9 + .2 * g)[..., None]); normales('azulejo', j * .6 + .1 * g, .006, 256)


def teja():
    """Teja curva árabe: 10 canales por 8 filas."""
    N = 512; X, Y = malla(N); r = np.random.default_rng(9); c = np.floor(X * 10).astype(int); f = np.floor(Y * 8).astype(int); x, y = X * 10 % 1, Y * 8 % 1
    lomo = np.abs(np.sin(x * np.pi)); t = r.random((8, 10))[f % 8, c % 10]; g = ruido(N, .9, 51); borde = suave(0, .12, y)
    guarda('teja', (.34 + .5 * lomo) * (.72 + .28 * t) * (.55 + .45 * borde) * (.86 + .4 * (g - .5)) * 1.25)
    normales('teja', lomo * .8 + .3 * (1 - y) + .06 * g, .02)


def granito():
    N = 512; g, m, s = ruido(N, .35, 61), ruido(N, 1.5, 62), np.random.default_rng(63).random((N, N))
    X, Y = malla(N); sucio = suave(.5, .8, ruido(N, 1.6, 64)) * .16
    guarda('granito', .74 + .34 * (g - .5) + .3 * (m - .5) - .22 * (s > .93) + .1 * (s < .05) - sucio); normales('granito', .5 * g + .3 * m, .003, 256)


def albero():
    """Arena apisonada y rastrillada, con pisadas y surcos."""
    N = 1024; g, m, f = ruido(N, .45, 71), ruido(N, 1.5, 72), ruido(N, 1.1, 73, 6, .6); r = np.random.default_rng(74)
    X, Y = malla(N); h = .3 * g + .28 * m + .2 * f
    for _ in range(170):        # pisadas y huellas de pezuña, a caballo de los bordes para que repita sin costura
        x, y, a, L = r.random(), r.random(), r.random() * 6.28, r.uniform(.007, .013)
        dx, dy = (X - x + .5) % 1 - .5, (Y - y + .5) % 1 - .5; u, v = dx * np.cos(a) + dy * np.sin(a), -dx * np.sin(a) + dy * np.cos(a)
        q = np.hypot(u / L, v / (L * .55)); h = h - .17 * np.exp(-q ** 4) + .06 * np.exp(-((q - 1.35) / .3) ** 2)
    piedras = np.random.default_rng(75).random((N, N)) > .9975
    guarda('albero', .82 + .42 * (h - h.mean()) + .16 * (g - .5) - .2 * piedras, 768); normales('albero', h, .009, 512)


def madera():
    """Tablas pintadas, con vetas, golpes y clavos: 6 tablas."""
    N = 512; X, Y = malla(N); t = np.floor(Y * 6).astype(int); y = Y * 6 % 1; r = np.random.default_rng(81)
    v = ruido(N, 1.1, 82, 1, 14); g = ruido(N, 1.3, 83); d = np.minimum(y, 1 - y); j = suave(.0, .045, d)
    golpe = suave(.72, .8, ruido(N, 1.0, 84, 2, 5)); clavo = suave(.012, .006, np.hypot((X * 4 % 1 - .5) / 4, (y - .5) / 6 * 1))
    guarda('madera', (.35 + .65 * j) * (.8 + .16 * r.random(6)[t % 6] + .3 * (v - .5) + .2 * (g - .5)) * (1 - .12 * golpe) * (1 - .4 * clavo))
    normales('madera', j * .7 + .3 * v - .2 * golpe, .006, 256)


def losa():
    """Pavimento de la explanada: baldosa de 6 x 6 con junta, desgaste y chicles."""
    N = 512; X, Y = malla(N); i, k = np.floor(X * 6).astype(int), np.floor(Y * 6).astype(int); x, y = X * 6 % 1, Y * 6 % 1; r = np.random.default_rng(91)
    j = suave(.008, .03, np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y))); g, m = ruido(N, .6, 92), ruido(N, 1.5, 93); s = suave(.012, .006, np.hypot((X * 5 % 1 - r.random()) / 5, (Y * 3 % 1 - .4) / 3))
    guarda('losa', (.6 + .4 * j) * (.8 + .16 * r.random((6, 6))[k, i] + .24 * (g - .5) + .14 * (m - .5)) * (1 - .25 * s)); normales('losa', j * .6 + .2 * g, .004, 256)


def revoco():
    N = 256; g, m, c = ruido(N, .8, 101), ruido(N, 1.6, 102), ruido(N, 1.3, 103, 6, .7)
    guarda('revoco', .86 + .16 * (g - .5) + .24 * (m - .5) - .14 * suave(.55, .8, c))


def asfalto():
    N = 512; g, m = ruido(N, .25, 111), ruido(N, 1.5, 112); gr = suave(.006, .0, np.abs(ruido(N, 1.7, 113) - .5))
    guarda('asfalto', .7 + .5 * (g - .5) + .3 * (m - .5) - .2 * gr, 256)


def ciudad():
    """Fachadas de barrio, 4 vanos x 4 plantas: ladrillo con toldos verdes, ladrillo con terrazas, revoco clásico y bloque claro.
    El cristal va oscuro y poco rugoso: refleja el cielo."""
    N = 512
    muros = (0xa7694c, 0xb98a63, 0xd9c7a2, 0xc9c2b6)
    for k in range(4):
        r = np.random.default_rng(120 + k); X, Y = malla(N); g, m = ruido(N, .7, 130 + k), ruido(N, 1.5, 140 + k)
        im = C(muros[k]) * (.86 + .3 * (g - .5) + .25 * (m - .5) + .08)[..., None]
        if k < 2:
            f = np.floor(Y * 96); u = X * 48 + (f % 2) * .5; im = im * (1 - .16 * ((Y * 96 % 1 < .2) | (u % 1 < .08)))[..., None]
        h = np.zeros((N, N)); ru = np.full((N, N), .9)
        for i in range(4):
            for p in range(4):
                x, y = X * 4 - i, Y * 4 - p; d = lambda x0, x1, y0, y1: (x > x0) & (x < x1) & (y > y0) & (y < y1)
                an = (.2, .8) if k == 1 and i % 2 else (.3, .7); y0 = .12 if k == 2 or (k == 1 and i % 2) else .28; y1 = .84
                marco = d(an[0] - .05, an[1] + .05, y0 - .04, y1 + .05); hueco = d(an[0], an[1], y0, y1)
                im[marco] = C(0xe8e0cf if k == 2 else 0x8f8577) * .9; h[marco] = .2
                cristal = C(0x1d2730) * (1 + .7 * suave(y0, y1, y))[..., None] * r.uniform(.75, 1.3); im[hueco] = cristal[hueco]; h[hueco] = -.6; ru[hueco] = .12
                partel = hueco & ((np.abs(x - .5) < .018) | (np.abs(y - y0 - .02) < .02)); im[partel] = C(0xd8d5cc); ru[partel] = .6
                baja = r.random()                                   # persiana a media altura
                if baja > .35:
                    q = d(an[0], an[1], y1 - (y1 - y0) * (baja - .3), y1); im[q] = (C(0xd9d2c2) * (.78 + .22 * (y * 26 % 1 > .3))[..., None])[q]; h[q] = -.3; ru[q] = .8
                if k == 0 and r.random() > .45:                      # toldo verde
                    q = d(an[0] - .07, an[1] + .07, .5, .9); im[q] = (C(0x2f6b45) * (.8 + .5 * (y - .5))[..., None] * r.uniform(.8, 1.15))[q]; h[q] = .8; ru[q] = .9
                if k in (1, 2) and (i % 2 or k == 2):                # barandilla
                    q = d(an[0] - .09, an[1] + .09, y0 - .03, y0 + .27) & ((x * 34 % 1 < .3) | (np.abs(y - y0 - .25) < .02)); im[q] = C(0x23262a); h[q] = .7
                    q = d(an[0] - .1, an[1] + .1, y0 - .07, y0 - .02); im[q] = C(0xcfc6b4); h[q] = .8
        im = im * (1 - .16 * suave(.93, 1, Y * 4 % 1) - .1 * suave(.06, 0, Y * 4 % 1))[..., None]
        guarda(f'ciudad{k}', im); normales(f'ciudad{k}', h, .006, 256); guarda(f'ciudad{k}_r', ru, 256)


def rotulos():
    """Los rótulos de azulejo de la fachada, en una hoja de 1024 x 256: PLAZA DE TOROS / AÑO 1929 / DESPACHO DE BILLETES."""
    im = Image.new('RGB', (1024, 256), (236, 236, 226)); d = ImageDraw.Draw(im)
    def fuente(t):
        for f in ('C:/Windows/Fonts/georgiab.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'):
            if Path(f).exists():
                return ImageFont.truetype(f, t)
        return ImageFont.load_default(t)
    for (x0, y0, x1, y1), txt, t in (((0, 0, 1024, 128), 'PLAZA  DE  TOROS', 88), ((0, 128, 384, 256), 'AÑO 1929', 62), ((384, 128, 1024, 256), 'DESPACHO DE BILLETES', 39)):
        d.rectangle([x0 + 5, y0 + 5, x1 - 6, y1 - 6], outline=(52, 88, 150), width=5); d.rectangle([x0 + 14, y0 + 14, x1 - 15, y1 - 15], outline=(190, 160, 80), width=2)
        d.text(((x0 + x1) / 2, (y0 + y1) / 2), txt, font=fuente(t), fill=(28, 50, 104), anchor='mm')
    a = np.asarray(im) / 255.; g = ruido(1024, 1.1, 160)[:256]; X, Y = malla(256, 1024); j = np.minimum(np.minimum(X * 32 % 1, 1 - X * 32 % 1), np.minimum(Y * 8 % 1, 1 - Y * 8 % 1))
    a = a * (.86 + .14 * suave(0, .05, j))[..., None] * (.93 + .14 * g)[..., None]
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(OUT / 'rotulos.png')


def hoja():
    """Masa de follaje con recorte (alfa), para copas de árbol."""
    N = 256; X, Y = malla(N); r = np.random.default_rng(171); im = np.zeros((N, N, 4)); im[..., :3] = C(0x7d9a4c)
    for i in range(420):
        x, y = r.normal(.5, .2), r.normal(.5, .2); a, L = r.random() * 6.28, r.uniform(.028, .05)
        u, v = (X - x) * np.cos(a) + (Y - y) * np.sin(a), -(X - x) * np.sin(a) + (Y - y) * np.cos(a); q = (u / L) ** 2 + (v / (L * .45)) ** 2 < 1
        im[q, :3] = C(0xa3bd68) * r.uniform(.6, 1.2) * (.75 + .5 * y); im[q, 3] = 1
    Image.fromarray((np.clip(im, 0, 1)[::-1] * 255).astype(np.uint8)).save(OUT / 'hoja.png')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(6) as ex:
        for t in [ex.submit(f) for f in (ladrillo, sebka, teja_vidriada, azulejo, teja, granito, albero, madera, losa, revoco, asfalto, ciudad, rotulos, hoja)]:
            t.result()
    (OUT / 'listo').write_text('ok')
