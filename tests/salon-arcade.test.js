// Salón Arcade (hoyo 28, índice 27): alta del mapa, silueta, cuestas, acelerador, bloque y rivales. El trazado sale de
// 01-TOOLS/blender/arcade/trazado.py. La dificultad se mide con scripts/difficulty-lab.mjs, no en los tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COURSE_SLOTS, MATCH_COURSE_COUNT } from '../src/game/courses.js';
import { BALL_R, DT, inPit, inSand, insidePoly, isMoving, moverPos, segmentsOf, shotVelocity, step, wallSegmentsOf } from '../src/game/physics.js';
import { groundHeight } from '../src/game/render/terrain.js';
import { Bot } from '../src/game/bots.js';
import { THEMES } from '../src/game/themes.js';

const index = COURSE_SLOTS.findIndex((c) => c?.name === 'Salón Arcade');
const course = COURSE_SLOTS[index];
const segs = course && segmentsOf(course);
const near = (a, b, msg, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} y no ${b}`);

/** Tira y sigue la bola hasta que para o emboca; cb(bola, evento) en cada paso. */
function shoot(x, z, vx, vz, { t = 0, cb, max = 120 * 25 } = {}) {
  const ball = { x, z, vx, vz };
  for (let i = 0; i < max && isMoving(ball); i++) {
    const r = step(course, segs, ball, t + i * DT, DT);
    cb?.(ball, r);
    if (r.sunk) return { ...ball, sunk: true };
  }
  assert.ok(!isMoving(ball), `la bola no para en (${ball.x.toFixed(2)}, ${ball.z.toFixed(2)})`);
  return ball;
}

test('es el hoyo 28 (índice 27), en mesas y con el tema neón', () => {
  assert.equal(index, 27);
  assert.equal(COURSE_SLOTS.length, 31);
  assert.equal(COURSE_SLOTS[26].name, 'El Estanque de las Luciérnagas');
  assert.ok(index < MATCH_COURSE_COUNT, 'entra en el sorteo de las mesas');
  assert.ok(!course.mapsOnly);
  assert.equal(course.theme, 'neon');
  assert.ok(THEMES.neon);
  assert.deepEqual([course.par, course.maxStrokes], [6, 10]);
  assert.equal(course.model.url, '/models/arcade-blender.glb');
});

test('courses.js lleva el mismo hoyo que trazado.json (trazado.py --courses)', () => {
  assert.deepEqual(course, JSON.parse(readFileSync(new URL('../01-TOOLS/blender/arcade/trazado.json', import.meta.url), 'utf8')));
});

test('silueta de la planta: calles de 3 m, mesa y green, por la cara interior de los muros', () => {
  // a dónde llega la bola, a 5 m/s y sin acelerador ni bloque, desde un punto y en una dirección
  const bare = { ...course, pits: [], boosts: [], movers: [], slopes: [], sand: [], bumpers: [] };
  const face = (x, z, dx, dz) => {
    const ball = { x, z, vx: dx * 5, vz: dz * 5 };
    for (let i = 0; i < 600; i++) {
      const [px, pz] = [ball.x, ball.z];
      if (step(bare, segs, ball, 0, DT).hit > 0) return dx ? px + dx * BALL_R : pz + dz * BALL_R;
    }
    return null;
  };
  for (const [what, at, want] of [
    ['calle izquierda, oeste', [-6, 4, -1, 0], -7.65], ['calle izquierda, este', [-6, 4, 1, 0], -4.65],
    ['calle izquierda, sur', [-6, 10, 0, 1], 11.05],
    ['calle derecha, oeste', [6, 4, -1, 0], 4.65], ['calle derecha, este', [6, 4, 1, 0], 7.65],
    ['mesa, norte', [0, -11.5, 0, -1], -12.1], ['mesa, sur', [0, -7.5, 0, 1], -6.9],
    ['green, este', [7.5, 9.3, 1, 0], 8.9], ['green, sur', [6.15, 10.5, 0, 1], 12.05],
  ]) near(face(...at), want, what, 0.05);
});

test('salida, hoyo y puntos de paso en suelo firme; salida y hoyo, fuera de la arena', () => {
  for (const [x, z] of [course.tee, course.cup, ...course.waypoints]) assert.ok(insidePoly(course.outline, x, z) && !inPit(course, x, z), `(${x}, ${z})`);
  for (const [x, z] of [course.tee, course.cup]) assert.ok(!inSand(course, x, z), `(${x}, ${z})`);
});

test('dos vacíos abiertos, uno a cada lado del puente, sin pisar la pista', () => {
  assert.equal(course.pits.length, 2);
  assert.ok(course.pits.every((p) => p.open));
  assert.equal(inPit(course, 0, -3), course.pits[0]);
  assert.equal(inPit(course, 0, 5), course.pits[1]);
  for (const [x, z] of [[0, 1.8], [0, -8], [-6, 0], [6, 0], [-6, 9], [4, 9.3]]) assert.ok(!inPit(course, x, z), `(${x}, ${z})`);
});

test('puente sin bordes: se cae por los dos lados, de punta a punta, y la bola vuelve al sitio del golpe', () => {
  for (let x = -4.2; x <= 4.2; x += 0.3) {
    for (const vz of [-6, -2, 2, 6]) {
      const ball = { x, z: 1.8, vx: 0, vz };
      let fell = null;
      for (let i = 1; i < 600 && !fell && isMoving(ball); i++) {
        const pz = ball.z;
        const r = step({ ...course, boosts: [] }, segs, ball, i * DT, DT);
        assert.equal(r.hit, 0, `x ${x.toFixed(1)}: choca con algo`);
        if (r.pit) fell = pz;
      }
      assert.ok(fell !== null, `x ${x.toFixed(1)}, ${vz} m/s: no cae`);
      // cae en el borde, no antes ni después
      assert.ok(Math.abs(fell - (vz < 0 ? 1.2 : 2.4)) < 0.06, `cae en z ${fell}`);
      assert.deepEqual([ball.x, ball.z, ball.vx, ball.vz], [x, 1.8, 0, 0]);
    }
  }
});

test('no hay muros invisibles junto al puente, y las calles sí llevan el suyo', () => {
  const walls = wallSegmentsOf(course);
  // openEdges esconde los muros que caen en un vacío: solo el lado del contorno que cierra el del sur, y ahí no llega la bola
  const hidden = walls.filter(([a, b]) => inPit(course, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  assert.equal(course.openEdges, true);
  assert.equal(hidden.length, 1);
  assert.ok(hidden[0].every(([, z]) => z > 11));
  // desde las calles y el green, hacia los vacíos: choca y no cae
  for (const [x, z, vx, vz] of [[-5.5, -1, 8, 0], [-5.5, 4, 8, 0], [-5.5, 10, 8, 0], [5.5, -1, -8, 0], [5.5, 4, -12, 0], [4, 9.3, -8, 0], [4.6, 8, -6, -4], [0, -7.5, 0, 8]]) {
    let hit = 0, pit = false;
    shoot(x, z, vx, vz, { t: 1, cb: (b, r) => { hit = Math.max(hit, r.hit); if (!hit && r.pit) pit = true; } });
    assert.ok(hit > 0 && !pit, `(${x}, ${z})`);
  }
  // la boca sigue midiendo 1,2 m entre remates
  for (const x of [-4.5, 4.5]) {
    const zs = walls.flat().filter(([wx, wz]) => wx === x && wz > 0 && wz < 4).map(([, wz]) => wz).sort((a, b) => a - b);
    assert.deepEqual([...new Set(zs)], [1.05, 2.55]);
  }
});

test('alturas continuas: 0 m abajo, 1,2 m en la mesa y rampas sin escalones', () => {
  for (const s of [-1, 1]) {
    let prev = null;
    for (let z = 3; z >= -11; z -= 0.01) {
      const y = groundHeight(course, s * 6.15, z);
      if (prev !== null) assert.ok(y >= prev - 1e-6 && y - prev < 0.01, `x ${s * 6.15}, z ${z.toFixed(2)}: de ${prev} a ${y}`);
      prev = y;
    }
    near(prev, 1.2, 'mesa', 1e-9);
    near(groundHeight(course, s * 6.15, -6.29), 1.2, 'labio');
  }
  for (const [x, z] of [course.tee, course.cup, [0, 1.8]]) assert.equal(groundHeight(course, x, z), 0);
  assert.equal(groundHeight(course, 0, -9.5), 1.2);
});

test('la rampa izquierda se sube con tres cuartos de fuerza desde el puente, y floja vuelve abajo', () => {
  const { vx, vz } = shotVelocity(0, 0.75);
  assert.ok(shoot(-6.4, 0.5, vx, vz).z < -6.3);
  // sin fuerza no se queda en la cuesta (el primer tramo, 0,6 m, es casi llano: ahí sí puede parar)
  for (let v = 4; v < 8; v += 0.25) {
    const { z } = shoot(-6.4, 0.5, 0, -v);
    assert.ok(z > -3.5 || z < -5.7, `${v} m/s: parada en la cuesta, z ${z.toFixed(2)}`);
  }
});

test('acelerador: enfilada por el centro cruza el puente sin caer; torcida, cae', () => {
  const go = (x, z, deg, v) => {
    let pit = false, far = -9;
    shoot(x, z, v * Math.cos((deg * Math.PI) / 180), v * Math.sin((deg * Math.PI) / 180), { t: 0.5, cb: (b, r) => {
      if (r.pit) pit = true;
      far = Math.max(far, b.x);
      if (b.air) assert.ok(b.air.y < 0.36, 'más alta que un muro');
    } });
    return { pit, far };
  };
  // desde el freno (con fuerza para salir de la arena) y entrando despacio por el borde de la placa
  for (const v of [8, 9.5, 11, 13]) for (const z of [1.6, 1.8, 2]) {
    const r = go(-6.8, z, 0, v);
    assert.ok(r.far > 4.65 && !r.pit, `${v} m/s, z ${z}: ${JSON.stringify(r)}`);
  }
  for (const v of [0.8, 2, 4]) for (const deg of [-2, 0, 2]) assert.ok(go(-5.95, 1.8, deg, v).far > 4.65, `borde, ${v} m/s, ${deg}°`);
  for (const deg of [-8, 8]) for (const v of [7, 10, 13]) assert.ok(go(-6.3, 1.8, deg, v).pit, `${deg}°, ${v} m/s: debería caer`);
});

test('túnel: detrás de los rebotes y entre los topes; deja la bola al fondo del green, de cara al hoyo', () => {
  assert.equal(course.portals.length, 1);
  const [p] = course.portals;
  for (const at of [p.a, p.b]) assert.ok(insidePoly(course.outline, ...at) && !inPit(course, ...at) && !inSand(course, ...at));
  // la salida no cae en su propia boca y mira al hoyo
  assert.ok(Math.hypot(p.a[0] - p.b[0], p.a[1] - p.b[1]) > 2 * p.r);
  near(p.b[0], course.cup[0], 'salida enfilada');
  assert.deepEqual(p.face, [0, -1]);
  assert.ok(p.b[1] > course.cup[1] && p.b[1] < 12.05 - BALL_R, 'detrás del hoyo y dentro del green');
  // despacio o deprisa, entra y acaba embocada o en el lado del green, sin caer
  for (const v of [1.5, 3, 5, 8, 12]) for (const dz of [-0.3, 0, 0.3]) {
    let went = false, pit = false;
    const b = shoot(2.4, -9.45 + dz, v, 0, { cb: (_, r) => { went ||= r.portal === 0; pit ||= !!r.pit; } });
    assert.ok(went && !pit && b.x > 3.2 && b.z > 0, `${v} m/s, ${dz}: ${JSON.stringify(b)}`);
  }
  // quien falla el túnel puede pasar por los lados y bajar la rampa: cabe la bola entre él y cada tope
  for (const z of [-10.5, -8.4]) assert.ok(Math.abs(z - p.a[1]) - p.r > 2 * BALL_R, `z ${z}`);
});

test('ningún golpe sale de la pista: o para dentro o cae y vuelve', () => {
  let k = 0;
  for (const [x, z] of [[-6.8, 1.8], [-5, 1.8], [0, 1.8], [5.5, 1.8], course.tee, [6.15, 7]]) {
    for (let yaw = -3.1; yaw < 3.1; yaw += 0.21) for (const power of [0.3, 0.65, 1]) {
      const v = shotVelocity(yaw, power);
      shoot(x, z, v.vx, v.vz, { t: k++ * 0.37, cb: (b) => assert.ok(insidePoly(course.outline, b.x, b.z) && !inPit(course, b.x, b.z), `(${b.x}, ${b.z})`) });
    }
  }
});

test('el bloque: siempre deja sitio a la bola por los dos lados y no la aplasta', () => {
  const [m] = course.movers;
  for (let t = 0; t < 20; t += 0.01) {
    const { x } = moverPos(m, t);
    assert.ok(x - m.w / 2 - 4.65 > 2 * BALL_R && 7.65 - (x + m.w / 2) > 2 * BALL_R, `t ${t.toFixed(2)}`);
  }
  // una bola parada junto a cada muro, en el paso del bloque, durante varias vueltas
  for (const x of [4.79, 6.15, 7.51]) {
    const ball = { x, z: -0.4, vx: 0, vz: 0 };
    for (let i = 0; i < 120 * 30; i++) {
      step(course, segs, ball, i * DT, DT);
      assert.ok(Math.hypot(ball.vx, ball.vz) < 6 && insidePoly(course.outline, ball.x, ball.z), `desde ${x}`);
    }
  }
  // de norte a sur se cruza por el lado de fuera cuando el bloque está al oeste, y por el de dentro cuando está al este
  const west = (3 * Math.PI) / 2 / m.speed, east = Math.PI / 2 / m.speed;
  assert.ok(shoot(7.3, -2, 0, 7, { t: west - 0.2 }).z > 0.5);
  assert.ok(shoot(5, -2, 0, 7, { t: east - 0.2 }).z > 0.5);
});

test('topes y flippers: de todos los rincones de la mesa se sale de un golpe hacia una calle', () => {
  const spots = [];
  for (const x of [-4.2, -3.6, -2.9, 2.9, 3.6, 4.2]) for (const z of [-11.9, -11.6, -11.3, -11, -8, -7.7, -7.4, -7.1]) spots.push([x, z]);
  for (const x of [-4.8, 4.8]) for (const z of [-11.9, -11, -8, -7.1]) spots.push([x, z]);
  let tried = 0;
  for (const [x, z] of spots) {
    // solo donde cabe la bola parada: si toca un muro, el primer paso la aparta
    const rest = { x, z, vx: 0, vz: 0 };
    step(course, segs, rest, 0, DT);
    if (Math.hypot(rest.x - x, rest.z - z) > 1e-9) continue;
    tried++;
    let ok = false;
    for (let yaw = -3.14; yaw < 3.14 && !ok; yaw += 0.1) {
      const v = shotVelocity(yaw, 0.6);
      const b = shoot(x, z, v.vx, v.vz);
      ok = Math.abs(b.x) > 4.65;
    }
    assert.ok(ok, `atascada en (${x}, ${z})`);
  }
  assert.ok(tried >= 20, `solo ${tried} rincones probados`);
});

test('los rivales lo terminan y no se obsesionan con el puente', () => {
  let s = 4242;
  const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let total = 0, sunk = 0, falls = 0, worst = 0;
  const N = 40;
  for (let i = 0; i < N; i++) {
    const bot = new Bot({ id: 'b', skill: 0.7 }, course, segs, rng);
    let own = 0;
    for (let k = 0; k < 120 * 300 && !bot.done; k++) {
      bot.wait = Math.min(bot.wait, 0);
      if (bot.tick(k * DT, DT)?.pit) own++;
    }
    total += bot.strokes;
    falls += own;
    worst = Math.max(worst, own);
    if (bot.result().sunk) sunk++;
  }
  const txt = `media ${total / N}, embocan ${sunk}/${N}, caídas ${falls / N} (peor ${worst})`;
  assert.ok(total / N <= 7 && sunk >= N * 0.95, txt);
  assert.ok(falls / N <= 1.5 && worst <= 5, txt);
});
