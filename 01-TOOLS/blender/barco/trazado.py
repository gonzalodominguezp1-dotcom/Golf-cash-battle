"""Trazado de El Barco del Kraken, en coordenadas del juego (x, z). Se juega de la proa (z +) a la popa (z -); x + = estribor.

Una sola fuente: contorno, muros, agua, cuestas y alturas salen de aquí como números fijos a cm. La física es plana.

    python 01-TOOLS/blender/barco/trazado.py              # escribe trazado.json (el hoyo entero, para difficulty-lab --json)
    python 01-TOOLS/blender/barco/trazado.py --courses    # además, mete el hoyo en src/game/courses.js, entre las marcas
    python 01-TOOLS/blender/barco/trazado.py --plano F    # además, la planta en PNG

--courses necesita dos líneas en courses.js, donde vaya el hoyo dentro de COURSE_SLOTS (al final):
    // <barco: generado por 01-TOOLS/blender/barco/trazado.py>
    // </barco>

Hace falta un Python con shapely (y Pillow para --plano).
"""
import json
import re
import sys
from pathlib import Path

from shapely.geometry import Polygon, box
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
INI, FIN = '// <barco: generado por 01-TOOLS/blender/barco/trazado.py>', '// </barco>'

cm = lambda v: round(v, 2) + 0.0
anillo = lambda r: [[cm(x), cm(z)] for x, z in list(r.coords)[:-1]]


def caja(x0, z0, x1, z1):
    return box(min(x0, x1), min(z0, z1), max(x0, x1), max(z0, z1))


def tira(*pts):
    """Muro en línea quebrada."""
    return [[[cm(x) for x in a], [cm(x) for x in b]] for a, b in zip(pts, pts[1:])]


# ---------- alturas (solo se ven) ----------
H_PROA, H_POPA = 1.0, 1.3
# ---------- proa: dos caminos alrededor del trinquete ----------
SALIDA = (0, 26.2)
Z_PROA, Z_PIE = 14.6, 11.0               # labio y pie de las dos bajadas a la cubierta
X_BABOR, W_BABOR = -4.4, 3.0             # bajada ancha
X_ESTRIBOR, W_ESTRIBOR = 4.5, 1.7        # bajada estrecha, con acelerador
PROA = Polygon([(-1.2, 27.5), (1.2, 27.5), (1.45, 24.9), (5.35, 20.6), (5.35, Z_PROA), (3.65, Z_PROA), (2.4, Z_PROA + 0.9), (-2.0, Z_PROA + 0.9),
                (-2.9, Z_PROA), (-5.9, Z_PROA), (-6.2, 20.4), (-1.45, 25.1)])
TRINQUETE = (0.2, 19.3)                  # el palo, en una isla cerrada
ISLA_PROA = [(0.5, 23.3), (3.0, 20.9), (3.75, 19.6), (3.75, 16.6), (2.2, 17.0), (-1.3, 17.0), (-2.2, 19.4)]
# ---------- cubierta principal: dos calles y dos tentáculos que golpean por turnos ----------
X_CUB = 7.2
Z_BRECHA = (-3.4, -6.8)
CUBIERTA = Polygon([(-6.2, Z_PIE), (6.2, Z_PIE), (X_CUB, 10), (X_CUB, Z_BRECHA[0]), (-X_CUB, Z_BRECHA[0]), (-X_CUB, 10)])
X_ESC = 1.3                              # medio ancho de la escotilla con el palo mayor
MAYOR = (0, 1.4)
ESCOTILLA = [(-X_ESC, 7.9), (X_ESC, 7.9), (X_ESC, 0.2), (0, -0.6), (-X_ESC, 0.2)]
Z_TENT = 5.6                             # donde caen los tentáculos, uno por calle
W_TENT = X_CUB - X_ESC
# ---------- brecha ----------
SALTO = dict(x=-3.8, z=-2.4, w=2.2, d=1.9, dir=[0, -1], h=0.34, lift=0.52, maxV=8)
X_TABLON, W_TABLON = 3.6, 1.06           # la pasarela, sin barandilla
# ---------- combés de popa y las dos escaleras ----------
Z_COMBES, Z_ALTO = -11.6, -15.4          # pie y labio de las escaleras
COMBES = Polygon([(-X_CUB, Z_BRECHA[1]), (X_CUB, Z_BRECHA[1]), (X_CUB, -10.6), (6.1, Z_COMBES), (-6.4, Z_COMBES), (-X_CUB, -10.6)])
E_BABOR, W_EBABOR = -4.7, 3.0
E_ESTRIBOR, W_EESTRIBOR = 4.9, 2.0
CABRESTANTE = dict(x=0.2, z=-9.2, len=2.8, speed=0.9)
# ---------- castillo de popa ----------
POPA = Polygon([(-6.4, Z_ALTO), (6.2, Z_ALTO), (6.2, -20.5), (5.6, -23.2), (4.2, -25.4), (2.2, -26.7), (-2.2, -26.7), (-4.2, -25.4), (-5.6, -23.2), (-6.4, -20.5)])
HOYO = (0, -22.7)
TIMON = (0, -25.2)

calle = lambda x, w, z0, z1: caja(x - w / 2, z0, x + w / 2, z1)
suelo = unary_union([
    PROA, calle(X_BABOR, W_BABOR, Z_PIE - 0.1, Z_PROA + 0.1), calle(X_ESTRIBOR, W_ESTRIBOR, Z_PIE - 0.1, Z_PROA + 0.1),
    CUBIERTA, caja(-X_CUB, Z_BRECHA[0] + 0.1, X_CUB, Z_BRECHA[1] - 0.1), COMBES,
    calle(E_BABOR, W_EBABOR, Z_ALTO - 0.1, Z_COMBES + 0.1), calle(E_ESTRIBOR, W_EESTRIBOR, Z_ALTO - 0.1, Z_COMBES + 0.1), POPA,
]).simplify(0.004)
# entre las dos bajadas y entre las dos escaleras no hay pista: son huecos del contorno, y un contorno no puede llevarlos.
# Van como islas cerradas de muro (la bola no entra)
HUECOS = [Polygon(r) for r in suelo.interiors]
contorno = anillo(suelo.exterior)

# ---------- muros sueltos ----------
sb, st = SALTO['x'] - SALTO['w'] / 2, SALTO['x'] + SALTO['w'] / 2
z_pie = SALTO['z'] + SALTO['d'] / 2
tb, te = X_TABLON - W_TABLON / 2 - 0.15, X_TABLON + W_TABLON / 2 + 0.15
muros = [
    *[s for h in HUECOS for s in tira(*h.exterior.coords)],
    *tira(*ISLA_PROA, ISLA_PROA[0]), *tira(*ESCOTILLA, ESCOTILLA[0]),
    # carga: una calle en ese a cada lado
    *tira((-X_CUB + 0.15, 2.6), (-3.9, 2.6)), *tira((-X_ESC - 0.15, 0.6), (-4.6, 0.6)), *tira((X_ESC + 0.15, 3.0), (4.7, 3.0)), *tira((X_CUB - 0.15, 0.6), (3.9, 0.6)),
    # borda rota: solo se cruza por la rampa y por la pasarela
    *tira((-X_CUB + 0.15, z_pie + 0.2), (sb, z_pie), (sb, Z_BRECHA[0])), *tira((st, Z_BRECHA[0]), (st, z_pie), (1.0, Z_BRECHA[0] + 0.15), (tb, Z_BRECHA[0] + 0.15)),
    *tira((te, Z_BRECHA[0] + 0.15), (5.6, Z_BRECHA[0] + 0.15), (X_CUB - 0.15, -1.9)),
    # el cañón cruzado delante de la escalera ancha: se entra de lado
    *tira((-X_CUB + 0.15, -9.9), (-4.4, -9.9)),
    # castillo: la lumbrera y la barandilla del hoyo, abierta a estribor
    *tira((-1.5, -17.2), (1.5, -17.2), (1.5, -18.6), (-1.5, -18.6), (-1.5, -17.2)),
    *tira((-0.45, TIMON[1] + 0.2), (0.45, TIMON[1] + 0.2), (0.45, TIMON[1] - 0.2), (-0.45, TIMON[1] - 0.2), (-0.45, TIMON[1] + 0.2)),   # peana del timón
    *tira((1.7, -20.7), (-2.0, -20.7), (-2.0, -23.9)), *tira((1.7, -20.7), (1.7, -21.7)),
]

# ---------- agua ----------
xl, xr = X_TABLON - W_TABLON / 2, X_TABLON + W_TABLON / 2
AGUA = [caja(-X_CUB, Z_BRECHA[1], xl, Z_BRECHA[0]), caja(xr, Z_BRECHA[1], X_CUB, Z_BRECHA[0])]


def cuesta(x, z0, z1, w, base, sube, dir=1):
    """Cuesta recta a lo largo de z; dir 1: baja hacia +z (se sube al ir a popa), -1: baja hacia -z."""
    d = z1 - z0
    return dict(x=cm(x), z=cm((z0 + z1) / 2), w=cm(w), d=cm(d), dir=[0, dir], base=base, accel=round(sube * 9.8 / (d - 0.6), 3))


nivel = lambda z0, z1, h: dict(h=h, poly=[[-9, z0], [9, z0], [9, z1], [-9, z1]])
VUELTA, RITMO = 3, 0.62                  # golpes por giro del «molino» y su velocidad: un golpe cada 2 pi / 3 / 0,62 = 3,4 s (1 s abajo)
tentaculo = lambda x, fase, lado: dict(x=cm(x), z=Z_TENT, w=cm(W_TENT), depth=0.6, gateZ=Z_TENT, face=1, blades=VUELTA, speed=RITMO, phase=fase, half=0.24, side=lado)
hoyo = dict(
    name='El Barco del Kraken',
    tip='Rodea el palo de proa: por la izquierda hay sitio; por la derecha es estrecho, pero el acelerador te lanza. En cubierta, los tentáculos golpean por turnos: tira por el lado que quede libre. En la brecha, salta el tentáculo por la rampa con fuerza o cruza la pasarela, que no tiene barandilla. Arriba, el hoyo está delante del timón',
    par=11, maxStrokes=24, theme='barco', mapsOnly=True,
    model=dict(url='/models/barco-blender.glb', hide=['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes', 'walls', 'water'], far=500, ceilingY=5.6,
               bridges=[dict(x0=cm(xl), x1=cm(xr), z0=Z_BRECHA[1], z1=Z_BRECHA[0], h=0.42, axis='z')]),
    minimap=True, roundWalls=True, aimYaw=-0.62,
    tee=list(SALIDA), cup=list(HOYO),
    outline=contorno, walls=muros,
    bumpers=[dict(x=x, z=z, r=0.36) for x, z in [(-2.4, 4.0), (6.3, 4.2), (2.4, -1.5), (-1.9, -7.6), (3.4, -19.6)]],
    sand=[dict(x=4.6, z=19.9, w=1.25, d=1.5), dict(x=6.0, z=-0.4, w=2.0, d=1.4), dict(x=-3.4, z=-24.2, w=1.8, d=1.6)],
    spinners=[CABRESTANTE],
    movers=[dict(x=-3.9, z=-18.2, w=0.8, d=0.8, axis='x', range=1.3, speed=0.9)],
    boosts=[dict(x=X_ESTRIBOR, z=17.2, w=1.3, d=1.4, dir=[0, -1], speed=9)],
    slopes=[cuesta(X_BABOR, Z_PIE, Z_PROA, W_BABOR, 0, H_PROA, -1), cuesta(X_ESTRIBOR, Z_PIE, Z_PROA, W_ESTRIBOR, 0, H_PROA, -1),
            cuesta(E_BABOR, Z_ALTO, Z_COMBES, W_EBABOR, 0, H_POPA), cuesta(E_ESTRIBOR, Z_ALTO, Z_COMBES, W_EESTRIBOR, 0, H_POPA)],
    levels=[nivel(Z_PROA, 32, H_PROA), nivel(-32, Z_ALTO, H_POPA)],
    ramps=[SALTO],
    windmills=[tentaculo(-(X_ESC + W_TENT / 2), 0, -1), tentaculo(X_ESC + W_TENT / 2, 1.0472, 1)],
    lava=[dict(water=True, poly=anillo(a.exterior)) for a in AGUA],
    # los siguen los rivales y la línea del minimapa: por babor en proa, por estribor en cubierta y por la pasarela
    waypoints=[[-4.1, 20.5], [-5.2, 12.9], [-4.2, 9.6], [0.1, 9.3], [2.6, 9.1], [5.9, 3], [3.5, 1.9], [3.3, 0.5], [3.4, -2.6], [3.6, -7.4], [5, -11.3], [4.9, -16.4], [4.1, -21.7]],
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


def plano(f, h):
    """La planta, dibujada desde el JSON (lo mismo que lee el juego)."""
    from PIL import Image, ImageDraw
    E, x0, z0, x1, z1 = 22, -10, -30, 10, 30
    P = lambda p: ((p[0] - x0) * E, (p[1] - z0) * E)
    im = Image.new('RGB', (int((x1 - x0) * E), int((z1 - z0) * E)), '#6b4a30'); d = ImageDraw.Draw(im)
    pol = lambda q, c: d.polygon([P(p) for p in q], fill=c)
    rect = lambda r, **k: d.rectangle([P((r['x'] - r['w'] / 2, r['z'] - r['d'] / 2)), P((r['x'] + r['w'] / 2, r['z'] + r['d'] / 2))], **k)
    disco = lambda p, r, **k: d.ellipse([P((p[0] - r, p[1] - r)), P((p[0] + r, p[1] + r))], **k)
    pol(h['outline'], '#3f8f45')
    for r in HUECOS:
        pol(list(r.exterior.coords), '#6b4a30')
    for s in h['slopes']: rect(s, fill='#b08c62')
    for s in h['sand']: rect(s, fill='#d8c080')
    for l in h['lava']: pol(l['poly'], '#1d6f86')
    for r in h['ramps']: rect(r, fill='#d0934c')
    n = h['outline']
    for a, b in [*zip(n, n[1:] + n[:1]), *h['walls']]:
        d.line([P(a), P(b)], fill='#e8c890', width=int(.3 * E))
    for m in h['movers']:
        rect(m, fill='#ffffff'); rect(dict(m, w=m['w'] + 2 * m['range']) if m['axis'] == 'x' else dict(m, d=m['d'] + 2 * m['range']), outline='#ffffff')
    for s in h['spinners']: disco((s['x'], s['z']), s['len'] / 2, outline='#ffd24a', width=2)
    for w in h['windmills']: rect(dict(w, d=2 * w['half']), fill='#40404c')
    for q in h['boosts']: rect(q, outline='#40e8ff', width=3)
    for b in h['bumpers']: disco((b['x'], b['z']), b['r'], fill='#c06030')
    for i, w in enumerate(h['waypoints']): d.text(P(w), str(i), fill='#fff')
    disco(h['cup'], .24, fill='#000', outline='#fff', width=2); disco(h['tee'], .2, fill='#fff')
    im.save(f)


if __name__ == '__main__':
    arg = lambda k: (sys.argv[sys.argv.index(k) + 1:] + [''])[0]
    assert suelo.geom_type == 'Polygon', suelo.geom_type
    (HERE / 'trazado.json').write_text(json.dumps(hoyo, ensure_ascii=False, indent=1), encoding='utf8')
    b = suelo.bounds
    print(f'trazado.json: contorno {len(contorno)}, muros {len(muros)}, {b[2] - b[0]:.1f} x {b[3] - b[1]:.1f} m, suelo {suelo.area:.0f} m2, huecos {len(HUECOS)}')
    if '--courses' in sys.argv:
        f = arg('--courses')
        a_courses(Path(f) if f and not f.startswith('--') else ROOT / 'src/game/courses.js')
    if '--plano' in sys.argv:
        plano(arg('--plano'), json.loads((HERE / 'trazado.json').read_text(encoding='utf8')))
