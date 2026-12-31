"""Hoja de renders de las piezas de la tumba y comprobación de sus mallas.

    python ver_piezas.py carpeta [cobra,chacal,...] [--detras | --frente | --arriba] [--tex]
   texturas en carpeta/tex, un .png por pieza y hoja.png
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.dont_write_bytecode = True
import piezas as Z  # noqa: E402

# nombre -> (función, argumentos, tope de triángulos)
HOJA = dict(cobra=('cobra', (), 9000), chacal=('chacal', (), 5000), sarcofago=('sarcofago', (), 6000), columna=('columna', (3.0, .28), 1200), monton=('monton_oro', (1.0, 1), 3000),
            monton_grande=('monton_oro', (1.6, 2), 3000), cofre=('cofre', (True,), 1000), cofre_cerrado=('cofre', (False,), 1000), vasija=('vasija', (), 800), escarabajo=('escarabajo_alado', (2.0,), 2600),
            brasero=('brasero', (), 1200), brasero_bajo=('brasero', (True,), 1200), palmera=('palmera', (4.0, 1), 1500), friso0=('friso', (4.0, 1.0, 0), 400), friso1=('friso', (3.0, 1.0, 1), 400),
            friso2=('friso', (3.0, 1.0, 2), 400), roca=('roca', (.8, 1), 200), cascote=('cascote', (1,), 200))


def revisa(L, q=1e-4):
    """Aristas sin pareja (malla abierta), caras al revés y volumen."""
    mal = []
    for g in L:
        assert g['tipo'] in Z.TIPOS and all(np.isfinite(g[k]).all() for k in ('p', 'n', 'uv', 'c')) and g['t'].max() < len(g['p'])
        P, T, _ = Z.suelda(g['p'], g['t'], q); T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
        n = len(P); E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
        ida, a = np.unique(E[:, 0] * n + E[:, 1], return_counts=True); d = dict(zip(ida.tolist(), a.tolist()))
        abiertas = sum(d.get((e % n) * n + e // n, 0) != c for e, c in d.items())
        q3 = g['p'][g['t']]; F = np.cross(q3[:, 1] - q3[:, 0], q3[:, 2] - q3[:, 0]); reves = int((np.einsum('ij,ij->i', F, g['n'][g['t']].mean(1)) < -1e-9).sum())
        if abiertas or reves or Z.volumen(g['p'], g['t']) <= 0:
            mal.append(f"{g['tipo']}: {abiertas} aristas abiertas, {reves} caras al revés")
    return mal


def mide():
    fallos = 0
    for k, (f, a, tope) in HOJA.items():
        L = getattr(Z, f)(*a); P = np.concatenate([g['p'] for g in L]); t = sum(len(g['t']) for g in L); mal = revisa(L)
        if abs(P[:, 1].min()) > .021 and not k.startswith('monton'):
            mal.append(f'base en y={P[:, 1].min():.3f}')
        if k == 'cobra' and ((np.abs(P[:, 0]) < .449) & (P[:, 1] < 1.0) & (P[:, 2] > -.8)).any():
            mal.append('algo invade la boca')
        if t > tope:
            mal.append(f'pasa de {tope} triángulos')
        fallos += len(mal); kb = sum(g['p'].size * 4 + g['n'].size * 4 + g['uv'].size * 4 + len(g['p']) * 4 + g['t'].size * 2 for g in L) / 1024
        print(f"{k:14}{t:6} tri {sum(len(g['p']) for g in L):6} vert {kb:5.0f} KB  {'x'.join(f'{v:.2f}' for v in np.ptp(P, axis=0))}  {'; '.join(mal) or 'bien'}")
    return fallos


def render(out, cuales, detras):
    import bpy
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; tex = out / 'tex'; MATS = {}
    for t in Z.TIPOS:
        m = bpy.data.materials.new(t); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; m.use_backface_culling = True
        col = nt.nodes.new('ShaderNodeVertexColor'); col.layer_name = 'Col'; sal = col.outputs['Color']; b.inputs['Roughness'].default_value = dict(oro=.32, ebano=.4, lapis=.35, turquesa=.45).get(t, .8)
        b.inputs['Metallic'].default_value = .55 if t == 'oro' else 0
        if (tex / f'{t}.png').exists():
            im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(str(tex / f'{t}.png')); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
            nt.links.new(im.outputs['Color'], mx.inputs[6]); nt.links.new(sal, mx.inputs[7]); sal = mx.outputs[2]
        nt.links.new(sal, b.inputs['Base Color'])
        if t == 'luz':
            nt.links.new(sal, b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 2
        MATS[t] = m
    S.render.engine = 'BLENDER_EEVEE'; S.eevee.taa_render_samples = 12; S.render.resolution_x, S.render.resolution_y = 640, 560; S.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (.5, .52, .58, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = .75
    for e, d in ((2.6, (-.55, .75, .9)), (.7, (.9, -.1, .5))):
        l = bpy.data.lights.new('l', 'SUN'); l.energy = e; l.angle = .1; o = bpy.data.objects.new('l', l); S.collection.objects.link(o); o.rotation_euler = Vector((d[0], -d[2] * (1), d[1])).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; cam.data.angle = .6
    for k in cuales:
        f, a, _ = HOJA[k]; L = getattr(Z, f)(*a); obs = []
        for g in L:
            p, n, t = g['p'], g['n'], g['t']; me = bpy.data.meshes.new(k); me.from_pydata(np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1).tolist(), [], t.tolist())
            me.uv_layers.new(name='UVMap').data.foreach_set('uv', g['uv'][t.reshape(-1)].astype(np.float32).ravel())
            at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.c_[g['c'], np.ones(len(p))].astype(np.float32).ravel())
            me.polygons.foreach_set('use_smooth', np.ones(len(t), bool)); me.normals_split_custom_set_from_vertices(np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1).tolist())
            me.materials.append(MATS[g['tipo']]); o = bpy.data.objects.new(k, me); S.collection.objects.link(o); obs.append(o)
        P = np.concatenate([g['p'] for g in L]); lo, hi = P.min(0), P.max(0); c = (lo + hi) / 2; r = np.linalg.norm(hi - lo) / 2
        d = np.array((.12, .15, 1.0) if k.startswith(('friso', 'escar')) else (.62, .5, 1.0)); d = d * (-1, 1, -1) if detras == 'detras' else np.array((.05, .35, 1.0)) if detras == 'frente' else np.array((0, 1.0, .35)) if detras == 'arriba' else d; d = d / np.linalg.norm(d); q = c + d * r / .335 * (1.12 if k in ('chacal', 'columna') else 1)
        cam.location = (q[0], -q[2], q[1]); cam.rotation_euler = Vector((-d[0], d[2], -d[1])).to_track_quat('-Z', 'Y').to_euler()
        S.render.filepath = str(out / f'{k}.png'); bpy.ops.render.render(write_still=True)
        for o in obs:
            bpy.data.objects.remove(o)


if __name__ == '__main__':
    if '--' in sys.argv:                                                    # ya dentro de Blender
        a = json.loads(sys.argv[sys.argv.index('--') + 1]); render(Path(a['out']), a['k'], a['detras']); sys.exit()
    t0 = time.time(); fallos = mide(); out = Path(sys.argv[1]).resolve(); arg = [a for a in sys.argv[2:] if not a.startswith('--')]
    if not (out / 'tex' / 'friso.png').exists() or '--tex' in sys.argv:
        import texturas
        texturas.genera(out / 'tex')
    cuales = arg[0].split(',') if arg else list(HOJA)
    bl = os.environ.get('BLENDER', r'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe')
    r = subprocess.run([bl, '-b', '--factory-startup', '--python-exit-code', '1', '-P', str(HERE / 'ver_piezas.py'), '--', json.dumps(dict(out=str(out), k=cuales, detras=next((v for v in ('detras', 'frente', 'arriba') if '--' + v in sys.argv), '')))], capture_output=True, text=True, errors='replace')
    if r.returncode:
        sys.exit(r.stdout[-3000:] + r.stderr[-3000:])
    from PIL import Image
    n = min(len(cuales), 4 if len(cuales) > 4 else 2); im = Image.new('RGB', (640 * n, 560 * -(-len(cuales) // n)))
    for i, k in enumerate(cuales):
        im.paste(Image.open(out / f'{k}.png').convert('RGB'), (640 * (i % n), 560 * (i // n)))
    im.save(out / 'hoja.png'); print(f"{out / 'hoja.png'} en {time.time() - t0:.0f} s; {fallos} fallos")
