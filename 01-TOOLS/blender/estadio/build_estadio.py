# Modelo visual del hoyo 'El Gran Estadio' (tema stadium), hecho con bpy.
#
# Un estadio de fútbol clásico de cuatro gradas, inspirado en los grandes estadios de los años 50-80: tres anfiteatros
# de butacas azules con letras blancas, palcos acristalados y cintas LED entre gradas, la cubierta blanca con nervios
# que vuela sobre la grada alta, cuatro torres de rampas en espiral en las esquinas, la fachada de pilares con sus
# arcos, los videomarcadores, los focos y la ciudad de alrededor (manzanas, avenidas con árboles y luces de coches,
# dos rascacielos). Sin escudos ni marcas de nadie: las letras dicen GOLF CASH BATTLE.
#
# Lee el trazado de layout.json (lo vuelca export_layout.mjs desde courses.js: la física manda). Del hoyo pone:
# - nocast_floor: el césped del campo (rayas de corte y un damero suave), hasta las gradas, con huecos exactos en la
#   ría (lava con water) y en la copa (r 0,24). El motor pone ahí su agua, sus orillas y la copa.
# - nocast_floor_lines: las líneas blancas del campo (bandas, áreas, círculo central, puntos de penalti).
# Muros (vallas de neón), rampa, ría, calvas, aspersores, portero, portales y hoyo son los assets del juego (motor).
# - vis_goal_*: porterías con red (la física es solo la caja de muros de goalWalls en courses.js).
# Lo demás es estadio y ciudad, todo nocast_ (fuera del marco de sombras del motor).
#
# Uso (dentro de Blender, sin interfaz):
#   blender -b -P 01-TOOLS/blender/estadio/build_estadio.py -- [--layout x.json] [--glb out.glb] [--blend out.blend]
#                                                               [--render dir] [--only-render aerial,tee,...] [--gpu]
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
# Cámara del juego: 3,5 m detrás de la bola a 1,6 m. A menos de 4,5 m del contorno nada pasa de ~0,6 m: la grada
# empieza a 4,6 m del contorno con un antepecho de 0,55 m. Las porterías (1,22 m) están dentro, como en un campo.
import argparse
import json
import math
import os
import random
import sys

import bpy  # antes que bmesh/mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
STATS = {}

# ---------- medidas (m; el campo a escala 1:2) ----------
PITCH = (13.4, 20.8)  # media anchura y medio largo entre líneas
SX, SY, RC = 18.9, 27.4, 7.0  # borde interior de la grada (rectángulo redondeado): semiejes y radio de esquina
FACADE_D = 20.5  # fachada, medida desde el borde interior
TOP_H = 16.0  # alto de la fachada
ROOF_IN = 10.5  # vuelo de la cubierta: su borde interior, desde el borde interior de la grada
ARC_N = 10  # tramos por esquina

# ---------- paleta (sRGB) ----------
GRASS_A, GRASS_B, GRASS_OUT = 0x3c9a3a, 0x2f8531, 0x2a7a2e
LINE = 0xf4f8f4
SEAT_BLUE = [0x1038c4, 0x1442d0, 0x0e30a8]
CONCRETE = [0xd9d4c8, 0xcfc9bc, 0xe2ddd2]
CONCRETE_DARK = 0x8f8a80
WHITE = 0xf6f7f9
STEEL = 0x9aa3ae
GLASS_WARM = 0xffc97a
GLASS_COOL = 0x9fd4ff
BRICK = [0xb5654a, 0xc27a5a, 0xa85a42, 0xd9b48c, 0xe8d6b8, 0xc9a27e, 0xf0e6d4, 0x9c8f86]
LEAF = [0x2f6b34, 0x3b7d3a, 0x2a5e30, 0x46873f]
ASPHALT = 0x2c2f35
PAVING = 0x8d8a85

# Fuente de 5x7 de los paneles LED, las letras de la grada y el marcador
FONT = {
    'A': '.###.#...##...#######...##...##...#', 'B': '####.#...##...#####.#...##...#####.',
    'C': '.#####....#....#....#....#.....####', 'D': '####.#...##...##...##...##...#####.',
    'E': '######....#....####.#....#....#####', 'F': '######....#....####.#....#....#....',
    'G': '.#####....#....#.####...##...#.###.', 'H': '#...##...##...#######...##...##...#',
    'I': '#####..#....#....#....#....#..#####', 'J': '..###...#....#....#....##..#..##...',
    'K': '#...##..#.#.#..##...#.#..#..#.#...#', 'L': '#....#....#....#....#....#....#####',
    'M': '#...###.###.#.##.#.##...##...##...#', 'N': '#...###..##.#.##..###...##...##...#',
    'O': '.###.#...##...##...##...##...#.###.', 'P': '####.#...##...#####.#....#....#....',
    'Q': '.###.#...##...##...##.#.##..#..##.#', 'R': '####.#...##...#####.#.#..#..#.#...#',
    'S': '.#####....#.....###.....#....#####.', 'T': '#####..#....#....#....#....#....#..',
    'U': '#...##...##...##...##...##...#.###.', 'V': '#...##...##...##...##...#.#.#...#..',
    'W': '#...##...##...##.#.##.#.##.#.#.#.#.', 'X': '#...##...#.#.#...#...#.#.#...##...#',
    'Y': '#...##...#.#.#...#....#....#....#..', 'Z': '#####....#...#...#...#...#....#####',
    '0': '.###.#...##..###.#.###..##...#.###.', '1': '..#...##....#....#....#....#...###.',
    '2': '.###.#...#....#...#...#...#...#####', '3': '####.....#....#.###.....#....#####.',
    '4': '...#...##..#.#.#..#.#####...#....#.', '5': '######....####.....#....##...#.###.',
    '6': '.###.#....#....####.#...##...#.###.', '7': '#####....#...#...#...#....#....#...',
    '8': '.###.#...##...#.###.#...##...#.###.', '9': '.###.#...##...#.####....#....#.###.',
    '!': '..#....#....#....#....#.........#..', '¡': '..#.........#....#....#....#....#..',
    '%': '##..###..#...#...#...#...#..###..##', '-': '...............#####...............',
    '.': '................................#..', ':': '.......#..............#............',
    '*': '..#....#..#####.###..###..#.#.#...#', ' ': '.' * 35,
}


def glyph(ch):
    g = FONT.get(ch.upper(), FONT[' '])
    return [[g[r * 5 + c] == '#' for c in range(5)] for r in range(7)]


def text_bits(text, gap=1):
    """Mapa de bits (filas de arriba abajo) de un texto en la fuente de 5x7."""
    cols = []
    for i, ch in enumerate(text):
        g = glyph(ch)
        for c in range(5):
            cols.append([g[r][c] for r in range(7)])
        if i < len(text) - 1:
            cols.extend([[False] * 7 for _ in range(gap)])
    return [[cols[c][r] for c in range(len(cols))] for r in range(7)]


# ---------- color ----------
def lin1(v):
    v /= 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def lin(c):
    return (lin1((c >> 16) & 255), lin1((c >> 8) & 255), lin1(c & 255), 1.0)


def srgb_rgb(c):
    return (((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(4))


def shade(c, k):
    return (c[0] * k, c[1] * k, c[2] * k, c[3])


def jit(rng, c, a=0.06):
    return shade(c, 1 + (rng.random() - 0.5) * 2 * a)


def pick(rng, hexes):
    return lin(rng.choice(hexes))


WHITE_C = (1.0, 1.0, 1.0, 1.0)


# ---------- geometría ----------
def point_in_poly(x, y, poly):
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


class Layout:
    """El hoyo en coordenadas de Blender (x, y = -z del juego)."""

    def __init__(self, data):
        self.d = data
        bl = lambda p: (p[0], -p[1])
        self.outline = [bl(p) for p in data['outline']]
        self.segments = [(bl(a), bl(b)) for a, b in data['segments']]
        self.cup = bl(data['cup'])
        self.tee = bl(data['tee'])
        self.water = [[bl(p) for p in l['poly']] for l in data.get('lava', []) if l.get('water')]
        xs = [p[0] for p in self.outline]
        ys = [p[1] for p in self.outline]
        self.box = (min(xs), max(xs), min(ys), max(ys))


class Acc:
    """Acumula caras con color por esquina (y uv opcional) y las vuelca en una malla."""

    def __init__(self):
        self.v, self.f, self.c, self.uv = [], [], [], []

    def face(self, pts, col, uvs=None):
        base = len(self.v)
        self.v.extend(Vector(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.c.append(col if isinstance(col, list) else [col] * len(pts))
        self.uv.append(uvs)

    def mesh(self, verts, faces, color, M=None):
        M = M or Matrix.Identity(4)
        V = [M @ Vector(v) for v in verts]
        for i, f in enumerate(faces):
            pts = [V[k] for k in f]
            ctr = sum(pts, Vector()) / len(pts)
            nrm = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            nrm = nrm.normalized() if nrm.length > 1e-12 else Vector((0, 0, 1))
            col = color(i, ctr, nrm, pts) if callable(color) else color
            self.face(pts, col)

    def shared(self, verts, faces, col, M):
        """Malla con vértices compartidos (para suavizar: árboles). col: un color para todos."""
        base = len(self.v)
        self.v.extend(M @ Vector(v) for v in verts)
        for f in faces:
            self.f.append(tuple(base + k for k in f))
            self.c.append([col] * len(f))
            self.uv.append(None)

    def __len__(self):
        return len(self.f)

    def build(self, name, mat, smooth=False, origin=(0.0, 0.0, 0.0)):
        o = Vector(origin)
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v - o) for v in self.v], [], [list(f) for f in self.f])
        attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        flat = []
        for cols in self.c:
            for col in cols:
                flat.extend(col)
        attr.data.foreach_set('color', flat)
        if any(self.uv):
            uv = me.uv_layers.new(name='UVMap')
            uvf = []
            for f, uvs in zip(self.f, self.uv):
                for j in range(len(f)):
                    uvf.extend(uvs[j] if uvs else (0.5, 0.5))
            uv.data.foreach_set('uv', uvf)
        me.color_attributes.active_color = attr
        for p in me.polygons:
            p.use_smooth = smooth
        me.materials.append(mat)
        me.validate()
        ob = bpy.data.objects.new(name, me)
        COLL.objects.link(ob)
        ob.parent = ROOT_OB
        ob.location = o
        STATS[name] = STATS.get(name, 0) + sum(len(f) - 2 for f in self.f)
        return ob


def oface(acc, pts, col, want, uvs=None):
    """Cara orientada: si su normal no mira hacia want, se invierte el orden (y las uv). El motor descarta las caras
    de espaldas: cada cara tiene que mirar hacia donde se ve."""
    pts = [Vector(p) for p in pts]
    nrm = (pts[1] - pts[0]).cross(pts[-1] - pts[0])
    if nrm.dot(Vector(want)) < 0:
        pts = pts[::-1]
        uvs = uvs[::-1] if uvs else None
    acc.face(pts, col, uvs)


def box(x0, x1, y0, y1, z0, z1):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def prism(n, r0, r1, h, z0=0.0, cap=True, rot=0.0):
    v, f = [], []
    for k in range(n):
        a = rot + 2 * math.pi * k / n
        v.append((r0 * math.cos(a), r0 * math.sin(a), z0))
    for k in range(n):
        a = rot + 2 * math.pi * k / n
        v.append((r1 * math.cos(a), r1 * math.sin(a), z0 + h))
    for k in range(n):
        f.append((k, (k + 1) % n, n + (k + 1) % n, n + k))
    if cap:
        f.append(tuple(range(n, 2 * n)))
        f.append(tuple(range(n - 1, -1, -1)))
    return v, f


_ICO = {}


def ico(sub=1):
    if sub not in _ICO:
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        _ICO[sub] = ([tuple(v.co) for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces])
        bm.free()
    return _ICO[sub]


def TRS(loc, rot_z=0.0, scale=1.0):
    s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    return Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Diagonal((*s, 1))


def lit(nrm, c, sun=Vector((-0.35, -0.3, 0.85)).normalized(), amb=0.62):
    """Luz horneada suave en el color del vértice: las caras al sol algo más claras."""
    k = amb + (1 - amb) * max(0.0, nrm.dot(sun))
    return shade(c, k)


# ---------- el anillo de la grada (rectángulo redondeado) ----------
CORNERS = [(1, 1, 0.0), (-1, 1, 90.0), (-1, -1, 180.0), (1, -1, 270.0)]


def ring_params(straight_step=6.0):
    """Puntos del anillo: (esquina o recta, parámetro). Mismo índice a cualquier distancia d: las caras casan.
    Devuelve [(cx, cy, ang)] con cx, cy el centro de la esquina y ang el ángulo de la normal."""
    out = []
    for k, (sx, sy, a0) in enumerate(CORNERS):
        cx, cy = sx * (SX - RC), sy * (SY - RC)
        for i in range(ARC_N + 1):
            out.append((cx, cy, math.radians(a0 + 90.0 * i / ARC_N)))
        # recta hasta la esquina siguiente, partida cada straight_step
        nx, ny, na = CORNERS[(k + 1) % 4]
        ncx, ncy = nx * (SX - RC), ny * (SY - RC)
        ang = math.radians(a0 + 90.0)
        L = math.hypot(ncx - cx, ncy - cy)
        m = max(1, int(round(L / straight_step)))
        for i in range(1, m):
            t = i / m
            out.append((cx + (ncx - cx) * t, cy + (ncy - cy) * t, ang))
    return out


RING = None
RING_U = None  # longitud de arco acumulada en d = 0 (m)


def ring_pt(i, d, h=0.0):
    cx, cy, a = RING[i % len(RING)]
    r = RC + d
    return Vector((cx + r * math.cos(a), cy + r * math.sin(a), h))


def ring_nrm(i):
    a = RING[i % len(RING)][2]
    return Vector((math.cos(a), math.sin(a), 0.0))


def ring_len(d):
    """Longitud del anillo a la distancia d."""
    return sum((ring_pt(i + 1, d) - ring_pt(i, d)).length for i in range(len(RING)))


def init_ring():
    global RING, RING_U
    RING = ring_params()
    RING_U = [0.0]
    for i in range(len(RING)):
        RING_U.append(RING_U[-1] + (ring_pt(i + 1, 0) - ring_pt(i, 0)).length)


def side_of(i):
    """Lado del estadio de un punto del anillo: 'E' (x+), 'N' (y+), 'W', 'S' o 'C' (esquina)."""
    cx, cy, a = RING[i % len(RING)]
    deg = math.degrees(a) % 360
    for s, target in (('E', 0.0), ('N', 90.0), ('W', 180.0), ('S', 270.0)):
        if abs(((deg - target + 180) % 360) - 180) < 0.01:
            return s
    return 'C'


def sweep(acc, d0, h0, d1, h1, col, uv=None, skip=None, facing=None):
    """Banda del perfil (d0, h0) -> (d1, h1) a lo largo de todo el anillo. col: color o fn(i, nrm).
    uv: fn(i, j, d, h) -> (u, v) para las esquinas. skip(i): no pone el tramo i -> i + 1.
    facing: 'up', 'down', 'in' (hacia el campo) u 'out'; por defecto, 'up' si es tendida e 'in' si es de pie."""
    n = len(RING)
    if facing is None:
        facing = 'in' if abs(h1 - h0) > abs(d1 - d0) else 'up'
    for i in range(n):
        if skip and skip(i):
            continue
        a, b = ring_pt(i, d0, h0), ring_pt(i + 1, d0, h0)
        c, e = ring_pt(i + 1, d1, h1), ring_pt(i, d1, h1)
        rn = (ring_nrm(i) + ring_nrm(i + 1)).normalized()
        want = {'up': Vector((0, 0, 1)), 'down': Vector((0, 0, -1)), 'in': -rn, 'out': rn}[facing]
        uvs = None
        if uv:
            uvs = [uv(i, 0, d0, h0), uv(i + 1, 0, d0, h0), uv(i + 1, 1, d1, h1), uv(i, 1, d1, h1)]
        nrm = (b - a).cross(e - a)
        if nrm.length < 1e-12:
            nrm = (c - b).cross(e - b)
        nrm = nrm.normalized() if nrm.length > 1e-12 else want
        if nrm.dot(want) < 0:
            nrm = -nrm
        cc = col(i, nrm) if callable(col) else lit(nrm, col)
        oface(acc, [a, b, c, e], cc, want, uvs)


def arc_u(i, d):
    """Longitud de arco hasta el punto i del anillo, medida a la distancia d (m)."""
    if not hasattr(arc_u, 'cache'):
        arc_u.cache = {}
    key = round(d, 3)
    tab = arc_u.cache.get(key)
    if tab is None:
        tab = [0.0]
        for k in range(len(RING)):
            tab.append(tab[-1] + (ring_pt(k + 1, d) - ring_pt(k, d)).length)
        arc_u.cache[key] = tab
    n = len(RING)
    return tab[i % n] + (tab[n] if i >= n else 0.0)


# ---------- texturas generadas (numpy) ----------
def make_image(name, arr):
    """arr: (alto, ancho, 4) en 0..1 sRGB, fila 0 = abajo. Se empaqueta en el glb como PNG."""
    h, w = arr.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    path = os.path.join(TMP, name + '.png')
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def hexrgb(c):
    return np.array(srgb_rgb(c), np.float32)


LED_MSGS = [
    # (texto, fondo, letra)
    ('GOLF CASH BATTLE', 0x0a1f6e, 0xffffff),
    ('*  GOL  *', 0xffffff, 0x1d4fb8),
    ('HOYO EN UNO', 0xd81b60, 0xffffff),
    ('PAR 15', 0x101418, 0xffd54a),
    ('EL GRAN ESTADIO', 0x1d4fb8, 0xffffff),
    ('100% FUERZA', 0xffb300, 0x101418),
    ('JUEGA YA', 0x00a86b, 0xffffff),
    ('MODO LIBRE', 0x5e2bd6, 0xffffff),
    ('CAMPEONES', 0xffffff, 0xd81b60),
    ('* * * * *', 0x0a1f6e, 0xffd54a),
    ('BIRDIE', 0x00b8d4, 0x0a1f6e),
    ('EAGLE', 0x101418, 0x00e5ff),
    ('GOLF CASH BATTLE', 0xffffff, 0x0a1f6e),
    ('VAMOS', 0xd50000, 0xffffff),
    ('GOL GOL GOL', 0x0a1f6e, 0x7cff6b),
    ('0 - 0', 0x101418, 0xffffff),
]
LED_ROWS = 16


def led_atlas(w=1024, row_h=64):
    """Paneles LED: una fila por mensaje, con la trama de puntos de una pantalla de estadio."""
    h = row_h * LED_ROWS
    arr = np.zeros((h, w, 4), np.float32)
    arr[..., 3] = 1
    for r, (msg, bg, fg) in enumerate(LED_MSGS):
        y0 = h - (r + 1) * row_h  # fila 0 arriba de la textura
        arr[y0:y0 + row_h, :, :3] = hexrgb(bg)
        bits = text_bits(msg)
        tw = len(bits[0])
        s = max(1, min((row_h - 14) // 7, (w - 40) // max(1, tw)))
        ox = (w - tw * s) // 2
        oy = y0 + (row_h - 7 * s) // 2
        fgc = hexrgb(fg)
        for rr in range(7):
            for cc in range(tw):
                if bits[rr][cc]:
                    yy = oy + (6 - rr) * s
                    arr[yy:yy + s, ox + cc * s:ox + (cc + 1) * s, :3] = fgc
        # bordes de panel y trama LED
        arr[y0:y0 + 3, :, :3] *= 0.25
        arr[y0 + row_h - 3:y0 + row_h, :, :3] *= 0.25
    yy, xx = np.mgrid[0:h, 0:w]
    dots = ((xx % 3) == 2) | ((yy % 3) == 2)
    arr[dots, :3] *= 0.55
    return make_image('estadio_led', arr)


def seat_tile(w=128, h=64):
    """Dos butacas de una fila (u: a lo largo, v: del pasillo al respaldo). Gris suave: el color lo pone el vértice.
    Poco contraste para que no haga ruido de lejos."""
    arr = np.ones((h, w, 4), np.float32)
    v = (np.arange(h) + 0.5) / h
    u = (np.arange(w) + 0.5) / w
    V, U = np.meshgrid(v, u, indexing='ij')
    su = (U * 2) % 1.0
    val = np.full((h, w), 0.62, np.float32)  # el suelo de la fila
    seat = (V > 0.34) & (su > 0.06) & (su < 0.94)
    val[seat] = 0.84 + 0.08 * (V[seat] - 0.34) / 0.66  # asiento
    back = (V > 0.78) & (su > 0.08) & (su < 0.92)
    val[back] = 1.0  # respaldo (lo que más se ve)
    edge = seat & ((su < 0.1) | (su > 0.9))
    val[edge] *= 0.88
    arr[..., 0] = arr[..., 1] = arr[..., 2] = val
    return make_image('estadio_seats', arr)


def window_tile(w=256, h=256, seed=7):
    """Ventanas de la ciudad (4 x 4 por tesela, cada una de 3 m x 3 m): base y máscara de las encendidas."""
    rng = np.random.default_rng(seed)
    base = np.ones((h, w, 4), np.float32)
    emit = np.zeros((h, w, 4), np.float32)
    emit[..., 3] = 1
    n = 4
    cw, ch = w // n, h // n
    for i in range(n):
        for j in range(n):
            x0, y0 = i * cw, j * ch
            wx0, wx1 = x0 + int(cw * 0.22), x0 + int(cw * 0.78)
            wy0, wy1 = y0 + int(ch * 0.25), y0 + int(ch * 0.8)
            base[wy0:wy1, wx0:wx1, :3] = 0.18
            on = rng.random()
            if on < 0.55:
                col = [(1.0, 0.82, 0.5), (1.0, 0.92, 0.75), (0.75, 0.88, 1.0)][rng.integers(0, 3)]
                k = 0.6 + 0.4 * rng.random()
                emit[wy0:wy1, wx0:wx1, :3] = np.array(col, np.float32) * k
                base[wy0:wy1, wx0:wx1, :3] = np.array(col, np.float32) * 0.8
            base[wy0:wy0 + 2, wx0:wx1, :3] = 0.9  # dintel
    return make_image('estadio_win', base), make_image('estadio_win_emit', emit)


def net_tile(w=64, h=64):
    arr = np.zeros((h, w, 4), np.float32)
    arr[..., :3] = 1.0
    yy, xx = np.mgrid[0:h, 0:w]
    d1 = ((xx + yy) % 16) < 2
    d2 = ((xx - yy) % 16) < 2
    arr[d1 | d2, 3] = 1.0
    return make_image('estadio_net', arr)


# ---------- materiales ----------
def _vc(nt):
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    return vc


def mat_vc(name, rough=0.85, metal=0.0, double=False, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    vcn = _vc(nt)
    nt.links.new(vcn.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit == 'vc':  # brilla con su propio color de vértice
        nt.links.new(vcn.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = strength
    elif emit is not None:
        bsdf.inputs['Emission Color'].default_value = lin(emit)
        bsdf.inputs['Emission Strength'].default_value = strength
    m.use_backface_culling = not double
    return m


def mat_tex(name, img, rough=0.8, emit_img=None, strength=0.0, emit_self=False, alpha_clip=False, double=False,
            interp='Linear', emit_base=0.0):
    """Textura (por el color del vértice, como en three: map x color). emit_self: la misma textura brilla."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = interp
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    nt.links.new(tex.outputs['Color'], mul.inputs['A'])
    nt.links.new(_vc(nt).outputs['Color'], mul.inputs['B'])
    nt.links.new(mul.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    if emit_base > 0:  # brillo suave con su propio color (textura x vértice): luz de focos de noche
        nt.links.new(mul.outputs['Result'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = emit_base
    elif emit_self:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = strength
    elif emit_img is not None:
        et = nt.nodes.new('ShaderNodeTexImage')
        et.image = emit_img
        nt.links.new(et.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = strength
    if alpha_clip:
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
        if hasattr(m, 'surface_render_method'):
            m.surface_render_method = 'DITHERED'
        if hasattr(m, 'blend_method'):
            try:
                m.blend_method = 'CLIP'
            except Exception:
                pass
    m.use_backface_culling = not double
    return m


def load_logo():
    """Logo del juego (logo.png: public/icon-maskable.svg recortado y a 256 px, con alfa) empaquetado en el glb."""
    img = bpy.data.images.load(os.path.join(HERE, 'logo.png'))
    img.name = 'estadio_logo'
    img.alpha_mode = 'STRAIGHT'
    img.pack()
    return img


LOGO_ASPECT = 256 / 220  # ancho / alto del logo.png


def logo_quad(acc, centre, right, height, normal, lift):
    """Logo en un plano que mira hacia `normal`, separado `lift` m de la pared (nunca coplanar: no parpadea).
    right: hacia donde va el ancho visto desde delante (unitario)."""
    w = height * LOGO_ASPECT
    n = Vector(normal).normalized()
    c = Vector(centre) + n * lift
    r = Vector(right).normalized() * (w / 2)
    u = Vector((0, 0, height / 2))
    oface(acc, [c - r - u, c + r - u, c + r + u, c - r + u], WHITE_C, n, [(0, 0), (1, 0), (1, 1), (0, 1)])


def setup_materials():
    win, win_emit = window_tile()
    return {
        'grass': mat_vc('estadio_grass', 0.95),
        'lines': mat_vc('estadio_lines', 0.8, emit=0xffffff, strength=0.15),
        'concrete': mat_vc('estadio_concrete', 0.9),
        'white': mat_vc('estadio_white', 0.55),
        'steel': mat_vc('estadio_steel', 0.4, metal=0.7),
        'seats': mat_tex('estadio_seats', seat_tile(), 0.6, emit_base=0.12),
        'led': mat_tex('estadio_led', led_atlas(), 0.4, emit_self=True, strength=2.2),
        'logo': mat_tex('estadio_logo', load_logo(), 0.6, emit_self=True, strength=0.7, alpha_clip=True),
        'glass': mat_vc('estadio_glass', 0.15, emit=GLASS_WARM, strength=1.2),
        'glass_cool': mat_vc('estadio_glass_cool', 0.1, metal=0.3, emit=GLASS_COOL, strength=0.6),
        'light': mat_vc('estadio_light', 0.3, emit=0xffffff, strength=6.0),
        'blue_glow': mat_vc('estadio_blue_glow', 0.3, emit=0x3d8bff, strength=3.0),
        'city': mat_tex('estadio_city', win, 0.8, emit_img=win_emit, strength=1.6),
        'ground': mat_vc('estadio_ground', 0.95),
        'leaves': mat_vc('estadio_leaves', 0.9),
        'net': mat_tex('estadio_net', net_tile(), 0.7, alpha_clip=True, double=True, interp='Closest'),
        'traffic': mat_vc('estadio_traffic', 0.5, emit=0xffffff, strength=2.5),
    }


# ---------- escena ----------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COLL, ROOT_OB
    COLL = bpy.data.collections.new('estadio')
    bpy.context.scene.collection.children.link(COLL)
    ROOT_OB = bpy.data.objects.new('vis_estadio_root', None)
    COLL.objects.link(ROOT_OB)


# =====================================================================================================================
# El campo: césped a rayas, líneas y porterías
# =====================================================================================================================
def grass_color(x, y, rng):
    hx, hy = PITCH
    if abs(x) <= hx + 1.4 and abs(y) <= hy + 1.4:
        band = int(math.floor((y + hy) / (2 * hy / 18)))  # 18 franjas de corte a lo ancho
        col = band % 2
        chk = int(math.floor((x + hx) / (2 * hx / 8))) % 2  # damero suave a lo largo
        base = lin(GRASS_A if col else GRASS_B)
        base = shade(base, 1.0 + (0.05 if chk else -0.03))
    else:
        base = lin(GRASS_OUT)
    return base


def build_floor(L, M):
    """Césped en rejilla (color por esquina: franjas nítidas y algo de moteado), con huecos en la ría y la copa."""
    rng = random.Random(3)
    X0, X1, Y0, Y1 = -SX - 0.6, SX + 0.6, -SY - 0.6, SY + 0.6
    cell = 1.5
    hx, hy = PITCH
    band = 2 * hy / 18
    xs = set([X0, X1])
    ys = set([Y0, Y1])
    x = X0
    while x < X1:
        xs.add(round(x, 4))
        x += cell
    for k in range(19):
        ys.add(round(-hy + k * band, 4))
    for k in range(9):
        xs.add(round(-hx + k * 2 * hx / 8, 4))
    y = Y0
    while y < Y1:
        ys.add(round(y, 4))
        y += cell
    # bordes del agua y del cuadro de la copa
    holes = [list(p) for p in L.water]
    for poly in L.water:
        for px, py in poly:
            xs.add(round(px, 4))
            ys.add(round(py, 4))
    cx, cy = L.cup
    cq = 0.45
    xs.update([round(cx - cq, 4), round(cx + cq, 4)])
    ys.update([round(cy - cq, 4), round(cy + cq, 4)])
    xs = sorted(v for v in xs if X0 <= v <= X1)
    ys = sorted(v for v in ys if Y0 <= v <= Y1)
    # quita líneas casi pegadas (por redondeo)
    def clean(vals):
        out = [vals[0]]
        for v in vals[1:]:
            if v - out[-1] > 0.05:
                out.append(v)
            else:
                out[-1] = v if v in (X0, X1, Y0, Y1) else out[-1]
        return out
    xs, ys = clean(xs), clean(ys)
    acc = Acc()
    noise = {}

    def vcol(px, py, base):
        k = noise.get((round(px, 3), round(py, 3)))
        if k is None:
            k = 1 + (rng.random() - 0.5) * 0.1
            noise[(round(px, 3), round(py, 3))] = k
        return shade(base, k)

    def in_rrect(px, py, pad=1.2):
        # bajo la grada no hace falta césped
        ax, ay = abs(px), abs(py)
        if ax > SX + pad or ay > SY + pad:
            return False
        qx, qy = ax - (SX - RC), ay - (SY - RC)
        return not (qx > 0 and qy > 0 and math.hypot(qx, qy) > RC + pad)

    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            x0, x1, y0, y1 = xs[i], xs[i + 1], ys[j], ys[j + 1]
            mx, my = (x0 + x1) / 2, (y0 + y1) / 2
            if not in_rrect(mx, my):
                continue
            if any(point_in_poly(mx, my, p) for p in holes):
                continue
            if abs(mx - cx) < cq and abs(my - cy) < cq:
                continue
            base = grass_color(mx, my, rng)
            pts = [(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)]
            acc.face(pts, [vcol(p[0], p[1], base) for p in pts])
    # el cuadro de la copa: corona de césped con el agujero de r 0,24
    n = 40
    sq = []
    for k in range(n):
        a = 2 * math.pi * k / n
        c, s = math.cos(a), math.sin(a)
        t = cq / max(abs(c), abs(s))
        sq.append((cx + c * t, cy + s * t))
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        p0 = (cx + 0.24 * math.cos(a0), cy + 0.24 * math.sin(a0), 0)
        p1 = (cx + 0.24 * math.cos(a1), cy + 0.24 * math.sin(a1), 0)
        q0, q1 = (*sq[k], 0), (*sq[(k + 1) % n], 0)
        base = grass_color(cx + 0.3, cy, rng)
        oface(acc, [p0, p1, q1, q0], [vcol(p[0], p[1], base) for p in (p0, p1, q1, q0)], (0, 0, 1))
    return acc.build('nocast_floor', M['grass'])


def build_lines(M):
    """Líneas del campo (0,08 m) a 2 cm sobre el césped: a 6 mm parpadeaban con él en la vista general."""
    acc = Acc()
    hx, hy = PITCH
    w = 0.08
    z = 0.02
    col = lin(LINE)

    def seg(a, b):
        a, b = Vector((*a, z)), Vector((*b, z))
        d = b - a
        n = Vector((-d.y, d.x, 0)).normalized() * (w / 2)
        acc.face([a - n, b - n, b + n, a + n], col)

    def arc(cx, cy, r, a0, a1, n=48):
        for k in range(n):
            t0 = math.radians(a0 + (a1 - a0) * k / n)
            t1 = math.radians(a0 + (a1 - a0) * (k + 1) / n)
            pi = [Vector((cx + (r - w / 2) * math.cos(t), cy + (r - w / 2) * math.sin(t), z)) for t in (t0, t1)]
            po = [Vector((cx + (r + w / 2) * math.cos(t), cy + (r + w / 2) * math.sin(t), z)) for t in (t0, t1)]
            acc.face([pi[0], po[0], po[1], pi[1]], col)

    def spot(cx, cy, r=0.11):
        n = 16
        pts = [Vector((cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n), z)) for k in range(n)]
        acc.face(pts, col)

    # banda y fondo
    seg((-hx - w / 2, -hy), (hx + w / 2, -hy))
    seg((-hx - w / 2, hy), (hx + w / 2, hy))
    seg((-hx, -hy), (-hx, hy))
    seg((hx, -hy), (hx, hy))
    seg((-hx, 0), (hx, 0))  # medio campo
    K = 0.396  # escala de las marcas (el campo real mide 105 x 68)
    arc(0, 0, 9.15 * K, 0, 360, 72)
    for s in (-1, 1):
        y0 = s * hy
        # área grande (16,5 x 40,3) y área pequeña (5,5 x 18,3), a escala 1:2
        for dep, half in ((16.5 * K, 20.16 * K), (5.5 * K, 9.16 * K)):
            y1 = y0 - s * dep
            seg((-half, y0), (-half, y1))
            seg((half, y0), (half, y1))
            seg((-half - w / 2, y1), (half + w / 2, y1))
        spot(0, y0 - s * 11 * K)
        # media luna: el trozo del arco de r 4,575 del punto de penalti que queda fuera del área
        cy = y0 - s * 11 * K
        dy = (16.5 - 11) * K
        a = math.degrees(math.acos(dy / (9.15 * K)))
        mid = -90 if s > 0 else 90
        arc(0, cy, 9.15 * K, mid - a, mid + a, 24)
        # córners
        for sx in (-1, 1):
            ca = {(1, 1): 180, (-1, 1): 270, (-1, -1): 0, (1, -1): 90}[(sx, s)]
            arc(sx * hx, y0, 0.5, ca, ca + 90, 8)
    return acc.build('nocast_floor_lines', M['lines'])


def build_goals(M):
    """Porterías: palos y larguero blancos, red y soportes. La física es la caja de muros de goalWalls."""
    hx = 1.5
    for s, tag in ((1, 'n'), (-1, 's')):
        y0 = s * PITCH[1]
        y1 = y0 + s * 1.0
        acc = Acc()
        white = lin(WHITE)
        r = 0.05
        v, f = prism(10, r, r, 0.97)
        for x in (-hx, hx):
            acc.mesh(v, f, lambda i, c, n, p: lit(n, white), TRS((x, y0, 0)))
        bar = Matrix.Translation((0, y0, 0.97)) @ Matrix.Rotation(math.pi / 2, 4, 'Y') @ Matrix.Translation((0, 0, -hx - r))
        acc.mesh(*prism(10, r, r, 2 * hx + 2 * r), lambda i, c, n, p: lit(n, white), bar)
        # soportes de la red (tubos finos hacia atrás)
        steel = lin(0xe8ebef)
        for x in (-hx, hx):
            a, b = Vector((x, y0, 0.97)), Vector((x, y1, 0.72))
            d = b - a
            M_ = Matrix.Translation(a) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            acc.mesh(*prism(6, 0.025, 0.025, d.length), lambda i, c, n, p: lit(n, steel), M_)
            acc.mesh(*prism(6, 0.025, 0.025, 0.72), lambda i, c, n, p: lit(n, steel), TRS((x, y1, 0)))
        acc.build(f'vis_goal_{tag}', M['white'])
        # la red: techo inclinado, fondo y laterales (textura recortada)
        net = Acc()
        nc = WHITE_C
        k = 2.2  # repeticiones de la malla por metro
        top = [(-hx, y0, 0.97), (hx, y0, 0.97), (hx, y1, 0.72), (-hx, y1, 0.72)]
        net.face(top, nc, [(0, 0), (2 * hx * k, 0), (2 * hx * k, 1.0 * k), (0, 1.0 * k)])
        back = [(-hx, y1, 0.0), (hx, y1, 0.0), (hx, y1, 0.72), (-hx, y1, 0.72)]
        net.face(back, nc, [(0, 0), (2 * hx * k, 0), (2 * hx * k, 0.72 * k), (0, 0.72 * k)])
        for x in (-hx, hx):
            side = [(x, y0, 0.0), (x, y1, 0.0), (x, y1, 0.72), (x, y0, 0.97)]
            net.face(side, nc, [(0, 0), (1.0 * k, 0), (1.0 * k, 0.72 * k), (0, 0.97 * k)])
        net.build(f'nocast_goalnet_{tag}', M['net'])


def build_walls(L, M):
    """Una valla LED por segmento de la física (vis_wall_NN): marco negro y pantallas a los dos lados."""
    frame = lin(0x15181d)
    goal_y = PITCH[1]
    for idx, (a, b) in enumerate(L.segments):
        A, B = Vector((*a, 0)), Vector((*b, 0))
        d = B - A
        Ln = d.length
        if Ln < 1e-6:
            continue
        t = d / Ln
        A2, B2 = A - t * 0.15, B + t * 0.15
        n = Vector((-t.y, t.x, 0))
        acc = Acc()
        mid = (A + B) / 2
        is_goal = abs(abs(mid.y) - goal_y - 0.65) < 0.8 and abs(mid.x) < 2.0
        hw = 0.05 if is_goal else 0.15
        H = 0.36
        up = Vector((0, 0, H))
        if is_goal:
            # la base de la red: listón blanco
            c = lin(WHITE)
            for s in (-1, 1):
                o = n * hw * s
                oface(acc, [A2 + o, B2 + o, B2 + o + up * 0.35, A2 + o + up * 0.35], lit(n * s, c), n * s)
            oface(acc, [A2 - n * hw + up * 0.35, B2 - n * hw + up * 0.35, B2 + n * hw + up * 0.35, A2 + n * hw + up * 0.35], c, (0, 0, 1))
            acc.build(f'vis_wall_{idx:02d}', M['white'])
            continue
        # panel LED: cada cara toma un mensaje del atlas (v) y lo repite cada 2,4 m (u)
        rng = random.Random(idx * 7 + 1)
        rows = [rng.randrange(LED_ROWS), rng.randrange(LED_ROWS)]
        inset = 0.03
        for k, s in enumerate((-1, 1)):
            o = n * hw * s
            r = rows[k]
            v0 = 1 - (r + 1) / LED_ROWS + 0.06 / LED_ROWS
            v1 = 1 - r / LED_ROWS - 0.06 / LED_ROWS
            u1 = (Ln + 0.3) / 2.4
            p0, p1 = A2 + o + Vector((0, 0, inset)), B2 + o + Vector((0, 0, inset))
            p2, p3 = B2 + o + Vector((0, 0, H - inset)), A2 + o + Vector((0, 0, H - inset))
            # visto de frente, el texto va hacia la derecha del que mira: -t en la cara +n, +t en la -n
            if s > 0:
                oface(acc, [p1, p0, p3, p2], WHITE_C, n, [(0, v0), (u1, v0), (u1, v1), (0, v1)])
            else:
                oface(acc, [p0, p1, p2, p3], WHITE_C, -n, [(0, v0), (u1, v0), (u1, v1), (0, v1)])
        acc.build(f'vis_wall_{idx:02d}', M['led'])
        # marco negro: tapa de arriba, tiras de abajo y de arriba, testeros
        fr = Acc()
        top = [A2 - n * hw + up, B2 - n * hw + up, B2 + n * hw + up, A2 + n * hw + up]
        oface(fr, top, frame, (0, 0, 1))
        for s in (-1, 1):
            o = n * (hw + 0.002) * s
            for z0, z1 in ((0, inset), (H - inset, H)):
                q = [A2 + o + Vector((0, 0, z0)), B2 + o + Vector((0, 0, z0)), B2 + o + Vector((0, 0, z1)), A2 + o + Vector((0, 0, z1))]
                oface(fr, q, frame, n * s)
        for P, sg in ((A2, -1), (B2, 1)):
            q = [P - n * hw, P + n * hw, P + n * hw + up, P - n * hw + up]
            oface(fr, q, frame, t * sg)
        ob = fr.build(f'vis_wall_{idx:02d}_frame', M['concrete'])
        ob.parent = bpy.data.objects[f'vis_wall_{idx:02d}']
        ob.location = (0, 0, 0)


# =====================================================================================================================
# El estadio
# =====================================================================================================================
def stand_profile():
    """Perfil de la grada: filas (d0, d1, h, anfiteatro) de los dos anfiteatros y la banda de palcos entre ellos."""
    rows = []
    bands = []
    d, h = 0.45, 0.55
    # primer anfiteatro: 14 filas
    for _ in range(14):
        rows.append((d, d + 0.55, h + 0.3, 0))
        d += 0.55
        h += 0.3
    bands.append(('palcos', d, h, h + 2.2))
    h += 2.2
    d += 0.5
    # segundo anfiteatro: 16 filas, más empinado
    for _ in range(16):
        rows.append((d, d + 0.6, h + 0.42, 1))
        d += 0.6
        h += 0.42
    return rows, bands, d, h


def build_stands(M):
    rows, bands, d_end, h_end = stand_profile()
    seats = Acc()
    conc = Acc()
    led = Acc()
    glass = Acc()
    rng = random.Random(11)
    ctop = lin(CONCRETE[0])
    # antepecho del foso, blanco con franja azul
    sweep(conc, 0.0, 0.0, 0.0, 0.55, lambda i, n: lit(n, lin(WHITE)))
    sweep(conc, 0.0, 0.55, 0.45, 0.55, lambda i, n: lit(n, lin(WHITE)))
    sweep(conc, -0.02, 0.18, -0.02, 0.3, lambda i, n: lit(n, lin(0x1d4fb8)))
    prev_h = 0.55
    tier_cols = [SEAT_BLUE[0], SEAT_BLUE[1], SEAT_BLUE[2]]
    for ri, (d0, d1, h, tier) in enumerate(rows):
        # contrahuella (de hormigón) y huella (butacas)
        # contrahuella: una franja fina de hormigón abajo y, encima, el respaldo de la butaca (azul más oscuro)
        base = lin(tier_cols[tier])
        sweep(conc, d0, prev_h, d0, prev_h + 0.1, lambda i, n: lit(n, lin(CONCRETE_DARK)))
        sweep(seats, d0, prev_h + 0.1, d0, h, lambda i, n, base=base: lit(n, shade(base, 0.72)),
              uv=lambda i, j, d, hh, d0=d0: (arc_u(i, d0) / 0.9, 0.86 + 0.1 * j))
        uvf = lambda i, j, d, hh, d0=d0, d1=d1: (arc_u(i, d0) / 0.9, 1.0 if j else 0.0)
        sweep(seats, d0, h, d1, h, lambda i, n, base=base: jit(rng, base, 0.05), uv=uvf)
        prev_h = h
    # bandas entre anfiteatros
    for kind, d, h0, h1 in bands:
        sweep(conc, d, h0 - (rows[0][2] - 0.55) * 0, d, h0, lambda i, n: lit(n, lin(CONCRETE_DARK)))
        if kind == 'palcos':
            # frente de los palcos: cristal cálido con montantes, cinta LED encima
            sweep(glass, d, h0 + 0.3, d, h1 - 0.9, lambda i, n: lin(0xffffff))
            sweep(conc, d, h0, d, h0 + 0.3, lambda i, n: lit(n, lin(WHITE)))
            sweep(conc, d, h1 - 0.9, d, h1 - 0.75, lambda i, n: lit(n, lin(WHITE)))
            row = 0
        else:
            sweep(conc, d, h0, d, h0 + 0.6, lambda i, n: lit(n, lin(WHITE)))
            row = 4
        # cinta LED: u cada 6 m a lo largo, v en la fila del mensaje
        v0 = 1 - (row + 1) / LED_ROWS + 0.06 / LED_ROWS
        v1 = 1 - row / LED_ROWS - 0.06 / LED_ROWS
        z0 = h1 - 0.75 if kind == 'palcos' else h0 + 0.6
        sweep(led, d - 0.01, z0, d - 0.01, h1, WHITE_C,
              uv=lambda i, j, dd, hh, v0=v0, v1=v1: (-arc_u(i, dd) / 6.0, v1 if j else v0), facing='in')
        # tapa de la banda hasta la fila siguiente
        sweep(conc, d, h1, d + 0.5, h1, lambda i, n: lit(n, lin(CONCRETE[1])))
    # muro de atrás de la grada alta y la terraza de la fachada
    sweep(conc, d_end, h_end, d_end, TOP_H, lambda i, n: lit(n, lin(CONCRETE[2])), facing='in')
    sweep(conc, d_end, TOP_H, FACADE_D, TOP_H, lambda i, n: lit(n, ctop))
    seats.build('nocast_stand_seats', M['seats'])
    conc.build('nocast_stand_concrete', M['concrete'])
    led.build('nocast_stand_led', M['led'])
    glass.build('nocast_stand_boxes', M['glass'])
    build_aisles(M, rows)
    build_seat_letters(M, rows)
    build_crowd(M, rows)


def aisle_indices():
    """Escaleras radiales: en los puntos del anillo de las rectas (cada 3 m) y una de cada dos en las esquinas."""
    out = []
    for i in range(len(RING)):
        s = side_of(i)
        if s != 'C' or i % 5 == 0:
            out.append(i)
    return out


def build_aisles(M, rows):
    """Escaleras: franjas grises sobre las huellas, alineadas de abajo arriba."""
    acc = Acc()
    col = lin(0xb9b4aa)
    for i in aisle_indices():
        t = (ring_pt(i + 1, 0) - ring_pt(i - 1, 0)).normalized()
        for d0, d1, h, tier in rows:
            p = ring_pt(i, d0, h + 0.012)
            q = ring_pt(i, d1, h + 0.012)
            w = 0.38
            oface(acc, [p - t * w, p + t * w, q + t * w, q - t * w], lit(Vector((0, 0, 1)), col), (0, 0, 1))
    acc.build('nocast_stand_aisles', M['concrete'])


def side_line(side):
    """Recta de un lado del borde interior de la grada: (P0, P1, normal hacia fuera), P0 -> P1 en sentido antihorario
    (el del anillo: visto desde el campo, de derecha a izquierda)."""
    ax, ay = SX - RC, SY - RC
    return {
        'E': (Vector((SX, -ay, 0)), Vector((SX, ay, 0)), Vector((1, 0, 0))),
        'N': (Vector((ax, SY, 0)), Vector((-ax, SY, 0)), Vector((0, 1, 0))),
        'W': (Vector((-SX, ay, 0)), Vector((-SX, -ay, 0)), Vector((-1, 0, 0))),
        'S': (Vector((-ax, -SY, 0)), Vector((ax, -SY, 0)), Vector((0, -1, 0))),
    }[side]


CELL = 0.45  # una butaca, a lo largo de la grada (m)
LETTER_MASK = {}  # (lado, d0) -> (columna mín, columna máx, celdas llenas): las butacas con letra


def load_letters():
    """letters.json (lo escribe letters.mjs) o, si falta, la fuente de 5x7 con 2 filas por píxel."""
    path = os.path.join(HERE, 'letters.json')
    if os.path.exists(path):
        with open(path, encoding='utf8') as fh:
            return json.load(fh), CELL
    return None, CELL


def build_seat_letters(M, rows):
    """Letras de butacas blancas en las gradas: GOLF CASH BATTLE en las laterales y GCB en los fondos. Se leen desde
    el campo. Una celda = una butaca por una fila; la letra va en la huella y en la contrahuella de cada fila."""
    acc = Acc()
    white = lin(0xf4f6fa)
    data, _ = load_letters()

    def bitmap(text):
        if data and text in data:
            return [[ch == '1' for ch in line] for line in data[text]['bits']], CELL
        bits = text_bits(text)  # respaldo: 7 filas de 2 filas de butacas
        return [r for r in bits for _ in (0, 1)], (0.62 if len(text) > 3 else 1.1)

    def put(side, text, tier_rows):
        P0, P1, nrm = side_line(side)
        axis = P1 - P0
        Ls = axis.length
        axis.normalize()
        bits, cw = bitmap(text)
        tw = len(bits[0])
        nr = len(bits)
        tier_rows = tier_rows[:nr]
        start = (Ls - tw * cw) / 2
        for r in range(nr):
            d0, d1, h, tier = tier_rows[nr - 1 - r]  # la fila de arriba del texto, en la fila más alta
            rise = 0.3 if tier == 0 else 0.42
            filled = {c for c in range(tw) if bits[r][c]}
            LETTER_MASK[(side, round(d0, 3))] = (0, tw - 1, filled, start, cw)
            c = 0
            while c < tw:
                if c not in filled:
                    c += 1
                    continue
                c1 = c
                while c1 < tw and c1 in filled:
                    c1 += 1
                # visto desde el campo el texto avanza hacia -axis: la columna 0 queda en el extremo P1
                s1 = Ls - (start + c * cw)
                s0 = Ls - (start + c1 * cw)
                z = Vector((0, 0, h + 0.008))
                a = P0 + axis * s0 + nrm * d0 + z
                b = P0 + axis * s1 + nrm * d0 + z
                cc = P0 + axis * s1 + nrm * d1 + z
                e = P0 + axis * s0 + nrm * d1 + z
                oface(acc, [a, b, cc, e], white, (0, 0, 1), [(s0 / 0.9, 0), (s1 / 0.9, 0), (s1 / 0.9, 1), (s0 / 0.9, 1)])
                # y en la contrahuella de la fila, justo delante
                n0 = nrm * (d0 - 0.008)
                zb, zt = Vector((0, 0, h - rise + 0.1)), Vector((0, 0, h))
                oface(acc, [P0 + axis * s0 + n0 + zb, P0 + axis * s1 + n0 + zb, P0 + axis * s1 + n0 + zt,
                            P0 + axis * s0 + n0 + zt], white, -nrm,
                      [(s0 / 0.9, 0.86), (s1 / 0.9, 0.86), (s1 / 0.9, 0.96), (s0 / 0.9, 0.96)])
                c = c1

    n = 12 if data else 14
    low = [r for r in rows if r[3] == 0][1:1 + n]
    mid = [r for r in rows if r[3] == 1][1:1 + n]
    put('E', 'GOLF CASH BATTLE', low)
    put('W', 'GOLF CASH BATTLE', mid)
    put('N', 'GCB', low)
    put('S', 'GCB', low)
    acc.build('nocast_stand_letters', M['seats'])


def crowd_blocked(side, rd0, pos, P0, axis, Ls):
    """Probabilidad de ocupar una butaca según las letras: 0 si es una celda de letra, baja si cae dentro del texto."""
    m = LETTER_MASK.get((side, rd0))
    if not m:
        return 1.0
    c0, c1, filled, start, cw = m
    tp = Ls - (pos - P0).dot(axis)
    c = int(math.floor((tp - start) / cw))
    if c in filled or (c - 1) in filled or (c + 1) in filled:
        return 0.0
    return 0.3 if c0 <= c <= c1 else 1.0


CROWD_PATH = os.path.join(ROOT, 'public', 'models', 'estadio-crowd.json')


def build_crowd(M, rows, slot=0.8, prob=0.55, max_fans=1400):
    """Hinchada: ya no va en el glb. Escribe estadio-crowd.json con una persona por butaca ocupada y el motor las dibuja
    instanciadas (src/game/render/assets/hinchada.js: hombres y mujeres de ~200 triangulos, 4 ropas, brazos y piernas).

    Formato: {"v": 1, "stride": 9, "d": [...]} con 9 numeros por persona, en coordenadas del JUEGO (Blender (x, y, z) ->
    juego (x, z, -y)): x, y (altura de la huella), z, yaw (rad, mirando al campo), sexo (0 hombre, 1 mujer), ropa (0..3),
    piel (0..5), semilla (0..255: pelo y matices) y fase (rad, para la ola). El orden esta barajado: un prefijo es una
    muestra uniforme (calidad baja = menos personas) y sexo/ropa se reparten por turnos, asi que salen intercalados por
    igual (cada 8 personas, las 8 combinaciones)."""
    rng = random.Random(23)
    aisles = set(aisle_indices())
    vomit = set(aisle_indices()[1::4])
    low = [r for r in rows if r[3] == 0]
    skip_rows = {id(r) for r in low[8:12]}
    sides = {s: side_line(s) for s in 'ENWS'}
    fans = []  # (pos, normal hacia fuera, tangente, altura)
    for ri, row in enumerate(rows):
        d0, d1, h, tier = row
        dm = d0 + (d1 - d0) * 0.5  # sentados a mitad de la huella: las espinillas cuelgan por delante de la contrahuella
        for i in range(len(RING)):
            a, b = ring_pt(i, dm, h), ring_pt(i + 1, dm, h)
            seg = (b - a).length
            if seg < 0.3:
                continue
            if id(row) in skip_rows and (i in vomit or (i + 1) in vomit):
                continue
            si, sj = side_of(i), side_of(i + 1)
            side = si if si == sj and si != 'C' else None
            n = max(1, int(seg / slot))
            for k in range(n):
                f = (k + 0.5) / n
                pos = a + (b - a) * f
                # no sobre las escaleras
                if (i in aisles and f * seg < 0.6) or ((i + 1) in aisles and (1 - f) * seg < 0.6):
                    continue
                p = prob
                if side:
                    P0, P1, _ = sides[side]
                    ax = (P1 - P0).normalized()
                    p *= crowd_blocked(side, round(d0, 3), pos, P0, ax, (P1 - P0).length)
                if rng.random() >= p:
                    continue
                rn = (ring_nrm(i) + ring_nrm(i + 1)).normalized()
                fans.append((pos, rn, (b - a).normalized(), h))
    rng.shuffle(fans)
    cand = len(fans)
    fans = fans[:max_fans]
    skins = [0, 0, 1, 1, 2, 3, 3, 4, 5]  # indices de la paleta de piel del motor (hinchada.js), con mas de las claras
    out = []
    for i, (pos, rn, t, h) in enumerate(fans):
        combo = i % 8
        p = pos + t * (rng.random() - 0.5) * 0.1
        gx, gz = p.x, -p.y
        yaw = math.atan2(-rn.x, rn.y) + (rng.random() - 0.5) * 0.3  # mira al campo, con la cabeza algo girada
        phase = math.atan2(gz, gx) * 3 + rng.random() * 0.7
        out.extend([round(gx, 2), round(h, 2), round(gz, 2), round(yaw, 2), combo // 4, combo % 4,
                    rng.choice(skins), rng.randrange(256), round(phase, 2)])
    os.makedirs(os.path.dirname(CROWD_PATH), exist_ok=True)
    with open(CROWD_PATH, 'w', encoding='utf-8') as fh:
        json.dump({'v': 1, 'stride': 9, 'd': out}, fh, separators=(',', ':'))
    print(f'hinchada: {len(fans)} personas (de {cand} butacas posibles) -> {CROWD_PATH} {os.path.getsize(CROWD_PATH)} B')


def build_vomitories(M, rows):
    """Bocas de acceso (vomitorios) en la grada baja: huecos oscuros entre las filas 8 y 11, con su escalera."""
    acc = Acc()
    dark = lin(0x15171c)
    low = [r for r in rows if r[3] == 0]
    for i in aisle_indices()[1::4]:
        t = (ring_pt(i + 1, 0) - ring_pt(i - 1, 0)).normalized()
        off = t * 1.5
        w = 0.9
        for d0, d1, h, tier in low[8:12]:
            p = ring_pt(i, d0, h + 0.014) + off
            q = ring_pt(i, d1, h + 0.014) + off
            oface(acc, [p - t * w, p + t * w, q + t * w, q - t * w], dark, (0, 0, 1))
            # la contrahuella de la fila, también oscura
            r0 = ring_pt(i, d0 - 0.004, h - 0.27) + off
            oface(acc, [r0 - t * w, r0 + t * w, p + t * w - Vector((0, 0, 0.014)), p - t * w - Vector((0, 0, 0.014))], dark, -ring_nrm(i))
    acc.build('nocast_stand_vomitories', M['concrete'])


def build_roof(M):
    """Cubierta blanca que vuela sobre la grada alta: faldón de nervios por fuera, cara de arriba en dos aguas suaves,
    canto interior con la fila de focos y la panza de vigas. En la recta oeste (tribuna) una cubierta plana de chapa
    con cerchas blancas encima."""
    acc = Acc()
    steel = Acc()
    lights = Acc()
    white = lin(WHITE)
    under = lin(0x7d848e)
    west = lambda i: side_of(i) == 'W' and side_of(i + 1) == 'W'
    d_out, d_in = FACADE_D + 0.8, ROOF_IN
    z_eave, z_ridge, z_in = TOP_H + 1.8, TOP_H + 3.2, TOP_H + 2.4
    d_ridge = d_out - 4.0
    sweep(acc, d_out, TOP_H - 0.6, d_out, z_eave, lambda i, n: lit(n, white), skip=west, facing='out')
    sweep(acc, d_out, z_eave, d_ridge, z_ridge, lambda i, n: lit(n, white), skip=west)
    sweep(acc, d_ridge, z_ridge, d_in, z_in, lambda i, n: lit(n, shade(white, 0.97)), skip=west)
    sweep(acc, d_in, z_in, d_in, z_in - 1.3, lambda i, n: lit(n, white), skip=west, facing='in')
    sweep(steel, d_in, z_in - 1.3, d_out - 1.5, TOP_H - 0.2, lambda i, n: lit(n, under), skip=west, facing='down')
    # focos: una tira encendida en el canto interior
    sweep(lights, d_in - 0.02, z_in - 1.15, d_in - 0.02, z_in - 0.85, WHITE_C, skip=west, facing='in')
    sweep(lights, d_in + 0.3, z_in - 1.32, d_in + 1.2, z_in - 1.32, WHITE_C, skip=west, facing='down')
    # nervios sobre la cubierta (cada punto del anillo; en las rectas, uno cada 3 m)
    for i in range(len(RING)):
        if west(i) or (side_of(i) == 'W' and side_of(i - 1) == 'W'):
            continue
        nrm = ring_nrm(i)
        t = (ring_pt(i + 1, 0) - ring_pt(i - 1, 0)).normalized()
        w = 0.35
        prof = [(d_out + 0.6, TOP_H - 1.5), (d_out + 0.9, z_eave - 0.4), (d_out + 0.2, z_eave + 0.5), (d_ridge, z_ridge + 0.55), (d_in + 1.0, z_in + 0.35), (d_in + 0.4, z_in)]
        for (da, ha), (db, hb) in zip(prof[:-1], prof[1:]):
            pa = ring_pt(i, da, ha)
            pb = ring_pt(i, db, hb)
            for sg in (-1, 1):
                q = [pa + t * w * sg, pb + t * w * sg, ring_pt(i, db, hb - 0.6) + t * w * sg, ring_pt(i, da, ha - 0.6) + t * w * sg]
                oface(acc, q, lit(t * sg, white), t * sg)
            up = (nrm * (hb - ha) + Vector((0, 0, -(db - da)))).normalized()
            oface(acc, [pa - t * w, pb - t * w, pb + t * w, pa + t * w], lit(up, white), up)
    # tribuna oeste: cubierta plana de chapa y cerchas
    P0, P1, nrm = side_line('W')
    axis = (P1 - P0).normalized()
    Ls = (P1 - P0).length
    grey = lin(0x9aa1aa)
    z0 = TOP_H + 2.6
    pts = [P0 + nrm * (d_out + 1.2), P1 + nrm * (d_out + 1.2), P1 + nrm * (d_in - 1.0), P0 + nrm * (d_in - 1.0)]
    for z, want, c in ((z0 + 0.6, (0, 0, 1), grey), (z0, (0, 0, -1), under)):
        oface(acc, [p + Vector((0, 0, z)) for p in pts], c, want)
    ctr = sum(pts, Vector()) / 4
    for a, b in ((pts[0], pts[1]), (pts[1], pts[2]), (pts[2], pts[3]), (pts[3], pts[0])):
        out_ = ((a + b) / 2 - ctr).normalized()
        oface(acc, [a + Vector((0, 0, z0)), b + Vector((0, 0, z0)), b + Vector((0, 0, z0 + 0.6)), a + Vector((0, 0, z0 + 0.6))], lit(out_, lin(WHITE)), out_)
    oface(lights, [p + Vector((0, 0, z0 - 0.02)) for p in (pts[3] + nrm * 0.3, pts[2] + nrm * 0.3, pts[2] - nrm * 0.3, pts[3] - nrm * 0.3)], WHITE_C, (0, 0, -1))
    # cerchas: cordón superior e inferior y diagonales, cada 6 m
    beam = lin(0xf2f4f7)
    nb = int(Ls / 6)
    for k in range(nb + 1):
        base = P0 + axis * (Ls * k / nb)
        a = base + nrm * (d_out + 1.0) + Vector((0, 0, z0 + 0.6))
        b = base + nrm * (d_in - 0.6) + Vector((0, 0, z0 + 0.6))
        top = base + nrm * ((d_out + d_in) / 2 + 3) + Vector((0, 0, z0 + 4.2))
        for p, q in ((a, top), (top, b)):
            d = q - p
            M_ = Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            steel.mesh(*prism(6, 0.18, 0.18, d.length, cap=False), lambda i, c, n, pp: lit(n, beam), M_)
    for k in range(nb):
        p = P0 + axis * (Ls * k / nb) + nrm * ((d_out + d_in) / 2 + 3) + Vector((0, 0, z0 + 4.2))
        q = P0 + axis * (Ls * (k + 1) / nb) + nrm * ((d_out + d_in) / 2 + 3) + Vector((0, 0, z0 + 4.2))
        d = q - p
        M_ = Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        steel.mesh(*prism(6, 0.2, 0.2, d.length, cap=False), lambda i, c, n, pp: lit(n, beam), M_)
    acc.build('nocast_roof', M['white'])
    steel.build('nocast_roof_steel', M['steel'])
    lights.build('nocast_floodlights', M['light'])


def build_roof_letters(M):
    """Letras azules sobre la cubierta (se leen desde el aire): la parte de arriba de cada letra hacia fuera."""
    acc = Acc()
    blue = lin(0x1a3f9e)
    d_out = FACADE_D + 0.8
    d_ridge = d_out - 4.0
    z_out, z_ridge = TOP_H + 1.8, TOP_H + 3.2
    hz = lambda dd: z_out + (z_ridge - z_out) * (d_out - dd) / (d_out - d_ridge) + 0.06

    def put(side, text, px, flip=False):
        """flip: la parte de arriba de la letra hacia el campo y el texto hacia +axis (para el lado S, visto desde el sur)."""
        P0, P1, nrm = side_line(side)
        axis = P1 - P0
        Ls = axis.length
        axis.normalize()
        bits = text_bits(text)
        tw = len(bits[0])
        start = (Ls - tw * px) / 2
        for r in range(7):
            dd0 = d_out - 0.7 - (6 - r if flip else r) * px  # fila 0 (arriba de la letra) junto al alero (o al campo si flip)
            dd1 = dd0 - px * 0.92
            c = 0
            while c < tw:
                if not bits[r][c]:
                    c += 1
                    continue
                c1 = c
                while c1 < tw and bits[r][c1]:
                    c1 += 1
                # desde el aire, con la letra de pie hacia fuera, el texto avanza hacia -axis
                s1 = Ls - (start + c * px)
                s0 = Ls - (start + c1 * px)
                if flip:
                    s0, s1 = start + c * px, start + c1 * px
                q = [P0 + axis * s0 + nrm * dd0, P0 + axis * s1 + nrm * dd0, P0 + axis * s1 + nrm * dd1, P0 + axis * s0 + nrm * dd1]
                q = [q[0] + Vector((0, 0, hz(dd0))), q[1] + Vector((0, 0, hz(dd0))), q[2] + Vector((0, 0, hz(dd1))), q[3] + Vector((0, 0, hz(dd1)))]
                oface(acc, q, blue, (0, 0, 1))
                c = c1

    put('E', 'GOLF CASH BATTLE', 0.5)
    put('N', 'GOLF CASH', 0.5)
    put('S', 'GOLF CASH', 0.5, flip=True)
    acc.build('nocast_roof_letters', M['white'])


def build_facade(M):
    """Fachada: muro de hormigón con bandas de cristal encendido (los vestíbulos) y pilares cada ~3 m que suben y se
    doblan en arco hasta la cubierta. Una cinta azul encendida rodea la coronación."""
    wall = Acc()
    glass = Acc()
    glow = Acc()
    D = FACADE_D
    sweep(wall, D, 0.0, D, TOP_H, lambda i, n: lit(n, lin(CONCRETE[1])), facing='out')
    for z0 in (2.4, 6.3, 10.2):
        sweep(glass, D + 0.05, z0, D + 0.05, z0 + 2.2, lambda i, n: lin(0xffffff), facing='out')
        sweep(wall, D + 0.05, z0 - 0.35, D + 0.55, z0 - 0.35, lambda i, n: lit(n, lin(CONCRETE[2])))
        sweep(wall, D + 0.55, z0 - 0.35, D + 0.55, z0 - 0.1, lambda i, n: lit(n, lin(WHITE)), facing='out')
    sweep(glow, D + 0.06, TOP_H - 1.4, D + 0.06, TOP_H - 0.9, WHITE_C, facing='out')
    # pilares: en cada punto del anillo (rectas cada 3 m) y a media esquina
    col = lin(CONCRETE[0])
    for i in range(len(RING)):
        nrm = ring_nrm(i)
        t = (ring_pt(i + 1, 0) - ring_pt(i - 1, 0)).normalized()
        w = 0.42
        prof = [(D, 0.0), (D + 1.1, 0.0), (D + 1.1, TOP_H - 4.0), (D + 1.6, TOP_H - 1.6), (D + 1.6, TOP_H + 0.6),
                (D + 1.2, TOP_H + 1.6), (D + 0.4, TOP_H + 2.1), (D, TOP_H + 2.1)]
        ring_side = []
        for s in (-1, 1):
            pts = [ring_pt(i, d, h) + t * w * s for d, h in prof]
            ring_side.append(pts)
        n_ = len(prof)
        for k in range(n_ - 1):
            a0, a1 = ring_side[0][k], ring_side[0][k + 1]
            b0, b1 = ring_side[1][k], ring_side[1][k + 1]
            (da, ha), (db, hb) = prof[k], prof[k + 1]
            want = (nrm * (hb - ha) + Vector((0, 0, -(db - da)))).normalized()
            oface(wall, [a0, b0, b1, a1], lit(want, col), want)
        for sg, pts in zip((-1, 1), ring_side):
            oface(wall, pts, lit(t * sg, shade(col, 0.92)), t * sg)
    wall.build('nocast_facade', M['concrete'])
    glass.build('nocast_facade_glass', M['glass'])
    glow.build('nocast_facade_glow', M['blue_glow'])


def build_towers(M):
    """Cuatro torres de rampas en espiral en las esquinas, con su corona."""
    for k, (sx, sy, a0) in enumerate(CORNERS):
        cx, cy = sx * (SX - RC), sy * (SY - RC)
        a = math.radians(a0 + 45)
        R = RC + FACADE_D + 4.6
        ox, oy = cx + R * math.cos(a), cy + R * math.sin(a)
        acc = Acc()
        core, r0, r1 = 2.3, 2.3, 4.2
        H = TOP_H + 3.5
        conc = lin(CONCRETE[0])
        acc.mesh(*prism(28, core, core, H), lambda i, c, n, p: lit(n, shade(conc, 0.9)), TRS((ox, oy, 0)))
        turns, pitch = 2.4, (H - 2.0) / 2.4
        seg = 30
        N = int(turns * seg)
        spin = 1 if k % 2 == 0 else -1
        for j in range(N):
            t0, t1 = j / seg, (j + 1) / seg
            b0, b1 = spin * 2 * math.pi * t0 + a, spin * 2 * math.pi * t1 + a
            z0, z1 = 1.2 + t0 * pitch, 1.2 + t1 * pitch

            def P(r, b, z):
                return Vector((ox + r * math.cos(b), oy + r * math.sin(b), z))
            # losa de la rampa
            nb = Vector((math.cos((b0 + b1) / 2), math.sin((b0 + b1) / 2), 0))
            oface(acc, [P(r0, b0, z0), P(r1, b0, z0), P(r1, b1, z1), P(r0, b1, z1)], lit(Vector((0, 0, 1)), lin(0xbdb7ac)), (0, 0, 1))
            oface(acc, [P(r0, b0, z0 - 0.35), P(r0, b1, z1 - 0.35), P(r1, b1, z1 - 0.35), P(r1, b0, z0 - 0.35)], shade(conc, 0.55), (0, 0, -1))
            # antepecho blanco por fuera (las bandas de la espiral)
            oface(acc, [P(r1, b0, z0 - 0.35), P(r1, b1, z1 - 0.35), P(r1, b1, z1 + 1.15), P(r1, b0, z0 + 1.15)], lit(nb, lin(WHITE)), nb)
            oface(acc, [P(r1 - 0.2, b1, z1), P(r1 - 0.2, b0, z0), P(r1 - 0.2, b0, z0 + 1.15), P(r1 - 0.2, b1, z1 + 1.15)], shade(lin(WHITE), 0.8), -nb)
            oface(acc, [P(r1 - 0.2, b0, z0 + 1.15), P(r1, b0, z0 + 1.15), P(r1, b1, z1 + 1.15), P(r1 - 0.2, b1, z1 + 1.15)], lin(WHITE), (0, 0, 1))
        # corona: anillo y templete de la cubierta
        acc.mesh(*prism(28, r1 + 0.3, r1 + 0.3, 1.2, z0=H - 0.2), lambda i, c, n, p: lit(n, lin(WHITE)), TRS((ox, oy, 0)))
        acc.mesh(*prism(16, 2.2, 1.6, 3.2, z0=H + 1.0), lambda i, c, n, p: lit(n, lin(0xa8b0ba)), TRS((ox, oy, 0)))
        acc.build(f'nocast_tower_{k}', M['concrete'])
        g = Acc()
        g.mesh(*prism(28, r1 + 0.32, r1 + 0.32, 0.35, z0=H + 0.4, cap=False), lambda i, c, n, p: WHITE_C, TRS((ox, oy, 0)))
        g.build(f'nocast_tower_glow_{k}', M['blue_glow'])


def build_scoreboards(M):
    """Videomarcadores colgados bajo la cubierta en los dos fondos."""
    acc = Acc()
    frame = Acc()
    for s, row in ((1, 0), (-1, 14)):
        y = s * (SY + 11.0)
        z = TOP_H - 2.3  # colgado bajo la panza de la cubierta (antes quedaba dentro de ella: no se veía)
        w, h = 9.0, 2.6
        v0 = 1 - (row + 1) / LED_ROWS + 0.05 / LED_ROWS
        v1 = 1 - row / LED_ROWS - 0.05 / LED_ROWS
        # pantalla mirando al campo (normal -s en y)
        # mira al campo (-s en y); el texto, a la derecha de quien mira: +x en el fondo norte, -x en el sur
        a, b = Vector((-s * w / 2, y, z)), Vector((s * w / 2, y, z))
        oface(acc, [a, b, b + Vector((0, 0, h)), a + Vector((0, 0, h))], lin(0x0a2a8a), (0, -s, 0))
        frame.mesh(*box(-w / 2 - 0.3, w / 2 + 0.3, y + s * 0.05, y + s * 0.9, z - 0.3, z + h + 0.3), lambda i, c, n, p: lit(n, lin(0x1a1d22)))
        for x in (-w / 3, w / 3):
            frame.mesh(*box(x - 0.08, x + 0.08, y + s * 0.3, y + s * 0.5, z + h + 0.3, TOP_H + 1.2), lambda i, c, n, p: lin(0x30343a))
    acc.build('nocast_scoreboard', M['blue_glow'])  # pantalla azul encendida: el logo ocupa el sitio del texto
    frame.build('nocast_scoreboard_frame', M['steel'])
    # el logo del juego, grande, en la pantalla de cada marcador (mirando al campo, 8 cm por delante)
    logo = Acc()
    for s, row in ((1, 0), (-1, 14)):
        logo_quad(logo, (0, s * (SY + 11.0), TOP_H - 2.3 + 1.3), (s, 0, 0), 2.4, (0, -s, 0), 0.08)
    logo.build('nocast_scoreboard_logo', M['logo'])


def build_dugouts(M):
    """Banquillos hundidos en la banda oeste (techo a 0,5 m, a ras del antepecho)."""
    acc = Acc()
    for y in (-5.5, 5.5):
        x0, x1 = -SX - 0.05, -SX + 1.3
        acc.mesh(*box(x0, x1, y - 2.6, y + 2.6, 0.38, 0.5), lambda i, c, n, p: lit(n, lin(0x1d4fb8)))
        g = [Vector((x1, y - 2.6, 0.0)), Vector((x1, y + 2.6, 0.0)), Vector((x1, y + 2.6, 0.38)), Vector((x1, y - 2.6, 0.38))]
        oface(acc, g, lin(0x2a3240), (1, 0, 0))
    acc.build('nocast_dugouts', M['white'])


def build_facade_sign(M):
    """Rótulo de la fachada este (la principal): letras blancas encendidas y el logo del juego debajo."""
    P0, P1, nrm = side_line('E')
    axis = (P1 - P0)
    Ls = axis.length
    axis.normalize()
    acc = Acc()
    text = 'GRAN ESTADIO GOLF CASH BATTLE'
    bits = text_bits(text)
    tw = len(bits[0])
    px = 0.2
    start = (Ls - tw * px) / 2
    D = FACADE_D + 1.75
    z_top = TOP_H - 0.3
    for r in range(7):
        c = 0
        while c < tw:
            if not bits[r][c]:
                c += 1
                continue
            c1 = c
            while c1 < tw and bits[r][c1]:
                c1 += 1
            # desde la calle, mirando la fachada, el texto avanza hacia +axis
            s0 = start + c * px
            s1 = start + c1 * px
            z = z_top - r * px
            a = P0 + axis * s0 + nrm * D
            b = P0 + axis * s1 + nrm * D
            oface(acc, [a + Vector((0, 0, z - px * 0.92)), b + Vector((0, 0, z - px * 0.92)), b + Vector((0, 0, z)), a + Vector((0, 0, z))], WHITE_C, nrm)
            c = c1
    acc.build('nocast_facade_letters', M['light'])
    # el logo del juego sobre la entrada principal (fachada este), por fuera, 40 cm por delante de los pilares
    # (desde la calle, mirando la fachada, el ancho avanza hacia +axis)
    mid = (P0 + P1) / 2 + nrm * (FACADE_D + 2.0)
    lg = Acc()
    logo_quad(lg, (mid.x, mid.y, TOP_H - 6.2), axis, 8.4, nrm, 0.0)
    lg.build('nocast_facade_logo', M['logo'])


# =====================================================================================================================
# Alrededores: plaza, avenidas, manzanas, árboles, tráfico, rascacielos
# =====================================================================================================================
def build_surroundings(M):
    rng = random.Random(21)
    ground = Acc()
    # suelo general (asfalto) y la plaza que rodea el estadio. Las capas van a 2-3 cm unas de otras (antes 1 cm: en la
    # vista general, de lejos, parpadeaban). El asfalto deja un hueco bajo el campo: el césped del modelo lo tapa y así
    # no cubre el agua del motor en la ría (a -0,12 m), que se veía como un rectángulo negro
    E = 420.0
    hx, hy = SX, SY  # el césped (nocast_floor) cubre todo este rectángulo
    for q in ([(-E, -E), (E, -E), (E, -hy), (-E, -hy)], [(-E, hy), (E, hy), (E, E), (-E, E)],
              [(-E, -hy), (-hx, -hy), (-hx, hy), (-E, hy)], [(hx, -hy), (E, -hy), (E, hy), (hx, hy)]):
        ground.face([(x, y, -0.10) for x, y in q], lin(ASPHALT))
    sweep(ground, FACADE_D, -0.05, FACADE_D + 16.0, -0.05, lambda i, n: lin(PAVING))
    # bajo la grada: suelo neutro hasta la fachada (por si se ve entre torres)
    sweep(ground, 0.0, -0.075, FACADE_D, -0.075, lambda i, n: lin(0x3a3d42))
    # avenidas: líneas discontinuas y aceras de las manzanas
    blocks = []
    BW, BH, ST = 42.0, 36.0, 14.0  # manzana y calle
    xs = [x for x in np.arange(-204, 205, BW + ST)]
    ys = [y for y in np.arange(-210, 211, BH + ST)]
    clear_x, clear_y = SX + FACADE_D + 14, SY + FACADE_D + 14
    for x0 in xs:
        for y0 in ys:
            x1, y1 = x0 + BW, y0 + BH
            if x1 > -clear_x and x0 < clear_x and y1 > -clear_y and y0 < clear_y:
                continue
            blocks.append((x0, x1, y0, y1))
    walk = lin(0x9a968f)
    for x0, x1, y0, y1 in blocks:
        ground.face([(x0 - 2, y0 - 2, -0.03), (x1 + 2, y0 - 2, -0.03), (x1 + 2, y1 + 2, -0.03), (x0 - 2, y1 + 2, -0.03)], walk)
    dash = lin(0xd8d6cf)
    inside = lambda px, py: abs(px) < clear_x and abs(py) < clear_y  # el estadio y su plaza: sin calle
    for x in xs:
        xc = x - ST / 2
        for y in np.arange(-200, 200, 8):
            if inside(xc, y):
                continue
            ground.face([(xc - 0.1, y, -0.07), (xc + 0.1, y, -0.07), (xc + 0.1, y + 3, -0.07), (xc - 0.1, y + 3, -0.07)], dash)
    for y in ys:
        yc = y - ST / 2
        for x in np.arange(-200, 200, 8):
            if inside(x, yc):
                continue
            ground.face([(x, yc - 0.1, -0.07), (x + 3, yc - 0.1, -0.07), (x + 3, yc + 0.1, -0.07), (x, yc + 0.1, -0.07)], dash)
    ground.build('nocast_ground', M['ground'])
    # edificios: varios por manzana, alturas a lo Madrid (ladrillo y crema), con ventanas encendidas
    city = Acc()
    roofs = Acc()
    for x0, x1, y0, y1 in blocks:
        dist = min(abs(x0), abs(x1), abs(y0), abs(y1))
        n = rng.randint(2, 4)
        cuts = sorted(rng.uniform(x0 + 8, x1 - 8) for _ in range(n - 1))
        edges = [x0] + cuts + [x1]
        for a, b in zip(edges[:-1], edges[1:]):
            for yy0, yy1 in ((y0, y0 + (y1 - y0) * 0.48), (y0 + (y1 - y0) * 0.52, y1)):
                h = rng.choice([9, 12, 15, 18, 21]) + (rng.random() * 6 if dist > 150 else 0)
                col = jit(rng, pick(rng, BRICK), 0.08)
                city_box(city, roofs, a + 0.3, b - 0.3, yy0 + 0.3, yy1 - 0.3, h, col)
    # dos rascacielos al noroeste (uno blanco de aletas verticales, otro de cristal oscuro) y una torre al norte
    city_box(city, roofs, -150, -128, 150, 172, 78, lin(0xf2f0ea), fins=True)
    city_box(city, roofs, -110, -94, 190, 206, 62, lin(0x5f7aa0))
    city_box(city, roofs, 120, 136, 205, 221, 54, lin(0xd9c9b0))
    city.build('nocast_city', M['city'])
    roofs.build('nocast_city_roofs', M['concrete'])
    # tráfico: estelas blancas y rojas en las avenidas (los coches a la hora del partido)
    tr = Acc()
    for x in xs[::2]:
        xc = x - ST / 2
        for y in np.arange(-260, 260, 11):
            if rng.random() < 0.5 or inside(xc, y):
                continue
            for lane, c in ((-2.2, lin(0xff3b30)), (2.2, lin(0xfff4dc))):
                ln = rng.uniform(2.5, 6)
                tr.face([(xc + lane - 0.18, y, 0.4), (xc + lane + 0.18, y, 0.4), (xc + lane + 0.18, y + ln, 0.4), (xc + lane - 0.18, y + ln, 0.4)], c)
    for y in ys[::2]:
        yc = y - ST / 2
        for x in np.arange(-260, 260, 11):
            if rng.random() < 0.5 or inside(x, yc):
                continue
            for lane, c in ((-2.2, lin(0xfff4dc)), (2.2, lin(0xff3b30))):
                ln = rng.uniform(2.5, 6)
                tr.face([(x, yc + lane - 0.18, 0.4), (x + ln, yc + lane - 0.18, 0.4), (x + ln, yc + lane + 0.18, 0.4), (x, yc + lane + 0.18, 0.4)], c)
    tr.build('nocast_traffic', M['traffic'])


def city_box(city, roofs, x0, x1, y0, y1, h, col, fins=False):
    """Edificio: cuatro fachadas con ventanas (uv en teselas de 12 m: 4 ventanas de 3 m) y azotea."""
    T = 12.0
    for (ax, ay), (bx, by) in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        L = math.hypot(bx - ax, by - ay)
        n = Vector((by - ay, -(bx - ax), 0)).normalized()
        c = lit(n, col, amb=0.75)
        city.face([(ax, ay, 0), (bx, by, 0), (bx, by, h), (ax, ay, h)], c, [(0, 0), (L / T, 0), (L / T, h / T), (0, h / T)])
    roofs.face([(x0, y0, h), (x1, y0, h), (x1, y1, h), (x0, y1, h)], shade(col, 0.6))
    if fins:
        for k in range(12):
            x = x0 + (x1 - x0) * (k + 0.5) / 12
            for y, s in ((y0, -1), (y1, 1)):
                roofs.mesh(*box(x - 0.25, x + 0.25, y + s * 0.0, y + s * 0.9, 0, h + 2), lambda i, cc, nn, p: lit(nn, lin(0xffffff)))


def tree(trees, trunks, rng, x, y, v, f, s=1.0):
    h = rng.uniform(2.2, 3.4) * s
    trunks.mesh(*prism(4, 0.18 * s, 0.12 * s, h * 0.6, cap=False), lambda i, c, n, p: lin(0x5a4636), TRS((x, y, 0)))
    col = pick(rng, LEAF)
    trees.shared(v, f, jit(rng, col, 0.1), TRS((x, y, h), rng.random() * 6, (1.6 * s, 1.6 * s, 1.4 * s)))


# =====================================================================================================================
def build_all(L, M):
    init_ring()
    build_floor(L, M)
    build_lines(M)
    build_goals(M)
    build_stands(M)
    build_roof(M)
    build_roof_letters(M)
    build_facade(M)
    build_facade_sign(M)
    build_towers(M)
    build_scoreboards(M)
    build_dugouts(M)
    build_surroundings(M)


def setup_gpu(sc):
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                devs = [d for d in prefs.devices if d.type == kind]
                if devs:
                    for d in prefs.devices:
                        d.use = d.type == kind
                    sc.cycles.device = 'GPU'
                    print('render con', kind)
                    return
            except Exception:
                continue
    except Exception as e:
        print('sin GPU:', e)
    sc.cycles.device = 'CPU'


def render_checks(L, outdir, only='', gpu=False):
    """Imágenes de comprobación de noche, con unas piezas provisionales de lo que pone el motor (agua, rampa)."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    if gpu:
        setup_gpu(sc)
    else:
        sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x = 1600
    sc.render.resolution_y = 1000
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast' if 'AgX - Medium High Contrast' in [i.identifier for i in sc.view_settings.bl_rna.properties['look'].enum_items] else 'None'
    # agua provisional (la pone el motor)
    tmp = Acc()
    for poly in L.water:
        tmp.face([(x, y, -0.08) for x, y in poly], lin(0x2f8fd0))
    if len(tmp):
        tmp.build('preview_water', mat_vc('preview_water', 0.05, emit=0x2f8fd0, strength=0.4))
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
    ramp.color_ramp.elements[0].position = 0.48
    ramp.color_ramp.elements[0].color = lin(0xf09a5a)
    ramp.color_ramp.elements[1].position = 0.62
    ramp.color_ramp.elements[1].color = lin(0x0b1a3c)
    e = ramp.color_ramp.elements.new(0.53)
    e.color = lin(0x6a4a7a)
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.35
    # luna y focos del estadio (luces de área desde el canto de la cubierta)
    moon = bpy.data.lights.new('moon', 'SUN')
    moon.energy = 0.6
    moon.color = (0.75, 0.82, 1.0)
    mo = bpy.data.objects.new('moon', moon)
    sc.collection.objects.link(mo)
    mo.rotation_euler = Vector((-0.35, -0.3, 0.85)).normalized().to_track_quat('Z', 'Y').to_euler()
    for k, (x, y) in enumerate(((SX + 14, 0), (-SX - 14, 0), (0, SY + 16), (0, -SY - 16), (SX + 10, SY + 10), (-SX - 10, SY + 10), (SX + 10, -SY - 10), (-SX - 10, -SY - 10))):
        li = bpy.data.lights.new(f'flood{k}', 'AREA')
        li.energy = 7000
        li.size = 14
        li.color = (1.0, 0.98, 0.94)
        lo = bpy.data.objects.new(f'flood{k}', li)
        sc.collection.objects.link(lo)
        lo.location = (x, y, TOP_H + 3)
        lo.rotation_euler = (Vector((0, 0, 0)) - Vector((x, y, TOP_H + 3))).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('cam')
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    tx, ty = L.tee
    shots = [
        ('aerial', Vector((150, -150, 120)), Vector((0, 0, 4)), 34),
        ('aerial2', Vector((-60, -210, 110)), Vector((0, 10, 0)), 40),
        ('tee', Vector((tx, ty - 3.5, 1.6)), Vector((tx, ty + 6, 0.4)), 62),
        ('interior', Vector((30, -6, 16)), Vector((-12, 6, 6)), 70),
        ('goal', Vector((0, 15, 1.5)), Vector((0, 28, 0.8)), 60),
        ('scoreboard', Vector((0, -6, 1.7)), Vector((0, SY + 11, TOP_H - 1.0)), 30),
        ('tunnel', Vector((12, 3.5, 1.6)), Vector((3, 0, 0.4)), 62),
        ('facade', Vector((SX + FACADE_D + 52, -48, 32)), Vector((SX + FACADE_D, 0, 15)), 50),
        ('street', Vector((SX + FACADE_D + 12, -SY - 30, 1.8)), Vector((SX + FACADE_D - 4, 0, 14)), 70),
        ('top', Vector((0, 0, 150)), Vector((0, 0.01, 0)), 60),
    ]
    out = []
    for name, pos, look, fov in shots:
        if only and name not in only.split(','):
            continue
        co.location = pos
        co.rotation_euler = (look - pos).to_track_quat('-Z', 'Y').to_euler()
        cam.lens_unit = 'FOV'
        cam.angle = math.radians(fov)
        cam.clip_start = 0.05
        cam.clip_end = 1000
        sc.render.filepath = os.path.join(outdir, f'estadio_{name}.png')
        bpy.ops.render.render(write_still=True)
        out.append(sc.render.filepath)
    return out


def pack_glb(path):
    """Aligera el glb sin WebAssembly: normales a BYTE (KHR_mesh_quantization) y colores a UNSIGNED_BYTE."""
    import struct
    raw = open(path, 'rb').read()
    jlen = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + jlen])
    bstart = 20 + jlen + 8
    bin_ = raw[bstart:bstart + struct.unpack('<I', raw[20 + jlen:24 + jlen])[0]]
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    role = {}
    for m in j['meshes']:
        for p in m['primitives']:
            for k, a in p['attributes'].items():
                role[a] = k
            if 'indices' in p:
                role[p['indices']] = 'indices'
    out = bytearray()
    views = []

    def add_view(data, stride=None, target=None):
        while len(out) % 4:
            out.append(0)
        v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)}
        if stride:
            v['byteStride'] = stride
        if target:
            v['target'] = target
        out.extend(data)
        views.append(v)
        return len(views) - 1

    for ai, acc in enumerate(j['accessors']):
        bv = j['bufferViews'][acc['bufferView']]
        assert not bv.get('byteStride'), 'se esperaban vistas sin entrelazar'
        n, nc = acc['count'], NC[acc['type']]
        off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        arr = np.frombuffer(bin_, DT[acc['componentType']], n * nc, off).reshape(n, nc)
        r = role.get(ai)
        if r == 'NORMAL' and acc['componentType'] == 5126:
            q = np.zeros((n, 4), np.int8)
            q[:, :3] = np.clip(np.round(arr * 127), -127, 127)
            acc.update(componentType=5120, normalized=True)
            acc['bufferView'] = add_view(q.tobytes(), 4, 34962)
        elif r and r.startswith('COLOR_') and acc['componentType'] == 5126:
            q = np.zeros((n, 4), np.uint8)
            q[:, :nc] = np.clip(np.round(arr * 255), 0, 255)
            if nc == 3:
                q[:, 3] = 255
            acc.update(componentType=5121, normalized=True, type='VEC4' if nc == 3 else acc['type'])
            acc['bufferView'] = add_view(q.tobytes(), 4, 34962)
        else:
            acc['bufferView'] = add_view(arr.tobytes(), None, bv.get('target'))
        acc.pop('byteOffset', None)
    for img in j.get('images', []):
        bv = j['bufferViews'][img['bufferView']]
        o = bv.get('byteOffset', 0)
        img['bufferView'] = add_view(bin_[o:o + bv['byteLength']])
    while len(out) % 4:
        out.append(0)
    j['bufferViews'] = views
    j['buffers'] = [{'byteLength': len(out)}]
    # la red de las porterías: recorte (MASK), no mezcla; sin ordenar transparencias
    for m in j.get('materials', []):
        if m.get('name') == 'estadio_net':
            m['alphaMode'] = 'MASK'
            m['alphaCutoff'] = 0.5
        elif m.get('name') == 'estadio_logo':
            m['alphaMode'] = 'BLEND'  # bordes suaves; el logo va suelto delante de la pared
    for key in ('extensionsUsed', 'extensionsRequired'):
        j[key] = sorted(set(j.get(key, [])) | {'KHR_mesh_quantization'})
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, total))
        fh.write(struct.pack('<I4s', len(js), b'JSON') + js)
        fh.write(struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out))


def main():
    global TMP, CROWD_PATH
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'estadio-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'estadio.blend'))
    ap.add_argument('--crowd', default=CROWD_PATH)
    ap.add_argument('--render', default='')
    ap.add_argument('--only-render', default='')
    ap.add_argument('--gpu', action='store_true')
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    TMP = a.tmp
    CROWD_PATH = a.crowd
    os.makedirs(TMP, exist_ok=True)
    with open(a.layout, encoding='utf-8') as fh:
        L = Layout(json.load(fh))
    reset()
    M = setup_materials()
    build_all(L, M)
    tris = 0
    meshes = [o for o in COLL.objects if o.type == 'MESH']
    for ob in meshes:
        tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    for ob in sorted(meshes, key=lambda o: -len(o.data.polygons))[:16]:
        print('  ', ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons))
    print(f'triangulos: {tris}  nodos: {len(meshes)}')
    os.makedirs(os.path.dirname(a.glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_lights=False, export_cameras=False,
        export_draco_mesh_compression_enable=False, export_extras=False, export_image_format='AUTO', export_tangents=False,
    )
    pack_glb(a.glb)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
    print('glb', a.glb, os.path.getsize(a.glb))
    if a.render:
        os.makedirs(a.render, exist_ok=True)
        for p in render_checks(L, a.render, only=a.only_render, gpu=a.gpu):
            print('render', p)


if __name__ == '__main__':
    main()
