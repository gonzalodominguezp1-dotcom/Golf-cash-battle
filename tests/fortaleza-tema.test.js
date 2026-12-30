// La Fortaleza de los Espectros (índice 30): su tema, sus obstáculos y lo que se mueve alrededor del modelo.
// Los sitios de las pruebas son los de MODELO, pequeños y a mano, con la forma de 01-TOOLS/blender/fortaleza/CONTRATO.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Bot } from '../src/game/bots.js';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { CUP_R, moverPos, segmentsOf, windmillBlocks } from '../src/game/physics.js';
import { THEMES } from '../src/game/themes.js';
import { THEME_DECOR } from '../src/game/themeDecor.js';
import { MODEL_LAYERS, indoorAt, previewSceneryOf } from '../src/game/render/courseModelRules.js';
import { layerFlatFloors } from '../src/game/render/courseModel.js';
import { groundHeight } from '../src/game/render/terrain.js';
import { ALTO, ESPECTROS, Y_MAR, PENDULO_H, balanceo, bandada, brumas, colgadas, corro, darVidaFortaleza, parseFortaleza, pendulos } from '../src/game/render/assets/fortaleza.js';
import { ROMPIENTES_MAX, relampago } from '../src/game/render/assets/fortalezaAire.js';
import { PRISON_TOP, makeBumper, makeMover, makeSpinner } from '../src/game/render/assets/obstaculos.js';
import { CUP_SOULS_COUNT, CUP_SOULS_MAX, makeCupSouls } from '../src/game/render/assets/almasHoyo.js';
import { ICE_FRINGE, icePlateGeometry, makeIcePlates } from '../src/game/render/assets/placaHielo.js';
import { behindWall, camInWall } from '../src/game/render/course.js';
import { makePortcullis, portcullisY } from '../src/game/render/assets/rastrillo.js';

const course = COURSE_SLOTS.find((c) => c?.name === 'La Fortaleza de los Espectros');
const theme = THEMES.fortaleza, decor = THEME_DECOR.fortaleza, LEVELS = ['low', 'medium', 'high'];
const MODELO = {
  antorchas: [[-1.6, 3.4, 22.1], [1.6, 3.4, 22.1]], braseros: [[-3.9, 3.1, 7.6]],
  rendijas: [[-10.4, 2.9, 2, 1, 0], [-10.4, 2.9, -6, 1, 0], [11.2, 3.4, -16, -1, 0]],
  almenas: Array.from({ length: 12 }, (_, i) => [Math.cos(i) * 10, 9 + i, -6 + Math.sin(i) * 9]),
  fijos: [[-9, 1.4, -19, 0, 2.6], [0.6, 2, -18.9, 0, 2.8], [-2, -2.5, -9, 1.6, 2.4]],
  rompientes: Array.from({ length: 40 }, (_, i) => [Math.cos(i) * 15, 5 + Math.sin(i) * 28]),
  agua: [[8.8, 0.4, 10.8, 9, -0.35]], goteras: [[7, 4.8, -9], [-9, 4, 1]],
};
const modelo = (data = MODELO, extra = []) => {
  const root = new THREE.Group();
  root.userData.fortaleza = JSON.stringify(data);
  for (const o of extra) root.add(o);
  return root;
};
const vida = (opt, data, extra) => darVidaFortaleza(modelo(data, extra), course, theme, opt);
const size = (o) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());

test('el tema y su decorado están completos', () => {
  for (const k of ['skyTop', 'skyHorizon', 'fogColor', 'fogNear', 'fogFar', 'sunColor', 'sunDir', 'hemiSky', 'ambient', 'exposure']) assert.ok(theme[k] !== undefined, k);
  assert.deepEqual([theme.music, theme.sound, theme.sfxSet], ['fortaleza', 'fortaleza', 'fortaleza']);
  assert.equal(decor.obstacles.kind, 'prison');
  assert.equal(decor.mill.kind, 'portcullis');
  assert.equal(decor.portal.kind, 'cage');
  assert.equal(decor.cupRim.plain, true, 'la piedra llega hasta el filo del hoyo');
  for (const k of ['cupRim', 'motes', 'ramp', 'pit', 'bunker', 'walls']) assert.ok(decor[k], k);
});

test('el rastrillo toca el suelo solo cuando la física cierra el paso, y avisa una vez por golpe', () => {
  const [wm] = course.windmills;
  let shut = 0, open = 0;
  for (let t = 0; t < 30; t += 0.01) {
    const closed = windmillBlocks(wm, t), y = portcullisY(wm, t);
    assert.equal(y === 0, closed, `t=${t.toFixed(2)}`);
    closed ? shut++ : open++;
  }
  assert.ok(shut && open);
  const hits = [], gate = makePortcullis(wm, { level: 'low', style: decor.mill, onHit: (h) => hits.push(h) });
  let falls = 0, was = windmillBlocks(wm, 0);
  for (let t = 0; t < 30; t += 1 / 60) { gate.update(t, null, null); const now = windmillBlocks(wm, t); if (now && !was) falls++; was = now; }
  gate.dispose();
  assert.ok(Math.abs(hits.length - falls) <= 1 && falls > 3, `${hits.length} avisos, ${falls} caídas`);
  assert.ok(hits.every((h) => h.x === wm.x && h.z === wm.gateZ));
});

test('los obstáculos miden lo que chocan', () => {
  for (const level of LEVELS) {
    course.movers.forEach((m, index) => {
      const low = new THREE.Box3(), p = new THREE.Vector3(), o = makeMover({ w: m.w, d: m.d, style: decor.obstacles, index, level, axis: m.axis });
      o.updateMatrixWorld(true);
      o.traverse((n) => {
        if (!n.isMesh) return;
        const a = n.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) if (p.fromBufferAttribute(a, i).applyMatrix4(n.matrixWorld).y < 0.3) low.expandByPoint(p);
      });
      const s = low.getSize(new THREE.Vector3());
      assert.ok(Math.abs(s.x - m.w) < 0.09 && Math.abs(s.z - m.d) < 0.09, `bloque ${index} (${level}): ${s.x.toFixed(2)} x ${s.z.toFixed(2)}`);
    });
  }
  const [b] = course.bumpers, [sp] = course.spinners;
  const base = size(makeBumper({ r: b.r, level: 'high', style: decor.obstacles }));
  assert.ok(base.x >= b.r * 1.9 && base.x <= b.r * 2.6, `basa ${base.x.toFixed(2)}`);
  const arm = size(makeSpinner({ len: sp.len, level: 'high', style: decor.obstacles, half: sp.half }));
  assert.ok(Math.abs(Math.max(arm.x, arm.z) - sp.len) < 0.25, `bola con cadena ${arm.x.toFixed(2)}`);
});

test('los sitios del modelo: se leen de texto, sin filas mal formadas, y en otro modelo no hace nada', () => {
  assert.equal(parseFortaleza(JSON.stringify(MODELO)).almenas.length, 12);
  assert.deepEqual(parseFortaleza({ agua: [[1, 2, 3], [1, 2, 3, 4, 5], 'x', [1, 2, 3, 4, null]], fijos: 7 }).agua, [[1, 2, 3, 4, 5]]);
  assert.equal(parseFortaleza('no'), null);
  assert.equal(parseFortaleza('[]'), null);
  assert.equal(darVidaFortaleza(new THREE.Group(), course, theme), null);
});

test('sin sitios en el modelo quedan el cielo, el mar, el corro, la niebla de la base y las varas', () => {
  for (const level of LEVELS) {
    const v = vida({ level }, {});
    v.update(3, { x: 0, y: 1, z: 30 }, { x: 0, y: 4, z: 36 }, false);
    const names = v.group.children.map((o) => o.name);
    assert.deepEqual(names, ['fort_cielo', 'fort_mar', 'fort_brumas', 'fort_espectros', 'fort_varas'], level);
    assert.ok(!v.group.getObjectByName('fort_mar').material.fragmentShader.includes('spots['), 'sin lista vacía en el sombreador');
    v.dispose();
  }
});

test('espectros: 24 o más en las almenas (menos en Baja) y ninguno en la zona de juego de la cima', () => {
  assert.ok(ESPECTROS.high.almenas >= 24 && ESPECTROS.medium.almenas >= 24);
  assert.ok(ESPECTROS.low.almenas < ESPECTROS.medium.almenas && ESPECTROS.medium.almenas < ESPECTROS.high.almenas);
  for (const level of LEVELS) {
    const v = vida({ level });
    assert.equal(v.espectros, ESPECTROS[level].almenas + ESPECTROS[level].corro + MODELO.fijos.length, level);
    v.dispose();
  }
  const v = vida({}), alpha = () => ['fort_bandada', 'fort_espectros'].map((n) => v.group.getObjectByName(n).material.uniforms.uShow.value);
  v.update(1, null, { x: 0, y: 40, z: 30 }, true);
  assert.ok(alpha().every((k) => k < 0.5), 'desde el aire dejan leer el recorrido');
  v.update(1, null, { x: 0, y: 4, z: 30 }, false);
  assert.deepEqual(alpha(), [1, 1]);
  v.dispose();
  assert.deepEqual(bandada([], 30), []);
  const low = bandada([[0, 3, 4], [4, 5, 7]], 34, course.model.ceilingY + 2);
  assert.ok(low.every((g) => g.y - g.bob * 1.6 - 0.3 > course.model.ceilingY), 'aunque la almena sea baja, no bajan a la pista');
  for (const g of corro(course, 8)) {
    assert.ok(g.r * 0.88 > 4.5 + 0.8, 'el radio, en su vaivén más corto, queda por fuera de la terraza');
    assert.ok(g.y - g.bob * 1.6 > course.model.ceilingY, 'por encima de las bóvedas de los lados');
  }
});

test('las brumas no tapan el juego: poca opacidad cerca de la pista, menos en Baja, y el agua cae hasta el suelo', () => {
  const data = parseFortaleza(MODELO), n = LEVELS.map((l) => brumas(course, data, l).length);
  assert.ok(n[0] < n[1] && n[1] < n[2] && n[2] <= 130, n.join(' < '));
  for (const m of brumas(course, data, 'high')) {
    const [x, y, z] = m.at, drip = m.size < 0.05;
    const over = Math.abs(x) < 11 && z > -19.6 && z < 31 && y > 0 && y < 6;
    if (over && !drip) assert.ok(m.alpha <= 0.3 && m.size * m.grow < 1.1, `bruma densa en (${x}, ${y}, ${z})`);
    if (drip) assert.ok(Math.abs(y + m.move[1] - groundHeight(course, x, z)) < 0.01, 'acaba en el suelo');
    if (!drip && y < 0) assert.ok(y >= Y_MAR || Math.abs(x) < 11);
  }
});

test('la tormenta no parpadea: como mucho un destello en cualquier segundo, y ninguno con todo quieto', () => {
  assert.equal(relampago(0), 0);
  const peaks = [];
  let a = 0, b = 0, max = 0;
  for (let t = 0; t < 600; t += 1 / 60) {
    const c = relampago(t);
    assert.ok(c >= 0 && c <= 1);
    assert.ok(Math.abs(c - b) < 0.15, `salto en t=${t.toFixed(2)}`);
    if (b > a && b >= c && b > 0.05) peaks.push(t);
    max = Math.max(max, c); a = b; b = c;
  }
  assert.ok(peaks.length > 20 && max > 0.4);
  for (let i = 1; i < peaks.length; i++) assert.ok(peaks[i] - peaks[i - 1] > 1);
});

test('cada hoja se inclina con su vara: misma recta, y su centro donde la física tiene el bloque', () => {
  assert.deepEqual(pendulos(course), [course.movers[2], course.movers[3]]);
  for (const still of [false, true]) {
    const v = vida({ still }), cam = { x: 0, y: 3, z: -10 };
    const seen = new Set();
    for (const t of [0, 0.9, 2.1, 3.7]) {
      v.update(t, null, cam);
      pendulos(course).forEach((m, i) => {
        const p = moverPos(m, t), e = v.rods.ends[i], pin = v.rods.pins[i], g = groundHeight(course, m.x, m.z), { angle, up } = balanceo(m, t);
        // la hoja, colocada como en course.js: su mango acaba donde acaba la vara
        const mango = new THREE.Vector3(0, PRISON_TOP - 0.03, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), angle).add(new THREE.Vector3(p.x, g + up, p.z));
        assert.ok(mango.distanceTo(e) < 1e-6, `${mango.distanceTo(e)}`);
        assert.ok(Math.abs(pin.y - g - PENDULO_H) < 1e-9 && pin.y < course.model.ceilingY && up < 0.2);
        // en el extremo del recorrido se ve inclinada
        if (Math.abs(p.z - m.z) > 0.9) assert.ok(Math.abs(angle) > 0.26);
        seen.add(e.z.toFixed(3));
      });
    }
    assert.ok(seen.size > 4);
    assert.equal(v.rods.group.visible, true);
    v.update(4, null, { x: 0, y: 9, z: 0 });
    assert.equal(v.rods.group.visible, false, 'sin bóveda no hay de dónde colgar');
    v.dispose();
  }
});

test('con movimiento reducido el mar, el cielo y los espectros no se mueven', () => {
  const v = vida({ still: true });
  v.update(50, { x: 0, y: 1, z: 30 }, { x: 0, y: 4, z: 36 });
  v.group.traverse((o) => { const u = o.material?.uniforms; if (u) assert.equal((u.uT ?? u.uTime).value, 0, o.name); });
  v.dispose();
});

const torre = () => {
  // como llega del glb con dos materiales: un grupo con el nombre del nodo y sus mallas dentro
  const shared = new THREE.MeshStandardMaterial(), glass = new THREE.MeshStandardMaterial({ opacity: 0.5, transparent: true });
  const node = new THREE.Group(), geo = new THREE.BoxGeometry(8, 16, 3);
  node.name = 'vis_alto_20_torre_alta';
  node.add(new THREE.Mesh(geo, shared), new THREE.Mesh(geo, glass));
  node.children.forEach((m, i) => (m.name = `${node.name}_${i + 1}`)); // así los nombra GLTFLoader
  node.position.set(0, 14, 12);
  return { node, shared, glass };
};
test('una masa alta se aclara si tapa la bola o el hoyo, o con la cámara dentro, y vuelve a ser entera', () => {
  const { node, shared, glass } = torre(), v = vida({ still: true }, MODELO, [node]), [h] = v.heights;
  const settle = (ball, cam, over) => { for (let i = 0; i < 80; i++) v.update(i / 60, ball, cam, over); return h.opacity; };
  assert.equal(v.heights.length, 1);
  assert.equal(h.opacity, ALTO.solid);
  const ball = { x: 0, y: 1, z: 20 };
  assert.equal(settle(ball, { x: 0, y: 3, z: 26 }), ALTO.solid, 'detrás de la bola no estorba');
  assert.equal(settle({ x: 0, y: 1, z: 9 }, { x: 0, y: 14, z: 20 }), ALTO.clear, 'entre la cámara y la bola');
  assert.equal(node.children[0].material.depthWrite, false);
  assert.equal(settle(ball, { x: 0, y: 14, z: 12 }), ALTO.clear, 'cámara dentro');
  assert.equal(settle(ball, { x: 0, y: 3, z: 26 }), ALTO.solid);
  assert.equal(node.children[0].material.depthWrite, true);
  assert.equal(node.children[1].material.opacity, 0.5, 'lo que ya era translúcido conserva lo suyo');
  assert.ok(node.children[0].material !== shared && shared.opacity === 1 && !shared.transparent && glass.opacity === 0.5, 'los materiales del glb no se tocan');
  // vista aérea desde muy arriba: tapa pasos del recorrido
  assert.ok(settle(ball, { x: 0, y: 46, z: 24 }, true) < 0.3);
  v.dispose();
});

test('desde la salida y en la presentación a ras, la portada y los espectros se ven enteros; cerca del hoyo, lo que lo tapa se aclara', () => {
  const portada = new THREE.Mesh(new THREE.BoxGeometry(4.4, 7, 1.6), new THREE.MeshStandardMaterial());
  portada.name = 'vis_alto_19_portada';
  portada.position.set(0, 6.4, 21.5); // el dintel, sobre el paso
  const v = vida({ still: true }, MODELO, [portada]), [h] = v.heights;
  const settle = (ball, cam, over) => { for (let i = 0; i < 80; i++) v.update(i / 60, ball, cam, over); return h.opacity; };
  assert.equal(settle({ x: 0, y: 1, z: 30 }, { x: 0, y: 5.5, z: 35 }, false), ALTO.solid, 'salida');
  assert.equal(settle({ x: 0, y: 1, z: 30 }, { x: 0, y: 14, z: 70 }, true), ALTO.solid, 'presentación');
  assert.equal(v.group.getObjectByName('fort_bandada').material.uniforms.uShow.value, 1);
  assert.equal(settle({ x: 0, y: 2.3, z: 12 }, { x: 0, y: 9, z: 24 }, false), ALTO.clear, 'cerca del hoyo');
  v.dispose();
});

test('pocas llamadas de dibujo, el grupo que oculta la miniatura, y sin tensión propia', () => {
  const v = vida({ level: 'high' });
  let calls = 0, tris = 0;
  v.group.traverse((o) => {
    if (!o.isMesh) return;
    calls++;
    const g = o.geometry, per = (g.index?.count ?? g.attributes.position.count) / 3;
    tris += per * (o.isInstancedMesh ? o.count : g.instanceCount ?? 1);
  });
  assert.ok(calls <= 11, `${calls} llamadas`);
  assert.ok(v.group.getObjectByName('fort_mar').geometry.index.count / 3 < 11000);
  assert.ok(tris < 60000, `${Math.round(tris)} triángulos`);
  assert.ok(previewSceneryOf(course).includes(v.group.name));
  assert.equal('tension' in v, false, 'la da audio/fortalezaObstaculos.js');
  assert.ok(ROMPIENTES_MAX >= 12 && MODELO.rompientes.length > ROMPIENTES_MAX);
  v.dispose();
});

test('dispose libera todo lo suyo, una vez', () => {
  const { node, shared } = torre(), root = modelo(MODELO, [node]);
  let sharedGone = 0;
  shared.addEventListener('dispose', () => sharedGone++);
  const v = darVidaFortaleza(root, course, theme, { level: 'high' }), left = new Set();
  v.group.traverse((o) => { if (o.isMesh) for (const x of [o.geometry, o.material]) { left.add(x); x.addEventListener('dispose', () => left.delete(x)); } });
  const copy = node.children[0].material;
  left.add(copy); copy.addEventListener('dispose', () => left.delete(copy));
  assert.ok(left.size > 15);
  v.dispose();
  assert.equal(left.size, 0, [...left].map((x) => x.name || x.type).join(', '));
  assert.equal(sharedGone, 0);
  assert.equal(v.group.parent, null);
});

test('interiores del modelo: la Mansión sigue igual, y vale una lista de rectángulos', () => {
  const mansion = COURSE_SLOTS.find((c) => c?.name === 'La Mansión Encantada'), [x0, z0, x1, z1] = mansion.model.indoor, at = indoorAt(mansion);
  assert.equal(at((x0 + x1) / 2, (z0 + z1) / 2), true);
  assert.equal(at(x1 + 0.5, z1 + 0.5), false);
  const two = indoorAt({ model: { indoor: [[0, 0, 1, 1], [5, 5, 6, 6]] } });
  assert.deepEqual([two(0.5, 0.5), two(5.5, 5.5), two(3, 3)], [true, true, false]);
  // la fortaleza no lo necesita: su modelo oculta la capa entera de muros
  assert.equal(indoorAt(course), null);
  assert.ok(course.model.hide.includes('walls'));
});

const GLB = new URL('../public/models/fortaleza-blender.glb', import.meta.url);
const buf = readFileSync(GLB), glb = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
test('el modelo trae todos los sitios, y el espectro del pasillo está donde suena', () => {
  const data = parseFortaleza(glb.nodes.find((n) => n.extras?.fortaleza)?.extras.fortaleza);
  for (const [k, list] of Object.entries(data)) assert.ok(list.length, k);
  assert.ok(data.almenas.length >= 12);
  assert.ok(Math.hypot(data.fijos[0][0] + 9, data.fijos[0][2] + 19) < 1, 'VIGIA de fortalezaObstaculos.js');
});

test('el modelo cabe en su presupuesto: 250.000 triángulos, 5 MB, sin Draco y con texturas WebP', () => {
  const tris = glb.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + glb.accessors[p.indices].count / 3, 0);
  assert.ok(tris <= 250000 && buf.length <= 5e6, `${tris} triángulos, ${buf.length} bytes`);
  assert.ok(!glb.extensionsUsed.some((e) => /draco|meshopt/i.test(e)));
  assert.ok(glb.images.length && glb.images.every((i) => i.mimeType === 'image/webp'));
  assert.ok(glb.materials.every((m) => !m.doubleSided), 'una cámara detrás de un muro ve a través');
});

test('cada muro de la física tiene un muro del modelo que se aclara, con su segmento y su alto', () => {
  const walls = glb.nodes.filter((n) => /^vis_wall_\d/.test(n.name));
  // un material con transparencia en un muro que se aclara escribe profundidad y deja ver el cielo a través de la pared
  for (const n of walls) for (const p of glb.meshes[n.mesh].primitives) assert.notEqual(glb.materials[p.material].alphaMode, 'BLEND', n.name);
  // gruesos: se aclaran con la cámara dentro
  for (const n of walls) {
    const [ax, az, bx, bz] = n.extras.seg, { h, g } = n.extras, w = { a: [ax, az], b: [bx, bz], h, thick: g };
    const L = Math.hypot(bx - ax, bz - az), x = (ax + bx) / 2, z = (az + bz) / 2, at = (d) => ({ x: x - ((bz - az) / L) * d, y: 0.5, z: z + ((bx - ax) / L) * d });
    assert.ok(g > 0.15 && camInWall(at(0.1), w) && !camInWall(at(0.4), w) && !camInWall({ ...at(0), y: h + 0.3 }, w), n.name);
  }
  // de una sola cara: el motor los quita si la cámara está detrás; por delante, nunca
  const single = walls.filter((n) => n.extras.f);
  assert.ok(single.length >= 28, `${single.length} de una cara`);
  for (const { name, extras: { seg: [ax, az, bx, bz], f } } of single) {
    const at = (d) => ({ x: (ax + bx) / 2 + f[0] * d, z: (az + bz) / 2 + f[1] * d }), w = { a: [ax, az], front: f };
    assert.ok(Math.abs(Math.hypot(...f) - 1) < 0.01 && Math.abs(f[0] * (bx - ax) + f[1] * (bz - az)) < 0.05, name);
    assert.ok(behindWall(at(-0.5), w) && behindWall(at(0.05), w) && !behindWall(at(0.5), w), name);
  }
  // y las antorchas del patio cuelgan de uno: se apagan con él
  const root = new THREE.Group();
  walls.forEach((n) => { const o = new THREE.Object3D(); o.userData = n.extras; root.add(o); });
  const data = parseFortaleza(glb.nodes.find((n) => n.extras?.fortaleza).extras.fortaleza), patio = data.antorchas.filter(([, , z]) => z > 9 && z < 20.8);
  assert.ok(patio.length >= 8 && colgadas(root, patio).every(Boolean));
  assert.ok(walls.length >= 40 && walls.every((n) => n.extras?.seg?.length === 4 && n.extras.h > 0));
  const near = ([ax, az, bx, bz], x, z) => { const dx = bx - ax, dz = bz - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(ax + dx * k - x, az + dz * k - z); };
  const [ramp] = course.ramps, bare = [];
  for (const [[ax, az], [bx, bz]] of segmentsOf(course)) {
    const x = (ax + bx) / 2, z = (az + bz) / 2, L = Math.hypot(bx - ax, bz - az);
    if (L < 1.7 || (x === 1.7 && z > 25 && z < 27) || (Math.abs(Math.abs(x - ramp.x) - ramp.w / 2) < 0.02 && Math.abs(z - ramp.z) < 0.1)) continue; // jambas cortas, el pretil roto y los costados de la rampa
    if (!walls.some((n) => near(n.extras.seg, x, z) < 0.65)) bare.push([x, z]);
  }
  assert.deepEqual(bare, []);
});

test('el foso lo pone el modelo: el del motor va en su propia capa y solo la ocultan este hoyo y La Gran Operación', () => {
  assert.ok(course.model.hide.includes('pits'));
  assert.ok(MODEL_LAYERS.includes('pits'));
  for (const c of COURSE_SLOTS) if (c?.pits?.length && c !== course && c.theme !== 'operacion') assert.ok(!c.model?.hide?.includes('pits'), c.name);
});

test('los rivales acaban el hoyo por sus puntos de paso', () => {
  const segs = segmentsOf(course);
  let sunk = 0;
  for (let k = 0; k < 8; k++) {
    let n = 4001 + k * 977;
    const bot = new Bot({ id: 'b', skill: 0.8 }, course, segs, () => ((n = (n * 16807) % 2147483647) / 2147483647));
    bot.finishInstantly(k * 1.7);
    assert.equal(bot.done, true);
    if (bot.result().sunk) sunk++;
  }
  assert.equal(sunk, 8, 'todos embocan: acabar por tope de golpes no vale');
});

test('hielo: la lámina llena justo el rectángulo que resbala, la escarcha se deshace por fuera y gana siempre a la losa', () => {
  const style = THEME_DECOR.fortaleza.ice;
  for (const [i, r] of course.ice.entries()) {
    const g = icePlateGeometry(r, style, i), p = g.attributes.position, c = g.attributes.color, n = g.attributes.normal;
    let edge = 0;
    for (let k = 0; k < p.count; k++) {
      const over = Math.max(Math.abs(p.getX(k)) - r.w / 2, Math.abs(p.getZ(k)) - r.d / 2);
      assert.ok(over <= ICE_FRINGE + 1e-6 && n.getY(k) === 1 && p.getY(k) === 0);
      if (over > 0.01) assert.equal(c.getW(k), 0, 'fuera del rectángulo no hay lámina');
      if (Math.abs(over) < 1e-6) edge++;
    }
    assert.ok(edge >= 30);
    // todos los triángulos miran arriba
    const ix = g.index, v = (k) => [p.getX(ix.getX(k)), p.getZ(ix.getX(k))];
    for (let k = 0; k < ix.count; k += 3) { const [a, b, d] = [v(k), v(k + 1), v(k + 2)]; assert.ok((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 1e-6); }
  }
  // el suelo del modelo lleva polygonOffset: sin uno mayor, el hielo desaparece bajo él según el ángulo
  const [m] = makeIcePlates(course.ice, style, null, () => 0);
  assert.ok(m.material.polygonOffset && m.material.polygonOffsetFactor <= -12 && !m.material.depthWrite);
});

test('suelo: la losa va debajo; ribete, alcantarilla y lo que pone el motor (salida, sombra de la bola) no quedan tapados', () => {
  const floors = glb.nodes.filter((n) => /^nocast_floor_/.test(n.name)), capa = (k) => floors.find((n) => n.name === `nocast_floor_${k}`).extras?.capa;
  assert.deepEqual([capa('losa'), capa('ribete'), capa('lines')], [0, 1, 2]);
  assert.ok(floors.every((n) => Number.isFinite(n.extras?.capa)), 'todos con su capa');
  // el motor hace caso a la capa aunque las alturas digan lo contrario (la losa abarca tres pisos)
  const root = new THREE.Group(), add = (name, y, extras) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, y, 0), new THREE.MeshBasicMaterial());
    m.name = name; m.userData = extras; root.add(m); return m;
  };
  const losa = add('nocast_floor_losa', 2.6, { capa: 0 }), lines = add('nocast_floor_lines', 0.2, { capa: 2 });
  layerFlatFloors(root);
  assert.ok(!losa.material.polygonOffset || losa.material.polygonOffsetFactor >= 0, 'la losa no adelanta a nada');
  assert.ok(lines.material.polygonOffset && lines.material.polygonOffsetFactor < 0);
});

test('almas del hoyo: rodean el hoyo sin taparlo, siguen el suelo, no saltan y se calman con movimiento reducido', () => {
  const style = THEME_DECOR.fortaleza.cupSouls, drape = (x, z) => 0.1 * x - 0.05 * z;
  for (const level of ['low', 'medium', 'high']) {
    const s = makeCupSouls({ level, style, drape }), [m] = s.group.children, p = m.geometry.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const r = Math.hypot(p.getX(k), p.getZ(k));
      assert.ok(r > CUP_R - 1e-6 && r < style.r + 1e-6);
      assert.ok(Math.abs(p.getY(k) - drape(p.getX(k), p.getZ(k)) - 0.007) < 1e-6);
    }
    assert.equal(m.material.defines.SOULS, CUP_SOULS_COUNT[level]);
    assert.ok(m.material.transparent && !m.material.depthWrite && m.material.polygonOffsetFactor < 0 && m.renderOrder < 0);
    s.dispose();
  }
  const life = (o) => { const s = makeCupSouls({ level: 'low', style, ...o }); return [s, s.group.children[0].material.uniforms]; };
  const [s, u] = life(), [, calm] = life({ still: true }), [, strong] = life({ style: { ...style, strength: 5 } });
  assert.ok(Math.abs(u.uSpeed.value * 1000 - Math.round(u.uSpeed.value * 1000)) < 1e-9, 'vidas enteras: no salta');
  assert.ok(calm.uSpeed.value <= u.uSpeed.value * 0.12);
  assert.equal(strong.uStrength.value, CUP_SOULS_MAX);
  s.update(1003);
  assert.equal(u.uT.value, 3);
});
