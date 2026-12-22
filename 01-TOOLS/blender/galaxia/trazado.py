"""Trazado de La Galaxia Arcoíris: una sola cinta, de la salida al núcleo de la galaxia.

La línea central se define aquí una vez. De ella salen el contorno y los huecos de la física (se pegan en
src/game/courses.js) y la malla de Blender (layout.json), así que lo que se ve y lo que se juega no se separan.

    python 01-TOOLS/blender/galaxia/trazado.py          # escribe layout.json y actualiza src/game/courses.js
    python 01-TOOLS/blender/galaxia/trazado.py --svg F  # además, un plano para mirarlo

Coordenadas del juego: (x, z), con -z hacia delante.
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
HW = 1.45         # media anchura de la cinta
LIP = 0.6         # franja de vacío, dentro del contorno, en los lados sin barandilla
STEP = 0.4        # paso de la línea central


class Pluma:
    """Dibuja rectas y arcos y guarda (x, z, s) y los tramos con nombre."""

    def __init__(self, x, z, ang):
        self.x, self.z, self.a, self.s = x, z, ang, 0.0   # ang: 0 = +x, 90 = -z
        self.pts = [(x, z, 0.0)]
        self.marcas = {}

    def marca(self, n):
        self.marcas[n] = self.s

    def recta(self, l):
        n = max(1, round(l / STEP))
        a = math.radians(self.a)
        x0, z0, s0 = self.x, self.z, self.s
        for i in range(1, n + 1):
            d = l * i / n
            self.pts.append((x0 + math.cos(a) * d, z0 - math.sin(a) * d, s0 + d))
        self.x, self.z, self.s = self.pts[-1]

    def arco(self, r, giro):
        """giro en grados: positivo a la izquierda."""
        sg = 1 if giro > 0 else -1
        a0 = math.radians(self.a)
        cx, cz = self.x - math.sin(a0) * r * sg, self.z - math.cos(a0) * r * sg
        l = math.radians(abs(giro)) * r
        n = max(2, round(l / STEP))
        s0 = self.s
        for i in range(1, n + 1):
            a = a0 + math.radians(giro) * i / n
            self.pts.append((cx + math.sin(a) * r * sg, cz + math.cos(a) * r * sg, s0 + l * i / n))
        self.x, self.z, self.s = self.pts[-1]
        self.a += giro


p = Pluma(-9.0, 19.0, 0)
p.marca('salida'); p.recta(14)
p.marca('horquilla'); p.arco(3.5, 180)
p.marca('ola'); p.recta(0.4); p.arco(3, -50); p.arco(3, 100); p.arco(3, -50); p.recta(10 - 0.4 - 4 * 3 * math.sin(math.radians(50)))
p.marca('retorno'); p.arco(3.5, -180)
p.marca('looping'); p.recta(12)
p.marca('subida'); p.arco(3, 90)
p.marca('salto'); p.recta(9)
p.marca('espiral'); p.arco(6, 180); p.arco(4, 180)
p.marca('nucleo'); p.arco(2, 180)
p.marca('fin')

LINEA = LineString([(x, z) for x, z, _ in p.pts])
CUP = (2.0, -7.0)
R_NUCLEO = 1.8


def tramo(s0, s1):
    pts = [(x, z) for x, z, s in p.pts if s0 - 1e-6 <= s <= s1 + 1e-6]
    return LineString(pts)


def franja(s0, s1, lado):
    """Franja de vacío junto al borde: lado +1 izquierda, -1 derecha."""
    t = tramo(s0, s1)
    fuera = t.buffer(sg(lado) * (HW + LIP), single_sided=True, cap_style=2, join_style=1)
    dentro = t.buffer(sg(lado) * HW, single_sided=True, cap_style=2, join_style=1)
    return fuera.difference(dentro.buffer(1e-6)).buffer(0)


def sg(lado):
    # shapely: distancia positiva = izquierda con y hacia arriba; aquí z crece hacia abajo, así que se invierte
    return -lado


M = p.marcas
cinta = LINEA.buffer(HW, cap_style=2, join_style=1, quad_segs=8)
salida = box(-10.4, 17.1, -6.4, 20.9)
nicho = box(1.7, 14.5, 3.5, 18.2)                 # de donde sale el salto que recorta la horquilla
# el andén del looping: dos carriles; en chaflán, para que la bola que sale del looping siga hacia la cinta
anden = Polygon([(-4.4, 3.6), (-3.0, 2.2), (2.7, 2.2), (4.1, 3.6), (4.1, 6.2), (-4.4, 6.2)])
nucleo = Point(CUP).buffer(R_NUCLEO, quad_segs=6)
suelo = unary_union([cinta, salida, nicho, anden, nucleo])

esp = M['espiral']
# lados sin barandilla: [desde, hasta, lado]. La ola se abre en su curva
ABIERTOS = [[M['ola'] + 4.6, M['retorno'] - 1.6, -1], [M['ola'] + 4.6, M['retorno'] - 2.6, 1],
            [esp + 2.5, esp + 6.5, 1], [esp + 13.8, esp + 16.4, -1]]
lados = [franja(*a) for a in ABIERTOS]


def altura(s0, s1, h, extra=None):
    g = tramo(s0, s1).buffer(HW + 0.5, cap_style=2, join_style=1)
    return [anillo(unary_union([g, extra]) if extra else g, 0.08), h]


vacios = [v.difference(suelo) for v in lados]
total = unary_union([suelo, *[v.buffer(0.004) for v in vacios]])
if total.geom_type != 'Polygon':
    raise SystemExit(f'el contorno no es una pieza: {total.geom_type}')
total = Polygon(total.exterior) if all(Polygon(h).area < 2.2 for h in total.interiors) else total
if total.interiors:
    raise SystemExit([round(Polygon(h).area, 2) for h in total.interiors])

r2 = lambda v: round(v + 0.0, 2) + 0.0


def anillo(poly, tol=0.025):
    c = [(r2(x), r2(z)) for x, z in poly.simplify(tol).exterior.coords[:-1]]
    out = [q for i, q in enumerate(c) if q != c[i - 1]]
    return [list(q) for q in out]


def js(pts):
    filas, fila = [], []
    for q in pts:
        fila.append(f'[{q[0]:g}, {q[1]:g}]')
        if len(fila) == 9:
            filas.append(', '.join(fila)); fila = []
    if fila:
        filas.append(', '.join(fila))
    return '[\n' + ''.join(f'  {f},\n' for f in filas) + ']'


# un poco más anchas hacia fuera, para que el borde del contorno quede siempre dentro del vacío
polys_vacio = [anillo(v.union(v.buffer(0.12).difference(suelo)).buffer(0)) if v.geom_type == 'Polygon' else None for v in vacios]
if None in polys_vacio:
    raise SystemExit([v.geom_type for v in vacios])
contorno = anillo(total)
# alturas de la espiral (el resto son rectángulos, en courses.js): cada tramo entra 1,1 m bajo la cuesta vecina, que es la que manda ahí
NIVELES = [altura(98.4, p.s, 2.6, Point(CUP).buffer(R_NUCLEO + 0.3)), altura(82.7, 97.8, 2.1), altura(69.8, 82.1, 1.5)]
hueco = [[8.4, -0.7], [9.7, -0.7], [9.7, -2.2], [8.4, -2.2]]
labio = [[1.6, 15.48], [3.6, 15.48], [3.6, 14.4], [1.6, 14.4]]   # vacío tras la rampa del salto

ini, fin = '// <galaxia: generado por 01-TOOLS/blender/galaxia/trazado.py>', '// </galaxia>'
bloque = f"""{ini}
const GALAXIA_OUTLINE = {js(contorno)};
// los lados sin barandilla: la ola (izquierda y derecha) y dos tramos de la espiral
const GALAXIA_BORDES = [{', '.join(js(v) for v in polys_vacio)}];
// alturas de la espiral, de dentro afuera (solo se ven)
const GALAXIA_NIVELES = [{', '.join('{ h: %g, poly: %s }' % (h, js(v)) for v, h in NIVELES)}];
{fin}"""
cj = ROOT / 'src/game/courses.js'
raw = cj.read_bytes().decode('utf8')
crlf = '\r\n' in raw
txt = raw.replace('\r\n', '\n')
if ini in txt:
    txt = re.sub(re.escape(ini) + r'.*?' + re.escape(fin), lambda _: bloque, txt, flags=re.S)
    cj.write_bytes((txt.replace('\n', '\r\n') if crlf else txt).encode('utf8'))
else:
    print('courses.js no tiene las marcas: no se toca')

(HERE / 'layout.json').write_text(json.dumps({
    'hw': HW, 'lip': LIP, 'linea': [[round(v, 4) for v in q] for q in p.pts],
    'marcas': {k: round(v, 4) for k, v in M.items()}, 'cup': CUP, 'nucleo': R_NUCLEO,
    'suelo': [[round(x, 3), round(z, 3)] for x, z in Polygon(suelo.exterior).exterior.coords[:-1]],
    'contorno': contorno, 'bordes': polys_vacio, 'hueco': hueco, 'labio': labio,
    'abiertos': ABIERTOS,
}, indent=1), encoding='utf8')
print('largo', round(p.s, 1), 'm · contorno', len(contorno), 'puntos · límites', [round(v, 1) for v in total.bounds])
print('marcas', {k: round(v, 1) for k, v in M.items()})

if '--svg' in sys.argv:
    f = sys.argv[sys.argv.index('--svg') + 1]
    P = lambda pts: 'M' + 'L'.join(f'{x},{z}' for x, z in pts) + 'Z'
    b = total.bounds
    ticks = ''.join(f'<text x="{x}" y="{z}" font-size=".6">{s:.0f}</text>' for x, z, s in p.pts[::15])
    Path(f).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="1000" viewBox="{b[0]-1} {b[1]-1} {b[2]-b[0]+2} {b[3]-b[1]+2}"><rect x="-50" y="-50" width="100" height="100" fill="#fff"/><path d="{P(contorno)}" fill="#9cf" stroke="#036" stroke-width=".12"/>'
                       + ''.join(f'<path d="{P(v)}" fill="#f66"/>' for v in [*polys_vacio, hueco, labio]) + f'<circle cx="{CUP[0]}" cy="{CUP[1]}" r=".24"/>{ticks}</svg>', encoding='utf8')
