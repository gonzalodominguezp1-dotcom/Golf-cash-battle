// La vida de La Fortaleza de los Espectros: lo que se mueve alrededor de su modelo. Solo dibujo.
//
// - El modelo trae en su nodo raíz la propiedad `fortaleza` con los sitios (01-TOOLS/blender/fortaleza/CONTRATO.md). Una
//   lista vacía o que falta solo quita lo suyo.
// - Cielo, mar, agua, haces, brumas y escarcha salen de fortalezaAire.js; las llamas, de fuegoModelo.js; los espectros, de
//   espectro.js. Una llamada de dibujo cada uno.
// - Lo que tiene que ver con jugar se mueve siempre, también con movimiento reducido (still): las varas de los péndulos,
//   que siguen a su hoja, y las masas altas (`vis_alto_*`), que se aclaran cuando tapan la bola. Lo demás queda quieto.
// - No devuelve `tension`: la de este hoyo la da su sonido (audio/fortalezaObstaculos.js).
import * as THREE from 'three';
import { moverPos } from '../../physics.js';
import { groundHeight } from '../terrain.js';
import { makeWraiths } from './espectro.js';
import { hash, makeBeams, makeDungeonWater, makeFrost, makeMists, makeStormSea, makeStormSky } from './fortalezaAire.js';
import { makeModelFires } from './fuegoModelo.js';
import { PRISON_TOP } from './obstaculos.js';

const TAU = Math.PI * 2;
export const Y_MAR = -13;
const FLAME = '#86b4d2'; // fuego pálido, sin calor
/** Espectros que vuelan alrededor de las almenas y en corro sobre el hoyo, por calidad. */
export const ESPECTROS = { low: { almenas: 14, corro: 4 }, medium: { almenas: 26, corro: 6 }, high: { almenas: 34, corro: 8 } };
/** Opacidad de las masas altas: entera; sobre el recorrido en la vista aérea; y sobre la bola, el hoyo o la cámara. */
export const ALTO = { solid: 1, map: 0.24, clear: 0.14 };

const FIELDS = { antorchas: 3, braseros: 3, rendijas: 5, almenas: 3, fijos: 5, rompientes: 2, agua: 5, goteras: 3 };
/** Lee `fortaleza` del nodo raíz del modelo. Devuelve todas las listas, sin las filas mal formadas, o null si no es un objeto. */
export function parseFortaleza(raw) {
  let v = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return null; } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  return Object.fromEntries(Object.entries(FIELDS).map(([k, n]) => [k, (Array.isArray(v[k]) ? v[k] : []).filter((p) => Array.isArray(p) && p.length === n && p.every(Number.isFinite))]));
}

// ---------- espectros ----------
/** Los que vuelan alrededor de las torres, siempre más altos que `floor`: nunca bajan a la pista. Sin almenas, ninguno. */
export function bandada(almenas, n, floor = 7.4) {
  if (!almenas.length) return [];
  return Array.from({ length: n }, (_, i) => {
    const [x, y, z] = almenas[i % almenas.length], a = hash(i + 1), b = hash(i + 41), c = hash(i + 83);
    return { x, y: Math.max(floor, y + 0.4) + b * 2.6, z, r: 2.4 + a * 3.8, speed: (i % 2 ? -1 : 1) * (0.16 + c * 0.2), phase: a * TAU, oval: 0.7 + b * 0.5, bob: 0.35 + c * 0.4, h: 2.2 + b * 1.1, lean: 0.35 + a * 0.35, seed: c };
  });
}
const CORRO = { r: 6.7, up: 4.6 }; // por fuera de la cima y por encima de las bóvedas de los lados
/** El corro que gira despacio alrededor del hoyo, fuera de la zona de juego. */
export const corro = (course, n) => Array.from({ length: n }, (_, i) => ({
  x: course.cup[0], y: groundHeight(course, ...course.cup) + CORRO.up + 0.5 * hash(i + 7), z: course.cup[1], r: CORRO.r, speed: 0.11, phase: (i / n) * TAU, oval: 1, bob: 0.25, h: 2.3 + 0.5 * hash(i + 19), lean: 0.22, seed: hash(i + 31),
}));
const quietos = (fijos) => fijos.map(([x, y, z, turn, h], i) => ({ x, y, z, r: 0, bob: 0.09, h, turn, lean: 0.04, seed: hash(i + 61) }));

// ---------- brumas ----------
/** Todas las bocanadas del hoyo: niebla de la base y de lo alto, rociones, rendijas, vaho y goteras. */
export function brumas(course, data, level) {
  const q = { low: 0.4, medium: 0.7, high: 1 }[level] ?? 1, n = (v) => Math.max(1, Math.round(v * q)), out = [];
  const some = (list, max) => list.filter((_, i) => i % Math.ceil(list.length / Math.max(1, n(max))) === 0);
  // al pie del acantilado: un anillo por fuera de la isla, sobre el mar
  for (let i = 0, N = n(38); i < N; i++) {
    const a = ((i + hash(i) * 0.7) / N) * TAU, k = 1 + hash(i + 9) * 0.35;
    out.push({ at: [Math.cos(a) * 21 * k, Y_MAR + 1.8 + hash(i + 3) * 4.5, 5 + Math.sin(a) * 34 * k], size: 7 + hash(i + 5) * 4, grow: 1.35, flat: 0.42, move: [-Math.sin(a) * 6, 0.8, Math.cos(a) * 6], life: 16 + hash(i + 2) * 9, phase: hash(i + 13), alpha: 0.8, tint: 0xa9b8c4 });
  }
  // en lo alto, enganchada a las torres
  some(data.almenas, 12).forEach(([x, y, z], i) => out.push({ at: [x - 3, y - 1.5 + hash(i) * 2, z], size: 4.5 + hash(i + 5) * 2.5, grow: 1.5, flat: 0.4, move: [6, 0.4, 1.5], life: 14 + hash(i + 2) * 8, phase: hash(i + 23), alpha: 0.55, tint: 0x93a3b0 }));
  // rociones: la ola que rompe sube por la roca y cae
  some(data.rompientes, 20).forEach(([x, z], i) => {
    const l = Math.hypot(x, z - 5) || 1;
    // nace separado de la roca: pegado a ella se vería cortado
    out.push({ at: [x + (x / l) * 1.9, Y_MAR, z + ((z - 5) / l) * 1.9], size: 1.3 + hash(i + 5) * 1.2, grow: 2.1, move: [(x / l) * 1.6, 0.4, ((z - 5) / l) * 1.6], arc: 3 + hash(i) * 2.6, life: 3.6 + hash(i + 2) * 2.4, phase: hash(i + 33), alpha: 0.62, tint: 0xdfe8ee });
  });
  // bocanadas de bruma marina que entran por las rendijas y caen al suelo
  some(data.rendijas, 18).forEach(([x, y, z, dx, dz], i) => {
    const l = Math.hypot(dx, dz) || 1;
    out.push({ at: [x, y - 0.3, z], size: 0.35, grow: 2.6, flat: 0.7, move: [(dx / l) * 1.9, -1.4, (dz / l) * 1.9], life: 5 + hash(i) * 3, phase: hash(i + 43), alpha: 0.2, tint: 0xb7c9d6 });
  });
  // vaho helado de los espectros quietos: cae del bajo de la túnica y se abre
  data.fijos.forEach(([x, y, z, turn, h], i) => {
    for (let k = 0, N = n(5); k < N; k++) {
      const a = turn + (k / N - 0.4) * 2.4;
      out.push({ at: [x, y + h * 0.12, z], size: 0.4, grow: 2.4, flat: 0.55, move: [Math.sin(a) * 1.5, -0.25, Math.cos(a) * 1.5], life: 5.5 + k * 0.6, phase: hash(i * 7 + k), alpha: 0.26, tint: 0xc9e6f6 });
    }
  });
  // goteras: caen acelerando (arc = alto / 4 da una caída libre)
  data.goteras.slice(0, n(24)).forEach(([x, y, z], i) => {
    const fall = Math.max(0.5, y - groundHeight(course, x, z));
    out.push({ at: [x, y, z], size: 0.028, grow: 1, flat: 2.6, move: [0, -fall, 0], arc: fall / 4, life: 1.6 + hash(i) * 1.6, phase: hash(i + 53), alpha: 1, tint: 0xd6ebf6 });
  });
  return out;
}

// ---------- varas de los péndulos ----------
/** Los bloques que la familia `prison` dibuja como hoja de péndulo: más hondos que anchos (obstaculos.js). */
export const pendulos = (course) => (course.movers ?? []).filter((m) => m.d / m.w >= 1.6);
/** Del suelo al eje del péndulo (m). Corto a propósito: cuanto más corto, más se ve la inclinación. */
export const PENDULO_H = 3.4;
/**
 * Balanceo de una hoja: gira alrededor de su eje, con su vara, y su centro cae siempre donde la física tiene el bloque.
 * `angle` va en rotation.x; `up` es lo que sube al alejarse del centro.
 */
export function balanceo(m, t) {
  const angle = -Math.asin((moverPos(m, t).z - m.z) / PENDULO_H);
  return { angle, up: PENDULO_H * (1 - Math.cos(angle)) };
}
/** Eje, colgante y vara de cada péndulo: el colgante baja de la bóveda; la vara acaba en el mango de su hoja. */
function makeRods(course, top) {
  const list = pendulos(course);
  if (!list.length) return null;
  const geo = new THREE.CylinderGeometry(0.045, 0.055, 1, 7), mat = new THREE.MeshStandardMaterial({ color: 0x68727c, roughness: 0.6, metalness: 0.2 });
  const hub = new THREE.CylinderGeometry(0.16, 0.16, 0.34, 10).rotateZ(Math.PI / 2);
  const rods = new THREE.InstancedMesh(geo, mat, list.length * 2), hubs = new THREE.InstancedMesh(hub, mat, list.length);
  const pins = list.map((m) => new THREE.Vector3(m.x, groundHeight(course, m.x, m.z) + PENDULO_H, m.z)), L = PENDULO_H - PRISON_TOP + 0.03;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
  pins.forEach((p, i) => {
    hubs.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z));
    rods.setMatrixAt(list.length + i, M.compose(P.set(p.x, (p.y + top) / 2, p.z), Q, S.set(1.5, top - p.y, 1.5)));
  });
  S.set(1, L, 1);
  const ends = pins.map(() => new THREE.Vector3());
  const group = new THREE.Group();
  group.name = 'fort_varas';
  for (const o of [rods, hubs]) { o.frustumCulled = false; group.add(o); }
  return {
    group, pins, ends,
    update(t) {
      list.forEach((m, i) => {
        Q.setFromAxisAngle(X, balanceo(m, t).angle);
        ends[i].set(0, -L, 0).applyQuaternion(Q).add(pins[i]);
        rods.setMatrixAt(i, M.compose(P.addVectors(pins[i], ends[i]).multiplyScalar(0.5), Q, S));
      });
      rods.instanceMatrix.needsUpdate = true;
    },
    dispose() { geo.dispose(); hub.dispose(); mat.dispose(); rods.dispose(); hubs.dispose(); group.removeFromParent(); },
  };
}

// ---------- masas altas ----------
/**
 * Torres, murallas y arbotantes del modelo (`vis_alto_*`): enteros mientras no estorban. Se aclaran si tapan la bola o si la
 * cámara está dentro. El hoyo cuenta con la bola cerca (desde la salida, la portada y la torre se ven enteras) y, como el
 * recorrido, en la vista aérea mirando de verdad desde arriba: en la presentación, a ras, la fortaleza sale entera.
 */
const NEAR_CUP = 9; // m
/** ¿Mira la cámara hacia ese punto desde arriba (más de unos 35°)? */
const steep = (eye, p) => eye.y - p.y > 0.7 * Math.hypot(eye.x - p.x, eye.z - p.z);
/** Paños de las mallas de más de `min` m²: [ax, ay, az, bx, ..., cz, ...] en el mundo. Bastan para saber si algo tapa la vista. */
function panes(meshes, min = 0.02) {
  const out = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e = new THREE.Vector3(), f = new THREE.Vector3();
  for (const o of meshes) {
    const p = o.geometry.attributes.position, idx = o.geometry.index, n = (idx ?? p).count;
    for (let i = 0; i < n; i += 3) {
      v.forEach((q, k) => q.fromBufferAttribute(p, idx ? idx.getX(i + k) : i + k).applyMatrix4(o.matrixWorld));
      if (e.subVectors(v[1], v[0]).cross(f.subVectors(v[2], v[0])).length() / 2 > min) for (const q of v) out.push(q.x, q.y, q.z);
    }
  }
  return new Float32Array(out);
}
/**
 * reach: más lejos de la bola, nada se aclara por ella (la presentación por fuera).
 * exact: solo se aclara lo que tapa la bola con un paño de verdad, y no por estar la cámara dentro de su caja (una plaza redonda
 * o un túnel la llenan de aire). Los nodos con el mismo `pieza` en sus extras (uno por material) se aclaran juntos.
 */
export function makeHeights(root, course, { onFade = null, reach = Infinity, exact = false } = {}) {
  const clear = exact ? 0 : ALTO.clear; // lo exacto desaparece del todo: un velo pegado a la cámara ensucia la vista
  const list = [], own = [], taken = new Set();
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    // las mallas de un grupo suelen llamarse como él (`_1`, `_2`): ya van con su grupo
    if (taken.has(node) || !/^(nocast_|nofog_)*vis_alto_/i.test(node.name)) return;
    node.traverse((o) => taken.add(o));
    // un nodo con varios materiales llega como grupo de mallas: todas a la vez. Los materiales del glb son compartidos: copias
    const meshes = [], mats = new Map();
    node.traverse((o) => {
      if (!o.isMesh) return;
      const copy = (m) => { if (!mats.has(m)) mats.set(m, Object.assign(m.clone(), { transparent: true })); return mats.get(m); };
      o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material);
      meshes.push(o);
    });
    if (!meshes.length) return;
    own.push(...mats.values());
    const parts = [...mats].map(([from, mat]) => ({ mat, base: from.opacity, write: from.depthWrite })), box = new THREE.Box3().setFromObject(node), pieza = node.userData.pieza;
    const mate = pieza && list.find((s) => s.pieza === pieza);
    if (mate) { mate.meshes.push(...meshes); mate.mats.push(...parts); mate.box.union(box); return; }
    list.push({ name: node.name, pieza, meshes, mats: parts, box, opacity: null });
  });
  const spot = ([x, z]) => new THREE.Vector3(x, groundHeight(course, x, z) + 0.1, z), cup = spot(course.cup);
  const route = [course.tee, ...(course.waypoints ?? []), ...(course.movers ?? []).map((m) => [m.x, m.z]), ...(course.portals ?? []).flatMap((p) => [p.a, p.b])].map(spot);
  const eye = new THREE.Vector3(), at = new THREE.Vector3(), ray = new THREE.Ray(), hit = new THREE.Vector3();
  const covers = (box, to) => {
    ray.origin.copy(eye);
    ray.direction.subVectors(to, eye).normalize();
    return !!ray.intersectBox(box, hit) && hit.distanceTo(eye) < to.distanceTo(eye);
  };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), side = new THREE.Vector3(), aim = new THREE.Vector3(), seen = new THREE.Vector3(1e9, 0, 0), seenAt = new THREE.Vector3();
  if (exact) for (const s of list) { s.panes = panes(s.meshes); s.hides = false; }
  /** ¿Hay un paño entre la cámara y la bola? Mira al centro y a los dos lados: basta con que se tape más de uno. */
  const hides = (s) => {
    let n = 0;
    side.set(at.z - eye.z, 0, eye.x - at.x).normalize();
    for (const k of [0, 0.22, -0.22]) {
      if (!covers(s.box, aim.copy(at).addScaledVector(side, k))) continue; // deja puesto ray
      const far = aim.distanceTo(eye) - 0.15, p = s.panes;
      for (let i = 0; i < p.length; i += 9) {
        A.fromArray(p, i); B.fromArray(p, i + 3); C.fromArray(p, i + 6);
        if (ray.intersectTriangle(A, B, C, false, hit) && hit.distanceTo(eye) < far) { n++; break; }
      }
    }
    return n > 1;
  };
  return {
    list,
    update(ball, cam, overview) {
      if (cam) eye.set(cam.x, cam.y, cam.z);
      if (ball) at.set(ball.x, ball.y, ball.z);
      const cupCounts = cam && (overview ? steep(eye, cup) : ball && Math.hypot(ball.x - cup.x, ball.z - cup.z) < NEAR_CUP);
      const close = ball && eye.distanceTo(at) < reach;
      if (exact && close && (seen.distanceToSquared(eye) > 0.0025 || seenAt.distanceToSquared(at) > 0.0025)) { // con todo quieto, vale lo ya mirado
        seen.copy(eye);
        seenAt.copy(at);
        for (const s of list) s.hides = hides(s);
      }
      for (const s of list) {
        const goal = !cam ? ALTO.solid
          : (exact ? close && s.hides : s.box.containsPoint(eye) || (close && covers(s.box, at))) || (cupCounts && (!exact || overview) && covers(s.box, cup)) ? clear
          : overview && route.some((p) => steep(eye, p) && covers(s.box, p)) ? ALTO.map : ALTO.solid;
        if (s.opacity === goal) continue;
        s.opacity = s.opacity === null || Math.abs(goal - s.opacity) < 0.01 ? goal : s.opacity + (goal - s.opacity) * 0.16;
        onFade?.(s);
        const solid = s.opacity > 0.95;
        for (const { mat, base, write } of s.mats) { mat.opacity = base * s.opacity; mat.depthWrite = write && solid; }
        for (const o of s.meshes) o.renderOrder = solid ? -1 : 6; // enteras, antes que luces y brumas (como los muros gruesos, course.js)
      }
    },
    dispose() { for (const m of own) m.dispose(); },
  };
}

/** El muro de una sola cara (extras `seg` y `f`) del que cuelga cada llama, o null si está exenta. */
export function colgadas(root, flames) {
  const walls = [];
  root.traverse(({ userData: { seg, f } }) => { if (Array.isArray(seg) && Array.isArray(f)) walls.push({ seg, f, x: seg[0], z: seg[1] }); });
  return flames.map(([x, , z]) => walls.find(({ seg: [ax, az, bx, bz], f }) => {
    const L = Math.hypot(bx - ax, bz - az), u = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L, d = (x - ax) * f[0] + (z - az) * f[1];
    return u > -0.1 && u < L + 0.1 && d > 0 && d < 0.95;
  }) ?? null);
}

/** Pone en marcha la fortaleza sobre su modelo. Devuelve null si el modelo no es el suyo. */
export function darVidaFortaleza(root, course, theme, { level = 'high', still = false } = {}) {
  let data = null;
  root.traverse((o) => { if (!data && o.userData?.fortaleza) data = parseFortaleza(o.userData.fortaleza); });
  if (!data) return null;
  const group = new THREE.Group();
  group.name = 'vida-fortaleza'; // la miniatura lo oculta por este nombre (courseModelRules.js)
  const count = ESPECTROS[level] ?? ESPECTROS.high, top = course.model?.ceilingY ?? 5.4;

  const flames = [...data.antorchas.map((p) => [...p, 0.62, FLAME]), ...data.braseros.map((p) => [...p, 0.85, FLAME])];
  const flock = makeWraiths(bandada(data.almenas, count.almenas, top + 2), { clear: 5, theme, name: 'fort_bandada' });
  const close = makeWraiths([...corro(course, count.corro), ...quietos(data.fijos)], { near: level !== 'low', clear: 3, theme, name: 'fort_espectros' });
  // escarcha solo donde hay suelo cerca de los pies: no sobre el foso ni el agua
  const frost = data.fijos.map(([x, y, z]) => [x, groundHeight(course, x, z) + 0.012, z, 1.5, y]).filter((f) => Math.abs(f[4] - f[1]) < 1.6 && !data.agua.some(([a, b, c, d]) => (f[0] - a) * (f[0] - c) < 0 && (f[2] - b) * (f[2] - d) < 0));
  const beams = makeBeams(level === 'low' ? data.rendijas.filter((_, i) => i % 2 === 0) : data.rendijas);
  const fires = flames.length ? makeModelFires(flames) : null, hung = colgadas(root, flames);
  const air = [
    makeStormSky(theme, level), makeStormSea(theme, Y_MAR, data.rompientes, level), makeDungeonWater(data.agua), beams, makeFrost(frost),
    makeMists(brumas(course, data, level), theme), fires, flock, close,
  ].filter(Boolean);
  const rods = makeRods(course, top - 0.35), heights = makeHeights(root, course);
  group.add(...air.map((p) => p.mesh));
  if (rods) group.add(rods.group);
  root.add(group);

  // manchas y luces de las murallas: sueltas, flotarían cuando desde el aire se aclaran sus muros
  const loose = [];
  root.traverse((o) => { if (/_(manchas|luz)_fuera/.test(o.name)) loose.push(o); });
  const middle = new THREE.Vector3(course.cup[0], 1, course.cup[1]);
  function update(t, ball, cam, overview = false) {
    // con las bóvedas ocultas (cámara por encima) sobran lo que cuelga de ellas y la luz de sus rendijas
    const inside = !cam || cam.y <= top - 0.3;
    if (rods) { rods.group.visible = inside; rods.update(t); }
    if (beams) beams.mesh.visible = inside;
    heights.update(ball, cam, overview);
    // sin su muro (cámara detrás: behindWall, course.js), una llama flotaría
    if (fires && cam) {
      const size = fires.mesh.geometry.attributes.aFire;
      let moved = false;
      hung.forEach((w, i) => {
        const s = w && !overview && (cam.x - w.x) * w.f[0] + (cam.z - w.z) * w.f[1] < 0.15 ? 0 : flames[i][3];
        if (Math.abs(size.getW(i) - s) > 1e-4) { size.setW(i, s); moved = true; }
      });
      if (moved) size.needsUpdate = true;
    }
    // desde el aire los espectros pasan por encima del recorrido: se ven, pero dejan leerlo
    const above = !!(overview && cam && steep(cam, middle));
    for (const w of [flock, close]) w?.show(above ? 0.42 : 1);
    for (const o of loose) o.visible = !above;
    if (!still) for (const p of air) p.update(t);
  }
  update(0, null, null);
  return {
    group, update, rods, heights: heights.list, espectros: (flock?.count ?? 0) + (close?.count ?? 0),
    dispose() { for (const p of air) p.dispose(); rods?.dispose(); heights.dispose(); group.removeFromParent(); },
  };
}
