# Decorado de 'El Santuario Celestial' con mallas suaves (vértices compartidos, color por vértice): el aro de luz, el
# Árbol de la Vida, los ángeles, las columnas estriadas, el templete redondo y el santuario griego del fondo.
#
# Lo usa build_cielo.py. Aquí solo hay geometría: listas de vértices y caras, y la clase Smooth, que las junta en un
# objeto de Blender. Reglas para que no parpadee en el juego: ninguna cara repetida ni coplanaria con otra (todo son
# volúmenes cerrados o superficies con grosor), nada transparente y nada de tarjetas planas.
import math
import random

import bpy
from mathutils import Matrix, Vector, noise


def lin(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch((c >> 16) & 255), ch((c >> 8) & 255), ch(c & 255), 1.0)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(4))


def shade(c, k):
    return (min(1.0, c[0] * k), min(1.0, c[1] * k), min(1.0, c[2] * k), c[3])


WHITE = lin(0xfbf8f2)
WARM = lin(0xf3ead8)
VEIN = lin(0xcfc8bd)
GOLD = lin(0xf2c04a)
GOLD_LIGHT = lin(0xffe59a)
GOLD_DEEP = lin(0xc98f22)


def marble(p, i=0):
    """Mármol blanco con vetas finas grises y un punto cálido (por vértice)."""
    n = noise.noise(Vector((p.x * 1.7, p.y * 1.7, p.z * 0.9)))
    c = mix(WHITE, WARM, 0.5 + 0.5 * noise.noise(Vector((p.x * 0.4, p.y * 0.4, p.z * 0.4 + 7))))
    if abs(n) < 0.05:
        c = mix(c, VEIN, 0.7 * (1 - abs(n) / 0.05))
    return c


def gold(p, i=0):
    n = noise.noise(Vector((p.x * 3, p.y * 3, p.z * 3)))
    return mix(GOLD, GOLD_LIGHT if n > 0 else GOLD_DEEP, abs(n) * 1.4)


class Smooth:
    """Malla con vértices compartidos y sombreado suave; `flat` añade caras con vértices propios (aristas vivas)."""

    def __init__(self):
        self.v, self.c, self.f = [], [], []

    def add(self, verts, faces, color, M=None):
        base = len(self.v)
        M = M or Matrix.Identity(4)
        for i, v in enumerate(verts):
            p = M @ Vector(v)
            self.v.append(p)
            self.c.append(color(p, i) if callable(color) else color)
        for f in faces:
            self.f.append(tuple(base + k for k in f))

    def flat(self, verts, faces, color, M=None):
        for f in faces:
            self.add([verts[k] for k in f], [tuple(range(len(f)))], color, M)

    def __len__(self):
        return len(self.f)

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def build(self, name, mat, coll, parent=None, origin=(0.0, 0.0, 0.0)):
        o = Vector(origin)
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v - o) for v in self.v], [], [list(f) for f in self.f])
        attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(self.c):
            attr.data[i].color = c
        me.color_attributes.active_color = attr
        me.validate()
        me.shade_smooth()
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        ob.parent = parent
        ob.location = o
        return ob


# ---------- primitivas suaves ----------
def lathe(polys, n, wave=None, rot=0.0):
    """Superficie de revolución. polys: polilíneas [(r, z)]; cada una es suave por dentro y entre dos hay arista viva.
    Convenio: de abajo arriba por fuera y de fuera adentro en las tapas (r = 0 es un polo). wave(a, z, r) -> r."""
    v, f = [], []
    for poly in polys:
        rings = []
        for r, z in poly:
            if r <= 1e-6:
                rings.append([len(v)])
                v.append((0.0, 0.0, z))
                continue
            ring = []
            for k in range(n):
                a = rot + 2 * math.pi * k / n
                rr = wave(a, z, r) if wave else r
                ring.append(len(v))
                v.append((rr * math.cos(a), rr * math.sin(a), z))
            rings.append(ring)
        for A, B in zip(rings, rings[1:]):
            if len(A) == 1 and len(B) == 1:
                continue
            if len(A) == 1:
                for k in range(n):
                    f.append((A[0], B[(k + 1) % n], B[k]))
            elif len(B) == 1:
                for k in range(n):
                    f.append((A[k], A[(k + 1) % n], B[0]))
            else:
                for k in range(n):
                    f.append((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
    return v, f


def sphere(r=1.0, n=10, rows=6, squash=1.0, bump=0.0, seed=0.0, freq=1.3):
    prof = [(0, -r * squash)]
    for j in range(1, rows):
        t = -math.pi / 2 + math.pi * j / rows
        prof.append((r * math.cos(t), r * squash * math.sin(t)))
    prof.append((0, r * squash))
    wave = None
    if bump:
        wave = lambda a, z, rr: rr * (1 + bump * noise.noise(Vector((math.cos(a) * freq + seed, math.sin(a) * freq, z * freq / r))))
    return lathe([prof], n, wave)


def spindle(n=6):
    """Pluma/rayo: huso cerrado de largo 1 a lo largo de +z y radio 1 en su parte ancha."""
    return lathe([[(0, 0), (0.55, 0.12), (0.95, 0.4), (0.8, 0.72), (0.35, 0.92), (0, 1.0)]], n)


def torus(R, r, n=48, m=10):
    """Toro en el plano XY (eje Z)."""
    v, f = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        for j in range(m):
            b = 2 * math.pi * j / m
            rr = R + r * math.cos(b)
            v.append((rr * math.cos(a), rr * math.sin(a), r * math.sin(b)))
    for i in range(n):
        for j in range(m):
            a0, a1 = i * m + j, i * m + (j + 1) % m
            b0, b1 = ((i + 1) % n) * m + j, ((i + 1) % n) * m + (j + 1) % m
            f.append((a0, b0, b1, a1))
    return v, f


def tube(path, radii, n=8, start_cap=False, end_cap=True):
    """Tubo a lo largo de una curva (marcos de transporte paralelo), con tapas en punta."""
    P = [Vector(p) for p in path]
    m = len(P)
    T = [(P[min(i + 1, m - 1)] - P[max(i - 1, 0)]).normalized() for i in range(m)]
    up = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    N = T[0].cross(up).normalized()
    v, f, rings = [], [], []
    for i, p in enumerate(P):
        N = (N - T[i] * N.dot(T[i])).normalized()
        B = T[i].cross(N)
        ring = []
        for k in range(n):
            a = 2 * math.pi * k / n
            ring.append(len(v))
            v.append(tuple(p + (N * math.cos(a) + B * math.sin(a)) * radii[i]))
        rings.append(ring)
    for A, B in zip(rings, rings[1:]):
        for k in range(n):
            f.append((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
    if end_cap:
        pole = len(v)
        v.append(tuple(P[-1] + T[-1] * radii[-1] * 0.6))
        for k in range(n):
            f.append((rings[-1][k], rings[-1][(k + 1) % n], pole))
    if start_cap:
        pole = len(v)
        v.append(tuple(P[0] - T[0] * radii[0] * 0.6))
        for k in range(n):
            f.append((pole, rings[0][(k + 1) % n], rings[0][k]))
    return v, f


def box(x0, x1, y0, y1, z0, z1):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def bezier(p0, p1, p2, p3, k=8):
    out = []
    for i in range(k + 1):
        t = i / k
        a, b, c, d = (1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3
        out.append(tuple(Vector(p0) * a + Vector(p1) * b + Vector(p2) * c + Vector(p3) * d))
    return out


def aim(loc, direction, scale=(1, 1, 1), roll=0.0):
    """Matriz que pone el +z local en `direction` desde `loc`."""
    d = Vector(direction).normalized()
    q = d.to_track_quat('Z', 'Y')
    return Matrix.Translation(Vector(loc)) @ q.to_matrix().to_4x4() @ Matrix.Rotation(roll, 4, 'Z') @ Matrix.Diagonal((*scale, 1))


# ---------- arquitectura ----------
def fluted_column(S, loc, h, r, flutes=16, n=None, broken=0.0, gold_S=None, rng=None, yaw=0.0):
    """Columna dórica estriada con éntasis: plinto, basa con molduras, fuste, collarino de oro, equino y ábaco.
    broken > 0: el fuste acaba roto a esa fracción (sin capitel)."""
    n = n or flutes * 3
    T = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(yaw, 4, 'Z')
    pl = r * 1.4
    S.flat(*box(-pl, pl, -pl, pl, 0, r * 0.3), marble, T)
    zb = r * 0.3
    simple = n <= 18
    if simple:
        S.add(*lathe([[(r * 1.28, zb), (r * 1.2, zb + r * 0.2), (r * 1.02, zb + r * 0.42)]], n), marble, T)
    else:
        S.add(*lathe([[(r * 1.28, zb), (r * 1.3, zb + r * 0.12), (r * 1.18, zb + r * 0.22), (r * 1.08, zb + r * 0.26),
                       (r * 1.12, zb + r * 0.34), (r * 1.02, zb + r * 0.42)]], n), marble, T)
    z0 = zb + r * 0.42
    cap_h = r * 0.75
    zt = h - cap_h
    wave = lambda a, z, rr: rr * (1 - 0.06 * (0.5 + 0.5 * math.cos(flutes * a)))
    if broken:
        ztop = z0 + (zt - z0) * broken
        rows = [(r, z0), (r * (1 - 0.06 * broken), ztop)]
        v, f = lathe([rows], n, wave)
        rng = rng or random.Random(1)
        # tapa rota: anillo de arriba hundido hacia un centro desigual
        top = [i for i, p in enumerate(v) if abs(p[2] - ztop) < 1e-6]
        for i in top:
            x, y, z = v[i]
            v[i] = (x, y, z + (rng.random() - 0.5) * r * 0.5)
        c = len(v)
        v.append((r * 0.15, 0, ztop - r * 0.2))
        for k in range(len(top)):
            f.append((top[k], top[(k + 1) % len(top)], c))
        S.add(v, f, marble, T)
        return
    shaft = [(r, z0), (r * 0.86, zt)] if simple else [(r, z0), (r * 0.98, z0 + (zt - z0) * 0.35), (r * 0.93, z0 + (zt - z0) * 0.7), (r * 0.86, zt)]
    S.add(*lathe([shaft], n, wave), marble, T)
    tgt = gold_S if gold_S is not None else S
    collar = [(r * 0.85, zt), (r * 0.9, zt + r * 0.07), (r * 0.85, zt + r * 0.14)] if simple else         [(r * 0.85, zt), (r * 0.9, zt + r * 0.04), (r * 0.9, zt + r * 0.1), (r * 0.85, zt + r * 0.14)]
    tgt.add(*lathe([collar], n), gold, T)
    zc = zt + r * 0.14
    ech = [(r * 0.85, zc), (r * 1.1, zc + r * 0.25), (r * 1.25, zc + r * 0.38)] if simple else         [(r * 0.85, zc), (r * 0.92, zc + r * 0.08), (r * 1.18, zc + r * 0.3), (r * 1.25, zc + r * 0.38)]
    S.add(*lathe([ech], n), marble, T)
    ab = r * 1.32
    S.flat(*box(-ab, ab, -ab, ab, zc + r * 0.38, h), marble, T)


def crepidoma(S, loc, w, d, steps=3, sh=0.3, sd=0.45, M=None):
    """Escalinata de varios peldaños alrededor de un rectángulo w x d (centrado). Devuelve la altura de arriba."""
    x, y, z = loc
    T = (M or Matrix.Identity(4)) @ Matrix.Translation(Vector((x, y, z)))
    for k in range(steps):
        e = (steps - k) * sd
        S.flat(*box(-w / 2 - e, w / 2 + e, -d / 2 - e, d / 2 + e, k * sh, (k + 1) * sh), marble, T)
    return z + steps * sh


def greek_temple(S, G, loc, yaw=0.0, cols=(6, 11), h=5.2, r=0.44, gap=2.25):
    """Santuario griego períptero (tipo Partenón): crepidoma, peristilo de columnas estriadas, naos con puerta de oro,
    arquitrabe, friso de triglifos, cornisa, frontones con acroterias de oro y tejado a dos aguas."""
    x, y, z = loc
    R = Matrix.Translation(Vector((x, y, z))) @ Matrix.Rotation(yaw, 4, 'Z')
    nx, ny = cols
    W, D = (ny - 1) * gap, (nx - 1) * gap  # largo (x) y ancho (y) entre ejes
    zt = crepidoma(S, (0, 0, 0), W + r * 3, D + r * 3, steps=3, sh=0.36, sd=0.55, M=R)
    for i in range(ny):
        for j in range(nx):
            if 0 < i < ny - 1 and 0 < j < nx - 1:
                continue
            px, py = -W / 2 + i * gap, -D / 2 + j * gap
            fluted_column(S, tuple(R @ Vector((px, py, zt))), h, r, flutes=8, n=16, gold_S=G, yaw=yaw)
    # naos (la sala de dentro) con su puerta de oro
    cw, cd = W - gap * 1.6, D - gap * 1.4
    S.flat(*box(-cw / 2, cw / 2, -cd / 2, cd / 2, zt, zt + h * 0.92), marble, R)
    G.flat(*box(-cw / 2 - 0.05, -cw / 2, -0.8, 0.8, zt, zt + h * 0.62), gold, R)
    # entablamento: arquitrabe, friso (triglifos que sobresalen 4 cm) y cornisa
    ex, ey = W / 2 + r * 1.4, D / 2 + r * 1.4
    za = zt + h
    S.flat(*box(-ex, ex, -ey, ey, za, za + 0.55), marble, R)
    G.flat(*box(-ex - 0.03, ex + 0.03, -ey - 0.03, ey + 0.03, za + 0.55, za + 0.62), gold, R)
    zf = za + 0.62
    S.flat(*box(-ex, ex, -ey, ey, zf, zf + 0.6), marble, R)
    step = gap / 2
    for side in (-1, 1):
        k = -W / 2
        while k <= W / 2 + 1e-6:
            yy = side * (ey + 0.02)
            S.flat(*box(k - 0.2, k + 0.2, yy - 0.04, yy + 0.04, zf + 0.04, zf + 0.56), lin(0xe9e2d4), R)
            k += step
    zc = zf + 0.6
    S.flat(*box(-ex - 0.25, ex + 0.25, -ey - 0.25, ey + 0.25, zc, zc + 0.3), marble, R)
    # frontones y tejado a dos aguas (pendiente ~13°)
    zr = zc + 0.3
    ph = (ey + 0.25) * 0.24
    for sx in (-1, 1):
        a, b, c = Vector((sx * (ex + 0.25), -ey - 0.25, zr)), Vector((sx * (ex + 0.25), ey + 0.25, zr)), Vector((sx * (ex + 0.25), 0, zr + ph))
        back = Vector((-sx * 0.45, 0, 0))
        v = [a, b, c, a + back, b + back, c + back]
        f = [(0, 1, 2) if sx > 0 else (0, 2, 1), (3, 5, 4) if sx > 0 else (3, 4, 5)]
        S.flat(v, f, marble, R)
        # acroterias de oro: palmetas (husos) en las esquinas y arriba
        for p, s in ((c, 0.9), (a, 0.6), (b, 0.6)):
            G.add(*spindle(6), gold, R @ aim(p + Vector((sx * 0.1, 0, 0)), (0, 0, 1), (0.22 * s, 0.22 * s, 0.9 * s)))
        # relieve del tímpano: un disco solar de oro
        G.add(*lathe([[(0, 0), (ph * 0.42, 0.0), (ph * 0.42, 0.08), (0, 0.12)]], 16), gold,
              R @ aim(Vector((sx * (ex + 0.27), 0, zr + ph * 0.42)), (sx, 0, 0)))
    for sy in (-1, 1):
        p0, p1 = Vector((-ex - 0.35, sy * (ey + 0.35), zr - 0.05)), Vector((ex + 0.35, sy * (ey + 0.35), zr - 0.05))
        p2, p3 = Vector((ex + 0.35, 0, zr + ph + 0.12)), Vector((-ex - 0.35, 0, zr + ph + 0.12))
        v = [p0, p1, p2, p3]
        S.flat(v, [(0, 1, 2, 3) if sy < 0 else (0, 3, 2, 1)], lin(0xf1e7d0), R)
    # tejas: bajo el tejado, un forjado que cierra (se ve desde abajo)
    S.flat(*box(-ex - 0.2, ex + 0.2, -ey - 0.2, ey + 0.2, zr - 0.06, zr - 0.02), marble, R)
    return zt


def tholos(S, G, loc, r=2.0, n=10, h=3.0):
    """Templete redondo: tres peldaños, columnas estriadas, naos, entablamento con banda de oro y cúpula dorada."""
    x, y, z = loc
    T = Matrix.Translation(Vector((x, y, z)))
    steps = []
    for k in range(3):
        rr = r + 0.75 - k * 0.22
        steps.append([(rr, k * 0.18), (rr, (k + 1) * 0.18)])
        steps.append([(rr, (k + 1) * 0.18), (rr - 0.22 if k < 2 else 0, (k + 1) * 0.18)])
    S.add(*lathe(steps, 40), marble, T)
    z0 = z + 0.54
    for k in range(n):
        a = 2 * math.pi * k / n
        fluted_column(S, (x + math.cos(a) * r, y + math.sin(a) * r, z0), h, 0.2, flutes=12, n=24, gold_S=G, yaw=a)
    S.add(*lathe([[(r * 0.62, 0), (r * 0.62, h)]], 32), marble, T @ Matrix.Translation((0, 0, z0 - z)))
    ze = z0 + h - z
    S.add(*lathe([[(r + 0.3, ze), (r + 0.3, ze + 0.45)], [(r + 0.3, ze + 0.45), (r + 0.42, ze + 0.55), (r + 0.42, ze + 0.68)]], 40), marble, T)
    G.add(*lathe([[(r + 0.31, ze + 0.18), (r + 0.33, ze + 0.22), (r + 0.33, ze + 0.3), (r + 0.31, ze + 0.34)]], 40), gold, T)
    zd = ze + 0.68
    S.add(*lathe([[(0, zd), (r + 0.42, zd)]], 40), marble, T)  # techo (visto desde abajo entre columnas)
    prof = [(r + 0.42, zd)]
    for j in range(1, 9):
        t = j / 9 * math.pi / 2
        prof.append(((r + 0.3) * math.cos(t), zd + (r + 0.3) * 0.75 * math.sin(t)))
    top = zd + (r + 0.3) * 0.75
    prof.append((0.32, top))
    G.add(*lathe([prof], 40, wave=lambda a, zz, rr: rr * (1 + 0.025 * max(0.0, math.cos(16 * a)) ** 8)), gold, T)
    S.add(*lathe([[(0.32, top), (0.3, top + 0.5)], [(0.3, top + 0.5), (0.42, top + 0.56), (0, top + 0.62)]], 12), marble, T)
    G.add(*sphere(0.14, 8, 5), gold, T @ Matrix.Translation((0, 0, top + 0.78)))
    G.add(*spindle(6), gold, T @ aim((0, 0, top + 0.86), (0, 0, 1), (0.05, 0.05, 0.5)))


# ---------- alas y ángeles ----------
def wing(S, M, side, span=2.4, rows=(10, 12, 11), tint=None, fn=4):
    """Ala abierta de plumas (husos aplastados con grosor): coberteras, secundarias y primarias en tres filas,
    escalonadas para que no se corten en el mismo plano. Coordenadas locales: hombro en el origen, ala hacia
    x = side, el frente del ángel hacia -y."""
    col = tint or marble
    bone = bezier((0, 0.05, 0), (side * span * 0.35, 0.25, span * 0.35), (side * span * 0.7, 0.35, span * 0.55), (side * span, 0.42, span * 0.45), 12)
    bone = [Vector(p) for p in bone]
    for row, (count, lmin, lmax, back, wscale) in enumerate(((rows[0], 0.35, 0.55, 0.0, 0.16), (rows[1], 0.7, 1.1, 0.06, 0.15), (rows[2], 0.9, 1.7, 0.12, 0.14))):
        for k in range(count):
            t = 0.08 + 0.92 * k / max(1, count - 1)
            if row == 2:
                t = 0.45 + 0.55 * k / max(1, count - 1)
            p = bone[min(len(bone) - 1, int(t * (len(bone) - 1)))]
            L = lmin + (lmax - lmin) * (t if row == 2 else 1 - abs(t - 0.6))
            down = Vector((side * (0.15 + 0.9 * t * t), 0.05, -1.0)).normalized()
            if row == 2:
                down = Vector((side * (0.4 + 1.4 * t * t), 0.08, -1.0 + 0.6 * t)).normalized()
            loc = p + Vector((0, back, -0.05 * row))
            S.add(*spindle(fn), col, M @ aim(loc, down, (L * wscale * 2.2, L * 0.04, L), roll=0.0))
    # arco del ala (el hueso), un tubo que tapa las raíces de las plumas
    S.add(*tube([tuple(b) for b in bone], [0.05 - 0.03 * i / (len(bone) - 1) for i in range(len(bone))], 6, start_cap=True), col, M)


def angel(S, G, loc, yaw=0.0, s=1.0, pose='pray'):
    """Estatua de ángel de mármol: peana, túnica con pliegues, brazos, cabeza con melena, aureola de oro y alas."""
    T = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((s, s, s, 1))
    S.add(*lathe([[(0, 0), (0.95, 0)], [(0.95, 0), (0.95, 0.42)], [(0.95, 0.42), (0.85, 0.5), (0.78, 0.5)], [(0.78, 0.5), (0, 0.5)]], 24), marble, T)
    G.add(*lathe([[(0.96, 0.32), (0.98, 0.35), (0.98, 0.39), (0.96, 0.42)]], 24), gold, T)
    folds = lambda a, z, rr: rr * (1 + 0.07 * math.sin(11 * a) * max(0.0, (2.0 - z) / 1.5))
    S.add(*lathe([[(0.62, 0.5), (0.58, 0.9), (0.48, 1.4), (0.36, 1.85), (0.4, 2.15), (0.42, 2.4), (0.32, 2.62), (0.15, 2.72), (0.12, 2.82)]], 22, folds), marble, T)
    S.add(*sphere(0.24, 12, 7, squash=1.1), marble, T @ Matrix.Translation((0, -0.02, 3.03)))
    # melena: un casquete algo mayor, desplazado hacia atrás
    S.add(*sphere(0.26, 12, 7, squash=1.12, bump=0.05, seed=3), lin(0xf2ece0), T @ Matrix.Translation((0, 0.05, 3.06)))
    G.add(*torus(0.3, 0.025, 32, 6), gold, T @ Matrix.Translation((0, 0.16, 3.38)) @ Matrix.Rotation(math.radians(70), 4, 'X'))
    if pose == 'pray':
        for sx in (-1, 1):
            path = bezier((sx * 0.36, 0, 2.5), (sx * 0.46, -0.05, 2.15), (sx * 0.3, -0.3, 2.05), (sx * 0.04, -0.34, 2.28), 8)
            S.add(*tube(path, [0.1, 0.1, 0.095, 0.09, 0.085, 0.08, 0.075, 0.07, 0.06], 10), marble, T)
    else:  # una mano alza una trompeta de oro
        S.add(*tube(bezier((-0.36, 0, 2.5), (-0.46, -0.05, 2.15), (-0.3, -0.2, 1.9), (-0.2, -0.28, 1.95), 8), [0.1] * 4 + [0.08] * 5, 10), marble, T)
        arm = bezier((0.36, 0, 2.55), (0.55, -0.1, 2.75), (0.5, -0.35, 3.0), (0.32, -0.55, 3.05), 8)
        S.add(*tube(arm, [0.1] * 4 + [0.08] * 5, 10), marble, T)
        G.add(*lathe([[(0.03, 0), (0.035, 0.7), (0.06, 0.95), (0.2, 1.15), (0.0, 1.15)]], 14), gold,
              T @ aim((0.28, -0.5, 3.08), (-0.1, -0.7, 0.45)))
    for side in (-1, 1):
        wing(S, T @ Matrix.Translation((side * 0.22, 0.22, 2.55)) @ Matrix.Rotation(side * -0.35, 4, 'Z'), side)


# ---------- el aro de luz ----------
def ring(S, G, cx, cy, cz, R, wing_pts, wing_r=0.08):
    """El aro dorado del primer golpe: toro grueso, filete interior, cuentas y corona de rayos (G, el oro que gira sobre
    su eje) y las alas que lo sostienen (S, blanco, fijo). wing_pts: [(x, h), ...] del ala derecha, desde el borde del
    aro hacia fuera y abajo; la izquierda es su espejo. Los mismos puntos son los tubos de la física (courses.js)."""
    M = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    G.add(*torus(R, 0.062, 64, 10), gold, M)
    G.add(*torus(R - 0.1, 0.02, 56, 6), lambda p, i: GOLD_LIGHT, M)
    for k in range(20):
        a = 2 * math.pi * k / 20
        G.add(*sphere(0.035, 6, 4), GOLD_LIGHT, M @ Matrix.Translation((math.cos(a) * (R - 0.1), math.sin(a) * (R - 0.1), 0.035 if k % 2 else -0.035)))
    for k in range(16):
        a = 2 * math.pi * k / 16 + math.pi / 16
        L = 0.24 if k % 2 else 0.16
        d = Vector((math.cos(a), math.sin(a), 0))
        G.add(*spindle(6), gold, M @ aim(d * (R + 0.04), d, (0.035, 0.012, L)))
    # alas: cada una es un tubo que sigue los puntos de la física, con plumas en su plano (el del aro)
    for sx in (1, -1):
        P = [Vector((sx * x, cy, h)) for x, h in wing_pts]
        bone = []
        for i in range(len(P) - 1):
            for k in range(6):
                t = k / 6
                bone.append(P[i].lerp(P[i + 1], t))
        bone.append(P[-1])
        S.add(*tube([tuple(p) for p in bone], [wing_r * (1.0 - 0.45 * i / (len(bone) - 1)) for i in range(len(bone))], 6, start_cap=True), lambda p, i: WHITE)
        for i in range(len(bone) - 1):
            if i % 2:
                continue
            p = bone[i]
            t = i / (len(bone) - 1)
            for row, (ang, ln) in enumerate(((0.9, 0.42 - 0.12 * t), (0.45, 0.36 - 0.1 * t), (0.1, 0.26 - 0.08 * t))):
                dirv = Vector((sx * math.cos(ang), 0, math.sin(ang) + 0.1)).normalized()
                S.add(*spindle(4), lambda q, j: mix(WHITE, lin(0xf4e9cf), 0.4 * row / 2), aim(p + Vector((0, 0, 0.0)), dirv, (0.09, 0.025, ln)))


# ---------- el Árbol de la Vida ----------
def tree_of_life(B, L, V, x, y, r=0.5, rng=None):
    """Tronco de tres hebras trenzadas alrededor de un alma (radio ~r a la altura de la bola, como el tronco de la
    física), una vena de oro en espiral, raíces que cuelgan del saliente de roca, ramas en dos niveles y copa de
    racimos dorados con hebras de sauce que cuelgan. B = corteza, L = hojas (se balancean), V = oro."""
    rng = rng or random.Random(7)
    bark = lambda p, i: mix(lin(0xfbf6ea), lin(0xe8dcc2), 0.5 + 0.5 * noise.noise(Vector((p.x * 4, p.y * 4, p.z * 1.2))))
    H = 2.6
    # alma y tres hebras trenzadas
    core = [(x, y, -0.8 + (H + 0.8) * t / 12) for t in range(13)]
    B.add(*tube(core, [r * 0.68 - 0.1 * t / 12 for t in range(13)], 12, end_cap=False), bark)
    for s in range(3):
        a0 = 2 * math.pi * s / 3
        path, radii = [], []
        for k in range(17):
            t = k / 16
            a = a0 + t * 2.6
            rr = r * (0.42 - 0.12 * t)
            path.append((x + math.cos(a) * rr, y + math.sin(a) * rr, -0.7 + (H + 0.5) * t))
            radii.append(r * (0.5 - 0.16 * t))
        B.add(*tube(path, radii, 10), bark)
    # vena de oro: una espiral fina pegada a la corteza
    path = []
    for k in range(25):
        t = k / 24
        a = t * 5.2 + 0.5
        rr = r * (0.94 - 0.3 * t)
        path.append((x + math.cos(a) * rr, y + math.sin(a) * rr, 0.1 + (H - 0.3) * t))
    V.add(*tube(path, [0.025] * 25, 5, start_cap=True), gold)
    # raíces: abrazan la roca y cuelgan bajo el saliente
    for k in range(7):
        a = 2 * math.pi * k / 7 + rng.random() * 0.3
        d = Vector((math.cos(a), math.sin(a), 0))
        p0 = Vector((x, y, 0.35)) + d * r * 0.6
        p1 = Vector((x, y, -0.05)) + d * (r * 1.6 + rng.random() * 0.3)
        p2 = Vector((x, y, -0.4)) + d * (r * 2.6 + rng.random() * 0.4)
        p3 = p2 + Vector((0, 0, -(1.2 + rng.random() * 1.6))) + d * 0.3
        path = bezier(p0, p1, p2, p3, 10)
        B.add(*tube(path, [0.16 - 0.14 * i / 10 for i in range(11)], 7), bark)
    # ramas: seis principales que se abren y suben; cada una con dos o tres secundarias
    top = Vector((x, y, H - 0.2))
    tips = []
    for k in range(6):
        a = 2 * math.pi * k / 6 + rng.random() * 0.4
        d = Vector((math.cos(a), math.sin(a), 0))
        Lb = 1.3 + rng.random() * 0.6
        p3 = top + d * Lb + Vector((0, 0, 0.9 + rng.random() * 0.6))
        path = bezier(top, top + d * 0.4 + Vector((0, 0, 0.1)), top + d * Lb * 0.7 + Vector((0, 0, 0.35)), p3, 8)
        B.add(*tube(path, [0.17 - 0.11 * i / 8 for i in range(9)], 8), bark)
        for j in range(2 + (k % 2)):
            q0 = Vector(path[4 + j * 2])
            b = a + (rng.random() - 0.5) * 1.6
            dd = Vector((math.cos(b), math.sin(b), 0))
            q3 = q0 + dd * (0.7 + rng.random() * 0.5) + Vector((0, 0, 0.5 + rng.random() * 0.5))
            B.add(*tube(bezier(q0, q0 + dd * 0.25 + Vector((0, 0, 0.1)), q3 - Vector((0, 0, 0.2)), q3, 5), [0.07 - 0.05 * i / 5 for i in range(6)], 6), bark)
            tips.append(q3)
        tips.append(p3)
    tips.append(top + Vector((0, 0, 1.6)))
    # copa: racimos grumosos de hojas doradas (más claros arriba) y racimos colgantes de flores-gota, como glicinia
    for i, tp in enumerate(tips):
        for _ in range(3):
            c = tp + Vector(((rng.random() - 0.5) * 0.8, (rng.random() - 0.5) * 0.8, (rng.random() - 0.3) * 0.45))
            s = 0.34 + rng.random() * 0.28
            cz = c.z

            def leaf(p, _i, cz=cz, s=s):
                t = (p.z - cz) / s
                base = mix(lin(0xe0a136), lin(0xffe9a8), 0.5 + 0.6 * t)
                n = noise.noise(Vector((p.x * 6, p.y * 6, p.z * 6)))
                return mix(base, lin(0xfff8e0), max(0.0, n) * 0.9)
            L.add(*sphere(s, 9, 5, squash=0.7, bump=0.32, seed=rng.random() * 9, freq=3.2), leaf, Matrix.Translation(c))
        for _ in range(1 + (i % 2)):
            a = rng.random() * 6.283
            p0 = tp + Vector((math.cos(a) * 0.4, math.sin(a) * 0.4, -0.2))
            for k in range(4):
                q = p0 + Vector(((rng.random() - 0.5) * 0.16, (rng.random() - 0.5) * 0.16, -0.14 * k))
                Ld = 0.24 + 0.05 * (3 - k)
                col = mix(lin(0xfff6d8), lin(0xffd36a), k / 3)
                L.add(*spindle(4), col, aim(q, (0, 0, -1), (Ld * 0.22, Ld * 0.22, Ld)))
