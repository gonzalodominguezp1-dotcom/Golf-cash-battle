"""Trazado de La Plaza de Las Ventas, en coordenadas del juego (x, z). Se sale del sur (z +) y se avanza hacia -z; x + = este.

Una sola fuente: contorno, muros y piezas salen de aquí como números fijos a cm. Todo el suelo es llano.

    python 01-TOOLS/blender/ventas/trazado.py              # escribe trazado.json (el hoyo entero, para difficulty-lab --json)
    python 01-TOOLS/blender/ventas/trazado.py --courses    # además, mete el hoyo en src/game/courses.js, entre las marcas

Después de --courses: pnpm run sync:functions.

Los scripts de Blender importan de aquí las medidas (CENTRO, R_*, TUNEL, BURLADERO...). Hace falta un Python con shapely.
"""
import importlib.util
import json
import math
import sys
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
cm = lambda v: round(v, 2) + 0.0

# ---------- medidas ----------
CENTRO = (0, 6)
LADOS = 24
ESCALA = 11 / 30.5                                        # metros del juego por metro real (ruedo de 61 m de diámetro)
R_BARRERA, R_CALLEJON = 11.0, 13.2                        # barrera y muro del tendido (el callejón, algo más ancho que el real)
# catastro (m reales desde el centro): muro exterior 62,3; galería baja 66,7; frente de la Puerta Grande 76, de 33 m de ancho.
# El graderío se acorta un 9 % para que el túnel no sea eterno; los ángulos son los reales.
R_EDIFICIO, R_GALERIA = 20.5, 22.0
SALIDA, HOYO = (0, 19), (-8, -21.6)
TUNEL = (-1.5, -18.6, 1.5, -6.0)                          # x0, z0, x1, z1: la Puerta Grande; su boca sur se funde con el callejón
Z_FACHADA = -18.6
EXPLANADA = [(-11, -18.6), (-11, -29.6), (-9, -31.6), (7, -31.6), (9, -29.6), (9, -18.6)]
BURLADERO = (-1.15, 1.15, 15.55)                          # x0, x1, z: la tabla que tapa el tiro recto
HUECO_SUR = 1.45                                          # medio hueco de la barrera delante del burladero
HUECO_NORTE = 1.45                                        # medio hueco de la barrera ante la Puerta Grande
BORDILLO = (-2.4, -27)                                  # x, z donde acaba: separa la salida del túnel de la acera del hoyo
# el labio de la rampa ES el bordillo (ahí no hay muro): con un hueco entre los dos, la bola se encajaba
SALTO = dict(x=BORDILLO[0] + 0.75, z=-21.8, w=1.5, d=1.7, dir=[-1, 0], h=0.36, lift=0.5, maxV=6.5)


def poligono(r):
    """24 lados con un lado (no un vértice) al norte y al sur: así el túnel y la salida quedan a escuadra."""
    paso = 2 * math.pi / LADOS
    return Polygon([(CENTRO[0] + r * math.sin((i + 0.5) * paso), CENTRO[1] - r * math.cos((i + 0.5) * paso)) for i in range(LADOS)])


def anillo(r):
    o = []
    for x, z in list(r.coords)[:-1]:
        p = [cm(x), cm(z)]
        if not o or abs(p[0] - o[-1][0]) + abs(p[1] - o[-1][1]) > 0.03:
            o.append(p)
    return o


def lineas(g):
    """Una geometría de líneas como muros sueltos."""
    gs = getattr(g, 'geoms', [g])
    return [[[cm(v) for v in a], [cm(v) for v in b]] for l in gs for a, b in zip(l.coords, l.coords[1:]) if math.dist(a, b) > 0.03]


ruedo, fuera = poligono(R_BARRERA), poligono(R_CALLEJON)
# solo se juega el callejón del oeste: el del este existe en el modelo, tras la barrera
callejon = fuera.difference(ruedo).intersection(unary_union([box(-20, -20, 1.6, 30)]))
ensanche = box(-1.6, 18.5, 1.6, 20.4)
tunel, explanada = box(*TUNEL), Polygon(EXPLANADA)
suelo = unary_union([ruedo, callejon, ensanche, tunel, explanada]).buffer(0.01, join_style=2).buffer(-0.01, join_style=2).simplify(0.02)
contorno = anillo(suelo.exterior)

huecos = unary_union([box(-HUECO_SUR, 15, HUECO_SUR, 18), box(-HUECO_NORTE, -6, HUECO_NORTE, -4)])
barrera = LineString(ruedo.exterior.coords).intersection(box(-20, -20, 1.6, 30)).difference(huecos)   # al este, la barrera ya es contorno
muros = [
    *lineas(barrera),
    *lineas(LineString([(BURLADERO[0], BURLADERO[2]), (BURLADERO[1], BURLADERO[2])])),
    *lineas(LineString([(BORDILLO[0], Z_FACHADA), BORDILLO]).difference(box(-3, SALTO['z'] - SALTO['d'] / 2, -2, SALTO['z'] + SALTO['d'] / 2))),
    *[m for lado in (-1, 1) for m in lineas(LineString([(SALTO['x'] - SALTO['w'] / 2, SALTO['z'] + lado * SALTO['d'] / 2), (SALTO['x'] + SALTO['w'] / 2, SALTO['z'] + lado * SALTO['d'] / 2)]))],
]

toro = lambda x, z, eje, rango, vel, fase: dict(x=x, z=z, w=1.6 if eje == 'x' else 0.7, d=0.7 if eje == 'x' else 1.6, axis=eje, range=rango, speed=vel, phase=fase)
hoyo = dict(
    name='La Plaza de Las Ventas',
    tip='Sal del burladero por la izquierda o por la derecha. Cruza los medios entre toros y banderillas, o rodea por el callejón: más largo, pero sin toros. El capote rosa lanza la bola. Pasa la Puerta Grande con la muleta levantada y busca el hoyo fuera, junto a la fachada',
    par=9, maxStrokes=22, theme='ventas', mapsOnly=True, 
    model=dict(url='/models/ventas-blender.glb', hide=['floor', 'terrain', 'decor', 'backdrop', 'banks', 'walls', 'slopes'], far=600, ceilingY=4.1,
               intro=dict(**{'from': [9, 5.5, -46]}, to=[3.5, 3, -36], look=[0, 5.6, -18.6])),
    minimap=True, roundWalls=True, aimYaw=0,
    tee=list(SALIDA), cup=list(HOYO),
    outline=contorno, walls=muros,
    ramps=[SALTO],
    windmills=[dict(x=0, z=-9, w=3, depth=0.6, gateZ=-9, face=1, blades=3, speed=0.5, phase=0, half=0.12)],   # la muleta: 3 s abierta, 1,2 s cerrada
    # toros: una cabeza y una cola; se dan la vuelta al final de cada carrera. La caja es la de las pezuñas
    movers=[toro(0, 11.2, 'x', 4.2, 0.9, 0), toro(-5.2, 5.4, 'z', 2.4, 0.8, 1.5), toro(0.6, 2.2, 'x', 3.6, 1.0, 2.4)],
    spinners=[dict(x=4.8, z=7.2, len=3.3, speed=0.9, half=0.13), dict(x=-4.4, z=-0.6, len=2.9, speed=-1.0, half=0.13), dict(x=-5.6, z=-28.2, len=2.9, speed=0.8, half=0.13)],
    bumpers=[dict(x=x, z=z, r=0.3) for x, z in ((3.2, -23.1), (5.6, -26.6), (-8.6, -26.2), (-5.2, -23.8))],
    sand=[dict(x=x, z=z, w=w, d=d) for x, z, w, d in ((0.2, 6.8, 3.4, 2), (6.4, 1.6, 2.4, 1.8), (-7.6, 9.6, 2.2, 1.8), (-8.6, -2.4, 1.6, 1.4), (1.4, -25.8, 3, 1.8), (-9.4, -29, 2, 1.8))],
    boosts=[dict(x=0, z=-2.4, w=1.6, d=1.4, dir=[0, -1], speed=9), dict(x=-11.99, z=6, w=1.5, d=1.6, dir=[0, -1], speed=6.5)],
    # los siguen los rivales: por los medios
    waypoints=[[1, 16.6], [2.4, 14.4], [3.2, 9.4], [2.8, 4.4], [0, -1], [0, -7], [0, -13.5], [0, -20], [-1.2, -25.1], [-1.3, -28.3], [-3.8, -30], [-7, -25]],
)


def comprueba():
    """AC1 y AC2, y lo que la física exige a cada pieza."""
    assert suelo.geom_type == 'Polygon' and not suelo.interiors, 'el suelo tiene que ser una sola pieza sin islas'
    partes = getattr(suelo.difference(box(TUNEL[0] - 1, -9.2, TUNEL[2] + 1, -8.8)), 'geoms', [])
    donde = lambda p: [i for i, g in enumerate(partes) if g.contains(Point(p))]
    assert len(partes) == 2 and donde(SALIDA) != donde(HOYO), 'AC1: hay otro camino que no es la Puerta Grande'
    assert math.dist(HOYO, CENTRO) > R_GALERIA + 1 and HOYO[1] < Z_FACHADA - 1, 'AC2: el hoyo no está fuera'
    paredes = unary_union([LineString(suelo.exterior.coords), *[LineString(m) for m in muros]])
    for m in hoyo['movers']:
        ex, ez = m['w'] / 2 + (m['range'] if m['axis'] == 'x' else 0), m['d'] / 2 + (m['range'] if m['axis'] == 'z' else 0)
        assert paredes.distance(box(m['x'] - ex, m['z'] - ez, m['x'] + ex, m['z'] + ez)) > 0.41, ('toro contra muro', m)
    for s in hoyo['spinners']:
        assert paredes.distance(Point(s['x'], s['z'])) > s['len'] / 2 + 0.41, ('banderilla contra muro', s)
    for b in hoyo['bumpers']:
        assert paredes.distance(Point(b['x'], b['z'])) > b['r'] + 0.41, ('bolardo contra muro', b)
    for p in (SALIDA, HOYO, *hoyo['waypoints']):
        assert suelo.contains(Point(p)) and paredes.distance(Point(p)) > 0.3, ('punto fuera o pegado a un muro', p)


if __name__ == '__main__':
    comprueba()
    (HERE / 'trazado.json').write_text(json.dumps(hoyo, ensure_ascii=False, indent=1), encoding='utf8')
    if '--courses' in sys.argv:                 # el mismo escritor que La Fortaleza, con las marcas de aquí
        sp = importlib.util.spec_from_file_location('fort_trazado', HERE.parent / 'fortaleza/trazado.py'); f = importlib.util.module_from_spec(sp); sp.loader.exec_module(f)
        f.hoyo, f.INI, f.FIN = hoyo, '// <ventas: generado por 01-TOOLS/blender/ventas/trazado.py>', '// </ventas>'
        f.a_courses(HERE.parents[2] / 'src/game/courses.js')
    b = suelo.bounds
    print(f'trazado.json: contorno {len(contorno)}, muros {len(muros)}, {b[2] - b[0]:.1f} x {b[3] - b[1]:.1f} m, suelo {suelo.area:.0f} m2')
