"""La Galaxia Arcoíris: una sola cinta de vidrio esmaltado que flota en el espacio y se enrosca hasta el hoyo.

    blender -b -P build_galaxia.py -- [--glb x.glb] [--blend x.blend] [--tmp dir] [--python python]

La geometría sale de malla.py (layout.json + groundHeight del motor); aquí van las texturas, los barridos y el decorado.
Rampas, looping, aceleradores, setas, cometa y meteorito que se mueven, arena, copa y bandera son del motor.
Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
"""
import argparse
import hashlib
import json
import math
import os
import random
import struct
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
for d in ('espacio', 'islas', 'galaxia'):
    sys.path.insert(0, os.path.join(HERE, '..', d))
import cosmos  # noqa: E402
import kit  # noqa: E402
import texturas as tx  # noqa: E402
from kit import TAU, Acc, beam, gem, lathe, lin, tube  # noqa: E402

LIBRE = 4.5       # a menos de esto del contorno...
TOPE = 0.55       # ...nada sube más de esto sobre el suelo más cercano (taparía la cámara)
MAX_TRIS, MAX_BYTES = 150_000, 4 * 1024 * 1024
# sol del cielo (Blender). El del tema es (0.4, 0.48, 0.78): con él el gigante saldría casi todo en sombra desde la salida,
# así que los astros se hornean con la misma luz de arriba y de la izquierda, pero algo más de frente
SOL = np.array(Vector((-0.42, 0.62, 0.66)).normalized())
BLANCO, NERVIO = (1, 1, 1, 1), lin(0x7E88C4)
LATON, METAL, CLARO = lin(tx.LATON), lin(0x4A5280), lin(0xE9E4F5)


# ---------- ayudas ----------
def pon(acc, malla, col=BLANCO, M=None, uv=None, suave=0.0):
    """Mete (vértices, caras) en el acumulador. uv: función del vértice local; suave: ángulo máximo (grados) que se alisa."""
    V, F = malla
    V = [Vector(v) for v in V]
    W = [M @ v for v in V] if M is not None else V
    N = []
    for f in F:
        n = Vector()
        for i in range(1, len(f) - 1):
            n += (W[f[i]] - W[f[0]]).cross(W[f[i + 1]] - W[f[0]])
        N.append(n)
    toca = {}
    if suave:
        for k, f in enumerate(F):
            for i in f:
                toca.setdefault(tuple(round(c, 4) for c in W[i]), []).append(k)
    lim = math.cos(math.radians(suave))
    for k, f in enumerate(F):
        if N[k].length < 1e-10:
            continue
        n = N[k].normalized()
        nn = None
        if suave:
            nn = []
            for i in f:
                s = sum((N[j] for j in toca[tuple(round(c, 4) for c in W[i])] if N[j].length > 1e-10 and N[j].normalized().dot(n) > lim), Vector())
                nn.append(s.normalized())
        acc.face([W[i] for i in f], col(V[f[0]]) if callable(col) else col, [uv(V[i]) for i in f] if uv else None, nn)


def luz(i):
    """UV del centro de una casilla de la paleta de luces."""
    u = (i + 0.5) / len(tx.LUCES)
    return lambda v: (u, 0.5)


def tinte(i, lo, hi, eje=2):
    """UV de la paleta del cristal: columna i, de la raíz (lo) a la punta (hi)."""
    return lambda v: ((i % 8 + 0.35 + 0.3 * ((v.x + v.y) % 1)) / 8, max(0.02, min(0.98, (v[eje] - lo) / (hi - lo))))


def esfera(n, m, r=1.0):
    return lathe(n, [(r * math.cos(a), r * math.sin(a)) for a in (math.pi * (k / m - 0.5) for k in range(m + 1))])


def hacia(d, p=(0, 0, 0), giro=0.0):
    """Matriz que lleva la Z local a la dirección d."""
    return Matrix.Translation(Vector(p)) @ Vector(d).to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Rotation(giro, 4, 'Z')


def malla_ob(name, me, padre, loc, esc=1.0, rot=(0, 0, 0), extras=None):
    ob = bpy.data.objects.new(name, me)
    kit.COLL.objects.link(ob)
    ob.parent = padre
    ob.location, ob.rotation_euler = loc, rot
    ob.scale = esc if isinstance(esc, (tuple, list)) else (esc,) * 3
    for k, v in (extras or {}).items():
        ob[k] = v
    return ob


def cuelga(ob, padre):
    """Pasa una pieza ya hecha en coordenadas locales a su pivote."""
    if ob:
        ob.parent = padre
    return ob


# ---------- trazado ----------
class Trazado:
    def __init__(self, d):
        self.d = d
        self.p = [Vector((x, -z, h)) for x, z, h, _, _ in d['puntos']]
        self.n = [Vector((-gx, gz, 1)).normalized() for _, _, _, gx, gz in d['puntos']]
        self.c = np.array([(x, -z) for x, z in d['contorno']])
        self.eje = [(self.p[i], s) for i, s in d['eje']]
        g = d['hoyo']
        self.tee, self.cup = Vector((g['tee'][0], -g['tee'][1], 0)), Vector((g['cup'][0], -g['cup'][1], 0))
        self.lo, self.hi = self.c.min(0), self.c.max(0)

    def lejos(self, x, y):
        """Distancia al contorno (0 dentro)."""
        a, b = self.c, np.roll(self.c, -1, 0)
        e, w = b - a, np.array((x, y)) - a
        t = np.clip((w * e).sum(1) / (e * e).sum(1), 0, 1)
        dist = np.hypot(*(w - e * t[:, None]).T).min()
        cruza = ((a[:, 1] > y) != (b[:, 1] > y)) & (x < (b[:, 0] - a[:, 0]) * (y - a[:, 1]) / np.where(e[:, 1] == 0, 1e-9, e[:, 1]) + a[:, 0])
        return 0.0 if cruza.sum() % 2 else float(dist)

    def techo_cerca(self, x, y):
        """El suelo más alto de los que hay al lado: entre vueltas de la espiral conviven dos niveles."""
        return max([p.z for p, _ in self.eje if math.hypot(p.x - x, p.y - y) < 3], default=self.suelo_cerca(x, y).z)

    def suelo_cerca(self, x, y):
        return min(self.eje, key=lambda q: (q[0].x - x) ** 2 + (q[0].y - y) ** 2)[0]


def suelo(T, capa, acc, uv, dz=0.0, abajo=False):
    for t in T.d['capas'][capa]:
        P = [T.p[i] for i, _, _ in t]
        k = [0, 1, 2]
        if ((P[1] - P[0]).cross(P[2] - P[0]).z > 0) == abajo:
            k = [0, 2, 1]
        N = [-T.n[t[i][0]] if abajo else T.n[t[i][0]] for i in k]
        acc.face([P[i] + Vector((0, 0, dz)) for i in k], BLANCO if not abajo else METAL, [uv(t[i][1], t[i][2]) for i in k], N)


def barrido(T, fila, perfil, tapas=True):
    """Barre un perfil [(hacia dentro, alto)] por un camino. tramos: (acumulador, color, uv fija o None) por lado."""
    pts, tramos = perfil
    R = []
    for i, ref, nx, nz, k, liso, d in fila:
        R.append((T.p[i], T.p[ref].z, Vector((nx, -nz, 0)), k, liso, d))

    def q(r, o, z):
        return Vector((r[0].x, r[0].y, 0)) + r[2] * (o * r[3]) + Vector((0, 0, r[1] + z))
    nor = [Vector((b[1] - a[1], a[0] - b[0])).normalized() for a, b in zip(pts, pts[1:])]
    largo = 0.0
    for j, (acc, col, uvf) in enumerate(tramos):
        (o0, z0), (o1, z1) = pts[j], pts[j + 1]
        l = math.hypot(o1 - o0, z1 - z0)
        ej = []                                       # normal del perfil en cada extremo; lisa con el lado vecino si dobla poco
        for v in (j - 1, j + 1):
            mia = nor[j]
            if 0 <= v < len(tramos) and tramos[v][:2] == tramos[j][:2] and not uvf and mia.dot(nor[v]) > 0.6:
                mia = (mia + nor[v]).normalized()
            ej.append(mia)
        for a, b in zip(R, R[1:]):
            P = [q(a, o0, z0), q(b, o0, z0), q(b, o1, z1), q(a, o1, z1)]
            cara = (P[1] - P[0]).cross(P[2] - P[0])
            if cara.length < 1e-9:
                continue
            # normal de cada extremo: lisa si el camino no dobla en seco
            tan = b[0] - a[0]
            m = Vector((-tan.y, tan.x, 0)).normalized()
            m = m if m.dot(a[2] + b[2]) > 0 else -m
            na, nb = (a[2] if a[4] else m), (b[2] if b[4] else m)
            NA, NB, NC, ND = (n * e.x + Vector((0, 0, e.y)) for n, e in ((na, ej[0]), (nb, ej[0]), (nb, ej[1]), (na, ej[1])))
            k = acc.rep
            U = [uvf] * 4 if uvf else [(a[5] / k, largo / k), (b[5] / k, largo / k), (b[5] / k, (largo + l) / k), (a[5] / k, (largo + l) / k)]
            N = [NA, NB, NC, ND]
            if cara.dot(NA + ND) < 0:
                P, U, N = P[::-1], U[::-1], N[::-1]
            acc.face(P, col, U, N)
        largo += l
    if tapas:
        acc, col, _ = tramos[0]
        for r, otro in ((R[0], R[1]), (R[-1], R[-2])):
            P = [q(r, o, z) for o, z in pts]
            ntapa = sum(((P[i] - P[0]).cross(P[i + 1] - P[0]) for i in range(1, len(P) - 1)), Vector())
            if ntapa.dot(r[0] - otro[0]) < 0:
                P = P[::-1]
            acc.face(P, col, [(0.1 * i, 0.1 * (i % 2)) for i in range(len(P))])


# ---------- materiales ----------
def mat_suelo(nombre, img, nrm, rugoso, brillo, k=1.0, metal=0.0):
    """Vidrio esmaltado: textura con mapa de normales y un poco de luz propia con la misma textura."""
    m, nt, b = kit._bsdf(nombre)
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if brillo:
        nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = brillo
    if nrm:
        nrm.colorspace_settings.name = 'Non-Color'
        tn = nt.nodes.new('ShaderNodeTexImage')
        tn.image = nrm
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = k
        nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = rugoso
    b.inputs['Metallic'].default_value = metal
    m.use_backface_culling = True
    return m


def materiales(d):
    ci, cn = tx.cinta(d['hw'], d['banda'], d['repite'])
    fi, fn = tx.faldon()
    mi, mn = tx.metal()
    ri, rn = tx.roca()
    return {
        'cinta': mat_suelo('gal_cinta', ci, cn, 0.62, 0.14, 0.8),
        'faldon': mat_suelo('gal_faldon', fi, fn, 0.55, 0.16),
        'aviso': mat_suelo('gal_aviso', tx.aviso(), None, 0.5, 0.45),
        'laton': mat_suelo('gal_laton', tx.laton(), None, 0.32, 0.07, metal=0.35),
        'metal': kit.mat_pbr('gal_metal', 0.44, mi, mn, metal=0.20, emit=0.20, emit_color=0x2A2F6A),
        'roca': mat_suelo('gal_roca', ri, rn, 0.92, 0.05),
        'luz': cosmos.mat_glow('gal_luz', tx.luces(), 1.5, closest=True),
        'cristal': mat_suelo('gal_cristal', tx.cristal(), None, 0.10, 0.50),
        'haz': cosmos.mat_glow('gal_haz', tx.haz(), 1.0, alpha=True, double=True),
        'cola': cosmos.mat_glow('gal_cola', tx.cola(), 1.2, alpha=True, double=True),
        'manta': cosmos.mat_glow('gal_manta', tx.manta(), 1.3, alpha=True, double=True),
    }


# ---------- la cinta ----------
def pista(T, M, A):
    hw, rep = T.d['hw'], T.d['repite']

    def uv(lado, s):
        return (lado / hw + 1) / 2, s / rep
    for capa, nombre, mat, f in (('cinta', 'floor_cinta', 'cinta', uv), ('nucleo', 'floor_nucleo', 'cinta', uv),
                                 ('faldon', 'floor_faldon', 'faldon', lambda x, z: (x / 1.6, -z / 1.6))):
        a = Acc()
        suelo(T, capa, a, f)
        a.build(nombre, M[mat])
    suelo(T, 'panza', A['metal'], lambda a, b: (a, b), -0.8, True)

    L, H, G = A['laton'], A['metal'], A['luz']
    blanco, cian = luz(0)(0), luz(1)(0)
    # bordillo de latón con la cara interior a 0,15 m del contorno y tira de luz continua arriba. Por fuera no pasa de
    # 0,14 m: entre vueltas de la espiral quedan 0,75 m de vacío y se tienen que leer
    baranda = ([(0.15, -0.02), (0.15, 0.07), (0.138, 0.085), (0.138, 0.235), (0.15, 0.25), (0.15, 0.315), (0.115, 0.35), (0.062, 0.35),
                (0.022, 0.372), (-0.022, 0.372), (-0.062, 0.35), (-0.105, 0.35), (-0.14, 0.315), (-0.14, 0.10),
                (-0.12, 0.08), (-0.12, -0.13), (-0.02, -0.20)],
               [(L, LATON, None), (L, LATON, None), (H, METAL, None), (L, LATON, None), (L, LATON, None), (L, LATON, None), (L, LATON, None),
                (G, BLANCO, blanco), (G, BLANCO, cian), (G, BLANCO, blanco),
                (L, LATON, None), (L, LATON, None), (L, LATON, None), (H, METAL, None), (H, METAL, None), (H, METAL, None)])
    for f in T.d['baranda']:
        barrido(T, f, baranda)
    corta = ([(0.15, -0.02), (0.15, 0.315), (0.115, 0.35), (0.05, 0.35), (0.02, 0.37), (-0.02, 0.37), (-0.05, 0.35), (-0.115, 0.35), (-0.15, 0.315), (-0.15, -0.02)],
             [(L, LATON, None)] * 3 + [(G, BLANCO, blanco), (G, BLANCO, cian), (G, BLANCO, blanco)] + [(L, LATON, None)] * 3)
    for f in T.d['rampas']:
        barrido(T, f, corta)
    # canto de 0,8 m en dos escalones, metido hacia dentro
    canto = ([(0.0, 0.0), (-0.035, -0.015), (-0.035, -0.085), (0.0, -0.11), (0.0, -0.40), (-0.02, -0.415), (-0.02, -0.455), (0.13, -0.49), (0.13, -0.70), (0.21, -0.80)],
             [(L, LATON, None), (L, LATON, None), (H, METAL, None), (H, METAL, None), (L, LATON, None), (L, LATON, None), (H, METAL, None), (H, METAL, None), (H, METAL, None)])
    for f in T.d['canto']:
        barrido(T, f, canto, tapas=False)
    # luces empotradas: apliques blancos arriba y cuentas de color abajo, que siguen el arcoíris
    def chapa(c, t, h):
        z = Vector((0, 0, h))
        L.face([c - t - z, c + t - z, c + t + z, c - t + z], LATON)

    def plaquita(c, t, h, uv):
        z = Vector((0, 0, h))
        G.face([c - t - z, c + t - z, c + t + z, c - t + z], BLANCO, [uv(0)] * 4)
    for k, (i, ref, nx, nz) in enumerate(T.d['luces']):
        n = Vector((-nx, nz, 0))
        p = Vector((T.p[i].x, T.p[i].y, T.p[ref].z))
        t = Vector((-n.y, n.x, 0))
        c = p + n * 0.004 + Vector((0, 0, -0.25))
        chapa(c + n * 0.012, t * 0.125, 0.055)
        plaquita(c + n * 0.024, t * 0.09, 0.025, luz(1 if k % 2 else 0))
        c = p - n * 0.13 + Vector((0, 0, -0.60))
        plaquita(c + n * 0.02, t * 0.23, 0.022, luz(3 + k % 7))
    # aviso en los lados abiertos y filetes de latón entre zonas
    a, f = Acc(0.3), Acc(0.5)
    for fila in T.d['aviso']:
        for p, q in zip(fila, fila[1:]):
            P, U = [], []
            for r, o, v in ((p, 0.0, 0.0), (q, 0.0, 0.0), (q, 0.15, 1.0), (p, 0.15, 1.0)):
                P.append(Vector((T.p[r[0]].x + r[2] * o * r[4], T.p[r[0]].y - r[3] * o * r[4], T.p[r[1]].z + 0.012)))
                U.append((r[6] / 0.6, v))
            if (P[1] - P[0]).cross(P[2] - P[0]).z < 0:
                P, U = P[::-1], U[::-1]
            a.face(P, BLANCO, U, [Vector((0, 0, 1))] * 4)
    for fila in T.d['filete']:
        for p, q in zip(fila, fila[1:]):
            P = [Vector((T.p[r[0]].x + r[2] * o, T.p[r[0]].y - r[3] * o, T.p[r[0]].z + 0.024)) for r, o in ((p, -0.03), (q, -0.03), (q, 0.03), (p, 0.03))]
            f.face(P if (P[1] - P[0]).cross(P[2] - P[0]).z > 0 else P[::-1], LATON, None, [Vector((0, 0, 1))] * 4)
    a.build('nocast_floor_aviso', M['aviso'])
    f.build('nocast_floor_lines', M['laton'])
    # bolardos
    pie = lathe(8, [(0.13, 0.33), (0.13, 0.37), (0.085, 0.395), (0.07, 0.43)])
    vela = lathe(8, [(0.06, 0.42), (0.075, 0.45), (0.06, 0.49), (0.0, 0.505)])
    aro = lathe(8, [(0.09, 0.425), (0.09, 0.44), (0.05, 0.44)])
    for i, ref, nx, nz in T.d['bolardos']:
        B = Matrix.Translation((T.p[i].x, T.p[i].y, T.p[ref].z))
        pon(L, pie, LATON, B, suave=40)
        pon(L, aro, LATON, B, suave=30)
        pon(G, vela, BLANCO, B, uv=luz(1))


def bajos(T, A):
    """Costillas curvas, largueros tubulares y racimos de cristal."""
    H, L, C, G = A['metal'], A['laton'], A['cristal'], A['luz']
    rng = random.Random(4)
    for k, (a, b, c, s) in enumerate(T.d['costillas']):
        a, b, c = T.p[a], T.p[b], T.p[c]
        d = b - a
        d.z = 0
        media = d.length / 2
        u = d.normalized()
        ancho = Vector((-d.y, d.x, 0)).normalized()
        mid = Vector(((a.x + b.x) / 2, (a.y + b.y) / 2, 0))

        def arco(t):
            z = a.z + (b.z - a.z) * (t + 1) / 2 if abs(a.z - b.z) < 0.5 else c.z
            return mid + u * (t * (media + 0.02)) + Vector((0, 0, z - 0.40 - 0.78 * max(0, math.cos(t * math.pi / 2)) ** 0.62))
        N = 10
        pa = [arco(math.sin((i / N - 0.5) * math.pi)) for i in range(N + 1)]
        for p, q in zip(pa, pa[1:]):
            pon(H, beam(p, q, 0.15, 0.13, ancho), NERVIO)
        # hilo de luz por debajo de la costilla: dibuja la curva desde abajo
        for p, q in zip(pa[1:-1], pa[2:-1]):
            e, z = ancho * 0.022, Vector((0, 0, -0.072))
            G.face([p + z - e, p + z + e, q + z + e, q + z - e], BLANCO, [luz(1)(0)] * 4)
        # montantes entre la costilla y la panza
        for t in (-0.46, 0.46):
            p = arco(t)
            pon(H, beam(p, Vector((p.x, p.y, c.z - 0.78)), 0.08, 0.08, ancho), NERVIO)
        if k % 2 == 0 and media > 1.1:
            pie = arco(0) + Vector((0, 0, -0.04))
            pon(L, lathe(10, [(0.05, -0.16), (0.17, -0.10), (0.20, 0.0), (0.12, 0.06)]), LATON, Matrix.Translation(pie), suave=40)
            col = (k // 2) % 7
            for g in range(6):
                an, inc = TAU * g / 5 + rng.random() * 0.5, 0.0 if g == 5 else 0.32 + rng.random() * 0.25
                l = 1.15 if g == 5 else 0.45 + rng.random() * 0.4
                eje = Vector((math.cos(an) * math.sin(inc), math.sin(an) * math.sin(inc), -math.cos(inc)))
                r = 0.10 if g == 5 else 0.06 + rng.random() * 0.02
                pon(C, gem(r, 0.02, l, 6, waist=l * 0.9, mid=r * 0.82), BLANCO, hacia(eje, pie + Vector((0, 0, -0.08))), uv=tinte(col + g % 2, 0, l))
    for fila in T.d['largueros']:
        P = [T.p[i] + Vector((0, 0, -1.02)) for i in fila[::2] + ([fila[-1]] if len(fila) % 2 == 0 else [])]
        pon(H, tube(P, 0.10, 8), NERVIO, suave=60)
        for p, q in ((P[0], P[1]), (P[-1], P[-2])):
            pon(L, lathe(10, [(0.0, -0.03), (0.12, -0.03), (0.12, 0.06), (0.0, 0.06)]), LATON, hacia(p - q, p))
        for p, q in list(zip(P, P[1:]))[2::5]:
            pon(L, lathe(8, [(0.101, -0.05), (0.125, -0.04), (0.125, 0.04), (0.101, 0.05)]), LATON, hacia(q - p, p), suave=40)


# ---------- protagonistas ----------
def rocas(M):
    ms = []
    for k in range(4):
        me = cosmos.rock_mesh(f'gal_roca_{k}', 4 if k < 2 else 3, 60 + k, M['roca'])
        for l in me.uv_layers[0].data:
            l.uv = (l.uv[0] * 3.2, l.uv[1] * 3.2)
        ms.append(me)
    return ms


def racimo(C, rng, p, n, alto, col, abre=0.5):
    for g in range(n):
        an, inc = TAU * g / max(1, n - 1) + rng.random() * 0.6, 0.05 if g == 0 else abre * (0.5 + 0.6 * rng.random())
        l = alto * (1 if g == 0 else 0.35 + 0.45 * rng.random())
        r = l * (0.12 + 0.04 * rng.random())
        eje = Vector((math.cos(an) * math.sin(inc), math.sin(an) * math.sin(inc), math.cos(inc)))
        base = Vector(p) + Vector((math.cos(an), math.sin(an), 0)) * (0 if g == 0 else r * 1.2)
        pon(C, gem(r, l * 0.12, l, 6, waist=l * 1.25, mid=r * 0.9), BLANCO, hacia(eje, base, rng.random()), uv=tinte(col + (g % 3 == 1), -l * 0.1, l))


def sobre_roca(ob, x, y):
    """Punto de la superficie de una roca bajo la vertical (x, y)."""
    bpy.context.view_layer.update()
    inv = ob.matrix_world.inverted()
    ok, loc, *_ = ob.ray_cast(inv @ Vector((x, y, 60)), (inv.to_3x3() @ Vector((0, 0, -1))).normalized())
    return ob.matrix_world @ loc if ok else None


def jardin(T, A, R):
    """Jardín de cristales: rocas junto a la horquilla (la curva más cerrada con sitio fuera) y un eco en el retorno."""
    rng = random.Random(9)
    C = A['cristal']
    cx, cy = T.hi[0], -15.5
    islas = [((cx + 7.6, cy - 0.5, -2.2), 3.0, 0, 3.4, 4), ((cx + 5.6, cy - 6.3, -2.6), 2.3, 1, 2.4, 0), ((cx + 6.2, cy + 5.6, -3.0), 1.9, 2, 1.8, 5),
             ((cx + 0.6, cy - 1.0, -2.2), 1.15, 3, 0.45, 3), ((cx + 0.2, cy - 5.4, -2.6), 0.9, 2, 0.45, 6),
             ((T.lo[0] - 7.4, -8.0, -2.4), 2.6, 1, 2.8, 5), ((T.lo[0] - 5.8, -13.2, -3.0), 1.7, 2, 1.7, 1), ((T.lo[0] - 2.4, -10.2, -2.6), 0.9, 3, 0.45, 2)]
    for k, (p, r, m, alto, col) in enumerate(islas):
        ob = malla_ob(f'vis_jardin_{k}', R[m], kit.ROOT_OB, p, (r, r, r * 0.8), (0.2 * k, 0.1, 1.3 * k))
        for g in range(1 if r < 1.2 else 7 if r > 2 else 4):
            an, d = TAU * g * 0.38 + k, r * (0.0 if g == 0 else 0.30 + 0.32 * rng.random())
            q = sobre_roca(ob, p[0] + math.cos(an) * d, p[1] + math.sin(an) * d)
            if q is None:
                continue
            h = alto * (1 if g == 0 else 0.3 + 0.35 * rng.random())
            if T.lejos(q.x, q.y) < LIBRE + 1.2:
                h = min(h, TOPE + T.suelo_cerca(q.x, q.y).z - q.z - 0.15)
            if h > 0.15:
                racimo(C, rng, q - Vector((0, 0, 0.06)), 7 if g == 0 else 5, h, col + g)


def puerta(T, M):
    """Aro de cristal roto alrededor de la cinta, a la salida del tee. Va como techo (nocast_ceil_): rodea la calle."""
    rng = random.Random(12)
    x = T.tee.x + 3.6
    suelo_z = T.suelo_cerca(x, T.tee.y).z
    raiz = kit.pivot('nocast_ceil_puerta', (x, T.tee.y, suelo_z + 0.75))
    Rr, n, N = 4.1, 17, 7
    grupos = [Acc() for _ in range(3)]
    oro = Acc(0.5)
    for k in range(n):
        a0 = TAU * (k + 0.10 + 0.08 * rng.random()) / n
        a1 = TAU * (k + 0.92 - 0.10 * rng.random()) / n
        rr = Rr + (rng.random() - 0.5) * 0.22
        w0, giro = 0.36 + 0.10 * rng.random(), (rng.random() - 0.5) * 0.35
        V, F, ejes = [], [], []
        for i in range(N + 1):
            t = i / N
            a = a0 + (a1 - a0) * t
            f = max(0.03, min(1, 5 * t + 0.10, 4 * (1 - t) + 0.04)) * (0.85 + 0.15 * math.sin(i * 2.4 + k))
            ra = Vector((0, math.sin(a), math.cos(a)))
            c = ra * rr + Vector((giro * (t - 0.5) * 0.6, 0, 0))
            ejes.append(c)
            for du, dv in ((w0 * f, 0), (0, 0.13 * f), (-w0 * 0.7 * f, 0), (0, -0.13 * f)):
                V.append(c + ra * du + Vector((dv, 0, 0)))
        for i in range(N):
            for j in range(4):
                f = (i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j)
                m = sum((V[q] for q in f), Vector()) / 4
                nn = (V[f[1]] - V[f[0]]).cross(V[f[2]] - V[f[0]])
                F.append(f if nn.dot(m - (ejes[i] + ejes[i + 1]) / 2) > 0 else f[::-1])
        for base, otro in ((0, 1), (N, N - 1)):
            f = tuple(base * 4 + j for j in range(4))
            nn = (V[f[1]] - V[f[0]]).cross(V[f[2]] - V[f[0]])
            F.append(f if nn.dot(ejes[base] - ejes[otro]) > 0 else f[::-1])
        col = k * 7 // n
        pon(grupos[k % 3], (V, F), BLANCO, uv=lambda v, col=col: ((col + 0.5) / 8, min(0.98, max(0.05, 0.62 + (math.hypot(v.y, v.z) - Rr) * 1.1))))
        # esquirlas sueltas
        for _ in range(3):
            a, rr2, l = a1 + (rng.random() - 0.5) * 0.35, Rr + rng.uniform(-0.25, 0.75), 0.07 + 0.14 * rng.random()
            donde = (rng.uniform(-0.25, 0.25), math.sin(a) * rr2, math.cos(a) * rr2)
            pon(grupos[(k + 1) % 3], gem(l * 0.35, l * 0.5, l, 5), BLANCO, hacia((rng.random() - 0.5, rng.random() - 0.5, 0.6), donde), uv=tinte(col, -l * 0.5, l))
    # aro fino de latón partido, por fuera
    for a0, a1 in ((0.15, 1.75), (2.1, 3.9), (4.3, 6.0)):
        P = [(0, math.sin(a0 + (a1 - a0) * i / 22) * 4.72, math.cos(a0 + (a1 - a0) * i / 22) * 4.72) for i in range(23)]
        pon(oro, tube(P, 0.035, 6), LATON, suave=70)
        for e in (P[0], P[-1]):
            pon(oro, esfera(8, 6, 0.09), LATON, Matrix.Translation(e), suave=70)
    for i, g in enumerate(grupos):
        cuelga(g.build(f'nocast_anim_bob_puerta_{i}', M['cristal'], extras={'bob_amp': 0.05 + 0.02 * i, 'bob_period': 5.0 + 1.3 * i}), raiz)
    cuelga(oro.build('nocast_puerta_aro', M['laton']), raiz)


def anillo_laton(r, ancho, grueso, n=72):
    """Aro de sección rectangular con bisel, eje Z."""
    a, g = ancho / 2, grueso / 2
    b = g * 0.5
    perfil = [(r - g, -a + b), (r - g + b, -a), (r + g - b, -a), (r + g, -a + b), (r + g, a - b), (r + g - b, a), (r - g + b, a), (r - g, a - b)]
    m = len(perfil)
    V = [(p * math.cos(TAU * k / n), p * math.sin(TAU * k / n), z) for k in range(n) for p, z in perfil]
    F = [(k * m + j, (k + 1) % n * m + j, (k + 1) % n * m + (j + 1) % m, k * m + (j + 1) % m) for k in range(n) for j in range(m)]
    return V, F


def astrolabio(T, M, R):
    """Tres anillos de latón, uno dentro de otro, que giran detrás de la copa, más allá de la espiral."""
    Rr = 5.0
    c = Vector((T.cup.x, T.hi[1] + LIBRE + Rr + 0.8, 4.2))
    base = kit.pivot('vis_astrolabio', c)
    malla_ob('vis_astrolabio_roca', R[0], kit.ROOT_OB, (c.x, c.y, c.z - 8.4), (3.6, 3.4, 2.6), (0.1, 0.2, 0.7))
    fijo = Acc(0.5)
    # horquilla: media luna que sale de la roca y sujeta el eje
    P = [(math.sin(a) * (Rr + 0.85), 0, -math.cos(a) * (Rr + 0.85)) for a in (math.radians(-88 + 176 * i / 28) for i in range(29))]
    pon(fijo, tube(P, 0.27, 8), LATON, suave=60)
    for s in (-1, 1):
        pon(fijo, lathe(12, [(0.0, -0.45), (0.30, -0.4), (0.36, 0.0), (0.30, 0.4), (0.0, 0.45)]), LATON, hacia((s, 0, 0), (s * (Rr + 0.55), 0, 0)), suave=50)
    pon(fijo, lathe(14, [(1.5, -8.0), (1.25, -7.4), (0.6, -7.0), (0.45, -6.3), (0.75, -5.95), (0.0, -5.8)]), LATON, suave=35)
    cuelga(fijo.build('vis_astrolabio_pie', M['laton']), base)
    padre = base
    datos = [(Rr, 0.85, 0.42, (0, math.pi / 2, 0), 0.16, 4), (Rr - 1.05, 0.70, 0.36, (math.pi / 2, 0, 0.5), -0.24, 0), (Rr - 2.05, 0.55, 0.30, (0.9, 0.6, 0), 0.34, 6)]
    for k, (r, an, gr, rot, vel, col) in enumerate(datos):
        # el pivote gira sobre su Z y el aro va de canto, así que voltea
        piv = kit.pivot(f'anim_orbit_astrolabio_{k}', (0, 0, 0), {'orbit_speed': vel}, padre)
        piv.rotation_euler = rot
        acc, cr, lu = Acc(0.5), Acc(), Acc()
        G = Matrix.Rotation(math.pi / 2, 4, 'X')
        pon(acc, anillo_laton(r, an, gr), LATON, G, suave=35)
        for i in range(60):
            a = TAU * i / 60
            l = 0.30 if i % 5 == 0 else 0.15
            pp = Vector((math.cos(a), math.sin(a), 0))
            q = pp * (r - gr / 2 - 0.01)
            pon(acc, beam(q, q - pp * l, 0.05, an * (0.6 if i % 5 == 0 else 0.3), Vector((0, 0, 1))), LATON, G)
        for i in range(12):
            a = TAU * (i + 0.5) / 12
            pp = Vector((math.cos(a), math.sin(a), 0)) * (r + gr / 2)
            pon(lu, esfera(6, 4, 0.09), BLANCO, G @ Matrix.Translation(pp), uv=luz(1 if i % 3 else 10))
        for a in (0.6, 0.6 + math.pi):
            pp = Vector((math.cos(a), math.sin(a), 0)) * r
            pon(cr, gem(0.45, 0.65, 0.65, 8), BLANCO, G @ Matrix.Translation(pp), uv=tinte(col, -0.65, 0.65))
        cuelga(acc.build(f'vis_astrolabio_aro_{k}', M['laton']), piv)
        cuelga(cr.build(f'vis_astrolabio_gema_{k}', M['cristal']), piv)
        cuelga(lu.build(f'nocast_astrolabio_luz_{k}', M['luz']), piv)
        padre = piv
    nuc = Acc()
    pon(nuc, gem(0.75, 1.5, 1.5, 8), BLANCO, uv=tinte(7, -1.5, 1.5))
    for k in range(6):
        pon(nuc, gem(0.24, 0.2, 1.25, 6), BLANCO, hacia((math.cos(TAU * k / 6), math.sin(TAU * k / 6), 0)), uv=tinte(2, -0.2, 1.2))
    piv = kit.pivot('anim_orbit_astrolabio_nucleo', c, {'orbit_speed': 0.5})
    cuelga(nuc.build('vis_astrolabio_nucleo', M['cristal']), piv)


def faro(T, M, A, R):
    """Faro sobre un asteroide, a la izquierda de la vista desde la salida."""
    c = Vector((T.hi[0] + 9.5, -6.0, 0))
    ob = malla_ob('vis_faro_roca', R[1], kit.ROOT_OB, (c.x, c.y, -3.4), (4.2, 3.9, 3.2), (0.15, -0.1, 2.2))
    z = sobre_roca(ob, c.x, c.y).z - 0.35
    B = Matrix.Translation((c.x, c.y, z))
    L, H, G = A['laton'], A['metal'], A['luz']
    pon(H, lathe(16, [(1.75, -0.6), (1.75, 0.35), (1.55, 0.5), (0.0, 0.5)]), METAL, B, suave=35)
    alto = [(1.25, 0.5), (1.12, 1.6), (1.0, 2.7), (0.9, 3.8), (0.82, 4.9), (0.78, 5.6)]
    for k, (a, b) in enumerate(zip(alto, alto[1:])):
        pon(H, lathe(20, [a, b]), CLARO if k % 2 == 0 else lin([0x4A6CF0, 0x8B55E0][k // 2 % 2]), B, suave=40)
        pon(L, lathe(20, [(b[0], b[1] - 0.05), (b[0] + 0.06, b[1] - 0.04), (b[0] + 0.06, b[1] + 0.04), (b[0], b[1] + 0.05)]), LATON, B, suave=40)
    for k in range(5):                                                # ventanas en espiral
        a, h = -2.4 + k * 0.8, 1.2 + k * 0.9
        r = 1.18 - h * 0.075
        p = B @ Vector((math.cos(a) * r, math.sin(a) * r, h))
        pon(G, beam(p - Vector((0, 0, 0.2)), p + Vector((0, 0, 0.2)), 0.2, 0.12, Vector((math.cos(a), math.sin(a), 0))), BLANCO, uv=luz(10))
    pon(L, lathe(20, [(0.78, 5.5), (1.25, 5.75), (1.25, 5.9), (0.0, 5.9)]), LATON, B, suave=35)
    for k in range(12):
        p = B @ Vector((math.cos(TAU * k / 12) * 1.18, math.sin(TAU * k / 12) * 1.18, 5.9))
        pon(L, beam(p, p + Vector((0, 0, 0.5)), 0.04, 0.04, Vector((1, 0, 0))), LATON)
    pon(L, anillo_laton(1.18, 0.05, 0.05, 24), LATON, B @ Matrix.Translation((0, 0, 6.4)))
    pon(G, lathe(12, [(0.5, 5.95), (0.55, 6.4), (0.5, 6.95)]), BLANCO, B, uv=luz(10))
    pon(L, lathe(20, [(0.0, 6.92), (0.85, 6.95), (0.80, 7.05), (0.45, 7.6), (0.10, 7.95), (0.05, 8.5), (0.0, 8.6)]), LATON, B, suave=35)
    for k in range(6):
        p = B @ Vector((math.cos(TAU * k / 6) * 0.62, math.sin(TAU * k / 6) * 0.62, 5.9))
        pon(L, beam(p, p + Vector((0, 0, 1.08)), 0.05, 0.05, Vector((1, 0, 0))), LATON)
    piv = kit.pivot('nocast_anim_orbit_faro', (c.x, c.y, z + 6.45), {'orbit_speed': 0.35})
    piv.rotation_euler = (0, 0, 2.5)
    h = Acc()
    for s in (1, -1):
        for e in (Vector((0, 1, 0)), Vector((0, 0, 1))):
            r0, r1, l = 0.35, 2.2, 15.0
            P = [Vector((s * 0.4, 0, 0)) - e * r0, Vector((s * l, 0, 0)) - e * r1, Vector((s * l, 0, 0)) + e * r1, Vector((s * 0.4, 0, 0)) + e * r0]
            h.face(P, BLANCO, [(0.01, 0.02), (0.99, 0.02), (0.99, 0.98), (0.01, 0.98)])
    cuelga(h.build('nocast_nofog_faro_haz', M['haz']), piv)
    rng = random.Random(3)
    for a, col in ((0.5, 7), (2.3, 4), (4.0, 6)):
        q = sobre_roca(ob, c.x + math.cos(a) * 2.4, c.y + math.sin(a) * 2.4)
        if q:
            racimo(A['cristal'], rng, q - Vector((0, 0, 0.1)), 5, 0.9, col)


def manta(T, M):
    """Manta estelar: una criatura de vidrio que planea en círculo bajo la espiral."""
    piv = kit.pivot('nocast_anim_orbit_manta', (T.cup.x + 2, T.cup.y, -4.6), {'orbit_speed': 0.12})
    piv.rotation_euler = (0, 0, -2.2)
    nada = kit.pivot('nocast_anim_bob_manta', (9.5, 0, 0), {'bob_amp': 0.45, 'bob_period': 7.0}, piv)
    nada.rotation_euler = (0, 0.22, 0)                                 # se inclina hacia dentro del giro
    NU, NV = 36, 12
    V, F, UV = [], [], []
    for i in range(NU + 1):
        u = i / NU * 2 - 1
        a = abs(u)
        cuerda = 3.6 * max(0, 1 - a ** 1.6) ** 0.85 + 0.05
        for j in range(NV + 1):
            v = j / NV
            y = 1.9 - 1.5 * a ** 1.5 - cuerda * v * (1 + 0.10 * math.cos(a * 7)) + 0.5 * math.exp(-((a - 0.13) / 0.05) ** 2) * (1 - v) ** 4
            lomo = 0.42 * math.exp(-(u / 0.20) ** 2) * max(0, math.sin(math.pi * v)) ** 0.8
            V.append((u * 4.6, y, 1.05 * a ** 1.7 - 0.30 * math.sin(a * 3.4) * v + lomo))
            UV.append((i / NU * 0.98 + 0.01, v * 0.97 + 0.015))
    W = NV + 1
    for i in range(NU):
        for j in range(NV):
            F.append((i * W + j, i * W + j + 1, (i + 1) * W + j + 1, (i + 1) * W + j))
    g = cosmos.Geo()
    g.add(V, F, [[UV[k] for k in f] for f in F])
    cola = tube([(0.10 * math.sin(k * 0.8), -1.6 - k * 0.42, 0.10 + 0.05 * math.sin(k * 0.9)) for k in range(12)], 0.10, 6, 0.015)
    g.add(cola[0], cola[1], [[(0.5, 0.5)] * len(f) for f in cola[1]])
    g.build('nocast_manta_cuerpo', [M['manta']], kit.COLL, nada)
    ojos = Acc()
    for s in (-1, 1):
        pon(ojos, esfera(8, 6, 0.10), BLANCO, Matrix.Translation((s * 0.62, 1.72, 0.16)), uv=luz(1))
    for k in range(5):
        pon(ojos, gem(0.09, 0.07, 0.16, 6), BLANCO, Matrix.Translation((0, 1.1 - k * 0.5, 0.40 - 0.05 * abs(k - 1))), uv=luz(3 + k))
    cuelga(ojos.build('nocast_manta_luces', M['luz']), nada)


def cometa(M, R):
    piv = kit.pivot('nofog_nocast_anim_orbit_cometa', (0, 0, 17), {'orbit_speed': 0.035})
    piv.rotation_euler = (0.10, 0, math.radians(38))     # arranca hacia el norte: desde la salida se cruzaría con el gigante
    cab = kit.pivot('nofog_nocast_cometa', (58, 14, 0), None, piv)
    malla_ob('nofog_nocast_cometa_roca', R[3], cab, (0, 0, 0), 1.5, (0.4, 1, 0))
    t = Acc()
    for k in range(3):                                                 # tres láminas cruzadas: se ve desde cualquier lado
        e = Vector((math.cos(math.pi * k / 3), 0, math.sin(math.pi * k / 3)))
        P = [Vector((0, 2.6, 0)) - e * 4.2, Vector((0, -34, 0)) - e * 4.2, Vector((0, -34, 0)) + e * 4.2, Vector((0, 2.6, 0)) + e * 4.2]
        t.face(P, BLANCO, [(0.005, 0.01), (0.99, 0.01), (0.99, 0.99), (0.005, 0.99)])
    cuelga(t.build('nofog_nocast_cometa_cola', M['cola']), cab)
    g = Acc()
    pon(g, esfera(14, 10, 1.15), BLANCO, uv=luz(0))
    cuelga(g.build('nofog_nocast_cometa_luz', M['luz']), cab)


def deriva(T, R):
    """Asteroides sueltos, alrededor y por debajo: dan paralaje sin acercarse a la calle."""
    rng = random.Random(31)
    puestos = []
    for k in range(400):
        if len(puestos) == 22:
            break
        a, d = rng.random() * TAU, rng.uniform(16, 46)
        x, y, z = 2 + math.cos(a) * d, -3 + math.sin(a) * d * 1.1, rng.uniform(-13, 1) if d < 30 else rng.uniform(-14, 9)
        r = rng.uniform(0.35, 1.5) * (1.5 if d > 30 else 1)
        cerca = any(math.dist((x, y), q) < 5 for q in puestos) or math.dist((x, y), (T.cup.x, T.hi[1] + 10)) < 10 or math.dist((x, y), (T.hi[0] + 9, -8)) < 13
        if T.lejos(x, y) < LIBRE + r + 1 or cerca or (x > 20 and abs(y + 19) < 14 and z > -2):   # y deja limpia la vista del gigante
            continue
        puestos.append((x, y))
        malla_ob(f'nocast_{"anim_bob" if k % 3 == 0 else "vis"}_roca_{k}', R[2 + k % 2], kit.ROOT_OB, (x, y, z), (r, r * 0.9, r * 0.8),
                 (rng.random() * 6, rng.random() * 6, rng.random() * 6), {'bob_amp': 0.25, 'bob_period': 7 + k % 5} if k % 3 == 0 else None)


# ---------- cielo ----------
def rumbo(az, el):
    """Dirección vista desde la salida, que mira a +x: az, grados hacia la derecha; el, elevación."""
    return cosmos.sky_dir(90 + az, el)


def lamina(nombre, mat, c, r, normal=None):
    """Cuadrado de lado 2r en c, de cara al centro del hoyo (o con la normal dada)."""
    n = Vector(normal).normalized() if normal else -Vector(c).normalized()
    d = Vector((0, 0, 1)).cross(n)
    d = d.normalized() if d.length > 1e-3 else Vector((1, 0, 0))
    u = n.cross(d)
    g = cosmos.Geo()
    g.add([-d * r - u * r, d * r - u * r, d * r + u * r, -d * r + u * r], [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]])
    return g.build(nombre, [mat], kit.COLL, kit.ROOT_OB, loc=c, smooth=False)


def cielo(M, tmp):
    # banda galáctica en diagonal, por encima del gigante vista desde la salida
    inc, sube = math.radians(33), math.radians(24)
    gn = Vector((-math.cos(inc) * math.tan(sube), math.sin(inc), math.cos(inc))).normalized()
    gc = (rumbo(-28, 8) - gn * rumbo(-28, 8).dot(gn)).normalized()
    neb = [(rumbo(-52, 22), 0.42, 0x7A1F5C, 0.62), (rumbo(38, 30), 0.34, 0x10606E, 0.60), (rumbo(150, 10), 0.45, 0x7A1F5C, 0.50),
           (rumbo(-140, 25), 0.38, 0x10606E, 0.55), (rumbo(60, -55), 0.40, 0x10606E, 0.45), (rumbo(-120, -50), 0.40, 0x7A1F5C, 0.45)]
    img = tx.cielo(tuple(gn), tuple(gc), [(tuple(c), r, h, f) for c, r, h, f in neb], tmp)
    g, nrm = cosmos.uv_sphere(1500, 48, 24, inward=True)
    g.build('nofog_nocast_cielo', [cosmos.mat_glow('gal_cielo', img, 1.0)], kit.COLL, kit.ROOT_OB, normals=nrm)
    # estrellas: puntos redondos (textura suave), finos y con tinte propio; más densos en la banda
    rng = random.Random(77)
    tintes = [0x9FBEFF, 0xCFE0FF, 0xFFFFFF, 0xFFFFFF, 0xFFF0D0, 0xFFD2A0, 0xBFF6FF]
    ea, eb = cosmos._basis(gn)
    acc = Acc()
    for k in range(2600):
        if rng.random() < 0.45:
            t = rng.random() * TAU
            d = ea * math.cos(t) + eb * math.sin(t) + gn * rng.gauss(0, 0.13)
        else:
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1)))
        d.normalize()
        r = 5 + 3.5 * rng.random() if k < 45 else 1.7 + 2.6 * rng.random() ** 3
        c = d * 1430
        a, b = cosmos._basis(d)
        P = [c - a * r - b * r, c + a * r - b * r, c + a * r + b * r, c - a * r + b * r]
        if (P[1] - P[0]).cross(P[2] - P[0]).dot(d) > 0:
            P = P[::-1]
        acc.face(P, BLANCO, [((k % 7 + x) / 7, y) for x, y in ((0.02, 0), (0.98, 0), (0.98, 1), (0.02, 1))])
    acc.build('nofog_nocast_estrellas', cosmos.mat_glow('gal_estrellas', tx.estrellas(tintes), 1.7, alpha=True))
    # gigante anillado
    D, R = 1200.0, 100.0
    c = rumbo(18, 8) * D
    mira = (-c).normalized()
    up = (Vector((0, 0, 1)) - mira * mira.z).normalized()
    n = (up * math.cos(math.radians(17)) + mira * math.sin(math.radians(17))).normalized()
    n = Matrix.Rotation(math.radians(-20), 3, mira) @ n
    q = n.to_track_quat('Z', 'Y')
    Rm = np.array(q.to_matrix())
    dentro, fuera = 1.32, 2.30
    ia, alfa = tx.anillos(Rm, R, dentro, fuera, SOL)
    ip = tx.gigante(Rm, R, dentro, fuera, alfa, SOL)
    piv = cosmos.empty('nofog_nocast_gigante', kit.COLL, c, kit.ROOT_OB, q)
    g, nrm = cosmos.uv_sphere(R, 72, 36)
    g.build('nofog_nocast_gigante_globo', [cosmos.mat_glow('gal_gigante', ip, 1.05)], kit.COLL, piv, normals=nrm)
    g = cosmos.Geo()
    NS = 128
    for i in range(NS):
        a0, a1 = TAU * i / NS, TAU * (i + 1) / NS
        P = [(math.cos(a) * r * R, math.sin(a) * r * R, 0) for a, r in ((a0, dentro), (a0, fuera), (a1, fuera), (a1, dentro))]
        # la fila 0 de la imagen va arriba: V al revés que el ángulo
        g.add(P, [(0, 1, 2, 3)], [[(0, 1 - i / NS), (1, 1 - i / NS), (1, 1 - (i + 1) / NS), (0, 1 - (i + 1) / NS)]])
    g.build('nofog_nocast_gigante_anillos', [cosmos.mat_glow('gal_anillos', ia, 1.0, alpha=True, double=True)], kit.COLL, piv, smooth=False)
    # halo: detrás del globo, así solo asoma por fuera
    d = Vector((0, 0, 1)).cross(mira).normalized()
    u = mira.cross(d)
    s2 = np.array((Vector(SOL).dot(d), Vector(SOL).dot(u)))
    lamina('nofog_nocast_gigante_halo', cosmos.mat_glow('gal_halo', tx.halo(s2 / np.linalg.norm(s2)), 1.0, alpha=True), c * 1.06, R * 1.06 / 0.62)
    # luna, al otro lado
    c = rumbo(-34, 11) * 1150
    q = Matrix.Rotation(0.5, 3, 'X').to_quaternion()
    piv = cosmos.empty('nofog_nocast_luna', kit.COLL, c, kit.ROOT_OB, q)
    g, nrm = cosmos.uv_sphere(30, 40, 20)
    g.build('nofog_nocast_luna_globo', [cosmos.mat_glow('gal_luna', tx.luna(np.array(q.to_matrix()), SOL), 1.0)], kit.COLL, piv, normals=nrm)
    # galaxia espiral, muy por debajo
    lamina('nofog_nocast_espiral', cosmos.mat_glow('gal_espiral', tx.galaxia(), 0.9, alpha=True), (-150, 40, -560), 400, normal=(0.05, -0.30, 0.95))


# ---------- glb ----------
def soldar(path):
    """Une los vértices repetidos: Acc deja cuatro por cara, y el exportador no los junta. Reescribe el glb en su sitio."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + n])
    data = raw[28 + n:]
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    DT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    out, views, accs = bytearray(), [], []

    def vista(b, target=None):
        out.extend(b'\0' * (-len(out) % 4))
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(b), **({'target': target} if target else {})})
        out.extend(b)
        return len(views) - 1

    def lee(i):
        q = j['accessors'][i]
        v = j['bufferViews'][q['bufferView']]
        c = NC[q['type']]
        return np.frombuffer(data, DT[q['componentType']], q['count'] * c, v.get('byteOffset', 0) + q.get('byteOffset', 0)).reshape(-1, c)

    def nuevo(q, arr, target):
        q = {k: v for k, v in q.items() if k not in ('byteOffset', 'min', 'max')}
        q.update(count=len(arr), bufferView=vista(arr.tobytes(), target))
        accs.append(q)
        return len(accs) - 1
    antes = despues = 0
    for m in j['meshes']:
        for p in m['primitives']:
            at = {k: lee(i) for k, i in p['attributes'].items()}
            paso = {'POSITION': 1e-4, 'NORMAL': 0.02, 'TEXCOORD_0': 2e-4}
            key = np.concatenate([np.round(v / paso.get(k, 0.004)) if v.dtype == np.float32 else np.round(v / (np.iinfo(v.dtype).max * 0.004)) for k, v in at.items()], 1)
            _, prim, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            orden = np.argsort(prim)
            pos = np.empty_like(orden)
            pos[orden] = np.arange(len(orden))
            ix = pos[inv.reshape(-1)][lee(p['indices']).reshape(-1)]
            antes, despues = antes + len(key), despues + len(orden)
            acc = {k: j['accessors'][i] for k, i in p['attributes'].items()}
            p['attributes'] = {k: nuevo(acc[k], v[prim[orden]], 34962) for k, v in at.items()}
            q = accs[p['attributes']['POSITION']]
            v = at['POSITION'][prim[orden]]
            q.update(min=[float(x) for x in v.min(0)], max=[float(x) for x in v.max(0)])
            p['indices'] = nuevo({'type': 'SCALAR', 'componentType': 5125}, ix.astype(np.uint32), 34963)
    for im in j.get('images', []):
        v = j['bufferViews'][im['bufferView']]
        im['bufferView'] = vista(data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
    out.extend(b'\0' * (-len(out) % 4))
    j.update(accessors=accs, bufferViews=views, buffers=[{'byteLength': len(out)}])
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js)
        fh.write(struct.pack('<I4s', len(out), b'BIN\0') + bytes(out))
    print(f'vértices {antes} -> {despues}; imágenes', {im['name']: views[im['bufferView']]['byteLength'] // 1024 for im in j['images']}, 'KB')


# ---------- comprobaciones ----------
def comprueba(T):
    """Nada por encima de TOPE a menos de LIBRE del contorno (salvo nocast_ceil_*), y triángulos por nodo."""
    bpy.context.view_layer.update()
    malos, total, por = [], 0, []
    for ob in kit.COLL.objects:
        if ob.type != 'MESH':
            continue
        n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        total += n
        por.append((n, ob.name))
        cad, o = [], ob
        while o:
            cad.append(o.name)
            o = o.parent
        if any(c.startswith('nocast_ceil_') or 'nofog_' in c for c in cad):
            continue
        W = np.array(ob.matrix_world)
        v = np.empty(len(ob.data.vertices) * 3, np.float32)
        ob.data.vertices.foreach_get('co', v)
        v = v.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3]
        v = v[v[:, 2] > TOPE]
        for x, y, z in np.unique(np.round(v * 4) / 4, axis=0):
            if T.lejos(x, y) < LIBRE - 0.2 and z > T.techo_cerca(x, y) + TOPE + 0.13:
                malos.append((ob.name, float(x), float(y), float(z)))
                break
    return malos, total, sorted(por, reverse=True)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'galaxia-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'galaxia.blend'))
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    ap.add_argument('--python', default='python', help='Python del sistema con shapely')
    a = ap.parse_args(argv)
    os.makedirs(a.tmp, exist_ok=True)
    mj = os.path.join(a.tmp, 'malla.json')
    env = {k: v for k, v in os.environ.items() if not k.startswith('PYTHON')}
    subprocess.run([a.python, os.path.join(HERE, 'malla.py'), mj], check=True, env=env)
    with open(mj, encoding='utf-8') as fh:
        d = json.load(fh)
    with open(os.path.join(HERE, 'layout.json'), 'rb') as fh:
        if hashlib.sha1(fh.read()).hexdigest() != d['huella']:
            raise SystemExit('layout.json ha cambiado mientras se construía: vuelve a lanzar')
    T = Trazado(d)
    kit.reset('galaxia', a.tmp)
    cosmos._TMP = a.tmp
    M = materiales(d)
    A = {'laton': Acc(0.5), 'metal': Acc(1.0), 'luz': Acc(), 'cristal': Acc()}
    pista(T, M, A)
    bajos(T, A)
    R = rocas(M)
    jardin(T, A, R)
    AF = {'laton': Acc(0.5), 'metal': Acc(1.0), 'luz': Acc(), 'cristal': Acc()}  # el faro: sus propias mallas, aparte de la cinta
    faro(T, M, AF, R)
    puerta(T, M)
    astrolabio(T, M, R)
    manta(T, M)
    cometa(M, R)
    deriva(T, R)
    cielo(M, a.tmp)
    for k, n in (('laton', 'vis_laton'), ('metal', 'vis_metal'), ('luz', 'nocast_luz'), ('cristal', 'vis_cristal')):
        A[k].build(n, M[k])
    for k, n in (('laton', 'vis_faro_laton'), ('metal', 'vis_faro_metal'), ('luz', 'nocast_faro_luz'), ('cristal', 'vis_faro_cristal')):
        AF[k].build(n, M[k])
    malos, total, por = comprueba(T)
    for n, nombre in por[:16]:
        print(f'   {nombre:36s} {n:7d}')
    print('cámara libre:', 'bien' if not malos else malos)
    print('triángulos', total, 'nodos', len(por), '' if total <= MAX_TRIS else '¡PASA DEL PRESUPUESTO!')
    os.makedirs(os.path.dirname(a.glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL',
        export_all_vertex_colors=False, export_lights=False, export_cameras=False, export_draco_mesh_compression_enable=False,
        export_extras=True, export_image_format='WEBP', export_image_quality=92, export_tangents=False, export_animations=False)
    soldar(a.glb)
    import build_espacio
    img = build_espacio.pack_glb(a.glb)
    peso = os.path.getsize(a.glb)
    print(f'glb {a.glb}: {peso / 1048576:.2f} MB (texturas {img / 1048576:.2f} MB)', '' if peso <= MAX_BYTES else '¡PASA DEL PRESUPUESTO!')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)


if __name__ == '__main__':
    main()
