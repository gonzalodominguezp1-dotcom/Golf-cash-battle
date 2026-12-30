"""Trazado de La Gran Operación, en coordenadas del juego (x, z). Se entra por los pies (z +) y el corazón está al norte (z -).

Una sola fuente: contorno, muros, fosos y obstáculos salen de aquí como números fijos a cm; el modelo de Blender importa las medidas.

    python 01-TOOLS/blender/operacion/trazado.py              # escribe trazado.json (el hoyo entero, para difficulty-lab --json)
    python 01-TOOLS/blender/operacion/trazado.py --courses    # además, lo mete en src/game/courses.js, entre las marcas
    python 01-TOOLS/blender/operacion/trazado.py --plano F.png

Después de --courses: pnpm run sync:functions. Hace falta un Python con shapely (y Pillow para el plano).
"""
import json
import math
import re
import sys
from pathlib import Path

from shapely.affinity import scale, translate
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
INI, FIN = '// <operacion: generado por 01-TOOLS/blender/operacion/trazado.py>', '// </operacion>'
cm = lambda v: round(v, 2) + 0.0


def suave(pts, n=3):
    """Esquinas redondeadas (Chaikin): los extremos no se mueven."""
    for _ in range(n):
        o = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            o += [tuple(p * .75 + q * .25 for p, q in zip(a, b)), tuple(p * .25 + q * .75 for p, q in zip(a, b))]
        pts = [*o, pts[-1]]
    return pts


def anillo(r):
    """Un anillo a cm, sin puntos repetidos ni a menos de 5 cm."""
    o = []
    for x, z in list(r.coords)[:-1]:
        p = [cm(x), cm(z)]
        if not o or abs(p[0] - o[-1][0]) + abs(p[1] - o[-1][1]) > 0.05:
            o.append(p)
    return o


tira = lambda *pts: [[[cm(v) for v in a], [cm(v) for v in b]] for a, b in zip(pts, pts[1:])]
caja4 = lambda x0, z0, x1, z1: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
via = lambda linea, hw: LineString(linea).buffer(hw, cap_style=1, join_style=1, quad_segs=5)
elipse = lambda x, z, a, b: translate(scale(Point(0, 0).buffer(1, 8), a, b), x, z)

# ---------- alturas ----------
H_CAMA, H_CUERPO = 0.0, 0.9
# ---------- sitios ----------
HW = 1.25                                       # media anchura de los intestinos
SALIDA, HOYO = (0, 27.6), (0.5, -18.4)
ASTERISCO = dict(x=0, z=17.0, w=1.6)            # el paso; la rosca visible tiene radio 1,65
CUESTA = (-1.25, 1.25, 17.5, 21.1)              # la lengua de tela que sube al asterisco: x0, x1, z0, z1
COLON = suave([(0, 13), (3.4, 12.9), (6.6, 13.4), (8.8, 11.4), (8.3, 7.4), (9.0, 3.4), (8.8, -1.2), (8.3, -5.4), (5, -5.9), (2, -5.6)])
FINO = suave([(0, 13), (-3.0, 13), (-6.3, 12.6), (-6.3, 9.0), (-3, 9.0), (2.6, 9.0), (5.4, 9.0), (5.4, 6.0), (2.6, 6.0), (-2.6, 6.0), (-5.8, 6.0), (-5.6, 2.6), (-4.2, -0.6), (-2.6, -4)])
ESTOMAGO = elipse(-1.7, -6.0, 4.7, 3.7)
ESOFAGO = [(0.6, -8), (0.6, -12.6)]
PULMON_D = suave([(0.6, -10.3), (4.0, -10.4), (7.0, -10.6), (8.7, -13), (8.4, -16.2), (7.2, -18.6), (3, -18.6)])
PULMON_I = elipse(-7.6, -15.0, 2.0, 3.6)
CAVA = [(-7.4, -17.4), (-3, -18.4)]             # del pulmón izquierdo al corazón
TUBO = dict(a=[-8.75, 12.9], b=[-7.6, -12.9], r=0.4, out=[0, -1], tube=True)
FOSO_PECHO = (-0.8, -14.7, 2.0, -12.45)         # x0, z0, x1, z1
SALTO = dict(x=0.6, z=-11.65, w=1.7, d=1.5, dir=[0, -1], h=0.34, lift=0.5, maxV=5.8)


def corazon(cx, cz, k):
    """Corazón con la punta al sur."""
    t = [i * math.tau / 40 for i in range(40)]
    return Polygon([(cx + k * 16 * math.sin(a) ** 3, cz - k * (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a))) for a in t]).buffer(0)


CORAZON = corazon(0.5, -18.6, 0.27)
ZONAS = dict(
    cama=Polygon([(-3.2, 29.4), (3.2, 29.4), (3.8, 28.7), (3.8, 24.4), (1.25, 21.6), (-1.25, 21.6), (-3.8, 24.4), (-3.8, 28.7)]),
    lengua=box(-1.25, 17.0, 1.25, 21.7), recto=box(-1.25, 12.6, 1.25, 17.01),
    colon=via(COLON, HW), fino=via(FINO, HW), ciego=box(-9.4, 12.05, -5.0, 13.75),
    estomago=ESTOMAGO, esofago=LineString(ESOFAGO).buffer(1.4, cap_style=2), foso=box(-0.8, -16, 2.0, -12.4),
    pulmon_d=via(PULMON_D, 1.4), pulmon_i=PULMON_I, cava=via(CAVA, 1.1), corazon=CORAZON)
# redondea los rincones cóncavos y quita puntos que sobran
suelo = unary_union(list(ZONAS.values())).buffer(.12).buffer(-.12).simplify(0.03)
if suelo.geom_type != 'Polygon':
    raise SystemExit(f'el suelo no es una pieza: {suelo.geom_type}')
HUECOS = [Polygon(r) for r in suelo.interiors]
contorno = anillo(suelo.exterior)
muros = [
    *[s for h in HUECOS for s in tira(*anillo(h.exterior), anillo(h.exterior)[0])],
    *[s for l in (-1, 1) for s in tira((SALTO['x'] + l * SALTO['w'] / 2, SALTO['z'] - SALTO['d'] / 2), (SALTO['x'] + l * SALTO['w'] / 2, SALTO['z'] + SALTO['d'] / 2))],
    # marco del asterisco: cierra los lados del paso (el muro acaba redondeado a 0,15 m de su punta)
    *[s for l in (-1, 1) for s in tira((l * 1.25, ASTERISCO['z']), (l * (ASTERISCO['w'] / 2 + .15), ASTERISCO['z']))],
]
# ácido: mancha pegada a la pared oeste del estómago
ACIDO = elipse(-4.9, -7.0, 1.9, 1.9).simplify(.05)
ULCERA = elipse(9.7, -1.0, .75, 1.3).simplify(.04)
poli = lambda g: [[cm(x), cm(z)] for x, z in list(g.exterior.coords)[:-1]]

hoyo = dict(
    name='La Gran Operación',
    tip='Sube por la tela y cuélate cuando el asterisco se abra. Dentro, elige: por la derecha, el colon te empuja, pero hay una úlcera; por la izquierda, afina hasta la vía del fondo, un tubo que va directo al pulmón, o baja por el intestino delgado, más lento. En el estómago, esquiva el hueso y el ácido. Al final, salta el foso del pecho o rodéalo por el pulmón: el hoyo está en el corazón',
    par=10, maxStrokes=22, theme='operacion', mapsOnly=True,
    model=dict(url='/models/operacion-blender.glb', hide=['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes', 'walls', 'pits'], far=300),
    minimap=True, roundWalls=True, liftTracks=True, aimYaw=0,
    tee=list(SALIDA), cup=list(HOYO),
    outline=contorno, walls=muros,
    ramps=[SALTO],
    windmills=[dict(x=ASTERISCO['x'], z=ASTERISCO['z'], w=ASTERISCO['w'], depth=0.6, gateZ=ASTERISCO['z'], face=1, blades=3, speed=0.5, phase=0, half=0.12)],   # el asterisco: 3 s abierto, 1,2 s cerrado
    movers=[                                                                       # píldoras
        dict(x=-4.2, z=12.9, w=0.4, d=0.9, axis='z', range=0.55, speed=1.1, phase=0),      # guarda la vía
        dict(x=0, z=6.0, w=0.4, d=0.9, axis='z', range=0.5, speed=1.2, phase=1),
    ],
    spinners=[dict(x=-0.9, z=-5.9, len=2.6, speed=1.0), dict(x=-7.6, z=-15.4, len=1.6, speed=-1.1)],       # huesos
    bumpers=[dict(x=6.5, z=-10.9, r=0.4), dict(x=8.9, z=-13.6, r=0.45), dict(x=7.3, z=-16.8, r=0.4), dict(x=-1.3, z=-19.3, r=0.38), dict(x=2.3, z=-19.3, r=0.38)],   # glóbulos rojos
    sand=[dict(x=-2.6, z=25.6, w=1.4, d=1.4), dict(x=2.7, z=27.8, w=1.4, d=1.4), dict(x=-2.4, z=-8.7, w=1.8, d=1.0)],         # algodones
    boosts=[                                                                       # el colon empuja (peristalsis)
        dict(x=3.8, z=13.0, w=1.6, d=1.8, dir=[1, 0], speed=10.5),
        dict(x=8.5, z=8.0, w=1.8, d=1.6, dir=[0, -1], speed=11),
        dict(x=8.9, z=3.2, w=1.8, d=1.6, dir=[0, -1], speed=11),
        dict(x=-3.0, z=9.0, w=1.6, d=1.8, dir=[1, 0], speed=9),
        dict(x=3.0, z=6.0, w=1.6, d=1.8, dir=[-1, 0], speed=9),
        dict(x=6.4, z=-5.8, w=1.6, d=1.8, dir=[-1, 0], speed=6),                  # del colon al estómago
    ],
    portals=[TUBO],
    slopes=[dict(x=0, z=cm((CUESTA[2] + CUESTA[3]) / 2), w=cm(CUESTA[1] - CUESTA[0]), d=cm(CUESTA[3] - CUESTA[2]), dir=[0, 1], base=H_CAMA, accel=round((H_CUERPO - H_CAMA) * 9.8 / (CUESTA[3] - CUESTA[2] - .6), 3))],
    pits=[dict(open=True, poly=poli(ACIDO)), dict(open=True, poly=poli(ULCERA)), dict(open=True, poly=caja4(*FOSO_PECHO))],
    levels=[dict(h=H_CUERPO, poly=caja4(-40, -40, 40, CUESTA[2])), dict(h=H_CAMA, poly=caja4(-40, CUESTA[2], 40, 50))],
    # los siguen los rivales: colon, estómago y pulmón derecho
    waypoints=[[0, 22.5], [0, 14], [3.8, 13], [8.2, 11], [8.6, 6], [8.6, 0.5], [7.8, -5.2], [2.2, -6.2], [0.6, -9.6], [4, -10.4], [8.2, -13], [7.4, -18.2]],
)


def js(v, n=0):
    """El hoyo como código de courses.js: objetos en varias líneas solo en el primer nivel."""
    if isinstance(v, dict):
        if n == 0:
            return '{\n' + ''.join(f'    {k}: {js(x, 1)},\n' for k, x in v.items()) + '  }'
        return '{ ' + ', '.join(f'{k}: {js(x, n + 1)}' for k, x in v.items()) + ' }'
    if isinstance(v, (list, tuple)):
        s = [js(x, n + 1) for x in v]
        if n == 1 and len(s) > 2:
            filas, fila = [], ''
            for x in s:
                if fila and len(fila) + len(x) > 118:
                    filas.append(fila); fila = ''
                fila += x + ', '
            return '[\n' + ''.join(f'      {f.rstrip()}\n' for f in [*filas, fila]) + '    ]'
        return '[' + ', '.join(s) + ']'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, str):
        return "'" + v.replace('\\', '\\\\').replace("'", "\\'") + "'"
    return f'{v:g}' if abs(v) < 1e5 and float(f'{v:g}') == v else repr(v)


def a_courses(f):
    raw = f.read_bytes().decode('utf8')
    crlf = '\r\n' in raw
    txt = raw.replace('\r\n', '\n')
    if txt.count(INI) != 1 or txt.count(FIN) != 1:
        raise SystemExit(f'{f}: faltan las marcas {INI} y {FIN}: no se toca')
    cuerpo = f'{INI}\n  {js(hoyo)},\n  {FIN}'
    txt = re.sub(re.escape(INI) + r'.*?' + re.escape(FIN), lambda _: cuerpo, txt, flags=re.S)
    f.write_bytes((txt.replace('\n', '\r\n') if crlf else txt).encode('utf8'))
    print('hoyo escrito en', f)


def plano(f, e=26):
    """Dibujo cenital para revisarlo con la persona."""
    from PIL import Image, ImageDraw, ImageFont
    X0, Z0, W, H = -14, -24, 28, 58
    im = Image.new('RGB', (W * e, H * e), '#2e6f78'); d = ImageDraw.Draw(im); fu = ImageFont.truetype('arial.ttf', 17)
    P = lambda pts: [((x - X0) * e, (z - Z0) * e) for x, z in pts]
    pol = lambda pts, c: d.polygon(P(pts), fill=c)
    rec = lambda q, c: pol(caja4(q['x'] - q['w'] / 2, q['z'] - q['d'] / 2, q['x'] + q['w'] / 2, q['z'] + q['d'] / 2), c)
    d.rounded_rectangle([*P([(-11.8, -22.5)])[0], *P([(11.8, 17)])[0]], 90, fill='#a9d8cf')
    pol(contorno, '#ee9f97')
    pol(ZONAS['cama'].exterior.coords, '#5fc0b4'); pol([(x, z) for x, z in CORAZON.exterior.coords], '#e0342c')
    pol(ZONAS['lengua'].exterior.coords, '#e6c9a0')
    for h in HUECOS:
        pol(h.exterior.coords, '#a9d8cf')
    for q in hoyo['sand']: rec(q, '#ffffff')
    for q in hoyo['boosts']: rec(q, '#8dff9a')
    for q, c in zip(hoyo['pits'], ('#59c81e', '#3a1220', '#3a1220')): pol(q['poly'], c)
    rec(SALTO, '#d9a866')
    for a, b in [*muros, *zip(contorno, contorno[1:] + contorno[:1])]: d.line(P([a, b]), fill='#c9d2d8', width=int(.3 * e))
    for q in hoyo['movers']:
        rec({**q, 'w': q['w'] + 2 * q['range'] * (q['axis'] == 'x'), 'd': q['d'] + 2 * q['range'] * (q['axis'] == 'z')}, '#f7c9c4'); rec(q, '#f39a1f')
    circ = lambda x, z, r, c: d.ellipse([*P([(x - r, z - r)])[0], *P([(x + r, z + r)])[0]], fill=c)
    for q in hoyo['spinners']:
        circ(q['x'], q['z'], q['len'] / 2 + .15, '#f2b5a5'); d.line(P([(q['x'] - q['len'] / 2, q['z']), (q['x'] + q['len'] / 2, q['z'])]), fill='#fffbe8', width=9)
    for q in hoyo['bumpers']: circ(q['x'], q['z'], q['r'], '#b3121b')
    d.line(P([TUBO['a'], (-11.3, 9), (-11.3, -9), TUBO['b']]), fill='#8fdcff', width=12); circ(*TUBO['a'], .45, '#1673b8')
    A = ASTERISCO
    for k in range(4): a = k * math.pi / 4; d.line(P([(A['x'] - 1.3 * math.cos(a), A['z'] - 1.3 * math.sin(a)), (A['x'] + 1.3 * math.cos(a), A['z'] + 1.3 * math.sin(a))]), fill='#f07a1c', width=12)
    circ(*SALIDA, .3, '#ffffff'); circ(*HOYO, .3, '#111111')
    for t, x, z in (('Salida', .6, 27.3), ('Asterisco: se abre y se cierra', 1.8, 16.6), ('Colon', 10.1, 5), ('Úlcera', 10.7, -1.4), ('Intestino delgado', -2.2, 7.1), ('Tubo', -11.2, 13.8), ('Estómago', -3, -4), ('Ácido', -5.6, -7.4), ('Salto', 2.1, -12), ('Pulmón', 9.9, -14.5), ('Pulmón', -10.6, -17.5), ('Corazón', -.9, -20.4)):
        d.text(P([(x, z)])[0], t, font=fu, fill='#10222a', stroke_width=3, stroke_fill='#ffffff')
    im.save(f); print('plano en', f)


if __name__ == '__main__':
    arg = lambda k: (sys.argv[sys.argv.index(k) + 1:] + [''])[0]
    (HERE / 'trazado.json').write_text(json.dumps(hoyo, ensure_ascii=False, indent=1), encoding='utf8')
    b = suelo.bounds
    print(f'trazado.json: contorno {len(contorno)}, muros {len(muros)}, {b[2] - b[0]:.1f} x {b[3] - b[1]:.1f} m, suelo {suelo.area:.0f} m2, huecos {[round(h.area, 2) for h in HUECOS]}')
    if '--plano' in sys.argv:
        plano(arg('--plano'))
    if '--courses' in sys.argv:
        a_courses(ROOT / 'src/game/courses.js')
