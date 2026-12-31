import * as THREE from 'three';
import { groundHeight } from '../terrain.js';

// La Tumba del Faraón: qué se quita de en medio según la cámara. Solo dibujo.
// - En la vista general, cada cara de la pirámide (mallas con el mismo `pieza`), el macizo del norte y los muros de una sola
//   cara desaparecen si tapan el recorrido desde ese giro.
// - Jugando, un muro o una columna pegados a la cámara desaparecen: aunque no tapen la bola, se comían media pantalla.
// - Un bloque trampa que cruza entre la cámara y la bola se funde si tapa la bola, su aro o el césped de delante.

const HIGH = 9; // m: por debajo es la presentación o la cámara de juego, y la pirámide se ve entera
const CLOSE = 0.6; // m entre la cámara y la caja del muro
const TOWER = 1; // medio grueso (m) desde el que un muro es una torre: la cámara pasa entre las dos de la puerta
const RING = 0.32, AHEAD = [1, 2, 3]; // m: aro de la bola y césped de delante

/** ¿Corta el tramo de `a` a `b` la caja centrada en (x, z), de medios lados hw y hd, entre y0 e y1? */
function cutsBox(a, b, x, z, hw, hd, y0, y1) {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, x - hw, x + hw], [a.y, b.y - a.y, y0, y1], [a.z, b.z - a.z, z - hd, z + hd]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    const u = (lo - p) / d, v = (hi - p) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * ¿Tapa el bloque `m` ({ x, z, w, d, y, h }: centro, planta, suelo y altura de su cara de arriba) la bola, su aro o los 3 m de
 * delante? Un bloque que está más allá de la bola no cuenta: es la trampa que el jugador tiene que ver.
 */
export function blockHides(cam, ball, { x, z, w, d, y, h }) {
  const dx = ball.x - cam.x, dz = ball.z - cam.z, L = Math.hypot(dx, dz);
  if (L < 1e-3) return false;
  const ux = dx / L, uz = dz / L;
  const front = (x - cam.x) * ux + (z - cam.z) * uz - (Math.abs(ux) * w + Math.abs(uz) * d) / 2; // su cara más cercana
  if (front >= L - 0.05) return false;
  const floor = ball.y - 0.1, to = (f, s, up) => ({ x: ball.x + ux * f - uz * s, y: up, z: ball.z + uz * f + ux * s });
  const points = [to(0, 0, ball.y), to(0, 0, ball.y + 0.12), to(0, RING, floor), to(0, -RING, floor), to(-RING, 0, floor), ...AHEAD.map((f) => to(f, 0, floor))];
  return points.some((p) => cutsBox(cam, p, x, z, w / 2 + 0.04, d / 2 + 0.04, y, h));
}

/** Puntos del recorrido, cada metro: lo que tiene que verse en la vista general. */
function routeOf(course) {
  const legs = [[course.tee, ...(course.waypoints ?? []), course.cup], ...(course.portals ?? []).map((p) => [p.b, course.cup])], out = [];
  for (const pts of legs) for (let i = 0; i + 1 < pts.length; i++) {
    const [[ax, az], [bx, bz]] = [pts[i], pts[i + 1]], n = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; out.push(new THREE.Vector3(x, groundHeight(course, x, z) + 0.1, z)); }
  }
  return out;
}

/** Triángulos del mundo de unas mallas: [ax, ay, az, bx, ..., cz, ...]. */
function trianglesOf(meshes) {
  const out = [], v = new THREE.Vector3();
  for (const o of meshes) {
    const p = o.geometry.attributes.position, idx = o.geometry.index;
    for (let i = 0; i < (idx ?? p).count; i++) { v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld); out.push(v.x, v.y, v.z); }
  }
  return new Float32Array(out);
}

/**
 * Arena bajo la pirámide: el terreno del modelo tiene ahí su hueco, y al quitar una cara se veía el cielo por él. Sigue la
 * altura de las dunas de alrededor, con su mismo material y su textura, y nunca sube por encima de la pista. null sin dunas.
 */
function sandUnder(root, course) {
  let dunes = null;
  root.traverse((o) => { if (o.isMesh && /fondo_dunas/.test(o.name)) dunes = o; });
  const g = dunes?.geometry.attributes;
  if (!g?.uv) return null;
  const near = [], v = new THREE.Vector3(), ends = {};
  for (let i = 0; i < g.position.count; i++) {
    v.fromBufferAttribute(g.position, i).applyMatrix4(dunes.matrixWorld);
    if (v.x > -18 && v.x < 34 && v.z > -34 && v.z < 18) near.push([v.x, v.y, v.z]);
    // la textura va en planta: dos vértices alejados dan su escala en cada eje
    for (const [k, at, uv] of [['x', v.x, g.uv.getX(i)], ['z', v.z, g.uv.getY(i)]]) {
      const e = (ends[k] ??= { lo: [Infinity, 0], hi: [-Infinity, 0] });
      if (at < e.lo[0]) e.lo = [at, uv];
      if (at > e.hi[0]) e.hi = [at, uv];
    }
  }
  if (!near.length) return null;
  const uvAt = ({ lo, hi }, q) => lo[1] + ((q - lo[0]) / (hi[0] - lo[0])) * (hi[1] - lo[1]);
  const span = (a, b) => Array.from({ length: Math.ceil(b - a) + 1 }, (_, i) => a + ((b - a) * i) / Math.ceil(b - a));
  const [W, E, N] = [-11.5, 20.3, -9.55], xs = [...span(W, E), ...span(E, 26).slice(1)], zs = [...span(-26, N), ...span(N, 12).slice(1)]; // la sala empieza en E y N
  const pos = [], uv = [], col = [], idx = [];
  for (const z of zs) for (const x of xs) {
    let sum = 0, h = 0;
    for (const [a, y, b] of near) { const w = 1 / ((a - x) ** 2 + (b - z) ** 2 + 0.05) ** 2; sum += w; h += w * y; }
    const pista = groundHeight(course, Math.max(-20, Math.min(18, x)), z < N + 0.1 ? -7.1 : 0) - 0.25;
    pos.push(x, Math.min(h / sum, pista) - 0.06, z);
    uv.push(uvAt(ends.x, x), uvAt(ends.z, z));
    col.push(1, 1, 1);
  }
  const n = xs.length;
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < n; i++) {
    if (zs[j] >= N - 1e-6 && xs[i] < E - 1e-6) continue; // dentro de la sala, el suelo es el suyo
    const a = j * n + i;
    idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, dunes.material);
  mesh.name = 'arena-piramide';
  mesh.receiveShadow = true;
  mesh.visible = false;
  mesh.raycast = () => {};
  return mesh;
}

/** Devuelve null si el modelo no es el de la tumba. */
export function darVidaTumba(root, course) {
  const pieces = new Map(), walls = new Map(), own = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const from = (key) => { for (let n = o; n && n !== root.parent; n = n.parent) if (n.userData?.[key] !== undefined) return n.userData[key]; return null; };
    const pieza = from('pieza') ?? (/vis_macizo_norte/.test(o.name) || /vis_macizo_norte/.test(o.parent?.name ?? '') ? 'macizo' : null);
    if (pieza) pieces.set(pieza, [...(pieces.get(pieza) ?? []), o]);
    const seg = from('seg');
    if (!seg) return;
    const key = seg.join(), box = new THREE.Box3().setFromObject(o);
    if (walls.has(key)) walls.get(key).union(box); else walls.set(key, box);
  });
  if (![...pieces.keys()].some((k) => String(k).startsWith('piramide'))) return null;
  const list = [...pieces].map(([name, meshes]) => {
    const mats = new Map(); // los materiales del glb son compartidos: copias
    const copy = (m) => { if (!mats.has(m)) mats.set(m, Object.assign(m.clone(), { transparent: true })); return mats.get(m); };
    for (const o of meshes) o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
    own.push(...mats.values());
    return { name, meshes, mats: [...mats.values()], box: meshes.reduce((b, o) => b.union(new THREE.Box3().setFromObject(o)), new THREE.Box3()), tris: trianglesOf(meshes), hidden: false, opacity: null };
  });
  const sand = sandUnder(root, course);
  if (sand) root.add(sand);
  const route = routeOf(course), eye = new THREE.Vector3(), seen = new THREE.Vector3(1e9, 0, 0), ray = new THREE.Ray(), hit = new THREE.Vector3();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  let aerial = false;
  const covers = (s) => route.some((p) => {
    ray.origin.copy(eye);
    ray.direction.subVectors(p, eye).normalize();
    if (!s.box.containsPoint(eye) && !ray.intersectBox(s.box, hit)) return false;
    const far = p.distanceTo(eye) - 0.2;
    for (let i = 0; i < s.tris.length; i += 9) if (ray.intersectTriangle(A.fromArray(s.tris, i), B.fromArray(s.tris, i + 3), C.fromArray(s.tris, i + 6), false, hit) && hit.distanceTo(eye) < far) return true;
    return false;
  });
  return {
    list,
    update(t, ball, cam, overview) {
      eye.set(cam.x, cam.y, cam.z);
      const was = aerial;
      aerial = !!overview && eye.y > HIGH;
      if (aerial && (!was || seen.distanceToSquared(eye) > 0.09)) { // con la cámara quieta, vale lo ya mirado
        seen.copy(eye);
        for (const s of list) s.hidden = covers(s);
      }
      if (sand) sand.visible = list.some((s) => s.opacity !== null && s.opacity < 1);
      for (const s of list) {
        const goal = aerial && s.hidden ? 0 : 1;
        if (s.opacity === goal) continue;
        s.opacity = s.opacity === null || Math.abs(goal - s.opacity) < 0.01 ? goal : s.opacity + (goal - s.opacity) * 0.2;
        const solid = s.opacity > 0.95;
        for (const m of s.mats) { m.opacity = s.opacity; m.depthWrite = solid; }
        for (const o of s.meshes) o.renderOrder = solid ? -1 : 6; // enteras, antes que luces y llamas
      }
    },
    /** 0 si este muro del modelo tiene que desaparecer del todo; null si manda la regla de siempre. */
    wallGoal(w) {
      if (!w.model) return null;
      if (aerial) return w.front && (eye.x - w.a[0]) * w.front[0] + (eye.z - w.a[1]) * w.front[1] < 0 ? 0 : null; // visto por detrás
      const box = w.thick < TOWER ? walls.get([...w.a, ...w.b].join()) : null;
      return box && box.distanceToPoint(eye) < CLOSE ? 0 : null;
    },
    dispose() { for (const m of own) m.dispose(); sand?.removeFromParent(); sand?.geometry.dispose(); },
  };
}
