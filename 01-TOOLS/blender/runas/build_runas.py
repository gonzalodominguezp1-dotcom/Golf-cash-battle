"""Escenario de El Umbral Rúnico (hoyo `runas`): de trazado.json a public/models/runas-blender.glb. Ver README.md.

    blender -b -P build_runas.py -- [--glb F] [--blend F] [--tmp DIR] [--python python] [--sin-texturas]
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
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'islas')]
from camaras import ZOOM, Techo  # noqa: E402
import kit  # noqa: E402  (solo pack_glb)
from piezas import *  # noqa: E402,F403
from piezas import GLIFOS, MUSGO, MUSGO_CLARO, OSCURA, PIEDRA, ROMBO, TAU, TIERRA, TIERRA_OSC  # noqa: E402

AGUA = -2.5
CIAN, MAGENTA, VIOLETA = 'cian', 'magenta', 'violeta'
COLOR = {CIAN: 0x4FD8FF, MAGENTA: 0xE95BD9, VIOLETA: 0xB77BFF}
FUEGO = {'v': '#8f5bff', 'a': '#4da3ff'}
rng = np.random.default_rng(1307)
rnd = random.Random(1307)

ap = argparse.ArgumentParser()
ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'runas-blender.glb'))
ap.add_argument('--blend', default='')
ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
ap.add_argument('--python', default='python', help='Python del sistema con shapely, scipy y Pillow')
ap.add_argument('--sin-texturas', action='store_true', help='reutiliza las de --tmp')
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
env = {k: v for k, v in os.environ.items() if not k.startswith('PYTHON')}
TEX, PLANTA = os.path.join(a.tmp, 'tex'), os.path.join(a.tmp, 'planta')
for f, d in (('malla.py', PLANTA), ('texturas.py', TEX)):
    if f == 'malla.py' or not a.sin_texturas:
        subprocess.run([a.python, os.path.join(HERE, f), d], check=True, env=env)
D = np.load(os.path.join(PLANTA, 'planta.npz'))
with open(os.path.join(PLANTA, 'planta.json'), encoding='utf-8') as fh:
    J = json.load(fh)
with open(os.path.join(HERE, 'trazado.json'), encoding='utf-8') as fh:
    H = json.load(fh)
EJE, PASO = D['eje'], float(D['eje'][1] - D['eje'][0])


def lee(campo, x, z):
    """Valor de una rejilla de planta.npz en (x, z), bilineal."""
    u, v = np.clip((np.asarray(x, float) - EJE[0]) / PASO, 0, len(EJE) - 1.001), np.clip((np.asarray(z, float) - EJE[0]) / PASO, 0, len(EJE) - 1.001)
    i, j = u.astype(int), v.astype(int)
    fu, fv, g = u - i, v - j, D_[campo]
    return (g[j, i] * (1 - fu) + g[j, i + 1] * fu) * (1 - fv) + (g[j + 1, i] * (1 - fu) + g[j + 1, i + 1] * fu) * fv


D_ = {k: D[k] for k in ('d_calle', 'd_macizo', 'd_fuera', 'tgy')}


def techo_de_piedra():
    """Altura máxima que deja la cámara de juego en cada sitio (camaras.py); se guarda en --tmp, que tarda medio minuto."""
    huella = hashlib.sha256(b''.join(open(os.path.join(HERE, f), 'rb').read() for f in ('camaras.py', 'trazado.json')) + repr(ZOOM).encode()).hexdigest()[:16]
    f = os.path.join(a.tmp, f'techo_{huella}.npy')
    g, pts, alt = D['en_calle'], D['pts'], D['alt']
    en = lambda x, z: bool(g[int(np.clip(round((z + 17) / 0.1), 0, 339)), int(np.clip(round((x + 15) / 0.1), 0, 299))])
    t = Techo.__new__(Techo) if os.path.exists(f) else Techo(en, lambda x, z: float(alt[np.argmin((pts[:, 0] - x) ** 2 + (pts[:, 1] - z) ** 2)]))
    if os.path.exists(f):
        t.t = np.load(f)
    else:
        np.save(f, t.t)
    return t


TECHO = techo_de_piedra()
calle = lambda x, z: float(lee('d_calle', x, z))
suelo = lambda x, z: float(lee('tgy', x, z))
TXZ = np.stack([D['tx'], D['tz']], 1)


def suelo_lejos(x, z):
    return float(D['ty'][np.argmin(((TXZ - [x, z]) ** 2).sum(1))])


# ---------- escena y mallas ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
RAIZ = bpy.data.objects.new('vis_runas_root', None)
bpy.context.scene.collection.objects.link(RAIZ)
G = {k: Malla() for k in ('piedra', 'ciego', 'terreno', 'musgo', 'cesped', 'losas', 'hojas', 'hiedra', 'corteza', 'surco', 'arroyo', 'caida', 'espuma', 'brasa', 'brasa_a', 'seta_c', 'seta_v', 'sombra')}
LUZ = {k: Malla() for k in COLOR}
HALO = {k: Malla() for k in COLOR}
S = Cantera(G['piedra'], rng, lejos=20.5)
ALMA = Cantera(G['ciego'], rng, lejos=0.001)      # núcleo liso y oscuro: por las juntas no se ve el otro lado
FIRES = []
Y = np.array([0.0, 1, 0])


def musgo_en(p, r, **k):
    cojin(G['musgo'], rng, np.asarray(p, float), r, col=np.array(MUSGO) + (np.array(MUSGO_CLARO) - MUSGO) * rng.random() * 0.7, **k)


# ---------- cimientos ----------
def cimiento(t):
    """Sillería de un tramo de borde: cornisa a ras del césped, hiladas y, hacia abajo, roca cada vez más suelta."""
    p = np.array(t['p'])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]
    L = s[-1]
    ini, fin = (-0.3 if t['convexa'][0] else 0.0), (L + 0.3 if t['convexa'][1] else L)

    def en(q):
        k = np.clip(q, 0, L)
        v = np.array([np.interp(k, s, p[:, i]) for i in range(5)])
        n = unit(v[2:4])
        tg = np.array([-n[1], n[0]])                       # avance del tramo
        if t['signo'] < 0:
            tg = -tg
        return v[:2] + tg * (q - k), n, v[4]
    d = p[min(3, len(p) - 1), :2] - p[0, :2]
    t['signo'] = 1 if np.dot(d, [-p[0, 3], p[0, 2]]) >= 0 else -1

    def bloque(s0, s1, y0, y1, fr, fondo, tinte, musgo, b, jit, quita, **k):
        """y0, y1: función de s. Frente a `fr` metros del borde."""
        (A, na, ha), (B, nb, hb) = en(s0), en(s1)
        f = lambda P, n, o, y: [P[0] + n[0] * o, y, P[1] + n[1] * o]
        ya, yb = y1(ha), y1(hb)
        C = np.array([f(A, na, fr, y0(ha)), f(B, nb, fr, y0(hb)), f(B, nb, -fondo, y0(hb)), f(A, na, -fondo, y0(ha)),
                      f(A, na, fr, ya), f(B, nb, fr, yb), f(B, nb, -fondo, yb), f(A, na, -fondo, ya)])
        C[[0, 1, 4, 5]] += rng.uniform(-1, 1, (4, 3)) * jit
        S.esquinas(C, tinte, musgo, b, quita, **k)
    # muro ciego detrás: ninguna junta enseña el vacío
    q = np.linspace(ini, fin, max(2, int((fin - ini) / 0.7) + 1))
    E = [en(v) for v in q]
    top = np.array([[e[0][0] + e[1][0] * 0.05, e[2] - 0.1, e[0][1] + e[1][1] * 0.05] for e in E])
    bot = top.copy()
    bot[:, 1] = -3.4
    n = len(q)
    P, i = np.concatenate([top, bot]), np.arange(n - 1)
    N = np.tile(np.array([[e[1][0], 0, e[1][1]] for e in E]), (2, 1))
    T = np.concatenate([np.stack([i, i + n, i + n + 1], 1), np.stack([i, i + n + 1, i + 1], 1)])
    if t['signo'] < 0:
        T = T[:, ::-1]
    if np.dot(np.cross(P[T[0][1]] - P[T[0][0]], P[T[0][2]] - P[T[0][0]]), N[0]) < 0:
        T = T[:, ::-1]
    G['ciego'].mete(P, N, np.stack([np.tile(q, 2) / 1.15, P[:, 1] / 1.15], 1), np.array(OSCURA) * 0.33, T)
    if L < 0.25:
        return
    # cornisa
    v = ini
    while v < fin - 0.05:
        w = min(rng.uniform(0.5, 0.95), fin - v)
        w = fin - v if fin - v - w < 0.3 else w
        baja = rng.uniform(0.016, 0.034)
        fr = 0.30 + rng.uniform(-0.03, 0.05)
        bloque(v + 0.008, v + w - 0.008, lambda h: h - 0.27, lambda h, b=baja: h - b, fr, 0.2, np.array(PIEDRA) * 1.05, rng.uniform(0.15, 0.95), 0.035, 0.010, ('atras',))
        v += w
    # hiladas
    hmax = p[:, 4].max()
    y = hmax - 0.27
    fila = 0
    while y > -2.75:
        alto = rng.uniform(0.34, 0.46) if fila < 2 else rng.uniform(0.44, 0.62) if fila < 4 else rng.uniform(0.6, 0.9)
        y0 = y - alto
        hondo = float(suave(0.3, 2.6, hmax - y))
        v = ini + rng.uniform(-0.4, 0)
        while v < fin - 0.05:
            w = alto * rng.uniform(1.15, 2.1)
            a0, a1 = max(v, ini), min(v + w, fin)
            v += w
            if fin - v < 0.25:
                a1, v = fin, fin
            if a1 - a0 < 0.1:
                continue
            P0, n0, h0 = en((a0 + a1) / 2)
            h1, h2 = en(a0)[2] - 0.27, en(a1)[2] - 0.27
            if max(h1, h2) < y0 + 0.1:
                continue
            g = suelo(P0[0] + n0[0] * 0.5, P0[1] + n0[1] * 0.5)
            if y < g - 0.05:
                continue
            fr = 0.17 + rng.uniform(-0.05, 0.06) + hondo * rng.uniform(-0.04, 0.22)
            if rng.random() < 0.05 + 0.16 * hondo:
                fr += rng.uniform(0.1, 0.28)
            base = np.array(PIEDRA) * (1 - hondo) + np.array(OSCURA) * 1.25 * hondo
            bloque(a0 + 0.006, a1 - 0.006, lambda h: y0 + 0.006, lambda h: max(y0 + 0.05, min(y - 0.006, h - 0.275)), fr, 0.05, base,
                   rng.uniform(0.1, 0.9), 0.03 + 0.07 * hondo, 0.012 + 0.06 * hondo, ('atras', 'abajo') if hondo < 0.3 else ('atras',),
                   tierra=float(rng.random() < 0.2 * hondo) * 0.8, var=0.2)
        y = y0
        fila += 1
    # lo que cuelga y crece en el canto: hiedra, hierba, cojines y raíces con tierra
    v = 0.1
    while v < L:
        P0, n0, h = en(v)
        q = np.array([P0[0], h, P0[1]])
        f = np.array([n0[0], 0, n0[1]])
        alt = h - max(AGUA, suelo(P0[0] + n0[0] * 0.6, P0[1] + n0[1] * 0.6))
        r = rng.random()
        if P0[1] > 14.3 or calle(*(P0 + n0 * 0.25)) < 0.12:      # ni en la escalera ni bajo un puente
            v += 0.5
            continue
        if r < 0.36 and alt > 0.9:
            cuelga(G['hiedra'], rng, q + f * 0.32 + [0, -0.01, 0], f, rng.uniform(0.5, 1.1), min(alt * 0.8, rng.uniform(0.6, 1.9)), (int(rng.integers(2)), 1))
        elif r < 0.50 and alt > 0.8:
            cuelga(G['hiedra'], rng, q + f * 0.31, f, rng.uniform(0.35, 0.8), rng.uniform(0.3, 0.8), (2 + int(rng.integers(2)), 1), (0.40, 0.44, 0.32))
        if rng.random() < 0.2:
            musgo_en(q + f * rng.uniform(0.21, 0.3) + [0, -0.012, 0], rng.uniform(0.07, 0.2), alto=0.03, cae=0.05)
        if rng.random() < 0.22:
            mata(G['hiedra'], rng, q + f * rng.uniform(0.2, 0.28) + [0, -0.03, 0], rng.uniform(0.12, 0.26), (2 if rng.random() < 0.7 else 3, 0))
        if rng.random() < 0.10 and alt > 1.4:
            raiz(q + f * 0.2 + [0, -rng.uniform(0.3, 0.6), 0], f, rng.uniform(0.9, min(2.6, alt)))
        v += rng.uniform(0.35, 0.8)


def raiz(p, f, largo):
    """Raíz que asoma de la tierra entre los sillares y cae hacia la niebla."""
    for _ in range(int(rng.integers(1, 4))):
        l, lado = largo * rng.uniform(0.5, 1), np.array([-f[2], 0, f[0]])
        q, d = [np.array(p, float)], f * 0.9 + lado * rng.uniform(-0.5, 0.5) - Y * 0.3
        for i in range(7):
            d = unit(d + rng.uniform(-0.45, 0.45, 3) - Y * 0.42 - f * 0.08)
            q.append(q[-1] + d * l / 7)
        r0 = rng.uniform(0.03, 0.065)
        tubo(G['corteza'], q, np.linspace(r0, r0 * 0.25, 8), 5, np.array([0.62, 0.52, 0.42]), 0.6)


for t in J['bordes']:
    cimiento(t)


# ---------- rocas ----------
def penasco(x, z, rx, rz, techo, pie=None, tinte=OSCURA, musgo=0.75):
    """Montón de bloques que sube desde el terreno hasta `techo`, con una losa casi llana arriba."""
    pie = min(suelo(x, z) if max(abs(x), abs(z)) < 43 else suelo_lejos(x, z), techo - 0.6) - 0.3 if pie is None else pie
    techo = min(techo, TECHO(x, z, rx * 0.95, rz * 0.95) - 0.02)
    pie = min(pie, techo - 0.6)
    y = pie
    H_ = techo - pie
    while y < techo - 0.35:
        k = 1 - 0.30 * (y - pie) / H_
        h = min(rng.uniform(0.8, 1.25), techo - y)
        n = max(3, int(TAU * max(rx, rz) * k / 1.15))
        for i in range(n):
            g = TAU * i / n + rng.uniform(-0.25, 0.25)
            q = 0.62 * k
            w = rng.uniform(0.8, 1.2) * min(1.5, TAU * max(rx, rz) * k / n)
            S.roca((x + math.cos(g) * rx * q, y - 0.12, z + math.sin(g) * rz * q), w, h + 0.04, w * rng.uniform(0.7, 1.0), tinte=np.array(tinte) * rng.uniform(0.85, 1.35), musgo=musgo, tierra=0.35 * float(rng.random() < 0.3))
        y += h * 0.92
    S.sillar(Marco((x, techo - 0.42, z), rng.uniform(-0.2, 0.2)), rx * 1.45, 0.42, rz * 1.45, np.array(PIEDRA) * 0.85, musgo, b=0.09, jit=0.07)
    for _ in range(int(2 + 3 * rx)):
        g, r = rng.uniform(0, TAU), rng.uniform(0.25, 0.7)
        musgo_en((x + math.cos(g) * rx * r, techo - 0.01, z + math.sin(g) * rz * r), rng.uniform(0.12, 0.32))
        mata(G['hiedra'], rng, (x + math.cos(g + 1) * rx * 0.62, techo - 0.04, z + math.sin(g + 1) * rz * 0.62), rng.uniform(0.18, 0.4))


# ---------- pilares ----------
def inscripcion(M, color, x, y0, y1, n, alto=0.26, dentro=0.0):
    """Columna de n glifos en el plano z = 0 de M, con su resplandor."""
    for i in range(n):
        y = y0 + (y1 - y0) * ((i + 0.5) / n)
        runa(LUZ[color], G['surco'], M, x, y, alto, GLIFOS[int(rng.integers(len(GLIFOS)))])
    resplandor(HALO[color], M, x, (y0 + y1) / 2, min(alto * 0.95, 0.25), (y1 - y0) * 0.6)


def pilar(x, z, y0, alto, ancho=0.55, color=None, remate='losa', ry=0.0, caras=(0,), hundir=0.25):
    """Pilar de sillares: zócalo, fuste con runas en las `caras` (0 = sur, 1 = este, 2 = norte, 3 = oeste) y remate."""
    remate_h = {'losa': 0.42, 'plano': 0.22}.get(remate, 0.06)
    alto = min(alto, TECHO(x, z, ancho * 0.9) - 0.03 - y0 - remate_h)
    M = Marco((x, y0, z), ry)
    S.sillar(M.por((0, -hundir, 0)), ancho * 1.62, hundir + 0.16, ancho * 1.62, PIEDRA, 0.8, 0.04, 0.02)
    S.sillar(M.por((0, 0.16, 0), rng.uniform(-0.04, 0.04)), ancho * 1.34, 0.15, ancho * 1.34, np.array(PIEDRA) * 1.05, 0.6, 0.035, 0.015)
    y, n = 0.31, max(2, round((alto - 0.31) / 0.62))
    ALMA.sillar(M.por((0, 0.1, 0)), ancho * 0.8, max(0.1, alto * 0.8 - 0.1), ancho * 0.8, np.array(OSCURA) * 0.35, 0, jit=0)
    h = max(0.12, (alto - 0.31) / n)
    for i in range(n):
        w = ancho * (1 - 0.02 * i / n)
        N = M.por((rng.uniform(-0.004, 0.004), y, rng.uniform(-0.004, 0.004)), rng.uniform(-0.01, 0.01))
        if remate == 'roto' and i == n - 1:
            C = np.array([[-w / 2, 0, w / 2], [w / 2, 0, w / 2], [w / 2, 0, -w / 2], [-w / 2, 0, -w / 2], [-w / 2, h * 0.5, w / 2], [w / 2 * 0.8, h * 0.95, w / 2 * 0.9], [w / 2 * 0.7, h * 1.15, -w / 2], [-w / 2, h * 0.75, -w / 2]])
            S.esquinas(N(C), np.array(PIEDRA) * rng.uniform(0.85, 1.1), 0.8, 0.05, ('abajo',))
        else:
            S.sillar(N, w, h - 0.012, w, np.array(PIEDRA) * rng.uniform(0.85, 1.12), 0.45, 0.045, 0.005)
        y += h
    if remate == 'losa':
        S.sillar(M.por((0, y, 0), rng.uniform(-0.08, 0.08)), ancho * 1.3, 0.13, ancho * 1.3, PIEDRA, 0.5, 0.03, 0.015, quita=())
        S.sillar(M.por((0.03, y + 0.13, 0), rng.uniform(-0.12, 0.12), rng.uniform(-0.04, 0.04)), ancho * 1.85, 0.26, ancho * 1.6, np.array(PIEDRA) * 1.05, 1.0, 0.06, 0.04, quita=())
        y += 0.39
        for _ in range(4):
            musgo_en(M((np.array([rng.uniform(-0.6, 0.6) * ancho, y - 0.01, rng.uniform(-0.5, 0.5) * ancho])))[:3], rng.uniform(0.14, 0.3), alto=0.07, cae=0.07)
        for s in (-1, 1):
            f = M.v(np.array([0, 0, s]))
            cuelga(G['hiedra'], rng, M(np.array([rng.uniform(-0.2, 0.2), y - 0.02, s * ancho * 0.78])), f, ancho * 1.1, rng.uniform(0.35, 0.8), (2 + int(rng.integers(2)), 1), (0.40, 0.45, 0.32), 0.03)
        mata(G['hiedra'], rng, M(np.array([0.1, y, 0.0])), 0.25)
    elif remate == 'plano':
        S.sillar(M.por((0, y, 0), rng.uniform(-0.06, 0.06)), ancho * 1.38, 0.2, ancho * 1.38, np.array(PIEDRA) * 1.05, 0.95, 0.06, 0.02, quita=())
        y += 0.2
        musgo_en(M(np.array([0.05, y - 0.01, 0.0])), ancho * 0.5)
    if color and int((alto - 0.6) / 0.34) > 0:
        for c in caras:
            inscripcion(M.por((0, 0, 0), c * math.pi / 2).por((0, 0, ancho / 2 + 0.006)), color, 0, 0.45, min(alto - 0.12, 0.45 + 0.34 * int((alto - 0.6) / 0.34)), int((alto - 0.6) / 0.34), 0.25)
    for _ in range(4):
        g = rng.uniform(0, TAU)
        p = M(np.array([math.cos(g) * ancho * 0.85, 0.0, math.sin(g) * ancho * 0.85]))
        mata(G['hiedra'], rng, p, rng.uniform(0.16, 0.34))
        musgo_en(p, rng.uniform(0.08, 0.18))
    return M, y


# ---------- arcos de los portales ----------
def arco(x, z, y0, fondo, jambas, clave, aro, contra):
    """Arco de medio punto con hueco de 1,36 × 2 m que mira al sur. Las jambas envuelven las bases que dibuja el motor."""
    M = Marco((x, y0, z))
    r0, r1, ys = 0.69, 1.24, 1.32
    for s in (-1, 1):
        m = lambda xx, yy, zz=0.0: M.por((s * xx, yy, zz))
        ALMA.sillar(m(0.97, 0.1), 0.44, 1.22, fondo * 2 - 0.18, np.array(OSCURA) * 0.35, 0, jit=0)
        S.sillar(m(0.985, -0.06), 0.63, 0.62, fondo * 2 + 0.06, np.array(PIEDRA) * 0.95, 0.7, 0.03, 0.006)
        S.sillar(m(0.97, 0.56), 0.56, 0.36, fondo * 2 - 0.04, np.array(PIEDRA) * 1.08, 0.35, 0.035, 0.008)
        S.sillar(m(0.965, 0.92), 0.545, 0.33, fondo * 2 - 0.06, np.array(PIEDRA) * 0.96, 0.3, 0.035, 0.008)
        S.sillar(m(0.99, 1.24), 0.61, 0.13, fondo * 2 + 0.04, np.array(PIEDRA) * 1.12, 0.7, 0.025, 0.006, quita=())
        for cara in (0, 1):
            N = M.por((0, 0, 0), math.pi * cara)
            xx = s * (1 if cara == 0 else -1) * 0.965
            inscripcion(N.por((0, 0, fondo - 0.005)), jambas, xx, 0.62, 1.22, 2, 0.27)
        for _ in range(3):
            musgo_en(M(np.array([s * rng.uniform(1.0, 1.28), 0.555, rng.uniform(-1, 1) * fondo])), rng.uniform(0.07, 0.13), alto=0.04)
    n = 11
    for i in range(n):
        g0, g1 = math.pi * i / n, math.pi * (i + 1) / n
        cl = i == n // 2
        R = r1 + (0.16 if cl else rng.uniform(-0.03, 0.04))
        f = fondo - 0.04 + (0.07 if cl else rng.uniform(-0.015, 0.015))
        e = 0.0 if cl else 0.007
        g0, g1 = g0 + e, g1 - e
        q = lambda g, r, zz: [math.cos(g) * r, ys + math.sin(g) * r, zz]
        k = 0.10 if cl else 0
        C = np.array([q(g1, r0, f), q(g0, r0, f), q(g0, r0, -f), q(g1, r0, -f), q(g1 + k, R, f), q(g0 - k, R, f), q(g0 - k, R, -f), q(g1 + k, R, -f)])
        S.esquinas(M(C), np.array(PIEDRA) * (1.15 if cl else rng.uniform(0.88, 1.08)), 0.85, 0.035)
        gm, rm = (g0 + g1) / 2, (r0 + r1) / 2 + (0.05 if cl else 0)
        for cara in (0, 1):
            # la cara del vano con el glifo derecho según el radio
            F = M.por((0, ys, 0), math.pi * cara).por((0, 0, f + 0.004), 0, 0, (gm if cara == 0 else math.pi - gm) - math.pi / 2)
            col = clave if cl else aro
            runa(LUZ[col], G['surco'], F, 0, rm, 0.34 if cl else 0.21, ROMBO if cl else GLIFOS[(i * 3 + cara) % len(GLIFOS)])
            resplandor(HALO[col], F, 0, rm, 0.3 if cl else 0.2, 0.28 if cl else 0.24)
        if rng.random() < 0.8:
            musgo_en(M(np.array(q(gm, R - 0.01, rng.uniform(-0.6, 0.6) * f))), rng.uniform(0.1, 0.2), normal=(math.cos(gm), math.sin(gm) + 0.3, 0))
    for s in (-1, 1):
        cuelga(G['hiedra'], rng, M(np.array([s * 1.05, ys + 0.62, fondo - 0.02])), (0, 0, 1), 0.4, 0.55, (2, 1), (0.40, 0.45, 0.32), 0.02)
        if s in contra:                                           # losas de contrafuerte apoyadas en la jamba
            S.sillar(M.por((s * 1.62, -0.1, 0.02), 0, 0, s * 0.24), 0.36, 0.85, fondo * 1.7, np.array(PIEDRA) * 0.8, 0.9, 0.06, 0.05)
            S.sillar(M.por((s * 1.98, -0.1, 0.1), 0.3 * s, 0, s * 0.3), 0.34, 0.5, fondo * 1.4, np.array(PIEDRA) * 0.75, 0.9, 0.07, 0.06)
            for _ in range(5):
                p = M(np.array([s * rng.uniform(1.5, 2.2), 0.0, rng.uniform(-0.5, 0.6)]))
                mata(G['hiedra'], rng, p, rng.uniform(0.2, 0.42))


A, B = J['arcos']
# el paso libre queda al este del de entrada: ahí no hay contrafuerte
arco(A[0], A[1], 0.0, 0.32, VIOLETA, VIOLETA, CIAN, ())
arco(B[0], B[1], 2.4, 0.44, MAGENTA, CIAN, MAGENTA, (-1, 1))
penasco(8.55, 3.3, 0.72, 0.95, -0.05)
S.sillar(Marco((8.75, -0.1, 3.25), 0.2, 0, -0.1), 0.42, 0.42, 0.8, np.array(PIEDRA) * 0.8, 0.9, 0.07, 0.05)
S.sillar(Marco((8.3, -0.1, 3.5), -0.2, 0, -0.12), 0.36, 0.3, 0.6, np.array(PIEDRA) * 0.72, 0.9, 0.07, 0.05)


# ---------- puentes ----------
def puente(x0, x1, zc, w, y, R, imposta, flecha, llave=0.27):
    """Bóveda de dovelas a lo largo de x local (R: giro del puente) bajo un tablero a ras de y."""
    M = Marco((0, 0, 0), R) if R else Marco()
    c, a, hw = (x0 + x1) / 2, (x1 - x0) / 2 - 0.12, w / 2 + 0.24
    n = 13
    ang = np.linspace(0, math.pi, n + 1)
    q = lambda g, e, z: [c + math.cos(g) * (a + e), imposta + math.sin(g) * (flecha + e), z]
    lon = [-hw, -hw + 0.55, 0.12, hw - 0.5, hw]
    for i in range(n):
        for j in range(4):
            g0, g1, z0, z1 = ang[i] + 0.006, ang[i + 1] - 0.006, lon[j] + 0.004, lon[j + 1] - 0.004
            e0, e1 = rng.uniform(-0.03, 0.02), llave + rng.uniform(-0.02, 0.02)
            C = np.array([q(g1, e0, zc + z1), q(g0, e0, zc + z1), q(g0, e0, zc + z0), q(g1, e0, zc + z0), q(g1, e1, zc + z1), q(g0, e1, zc + z1), q(g0, e1, zc + z0), q(g1, e1, zc + z0)])
            C[:, 1] = np.minimum(C[:, 1], y - 0.03)
            S.esquinas(M(C), np.array(PIEDRA) * rng.uniform(0.75, 1.1), 0.35, 0.035)
    # enjutas y cornisa a los dos lados
    m = 9
    xs = np.linspace(x0, x1, m + 1)
    for i in range(m):
        for s in (-1, 1):
            g = [math.acos(np.clip((v - c) / (a + llave), -1, 1)) for v in (xs[i], xs[i + 1])]
            b = [imposta + math.sin(k) * (flecha + llave) - 0.05 for k in g]
            z0, z1 = zc + s * (hw - 0.05), zc + s * (hw - 0.4)
            if min(b) < y - 0.24:
                b = [min(v, y - 0.2) for v in b]
                C = np.array([[xs[i] + 0.006, b[0], z0], [xs[i + 1] - 0.006, b[1], z0], [xs[i + 1] - 0.006, b[1], z1], [xs[i] + 0.006, b[0], z1], [xs[i] + 0.006, y - 0.15, z0], [xs[i + 1] - 0.006, y - 0.15, z0], [xs[i + 1] - 0.006, y - 0.15, z1], [xs[i] + 0.006, y - 0.15, z1]])
                S.esquinas(M(C), np.array(PIEDRA) * rng.uniform(0.75, 1.05), 0.5, 0.03)
            z0, z1 = zc + s * (hw + 0.05), zc + s * (w / 2 + 0.02)
            C = np.array([[xs[i] + 0.006, y - 0.16, z0], [xs[i + 1] - 0.006, y - 0.16, z0], [xs[i + 1] - 0.006, y - 0.16, z1], [xs[i] + 0.006, y - 0.16, z1], [xs[i] + 0.006, y - 0.02, z0], [xs[i + 1] - 0.006, y - 0.02, z0], [xs[i + 1] - 0.006, y - 0.02, z1], [xs[i] + 0.006, y - 0.02, z1]])
            C += rng.uniform(-0.008, 0.004, C.shape)
            S.esquinas(M(C), np.array(PIEDRA) * rng.uniform(0.9, 1.1), 0.7, 0.025)
            if rng.random() < 0.55:
                f = M.v(np.array([0, 0, s]))
                cuelga(G['hiedra'], rng, M(np.array([(xs[i] + xs[i + 1]) / 2, y - 0.05, zc + s * (hw + 0.06)])), f, 0.45, rng.uniform(0.35, 0.9), (int(rng.integers(4)), 1))


def murete(p0, p1, y, ancho=0.27, alto=0.36, losa=0.45):
    """Pretil macizo sobre la línea del muro de la física."""
    p0, p1 = np.array(p0, float), np.array(p1, float)
    L = np.linalg.norm(p1 - p0)
    n = max(1, round(L / losa))
    ry = -math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    for i in range(n):
        q = p0 + (p1 - p0) * (i + 0.5) / n
        S.sillar(Marco((q[0], y - 0.02, q[1]), ry), L / n - 0.01, 0.27, ancho - 0.05, np.array(PIEDRA) * rng.uniform(0.75, 0.95), 0.2, 0.02, 0.006)
        S.sillar(Marco((q[0], y + 0.25, q[1]), ry), L / n - 0.008, alto - 0.25 + rng.uniform(-0.01, 0.015), ancho, np.array(PIEDRA) * rng.uniform(0.95, 1.2), 0.75, 0.03, 0.008)


def poste(x, z, y, alto=0.42, ancho=0.34):
    S.sillar(Marco((x, y - 0.03, z)), ancho, alto - 0.08, ancho, np.array(PIEDRA) * 0.92, 0.35, 0.03, 0.006)
    S.sillar(Marco((x, y + alto - 0.11, z)), ancho * 1.22, 0.14, ancho * 1.22, np.array(PIEDRA) * 1.12, 0.9, 0.035, 0.008, quita=())
    musgo_en((x + 0.04, y + alto + 0.025, z), ancho * 0.42)


def balaustre(p0, p1, y):
    """Pretil del puente del oeste: balaustres y pasamanos algo arqueado, como en las fotos."""
    p0, p1 = np.array(p0, float), np.array(p1, float)
    L, ry = np.linalg.norm(p1 - p0), -math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    n = 8
    alza = lambda t: 0.10 * math.sin(math.pi * t)
    for i in range(n):
        t = (i + 0.5) / n
        q = p0 + (p1 - p0) * t
        S.sillar(Marco((q[0], y - 0.02, q[1]), ry), L / n - 0.008, 0.13, 0.27, np.array(PIEDRA) * rng.uniform(0.8, 1.0), 0.5, 0.02, 0.005)
        S.sillar(Marco((q[0], y + 0.11, q[1]), ry), 0.15, 0.17 + alza(t), 0.15, np.array(PIEDRA) * rng.uniform(0.8, 1.0), 0.2, 0.02, 0.006)
        a0, a1 = p0 + (p1 - p0) * i / n, p0 + (p1 - p0) * (i + 1) / n
        lado = np.array([-(p1 - p0)[1], (p1 - p0)[0]]) / L * 0.12
        ya, yb = y + 0.27 + alza(i / n), y + 0.27 + alza((i + 1) / n)
        C = np.array([[*(a0 + lado), 0], [*(a1 + lado), 0], [*(a1 - lado), 0], [*(a0 - lado), 0]] * 2)[:, [0, 2, 1]]
        C[:, 1] = [ya, yb, yb, ya, ya + 0.12, yb + 0.12, yb + 0.12, ya + 0.12]
        S.esquinas(C, np.array(PIEDRA) * rng.uniform(0.95, 1.2), 0.7, 0.028)


oe, pi_ = H['model']['decks']
xo, zo0, zo1 = oe['a'][0], oe['b'][1], oe['a'][1]
# el del oeste corre a lo largo de z: se hace en x y se gira un cuarto
puente(-zo1, -zo0, xo, oe['w'], 1.0, math.pi / 2, -0.45, 0.98)
puente(pi_['b'][0], pi_['a'][0], pi_['a'][1], pi_['w'], 2.4, 0, 0.75, 1.25)
for s in (-1, 1):
    x = xo + s * 1.1
    balaustre((x, zo0 + 0.15), (x, zo1 - 0.15), 1.0)
    for z in (zo0, zo1):
        poste(x + s * 0.07, z + (0.07 if z == zo0 else -0.07), 1.0)
        murete((x + s * 0.16, z), (x + s * 0.55, z), 1.0, losa=0.4)
    z = pi_['a'][1] + s * 1.1
    murete((3.92, z), (8.0, z), 2.4)
    poste(7.93, z + s * 0.07, 2.4)
    poste(4.2, z + s * 0.07, 2.4)
    murete((8.0, z + s * 0.16), (8.0, z + s * 0.55), 2.4, losa=0.4)

# postes con rombo en el bastión del sur y en las esquinas, por fuera del muro
for x, z, y, ry in ((1.0, 11.95, 0, 0), (7.7, 11.95, 0, 0), (13.06, 7.0, 0, math.pi / 2), (-9.0, 11.92, 0, 0), (-12.96, 7.0, 0, -math.pi / 2), (-12.96, -9.3, 2.4, -math.pi / 2), (12.96, -9.3, 2.4, math.pi / 2), (-8.4, -13.96, 2.4, math.pi)):
    M = Marco((x, y, z), ry)
    for k in range(4):
        S.sillar(M.por((0, -0.62 * (k + 1), 0.0)), 0.46 + 0.05 * k, 0.61, 0.5 + 0.04 * k, np.array(PIEDRA) * rng.uniform(0.8, 1.05), 0.4, 0.035, 0.012)
    S.sillar(M, 0.42, 0.27, 0.46, PIEDRA, 0.3, 0.03, 0.01)
    S.sillar(M.por((0, 0.27, 0)), 0.54, 0.13, 0.56, np.array(PIEDRA) * 1.12, 0.95, 0.04, 0.012, quita=())
    musgo_en(M(np.array([0.05, 0.39, 0.0])), 0.18, alto=0.02)
    runa(None, G['surco'], M.por((0, 0, 0.245)), 0, 0.05, 0.25, ROMBO)

# ---------- pilares y monolitos ----------
S_, E_, N_, O_ = 0, 1, 2, 3
ALTO_DINTEL = min(TECHO(-6.05, -8.6, 1.5, 0.4) - 0.36, 2.44, *(TECHO(x, -8.6, 0.54) - 0.1 for x in (-7.1, -5.0)))      # apoya en los dos
for x, z, y0, alto, ancho, col, rem, ry, caras, pn in (
        # la altura la limita TECHO: cerca de la calle, bajos; los altos salen del foso o se apartan de la pista
        (-2.35, 13.3, -1.35, 2.2, 0.56, CIAN, 'plano', 0.05, (S_, O_, E_), (0.62, 0.62)),           # salida, a la derecha
        (-7.65, 13.2, -1.2, 2.0, 0.6, None, 'roto', 0.3, (), (0.75, 0.62)),                         # salida, a la izquierda
        (0.4, 18.6, suelo(0.4, 18.6), 2.5, 0.62, CIAN, 'plano', 0.1, (N_, O_, E_), None),            # pareja alta tras la escalinata
        (-10.9, 19.6, suelo(-10.9, 19.6), 2.3, 0.62, CIAN, 'losa', -0.25, (N_, O_, E_), None),
        (-14.6, 11.2, -1.0, 1.6, 0.6, None, 'roto', -0.4, (), (0.8, 0.8)),
        (-4.35, 6.9, -1.6, 2.1, 0.55, None, 'roto', 0.2, (), (0.72, 0.62)),                         # foso sur
        (0.0, 6.75, -1.7, 2.3, 0.54, CIAN, 'plano', -0.04, (S_, O_, E_), (0.62, 0.62)),
        (15.1, -11.9, 1.0, 2.6, 0.56, MAGENTA, 'losa', -0.5, (S_, O_), (0.85, 0.85)),               # pareja del noreste
        (15.4, -9.3, 0.8, 2.6, 0.56, MAGENTA, 'losa', -0.95, (S_, O_), (0.8, 0.8)),
        (4.55, -17.3, 1.3, 1.9, 0.55, None, 'losa', 0.15, (), (0.85, 0.8)),                          # sobre la poza
        (8.6, -16.6, 1.5, 1.7, 0.5, None, 'roto', 0.5, (), (0.8, 0.8)),
        (-7.1, -8.6, -0.7, ALTO_DINTEL + 0.72, 0.6, CIAN, 'nada', 0.0, (S_, E_, O_), (0.8, 0.8)),                   # pareja con dintel, en el foso
        (-5.0, -8.6, -0.7, ALTO_DINTEL + 0.72, 0.6, CIAN, 'nada', 0.0, (S_, E_, O_), (0.8, 0.8)),
        (7.1, -8.4, -0.6, 3.6, 0.56, CIAN, 'losa', 0.1, (S_, O_, E_), (0.75, 0.75)),                 # junto a la cascada del puente
        (-6.9, -2.9, -1.4, 3.2, 0.56, CIAN, 'plano', 0.08, (S_, E_), (0.75, 0.75)),
        (6.9, -4.3, -1.5, 3.2, 0.56, CIAN, 'plano', -0.1, (S_, O_), (0.75, 0.75)),
        (-6.9, 1.3, -1.4, 3.0, 0.56, None, 'roto', 0.2, (), (0.72, 0.72)),
        (-4.75, -3.85, 1.0, 0.95, 0.44, CIAN, 'roto', 0.3, (E_, S_), None),                          # plaza
        (-2.3, -3.85, 1.0, 0.9, 0.40, None, 'roto', 0.1, (), None),
        (4.85, -3.6, 1.0, 0.95, 0.42, CIAN, 'roto', -0.15, (O_, S_), None)):
    if pn:
        penasco(x, z, pn[0] + 0.2, pn[1] + 0.2, y0)
    pilar(x, z, y0, alto, ancho, col, rem, ry, caras, 0.25 if pn or abs(z) > 15 else 0.04)

# dintel de la pareja del foso
y = ALTO_DINTEL
S.sillar(Marco((-6.05, y, -8.6), 0.02, 0, 0.015), 3.0, 0.32, 0.72, np.array(PIEDRA) * 1.05, 1.0, 0.06, 0.03, quita=())
for k in range(5):
    musgo_en((-7.2 + 0.55 * k, y + 0.3, -8.6 + rng.uniform(-0.2, 0.2)), rng.uniform(0.14, 0.26), alto=0.03)
cuelga(G['hiedra'], rng, (-6.1, y + 0.02, -8.24), (0, 0, 1), 1.0, 0.8, (2, 1), (0.40, 0.45, 0.32), 0.03)

# arco roto del oeste: dos pilares con runas y el arranque de las dovelas
for z, s in ((1.75, -1), (-0.95, 1)):
    penasco(-17.15, z, 0.85, 0.85, 0.72)
    M, y = pilar(-17.15, z, 0.7, 1.75, 0.56, CIAN, 'nada', 0.0, (E_, S_))
    S.sillar(M.por((0, y, 0)), 0.74, 0.14, 0.74, np.array(PIEDRA) * 1.1, 0.7, 0.03, 0.01, quita=())
    # las dovelas van hacia el otro pilar (s: signo en z) y se cortan a medio camino
    c = np.array([-17.15, 0.7 + y + 0.14, z + s * 1.35])
    for i in range(3 if s < 0 else 2):
        g0, g1 = 0.40 * i + 0.01, 0.40 * (i + 1) - 0.01
        q = lambda g, r, x: [c[0] + x, c[1] + math.sin(g) * r, c[2] - s * math.cos(g) * r]
        C = np.array([q(g0, 1.08, 0.25), q(g0, 1.62, 0.25), q(g0, 1.62, -0.25), q(g0, 1.08, -0.25), q(g1, 1.08, 0.25), q(g1, 1.62, 0.25), q(g1, 1.62, -0.25), q(g1, 1.08, -0.25)]) + rng.uniform(-0.03, 0.03, (8, 3))
        S.esquinas(C, np.array(PIEDRA) * rng.uniform(0.85, 1.1), 0.9, 0.05)
        musgo_en(q((g0 + g1) / 2, 1.6, 0.0), 0.2, normal=(0, 1, -s * 0.8))
S.roca((-16.6, suelo(-16.6, 1.0) - 0.05, 1.0), 0.6, 0.35, 0.5, tinte=PIEDRA)

# ---------- braseros ----------
BRASEROS = [(-3.1, 2.4, -9.6, 'v', 1), (5.0, 2.4, -9.8, 'v', 1), (4.6, 1.0, -2.3, 'v', 1), (-4.5, 1.0, 1.9, 'a', 1), (-4.6, 1.0, 0.2, 'a', 0), (-4.4, 1.0, -1.7, 'a', 1), (3.35, 1.0, -3.75, 'a', 0)]
for x, y, z, c, tripode in BRASEROS:
    M = Marco((x, y, z), rng.uniform(0, 1))
    hierro, canto = np.array([0.085, 0.085, 0.12]), np.array([0.2, 0.19, 0.27])
    if tripode:
        S.sillar(M.por((0, -0.02, 0)), 0.56, 0.08, 0.56, np.array(PIEDRA) * 0.9, 0.5, 0.03, 0.012)
        for k in range(3):
            g = TAU * k / 3
            f = np.array([math.cos(g), 0, math.sin(g)])
            tubo(G['piedra'], M(np.array([f * 0.27 + Y * 0.04, f * 0.17 + Y * 0.22, f * 0.2 + Y * 0.42, f * 0.31 + Y * 0.56])), [0.032, 0.026, 0.028, 0.02], 5, hierro * 1.3)
        y1 = 0.34
    else:
        S.sillar(M.por((0, -0.02, 0)), 0.52, 0.14, 0.52, PIEDRA, 0.6, 0.035, 0.012)
        S.sillar(M.por((0, 0.12, 0), 0.1), 0.36, 0.2, 0.36, np.array(PIEDRA) * 0.95, 0.3, 0.035, 0.012)
        y1 = 0.28
    e = 1.0 if tripode else 0.84
    pf = np.array([(0.05, 0), (0.17, 0.03), (0.27, 0.11), (0.31, 0.2), (0.345, 0.215), (0.345, 0.25), (0.29, 0.25), (0.25, 0.17), (0.0, 0.15)]) * e
    torno(G['piedra'], M.por((0, y1, 0)), pf, 14, [hierro, hierro, hierro * 1.3, hierro * 1.4, canto, canto * 1.4, canto, hierro, hierro])
    for k in range(9):                                       # brasas
        g, r = rng.uniform(0, TAU), rng.uniform(0, 0.19) * e
        cojin(G['brasa' if c == 'v' else 'brasa_a'], rng, M(np.array([math.cos(g) * r, y1 + 0.17 * e, math.sin(g) * r])), 0.06, alto=0.03, n=5, col=(1, 1, 1), cae=0.02)
    resplandor(HALO[VIOLETA if c == 'v' else CIAN], M.por((0, y1 + 0.26, 0), 0, -math.pi / 2), 0, 0, 0.52, 0.52, 0.0)
    FIRES.append([round(x, 3), round(y + y1 + 0.19 * e, 3), round(z, 3), 0.62 if tripode else 0.52, FUEGO[c]])

# ---------- escalinata de la salida ----------
sx, sz = H['tee'][0], 14.66
n, dz, dy = 8, 0.40, 0.27
for i in range(n):
    y = -dy * (i + 1) + 0.02
    cortes = np.r_[-1.42, np.sort(rng.uniform(-0.75, 0.75, 2)) + [-0.15, 0.15], 1.42]
    for u0, u1 in zip(cortes, cortes[1:]):
        S.sillar(Marco((sx + (u0 + u1) / 2, y - 0.5, sz + dz * (i + 0.5) + 0.05), rng.uniform(-0.012, 0.012)), u1 - u0 - 0.01, 0.5 + rng.uniform(-0.02, 0.012), dz + 0.12, np.array(PIEDRA) * rng.uniform(0.85, 1.15), rng.uniform(0.2, 0.9), 0.03, 0.012)
    for s in (-1, 1):
        if rng.random() < 0.6:
            mata(G['hiedra'], rng, (sx + s * rng.uniform(1.0, 1.35), y, sz + dz * i + 0.1), rng.uniform(0.1, 0.22))
for s in (-1, 1):                                            # zancas: muro lateral y albardilla en cuesta
    for i in range(4):
        z0, z1 = sz + 0.82 * i, sz + 0.82 * (i + 1)
        y0, y1 = -dy * 0.82 / dz * i + 0.18, -dy * 0.82 / dz * (i + 1) + 0.18
        x0, x1 = sx + s * 1.43, sx + s * 1.86
        C = np.array([[x0, y1 - 1.6, z1], [x1, y1 - 1.6, z1], [x1, y1 - 1.6, z0], [x0, y1 - 1.6, z0], [x0, y1 - 0.01, z1], [x1, y1 - 0.01, z1], [x1, y0 - 0.01, z0], [x0, y0 - 0.01, z0]])
        S.esquinas(C + rng.uniform(-0.012, 0.012, C.shape), np.array(PIEDRA) * rng.uniform(0.75, 0.95), 0.3, 0.035)
        x0, x1 = x0 - s * 0.04, x1 + s * 0.05
        C = np.array([[x0, y1, z1], [x1, y1, z1], [x1, y0, z0], [x0, y0, z0], [x0, y1 + 0.17, z1], [x1, y1 + 0.17, z1], [x1, y0 + 0.17, z0], [x0, y0 + 0.17, z0]])
        S.esquinas(C + rng.uniform(-0.01, 0.01, C.shape), np.array(PIEDRA) * rng.uniform(1.0, 1.2), 0.85, 0.035)
    poste(sx + s * 1.66, sz + 3.5, -2.1, 0.62, 0.5)
    for i in range(5):                                       # losas y bloques que abrazan la escalera
        S.roca((sx + s * rng.uniform(2.1, 2.9), rng.uniform(-2.5, -2.1), sz + rng.uniform(0.2, 3.6)), rng.uniform(0.8, 1.3), rng.uniform(0.7, 1.5), rng.uniform(0.7, 1.1), tinte=np.array(PIEDRA) * 0.75, musgo=0.9)
for i in range(16):
    x, z = sx + rng.uniform(-2.2, 2.2), sz + rng.uniform(3.4, 6.6)
    S.sillar(Marco((x, suelo(x, z) - 0.12, z), rng.uniform(0, 3), rng.uniform(-0.05, 0.05)), rng.uniform(0.5, 1.0), 0.24, rng.uniform(0.4, 0.8), np.array(PIEDRA) * 0.85, 0.8, 0.05, 0.05)
# la escalera rota que baja de la calle al foso
for i in range(7):
    if i == 4:
        continue
    y = -0.30 * i - 0.36
    for u0, u1 in ((-1.18, -0.42), (-0.4, 0.45), (0.47, 1.18)):
        if (i, u0) in ((2, -1.18), (5, 0.47), (3, 0.47)):
            continue
        S.sillar(Marco((-2.15 + (u0 + u1) / 2, y - 0.42, 7.95 - 0.36 * i), rng.uniform(-0.05, 0.05), rng.uniform(-0.03, 0.03)), u1 - u0, 0.42, 0.46, np.array(PIEDRA) * rng.uniform(0.7, 1.05), 0.8, 0.04, 0.03)
penasco(-2.15, 6.4, 1.15, 1.2, -1.7)

# remate de bloques en la esquina de la terraza (noroeste) y bloques caídos
penasco(-11.75, -14.0, 1.5, 1.0, 2.2)
for x, y, z, w, h, ry in ((-12.5, 2.2, -13.9, 0.85, 0.45, 0.2), (-11.5, 2.2, -14.1, 0.95, 0.5, -0.1), (-10.6, 2.15, -14.3, 0.8, 0.4, 0.3), (-12.0, 2.65, -13.95, 0.85, 0.42, 0.5), (-11.2, 2.7, -14.1, 0.7, 0.36, -0.3), (-11.65, 3.07, -14.0, 0.75, 0.42, 0.15)):
    if y + h > TECHO(x, z, w / 2, 0.3):
        continue
    S.sillar(Marco((x, y, z), ry, rng.uniform(-0.05, 0.05)), w, h, 0.6, np.array(PIEDRA) * rng.uniform(0.85, 1.1), 0.9, 0.06, 0.04)

# ---------- peñascos que arropan el anillo ----------
for x, z, rx, rz, y in ((-13.7, 5.2, 0.9, 1.3, -0.5), (-13.8, 8.0, 0.8, 1.0, -0.9), (-11.9, 12.2, 1.1, 0.8, -0.55), (-9.4, 13.0, 1.0, 0.8, -1.1), (-13.7, -6.6, 0.95, 1.1, 0.6), (-13.8, -8.9, 0.9, 1.1, 1.7), (-13.6, -11.6, 0.9, 1.0, 1.9),
                       (-8.0, -14.7, 1.1, 0.8, 1.7), (-5.2, -14.6, 1.2, 0.8, 1.9), (-2.9, -15.4, 1.0, 0.9, 1.6), (10.7, -14.6, 1.3, 0.9, 1.9), (12.9, -13.6, 1.1, 1.0, 1.8), (14.0, -7.0, 0.8, 1.0, 0.8), (13.9, -4.9, 0.6, 0.8, -0.6),
                       (14.0, -1.5, 0.9, 1.0, -0.3), (15.3, 1.0, 0.9, 1.1, -0.9), (15.4, 4.4, 0.9, 1.2, -0.7), (14.1, 7.3, 0.9, 0.9, -0.8), (12.4, 11.6, 0.8, 0.8, -1.4), (5.4, 12.7, 1.1, 0.8, -1.3), (-0.6, 13.2, 1.0, 0.9, -1.2),
                       (-8.6, 6.7, 0.8, 1.0, -0.4), (-8.55, 1.6, 0.8, 1.1, -0.2), (-8.6, -0.7, 0.75, 0.8, 0.6), (-8.6, -6.2, 0.75, 1.2, 0.5), (-8.0, -9.7, 1.1, 0.75, 1.5), (-5.6, -9.75, 1.0, 0.7, 1.3), (8.6, -3.0, 0.7, 0.9, -0.3), (8.6, 0.2, 0.75, 1.0, -0.9),
                       (8.0, 7.7, 1.1, 0.75, -0.6), (4.9, 7.8, 1.0, 0.7, -0.9), (2.8, 7.75, 0.9, 0.65, -1.4), (8.75, -9.2, 0.6, 0.8, 1.5)):
    if calle(x, z) > 0.35 + min(rx, rz) * 0.3:
        penasco(x, z, rx, rz, y)
# cantos sueltos por el foso, las orillas y el bosque
for _ in range(46):
    x, z = rng.uniform(-24, 24), rng.uniform(-22, 24)
    if lee('d_macizo', x, z) < 0.9:
        continue
    w = rng.uniform(0.35, 1.25)
    S.roca((x, suelo(x, z) - 0.22 * w, z), w * 1.2, w * 0.8, w, musgo=rng.uniform(0.3, 1), tinte=np.array(OSCURA) * rng.uniform(0.9, 1.5))

# ---------- enlosado suelto y hierba de la plaza ----------
def libre(x, z):
    return calle(x, z) > 0.42 and all(math.hypot(x - q[0], z - q[2]) > 0.5 for q in BRASEROS)


tx0, tz0, tx1, tz1 = J['terraza']
for _ in range(130):
    x, z = rng.uniform(tx0 + 0.3, tx1 - 0.3), rng.uniform(tz0 + 0.3, tz1 - 0.3)
    if lee('d_macizo', x, z) > -0.3 or not libre(x, z):
        continue
    r = rng.random()
    if r < 0.3:
        S.sillar(Marco((x, 0.93, z), rng.uniform(0, 3), rng.uniform(-0.03, 0.03), rng.uniform(-0.03, 0.03)), rng.uniform(0.35, 0.7), 0.1, rng.uniform(0.3, 0.55), np.array(PIEDRA) * rng.uniform(0.75, 1.1), 0.5, 0.03, 0.03)
    elif r < 0.65:
        mata(G['hiedra'], rng, (x, 0.98, z), rng.uniform(0.12, 0.3))
    else:
        musgo_en((x, 0.985, z), rng.uniform(0.12, 0.35), alto=0.04, cae=0.01)
# pretil bajo y roto de la plaza
for (p0, p1) in (((tx0, tz0), (tx0, tz1)), ((tx1, tz1), (tx1, tz0)), ((tx0, tz1), (-0.7, tz1)), ((2.75, tz1), (tx1, tz1)), ((tx0, tz0), (-0.6, tz0)), ((2.6, tz0), (tx1, tz0))):
    p0, p1 = np.array(p0), np.array(p1)
    L = np.linalg.norm(p1 - p0)
    ry, v = -math.atan2(p1[1] - p0[1], p1[0] - p0[0]), 0
    while v < L - 0.2:
        w = min(rng.uniform(0.45, 0.8), L - v)
        q = p0 + (p1 - p0) * (v + w / 2) / L
        if rng.random() < 0.8 and TECHO(q[0], q[1], 0.25) > 1.42:
            S.sillar(Marco((q[0], 0.95, q[1]), ry + rng.uniform(-0.03, 0.03)), w - 0.015, rng.uniform(0.2, 0.3), 0.36, np.array(PIEDRA) * rng.uniform(0.9, 1.15), 0.8, 0.045, 0.018)
        v += w

# ---------- agua ----------
def caida(p, f, w, y0, y1, alcance=0.5):
    """Cascada: sale por el labio en p hacia f y cae de y0 a y1. v baja con el agua (el motor corre el mapa en ese eje)."""
    f = unit(np.array([f[0], 0, f[1]]))
    s = np.array([f[2], 0, -f[0]])
    h = y0 - y1
    pf = [(-0.5, 0.03), (0, 0.0), (0.16, -0.06), (0.3, -0.26), (0.38, -0.55)]
    pf += [(0.38 + (alcance - 0.3) * (i / 5) ** 0.7, -0.55 - (h - 0.55) * i / 5) for i in range(1, 6)] if h > 1 else [(0.42, -h)]
    pf = np.array(pf)
    l = np.r_[0, np.cumsum(np.hypot(*np.diff(pf, axis=0).T))]
    for m, ancho, saca, cols, fase in ((G['caida'], w, 0.0, 5, 0.0), (G['espuma'], w * 0.92, 0.07, 4, 0.37)):
        u = np.linspace(-1, 1, cols + 1)
        k = ancho / 2 * (1 + 0.16 * suave(0.5, h, -pf[:, 1]))
        P = np.asarray(p, float) + Y * (y0 - p[1]) + s * (u[None, :, None] * k[:, None, None]) + f * (pf[:, :1] + saca * suave(0, 0.3, pf[:, :1]) + 0.12 * (1 - u ** 2)[None])[..., None] + Y * pf[:, 1][:, None, None]
        P += s * (0.05 * np.sin(l[:, None] * 2 + np.arange(cols + 1) + fase * 9))[..., None]
        uv = np.stack(np.broadcast_arrays(((u + 1) / 2 * ancho * 0.62 + fase)[None], (l * 0.33)[:, None]), -1)
        c = cols + 1
        i, j = np.meshgrid(np.arange(len(pf) - 1), np.arange(cols), indexing='ij')
        q = (i * c + j).ravel()
        t = np.concatenate([np.stack([q, q + c, q + c + 1], 1), np.stack([q, q + c + 1, q + 1], 1)])
        m.mete(P.reshape(-1, 3), np.tile(unit(f + Y * 0.6), (P.shape[0] * c, 1)), uv.reshape(-1, 2), (1, 1, 1), t)
    for i in range(7):                                       # rocas al pie
        g = rng.uniform(-1, 1)
        q = np.asarray(p) + f * (alcance + rng.uniform(0.2, 0.9)) + s * g * (w / 2 + 0.5)
        r = rng.uniform(0.3, 0.65)
        S.roca((q[0], y1 - 0.42 * r, q[2]), r * 1.3, r, r, musgo=0.5)


def lamina_agua(x0, x1, z0, z1, y, paso=0.8, recorta=None):
    nx, nz = max(1, round((x1 - x0) / paso)), max(1, round((z1 - z0) / paso))
    gx, gz = np.meshgrid(np.linspace(x0, x1, nx + 1), np.linspace(z0, z1, nz + 1))
    P = np.stack([gx.ravel(), np.full(gx.size, y), gz.ravel()], 1)
    i, j = np.meshgrid(np.arange(nz), np.arange(nx), indexing='ij')
    q = (i * (nx + 1) + j).ravel()
    t = np.concatenate([np.stack([q, q + nx + 1, q + nx + 2], 1), np.stack([q, q + nx + 2, q + 1], 1)])
    if recorta is not None:
        t = t[recorta(P[:, 0], P[:, 2])[t].any(1)]
        u, inv = np.unique(t, return_inverse=True)
        P, t = P[u], inv.reshape(-1, 3)
    G['arroyo'].mete(P, np.tile([0, 1.0, 0], (len(P), 1)), P[:, [0, 2]] / 3.1, (1, 1, 1), t)


lamina_agua(-26, 28, -14, 43, AGUA, 1.5, lambda x, z: (lee('tgy', x, z) < AGUA + 0.12) & (lee('d_macizo', x, z) > -0.8))
# 1 y 2: poza junto al arco de salida, cascada al canal del puente de piedra y otra del canal al foso
lamina_agua(4.9, 7.6, -16.9, -14.55, 1.72)
for q in ((4.7, -14.9, 0.7), (7.8, -15.0, 0.8), (6.2, -17.3, 1.4), (5.0, -17.0, 0.9), (7.9, -16.9, 0.9)):
    S.roca((q[0], 1.1, q[1]), q[2] * 1.2, 0.95, q[2], tinte=np.array(PIEDRA) * 0.75, musgo=0.9)
for x, z, r, y in ((6.3, -15.7, 1.75, 1.5), (4.9, -15.6, 0.9, 1.75), (7.9, -15.7, 0.9, 1.75)):
    penasco(x, z, r, 1.1, y)
caida((6.2, 1.75, -14.4), (0, 1), 1.5, 1.75, 0.12, 0.45)
lamina_agua(4.6, 7.6, -14.2, -10.15, 0.10, 0.6)
for z in (-13.4, -12.0, -10.75):
    for x in (4.75, 6.1, 7.45):
        S.sillar(Marco((x, -3.0, z), rng.uniform(-0.05, 0.05)), 1.35, 3.02, 1.38, np.array(OSCURA) * 1.1, 0.5, 0.08, 0.04)
for x, z in ((4.5, -13.6), (7.75, -13.7), (4.45, -10.3), (7.75, -10.35), (5.4, -10.12), (6.9, -10.1)):
    S.roca((x, -0.2, z), 0.6, 0.5, 0.5, musgo=0.8)
caida((6.15, 0.13, -10.05), (0, 1), 1.35, 0.13, AGUA, 0.45)
# 3: el desagüe de la plaza
canal = np.array(J['canal'])
cxm, czm = 1.0, canal[:, 1].max()
S.sillar(Marco((cxm, -0.6, 4.35)), 2.9, 0.98, 3.0, np.array(OSCURA) * 1.1, 0.2, 0.05, 0.02)
lamina_agua(-0.3, 2.3, 2.5, 5.72, 0.47, 0.5)
caida((cxm, 0.48, 5.72), (0, 1), 1.9, 0.48, AGUA, 0.5)
for s in (-1, 1):
    S.sillar(Marco((cxm + s * 1.3, -0.2, 5.75)), 0.5, 1.18, 0.5, PIEDRA, 0.9, 0.05, 0.03)
# 4: alcantarilla del este, con su chorro al arroyo de fuera; y arco de desagüe al sur
def boca(x, z, ry, y, r=0.72, sal=0.62):
    M = Marco((x, y, z), ry)
    g = np.linspace(0, math.pi, 13)
    P = np.array([[0, 0, sal - 0.05]] + [[math.cos(q) * r, math.sin(q) * r, sal - 0.05] for q in g] + [[-r, -1.3, sal - 0.05], [r, -1.3, sal - 0.05]])
    k = np.array([(0, i, i + 1) for i in range(1, 13)] + [(0, 13, 14), (0, 14, 15), (0, 15, 1)])
    G['sombra'].mete(M(P), M.v(np.tile([0, 0, 1.0], (len(P), 1))), P[:, :2], (0.012, 0.018, 0.02), k)
    for i in range(9):
        g0, g1 = math.pi * i / 9 + 0.01, math.pi * (i + 1) / 9 - 0.01
        q = lambda g, rr, zz: [math.cos(g) * rr, math.sin(g) * rr, zz]
        R = r + 0.3 + rng.uniform(-0.03, 0.04)
        C = np.array([q(g1, r, sal + 0.16), q(g0, r, sal + 0.16), q(g0, r, 0), q(g1, r, 0), q(g1, R, sal + 0.16), q(g0, R, sal + 0.16), q(g0, R, 0), q(g1, R, 0)])
        S.esquinas(M(C), np.array(PIEDRA) * rng.uniform(0.85, 1.1), 0.7, 0.035)
    for s in (-1, 1):
        S.sillar(M.por((s * (r + 0.15), -1.3, sal / 2 + 0.08)), 0.32, 1.3, sal + 0.2, np.array(PIEDRA) * 0.9, 0.5, 0.035, 0.015)


boca(12.5, -7.35, math.pi / 2, 0.15)
S.sillar(Marco((13.0, -0.95, -7.35)), 1.5, 0.42, 1.35, np.array(PIEDRA) * 0.85, 0.9, 0.05, 0.03)
caida((13.72, -0.5, -7.35), (1, 0), 1.0, -0.5, AGUA, 0.5)
boca(2.2, 11.5, 0, -1.75)
# 5: el salto del oeste, de una peña al arroyo
for x, z, r, y in ((-20.6, -7.4, 1.9, 1.3), (-19.0, -9.2, 1.5, 1.9), (-21.2, -4.9, 1.5, 1.2), (-22.8, -8.6, 2.0, 2.4)):
    penasco(x, z, r, r, y)
S.sillar(Marco((-19.6, 0.55, -6.55), 0.5), 1.9, 0.5, 1.5, np.array(OSCURA) * 1.3, 0.9, 0.08, 0.06)
lamina_agua(-21.4, -19.3, -7.9, -6.1, 1.14, 0.7)
caida((-18.95, 1.12, -6.15), (0.86, 0.5), 1.5, 1.12, AGUA, 0.7)

# ---------- misterio ----------
# círculo de monolitos en una loma del noroeste, con una piedra que flota en medio
cx, cz = -25.5, -20.5
for k in range(8):
    g = TAU * k / 8 + 0.2
    x, z = cx + math.cos(g) * 4.2, cz + math.sin(g) * 4.2
    y, h = suelo(x, z), rng.uniform(2.6, 3.9)
    M = Marco((x, y - 0.4, z), math.atan2(cx - x, cz - z), rng.uniform(-0.12, 0.08), rng.uniform(-0.08, 0.08))
    S.sillar(M, 0.95, h, 0.55, np.array(PIEDRA) * 0.8, 0.9, 0.1, 0.09)
    for i in range(3):
        runa(LUZ[CIAN], G['surco'], M.por((0, 0, 0.36)), 0, 1.3 + i * 0.6, 0.45, GLIFOS[(k * 3 + i) % len(GLIFOS)])
    resplandor(HALO[CIAN], M.por((0, 0, 0.36)), 0, 1.9, 0.6, 1.2)
bob = Malla()
SB = Cantera(bob, rng)
SB.sillar(Marco((0, 0, 0), 0.4, 0.5, 0.62), 0.8, 0.8, 0.8, PIEDRA, 0.4, 0.12, 0.05, quita=(), centro=True)
SB.vacia()
# figura encapuchada, medio hundida, al fondo de la calle del este
M = Marco((17.6, suelo(17.6, -18.2) - 1.0, -18.2), -0.42, 0.10, 0.10)
gris = np.array(PIEDRA) * 0.72


def bulto(o, r, col=gris, corta=1.0, n=14, k=8):
    """Elipsoide con surcos de paño."""
    a_, b_ = np.linspace(0, TAU, n + 1), np.linspace(-math.pi / 2, math.pi / 2, k + 1)
    N = np.stack([np.cos(b_)[:, None] * np.cos(a_), np.repeat(np.sin(b_)[:, None], n + 1, 1), np.cos(b_)[:, None] * np.sin(a_)], -1)
    P = N * np.array(r) * (1 + corta * 0.05 * np.sin(a_ * 7 + b_[:, None] * 2))[..., None] + np.array(o)
    i, j = np.meshgrid(np.arange(k), np.arange(n), indexing='ij')
    q = (i * (n + 1) + j).ravel()
    t = np.concatenate([np.stack([q, q + n + 1, q + n + 2], 1), np.stack([q, q + n + 2, q + 1], 1)])
    pp = M(P.reshape(-1, 3))
    nn = M.v((N / np.array(r)).reshape(-1, 3))
    c = np.array(col) * (0.8 + 0.4 * ruido(pp, 1.4))[:, None]
    km = np.clip((nn[:, 1:2] - 0.35) * 1.6, 0, 0.85) * (0.3 + ruido(pp, 1.1))[:, None]
    G['piedra'].mete(pp, nn, np.stack([np.tile(a_ / TAU * 4, k + 1), np.repeat(b_ * 1.2, n + 1)], 1), c * (1 - km) + np.array(MUSGO) * km, t)


bulto((0, 0.9, 0), (2.1, 2.0, 1.45))
bulto((0, 3.35, 0.12), (0.92, 1.25, 1.0), corta=0.6)
bulto((0, 3.2, 0.72), (0.56, 0.78, 0.5), (0.03, 0.035, 0.045), 0)
for s in (-1, 1):
    N_o = M.por((s * 0.2, 3.32, 1.235))
    runa(LUZ[VIOLETA], G['surco'], N_o, 0, 0, 0.12, [((.2, .7), (.8, .7))], 0.5)
    resplandor(HALO[VIOLETA], N_o, 0, 0, 0.28, 0.2)
    bulto((s * 0.55, 2.1, 1.35), (0.42, 0.36, 0.4), gris * 1.15, 0.3, 10, 6)
S.sillar(M.por((0, -0.6, 1.62)), 0.34, 2.7, 0.14, np.array(PIEDRA) * 0.9, 0.3, 0.05, 0.02, quita=())
S.sillar(M.por((0, 2.05, 1.62)), 1.25, 0.2, 0.22, np.array(PIEDRA) * 0.95, 0.6, 0.05, 0.02, quita=())
S.sillar(M.por((0, 2.25, 1.62)), 0.18, 0.62, 0.18, np.array(PIEDRA) * 0.9, 0.4, 0.04, 0.02, quita=())
for i in range(3):
    runa(LUZ[VIOLETA], G['surco'], M.por((0, 0, 1.70)), 0, 0.75 + i * 0.4, 0.28, GLIFOS[i + 2])
# puerta sellada en un risco del norte
pz = -21.6
py = suelo(-6.5, pz + 1.2) - 0.2
for x, z, r, y in ((-10.0, pz - 1.0, 2.2, py + 4.6), (-3.0, pz - 1.0, 2.2, py + 4.3), (-6.5, pz - 2.2, 2.6, py + 5.6), (-12.8, pz - 0.6, 1.9, py + 3.0), (-0.2, pz - 1.4, 1.8, py + 2.7)):
    penasco(x, z, r, r * 0.8, y)
M = Marco((-6.5, py, pz + 0.55))
for s in (-1, 1):
    for i in range(4):
        S.sillar(M.por((s * 1.55, 0.85 * i, 0.1), rng.uniform(-0.03, 0.03)), 0.75, 0.84, 0.9, np.array(PIEDRA) * rng.uniform(0.8, 1.0), 0.5, 0.06, 0.02)
    S.sillar(M.por((s * 0.6, 0, -0.1)), 1.18, 3.3, 0.4, np.array(PIEDRA) * 0.62, 0.3, 0.04, 0.01)
S.sillar(M.por((0, 3.4, 0.15)), 4.3, 0.75, 1.05, np.array(PIEDRA) * 0.95, 1.0, 0.08, 0.04, quita=())
S.sillar(M.por((0, 4.15, 0.1)), 2.4, 0.5, 0.8, np.array(PIEDRA) * 0.9, 1.0, 0.08, 0.04)
F = M.por((0, 1.75, 0.115))
for k in range(20):                                          # el sello: aro de tramos, glifos y rombo
    g = TAU * k / 20
    q = lambda g, r: (0.5 + math.cos(g) * r, 0.7 + math.sin(g) * r)
    runa(LUZ[MAGENTA], G['surco'], F, 0, 0, 1.4, [(q(g, 0.95), q(g + TAU / 20, 0.95))], 0.045)
    if k % 4 == 0:
        runa(LUZ[MAGENTA], G['surco'], F, math.cos(g + 0.3) * 0.68, math.sin(g + 0.3) * 0.68, 0.34, GLIFOS[k // 4 + 1])
runa(LUZ[MAGENTA], G['surco'], F, 0, 0, 0.62, ROMBO)
resplandor(HALO[MAGENTA], F, 0, 0, 1.5, 1.5)
ALMA.vacia()
S.vacia()

# ---------- suelos ----------
PTS, ALT = D['pts'], D['alt']
for capa, m, rep, dy_ in (('cesped', 'cesped', 1.6, 0.0), ('losas', 'losas', 2.4, 0.0), ('tablero', 'losas', 2.4, 0.0), ('patio', 'losas', 2.4, -0.012)):
    t = D['t_' + capa]
    u, inv = np.unique(t, return_inverse=True)
    t = inv.reshape(-1, 3)
    P = np.stack([PTS[u, 0], ALT[u] + dy_, PTS[u, 1]], 1)
    N = np.zeros_like(P)
    fn = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]])
    for k in range(3):
        np.add.at(N, t[:, k], fn)
    assert (fn[:, 1] > -1e-9).all(), capa
    if capa == 'cesped':
        g = ruido(P, 0.35)[:, None]
        c = np.array([0.80, 0.86, 0.78]) * (0.80 + 0.36 * g) * (0.93 + 0.14 * ruido(P, 1.7)[:, None])
        b = suave(0.62, 0.8, ruido(P + 40, 0.8))[:, None] * suave(-0.55, -0.15, lee('d_calle', P[:, 0], P[:, 2]))[:, None]
        c = c * (1 - 0.55 * b) + np.array(TIERRA) * 0.9 * 0.55 * b
    else:
        c = np.array([0.92, 0.92, 0.95]) * (0.78 + 0.4 * ruido(P, 0.7)[:, None])
        k = suave(0.55, 0.8, ruido(P + 9, 0.9))[:, None] * (0.8 if capa == 'patio' else 0.45)
        c = c * (1 - k) + np.array([0.42, 0.62, 0.2]) * k
    G[m].mete(P, unit(N), P[:, [0, 2]] * [1, -1] / rep, c, t)

# ---------- terreno ----------
P = np.stack([D['tx'], D['ty'], D['tz']], 1)
t = D['tt']
fn = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]])
assert (fn[:, 1] > 0).mean() > 0.99
N = np.zeros_like(P)
for k in range(3):
    np.add.at(N, t[:, k], fn)
N = unit(N)
g, g2 = ruido(P, 0.28)[:, None], ruido(P + 30, 0.95)[:, None]
verde = np.array([0.095, 0.125, 0.070]) + (np.array([0.200, 0.235, 0.120]) - [0.095, 0.125, 0.070]) * (0.65 * g + 0.35 * g2)
c = verde * (0.8 + 0.4 * g2)
k = np.clip(suave(0.50, 0.72, g2) * 0.8 + (1 - suave(0.72, 0.9, N[:, 1:2])) * 0.8, 0, 1)
c = c * (1 - k) + np.array([0.260, 0.190, 0.135]) * (0.55 + 0.5 * g) * k
# de lejos, un solo tono frío: el grano por vértice se ve en bandas y las lomas tienen que perderse en la niebla
k = suave(17, 34, np.hypot(P[:, 0], P[:, 2]))[:, None]
c = c * (1 - k) + np.array([0.095, 0.122, 0.112]) * k
k = (1 - suave(AGUA - 0.15, AGUA + 0.75, P[:, 1]))[:, None]
c = c * (1 - k) + np.array([0.17, 0.155, 0.13]) * (0.7 + 0.7 * g2) * k
G['terreno'].mete(P, N, P[:, [0, 2]] / 3.0, c, t)

# ---------- vegetación ----------
def sitios(n, x0, x1, z0, z1, ok):
    out, intentos = [], 0
    while len(out) < n and intentos < n * 60:
        intentos += 1
        x, z = rng.uniform(x0, x1), rng.uniform(z0, z1)
        if ok(x, z, suelo(x, z)):
            out.append((x, z))
    return out


tierra_firme = lambda x, z, y: lee('d_macizo', x, z) > 0.75 and y > AGUA + 0.2
for x, z in sitios(74, -21, 22, -21, 23, tierra_firme):
    helecho(G['hojas'], rng, (x, suelo(x, z) - 0.03, z), rng.uniform(0.45, 1.15), int(rng.integers(6, 9)))
for x, z in sitios(330, -20, 21, -20, 23, tierra_firme):
    mata(G['hiedra'], rng, (x, suelo(x, z) - 0.04, z), rng.uniform(0.25, 0.65), (2 if rng.random() < 0.65 else 3, 0))
for x, z in sitios(26, -20, 20, -20, 22, tierra_firme):
    mata(G['hiedra'], rng, (x, suelo(x, z) - 0.03, z), rng.uniform(0.35, 0.6), (1, 3), tono=1.4)
for x, z in sitios(40, -22, 22, -22, 24, tierra_firme):
    mata(G['hiedra'], rng, (x, suelo(x, z) - 0.05, z), rng.uniform(0.6, 1.3), (2, 3))


def seta(x, y, z, h, color):
    M = Marco((x, y - 0.03, z), rng.uniform(0, 6), rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18))
    torno(G['musgo'], M, np.array([(0.10, 0), (0.06, 0.35), (0.05, 0.86)]) * h, 4, np.array([0.55, 0.6, 0.62]))
    r = 0.42 if color == CIAN else 0.33
    tinte = (0.10, 0.42, 0.55) if color == CIAN else (0.34, 0.17, 0.55)      # laminillas y borde oscuros, sombrero claro
    torno(G['seta_c' if color == CIAN else 'seta_v'], M, np.array([(0.05, 0.80), (r * 0.9, 0.70), (r, 0.76), (r * 0.72, 0.98), (r * 0.3, 1.1), (0, 1.12)]) * h, 7, np.array(tinte)[None] * np.array([0.35, 0.55, 0.8, 1.0, 0.75, 0.6])[:, None])
    resplandor(HALO[CIAN if color == CIAN else VIOLETA], Marco((x, y + h * 0.8, z), rng.uniform(-0.6, 0.6), -0.5), 0, 0, h * 0.95, h * 0.95, 0.0)


for gx_, gz_, col in ((-15.4, -9.5, CIAN), (-16.3, 1.6, CIAN), (-15.6, 13.2, CIAN), (-9.8, 15.6, CIAN), (17.4, -6.5, VIOLETA), (18.6, 0.4, VIOLETA), (17.9, 9.4, VIOLETA), (12.6, 14.6, VIOLETA), (-16.0, -14.8, CIAN), (4.8, 15.8, CIAN), (10.5, -17.8, VIOLETA), (-9.5, -17.3, CIAN)):
    for _ in range(3):
        x, z = gx_ + rng.normal(0, 0.55), gz_ + rng.normal(0, 0.55)
        if tierra_firme(x, z, suelo(x, z)):
            seta(x, suelo(x, z), z, rng.uniform(0.3, 0.95), col)
for x, y, z, col in ((-4.95, 1.0, 1.3, CIAN), (5.1, 1.0, -0.9, VIOLETA), (-4.95, 1.0, 3.3, CIAN), (3.3, 2.4, -15.3, VIOLETA), (-1.0, 2.4, -15.45, CIAN), (-7.0, 0.0, 12.8, CIAN)):
    for _ in range(3):
        seta(x + rng.normal(0, 0.13), y, z + rng.normal(0, 0.13), rng.uniform(0.13, 0.27), col)


# ---------- árboles ----------
def arbol(semilla, r0, alto, ramas, hojas, torsion):
    """Un tipo de árbol torcido, en el origen: (madera, hojas)."""
    R = np.random.default_rng(semilla)
    mad, hoj = Malla(), Malla()
    marron = np.array([0.42, 0.38, 0.35])

    def tono(P, alt=1.0):
        P = np.asarray(P)
        k = np.clip(0.75 - P[:, 1] / (alto * 1.1), 0, 0.6)[:, None] * (0.5 + ruido(P + semilla, 0.9)[:, None])
        return (marron * (1 - k) + np.array([0.24, 0.32, 0.17]) * k) * alt

    def ramo(p, d, e):
        for _ in range(hojas):
            q = p + R.normal(0, 0.55, 3) * e
            u = unit(R.normal(0, 1, 3) * [1, 0.45, 1])
            v = unit(np.cross(u, R.normal(0, 1, 3)))
            w = R.uniform(0.6, 0.95) * e
            n = unit(unit(q - [0, alto * 0.8, 0]) * 0.5 + Y * 1.4)              # casi al cielo: ninguna cara a contraluz
            k = R.uniform(0.75, 1.05)
            lamina(hoj, [(q - u * w - v * w, q + u * w - v * w), (q - u * w + v * w, q + u * w + v * w)], (int(R.integers(4)), 2), np.array([0.46, 0.52, 0.46]) * k, normal=n)

    def crece(p, d, l, r, nivel):
        P, rr, m = [np.array(p)], [r], (9, 5, 4)[nivel]
        giro_ = R.uniform(0, TAU)
        for i in range(m):
            giro_ += torsion
            lado = np.array([math.cos(giro_), 0, math.sin(giro_)])
            d = unit(d + lado * (0.42 if nivel else 0.27) + R.normal(0, 0.13 if nivel else 0.09, 3) + Y * (0.05 if nivel < 2 else -0.05))
            P.append(P[-1] + d * l / m)
            rr.append(r * (1 - (0.62 if nivel else 0.42) * (i + 1) / m))
        if nivel == 0:
            rr[0], rr[1] = r * 1.45, r * 1.12
        nudo = (lambda a_, s_: 1 + 0.16 * np.sin(a_ * 3 + s_[:, None] * 0.9) + 0.09 * np.sin(a_ * 5 - s_[:, None] * 1.7)) if nivel < 2 else None
        tubo(mad, P, rr, (9, 5, 3)[nivel], tono(P), 1.3, aplasta=nudo)
        if nivel < len(ramas):
            for k in range(ramas[nivel]):
                f = R.uniform(0.45, 0.95) if nivel == 0 else R.uniform(0.35, 1.0)
                i = min(m, int(f * m) + 1)
                g = TAU * k / ramas[nivel] + R.uniform(-0.5, 0.5)
                s = unit(np.array([math.cos(g), R.uniform(0.05, 0.6), math.sin(g)]) + d * 0.35)
                crece(P[i], s, l * R.uniform(0.5, 0.72), rr[i] * 0.62, nivel + 1)
        if nivel == len(ramas) and hojas:
            ramo(P[-1], d, 0.95)
        for _ in range((0, 2, 1)[nivel] if R.random() < 0.8 else 0):
            q = P[int(R.integers(2, m))]
            cuelga(hoj, R, q, unit(np.array([d[0], 0, d[2]]) + 1e-3), R.uniform(0.5, 1.1), R.uniform(0.7, 2.1), (2 + int(R.integers(2)), 1), (0.36, 0.42, 0.28), 0.0)
    crece((0, -0.4, 0), np.array([0.05, 1, 0.02]), alto, r0, 0)
    for k in range(7):                                       # raíces que reptan y se hunden
        g = TAU * k / 7 + R.uniform(-0.3, 0.3)
        f, P = np.array([math.cos(g), 0, math.sin(g)]), []
        L = R.uniform(1.8, 3.4)
        for i in range(6):
            q = i / 5
            g += R.uniform(-0.25, 0.25)
            P.append(f * r0 * 0.5 + np.array([math.cos(g), 0, math.sin(g)]) * L * q + Y * (r0 * 1.45 * (1 - q) ** 2.4 - 0.55 * q ** 2 + 0.12 * math.sin(q * 9)))
        tubo(mad, P, np.linspace(r0 * 0.42, 0.05, 6), 5, tono(P, 0.9), 1.0)
    return mad, hoj


TIPOS = {'a': arbol(3, 0.62, 5.6, (6, 3), 1, 0.75), 'b': arbol(8, 0.46, 6.4, (5, 3), 1, -0.95), 'c': arbol(21, 0.4, 5.0, (6, 3), 0, 1.1)}
ARBOLES = [('a', -19.8, 3.8, 1.35, 0.4), ('b', -18.6, -12.6, 1.15, 2.0), ('a', -20.8, 16.5, 1.2, 3.6), ('c', -19.0, -19.6, 1.1, 1.0), ('b', -7.6, -25.6, 1.35, 4.0), ('a', 6.6, -23.8, 1.4, 5.2), ('c', 13.6, -23.4, 1.15, 0.6),
           ('a', 21.0, -10.2, 1.4, 2.7), ('b', 20.4, 6.2, 1.25, 1.2), ('c', 22.6, -1.6, 1.0, 5.0), ('a', 22.0, 17.2, 1.3, 0.1), ('c', -14.8, 21.8, 0.95, 2.2), ('b', 11.8, 24.0, 1.1, 3.3), ('b', -27.5, -6.0, 1.5, 0.9), ('a', 27.5, -20.5, 1.6, 2.1), ('b', -1.8, -30.0, 1.6, 1.7), ('c', -24.2, 9.6, 1.3, 3.0), ('b', 29.0, 1.5, 1.5, 4.4), ('a', -29.5, 22, 1.5, 5.5), ('a', -17.0, -29.5, 1.6, 0.3)]

# ---------- sombra ambiental por vértice ----------
def oclusion(quien, contra, rayos=18, alcance=1.7, fuerza=0.78):
    P, T, k = [], [], 0
    for m in contra:
        p, _, _, _, t = m.junta()
        P.append(p)
        T.append(t + k)
        k += len(p)
    P, T = np.concatenate(P), np.concatenate(T)
    b = BVHTree.FromPolygons(P.tolist(), T.tolist(), all_triangles=True)
    i = np.arange(rayos) + 0.5
    r, g = np.sqrt(i / rayos), i * 2.39996
    hemi = np.stack([r * np.cos(g), r * np.sin(g), np.sqrt(1 - i / rayos)], 1)
    for m in quien:
        p, n, uv, c, t = m.junta()
        n = unit(n)
        ref = np.where(np.abs(n[:, :1]) > 0.8, [[0.0, 1, 0]], [[1.0, 0, 0]])
        u = unit(np.cross(n, ref))
        w = np.cross(n, u)
        o = p + n * 0.02
        s, tapado = np.zeros(len(p)), np.zeros(len(p))
        for h in hemi:
            d = u * h[0] + w * h[1] + n * h[2]
            for q in range(len(p)):
                _, nn, _, x = b.ray_cast(o[q], d[q], alcance)
                if x is not None:
                    s[q] += 1 - 0.5 * x / alcance
                    tapado[q] += nn[0] * d[q][0] + nn[1] * d[q][1] + nn[2] * d[q][2] > 0
        ao = 1 - fuerza * np.clip(s / rayos, 0, 1)
        m.c[0] = c * ao[:, None]
        # fuera lo enterrado: caras con sus tres vértices dentro de otra pieza (ven reversos) o bajo el terreno
        if m is G['cesped'] or m is G['losas'] or m is G['terreno']:
            continue
        cerca = (np.abs(p[:, [0, 2]]) < 42).all(1)
        mudo = (tapado >= 0.55 * rayos) | (s >= 0.72 * rayos) | (cerca & (p[:, 1] < lee('tgy', p[:, 0], p[:, 2]) - 0.22)) | (p[:, 1] < -2.95)
        t = t[~mudo[t].all(1)]
        u, inv = np.unique(t, return_inverse=True)
        m.p, m.n, m.uv, m.c, m.t, m.k = [p[u]], [n[u]], [uv[u]], [m.c[0][u]], [inv.reshape(-1, 3)], len(u)


SOLIDOS = [G['piedra'], G['ciego'], G['terreno'], G['cesped'], G['losas'], G['corteza']]
oclusion([G['piedra'], G['corteza'], G['musgo'], G['cesped'], G['losas'], G['terreno']], SOLIDOS)
# el pie de los muros del motor también oscurece el césped
for k in ('cesped', 'losas'):
    p, n, uv, c, t = G[k].junta()
    G[k].c[0] = c * (0.62 + 0.38 * suave(0.12, 0.6, -lee('d_calle', p[:, 0], p[:, 2])))[:, None] if k == 'cesped' else c

# ---------- materiales ----------
lin = kit.lin


def textura(n, dato=False):
    im = bpy.data.images.load(os.path.join(TEX, n + '.png'))
    im.name = 'runas_' + n
    im.colorspace_settings.name = 'Non-Color' if dato else 'sRGB'
    im.pack()
    return im


def material(nombre, tex=None, normal=0.0, rug=0.9, alfa=False, luz=None, fuerza=1.0, luz_tex=False, dos=False, base=None):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt, b = m.node_tree, m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rug
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = textura(tex)
        if luz_tex:
            nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
            b.inputs['Emission Strength'].default_value = fuerza
        if alfa:
            nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    if base is None:
        v = nt.nodes.new('ShaderNodeVertexColor')
        v.layer_name = 'Col'
        s = v.outputs['Color']
        if tex:
            x = nt.nodes.new('ShaderNodeMix')
            x.data_type, x.blend_type = 'RGBA', 'MULTIPLY'
            x.inputs['Factor'].default_value = 1
            nt.links.new(t.outputs['Color'], x.inputs['A'])
            nt.links.new(s, x.inputs['B'])
            s = x.outputs['Result']
        nt.links.new(s, b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = lin(base)
    if luz is not None:
        b.inputs['Emission Color'].default_value = lin(luz)
        b.inputs['Emission Strength'].default_value = fuerza
    if normal:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = textura(tex + '_n', True)
        n = nt.nodes.new('ShaderNodeNormalMap')
        n.inputs['Strength'].default_value = normal
        nt.links.new(t.outputs['Color'], n.inputs['Color'])
        nt.links.new(n.outputs['Normal'], b.inputs['Normal'])
    m.use_backface_culling = not dos
    return m


MAT = {
    'piedra': material('runas_piedra', 'piedra', 0.55, 0.9), 'terreno': material('runas_terreno', 'terreno', 0.9, 0.95),
    'cesped': material('runas_cesped', 'cesped', 0.5, 0.92), 'losas': material('runas_losas', 'losas', 0.9, 0.85),
    'corteza': material('runas_corteza', 'corteza', 1.0, 0.92), 'hojas': material('runas_leaf', 'hojas', 0, 0.9, alfa=True, dos=True),
    'seta_c': material('runas_seta_c', luz=COLOR[CIAN], fuerza=0.20), 'seta_v': material('runas_seta_v', luz=COLOR[VIOLETA], fuerza=0.22),
    'liso': material('runas_liso', None, 0, 0.95),
    'arroyo': material('runas_agua', 'agua', 0, 0.5, alfa=True), 'caida': material('runas_cascada', 'cascada', 0, 0.35, alfa=True, luz_tex=True, fuerza=0.22, dos=True),
    'espuma': material('runas_espuma', 'espuma', 0, 0.5, alfa=True, luz_tex=True, fuerza=0.3, dos=True),
    'fondo': material('runas_fondo', 'fondo', 0, 1.0, alfa=True),
    **{'luz_' + k: material('runas_luz_' + k, base=0x101418, luz=v, fuerza=1.0) for k, v in COLOR.items()},
    **{'halo_' + k: material('runas_halo_' + k, 'halo', 0, 1.0, alfa=True, base=0x000000, luz=v, fuerza=0.6) for k, v in COLOR.items()},
}
# el terreno y el musgo comparten textura
NODOS = []


def pon(nombre, malla, mat, **k):
    ob = malla.objeto(nombre, MAT[mat], RAIZ, **k)
    if ob:
        NODOS.append(ob)
    return ob


def zonas(p):
    x, z = p[:, 0], p[:, 2]
    r = np.where(z < -4, np.where(x < -1.9, 'no', 'ne'), np.where(x < -1.9, 'so', 'se'))
    r = np.where((np.abs(x - 0.1) < 6.1) & (z > -5) & (z < 6.9), 'plaza', r)
    return np.where(np.hypot(x, z) > 19.5, 'lejos', r)


G['piedra'].copia(G['ciego'], Marco())
for k, m in G['piedra'].reparte(zonas).items():
    pon('vis_piedra_' + k, m, 'piedra')
pon('nocast_terreno', G['terreno'], 'terreno')
pon('nocast_musgo', G['musgo'], 'terreno')
pon('nocast_floor_cesped', G['cesped'], 'cesped')
pon('nocast_floor_losas', G['losas'], 'losas')
pon('vis_raices', G['corteza'], 'corteza')
pon('nocast_helechos', G['hojas'], 'hojas')
for k, m in G['hiedra'].reparte(lambda p: np.where(p[:, 2] < 0, 'n', 's')).items():
    pon('nocast_lod1_hiedra_' + k, m, 'hojas')
pon('nocast_setas_c', G['seta_c'], 'seta_c')
pon('nocast_setas_v', G['seta_v'], 'seta_v')
pon('nocast_surcos', G['surco'], 'liso')
pon('nocast_bocas', G['sombra'], 'liso')
for k in COLOR:
    m = LUZ[k]
    if k == VIOLETA:
        m.copia(G['brasa'], Marco())
    if k == CIAN:
        m.copia(G['brasa_a'], Marco())
    pon('nocast_runas_' + k, m, 'luz_' + k)
    pon('nocast_lod1_halo_' + k, HALO[k], 'halo_' + k)
pon('nocast_anim_water_arroyo', G['arroyo'], 'arroyo')
pon('nocast_anim_water_fall', G['caida'], 'caida')
pon('nocast_anim_water_fall_espuma', G['espuma'], 'espuma')
flota = pon('anim_bob_piedra', bob, 'piedra', origen=(cx, suelo(cx, cz) + 2.6, cz), extras={'bob_amp': 0.28, 'bob_period': 7.0})
for t, (mad, hoj) in TIPOS.items():
    for parte, m, mt in (('madera', mad, 'corteza'), ('hojas', hoj, 'hojas')):
        if not m.k:
            continue
        # sombra propia del tipo: más oscuro hacia dentro de la copa
        p, n, uv, c, tr = m.junta()
        if parte == 'hojas':
            r = np.linalg.norm((p - [0, 5.5, 0]) * [1, 1.2, 1], axis=1)
            m.c[0] = c * (0.75 + 0.25 * suave(1.0, 4.2, r))[:, None]
        me = None
        for i, (q, x, z, e, ry) in enumerate(ARBOLES):
            if q != t:
                continue
            pref = ('vis_' if parte == 'madera' and math.hypot(x, z) < 26 else 'nocast_') + ('arbol' if parte == 'madera' else 'copa')
            if me is None:
                ob = pon(f'{pref}_{i:02d}', m, mt)
                me = ob.data
            else:
                ob = bpy.data.objects.new(f'{pref}_{i:02d}', me)
                bpy.context.scene.collection.objects.link(ob)
                ob.parent = RAIZ
                NODOS.append(ob)
            y = suelo(x, z) if max(abs(x), abs(z)) < 43 else suelo_lejos(x, z)
            ob.location, ob.rotation_euler, ob.scale = (x, -z, y - 0.1), (0, 0, ry), (e, e, e)

# siluetas del fondo: tres anillos que la niebla del tema se va comiendo
for i, (r, alto, vueltas, fila, tono) in enumerate(((40, 15, 3, 0, (0.10, 0.15, 0.135)), (58, 21, 4, 1, (0.13, 0.19, 0.175)), (84, 30, 5, 0, (0.18, 0.25, 0.235)))):
    m, n = Malla(), 56
    g = np.linspace(0, TAU, n + 1)
    rr = r * (1 + 0.07 * np.sin(g * 3 + i) + 0.05 * np.sin(g * 7 + i * 2))
    rr[-1] = rr[0]
    x, z = np.cos(g) * rr, np.sin(g) * rr
    y = np.array([suelo_lejos(q, w) for q, w in zip(x, z)]) - 0.9
    y[-1] = y[0]
    P = np.concatenate([np.stack([x, y, z], 1), np.stack([x, y + alto, z], 1)])
    N = np.concatenate([np.stack([-np.cos(g) * 0.5, 0 * g + 0.8, -np.sin(g) * 0.5], 1)] * 2)
    v0 = 0.5 if fila == 0 else 0.0
    U = np.concatenate([np.stack([g / TAU * vueltas, 0 * g + v0 + 0.004], 1), np.stack([g / TAU * vueltas, 0 * g + v0 + 0.494], 1)])
    j = np.arange(n)
    T = np.concatenate([np.stack([j, j + n + 1, j + n + 2], 1), np.stack([j, j + n + 2, j + 1], 1)])
    if np.dot(np.cross(P[T[0][1]] - P[T[0][0]], P[T[0][2]] - P[T[0][0]]), [1, 0, 0]) > 0:      # solo se ven desde dentro
        T = T[:, ::-1]
    m.mete(P, N, U, tono, T)
    pon(f'nocast_fondo_{i}', m, 'fondo')

RAIZ['fires'] = json.dumps(FIRES, separators=(',', ':'))

# ---------- exportar ----------
tot = {}
for ob in NODOS:
    tot[ob.name] = len(ob.data.polygons)
for n, v in sorted(tot.items(), key=lambda q: -q[1])[:22]:
    print(f'   {n:36s}{v:7d}')
print('triángulos', sum(tot.values()), 'nodos', len(tot))
os.makedirs(os.path.dirname(a.glb), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='MATERIAL', export_all_vertex_colors=False,
    export_lights=False, export_cameras=False, export_draco_mesh_compression_enable=False, export_extras=True,
    export_image_format='WEBP', export_image_quality=82, export_tangents=False, export_animations=False)


def ajusta_json(path):
    """Alfa recortado en hojas y fondo (sin ordenar transparencias) y agua en BLEND, antes de pack_glb."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j, resto = json.loads(raw[20:20 + n]), raw[20 + n:]
    for m in j['materials']:
        m.setdefault('pbrMetallicRoughness', {}).setdefault('metallicFactor', 0)
        if m['name'] in ('runas_leaf', 'runas_fondo'):
            m['alphaMode'], m['alphaCutoff'] = 'MASK', 0.42
        elif m['name'] in ('runas_agua', 'runas_cascada', 'runas_espuma') or 'halo' in m['name']:
            m['alphaMode'] = 'BLEND'
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 20 + len(js) + len(resto)) + struct.pack('<I4s', len(js), b'JSON') + js + resto)


ajusta_json(a.glb)
kit.pack_glb(a.glb)
print(f'glb {a.glb}: {os.path.getsize(a.glb) / 1048576:.2f} MB')
if a.blend:
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
