# Modelo visual del hoyo 22 'La Estación Orbital' (tema space), hecho con bpy.
#
# Ensambla las tres partes y exporta el glb:
# - station.py (este mismo agente): la estación. La cubierta de paneles es el suelo del hoyo (el motor oculta el suyo:
#   hide floor/banks), con huecos exactos en la copa (r 0,26) y en los pits (el vacío); canto, panza y estructura de
#   debajo; barandillas y balizas bajas en el borde; el hangar de la salida (techo nocast_ceil_*), la torre de control,
#   la bahía con nave aparcada, los módulos habitables, parabólicas, radar, grúas, paneles solares, brazos de atraque,
#   el anillo habitable que gira y un dron.
# - cosmos.py (si está): sol, Tierra con satélites, gigante anillado con cinturón, planeta azul y cielo de estrellas.
# - ships.py (si está): las naves (la aparcada y las atracadas, y el tráfico con populate_traffic).
# Si cosmos.py o ships.py faltan o fallan, se avisa y el resto sale igual.
#
# Lee el trazado de layout.json (lo vuelca export_layout.mjs desde courses.js: la física manda). Sin layout.json usa
# un rectángulo provisional de 20 x 45 m.
#
# Uso (dentro de Blender, sin interfaz):
#   blender -b -P 01-TOOLS/blender/espacio/build_espacio.py -- [--layout x.json] [--glb out.glb] [--blend out.blend]
#       [--render dir] [--only-render tee,side,overview,cup,pit] [--samples 24] [--res 1280x720] [--gpu]
#       [--no-cosmos] [--no-ships]
#
# Ejes: punto del juego (x, z) = Blender (x, -z); la altura del juego es la Z de Blender.
# Cámara del juego: 3,5 m detrás de la bola a 1,6 m. A menos de 4,5 m del contorno nada pasa de ~0,55 m (barandilla
# y balizas); lo alto está en plataformas satélite y en el hangar, con las paredes a 4,6 m del contorno.
import argparse
import importlib
import json
import math
import os
import random
import sys
import traceback

import bpy  # antes que bmesh/mathutils
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, HERE)
import station  # noqa: E402

BUDGET_TRIS = 150_000
BUDGET_BYTES = 4 * 1024 * 1024
CEILING_Y = 7.0  # techo del hangar de la salida (model.ceilingY en courses.js)

PROVISIONAL = {
    'name': 'provisional', 'tee': [0, 19], 'cup': [0, -19],
    'outline': [[-10, 22.5], [10, 22.5], [10, -22.5], [-10, -22.5]],
    'pits': [{'poly': [[-6, 2], [6, 2], [6, -2], [-6, -2]]}],
}


# Encuadre desde la salida (cámara del juego: 55 grados verticales, unos 14,6 grados mirando hacia abajo; ve el cielo
# de 0 a ~13 grados de elevación y +-43 grados de acimut). Acimut desde +Y de Blender (eje de tiro) hacia +X.
SUN_AZ_EL = (-24.0, 6.0)       # el Sol, arriba a la izquierda pero por debajo de los botones del HUD (a -35/10 quedaba
#                                detrás de «FPS» y «Pantalla» y solo se veía su halo)
EARTH_AZ_EL = (26.0, 4.0)      # la Tierra, a la derecha
EARTH_DIST, EARTH_SCALE = 1280.0, 0.4   # radio 470 x 0,4 = 188 m a 1280 m: ~8,4 grados, casi entera en el cielo
SATURN_AZ_EL = (-3.0, 8.0)     # el gigante anillado, arriba en el centro, a la derecha del Sol
# Carguero de la salida (~85 m): quieto (se mece, anim_bob) a la derecha, entre la Tierra y el borde del encuadre,
# bajo, por debajo del gigante anillado. A 460 m ocupa ~11 grados y queda entero dentro del encuadre (medido en el juego).
# El cielo del motor ya se pinta primero (tema space: skyFirst), así que puede ir más allá de 180 m.
SHIP_AZ, SHIP_EL, SHIP_DIST = 29.0, 1.6, 460.0
FLY_SCALE = 1.25
# Sol: estrella pequeña y lejana. Disco opaco sin corona a 2200 m (dentro del far de 2500), 0,8 grados de diámetro,
# blanco amarillento muy brillante y borde nítido; encima, un destello estrecho (sprite de ~5 grados con rayos finos).
SUN_FAR, SUN_DIAM_DEG, SUN_GLOW = 2200.0, 0.8, 12.0
GLARE_DEG = 5.0
# La «luna» del motor (esfera r 6 en sunDir x 160 m, color crema) se ve desde la salida a ~3,5 grados del Sol lejano.
# La tapa un disco negro a 150 m sobre la misma línea (r 6,6: 2,2 grados vistos desde la salida).
MOON_MASK_D, MOON_MASK_R = 150.0, 6.6
# La cúpula (r 1500) y las estrellas (r 1440) de cosmos.py se agrandan x1,6 (r 2400 y ~2300): el Sol, a 2200 m, queda
# delante de ellas. Desde la salida (a 24,5 m del centro) lo más lejano de la cúpula está a ~2425 m, dentro del far 2500.
SKY_SCALE = 1.6
TEE_CAM = Vector((0.0, -24.5, 1.6))


def sky(az_el):
    a, e = (math.radians(v) for v in az_el)
    return Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


def to_game(v):
    return (round(v.x, 3), round(v.z, 3), round(-v.y, 3))


def _move_group(obs, c_old, c_new, s=1.0):
    """Mueve un grupo rígido: lo gira alrededor del origen de c_old a c_new (así lo que mira a la pista sigue
    mirándola), lo escala s alrededor de su centro y lo lleva a c_new."""
    from mathutils import Matrix
    R = c_old.normalized().rotation_difference(c_new.normalized()).to_matrix().to_4x4()
    M = Matrix.Translation(c_new) @ Matrix.Diagonal((s, s, s, 1.0)) @ R @ Matrix.Translation(-c_old)
    for ob in obs:
        ob.matrix_world = M @ ob.matrix_world


def _disc_mesh(name, c, r, seg=64):
    """Disco plano centrado en c y mirando al origen (las caras traseras no se pintan)."""
    n = (-c).normalized()
    a = n.orthogonal().normalized()
    b = n.cross(a).normalized()
    verts = [Vector()] + [(a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * r
                          for k in range(seg)]
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [(0, 1 + k, 1 + (k + 1) % seg) for k in range(seg)])
    me.update()
    if me.polygons[0].normal.dot(n) < 0:
        me.flip_normals()
    return me, a, b


def _glow_mat(name, color, strength, img=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (0, 0, 0, 1)
    bs.inputs['Emission Color'].default_value = color
    bs.inputs['Emission Strength'].default_value = strength
    bs.inputs['Roughness'].default_value = 1.0
    if img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        t.extension = 'EXTEND'
        nt.links.new(t.outputs['Color'], bs.inputs['Emission Color'])
        nt.links.new(t.outputs['Alpha'], bs.inputs['Alpha'])
        if hasattr(m, 'surface_render_method'):
            m.surface_render_method = 'BLENDED'
    m.use_backface_culling = True
    return m


def _glare_image():
    """Destello estrecho: núcleo pequeño y cuatro rayos finos (RGBA, 128 px; color pleno y alfa baja)."""
    N = 128
    ys, xs = np.mgrid[0:N, 0:N]
    x = (xs + 0.5) / N * 2 - 1
    y = (ys + 0.5) / N * 2 - 1
    r = np.sqrt(x * x + y * y)
    core = np.exp(-(r / 0.10) ** 2)
    rays = (np.exp(-(y / 0.012) ** 2) * np.exp(-np.abs(x) / 0.30) + np.exp(-(x / 0.012) ** 2) * np.exp(-np.abs(y) / 0.22))
    a = np.clip(0.9 * core + 0.7 * rays, 0, 1) * np.clip((1 - r) * 3, 0, 1)
    rgb = np.stack([np.ones_like(a), np.full_like(a, 0.96), np.full_like(a, 0.86)], -1)
    arr = np.concatenate([rgb, a[..., None]], -1).astype(np.float32)
    img = bpy.data.images.new('sol_destello', N, N, alpha=True)
    img.pixels.foreach_set(arr.ravel())
    img.file_format = 'PNG'
    img.pack()
    return img


def sun_disc(coll, plane, root):
    """Cambia el plano del Sol de cosmos (disco + corona con alfa) por una estrella pequeña y lejana.

    - nofog_nocast_sun: disco opaco a SUN_FAR m, SUN_DIAM_DEG de diámetro, borde nítido, sin corona.
    - nofog_nocast_sun_glare: destello estrecho (sprite de GLARE_DEG grados, alfa) justo delante del disco.
    - nofog_nocast_sun_mask: disco negro a MOON_MASK_D m que tapa la «luna» del motor.
    """
    sdir = plane.matrix_world.translation.normalized()
    bpy.data.objects.remove(plane, do_unlink=True)
    made = []
    # disco
    c = sdir * SUN_FAR
    me, _, _ = _disc_mesh('sun_disc', c, SUN_FAR * math.tan(math.radians(SUN_DIAM_DEG / 2)))
    me.materials.append(_glow_mat('sol_disco', (1.0, 0.95, 0.82, 1), SUN_GLOW))
    made.append(('nofog_nocast_sun', me, c))
    # destello (un poco por delante del disco)
    cg = sdir * (SUN_FAR - 30.0)
    h = (SUN_FAR - 30.0) * math.tan(math.radians(GLARE_DEG / 2))
    n = (-cg).normalized()
    a = n.orthogonal().normalized()
    b = n.cross(a).normalized()
    # el eje horizontal del sprite, paralelo al horizonte
    a = Vector((0, 0, 1)).cross(n).normalized()
    b = n.cross(a).normalized()
    mg = bpy.data.meshes.new('sun_glare')
    pts = [(-a - b) * h, (a - b) * h, (a + b) * h, (-a + b) * h]
    mg.from_pydata([tuple(p) for p in pts], [], [(0, 1, 2, 3)])
    uv = mg.uv_layers.new(name='UVMap')
    for li, (u, v) in zip(range(4), [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[li].uv = (u, v)
    mg.update()
    if mg.polygons[0].normal.dot(n) < 0:
        mg.flip_normals()
    mg.materials.append(_glow_mat('sol_destello', (1, 1, 1, 1), 2.0, _glare_image()))
    made.append(('nofog_nocast_sun_glare', mg, cg))
    # máscara de la luna del motor
    cm = sdir * MOON_MASK_D
    mm, _, _ = _disc_mesh('sun_moon_mask', cm, MOON_MASK_R, 48)
    mm.materials.append(_glow_mat('sol_mascara_luna', (0.0, 0.0, 0.0, 1), 0.0))
    made.append(('nofog_nocast_sun_mask', mm, cm))
    out = []
    for name, me, loc in made:
        ob = bpy.data.objects.new(name, me)
        ob.name = name
        coll.objects.link(ob)
        ob.parent = root
        ob.matrix_world = Matrix.Translation(loc)
        out.append(ob)
    # comprobación desde la salida: separación entre la máscara y el Sol
    vs = (c - TEE_CAM).normalized()
    vm = (cm - TEE_CAM).normalized()
    sep = math.degrees(vs.angle(vm))
    rm = math.degrees(math.atan(MOON_MASK_R / (cm - TEE_CAM).length))
    print('Sol: %.2f grados de diámetro a %.0f m; máscara de la luna a %.2f grados del Sol (radio %.2f): hueco %.2f grados'
          % (SUN_DIAM_DEG, (c - TEE_CAM).length, sep, rm, sep - rm - SUN_DIAM_DEG / 2))
    return out[0]


def frame_cosmos(coll, info):
    """Coloca la Tierra (con sus satélites y su atmósfera) y el gigante anillado en el cielo de la salida."""
    bpy.context.view_layer.update()
    root = info.get('root')
    tops = [o for o in coll.all_objects if o.parent == root]
    ec = Vector(info['earth_center'])
    earth = [o for o in tops if 'earth' in o.name or (o.name.startswith('nofog_sat') and 'saturn' not in o.name)]
    _move_group(earth, ec, sky(EARTH_AZ_EL) * EARTH_DIST, EARTH_SCALE)
    sc = Vector(info['saturn_center'])
    sat = [o for o in tops if 'saturn' in o.name]
    _move_group(sat, sc, sky(SATURN_AZ_EL) * sc.length, 1.0)
    for o in tops:
        if o.name.startswith('nofog_nocast_sky'):
            o.matrix_world = Matrix.Scale(SKY_SCALE, 4) @ o.matrix_world
    for o in tops:
        if o.name.startswith('nofog_nocast_sun'):
            sun_disc(coll, o, root)
    info['earth_center'] = sky(EARTH_AZ_EL) * EARTH_DIST
    info['earth_radius'] = info.get('earth_radius', 470.0) * EARTH_SCALE
    info['saturn_center'] = sky(SATURN_AZ_EL) * sc.length
    print('cosmos encuadrado: Tierra', [o.name for o in earth], 'gigante', [o.name for o in sat])


def flypast(ships, coll):
    """Carguero a la vista de la salida: a la derecha, bajo, de perfil (morro hacia fuera) y meciéndose."""
    fn = getattr(ships, 'make_freighter', None)
    if fn is None:
        return
    d = sky((SHIP_AZ, 0.0))
    piv = bpy.data.objects.new('nofog_nocast_anim_bob_carguero_vista', None)
    coll.objects.link(piv)
    piv.location = TEE_CAM + d * SHIP_DIST + Vector((0, 0, SHIP_DIST * math.tan(math.radians(SHIP_EL))))
    side = Vector((d.y, -d.x, 0.0))  # perpendicular a la visual, hacia la derecha
    piv.rotation_euler = (0.0, 0.0, math.atan2(-side.x, side.y))
    piv['bob_amp'] = 1.5
    piv['bob_period'] = 14.0
    try:
        ob = fn(name='carguero_vista', seed=1, coll=coll, prefix='nofog_nocast_', trails=True)  # estelas encendidas: se ve a contraluz
    except TypeError:
        ob = fn()
    if isinstance(ob, (list, tuple)):
        ob = ob[0]
    ob.parent = piv
    ob.location = (0, 0, 0)
    ob.rotation_euler = (0, 0, 0)
    ob.scale = (FLY_SCALE,) * 3
    lit_hull(ob)


def lit_hull(root):
    """Casco del carguero de la salida con luz propia suave (focos del casco): a contraluz del Sol se leía negro.
    Copia sus materiales con textura y lleva esa misma textura a la emisión (x0,35); la imagen se comparte en el glb."""
    done = {}
    for o in [root] + list(root.children_recursive):
        if o.type != 'MESH':
            continue
        if o.data.users > 1:
            o.data = o.data.copy()
        for i, m in enumerate(o.data.materials):
            if m is None or not m.use_nodes:
                continue
            bs = m.node_tree.nodes.get('Principled BSDF')
            if bs is None or bs.inputs['Emission Strength'].default_value > 0 and bs.inputs['Emission Color'].is_linked:
                continue  # ventanas, toberas y estelas ya brillan
            tex = next((n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE'), None)
            if tex is None or bs.inputs['Emission Strength'].default_value > 0:
                continue
            if m.name not in done:
                c = m.copy()
                c.name = m.name + '_vista'
                nt = c.node_tree
                t = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
                b = nt.nodes.get('Principled BSDF')
                nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
                b.inputs['Emission Strength'].default_value = 0.35
                done[m.name] = c
            o.data.materials[i] = done[m.name]
    print('carguero de la salida: materiales con luz propia', sorted(done))


def optional(name):
    try:
        mod = importlib.import_module(name)
        return mod
    except Exception as e:  # noqa: BLE001
        print(f'aviso: {name}.py no está o no carga ({e}); sigo sin él')
        return None


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.data.collections.new('espacio')
    bpy.context.scene.collection.children.link(coll)
    root = bpy.data.objects.new('vis_espacio_root', None)
    coll.objects.link(root)
    station.CTX['coll'] = coll
    station.CTX['root'] = root
    return coll, root


def check_low(S, coll, h=0.6, near=station.CLEAR - 0.05):
    """Vértices a más de h m de alto y a menos de near m del contorno (sin contar el techo, que va alto)."""
    bpy.context.view_layer.update()  # matrix_world al día (piezas colocadas después de construirlas)
    x0, x1, y0, y1 = S.box
    bad = {}
    for ob in coll.all_objects:
        if ob.type != 'MESH' or ob.name.startswith('nocast_ceil_'):
            continue
        Mw = ob.matrix_world
        for v in ob.data.vertices:
            p = Mw @ v.co
            if p.z <= h or p.z > 40 or not (x0 - near <= p.x <= x1 + near and y0 - near <= p.y <= y1 + near):
                continue
            if S.track_dist(p.x, p.y) < near:
                bad[ob.name] = max(bad.get(ob.name, 0), round(p.z, 2))
    return sorted(bad.items())


def count_tris(coll):
    """Triángulos por nodo de primer nivel (las mallas enlazadas cuentan una vez por objeto: es lo que se dibuja)."""
    total = 0
    per = {}
    for ob in coll.all_objects:
        if ob.type != 'MESH':
            continue
        t = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        total += t
        per[ob.name] = t
    return total, per


def unique_tris(coll):
    """Triángulos de datos (cada malla una vez): lo que pesa en el fichero."""
    seen = set()
    total = 0
    for ob in coll.all_objects:
        if ob.type == 'MESH' and ob.data.name not in seen:
            seen.add(ob.data.name)
            total += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    return total


# =====================================================================================================================
# Renders de comprobación (Cycles CPU, pocas muestras + denoise)
# =====================================================================================================================
def setup_gpu(sc):
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA'):
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                sc.cycles.device = 'GPU'
                return
    except Exception as e:  # noqa: BLE001
        print('sin GPU:', e)
    sc.cycles.device = 'CPU'


def preview_engine(S):
    """Piezas provisionales de lo que pone el motor (solo para los renders): muros de neón, bola, copa y bandera."""
    from station import Acc, oface, lin, mat_glow
    acc = Acc()
    segs = [(S.outline[i], S.outline[(i + 1) % len(S.outline)]) for i in range(len(S.outline))]
    segs += [((a[0], -a[1]), (b[0], -b[1])) for a, b in S.d.get('walls', [])]
    for a, b in segs:
        a, b = Vector((*a, 0)), Vector((*b, 0))
        e = b - a
        if e.length < 1e-3:
            continue
        n = Vector((-e.y, e.x, 0)).normalized() * 0.07
        for s in (1, -1):
            oface(acc, [a + n * s, b + n * s, b + n * s + Vector((0, 0, 0.22)), a + n * s + Vector((0, 0, 0.22))], 0xffffff, n * s)
        oface(acc, [a + n, b + n, b - n, a - n], 0xffffff, (0, 0, 1)) if False else None
        oface(acc, [a + n + Vector((0, 0, 0.22)), b + n + Vector((0, 0, 0.22)), b - n + Vector((0, 0, 0.22)), a - n + Vector((0, 0, 0.22))], 0xffffff, (0, 0, 1))
    m = mat_glow('preview_neon', 0x7ff0ff, 1.6)
    acc.build('preview_walls', m, smooth=0)
    ball = station.Acc()
    ball.add(station.sphere(0.07, 16, 8), 0xffffff, station.TRS((S.tee[0], S.tee[1], 0.07)))
    ball.build('preview_ball', station.mat_vc('preview_ball', 0.3, 0.0))
    cup = station.Acc()
    cx, cy = S.cup
    cup.add(station.cyl(0.24, 0.25, 24, z0=-0.25, caps=False), 0x111111, station.TRS((cx, cy, 0)))
    cup.add(station.cyl(0.012, 1.4, 6), 0xeeeeee, station.TRS((cx, cy, 0)))
    cup.add(station.box(0, 0.45, -0.01, 0.01, 1.1, 1.38), 0xff3030, station.TRS((cx, cy, 0)))
    cup.build('preview_cup', station.mat_vc('preview_cup', 0.6, 0.0))


def render_checks(S, outdir, only='', samples=24, res=(1280, 720), gpu=False, sun=None, has_cosmos=False):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    if gpu:
        setup_gpu(sc)
    else:
        sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:  # noqa: BLE001
        pass
    sc.cycles.max_bounces = 4
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = 'AgX'
    preview_engine(S)
    world = bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes['Background']
    if has_cosmos:
        bg.inputs['Color'].default_value = (0.004, 0.005, 0.01, 1)
        bg.inputs['Strength'].default_value = 1.0
    else:
        # estrellas provisionales (ruido de Voronoi) si no está el cosmos
        tc = nt.nodes.new('ShaderNodeTexCoord')
        vo = nt.nodes.new('ShaderNodeTexVoronoi')
        vo.inputs['Scale'].default_value = 400
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.0
        ramp.color_ramp.elements[0].color = (1, 1, 1, 1)
        ramp.color_ramp.elements[1].position = 0.04
        ramp.color_ramp.elements[1].color = (0.002, 0.003, 0.008, 1)
        nt.links.new(tc.outputs['Generated'], vo.inputs['Vector'])
        nt.links.new(vo.outputs['Distance'], ramp.inputs['Fac'])
        nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
        bg.inputs['Strength'].default_value = 1.0
    sun = Vector(sun or (-0.6, 0.35, 0.45)).normalized()
    li = bpy.data.lights.new('sun', 'SUN')
    li.energy = 4.5
    li.color = (1.0, 0.97, 0.92)
    li.angle = math.radians(0.6)
    lo = bpy.data.objects.new('sun', li)
    sc.collection.objects.link(lo)
    lo.rotation_euler = sun.to_track_quat('Z', 'Y').to_euler()
    # relleno azulado de la Tierra (derecha, detrás y abajo)
    fl = bpy.data.lights.new('earthfill', 'SUN')
    fl.energy = 0.8
    fl.color = (0.55, 0.7, 1.0)
    fo = bpy.data.objects.new('earthfill', fl)
    sc.collection.objects.link(fo)
    fo.rotation_euler = Vector((0.5, 0.6, -0.2)).normalized().to_track_quat('Z', 'Y').to_euler()
    # naves anim_fly en su posición de t = 0 en el motor (adelantadas fly_offset por su +Y); solo en los renders
    for ob in bpy.data.objects:
        if 'anim_fly' in ob.name and ob.get('fly_offset'):
            ob.location = ob.location + ob.matrix_world.to_3x3().normalized() @ Vector((0, float(ob['fly_offset']), 0))
    # lo lejano (cúpula del cielo, planetas, naves lejanas: nofog_) no tapa el sol en Cycles
    for ob in bpy.data.objects:
        chain, o = [], ob
        while o:
            chain.append(o.name)
            o = o.parent
        if any(n.startswith('nofog_') for n in chain):
            ob.visible_shadow = False
    cam = bpy.data.cameras.new('cam')
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    tx, ty = S.tee
    cx, cy = S.cup
    d = Vector((0, -S.hangar['back'])) if S.hangar else Vector((cx - tx, cy - ty)).normalized()
    x0, x1, y0, y1 = S.dbox
    mx, my = S.deck_center()
    pit = S.pits[0] if S.pits else None
    shots = [
        ('tee', Vector((tx - d.x * 3.5, ty - d.y * 3.5, 1.6)), Vector((tx - d.x * 3.5 + d.x * 10, ty - d.y * 3.5 + d.y * 10, 1.6 - 10 * math.tan(math.radians(14.6)))), 'v55'),
        ('side', Vector((x0 - 50, my - 22, -5.0)), Vector((mx, my, -1.5)), 55),
        ('overview', Vector((mx + 55, my - 75, 60)), Vector((mx, my, -2)), 50),
        ('cup', Vector((cx + 1.5, cy + 3.5, 1.6)), Vector((tx, ty, 0.3)), 60),
    ]
    if pit:
        px, py = (pit[0] + pit[1]) / 2, (pit[2] + pit[3]) / 2
        shots.append(('pit', Vector((px + 0.5, pit[2] - 1.2, 1.6)), Vector((px, py + 2.0, -8.0)), 70))
    shots.append(('below', Vector((mx - 40, my - 30, -18)), Vector((mx, my, -3)), 55))
    out = []
    for name, pos, look, fov in shots:
        if only and name not in only.split(','):
            continue
        co.location = pos
        co.rotation_euler = (look - pos).to_track_quat('-Z', 'Y').to_euler()
        # como el motor: el techo del hangar (nocast_ceil_*) se quita con la cámara por encima de ceilingY
        for ob in bpy.data.objects:
            if ob.name.startswith('nocast_ceil_'):
                ob.hide_render = pos.z > CEILING_Y - 0.3
        cam.lens_unit = 'FOV'
        if isinstance(fov, str):  # 'v55': campo vertical, como la cámara del juego
            cam.sensor_fit = 'VERTICAL'
            cam.angle = math.radians(float(fov[1:]))
        else:
            cam.sensor_fit = 'AUTO'
            cam.angle = math.radians(fov)
        cam.clip_start = 0.05
        cam.clip_end = 5000
        sc.render.filepath = os.path.join(outdir, f'espacio_{name}.png')
        bpy.ops.render.render(write_still=True)
        out.append(sc.render.filepath)
    return out


# =====================================================================================================================
# glb ligero (sin WebAssembly): normales a BYTE y colores a UNSIGNED_BYTE
# =====================================================================================================================
# calidad JPEG propia de algunas imágenes (llegan casi sin pérdida desde cosmos.py y se codifican aquí una sola vez)
JPEG_Q = {'cosmos_sky': 52}


def shrink_image(data, mime, min_bytes=24_000, name=''):
    """Recomprime las imágenes grandes: JPEG a calidad 80 (si sale más pequeño) y PNG con alfa a paleta de 256
    colores (con alfa). Sin WebP: el motor no carga EXT_texture_webp. Las de JPEG_Q van a su calidad (4:2:0)."""
    if len(data) < min_bytes:
        return data
    try:
        import io
        from PIL import Image
        im = Image.open(io.BytesIO(data))
        buf = io.BytesIO()
        if mime == 'image/jpeg':
            q = JPEG_Q.get(name, 80)
            im.convert('RGB').save(buf, 'JPEG', quality=q, subsampling=2, optimize=True, progressive=False)
            if name in JPEG_Q:
                return buf.getvalue()
        elif mime == 'image/png':
            if im.mode in ('RGBA', 'LA', 'P'):
                im.convert('RGBA').quantize(256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG).save(buf, 'PNG', optimize=True)
            else:
                im.convert('RGB').quantize(256, dither=Image.Dither.FLOYDSTEINBERG).save(buf, 'PNG', optimize=True)
        else:
            return data
        out = buf.getvalue()
        return out if len(out) < len(data) * 0.9 else data
    except Exception as e:  # noqa: BLE001
        print('aviso: no se ha podido recomprimir una imagen:', e)
        return data


def pack_glb(path):
    import struct
    raw = open(path, 'rb').read()
    jlen = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + jlen])
    bstart = 20 + jlen + 8
    bin_ = raw[bstart:bstart + struct.unpack('<I', raw[20 + jlen:24 + jlen])[0]]
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    DT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    role = {}
    for m in j.get('meshes', []):
        for p in m['primitives']:
            for k, a in p['attributes'].items():
                role[a] = k
            if 'indices' in p:
                role[p['indices']] = 'indices'
    # posiciones a SHORT normalizado (KHR_mesh_quantization): por malla, centro c y semilado h (escala UNIFORME, así
    # las normales no se tuercen); el nodo de la malla pasa a un hijo 'q' con la traslación c y la escala h
    def view_arr(ai):
        acc = j['accessors'][ai]
        bv = j['bufferViews'][acc['bufferView']]
        off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        return np.frombuffer(bin_, DT[acc['componentType']], acc['count'] * NC[acc['type']], off).reshape(acc['count'], -1)
    pos_q = {}
    mesh_q = {}
    for mi, m in enumerate(j.get('meshes', [])):
        pas = [p['attributes']['POSITION'] for p in m['primitives'] if 'POSITION' in p['attributes']]
        if not pas or any(j['accessors'][a]['componentType'] != 5126 for a in pas):
            continue
        allp = np.concatenate([view_arr(a) for a in pas])
        lo, hi = allp.min(0).astype(np.float64), allp.max(0).astype(np.float64)
        c = (lo + hi) / 2
        h = max(float((hi - lo).max()) / 2, 1e-4)
        mesh_q[mi] = (c, h)
        for a in pas:
            pos_q[a] = (c, h)
    # UV: si el material no tiene texturas, fuera; si salen de 0..1, a UNSIGNED_SHORT con KHR_texture_transform
    # (offset y escala por material, la caja de todas sus UV)
    mats = j.get('materials', [])

    def tex_infos(m):
        out_ = []
        pbr = m.get('pbrMetallicRoughness', {})
        for k in ('baseColorTexture', 'metallicRoughnessTexture'):
            if k in pbr:
                out_.append(pbr[k])
        for k in ('normalTexture', 'occlusionTexture', 'emissiveTexture'):
            if k in m:
                out_.append(m[k])
        for ext in m.get('extensions', {}).values():
            if isinstance(ext, dict):
                for v in ext.values():
                    if isinstance(v, dict) and 'index' in v:
                        out_.append(v)
        return out_
    uv_drop, uv_box = set(), {}
    mat_uv = {}
    for m in j.get('meshes', []):
        for p in m['primitives']:
            a = p['attributes'].get('TEXCOORD_0')
            if a is None or j['accessors'][a]['componentType'] != 5126:
                continue
            mi = p.get('material')
            if mi is None or not tex_infos(mats[mi]) or any(t.get('texCoord', 0) != 0 for t in tex_infos(mats[mi])):
                if mi is None or not tex_infos(mats[mi]):
                    uv_drop.add(a)
                continue
            uv = view_arr(a)
            lo, hi = uv.min(0), uv.max(0)
            b = mat_uv.get(mi)
            mat_uv[mi] = (np.minimum(b[0], lo), np.maximum(b[1], hi)) if b else (lo, hi)
            uv_box[a] = mi
    for m in j.get('meshes', []):
        for p in m['primitives']:
            for k in [k for k, a in p['attributes'].items() if a in uv_drop and k == 'TEXCOORD_0']:
                del p['attributes'][k]
    used_tt = False
    for mi, (lo, hi) in mat_uv.items():
        if lo.min() >= 0 and hi.max() <= 1:
            mat_uv[mi] = (np.zeros(2), np.ones(2))
            continue
        lo, hi = np.floor(lo * 64) / 64, np.ceil(hi * 64) / 64
        mat_uv[mi] = (lo, np.maximum(hi - lo, 1e-6))
        for t in tex_infos(mats[mi]):
            t.setdefault('extensions', {})['KHR_texture_transform'] = {'offset': [float(lo[0]), float(lo[1])], 'scale': [float(hi[0] - lo[0]), float(hi[1] - lo[1])]}
        used_tt = True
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

    for ai, acc in enumerate(j.get('accessors', [])):
        bv = j['bufferViews'][acc['bufferView']]
        assert not bv.get('byteStride'), 'se esperaban vistas sin entrelazar'
        n, nc = acc['count'], NC[acc['type']]
        off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        arr = np.frombuffer(bin_, DT[acc['componentType']], n * nc, off).reshape(n, nc)
        r = role.get(ai)
        if ai in pos_q:
            c, h = pos_q[ai]
            q = np.zeros((n, 4), np.int16)
            q[:, :3] = np.clip(np.round((arr - c) / h * 32767), -32767, 32767)
            acc.update(componentType=5122, normalized=True)
            acc['min'] = [int(v) for v in q[:, :3].min(0)]
            acc['max'] = [int(v) for v in q[:, :3].max(0)]
            acc['bufferView'] = add_view(q.tobytes(), 8, 34962)
        elif ai in uv_drop:
            acc['bufferView'] = add_view(bytes(8), None, None)  # ya no lo usa nadie: un solo valor
            acc['count'] = 1
            acc.pop('min', None)
            acc.pop('max', None)
            acc.pop('byteOffset', None)
            continue
        elif ai in uv_box:
            off_, sc_ = mat_uv[uv_box[ai]]
            q = np.round(np.clip((arr - off_) / sc_, 0, 1) * 65535).astype(np.uint16)
            acc.update(componentType=5123, normalized=True)
            acc.pop('min', None)
            acc.pop('max', None)
            acc['bufferView'] = add_view(q.tobytes(), 4, 34962)
        elif r and r.startswith('TEXCOORD_') and acc['componentType'] == 5126 and arr.min() >= 0 and arr.max() <= 1:
            q = np.round(arr * 65535).astype(np.uint16)
            acc.update(componentType=5123, normalized=True)
            acc.pop('min', None)
            acc.pop('max', None)
            acc['bufferView'] = add_view(q.tobytes(), 4, 34962)
        elif r == 'indices' and acc['componentType'] == 5125 and int(arr.max(initial=0)) < 65536:
            acc.update(componentType=5123)
            acc['bufferView'] = add_view(arr.astype(np.uint16).tobytes(), None, 34963)
        elif r == 'NORMAL' and acc['componentType'] == 5126:
            q = np.zeros((n, 4), np.int8)
            q[:, :3] = np.clip(np.round(arr * 127), -127, 127)
            acc.update(componentType=5120, normalized=True)
            acc['bufferView'] = add_view(q.tobytes(), 4, 34962)
        elif r and r.startswith('COLOR_') and acc['componentType'] in (5126, 5123):
            q = np.zeros((n, 4), np.uint8)
            src = arr.astype(np.float32) / (65535.0 if acc['componentType'] == 5123 else 1.0)
            q[:, :nc] = np.clip(np.round(src * 255), 0, 255)
            if nc == 3:
                q[:, 3] = 255
            acc.update(componentType=5121, normalized=True, type='VEC4' if nc == 3 else acc['type'])
            acc['bufferView'] = add_view(q.tobytes(), 4, 34962)
        else:
            acc['bufferView'] = add_view(arr.tobytes(), None, bv.get('target'))
        acc.pop('byteOffset', None)
    for img in j.get('images', []):
        if 'bufferView' not in img:
            continue
        bv = j['bufferViews'][img['bufferView']]
        o = bv.get('byteOffset', 0)
        data = shrink_image(bin_[o:o + bv['byteLength']], img.get('mimeType', ''), name=img.get('name', ''))
        img['bufferView'] = add_view(data)
    nodes = j.get('nodes', [])
    for ni in range(len(nodes)):
        nd = nodes[ni]
        mi = nd.get('mesh')
        if mi is None or mi not in mesh_q:
            continue
        c, h = mesh_q[mi]
        child = {'name': 'q', 'mesh': mi, 'translation': [float(v) for v in c], 'scale': [h, h, h]}
        del nd['mesh']
        nodes.append(child)
        nd.setdefault('children', []).append(len(nodes) - 1)
    while len(out) % 4:
        out.append(0)
    j['bufferViews'] = views
    j['buffers'] = [{'byteLength': len(out)}]
    for key in ('extensionsUsed', 'extensionsRequired'):
        j[key] = sorted(set(j.get(key, [])) | {'KHR_mesh_quantization'})
    if used_tt:
        j['extensionsUsed'] = sorted(set(j['extensionsUsed']) | {'KHR_texture_transform'})
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, total))
        fh.write(struct.pack('<I4s', len(js), b'JSON') + js)
        fh.write(struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out))
    imgs = sum(j['bufferViews'][i['bufferView']]['byteLength'] for i in j.get('images', []) if 'bufferView' in i)
    return imgs


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument('--layout', default=os.path.join(HERE, 'layout.json'))
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'espacio-blender.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'espacio.blend'))
    ap.add_argument('--render', default='')
    ap.add_argument('--only-render', default='')
    ap.add_argument('--samples', type=int, default=24)
    ap.add_argument('--res', default='1280x720')
    ap.add_argument('--gpu', action='store_true')
    ap.add_argument('--no-cosmos', action='store_true')
    ap.add_argument('--no-ships', action='store_true')
    ap.add_argument('--tmp', default=os.path.join(HERE, '.tmp'))
    a = ap.parse_args(argv)
    os.makedirs(a.tmp, exist_ok=True)
    station.CTX['tmp'] = a.tmp
    if os.path.exists(a.layout):
        with open(a.layout, encoding='utf-8') as fh:
            data = json.load(fh)
    else:
        print(f'aviso: no hay {a.layout}; trazado provisional de 20 x 45 m')
        data = PROVISIONAL
    S = station.Site(data)
    coll, root = reset()
    cosmos = None if a.no_cosmos else optional('cosmos')
    ships = None if a.no_ships else optional('ships')
    sun = sky(SUN_AZ_EL)
    info = None
    if cosmos is not None:
        try:
            info = cosmos.build_cosmos(collection=coll, seed=22, sun_dir=tuple(sun), tmp_dir=a.tmp)
            frame_cosmos(coll, info)
            sun = Vector(info.get('sun_dir', sun))
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            print('aviso: cosmos.build_cosmos ha fallado; sigo sin cosmos')
            info = None
    M = station.setup_materials()
    report = station.build_station(S, M, ships, tuple(sun))
    if ships is not None and hasattr(ships, 'populate_traffic'):
        try:
            ships.populate_traffic(coll, random.Random(22), sun_dir=sun)
            flypast(ships, coll)
            # la nave capital (40, -820, 230) se veía delante de Neptuno (641, -1111, 135) desde el hoyo mirando
            # atrás: se corre 200 m hacia -X (separación angular ~40 grados desde la salida)
            for ob in list(coll.all_objects):
                if 'capital' in ob.name and not (ob.parent and 'capital' in ob.parent.name):
                    ob.location.x -= 200.0
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            print('aviso: ships.populate_traffic ha fallado; sin tráfico')
    print('plataformas satélite (distancia libre a la pista, debe ser >= 4,5 m):', report)
    print('sunDir (juego, hacia el sol):', to_game(sun), ' Tierra (juego, dirección desde la salida):', to_game(sky(EARTH_AZ_EL)))
    bad = check_low(S, coll)
    print('comprobación de la cámara (nada > 0,6 m a menos de 4,5 m del contorno):', 'bien' if not bad else bad[:12])
    st_tris = sum(station.STATS.values())
    tris, per = count_tris(coll)
    for name, t in sorted(per.items(), key=lambda kv: -kv[1])[:24]:
        print(f'   {name:42s} {t:7d}')
    print(f'triangulos estacion: {st_tris}  total dibujado: {tris}  datos unicos: {unique_tris(coll)}')
    os.makedirs(os.path.dirname(a.glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.glb, export_format='GLB', export_yup=True, export_apply=True,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_lights=False, export_cameras=False,
        export_draco_mesh_compression_enable=False, export_extras=True, export_image_format='AUTO', export_tangents=False,
    )
    img_bytes = pack_glb(a.glb)
    size = os.path.getsize(a.glb)
    print(f'glb {a.glb}: {size} bytes ({size / 1048576:.2f} MB; texturas {img_bytes / 1048576:.2f} MB)')
    if tris > BUDGET_TRIS:
        print(f'AVISO: {tris} triangulos > {BUDGET_TRIS}')
    if size > BUDGET_BYTES:
        print(f'AVISO: {size} bytes > {BUDGET_BYTES}')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=a.blend, compress=True)
    if a.render:
        os.makedirs(a.render, exist_ok=True)
        w, h = (int(v) for v in a.res.split('x'))
        for p in render_checks(S, a.render, a.only_render, a.samples, (w, h), a.gpu, sun, info is not None):
            print('render', p)


if __name__ == '__main__':
    main()
