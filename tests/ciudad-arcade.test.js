import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createCiudadArcade, parseCiudad, prepararCiudad, vestirCiudad } from '../src/game/render/assets/ciudadArcade.js';

const glb = readFileSync(new URL('../public/models/arcade-blender.glb', import.meta.url));
const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
const DATOS = gltf.nodes.find((n) => n.extras?.ciudad).extras.ciudad;

/** Raíz como la que deja GLTFLoader, con una malla por material del glb. */
function modelo(ciudad = DATOS) {
  const root = new THREE.Group();
  if (ciudad) root.userData.ciudad = ciudad;
  for (const { name } of gltf.materials) {
    const map = new THREE.Texture();
    map.offset.set(0.1, 0.2);
    map.repeat.set(0.5, 0.25);
    root.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ name, map, aoMap: name === 'arcade_ciudad' ? new THREE.Texture() : null })));
  }
  return root;
}
const material = (root, name) => root.children.find((o) => o.material?.name === name).material;

test('el glb trae los datos de la ciudad y cumple el presupuesto', () => {
  const d = parseCiudad(DATOS);
  assert.equal(d.vias.length, 4);
  assert.ok(d.rio && d.cascada);
  const tri = gltf.nodes.filter((n) => 'mesh' in n).flatMap((n) => gltf.meshes[n.mesh].primitives).reduce((s, p) => s + gltf.accessors[p.indices].count / 3, 0);
  assert.ok(tri <= 150000, `${tri} triángulos`);
  assert.ok(glb.length <= 5e6, `${glb.length} bytes`);
});

test('parseCiudad: lo que no vale da null y lo incompleto se queda fuera', () => {
  for (const malo of [null, undefined, 'no es json', '{}', { luz: 1, gan: 2 }]) assert.equal(parseCiudad(malo), null);
  const d = JSON.parse(DATOS);
  d.vias[0].p[1] = [1, 'x', 2];
  d.rio.eje = [];
  d.cascada.boca = [1, 2];
  const r = parseCiudad(d);
  assert.equal(r.vias.length, 3);
  assert.equal(r.rio, null);
  assert.equal(r.cascada, null);
});

test('prepararCiudad: materiales sin luces ni niebla, con las mismas texturas; el campo sigue recibiendo luz', () => {
  const root = modelo();
  const antes = material(root, 'arcade_ciudad').map;
  assert.ok(prepararCiudad(root) > 0);
  const m = material(root, 'arcade_ciudad');
  assert.ok(m.isMeshBasicMaterial && !m.fog && m.map === antes && m.aoMap && m.userData.gcbShared);
  assert.ok(material(root, 'arcade_suelo').isMeshStandardMaterial);
  assert.ok(material(root, 'arcade_flecha').polygonOffset);
  assert.ok(material(root, 'arcade_cascada').transparent);
});

test('prepararCiudad y createCiudadArcade no tocan otros modelos', () => {
  const root = modelo(null);
  const antes = root.children.map((o) => o.material);
  assert.equal(prepararCiudad(root), 0);
  assert.deepEqual(root.children.map((o) => o.material), antes);
  assert.equal(createCiudadArcade(root), null);
});

test('los sombreadores encajan en los trozos de three.js de esta versión', () => {
  const root = modelo();
  prepararCiudad(root);
  const claves = new Set();
  for (const n of ['arcade_ciudad', 'arcade_cromo', 'arcade_rio']) {
    const m = material(root, n);
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
    m.onBeforeCompile(sh);
    assert.match(sh.vertexShader, /vArcPos = arcP\.xyz/);
    assert.match(sh.fragmentShader, /mix\(vArcBruma\.rgb, outgoingLight/);
    if (n === 'arcade_ciudad') assert.match(sh.fragmentShader, /arcLuz \* arcLuz/);
    if (n === 'arcade_cromo') assert.match(sh.fragmentShader, /reflect\(arcV/);
    assert.ok(sh.uniforms.arcT);
    claves.add(m.customProgramCacheKey());
  }
  assert.equal(claves.size, 3);
});

const sitio = (malla, i) => { const m = new THREE.Matrix4(); malla.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m); };

test('bolas y fichas: se mueven por su camino sin crear memoria nueva', () => {
  const root = modelo();
  prepararCiudad(root);
  const c = createCiudadArcade(root);
  const d = parseCiudad(DATOS);
  assert.equal(c.bolas.count, d.vias.reduce((s, v) => s + v.n, 0));
  const arrays = [c.bolas.instanceMatrix.array, c.fichas.instanceMatrix.array];
  const p0 = sitio(c.bolas, 0), f0 = sitio(c.fichas, 0);
  for (const t of [0.5, 7, 1000.25]) {
    c.update(t);
    for (let i = 0; i < c.bolas.count; i++) {
      const p = sitio(c.bolas, i);
      const cerca = Math.min(...d.vias.flatMap((v) => v.p).map(([x, y, z]) => Math.hypot(p.x - x, p.y - y, p.z - z)));
      assert.ok(cerca < 1.5, `bola ${i} fuera del raíl (${cerca})`);
    }
    for (const a of arrays) assert.ok(a.every(Number.isFinite));
  }
  assert.ok(sitio(c.bolas, 0).distanceTo(p0) > 0.1 && sitio(c.fichas, 0).distanceTo(f0) > 0.1);
  assert.equal(c.bolas.instanceMatrix.array, arrays[0]);
  assert.equal(c.fichas.instanceMatrix.array, arrays[1]);
  root.add(c.group);
  c.dispose();
  assert.equal(c.group.parent, null);
});

test('calidad baja: menos piezas; sin animación, quietas', () => {
  const root = modelo();
  prepararCiudad(root);
  const alta = createCiudadArcade(root), baja = createCiudadArcade(root, { level: 'low', animate: false });
  assert.ok(baja.bolas.count < alta.bolas.count && baja.fichas.count < alta.fichas.count / 2);
  const p = sitio(baja.bolas, 0);
  baja.update(5);
  assert.ok(sitio(baja.bolas, 0).equals(p));
});

test('vestirCiudad: el mismo modelo se puede vestir dos veces; otro modelo, ninguna', () => {
  const root = modelo();
  for (let i = 0; i < 2; i++) {
    const c = vestirCiudad(root, { level: 'medium' });
    assert.ok(c && c.group.parent === root);
    c.dispose();
    assert.equal(c.group.parent, null);
  }
  assert.equal(vestirCiudad(modelo(null)), null);
});
