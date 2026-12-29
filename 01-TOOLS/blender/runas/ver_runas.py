"""Renders de comprobación: importa el GLB exportado y pone bultos en lugar de lo que dibuja el motor. No toca nada más.

    blender -b -P ver_runas.py -- --glb F --tmp DIR --out DIR [--vistas a,b] [--muestras 48] [--res 1280x720]

Luces, niebla y cámaras: del tema `runas` (src/game/themes.js) y de #followTarget (src/game/GolfGame.js). Son una
aproximación: el tono final, el resplandor y el manto de niebla son del motor.
"""
import argparse
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('--glb', required=True)
ap.add_argument('--tmp', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--vistas', default='')
ap.add_argument('--muestras', type=int, default=48)
ap.add_argument('--res', default='1280x720')
ap.add_argument('--baja', action='store_true', help='como en calidad Baja: sin lod1_ ni manto de niebla')
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
with open(os.path.join(HERE, 'trazado.json'), encoding='utf-8') as fh:
    H = json.load(fh)
D = np.load(os.path.join(a.tmp, 'planta', 'planta.npz'))
PT, AL = D['pts'], D['alt']
alto = lambda x, z: float(AL[np.argmin((PT[:, 0] - x) ** 2 + (PT[:, 1] - z) ** 2)])
B = lambda x, y, z: Vector((x, -z, y))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=a.glb)
raiz = next(o for o in bpy.data.objects if 'fires' in o.keys())
FUEGOS = json.loads(raiz['fires'])
for o in list(bpy.data.objects):
    if a.baja and 'lod1_' in o.name:
        bpy.data.objects.remove(o)
s2l = lambda c: tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in ((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255))


def mat(n, c, e=0.0, alfa=1.0, rug=0.8):
    m = bpy.data.materials.new(n)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*s2l(c), 1)
    b.inputs['Emission Color'].default_value = (*s2l(c), 1)
    b.inputs['Emission Strength'].default_value = e
    b.inputs['Roughness'].default_value = rug
    b.inputs['Alpha'].default_value = alfa
    return m


def obj(n, v, f, m):
    me = bpy.data.meshes.new(n)
    me.from_pydata([B(*p) for p in v], [], f)
    me.materials.append(m)
    o = bpy.data.objects.new(n, me)
    sc.collection.objects.link(o)
    return o


def caja(x, y, z, sx, sy, sz, m, ry=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=B(x, y + sy / 2, z), rotation=(0, 0, ry))
    o = bpy.context.object
    o.scale = (sx, sz, sy)
    o.data.materials.append(m)
    return o


# muros del motor (bultos con remate), menos los de los puentes y los que caen en un hueco abierto
muro, remate = mat('muro', 0x5A5E63), mat('remate', 0x80858A)


def dentro(x, z, p):
    ok, j = False, len(p) - 1
    for i in range(len(p)):
        if (p[i][1] > z) != (p[j][1] > z) and x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]:
            ok = not ok
        j = i
    return ok


def en_puente(x, z):
    for d in H['model']['decks']:
        (ax, az), (bx, bz) = d['a'], d['b']
        dx, dz = bx - ax, bz - az
        l = math.hypot(dx, dz)
        s, t = ((x - ax) * dx + (z - az) * dz) / l, abs((x - ax) * dz - (z - az) * dx) / l
        if 0 <= s <= l and t <= d['w'] / 2 + 0.35:
            return True
    return False


o = H['outline']
for p, q in [*zip(o, o[1:] + o[:1]), *H['walls']]:
    mx, mz = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
    if en_puente(mx, mz) or any(dentro(mx, mz, k['poly']) for k in H['pits']):
        continue
    L = math.dist(p, q)
    n = max(1, round(L / 0.4))
    ry = -math.atan2(q[1] - p[1], q[0] - p[0])
    for i in range(n):
        t = (i + 0.5) / n
        x, z = p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t
        ex = 0.1 if n == 1 else 0
        caja(x, alto(x, z), z, L / n + ex, 0.26, 0.25, muro, ry)
        caja(x, alto(x, z) + 0.26, z, L / n + ex - 0.015, 0.11, 0.3, remate, ry)
# vórtices
for (x, z), c, c2 in ((H['portals'][0]['a'], 0x9A6BFF, 0x7A5CFF), ((1.0, -14.8), 0x3FCFFF, 0xE95BD9)):
    m = bpy.data.materials.new('vortice')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    co, ma = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeMapping')
    w = nt.nodes.new('ShaderNodeTexGradient')
    w.gradient_type = 'SPHERICAL'
    r = nt.nodes.new('ShaderNodeValToRGB')
    e, s = nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeOutputMaterial')
    r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (*s2l(c), 1), (0.01, 0.005, 0.03, 1)
    k = r.color_ramp.elements.new(0.45)
    k.color = (*s2l(c2), 1)
    nt.links.new(co.outputs['Object'], w.inputs[0])
    nt.links.new(w.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], s.inputs[0])
    y = alto(x, z)
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1, fill_type='NGON', location=B(x, y + 1, z), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.scale = (0.70, 1.02, 1)
    bpy.context.object.data.materials.append(m)
    li = bpy.data.lights.new('l', 'POINT')
    li.energy, li.color, li.shadow_soft_size = 45, s2l(c), 0.3
    ob = bpy.data.objects.new('l', li)
    ob.location = B(x, y + 0.9, z + 0.55)
    sc.collection.objects.link(ob)
# llamas
for x, y, z, e, c in FUEGOS:
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.2 * e * 1.5, depth=0.8 * e, location=B(x, y + 0.36 * e, z))
    bpy.context.object.data.materials.append(mat('fuego', int(c[1:], 16), 2.2, 0.8))
# cubos, bumper, copa, bandera, bola
for q in H['movers']:
    y = alto(q['x'], q['z'])
    caja(q['x'], y, q['z'], q['w'], 0.42, q['d'], muro)
    caja(q['x'], y + 0.421, q['z'], q['w'] * 0.6, 0.004, q['d'] * 0.6, mat('rosa', 0xFF7FA6, 1.0))
for q in H['bumpers']:
    bpy.ops.mesh.primitive_cylinder_add(radius=q['r'], depth=0.4, location=B(q['x'], alto(q['x'], q['z']) + 0.2, q['z']))
    bpy.context.object.data.materials.append(muro)
for q in H['sand']:
    caja(q['x'], alto(q['x'], q['z']) + 0.004, q['z'], q['w'], 0.004, q['d'], mat('musgo', 0x3D5630))
hx, hz = H['cup']
hy = alto(hx + 0.24, hz)
bpy.ops.mesh.primitive_cylinder_add(radius=0.24, depth=0.4, location=B(hx, hy - 0.21, hz))
bpy.context.object.data.materials.append(mat('copa', 0x101010))
caja(hx, hy, hz, 0.044, 1.7, 0.044, mat('palo', 0xE8E8E8))
caja(hx + 0.3, hy + 1.35, hz, 0.55, 0.34, 0.01, mat('tela', 0xB3202C))
bola = mat('bola', 0xFFFFFF, 0.15)


def pon_bola(x, z):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.13, location=B(x, alto(x, z) + 0.13, z))
    bpy.context.object.data.materials.append(bola)


pon_bola(*H['tee'])

# hojas como las pinta evenLeaves: la misma normal por delante y por detrás
for m in bpy.data.materials:
    if m.name.startswith('runas_leaf'):
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        geo, luz, mul, ad, sg, esc = (nt.nodes.new(n) for n in ('ShaderNodeNewGeometry', 'ShaderNodeVectorMath', 'ShaderNodeMath', 'ShaderNodeMath', 'ShaderNodeMath', 'ShaderNodeVectorMath'))
        luz.operation, esc.operation, mul.operation, ad.operation, sg.operation = 'DOT_PRODUCT', 'SCALE', 'MULTIPLY', 'MULTIPLY_ADD', 'MULTIPLY_ADD'
        sg.inputs[1].default_value, sg.inputs[2].default_value = -2, 1
        luz.inputs[1].default_value = B(-0.42, 0.78, -0.5).normalized()
        ad.inputs[1].default_value, ad.inputs[2].default_value = 0.45, 0.55
        nt.links.new(geo.outputs['Backfacing'], sg.inputs[0])
        nt.links.new(geo.outputs['Normal'], luz.inputs[0])
        nt.links.new(luz.outputs['Value'], mul.inputs[0])
        nt.links.new(sg.outputs[0], mul.inputs[1])
        nt.links.new(mul.outputs[0], ad.inputs[0])
        nt.links.new(b.inputs['Base Color'].links[0].from_socket, b.inputs['Emission Color'])
        nt.links.new(ad.outputs[0], b.inputs['Emission Strength'])
        b.inputs['Base Color'].default_value = (0, 0, 0, 1)
        nt.links.remove(b.inputs['Base Color'].links[0])

# manto de niebla: láminas con ruido, más ralas junto a la pista
if not a.baja:
    for k in range(3):
        m = bpy.data.materials.new('niebla')
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (0, 0, 0, 1)
        b.inputs['Emission Color'].default_value = (*s2l(0x6F8A87), 1)
        b.inputs['Emission Strength'].default_value = 0.8
        co, no, r = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeTexNoise'), nt.nodes.new('ShaderNodeMapRange')
        no.inputs['Scale'].default_value = 0.13
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = 0.35, 0.7
        g, r2, x = nt.nodes.new('ShaderNodeVectorMath'), nt.nodes.new('ShaderNodeMapRange'), nt.nodes.new('ShaderNodeMath')
        g.operation, x.operation = 'LENGTH', 'MULTIPLY'
        r2.inputs['From Min'].default_value, r2.inputs['From Max'].default_value = 9, 29
        r2.inputs['To Min'].default_value, r2.inputs['To Max'].default_value = 0.34 * 0.56, 0.56
        nt.links.new(co.outputs['Object'], no.inputs[0])
        nt.links.new(no.outputs[0], r.inputs[0])
        nt.links.new(co.outputs['Object'], g.inputs[0])
        nt.links.new(g.outputs['Value'], r2.inputs[0])
        nt.links.new(r.outputs[0], x.inputs[0])
        nt.links.new(r2.outputs[0], x.inputs[1])
        nt.links.new(x.outputs[0], b.inputs['Alpha'])
        obj('niebla', [(-95, -1.5 - 0.15 * k, 95), (95, -1.5 - 0.15 * k, 95), (95, -1.5 - 0.15 * k, -95), (-95, -1.5 - 0.15 * k, -95)], [(0, 1, 2, 3)], m)

# las siluetas del fondo solo se ven desde dentro (Cycles no descarta los reversos)
for m in bpy.data.materials:
    if m.name.startswith('runas_fondo'):
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        geo, r = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeMath')
        r.operation, r.use_clamp = 'SUBTRACT', True
        nt.links.new(b.inputs['Alpha'].links[0].from_socket, r.inputs[0])
        nt.links.new(geo.outputs['Backfacing'], r.inputs[1])
        nt.links.new(r.outputs[0], b.inputs['Alpha'])

# niebla lineal del tema (42 a 230 m, #7c9492) en todos los materiales
for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    nt = m.node_tree
    out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
    if not out or not out.inputs[0].links:
        continue
    src = out.inputs[0].links[0].from_socket
    cd, mr, em, mx = nt.nodes.new('ShaderNodeCameraData'), nt.nodes.new('ShaderNodeMapRange'), nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeMixShader')
    mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 42, 230
    em.inputs[0].default_value = (*s2l(0x7C9492), 1)
    alfa = next((n.inputs['Alpha'] for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    fin = em.outputs[0]
    if alfa and alfa.links:
        tr, m2 = nt.nodes.new('ShaderNodeBsdfTransparent'), nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(alfa.links[0].from_socket, m2.inputs[0])
        nt.links.new(tr.outputs[0], m2.inputs[1])
        nt.links.new(em.outputs[0], m2.inputs[2])
        fin = m2.outputs[0]
    nt.links.new(cd.outputs['View Distance'], mr.inputs[0])
    nt.links.new(mr.outputs[0], mx.inputs[0])
    nt.links.new(src, mx.inputs[1])
    nt.links.new(fin, mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])


def lampara(c, w, hacia, ang=0.01):
    li = bpy.data.lights.new('sol', 'SUN')
    li.energy, li.color, li.angle = w, s2l(c), ang
    o = bpy.data.objects.new('sol', li)
    sc.collection.objects.link(o)
    o.rotation_euler = B(*hacia).to_track_quat('Z', 'Y').to_euler()


lampara(0xD3E0F4, 1.95, (-0.42, 0.78, -0.5), 0.03)
lampara(0x9CC8BD, 0.6, (6, 7, 12), 0.4)
w = bpy.data.worlds.new('w')
sc.world = w
w.use_nodes = True
nt = w.node_tree
bg = nt.nodes['Background']
bg.inputs[0].default_value = (*s2l(0x8AA09E), 1)
lp, bg2, mx = nt.nodes.new('ShaderNodeLightPath'), nt.nodes.new('ShaderNodeBackground'), nt.nodes.new('ShaderNodeMixShader')
bg.inputs[1].default_value = 0.62
bg2.inputs[0].default_value = (*s2l(0x7C9492), 1)
nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs[0])
nt.links.new(bg.outputs[0], mx.inputs[1])
nt.links.new(bg2.outputs[0], mx.inputs[2])
nt.links.new(mx.outputs[0], nt.nodes['World Output'].inputs[0])

bpy.ops.preferences.addon_enable(module='cycles')
sc.render.engine = 'CYCLES'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'OPTIX'
    pr.get_devices()
    for q in pr.devices:
        q.use = q.type == 'OPTIX'
    sc.cycles.device = 'GPU'
except Exception as e:  # noqa: BLE001
    print('sin GPU:', e)
sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces, sc.cycles.transparent_max_bounces = a.muestras, True, 3, 40
sc.render.resolution_x, sc.render.resolution_y = (int(v) for v in a.res.split('x'))
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = 0.45
cam = bpy.data.cameras.new('cam')
co = bpy.data.objects.new('cam', cam)
sc.collection.objects.link(co)
sc.camera = co
cam.clip_start, cam.clip_end, cam.sensor_fit = 0.05, 400, 'VERTICAL'


def juego(x, z, hx_, hz_):
    """Cámara de juego en apaisado: 3,5 m detrás de la bola y 1,6 m arriba, mirando 2,2 m por delante."""
    y, d = alto(x, z), Vector((hx_ - x, hz_ - z)).normalized()
    return (x - d.x * 3.5, y + 1.6, z - d.y * 3.5), (x + d.x * 2.2, y + 0.15, z + d.y * 2.2), 55


tx, tz = H['tee']
yaw = H['aimYaw']
bolas = {'portal': (11.0, 7.6), 'plaza': (1.0, -3.4), 'salida_b': (1.0, -14.1), 'oeste': (-11, 7.2), 'este': (13.0, 6.0), 'terraza': (-8.0, -12.0), 'puente_e': (9.2, -12.0)}
vistas = {
    'cenital': ((0, 42, 7.0), (0, 0, -0.6), 44), 'isometrica': ((-15.5, 20, 27.5), (0.2, -0.6, -0.4), 44), 'alzado': ((-1, 7.5, 40), (0, -0.4, 0), 33),
    'tee': juego(tx, tz, tx + math.sin(yaw), tz - math.cos(yaw)), 'portal': juego(11, 7.6, 11, 3.4), 'plaza': juego(1, -3.4, 0.1, 0.8),
    'salida_b': juego(1, -14.1, 1, -9), 'oeste': juego(-11, 7.2, -11, 0), 'este': juego(13.0, 6.0, 12.4, 0), 'terraza': juego(-8, -12, 1, -12), 'puente_e': juego(9.2, -12, 1, -11.9),
    'bajo': ((-6, -0.6, 9.0 - 2.6), (5, -0.6, -4), 60), 'general': ((14, 17, 26), (0, 0, -1), 44), 'arco': ((9.6, 1.9, 9.2), (11, 1.1, 3.4), 40), 'dintel': ((1, 2.6, -1), (-6, 1.4, -8.6), 55), 'puerta': ((-6, 3.5, -13.5), (-6.5, 2.0, -21), 50), 'figura': ((11, 4.0, -9.5), (17.6, 2.6, -18), 40),
}
for n in (a.vistas.split(',') if a.vistas else vistas):
    pos, mira, fov = vistas[n]
    if n in bolas and n != 'tee':
        pon_bola(*bolas[n])
    p, q = B(*pos), B(*mira)
    co.location = p
    co.rotation_euler = (q - p).to_track_quat('-Z', 'Y').to_euler()
    cam.angle = math.radians(fov)
    sc.render.filepath = os.path.join(a.out, n + '.png')
    bpy.ops.render.render(write_still=True)
    print('render', sc.render.filepath)
