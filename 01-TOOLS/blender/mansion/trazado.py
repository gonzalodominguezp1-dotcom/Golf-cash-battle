"""Trazado de La Mansión Encantada, en coordenadas del juego (x, z), -z = delante (norte).

Una sola fuente: contorno, muros, fosos, cuestas y alturas salen de aquí como números fijos a cm. La física es plana.

    python 01-TOOLS/blender/mansion/trazado.py              # escribe trazado.json (el hoyo entero, para difficulty-lab --json)
    python 01-TOOLS/blender/mansion/trazado.py --courses    # además, mete el hoyo en src/game/courses.js, entre las marcas
    python 01-TOOLS/blender/mansion/trazado.py --courses F  # lo mismo en otro fichero (para probarlo)
    python 01-TOOLS/blender/mansion/trazado.py --plano F    # además, la planta en PNG

--courses necesita dos líneas en courses.js, donde vaya el hoyo dentro de COURSE_SLOTS (al final):
    // <mansion: generado por 01-TOOLS/blender/mansion/trazado.py>
    // </mansion>

Hace falta un Python con shapely (y Pillow para --plano).
"""
import json
import math
import re
import sys
from pathlib import Path

from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
INI, FIN = '// <mansion: generado por 01-TOOLS/blender/mansion/trazado.py>', '// </mansion>'
MURO, BOLA = 0.15, 0.13        # medio grueso de un muro y radio de la bola (physics.js)
HOLGURA = 0.05                 # lo que se apartan los fosos del eje de los muros (openEdges esconde los que caen dentro)

cm = lambda v: round(v, 2) + 0.0
anillo = lambda r: [[cm(x), cm(z)] for x, z in list(r.coords)[:-1]]


def caja(x0, z0, x1, z1):
    return box(min(x0, x1), min(z0, z1), max(x0, x1), max(z0, z1))


def achaflanada(x0, z0, x1, z1, c):
    """Rectángulo con las cuatro esquinas cortadas a c."""
    return Polygon([(x0 + c, z0), (x1 - c, z0), (x1, z0 + c), (x1, z1 - c), (x1 - c, z1), (x0 + c, z1), (x0, z1 - c), (x0, z0 + c)])


def tira(*pts):
    """Muro en línea quebrada."""
    return [[[cm(x) for x in a], [cm(x) for x in b]] for a, b in zip(pts, pts[1:])]


def bloque(x0, z0, x1, z1):
    """Mueble macizo: muro cerrado cuyas caras quedan en x0..x1 y z0..z1 (el muro engorda MURO por cada lado)."""
    a, b, c, d = x0 + MURO, x1 - MURO, z0 + MURO, z1 - MURO
    return tira((a, c), (b, c), (b, d), (a, d), (a, c))


# ---------- alturas (solo se ven) ----------
H_JARDIN, H_CASA, H_ALTA, H_CRIPTA = 0, 0.45, 1.4, 0

# ---------- fuera ----------
SALIDA = (8.8, 20.0)
X_VERJA, W_VERJA = -8.4, 2.4            # paso del cementerio al jardín
CEMENTERIO = Polygon([(-9.4, 12.2), (9.2, 12.2), (11, 13.8), (11, 21.2), (9.8, 22.4), (-7.4, 22.4), (-11, 19.4), (-11, 13.8)])
X_FOSO = (-3.6, -2.5)                   # orillas del foso; en medio falta el puente
Z_PUENTE, Z_PATIO = 7.2, 4.8
PATIO_O = Polygon([(-10, Z_PATIO), (X_FOSO[0], Z_PATIO), (X_FOSO[0], 11.4), (-11, 11.4), (-11, 5.8)])
# los pretiles de la escalinata: abocinados, para embocar la puerta desde el sur, y altos por el oeste, para que el
# salto en diagonal no entre de un golpe
JARDIN = Polygon([(X_FOSO[1], 2.8), (-1.8, 0.6), (1.0, 0.6), (1.7, 2.8), (4, 0.6), (8.6, 0.6), (11, 2.6), (11, 8), (7.6, 11.4), (X_FOSO[1], 11.4)])
POZAS = [(-8.4, Z_PUENTE, 1.5), (0, Z_PUENTE, 2.0)]    # hondonadas que recogen la bola: tras la verja y donde cae el salto
SALTO = dict(x=-4.6, z=Z_PUENTE, w=2.0, d=2.6, dir=[1, 0], h=0.32, lift=0.5, maxV=8.5)   # la mitad oeste del puente: el labio, en la orilla
CAIDA = (5.3, 9.1)                     # la mitad este (z): por aquí la orilla no lleva pretil
# ---------- la casa ----------
X_PUERTA, W_PUERTA = -0.4, 2.5
VESTIBULO = Polygon([(-3.6, -13), (4.2, -13), (4.2, -3.4), (3.2, -2.4), (-3.6, -2.4), (-4.6, -3.4), (-4.6, -12)])
Z_BAJA, Z_ALTA = -15.5, -19.5           # pie y labio de las dos escaleras
BIBLIOTECA = Polygon([(-12, Z_BAJA), (-5.4, Z_BAJA), (-5.4, -2.4), (-9.6, -2.4), (-12, -4.8)])    # el chaflán guía la bola hacia la escalera
W_ESCALERA = 3.4
ESCALERA = caja(-12, Z_ALTA - 0.1, -12 + W_ESCALERA, Z_BAJA + 0.1)
# las esquinas en diagonal llevan la bola: de la escalera a la galería y de la galería a la bajada
GALERIA = Polygon([(-8.2, -24), (5.6, -24), (9.6, -20), (9.6, Z_ALTA), (-12, Z_ALTA), (-12, -20.2)])
X_RAMPA = (6.0, 9.6)
RAMPA = caja(X_RAMPA[0], Z_ALTA - 0.1, X_RAMPA[1], Z_BAJA + 0.1)
CRIPTA = Polygon([(5.8, Z_BAJA), (12, Z_BAJA), (12, -4.8), (11, -3), (8.9, -2.4), (6.8, -3), (5.8, -4.8)])
Z_BIBLIO = -4.9                         # puerta del vestíbulo a la biblioteca
Z_ESPEJO, W_NICHO = -11.6, 1.24          # el espejo, en un nicho de la pared del este, al fondo del vestíbulo
NICHO = caja(4.1, Z_ESPEJO - W_NICHO / 2 - MURO, 5.0, Z_ESPEJO + W_NICHO / 2 + MURO)

suelo = unary_union([
    CEMENTERIO, PATIO_O, caja(X_FOSO[0] - 0.1, Z_PATIO, X_FOSO[1] + 0.1, 11.4), JARDIN, caja(X_VERJA - W_VERJA / 2, 11.3, X_VERJA + W_VERJA / 2, 12.3),
    caja(X_PUERTA - W_PUERTA / 2 - MURO, -2.5, X_PUERTA + W_PUERTA / 2 + MURO, 0.7),
    VESTIBULO, BIBLIOTECA, caja(-5.5, Z_BIBLIO - 1.45, -4.5, Z_BIBLIO + 1.45), ESCALERA, GALERIA, RAMPA, CRIPTA, NICHO,
]).simplify(0.004)
assert suelo.geom_type == 'Polygon' and not suelo.interiors, (suelo.geom_type, suelo.geom_type == 'Polygon' and len(suelo.interiors))
contorno = anillo(suelo.exterior)

# ---------- muros sueltos ----------
# el cementerio: dos filas de lápidas de valla a valla. Se pasa entre ellas, no hay camino que las rodee
PANTEONES = [*tira((3.4, 22.25), (3.4, 17.85), (5.4, 17.85), (5.4, 22.25)),          # contra la valla del sur
             *tira((-7.05, 12.35), (-4.4, 14.6), (-4.4, 16.45), (-2.4, 16.45), (-2.4, 12.35))]      # contra la del norte; su costado encara la verja
# primera fila (x 4.4): paso junto a la valla, paso estrecho entre las dos lápidas y paso ancho junto al panteón. Segunda
# fila (x -3.4): tres pasos. Las otras dos, sueltas, tapan las esquinas de detrás de cada fila
LAPIDAS = [(4.4, 14.0), (4.4, 15.5), (-3.4, 18.5), (-3.4, 20.6), (0.9, 19.6), (-7.4, 20.2)]
VELAS = [(10.4, -4.4)]                    # candelabro: tapa el rebote por el este hacia el hoyo
ARBOL = (-7.4, 9.1)                       # árbol muerto: entre la verja y el puente, para que haya que colocarse
z0p, z1p = Z_PUENTE - SALTO['d'] / 2, Z_PUENTE + SALTO['d'] / 2
X_PRETIL = SALTO['x'] - SALTO['w'] / 2 - 0.7      # el pretil del puente empieza antes que la rampa: no se salta en diagonal hacia la puerta
SETOS = [                                # pretil del foso: falta en el puente. Los costados de la rampa también son muro
    *tira((X_FOSO[0], Z_PATIO + 0.15), (X_FOSO[0], z0p), (X_PRETIL, z0p)),
    *tira((X_PRETIL, z1p), (X_FOSO[0], z1p), (X_FOSO[0], 11.25)),
    *tira((X_FOSO[1], Z_PATIO + 0.15), (X_FOSO[1], CAIDA[0])), *tira((X_FOSO[1], CAIDA[1]), (X_FOSO[1], 11.25)),
]
ESTANTES = [*tira((-5.55, -8.6), (-7.3, -8.6))]
CRIPTAS = [*tira((8.9, -11.6), (11.85, -11.6)), *tira((5.95, -7.3), (9.5, -7.3))]
BIOMBO = tira((0.3, -10.2), (4.05, -10.2))   # tapa el espejo: hay que entrar por el oeste
# ---------- el atajo del árbol ----------
# acelerador -> paso estrecho entre las dos lápidas -> rampa -> el árbol muerto, plantado en el panteón del norte, manda la
# bola por encima de la valla al jardín, pasado el puente. El árbol (trees) solo lo toca la bola que vuela
ACELERA_LAPIDAS = dict(x=6.6, z=14.75, w=1.8, d=1.3, dir=[-1, 0], speed=10)
ACELERA_ESCALERA = dict(x=-10.3, z=-13.9, w=2.6, d=1.6, dir=[0, -1], speed=10)
SALTO_ARBOL = dict(x=-0.7, z=14.5, w=1.6, d=1.8, dir=[-1, 0], h=0.4, lift=0.78, maxV=6.85)
REBOTE = dict(x=-3.3, z=14.3, r=0.66, h=3.2)
COSTADOS = []
for l in (1, -1):
    COSTADOS += tira(*[(SALTO_ARBOL['x'] + k * SALTO_ARBOL['w'] / 2, SALTO_ARBOL['z'] + l * SALTO_ARBOL['d'] / 2) for k in (1, -1)])
# el interior del panteón es una fosa abierta: la bola que se queda corta vuelve al sitio del golpe (si no, quedaría encerrada)
FOSA = Polygon([(-7.05, 12.35), (-4.4, 14.6), (-4.4, 16.45), (-2.4, 16.45), (-2.4, 12.2), (-7.05, 12.2)])
muros = [*COSTADOS, *PANTEONES, *SETOS, *ESTANTES, *BIOMBO, *CRIPTAS]

# ---------- fosos ----------
eje = unary_union([LineString(s) for s in muros] + [suelo.exterior]).buffer(HOLGURA, cap_style='square', join_style='mitre')
GRIETAS = [caja(5.8, -8.3, 7.4, -7.3), caja(10.4, -11.6, 12, -10.6)]
FOSOS = [caja(X_FOSO[0], Z_PATIO, X_FOSO[1], 11.4), *GRIETAS, FOSA]


def foso(p):
    g = p.difference(eje)
    return anillo((max(g.geoms, key=lambda q: q.area) if hasattr(g, 'geoms') else g).exterior)


def cuesta(x, z0, z1, w, base, sube):
    """Cuesta recta a lo largo de z: arriba en z0, abajo en z1 (z0 < z1, así que baja hacia el sur)."""
    d = z1 - z0
    return dict(x=cm(x), z=cm((z0 + z1) / 2), w=cm(w), d=cm(d), dir=[0, 1], base=base, accel=round(sube * 9.8 / (d - 0.6), 3))


nivel = lambda x0, z0, x1, z1, h: dict(h=h, poly=[[x0, z0], [x1, z0], [x1, z1], [x0, z1]])
CUESTAS = [
    cuesta(X_PUERTA, -1.8, 0.7, W_PUERTA + 2 * MURO, H_JARDIN, H_CASA),
    cuesta(-12 + W_ESCALERA / 2, Z_ALTA, Z_BAJA, W_ESCALERA, H_CASA, H_ALTA - H_CASA),
    cuesta(sum(X_RAMPA) / 2, Z_ALTA, Z_BAJA, X_RAMPA[1] - X_RAMPA[0], H_CRIPTA, H_ALTA - H_CRIPTA),
]

ESPEJO = (4.5, Z_ESPEJO)
SALE = (10.4, -14.8)
hoyo = dict(
    name='La Mansión Encantada',
    tip='Cruza el cementerio entre las lápidas y salta el puente roto; o arriesga: acelera entre las dos primeras, sube la rampa y rebota en el árbol muerto, que te lanza al otro lado del foso. En el puente, a media fuerza caes frente a la puerta; flojo, al foso; a tope, lejos de la escalinata. Dentro, espera a la lámpara y elige: el espejo del fondo a la derecha deja en la cripta, pero la entrada es estrecha; por la biblioteca y la escalera es más largo, con fantasmas y una corriente que empuja',
    par=14, maxStrokes=25, theme='mansion', mapsOnly=True,
    model=dict(url='/models/mansion-blender.glb', hide=['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes'], far=400, ceilingY=4.6, indoor=[-13, -25, 13, -2.3]),
    minimap=True, roundWalls=True, openEdges=True, aimYaw=-0.6,
    tee=list(SALIDA), cup=[7.9, -4.5],
    outline=contorno, walls=muros,
    bumpers=[dict(x=x, z=z, r=0.27) for x, z in [*LAPIDAS, *VELAS]] + [dict(x=ARBOL[0], z=ARBOL[1], r=0.3)],
    sand=[dict(x=-8.4, z=10.8, w=4.4, d=1.0), dict(x=7.4, z=7.2, w=2.4, d=3.6), dict(x=10.6, z=-13.3, w=2.3, d=1.4),
          dict(x=7.3, z=-11.4, w=2.6, d=1.0)],
    mounds=[*(dict(x=x, z=z, top=0.3, base=r, accel=-1.6) for x, z, r in POZAS)],   # el hoyo, en llano (lo pidió el usuario)
    spinners=[dict(x=-0.4, z=-7.2, len=2.8, speed=0.9)],
    movers=[dict(x=-7.7, z=-11.6, w=0.6, d=0.6, axis='x', range=1.4, speed=0.8),
            dict(x=-1, z=-22, w=0.6, d=0.6, axis='z', range=1.2, speed=0.7)],
    # la corriente helada de la galería: quien toma el camino largo llega a la bajada con un golpe normal
    boosts=[ACELERA_LAPIDAS, ACELERA_ESCALERA, dict(x=2.2, z=-21.75, w=1.2, d=4.2, dir=[1, 0], speed=10)],
    slopes=CUESTAS,
    levels=[nivel(-13, -25, 13, Z_ALTA, H_ALTA), nivel(-13, Z_BAJA, 5.3, -1.8, H_CASA)],
    ramps=[SALTO, SALTO_ARBOL],
    trees=[REBOTE],
    pits=[dict(open=True, poly=foso(p)) for p in FOSOS],
    portals=[dict(a=list(ESPEJO), b=list(SALE), r=cm(W_NICHO / 2 - BOLA + 0.02), face=[0, 1],
                  arch=dict(face=[-1, 0]))],
    # para los rivales, que solo apuntan a lo que ven. Van por el espejo; el del portal es su `a`
    waypoints=[[8, 16.2], [1, 16.2], [-7, 17.4], [-8.8, 10.4], [-8.8, Z_PUENTE], [0.4, Z_PUENTE], [X_PUERTA, -4.2], [-2.4, Z_ESPEJO],
               list(ESPEJO), [7.4, -12.4], [10.7, -8.2]],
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
    E, x0, z0, x1, z1 = 30, -14, -26, 14, 24.5
    P = lambda p: ((p[0] - x0) * E, (p[1] - z0) * E)
    im = Image.new('RGB', (int((x1 - x0) * E), int((z1 - z0) * E)), '#26302a'); d = ImageDraw.Draw(im)
    pol = lambda q, c: d.polygon([P(p) for p in q], fill=c)
    rect = lambda r, **k: d.rectangle([P((r['x'] - r['w'] / 2, r['z'] - r['d'] / 2)), P((r['x'] + r['w'] / 2, r['z'] + r['d'] / 2))], **k)
    disco = lambda p, r, **k: d.ellipse([P((p[0] - r, p[1] - r)), P((p[0] + r, p[1] + r))], **k)
    # la casa: la planta maciza sobre la que se abren las salas
    d.rectangle([P((-12.6, -24.6)), P((12.6, 0))], fill='#5a4a58')
    pol(h['outline'], '#46643f')
    casa = suelo.intersection(caja(-13, -25, 13, 0))
    for g in getattr(casa, 'geoms', [casa]):
        pol(list(g.exterior.coords), '#8a6a4c')
    for s in h['slopes']:
        rect(s, fill='#b08c62')
        for k in range(1, 5):
            z = s['z'] - s['d'] / 2 + s['d'] * k / 5
            d.line([P((s['x'] - .3, z - .15)), P((s['x'], z + .15)), P((s['x'] + .3, z - .15))], fill='#f0e0c0', width=3)
    for s in h['sand']:
        rect(s, fill='#a89a70')
    for p in h['pits']:
        pol(p['poly'], '#101a24')
    for r in h['ramps']:
        rect(r, fill='#b0793c')
    n = h['outline']
    for k, (a, b) in enumerate([*zip(n, n[1:] + n[:1]), *h['walls']]):
        alto = max(a[1], b[1]) <= 0.65 and min(a[1], b[1]) < 0.6
        c = '#e8d8c0' if alto and k < len(n) else '#e0a040' if k >= len(n) else '#9aa89a'
        d.line([P(a), P(b)], fill=c, width=int(.3 * E))
        for q in (a, b):
            disco(q, .15, fill=c)
    for m in h['mounds']:
        disco((m['x'], m['z']), m['base'], outline='#8fd0a0', width=2)
    for p in h['portals']:
        disco(p['a'], p['r'], fill='#a05cff'); disco(p['b'], .3, outline='#ff70d0', width=4)
    for m in h['movers']:
        rect(m, fill='#dfe8ff')
        r = dict(m, w=m['w'] + 2 * m['range']) if m['axis'] == 'x' else dict(m, d=m['d'] + 2 * m['range'])
        rect(r, outline='#dfe8ff', width=2)
    for s in h['spinners']:
        disco((s['x'], s['z']), s['len'] / 2, outline='#ffd24a', width=2)
        d.line([P((s['x'] - s['len'] / 2, s['z'])), P((s['x'] + s['len'] / 2, s['z']))], fill='#ffd24a', width=int(.3 * E))
    for q in h['boosts']:
        rect(q, outline='#40e8ff', width=4)
    for b in h['bumpers']:
        disco((b['x'], b['z']), b['r'], fill='#c0c8d0')
    for i, w in enumerate(h['waypoints']):
        disco(w, .1, fill='#fff'); d.text(P((w[0] + .15, w[1])), str(i), fill='#fff')
    disco(h['cup'], .24, fill='#000', outline='#fff', width=2); disco(h['tee'], .2, fill='#fff')
    im.save(f)
    print('planta en', f)


if __name__ == '__main__':
    arg = lambda k: (sys.argv[sys.argv.index(k) + 1:] + [''])[0]
    (HERE / 'trazado.json').write_text(json.dumps(hoyo, ensure_ascii=False, indent=1), encoding='utf8')
    b = suelo.bounds
    print(f'trazado.json: contorno {len(contorno)}, muros {len(muros)}, {b[2] - b[0]:.1f} x {b[3] - b[1]:.1f} m, suelo {suelo.area:.0f} m2')
    if '--courses' in sys.argv:
        f = arg('--courses')
        a_courses(Path(f) if f and not f.startswith('--') else ROOT / 'src/game/courses.js')
    if '--plano' in sys.argv:
        plano(arg('--plano'), json.loads((HERE / 'trazado.json').read_text(encoding='utf8')))
