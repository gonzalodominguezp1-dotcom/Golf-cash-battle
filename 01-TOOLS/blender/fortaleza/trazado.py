"""Trazado de La Fortaleza de los Espectros, en coordenadas del juego (x, z). Se entra por el sur (z +); x + = este.

Una sola fuente: contorno, muros, agua, foso, cuestas y alturas salen de aquí como números fijos a cm. La física es plana.

    python 01-TOOLS/blender/fortaleza/trazado.py              # escribe trazado.json (el hoyo entero, para difficulty-lab --json)
    python 01-TOOLS/blender/fortaleza/trazado.py --courses    # además, mete el hoyo en src/game/courses.js, entre las marcas

Después de --courses: pnpm run sync:functions. Los scripts de Blender importan de aquí las medidas (ZONAS, H_*, CELDAS...).
Hace falta un Python con shapely.
"""
import json
import re
import sys
from pathlib import Path

from shapely.geometry import Polygon, box
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
INI, FIN = '// <fortaleza: generado por 01-TOOLS/blender/fortaleza/trazado.py>', '// </fortaleza>'

cm = lambda v: round(v, 2) + 0.0


def anillo(r):
    """Un anillo a cm, sin puntos repetidos ni a menos de 3 cm."""
    o = []
    for x, z in list(r.coords)[:-1]:
        p = [cm(x), cm(z)]
        if not o or abs(p[0] - o[-1][0]) + abs(p[1] - o[-1][1]) > 0.03:
            o.append(p)
    return o


def tira(*pts):
    """Muro en línea quebrada."""
    return [[[cm(v) for v in a], [cm(v) for v in b]] for a, b in zip(pts, pts[1:])]


caja4 = lambda x0, z0, x1, z1: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
bloque = lambda x, z, a, b: tira((x - a, z - b), (x + a, z - b), (x + a, z + b), (x - a, z + b), (x - a, z - b))

# ---------- alturas (solo se ven) ----------
H_MAZMORRA, H_BASE, H_CIMA = 0.0, 0.9, 2.2      # agua de la mazmorra algo por debajo de 0; el mar, a Y_MAR
Y_MAR = -13.0
# ---------- zonas ----------
SALIDA, HOYO = (0, 30), (0, 4.4)
X_GAL = (-10.2, -7.8)                            # galería de celdas
X_MAZ = (6.2, 10.8)                              # mazmorra: pasarela A al oeste, giro y pasarela B al este
A_MAZ, B_MAZ = 8.8, 7.9                          # borde este de A y borde oeste de B
Z_GIRO = (-2.4, 0.4)                             # el tramo que las une
Z_NORTE, Z_SUR = -13.0, 9.0                      # las dos bocas de galería y mazmorra
ZONAS = dict(
    calzada=box(-1.7, 22, 1.7, 31), porton=box(-1.2, 20.8, 1.2, 22.01),
    patio=Polygon([(-8.4, 20.81), (9.4, 20.81), (11, 19.2), (11, 10.4), (9.6, 9), (-10.2, 9), (-10.2, 19.2)]),
    galeria=box(X_GAL[0], Z_NORTE, X_GAL[1], Z_SUR + 0.01), mazmorra=box(X_MAZ[0], Z_NORTE, X_MAZ[1], Z_SUR + 0.01),
    sala=box(-10.2, -19.6, 11, Z_NORTE + 0.01), paso=box(-1, Z_NORTE - 0.01, 2.2, -12.39),
    torre=box(-4.5, -12.4, 4.5, -5.39), puente=box(-3.8, -5.4, 3.6, 0.21), cima=box(-4.5, 0.2, 4.5, 8.2))
FOSO = (-4.5, -10.6, 0.6, -7.4)                  # el hueco central de la torre: x0, z0, x1, z1
CUESTA_TORRE = (0.6, 4.5, -10.9, -7.0)           # x0, x1, z0, z1
CUESTA_BAJA = (X_MAZ[0], A_MAZ, 5.0, 8.6)
CUESTA_SUBE = (B_MAZ, X_MAZ[1], -11.4, -7.8)
SALTO = dict(x=-2.6, z=-4.05, w=1.7, d=1.5, dir=[0, 1], h=0.34, lift=0.5, maxV=5.8)
HUECO_PUENTE = (-3.8, -3.3, -1.4, -1.2)          # lo que falta del puente
PASARELA = (2.3, 3.6)                            # x del rodeo
PRETIL_ROTO = (0.9, 25.4, 1.7, 27.0)             # de la calzada
# solo se ven: celdas a los dos lados de la galería (centro z), arcos del patio
CELDAS = [cm(6.6 - i * 2.4) for i in range(8)]
TORNO, ALTAR = (-3.6, 13.6, 0.9, 0.6), (0.6, -18.4, 1.3, 0.45)   # x, z, medio ancho, medio fondo

suelo = unary_union(list(ZONAS.values())).simplify(0.02)
HUECOS = [Polygon(r) for r in suelo.interiors]   # macizos entre zonas: islas cerradas de muro
contorno = anillo(suelo.exterior)
muros = [
    *[s for h in HUECOS for s in tira(*anillo(h.exterior), anillo(h.exterior)[0])],
    # bocas de la mazmorra y barandas de sus dos esquinas
    *tira((A_MAZ, Z_SUR), (X_MAZ[1], Z_SUR)), *tira((X_MAZ[0], Z_NORTE), (B_MAZ - 0.1, Z_NORTE), (B_MAZ - 0.1, CUESTA_SUBE[2] + 0.6)),
    *tira((X_MAZ[0], Z_GIRO[0]), (B_MAZ - 0.2, Z_GIRO[0])), *tira((A_MAZ + 0.2, Z_GIRO[1]), (X_MAZ[1], Z_GIRO[1])),
    # torre: baranda del foso (abierta junto a la jaula), la de arriba y el costado de la cuesta
    *tira((-3.7, FOSO[1]), (FOSO[2], FOSO[1])), *tira((FOSO[0], FOSO[3]), (FOSO[2], FOSO[3])), *tira((FOSO[2], -10.9), (FOSO[2], FOSO[3])),
    *bloque(*TORNO), *bloque(*ALTAR),
    *[s for lado in (-1, 1) for s in tira((SALTO['x'] + lado * SALTO['w'] / 2, SALTO['z'] - SALTO['d'] / 2), (SALTO['x'] + lado * SALTO['w'] / 2, SALTO['z'] + SALTO['d'] / 2))],
]


def cuesta(x0, x1, z0, z1, dir, base, sube):
    """Cuesta recta a lo largo de z; dir 1 baja hacia +z, -1 baja hacia -z."""
    return dict(x=cm((x0 + x1) / 2), z=cm((z0 + z1) / 2), w=cm(x1 - x0), d=cm(z1 - z0), dir=[0, dir], base=base, accel=round(sube * 9.8 / (z1 - z0 - 0.6), 3))


agua = lambda *r: dict(water=True, poly=caja4(*r))
hoyo = dict(
    name='La Fortaleza de los Espectros',
    tip='Cruza el portón con el rastrillo levantado. En el patio, elige: por la izquierda, la galería de celdas, con rejas que siempre dejan un lado libre; por la derecha, la mazmorra, un atajo junto al agua. En la torre, sube la cuesta con fuerza o mete la bola en la jaula. Salta el puente roto o rodéalo por la pasarela: el hoyo está en la cima',
    par=15, maxStrokes=26, theme='fortaleza', mapsOnly=True,
    model=dict(url='/models/fortaleza-blender.glb', hide=['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes', 'walls', 'water', 'pits'], far=600, ceilingY=5.4),
    minimap=True, roundWalls=True, aimYaw=0,
    tee=list(SALIDA), cup=list(HOYO),
    outline=contorno, walls=muros,
    ramps=[SALTO],
    windmills=[dict(x=0, z=21.4, w=2.4, depth=0.6, gateZ=21.4, face=1, blades=3, speed=0.5, phase=0, half=0.12)],   # el rastrillo: 3 s abierto, 1,2 s cerrado
    movers=[
        *[dict(x=-9, z=z, w=0.9, d=0.24, axis='x', range=0.75, speed=0.8, phase=p) for z, p in ((3.5, 0), (-4.5, 2.6))],      # rejas de la galería
        *[dict(x=x, z=-14.7, w=0.3, d=1, axis='z', range=1, speed=1.1, phase=p) for x, p in ((-5, 0), (5.4, 2))],             # péndulos de la sala
        dict(x=0, z=1.4, w=0.6, d=0.6, axis='x', range=2.2, speed=0.7, phase=0),                                              # el espectro de la cima
    ],
    spinners=[dict(x=4, z=14.4, len=2.8, speed=0.8)],            # la bola con cadena
    bumpers=[dict(x=x, z=-17.2, r=0.5) for x in (-6.4, -3.2, 4.2, 7)],
    sand=[dict(x=8.6, z=17.6, w=2.4, d=1.6), dict(x=8.4, z=-18.4, w=2.4, d=1.4)],
    ice=[dict(x=0, z=17.6, w=3, d=2.2), dict(x=-7, z=11.4, w=2.6, d=1.8), dict(x=-9, z=-10.4, w=2.4, d=4.2)],
    boosts=[],
    mounds=[dict(x=1.2, z=12, top=0.5, base=1.5, accel=-1.8), dict(x=HOYO[0], z=HOYO[1], top=1.3, base=2.5, accel=-1.8)],   # desagüe y círculo hundido
    portals=[dict(a=[-3.7, -11.5], b=[-3.5, -6.4], r=0.5, face=[1, 0])],                                                     # la jaula montacargas
    slopes=[cuesta(*CUESTA_BAJA, -1, H_MAZMORRA, H_BASE - H_MAZMORRA), cuesta(*CUESTA_SUBE, 1, H_MAZMORRA, H_BASE - H_MAZMORRA), cuesta(*CUESTA_TORRE, -1, H_BASE, H_CIMA - H_BASE)],
    lava=[
        agua(PRETIL_ROTO[0], PRETIL_ROTO[1], 1.9, PRETIL_ROTO[3]),
        agua(A_MAZ, Z_GIRO[1], X_MAZ[1] + 0.1, Z_SUR), agua(X_MAZ[0] - 0.1, Z_NORTE, B_MAZ, Z_GIRO[0]),
        agua(-3.9, HUECO_PUENTE[1], HUECO_PUENTE[2], HUECO_PUENTE[3]), agua(HUECO_PUENTE[2], -5.2, PASARELA[0], 0.1),
    ],
    pits=[dict(open=True, poly=caja4(*FOSO))],
    levels=[
        dict(h=H_CIMA, poly=caja4(-4.75, FOSO[3] - 0.05, 4.75, 8.5)),
        dict(h=H_MAZMORRA, poly=caja4(X_MAZ[0] - 0.2, CUESTA_SUBE[3], X_MAZ[1] + 0.2, CUESTA_BAJA[2])),
        dict(h=H_BASE, poly=caja4(-40, -40, 40, 50)),
    ],
    # los siguen los rivales: galería, cuesta de la torre y pasarela
    waypoints=[[0, 23], [0, 18.5], [-6.5, 15.5], [-9, 9.4], [-9, -2], [-9, -13.8], [0.6, -14], [2.4, -11.6], [2.95, -6.2], [2.95, 1.2]],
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


if __name__ == '__main__':
    arg = lambda k: (sys.argv[sys.argv.index(k) + 1:] + [''])[0]
    assert suelo.geom_type == 'Polygon', suelo.geom_type
    (HERE / 'trazado.json').write_text(json.dumps(hoyo, ensure_ascii=False, indent=1), encoding='utf8')
    b = suelo.bounds
    print(f'trazado.json: contorno {len(contorno)}, muros {len(muros)}, {b[2] - b[0]:.1f} x {b[3] - b[1]:.1f} m, suelo {suelo.area:.0f} m2, huecos {len(HUECOS)}')
    if '--courses' in sys.argv:
        f = arg('--courses')
        a_courses(Path(f) if f and not f.startswith('--') else ROOT / 'src/game/courses.js')
