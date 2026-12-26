"""Trazado de Salón Arcade: la planta de la referencia (02-DOCS/attachments/salon-arcade/2.webp) hecha hoyo, en
coordenadas del juego (x, z), -z = delante. Una A: dos calles unidas arriba por la mesa de los rebotes y abajo por el puente.

Una sola fuente: contorno, muros, vacíos, cuestas y alturas salen de aquí como números fijos a cm. La física es plana.

    python 01-TOOLS/blender/arcade/trazado.py              # escribe trazado.json (el hoyo entero, para difficulty-lab --json)
    python 01-TOOLS/blender/arcade/trazado.py --courses    # además, mete el hoyo en src/game/courses.js, entre las marcas
    python 01-TOOLS/blender/arcade/trazado.py --courses F  # lo mismo en otro fichero (para probarlo)
    python 01-TOOLS/blender/arcade/trazado.py --plano F    # además, la planta en PNG

--courses necesita dos líneas en courses.js, donde vaya el hoyo dentro de COURSE_SLOTS (al final):
    // <arcade: generado por 01-TOOLS/blender/arcade/trazado.py>
    // </arcade>

Las medidas de abajo son caras interiores (lo que rueda la bola). El juego guarda los ejes de los muros: MURO más afuera.
Solo usa la biblioteca estándar (y Pillow para --plano).
"""
import json
import math
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
INI, FIN = '// <arcade: generado por 01-TOOLS/blender/arcade/trazado.py>', '// </arcade>'
MURO = 0.15                    # medio grueso de un muro (physics.js)

# ---------- medidas (caras interiores) ----------
X0, X1 = 4.65, 7.65            # calles: de X0 a X1, a los dos lados
EJE = (X0 + X1) / 2
Z_SUR = 11.05                  # cierre de la calle izquierda
Z_N, Z_MESA = -12.1, -6.9      # mesa de los rebotes: muro del norte y muro interior del sur
R_ESQ = 1.5                    # esquinas de fuera
Z_ALTO = -6.3                  # labio de las dos rampas
Z_PIE_I, Z_PIE_D = -2.9, -3.5  # pie de la rampa izquierda y de la derecha
ALTO = 1.2
PUENTE = (1.2, 2.4)
TOPE_N, TOPE_S = -10.5, -8.4   # punta de los topes
FLIPPER = (1.8, 0.65)          # largo por el muro y ancho junto al tope, entre ejes (se ven 1,6 m)
SALIDA = (-EJE, 9.4)
GREEN, R_GREEN = (EJE, 9.3), 2.75
HOYO = (EJE, 9.3)
HOLGURA = 0.05                 # los vacíos se apartan del eje de los muros

cm = lambda v: round(v, 2) + 0.0


def arco(c, r, g0, g1, paso=9):
    """Puntos de un arco, en grados (0 = este, 90 = sur), con los dos extremos."""
    n = max(2, math.ceil(abs(g1 - g0) / paso))
    gs = [math.radians(g0 + (g1 - g0) * k / n) for k in range(n + 1)]
    return [[cm(c[0] + r * math.cos(g)), cm(c[1] + r * math.sin(g))] for g in gs]


def caja(x0, z0, x1, z1):
    return dict(x=cm((x0 + x1) / 2), z=cm((z0 + z1) / 2), w=cm(x1 - x0), d=cm(z1 - z0))


def cuesta(x, z0, z1, w, base, sube):
    """Cuesta recta a lo largo de z: arriba en z0, abajo en z1 (z0 < z1, así que baja hacia el sur)."""
    d = z1 - z0
    return dict(x=cm(x), z=cm((z0 + z1) / 2), w=cm(w), d=cm(d), dir=[0, 1], base=base, accel=round(sube * 9.8 / (d - 0.6), 3))


# ---------- la pista, por los ejes de los muros ----------
xa, xb = cm(X0 - MURO), cm(X1 + MURO)
zn, zm, zs = cm(Z_N - MURO), cm(Z_MESA + MURO), cm(Z_SUR + MURO)
p0, p1 = cm(PUENTE[0] - MURO), cm(PUENTE[1] + MURO)
r, rg = R_ESQ + MURO, R_GREEN + MURO
abre = math.degrees(math.asin((xb - EJE) / rg))      # media boca del green, desde el norte
corte = 180 - math.degrees(math.asin((zs - GREEN[1]) / rg))    # donde el green llega a la altura del cierre sur
ring = arco(GREEN, rg, corte, 270 - abre)            # el lado del green que da al vacío
# el contorno abraza también el vacío del sur: su último lado (entre las calles) cae en el foso y no se dibuja (openEdges)
contorno = [
    [-xb, zs],
    *arco((-xb + r, zn + r), r, 180, 270), *arco((xb - r, zn + r), r, 270, 360),
    *arco(GREEN, rg, -90 + abre, corte),
    [-xa, zs],
]
tira = lambda pts: [[p, q] for p, q in zip(pts, pts[1:])]
# el puente no lleva muros: solo los remates de las calles, a los dos lados de cada boca
muros = [
    *tira([[-xa, p0], [-xa, zm], [xa, zm], [xa, p0]]),
    *tira([*ring, [xa, p1]]),
    *tira([[-xa, p1], [-xa, zs]]),
]
for s in (-1, 1):
    muros += [
        [[s * xa, zn], [s * xa, cm(TOPE_N - MURO)]],
        [[s * xa, zm], [s * xa, cm(TOPE_S + MURO)]],
        # flippers: la cara que mira a la mesa; con el tope y el muro cierra el triángulo
        [[s * xa, cm(zn + FLIPPER[1])], [s * cm(xa - FLIPPER[0]), zn]],
        [[s * xa, cm(zm - FLIPPER[1])], [s * cm(xa - FLIPPER[0]), zm]],
    ]

h = HOLGURA
# los dos vacíos llegan justo al borde del puente: la bola cae en cuanto su centro lo pasa
vacio_n = [[cm(-xa + h), cm(zm + h)], [cm(xa - h), cm(zm + h)], [cm(xa - h), PUENTE[0]], [cm(-xa + h), PUENTE[0]]]
a_g = math.degrees(math.asin((GREEN[0] - xa + h) / (rg + h)))
fin = math.degrees(math.asin((zs + h - GREEN[1]) / (rg + h)))
vacio_s = [[cm(-xa + h), PUENTE[1]], [cm(xa - h), PUENTE[1]], *arco(GREEN, rg + h, 270 - a_g, 180 - fin), [cm(-xa + h), cm(zs + h)]]

hoyo = dict(
    name='Salón Arcade',
    tip='El puente no tiene bordes: para la bola en el freno de la izquierda, enfílalo recto y la placa te lanzará al otro lado. Torcida, caes y repites el golpe. Sin riesgo de caer: sube la rampa, pasa entre los rebotes y mete la bola en el túnel, que la deja al fondo del green, de cara al hoyo',
    par=6, maxStrokes=10, theme='neon', mapsOnly=True,
    model=dict(url='/models/arcade-blender.glb', hide=['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes'], far=400),
    minimap=True, roundWalls=True, openEdges=True, aimYaw=0,
    tee=list(SALIDA), cup=list(HOYO),
    outline=contorno, walls=muros,
    bumpers=[dict(x=0, z=-10.45, r=0.5), dict(x=-1.2, z=-8.75, r=0.5), dict(x=1.2, z=-8.75, r=0.5)],
    # las zonas de fallo (arena del tema neón: frenan). Una franja en la calle de salida quita la carambola directa a la
    # placa; el freno, junto a la placa, ayuda a parar la bola enfilada con el puente; la de la calle derecha espera a la
    # que sale de él y deja libre el lado de fuera, por donde baja la que viene de la mesa
    sand=[caja(-X1, 5, -X0, 6), caja(-X1, PUENTE[0], -6, PUENTE[1]), caja(X0, PUENTE[0], 6.35, 6.3)], spinners=[],
    # el bloque: entre él y cada muro siempre cabe la bola (0,26 m)
    movers=[dict(x=EJE, z=-0.4, w=0.95, d=1, axis='x', range=0.7, speed=1.4)],
    # la placa entra 65 cm en el puente: endereza la bola que va enfilada; torcida, cae
    boosts=[dict(x=-5, z=1.8, w=2, d=1, dir=[1, 0], speed=10)],
    # el premio de la mesa: detrás de los rebotes, entre los topes, un túnel al fondo del green, de cara al hoyo. Con la
    # salida en la calle derecha (antes o después del bloque) no compensa: casi todas las partidas vuelven al puente
    portals=[dict(a=[3.4, -9.45], b=[EJE, 11.5], r=0.55, face=[0, -1])],
    slopes=[cuesta(-EJE, Z_ALTO, Z_PIE_I, X1 - X0, 0, ALTO), cuesta(EJE, Z_ALTO, Z_PIE_D, X1 - X0, 0, ALTO)],
    levels=[dict(h=ALTO, poly=[[-9, -14], [9, -14], [9, Z_ALTO], [-9, Z_ALTO]])],
    pits=[dict(open=True, poly=vacio_n), dict(open=True, poly=vacio_s)],
    # para los rivales, que solo apuntan a lo que ven: el freno, enfilado con el puente, y su salida por el lado libre
    # (con puntos en la mesa, uno de cada tres se queda dando vueltas entre los rebotes)
    waypoints=[[-6.8, 1.8], [7, 1.8]],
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
    bloque = f'{INI}\n  {js(hoyo)},\n  {FIN}'
    txt = re.sub(re.escape(INI) + r'.*?' + re.escape(FIN), lambda _: bloque, txt, flags=re.S)
    f.write_bytes((txt.replace('\n', '\r\n') if crlf else txt).encode('utf8'))
    print('hoyo escrito en', f)


def plano(f, h):
    """La planta, dibujada desde el JSON (lo mismo que lee el juego)."""
    from PIL import Image, ImageDraw
    E, x0, z0 = 40, -10, -14
    P = lambda p: ((p[0] - x0) * E, (p[1] - z0) * E)
    im = Image.new('RGB', (20 * E, 28 * E), '#0c1220'); d = ImageDraw.Draw(im)
    pol = lambda q, c: d.polygon([P(p) for p in q], fill=c)
    rect = lambda r, **k: d.rectangle([P((r['x'] - r['w'] / 2, r['z'] - r['d'] / 2)), P((r['x'] + r['w'] / 2, r['z'] + r['d'] / 2))], **k)
    disco = lambda p, r, **k: d.ellipse([P((p[0] - r, p[1] - r)), P((p[0] + r, p[1] + r))], **k)
    pol(h['outline'], '#26304f')
    for s in h['slopes']:
        rect(s, fill='#3b4a78')
    for p in h['pits']:
        pol(p['poly'], '#0c1220')
    for s in h['sand']:
        rect(s, fill='#7a3f9a')
    n = h['outline']
    for a, b in [*zip(n, n[1:]), (n[-1], n[0]), *h['walls']]:
        if a[1] == b[1] == zs and a[0] * b[0] < 0:
            continue    # el lado que cae en el foso del sur
        d.line([P(a), P(b)], fill='#ff5fd2', width=int(.3 * E))
        for q in (a, b):
            disco(q, .15, fill='#ff5fd2')
    for m in h['movers']:
        rect(m, fill='#8a90c0'); rect(dict(m, w=m['w'] + 2 * m['range']), outline='#8a90c0', width=2)
    for b in h['bumpers']:
        disco((b['x'], b['z']), b['r'], fill='#40e8ff')
    for q in h['portals']:
        disco(q['a'], q['r'], outline='#ff4fd8', width=5); disco(q['b'], q['r'] * .8, outline='#35d6ff', width=5)
    for q in h['boosts']:
        rect(q, outline='#ffd080', width=4)
    for w in h['waypoints']:
        disco(w, .1, fill='#fff')
    disco(h['cup'], .24, fill='#000', outline='#fff', width=2); disco(h['tee'], .2, fill='#fff')
    im.save(f)
    print('planta en', f)


if __name__ == '__main__':
    arg = lambda k: (sys.argv[sys.argv.index(k) + 1:] + [''])[0]
    (HERE / 'trazado.json').write_text(json.dumps(hoyo, ensure_ascii=False, indent=1), encoding='utf8')
    print(f'trazado.json: contorno {len(contorno)}, muros {len(muros)}')
    if '--courses' in sys.argv:
        f = arg('--courses')
        a_courses(Path(f) if f and not f.startswith('--') else ROOT / 'src/game/courses.js')
    if '--plano' in sys.argv:
        plano(arg('--plano'), json.loads((HERE / 'trazado.json').read_text(encoding='utf8')))
