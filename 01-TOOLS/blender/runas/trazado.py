"""Trazado de El Umbral Rúnico: de las líneas centrales de la pista al hoyo, en coordenadas del juego (x, z), -z = delante.

Una sola fuente: contorno, muros, vacíos, cuestas y alturas salen de aquí como números fijos a cm. La física es plana.

    python 01-TOOLS/blender/runas/trazado.py              # escribe trazado.json (el hoyo entero, para difficulty-lab --json)
    python 01-TOOLS/blender/runas/trazado.py --courses    # además, mete el hoyo en src/game/courses.js, entre las marcas
    python 01-TOOLS/blender/runas/trazado.py --courses F  # lo mismo en otro fichero (para probarlo)
    python 01-TOOLS/blender/runas/trazado.py --plano F    # además, la planta en PNG

--courses necesita dos líneas en courses.js, donde vaya el hoyo dentro de COURSE_SLOTS (al final):
    // <runas: generado por 01-TOOLS/blender/runas/trazado.py>
    // </runas>

Hace falta un Python con shapely (y Pillow para --plano).
"""
import json
import math
import re
import sys
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
INI, FIN = '// <runas: generado por 01-TOOLS/blender/runas/trazado.py>', '// </runas>'
MURO, BOLA = 0.15, 0.13        # medio grueso de un muro y radio de la bola (physics.js)

# ---------- medidas ----------
W = 3.0                        # ancho de calle
W_PUENTE = 2.2
R = 2.6                        # radio de las esquinas (línea central)
X_O, X_E, Z_S, Z_N = -11.0, 11.0, 10.0, -12.0    # ejes del anillo
H0, H1, H2 = 0, 1, 2.4         # calle inferior, puente y plaza, terraza y plataforma
LABIO = 0.6                    # franja de vacío, dentro del contorno, en los bordes rotos de fuera

SALIDA = (-5.0, 13.2)
HOYO = (0.0, 0.8)             # algo al oeste del eje de la rampa: la bola que solo cae recta no emboca
R_PLAZA = 3.0
EJE = 1.0                      # x de la plataforma, la rampa y la plaza

# arco inferior (entrada): luz entre pilares, ancho de cada pilar, fondo de la base
ARCO_A = (11.0, 3.4)
LUZ, PILAR, FONDO = 1.36, 0.6, 0.6
R_PORTAL = LUZ / 2 - BOLA      # todo lo que cabe entre los pilares pasa por el portal
X_PASO = 14.2                  # pared de fuera del ensanche, junto al arco
# arco superior (salida): nicho al norte de la plataforma
ARCO_B = (EJE, -14.8)
SALE = (EJE, -14.1)


def fillet(pts, r):
    """Línea quebrada con las esquinas redondeadas a radio r."""
    out = [pts[0]]
    for (ax, az), (bx, bz), (cx, cz) in zip(pts, pts[1:], pts[2:]):
        u, v = (ax - bx, az - bz), (cx - bx, cz - bz)
        lu, lv = math.hypot(*u), math.hypot(*v)
        u, v = (u[0] / lu, u[1] / lu), (v[0] / lv, v[1] / lv)
        ang = math.acos(max(-1, min(1, u[0] * v[0] + u[1] * v[1])))
        t = r / math.tan(ang / 2)
        b = (u[0] + v[0], u[1] + v[1])
        lb, d = math.hypot(*b), r / math.sin(ang / 2)
        c = (bx + b[0] / lb * d, bz + b[1] / lb * d)
        p0, p1 = (bx + u[0] * t, bz + u[1] * t), (bx + v[0] * t, bz + v[1] * t)
        a0, a1 = math.atan2(p0[1] - c[1], p0[0] - c[0]), math.atan2(p1[1] - c[1], p1[0] - c[0])
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        n = max(2, math.ceil(abs(da) * 180 / math.pi / 9))
        out += [(c[0] + r * math.cos(a0 + da * k / n), c[1] + r * math.sin(a0 + da * k / n)) for k in range(n + 1)]
    return out + [pts[-1]]


def calle(pts, w=W, r=R):
    return LineString(fillet(pts, r)).buffer(w / 2, cap_style='flat', join_style='round', quad_segs=8)


def caja(x0, z0, x1, z1):
    return box(min(x0, x1), min(z0, z1), max(x0, x1), max(z0, z1))


cm = lambda v: round(v, 2) + 0.0
anillo = lambda r: [[cm(x), cm(z)] for x, z in list(r.coords)[:-1]]


def cuesta(x, z0, z1, w, base, sube):
    """Cuesta recta a lo largo de z: arriba en z0, abajo en z1 (z0 < z1, así que baja hacia el sur)."""
    d = z1 - z0
    return dict(x=x, z=cm((z0 + z1) / 2), w=w, d=cm(d), dir=[0, 1], base=base, accel=round(sube * 9.8 / (d - 0.6), 3))


# ---------- la pista ----------
Z_PO = (-5.0, -1.0)            # puente del oeste (z)
X_PE = (4.2, 8.0)              # puente de piedra (x)
Z_RAMPA = (-9.2, -5.2)         # rampa del hoyo (z)
W_RAMPA = 2.2

salida = caja(SALIDA[0] - 1.4, 11.3, SALIDA[0] + 1.4, 14.5)
# el anillo, cortado en los puentes, que son más estrechos
sur = calle([(X_O, Z_PO[1]), (X_O, Z_S), (X_E, Z_S), (X_E, 0)])
oeste = calle([(X_O, Z_PO[0]), (X_O, Z_N), (EJE, Z_N)])
este = calle([(X_E, 0.5), (X_E, Z_N), (X_PE[1], Z_N)])
puente_o = calle([(X_O, Z_PO[1] + 0.1), (X_O, Z_PO[0] - 0.1)], W_PUENTE)
puente_e = calle([(X_PE[1] + 0.1, Z_N), (X_PE[0] - 0.6, Z_N)], W_PUENTE)
ensanche = Polygon([(12, 7.8), (12.5, 7.2), (X_PASO, 5.4), (X_PASO, 2.4), (12.5, 0.5), (12, 0.5)])
plataforma = caja(EJE - 2.9, -14.1, EJE + 2.9, -9.3)
nicho = caja(EJE - 1.08, -15.05, EJE + 1.08, -14)
cuello = caja(EJE - W_RAMPA / 2, -9.4, EJE + W_RAMPA / 2, HOYO[1] - R_PLAZA + 1.0)
plaza = Point(HOYO).buffer(R_PLAZA, quad_segs=9)
suelo = unary_union([salida, sur, oeste, este, puente_o, puente_e, ensanche, plataforma, nicho, cuello, plaza])

def franja_esquina(g0, g1):
    """Franja de vacío por fuera de la esquina del sureste, entre dos ángulos (0 = este, 90 = sur)."""
    c, r = (X_E - R, Z_S - R), R + W / 2
    q = lambda d, g: (c[0] + d * math.cos(math.radians(g)), c[1] + d * math.sin(math.radians(g)))
    gs = [g0 + (g1 - g0) * k / 6 for k in range(7)]
    return Polygon([q(r - 0.03, g) for g in gs] + [q(r + LABIO, g) for g in reversed(gs)])


# ---------- bordes rotos ----------
# por fuera: el contorno se abre LABIO y esa franja es vacío. Por dentro: falta el muro, y al otro lado está el arroyo
ROTO_FUERA = [
    caja(12.5, -4.6, 12.5 + LABIO, -3.3),                        # este, junto al primer bloque
    franja_esquina(26, 50),                                      # la esquina, por fuera
]
ROTO_DENTRO = [
    caja(9.3, -5.7, 9.7, -4.5),                                  # este, junto al segundo bloque
    caja(EJE - 1.2, HOYO[1] + R_PLAZA - 1.2, EJE + 1.2, HOYO[1] + R_PLAZA + 0.2),   # el desagüe de la plaza, enfilado con la rampa
    caja(EJE - 2.8, -9.5, EJE - 1.25, -9.1), caja(EJE + 1.25, -9.5, EJE + 2.8, -9.1),   # la plataforma, a los lados de la rampa
    caja(-3.4, 8.3, -0.9, 8.7),                                  # la escalera rota, frente a la salida
]

todo = unary_union([suelo, *ROTO_FUERA]).simplify(0.004)
assert todo.geom_type == 'Polygon' and len(todo.interiors) == 1, (todo.geom_type, len(todo.interiors))
contorno = anillo(todo.exterior)
arroyo = anillo(todo.interiors[0])
muros = []
borde = LineString([*arroyo, arroyo[0]]).difference(unary_union(ROTO_DENTRO))
for linea in (borde.geoms if hasattr(borde, 'geoms') else [borde]):
    pts = [[cm(x), cm(z)] for x, z in linea.coords]
    muros += [[a, b] for a, b in zip(pts, pts[1:]) if a != b]


# openEdges no dibuja los muros cuyo punto medio cae en un vacío. Con el foso justo en el eje del muro lo decidía el
# redondeo (faltaban tramos sueltos), así que se aparta HOLGURA. Llega hasta el borde solo donde falta el muro
HOLGURA = 0.05
vacio = Polygon(todo.interiors[0]).buffer(-HOLGURA, join_style='mitre')
labios = [f.buffer(-HOLGURA, join_style='mitre') for f in ROTO_DENTRO]
arroyo_vacio = unary_union([vacio, *(Polygon(todo.interiors[0]).intersection(f) for f in labios)])
assert arroyo_vacio.geom_type == 'Polygon' and not arroyo_vacio.interiors, arroyo_vacio.geom_type


def vacio_de_fuera(franja):
    """La franja, algo más allá del contorno por fuera (allí el límite no lleva muro) y sin tocar los postes de sus extremos."""
    postes = [Point(p) for p in contorno if Point(p).distance(franja) < 0.02 and Point(p).distance(suelo) < 0.02]
    fuera = franja.buffer(HOLGURA, join_style='mitre').difference(suelo.buffer(2 * HOLGURA))
    g = unary_union([franja, fuera]).difference(unary_union([p.buffer(HOLGURA, quad_segs=1) for p in postes]))
    return max(g.geoms, key=lambda q: q.area) if hasattr(g, 'geoms') else g


def pilar(x0, x1, z):
    """Base de un pilar: su cara queda en x0..x1 y z ± FONDO/2 (el muro engorda MURO por cada lado)."""
    a, b, c, d = cm(x0 + MURO), cm(x1 - MURO), cm(z - FONDO / 2 + MURO), cm(z + FONDO / 2 - MURO)
    q = [[a, c], [b, c], [b, d], [a, d]]
    return [[q[i], q[(i + 1) % 4]] for i in range(4)]


# columnas caídas: obligan a ir de lado a lado por la calle inferior. Arrancan 15 cm dentro del borde: en el eje del muro,
# el poste asomaba por fuera del mapa
COLUMNAS = [[[2.05, 11.35], [2.5, 10.05]], [[6.15, 8.65], [5.7, 9.95]], [[-6.45, -10.65], [-6.0, -11.95]]]
muros += COLUMNAS

ax, az = ARCO_A
PILARES = [pilar(ax - LUZ / 2 - PILAR, ax - LUZ / 2, az), pilar(ax + LUZ / 2, ax + LUZ / 2 + PILAR, az)]
for p in PILARES:
    muros += p
# el escalón de detrás: por el norte no se entra. Queda a más de r del centro para la bola que lo toca desde allí
UMBRAL = [[cm(ax - LUZ / 2 - MURO), cm(az - 0.36)], [cm(ax + LUZ / 2 + MURO), cm(az - 0.36)]]
muros.append(UMBRAL)

nivel = lambda x0, z0, x1, z1, h: dict(h=h, poly=[[x0, z0], [x1, z0], [x1, z1], [x0, z1]])
CUESTAS = [
    cuesta(X_O, 2.7, 6.2, W, H0, H1 - H0),
    cuesta(X_O, -8.9, -5.4, W, H1, H2 - H1),
    cuesta(X_E, -2.8, 0.4, W, H0, H1 - H0),
    cuesta(X_E, -9.4, -6.0, W, H1, H2 - H1),
    cuesta(EJE, *Z_RAMPA, W_RAMPA, H1, H2 - H1),
]

hoyo = dict(
    name='El Umbral Rúnico',
    tip='Acierta en el arco de la derecha y saldrás en la plataforma, sobre la rampa del hoyo. Si fallas, la runa te empuja por el este: ojo con los bloques y el borde roto. Por el oeste es más largo, pero con muros',
    par=8, maxStrokes=20, theme='runas', mapsOnly=True,
    model=dict(
        url='/models/runas-blender.glb', hide=['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes'], far=400,
        decks=[dict(id='oeste', a=[X_O, Z_PO[1]], b=[X_O, Z_PO[0]], w=W_PUENTE, rail=True),
               dict(id='piedra', a=[X_PE[1], Z_N], b=[X_PE[0], Z_N], w=W_PUENTE, rail=True)]),
    minimap=True, roundWalls=True, openEdges=True, aimYaw=0.6,
    tee=list(SALIDA), cup=list(HOYO),
    outline=contorno, walls=muros, # el brasero de la plaza: tapa el camino derecho de la rampa al hoyo, pero no la línea de la rampa
    bumpers=[dict(x=0.5, z=-0.6, r=0.28)],
    # musgo húmedo: frena
    sand=[dict(x=EJE, z=-12.9, w=2.2, d=1.8), dict(x=4.1, z=10, w=1.2, d=2.7), dict(x=X_O, z=1.9, w=2.7, d=1.0)], spinners=[],
    # los bloques rúnicos: se deslizan despacio
    movers=[dict(x=10.6, z=-3.7, w=0.5, d=0.5, axis='x', range=0.3, speed=0.8),
            dict(x=11.4, z=-5.3, w=0.5, d=0.5, axis='x', range=0.3, speed=0.8, phase=1.6)],
    # la runa de impulso, al pie de la primera cuesta del este: quien falla el arco sigue por aquí y no rueda atrás
    boosts=[dict(x=X_E, z=1.0, w=2.4, d=1.0, dir=[0, -1], speed=7)],
    slopes=CUESTAS,
    mounds=[dict(x=HOYO[0], z=HOYO[1], top=0.3, base=1.3, accel=-1.3)],
    levels=[nivel(-15, -17, 15, -8, H2), nivel(-15, -8, -7, 4, H1), nivel(-7, -8, 7, 6, H1), nivel(7, -8, 15, -1.2, H1)],
    pits=[dict(open=True, poly=anillo(g.exterior)) for g in [arroyo_vacio, *map(vacio_de_fuera, ROTO_FUERA)]],
    # face: se entra hacia el norte y se sale hacia el sur, hacia la rampa
    # arch.b: centro del arco de salida, donde se dibuja el vórtice (solo visual: la física no lo lee)
    portals=[dict(a=list(ARCO_A), b=list(SALE), r=cm(R_PORTAL), face=[0, 1], arch=dict(b=list(ARCO_B)))],
    # para los rivales, que solo apuntan a lo que ven: uno en cada paso entre columnas y otro al lado del brasero (sin
    # ellos se quedan yendo y viniendo). El del portal es su `a`; los tres del este sirven a quien falla el arco
    waypoints=[[-3.6, 10], [2.4, 9.2], [5.7, 10.8], [9.6, 9.7], list(ARCO_A), [11, 1.9], [11, -4.5], [10.9, -11.7],
               [EJE, -11.4], [EJE, -3.6], [1.4, 0.3]],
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
    E, x0, z0 = 40, -15, -17
    P = lambda p: ((p[0] - x0) * E, (p[1] - z0) * E)
    im = Image.new('RGB', (30 * E, 34 * E), '#1c2a2c'); d = ImageDraw.Draw(im)
    pol = lambda q, c: d.polygon([P(p) for p in q], fill=c)
    rect = lambda r, **k: d.rectangle([P((r['x'] - r['w'] / 2, r['z'] - r['d'] / 2)), P((r['x'] + r['w'] / 2, r['z'] + r['d'] / 2))], **k)
    disco = lambda p, r, **k: d.ellipse([P((p[0] - r, p[1] - r)), P((p[0] + r, p[1] + r))], **k)
    pol(h['outline'], '#2f6b45')
    for s in h['slopes']:
        rect(s, fill='#4f9a5f')
        for k in range(1, 5):
            z = s['z'] - s['d'] / 2 + s['d'] * k / 5
            d.line([P((s['x'] - .3, z - .15)), P((s['x'], z + .15)), P((s['x'] + .3, z - .15))], fill='#cfe8c8', width=3)
    for q in h['model']['decks']:
        (ax, az), (bx, bz), w = q['a'], q['b'], q['w'] / 2
        dx, dz = (w, 0) if ax == bx else (0, w)
        pol([(ax - dx, az - dz), (ax + dx, az + dz), (bx + dx, bz + dz), (bx - dx, bz - dz)], '#777d80')
    for p in h['pits']:
        pol(p['poly'], '#14506a')
    for m in h['mounds']:
        disco((m['x'], m['z']), m['base'], outline='#8fd0a0', width=2)
    n = h['outline']
    for a, b in [*zip(n, n[1:] + n[:1]), *h['walls']]:
        d.line([P(a), P(b)], fill='#b9bcc0', width=int(.3 * E))
        for q in (a, b):
            disco(q, .15, fill='#b9bcc0')
    for p in h['pits'][1:]:
        pol(p['poly'], '#14506a')
    for p in h['portals']:
        disco(p['a'], p['r'], fill='#a05cff'); disco(p['b'], .4, fill='#ff70d0')
    for m in h['movers']:
        rect(m, fill='#e07aa0'); rect(dict(m, w=m['w'] + 2 * m['range']), outline='#e07aa0', width=2)
    for b in h['bumpers']:
        disco((b['x'], b['z']), b['r'], fill='#e0a060')
    for s in h['sand']:
        rect(s, fill='#a89a70')
    for q in h['boosts']:
        rect(q, outline='#40e8ff', width=4)
    for i, w in enumerate(h['waypoints']):
        disco(w, .1, fill='#fff'); d.text(P((w[0] + .15, w[1])), str(i), fill='#fff')
    disco(h['cup'], .24, fill='#000', outline='#fff', width=2); disco(h['tee'], .2, fill='#fff')
    im.save(f)
    print('planta en', f)


if __name__ == '__main__':
    arg = lambda k: (sys.argv[sys.argv.index(k) + 1:] + [''])[0]
    (HERE / 'trazado.json').write_text(json.dumps(hoyo, ensure_ascii=False, indent=1), encoding='utf8')
    b = todo.bounds
    print(f'trazado.json: contorno {len(contorno)}, muros {len(muros)}, {b[2] - b[0]:.1f} x {b[3] - b[1]:.1f} m, césped {suelo.area:.0f} m2')
    if '--courses' in sys.argv:
        f = arg('--courses')
        a_courses(Path(f) if f and not f.startswith('--') else ROOT / 'src/game/courses.js')
    if '--plano' in sys.argv:
        plano(arg('--plano'), json.loads((HERE / 'trazado.json').read_text(encoding='utf8')))
