import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recoverEnvironment } from '../src/game/render/contextRecovery.js';

// R1: al volver de segundo plano (móvil/minimizar) el navegador pierde el contexto WebGL. Three recrea las
// texturas de imagen solo, pero el contenido de los render targets (el reflejo PMREM de scene.environment)
// se pierde: la escena seguía apuntando a ese reflejo vacío y los materiales PBR (césped, pista) salían rotos.

const fakeEnv = (name) => ({ name, disposed: false, dispose() { this.disposed = true; } });

test('recoverEnvironment regenera el reflejo y lo reasigna a la escena que lo usaba', () => {
  const old = fakeEnv('old');
  const scene = { environment: old, environmentIntensity: 0.12 };
  const fresh = fakeEnv('fresh');
  const out = recoverEnvironment({ scene, envMap: old, make: () => fresh });
  assert.equal(out, fresh);
  assert.equal(scene.environment, fresh, 'la escena no puede quedarse con el reflejo muerto');
  assert.equal(old.disposed, true);
  assert.equal(scene.environmentIntensity, 0.12);
});

test('recoverEnvironment no toca una escena sin reflejo (neón, noche) ni crea uno', () => {
  const scene = { environment: null };
  let calls = 0;
  const out = recoverEnvironment({ scene, envMap: null, make: () => { calls++; return fakeEnv('x'); } });
  assert.equal(out, null);
  assert.equal(calls, 0);
  assert.equal(scene.environment, null);
});

test('recoverEnvironment deja el reflejo a null si la escena no lo usa (se regenera en el hoyo siguiente)', () => {
  const old = fakeEnv('old');
  const scene = { environment: null };
  const out = recoverEnvironment({ scene, envMap: old, make: () => fakeEnv('n') });
  assert.equal(out, null);
  assert.equal(scene.environment, null);
});

test('GolfGame llama a recoverEnvironment en webglcontextrestored', () => {
  const src = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8');
  const i = src.indexOf("'webglcontextrestored'");
  assert.ok(i > 0);
  const handler = src.slice(i, i + 700);
  assert.match(handler, /recoverEnvironment\(/);
});
