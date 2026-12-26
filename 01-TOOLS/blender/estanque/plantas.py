# Árboles y arbustos tipo de El Estanque de las Luciérnagas. Misma técnica que los de Islas en las Nubes (build_islas.py,
# que no se puede importar aquí: necesita shapely, y el Python de Blender no lo trae).
import math

from mathutils import Vector

from kit import Acc, TAU, lin, smooth, tube


def ico():
    """Icosaedro de radio 1."""
    g = (1 + math.sqrt(5)) / 2
    v = [Vector(q).normalized() for q in ((-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1))]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    return v, f


def foliage(acc, rng, clumps, leaves, size):
    """Copa: por cada racimo (centro, radio) un corazón oscuro y hojas sueltas por fuera. En gris: el color lo pone el motor."""
    mid = sum((c for c, _ in clumps), Vector()) / len(clumps)
    lo, hi = min(c.z - r for c, r in clumps), max(c.z + r for c, r in clumps)
    light = lambda p, n: 0.56 + 0.36 * smooth(lo, hi, p.z) + 0.12 * max(-0.4, n.z)
    gray = lambda k: (min(1, k), min(1, k), min(1, k), 1.0)
    v, f = ico()
    for c, r in clumps:
        for q in f:
            P = [c + Vector((v[k].x, v[k].y, v[k].z * 0.86)) * r * 0.84 for k in q]
            acc.face(P, [gray(0.7 * light(x, (x - c).normalized())) for x in P], None, [((x - c).normalized() + (x - mid).normalized() * 0.6 + Vector((0, 0, 0.4))).normalized() for x in P])
        n = int(leaves * (r / clumps[0][1]) ** 2)
        for i in range(n):
            # reparto en espiral sobre la esfera, con algo de desorden
            z = 1 - 2 * (i + 0.5) / n
            a = i * 2.39996 + rng.random() * 0.5
            k = math.sqrt(1 - z * z)
            d = Vector((k * math.cos(a), k * math.sin(a), z))
            o = c + Vector((d.x, d.y, d.z * 0.86)) * r * (0.9 + 0.16 * rng.random())
            if any((o - c2).length < r2 * 0.8 for c2, r2 in clumps if c2 is not c):
                continue
            side = d.cross(Vector((rng.random() - 0.5, rng.random() - 0.5, rng.random() - 0.5))).normalized()
            tip = (d.cross(side) + d * (0.25 + 0.5 * rng.random()) + Vector((0, 0, -0.35))).normalized()
            s = size * (0.75 + 0.5 * rng.random())
            nn = (d + (o - mid).normalized() * 0.7 + Vector((0, 0, 0.55))).normalized()
            g = light(o, d) * (0.86 + 0.3 * rng.random())
            acc.face([o, o + tip * s * 0.45 + side * s * 0.36, o + tip * s, o + tip * s * 0.45 - side * s * 0.36], [gray(g * 0.86), gray(g), gray(g * 1.16), gray(g)], None, [nn] * 4)


def prototypes(M, rng):
    """Árboles y arbustos tipo, en el origen y de unos 2,6 m y 0,9 m: el motor los repite (instancias) donde dice `flora`."""
    for name, wide, tall in (('a', 1.0, 1.0), ('b', 1.25, 0.82)):
        wood, leaf = Acc(0.9), Acc()
        lean = Vector((0.12, 0.05, 0))
        trunk = [Vector((0, 0, -0.15)), Vector((0.02, 0.03, 0.4)), Vector((-0.05, 0.02, 0.85)) + lean, Vector((0, 0, 1.35 * tall)) + lean]
        wood.mesh(*tube(trunk, 0.17, 7, 0.09), lin(0x7d5a3c))
        for i in range(5):
            a = TAU * i / 5
            wood.mesh(*tube([Vector((0, 0, 0.12)), Vector((math.cos(a) * 0.2, math.sin(a) * 0.2, 0.02)), Vector((math.cos(a) * 0.36, math.sin(a) * 0.36, -0.12))], 0.08, 4, 0.02), lin(0x6e4e34))
        clumps = [(Vector((0, 0, 1.95 * tall)) + lean, 0.72)]
        n = 6
        for i in range(n):
            a = TAU * i / n + 0.4 * rng.random()
            c = Vector((math.cos(a) * 0.74 * wide, math.sin(a) * 0.74 * wide, (1.5 + 0.34 * rng.random()) * tall)) + lean
            clumps.append((c, 0.46 + 0.12 * rng.random()))
            wood.mesh(*tube([trunk[2] + Vector((0, 0, 0.1)), (trunk[2] + c) / 2 + Vector((0, 0, -0.06)), c], 0.07, 4, 0.03), lin(0x735238))
        clumps.append((Vector((0.2 * wide, -0.15, 2.35 * tall)) + lean, 0.5))
        foliage(leaf, rng, clumps, 170, 0.165)
        wood.build(f'nocast_proto_tree_{name}_wood', M['wood'])
        leaf.build(f'nocast_proto_tree_{name}_leaf', M['leaf'])
    for name, spread in (('a', 0.3), ('b', 0.42)):
        leaf = Acc()
        clumps = [(Vector((0, 0, 0.36)), 0.34)]
        for i in range(4):
            a = TAU * i / 4 + rng.random()
            clumps.append((Vector((math.cos(a) * spread, math.sin(a) * spread, 0.2 + 0.08 * rng.random())), 0.22 + 0.08 * rng.random()))
        foliage(leaf, rng, clumps, 60, 0.13)
        leaf.build(f'nocast_proto_bush_{name}_leaf', M['leaf'])


