"""Escenario del Salón Arcade: de trazado.json a public/models/arcade-blender.glb. Ver README.md.

    blender -b -P build_arcade.py -- [--glb F] [--tmp DIR] [--python python] [--muestras 1024] [--sin-texturas]

La ciudad va sin luces del motor: un atlas de pintura, un mapa de luz horneado con Cycles (segundo juego de UV) y la
bruma en el material (src/game/render/assets/ciudadArcade.js). El suelo del campo sí es Standard: recibe sombras.
"""
import argparse
import json
import math
import os
import struct
import subprocess
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'islas')]
import kit  # noqa: E402  (solo pack_glb)
from piezas import Malla, Marco, YO, curva, unit  # noqa: E402
from tono import BRUMA, GAN  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'arcade-blender.glb'))
ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
ap.add_argument('--python', default='python', help='Python del sistema con shapely, scipy y Pillow')
ap.add_argument('--muestras', type=int, default=1024)
ap.add_argument('--lado', type=int, default=2048, help='lado del mapa de luz')
ap.add_argument('--sin-texturas', action='store_true', help='reutiliza las de --tmp')
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
TEX, PLANTA = os.path.join(a.tmp, 'tex'), os.path.join(a.tmp, 'planta')
os.makedirs(a.tmp, exist_ok=True)
if not os.path.exists(os.path.join(HERE, 'trazado.json')):
    raise SystemExit('falta trazado.json: ejecuta antes trazado.py')
env = {k: v for k, v in os.environ.items() if not k.startswith('PYTHON')}
for f, d in (('malla.py', PLANTA), ('texturas.py', TEX)):
    if f == 'malla.py' or not a.sin_texturas:
        subprocess.run([a.python, os.path.join(HERE, f), d], check=True, env=env)
D = np.load(os.path.join(PLANTA, 'planta.npz'))
with open(os.path.join(PLANTA, 'planta.json'), encoding='utf-8') as fh:
    J = json.load(fh)
with open(os.path.join(HERE, 'trazado.json'), encoding='utf-8') as fh:
    H = json.load(fh)
with open(os.path.join(TEX, 'atlas.json'), encoding='utf-8') as fh:
    Malla.ATLAS = json.load(fh)
import ciudad  # noqa: E402  (después de tener el atlas)

G, SUELO = ciudad.G, ciudad.SUELO
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
RAIZ = bpy.data.objects.new('vis_arcade_root', None)
sc.collection.objects.link(RAIZ)


# ---------- el campo ----------
def capa(nombre, rep, sube=0.0, centro=(0.0, 0.0)):
    """Capa del suelo con UV en metros / rep. Devuelve una Malla."""
    m = Malla()
    for t in D['t_' + nombre]:
        p = np.stack([t[:, 0], t[:, 2] + sube, t[:, 1]], 1)
        m.mete(p, [(0, 1, 2)], [[((q[0] - centro[0]) / rep, -(q[2] - centro[1]) / rep) for q in p]])
    return m


CX, CZ = H['cup']
GREEN = J['r_green']
PX, PZ0, PZ1 = J['puente']
ALTO_VERDE = 0.21                                               # menos que el cuerpo del muro del motor (arcadeWalls.js)
g = G['campo']


def plataforma():
    """Faldón de paneles, celosía, tuberías y cables: lo que se ve de la plataforma por fuera y por los vacíos."""
    rc = np.random.default_rng(5)
    es_green = lambda p: math.hypot(p[0] - CX, p[2] - CZ) < GREEN + 0.45
    for capa_, celda_ in (('ambar', 'n_ambar'), ('filo', 'canto')):      # bordes del puente, a ras de suelo
        for t in D['t_' + capa_]:
            g.cara(YO, [(q[0], q[2], q[1]) for q in t], celda_)
    for t in D['t_tapa']:
        g.cara(YO, [(q[0], q[2] - 0.012, q[1]) for q in t], 'canto_osc')
    for t in D['t_base']:
        g.cara(YO, [(q[0], q[2] - 1.42, q[1]) for q in t][::-1], 'negro')
    for ani in (D[k] for k in sorted(D.files) if k.startswith('anillo')):
        n = len(ani)
        P = np.stack([ani[:, 0], ani[:, 2], ani[:, 1]], 1)
        T = unit(np.roll(P, -1, 0) - P)
        OUT = np.stack([-T[:, 2], 0 * T[:, 0], T[:, 0]], 1)
        O = unit(np.roll(OUT, 1, 0) + OUT)                      # salida media en cada punto
        k_ = 1 / np.clip((O * OUT).sum(1), 0.55, 1)
        O = O * k_[:, None]
        y = lambda i, d, o=0.0: P[i] + O[i] * o - [0, d, 0]
        for i in range(n):
            j = (i + 1) % n
            m = (P[i] + P[j]) / 2
            c = 'verde' if es_green(m) else 'purpura' if m[1] > 1.1 else 'noche'
            if abs(m[0]) < PX - 0.2 and min(abs(m[2] - PZ0), abs(m[2] - PZ1)) < 0.02:
                # puente sin muros: canto biselado y, debajo, otra línea de luz que avisa del borde desde la salida
                perfil = ((0.0, 0.05, 0.0, 0.05, 'canto'), (0.05, 0.12, 0.05, 0.05, 'canto'), (0.12, 0.19, 0.05, 0.05, 'n_ambar'), (0.19, 0.60, 0.05, 0.05, c), (0.60, 0.66, 0.05, 0.0, 'canto_osc'))
            elif c == 'verde':
                # el muro del green se lee verde por fuera: el faldón sube pegado al muro del motor, por debajo del tubo
                perfil = ((-ALTO_VERDE, -ALTO_VERDE, -0.012, 0.09, 'verde'), (-ALTO_VERDE, 0.60, 0.09, 0.09, c), (0.60, 0.66, 0.09, 0.0, 'canto_osc'))
                for q_, vecino in ((i, (P[i - 1] + P[i]) / 2), (j, (P[j] + P[(j + 1) % n]) / 2)):
                    if not es_green(vecino):
                        tapa_ = [y(q_, -ALTO_VERDE, -0.012), y(q_, -ALTO_VERDE, 0.09), y(q_, 0.0, 0.09), y(q_, 0.0, -0.012)]
                        g.cara(YO, tapa_, 'verde')
                        g.cara(YO, tapa_[::-1], 'verde')
            else:
                perfil = ((0.01, 0.01, -0.02, 0.13, 'canto'), (0.01, 0.08, 0.13, 0.13, 'canto'), (0.08, 0.60, 0.13, 0.13, c), (0.60, 0.66, 0.13, 0.0, 'canto_osc'))
            for d0, d1, o0, o1, cc in perfil:
                g.cara(YO, [y(i, d1, o1), y(j, d1, o1), y(j, d0, o0), y(i, d0, o0)], cc)
            g.cara(YO, [y(i, 1.42, -0.42), y(j, 1.42, -0.42), y(j, 0.6, -0.42), y(i, 0.6, -0.42)], 'negro')
        # celosía: nudos cada ~1,3 m
        nud, s = [], 0.0
        for i in range(n):
            if ani[i, 3] and (i == 0 or np.dot(OUT[i], OUT[i - 1]) < 0.85) or s >= 1.25:
                nud.append(i)
                s = 0.0
            s += float(np.linalg.norm(P[(i + 1) % n] - P[i]))
        for q, i in enumerate(nud):
            j = nud[(q + 1) % len(nud)]
            esq = np.dot(OUT[i], OUT[i - 1]) < 0.85
            A0, A1, B0, B1 = y(i, 0.72, -0.09), y(i, 1.46, -0.09), y(j, 0.72, -0.09), y(j, 1.46, -0.09)
            idx = [i]
            while idx[-1] != j:
                idx.append((idx[-1] + 1) % n)
            corte = [idx[0], *[v for v in idx[1:-1] if len(idx) < 6 or v % 2 == 0], idx[-1]]
            for u, v in zip(corte, corte[1:]):
                g.viga(y(u, 0.72, -0.09), y(v, 0.72, -0.09), 0.12, 'metal_osc')
                g.viga(y(u, 1.46, -0.09), y(v, 1.46, -0.09), 0.13, 'metal')
            L = np.linalg.norm(B0 - A0)
            if L < 0.5:
                continue
            M_ = (A0 + B0) / 2
            g.viga(A1, M_, 0.085, 'metal')
            g.viga(M_, B1, 0.085, 'metal')
            if esq or q % 3 == 0:                               # placas con sus pernos
                f = Marco(P[i] - [0, 0, 0], math.atan2(O[i][0], O[i][2]))
                w = 0.24 if esq else 0.13
                g.caja(f, (-w, -1.6, -0.16), (w, -0.62 if not esq else -0.02, 0.15), 'noche' if esq else 'metal', 0.03, 'canto_osc', sin=('mz',))
                for by in (-0.76, -1.46):
                    for bx in ((-w * 0.55, w * 0.55) if esq else (0,)):
                        g.torno(f.por((bx, by, 0.15), rx=math.pi / 2), [(0.035, 0), (0.028, 0.022)], 6, 'acero', tapa='acero')
        # cables que cuelgan de nudo a nudo
        for q in range(0, len(nud), 2):
            i, j = nud[q], nud[(q + 2) % len(nud)]
            p, r = y(i, 1.4, -0.25), y(j, 1.4, -0.25)
            L = np.linalg.norm(r - p)
            if L < 1.2 or L > 5 or rc.random() < 0.3:
                continue
            for _ in range(rc.integers(1, 3)):
                cae = rc.uniform(0.35, 0.95)
                t = np.linspace(0, 1, 10)[:, None]
                g.tubo(p + (r - p) * t - np.array([0, 1.0, 0]) * (4 * t * (1 - t)) * cae, 0.034, 5, 'negro')
    # tuberías bajo la mesa y el puente, y aparatos dentro de la celosía
    v = J['vacios'][0]
    x0, x1 = min(p[0] for p in v), max(p[0] for p in v)
    zn, zs = min(p[1] for p in v), max(p[1] for p in v)
    alto = max(l['h'] for l in H['levels'])
    for (za, yy, r) in ((zn + 0.32, alto - 1.72, 0.13), (zn + 0.06, alto - 1.98, 0.09), (zs - 0.05, -1.75, 0.10)):
        q = curva([(x0 + 1.2, yy + 0.5, za - 0.4), (x0 + 1.3, yy, za), (x0 + 3, yy, za), (x1 - 3, yy, za), (x1 - 1.3, yy, za), (x1 - 1.2, yy + 0.5, za - 0.4)], 0.6)
        g.tubo(q, r, 8, 'metal_osc')
        for x in (x0 + 2.2, 0.0, x1 - 2.2):
            g.tubo([(x - 0.13, yy, za), (x + 0.13, yy, za)], r * 1.45, 8, 'metal', tapas=True)
    for x, z, h, ry in ((-7.99, 4.0, 0, -90), (7.99, 0.5, 0, 90), (4.33, 4.6, 0, -90), (-4.33, 6.5, 0, 90), (0, zn + 0.1, alto, 0)):
        M = Marco((x, h - 1.15, z), math.radians(ry))
        g.caja(M, (-0.42, -0.24, -0.3), (0.42, 0.24, 0.08), 'mueble2', 0.05, 'canto_osc')
        g.tubo(M(np.array([(-0.8, 0, 0.0), (0.8, 0, 0.0)])), 0.12, 8, 'metal', tapas=True)
    # luces de situación bajo el green y la salida
    f = Marco((-6.15, -1.1, 11.4))
    g.caja(f, (-0.45, -0.05, -0.1), (0.45, 0.05, 0.02), 'n_cian', sin=('mz',))
    f = Marco((CX, -1.1, CZ + GREEN + 0.13))
    g.caja(f, (-0.45, -0.05, -0.1), (0.45, 0.05, 0.02), 'n_cian', sin=('mz',))


plataforma()
O_GARRA = ciudad.monta()
print('triángulos por malla', {k: m.tris() for k, m in G.items()})

# ---------- materiales ----------
IMG = {}


def imagen(n, dato=False):
    if n not in IMG:
        IMG[n] = bpy.data.images.load(os.path.join(TEX, n + '.png'))
        IMG[n].name = 'arcade_' + n
        IMG[n].colorspace_settings.name = 'Non-Color' if dato else 'sRGB'
        IMG[n].alpha_mode = 'CHANNEL_PACKED'
        IMG[n].pack()
    return IMG[n]


def material(nombre, tex, alfa=False, rug=0.9, color=None):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt, b = m.node_tree, m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rug
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = imagen(tex)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if alfa:
            nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    else:
        b.inputs['Base Color'].default_value = color
        if alfa:
            b.inputs['Alpha'].default_value = color[3]
    m.use_backface_culling = True
    return m


def horno(nombre, tex, k=1.0, adorno=1.0):
    """Material para hornear: pintura difusa y luz propia según el alfa del atlas."""
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    t, d, e, ad, o = N('ShaderNodeTexImage'), N('ShaderNodeBsdfDiffuse'), N('ShaderNodeEmission'), N('ShaderNodeAddShader'), N('ShaderNodeOutputMaterial')
    t.image = imagen(tex)
    if tex == 'atlas':
        x = N('ShaderNodeMath')
        x.operation = 'MULTIPLY'
        x.inputs[1].default_value = GAN * k
        # el margen de alfa 0,02 de las paredes no es luz
        r = N('ShaderNodeMapRange')
        r.inputs['From Min'].default_value = 0.1
        nt.links.new(t.outputs['Alpha'], r.inputs['Value'])
        nt.links.new(r.outputs[0], x.inputs[0])
        nt.links.new(x.outputs[0], e.inputs['Strength'])
        nt.links.new(t.outputs['Color'], d.inputs['Color'])
    else:
        e.inputs['Strength'].default_value = GAN * k
        d.inputs['Color'].default_value = (0.3, 0.2, 0.1, 1)
    nt.links.new(t.outputs['Color'], e.inputs['Color'])
    nt.links.new(d.outputs[0], ad.inputs[0])
    nt.links.new(e.outputs[0], ad.inputs[1])
    nt.links.new(ad.outputs[0], o.inputs[0])
    return m


# ---------- mapa de luz ----------
NEUTRO = [(0.9965, 0.004 + 0.02 * k) for k in range(4)]         # rincón con luz fija: 1, 0,6, 0,3 y 0,1
FINURA = {'campo': 2.3, 'heroe': 1.55, 'edif': 0.92, 'suelo': 0.62}
K_LUZ = 6.0                                                     # luz máxima que cabe en el mapa


def une_y_desdobla():
    """Una sola malla con todo lo que lleva mapa de luz, con el segundo juego de UV. Devuelve (objeto, grupo de cada cara)."""
    U, grupo = Malla(), []
    for i, k in enumerate(FINURA):
        U.copia(G[k], YO)
        grupo += [i] * len(G[k].f)
    ob = U.objeto('horno_ciudad', horno('horno', 'atlas', 1.0))
    me = ob.data
    lm = me.uv_layers.new(name='Luz')
    me.uv_layers.active = lm
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    grupo = np.array(grupo)
    nl = np.zeros(len(me.polygons), int)
    me.polygons.foreach_get('loop_total', nl)
    por_loop = np.repeat(grupo, nl)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    # las piezas sueltas comparten borde solo si comparten vértices: se sueldan para el desdoblado con costuras por ángulo
    bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    lm = me.uv_layers['Luz']
    uv = np.zeros(len(me.loops) * 2, np.float32)
    lm.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2) * np.array(list(FINURA.values()))[por_loop][:, None] * 0.2
    lm.data.foreach_set('uv', uv.ravel().astype(np.float32))
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=False, scale=True, margin_method='FRACTION', margin=1.6 / a.lado, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    lm = me.uv_layers['Luz']
    lm.data.foreach_get('uv', uv := np.zeros(len(me.loops) * 2, np.float32))
    uv = uv.reshape(-1, 2) * 0.992
    lm.data.foreach_set('uv', uv.ravel())
    print('mapa de luz: ocupado hasta', uv.max(0))
    return ob, grupo


def lampara(nombre, color, fuerza, hacia, ang):
    li = bpy.data.lights.new(nombre, 'SUN')
    li.energy, li.color, li.angle = fuerza, color, ang
    o = bpy.data.objects.new(nombre, li)
    sc.collection.objects.link(o)
    from mathutils import Vector
    o.rotation_euler = Vector((hacia[0], -hacia[2], hacia[1])).to_track_quat('Z', 'Y').to_euler()
    return o


def hornea(ob):
    sc.render.engine = 'CYCLES'
    bpy.ops.preferences.addon_enable(module='cycles')
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences
        pr.compute_device_type = 'OPTIX'
        pr.get_devices()
        for q in pr.devices:
            q.use = q.type == 'OPTIX'
        sc.cycles.device = 'GPU'
    except Exception as e:  # noqa: BLE001
        print('sin GPU:', e)
    sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces, sc.cycles.diffuse_bounces = a.muestras, False, 4, 3
    sc.cycles.sample_clamp_indirect, sc.cycles.seed = 6.0, 1
    # cielo: azul lavanda arriba, rosa en el horizonte
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    co, sep, r = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = 0.0, 1.0
    r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (0.92, 0.40, 0.60, 1), (0.70, 0.76, 0.88, 1)
    k = r.color_ramp.elements.new(0.35)
    k.color = (0.68, 0.56, 0.70, 1)
    nt.links.new(co.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs[2], r.inputs[0])
    nt.links.new(r.outputs[0], nt.nodes['Background'].inputs[0])
    nt.nodes['Background'].inputs[1].default_value = 1.15
    luces = [lampara('luna', (0.96, 0.90, 1.0), 3.0, (-0.45, 0.8, 0.62), 0.35), lampara('contra', (1.0, 0.38, 0.55), 1.9, (0.1, 0.24, -1), 0.3)]
    extra = [G['rio'].objeto('h_rio', horno('h_rio', 'rio', 1.5)), G['cascada'].objeto('h_cascada', horno('h_cascada', 'cascada', 1.6)), G['cromo'].objeto('h_cromo', horno('h_cromo', 'atlas'))]
    im = bpy.data.images.new('luz', a.lado, a.lado, alpha=False, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'
    nt = ob.data.materials[0].node_tree
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = im
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = 'Luz'
    nt.links.new(uvn.outputs[0], t.inputs[0])
    # el atlas, siempre con el primer juego
    u0 = nt.nodes.new('ShaderNodeUVMap')
    u0.uv_map = 'UVMap'
    nt.links.new(u0.outputs[0], next(n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image != im).inputs[0])
    nt.nodes.active = t
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=5, margin_type='EXTEND', use_clear=True, uv_layer='Luz')
    px = np.zeros(a.lado * a.lado * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(a.lado, a.lado, 4)[..., :3].copy()
    for o in (*luces, *extra):
        bpy.data.objects.remove(o)
    print('luz horneada: media', px[px.sum(-1) > 0].mean(0), 'p99', np.percentile(px, 99), 'máx', px.max())
    # las tiras más finas que un texel se quedan sin luz: se rellenan con la de al lado
    for _ in range(6):
        vacio = px.sum(-1) <= 0
        suma, cuenta = np.zeros_like(px), np.zeros(px.shape[:2], np.float32)
        for eje, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
            suma += np.roll(px, d, eje)
            cuenta += ~np.roll(vacio, d, eje)
        q = vacio & (cuenta > 0)
        px[q] = suma[q] / cuenta[q][:, None]
    n = a.lado
    for (u, v), l in zip(NEUTRO, (1.0, 0.6, 0.3, 0.1)):
        px[max(0, int(v * n) - 9):int(v * n) + 20, int(0.9935 * n):] = np.array([0.80, 0.74, 1.0]) * l * 0.9
    np.save(os.path.join(a.tmp, 'luz.npy'), px)
    return px


ob, grupo = une_y_desdobla()
luz = hornea(ob)
s8 = np.uint8(np.clip(np.sqrt(np.clip(luz / K_LUZ, 0, 1)), 0, 1) * 255 + 0.5)[::-1]
s8.tofile(os.path.join(a.tmp, 'luz.raw'))
subprocess.run([a.python, '-c', 'import sys;from PIL import Image;import numpy as np;f,n,o=sys.argv[1],int(sys.argv[2]),sys.argv[3];im=Image.fromarray(np.fromfile(f,np.uint8).reshape(n,n,3));im.save(o+".png");im.save(o+".webp",quality=86,method=6)', os.path.join(a.tmp, 'luz.raw'), str(a.lado), os.path.join(TEX, 'luz')], check=True, env=env)

# ---------- mallas que se exportan ----------
MAT = {
    'ciudad': material('arcade_ciudad', 'atlas'), 'rio': material('arcade_rio', 'rio'), 'cascada': material('arcade_cascada', 'cascada', True),
    'cromo': material('arcade_cromo', None, rug=0.18, color=(0.62, 0.62, 0.70, 1)), 'vidrio': material('arcade_vidrio', None, True, 0.1, (0.62, 0.85, 1.0, 0.07)),
    'rejilla': material('arcade_suelo', 'rejilla_campo', rug=0.82), 'cesped': material('arcade_green', 'cesped', rug=0.95),
    'flecha': material('arcade_flecha', None, rug=0.8, color=(0.20, 0.25, 0.25, 1)), 'claro': material('arcade_claro', None, True, 0.95, (0.42, 0.75, 0.38, 0.16)),
    'sol': material('arcade_sol', 'sol', True), 'cielo': material('arcade_cielo', 'cielo') if os.path.exists(os.path.join(TEX, 'cielo.png')) else None,
}
MAT['cascada'].use_backface_culling = False
NODOS = []


def trozos(ob, grupo):
    """Parte la malla horneada en sectores (se descartan los que no se ven) y conserva sus dos juegos de UV."""
    me = ob.data
    nv, nl, np_ = len(me.vertices), len(me.loops), len(me.polygons)
    co, vi, ls, lt, sm = np.zeros(nv * 3, np.float32), np.zeros(nl, np.int32), np.zeros(np_, np.int32), np.zeros(np_, np.int32), np.zeros(np_, bool)
    me.vertices.foreach_get('co', co)
    me.loops.foreach_get('vertex_index', vi)
    me.polygons.foreach_get('loop_start', ls)
    me.polygons.foreach_get('loop_total', lt)
    me.polygons.foreach_get('use_smooth', sm)
    u0, u1 = np.zeros(nl * 2, np.float32), np.zeros(nl * 2, np.float32)
    me.uv_layers['UVMap'].data.foreach_get('uv', u0)
    me.uv_layers['Luz'].data.foreach_get('uv', u1)
    co, u0, u1 = co.reshape(-1, 3), u0.reshape(-1, 2), u1.reshape(-1, 2)
    # el canto claro de la plataforma mide 6 cm: con luz pareja no sale a trozos
    c = Malla.ATLAS['canto']
    f0 = u0[ls]
    e = 1e-4                                                   # las UV pueden caer justo en la esquina de la celda
    q = (grupo == 0) & (f0[:, 0] > c[0] - e) & (f0[:, 0] < c[2] + e) & (f0[:, 1] > c[1] - e) & (f0[:, 1] < c[3] + e)
    u1[np.repeat(q, lt)] = NEUTRO[1]
    cen = np.add.reduceat(co[vi], ls) / lt[:, None]
    x, z = cen[:, 0], -cen[:, 1]
    sector = np.where(grupo == 0, 'campo', np.where(z < -14, 'n', np.where(z > 13, 's', np.where(x < 0, 'o', 'e'))))
    for k in ('campo', 'n', 's', 'o', 'e'):
        f = np.nonzero(sector == k)[0]
        L = np.concatenate([np.arange(ls[i], ls[i] + lt[i]) for i in f])
        v, inv = np.unique(vi[L], return_inverse=True)
        m = bpy.data.meshes.new('c_' + k)
        m.vertices.add(len(v))
        m.vertices.foreach_set('co', co[v].ravel())
        m.loops.add(len(L))
        m.loops.foreach_set('vertex_index', inv.astype(np.int32).ravel())
        m.polygons.add(len(f))
        m.polygons.foreach_set('loop_start', np.r_[0, np.cumsum(lt[f])[:-1]].astype(np.int32))
        m.update(calc_edges=True)
        m.uv_layers.new(name='UVMap').data.foreach_set('uv', u0[L].ravel())
        m.uv_layers.new(name='Luz').data.foreach_set('uv', u1[L].ravel())
        m.polygons.foreach_set('use_smooth', np.ones(len(f), bool))       # sin normales en el glb: así suelda más
        m.materials.append(MAT['ciudad'])
        pon(bpy.data.objects.new('nocast_plataforma' if k == 'campo' else f'nocast_ciudad_{k}', m), nuevo=True)
    bpy.data.objects.remove(ob)


def pon(o, nuevo=False):
    if o is None:
        return None
    if nuevo:
        sc.collection.objects.link(o)
    o.parent = RAIZ
    NODOS.append(o)
    return o


def fija_luz(o, k=0):
    """UV de luz en el rincón neutro: lo que se mueve o queda lejos."""
    n = len(o.data.loops)
    o.data.uv_layers.new(name='Luz').data.foreach_set('uv', np.tile(np.array(NEUTRO[k], np.float32), n))
    o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool))
    return o


trozos(ob, grupo)
pon(fija_luz(G['lejos'].objeto('nocast_ciudad_lejos', MAT['ciudad']), 1))
pon(fija_luz(G['garra'].objeto('nocast_anim_leaves_garra', MAT['ciudad'], origen=O_GARRA)))
pon(G['cromo'].objeto('nocast_railes', MAT['cromo']))
pon(G['vidrio'].objeto('nocast_vidrio', MAT['vidrio']))
pon(G['rio'].objeto('nocast_anim_water_fall_rio', MAT['rio']))
pon(G['cascada'].objeto('nocast_anim_water_fall_cascada', MAT['cascada']))
# sin el prefijo nocast_floor_: el motor le pondría polygonOffset por su altura media y taparía la placa, la salida y la arena
suelo = Malla()
suelo.copia(capa('campo', 1.5, centro=(H['tee'][0], 0)), YO)
pon(suelo.objeto('nocast_suelo_campo', MAT['rejilla']))
pon(capa('green', 1.0).objeto('nocast_suelo_green', MAT['cesped']))
pon(capa('claro', 1.0, 0.004).objeto('nocast_suelo_claro', MAT['claro']))
fl = Malla()
for k in D.files:
    if k.startswith('t_flecha'):
        fl.copia(capa(k[2:], 1.0, 0.006), YO)
pon(fl.objeto('nocast_suelo_flechas', MAT['flecha']))
# coches: la misma malla en varios nodos; vuelan por su +Y local
me = None
for i, c in enumerate(ciudad.VIDA.pop('coches')):
    if me is None:
        o = fija_luz(G['coche'].objeto(f'nocast_anim_fly_coche_{i:02d}', MAT['ciudad']))
        me = o.data
    else:
        o = bpy.data.objects.new(f'nocast_anim_fly_coche_{i:02d}', me)
        sc.collection.objects.link(o)
    pon(o)
    o.location, o.rotation_euler = (c['x'], -c['z'], c['y']), (0, 0, math.atan2(-c['dx'], -c['dz']))
    o['fly_speed'], o['fly_dist'], o['fly_offset'] = c['v'], c['dist'], c['sale']

# ---------- cielo y sol ----------
AIRE = json.load(open(os.path.join(TEX, 'aire.json'), encoding='utf-8'))
m, n, filas = Malla(), 32, [-0.12, 0.0, 0.05, 0.12, 0.22, 0.36, 0.55, 0.8, 1.1, math.pi / 2]
R = 172.0
at = lambda i, k: (math.sin(math.tau * k / n) * math.cos(filas[i]) * R, math.sin(filas[i]) * R, math.cos(math.tau * k / n) * math.cos(filas[i]) * R)
for i in range(len(filas) - 1):
    for k in range(n):
        uv = lambda q, w: ((w + 0.0) / n, 1 - (np.interp(filas[q], [-0.12, math.pi / 2], [0.002, 0.998])))
        P = [at(i, k + 1), at(i, k), at(i + 1, k), at(i + 1, k + 1)]
        U = [uv(i, k + 1), uv(i, k), uv(i + 1, k), uv(i + 1, k + 1)]
        m.mete(P, [(0, 1, 2, 3)], [[(u, 1 - v) for u, v in U]], True)
pon(m.objeto('nocast_nofog_cielo', MAT['cielo']))
m = Malla()
r, z, alto_sol = 17.0 / 0.66, -158, 10.0
m.mete([(-r + 4, alto_sol - r, z), (r + 4, alto_sol - r, z), (r + 4, alto_sol + r, z), (-r + 4, alto_sol + r, z)], [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]])
pon(m.objeto('nocast_nofog_sol', MAT['sol']))
def en_three(*celdas):
    """Rectángulo del atlas que abarca esas celdas, con V desde arriba (glTF)."""
    q = np.array([Malla.ATLAS[c] for c in celdas])
    return [round(float(v), 5) for v in (q[:, 0].min(), 1 - q[:, 3].max(), q[:, 2].max(), 1 - q[:, 1].min())]


fi, ca, pa = en_three('ficha'), en_three('n_oro'), en_three(*[f'pan_{i}' for i in range(8)])
assert len({Malla.ATLAS[f'pan_{i}'][1] for i in range(8)}) == 1, 'las pantallas tienen que ir en la misma fila del atlas'
VIVO = {'ficha': fi, 'canto': [(ca[0] + ca[2]) / 2, (ca[1] + ca[3]) / 2], 'pantallas': pa}
RAIZ['ciudad'] = json.dumps({**ciudad.VIDA, **VIVO, 'luz': K_LUZ, 'gan': GAN, 'aire': AIRE, 'bruma': BRUMA}, separators=(',', ':'))

# ---------- exportar ----------
tot = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in NODOS}
for q, v in sorted(tot.items(), key=lambda q: -q[1])[:16]:
    print(f'   {q:36s}{v:7d}')
print('triángulos', sum(tot.values()), 'nodos', len(tot))
os.makedirs(os.path.dirname(a.glb), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True, export_vertex_color='NONE', export_all_vertex_colors=False,
    export_lights=False, export_cameras=False, export_draco_mesh_compression_enable=False, export_extras=True, export_attributes=False,
    export_image_format='WEBP', export_image_quality=84, export_tangents=False, export_animations=False)


def lee(path):
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    k = 20 + n
    return json.loads(raw[20:k]), bytearray(raw[k + 8:k + 8 + struct.unpack('<I', raw[k:k + 4])[0]])


def escribe(path, j, b):
    b += b'\0' * (-len(b) % 4)
    j['buffers'] = [{'byteLength': len(b)}]
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(b)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(b), b'BIN\0') + bytes(b))


SIN_LUZ = {'arcade_ciudad', 'arcade_rio', 'arcade_cascada', 'arcade_vidrio', 'arcade_sol', 'arcade_cielo'}


def antes():
    """Mapa de luz en su hueco (oclusión, UV 1), materiales sin luces y sin normales, y lo que rueda en BLEND (pack_glb no toca su UV)."""
    j, b = lee(a.glb)
    with open(os.path.join(TEX, 'luz.webp'), 'rb') as fh:
        im = fh.read()
    b += b'\0' * (-len(b) % 4)
    j['bufferViews'].append({'buffer': 0, 'byteOffset': len(b), 'byteLength': len(im)})
    b += im
    j['images'].append({'name': 'arcade_luz', 'mimeType': 'image/webp', 'bufferView': len(j['bufferViews']) - 1})
    j['textures'].append({'name': 'arcade_luz', 'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(j['images']) - 1}}})
    for m in j['materials']:
        m['pbrMetallicRoughness'].setdefault('metallicFactor', 0)
        if m['name'] == 'arcade_ciudad':
            m['occlusionTexture'] = {'index': len(j['textures']) - 1, 'texCoord': 1}
            m['alphaMode'] = 'OPAQUE'
        if m['name'] == 'arcade_cromo':
            m['pbrMetallicRoughness']['metallicFactor'] = 0.9
        if m['name'] in ('arcade_rio', 'arcade_cascada', 'arcade_vidrio', 'arcade_sol', 'arcade_claro'):
            m['alphaMode'] = 'BLEND'
    for q in j['meshes']:
        for p in q['primitives']:
            n = j['materials'][p['material']]['name']
            if n in SIN_LUZ:
                p['attributes'].pop('NORMAL', None)
            if n != 'arcade_ciudad':
                p['attributes'].pop('TEXCOORD_1', None)
    escribe(a.glb, j, b)


def despues():
    """El río es opaco; el segundo UV, a 16 bits."""
    j, b = lee(a.glb)
    for m in j['materials']:
        if m['name'] == 'arcade_rio':
            m['alphaMode'] = 'OPAQUE'
    j['asset']['generator'] = 'golf-cash-battle arcade'
    hechos = {p['attributes']['TEXCOORD_1'] for q in j['meshes'] for p in q['primitives'] if 'TEXCOORD_1' in p['attributes']}
    nuevo, vistas = bytearray(), []
    por_vista = {c['bufferView']: (i, c) for i, c in enumerate(j['accessors'])}
    for v, bv in enumerate(j['bufferViews']):
        d = bytes(b[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])
        if v in por_vista and por_vista[v][0] in hechos:
            c = por_vista[v][1]
            d = np.clip(np.round(np.frombuffer(d, np.float32) * 65535), 0, 65535).astype(np.uint16).tobytes()
            c.update(componentType=5123, normalized=True)
            c.pop('min', None), c.pop('max', None)
            bv['byteStride'] = 4
        nuevo += b'\0' * (-len(nuevo) % 4)
        vistas.append({**bv, 'byteOffset': len(nuevo), 'byteLength': len(d)})
        nuevo += d
    j['bufferViews'] = vistas
    escribe(a.glb, j, nuevo)


antes()
kit.pack_glb(a.glb)
despues()
print(f'glb {a.glb}: {os.path.getsize(a.glb) / 1048576:.2f} MB')
