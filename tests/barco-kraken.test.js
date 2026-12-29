// El Barco del Kraken (hoyo 30, índice 29). El trazado sale de 01-TOOLS/blender/barco/trazado.py: aquí las coordenadas se
// leen del hoyo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { BALL_R, DT, insidePoly, isMoving, segmentsOf, shotVelocity, step, windmillBlocks } from '../src/game/physics.js';
import { THEMES } from '../src/game/themes.js';
import { nodeFlags } from '../src/game/render/courseModelRules.js';
import { groundHeight } from '../src/game/render/terrain.js';
import { SAIL, darVidaBarco, makeStrikeTentacle, parseKraken, strikeLanding, strikePose, strikeSpan } from '../src/game/render/assets/kraken.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'El Barco del Kraken');
const course = COURSE_SLOTS[index];
const trazado = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/barco/trazado.json', import.meta.url), 'utf8'));
const GLB = new URL('../public/models/barco-blender.glb', import.meta.url);
const glb = () => {
  const buf = readFileSync(GLB);
  return JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
};
const [ramp] = course.ramps, [bridge] = course.model.bridges;

/** Tira desde (x, z) en el instante t0 y sigue la bola hasta que para o cae. */
function shoot(x, z, yaw, power, t0 = 0, c = course) {
  const segs = segmentsOf(c), ball = { x, z, ...shotVelocity(yaw, power) };
  let water = false, gate = false, minZ = z;
  for (let i = 1; i <= 120 * 20 && (i === 1 || isMoving(ball)); i++) {
    const vz = ball.vz, r = step(c, segs, ball, t0 + i * DT, DT);
    if (vz < -1 && ball.vz > 0) gate = true;
    minZ = Math.min(minZ, ball.z);
    if (r.lava || r.sunk) {
      water = !!r.lava;
      break;
    }
  }
  return { x: ball.x, z: ball.z, water, back: gate, minZ };
}
const POWERS = Array.from({ length: 91 }, (_, i) => 0.1 + i * 0.01);

test('courses.js lleva el mismo hoyo que trazado.json (trazado.py --courses)', () => {
  assert.deepEqual(course, trazado);
});

test('es el hoyo 30 (índice 29), el último de las mesas, par 11 y máximo 24', () => {
  assert.equal(index, 29);
  assert.equal(index, MATCH_COURSE_COUNT - 1);
  assert.ok(index < MATCH_COURSE_COUNT, 'entra en el sorteo de las mesas');
  assert.ok(!course.mapsOnly);
  assert.deepEqual([course.par, course.maxStrokes], [11, 24]);
});

test('se sale por la proa y el hoyo está en la popa, delante del timón', () => {
  assert.ok(course.tee[1] > 24 && course.cup[1] < -20);
});

test('brecha: por la rampa se salta el tentáculo con fuerza y sin ella la bola cae al agua', () => {
  const far = bridge.z0;
  const from = [ramp.x, ramp.z + ramp.d / 2 + 0.6];
  const ends = POWERS.map((p) => shoot(...from, 0, p));
  assert.ok(ends.some((e) => !e.water && e.z < far), 'algún tiro cruza');
  assert.ok(ends.some((e) => e.water), 'algún tiro flojo cae al agua');
});

test('brecha: por la pasarela se cruza rodando, y desviándose un poco la bola cae', () => {
  const x = (bridge.x0 + bridge.x1) / 2, z = bridge.z1 + 0.5;
  const ok = (yaw) => POWERS.some((p) => {
    const e = shoot(x, z, yaw, p);
    return !e.water && e.z < bridge.z0;
  });
  assert.ok(ok(0));
  assert.ok(!ok(0.3));
});

test('tentáculos: uno por calle, golpean por turnos y siempre queda una libre', () => {
  const [a, b] = course.windmills;
  assert.deepEqual([a.side, b.side], [-1, 1]);
  let both = 0, none = 0, one = 0;
  for (let t = 0; t < 60; t += 0.02) {
    const n = windmillBlocks(a, t) + windmillBlocks(b, t);
    if (n === 2) both++;
    else if (n === 1) one++;
    else none++;
  }
  assert.equal(both, 0);
  assert.ok(one > 0 && none > 0);
});

test('tentáculos: el paso está cerrado de verdad cuando está abajo y libre cuando está en alto', () => {
  for (const wm of course.windmills) {
    const c = { ...course, bumpers: [], movers: [], spinners: [], sand: [] };
    const time = (want) => { for (let t = 0; t < 20; t += 0.01) if ([0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3].every((d) => windmillBlocks(wm, t + d) === want)) return t; return null; };
    const x = wm.x + wm.side * 0.6, z = wm.gateZ + 1.2;
    const shut = shoot(x, z, 0, 0.4, time(true), c);
    assert.ok(shut.back && shut.minZ > wm.gateZ, 'abajo: rebota');
    const free = shoot(x, z, 0, 0.6, time(false), c);
    assert.ok(free.minZ < wm.gateZ - 0.5, 'en alto: pasa');
  }
});

/** Segundos con la calle cerrada y sus dos bordes, a pasos de la física, a lo largo de varios golpes. */
function edges(wm) {
  const shut = [], open = [];
  for (let i = 1; i < 14 / DT; i++) {
    const was = windmillBlocks(wm, (i - 1) * DT), is = windmillBlocks(wm, i * DT);
    if (!was && is) shut.push(i * DT);
    if (was && !is) open.push(i * DT);
  }
  return { shut, open };
}
const across = (wm, m) => {
  const edge = wm.x + (wm.side * wm.w) / 2;
  return m.spine.map((p, i) => ({ d: (edge - p.x) * wm.side, y: p.y, r: m.radius(i), z: p.z })).filter((p) => p.d > 0.5 && p.d < wm.w - 0.5);
};

test('tentáculos: mientras la física cierra la calle, el brazo la cruza entera pegado a la cubierta y mide lo que choca', () => {
  for (const wm of course.windmills) {
    const m = makeStrikeTentacle(wm, { level: 'high' }), inner = wm.x - (wm.side * wm.w) / 2;
    for (let t = 0; t < 14; t += DT) {
      if (!windmillBlocks(wm, t)) continue;
      m.update(t, null, null);
      const lane = across(wm, m);
      assert.ok(lane.length >= 8);
      for (const p of lane) {
        // ni rebotando deja un hueco por el que cupiera la bola
        assert.ok(p.y - p.r < 2 * BALL_R - 0.05, `t=${t.toFixed(3)}, a ${p.d.toFixed(1)} m: hueco de ${(p.y - p.r).toFixed(2)}`);
        assert.ok(p.y < 0.75);
        if (p.d > 1 && p.d < wm.w - 0.6) assert.ok(Math.abs(p.r - wm.half) < 0.05, `grueso ${p.r.toFixed(2)} a ${p.d.toFixed(1)} m`);
        assert.ok(Math.abs(p.z - wm.gateZ) < 0.15, 'sobre su línea');
      }
      // la punta descansa en el islote: ni se queda corta ni llega al otro tentáculo
      const past = (inner - m.spine.at(-1).x) * wm.side;
      assert.ok(past > 0.3 && past < 1.7, `la punta pasa ${past.toFixed(2)} m`);
    }
    m.dispose();
  }
});

test('tentáculos: la onda cae de la borda a la punta y acaba de cruzar la calle justo al cerrarse', () => {
  for (const wm of course.windmills) {
    const { u0, u1 } = strikeSpan(wm), us = Array.from({ length: 21 }, (_, i) => i / 20);
    // orden: cada punto toca después del anterior; en la calle, entre 0,16 s antes del cierre y el cierre
    us.forEach((u, i) => { if (i) assert.ok(strikeLanding(wm, u) >= strikeLanding(wm, us[i - 1])); });
    assert.ok(strikeLanding(wm, u0) >= -0.17 && strikeLanding(wm, u0) < -0.1);
    assert.ok(Math.abs(strikeLanding(wm, u1)) < 1e-9);
    const { shut, open } = edges(wm);
    assert.ok(shut.length >= 3 && open.length >= 3);
    for (const t of shut) {
      const lane = us.filter((u) => u >= u0 && u <= u1);
      assert.ok(lane.every((u) => strikePose(wm, t, u).down === 1), 'al cerrarse ya está abajo');
      assert.ok(lane.every((u) => strikePose(wm, t - 0.2, u).down < 1), '0,2 s antes, nada ha llegado al suelo');
      // y en lo dibujado: a mitad de la onda lo de fuera está abajo y lo de dentro aún no
      const m = makeStrikeTentacle(wm, { level: 'high' });
      m.update(t - 0.11, null, null);
      const line = across(wm, m), low = line.filter((p) => p.y - p.r < 0.12);
      assert.ok(line[0].y - line[0].r < 0.2 && line.at(-1).y > 0.6, `${line[0].y} ${line.at(-1).y}`);
      assert.ok(low.length > 0 && low.length < line.length);
      m.dispose();
    }
    for (const t of open) {
      assert.ok(us.every((u) => strikePose(wm, t - 1.5 * DT, u).down === 1), 'no se levanta antes de abrir');
      const m = makeStrikeTentacle(wm, { level: 'high' });
      m.update(t + 0.4, null, null);
      assert.ok(across(wm, m).every((p) => p.y - p.r > 2 * BALL_R), 'a los 0,4 s la bola ya cabe por debajo');
      m.dispose();
    }
  }
});

test('tentáculos: se mueve el brazo entero, sin saltos entre fotogramas, y no atraviesa la cubierta', () => {
  for (const wm of course.windmills) {
    const m = makeStrikeTentacle(wm, { level: 'medium' }), n = m.spine.length, min = m.spine.map(() => new THREE.Vector3(9, 9, 9)), max = m.spine.map(() => new THREE.Vector3(-99, -99, -99));
    let prev = null;
    for (let t = 0; t < 7; t += 1 / 60) {
      m.update(t, null, null);
      m.spine.forEach((p, i) => {
        assert.ok([p.x, p.y, p.z].every(Number.isFinite));
        min[i].min(p);
        max[i].max(p);
        if (Math.abs(p.x) < 7.2) assert.ok(p.y - m.radius(i) > -0.05, `t=${t.toFixed(2)} hueso ${i}: ${(p.y - m.radius(i)).toFixed(2)}`);
        if (prev) assert.ok(p.distanceTo(prev[i]) < 1.5, `salto de ${p.distanceTo(prev[i]).toFixed(2)} m en t=${t.toFixed(2)}`);
      });
      prev = m.spine.map((p) => p.clone());
    }
    const travel = (i) => max[i].distanceTo(min[i]);
    assert.ok(travel(Math.round(n * 0.12)) > 0.25, 'también lo que sale del mar');
    assert.ok(travel(Math.round(n * 0.5)) > 2 && travel(n - 1) > 6);
    m.dispose();
  }
});

test('tentáculos: los dos brazos no se tocan nunca', () => {
  const [a, b] = course.windmills.map((wm) => makeStrikeTentacle(wm, { level: 'medium' }));
  for (let t = 0; t < 3.5; t += 1 / 60) {
    a.update(t, null, null);
    b.update(t, null, null);
    a.spine.forEach((p, i) => b.spine.forEach((q, j) => assert.ok(p.distanceTo(q) > a.radius(i) + b.radius(j) + 0.05, `t=${t.toFixed(2)}`)));
  }
  a.dispose();
  b.dispose();
});

test('tentáculos: avisan una vez por golpe, a tiempo, y no al reiniciar ni al saltar en el tiempo', () => {
  const [wm] = course.windmills, hits = [];
  let now = 0;
  const m = makeStrikeTentacle(wm, { level: 'low', onHit: (h) => hits.push({ ...h, t: now }) });
  for (; now < 14; now += 1 / 60) m.update(now, null, null);
  const { shut } = edges(wm);
  assert.equal(hits.length, shut.length);
  hits.forEach((h, i) => assert.ok(h.t - shut[i] > -0.12 && h.t - shut[i] < 0.02, `${h.t} ${shut[i]}`));
  hits.length = 0;
  m.update(0, null, null);
  m.update(9.9, null, null);
  assert.equal(hits.length, 0);
  m.dispose();
  // con movimiento reducido no hay partículas; el golpe sigue
  const still = makeStrikeTentacle(wm, { level: 'low', still: true });
  assert.equal(still.group.children.length, 2);
  still.dispose();
});

test('tentáculos: afinan seguido hasta la punta, sin escalones, y las ventosas menguan con el grueso', () => {
  for (const wm of course.windmills) {
    const m = makeStrikeTentacle(wm, { level: 'high' });
    for (let i = 1; i < m.spine.length; i++) assert.ok(m.radius(i) <= m.radius(i - 1) + 1e-9);
    assert.ok(m.radius(m.spine.length - 3) < 0.04, 'punta fina');
    const g = m.group.children[0].geometry;
    assert.ok([...g.attributes.position.array, ...g.attributes.normal.array].every(Number.isFinite));
    assert.ok(g.index.count / 3 < 22000);
    m.dispose();
  }
});

test('lo que solo adorna no invade la pista: brecha por debajo del salto y tentáculos sueltos fuera del casco', () => {
  const root = new THREE.Group();
  root.userData.kraken = glb().nodes.find((n) => n.extras?.kraken).extras.kraken;
  const life = darVidaBarco(root, course, THEMES.barco, { level: 'high' });
  for (let t = 0; t < 30; t += 0.7) {
    life.update(t, { x: 0, y: 0, z: 0 }, { x: 0, y: 2, z: 4 });
    life.breach.forEach((p, i) => {
      // en x > 6 el tentáculo ya sube hacia la borda rota: fuera del salto y de la pasarela
      if (Math.abs(p.x) < 6 && p.y < 2) {
        assert.ok(p.z < bridge.z1 && p.z > bridge.z0, 'dentro de la brecha');
        assert.ok(p.y + life.breachRadius(i) < 0.62, `alto en x=${p.x.toFixed(1)}`);
      }
    });
    for (const spine of life.wild) for (const p of spine) assert.ok(Math.abs(p.x) > 7.4 || Math.abs(p.z) > 28, `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`);
  }
  life.dispose();
});

test('con movimiento reducido el mar y el kraken no se mueven', () => {
  const root = new THREE.Group();
  root.userData.kraken = glb().nodes.find((n) => n.extras?.kraken).extras.kraken;
  const life = darVidaBarco(root, course, THEMES.barco, { level: 'low', still: true });
  const snap = () => JSON.stringify([life.breach, life.wild]);
  const before = snap();
  life.update(7, null, null);
  assert.equal(snap(), before);
  life.dispose();
  assert.equal(darVidaBarco(new THREE.Group(), course, THEMES.barco), null, 'en otro modelo no hace nada');
  assert.equal(parseKraken('{"brecha":1}'), null);
  assert.equal(parseKraken('no'), null);
});

test('el modelo de Blender es ligero y trae un bordillo que se transparenta por muro', () => {
  assert.equal(course.model.url, '/models/barco-blender.glb');
  assert.ok(existsSync(GLB));
  assert.ok(statSync(GLB).size <= 5 * 1024 * 1024);
  const json = glb();
  const tris = json.meshes.reduce((a, m) => a + m.primitives.reduce((b, p) => b + json.accessors[p.indices].count / 3, 0), 0);
  assert.ok(tris <= 150000, `${tris} triángulos`);
  const segs = new Set(json.nodes.filter((n) => n.extras?.seg).map((n) => n.extras.seg.map((v) => v.toFixed(2)).join()));
  for (const [a, b] of course.walls) assert.ok(segs.has([...a, ...b].map((v) => v.toFixed(2)).join()), `muro ${a} ${b}`);
  for (const n of json.nodes.filter((x) => x.extras?.seg)) assert.equal(nodeFlags(n.name).kind, 'wall', n.name);
  // nada es techo: mástiles, velas y cabos se ven también en el mapa completo (las velas, una malla por palo)
  assert.equal(json.nodes.filter((n) => /^nocast_ceil_/.test(n.name)).length, 0);
  const sails = json.nodes.filter((n) => /^nocast_velas_\d$/.test(n.name));
  assert.equal(sails.length, 3);
  // solo hay tela en las vergas: cada malla queda pegada a su palo, ninguna va de proa a popa
  for (const n of sails) {
    const { min, max } = json.accessors[json.meshes[n.mesh].primitives[0].attributes.POSITION];
    assert.ok((max[2] - min[2]) * n.scale[2] < 2.5, `${n.name} se alarga ${(max[2] - min[2]) * n.scale[2]} m`);
  }
  assert.ok(json.nodes.some((n) => n.name === 'nocast_cabos'));
  const spars = json.nodes.filter((n) => n.name === 'nocast_arboladura');
  assert.equal(spars.length, 1);
  assert.equal(nodeFlags(spars[0].name).cast, false);
  // los pies de los tres mástiles, que sí se transparentan jugando, llevan la marca que los deja opacos en el mapa completo
  const solid = new Set(json.nodes.filter((n) => n.extras?.solido).map((n) => n.extras.seg.join()));
  assert.equal(solid.size, 3);
  assert.match(readFileSync(new URL('../src/game/render/course.js', import.meta.url), 'utf8'), /!\(isOverview && w\.solid\)/);
});

test('velas: enteras jugando; en el mapa completo se ven, pero dejan leer el recorrido, la bola y el hoyo', () => {
  const json = glb(), root = new THREE.Group();
  root.userData.kraken = json.nodes.find((n) => n.extras?.kraken).extras.kraken;
  // cajas de las velas del glb
  const shared = new THREE.MeshStandardMaterial();
  for (const n of json.nodes.filter((x) => x.name.startsWith('nocast_velas'))) {
    const { min, max } = json.accessors[json.meshes[n.mesh].primitives[0].attributes.POSITION], k = (v, i) => v[i] * n.scale[i] + n.translation[i];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...[0, 1, 2].map((i) => k(max, i) - k(min, i))), shared);
    mesh.position.set(...[0, 1, 2].map((i) => (k(max, i) + k(min, i)) / 2));
    mesh.name = n.name;
    root.add(mesh);
  }
  const life = darVidaBarco(root, course, THEMES.barco, { level: 'low' });
  const settle = (ball, cam) => { for (let i = 0; i < 90; i++) life.update(i / 60, ball, cam); return life.sails.map((s) => s.mat.opacity); };
  const tee = { x: course.tee[0], y: 1.2, z: course.tee[1] }, game = { x: 0, y: 2.8, z: 30 }, far = (yaw) => ({ x: Math.sin(yaw) * 40, y: 45, z: 0.4 + Math.cos(yaw) * 40 });
  assert.ok(settle(tee, game).every((o) => o === SAIL.solid) && life.sails.every((s) => s.mat.depthWrite));
  const front = settle(tee, far(0));
  assert.ok(front.every((o) => o >= SAIL.clear - 0.01), 'siempre se ven');
  assert.ok(front[1] <= SAIL.map + 0.01, 'la mayor está sobre la brecha');
  assert.ok(front[2] >= SAIL.free - 0.01, 'la de popa no tapa nada');
  assert.ok(life.sails[1].mesh.renderOrder > 0 && !life.sails[1].mat.depthWrite);
  // la bola tras la mayor la aclara más; desde el otro lado, lo que tape el hoyo también
  assert.ok(Math.abs(settle({ x: 0, y: 0.1, z: -6 }, far(0))[1] - SAIL.clear) < 0.01);
  assert.ok(Math.abs(settle(tee, far(Math.PI))[2] - SAIL.clear) < 0.01, 'el hoyo');
  assert.ok(settle(tee, game).every((o) => o === SAIL.solid), 'al volver, enteras');
  assert.equal(shared.opacity, 1, 'el material de la caché no se toca');
  life.dispose();
});

test('mapa completo: mástiles, vergas y cofas no tapan el hoyo ni la salida', () => {
  const buf = readFileSync(GLB), bin = 20 + buf.readUInt32LE(12) + 8, json = glb(), node = json.nodes.find((n) => n.name === 'nocast_arboladura');
  // cámara de #overviewTarget: detrás de la salida, con 0,85 rad de inclinación
  const eye = new THREE.Vector3(0, Math.sin(0.85) * 60, 0.4 + Math.cos(0.85) * 60);
  const pts = [];
  for (const prim of json.meshes[node.mesh].primitives) {
    const a = json.accessors[prim.attributes.POSITION], v = json.bufferViews[a.bufferView];
    for (let i = 0; i < a.count; i++) pts.push(new THREE.Vector3(...[0, 1, 2].map((k) => buf.readInt16LE(bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * v.byteStride + k * 2) * node.scale[k] + node.translation[k])));
  }
  assert.ok(Math.max(...pts.map((p) => p.y)) > 15);
  for (const [x, z] of [course.cup, course.tee]) {
    const at = new THREE.Vector3(x, groundHeight(course, x, z), z), ray = new THREE.Line3(eye, at), q = new THREE.Vector3();
    const near = Math.min(...pts.map((p) => ray.closestPointToPoint(p, true, q).distanceTo(p)));
    assert.ok(near > 0.35, `a ${near.toFixed(2)} m de (${x}, ${z})`);
  }
});

test('nada de lo alto (velas, vergas, cabos) baja sobre la pista hasta la cámara de juego', () => {
  const buf = readFileSync(GLB), n = buf.readUInt32LE(12), json = glb(), bin = 20 + n + 8;
  let seen = 0;
  for (const node of json.nodes.filter((x) => /^nocast_(velas|cabos|arboladura)/.test(x.name))) {
    for (const prim of json.meshes[node.mesh].primitives) {
      const a = json.accessors[prim.attributes.POSITION], v = json.bufferViews[a.bufferView];
      assert.equal(a.componentType, 5122);
      const at = (i, k) => buf.readInt16LE(bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * v.byteStride + k * 2) * node.scale[k] + node.translation[k];
      const pt = (i) => [at(i, 0), at(i, 1), at(i, 2)];
      const ia = json.accessors[prim.indices], iv = json.bufferViews[ia.bufferView], wide = ia.componentType === 5125;
      const ix = (k) => { const o = bin + (iv.byteOffset ?? 0) + (ia.byteOffset ?? 0) + k * (wide ? 4 : 2); return wide ? buf.readUInt32LE(o) : buf.readUInt16LE(o); };
      // también a lo largo de las aristas: los cabos son triángulos muy largos
      for (let k = 0; k < ia.count; k++) {
        const p = pt(ix(k)), q = pt(ix(k - (k % 3) + ((k + 1) % 3))), steps = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / 0.3));
        for (let j = 0; j < steps; j++) {
          const [x, y, z] = p.map((c, d) => c + ((q[d] - c) * j) / steps);
          if (!insidePoly(course.outline, x, z)) continue;
          seen++;
          assert.ok(y - groundHeight(course, x, z) > 2, /* la cámara va a 1,6 m */ `${node.name}: ${(y - groundHeight(course, x, z)).toFixed(2)} m en (${x.toFixed(1)}, ${z.toFixed(1)})`);
        }
      }
    }
  }
  assert.ok(seen > 500);
});
