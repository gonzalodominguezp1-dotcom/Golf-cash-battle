"""Trazado de La Tumba del Faraón, en coordenadas del juego (x, z): x hacia la derecha del plano, z hacia abajo.

Una sola fuente: contorno, muros, fosos, bloques y tubo salen de aquí como números fijos a cm; el plano y el modelo de
Blender importan las mismas medidas (los nombres en MAYÚSCULAS). Los muros van por su eje: la cara está a 0,15 m.

    python 01-TOOLS/blender/tumba/trazado.py              # escribe trazado.json (el hoyo entero, para difficulty-lab --json)
    python 01-TOOLS/blender/tumba/trazado.py --courses    # además, lo mete en src/game/courses.js, entre las marcas
    python 01-TOOLS/blender/tumba/trazado.py --plano F.png

Después de --courses: pnpm run sync:functions. Hace falta un Python con shapely (y Pillow para el plano).
"""
import json
import math
import re
import sys
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, unary_union

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
INI, FIN = '// <tumba: generado por 01-TOOLS/blender/tumba/trazado.py>', '// </tumba>'
MURO, BOLA = 0.15, 0.13                         # WALL_HALF y BALL_R de physics.js
cm = lambda v: round(v, 2) + 0.0


def suave(pts, n=3):
    """Esquinas redondeadas (Chaikin): los extremos no se mueven."""
    for _ in range(n):
        o = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            o += [tuple(p * .75 + q * .25 for p, q in zip(a, b)), tuple(p * .25 + q * .75 for p, q in zip(a, b))]
        pts = [*o, pts[-1]]
    return pts


def limpia(coords):
    """Puntos a cm, sin repetidos ni a menos de 5 cm del anterior."""
    o = []
    for x, z in coords:
        p = [cm(x), cm(z)]
        if not o or abs(p[0] - o[-1][0]) + abs(p[1] - o[-1][1]) > 0.05:
            o.append(p)
    return o


anillo = lambda r: limpia(list(r.coords)[:-1])
tira = lambda *pts: [[[cm(v) for v in a], [cm(v) for v in b]] for a, b in zip(pts, pts[1:])]
caja4 = lambda x0, z0, x1, z1: [[cm(x0), cm(z0)], [cm(x1), cm(z0)], [cm(x1), cm(z1)], [cm(x0), cm(z1)]]
poli = lambda g: [[cm(x), cm(z)] for x, z in list(g.exterior.coords)[:-1]]
rueda = lambda x, z, r, n=16: Polygon([(x + r * math.cos(i * math.tau / n), z + r * math.sin(i * math.tau / n)) for i in range(n)])


def rodada(v):
    """Metros que rueda en llano una bola a v m/s (ROLL_DRAG 0,42 y ROLL_DECEL 1,1)."""
    return v / .42 - 1.1 / .42 ** 2 * math.log(1 + .42 * v / 1.1)


def impulso(metros):
    lo, hi = 0, 13
    for _ in range(50):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if rodada(m) < metros else (lo, m)
    return round(lo, 2)


# ---------- A. patio y puerta ----------
ZG = -7.1                                       # eje del patio y la galería
SALIDA = (-19.4, ZG)
PATIO = (-20.7, ZG - 1.4, -18.0, ZG + 1.4)      # x0, z0, x1, z1
HW_PATIO = 1.2                                  # media anchura (eje a eje) de la calle del patio
PUERTA = dict(x0=-11.2, x1=-9.0, hw=0.9)        # hueco de 1,5 m libres
# ---------- B. galería ----------
HW_GALERIA = 1.35                               # 2,4 m libres
COLUMNAS = [(-4.6, ZG - .25), (-0.6, ZG + .25)]
R_COLUMNA = 0.28                                # radio que choca
# tres cuestas con un rellano ante cada columna: en plena cuesta, la bola apoyada en una columna no se pararía nunca
RELLANO = 0.65
CUESTAS = [(-8.4, COLUMNAS[0][0] - RELLANO), (COLUMNAS[0][0], COLUMNAS[1][0] - RELLANO), (COLUMNAS[1][0], 5.9)]
ACCEL = 1.8
BAJA = [round(ACCEL / 9.8 * (b - a - .6), 3) for a, b in CUESTAS]
ALTURAS = [round(sum(BAJA[i:]), 3) for i in range(4)]       # del patio a las arenas; solo a la vista
# ---------- C. arenas ----------
SALA = (6.0, 10.0)                              # x del rellano de entrada (y del paso recto)
Z_SALA = (ZG - 1.35, ZG + 1.35)
RECTO = (8.1, 9.2)                              # x0, x1 de la hierba del paso recto
CUENCA_IZQ = (6.0, Z_SALA[1] - .01, RECTO[0] + .1, -1.7)
CUENCA_DER = (RECTO[0] - .15, Z_SALA[1] - .01, 17.3, 3.0)
HW_RODEO = 1.3
RODEO = suave([(9.8, ZG), (12, ZG - .1), (17.2, -7.2), (17.4, -4.2), (13.8, -1.9), (17.6, .8), (17.2, 4.3), (13, 4.3), (10.0, 4.3)])
REMOLINOS = [(7.1, -2.9, .97), (10.35, -4.2, 1.2), (10.1, -1.85, .85), (10.35, .5, 1.2)]
# aceleradores del rodeo, que va limpio de arena: seguidos y casi en línea por el hueco de la ese, para pisar los dos de un
# golpe. x, z, w, d, dir, m/s
TURBOS = [(15.5, -3.2, 1.1, .9, [0, 1], 6.5), (15.75, -.4, 1.3, 1.0, [0, 1], 6.5)]
# ---------- D. trampas ----------
ZC = 4.3                                        # eje del corredor
HW_CORREDOR = 1.25                              # 2,2 m libres
CORREDOR = (0.8, 10.1)
DESFASE = 0.9
VEL = 1.1                                       # ciclo de 5,71 s
ANCHO_BLOQUE, LARGO_BLOQUE = 0.8, 2.6         # con 0,5 m de cola siempre dentro del muro
ESCONDE = 2.4                                   # lo que se mete la cara dentro del muro del que sale: así pasa rato abierto
HOLGURA, CASILLA = 0.28, 0.3                    # el bloque para a 0,28 m del eje del muro de enfrente, que se retranquea 0,3 m
BLOQUES = [dict(x=6.6, lado=1, fase=0.0), dict(x=4.2, lado=-1, fase=-DESFASE), dict(x=1.8, lado=1, fase=-2 * DESFASE)]    # lado -1: sale del muro norte
# ---------- E. abismo ----------
ZP = 3.4                                        # eje del puente y la cámara: el corredor sale entre el puente y la cobra
EXPLANADA = (-2.4, 2.1, 0.9, 7.0)
FOSO = (-10.75, 0.6, -2.4, 8.0)
HW_PUENTE = 1.0                                 # sin bordillo: 2 m de hierba
LENGUA = dict(z=5.7, hw=0.7, x0=-3.9)           # la hierba que lleva a la boca
BOCA, R_BOCA = (-3.6, 5.7), 0.38
# ---------- F. cámara y tesoro ----------
HOYO = (-13.0, ZP)
R_CAMARA = 2.4
CUELLO = (-11.2, ZP - 1.15, -10.6, ZP + 1.15)
HW_TESORO = 1.05
TESORO = (5.5, 10.4)                            # z0, z1 de la calle, en la vertical del hoyo
SALE_TUBO = (HOYO[0], 9.5)
PARA_TUBO = 1.3                                 # a cuánto del hoyo se para la bola de la cobra
# escenario fuera de la pista (no choca): lo usan el plano y Blender
SARCOFAGO = (HOYO[0] - 1.3, ZP - 4.6, HOYO[0] + 1.3, ZP - 3.1)
SALA_TESORO = (HOYO[0] - 3.0, 7.7, HOYO[0] + 3.0, 11.4)
R_SALA = 5.2

ZONAS = dict(
    patio=box(*PATIO).union(box(PATIO[2] - .1, ZG - HW_PATIO, PUERTA['x0'] + .01, ZG + HW_PATIO)),
    puerta=box(PUERTA['x0'], ZG - PUERTA['hw'], PUERTA['x1'], ZG + PUERTA['hw']),
    galeria=box(PUERTA['x1'] - .01, ZG - HW_GALERIA, SALA[0] + .01, ZG + HW_GALERIA),
    rellano=box(SALA[0], Z_SALA[0], SALA[1], Z_SALA[1]),
    rodeo=LineString(RODEO).buffer(HW_RODEO, cap_style=2, join_style=1, quad_segs=5),
    cuenca=box(*CUENCA_IZQ).union(box(*CUENCA_DER)),
    corredor=box(CORREDOR[0], ZC - HW_CORREDOR, CORREDOR[1], ZC + HW_CORREDOR),
    explanada=box(*EXPLANADA), foso=box(*FOSO), cuello=box(*CUELLO),
    camara=Point(*HOYO).buffer(R_CAMARA, 10), tesoro=box(HOYO[0] - HW_TESORO, TESORO[0], HOYO[0] + HW_TESORO, TESORO[1]))
_c = ZONAS['cuenca'].difference(ZONAS['rodeo'])
ZONAS['cuenca'] = max(getattr(_c, 'geoms', [_c]), key=lambda g: g.area)
# casillas: el hueco del muro de enfrente donde encaja el bloque (y donde cabe la bola a la que empuja)
CASILLAS = [box(b['x'] - ANCHO_BLOQUE / 2, ZC + HW_CORREDOR - .01, b['x'] + ANCHO_BLOQUE / 2, ZC + HW_CORREDOR + CASILLA) if b['lado'] < 0
            else box(b['x'] - ANCHO_BLOQUE / 2, ZC - HW_CORREDOR - CASILLA, b['x'] + ANCHO_BLOQUE / 2, ZC - HW_CORREDOR + .01) for b in BLOQUES]
suelo = unary_union([unary_union(list(ZONAS.values())).buffer(.1).buffer(-.1), *CASILLAS]).simplify(0.02)
if suelo.geom_type != 'Polygon':
    raise SystemExit(f'el suelo no es una pieza: {suelo.geom_type}')
contorno = anillo(suelo.exterior)
# bordillo del rodeo: lo que comparte con la cuenca de arena (el paso recto no lleva)
_b = ZONAS['rodeo'].exterior.intersection(ZONAS['cuenca'].exterior.buffer(.005))
_b = linemerge(_b) if _b.geom_type == 'MultiLineString' else _b
BORDILLO = limpia(max(getattr(_b, 'geoms', [_b]), key=lambda g: g.length).simplify(.02).coords)
# columnas: octógonos con un vértice cuesta arriba, para que ninguna bola se quede apoyada en una cara plana
OCTO = [rueda(x, z, R_COLUMNA - MURO, 8) for x, z in COLUMNAS]
muros = [
    *[s for o in OCTO for s in tira(*poli(o), poli(o)[0])],
    *tira(*BORDILLO),
    # la cabeza de la cobra: dos carrillos a los lados de la boca y el fondo
    *tira((BOCA[0] + .25, BOCA[1] - .8), (BOCA[0] - .75, BOCA[1] - .8), (BOCA[0] - .75, BOCA[1] + .8), (BOCA[0] + .25, BOCA[1] + .8)),
]


def bloque(b):
    """Va de ESCONDE dentro del muro del que sale a HOLGURA del eje del de enfrente (la cara que sale lleva el escarabajo)."""
    z0, z1 = ZC - HW_CORREDOR + MURO - ESCONDE, ZC + HW_CORREDOR - HOLGURA
    cara, rango = (z0 + z1) / 2 - ZC, (z1 - z0) / 2
    s = -b['lado']                              # hacia dónde sale
    z = ZC + s * (cara - LARGO_BLOQUE / 2)
    return dict(x=b['x'], z=round(z, 3), w=ANCHO_BLOQUE, d=LARGO_BLOQUE, axis='z', range=round(rango, 3), speed=VEL, phase=round((b['fase'] + (0 if s > 0 else math.pi)) % math.tau, 3))


def arenas():
    """Rectángulos de 0,25 m de fondo que llenan la cuenca, menos la hierba del paso recto."""
    q, o = ZONAS['cuenca'], []
    z = q.bounds[1]
    while z < q.bounds[3] - .01:
        z1 = min(z + .25, q.bounds[3])
        for x0, x1 in ((q.bounds[0], RECTO[0]), (RECTO[1], q.bounds[2])):
            t = q.intersection(box(x0, z, x1, z1))
            # el tramo que cabe entero a esta altura
            a, b = x0, x1
            for y in (z + .01, (z + z1) / 2, z1 - .01):
                c = q.intersection(LineString([(x0, y), (x1, y)]))
                a, b = (max(a, c.bounds[0]), min(b, c.bounds[2])) if not c.is_empty else (0, 0)
            if b < x1 - .01:                    # contra el bordillo curvo llega hasta debajo del muro: sin dientes de hierba a la vista
                b += .12
            if b - a > .2:
                if o and any(abs(p['x0'] - a) < .02 and abs(p['x1'] - b) < .02 and abs(p['z1'] - z) < .001 for p in o):
                    next(p for p in o if abs(p['x0'] - a) < .02 and abs(p['x1'] - b) < .02 and abs(p['z1'] - z) < .001)['z1'] = z1
                else:
                    o.append(dict(x0=a, x1=b, z0=z, z1=z1))
        z = z1
    return [dict(x=round((p['x0'] + p['x1']) / 2, 3), z=round((p['z0'] + p['z1']) / 2, 3), w=round(p['x1'] - p['x0'], 3), d=round(p['z1'] - p['z0'], 3)) for p in o]


# el foso pasa 0,3 m de su contorno para no dejar un filo de hierba junto al muro; no entra en la explanada ni en la cámara
_foso = box(FOSO[0] - .1, FOSO[1] - .3, FOSO[2], FOSO[3] + .3)
_hierba = unary_union([box(-20, ZP - HW_PUENTE, 0, ZP + HW_PUENTE), box(LENGUA['x0'], LENGUA['z'] - LENGUA['hw'], 0, LENGUA['z'] + LENGUA['hw'])])
FOSOS = sorted(_foso.difference(_hierba).geoms, key=lambda g: g.bounds[1])

hoyo = dict(
    name='La Tumba del Faraón',
    tip='Entra con buen pulso por la puerta y baja la galería. En las arenas, elige: recto entre los remolinos, que se tragan la bola, o el rodeo de la derecha. Espera a que los bloques se abran y cruza el puente sin caerte, o cuélate por la boca de la cobra: sale por el tesoro, junto al sarcófago',
    par=10, maxStrokes=22, theme='tumba', mapsOnly=True,
    model=dict(url='/models/tumba-blender.glb', hide=['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes', 'walls', 'sand', 'pits'], far=600,
               intro={'from': [-31, 7, -1], 'to': [-24.5, 4.6, -6], 'look': [-11, 4.6, ZG]}),
    minimap=True, roundWalls=True, liftTracks=True, aimYaw=1.5708,
    tee=list(SALIDA), cup=list(HOYO),
    outline=contorno, walls=muros,
    sand=arenas(),
    boosts=[dict(x=x, z=z, w=w, d=d, dir=dir, speed=v) for x, z, w, d, dir, v in TURBOS],
    pits=[*[dict(kind='quicksand', x=x, z=z, r=r, poly=poli(rueda(x, z, r))) for x, z, r in REMOLINOS],
          *[dict(kind='abyss', open=True, poly=poli(g)) for g in FOSOS]],
    slopes=[dict(x=round((a + b) / 2, 3), z=ZG, w=cm(b - a), d=cm(HW_GALERIA * 2), dir=[1, 0], base=h, accel=ACCEL) for (a, b), h in zip(CUESTAS, ALTURAS[1:])],
    movers=[bloque(b) for b in BLOQUES],
    portals=[dict(a=list(BOCA), b=list(SALE_TUBO), r=R_BOCA, out=[0, -1], tube=True, exit=impulso(SALE_TUBO[1] - HOYO[1] - PARA_TUBO))],
    spinners=[], bumpers=[],
    levels=[dict(h=h, poly=caja4(-40, -30, a, -3.5)) for (a, _), h in zip(CUESTAS, ALTURAS)],       # solo a la vista
    # los siguen los rivales: rodeo y puente
    waypoints=[[cm(PUERTA['x0'] - .6), ZG], [-8.7, ZG], [-4.6, -6.35], [-.6, -7.85], [3.4, ZG], [8.8, ZG], [16.5, -6.9], [16.3, -4.3], [15.7, -1.9], [16.7, .9], [16.4, 3.9], [8.6, ZC], [-.6, ZP], [-10.9, ZP]],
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
                    filas.append(fila)
                    fila = ''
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


def medidas(f):
    """Cifras de las partidas de difficulty-lab guardadas en medidas.txt (sin rutas prohibidas), por semilla."""
    o = {}
    for t in re.split(r'(?=«La Tumba del Faraón» — )', f.read_text(encoding='utf8') if f.exists() else '')[1:]:
        m = re.match(r'«.*?» — (\d+) partidas, semilla (\d+), ruido x1 \(', t)      # con --avoid o --no-portal no casa
        if not m or m[1] != '400':
            continue
        n = lambda p: float(re.search(p, t)[1])
        o[int(m[2])] = dict(media=n(r'media ([\d.]+)'), sin=n(r'sin embocar en \d+ golpes: ([\d.]+)'),
                            **{k: n(rf'\n +{k}: ([\d.]+) %') for k in ('recto', 'rodeo', 'cobra', 'puente')},
                            **{'a_' + k: n(rf'ahorro de «{k}» limpia frente a «\w+»: (-?[\d.]+)') for k in ('recto', 'cobra')})
    # la medida larga la apuntó la sesión principal como resumen de una línea por cifra
    t = re.search(r'RESUMEN 6000 PARTIDAS\n(.*?)\n\n', f.read_text(encoding='utf8') if f.exists() else '', re.S)
    if t:
        o[6000] = {k: float(v) for k, v in re.findall(r'^(\w+) = ([\d.]+)', t[1], re.M)}
    return o


def plano(f, e=60):
    """Plano medido para la persona: se dibuja con los datos del hoyo, no con medidas aparte."""
    from PIL import Image, ImageDraw, ImageFont
    K = 2                                       # se dibuja al doble y se reduce: bordes suaves
    X0, Z0, W, H, TIT, PIE = -21.6, -11.6, 41.2, 24.4, 130, 470
    e *= K
    im = Image.new('RGB', (int(W * e), int(H * e) + (TIT + PIE) * K), '#1b1730')
    d = ImageDraw.Draw(im)
    fu = lambda t, b=False: ImageFont.truetype('arialbd.ttf' if b else 'arial.ttf', t * K)
    P = lambda pts: [((x - X0) * e, (z - Z0) * e + TIT * K) for x, z in pts]
    pol = lambda pts, c, **k: d.polygon(P(pts), fill=c, **k)
    lin = lambda pts, c, g=.05: d.line(P(pts), fill=c, width=max(1, int(g * e)), joint='curve')
    caja = lambda q, c, **k: d.rectangle([*P([(q[0], q[1])])[0], *P([(q[2], q[3])])[0]], fill=c, **k)
    circ = lambda x, z, r, c, **k: d.ellipse([*P([(x - r, z - r)])[0], *P([(x + r, z + r)])[0]], fill=c, **k)
    rec = lambda q: (q['x'] - q['w'] / 2, q['z'] - q['d'] / 2, q['x'] + q['w'] / 2, q['z'] + q['d'] / 2)
    es = lambda v, n=1: f'{v:.{n}f}'.replace('.', ',')

    def texto(x, z, t, tam=17, c='#f4e6c4', b=False, ancla='mm', caja_=False):
        p = P([(x, z)])[0]
        if caja_:
            q = d.multiline_textbbox(p, t, font=fu(tam, b), anchor=ancla, align='center')
            d.rounded_rectangle([q[0] - 9 * K, q[1] - 6 * K, q[2] + 9 * K, q[3] + 6 * K], 7 * K, fill='#1b1730', outline=c, width=K)
        d.multiline_text(p, t, font=fu(tam, b), fill=c, anchor=ancla, align='center')

    def flecha(pts, c='#ffffff', g=.06, punta=.3):
        lin(pts, c, g)
        (ax, az), (bx, bz) = pts[-2], pts[-1]
        n = math.hypot(bx - ax, bz - az)
        ux, uz = (bx - ax) / n, (bz - az) / n
        pol([(bx + ux * punta * .6, bz + uz * punta * .6), (bx - ux * punta * .5 - uz * punta * .5, bz - uz * punta * .5 + ux * punta * .5), (bx - ux * punta * .5 + uz * punta * .5, bz - uz * punta * .5 - ux * punta * .5)], c)

    def cota(a, b, t, dx=0, dz=0, c='#9fd8ff'):
        """Cota de a a b con topes; el texto, desplazado (dx, dz) del centro."""
        n = math.hypot(b[0] - a[0], b[1] - a[1])
        nx, nz = -(b[1] - a[1]) / n * .16, (b[0] - a[0]) / n * .16
        lin([a, b], c, .035)
        for p in (a, b):
            lin([(p[0] - nx, p[1] - nz), (p[0] + nx, p[1] + nz)], c, .05)
        texto((a[0] + b[0]) / 2 + dx, (a[1] + b[1]) / 2 + dz, t, 17, c, True)

    guia = lambda *p, c='#f4e6c4': lin(p, c, .025)
    # escenario sin choque: la cámara, la sala del tesoro y el sarcófago
    circ(*HOYO, R_SALA, '#4a3f35')
    caja(SALA_TESORO, '#6b5420', outline='#d9a935', width=2 * K)
    # suelo
    pol(contorno, '#3f9b4c')
    for q in hoyo['sand']:
        caja(rec(q), '#dcb878')
    pol(ZONAS['rodeo'].exterior.coords, '#3f9b4c')
    for q in hoyo['boosts']:
        caja(rec(q), '#2a4fa0', outline='#ffd76a', width=2 * K)
    for x0, x1 in ((SALA[0], RECTO[0]), (RECTO[1], 18)):      # la cuenca, sin los dientes de los rectángulos
        g = ZONAS['cuenca'].intersection(box(x0, -9, x1, 6))
        for h in getattr(g, 'geoms', [g]):
            if h.geom_type == 'Polygon':
                pol(h.exterior.coords, '#dcb878')
    for q in hoyo['slopes']:
        caja(rec(q), '#57b765')
        for k in range(int(q['w'] / .9)):
            x = q['x'] - q['w'] / 2 + .55 + k * .9
            if 4.1 < x < 5.6:                   # sitio para la cota del ancho
                continue
            lin([(x - .15, ZG - .3), (x + .1, ZG), (x - .15, ZG + .3)], '#2f7d3b', .06)
    caja((FOSO[0], FOSO[1], FOSO[2], FOSO[3]), '#0b0716')
    for g in (box(FOSO[0], ZP - HW_PUENTE, FOSO[2], ZP + HW_PUENTE), box(LENGUA['x0'], LENGUA['z'] - LENGUA['hw'], FOSO[2], LENGUA['z'] + LENGUA['hw'])):
        pol(g.exterior.coords, '#3f9b4c')
    for x, z, r in REMOLINOS:
        circ(x, z, r, '#7a5226')
        for k in (.72, .45):
            circ(x, z, r * k, None, outline='#c79a5c', width=2 * K)
        circ(x, z, r * .2, '#23140a')
    for a, b in [*muros, *zip(contorno, contorno[1:] + contorno[:1])]:
        lin([a, b], '#e9cf98', .3)
        for p in (a, b):
            circ(*p, .15, '#e9cf98')
    for x, z in COLUMNAS:
        circ(x, z, R_COLUMNA, '#1fa7a0', outline='#ffffff', width=2 * K)
    # bloques: cerrado (macizo), hasta dónde se esconde (trazos)
    for n, (b, m) in enumerate(zip(BLOQUES, hoyo['movers']), 1):
        s = 1 if m['z'] < ZC else -1
        z = m['z'] + s * m['range']
        caja((m['x'] - m['w'] / 2, z - m['d'] / 2, m['x'] + m['w'] / 2, z + m['d'] / 2), '#c98f3c', outline='#5e3a10', width=2 * K)
        cara = z + s * m['d'] / 2
        flecha([(m['x'], cara - s * 1.9), (m['x'], cara - s * .35)], '#5e3a10', .07, .26)
        texto(m['x'], z - s * (m['d'] / 2 + .35), f'Bloque {n}', 16, '#f0c26a', True)
    # cobra, tubo y tesoro
    ax, az = BOCA
    circ(ax, az, R_BOCA, '#a02020', outline='#ffd27a', width=3 * K)
    bx, bz = SALE_TUBO
    tubo = [(ax - .95, az), (ax - 2.0, az + .6), (ax - 3.2, 9.0), (bx + 2.4, 10.0), (bx + .7, bz + .15)]
    cur = suave(tubo)
    for i in range(0, len(cur) - 2, 2):
        lin(cur[i:i + 2], '#ffb347', .13)
    flecha([cur[-2], cur[-1]], '#ffb347', .12, .45)
    circ(bx, bz, .22, '#ffb347')
    para = HOYO[1] + PARA_TUBO
    flecha([(bx, bz - .3), (bx, para + .35)], '#ffe08a', .05)
    circ(bx, para, .13, '#ffffff')
    for x, z, r in ((-15.3, 8.6, .45), (-15.1, 10.3, .55), (-10.9, 8.7, .4), (-10.8, 10.6, .5)):
        circ(x, z, r, '#f2c230')
    caja(SARCOFAGO, '#e3b23c', outline='#1d4e9e', width=4 * K)
    texto((SARCOFAGO[0] + SARCOFAGO[2]) / 2, (SARCOFAGO[1] + SARCOFAGO[3]) / 2, 'Sarcófago', 17, '#1b1730', True)
    circ(*HOYO, .24, '#000000', outline='#ffffff', width=2 * K)
    lin([HOYO, (HOYO[0], HOYO[1] - 1.0)], '#ffffff', .05)
    pol([(HOYO[0], HOYO[1] - 1.0), (HOYO[0] + .55, HOYO[1] - .8), (HOYO[0], HOYO[1] - .6)], '#e8412f')
    texto(HOYO[0] - .45, HOYO[1] + .05, 'Hoyo', 17, '#ffffff', True, 'rm')
    circ(*SALIDA, .16, '#ffffff')
    texto(SALIDA[0], SALIDA[1] + .5, 'Salida', 17, '#ffffff', True)
    # sentido de la marcha
    flecha([(-18.6, ZG), (-16.8, ZG)]); flecha([(6.2, ZG), (7.3, ZG)])
    flecha([(RECTO[0] / 2 + RECTO[1] / 2, -5.2), (RECTO[0] / 2 + RECTO[1] / 2, -3.6)]); flecha([(10.6, ZG), (12.0, ZG)])
    flecha([(17.4, -5.6), (17.3, -4.6)]); flecha([(17.3, 2.6), (17.0, 3.4)]); flecha([(13.2, ZC), (12.0, ZC)])
    flecha([(-6.0, ZP), (-7.6, ZP)]); flecha([(-1.0, LENGUA['z']), (-2.3, LENGUA['z'])])
    # zonas
    for t, x, z in (('A · Patio', -15.3, -10.1), ('B · Galería (baja)', -1.5, -10.1), ('C · Arenas', 12.4, -10.1), ('D · Trampas', 5.4, 10.1), ('E · Abismo', -6.4, -.55), ('F · Cámara', -18.0, 6.2)):
        texto(x, z, t, 27, '#ffd98a', True)
    # rótulos con guía
    texto(-10.1, -5.3, 'Puerta', 17); guia((-10.1, -5.55), (-10.1, -6.25))
    texto(-2.6, -4.85, 'Dos columnas (son muro)', 17)
    for x, z in COLUMNAS:
        guia((-2.6, -5.1), (x, z + R_COLUMNA))
    texto(12.55, -2.7, 'Arenas\nmovedizas', 17, '#2a1a08', True)
    guia((12.3, -3.2), (11.45, -3.9), c='#2a1a08'); guia((11.75, -2.4), (10.95, -2.0), c='#2a1a08')
    texto(12.7, 2.1, 'Arena normal', 17, '#2a1a08')
    texto(18.1, -1.3, 'Rodeo', 19, '#ffffff', True)
    texto(4.6, -2.6, 'Paso recto', 19, '#ffffff', True, 'rm'); guia((4.75, -2.6), (8.3, -1.2), c='#ffffff')
    texto(-6.6, ZP - 1.85, 'Foso', 19, '#b9a8ff', True); texto(-8.4, 6.2, 'Foso', 19, '#b9a8ff', True)
    texto(-7.2, ZP + 1.35, 'Puente sin bordillo', 17, '#ffffff')
    texto(-3.4, 8.75, 'Boca de la cobra', 18, '#ffb347', True); guia((-3.5, 8.45), (ax, az + .4), c='#ffb347')
    texto(-6.9, 10.75, 'Tubo: va por dentro, solo en este sentido', 17, '#ffb347')
    texto(HOYO[0], SALA_TESORO[3] + .45, 'Sala del tesoro', 19, '#f2c230', True)
    texto(-18.0, 9.2, 'La bola de la cobra\nsale aquí y para sola\n' + f'a {es(PARA_TUBO)} m del hoyo', 17, '#ffe08a')
    texto(5.4, 11.2, f'Dibujados cerrados. Salen del muro, cierran por turnos\ny se esconden del todo. Ciclo de cada uno: {es(math.tau / VEL)} s', 17, '#f0c26a')
    # cotas: largos por el eje y anchos libres (entre caras de muro)
    libre = lambda hw: es(2 * (hw - MURO))
    y = ZG - 1.95
    cota((SALIDA[0], y), (PUERTA['x0'], y), f"{es(PUERTA['x0'] - SALIDA[0])} m", 0, -.32)
    cota((PUERTA['x1'], y), (SALA[0], y), f"{es(SALA[0] - PUERTA['x1'])} m", 0, -.32)
    cota((-13.2, ZG - HW_PATIO + MURO), (-13.2, ZG + HW_PATIO - MURO), f'{libre(HW_PATIO)} m', .75)
    cota((PUERTA['x1'] - 1.1, ZG - PUERTA['hw'] + MURO), (PUERTA['x1'] - 1.1, ZG + PUERTA['hw'] - MURO), f"{libre(PUERTA['hw'])} m", .72)
    cota((4.3, ZG - HW_GALERIA + MURO), (4.3, ZG + HW_GALERIA - MURO), f'{libre(HW_GALERIA)} m', .75)
    cota((RECTO[0], 2.0), (RECTO[1], 2.0), f'{es(RECTO[1] - RECTO[0])} m', 0, .4, '#ffffff')
    cota((14.0, ZG - .1 - HW_RODEO + MURO), (14.0, ZG - .1 + HW_RODEO - MURO), f'{libre(HW_RODEO)} m', .75)
    cota((CORREDOR[0] + .1, 8.95), (RECTO[0], 8.95), f'{es(RECTO[0] - CORREDOR[0])} m', 0, .35)
    cota((9.3, ZC - HW_CORREDOR + MURO), (9.3, ZC + HW_CORREDOR - MURO), f'{libre(HW_CORREDOR)} m', .75)
    cota((FOSO[0], FOSO[1] - .45), (FOSO[2], FOSO[1] - .45), f'{es(FOSO[2] - FOSO[0])} m', 2.6, -.33)
    cota((-9.2, ZP - HW_PUENTE), (-9.2, ZP + HW_PUENTE), f'{es(2 * HW_PUENTE)} m', .75)
    cota((HOYO[0] - R_CAMARA + MURO, ZP + 1.05), (HOYO[0] + R_CAMARA - MURO, ZP + 1.05), f'{libre(R_CAMARA)} m', -1.0, .33)
    cota((HOYO[0] - HW_TESORO + MURO, 6.6), (HOYO[0] + HW_TESORO - MURO, 6.6), f'{libre(HW_TESORO)} m', -.47, .33)
    # título, escala y pie
    d.text((40 * K, 28 * K), 'La Tumba del Faraón · plano medido', font=fu(46, True), fill='#ffd98a')
    b = suelo.bounds
    d.text((40 * K, 86 * K), f'Par {hoyo["par"]}, máximo {hoyo["maxStrokes"]} golpes. Pista de {es(b[2] - b[0])} x {es(b[3] - b[1])} m. Dibujado con los mismos datos que usa el juego.', font=fu(21), fill='#cfc4e6')
    ex, ey = im.width - 40 * K - 5 * e, 92 * K
    d.line([(ex, ey), (ex + 5 * e, ey)], fill='#ffffff', width=4 * K)
    for i in range(6):
        d.line([(ex + i * e, ey - 8 * K), (ex + i * e, ey + 8 * K)], fill='#ffffff', width=2 * K)
    d.text((ex + 2.5 * e, ey - 30 * K), 'Escala: 5 metros', font=fu(19, True), fill='#ffffff', anchor='mm')
    y0 = im.height - PIE * K
    M = medidas(ROOT / '02-DOCS/attachments/tumba-faraon/medidas.txt')
    ancho = im.width - 80 * K
    cols = [(40 * K, ancho * .36, 'Largo de cada tramo'), (40 * K + ancho * .385, ancho * .615, 'Medida con partidas simuladas (no personas)')]
    for x, w, t in cols:
        d.rounded_rectangle([x, y0, x + w, im.height - 36 * K], 14 * K, fill='#272043', outline='#6d5fa3', width=2 * K)
        d.text((x + 24 * K, y0 + 20 * K), t, font=fu(25, True), fill='#ffd98a')
    r, x = LineString(RODEO).length, cols[0][0]
    filas = [('De la salida a la puerta', PUERTA['x0'] - SALIDA[0]), ('Galería', SALA[0] - PUERTA['x1']), ('Arenas: paso recto', ZC - ZG), ('Arenas: rodeo', r), ('Corredor de las trampas', RECTO[0] - CORREDOR[0]),
             ('Explanada', EXPLANADA[2] - EXPLANADA[0]), ('Puente', FOSO[2] - FOSO[0]), ('Calle del tesoro, hasta el hoyo', SALE_TUBO[1] - HOYO[1])]
    for i, (t, v) in enumerate(filas):
        yy = y0 + (68 + i * 40) * K
        d.text((x + 24 * K, yy), t, font=fu(21), fill='#f4e6c4')
        d.text((x + cols[0][1] - 24 * K, yy), f'{es(v)} m', font=fu(21, True), fill='#9fd8ff', anchor='ra')
    x, w = cols[1][0], cols[1][1]
    cx = [x + 24 * K, x + w * .39, x + w * .53, x + w * .685, x + w * .84]
    def fuera(q, t):                            # en rojo lo que no cumple lo pedido
        lim = {'9 a 12': (9, 12), '2 % o menos': (0, 2), '25 a 75 %': (25, 75), '0,3 a 1,5': (.3, 1.5)}.get(q[1])
        n = [float(k.replace(',', '.')) for k in re.findall(r'-?\d+(?:,\d+)?', t)]
        return bool(lim and any(not lim[0] <= k <= lim[1] for k in n))
    fila = lambda i, q, col, b=False: [d.text((cx[j], y0 + (68 + i * 40) * K), t, font=fu(20, b or j > 0), fill='#ff8f7a' if j > 1 and fuera(q, t) else col if j else '#f4e6c4') for j, t in enumerate(q)]
    fila(0, ('', 'Se pide', '400, semilla 1', '400, semilla 2', '6000 partidas'), '#cfc4e6', True)
    v = lambda k, s, n=1, u='': es(M[s][k], n) + u if s in M else 'sin medir'
    fila(1, ('Media de golpes', '9 a 12', v('media', 1, 2), v('media', 2, 2), v('media', 6000, 2)), '#9fd8ff')
    fila(2, ('Partidas sin terminar', '2 % o menos', v('sin', 1, 1, ' %'), v('sin', 2, 1, ' %'), v('sin', 6000, 1, ' %')), '#9fd8ff')
    par = lambda a, b, s: f'{v(a, s, 0)} / {v(b, s, 0)} %' if s in M else 'sin medir'
    fila(3, ('Arenas: van por el recto / el rodeo', '25 a 75 %', par('recto', 'rodeo', 1), par('recto', 'rodeo', 2), par('recto', 'rodeo', 6000)), '#9fd8ff')
    fila(4, ('Abismo: van por la cobra / el puente', '25 a 75 %', par('cobra', 'puente', 1), par('cobra', 'puente', 2), par('cobra', 'puente', 6000)), '#9fd8ff')
    fila(5, ('Golpes que ahorra el recto sin caer', '0,3 a 1,5', v('a_recto', 1, 2), v('a_recto', 2, 2), v('a_recto', 6000, 2)), '#9fd8ff')
    fila(6, ('Golpes que ahorra la cobra sin caer', '0,3 a 1,5', v('a_cobra', 1, 2), v('a_cobra', 2, 2), v('a_cobra', 6000, 2)), '#9fd8ff')
    d.text((x + 24 * K, y0 + (68 + 7 * 40) * K), 'En rojo, fuera de lo pedido. Con 400 partidas, el ahorro puede variar unos 0,4 golpes por azar.', font=fu(18), fill='#cfc4e6')
    d.text((x + 24 * K, y0 + (68 + 7 * 40 + 30) * K), 'Los anchos son libres, entre caras de muro. Quien cae pierde el golpe y vuelve al sitio desde el que tiró.', font=fu(18), fill='#cfc4e6')
    im = im.resize((im.width // K, im.height // K), Image.LANCZOS)
    im.save(f, optimize=True)
    print('plano en', f, im.size)


if __name__ == '__main__':
    arg = lambda k: (sys.argv[sys.argv.index(k) + 1:] + [''])[0]
    (HERE / 'trazado.json').write_text(json.dumps(hoyo, ensure_ascii=False, indent=1), encoding='utf8')
    b = suelo.bounds
    print(f'rodeo {LineString(RODEO).length:.1f} m, recto {ZC - ZG:.1f} m, puente {FOSO[2] - FOSO[0]:.1f} m, desnivel {ALTURAS[0]:.2f} m')
    print(f'trazado.json: contorno {len(contorno)}, muros {len(muros)}, {b[2] - b[0]:.1f} x {b[3] - b[1]:.1f} m, suelo {suelo.area:.0f} m2, huecos {len(suelo.interiors)}')
    if '--plano' in sys.argv:
        plano(arg('--plano'))
    if '--courses' in sys.argv:
        a_courses(ROOT / 'src/game/courses.js')
