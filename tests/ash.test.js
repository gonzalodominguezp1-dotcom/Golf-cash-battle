import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  makeAshField, addAsh, ASH_TINT, ASH_MIX, ASH_DENSITY, ASH_FIELD_TRIS, ASH_MAX_CALLS, ASH_TUFTS, ASH_RNG_DRAWS,
} from '../src/game/render/assets/ash.js';
import {
  makeGrassField, grassMaterial, grassColorAt, GRASS_BUDGET, GRASS_CLEAR, GRASS_TALL, GRASS_SPECIES, GRASS_SPECIES_INFO,
  GRASS_MIXES, GRASS_MAX_CALLS, GRASS_RNG_DRAWS,
} from '../src/game/render/assets/grass.js';
import { isWindMaterial } from '../src/game/render/assets/wind.js';
import { seededRng } from '../src/lab/assetRegistry.js';
import { THEMES } from '../src/game/themes.js';

const LEVELS = ['low', 'medium', 'high'];
const SEEDS = [1, 7, 42, 1234, 99991];

// El mismo hoyo de prueba que tests/grass.test.js: pista de 6 x 24 m, tee pegado al borde y
// una charca (aquí, de lava) fuera de la pista.
const bounds = { minX: -3, maxX: 3, minZ: -12, maxZ: 12 };
const tee = [2.8, -11.8];
const waterY = -0.5;
const pond = { x: 7, z: 2, r: 2.5 };
const heightAt = (x, z) => (Math.hypot(x - pond.x, z - pond.z) < pond.r ? -1 : 0);
const ok = (x, z, y) => y > waterY + 0.18 && Math.hypot(x - tee[0], z - tee[1]) > 1.2;
const field = (seed = 1, level = 'medium', extra = {}) => makeAshField({ bounds, heightAt, ok, rng: seededRng(seed), level, ...extra });
const distBox = (x, z) => Math.hypot(Math.max(bounds.minX - x, 0, x - bounds.maxX), Math.max(bounds.minZ - z, 0, z - bounds.maxZ));
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const trisOf = (geo) => geo.index.count / 3;
const ashThemes = Object.entries(THEMES).filter(([, t]) => t.lava || t.caldera);

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
function tufts(f) {
  const out = [];
  for (const mesh of f.meshes) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, _m);
      _m.decompose(_p, _q, _s);
      out.push({ mesh, i, species: mesh.userData.species, x: _p.x, y: _p.y, z: _p.z, sy: _s.y, m: _m.clone() });
    }
  }
  return out;
}
/** Colores de instancia en sRGB (lo que se ve), de todas las mallas. */
function colors(f) {
  const out = [];
  for (const mesh of f.meshes) {
    for (let i = 0; i < mesh.count; i++) {
      const c = new THREE.Color();
      mesh.getColorAt(i, c);
      out.push(c);
    }
  }
  return out;
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

// ---------- presupuesto medido ----------

test('ceniza: presupuesto medido por calidad (triángulos, matas, llamadas) y dentro del del césped', () => {
  assert.ok(ASH_MAX_CALLS <= GRASS_MAX_CALLS && ASH_MAX_CALLS <= 5);
  assert.equal(ASH_RNG_DRAWS, 1);
  for (const level of LEVELS) {
    let maxTris = 0, maxTufts = 0, maxCalls = 0;
    for (const seed of SEEDS) {
      const f = field(seed, level);
      const meshes = [];
      f.group.traverse((o) => o.isMesh && meshes.push(o));
      assert.deepEqual(meshes, f.meshes, 'todas las mallas del grupo están en meshes');
      assert.ok(meshes.every((m) => m.isInstancedMesh), 'instanciado');
      assert.equal(new Set(meshes.map((m) => m.userData.species)).size, meshes.length, 'una malla por especie');
      const tris = meshes.reduce((a, m) => a + m.count * trisOf(m.geometry), 0);
      assert.equal(f.stats.triangles, tris);
      assert.equal(f.stats.calls, meshes.length);
      assert.equal(f.stats.tufts, meshes.reduce((a, m) => a + m.count, 0));
      assert.ok(tris <= ASH_FIELD_TRIS[level], `${level} s${seed}: ${tris} tri (tope ${ASH_FIELD_TRIS[level]})`);
      assert.ok(meshes.length >= 2 && meshes.length <= ASH_MAX_CALLS, `${level} s${seed}: ${meshes.length} llamadas`);
      assert.ok(f.stats.tufts <= ASH_TUFTS[level], `${level} s${seed}: ${f.stats.tufts} matas`);
      maxTris = Math.max(maxTris, tris);
      maxTufts = Math.max(maxTufts, f.stats.tufts);
      maxCalls = Math.max(maxCalls, meshes.length);
    }
    // las constantes son lo medido: si el código cambia, esto falla y hay que volver a medir
    assert.equal(maxTris, ASH_FIELD_TRIS[level], `${level}: medido ${maxTris} tri`);
    assert.equal(maxTufts, ASH_TUFTS[level], `${level}: medido ${maxTufts} matas`);
    assert.equal(maxCalls, ASH_MAX_CALLS, `${level}: medido ${maxCalls} llamadas`);
    // más escasa que el césped del mismo hoyo, y dentro de su presupuesto
    assert.equal(ASH_TUFTS[level], Math.round(GRASS_BUDGET[level].maxTufts * ASH_DENSITY));
    assert.ok(ASH_TUFTS[level] < GRASS_BUDGET[level].maxTufts);
    assert.ok(ASH_FIELD_TRIS[level] <= ASH_TUFTS[level] * GRASS_BUDGET[level].tris);
  }
  assert.ok(ASH_TUFTS.low < ASH_TUFTS.medium && ASH_TUFTS.medium < ASH_TUFTS.high, 'más matas cuanto más calidad');
  // la densidad que se pase recorta, nunca sube
  assert.ok(field(1, 'high', { density: 0.1 }).stats.tufts <= Math.round(GRASS_BUDGET.high.maxTufts * 0.1));
  const none = field(1, 'high', { density: 0 });
  assert.equal(none.mesh, null);
  assert.deepEqual(none.meshes, []);
});

// ---------- reparto y mata alta ----------

test('ceniza: reparto sin hierba verde (fina, espigas y seca) y matas altas de una especie del reparto', () => {
  const species = Object.keys(ASH_MIX.weights).filter((k) => ASH_MIX.weights[k] > 0);
  assert.ok(species.every((s) => GRASS_SPECIES.includes(s)));
  for (const green of ['broad', 'clover', 'fern']) assert.ok(!species.includes(green), `sin ${green}`);
  assert.ok(species.length >= 2 && species.length <= ASH_MAX_CALLS);
  assert.ok(species.includes(ASH_MIX.tall), 'matas altas: una especie del reparto');
  assert.equal(ASH_MIX.ochre, 0, 'sin tirón al ocre');
  assert.ok(Object.isFrozen(ASH_MIX) && Object.isFrozen(ASH_MIX.weights));
  for (const level of LEVELS) {
    const f = field(3, level);
    assert.ok(f.meshes.every((m) => species.includes(m.userData.species)), `${level}: solo especies del reparto`);
    const tall = tufts(f).filter((t) => t.sy >= GRASS_TALL.minScaleY - 1e-6);
    assert.ok(tall.length > 0, `${level}: hay matas altas junto a la pista`);
    assert.deepEqual([...new Set(tall.map((t) => t.species))], [ASH_MIX.tall]);
    assert.equal(f.stats.tall, tall.length);
  }
  // el tema lava / caldera no cambia el reparto: lo pone la ceniza
  for (const [id, t] of ashThemes) assert.equal(field(3, 'medium', { theme: t }).stats.mix, ASH_MIX.name, id);
});

// ---------- determinismo ----------

test('ceniza: determinista y una sola tirada fija del rng del hoyo', () => {
  for (const level of LEVELS) {
    const a = field(5, level), b = field(5, level);
    assert.deepEqual(a.meshes.map((m) => m.userData.species), b.meshes.map((m) => m.userData.species));
    a.meshes.forEach((m, k) => {
      assert.deepEqual(m.instanceMatrix.array, b.meshes[k].instanceMatrix.array, level);
      assert.deepEqual(m.instanceColor.array, b.meshes[k].instanceColor.array, level);
    });
    assert.notDeepEqual(field(6, level).mesh.instanceMatrix.array.slice(0, 64), a.mesh.instanceMatrix.array.slice(0, 64));
  }
  const draws = (level, density, okFn = ok, theme) => {
    let n = 0;
    const r = seededRng(11);
    makeAshField({ bounds, heightAt, ok: okFn, rng: () => (n++, r()), level, density, theme });
    return n;
  };
  for (const level of LEVELS) {
    assert.equal(draws(level), ASH_RNG_DRAWS, level);
    assert.equal(draws(level), GRASS_RNG_DRAWS, `${level}: las mismas que el césped`);
    assert.equal(draws(level, 0.05), ASH_RNG_DRAWS, `${level} densidad baja`);
    assert.equal(draws(level, 0), ASH_RNG_DRAWS, `${level} sin matas`);
    assert.equal(draws(level, undefined, () => false), ASH_RNG_DRAWS, `${level} sin sitio`);
    for (const [id, t] of ashThemes) assert.equal(draws(level, undefined, ok, t), ASH_RNG_DRAWS, `${level} ${id}`);
  }
  // la siembra no depende de Math.random (three lo usa solo para los uuid de los objetos)
  const orig = Math.random;
  const withRandom = (v) => {
    Math.random = () => v;
    try {
      return field(2, 'high');
    } finally {
      Math.random = orig;
    }
  };
  const lo = withRandom(0.01), hi = withRandom(0.99);
  lo.meshes.forEach((m, k) => {
    assert.deepEqual(m.instanceMatrix.array, hi.meshes[k].instanceMatrix.array, 'Math.random cambia la siembra');
    assert.deepEqual(m.instanceColor.array, hi.meshes[k].instanceColor.array, 'Math.random cambia el color');
  });
});

// ---------- zonas libres ----------

test('ceniza: ninguna hoja sobre la pista (GRASS_CLEAR), nada junto al tee ni en la lava', () => {
  const v = new THREE.Vector3();
  for (const level of LEVELS) {
    for (const seed of SEEDS) {
      const f = field(seed, level);
      for (const t of tufts(f)) {
        const d = distBox(t.x, t.z);
        assert.ok(d >= GRASS_CLEAR.course, `${level} s${seed}: raíz a ${d.toFixed(2)} m de la pista`);
        assert.ok(ok(t.x, t.z, heightAt(t.x, t.z)), `${level} s${seed}: mata en zona prohibida`);
        if (t.sy >= GRASS_TALL.minScaleY - 1e-6) assert.ok(d >= GRASS_CLEAR.tall, `${level} s${seed}: mata alta a ${d.toFixed(2)} m`);
        const p = t.mesh.geometry.attributes.position;
        for (let k = 0; k < p.count; k++) {
          v.fromBufferAttribute(p, k).applyMatrix4(t.m);
          assert.ok(distBox(v.x, v.z) >= GRASS_CLEAR.leaf - 1e-6, `${level} s${seed}: hoja a ${distBox(v.x, v.z).toFixed(2)} m de la pista`);
        }
      }
    }
  }
});

// ---------- color ----------

test('ceniza: paleta gris carbón a gris ceniza, sin verde ni ocre, y se lee sobre el suelo de lava y caldera', () => {
  const hsl = {};
  for (const level of LEVELS) {
    const f = field(3, level);
    const cs = colors(f);
    const sats = cs.map((c) => c.getHSL(hsl, THREE.SRGBColorSpace).s);
    // gris: saturación baja (la pradera, con el mismo hoyo, pasa de 0,4)
    assert.ok(mean(sats) < 0.12, `${level}: saturación media ${mean(sats).toFixed(3)}`);
    assert.ok(Math.max(...sats) < 0.2, `${level}: saturación máxima ${Math.max(...sats).toFixed(3)}`);
    for (const c of cs) {
      const s = c.clone().convertLinearToSRGB();
      // ni verde ni azul: el rojo >= verde >= azul (gris cálido)
      assert.ok(s.r >= s.g - 1e-6 && s.g >= s.b - 1e-6, `${level}: color ${s.getHexString()} no es gris cálido`);
    }
    const grass = colors(makeGrassField({ bounds, heightAt, ok, rng: seededRng(3), level, tint: [0x4f9a3a, 0x9fd36a], theme: THEMES.meadow }));
    assert.ok(mean(sats) < 0.35 * mean(grass.map((c) => c.getHSL(hsl, THREE.SRGBColorSpace).s)), `${level}: mucho más gris que el césped`);
    // luminosidad: clara sobre el suelo oscuro de la lava y la caldera, pero sin deslumbrar
    const L = mean(cs.map(lum));
    for (const [id, t] of ashThemes) assert.ok(L > 2 * lum(new THREE.Color(t.groundHigh)), `${level}: ${id} ${L.toFixed(3)} sobre ${lum(new THREE.Color(t.groundHigh)).toFixed(3)}`);
    // contraste: la media queda entre el carbón y la punta ceniza (la punta no pasa de ASH_TINT[1])
    assert.ok(L < lum(new THREE.Color(ASH_TINT[1])), `${level}: luminosidad media ${L.toFixed(3)} por encima de la punta`);
  }
  // el tirón al ocre, apagado: la hierba seca tiene el mismo tono que su sitio
  const f = field(3, 'medium');
  const c = new THREE.Color();
  for (const t of tufts(f)) {
    t.mesh.getColorAt(t.i, c);
    const ref = grassColorAt(t.x, t.z, ASH_TINT, new THREE.Color(), ASH_MIX.ochre);
    assert.ok(Math.abs(c.getHSL({}).h - ref.getHSL({}).h) < 0.04 || ref.getHSL({}).s < 0.05, `${t.species}: sin tirón al ocre`);
  }
});

test('césped: el campo nuevo «ochre» por defecto (1) no cambia los colores de los repartos existentes', () => {
  for (const name of Object.keys(GRASS_MIXES)) {
    assert.equal(GRASS_MIXES[name].ochre, undefined, `${name}: los repartos de hoy no llevan ochre`);
    for (const level of ['low', 'high']) {
      const base = makeGrassField({ bounds, heightAt, ok, rng: seededRng(3), level, tint: [0x4f9a3a, 0x9fd36a], mix: name });
      const withOchre = makeGrassField({ bounds, heightAt, ok, rng: seededRng(3), level, tint: [0x4f9a3a, 0x9fd36a], mix: { ...GRASS_MIXES[name], weights: { ...GRASS_MIXES[name].weights }, ochre: 1 } });
      assert.equal(base.meshes.length, withOchre.meshes.length);
      base.meshes.forEach((m, k) => {
        assert.deepEqual(m.instanceColor.array, withOchre.meshes[k].instanceColor.array, `${name}/${level}`);
        assert.deepEqual(m.instanceMatrix.array, withOchre.meshes[k].instanceMatrix.array, `${name}/${level}`);
      });
    }
  }
  // y con ochre 0 la hierba seca deja de tirar al ocre (el campo hace algo)
  const tint = [0x4f9a3a, 0x9fd36a];
  const dryHue = (ochre) => {
    const f = makeGrassField({ bounds, heightAt, ok, rng: seededRng(3), level: 'medium', tint, mix: { weights: { dry: 1 }, ochre } });
    const c = new THREE.Color();
    f.mesh.getColorAt(0, c);
    return c.getHSL({}).h;
  };
  assert.ok(dryHue(0) - dryHue(1) > 0.02, 'sin ocre: más verde que la seca de hoy');
  // grassColorAt sin el quinto argumento = el de hoy
  for (let i = 0; i < 20; i++) assert.deepEqual(grassColorAt(i * 3.1 - 30, i * 1.7, tint).toArray(), grassColorAt(i * 3.1 - 30, i * 1.7, tint, new THREE.Color(), 1).toArray());
});

// ---------- material y viento ----------

test('ceniza: el material del césped (uno por calidad), viento en la capa grass y sin luces', () => {
  for (const level of LEVELS) {
    const f = field(4, level);
    const m = grassMaterial(level);
    assert.ok(f.meshes.every((x) => x.material === m), `${level}: el material compartido del césped`);
    assert.ok(isWindMaterial(m));
    assert.equal(m.userData.wind.layer, 'grass');
    let lights = 0;
    f.group.traverse((o) => o.isLight && lights++);
    assert.equal(lights, 0, 'sin luces');
    assert.equal(f.group.name, 'ash');
    assert.ok(f.meshes.every((x) => x.name === `ash-${x.userData.species}`), 'mallas con nombre propio (no se cuentan como césped)');
    assert.ok(f.meshes.every((x) => !x.castShadow), 'sin sombra (como el césped)');
  }
});

test('ceniza: addAsh añade un solo grupo, esconde de lejos y libera sus mallas', () => {
  const scene = new THREE.Scene();
  const g = addAsh(scene, { bounds, heightAt, ok, rng: seededRng(2), level: 'low' });
  assert.equal(scene.children.length, 1);
  assert.equal(scene.children[0].name, 'ash');
  g.update(new THREE.Vector3(0, 2, 0));
  assert.ok(g.meshes.every((m) => m.visible));
  g.update(new THREE.Vector3(500, 2, 0));
  assert.ok(g.meshes.every((m) => !m.visible));
  g.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(addAsh(new THREE.Scene(), { bounds, heightAt, ok, rng: seededRng(2), level: 'low', density: 0 }), null);
});

test('ceniza: tint y mix del que llama se ignoran (los pone la ceniza)', () => {
  const a = field(8, 'medium');
  const b = field(8, 'medium', { tint: [0x00ff00, 0x00ff00], mix: 'lush' });
  a.meshes.forEach((m, k) => assert.deepEqual(m.instanceColor.array, b.meshes[k].instanceColor.array));
  assert.equal(b.stats.mix, ASH_MIX.name);
  assert.ok(GRASS_SPECIES_INFO.dry.dry > 0, 'la seca del césped sigue tirando al ocre');
});
