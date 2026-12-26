import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Familia 'arcade' (Salón Arcade): rebote de pinball, aspa de flipper, bloque sobre raíl y placa de galones ámbar.
// Las fichas van aquí escritas: no depende de themeDecor.js.
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d(), addEventListener() {} }) };

const THREE = await import('three');
const O = await import('../src/game/render/assets/obstaculos.js');
const { BOOST_BUDGET, BOOST_KINDS, makeBoost } = await import('../src/game/render/assets/aceleradores.js');
const { BALL_R, WALL_HALF } = await import('../src/game/physics.js');
const { THEME_DECOR } = await import('../src/game/themeDecor.js');

const LEVELS = ['low', 'medium', 'high'];
const FICHA = { kind: 'arcade', colors: [0x35d6ff, 0xff4fd8, 0xffd23f], body: 0x2a3050, trim: 0x8a92b0, warn: [0xffd07a, 0x16142a], glow: 0.9, warnGlow: 0.6 };
const SOLO_KIND = { kind: 'arcade' };
const RADII = [0.22, 0.3, 0.4, 0.5];
const tris = (m) => m.geometry.attributes.position.count / 3;
const meshes = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && out.push(o));
  return out;
};
function checkSurface(mesh, what) {
  const { position: p, normal } = mesh.geometry.attributes;
  for (const [k, at] of Object.entries(mesh.geometry.attributes)) assert.ok(at.array.every(Number.isFinite), `${what}: ${k}`);
  for (let i = 0; i < p.count; i += 3) {
    const v = (k) => new THREE.Vector3().fromBufferAttribute(p, i + k);
    const f = v(1).sub(v(0)).cross(v(2).sub(v(0)));
    assert.ok(f.length() > 1e-9, `${what}: cara degenerada ${i / 3}`);
    for (let k = 0; k < 3; k++) assert.ok(f.dot(new THREE.Vector3().fromBufferAttribute(normal, i + k)) > 0, `${what}: normal del revés ${i / 3}`);
  }
}
/** Rayos desde alrededor y arriba: lo primero que se toca no puede ser una cara por dentro (salvo un adorno pegado). */
function gaps(mesh, size) {
  const rays = new THREE.Raycaster(), under = new THREE.Raycaster();
  under.far = 0.03;
  mesh.material.side = THREE.DoubleSide;
  mesh.updateMatrixWorld(true);
  let bad = 0;
  for (let a = 0; a < 8; a++) for (const el of [8, 30, 50, 75]) {
    const an = (a / 8) * Math.PI * 2 + 0.13, e = (el * Math.PI) / 180;
    const dir = new THREE.Vector3(-Math.cos(an) * Math.cos(e), -Math.sin(e), -Math.sin(an) * Math.cos(e));
    const u = new THREE.Vector3(-Math.sin(an), 0, Math.cos(an)), v = new THREE.Vector3().crossVectors(u, dir);
    for (let x = -12; x <= 12; x++) for (let y = -7; y <= 7; y++) {
      rays.set(new THREE.Vector3(0, 0.3, 0).addScaledVector(dir, -4).addScaledVector(u, (x / 12) * size).addScaledVector(v, (y / 7) * 0.55), dir);
      const hits = rays.intersectObject(mesh, false);
      if (!hits.length || hits[0].face.normal.dot(dir) <= 0) continue;
      const inward = hits[0].face.normal.clone().negate();
      under.set(hits[0].point.clone().addScaledVector(inward, 1e-4), inward);
      if (!under.intersectObject(mesh, false).some((h) => h.face.normal.dot(inward) < 0)) bad++;
    }
  }
  mesh.material.side = THREE.FrontSide;
  return bad;
}
/** Colores (hex) de los vértices que brillan. */
function glowColors(mesh) {
  const { color, aGlow } = mesh.geometry.attributes, out = new Set(), c = new THREE.Color();
  for (let i = 0; i < color.count; i++) if (aGlow.getX(i) > 0) out.add(c.setRGB(color.getX(i), color.getY(i), color.getZ(i)).getHex());
  return out;
}

test('arcade: es una familia de obstáculos y un estilo de acelerador', () => {
  assert.ok(O.OBSTACLE_KINDS.includes('arcade'));
  assert.ok(BOOST_KINDS.includes('arcade'));
  assert.ok(!BOOST_KINDS.includes('sign') && !BOOST_KINDS.includes('ascii'), 'los estilos sin tema ya no están');
});

test('rebote arcade: presupuesto, 1 malla, radio y altura de la física, sin huecos, también con la ficha incompleta', () => {
  for (const style of [FICHA, SOLO_KIND]) for (const level of LEVELS) for (const r of RADII) {
    const g = O.makeBumper({ r, level, style, index: 1 }), what = `${level} r=${r}`;
    assert.equal(meshes(g).length, 1);
    const mesh = meshes(g)[0], p = mesh.geometry.attributes.position;
    assert.ok(tris(mesh) <= O.BUMPER_BUDGET[level], `${what}: ${tris(mesh)}`);
    checkSurface(mesh, what);
    let top = 0;
    for (let i = 0; i < p.count; i++) {
      const d = Math.hypot(p.getX(i), p.getZ(i)), y = p.getY(i);
      top = Math.max(top, y);
      assert.ok(y >= -1e-6 && d <= r * (y <= O.BUMPER_BASE_H + 1e-6 ? 1.06 : 1.26) + 1e-6, `${what}: ${(d / r).toFixed(3)} r a ${y.toFixed(2)}`);
    }
    assert.ok(Math.abs(top - O.bumperHeight(r)) < 1e-6, `${what}: alto ${top}`);
    // a la altura de la bola hay pared a menos de 4 cm del radio de choque, en todas las direcciones
    mesh.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2 + 0.003, dir = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
      ray.set(new THREE.Vector3(Math.cos(a) * 3, BALL_R + 0.0007, Math.sin(a) * 3), dir);
      const hit = ray.intersectObject(mesh, false)[0];
      assert.ok(hit && r - (3 - hit.distance) <= 0.04, `${what}: hueco`);
    }
  }
  for (const level of LEVELS) for (const r of [0.22, 0.5]) assert.equal(gaps(meshes(O.makeBumper({ r, level, style: FICHA }))[0], r * 1.3), 0, `${level} r=${r}`);
});

test('rebote arcade: alterna cian, magenta y amarillo por índice', () => {
  for (const style of [FICHA, SOLO_KIND]) {
    [0x35d6ff, 0xff4fd8, 0xffd23f, 0x35d6ff].forEach((hex, index) => {
      const colors = glowColors(meshes(O.makeBumper({ r: 0.35, level: 'medium', style, index }))[0]);
      assert.ok(colors.has(hex), `#${index}`);
      for (const other of [0x35d6ff, 0xff4fd8, 0xffd23f]) if (other !== hex) assert.ok(!colors.has(other), `#${index}: solo su color`);
    });
  }
});

test('rebote arcade: con la ficha del tema neon sigue alternando cian, magenta y amarillo', () => {
  [0x35d6ff, 0xff4fd8, 0xffd23f].forEach((hex, index) => {
    const g = O.makeBumper({ r: 0.35, level: 'medium', style: THEME_DECOR.neon.obstacles, index });
    assert.ok(glowColors(meshes(g)[0]).has(hex), `#${index}`);
  });
});

test('rebote arcade: al golpearlo destellan tapa y cuello y el anillo baja; solo en el golpeado, y vuelve', () => {
  const a = O.makeBumper({ r: 0.35, level: 'high', style: FICHA }), b = O.makeBumper({ r: 0.35, level: 'high', style: FICHA, index: 1 });
  const ma = meshes(a)[0], mb = meshes(b)[0];
  const hit = (g) => g.userData.mats[0].userData.hit.value;
  const part = ma.geometry.attributes.aHit;
  assert.ok(part.array.includes(0) && part.array.includes(1) && part.array.includes(2), 'quieto, luz y anillo');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  ma.material.onBeforeCompile(sh);
  assert.equal(sh.uniforms.uHit, ma.material.userData.hit);
  assert.ok(sh.vertexShader.includes('transformed.y -=') && sh.vertexShader.includes('vGlow = aGlow;'));
  assert.ok(sh.fragmentShader.includes('vColor.rgb * vGlow;') && sh.fragmentShader.includes('vColor.rgb * vHit'));
  ma.onBeforeRender();
  assert.equal(hit(a), 0);
  a.userData.squash = 0.18; // lo que pone GolfGame
  ma.onBeforeRender();
  mb.onBeforeRender();
  assert.equal(hit(a), 1);
  assert.equal(hit(b), 0);
  let last = 1;
  for (let f = 0; f < 90; f++) {
    a.userData.squash *= 0.85; // lo que hace course.js cada fotograma
    ma.onBeforeRender();
    assert.ok(hit(a) <= last);
    last = hit(a);
  }
  assert.equal(last, 0);
});

test('aspa arcade: flipper dentro de su largo y su grueso, con los dos avisos y goma de neón', () => {
  for (const style of [FICHA, SOLO_KIND]) for (const level of LEVELS) for (const len of [1.2, 2.4, 3.2]) {
    const mesh = meshes(O.makeSpinner({ len, level, style }))[0], what = `${level} len=${len}`;
    assert.ok(tris(mesh) <= O.SPINNER_BUDGET[level], `${what}: ${tris(mesh)}`);
    checkSurface(mesh, what);
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox, p = mesh.geometry.attributes.position;
    assert.ok(Math.abs(box.max.x - len / 2) < 1e-6 && Math.abs(box.min.x + len / 2) < 1e-6 && box.max.y <= O.SPINNER_TOP + 1e-6, what);
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > 0.27) assert.ok(Math.abs(p.getZ(i)) <= WALL_HALF + 0.0035, `${what}: grueso`);
    const colors = glowColors(mesh);
    assert.ok(colors.has(0xffd07a), `${what}: goma`);
    assert.equal(gaps(mesh, len / 2 + 0.1), 0, `${what}: huecos`);
  }
});

test('bloque arcade: su planta de choque, con filo de neón', () => {
  for (const style of [FICHA, SOLO_KIND]) for (const [w, d] of [[0.6, 0.6], [1.4, 0.4], [0.4, 1.4]]) for (const axis of ['x', 'z']) {
    const mesh = meshes(O.makeMover({ w, d, style, axis }))[0], what = `${w}x${d} ${axis}`;
    assert.ok(tris(mesh) <= O.MOVER_BUDGET.low, `${what}: ${tris(mesh)}`);
    checkSurface(mesh, what);
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    for (const [got, want] of [[box.max.x, w / 2], [-box.min.x, w / 2], [box.max.z, d / 2], [-box.min.z, d / 2]]) assert.ok(got >= want - 1e-6 && got <= want + 0.012, what);
    assert.ok(box.max.y >= O.MOVER_H - 0.005 && box.max.y <= O.MOVER_TOP + 1e-6, what);
    assert.ok(glowColors(mesh).has(0x35d6ff), `${what}: neón`);
    assert.equal(gaps(mesh, Math.max(w, d) / 2 + 0.2), 0, `${what}: huecos`);
  }
});

test('raíl arcade: a ras, a lo largo del recorrido y con flechas dobles a los dos lados', () => {
  for (const style of [FICHA, SOLO_KIND]) for (const axis of ['x', 'z']) for (const level of LEVELS) {
    const m = { axis, range: 0.8, w: 0.6, d: 0.6 }, track = O.makeMoverTrack(m, style, level);
    assert.ok(track && track.name === 'mover-track');
    assert.ok(tris(track) <= O.TRACK_BUDGET, `${tris(track)}`);
    checkSurface(track, `raíl ${axis}`);
    track.geometry.computeBoundingBox();
    const box = track.geometry.boundingBox;
    const end = m.range + m.w / 2 + 0.05; // como la vía de la mina: sin meterse en los muros
    assert.ok(box.max.y <= O.TRACK_H + 1e-9 && Math.abs(box.max.x - end) < 1e-6 && Math.abs(box.min.x + end) < 1e-6);
    assert.equal(track.rotation.y, axis === 'x' ? 0 : Math.PI / 2);
    const p = track.geometry.attributes.position, glow = track.geometry.attributes.aGlow, sides = new Set();
    for (let i = 0; i < p.count; i++) if (glow.getX(i) > 0 && Math.abs(p.getX(i)) > m.w / 2) sides.add(Math.sign(p.getX(i)));
    assert.equal(sides.size, 2);
  }
});

const BOOST = { kind: 'arcade', base: 0x1a1f38, baseAlt: 0x4a3818, arrow: 0xffd07a, arrowEdge: 0xfff1cf, frame: 0x8a92b0, frameAlt: 0x2a3050, accent: 0x35d6ff, speed: 1.2, glow: 0.7, pulse: false };
test('acelerador arcade: 1 llamada, mismo presupuesto, secuencia suave hacia delante y ficha incompleta', () => {
  for (const style of [BOOST, { kind: 'arcade' }, THEME_DECOR.neon.boost]) for (const level of LEVELS) for (const dir of [[0, -1], [1, 0]]) {
    const m = makeBoost({ w: 1.4, d: 1.4, dir }, { level, style });
    assert.equal(meshes(m.group).length, 1);
    assert.equal(tris(m.mesh), BOOST_BUDGET[level]);
    const u = m.mesh.material.uniforms;
    assert.equal(u.uArrow.value.getHex(), 0xffd07a);
    assert.equal(u.uFrameAlt.value.getHex(), style.frameAlt ?? 0x2a3050);
    m.update(0);
    m.update(0.1);
    const rate = u.uPhase.value / 0.1;
    assert.ok(rate > 0.3 && rate <= 1.3 + 1e-9, `sin parpadeo brusco: ${rate} ciclos por segundo`);
  }
  const mat = makeBoost({ w: 1, d: 1.6, dir: [0, -1] }, { level: 'low', style: BOOST }).mesh.material;
  const from = mat.fragmentShader.indexOf('#elif KIND == 13');
  const body = from < 0 ? '' : mat.fragmentShader.slice(from, mat.fragmentShader.indexOf('col = mix(frameCol, col, pad);', from));
  assert.equal(mat.defines.KIND, 13);
  assert.ok(body && !/step\(|bHash|bNoise/.test(body.replace(/smoothstep\(/g, '')), 'sin encendidos en seco ni ruido');
});

// huella de lo que construía cyber2078 antes de añadir la familia arcade
const CYBER = { low: '23556193a397fd47', medium: 'f6cf42b5c7726c66', high: '9a5357077834cd8a' };
test('cyber2078 no cambia: rebote, aspa y bloque iguales, y sin raíl', () => {
  const style = THEME_DECOR.cyber2078.obstacles;
  for (const level of LEVELS) {
    const h = createHash('sha256');
    const parts = [...[0, 1, 2].map((index) => O.makeBumper({ r: 0.4, level, style, index })), O.makeSpinner({ len: 2.4, level, style }), O.makeMover({ w: 0.8, d: 0.5, level, style })];
    for (const g of parts) {
      const m = g.children[0];
      for (const k of ['position', 'color', 'aGlow']) h.update(JSON.stringify(Array.from(m.geometry.attributes[k].array, (v) => Math.round(v * 1e5) / 1e5)));
      h.update(JSON.stringify([Object.keys(m.geometry.attributes), m.material.customProgramCacheKey(), g.children.length]));
    }
    assert.equal(h.digest('hex').slice(0, 16), CYBER[level], level);
    assert.equal(O.makeMoverTrack({ axis: 'x', range: 1, w: 0.8, d: 0.5 }, style, level), null);
  }
});
