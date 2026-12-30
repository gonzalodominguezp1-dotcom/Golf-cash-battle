// Entradas del laboratorio de las piezas de La Plaza de Las Ventas (2026-12-30): toros A y B, banderillas, muleta, capotes,
// barro y bolardo. No hay «antes»: son nuevas. Salen con cualquier tema del desplegable; la ficha es la del tema `ventas`, y si
// aún no la tiene, la de fábrica (VENTAS). Los tamaños son los del trazado (01-TOOLS/blender/ventas/trazado.json).
import * as THREE from 'three';
import { registerAsset } from '../assetRegistry.js';
import { THEMES } from '../../game/themes.js';
import { BALL_R } from '../../game/physics.js';
import {
  VENTAS, makeBanderilla, makeBarro, makeBolardo, makeCapote, makeCapoteColgado, makeMuleta, makeToro,
} from '../../game/render/assets/ventasPiezas.js';

const PAD_Y = 0.006;
const ficha = (part) => ({ ...VENTAS[part], ...THEMES.ventas?.decor?.[part] });
const labBall = (x = 0, z = 0) => {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  ball.position.set(x, PAD_Y + BALL_R, z);
  ball.castShadow = true;
  return ball;
};
/** Maqueta: se mide `content`; la bola de referencia se ve, pero no cuenta. */
function stage(content, { update = null, extra = [labBall()], dist = 5, target = [0, 0.4, 0] } = {}) {
  const root = new THREE.Group();
  content.position.y += PAD_Y;
  root.add(content, ...extra);
  root.userData.lab = { keepShadows: true, measure: content, dist, target };
  if (update) root.userData.wall = { update };
  return root;
}
const register = (id, label, makeNew) => registerAsset({ id, label: `Las Ventas · ${label}`, makeOld: () => null, makeNew });

[['a', 'toro que cruza', { w: 1.6, d: 0.7, axis: 'x', index: 0 }], ['b', 'toro que viene de frente', { w: 0.7, d: 1.6, axis: 'z', index: 1 }]].forEach(([id, label, m]) => {
  register(`ventas-toro-${id}`, label, (rng, { level }) => {
    const toro = makeToro({ ...m, level, style: ficha('obstacles') }), content = new THREE.Group();
    content.add(toro);
    return stage(content, {
      extra: [labBall(m.axis === 'x' ? 0 : 0.9, m.axis === 'x' ? 0.9 : 0)],
      update: (t) => {
        toro.position[m.axis] = Math.sin(t * 0.8) * 0.6;
        toro.userData.update(t, { range: 0.6, speed: 0.8, phase: 0 });
      },
    });
  });
});

register('ventas-banderillas', 'banderillas (rojigualda, blanca y roja, verde y blanca)', (rng, { level }) => {
  const content = new THREE.Group(), all = [3.3, 2.9, 2.9].map((len, index) => {
    const g = makeBanderilla({ len, level, index, half: 0.13, style: ficha('obstacles') });
    g.position.z = (index - 1) * 0.7;
    content.add(g);
    return g;
  });
  return stage(content, { extra: [labBall(0, 1.3)], dist: 3.4, target: [0, 0.1, 0], update: (t) => all.forEach((g) => { g.rotation.y = 0.25 * Math.sin(t * 0.7); }) });
});

register('ventas-muleta', 'muleta de la Puerta Grande', (rng, { level }) => {
  const m = makeMuleta({ x: 0, z: 0, w: 3, gateZ: 0, face: 1, blades: 3, speed: 0.5, phase: 0, half: 0.12 }, { level, style: ficha('mill') });
  return stage(m.group, { extra: [labBall(0, 0.8)], dist: 7, target: [0, 1.3, 0], update: (t) => m.update(t, null, null) });
});

register('ventas-capote', 'capote que lanza la bola', (rng, { level }) => {
  const b = { w: 1.6, d: 1.4, dir: [0, -1] }, m = makeCapote(b, { level, style: ficha('boost') }), ball = labBall(0, 1.4);
  return stage(m.group, {
    extra: [ball], dist: 3.6, target: [0, 0.1, 0],
    // cada 4 s la bola lo cruza
    update: (t) => {
      const k = (t % 4) / 0.5;
      ball.position.z = k < 1 ? 1.4 - 3.4 * k : 1.4;
      m.update(t, ball.position);
    },
  });
});

register('ventas-capotes-colgados', 'capotes colgados de la barrera', (rng, { level }) => {
  const content = new THREE.Group(), tabla = new THREE.Mesh(new THREE.BoxGeometry(3, 0.58, 0.3), new THREE.MeshStandardMaterial({ color: 0x7c2a20, roughness: 0.7 }));
  tabla.position.y = 0.29;
  tabla.receiveShadow = tabla.castShadow = true;
  for (let seed = 0; seed < 5; seed++) {
    const g = makeCapoteColgado({ level, seed, style: ficha('boost') });
    g.position.set((seed - 2) * 0.55, 0.58, 0);
    content.add(g);
  }
  return stage(content, { extra: [tabla, labBall(0, 0.9)], dist: 3.4 });
});

register('ventas-barro', 'barro', (rng, { level }) => {
  const s = { w: 3.4, d: 2 }, b = makeBarro(s, { level, seed: 0, style: ficha('bunker') }), ball = labBall(-2.4, 0);
  return stage(b.mesh, {
    extra: [ball], dist: 4.6, target: [0, 0, 0],
    update: (t) => {
      const k = (t % 4) / 1.2;
      ball.position.x = k < 1 ? -2.4 + 2.6 * k : 0.2;
      b.update(t, ball.position);
    },
  });
});

register('ventas-bolardo', 'bolardo de granito', (rng, { level }) => stage(makeBolardo({ r: 0.3, level, top: 0.525, style: ficha('obstacles') }), { extra: [labBall(0.6, 0.2)], dist: 2.4, target: [0, 0.25, 0] }));
