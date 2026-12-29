"""Prepara la malla de La Galaxia Arcoíris: del trazado (layout.json) a caras con UV y altura.

Va aparte de build_galaxia.py porque el Python de Blender no trae shapely. build_galaxia.py lo llama así:
    python malla.py salida.json
Solo lee layout.json. No importa trazado.py: ejecutarlo reescribe courses.js.

Las UV del suelo son (lado, s) en metros: lado de -hw a hw a través de la cinta y s a lo largo de la línea central.
"""
import hashlib
import json
import math
import random
import subprocess
import sys
from pathlib import Path

from shapely import constrained_delaunay_triangles
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, unary_union
from shapely.prepared import prep

HERE = Path(__file__).resolve().parent
CUP_R = 0.24
REPITE = 4.0      # metros de cinta por repetición de la textura

raw = (HERE / 'layout.json').read_bytes()
L = json.loads(raw)
HW, LINEA, CUP, RN = L['hw'], L['linea'], L['cup'], L['nucleo']
BANDA = HW - 0.15  # las siete bandas; los 15 cm de cada lado quedan bajo la barandilla o el aviso
BORDE = HW + 0.015
out = Path(sys.argv[1]).resolve()

PTS, IDX = [], {}


def clave(x, z):
    return round(x, 4), round(z, 4)


def P(x, z):
    """Apunta un punto para pedir su altura; devuelve su índice."""
    k = clave(x, z)
    if k not in IDX:
        IDX[k] = len(PTS)
        PTS.append(k)
    return IDX[k]


def alturas(pts):
    a, b = out.with_name('puntos.json'), out.with_name('alturas.json')
    a.write_text(json.dumps(pts))
    subprocess.run(['node', str(HERE / 'export_layout.mjs'), str(a), str(b)], check=True)
    return json.loads(b.read_text())


def partes(g):
    if g.is_empty:
        return []
    if g.geom_type in ('Polygon', 'LineString'):
        return [g]
    return [q for p in getattr(g, 'geoms', []) for q in partes(p)]


def unir(g):
    """Líneas sueltas -> tramos continuos."""
    ls = [p for p in partes(g) if p.geom_type == 'LineString']
    return partes(linemerge(ls)) if len(ls) > 1 else ls


def polis(g, a=1e-6):
    return [p for p in partes(g) if p.geom_type == 'Polygon' and p.area > a]


def triangulos(g):
    return [t.exterior.coords[:3] for t in polis(constrained_delaunay_triangles(g), 1e-8)]


# ---------- línea central ----------
def normales(pts):
    n = []
    for i in range(len(pts)):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
        dx, dz = b[0] - a[0], b[1] - a[1]
        l = math.hypot(dx, dz)
        n.append((dz / l, -dx / l))      # izquierda según se avanza (z crece hacia abajo)
    return n


NRM = normales(LINEA)
FIN = LINEA[-1][2]


def marco(s):
    """Punto y normal izquierda de la línea central en s."""
    lo, hi = 0, len(LINEA) - 1
    while hi - lo > 1:
        m = (lo + hi) // 2
        if LINEA[m][2] <= s:
            lo = m
        else:
            hi = m
    a, b = LINEA[lo], LINEA[hi]
    t = (s - a[2]) / (b[2] - a[2])
    na, nb = NRM[lo], NRM[hi]
    nx, nz = na[0] + (nb[0] - na[0]) * t, na[1] + (nb[1] - na[1]) * t
    l = math.hypot(nx, nz)
    return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, nx / l, nz / l


linea = LineString([(x, z) for x, z, _ in LINEA])
cinta = linea.buffer(HW, cap_style=2, join_style=1, quad_segs=8)
suelo = Polygon(L['suelo'])
vacio = unary_union([Polygon(p).buffer(0) for p in [*L['bordes'], L['hueco'], L['labio']]])
visible = max(polis(suelo.difference(vacio)), key=lambda p: p.area)
visible = Polygon(visible.exterior)
copa = Point(CUP).buffer(CUP_R, quad_segs=12)
disco = Point(CUP).buffer(RN, quad_segs=24)


# ---------- suelo ----------
def cinta_celdas(cortes, lados, zona):
    """Celdas (s, lado) recortadas a la zona, con sus UV."""
    pz = prep(zona)
    tris = []
    fr = [marco(s) for s in cortes]
    for i in range(len(cortes) - 1):
        s0, s1, A, B = cortes[i], cortes[i + 1], fr[i], fr[i + 1]

        def uvde(p):
            t = 0.5
            for _ in range(6):
                cx, cz = A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t
                nx, nz = A[2] + (B[2] - A[2]) * t, A[3] + (B[3] - A[3]) * t
                k = math.hypot(nx, nz)
                nx, nz = nx / k, nz / k
                lat = (p[0] - cx) * nx + (p[1] - cz) * nz
                dx, dz = B[0] - A[0] + (B[2] - A[2]) * lat, B[1] - A[1] + (B[3] - A[3]) * lat
                t += ((p[0] - cx - nx * lat) * dx + (p[1] - cz - nz * lat) * dz) / (dx * dx + dz * dz)
            return lat, s0 + (s1 - s0) * t
        for l0, l1 in zip(lados, lados[1:]):
            q = [(f[0] + f[2] * l, f[1] + f[3] * l) for f, l in ((A, l0), (B, l0), (B, l1), (A, l1))]
            c = Polygon(q)
            if not c.is_valid or c.area < 1e-9 or not pz.intersects(c):
                continue
            if pz.contains(c):
                uv = [(l0, s0), (l0, s1), (l1, s1), (l1, s0)]
                tris += [[(*q[k], *uv[k]) for k in t] for t in ((0, 1, 2), (0, 2, 3))]
                continue
            for g in polis(zona.intersection(c)):
                tris += [[(*p, *uvde(p)) for p in t] for t in triangulos(g)]
    return tris


def faldon_celdas(zona, paso):
    """Plataformas fuera de la cinta: rejilla recortada, UV en metros del plano."""
    tris = []
    for z in polis(zona, 1e-5):
        x0, z0, x1, z1 = z.bounds
        nx, nz = max(1, math.ceil((x1 - x0) / paso)), max(1, math.ceil((z1 - z0) / paso))
        dx, dz = (x1 - x0) / nx, (z1 - z0) / nz
        for i in range(nx):
            for j in range(nz):
                c = box(x0 + dx * i, z0 + dz * j, x0 + dx * (i + 1), z0 + dz * (j + 1))
                for g in polis(z.intersection(c)):
                    tris += [[(*p, *p) for p in t] for t in triangulos(g)]
    return tris


def disco_celdas(radios, n, zona):
    """El núcleo: anillos concéntricos alrededor del hoyo. Lado = radio, s = ángulo (dos repeticiones por vuelta)."""
    pz = prep(zona)
    tris = []
    r0, r1 = CUP_R + 0.08, RN - 0.15

    def lat(r):
        return BANDA - (r - r0) / (r1 - r0) * 2 * BANDA
    for a, b in zip(radios, radios[1:]):
        for k in range(n):
            t0, t1 = math.tau * k / n, math.tau * (k + 1) / n
            q = [(CUP[0] + r * math.cos(t), CUP[1] + r * math.sin(t)) for r, t in ((a, t0), (b, t0), (b, t1), (a, t1))]
            c = Polygon(q)
            if not pz.intersects(c):
                continue
            v0, v1 = k / n * 2 * REPITE, (k + 1) / n * 2 * REPITE
            uv = [(lat(a), v0), (lat(b), v0), (lat(b), v1), (lat(a), v1)]
            if pz.contains(c):
                tris += [[(*q[i], *uv[i]) for i in t] for t in ((0, 1, 2), (0, 2, 3))]
                continue
            for g in polis(zona.intersection(c)):
                for t in triangulos(g):
                    f = []
                    for p in t:
                        th = math.atan2(p[1] - CUP[1], p[0] - CUP[0]) % math.tau
                        if th < t0 - 0.5:
                            th += math.tau
                        elif th > t1 + 0.5:
                            th -= math.tau
                        f.append((*p, lat(math.hypot(p[0] - CUP[0], p[1] - CUP[1])), th / math.tau * 2 * REPITE))
                    tris.append(f)
    return tris


# más cortes donde la altura cambia
finos = [i * 0.1 for i in range(int(FIN / 0.1) + 1)]
hc = [a[0] for a in alturas([marco(s)[:2] for s in finos])['alturas']]
cortes, ult = [0.0], 0.0
for i, s in enumerate(finos[1:], 1):
    v = hc[max(0, i - 5):i + 6]
    f, f2 = marco(s), marco(max(0, s - 0.4))
    recto = abs(f[2] * f2[3] - f[3] * f2[2]) < 1e-3
    if s - ult >= (0.1 if max(v) - min(v) > 1e-4 else 0.4 if recto else 0.2) - 1e-6:
        cortes.append(s)
        ult = s
if FIN - cortes[-1] < 0.02:
    cortes.pop()
cortes.append(FIN)
lados = [-BORDE, *[-BANDA + 2 * BANDA * k / 7 for k in range(8)], BORDE]
z_disco = visible.intersection(disco).difference(copa)
z_cinta = visible.intersection(cinta).difference(disco)
z_fald = visible.difference(cinta).difference(disco)
radios = [CUP_R - 0.02, 0.27, 0.3, 0.36, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05, 1.15, 1.22, 1.3, 1.6, 1.95, RN + 0.01]
capas = {
    'cinta': cinta_celdas(cortes, lados, z_cinta),
    'nucleo': disco_celdas(radios, 72, z_disco),
    'faldon': faldon_celdas(z_fald, 0.6),
}
# la panza: lo mismo, más grueso y metido 0,2 m
panza = visible.buffer(-0.2)
gordos = [c for i, c in enumerate(cortes[:-1]) if i % 2 == 0] + [FIN]
capas['panza'] = cinta_celdas(gordos, [-BORDE, 0, BORDE], panza.intersection(cinta)) + faldon_celdas(panza.difference(cinta), 1.5)


# ---------- caminos ----------
def camino(ls, cerrado=False, paso=0.4, metido=0.08):
    """Puntos cada <= paso con la normal hacia dentro del suelo: [i, i_ref, nx, nz, k, liso, d]."""
    c = list(ls.coords)
    if cerrado and c[0] == c[-1]:
        c = c[:-1]
    lim = [c[0]]
    for p in c[1:]:
        if math.dist(p, lim[-1]) > 0.012:
            lim.append(p)
    c, n = lim, len(lim)
    seg = []
    for i in range(n if cerrado else n - 1):
        a, b = c[i], c[(i + 1) % n]
        l = math.dist(a, b)
        seg.append(((b[1] - a[1]) / l, -(b[0] - a[0]) / l, l))
    filas, d = [], 0.0
    for i in range(n):
        s1 = seg[i] if i < len(seg) else seg[-1]
        s0 = seg[i - 1] if cerrado or i > 0 else seg[0]
        mx, mz = s0[0] + s1[0], s0[1] + s1[1]
        m = math.hypot(mx, mz) or 1
        mx, mz = mx / m, mz / m
        cs = max(0.45, mx * s1[0] + mz * s1[1])
        filas.append((c[i], mx, mz, 1 / cs, s0[0] * s1[0] + s0[1] * s1[1] > 0.8, d))
        if i < len(seg):
            a, b = c[i], c[(i + 1) % n]
            k = max(1, math.ceil(s1[2] / paso))
            for j in range(1, k):
                filas.append(((a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k), s1[0], s1[1], 1, True, d + s1[2] * j / k))
            d += s1[2]
    if cerrado:
        filas.append((*filas[0][:5], d))
    votos = sum(1 if suelo.contains(Point(f[0][0] + f[1] * 0.1, f[0][1] + f[2] * 0.1)) else -1 for f in filas[::3])
    sg = 1 if votos >= 0 else -1
    return [[P(*f[0]), P(f[0][0] + f[1] * sg * metido, f[0][1] + f[2] * sg * metido), f[1] * sg, f[2] * sg, f[3], bool(f[4]), f[5]] for f in filas]


def cada(ls, paso, ini):
    """Puntos repartidos cada ~paso con la normal hacia dentro."""
    n = max(1, round((ls.length - 2 * ini) / paso))
    res = []
    for k in range(n + 1):
        d = ini + (ls.length - 2 * ini) * k / n
        a, b, p = ls.interpolate(max(0, d - 0.05)), ls.interpolate(min(ls.length, d + 0.05)), ls.interpolate(d)
        l = math.dist((a.x, a.y), (b.x, b.y)) or 1
        nx, nz = (b.y - a.y) / l, -(b.x - a.x) / l
        if not suelo.contains(Point(p.x + nx * 0.1, p.y + nz * 0.1)):
            nx, nz = -nx, -nz
        res.append([P(p.x, p.y), P(p.x + nx * 0.08, p.y + nz * 0.08), nx, nz])
    return res


contorno = LineString([*L['contorno'], L['contorno'][0]])
quita = vacio.buffer(0.02)
baranda = [g for g in unir(contorno.difference(quita)) if g.length > 0.3]
# el contorno se simplifica a 2,5 cm: el filo del suelo que no queda bajo la barandilla es el que lleva aviso
filo = visible.exterior
tapado = unary_union([b.buffer(0.17, cap_style=2) for b in baranda])
avisos = [g for g in unir(LineString(filo.coords).difference(tapado)) if g.length > 0.25]

# muros laterales de las rampas: el motor los oculta con los demás, así que también llevan barandilla
rampas = []
for a, b in alturas([[0, 0]])['muros']:
    m = LineString([a, b])
    if m.intersection(contorno.buffer(0.05)).length < 0.5:
        rampas += [g for g in partes(m.difference(quita)) if g.length > 0.3]

costillas = []
s = 1.0
while s < FIN - 1.5:
    x, z, nx, nz = marco(s)
    g = LineString([(x - nx * HW, z - nz * HW), (x + nx * HW, z + nz * HW)]).intersection(visible)
    g = max(partes(g), key=lambda q: q.length, default=None)
    if g is not None and g.length > 0.9 and math.dist((x, z), CUP) > 1.4:
        a, b = g.coords[0], g.coords[-1]
        costillas.append([P(*a), P(*b), P((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), s])
    s += 3.0
largueros = []
dentro = visible.buffer(-0.12)
for lado in (-0.46 * HW, 0.46 * HW):
    fr = [marco(0.3 * k) for k in range(int((FIN - 2.2) / 0.3) + 1)]
    for g in partes(LineString([(f[0] + f[2] * lado, f[1] + f[3] * lado) for f in fr]).intersection(dentro)):
        if g.length > 1:
            largueros.append([P(*g.interpolate(min(g.length, 0.3 * k)).coords[0]) for k in range(int(g.length / 0.3) + 1)])

# fronteras entre la cinta y el núcleo, y entre la cinta y las plataformas: filete de latón
libre = visible.buffer(-0.16)
lineas = unir(disco.exterior.intersection(libre)) + unir(cinta.exterior.intersection(z_fald.buffer(0.02)).intersection(libre))
filete = [camino(g, paso=0.2, metido=0) for g in lineas if g.length > 0.4]

datos = {
    'capas': {k: [[[P(p[0], p[1]), p[2], p[3]] for p in t] for t in v] for k, v in capas.items()},
    'baranda': [camino(g) for g in baranda],
    'rampas': [camino(g, metido=0) for g in rampas],
    'canto': [camino(filo, True)],
    'aviso': [camino(g) for g in avisos],
    'filete': filete,
    'bolardos': [q for g in baranda for q in cada(g, 3.0, 0.12)],
    'luces': cada(LineString(filo.coords), 0.7, 0.3),
    'costillas': costillas, 'largueros': largueros,
    'eje': [[P(*marco(k * 0.5)[:2]), k * 0.5] for k in range(int(FIN / 0.5))],
    'contorno': L['contorno'], 'hw': HW, 'banda': BANDA, 'repite': REPITE, 'huella': hashlib.sha1(raw).hexdigest(),
}

# ---------- comprobaciones: área y altura de la malla contra groundHeight en puntos al azar ----------
rng = random.Random(1)
tri = [t for k in ('cinta', 'nucleo', 'faldon') for t in capas[k]]
area = sum(Polygon([q[:2] for q in t]).area for t in tri)
prueba = []
for t in rng.sample(tri, min(9000, len(tri))):
    a, b = rng.random(), rng.random()
    if a + b > 1:
        a, b = 1 - a, 1 - b
    prueba.append((t, a, b, [t[0][i] + (t[1][i] - t[0][i]) * a + (t[2][i] - t[0][i]) * b for i in (0, 1)]))
base = len(PTS)
res = alturas([list(p) for p in PTS] + [p[3] for p in prueba])
H = res['alturas']


def alto(q):
    return H[IDX[clave(q[0], q[1])]][0]


err = []
for (t, a, b, p), h in zip(prueba, H[base:]):
    y = [alto(q) for q in t]
    err.append((round(abs(y[0] + (y[1] - y[0]) * a + (y[2] - y[0]) * b - h[0]), 5), [round(v, 2) for v in p]))
err.sort(reverse=True)
datos['puntos'] = [[*p, *h] for p, h in zip(PTS, H)]
datos['hoyo'] = res['hoyo']
datos['informe'] = {
    'area_suelo': round(visible.difference(copa).area, 3), 'area_malla': round(area, 3),
    'error_altura_max': err[0], 'error_altura_p99': err[len(err) // 100][0],
    'triangulos_con_escalon': sum(1 for t in tri if max(map(alto, t)) - min(map(alto, t)) > 0.4),
}
out.write_text(json.dumps(datos))
print('malla:', {k: len(v) for k, v in capas.items()}, 'barandillas', [round(b.length, 1) for b in baranda], 'avisos', [round(b.length, 1) for b in avisos], 'rampas', len(rampas))
print('informe:', datos['informe'])
