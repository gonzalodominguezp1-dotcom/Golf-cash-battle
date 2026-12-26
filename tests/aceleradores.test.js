import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Aceleradores nuevos (laboratorio, 2026-12-02): solo aspecto. La zona física (onBoost), course.js y las luces (F2) no cambian.
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d(), addEventListener() {} }) };

const THREE = await import('three');
const { BOOST_BEVEL, BOOST_BUDGET, BOOST_CALLS, BOOST_FICHAS, BOOST_FRAME, BOOST_KINDS, BOOST_LIFT, BOOST_SINK, BOOST_TOP, boostStyleOf, makeBoost } = await import('../src/game/render/assets/aceleradores.js');
const { onBoost } = await import('../src/game/physics.js');
const { ANTES: COURSES } = await import('./helpers/catalog.js');
// el laboratorio enseña solo hoyos en juego
const { COURSES: JUEGO } = await import('../src/game/courses.js');
// el laboratorio enseña solo hoyos en juego: los temas de los retirados se quedan sin maqueta
const { THEMES } = await import('../src/game/themes.js');
const { qualityPreset } = await import('../src/game/render/quality.js');
const { getAsset, seededRng } = await import('../src/lab/assetRegistry.js');
const { oldBoost } = await import('../src/lab/assets/aceleradoresPatch.js');
await import('../src/lab/assets/aceleradoresEjemplos.js');

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
const ALL = COURSES;
/** Cada acelerador real con su hoyo y su tema. */
const BOOSTS = ALL.flatMap((c) => (c.boosts ?? []).map((b, i) => ({ c, b, i, theme: THEMES[c.theme] })));
const FICHA_KEYS = ['kind', 'base', 'baseAlt', 'arrow', 'arrowEdge', 'frame', 'frameAlt', 'accent', 'speed', 'glow', 'pulse'];

const triCount = (g) => (g.index?.count ?? g.attributes.position.count) / 3;
function cost(root) {
  const c = { tris: 0, calls: 0 };
  root.traverse((o) => {
    if (o.isMesh) c.tris += triCount(o.geometry);
    if (o.isMesh || o.isLine || o.isPoints) c.calls++;
  });
  return c;
}
const build = (x, level) => makeBoost(x.b, { level, style: boostStyleOf(x.theme, THEMES), cyber: !!x.theme.cyberCity });

/** Preprocesador mínimo de GLSL: deja solo las líneas activas para KIND y DETAIL (#if, #elif, #else, #endif). */
function resolveGlsl(src, defs) {
  const out = [], stack = [];
  const ev = (e) => {
    const x = e.replace(/KIND|DETAIL/g, (k) => String(defs[k]));
    if (!/^[\d\s=<>!&|()]+$/.test(x)) throw new Error(`#if no soportado: ${e}`);
    return !!Function(`return (${x})`)();
  };
  const on = () => stack.every((f) => f.on);
  for (const line of src.split('\n')) {
    const t = line.trim();
    let m;
    if ((m = t.match(/^#if (.*)$/))) {
      const parent = on();
      const v = parent && ev(m[1]);
      stack.push({ on: v, done: v, parent });
      continue;
    }
    if ((m = t.match(/^#elif (.*)$/))) {
      const fr = stack.at(-1);
      const v = fr.parent && !fr.done && ev(m[1]);
      fr.on = v;
      fr.done ||= v;
      continue;
    }
    if (t === '#else') {
      const fr = stack.at(-1);
      fr.on = fr.parent && !fr.done;
      fr.done = true;
      continue;
    }
    if (t === '#endif') {
      stack.pop();
      continue;
    }
    if (on()) out.push(line);
  }
  return out.join('\n');
}

/** Huella de lo que pinta un tema: ficha, tipo, sombreadores ya resueltos, uniformes, placa y polygonOffset. */
function boostPrint(id, level) {
  const m = makeBoost({ w: 1, d: 1.6, dir: [0, -1] }, { level, style: THEMES[id].decor.boost, cyber: id === 'cyber2078' });
  const mat = m.mesh.material, g = m.mesh.geometry;
  const u = Object.fromEntries(Object.entries(mat.uniforms).filter(([k]) => k.startsWith('u') && !/fog/i.test(k)).map(([k, v]) => [k, v.value?.toArray ? v.value.toArray() : v.value]));
  // los números se redondean a 1e-6: la conversión de color de three (Math.pow) cambia en el último bit entre versiones de
  // Node (22 en la CI, 26 en local) y un bit distinto cambiaba toda la huella. 1e-6 sigue detectando cualquier cambio de dibujo
  const round = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e6) / 1e6 : v);
  const txt = JSON.stringify({
    ficha: THEMES[id].decor.boost, kind: mat.defines.KIND, detail: mat.defines.DETAIL,
    frag: resolveGlsl(mat.fragmentShader, mat.defines), vert: resolveGlsl(mat.vertexShader, mat.defines), u,
    pos: Array.from(g.attributes.position.array), po: [mat.polygonOffset, mat.polygonOffsetFactor, mat.polygonOffsetUnits],
  }, round);
  return createHash('sha256').update(txt).digest('hex').slice(0, 16);
}

test('catálogo de pruebas: hay 23 aceleradores, en los temas del inventario', () => {
  // los 3 de La Herradura, El Molino del Prado y Cyberpunk2078 + los 4 de El Santuario Celestial (heaven) + los 4 de El Gran Estadio (stadium) + los 2 de La Estación Orbital (space)
  // + los 7 de La Galaxia Arcoíris (galaxia) + los 2 de El Gran Cañón (granCanon) + la runa de El Umbral Rúnico (runas)
  assert.equal(BOOSTS.length, 23);
  assert.deepEqual([...new Set(BOOSTS.map((x) => x.c.theme))].sort(), ['cyber2078', 'beachNight', 'heaven', 'meadowDay', 'stadium', 'space', 'galaxia', 'granCanon', 'runas'].sort());
});

test('fichas completas, una por tema, sin objetos compartidos', () => {
  for (const id of ['snow', 'beachNight', 'meadowDay', 'neonPink', 'neon', 'cyber2078', 'heaven', 'stadium', 'goldenHour']) {
    const f = BOOST_FICHAS[id];
    assert.ok(f, id);
    assert.deepEqual(Object.keys(f).sort(), [...FICHA_KEYS].sort(), `${id}: campos`);
    assert.ok(BOOST_KINDS.includes(f.kind), `${id}: kind`);
    for (const k of ['base', 'baseAlt', 'arrow', 'arrowEdge', 'frame', 'frameAlt', 'accent']) assert.ok(Number.isInteger(f[k]) && f[k] >= 0 && f[k] <= 0xffffff, `${id}.${k}`);
    assert.ok(f.speed > 0 && f.glow >= 0 && f.glow <= 1, `${id}: speed y glow`);
    for (const v of Object.values(f)) assert.notEqual(typeof v, 'object', `${id}: sin objetos`);
  }
  // el pulso es solo del hoyo 15
  assert.deepEqual(Object.entries(BOOST_FICHAS).filter(([, f]) => f.pulse).map(([k]) => k), ['cyber2078']);
  // cada tema con acelerador encuentra su propia ficha
  for (const x of BOOSTS) assert.equal(boostStyleOf(x.theme, THEMES), BOOST_FICHAS[x.c.theme], x.c.name);
  // con theme.decor.boost manda la del tema
  const own = { kind: 'plain' };
  assert.equal(boostStyleOf({ decor: { boost: own } }, THEMES), own);
});

test('presupuesto: 1 malla y los triángulos fijados (placa con bisel), en las tres calidades (antes: 2 mallas y 4 triángulos)', () => {
  for (const x of BOOSTS) {
    const before = oldBoost(x.b, !!x.theme.cyberCity).group;
    assert.deepEqual(cost(before), { tris: 4, calls: 2 }, `${x.c.name}: antes`);
    for (const level of LEVELS) {
      const c = cost(build(x, level).group);
      assert.equal(c.calls, BOOST_CALLS, `${x.c.name} ${level}: llamadas`);
      assert.equal(c.tris, BOOST_BUDGET[level], `${x.c.name} ${level}: triángulos`);
      assert.ok(c.tris <= 10, `${x.c.name} ${level}: como mucho 10 (cara de arriba y bisel)`);
    }
  }
});

test('superficie: sin NaN, sin caras degeneradas, normales hacia fuera y placa algo elevada (sin planos a la altura del green)', () => {
  for (const x of BOOSTS) for (const level of LEVELS) {
    const { mesh } = build(x, level);
    const g = mesh.geometry;
    for (const [k, at] of Object.entries(g.attributes)) assert.ok(at.array.every(Number.isFinite), `${x.c.name} ${level}: ${k}`);
    const p = g.attributes.position, n = g.attributes.normal, sd = g.attributes.aSide;
    const box = new THREE.Box3().setFromBufferAttribute(p);
    const center = box.getCenter(new THREE.Vector3());
    for (let i = 0; i < p.count; i += 3) {
      const v = (k) => new THREE.Vector3().fromBufferAttribute(p, i + k);
      const f = new THREE.Vector3().crossVectors(v(1).sub(v(0)), v(2).sub(v(0)));
      assert.ok(f.length() > 1e-6, `${x.c.name} ${level}: cara degenerada`);
      assert.ok(f.y > 0, `${x.c.name} ${level}: cara hacia abajo`);
      const mid = v(0).add(v(1)).add(v(2)).divideScalar(3);
      const out = mid.sub(center).setY(0);
      for (let k = 0; k < 3; k++) {
        const nk = new THREE.Vector3().fromBufferAttribute(n, i + k);
        assert.ok(Math.abs(nk.length() - 1) < 1e-5, `${x.c.name}: normal unitaria`);
        assert.ok(nk.dot(f.clone().normalize()) > 0.999, `${x.c.name}: normal de la cara`);
        if (sd.getX(i + k) === 0) assert.ok(nk.y > 0.999, `${x.c.name}: arriba, normal hacia arriba`);
        else assert.ok(nk.dot(out) > 0 && nk.y > 0, `${x.c.name}: bisel, normal hacia fuera y arriba`);
      }
    }
    // cara de arriba a BOOST_TOP sobre el green (ni a ras, que parpadea, ni más de 1 cm, que hundiría la bola) y pie enterrado
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (sd.getX(i) === 0) assert.ok(Math.abs(y - BOOST_TOP) < 1e-6, `${x.c.name}: arriba`);
      else assert.ok(Math.abs(y - BOOST_TOP) < 1e-6 || Math.abs(y + BOOST_SINK) < 1e-6, `${x.c.name}: bisel`);
    }
    assert.ok(BOOST_LIFT >= 0 && BOOST_TOP + BOOST_LIFT >= 0.005 && BOOST_TOP + BOOST_LIFT <= 0.01, 'altura sobre el green');
    assert.ok(BOOST_SINK > 0 && BOOST_BEVEL > 0);
  }
});

test('huella: cubre el rectángulo físico y lo pasa como mucho el marco (6 cm)', () => {
  for (const x of BOOSTS) {
    const { mesh } = build(x, 'medium');
    // la cara de arriba (aSide = 0): el bisel sale BOOST_BEVEL más por fuera
    const p = mesh.geometry.attributes.position, sd = mesh.geometry.attributes.aSide;
    const box = new THREE.Box3(), all = new THREE.Box3().setFromBufferAttribute(p);
    for (let i = 0; i < p.count; i++) if (sd.getX(i) === 0) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i));
    assert.ok(Math.abs(all.max.x - box.max.x - BOOST_BEVEL) < 1e-6 && Math.abs(box.min.z - all.min.z - BOOST_BEVEL) < 1e-6, `${x.c.name}: bisel`);
    const { w, d } = x.b;
    for (const [got, want] of [[-box.min.x, w / 2], [box.max.x, w / 2], [-box.min.z, d / 2], [box.max.z, d / 2]]) {
      assert.ok(got >= want, `${x.c.name}: cubre la zona`);
      assert.ok(got - want <= 0.07 && Math.abs(got - want - BOOST_FRAME) < 1e-6, `${x.c.name}: marco de 6 cm`);
    }
    // el interior que el sombreador pinta como zona (uHalf, en ejes del impulso) es el rectángulo de la física
    const h = mesh.material.uniforms.uHalf.value;
    const alongX = x.b.dir[0] !== 0;
    assert.deepEqual([h.x * 2, h.y * 2], alongX ? [d, w] : [w, d], `${x.c.name}: zona`);
    // y esa zona es la de onBoost: dentro justo antes del borde y fuera justo después
    const course = { boosts: [x.b] };
    for (const s of [-1, 1]) {
      assert.ok(onBoost(course, x.b.x + s * (w / 2 - 0.01), x.b.z), `${x.c.name}: dentro en x`);
      assert.ok(!onBoost(course, x.b.x + s * (w / 2 + 0.01), x.b.z), `${x.c.name}: fuera en x`);
    }
  }
});

test('las flechas apuntan a dir: la coordenada «a lo largo» crece en la dirección del impulso', () => {
  for (const x of BOOSTS) {
    const { mesh } = build(x, 'high');
    const p = mesh.geometry.attributes.position, at = mesh.geometry.attributes.aAt;
    const [dx, dz] = x.b.dir;
    for (let i = 0; i < p.count; i++) {
      const along = p.getX(i) * dx + p.getZ(i) * dz;
      const across = p.getX(i) * -dz + p.getZ(i) * dx;
      assert.ok(Math.abs(at.getY(i) - along) < 1e-6, `${x.c.name}: a lo largo`);
      assert.ok(Math.abs(at.getX(i) - across) < 1e-6, `${x.c.name}: a lo ancho`);
    }
    // las flechas avanzan: la fase sube con el tiempo (módulo 1) a speed / spacing por segundo
    const m = build(x, 'high');
    const u = m.mesh.material.uniforms;
    m.update(0);
    m.update(0.1);
    const step = u.uPhase.value;
    const style = boostStyleOf(x.theme, THEMES);
    assert.ok(Math.abs(step - (0.1 * style.speed) / u.uSpacing.value) < 1e-9, `${x.c.name}: avance`);
  }
});

test('tiempo: fases acotadas y sin saltos en partidas largas', () => {
  const x = BOOSTS.find((y) => y.theme.cyberCity);
  const m = build(x, 'high');
  const u = m.mesh.material.uniforms;
  const read = (t) => (m.update(t), [u.uPhase.value, u.uPulse.value, u.uTwinkle.value]);
  for (const t of [0, 59.999, 60, 3600.5, 36000.25]) {
    const [ph, pu, tw] = read(t);
    assert.ok(ph >= 0 && ph < 1 && pu >= 0 && pu < Math.PI * 2 && tw >= 0 && tw < 1, `t=${t}`);
  }
  // el destello hace 7 ciclos enteros por periodo: al dar la vuelta (60 s) no salta
  const tw = (t) => Math.sin(2 * Math.PI * read(t)[2] * 7);
  assert.ok(Math.abs(tw(59.9999) - tw(60)) < 1e-2);
  // el pulso del hoyo 15 va a la velocidad de antes: 9 + 1,5 · 7 rad/s
  read(0);
  assert.ok(Math.abs(read(0.1)[1] - 0.1 * 19.5) < 1e-9);
});

test('hoyo 15: polygonOffset como el pad de antes; el resto no lo lleva', () => {
  for (const x of BOOSTS) {
    const mat = build(x, 'low').mesh.material;
    assert.equal(mat.polygonOffset, !!x.theme.cyberCity, x.c.name);
    if (x.theme.cyberCity) assert.deepEqual([mat.polygonOffsetFactor, mat.polygonOffsetUnits], [-1, -4]);
    assert.equal(mat.transparent, false, `${x.c.name}: opaco`);
    assert.equal(mat.fog, true, `${x.c.name}: niebla`);
  }
});

test('sombreador: un programa por tipo y calidad, con #if cerrados', () => {
  const x = BOOSTS[0];
  const mat = build(x, 'low').mesh.material;
  const lines = mat.fragmentShader.split('\n');
  let depth = 0;
  for (const l of lines) {
    if (/^\s*'?\s*#if/.test(l.replace(/^'\s*/, ''))) depth++;
    if (/#endif/.test(l)) depth--;
    assert.ok(depth >= 0);
  }
  assert.equal(depth, 0);
  const keys = new Set();
  for (const y of BOOSTS) for (const level of LEVELS) keys.add(JSON.stringify(build(y, level).mesh.material.defines));
  // 7 tipos en los hoyos en juego, por 3 calidades
  assert.equal(keys.size, 21);
});

test('determinismo y rng: el mismo acelerador sale igual y no gasta tiradas (30 semillas)', () => {
  const asset = getAsset('track-boost');
  for (const x of BOOSTS) for (const level of LEVELS) {
    const a = build(x, level).mesh, b = build(x, level).mesh;
    assert.deepEqual([...a.geometry.attributes.position.array], [...b.geometry.attributes.position.array]);
    assert.deepEqual([...a.geometry.attributes.aAt.array], [...b.geometry.attributes.aAt.array]);
    assert.deepEqual(a.material.defines, b.material.defines);
  }
  for (const id of ['space', 'stadium', 'heaven'].filter((t) => JUEGO.some((c) => c.theme === t && c.boosts?.length))) {
    const preset = { level: 'medium', ...qualityPreset('medium'), sceneTheme: THEMES[id] };
    const ref = [...asset.makeNew(seededRng(SEEDS[0]), preset).userData.lab.measure.children[0].geometry.attributes.position.array];
    for (const seed of SEEDS) {
      let calls = 0;
      const base = seededRng(seed), rng = () => (calls++, base());
      const got = asset.makeNew(rng, preset).userData.lab.measure.children[0].geometry.attributes.position.array;
      assert.deepEqual([...got], ref, `${id} semilla ${seed}`);
      assert.equal(calls, 0, `${id}: tiradas`);
    }
  }
});

test('laboratorio: antes y después solo en los temas con acelerador y sin luces', () => {
  const asset = getAsset('track-boost');
  assert.ok(asset);
  const withBoost = new Set(JUEGO.filter((c) => c.boosts?.length).map((c) => c.theme));
  for (const [id, sceneTheme] of Object.entries(THEMES)) for (const level of LEVELS) {
    const preset = { level, ...qualityPreset(level), sceneTheme };
    const before = asset.makeOld(seededRng(1), preset), after = asset.makeNew(seededRng(1), preset);
    assert.equal(!!before, withBoost.has(id), `${id} antes`);
    assert.equal(!!after, withBoost.has(id), `${id} después`);
    for (const side of [before, after]) {
      if (!side) continue;
      let lights = 0;
      side.traverse((o) => o.isLight && lights++);
      assert.equal(lights, 0, `${id}: sin luces propias`);
      assert.ok(side.userData.lab.measure && side.userData.wall.update);
      side.userData.wall.update(1.5);
    }
    if (after) assert.deepEqual(cost(after.userData.lab.measure), { tris: BOOST_BUDGET[level], calls: 1 });
    if (before) assert.deepEqual(cost(before.userData.lab.measure), { tris: 4, calls: 2 });
  }
});

// --- segunda vuelta (revisión del usuario, 2026-12-02): neon, neonPink y meadowDay nuevos; snow, beachNight y cyber2078 igual ---

// huella de antes de la segunda vuelta (ficha, sombreadores resueltos, uniformes, placa y polygonOffset), con los números
// redondeados a 1e-6 (2026-12-02: las de sin redondear daban otro hash con Node 22 en la CI). Regeneradas cuando la huella sin
// redondear aún coincidía con la de antes de la segunda vuelta: el dibujo de los tres temas es el mismo.
const KEPT = {
  snow: { low: '77a59532e0a1cb99', medium: '5c1df12cae234078', high: '1754c16f69c7dbe4' },
  beachNight: { low: '13c6fc10ac21c1f4', medium: 'c081386b0136de53', high: 'bd34513cf3012a7f' },
  cyber2078: { low: '5f7cdbf0d54bbf0a', medium: 'cc85c3819a2fdd8b', high: 'ef78ece41db3e39b' },
};

test('snow, beachNight y cyber2078 no cambian: misma ficha y mismo dibujo que antes de la segunda vuelta', () => {
  for (const [id, byLevel] of Object.entries(KEPT)) for (const level of LEVELS) assert.equal(boostPrint(id, level), byLevel[level], `${id} ${level}`);
});

test('neon, neonPink y meadowDay: estilos propios del tema, distintos entre sí y de los de la primera vuelta', () => {
  assert.deepEqual([BOOST_FICHAS.neon.kind, BOOST_FICHAS.neonPink.kind, BOOST_FICHAS.meadowDay.kind], ['ascii', 'sign', 'fair']);
  assert.ok(!BOOST_KINDS.includes('meadow') && !BOOST_KINDS.includes('neon'), 'los tipos viejos ya no existen');
  // neon y neonPink no son un recoloreado: tipo distinto y, en cada uno, el neón principal de su tema en la flecha
  assert.equal(BOOST_FICHAS.neon.arrow, THEMES.neon.neon[0]);
  assert.equal(BOOST_FICHAS.neonPink.arrow, THEMES.neonPink.neon[0]);
  assert.ok(THEMES.neonPink.neon.includes(BOOST_FICHAS.neonPink.frame) && THEMES.neonPink.neon.includes(BOOST_FICHAS.neonPink.accent), 'neonPink: menta y violeta de su paleta');
  assert.ok(THEMES.neon.neon.includes(BOOST_FICHAS.neon.accent), 'neon: rosa de su paleta');
  // meadowDay: el azul de la pista y el rojo y blanco de los bordillos de su looping
  const loop = THEMES.meadowDay.decor.loop;
  assert.deepEqual([BOOST_FICHAS.meadowDay.base, BOOST_FICHAS.meadowDay.frame, BOOST_FICHAS.meadowDay.accent], [loop.bed, loop.curb, loop.curbAlt]);
  // cada uno pinta su propio bloque del sombreador
  const codeOf = (id, level) => {
    const mat = makeBoost({ w: 1, d: 1.6, dir: [0, -1] }, { level, style: BOOST_FICHAS[id] }).mesh.material;
    return resolveGlsl(mat.fragmentShader, mat.defines);
  };
  const codes = ['neon', 'neonPink', 'meadowDay'].map((id) => codeOf(id, 'high'));
  assert.equal(new Set(codes).size, 3);
  assert.ok(codes.every((c) => c.includes('boostStyle()')));
});

test('estilos nuevos en Bajo: sin ruido ni destellos (ni bHash ni bNoise en su dibujo), con bordes suavizados', () => {
  for (const id of ['neon', 'neonPink', 'meadowDay']) {
    const mat = makeBoost({ w: 1, d: 1.6, dir: [0, -1] }, { level: 'low', style: BOOST_FICHAS[id] }).mesh.material;
    const code = resolveGlsl(mat.fragmentShader, mat.defines);
    const body = code.slice(code.indexOf('vec3 boostStyle()'));
    assert.ok(!/bHash\(|bNoise\(/.test(body), `${id}: sin ruido en Bajo`);
    assert.ok(body.includes('fwidth'), `${id}: bordes suavizados con fwidth`);
    // en Alto, neon sí lleva el parpadeo de celdas (un carácter que cambia)
    if (id === 'neon') {
      const hi = makeBoost({ w: 1, d: 1.6, dir: [0, -1] }, { level: 'high', style: BOOST_FICHAS[id] }).mesh.material;
      const hc = resolveGlsl(hi.fragmentShader, hi.defines);
      assert.ok(/bHash\(/.test(hc.slice(hc.indexOf('vec3 boostStyle()'))), 'neon Alto: parpadeo');
    }
  }
});

test('estilos nuevos: la placa elevada con bisel, 1 malla, 10 triángulos y 0 tiradas, en los dos sentidos', () => {
  for (const id of ['neon', 'neonPink', 'meadowDay']) for (const level of LEVELS) for (const dir of [[0, -1], [1, 0]]) {
    const m = makeBoost({ w: 1.4, d: 1.4, dir }, { level, style: BOOST_FICHAS[id] });
    assert.deepEqual(cost(m.group), { tris: BOOST_BUDGET[level], calls: 1 }, `${id} ${level}`);
    const p = m.mesh.geometry.attributes.position, sd = m.mesh.geometry.attributes.aSide;
    let top = 0, bottom = 0;
    for (let i = 0; i < p.count; i++) {
      assert.ok(Number.isFinite(p.getY(i)));
      if (sd.getX(i) === 0) top = Math.max(top, p.getY(i));
      bottom = Math.min(bottom, p.getY(i));
    }
    assert.ok(Math.abs(top - BOOST_TOP) < 1e-6 && Math.abs(bottom + BOOST_SINK) < 1e-6, `${id}: placa`);
    assert.equal(m.mesh.material.polygonOffset, false, `${id}: sin polygonOffset (solo el hoyo 15)`);
    m.update(12.3);
    for (const k of ['uPhase', 'uTwinkle']) assert.ok(m.mesh.material.uniforms[k].value >= 0 && m.mesh.material.uniforms[k].value < 1);
  }
});
