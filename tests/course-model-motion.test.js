import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MOTION_DEFAULTS, NOFOG_ENV_INTENSITY, bobOffset, flyDistance, modelFarOf, modelSpecOf, motionParam, noFogInChain, nodeFlags, orbitAngle } from '../src/game/render/courseModelRules.js';
import { attachCourseModel, primeCourseModel } from '../src/game/render/courseModel.js';

test('nodeFlags: nofog_ se encadena con nocast_ y anim_', () => {
  const f = nodeFlags('nofog_nocast_anim_orbit_sat1');
  assert.deepEqual({ fog: f.fog, cast: f.cast, anim: f.anim, kind: f.kind }, { fog: false, cast: false, anim: true, kind: 'orbit' });
  assert.equal(nodeFlags('anim_orbit').fog, true);
  assert.equal(nodeFlags('nocast_floor_field').fog, true);
  assert.equal(nodeFlags('nofog_vis_sun').kind, null);
  assert.equal(nodeFlags('anim_nofog_fly_x').fog, false);
});

test('nodeFlags: orbit, fly y bob; mayúsculas', () => {
  assert.equal(nodeFlags('anim_orbit').kind, 'orbit');
  assert.equal(nodeFlags('Nofog_Anim_Fly_01').kind, 'fly');
  assert.equal(nodeFlags('nocast_anim_bob_dron').kind, 'bob');
  assert.equal(nodeFlags('orbit_sin_anim').anim, false);
  assert.equal(nodeFlags('anim_spin_ring').kind, 'spin'); // lo de siempre sigue igual
  assert.equal(nodeFlags('anim_crowd_a').kind, 'crowd');
});

test('noFogInChain: lo hereda de cualquier ancestro', () => {
  assert.equal(noFogInChain(['malla', 'nofog_tierra', 'course-model']), true);
  assert.equal(noFogInChain(['malla', 'tierra', '']), false);
  assert.equal(noFogInChain(undefined), false);
});

test('orbitAngle: lineal en t, velocidad por defecto 0,05 y negativa al revés', () => {
  assert.equal(orbitAngle(0), 0);
  assert.equal(orbitAngle(10), 0.5);
  assert.equal(orbitAngle(10, -0.2), -2);
});

test('flyDistance: avanza a fly_speed, vuelve al origen al recorrer fly_dist, sin negativos', () => {
  assert.equal(flyDistance(0), 0);
  assert.equal(flyDistance(10), 120);
  assert.equal(flyDistance(400 / 12), 0);
  assert.ok(Math.abs(flyDistance(400 / 12 - 0.001) - 400) < 0.02);
  assert.equal(flyDistance(5, 10, 100, 70), 20);
  assert.equal(flyDistance(0, 10, 100, -30), 70);
  for (let t = 0; t < 200; t += 3.7) assert.ok(flyDistance(t, 12, 400) >= 0 && flyDistance(t, 12, 400) < 400);
});

test('bobOffset: acotado por amp, periodo 6 s y fase distinta', () => {
  assert.equal(bobOffset(0), 0);
  assert.ok(Math.abs(bobOffset(1.5) - 0.3) < 1e-12); // cuarto de periodo
  assert.ok(Math.abs(bobOffset(6)) < 1e-9);
  assert.ok(Math.abs(bobOffset(2.2, 1, 4, 0.5) - bobOffset(2.2 + 4, 1, 4, 0.5)) < 1e-9);
  assert.notEqual(bobOffset(1, 0.3, 6, 0), bobOffset(1, 0.3, 6, 1));
  for (let t = 0; t < 30; t += 0.7) assert.ok(Math.abs(bobOffset(t)) <= 0.3 + 1e-12);
});

test('motionParam: lee userData válido; si falta, no es finito o no es positivo, el de por defecto', () => {
  assert.equal(motionParam({ orbit_speed: -0.1 }, 'orbit_speed'), -0.1);
  assert.equal(motionParam({}, 'fly_speed'), MOTION_DEFAULTS.fly_speed);
  assert.equal(motionParam({ fly_dist: 0 }, 'fly_dist', true), 400);
  assert.equal(motionParam({ bob_period: -3 }, 'bob_period', true), 6);
  assert.equal(motionParam({ bob_amp: NaN }, 'bob_amp'), 0.3);
  assert.equal(motionParam({ bob_amp: '2' }, 'bob_amp'), 0.3);
  assert.equal(motionParam(undefined, 'bob_amp'), 0.3);
});

test('far del modelo: solo sube el plano lejano; sin él o menor, el de siempre', () => {
  const c = (far) => ({ model: { url: '/x.glb', far } });
  assert.equal(modelSpecOf(c(2500)).far, 2500);
  assert.equal('far' in modelSpecOf({ model: { url: '/x.glb' } }), false);
  assert.equal(modelFarOf(c(2500), 400), 2500);
  assert.equal(modelFarOf(c(200), 400), 400);
  assert.equal(modelFarOf(c('a'), 400), 400);
  assert.equal(modelFarOf({}, 400), 400);
  assert.equal(modelFarOf(c(2500), 300), 2500);
});

// --- montaje: nofog_ y animaciones sobre un glTF de prueba ---
test('montaje: nofog_ clona el material compartido, hereda a los hijos y anim_* se mueven según t', () => {
  const root = new THREE.Group();
  const shared = new THREE.MeshStandardMaterial();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const lejos = new THREE.Group(); lejos.name = 'nofog_planeta';
  const hijo = new THREE.Mesh(geo, shared); hijo.name = 'cuerpo'; lejos.add(hijo);
  const cerca = new THREE.Mesh(geo, shared); cerca.name = 'vis_cerca';
  // pivote inclinado: eje Z de Blender = Y local; satélite dentro
  const pivote = new THREE.Group(); pivote.name = 'anim_orbit_tierra'; pivote.userData.orbit_speed = 0.5;
  pivote.rotation.x = 0.4;
  const sat = new THREE.Mesh(geo, shared); sat.name = 'nofog_anim_bob_sat'; sat.position.set(5, 0, 0); sat.userData.bob_amp = 2; sat.userData.bob_period = 4;
  pivote.add(sat);
  // nave sin giro: morro Blender +Y = -Z local
  const nave = new THREE.Mesh(geo, shared); nave.name = 'anim_fly_nave'; nave.position.set(1, 2, 3); nave.userData.fly_speed = 10; nave.userData.fly_dist = 100;
  const vira = new THREE.Mesh(geo, shared); vira.name = 'anim_fly_vira'; vira.rotation.y = Math.PI / 2; // -Z local -> -X
  root.add(lejos, cerca, pivote, nave, vira);
  const course = { name: 'prueba-motion', model: { url: '/prueba-motion.glb' } };
  primeCourseModel(course.model.url, { scene: root, animations: [] });
  const m = attachCourseModel(new THREE.Scene(), course);
  assert.ok(m);
  const get = (n) => m.root.getObjectByName(n);
  assert.equal(get('cuerpo').material.fog, false);
  assert.equal(get('nofog_anim_bob_sat').material.fog, false);
  assert.equal(get('vis_cerca').material.fog, true, 'el material compartido con niebla no se toca');
  assert.equal(shared.fog, true);
  assert.equal(NOFOG_ENV_INTENSITY, 0.15);
  assert.equal(get('cuerpo').material.envMapIntensity, NOFOG_ENV_INTENSITY, 'nofog_: entorno bajo');
  assert.equal(get('nofog_anim_bob_sat').material.envMapIntensity, NOFOG_ENV_INTENSITY, 'también el descendiente');
  assert.equal(get('vis_cerca').material.envMapIntensity, 1, 'el material con niebla conserva su entorno');
  assert.equal(shared.envMapIntensity, 1);
  assert.equal(get('cuerpo').material, get('nofog_anim_bob_sat').material, 'una sola copia sin niebla');
  m.update(0);
  const sat0 = get('nofog_anim_bob_sat').position.y;
  m.update(4); // un periodo
  assert.ok(Math.abs(get('nofog_anim_bob_sat').position.y - sat0) < 1e-9, 'bob: periodicidad');
  m.update(1.7);
  const y1 = get('nofog_anim_bob_sat').position.y;
  assert.ok(y1 !== sat0 && Math.abs(y1) <= 2 + 1e-9, 'bob: se mueve y no pasa de bob_amp');
  // órbita sobre Y local del pivote: el satélite (en +X local) se mueve en world sobre el plano inclinado
  const q = get('anim_orbit_tierra').quaternion;
  const eje = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  const eje0 = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(0.4, 0, 0));
  assert.ok(eje.distanceTo(eje0) < 1e-9, 'el eje de giro es Y local, inclinado como el pivote');
  const ang = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0, 0)).angleTo(q);
  assert.ok(Math.abs(ang - 0.5 * 1.7) < 1e-9, 'gira orbit_speed rad/s (t = 1,7)');
  m.update(1);
  assert.ok(get('anim_fly_nave').position.distanceTo(new THREE.Vector3(1, 2, 3 - 10)) < 1e-9);
  assert.ok(Math.abs(get('anim_fly_vira').position.x + 12) < 1e-9);
  m.update(10);
  assert.ok(get('anim_fly_nave').position.distanceTo(new THREE.Vector3(1, 2, 3)) < 1e-9, 'vuelve al punto de partida');
  // determinista: mismo t, misma pose
  m.update(3.3); const a = get('anim_fly_vira').position.clone();
  m.update(7); m.update(3.3);
  assert.ok(get('anim_fly_vira').position.distanceTo(a) < 1e-12);
  m.dispose();
});
