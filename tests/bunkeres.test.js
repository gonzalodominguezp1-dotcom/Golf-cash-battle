import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Búnkeres nuevos (laboratorio, 2026-12-02): solo aspecto. La zona de arena de la física (rectángulo de courses.js) no cambia.
const ctx2d = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ctx2d()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d(), addEventListener() {} }) };

const THREE = await import('three');
const { BUNKER_CALLS, BUNKER_DECO_THEMES, BUNKER_FADE, BUNKER_FICHAS, BUNKER_PROGRAM, bunkerCorner, bunkerGeometry, bunkerRings, bunkerStyleOf, makeBunker } = await import('../src/game/render/assets/bunkeres.js');
const { ANTES: COURSES } = await import('./helpers/catalog.js');
// el laboratorio enseña solo hoyos en juego
const { COURSES: JUEGO } = await import('../src/game/courses.js');
// el laboratorio enseña solo hoyos en juego: los temas de los retirados se quedan sin maqueta
const { THEMES } = await import('../src/game/themes.js');
const { ROULETTE_BASE, ROULETTE_THEME } = await import('../src/game/roulette/rouletteCourse.js');
const { getAsset, seededRng } = await import('../src/lab/assetRegistry.js');
const { oldBunker, oldBunkerTris } = await import('../src/lab/assets/bunkeresPatch.js');
await import('../src/lab/assets/bunkeresEjemplos.js');

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = Array.from({ length: 30 }, (_, i) => 1 + i * 7919);
// La Plaza de Las Ventas: sus piezas las cubre tests/ventas-piezas.test.js
const VENTAS = 'ventas';
const ALL = COURSES.filter((c) => c.theme !== VENTAS);
const SAND = ALL.flatMap((c) => c.sand.map((s, i) => ({ c, s, i })));
const SAND_THEMES = [...new Set(ALL.filter((c) => c.sand.length).map((c) => c.theme))];
// presupuesto de triángulos frente al búnker de antes, por calidad (Bajo: Nothing Phone 2a; Medio: gráficos integrados)
const BUDGET = { low: 0.25, medium: 0.42, high: 0.66 };

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const roundedSd = (x, y, hw, hd, r) => {
  const qx = Math.abs(x) - hw + r, qy = Math.abs(y) - hd + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};

test('catálogo de pruebas: hay 86 búnkeres en 23 temas, y todos tienen ficha', () => {
  assert.equal(SAND.length, 86); // 33 franjas de arena son de La Tumba del Faraón
  assert.equal(SAND_THEMES.length, 23);
  for (const id of SAND_THEMES) assert.ok(BUNKER_FICHAS[id], `ficha de ${id}`);
  // temas que siguen en el juego sin ningún hoyo que los use (hoyos retirados y desempate antiguo)
  const NO_HOLE = ['autumn', 'meadow', 'snow'];
  // + el terciopelo del casino: La Ruleta (rouletteCourse) tiene arena pero no está en COURSES
  assert.equal(ROULETTE_THEME, 'casino');
  assert.ok(ROULETTE_BASE.sand.length > 0);
  assert.deepEqual(Object.keys(BUNKER_FICHAS).sort(), [...SAND_THEMES, ROULETTE_THEME, VENTAS, ...NO_HOLE].sort());
});

test('fichas completas, con las mismas claves y sin objetos compartidos', () => {
  const keys = (o) => Object.keys(o).sort().join(',');
  const ref = BUNKER_FICHAS.meadow;
  const seen = new Set();
  for (const [id, f] of Object.entries(BUNKER_FICHAS).filter(([k]) => k !== VENTAS)) {
    assert.equal(keys(f), keys(ref), id);
    assert.equal(keys(f.deco), keys(ref.deco), `${id}.deco`);
    assert.equal(keys(f.glitch), keys(ref.glitch), `${id}.glitch`);
    for (const o of [f, f.deco, f.glitch, f.damp, f.grain]) {
      assert.ok(!seen.has(o), `${id}: objeto compartido`);
      seen.add(o);
    }
    for (const k of ['tint', 'glowColor']) assert.ok(Number.isInteger(f[k]), `${id}.${k}`);
    assert.ok(f.height > 0 && f.height <= 0.05, `${id}: lomo`);
    assert.ok(['none', 'pebble', 'shell', 'leaf', 'turf'].includes(f.deco.shape), `${id}: forma`);
  }
  // nieve polvo solo donde el juego la tiene hoy (theme.snowSand: glacier); el tema snow lleva arena
  // operacion: los algodones también usan la textura de polvo
  // heaven: las nubes que frenan usan la textura de polvo (ficha snow), pero el tema no es nevado (sin snowSand)
  for (const id of SAND_THEMES) assert.equal(BUNKER_FICHAS[id].snow, ['heaven', 'operacion'].includes(id) ? true : !!THEMES[id].snowSand, `${id}: nieve`);
  assert.equal(BUNKER_FICHAS.glacier.snow, true);
  assert.equal(BUNKER_FICHAS.snow.snow, false);
  // la ficha del decorado manda; un tema sin ficha usa la de la pradera
  assert.equal(bunkerStyleOf({ decor: { bunker: BUNKER_FICHAS.canyon } }), BUNKER_FICHAS.canyon);
  assert.equal(bunkerStyleOf(THEMES.caldera), BUNKER_FICHAS.meadow);
  for (const id of SAND_THEMES) assert.equal(bunkerStyleOf(THEMES[id]), THEMES[id].decor?.bunker ?? BUNKER_FICHAS[id]);
});

test('presupuesto: cada búnker baja frente al de antes en las tres calidades, y Bajo ≤ Medio ≤ Alto', () => {
  for (const { c, s } of SAND) {
    const old = oldBunkerTris(s);
    const t = LEVELS.map((l) => tris(bunkerGeometry(s.w, s.d, l)));
    LEVELS.forEach((l, k) => assert.ok(t[k] <= old * BUDGET[l], `${c.name} ${s.w}x${s.d} ${l}: ${t[k]} > ${old} × ${BUDGET[l]}`));
    assert.ok(t[0] <= t[1] && t[1] <= t[2], `${c.name}: orden de calidades`);
  }
});

test('cada hoyo baja en triángulos y no sube en llamadas', () => {
  for (const c of ALL.filter((h) => h.sand.length)) {
    const old = c.sand.reduce((a, s) => a + oldBunkerTris(s), 0);
    for (const l of LEVELS) {
      let n = 0, calls = 0;
      for (const [i, s] of c.sand.entries()) {
        const { mesh } = makeBunker(s, { level: l, style: bunkerStyleOf(THEMES[c.theme]), seed: i });
        mesh.traverse((o) => o.isMesh && ((n += tris(o.geometry)), calls++));
      }
      assert.ok(n < old, `${c.name} ${l}: ${n} ≥ ${old}`);
      assert.equal(calls, c.sand.length * BUNKER_CALLS, `${c.name} ${l}: llamadas`);
    }
  }
});

test('superficie: sin NaN, sin caras degeneradas, caras y normales hacia arriba', () => {
  for (const { c, s } of SAND) for (const l of LEVELS) {
    const g = bunkerGeometry(s.w, s.d, l);
    const what = `${c.name} ${s.w}x${s.d} ${l}`;
    for (const [k, at] of Object.entries(g.attributes)) assert.ok(at.array.every(Number.isFinite), `${what}: ${k}`);
    const p = g.attributes.position, n = g.attributes.normal, idx = g.index.array;
    for (let i = 0; i < n.count; i++) assert.deepEqual([n.getX(i), n.getY(i), n.getZ(i)], [0, 0, 1], `${what}: normal ${i}`);
    for (let f = 0; f < idx.length; f += 3) {
      const [a, b, q] = [idx[f], idx[f + 1], idx[f + 2]];
      assert.ok(a !== b && b !== q && a !== q, `${what}: índice repetido`);
      const area = (p.getX(b) - p.getX(a)) * (p.getY(q) - p.getY(a)) - (p.getY(b) - p.getY(a)) * (p.getX(q) - p.getX(a));
      assert.ok(area > 1e-7, `${what}: cara ${f / 3} degenerada o del revés (${area})`);
    }
  }
});

test('la malla cubre el rectángulo físico y su fundido, sin solapes', () => {
  for (const { c, s } of SAND) for (const l of LEVELS) {
    const what = `${c.name} ${s.w}x${s.d} ${l}`;
    const g = bunkerGeometry(s.w, s.d, l);
    const rings = bunkerRings(s.w, s.d, l);
    assert.equal(rings[0], BUNKER_FADE, `${what}: fundido`);
    const p = g.attributes.position, idx = g.index.array;
    const P = (p.count - 1) / rings.length;
    assert.ok(Number.isInteger(P), `${what}: anillos iguales`);
    const outer = Array.from({ length: P }, (_, i) => [p.getX(i), p.getY(i)]);
    // el anillo de fuera está en el borde del fundido (a 0,35 m del contorno redondeado)
    const hw = s.w / 2, hd = s.d / 2, rc = bunkerCorner(s.w, s.d);
    for (const [x, y] of outer) assert.ok(Math.abs(roundedSd(x, y, hw, hd, rc) - BUNKER_FADE) < 1e-3, `${what}: borde exterior`);
    // área de las caras = área del anillo exterior: con todas las caras hacia arriba, no hay solapes ni huecos
    let area = 0;
    for (let f = 0; f < idx.length; f += 3) {
      const [a, b, q] = [idx[f], idx[f + 1], idx[f + 2]];
      area += ((p.getX(b) - p.getX(a)) * (p.getY(q) - p.getY(a)) - (p.getY(b) - p.getY(a)) * (p.getX(q) - p.getX(a))) / 2;
    }
    const poly = outer.reduce((t, [x, y], i) => { const [x2, y2] = outer[(i + 1) % P]; return t + (x * y2 - x2 * y) / 2; }, 0);
    assert.ok(Math.abs(area - poly) < 1e-6 * poly, `${what}: área ${area} frente a ${poly}`);
    // el rectángulo físico (con un margen de 0,3 m de fundido) queda dentro del anillo exterior
    const inside = (x, y) => {
      let c2 = false;
      for (let i = 0, j = P - 1; i < P; j = i++) {
        const [xi, yi] = outer[i], [xj, yj] = outer[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c2 = !c2;
      }
      return c2;
    };
    for (let x = -hw; x <= hw + 1e-9; x += s.w / 8) for (let y = -hd; y <= hd + 1e-9; y += s.d / 8) assert.ok(inside(x, y), `${what}: (${x}, ${y}) fuera`);
    for (const [x, y] of [[hw + 0.3, 0], [-hw - 0.3, 0], [0, hd + 0.3], [0, -hd - 0.3]]) assert.ok(inside(x, y), `${what}: fundido (${x}, ${y})`);
  }
});

test('determinista, sin rng: 30 semillas dan la misma malla y la semilla solo mueve el ruido del contorno', () => {
  for (const { s } of SAND) for (const l of LEVELS) {
    const ref = makeBunker(s, { level: l, style: BUNKER_FICHAS.meadow, seed: 0 }).mesh;
    for (const seed of SEEDS) {
      const m = makeBunker(s, { level: l, style: BUNKER_FICHAS.meadow, seed }).mesh;
      assert.deepEqual(m.geometry.attributes.position.array, ref.geometry.attributes.position.array);
      assert.deepEqual(m.geometry.index.array, ref.geometry.index.array);
      assert.equal(m.material.userData.bunkerUniforms.uBunker.value.w, seed + 1);
    }
  }
});

test('laboratorio: 0 tiradas de rng en los dos lados, 1 llamada, sale solo en los temas con arena', () => {
  const asset = getAsset('track-bunker');
  assert.ok(asset);
  for (const [id, theme] of Object.entries(THEMES).filter(([k]) => k !== VENTAS)) for (const level of LEVELS) for (const seed of SEEDS.slice(0, 3)) {
    let draws = 0;
    const base = seededRng(seed);
    const rng = () => (draws++, base());
    const preset = { level, sceneTheme: theme };
    const neu = asset.makeNew(rng, preset), old = asset.makeOld(rng, preset);
    assert.equal(draws, 0, `${id}: tiradas`);
    if (!JUEGO.some((c) => c.theme === id && c.sand?.length)) {
      assert.equal(neu, null, id);
      assert.equal(old, null, id);
      continue;
    }
    const m = neu.userData.lab.measure;
    let calls = 0;
    m.traverse((o) => o.isMesh && calls++);
    assert.equal(calls, 1, `${id}: llamadas`);
    const s = JUEGO.find((c) => c.theme === id && c.sand?.length).sand[0];
    assert.equal(tris(old.userData.lab.measure.geometry), oldBunkerTris(s), `${id}: antes`);
    assert.equal(tris(m.geometry), tris(bunkerGeometry(s.w, s.d, level)), `${id}: después`);
    assert.equal(m.renderOrder, 1);
  }
});

test('un solo programa: misma clave y mismas opciones en todos los temas y calidades; el sombreador se monta entero', () => {
  const shapes = new Set();
  for (const id of SAND_THEMES) for (const l of LEVELS) {
    const { mesh } = makeBunker({ w: 2, d: 1.6 }, { level: l, style: bunkerStyleOf(THEMES[id]), seed: 1 });
    const mt = mesh.material;
    assert.equal(mt.customProgramCacheKey(), BUNKER_PROGRAM, id);
    shapes.add(['map', 'normalMap', 'roughnessMap', 'emissiveMap'].map((k) => !!mt[k]).join() + mt.transparent + mt.depthWrite + mt.side);
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    mt.onBeforeCompile(sh);
    for (const k of ['uBunker', 'uHeight', 'uRim', 'uDamp', 'uDeco', 'uDecoA', 'uDecoB', 'uGrain', 'uGlitch', 'uGlitchA', 'uGlitchB']) assert.ok(sh.uniforms[k], `${id}: ${k}`);
    for (const k of ['uGlint', 'uGlintA', 'uGlintB']) assert.ok(!sh.uniforms[k], `${id}: sin destellos (${k})`);
    assert.ok(!sh.fragmentShader.includes('vViewPosition);') && !/glint/i.test(sh.fragmentShader), `${id}: nada depende del ángulo de vista`);
    // el glitch lee la textura desplazada: necesita sampledDiffuseColor de map_fragment, que va antes
    assert.ok(sh.fragmentShader.indexOf('vec4 sampledDiffuseColor') < sh.fragmentShader.indexOf('split / max(sampledDiffuseColor.rgb'), `${id}: orden del glitch`);
    assert.ok(sh.vertexShader.includes('transformed.z += bh;') && sh.vertexShader.includes('objectNormal = normalize'), `${id}: vértice`);
    assert.ok(sh.fragmentShader.includes('diffuseColor.a *= max(body, scatter);') && sh.fragmentShader.includes('totalEmissiveRadiance += glitchEmit;'), `${id}: fragmento`);
    assert.ok(mt.depthWrite === false && mt.transparent);
  }
  assert.equal(shapes.size, 1, [...shapes].join(' / '));
});

test('course.js monta cada búnker con makeBunker y su ficha', () => {
  const src = readFileSync(new URL('../src/game/render/course.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /makeBunker\(s, \{ level: getQuality\(\), style: decor\.bunker \?\? bunkerStyleOf\(theme\), seed: i \}\)/);
  // y el montaje: rotación, sombra recibida y orden de dibujo

  const m = oldBunker({ w: 2, d: 2 }, 0, THEMES.meadow);
  assert.equal(m.renderOrder, 1);
  assert.equal(m.rotation.x, -Math.PI / 2);
  assert.equal(m.material.customProgramCacheKey(), 'bunker2');
});

test('adornos: como mucho piedrecitas; conchas solo en playa, hojas solo en otoño y selva, matas de césped solo en el estadio, glitch solo en neón', () => {
  const allowed = (shape, id) => shape === 'none' || shape === 'pebble' || (BUNKER_DECO_THEMES[shape] ?? []).includes(id);
  for (const [id, f] of Object.entries(BUNKER_FICHAS)) {
    assert.ok(allowed(f.deco.shape, id), `${id}: adorno ${f.deco.shape} no permitido`);
    if (f.deco.shape === 'pebble') assert.ok(f.deco.density <= 0.1 && f.deco.size <= 0.04, `${id}: piedrecitas pocas y pequeñas`);
    assert.equal(f.glitch.amount > 0, BUNKER_DECO_THEMES.glitch.includes(id), `${id}: glitch`);
    if (BUNKER_DECO_THEMES.glitch.includes(id)) assert.equal(f.deco.shape, 'none', `${id}: neón sin adornos`);
    assert.ok(!('glint' in f), `${id}: sin destellos`);
    assert.ok(f.grain[0] >= 0 && f.grain[0] <= 0.3 && f.grain[1] > 0, `${id}: granulado`);
  }
  // cada adorno especial aparece donde se pidió
  for (const id of BUNKER_DECO_THEMES.shell) assert.equal(BUNKER_FICHAS[id].deco.shape, 'shell', id);
  for (const id of BUNKER_DECO_THEMES.leaf) assert.equal(BUNKER_FICHAS[id].deco.shape, 'leaf', id);
  for (const id of BUNKER_DECO_THEMES.turf) assert.equal(BUNKER_FICHAS[id].deco.shape, 'turf', id);
});

test('glitch: update pone pasos enteros y acotados en neón; en los demás temas no cambia nada', () => {
  for (const id of SAND_THEMES) {
    const b = makeBunker({ w: 2, d: 1.6 }, { level: 'medium', style: BUNKER_FICHAS[id], seed: 0 });
    const u = b.mesh.material.userData.bunkerUniforms.uGlitch.value;
    const seen = new Set();
    for (const t of [0, 0.3, 1, 7.7, 3600.2, 1e6]) {
      b.update(t);
      assert.ok(Number.isInteger(u.w) && u.w >= 0 && u.w < 997, `${id}: paso ${u.w}`);
      seen.add(u.w);
    }
    if (BUNKER_DECO_THEMES.glitch.includes(id)) assert.ok(seen.size > 1, `${id}: se mueve`);
    else assert.deepEqual([...seen], [0], `${id}: quieto`);
    // a saltos: dentro del mismo paso no cambia (no parpadea por fotograma)
    const speed = BUNKER_FICHAS[id].glitch.speed;
    b.update(10 / speed + 0.01);
    const w0 = u.w;
    b.update(10 / speed + 0.5 / speed);
    assert.equal(u.w, w0, `${id}: mismo paso`);
  }
});
