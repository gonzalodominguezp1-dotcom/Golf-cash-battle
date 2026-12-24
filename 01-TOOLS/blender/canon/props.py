# Piezas de atrezo de «El Gran Cañón» (cactus, faroles, torre, molino, rocas…) sobre las herramientas de ../islas/kit.py.
# 1 unidad = 1 m; coordenadas de Blender (z = altura). Geometría pura y determinista: cada llamada usa su propia semilla.
#
#   import kit, props                     # con 01-TOOLS/blender/{islas,canon} en sys.path
#   kit.reset('canon', tmp)
#   A, M = props.acumuladores(), props.materiales()
#   props.saguaro(A, x, y, z, rot, escala, variante=1)
#   rotor = kit.Acc(); eje, d = props.molino_viento(A, rotor, x, y, z)
#   props.volcar(A, M, 'canon')           # una malla por material
#   rotor.build('nombre', M['hierro'], origin=eje)
#
# Todas las piezas miran a -y (el brazo del farol, a +x). `rot` en radianes alrededor de z. Las bases se hunden en z.
#
# Prueba:  blender -b -P props.py -- salida.png
import math
import os
import random
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'islas'))

import bpy  # antes que mathutils
import numpy as np
from mathutils import Matrix, Vector

import kit
from kit import TAU, TRS, Acc, jit, lin, mix, shade, smooth

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
CLAVES = ('madera', 'piedra', 'roca', 'hierro', 'planta', 'lamp_glow')

WOOD = (0x9c8064, 0x8f755b, 0xad8f6f)
WOOD_DARK = 0x7c6552
ROCK = (0xc2643f, 0xb5583a, 0xc97650, 0xa85238)
STONE = (0x9c8f82, 0x8a8078, 0xa89a8a)
IRON = 0x50565f
STEEL = 0x6c737e
CACTUS = 0x5c7a3f  # verde apagado de desierto: crestas
CACTUS_SURCO = 0x364d27
PAD = 0x688246
FRUIT = 0xd2486a
AGAVE = 0x6d9a55
GRASS = (0xb9a558, 0x9d9a4a, 0xcbb468)


def acumuladores():
    """Un acumulador por material; `rep` = metros por repetición de la textura."""
    return {k: Acc({'madera': 0.8, 'piedra': 0.8, 'roca': 1.4}.get(k, 1.0)) for k in CLAVES}


def materiales(prefijo='canon'):
    """Necesita kit.reset() antes (las texturas se guardan en kit.TMP)."""
    n = 256
    warp = kit.fbm(n, 3, 3, 161)
    y, x = np.mgrid[0:n, 0:n] / n
    # veta a lo largo de V
    h = 0.35 * (0.5 + 0.5 * np.sin((x * 7 + warp * 1.6) * TAU)) + 0.65 * np.repeat(kit._wrap_noise(n, 48, 167)[:1], n, 0)
    h = 0.7 * h + 0.3 * kit.fbm(n, 8, 4, 169)
    wood = kit.image(prefijo + '_wood', kit.tint((0.25 + 0.8 * h).clip(0, 1), 0x9c8472, 0xffffff))
    wood_n = kit.image(prefijo + '_wood_n', kit.normal_from(h, 3))
    h = 0.6 * kit.fbm(n, 5, 6, 131) + 0.4 * kit.fbm(n, 32, 3, 137)
    stone = kit.image(prefijo + '_pstone', kit.tint((-0.1 + 1.4 * h).clip(0, 1), 0xa89e94, 0xffffff))
    stone_n = kit.image(prefijo + '_pstone_n', kit.normal_from(h, 5))
    e, v = kit.cells(n, 14, 105, 0.6, 1.0)
    h = (0.5 * kit.fbm(n, 4, 6, 111) + 0.3 * v + 0.2 * kit.fbm(n, 24, 3, 117)) * (1 - (1 - (e / 0.025).clip(0, 1)) * 0.3)
    rock = kit.image(prefijo + '_prock', kit.tint((0.25 + 0.9 * h).clip(0, 1), 0xb89488, 0xffffff))
    rock_n = kit.image(prefijo + '_prock_n', kit.normal_from(h, 7))
    P = kit.mat_pbr
    return {
        'madera': P(prefijo + '_wood', 0.82, wood, wood_n, 0.6),
        'piedra': P(prefijo + '_pstone', 0.9, stone, stone_n, 0.7),
        'roca': P(prefijo + '_prock', 0.93, rock, rock_n, 0.8),
        'hierro': P(prefijo + '_iron', 0.5, metal=0.45),
        'planta': P(prefijo + '_plant', 0.75, double=True),
        'lamp_glow': P('lamp_glow', 0.35, emit=3.0, emit_color=0xffa63a),
    }


def volcar(A, M, prefijo='canon'):
    return {k: a.build(f'{prefijo}_{k}', M[k]) for k, a in A.items() if a.f}


# ---------- ayudantes ----------
def _ao(col, z0, alto, lo=0.55):
    """Color por esquina: oscuro junto a z0 (suelo o encuentro) y pleno a `alto` metros por encima."""
    return lambda pts: [shade(col, lo + (1 - lo) * smooth(z0, z0 + max(alto, 1e-3), p.z)) for p in pts]


def _poly(acc, verts, faces, M, col, z0, alto=0.5, lo=0.55):
    f = _ao(col, z0, alto, lo)
    acc.mesh(verts, faces, lambda i, c, n, pts: f(pts), M)


def _suave(acc, verts, faces, cols, M):
    """Malla con normales suaves y color por vértice (plantas)."""
    V = [M @ Vector(v) for v in verts]
    N = [Vector((0, 0, 0)) for _ in V]
    for f in faces:
        n = Vector((0, 0, 0))
        for i in range(1, len(f) - 1):
            n += (V[f[i]] - V[f[0]]).cross(V[f[i + 1]] - V[f[0]])
        for k in f:
            N[k] += n
    N = [n.normalized() if n.length > 1e-12 else Z for n in N]
    for f in faces:
        acc.face([V[k] for k in f], [cols[k] for k in f], [(0, 0)] * len(f), [N[k] for k in f])


def _tabla(acc, M, a, b, w, t, rng, color=None, b_=0.012, up=Z, z0=0.0, alto=0.5):
    """Tabla o poste de a a b (local), ancho w (perpendicular a `up`) y grueso t (hacia `up`), con la veta a lo largo.
    b_ > 0: cantos y testas biselados (60 triángulos); b_ = 0: caja simple (12)."""
    a, b = M @ Vector(a), M @ Vector(b)
    s_ = M.to_scale().x
    w, t, b_ = w * s_, t * s_, min(b_ * s_, w * s_ * 0.25, t * s_ * 0.25)
    d = b - a
    L = d.length
    d.normalize()
    up = (M.to_3x3() @ Vector(up)).normalized()
    s = d.cross(up)
    s = s.normalized() if s.length > 1e-5 else d.cross(X).normalized()
    u = s.cross(d)
    hw, ht = w / 2, t / 2
    if b_:
        sec = [(-hw + b_, -ht), (hw - b_, -ht), (hw, -ht + b_), (hw, ht - b_), (hw - b_, ht), (-hw + b_, ht), (-hw, ht - b_), (-hw, -ht + b_)]
        cortes = [(0, b_), (b_, 0), (L - b_, 0), (L, b_)]
    else:
        sec = [(-hw, -ht), (hw, -ht), (hw, ht), (-hw, ht)]
        cortes = [(0, 0), (L, 0)]
    n = len(sec)
    aros = [[a + d * l + s * (p * (1 - ins / hw)) + u * (q * (1 - ins / ht)) for p, q in sec] for l, ins in cortes]
    col = jit(rng, lin(color if color is not None else rng.choice(WOOD)), 0.1)
    f = _ao(col, z0, alto, 0.5)
    rep, ou, ov = acc.rep, rng.random(), rng.random()
    per = [0.0]
    for k in range(n):
        p, q = sec[k], sec[(k + 1) % n]
        per.append(per[-1] + math.hypot(q[0] - p[0], q[1] - p[1]))
    for i in range(len(aros) - 1):
        l0, l1 = cortes[i][0] / rep + ov, cortes[i + 1][0] / rep + ov
        for k in range(n):
            j = (k + 1) % n
            pts = [aros[i][k], aros[i][j], aros[i + 1][j], aros[i + 1][k]]
            u0, u1 = per[k] / rep + ou, per[k + 1] / rep + ou
            acc.face(pts, f(pts), [(u0, l0), (u1, l0), (u1, l1), (u0, l1)])
    for aro, inv in ((aros[0], True), (aros[-1], False)):
        idx = list(range(n))[::-1] if inv else list(range(n))
        pts = [aro[k] for k in idx]
        acc.face(pts, [shade(c, 0.78) for c in f(pts)], [(sec[k][0] / rep * 3 + ou, sec[k][1] / rep + ov) for k in idx])


def _recorta(pol, z, lado):
    """Parte del polígono [(y, z)] con lado·(pz − z) ≥ 0."""
    out = []
    for p, q in zip(pol, pol[1:] + pol[:1]):
        a, b = lado * (p[1] - z), lado * (q[1] - z)
        if a >= 0:
            out.append(p)
        if a * b < 0:
            out.append((p[0] + (q[0] - p[0]) * a / (a - b), z))
    return out


def _M(x, y, z, rot, escala):
    return TRS((x, y, z), rot, escala)


# ---------- plantas ----------
def _barrido(acc, M, camino, radios, rng, z0, costillas=7):
    """Columna de cactus: sección estrellada (crestas claras, surcos oscuros) a lo largo de `camino`, cerrada en punta."""
    n = costillas * 2
    P = [Vector(p) for p in camino]
    V, C, F = [], [], []
    k_tono = rng.uniform(0.94, 1.07)
    base, surco = shade(lin(CACTUS), k_tono), shade(lin(CACTUS_SURCO), k_tono)
    s = None
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        s = (Y.cross(d) if s is None else s - d * s.dot(d)).normalized()
        u = d.cross(s)
        for k in range(n):
            a = TAU * k / n
            cresta = k % 2 == 0
            r = radios[i] * (1.0 if cresta else 0.78)
            q = p + s * math.cos(a) * r + u * math.sin(a) * r
            V.append(q)
            col = base if cresta else surco
            C.append(shade(col, 0.55 + 0.45 * smooth(z0, z0 + 0.45, (M @ q).z)))
    for i in range(len(P) - 1):
        for k in range(n):
            j = (k + 1) % n
            F.append((i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k))
    d = (P[-1] - P[-2]).normalized()
    punta = len(V)
    V.append(P[-1] + d * radios[-1] * 0.3)
    C.append(shade(base, 1.08))
    F += [((len(P) - 1) * n + k, (len(P) - 1) * n + (k + 1) % n, punta) for k in range(n)]
    _suave(acc, V, F, C, M)


def _copete(camino, radios, p, d, r):
    """Añade el remate redondeado de una columna."""
    for t, k in ((0.45, 0.9), (0.75, 0.64), (0.92, 0.36)):
        camino.append(p + d * r * t * 1.15)
        radios.append(r * k)


def saguaro(A, x, y, z, rot=0.0, escala=1.0, variante=0, seed=0):
    """Cactus de brazos curvos. variante 0: 2,4 m y dos brazos; 1: 1,8 m y un brazo; 2: 1,3 m, joven."""
    rng = random.Random(f'saguaro{variante}:{seed}')
    M, acc = _M(x, y, z, rot, escala), A['planta']
    z0 = z
    H, R = ((2.4, 0.17), (1.85, 0.155), (1.3, 0.14))[variante % 3]
    brazos = (((0.0, 0.40, 0.40, 0.66), (math.pi, 0.55, 0.36, 0.42)), ((math.pi, 0.45, 0.40, 0.52),), ((0.0, 0.48, 0.27, 0.22),))[variante % 3]
    top = H - R * 0.65
    cam = [Vector((0, 0, -0.08)), Vector((0, 0, 0.12)), Vector((0, 0, top * 0.35)), Vector((0, 0, top * 0.65)), Vector((0, 0, top - R * 0.5))]
    rad = [R * 0.85, R * 0.95, R * 1.04, R, R * 0.96]
    _copete(cam, rad, cam[-1], Z, R * 0.96)
    _barrido(acc, M, cam, rad, rng, z0)
    for ang, hz, sale, sube in brazos:
        o = Vector((math.cos(ang), math.sin(ang), 0))
        r, z1, codo = R * 0.7, H * hz, sale * 0.6
        cam = [Vector((0, 0, z1))]
        for k in range(5):
            a = math.pi / 2 * k / 4
            cam.append(o * (sale - codo + codo * math.sin(a)) + Z * (z1 + codo * (1 - math.cos(a))))
        cam.append(cam[-1] + Z * sube * 0.55)
        cam.append(cam[-1] + Z * sube * 0.45)
        rad = [r] * len(cam)
        _copete(cam, rad, cam[-1], Z, r)
        _barrido(acc, M, cam, rad, rng, z0, 6)


def _pala(acc, M, centro, eje, ancho, alto, grosor, col, z0, n=8):
    """Elipsoide aplastado: pala de chumbera (`eje` = dirección de su alto; `ancho` es la dirección de la cara)."""
    w = eje.cross(ancho).normalized()
    s = w.cross(eje).normalized()
    a, b, c = alto[0], alto[1], grosor
    V, C, F, filas = [], [], [], []
    for ph in (-90, -55, -15, 30, 65, 90):
        ph = math.radians(ph)
        cz, r = math.sin(ph), math.cos(ph)
        ks = [0] if r < 1e-6 else range(n)
        fila = []
        for k in ks:
            t = TAU * k / n
            q = centro + eje * cz * a + s * math.cos(t) * r * c + w * math.sin(t) * r * b
            fila.append(len(V))
            V.append(q)
            C.append(shade(col, (0.8 + 0.3 * (cz * 0.5 + 0.5)) * (0.55 + 0.45 * smooth(z0, z0 + 0.3, (M @ q).z))))
        filas.append(fila)
    for f0, f1 in zip(filas, filas[1:]):
        for k in range(n):
            j = (k + 1) % n
            if len(f0) == 1:
                F.append((f0[0], f1[j], f1[k]))
            elif len(f1) == 1:
                F.append((f0[k], f0[j], f1[0]))
            else:
                F.append((f0[k], f0[j], f1[j], f1[k]))
    _suave(acc, V, F, C, M)


def nopal(A, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Chumbera de ~0,8 m: seis palas y frutos."""
    rng = random.Random(f'nopal:{seed}')
    M, acc = _M(x, y, z, rot, escala), A['planta']
    palas = []

    def pala(base, inc, giro, hz):
        eje = Vector((math.sin(inc), 0, math.cos(inc)))
        nx = Matrix.Rotation(giro, 3, eje) @ Y
        nx = (nx - eje * nx.dot(eje)).normalized()
        c = base + eje * hz * 0.9
        _pala(acc, M, c, eje, nx, (hz, hz * 0.78), 0.05, jit(rng, lin(PAD), 0.1), z)
        s = eje.cross(nx).normalized()
        palas.append((c, eje, s, hz))
        return c, eje, s, hz

    def hija(p, t, inc, hz):
        c, eje, s, a = p
        punto = c + eje * a * 0.85 * math.cos(t) + s * a * 0.62 * math.sin(t)
        return pala(punto, inc + rng.uniform(-0.1, 0.1), rng.uniform(-0.5, 0.5), hz)

    p0 = pala(Vector((-0.05, 0, -0.06)), -0.1, 0.1, 0.23)
    p1 = pala(Vector((0.13, 0.04, -0.05)), 0.62, -0.5, 0.18)
    p2 = hija(p0, 0.5, 0.45, 0.17)
    hija(p0, -0.7, -0.6, 0.18)
    hija(p1, 0.3, 0.9, 0.13)
    hija(p2, -0.3, 0.05, 0.12)
    for c, eje, s, a in palas[2:]:
        for t in (-0.45, 0.4)[:rng.choice((1, 2))]:
            d = eje * math.cos(t) + s * math.sin(t)
            q = c + eje * a * math.cos(t) + s * a * 0.76 * math.sin(t) + d * 0.02
            v, f = kit.lathe(5, [(0, -0.04), (0.033, 0.0), (0, 0.045)])
            V = [q + Vector(p) for p in v]
            _suave(acc, V, f, [jit(rng, lin(FRUIT), 0.1)] * len(V), M)


def agave(A, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Roseta de ~0,75 m de diámetro: 20 hojas acanaladas acabadas en punta."""
    rng = random.Random(f'agave:{seed}')
    M, acc = _M(x, y, z, rot, escala), A['planta']
    k = 0
    for cuantas, inc, largo in ((9, 1.12, 0.46), (7, 0.7, 0.43), (4, 0.24, 0.42)):
        for i in range(cuantas):
            a = TAU * i / cuantas + k * 0.55 + rng.uniform(-0.12, 0.12)
            e = inc + rng.uniform(-0.1, 0.1)
            o = Vector((math.cos(a), math.sin(a), 0))
            s = Vector((-math.sin(a), math.cos(a), 0))
            L, w = largo * rng.uniform(0.85, 1.12), 0.055
            d0 = o * math.sin(e) + Z * math.cos(e)
            d1 = o * math.sin(e * 0.7) + Z * math.cos(e * 0.7)
            p0 = o * 0.03 + Z * -0.05
            p1 = p0 + d0 * L * 0.4
            p2 = p1 + d0 * L * 0.3
            p3 = p2 + d1 * L * 0.3
            V, C = [], []
            col = jit(rng, lin(AGAVE), 0.14)
            for p, ww, luz in ((p0, w * 0.6, 0.45), (p1, w, 0.85), (p2, w * 0.66, 1.05)):
                up = s.cross(d0).normalized()
                if up.z < 0:
                    up = -up
                V += [p - s * ww + up * ww * 0.45, p - up * 0.004, p + s * ww + up * ww * 0.45]
                C += [shade(col, luz * 1.18), shade(col, luz * 0.82), shade(col, luz * 1.18)]
            V.append(p3)
            C.append(mix(col, lin(0x7a3b22), 0.7))
            F = [(0, 1, 4, 3), (1, 2, 5, 4), (3, 4, 7, 6), (4, 5, 8, 7), (6, 7, 9), (7, 8, 9)]
            _suave(acc, V, F, C, M)
        k += 1


def mata_seca(A, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Matojo de hierba seca de ~0,35 m."""
    rng = random.Random(f'mata:{seed}')
    M, acc = _M(x, y, z, rot, escala), A['planta']
    base = lin(rng.choice(GRASS))
    for i in range(26):
        a = TAU * i / 26 * 5 + rng.uniform(-0.3, 0.3)
        o = Vector((math.cos(a), math.sin(a), 0))
        s = Vector((-math.sin(a), math.cos(a), 0))
        r = rng.uniform(0, 0.08)
        h = rng.uniform(0.22, 0.42) * (1 - r * 3)
        fuera = rng.uniform(0.2, 0.75)
        p0 = o * r + Z * -0.05
        p1 = o * (r + h * fuera * 0.35) + Z * h * 0.65
        p2 = o * (r + h * fuera) + Z * h
        col = jit(rng, base, 0.15)
        V = [p0 - s * 0.022, p0 + s * 0.022, p1 + s * 0.014, p1 - s * 0.014, p2]
        C = [shade(col, 0.45), shade(col, 0.45), col, col, shade(col, 1.2)]
        _suave(acc, V, [(0, 1, 2, 3), (3, 2, 4)], C, M)


# ---------- rocas ----------
def _roca(acc, M, rng, sx, sy, sz, color, z0):
    """Peñasco facetado: 7 caras, chaflán arriba y abajo y tapa inclinada."""
    n = 7
    ang = [TAU * (k + rng.uniform(-0.22, 0.22)) / n for k in range(n)]
    rad = [rng.uniform(0.82, 1.12) for _ in range(n)]
    tx, ty = rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18)
    V = []
    for k_r, zz in ((0.82, -0.08), (1.0, sz * 0.28), (0.93, sz * 0.74), (0.66, sz)):
        for a, r in zip(ang, rad):
            r = r * k_r * rng.uniform(0.93, 1.07)
            px, py = math.cos(a) * r * sx / 2, math.sin(a) * r * sy / 2
            V.append((px, py, zz + (max(zz, 0) / sz) * (px * tx + py * ty) + (rng.uniform(-0.05, 0.05) * sz if zz > 0 else 0)))
    F = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(3) for k in range(n)]
    V.append((0, 0, sz * 1.04))
    F += [(3 * n + k, 3 * n + (k + 1) % n, 4 * n) for k in range(n)]
    W = [M @ Vector(v) for v in V]
    for f in F:
        pts = [W[k] for k in f]
        nz = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized().z
        c = shade(color, 1.12 if nz > 0.75 else jit(rng, (1, 1, 1, 1), 0.07)[0])
        acc.face(pts, _ao(c, z0, sz * 0.7 * M.to_scale().z, 0.55)(pts))


def piedra(A, x, y, z, rot=0.0, escala=1.0, variante=0, seed=0):
    """Roca rojiza. variante 0: bloque (0,55 m); 1: laja plana (0,7 m); 2: canto alto (0,4 m)."""
    rng = random.Random(f'piedra{variante}:{seed}')
    sx, sy, sz = ((0.55, 0.46, 0.34), (0.7, 0.52, 0.19), (0.4, 0.36, 0.42))[variante % 3]
    _roca(A['roca'], _M(x, y, z, rot, escala), rng, sx, sy, sz, lin(rng.choice(ROCK)), z)


def grupo_piedras(A, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Un peñasco con piedras menores arrimadas (~1,1 m)."""
    rng = random.Random(f'grupo:{seed}')
    M = _M(x, y, z, rot, escala)
    for px, py, v, k in ((0, 0, 0, 1.15), (0.42, -0.08, 2, 0.75), (-0.36, -0.2, 1, 0.55), (0.18, -0.34, 2, 0.34), (-0.12, 0.34, 0, 0.6)):
        q = M @ Vector((px, py, 0))
        piedra(A, q.x, q.y, q.z, rot + rng.uniform(0, TAU), escala * k, v, seed * 7 + int(k * 100))


# ---------- farol ----------
def farol(A, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Poste de 1,9 m con pie de piedra, brazo hacia +x, tornapunta y farolillo. Devuelve el centro de la luz (mundo)."""
    rng = random.Random(f'farol:{seed}')
    M = _M(x, y, z, rot, escala)
    W, I = A['madera'], A['hierro']
    for sx, sz, z_ in ((0.36, 0.22, -0.07), (0.26, 0.18, 0.145)):
        v, f = kit.stone(rng, sx, sx, sz, 0.045, 0.01)
        _poly(A['piedra'], v, f, M @ TRS((0, 0, z_), rng.uniform(-0.05, 0.05)), lin(rng.choice(STONE)), z, 0.3)
    _tabla(W, M, (0, 0, 0.3), (0, 0, 1.86), 0.14, 0.14, rng, b_=0.022, up=Y, z0=z + 0.3)
    _tabla(W, M, (0, 0, 1.855), (0, 0, 1.9), 0.18, 0.18, rng, WOOD_DARK, 0.018, Y)
    _tabla(W, M, (-0.13, 0, 1.74), (0.6, 0, 1.74), 0.085, 0.1, rng, b_=0.015)
    _tabla(W, M, (0.04, 0, 1.38), (0.34, 0, 1.71), 0.06, 0.065, rng, b_=0.01, up=Y)
    for zz in (0.36, 1.62):
        _tabla(I, M, (0, 0, zz), (0, 0, zz + 0.05), 0.158, 0.158, rng, IRON, 0.006, Y)
    cx = 0.47
    hierro = lin(IRON)

    def lat(acc, prof, col, n=4):
        v, f = kit.lathe(n, prof, math.pi / 4)
        _poly(acc, v, f, M @ TRS((cx, 0, 0)), col, z - 1, 0.1)

    v, f = kit.tube([(cx, 0, 1.695), (cx, 0, 1.56)], 0.012, 5)
    _poly(I, v, f, M, hierro, z - 1, 0.1)
    lat(I, [(0, 1.475), (0.165, 1.475), (0.15, 1.5), (0.045, 1.56), (0, 1.575)], hierro)
    lat(A['lamp_glow'], [(0, 1.245), (0.082, 1.245), (0.112, 1.482), (0, 1.482)], lin(0xffd98a))
    lat(I, [(0, 1.19), (0.075, 1.2), (0.125, 1.23), (0.122, 1.258), (0, 1.258)], hierro)
    for k in range(4):
        c, s = math.cos(math.pi / 4 + k * math.pi / 2), math.sin(math.pi / 4 + k * math.pi / 2)
        _tabla(I, M, (cx + c * 0.089, s * 0.089, 1.245), (cx + c * 0.119, s * 0.119, 1.485), 0.018, 0.018, rng, IRON, 0, (c, s, 0), z - 1)
    return M @ Vector((cx, 0, 1.36))


# ---------- torre vigía ----------
def torre_vigia(A, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Torre de ~3,1 m: patas inclinadas, aspas en X, plataforma con barandilla, tejado a un agua y escalera en -y."""
    rng = random.Random(f'torre:{seed}')
    M = _M(x, y, z, rot, escala)
    W = A['madera']

    def T(a, b, w, t, color=None, b_=0.0, up=Z):
        _tabla(W, M, a, b, w, t, rng, color, b_, up, z, 0.7)

    zp = 1.78  # cara inferior de las vigas de la plataforma
    half = lambda h: 0.66 - 0.18 * h / zp
    for sx in (-1, 1):
        for sy in (-1, 1):
            T((sx * half(-0.08), sy * half(-0.08), -0.08), (sx * half(zp), sy * half(zp), zp + 0.02), 0.13, 0.13, b_=0.018, up=Y)
    for k in range(4):
        R = Matrix.Rotation(k * math.pi / 2, 3, 'Z')
        P = lambda s, h, o: R @ Vector((s * half(h), -half(h) - o, h))
        nrm = R @ Vector((0, -1, 0))
        for h0, h1 in ((0.16, 0.94), (0.98, 1.72)):
            T(P(-1, h0, 0.078), P(1, h1, 0.078), 0.065, 0.028, WOOD_DARK, up=nrm)
            T(P(1, h0, 0.108), P(-1, h1, 0.108), 0.065, 0.028, WOOD_DARK, up=nrm)
        T(R @ Vector((-half(0.96) - 0.07, -half(0.96), 0.96)), R @ Vector((half(0.96) + 0.07, -half(0.96), 0.96)), 0.07, 0.07 + 0.004 * (k % 2), up=Z)
    # vigas y tablero
    for s in (-1, 1):
        T((-0.66, s * 0.48, zp + 0.055), (0.66, s * 0.48, zp + 0.055), 0.11, 0.11, WOOD_DARK, 0.014)
        T((s * 0.48, -0.62, zp + 0.045), (s * 0.48, 0.62, zp + 0.045), 0.1, 0.09, WOOD_DARK)
    for i in range(8):
        px = -0.60 + i * 0.1714
        T((px, -0.68 + rng.uniform(-0.02, 0.02), zp + 0.135), (px, 0.68 + rng.uniform(-0.02, 0.02), zp + 0.135), 0.158, 0.055, b_=0.01)
    zs = zp + 0.16  # suelo
    for sx in (-1, 1):
        for sy in (-1, 1):
            alto = 2.99 if sy < 0 else 2.76
            T((sx * 0.55, sy * 0.57, zs - 0.01), (sx * 0.55, sy * 0.57, alto), 0.095, 0.095, b_=0.014, up=Y)
    for h, t in ((zs + 0.46, 0.065), (zs + 0.22, 0.04)):
        T((-0.53, 0.57, h), (0.53, 0.57, h), t, 0.05)
        for s in (-1, 1):
            T((s * 0.55, -0.55, h), (s * 0.55, 0.55, h), t, 0.05)
            T((s * 0.54, -0.57, h), (s * 0.23, -0.57, h), t, 0.05)  # hueco de la escalera
    for s in (-1, 1):  # montantes a los lados de la escalera
        T((s * 0.27, -0.57, zs - 0.01), (s * 0.27, -0.57, zs + 0.5), 0.065, 0.065, up=Y)
    for i in range(7):
        px = -0.42 + i * 0.14
        T((px, 0.57, zs - 0.01), (px, 0.57, zs + 0.45), 0.045, 0.03, up=Y)
    for s in (-1, 1):
        for py in (-0.29, 0.0, 0.29):
            T((s * 0.55, py, zs - 0.01), (s * 0.55, py, zs + 0.45), 0.045, 0.03, up=X)
    # tejado: dos correas y tablas a lo largo de la caída
    zr = lambda py: 2.875 - py / 0.57 * 0.115
    for sy in (-1, 1):
        T((-0.68, sy * 0.57, zr(sy * 0.57) + 0.02), (0.68, sy * 0.57, zr(sy * 0.57) + 0.02), 0.08, 0.075, WOOD_DARK, 0.01)
    for i in range(8):
        px = -0.63 + i * 0.18
        a, b = -0.8 + rng.uniform(-0.03, 0.02), 0.78 + rng.uniform(-0.02, 0.03)
        dz = 0.08 + rng.uniform(0, 0.006)
        T((px, a, zr(a) + dz), (px, b, zr(b) + dz), 0.166, 0.045, b_=0.01)
    # escalera
    pie, cab = Vector((0, -1.12, -0.06)), Vector((0, -0.72, zs + 0.14))
    for s in (-1, 1):
        T(pie + X * s * 0.2, cab + X * s * 0.2, 0.06, 0.075, b_=0.01, up=Y)
    for i in range(1, 9):
        p = pie.lerp(cab, i / 8.8)
        T(p - X * 0.24, p + X * 0.24, 0.05, 0.035, b_=0.0)


# ---------- molino ----------
def molino_viento(A, rotor, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Molino de ~3,1 m. La torre y la cola van a A; las aspas, al Acc `rotor` (material M['madera']), en coordenadas de
    mundo. Devuelve (punto del eje, dirección unitaria del eje hacia el frente): rotor.build(nombre, mat, origin=eje)."""
    rng = random.Random(f'molino:{seed}')
    M = _M(x, y, z, rot, escala)
    W, I = A['madera'], A['hierro']

    def T(a, b, w, t, color=None, b_=0.0, up=Z, acc=W):
        _tabla(acc, M, a, b, w, t, rng, color, b_, up, z, 0.7)

    top = 2.26
    half = lambda h: 0.56 - 0.40 * h / top
    for sx in (-1, 1):
        for sy in (-1, 1):
            T((sx * half(-0.08), sy * half(-0.08), -0.08), (sx * half(top), sy * half(top), top), 0.095, 0.095, b_=0.014, up=Y)
    niveles = (0.12, 0.86, 1.52, 2.1)
    for k in range(4):
        R = Matrix.Rotation(k * math.pi / 2, 3, 'Z')
        P = lambda s, h, o: R @ Vector((s * half(h), -half(h) - o, h))
        nrm = R @ Vector((0, -1, 0))
        for h0, h1 in zip(niveles, niveles[1:]):
            T(P(-1, h0 + 0.04, 0.056), P(1, h1 - 0.04, 0.056), 0.045, 0.022, WOOD_DARK, up=nrm)
            T(P(1, h0 + 0.04, 0.08), P(-1, h1 - 0.04, 0.08), 0.045, 0.022, WOOD_DARK, up=nrm)
        for h in niveles[1:]:
            a = half(h) + 0.05
            T(R @ Vector((-a, -half(h), h)), R @ Vector((a, -half(h), h)), 0.05, 0.055 + 0.004 * (k % 2))
    T((0, 0, top - 0.02), (0, 0, top + 0.07), 0.44, 0.44, WOOD_DARK, 0.015, Y)
    hz = 2.46
    T((0, 0, top + 0.06), (0, 0, hz + 0.02), 0.11, 0.11, IRON, 0.012, Y, I)
    T((0, 0.14, hz), (0, -0.36, hz), 0.1, 0.1, IRON, 0.014, Z, I)
    # cola: brazo, tirante y veleta
    T((0, 0.1, hz), (0, 1.0, hz + 0.02), 0.04, 0.05, WOOD_DARK)
    T((0, 0.02, hz - 0.2), (0, 0.62, hz), 0.025, 0.025, WOOD_DARK)
    cola = [(0.62, -0.09), (1.14, -0.25), (1.06, 0.02), (1.14, 0.29), (0.62, 0.13)]
    for (z_a, z_b), tono in zip(((-0.26, -0.074), (-0.064, 0.102), (0.112, 0.30)), (0xb89c78, 0xa3855f, 0xc4aa86)):
        tabla = _recorta(_recorta(cola, z_a, 1), z_b, -1)
        n, ou, col = len(tabla), rng.random(), jit(rng, lin(tono), 0.06)
        v = [(sx, py, hz + pz) for sx in (-0.036, 0.036) for py, pz in tabla]
        f = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))] + [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
        for cara in f:  # veta a lo largo de la cola
            W.face([M @ Vector(v[k]) for k in cara], col, [((v[k][2] + v[k][0]) / W.rep + ou, v[k][1] / W.rep + ou) for k in cara])
    for sx in (-1, 1):  # listones que cosen las tablas
        T((sx * 0.046, 0.74, hz - 0.13), (sx * 0.046, 0.74, hz + 0.17), 0.06, 0.022, WOOD_DARK, up=X)
    # rotor: plano y = -0,44, simétrico alrededor del eje
    c = Vector((0, -0.44, hz))
    Rm = M.to_3x3()

    def R_(acc_v, faces, col):
        _poly(rotor, acc_v, faces, M, col, z - 1, 0.1)

    for radio, grueso in ((0.60, 0.016), (0.31, 0.014)):
        N = 28
        path = [c + Vector((math.cos(TAU * k / N), 0, math.sin(TAU * k / N))) * radio for k in range(N)]
        v, F = [], []
        for k, p in enumerate(path):
            o = (p - c).normalized()
            v += [p + o * grueso, p + Y * grueso, p - o * grueso, p - Y * grueso]
        for k in range(N):
            j = (k + 1) % N
            F += [(k * 4 + i, j * 4 + i, j * 4 + (i + 1) % 4, k * 4 + (i + 1) % 4) for i in range(4)]
        R_(v, F, lin(0x8a745c))
    palas = 14
    for k in range(palas):
        a = TAU * k / palas
        o = Vector((math.cos(a), 0, math.sin(a)))
        s = Vector((-math.sin(a), 0, math.cos(a)))
        _tabla(rotor, M, c + o * 0.06, c + o * 0.31, 0.022, 0.022, rng, WOOD_DARK, 0, Y, z - 1)
        # pala trapecial con paso: tabla clara y gastada, cada una con su tono; veta a lo largo y más sucia junto al buje
        v, uv, ks = [], [], []
        ou, ov = rng.random(), rng.random()
        for dy in (-0.006, 0.006):
            for r, w in ((0.2, 0.033), (0.67, 0.105)):
                for lado in (-1, 1):
                    v.append(M @ (c + o * r + s * lado * w + Y * (lado * w * 0.32 + dy - 0.028)))
                    uv.append(((lado * w + dy * 4) / rotor.rep * 2.5 + ou, r / rotor.rep + ov))
                    ks.append(0.68 if r < 0.4 else 1.06)
        col = jit(rng, lin((0xd9c29c, 0xbfa47f, 0xcdbb9e, 0xa98d6b, 0xe0ccaa)[k * 3 % 5]), 0.07)
        for cara in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
            rotor.face([v[i] for i in cara], [shade(col, ks[i]) for i in cara], [uv[i] for i in cara])
    v, f = kit.lathe(10, [(0, -0.09), (0.1, -0.07), (0.1, 0.05), (0, 0.11)])
    buje = [c + Vector((px, -pz, py)) for px, py, pz in v]
    R_(buje, f, lin(0x6b5844))
    eje = M @ c
    return eje, (Rm @ Vector((0, -1, 0))).normalized()


# ---------- vestido ----------
def caja(A, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Cajón de tablas de 0,45 m."""
    rng = random.Random(f'caja:{seed}')
    M = _M(x, y, z, rot, escala)
    W, h, l = A['madera'], 0.21, 0.45

    def T(a, b, w, t, color=None, b_=0.008, up=Z):
        _tabla(W, M, a, b, w, t, rng, color, b_, up, z, 0.35)

    for k in range(4):
        R = Matrix.Rotation(k * math.pi / 2, 3, 'Z')
        n = R @ Vector((0, -1, 0))
        for i in range(3):
            T(R @ Vector((-h, -h, 0.035 + i * 0.14)), R @ Vector((h, -h, 0.035 + i * 0.14)), 0.128, 0.03, up=n)
        T(R @ Vector((h, -h, -0.05)), R @ Vector((h, -h, l - 0.02)), 0.066, 0.066, WOOD_DARK, up=n)
    v, f = kit.box8([(px, py, pz) for pz in (-0.03, l - 0.06) for px, py in ((-0.19, -0.19), (0.19, -0.19), (0.19, 0.19), (-0.19, 0.19))])
    _poly(W, v, f, M, shade(lin(WOOD_DARK), 0.6), z, 0.3)  # alma en sombra: cierra las juntas
    for i in range(3):
        T((-0.22, -0.14 + i * 0.14, l - 0.02), (0.22, -0.14 + i * 0.14, l - 0.02), 0.132, 0.032)


def barril(A, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Barril pequeño de duelas, 0,5 m, con dos aros."""
    rng = random.Random(f'barril:{seed}')
    M = _M(x, y, z, rot, escala)
    W, n = A['madera'], 12
    prof = [(0.15, -0.05), (0.19, 0.12), (0.19, 0.3), (0.15, 0.47)]
    for k in range(n):
        a0, a1 = TAU * k / n, TAU * (k + 0.93) / n
        col = jit(rng, lin(rng.choice(WOOD)), 0.14)
        ou = rng.random()
        for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
            pts = [M @ Vector((r * math.cos(a), r * math.sin(a), h)) for r, h, a in ((r0, z0, a0), (r0, z0, a1), (r1, z1, a1), (r1, z1, a0))]
            W.face(pts, _ao(col, z, 0.35, 0.5)(pts), [(ou, z0 / W.rep), (ou + 0.12, z0 / W.rep), (ou + 0.12, z1 / W.rep), (ou, z1 / W.rep)])
    v, f = kit.lathe(n, [(0.15, 0.435), (0, 0.435)])
    _poly(W, v, f, M, lin(WOOD_DARK), z - 1, 0.1)
    # interior en sombra: cierra las juntas entre duelas
    v, f = kit.lathe(n, [(r - 0.012, h) for r, h in prof])
    _poly(W, v, f, M, shade(lin(WOOD_DARK), 0.5), z - 1, 0.1)
    for h, r in ((0.08, 0.186), (0.34, 0.19)):
        v, f = kit.lathe(n, [(r - 0.012, h - 0.004), (r + 0.01, h), (r + 0.01, h + 0.035), (r - 0.012, h + 0.039)])
        _poly(A['hierro'], v, f, M, lin(IRON), z, 0.2)


def travesanos(A, x, y, z, rot=0.0, escala=1.0, largo=1.4, seed=0):
    """Pila de maderos: tres abajo y dos encima."""
    rng = random.Random(f'travesanos:{seed}')
    M = _M(x, y, z, rot, escala)
    for py, pz in ((-0.14, 0.02), (0.0, 0.02), (0.14, 0.02), (-0.07, 0.126), (0.07, 0.126)):
        d, g = rng.uniform(-0.08, 0.08), rng.uniform(-0.015, 0.015)
        _tabla(A['madera'], M, (-largo / 2 + d, py + g, pz), (largo / 2 + d, py - g, pz), 0.125, 0.105, rng, None, 0.018, Z, z, 0.2)


def carro_o_caja(A, x, y, z, rot=0.0, escala=1.0, variante=0, seed=0):
    """Grupo para vestir. variante 0: cajas y barril; 1: barriles; 2: maderos y caja."""
    M = _M(x, y, z, rot, escala)
    grupo = (((caja, 0, 0, 0.12), (caja, 0.5, 0.05, -0.3), (barril, -0.45, -0.05, 0)),
             ((barril, 0, 0, 0), (barril, 0.42, 0.08, 1.0), (barril, 0.18, 0.38, 2.0)),
             ((travesanos, 0, 0, 0.1), (caja, 0.95, 0.05, 0.4)))[variante % 3]
    for i, (fn, px, py, r) in enumerate(grupo):
        q = M @ Vector((px, py, 0))
        fn(A, q.x, q.y, q.z, rot=rot + r, escala=escala, seed=seed * 5 + i)


def cartel_madera(A, x, y, z, rot=0.0, escala=1.0, seed=0):
    """Señal de la salida: poste y dos tablas terminadas en flecha hacia +x."""
    rng = random.Random(f'cartel:{seed}')
    M = _M(x, y, z, rot, escala)
    W = A['madera']
    _tabla(W, M, (0, 0, -0.08), (0, 0, 0.86), 0.09, 0.09, rng, WOOD_DARK, 0.014, Y, z, 0.4)
    for zz, punta in ((0.55, 0.36), (0.705, 0.4)):
        col = jit(rng, lin(0xc8853c), 0.08)
        sil = [(-0.3, -0.068), (punta - 0.09, -0.068), (punta, 0), (punta - 0.09, 0.068), (-0.3, 0.068), (-0.27, 0.0)]
        n = len(sil)
        v = [(px, py, zz + pz) for py in (-0.085, -0.04) for px, pz in sil]
        f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(k, n + k, n + (k + 1) % n, (k + 1) % n) for k in range(n)]
        V = [M @ Vector(p) for p in v]
        for face in f:
            pts = [V[k] for k in face]
            W.face(pts, [col] * len(pts), [(v[k][2] / W.rep, v[k][0] / W.rep) for k in face])
        for px in (-0.035, 0.035):
            _tabla(A['hierro'], M, (px, -0.082, zz), (px, -0.096, zz), 0.022, 0.022, rng, IRON, 0, Z, z - 1)


# ---------- prueba ----------
def _prueba(salida):
    salida = os.path.abspath(salida)
    base, ext = os.path.splitext(salida)
    kit.reset('props', os.path.join(os.path.dirname(salida), 'tex'))
    M = materiales()
    tabla = {}
    rotor = Acc()

    def poner(nombre, fn, x, y, presupuesto=None, **kw):
        A = acumuladores()
        extra = Acc()
        if fn is molino_viento:
            eje, d = fn(A, extra, x, y, 0.0, **kw)
            extra.build('rotor', M['madera'], origin=eje)
        else:
            fn(A, x, y, 0.0, **kw)
        V = [v for a in [*A.values(), extra] for v in a.v]
        tris = sum(a.tris() for a in [*A.values(), extra])
        lo = [min(v[i] for v in V) for i in range(3)]
        hi = [max(v[i] for v in V) for i in range(3)]
        tabla[nombre] = (tris, [round(hi[i] - lo[i], 2) for i in range(3)], round(lo[2], 3))
        if presupuesto:
            assert tris <= presupuesto, (nombre, tris, presupuesto)
        assert -0.11 <= lo[2] <= -0.04, (nombre, 'base', lo[2])
        volcar(A, M, nombre)

    # fila delantera: plantas y piedras; fila trasera: lo grande
    for i in range(3):
        poner(f'saguaro{i}', saguaro, -4.6 + i * 1.2, 0.3, 900, variante=i)
    poner('nopal', nopal, -1.0, -0.2, 500)
    poner('agave', agave, 0.0, -0.4, 250)
    poner('mata', mata_seca, 0.75, -0.6, 80)
    for i in range(3):
        poner(f'piedra{i}', piedra, 1.5 + i * 0.8, -0.5, 150, variante=i)
    poner('grupo', grupo_piedras, 4.5, -0.3)
    poner('farol', farol, -4.6, 2.7, 700)
    poner('torre', torre_vigia, -2.4, 3.0, 2500, rot=0.45)
    poner('molino', molino_viento, 0.1, 3.0, 3000, rot=0.35)
    poner('cartel', cartel_madera, 1.7, 2.2)
    for i in range(3):
        poner(f'atrezo{i}', carro_o_caja, 2.8 + i * 1.3 + (0.3 if i == 2 else 0), 2.6, variante=i)
    print('TABLA (tris, tamaño x y z, z mínima)')
    for k, v in tabla.items():
        print('  ', k, v)

    # suelo, franja de pista de 2,6 m y bola de 0,26 m para la escala
    suelo = Acc()
    suelo.face([(-9, -5, 0), (9, -5, 0), (9, 9, 0), (-9, 9, 0)], lin(0xd07a48))
    suelo.build('suelo', kit.mat_pbr('suelo', 0.95))
    pista = Acc()
    pista.face([(-4, -3.9, 0.01), (4, -3.9, 0.01), (4, -1.3, 0.01), (-4, -1.3, 0.01)], lin(0x4f8c34))
    pista.build('pista', kit.mat_pbr('pista', 0.95))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.13, location=(0.9, -1.8, 0.14))
    bola = bpy.data.materials.new('bola')
    bola.use_nodes = True
    bola.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.9, 0.9, 0.9, 1)
    bpy.context.object.data.materials.append(bola)

    sc = bpy.context.scene
    for motor in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try:
            sc.render.engine = motor
            break
        except TypeError:
            pass
    sol = bpy.data.objects.new('sol', bpy.data.lights.new('sol', 'SUN'))
    sol.data.energy, sol.data.color, sol.data.angle = 3.6, (1.0, 0.86, 0.66), 0.03
    sol.rotation_euler = (math.radians(48), 0, math.radians(-38))
    sc.collection.objects.link(sol)
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.72, 0.55, 0.52, 1)
    bg.inputs['Strength'].default_value = 0.75
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam

    def foto(ruta, mira, dist, lente, w_, h_, elev=32, az=0):
        e, a = math.radians(elev), math.radians(az)
        d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        cam.location = Vector(mira) + d * dist
        cam.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        cam.data.lens = lente
        sc.render.resolution_x, sc.render.resolution_y = w_, h_
        sc.render.filepath = ruta
        bpy.ops.render.render(write_still=True)

    foto(salida, (0, 0.8, 0.8), 17, 55, 1800, 1000)
    foto(base + '_plantas' + ext, (-2.3, 0, 0.8), 7.5, 60, 1500, 900, 24)
    foto(base + '_suelo' + ext, (2.2, -0.4, 0.2), 6, 60, 1500, 800, 30)
    foto(base + '_torres' + ext, (-1.6, 2.9, 1.4), 9, 60, 1500, 1100, 25)
    foto(base + '_atrezo' + ext, (3.6, 2.5, 0.4), 7.5, 60, 1500, 800, 30)
    foto(base + '_farol' + ext, (-4.3, 2.7, 1.05), 4.6, 70, 900, 1100, 14, 18)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    _prueba(args[0] if args else 'props.png')
