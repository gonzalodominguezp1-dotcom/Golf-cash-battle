"""Trazado de El Gran Cañón: de las líneas centrales de la pista al hoyo en JSON (coordenadas del juego, -z = delante).
La física es la que manda: contorno, muros, vacíos, cuestas y alturas salen de aquí como números fijos a cm.
Uso: python 01-TOOLS/blender/canon/trazado.py [salida.json]      (necesita shapely)
"""
import json, math, os, sys
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'trazado.json')


def fillet(pts, r):
    """Línea quebrada con las esquinas redondeadas a radio r (uno por esquina o el mismo para todas)."""
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        (ax, az), (bx, bz), (cx, cz) = pts[i - 1], pts[i], pts[i + 1]
        rr = r[i - 1] if isinstance(r, (list, tuple)) else r
        u = (ax - bx, az - bz); v = (cx - bx, cz - bz)
        lu, lv = math.hypot(*u), math.hypot(*v)
        u = (u[0] / lu, u[1] / lu); v = (v[0] / lv, v[1] / lv)
        ang = math.acos(max(-1, min(1, u[0] * v[0] + u[1] * v[1])))
        t = min(rr / math.tan(ang / 2), lu * 0.5, lv * 0.5)
        rr = t * math.tan(ang / 2)
        bis = (u[0] + v[0], u[1] + v[1]); lb = math.hypot(*bis)
        d = rr / math.sin(ang / 2)
        c = (bx + bis[0] / lb * d, bz + bis[1] / lb * d)
        p0 = (bx + u[0] * t, bz + u[1] * t); p1 = (bx + v[0] * t, bz + v[1] * t)
        a0 = math.atan2(p0[1] - c[1], p0[0] - c[0]); a1 = math.atan2(p1[1] - c[1], p1[0] - c[0])
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        n = max(2, math.ceil(abs(da) * 180 / math.pi / 11))
        out += [(c[0] + rr * math.cos(a0 + da * k / n), c[1] + rr * math.sin(a0 + da * k / n)) for k in range(n + 1)]
    return out + [pts[-1]]


def lane(pts, w, r=2.6):
    return LineString(fillet(pts, r)).buffer(w / 2, cap_style='flat', join_style='round', quad_segs=6)


def ellipse(cx, cz, rx, rz, n=28):
    return Polygon([(cx + rx * math.cos(2 * math.pi * k / n), cz + rz * math.sin(2 * math.pi * k / n)) for k in range(n)])


cm = lambda v: round(v, 2) + 0.0
ring = lambda r: [[cm(x), cm(z)] for x, z in list(r.coords)[:-1]]


def esquinas(r, corto=0.06):
    """Anillo sin los chaflanes de 3-4 cm que deja el suavizado en las esquinas: vuelven a ser una esquina viva."""
    p = list(r.coords)[:-1]
    i = 0
    while i < len(p):
        n = len(p); a, b, c, d = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
        if math.dist(b, c) < corto:
            ux, uz, vx, vz = b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]
            den = ux * vz - uz * vx
            q = c
            if abs(den) > 1e-6:
                t = ((c[0] - a[0]) * vz - (c[1] - a[1]) * vx) / den
                cruce = (a[0] + ux * t, a[1] + uz * t)
                if math.dist(cruce, b) < corto: q = cruce
            p[i] = q
            p.pop((i + 1) % n)
        else: i += 1
    return p


def ramp(x, z, w, d, lift, maxV=None):
    """Como ramp() de courses.js, hacia el norte."""
    r = dict(x=x, z=z, w=w, d=d, dir=[0, -1], h=0.32, lift=lift)
    if maxV: r['maxV'] = maxV
    return r, [[[x - w / 2, z + d / 2], [x - w / 2, z - d / 2]], [[x + w / 2, z + d / 2], [x + w / 2, z - d / 2]]]


def slope(x0, x1, z, w, up, base, rise):
    """Cuesta a lo largo de x; up = +1 si sube hacia +x. dir es hacia dónde baja."""
    d = x1 - x0
    return dict(x=cm((x0 + x1) / 2), z=z, w=cm(d), d=w, dir=[-up, 0], base=base, accel=round(rise * 9.8 / (d - 0.6), 3))


# ---------- la pista ----------
H_TEE, H_LOW, H_MOLINO, H_MID, H_TOP = 1.2, 0, 0.7, 0.8, 1.4
tee_pad = box(-16, 11.9, -11.95, 15.9)
viaducto = lane([(-13.4, 12.6), (-13.4, 7.4), (-3.4, 7.4), (-3.4, 12.6), (4, 12.6), (4, 8)], 2.9, [2.6, 2.7, 2.8, 2.8])
tonel = box(2.3, 3.4, 8.1, 9.0)
plaza = box(0.2, -1, 8.1, 4.2)
# oeste: la cuesta del molino y su mesa
oeste = lane([(0.6, 1.6), (-11, 1.6), (-11, -7.1)], 2.6, 3)
hueco_oeste = box(-13.1, -9.3, -8.9, -7.1)
green = unary_union([ellipse(-10.6, -13, 4.2, 3.4), box(-12.3, -10.6, -9.7, -9.3)])
# centro: la rampa del tonel, el salto y la mesa de en medio
nariz = box(2.2, -2.5, 4.3, -0.8)
hueco_centro = box(1.4, -4.9, 5.1, -2.5)
medio = unary_union([box(1.5, -8.4, 5.6, -4.9), lane([(5, -7), (0.2, -7), (-1.4, -12.5), (-7.4, -12.5)], 2.5, [2.2, 2.2])])
# este: el puente, la mesa de la torre y el puente de vuelta
este = lane([(7.6, 1.4), (13.6, 1.4)], 2.2)
torre = lane([(12.8, 1.4), (16.2, 1.4), (16.2, -7), (11.6, -7)], 3.0, [2.6, 2.8])
vuelta = lane([(12.4, -7), (5, -7)], 2.2)

suelo = unary_union([tee_pad, viaducto, tonel, plaza, oeste, green, nariz, medio, este, torre, vuelta])
# rincones cóncavos y picos suavizados, sin tocar lo recto
suelo = suelo.buffer(0.3, join_style='round', quad_segs=4).buffer(-0.3, join_style='mitre')
huecos = [hueco_oeste, hueco_centro]
todo = unary_union([suelo, *huecos]).simplify(0.025)
assert todo.geom_type == 'Polygon', todo.geom_type
todo = Polygon(esquinas(todo.exterior), [esquinas(r) for r in todo.interiors])
outline = ring(todo.exterior)
# El vacío queda a 5 cm del eje de los muros: openEdges no dibuja los muros que caen dentro. En los labios de los dos
# saltos (sin muro) llega justo al borde, y por el oeste se sale 3 cm del contorno: allí el límite no lleva muro
vacio = unary_union([Polygon(r).buffer(0) for r in todo.interiors] + huecos).difference(suelo.buffer(0.05, join_style='mitre'))
labios = [box(-12.25, -9.3, -9.75, -7.1), box(2.25, -4.9, 4.25, -2.5), box(1.55, -4.9, 5.05, -4.5)]
vacio = unary_union([vacio, *labios, box(-13.13, -9.33, -12.35, -7.07)])
piezas = [p for p in (vacio.geoms if vacio.geom_type == 'MultiPolygon' else [vacio]) if p.area > 0.05]

# muros de dentro: el borde de los agujeros, menos los lados de los huecos del salto
borde = unary_union([h.buffer(0.04) for h in huecos])
walls = []
for r in todo.interiors:
    pts = ring(r)
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        if not borde.contains(LineString([a, b])) and a != b: walls.append([a, b])

R_CENTRO, w1 = ramp(3.24, -1.7, 1.6, 1.6, 0.5, 7)
R_OESTE, w2 = ramp(-11, -6.3, 1.6, 1.6, 0.5, 7.2)
walls += w1 + w2
walls.append([[5.1, 7.6], [5.1, 4.2]])          # separa el tonel del paso de la vagoneta

bx = lambda x0, z0, x1, z1, h: dict(h=h, poly=[[x0, z0], [x1, z0], [x1, z1], [x0, z1]])
course = dict(
    name='El Gran Cañón', par=10, maxStrokes=22, theme='granCanon', mapsOnly=True, minimap=True, openEdges=True, aimYaw=0.13,
    tip='Tres caminos desde la plaza: el molino, donde el viento te lanza al salto grande, directo al green; el tonel y el salto corto, que si vas flojo cae al vacío; o la torre, por los puentes, más larga y sin saltos',
    # decks: los puentes, de punta a punta de sus muros (el modelo pone la barandilla)
    model=dict(url='/models/canon-blender.glb', hide=['floor', 'terrain', 'decor', 'backdrop', 'banks', 'slopes'], far=700, decks=[
        dict(id='torre', a=[8.15, 1.4], b=[12.75, 1.4], w=2.2, rail=True), dict(id='vuelta', a=[11.55, -7], b=[5.7, -7], w=2.2, rail=True),
        dict(id='green', a=[-3.05, -12.5], b=[-6.6, -12.5], w=2.5, rail=True)]),
    tee=[-14, 14.4], cup=[-11.9, -14], outline=outline, walls=walls,
    # rocas: rebotan
    bumpers=[dict(x=-9.8, z=-12.4, r=0.34), dict(x=16.1, z=-6.8, r=0.3), dict(x=-10.42, z=-1.9, r=0.22), dict(x=2.25, z=-5.5, r=0.28)],
    sand=[dict(x=-9.6, z=-15.2, w=1.8, d=1), dict(x=-13.2, z=-11.9, w=1.5, d=1.1), dict(x=17, z=-1.6, w=1, d=1.6), dict(x=13.8, z=-7.9, w=1.6, d=0.7)],
    spinners=[dict(x=-7.6, z=1.6, len=1.3, speed=1)],            # el balancín del molino
    movers=[dict(x=6.6, z=5.6, w=0.7, d=0.6, axis='x', range=0.7, speed=1.2)],   # la vagoneta
    boosts=[dict(x=3.96, z=7.95, w=1.1, d=2, dir=[0, -1], speed=9),
            dict(x=-11, z=-3.6, w=1.7, d=1.8, dir=[0, -1], speed=8.6)],   # el viento del molino, hacia la rampa,
    loops=[dict(x=3.6, z=5.6, dir=[0, -1], len=4.4, w=1.6, radius=1)],
    ramps=[R_CENTRO, R_OESTE],
    slopes=[
        slope(-10.2, -6.4, 7.4, 2.9, -1, H_LOW, H_TEE),
        slope(-5.4, -0.4, 1.6, 2.6, -1, H_LOW, H_MOLINO),
        slope(8.6, 12.6, 1.4, 2.2, 1, H_LOW, H_MID),
        slope(-6.6, -2.9, -12.5, 2.5, -1, H_MID, H_TOP - H_MID),
    ],
    levels=[bx(-17, -17.5, -6.3, -9.2, H_TOP), bx(-17, 5.5, -10.2, 17, H_TEE), bx(-14, -8.2, -5.4, 3.4, H_MOLINO),
            bx(-6.6, -14.5, 18.5, -3.6, H_MID), bx(12.6, -4, 18.5, 3.5, H_MID)],
    pits=[dict(open=True, poly=ring(p.exterior)) for p in piezas],
    # el de (3.9, -0.7) se ve a través del tonel: sin él, el rival que se queda en la boca volvía atrás contra el viento
    waypoints=[[-13.2, 8.4], [-4.3, 8.0], [-2.6, 11.9], [2.4, 12.3], [3.96, 9.8], [6.4, 8.2], [6.6, 3], [7.4, 1.6], [3.9, -0.7], [13.8, 1.4],
               [15.9, 0], [16, -5.4], [14, -6.8], [4.4, -7], [0.4, -7.2], [-1.3, -12.4], [-8.2, -12.7]],
)
if __name__ == '__main__':
    json.dump(course, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    xs = [p[0] for p in outline]; zs = [p[1] for p in outline]
    print(f'{OUT}: contorno {len(outline)}, muros {len(walls)}, vacios {len(piezas)}, agujeros {len(todo.interiors)}, {max(xs)-min(xs):.1f} x {max(zs)-min(zs):.1f} m, pista {suelo.area:.0f} m2')
