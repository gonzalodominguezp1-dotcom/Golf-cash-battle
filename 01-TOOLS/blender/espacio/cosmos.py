"""El cosmos del hoyo 22 «La Estación Orbital»: todo lo lejano que rodea a la plataforma.

Se importa desde build_espacio.py:

    import cosmos
    info = cosmos.build_cosmos(collection=coll, seed=22)
    info['sun_dir']        # Vector de Blender HACIA el sol (unitario)
    info['sun_dir_game']   # la misma dirección en coordenadas del juego (x, y arriba, z)

Contenido (cada pieza en su nodo, con prefijos que lee el motor):
- cielo: cúpula invertida con Vía Láctea, polvo y nebulosas horneadas (`nofog_nocast_sky_dome`) y estrellas de verdad
  como triángulos diminutos que brillan con una paleta (`nofog_nocast_sky_stars`, `nofog_nocast_sky_bright`).
- el Sol: un solo plano mirando al centro con disco + corona en una textura (`nofog_nocast_sun`).
- la Tierra: esfera con textura horneada (océanos con brillo, continentes inventados, desiertos, bosques, hielo,
  luces de ciudades en emisión), que gira despacio (`nofog_nocast_anim_orbit_earth`), nubes en otra capa que giran
  algo más rápido (`nofog_nocast_anim_orbit_earth_clouds`) y atmósfera azul en una cáscara quieta con el brillo del
  borde horneado tal como se ve desde la pista (`nofog_nocast_earth_atmo`).
- satélites y un anillo orbital: hijos de pivotes `nofog_nocast_anim_orbit_sat*` en el centro de la Tierra; la
  inclinación de cada órbita la da un empty padre quieto (`nofog_sat*_tilt`), así el pivote gira con rotación limpia.
- gigante anillado y planeta tipo Neptuno: quietos, con la luz del sol HORNEADA en la emisión (sombra del planeta
  sobre los anillos incluida): no dependen de las luces ni del reflejo del motor.
- cinturón de asteroides alrededor de la estación (radio 70-280 m): pocas mallas base enlazadas, en dos pivotes
  `nocast_anim_orbit_belt*`; algunas rocas además dan vueltas sobre sí mismas (`nocast_anim_orbit_rock*`).

Convención de animación (agente MOTOR): `anim_orbit*` gira alrededor de su eje Z local de Blender con `orbit_speed`
(rad/s, propiedad personalizada). Exporta con export_extras=True.
Ejes: Blender (x, y, z) -> juego (x, z, -y) (la altura del juego es la Z de Blender).
"""
import math
import os
import random
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

# Dirección HACIA el sol en Blender. Coincide con el `sunDir` del tema `space` del agente HOYO
# (juego [-0.6, 0.45, -0.35]): a la izquierda, algo por delante del tee y a ~33° de altura.
SUN_DIR = Vector((-0.6, 0.35, 0.45)).normalized()

# radios y distancias (m). Todo dentro de ~1500 m del centro de la pista.
SKY_R = 1500.0
STAR_R = 1440.0
SUN_D = 1380.0
EARTH_D, EARTH_R = 950.0, 470.0
SATURN_D, SATURN_R = 1230.0, 100.0
NEPTUNE_D, NEPTUNE_R = 1290.0, 60.0

STATS = {}
_TMP = None


# ---------------------------------------------------------------- utilidades
def to_game(v):
    """Blender (x, y, z) -> juego (x, y arriba, z)."""
    return (round(v.x, 4), round(v.z, 4), round(-v.y, 4))


def sky_dir(az, el):
    """Dirección por acimut (grados, desde +Y de Blender hacia +X: delante de la cámara de salida y a su derecha)
    y elevación (grados)."""
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


def _basis(n):
    """Dos vectores perpendiculares a n (unitarios)."""
    n = n.normalized()
    ref = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
    a = n.cross(ref).normalized()
    b = n.cross(a).normalized()
    return a, b


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def lin2srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def srgb2lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4))


def C(*rgb):
    """Color sRGB (0..1) -> array."""
    return np.array(rgb, dtype=np.float64)


def lerp(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) else t
    return a + (b - a) * t


# ---------------------------------------------------------------- ruido (numpy, sin dependencias)
def _hash3(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 1103515245 + seed * 2654435761) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return h.astype(np.float64) / 4294967295.0


def vnoise(p, seed=0, period=None):
    """Ruido de valor 3D suave (-1..1). p: (N, 3). period: repetición en x e y (texturas que enlosan)."""
    pf = np.floor(p)
    i = pf.astype(np.int64)
    f = p - pf
    u = f * f * f * (f * (f * 6 - 15) + 10)
    out = np.zeros(len(p))
    for dx in (0, 1):
        wx = u[:, 0] if dx else 1 - u[:, 0]
        ix = i[:, 0] + dx
        if period:
            ix = ix % period
        for dy in (0, 1):
            wy = u[:, 1] if dy else 1 - u[:, 1]
            iy = i[:, 1] + dy
            if period:
                iy = iy % period
            for dz in (0, 1):
                wz = u[:, 2] if dz else 1 - u[:, 2]
                out += wx * wy * wz * _hash3(ix, iy, i[:, 2] + dz, seed)
    return out * 2 - 1


_ROTS = {}


def _rot(k):
    if k not in _ROTS:
        r = np.random.default_rng(1000 + k)
        q, _ = np.linalg.qr(r.normal(size=(3, 3)))
        _ROTS[k] = q
    return _ROTS[k]


def fbm(p, octaves=5, lac=2.0, gain=0.5, seed=0, ridged=False):
    """fBm con cada octava girada (sin artefactos de rejilla). -1..1 aprox."""
    s = np.zeros(len(p))
    a, norm = 1.0, 0.0
    q = p.copy()
    for o in range(octaves):
        n = vnoise(q @ _rot(seed * 13 + o) + 17.3 * o, seed + o * 31)
        if ridged:
            n = 1 - 2 * np.abs(n)
        s += a * n
        norm += a
        a *= gain
        q = q * lac
    return s / norm


def fbm2_tile(w, h, freq, octaves=5, seed=0):
    """fBm 2D que enlosa (para texturas que se repiten). Devuelve (h, w)."""
    ys, xs = np.mgrid[0:h, 0:w]
    out = np.zeros((h, w))
    a, norm = 1.0, 0.0
    for o in range(octaves):
        f = freq * (2 ** o)
        p = np.stack([xs.ravel() / w * f, ys.ravel() / h * f, np.full(w * h, 3.7 * o)], 1)
        out += a * vnoise(p, seed + o, period=int(f)).reshape(h, w)
        norm += a
        a *= 0.5
    return out / norm


def sphere_dirs(w, h):
    """Direcciones unitarias de cada píxel de una textura equirectangular (fila 0 = norte, +Z). (h*w, 3)."""
    lon = (np.arange(w) + 0.5) / w * 2 * np.pi
    lat = np.pi / 2 - (np.arange(h) + 0.5) / h * np.pi
    LON, LAT = np.meshgrid(lon, lat)
    p = np.stack([np.cos(LAT) * np.cos(LON), np.cos(LAT) * np.sin(LON), np.sin(LAT)], -1)
    return p.reshape(-1, 3), LAT.ravel()


# ---------------------------------------------------------------- imágenes
def make_image(name, arr, fmt='JPEG', quality=86, srgb=True):
    """arr: (alto, ancho, 3|4) en 0..1 (sRGB), fila 0 ARRIBA. Se guarda (JPEG o PNG) y se empaqueta."""
    arr = np.clip(np.asarray(arr, dtype=np.float64), 0, 1)
    h, w = arr.shape[:2]
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones((h, w, 1))], 2)
    tmp = bpy.data.images.new(name + '_tmp', w, h, alpha=(fmt == 'PNG'))
    tmp.pixels.foreach_set(np.flipud(arr).astype(np.float32).ravel())
    ext = 'jpg' if fmt == 'JPEG' else 'png'
    path = os.path.join(_TMP, f'{name}.{ext}')
    scn = bpy.context.scene
    old_q = scn.render.image_settings.quality
    scn.render.image_settings.quality = quality
    tmp.filepath_raw = path
    tmp.file_format = fmt
    tmp.save()
    scn.render.image_settings.quality = old_q
    bpy.data.images.remove(tmp)
    img = bpy.data.images.load(path)
    img.name = name
    if not srgb:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


# ---------------------------------------------------------------- materiales (Principled, compatibles con glTF)
def _bsdf(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    return m, nt, nt.nodes.get('Principled BSDF')


def _tex(nt, img, closest=False):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    if closest:
        t.interpolation = 'Closest'
    return t


def _blend(m):
    if hasattr(m, 'surface_render_method'):
        m.surface_render_method = 'BLENDED'
    if hasattr(m, 'blend_method'):
        try:
            m.blend_method = 'BLEND'
        except Exception:
            pass


def mat_glow(name, img, strength=1.0, alpha=False, double=False, closest=False):
    """Solo brilla con su textura (sin color base): cielo, sol, atmósfera, planetas con la luz horneada."""
    m, nt, b = _bsdf(name)
    t = _tex(nt, img, closest)
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = strength
    b.inputs['Roughness'].default_value = 1.0
    b.inputs['Specular IOR Level'].default_value = 0.0
    if alpha:
        nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
        _blend(m)
    m.use_backface_culling = not double
    return m


def mat_lit(name, img=None, color=(0.8, 0.8, 0.8), rough=0.7, metal=0.0, alpha=False, double=False,
            rough_img=None, emit_img=None, emit_strength=1.0):
    """Material iluminado por el sol del motor (lo que se mueve: Tierra, nubes, satélites, rocas)."""
    m, nt, b = _bsdf(name)
    if img is not None:
        t = _tex(nt, img)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if alpha:
            nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    else:
        b.inputs['Base Color'].default_value = tuple(srgb2lin(color)) + (1,)
    if alpha:
        _blend(m)
    if rough_img is not None:
        t = _tex(nt, rough_img)
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    else:
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
    if emit_img is not None:
        t = _tex(nt, emit_img)
        nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = emit_strength
    m.use_backface_culling = not double
    return m


# ---------------------------------------------------------------- mallas
class Geo:
    """Acumula caras con UV y material (índice) y crea un objeto."""

    def __init__(self):
        self.v, self.f, self.uv, self.mi = [], [], [], []

    def add(self, verts, faces, uvs, mat=0, M=None):
        """verts: lista de (x,y,z); faces: índices locales; uvs: por cara, lista de (u,v) por esquina."""
        o = len(self.v)
        if M is not None:
            verts = [M @ Vector(p) for p in verts]
        self.v.extend(tuple(p) for p in verts)
        for fc, uv in zip(faces, uvs):
            self.f.append(tuple(i + o for i in fc))
            self.uv.append(uv)
            self.mi.append(mat)

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def build(self, name, mats, coll, parent=None, loc=(0, 0, 0), normals=None, smooth=True):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        uvl = me.uv_layers.new(name='UVMap')
        k = 0
        for poly, uv in zip(me.polygons, self.uv):
            for li in poly.loop_indices:
                uvl.data[li].uv = uv[li - poly.loop_start]
            k += 1
        for m in mats:
            me.materials.append(m)
        mi = np.array(self.mi, dtype=np.int32)
        me.polygons.foreach_set('material_index', mi)
        me.polygons.foreach_set('use_smooth', np.full(len(self.f), smooth, dtype=bool))
        if normals is not None:
            me.normals_split_custom_set_from_vertices([tuple(n) for n in normals])
        me.update()
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        ob.location = loc
        if parent is not None:
            ob.parent = parent
        STATS[name] = self.tris()
        return ob


def empty(name, coll, loc=(0, 0, 0), parent=None, rot=None, size=10.0):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = size
    coll.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    ob.location = loc
    if rot is not None:
        ob.rotation_mode = 'QUATERNION'
        ob.rotation_quaternion = rot
    return ob


def orbit(ob, speed):
    ob['orbit_speed'] = float(speed)
    return ob


def uv_sphere(r, nu, nv, inward=False, keep=None):
    """Esfera UV con costura duplicada (u = longitud, v = latitud) y normales radiales.
    keep(p) -> bool por cara (centro) para quedarse solo con una parte. Devuelve (Geo, normales)."""
    g = Geo()
    verts, uvs, nrm = [], [], []
    for j in range(nv + 1):
        lat = math.pi / 2 - math.pi * j / nv
        for i in range(nu + 1):
            lon = 2 * math.pi * i / nu
            n = Vector((math.cos(lat) * math.cos(lon), math.cos(lat) * math.sin(lon), math.sin(lat)))
            verts.append(tuple(n * r))
            nrm.append(-n if inward else n)
            u = i / nu
            if j in (0, nv):
                u = (i + 0.5) / nu
            uvs.append((u, 1 - j / nv))
    faces = []
    W = nu + 1
    for j in range(nv):
        for i in range(nu):
            a, b, c, d = j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i
            if j == 0:
                fc = (a, d, c)
            elif j == nv - 1:
                fc = (a, d, b)
            else:
                fc = (a, d, c, b)
            if inward:
                fc = fc[::-1]
            if keep is not None:
                cen = sum((Vector(verts[x]) for x in fc), Vector()) / len(fc)
                if not keep(cen):
                    continue
            faces.append(fc)
    # se quitan los vértices sin uso (si keep recorta)
    used = sorted({x for fc in faces for x in fc})
    remap = {o: n for n, o in enumerate(used)}
    g.v = [verts[o] for o in used]
    g.f = [tuple(remap[x] for x in fc) for fc in faces]
    g.uv = [[uvs[x] for x in fc] for fc in faces]
    g.mi = [0] * len(faces)
    return g, [nrm[o] for o in used]


def _check_outward(g, center=Vector()):
    """Orienta las caras hacia fuera de `center` (comprueba la primera cara útil)."""
    for fc in g.f:
        p = [Vector(g.v[i]) for i in fc]
        n = (p[1] - p[0]).cross(p[2] - p[0])
        if n.length > 1e-9:
            cen = sum(p, Vector()) / len(p)
            return n.dot(cen - center) > 0
    return True


# ---------- piezas sueltas para satélites (en coordenadas locales, con UV)
def box(g, sx, sy, sz, mat=0, M=None, uvrep=(1, 1), center=(0, 0, 0)):
    """Caja de medidas sx, sy, sz con UV 0..uvrep en cada cara (repite la textura)."""
    cx, cy, cz = center
    x0, x1, y0, y1, z0, z1 = cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2, cz - sz / 2, cz + sz / 2
    P = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ru, rv = uvrep
    for fc in F:
        g.add([P[i] for i in fc], [(0, 1, 2, 3)], [[(0, 0), (ru, 0), (ru, rv), (0, rv)]], mat, M)


def panel(g, sx, sy, th, mat_cells, mat_back, M=None, cells=(1, 1)):
    """Panel solar: cara de arriba y de abajo con la textura de celdas (repetida cells), cantos oscuros."""
    x0, x1, y0, y1, z0, z1 = -sx / 2, sx / 2, -sy / 2, sy / 2, -th / 2, th / 2
    cu, cv = cells
    g.add([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], [(0, 1, 2, 3)], [[(0, 0), (cu, 0), (cu, cv), (0, cv)]], mat_cells, M)
    g.add([(x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0)], [(0, 1, 2, 3)], [[(0, 0), (0, cv), (cu, cv), (cu, 0)]], mat_cells, M)
    P = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    for fc in [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
        g.add([P[i] for i in fc], [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]], mat_back, M)


def cyl(g, r, h, n=12, mat=0, M=None, caps=True, uvrep=(1, 1), r2=None):
    """Cilindro (o tronco de cono si r2) a lo largo de Z, de 0 a h."""
    r2 = r if r2 is None else r2
    ru, rv = uvrep
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        p = [(r * math.cos(a0), r * math.sin(a0), 0), (r * math.cos(a1), r * math.sin(a1), 0),
             (r2 * math.cos(a1), r2 * math.sin(a1), h), (r2 * math.cos(a0), r2 * math.sin(a0), h)]
        g.add(p, [(0, 1, 2, 3)], [[(ru * i / n, 0), (ru * (i + 1) / n, 0), (ru * (i + 1) / n, rv), (ru * i / n, rv)]], mat, M)
    if caps:
        top = [(r2 * math.cos(2 * math.pi * i / n), r2 * math.sin(2 * math.pi * i / n), h) for i in range(n)]
        bot = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), 0) for i in range(n)][::-1]
        cuv = [(0.5 + 0.5 * math.cos(2 * math.pi * i / n), 0.5 + 0.5 * math.sin(2 * math.pi * i / n)) for i in range(n)]
        g.add(top, [tuple(range(n))], [cuv], mat, M)
        g.add(bot, [tuple(range(n))], [cuv[::-1]], mat, M)


def dish(g, r, depth, n=16, rings=4, mat=0, M=None, back_mat=None):
    """Antena parabólica abierta hacia +Z (cara cóncava y trasera)."""
    pts = []
    for k in range(rings + 1):
        t = k / rings
        pts.append((r * t, depth * t * t))
    for k in range(rings):
        (ra, za), (rb, zb) = pts[k], pts[k + 1]
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            q = [(ra * math.cos(a0), ra * math.sin(a0), za), (rb * math.cos(a0), rb * math.sin(a0), zb),
                 (rb * math.cos(a1), rb * math.sin(a1), zb), (ra * math.cos(a1), ra * math.sin(a1), za)]
            uv = [(0.5 + 0.5 * x / r, 0.5 + 0.5 * y / r) for x, y, _ in q]
            if k == 0:  # triángulo en el centro
                g.add([q[0], q[1], q[2]], [(0, 1, 2)], [uv[:3]], mat, M)
                g.add([q[0], q[2], q[1]], [(0, 1, 2)], [[uv[0], uv[2], uv[1]]], back_mat if back_mat is not None else mat, M)
            else:
                g.add(q, [(0, 1, 2, 3)], [uv], mat, M)
                g.add(q[::-1], [(0, 1, 2, 3)], [uv[::-1]], back_mat if back_mat is not None else mat, M)


def T(loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    """Matriz de transformación: posición, giro euler (grados XYZ) y escala."""
    from mathutils import Euler
    e = Euler([math.radians(a) for a in rot], 'XYZ')
    return Matrix.Translation(loc) @ e.to_matrix().to_4x4() @ Matrix.Scale(scale, 4)


# ================================================================ texturas horneadas
def _sky_base(seed, gal_n, gal_c, W, H):
    """Lo suave de la cúpula (fondo, Vía Láctea, nebulosas), sin estrellas. (H, W, 3), fila 0 = norte."""
    p, lat = sphere_dirs(W, H)
    gn = np.array(gal_n)
    gc = np.array(gal_c)
    d = p @ gn  # distancia al plano galáctico
    ang_c = np.arccos(np.clip(p @ gc, -1, 1))
    clump = 0.5 + 0.5 * fbm(p * 3.0, 6, seed=seed + 1)
    band = np.exp(-(d / 0.11) ** 2) * (0.55 + 0.75 * clump) + 0.35 * np.exp(-(d / 0.3) ** 2)
    bulge = np.exp(-(ang_c / 0.45) ** 2) * np.exp(-(d / 0.16) ** 2)
    dust = smoothstep(0.05, 0.45, fbm(p * 5.0 + 3.1, 6, seed=seed + 2)) * np.exp(-(d / 0.06) ** 2)
    glow = (band * 0.95 + bulge * 1.4) * (1 - 0.85 * dust)
    col = np.zeros((len(p), 3))
    col += C(0.010, 0.012, 0.026)  # fondo
    col += glow[:, None] * lerp(C(0.11, 0.13, 0.19), C(0.28, 0.22, 0.15), np.clip(bulge * 1.8, 0, 1))
    # nebulosas: manchas con forma de fBm dentro de un envoltorio gaussiano
    nebs = [((0.62, -0.48, 0.62), 0.42, C(0.55, 0.10, 0.32)), ((-0.25, 0.55, 0.80), 0.36, C(0.08, 0.40, 0.50)),
            ((-0.80, -0.30, 0.30), 0.32, C(0.35, 0.12, 0.55)), ((0.30, 0.85, -0.10), 0.30, C(0.55, 0.22, 0.10))]
    for k, (cdir, rad, nc) in enumerate(nebs):
        cd = np.array(cdir) / np.linalg.norm(cdir)
        a = np.arccos(np.clip(p @ cd, -1, 1))
        env = np.exp(-(a / rad) ** 2)
        sh = smoothstep(-0.1, 0.6, fbm(p * 4.0 + k * 7.7, 6, seed=seed + 10 + k))
        wisp = smoothstep(0.55, 0.95, fbm(p * 9.0 + k, 4, seed=seed + 20 + k, ridged=True))
        col += (env * (0.30 * sh + 0.22 * wisp * sh))[:, None] * nc
    return col.reshape(H, W, 3)


SKY_W, SKY_H = 4096, 2048  # 0,088 grados por píxel: estrellas de polvo finas (antes 2048 x 1024)
SKY_Q = 95                 # casi sin pérdida aquí: build_espacio.pack_glb la codifica una vez a su calidad (JPEG_Q)


def tex_sky(seed, gal_n, gal_c, sun=None):
    """Cúpula 4096 x 2048: lo suave se calcula a 2048 y se dobla; a resolución plena van el grano fino y los carriles
    de polvo de la Vía Láctea y unas 65 000 estrellas de un píxel. Alrededor del Sol (sun, Blender) se oscurece: el
    fondo no suma claridad junto al disco."""
    W, H = SKY_W, SKY_H
    lo = _sky_base(seed, gal_n, gal_c, W // 2, H // 2)
    # doblar con interpolación bilineal (desplazamiento de medio píxel)
    up = np.repeat(np.repeat(lo, 2, 0), 2, 1)
    up = 0.5 * up + 0.25 * np.roll(up, 1, 1) + 0.25 * np.roll(up, -1, 1)
    up[1:-1] = 0.5 * up[1:-1] + 0.25 * up[:-2] + 0.25 * up[2:]
    col = up.reshape(-1, 3)
    p, lat = sphere_dirs(W, H)
    gn = np.array(gal_n)
    gc = np.array(gal_c)
    d = p @ gn
    rng = np.random.default_rng(seed)
    # detalle fino en la banda: grano de nubes estelares y carriles oscuros estrechos
    m = np.abs(d) < 0.3
    pm = p[m]
    env = np.exp(-(d[m] / 0.13) ** 2)
    grain = fbm(pm * 28.0, 4, seed=seed + 40)
    lanes = smoothstep(0.62, 0.92, fbm(pm * 16.0 + 5.3, 4, seed=seed + 41, ridged=True))
    k = 1.0 + env * (0.45 * grain - 0.35 * lanes)
    col[m] *= np.clip(k, 0.35, 1.6)[:, None]
    # polvo de estrellas de un píxel, ~65 000 (más denso en la banda y el bulbo); densidad por ángulo sólido (cos lat)
    bulge = np.exp(-(np.arccos(np.clip(p @ gc, -1, 1)) / 0.45) ** 2) * np.exp(-(d / 0.16) ** 2)
    dens = (0.007 + 0.04 * np.exp(-(d / 0.14) ** 2) + 0.03 * bulge) * np.cos(lat)
    hit = rng.random(len(p)) < dens
    br = rng.random(len(p)) ** 3.5 * 0.75 + 0.06
    tint = lerp(C(0.75, 0.85, 1.0), C(1.0, 0.85, 0.65), rng.random(len(p)))
    col += (hit * br)[:, None] * tint
    if sun is not None:
        ang = np.degrees(np.arccos(np.clip(p @ np.array(sun), -1, 1)))
        t = np.clip(ang / 28.0, 0, 1)
        col *= (0.35 + 0.65 * (t * t * (3 - 2 * t)))[:, None]
    img = np.clip(col, 0, 1)
    print('cúpula: %d estrellas de polvo' % int(hit.sum()))
    return make_image('cosmos_sky', img.reshape(H, W, 3), 'JPEG', SKY_Q)


def tex_palette():
    """Paleta de colores de estrella: 64 casillas (tipo espectral x brillo)."""
    tints = [C(0.62, 0.74, 1.0), C(0.82, 0.88, 1.0), C(1.0, 1.0, 1.0), C(1.0, 0.95, 0.82), C(1.0, 0.82, 0.58),
             C(1.0, 0.62, 0.42), C(0.9, 0.95, 1.0), C(1.0, 0.9, 0.7)]
    levels = [0.28, 0.4, 0.55, 0.7, 0.82, 0.92, 1.0, 1.0]
    arr = np.zeros((4, 64, 3))
    for i in range(64):
        arr[:, i] = tints[i % 8] * levels[i // 8]
    return make_image('cosmos_star_palette', arr, 'PNG')


def tex_sun():
    """Disco blanco cálido + corona en un solo plano (RGBA). U, V de -1 a 1 en el plano."""
    N = 256
    ys, xs = np.mgrid[0:N, 0:N]
    x = (xs + 0.5) / N * 2 - 1
    y = (ys + 0.5) / N * 2 - 1
    r = np.sqrt(x * x + y * y)
    th = np.arctan2(y, x)
    rd = 0.16
    limb = np.sqrt(np.clip(1 - (r / rd) ** 2, 0, 1))
    disc = smoothstep(rd + 0.012, rd - 0.006, r)
    pp = np.stack([np.cos(th) * 3, np.sin(th) * 3, np.zeros_like(th)], -1).reshape(-1, 3)
    streak = (0.6 + 0.4 * fbm(pp * 2.5, 4, seed=5)).reshape(N, N)
    rays = 0.5 + 0.5 * np.cos(th * 6 + 0.4) ** 8
    ro = np.clip(r - rd, 0, None)
    corona = 0.85 * np.exp(-ro / 0.035) + 0.40 * np.exp(-ro / 0.13) * streak + 0.18 * np.exp(-ro / 0.17) * (0.6 + 0.4 * rays)
    corona *= smoothstep(0.9, 0.4, r)
    # la corona va con color pleno y poca alfa: así solo SUMA luz y no oscurece las estrellas de detrás
    a = np.clip(disc + 0.55 * corona * (1 - disc), 0, 1)
    c_disc = lerp(C(1.0, 0.86, 0.62), C(1.0, 0.99, 0.95), limb ** 0.4)
    c_cor = lerp(C(1.0, 0.80, 0.56), C(1.0, 0.95, 0.84), np.clip(np.exp(-ro / 0.08), 0, 1))
    rgb = c_disc * disc[..., None] + c_cor * (1 - disc[..., None])
    return make_image('cosmos_sun', np.concatenate([rgb, a[..., None]], 2), 'PNG')


def tex_earth(seed):
    """Tierra: color (2048x1024), rugosidad (G) y luces de ciudades. Continentes inventados."""
    W, H = 2048, 1024
    p, lat = sphere_dirs(W, H)
    alat = np.abs(np.degrees(lat))
    warp = np.stack([fbm(p * 1.4, 4, seed=seed + k) for k in range(3)], 1)
    q = p + 0.38 * warp
    cont = fbm(q * 1.25, 8, gain=0.52, seed=seed + 5)
    t = np.quantile(cont, 0.66)
    h = cont - t  # > 0 tierra
    land = smoothstep(-0.004, 0.004, h)
    moist = fbm(p * 2.3 + 5.0, 5, seed=seed + 7)
    desert = np.exp(-((alat - 24) / 11) ** 2) * smoothstep(-0.1, 0.25, -moist + 0.1) + 0.6 * smoothstep(0.15, 0.4, -moist)
    desert = np.clip(desert * smoothstep(0.0, 0.05, h), 0, 1)
    ridge = fbm(q * 5.0, 6, seed=seed + 9, ridged=True)
    mount = np.clip(smoothstep(0.35, 0.8, ridge) * smoothstep(0.02, 0.12, h), 0, 1)
    detail = fbm(p * 38.0, 4, seed=seed + 11)
    tundra = smoothstep(50, 64, alat + 6 * detail)
    forest = np.clip(smoothstep(-0.15, 0.3, moist) * (1 - tundra) * (1 - desert), 0, 1)
    # tierra
    c = lerp(C(0.36, 0.42, 0.20), C(0.10, 0.22, 0.08), forest)          # pradera -> bosque
    c = lerp(c, C(0.74, 0.58, 0.38), desert)                            # desierto
    c = lerp(c, C(0.60, 0.40, 0.24), desert * smoothstep(0.1, 0.5, detail))  # dunas rojizas
    c = lerp(c, C(0.42, 0.41, 0.34), tundra)                            # tundra
    c = lerp(c, C(0.40, 0.34, 0.28), mount * 0.8)                       # roca
    snowline = mount * smoothstep(0.7, 0.95, ridge) + tundra * smoothstep(0.1, 0.5, detail) * 0.5
    c = lerp(c, C(0.92, 0.93, 0.95), np.clip(snowline, 0, 1))
    c *= (0.86 + 0.22 * detail)[:, None]
    # océano
    depth = np.clip(-h / 0.12, 0, 1)
    o = lerp(C(0.11, 0.42, 0.52), C(0.03, 0.13, 0.33), smoothstep(0.0, 0.25, depth))
    o = lerp(o, C(0.015, 0.05, 0.17), smoothstep(0.3, 1.0, depth))
    o *= (0.95 + 0.08 * fbm(p * 12.0, 3, seed=seed + 13))[:, None]
    col = lerp(o, c, land)
    # hielo polar (también banquisa)
    ice = smoothstep(66, 72, alat + 7 * fbm(p * 6.0, 4, seed=seed + 15) + 3 * detail)
    col = lerp(col, C(0.90, 0.94, 0.98), ice)
    color = col.reshape(H, W, 3)
    img_c = make_image('cosmos_earth', color, 'JPEG', 86)
    # rugosidad (G) en 512x256: mar brillante, tierra mate
    rough = np.clip(0.95 * land + 0.32 * (1 - land), 0, 1)
    rough = np.where(ice > 0.5, 0.6, rough)
    rm = rough.reshape(H, W)[::4, ::4]
    mr = np.stack([np.ones_like(rm), rm, np.zeros_like(rm)], -1)
    img_r = make_image('cosmos_earth_rough', mr, 'JPEG', 80, srgb=False)
    # luces de ciudades (1024x512): racimos cerca de la costa, nada en hielo, desierto ni montaña
    W2, H2 = 1024, 512
    p2, lat2 = sphere_dirs(W2, H2)
    land2 = land.reshape(H, W)[::2, ::2].ravel()
    h2 = h.reshape(H, W)[::2, ::2].ravel()
    des2 = desert.reshape(H, W)[::2, ::2].ravel()
    ice2 = ice.reshape(H, W)[::2, ::2].ravel()
    mnt2 = mount.reshape(H, W)[::2, ::2].ravel()
    coast = np.exp(-(h2 / 0.05) ** 2)
    region = smoothstep(0.0, 0.35, fbm(p2 * 3.5, 4, seed=seed + 21))
    spark = smoothstep(0.25, 0.75, fbm(p2 * 60.0, 3, seed=seed + 22)) * smoothstep(0.1, 0.6, fbm(p2 * 16.0, 3, seed=seed + 23))
    rng = np.random.default_rng(seed)
    dots = (rng.random(len(p2)) < 0.025) * rng.random(len(p2))
    city = land2 * (1 - ice2) * (1 - 0.8 * des2) * (1 - mnt2) * (0.35 + 0.65 * coast) * region * (spark + dots)
    city = np.clip(city * 1.6, 0, 1)
    ec = city[:, None] * C(1.0, 0.72, 0.38)
    img_e = make_image('cosmos_earth_lights', ec.reshape(H2, W2, 3), 'JPEG', 80)
    return img_c, img_r, img_e, land.reshape(H, W)


def tex_clouds(seed):
    W, H = 1024, 512
    p, lat = sphere_dirs(W, H)
    alat = np.degrees(lat)
    # bandas de viento: se deforma la longitud según la latitud (remolinos)
    sw = np.stack([fbm(p * 2.0, 4, seed=seed + 40 + k) for k in range(3)], 1)
    q = p + 0.45 * sw
    q = q * np.array([1.0, 1.0, 1.7])
    c = fbm(q * 4.2, 7, gain=0.58, seed=seed + 44)
    streaks = fbm(q * np.array([10.0, 10.0, 30.0]), 4, seed=seed + 45)
    belt = 0.12 * np.exp(-((np.abs(alat) - 55) / 12) ** 2) + 0.06 * np.exp(-(alat / 8) ** 2)
    v = c + 0.25 * streaks + belt
    a = smoothstep(0.0, 0.38, v) ** 1.3 * 0.95
    a *= smoothstep(84, 70, np.abs(alat)) * 0.5 + 0.5
    a = np.round(a * 48) / 48  # menos niveles: el PNG pesa mucho menos y no se nota
    rgb = np.ones((len(p), 3))
    arr = np.concatenate([rgb, a[:, None]], 1).reshape(H, W, 4)
    return make_image('cosmos_clouds', arr, 'PNG')


def tex_atmo(center, R, Rs, sun, view=Vector((0, 0, 0))):
    """Halo azul de la atmósfera tal como se ve desde la pista (proyección gnómica alrededor de la Tierra),
    integrando la densidad del aire a lo largo de cada rayo y la luz del sol (lado de noche, apagado).
    Devuelve (imagen, función uv(p) para los vértices de la cáscara)."""
    N = 512
    cvec = np.array(center - view)
    D = np.linalg.norm(cvec)
    e = cvec / D
    a, b = _basis(Vector(e))
    a, b = np.array(a), np.array(b)
    th_s = math.asin(min(Rs / D, 0.999)) * 1.04
    ext = math.tan(th_s)
    ys, xs = np.mgrid[0:N, 0:N]
    gx = ((xs + 0.5) / N * 2 - 1) * ext
    gy = (1 - (ys + 0.5) / N * 2) * ext
    w = e[None, :] + gx.ravel()[:, None] * a + gy.ravel()[:, None] * b
    w /= np.linalg.norm(w, axis=1)[:, None]
    tc = w @ cvec  # punto más cercano al centro a lo largo del rayo
    d2 = D * D - tc * tc
    s = np.array(sun)
    Hsc = (Rs - R) * 0.28
    glow = np.zeros(len(w))
    tint = np.zeros((len(w), 3))
    tau = np.zeros(len(w))
    hit_sh = np.sqrt(np.clip(Rs * Rs - d2, 0, None))
    t0 = tc - hit_sh
    hit_e = d2 < R * R
    t1 = np.where(hit_e, tc - np.sqrt(np.clip(R * R - d2, 0, None)), tc + hit_sh)
    inside = d2 < Rs * Rs
    K = 48
    for k in range(K):
        t = t0 + (t1 - t0) * (k + 0.5) / K
        ds = (t1 - t0) / K
        P = w * t[:, None] - cvec[None, :]
        rr = np.linalg.norm(P, axis=1)
        n = P / np.maximum(rr, 1e-6)[:, None]
        alt = rr - R
        dens = np.exp(-np.clip(alt, 0, None) / Hsc) * inside
        mu = n @ s
        light = smoothstep(-0.25, 0.35, mu)
        sunset = np.exp(-((mu - 0.02) / 0.14) ** 2)
        glow += dens * light * ds
        tau += dens * ds
        tint += (dens * light * ds)[:, None] * lerp(C(0.30, 0.55, 1.0), C(1.0, 0.55, 0.30), sunset * 0.7)
    g = glow / Hsc
    col = tint / np.maximum(glow, 1e-9)[:, None]
    inten = 1 - np.exp(-g * 0.075)
    alpha = np.clip(inten * 1.15, 0, 1) * 0.9
    rgb = col * np.clip(inten / np.maximum(alpha, 1e-6), 0, 1.5)[:, None]
    rgb = np.clip(rgb, 0, 1)
    arr = np.concatenate([rgb, alpha[:, None]], 1).reshape(N, N, 4)
    img = make_image('cosmos_earth_atmo', arr, 'PNG')

    def uv_of(pw):
        v = np.array(pw - view)
        v = v / np.linalg.norm(v)
        z = v @ e
        u = (v @ a) / z / ext
        vv = (v @ b) / z / ext
        return (0.5 + 0.5 * u, 0.5 + 0.5 * vv)
    return img, uv_of


def _lambert(n, s, wrap=0.08):
    return np.clip((n @ s + wrap) / (1 + wrap), 0, 1)


def tex_saturn(seed, M_world, center, R, ring_in, ring_out, ring_tex_alpha, sun):
    """Gigante anillado: bandas ocre/crema con turbulencia, luz del sol horneada y sombra de los anillos."""
    W, H = 512, 256
    p, lat = sphere_dirs(W, H)
    warp = 0.035 * fbm(p * np.array([3.0, 3.0, 14.0]), 5, seed=seed + 60)
    l = np.sin(lat) + warp
    bands = [C(0.93, 0.86, 0.68), C(0.84, 0.68, 0.45), C(0.95, 0.90, 0.76), C(0.74, 0.56, 0.36), C(0.90, 0.80, 0.60),
             C(0.68, 0.52, 0.36), C(0.88, 0.76, 0.55), C(0.96, 0.92, 0.80)]
    x = (l + 1) * 0.5 * 23.0
    i0 = np.floor(x).astype(int)
    f = smoothstep(0.25, 0.75, x - i0)
    pal = np.array(bands)
    c = lerp(pal[i0 % len(pal)], pal[(i0 + 1) % len(pal)], f)
    c *= (0.93 + 0.1 * fbm(p * np.array([6.0, 6.0, 40.0]), 4, seed=seed + 61))[:, None]
    polar = smoothstep(0.82, 0.97, np.abs(np.sin(lat)))
    c = lerp(c, C(0.62, 0.66, 0.68), polar * 0.7)
    # luz: normal en el mundo
    Rm = np.array(M_world.to_3x3())
    nw = p @ Rm.T
    s = np.array(sun)
    lit = _lambert(nw, s)
    # sombra de los anillos sobre el planeta: rayo hacia el sol corta el plano del anillo
    ax = Rm[:, 2]
    pw = nw * R
    den = s @ ax
    tt = -(pw @ ax) / (den if abs(den) > 1e-6 else 1e-6)
    hitp = pw + tt[:, None] * s
    rr = np.linalg.norm(hitp, axis=1) / R
    shadow = np.where((tt > 0) & (rr > ring_in) & (rr < ring_out), ring_tex_alpha(rr), 0.0)
    lit = lit * (1 - 0.85 * shadow)
    out = c * (0.07 + 0.93 * lit)[:, None]
    return make_image('cosmos_saturn', out.reshape(H, W, 3), 'JPEG', 86)


def ring_profile(seed):
    """Opacidad y color del anillo según el radio (0..1 de dentro a fuera)."""
    rng = np.random.default_rng(seed)
    N = 1024
    r = (np.arange(N) + 0.5) / N
    n1 = vnoise(np.stack([r * 180, np.zeros(N), np.zeros(N)], 1), seed + 70)
    n2 = vnoise(np.stack([r * 40, np.ones(N) * 3, np.zeros(N)], 1), seed + 71)
    a = 0.25 + 0.15 * smoothstep(0.0, 0.25, r)                 # anillo interior tenue
    a = np.where(r > 0.22, 0.78 + 0.12 * n2, a)               # anillo principal
    a = np.where((r > 0.56) & (r < 0.61), 0.06, a)            # división grande
    a = np.where(r > 0.61, 0.55 + 0.12 * n2, a)               # anillo exterior
    a = np.where((r > 0.83) & (r < 0.845), 0.05, a)           # hueco fino
    a = np.where(r > 0.93, 0.25 * smoothstep(1.0, 0.93, r), a)
    a *= 0.8 + 0.2 * n1
    a *= smoothstep(0.0, 0.02, r)
    col = lerp(C(0.55, 0.50, 0.44), C(0.92, 0.84, 0.68), smoothstep(0.15, 0.5, r))
    col = lerp(col, C(0.80, 0.72, 0.60), smoothstep(0.6, 0.9, r))
    col *= (0.9 + 0.12 * n1)[:, None]
    return r, np.clip(a, 0, 1), col


def tex_rings(seed, M_world, R, ring_in, ring_out, sun):
    """Anillo: U = radio (dentro -> fuera), V = ángulo; luz y sombra del planeta horneadas."""
    r, a, col = ring_profile(seed)
    NV = 128
    ang = (np.arange(NV) + 0.5) / NV * 2 * np.pi
    rad = ring_in + (ring_out - ring_in) * r
    Rm = np.array(M_world.to_3x3())
    s = np.array(sun)
    A, RR = np.meshgrid(ang, rad, indexing='ij')  # (NV, N)
    loc = np.stack([np.cos(A) * RR * R, np.sin(A) * RR * R, np.zeros_like(A)], -1).reshape(-1, 3)
    P = loc @ Rm.T
    tproj = -(P @ s)
    d2 = (P * P).sum(1) - (P @ s) ** 2
    sh = (tproj > 0) * smoothstep(R * 1.02, R * 0.96, np.sqrt(np.clip(d2, 0, None)))
    lightf = 1 - sh
    nrm = Rm[:, 2]
    k = 0.45 + 0.55 * abs(float(nrm @ s))
    rgb = col[None, :, :] * (0.06 + 0.94 * lightf.reshape(NV, -1, 1)) * k
    alpha = np.broadcast_to(a[None, :], (NV, len(r)))
    arr = np.concatenate([rgb, alpha[..., None]], 2)
    return make_image('cosmos_rings', arr, 'PNG'), (lambda rr: np.interp((rr - ring_in) / (ring_out - ring_in), r, a))


def tex_neptune(seed, M_world, sun):
    W, H = 512, 256
    p, lat = sphere_dirs(W, H)
    l = np.sin(lat) + 0.05 * fbm(p * np.array([3.0, 3.0, 10.0]), 5, seed=seed + 80)
    base = lerp(C(0.13, 0.30, 0.78), C(0.22, 0.45, 0.90), 0.5 + 0.5 * np.sin(l * 14.0))
    base = lerp(base, C(0.10, 0.22, 0.62), smoothstep(0.6, 0.95, np.abs(l)))
    streak = smoothstep(0.55, 0.9, fbm(p * np.array([4.0, 4.0, 30.0]), 4, seed=seed + 81))
    base = lerp(base, C(0.80, 0.90, 1.0), streak * 0.55)
    # mancha oscura con nubes blancas al lado
    sp = np.array([math.cos(math.radians(-22)) * math.cos(1.0), math.cos(math.radians(-22)) * math.sin(1.0), math.sin(math.radians(-22))])
    d = p - sp
    e = (d[:, 0] ** 2 + d[:, 1] ** 2) / 0.022 + d[:, 2] ** 2 / 0.008
    base = lerp(base, C(0.04, 0.10, 0.35), np.exp(-e * 1.5))
    base = lerp(base, C(0.95, 0.97, 1.0), np.exp(-(((d[:, 0] + 0.05) ** 2 + (d[:, 1] - 0.18) ** 2) / 0.004 + (d[:, 2] + 0.07) ** 2 / 0.0012)) * 0.9)
    Rm = np.array(M_world.to_3x3())
    nw = p @ Rm.T
    lit = _lambert(nw, np.array(sun))
    out = base * (0.06 + 0.94 * lit)[:, None]
    return make_image('cosmos_neptune', out.reshape(H, W, 3), 'JPEG', 86)


def tex_tiles(seed):
    """Texturas pequeñas que se repiten: celdas solares, lámina dorada, casco blanco, roca."""
    N = 256
    ys, xs = np.mgrid[0:N, 0:N]
    u, v = xs / N, ys / N
    # celdas: 4 x 4 por casilla, rejilla plateada
    cu, cv = (u * 4) % 1, (v * 4) % 1
    edge = np.minimum(np.minimum(cu, 1 - cu), np.minimum(cv, 1 - cv))
    grid = smoothstep(0.035, 0.015, edge)
    fine = (np.abs(((u * 4) % 1 * 12) % 1 - 0.5) < 0.04) * 0.25
    n = fbm2_tile(N, N, 4, 4, seed + 90)
    cell = lerp(C(0.05, 0.08, 0.22), C(0.10, 0.16, 0.38), (0.5 + 0.5 * n + 0.3 * (1 - cv)).ravel()).reshape(N, N, 3)
    cell = lerp(cell.reshape(-1, 3), C(0.62, 0.64, 0.68), (grid + fine).ravel()).reshape(N, N, 3)
    img_cells = make_image('cosmos_cells', cell, 'JPEG', 85)
    # lámina dorada arrugada
    cr = fbm2_tile(N, N, 8, 5, seed + 91)
    cr2 = np.abs(fbm2_tile(N, N, 16, 3, seed + 92))
    gold = lerp(C(0.55, 0.36, 0.10), C(0.98, 0.82, 0.42), (0.5 + 0.7 * cr - 0.6 * cr2).ravel()).reshape(N, N, 3)
    img_foil = make_image('cosmos_foil', gold, 'JPEG', 85)
    # casco blanco con juntas de paneles
    pu, pv = (u * 2) % 1, (v * 3) % 1
    pe = np.minimum(np.minimum(pu, 1 - pu), np.minimum(pv, 1 - pv))
    seam = smoothstep(0.02, 0.006, pe)
    dirt = fbm2_tile(N, N, 4, 5, seed + 93)
    tilev = fbm2_tile(N, N, 2, 1, seed + 94)
    hull = (C(0.86, 0.87, 0.86) * (0.92 + 0.06 * dirt + 0.04 * tilev)[..., None])
    hull = lerp(hull.reshape(-1, 3), C(0.35, 0.36, 0.38), seam.ravel() * 0.8).reshape(N, N, 3)
    img_hull = make_image('cosmos_hull', hull, 'JPEG', 85)
    # roca de asteroide
    r1 = fbm2_tile(N, N, 4, 6, seed + 95)
    r2 = fbm2_tile(N, N, 16, 3, seed + 96)
    rock = lerp(C(0.24, 0.21, 0.19), C(0.52, 0.47, 0.42), (0.5 + 0.6 * r1 + 0.25 * r2).ravel())
    rock = lerp(rock, C(0.62, 0.42, 0.28), smoothstep(0.35, 0.6, fbm2_tile(N, N, 8, 3, seed + 97)).ravel() * 0.35)
    img_rock = make_image('cosmos_rock', rock.reshape(N, N, 3), 'JPEG', 82)
    return img_cells, img_foil, img_hull, img_rock


# ================================================================ piezas
def _skip_old_sky_rng(rng):
    """Consume del rng compartido lo mismo que la versión anterior de las estrellas (2600 + 36): así la Tierra, los
    satélites y el cinturón (que usan el mismo rng después) no cambian."""
    for k in range(2600):
        if rng.random() < 0.42:
            rng.random(); rng.gauss(0, 0.12)
        else:
            rng.gauss(0, 1); rng.gauss(0, 1); rng.gauss(0, 1)
        rng.random(); rng.choice([0] * 12); rng.random(); rng.random(); rng.uniform(-30, 30)
    for k in range(36):
        rng.gauss(0, 1); rng.gauss(0, 1); rng.gauss(0, 1)
        rng.choice([0] * 8); rng.random(); rng.random(); rng.random()


N_STARS, N_BRIGHT = 2600, 22  # estrellas de geometría (finas) y con destellos; el polvo fino va en la textura


def build_sky(coll, root, M, rng):
    shared = rng
    rng = random.Random(9022)  # rng propio de las estrellas
    _skip_old_sky_rng(shared)
    # cúpula invertida (se ve desde dentro)
    g, nrm = uv_sphere(SKY_R, 48, 24, inward=True)
    g.build('nofog_nocast_sky_dome', [M['sky']], coll, root, normals=nrm)
    # estrellas: triángulos diminutos mirando al centro con color de la paleta
    gal_n = Vector((0.55, -0.25, 0.80)).normalized()
    stars = Geo()
    bright = Geo()
    n_st = N_STARS
    for k in range(n_st):
        if rng.random() < 0.42:
            # cerca del plano galáctico
            a, b = _basis(gal_n)
            th = rng.random() * 2 * math.pi
            off = rng.gauss(0, 0.12)
            d = (a * math.cos(th) + b * math.sin(th)) + gal_n * off
        else:
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1)))
        d.normalize()
        m = rng.random() ** 3.2  # brillo (pocas brillantes)
        size = 0.9 + 2.0 * m  # finas: 0,04-0,11 grados a 1440 m
        tint = rng.choice([0, 1, 1, 2, 2, 2, 3, 3, 4, 5, 6, 7])
        lvl = min(7, int(m * 9.5 + rng.random() * 1.5))
        ui = ((lvl * 8 + tint) + 0.5) / 64
        a, b = _basis(d)
        rot = rng.random() * 2 * math.pi
        c = d * (STAR_R + rng.uniform(-30, 30))
        pts = []
        for q in range(3):
            ang = rot + q * 2 * math.pi / 3
            pts.append(c + (a * math.cos(ang) + b * math.sin(ang)) * size)
        # la cara mira al centro
        stars.add([pts[0], pts[2], pts[1]], [(0, 1, 2)], [[(ui, 0.5)] * 3])
    # estrellas brillantes con cuatro destellos
    for k in range(N_BRIGHT):
        d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
        tint = rng.choice([0, 1, 2, 2, 3, 4, 6, 7])
        ui = ((7 * 8 + tint) + 0.5) / 64
        a, b = _basis(d)
        rot = rng.random() * math.pi
        aa = a * math.cos(rot) + b * math.sin(rot)
        bb = d.cross(aa).normalized()
        c = d * (STAR_R - 25)
        core = 2.4 + 2.4 * rng.random()
        spike = core * (2.2 + 1.6 * rng.random())
        thin = core * 0.28
        for ax1, ax2 in ((aa, bb), (bb, -aa)):
            pts = [c - ax1 * spike, c - ax2 * thin, c + ax1 * spike, c + ax2 * thin]
            bright.add(pts[::-1], [(0, 1, 2, 3)], [[(ui, 0.5)] * 4])
        pts = [c - aa * core * 0.7, c - bb * core * 0.7, c + aa * core * 0.7, c + bb * core * 0.7]
        bright.add(pts[::-1], [(0, 1, 2, 3)], [[(ui, 0.5)] * 4])
    # orientar hacia el centro
    for gg in (stars, bright):
        if _check_outward(gg):
            gg.f = [fc[::-1] for fc in gg.f]
            gg.uv = [uv[::-1] for uv in gg.uv]
    stars.build('nofog_nocast_sky_stars', [M['stars']], coll, root, smooth=False)
    bright.build('nofog_nocast_sky_bright', [M['stars_bright']], coll, root, smooth=False)


def build_sun(coll, root, M, sun):
    c = sun * SUN_D
    a, b = _basis(sun)
    s = 230.0
    g = Geo()
    pts = [c - a * s - b * s, c + a * s - b * s, c + a * s + b * s, c - a * s + b * s]
    g.add([p - c for p in pts], [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]])
    if _check_outward(g, center=-c):
        g.f = [fc[::-1] for fc in g.f]
        g.uv = [uv[::-1] for uv in g.uv]
    return g.build('nofog_nocast_sun', [M['sun']], coll, root, loc=c, smooth=False)


def _best_face(land, tilt, c, sun):
    """Giro inicial de la Tierra (rad, eje Z local) para que la pista vea continentes de día."""
    if land is None:
        return 0.0
    H, W = land.shape
    sub = land[::8, ::8]
    p, _ = sphere_dirs(W // 8, H // 8)
    Ri = np.array(tilt.to_matrix().inverted())
    view = Ri @ np.array((-c).normalized())
    sl = Ri @ np.array(sun)
    best, ba = -1, 0.0
    for k in range(72):
        a = 2 * math.pi * k / 72
        ca, sa = math.cos(a), math.sin(a)
        # rotar la Tierra a: el punto local p queda en Rz(a) p
        q = p @ np.array([[ca, sa, 0], [-sa, ca, 0], [0, 0, 1]])
        w = np.clip(q @ view, 0, None) ** 2 * (0.3 + np.clip(q @ sl, 0, None))
        score = (w * sub.ravel()).sum() / w.sum()
        if score > best:
            best, ba = score, a
    return ba


def build_earth(coll, root, M, rng, sun, seed, land=None):
    c = sky_dir(63, -8) * EARTH_D
    # eje inclinado: el norte algo hacia la cámara y ladeado
    tilt = (Matrix.Rotation(math.radians(-24), 4, 'X') @ Matrix.Rotation(math.radians(18), 4, 'Y')).to_quaternion()
    et = empty('nofog_earth_tilt', coll, loc=c, parent=root, rot=tilt, size=50)
    g, nrm = uv_sphere(EARTH_R, 72, 36)
    earth = g.build('nofog_nocast_anim_orbit_earth', [M['earth']], coll, et, normals=nrm)
    orbit(earth, 0.004)
    earth.rotation_euler = (0, 0, _best_face(land, tilt, c, sun))
    g, nrm = uv_sphere(EARTH_R * 1.012, 56, 28)
    clouds = g.build('nofog_nocast_anim_orbit_earth_clouds', [M['clouds']], coll, et, normals=nrm)
    orbit(clouds, 0.0065)
    clouds.rotation_euler = (0, 0, 1.3)
    # atmósfera: cáscara quieta, solo la parte que mira a la pista; el origen va un poco hacia la cámara para que
    # el motor la pinte después de las nubes (ordena lo transparente por la distancia del origen)
    Rs = EARTH_R * 1.065
    img, uv_of = tex_atmo(c, EARTH_R, Rs, sun)
    M['atmo'] = mat_glow('cosmos_atmo', img, 1.6, alpha=True)
    to_cam = (-c).normalized()
    g, nrm = uv_sphere(Rs, 72, 36, keep=lambda p: p.normalized().dot(-(c + p).normalized()) > -0.18)
    shift = to_cam * (EARTH_R * 0.6)
    g.uv = [[uv_of(c + Vector(g.v[i])) for i in fc] for fc in g.f]
    g.v = [tuple(Vector(v) - shift) for v in g.v]
    g.build('nofog_nocast_earth_atmo', [M['atmo']], coll, root, loc=c + shift, normals=nrm)
    return c, et


def sat_comms(M, rng):
    """Satélite de comunicaciones: cuerpo de lámina dorada, dos alas de paneles largas, dos antenas parabólicas."""
    g = Geo()
    F, CL, HU, DK = 0, 1, 2, 3
    box(g, 6, 6, 8, F, uvrep=(1.5, 2))
    box(g, 6.4, 6.4, 0.8, HU, center=(0, 0, 4.2))
    box(g, 6.4, 6.4, 0.8, HU, center=(0, 0, -4.2))
    for sgn in (-1, 1):
        cyl(g, 0.35, 4.5, 6, DK, M=T((sgn * 3, 0, 0), (0, sgn * 90, 0)), caps=False)
        for k in range(3):
            x = sgn * (8.0 + k * 7.4)
            panel(g, 7.0, 4.6, 0.25, CL, DK, M=T((x, 0, 0)), cells=(1.6, 1))
        box(g, 22.5, 0.25, 0.25, DK, center=(sgn * 15.2, 0, 0))
    dish(g, 3.2, 1.1, 18, 4, HU, M=T((0, 3.3, 1.5), (-75, 0, 0)), back_mat=HU)
    cyl(g, 0.12, 2.6, 5, DK, M=T((0, 3.3, 1.5), (-75, 0, 0)))
    dish(g, 2.0, 0.7, 14, 3, HU, M=T((1.5, -3.3, -1.8), (80, 0, 20)), back_mat=HU)
    cyl(g, 0.08, 6, 4, DK, M=T((-2, 0, 4.6)), caps=False)
    cyl(g, 0.08, 4, 4, DK, M=T((2, 1.5, 4.6), (10, 0, 0)), caps=False)
    return g


def sat_observer(M, rng):
    """Observatorio: tubo blanco con parasol, ala de paneles a un lado y sensores."""
    g = Geo()
    F, CL, HU, DK = 0, 1, 2, 3
    cyl(g, 2.6, 14, 16, HU, M=T((0, 0, -7)), uvrep=(3, 2))
    cyl(g, 2.9, 4, 16, F, M=T((0, 0, -11)), uvrep=(3, 1))
    cyl(g, 2.75, 0.6, 16, DK, M=T((0, 0, 7)), caps=False)
    # parasol abierto (cara inclinada)
    cyl(g, 2.7, 3.0, 16, HU, M=T((0, 0, 7.6)), caps=False, r2=3.4)
    cyl(g, 2.5, 0.3, 16, DK, M=T((0, 0, 7.4)), caps=True)
    for sgn in (-1, 1):
        panel(g, 12, 5.0, 0.22, CL, DK, M=T((sgn * 9.4, 0, -3)), cells=(2.5, 1))
        box(g, 4.0, 0.3, 0.3, DK, center=(sgn * 3.6, 0, -3))
    dish(g, 1.6, 0.5, 12, 3, HU, M=T((0, -3.0, -10), (90, 0, 0)))
    return g


def sat_relay(M, rng):
    """Repetidor de espacio profundo: cuerpo hexagonal dorado, gran parabólica, cuatro paneles en cruz."""
    g = Geo()
    F, CL, HU, DK = 0, 1, 2, 3
    cyl(g, 3.2, 5, 6, F, M=T((0, 0, -2.5)), uvrep=(2, 1))
    dish(g, 8.5, 2.8, 24, 5, HU, M=T((0, 0, 2.6)), back_mat=HU)
    for k in range(3):
        a = k * 2 * math.pi / 3
        p0 = Vector((math.cos(a) * 8.0, math.sin(a) * 8.0, 5.4))
        tip = Vector((0, 0, 9.5))
        dv = tip - p0
        rot = dv.to_track_quat('Z', 'Y').to_euler()
        cyl(g, 0.12, dv.length, 4, DK, M=Matrix.Translation(p0) @ rot.to_matrix().to_4x4(), caps=False)
    cyl(g, 0.6, 1.2, 8, DK, M=T((0, 0, 9.0)))
    for k in range(4):
        a = k * 90
        panel(g, 9.0, 3.6, 0.2, CL, DK, M=T((0, 0, -2.5)) @ T(rot=(0, 0, a)) @ T((8.6, 0, 0), (25, 0, 0)), cells=(2, 1))
    return g


def sat_science(M, rng):
    """Sonda científica: caja blanca y dorada, dos alas inclinadas y un mástil largo con magnetómetro."""
    g = Geo()
    F, CL, HU, DK = 0, 1, 2, 3
    box(g, 5, 4, 4, HU, uvrep=(1, 1))
    box(g, 3.6, 4.3, 3.6, F, center=(0, 0, 0))
    for sgn in (-1, 1):
        for k in range(2):
            panel(g, 6.0, 3.8, 0.2, CL, DK, M=T((sgn * (6.0 + k * 6.3), 0, 0), (sgn * 20, 0, 0)), cells=(1.4, 1))
    cyl(g, 0.1, 18, 4, DK, M=T((0, 2, 0), (-90, 0, 0)), caps=False)
    box(g, 1.0, 1.0, 1.0, F, center=(0, 20, 0))
    dish(g, 2.2, 0.8, 14, 3, HU, M=T((0, -2.1, 0), (90, 0, 0)), back_mat=HU)
    cyl(g, 0.5, 2, 8, DK, M=T((0, 0, 2)))
    return g


def station_ring(M, rng):
    """Estación anular pequeña: rueda con cuatro radios, eje central, paneles y antena."""
    g = Geo()
    F, CL, HU, DK = 0, 1, 2, 3
    Rr, rr, n, m = 26.0, 2.6, 40, 8
    for i in range(n):
        for j in range(m):
            def P(ii, jj):
                a, b = 2 * math.pi * ii / n, 2 * math.pi * jj / m
                return ((Rr + rr * math.cos(b)) * math.cos(a), (Rr + rr * math.cos(b)) * math.sin(a), rr * math.sin(b))
            q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]
            g.add(q, [(0, 1, 2, 3)], [[(i / n * 8, j / m), ((i + 1) / n * 8, j / m), ((i + 1) / n * 8, (j + 1) / m), (i / n * 8, (j + 1) / m)]], HU)
    for k in range(4):
        a = k * 90 + 45
        box(g, Rr - 3.5, 1.2, 1.2, DK, M=T(rot=(0, 0, a)), center=((Rr - 3.5) / 2 + 1.8, 0, 0))
    cyl(g, 3.2, 16, 10, HU, M=T((0, 0, -8)), uvrep=(2, 2))
    cyl(g, 3.5, 2.0, 10, F, M=T((0, 0, -9.5)))
    for sgn in (-1, 1):
        box(g, 0.4, 0.4, 10, DK, center=(0, 0, sgn * 13))
        for k in range(2):
            panel(g, 4.2, 12, 0.2, CL, DK, M=T((sgn * 0.0 + (k - 0.5) * 9.0, 0, sgn * 16.5), (90, 0, 0)), cells=(1, 2.5))
    dish(g, 2.4, 0.8, 14, 3, HU, M=T((0, 0, 20.5)), back_mat=HU)
    return g


def build_satellites(coll, root, M, rng, earth_c):
    mats = [M['foil'], M['cells'], M['hull'], M['dark']]
    plan = [  # (constructor, radio de órbita/R, inclinación, nodo, velocidad, escala)
        (sat_comms, 1.16, (14, 8), 0.045, 1.0),
        (sat_observer, 1.24, (-32, 15), -0.032, 1.0),
        (sat_relay, 1.36, (8, -40), 0.022, 1.0),
        (sat_science, 1.20, (52, 20), 0.038, 1.0),
        (sat_comms, 1.30, (-12, -18), -0.027, 0.85),
        (station_ring, 1.42, (24, -6), 0.018, 1.0),
    ]
    out = []
    for k, (fn, rr, (ix, iy), spd, sc) in enumerate(plan, 1):
        tilt = (Matrix.Rotation(math.radians(ix), 4, 'X') @ Matrix.Rotation(math.radians(iy), 4, 'Y')).to_quaternion()
        tl = empty(f'nofog_sat{k}_tilt', coll, loc=earth_c, parent=root, rot=tilt, size=30)
        pv = empty(f'nofog_nocast_anim_orbit_sat{k}', coll, parent=tl, size=30)
        orbit(pv, spd)
        pv.rotation_euler = (0, 0, rng.uniform(0, 2 * math.pi))
        g = fn(M, rng)
        name = 'nofog_nocast_station_ring' if fn is station_ring else f'nofog_nocast_sat{k}'
        ob = g.build(name, mats, coll, pv, loc=(EARTH_R * rr, 0, 0))
        ob.rotation_euler = (rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0, 2 * math.pi))
        ob.scale = (sc, sc, sc)
        out.append(ob)
    return out


def build_saturn(coll, root, M, sun, seed):
    c = sky_dir(21, 13) * SATURN_D
    view = (-c).normalized()
    up = Vector((0, 0, 1))
    up_p = (up - view * up.dot(view)).normalized()
    B = math.radians(21)  # apertura de los anillos vistos desde la pista
    n = (up_p * math.cos(B) + view * math.sin(B)).normalized()
    n = Matrix.Rotation(math.radians(-24), 3, view) @ n
    q = n.to_track_quat('Z', 'Y')
    Mw = q.to_matrix().to_4x4()
    ring_in, ring_out = 1.25, 2.35
    img_r, ring_alpha = tex_rings(seed, Mw, SATURN_R, ring_in, ring_out, sun)
    img_s = tex_saturn(seed, Mw, c, SATURN_R, ring_in, ring_out, ring_alpha, sun)
    M['saturn'] = mat_glow('cosmos_saturn', img_s, 1.0)
    M['rings'] = mat_glow('cosmos_rings', img_r, 1.0, alpha=True, double=True)
    tl = empty('nofog_saturn', coll, loc=c, parent=root, rot=q, size=40)
    g, nrm = uv_sphere(SATURN_R, 64, 32)
    g.build('nofog_nocast_saturn', [M['saturn']], coll, tl, normals=nrm)
    # anillo: una sola capa, U = radio, V = ángulo
    rg = Geo()
    NS = 128
    for i in range(NS):
        a0, a1 = 2 * math.pi * i / NS, 2 * math.pi * (i + 1) / NS
        p = [(math.cos(a0) * ring_in * SATURN_R, math.sin(a0) * ring_in * SATURN_R, 0),
             (math.cos(a0) * ring_out * SATURN_R, math.sin(a0) * ring_out * SATURN_R, 0),
             (math.cos(a1) * ring_out * SATURN_R, math.sin(a1) * ring_out * SATURN_R, 0),
             (math.cos(a1) * ring_in * SATURN_R, math.sin(a1) * ring_in * SATURN_R, 0)]
        rg.add(p, [(0, 1, 2, 3)], [[(0, i / NS), (1, i / NS), (1, (i + 1) / NS), (0, (i + 1) / NS)]])
    rg.build('nofog_nocast_saturn_rings', [M['rings']], coll, tl, smooth=False)
    return c


def build_neptune(coll, root, M, sun, seed):
    c = sky_dir(150, 6) * NEPTUNE_D
    q = (Matrix.Rotation(math.radians(28), 4, 'Y') @ Matrix.Rotation(math.radians(-15), 4, 'X')).to_quaternion()
    Mw = q.to_matrix().to_4x4()
    img = tex_neptune(seed, Mw, sun)
    M['neptune'] = mat_glow('cosmos_neptune', img, 1.0)
    tl = empty('nofog_neptune', coll, loc=c, parent=root, rot=q, size=30)
    g, nrm = uv_sphere(NEPTUNE_R, 48, 24)
    g.build('nofog_nocast_neptune', [M['neptune']], coll, tl, normals=nrm)
    # anillo tenue: degradado pequeño
    N = 256
    r = (np.arange(N) + 0.5) / N
    a = 0.22 * np.exp(-((r - 0.55) / 0.08) ** 2) + 0.10 * np.exp(-((r - 0.85) / 0.03) ** 2)
    lit = 0.35 + 0.65 * abs(float(Vector(Mw.col[2][:3]).dot(sun)))
    rgb = np.broadcast_to(C(0.62, 0.70, 0.82) * lit, (4, N, 3))
    arr = np.concatenate([rgb, np.broadcast_to(a, (4, N))[..., None]], 2)
    M['neptune_ring'] = mat_glow('cosmos_neptune_ring', make_image('cosmos_neptune_ring', arr, 'PNG'), 1.0, alpha=True, double=True)
    rg = Geo()
    NS = 96
    ri, ro = 1.6 * NEPTUNE_R, 2.4 * NEPTUNE_R
    for i in range(NS):
        a0, a1 = 2 * math.pi * i / NS, 2 * math.pi * (i + 1) / NS
        p = [(math.cos(a0) * ri, math.sin(a0) * ri, 0), (math.cos(a0) * ro, math.sin(a0) * ro, 0),
             (math.cos(a1) * ro, math.sin(a1) * ro, 0), (math.cos(a1) * ri, math.sin(a1) * ri, 0)]
        rg.add(p, [(0, 1, 2, 3)], [[(0, 0.5), (1, 0.5), (1, 0.5), (0, 0.5)]])
    rg.build('nofog_nocast_neptune_ring', [M['neptune_ring']], coll, tl, smooth=False)
    return c


def rock_mesh(name, subdiv, seed, mat):
    """Malla base de asteroide: icosfera deformada con fBm, cráteres y algo aplastada; UV por proyección de caja."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    rng = np.random.default_rng(seed)
    P = np.array([v.co[:] for v in bm.verts])
    n = P / np.linalg.norm(P, axis=1)[:, None]
    d = 1 + 0.38 * fbm(n * 1.3 + seed, 4, seed=seed) + 0.10 * fbm(n * 4.0, 3, seed=seed + 1)
    for _ in range(4):
        cc = rng.normal(size=3)
        cc /= np.linalg.norm(cc)
        ang = np.arccos(np.clip(n @ cc, -1, 1))
        rad = rng.uniform(0.25, 0.5)
        d -= 0.18 * np.exp(-(ang / rad) ** 2) - 0.06 * np.exp(-((ang - rad) / (rad * 0.35)) ** 2)
    sc = np.array([1.0, rng.uniform(0.65, 0.9), rng.uniform(0.55, 0.8)])
    P = n * d[:, None] * sc
    for v, p in zip(bm.verts, P):
        v.co = p
    uvl = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        nn = f.normal
        ax = max(range(3), key=lambda i: abs(nn[i]))
        o = [i for i in range(3) if i != ax]
        for lp in f.loops:
            lp[uvl].uv = (lp.vert.co[o[0]] * 0.45, lp.vert.co[o[1]] * 0.45)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
    me.update()
    return me


def build_belt(coll, root, M, rng, seed, keep_clear=()):
    """Cinturón de rocas alrededor de la estación (dos pivotes en sentidos y planos distintos)."""
    bases = [rock_mesh('cosmos_rock_a', 2, seed + 1, M['rock']), rock_mesh('cosmos_rock_b', 2, seed + 2, M['rock']),
             rock_mesh('cosmos_rock_c', 1, seed + 3, M['rock']), rock_mesh('cosmos_rock_d', 1, seed + 4, M['rock']),
             rock_mesh('cosmos_rock_e', 1, seed + 5, M['rock'])]
    tris = [sum(len(p.vertices) - 2 for p in b.polygons) for b in bases]
    rocks = []
    belts = [('nocast_belt1_tilt', 'nocast_anim_orbit_belt1', (6, -4), 0.012, 52),
             ('nocast_belt2_tilt', 'nocast_anim_orbit_belt2', (-14, 10), -0.008, 34)]
    total = 0
    idx = 0
    for tname, pname, (ix, iy), spd, count in belts:
        tilt = (Matrix.Rotation(math.radians(ix), 4, 'X') @ Matrix.Rotation(math.radians(iy), 4, 'Y')).to_quaternion()
        tl = empty(tname, coll, loc=(0, 0, -6), parent=root, rot=tilt, size=20)
        pv = empty(pname, coll, parent=tl, size=20)
        orbit(pv, spd)
        for k in range(count):
            idx += 1
            ang = rng.uniform(0, 2 * math.pi)
            near = rng.random() < 0.18
            if near:
                rad = rng.uniform(70, 110)
                z = rng.uniform(-26, -10)
                size = rng.uniform(2.0, 5.0)
            else:
                rad = rng.uniform(120, 280)
                z = rng.gauss(0, 9)
                size = rng.uniform(1.5, 6.0) * (1.0 + 2.2 * rng.random() ** 4)
            big = size > 5.5
            bi = rng.choice([0, 1]) if big else rng.choice([0, 1, 2, 3, 4])
            spin = rng.random() < 0.35
            nm = f'nocast_anim_orbit_rock{idx}' if spin else f'nocast_rock{idx}'
            # que al empezar ninguna roca tape a los planetas lejanos (se gira la roca por su órbita)
            Mt = Matrix.Translation((0, 0, -6)) @ tilt.to_matrix().to_4x4()
            for _ in range(12):
                w = (Mt @ Vector((math.cos(ang) * rad, math.sin(ang) * rad, z))).normalized()
                if all(w.dot(kc.normalized()) < math.cos(math.radians(9)) for kc in keep_clear):
                    break
                ang += 0.35
            ob = bpy.data.objects.new(nm, bases[bi])
            coll.objects.link(ob)
            ob.parent = pv
            ob.location = (math.cos(ang) * rad, math.sin(ang) * rad, z)
            ob.rotation_euler = (rng.uniform(0, 6.3), rng.uniform(0, 6.3), rng.uniform(0, 6.3))
            ob.scale = (size, size * rng.uniform(0.8, 1.1), size * rng.uniform(0.8, 1.1))
            if spin:
                orbit(ob, rng.uniform(0.05, 0.25) * rng.choice([-1, 1]))
            total += tris[bi]
            rocks.append(ob)
    STATS['nocast_rock* (instancias)'] = total
    return rocks


# ================================================================ entrada
def build_cosmos(collection=None, seed=22, sun_dir=None, tmp_dir=None):
    """Crea todo el entorno lejano. Devuelve un dict con referencias útiles:
    root, sun_dir (Vector Blender hacia el sol), sun_dir_game (x, y, z del juego), sun_pos, earth_center,
    earth_radius, saturn_center, neptune_center, objects (por nombre), tris, image_bytes."""
    global _TMP
    _TMP = tmp_dir or tempfile.mkdtemp(prefix='cosmos_')
    os.makedirs(_TMP, exist_ok=True)
    STATS.clear()
    coll = collection or bpy.context.scene.collection
    sun = (Vector(sun_dir) if sun_dir is not None else SUN_DIR).normalized()
    rng = random.Random(seed)
    root = empty('nofog_cosmos', coll, size=100)

    gal_n = Vector((0.55, -0.25, 0.80)).normalized()
    gal_c = _basis(gal_n)[0]
    cells, foil, hull, rock = tex_tiles(seed)
    e_col, e_rough, e_lights, LAND = tex_earth(seed)
    M = {
        'sky': mat_glow('cosmos_sky', tex_sky(seed, tuple(gal_n), tuple(gal_c), tuple(sun)), 1.0),
        'stars': mat_glow('cosmos_stars', tex_palette(), 2.2, closest=True),
        'stars_bright': mat_glow('cosmos_stars_bright', bpy.data.images['cosmos_star_palette'], 4.0, closest=True),
        'sun': mat_glow('cosmos_sun', tex_sun(), 3.0, alpha=True),
        'earth': mat_lit('cosmos_earth', e_col, rough_img=e_rough, emit_img=e_lights, emit_strength=1.0),
        'clouds': mat_lit('cosmos_clouds', tex_clouds(seed), rough=1.0, alpha=True),
        'foil': mat_lit('cosmos_foil', foil, rough=0.38, metal=0.5),
        'cells': mat_lit('cosmos_cells', cells, rough=0.28, metal=0.25),
        'hull': mat_lit('cosmos_hull', hull, rough=0.55),
        'dark': mat_lit('cosmos_dark', None, color=(0.13, 0.13, 0.14), rough=0.5, metal=0.3),
        'rock': mat_lit('cosmos_rock', rock, rough=0.95),
    }
    build_sky(coll, root, M, rng)
    sun_ob = build_sun(coll, root, M, sun)
    earth_c, _ = build_earth(coll, root, M, rng, sun, seed, LAND)
    build_satellites(coll, root, M, rng, earth_c)
    saturn_c = build_saturn(coll, root, M, sun, seed)
    neptune_c = build_neptune(coll, root, M, sun, seed)
    build_belt(coll, root, M, rng, seed, keep_clear=(saturn_c, neptune_c))

    objs = {o.name: o for o in coll.objects if o.name.startswith(('nofog_', 'nocast_'))}
    imgs = [im for im in bpy.data.images if im.name.startswith('cosmos_')]
    return {
        'root': root,
        'sun_dir': sun.copy(),
        'sun_dir_game': to_game(sun),
        'sun_pos': sun_ob.location.copy(),
        'earth_center': earth_c.copy(),
        'earth_dir_game': to_game(earth_c.normalized()),
        'earth_radius': EARTH_R,
        'saturn_center': saturn_c.copy(),
        'neptune_center': neptune_c.copy(),
        'objects': objs,
        'tris': sum(STATS.values()),
        'stats': dict(STATS),
        'image_bytes': sum(im.packed_file.size for im in imgs if im.packed_file),
        'images': {im.name: (im.size[0], im.size[1], im.packed_file.size if im.packed_file else 0) for im in imgs},
    }
