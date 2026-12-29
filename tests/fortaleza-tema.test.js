// La Fortaleza de los Espectros (índice 30): su tema, sus obstáculos y lo que se mueve alrededor del modelo.
// Mientras no exista el glb, los sitios salen de MODELO, con la forma de 01-TOOLS/blender/fortaleza/CONTRATO.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { moverPos, windmillBlocks } from '../src/game/physics.js';
import { THEMES } from '../src/game/themes.js';
import { THEME_DECOR } from '../src/game/themeDecor.js';
import { indoorAt, previewSceneryOf } from '../src/game/render/courseModelRules.js';
import { groundHeight } from '../src/game/render/terrain.js';
import { ALTO, ESPECTROS, Y_MAR, bandada, brumas, corro, darVidaFortaleza, parseFortaleza, pendulos } from '../src/game/render/assets/fortaleza.js';
import { ROMPIENTES_MAX, relampago } from '../src/game/render/assets/fortalezaAire.js';
import { PRISON_TOP, makeBumper, makeMover, makeSpinner } from '../src/game/render/assets/obstaculos.js';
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

test('las varas unen la bóveda con el mango de cada hoja, también con movimiento reducido', () => {
  assert.deepEqual(pendulos(course), [course.movers[2], course.movers[3]]);
  for (const still of [false, true]) {
    const v = vida({ still }), cam = { x: 0, y: 3, z: -10 };
    const seen = new Set();
    for (const t of [0, 0.9, 2.1, 3.7]) {
      v.update(t, null, cam);
      pendulos(course).forEach((m, i) => {
        const p = moverPos(m, t), e = v.rods.ends[i];
        assert.ok(Math.hypot(e.x - p.x, e.z - p.z) < 1e-6 && Math.abs(e.y - groundHeight(course, m.x, m.z) - PRISON_TOP) < 0.05);
        assert.ok(v.rods.pins[i].y > e.y + 2 && v.rods.pins[i].y < course.model.ceilingY);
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
test('el modelo trae todos los sitios, y el espectro del pasillo está donde suena', { skip: !existsSync(GLB) && 'falta fortaleza-blender.glb (T2)' }, () => {
  const buf = readFileSync(GLB), json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const data = parseFortaleza(json.nodes.find((n) => n.extras?.fortaleza)?.extras.fortaleza);
  for (const [k, list] of Object.entries(data)) assert.ok(list.length, k);
  assert.ok(data.almenas.length >= 12);
  assert.ok(Math.hypot(data.fijos[0][0] + 9, data.fijos[0][2] + 19) < 1, 'VIGIA de fortalezaObstaculos.js');
});
