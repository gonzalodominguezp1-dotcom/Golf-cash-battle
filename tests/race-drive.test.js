// Modo carrera, conducción: avanzar pulsando, volante, turbos, rebote suave (nunca hacia atrás), rivales y amigos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COAST, DRIVE, driveStep, trackDirection } from '../src/game/race/raceDrive.js';
import { grabWheel, turnWheel, wheelSteer } from '../src/game/race/raceWheel.js';
import { RaceBot } from '../src/game/race/raceBots.js';
import { mergeSamples, RaceGhost, SAMPLE_BATCH, SAMPLE_TICKS } from '../src/game/race/raceGhost.js';
import { raceCourse } from '../src/game/race/raceCourse.js';
import { createLapTracker } from '../src/game/race/raceRules.js';
import { RACE_TRACKS } from '../src/game/race/raceTracks.js';
import { DT, insidePoly, segmentsOf } from '../src/game/physics.js';

const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const tracks = RACE_TRACKS.map(({ id }) => {
  const course = raceCourse({ track: id });
  const islands = [];
  // course.walls son los tramos de las islas, seguidos: se juntan otra vez en polígonos
  let ring = [];
  for (const [a, b] of course.walls) {
    ring.push(a);
    if (b[0] === ring[0][0] && b[1] === ring[0][1]) { islands.push(ring); ring = []; }
  }
  return { id, course, segs: segmentsOf(course), onTrack: (x, z) => insidePoly(course.outline, x, z) && !islands.some((i) => insidePoly(i, x, z)) };
});
const speedOf = (b) => Math.hypot(b.vx, b.vz);
const start = (course) => ({ x: course.tee[0], z: course.tee[1], vx: 0, vz: 0, yaw: course.aimYaw });
const alongTrack = (course, b) => { const [x, z] = trackDirection(course, b); return b.vx * x + b.vz * z; };

test('pulsando avanza hasta el crucero; al soltar rueda y se para; sin pulsar no gira', () => {
  const { course, segs } = tracks[0];
  const b = start(course);
  for (let i = 0; i < 160; i++) driveStep(course, segs, b, { throttle: true, steer: 0 }, DT);
  assert.ok(speedOf(b) > 7.5 && speedOf(b) <= DRIVE.cruise + 1e-9, `${speedOf(b)} m/s`);
  const open = { ...course, boosts: [], race: course.race };
  const c = { x: 0, z: 0, vx: 0, vz: -DRIVE.cruise, yaw: 0 };
  let ticks = 0;
  for (; speedOf(c) > 0 && ticks < 1000; ticks++) driveStep(open, [], c, { throttle: false, steer: 1 }, DT);
  assert.equal(c.yaw, 0, 'soltando no gira');
  assert.ok(ticks * DT > 1.5 && ticks * DT < 3.5, `tarda ${ticks * DT} s en pararse`);
});

test('el volante a la derecha gira a la derecha, y parada no gira sobre sí misma', () => {
  const course = { ...tracks[0].course, boosts: [] };
  const b = { x: 0, z: 0, vx: 0, vz: -DRIVE.cruise, yaw: 0 };
  for (let i = 0; i < 20; i++) driveStep(course, [], b, { throttle: true, steer: 1 }, DT);
  assert.ok(b.yaw > 0.3 && b.x > 0);
  const still = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0 };
  driveStep(course, [], still, { throttle: true, steer: 1 }, DT);
  assert.ok(Math.abs(still.yaw) < 0.01);
});

test('saliendo de cualquier turbo, ningún muro manda la bola hacia atrás ni la saca de la pista', () => {
  for (const { id, course, segs, onTrack } of tracks) {
    for (const boost of course.boosts) for (let lat = -1.1; lat <= 1.11; lat += 0.2) for (let a = -60; a <= 60; a += 15) {
      const [dx, dz] = boost.dir, yaw = Math.atan2(dx, -dz) + (a * Math.PI) / 180;
      const b = { x: boost.x - dz * lat, z: boost.z + dx * lat, vx: Math.sin(yaw) * 8, vz: -Math.cos(yaw) * 8, yaw };
      if (!onTrack(b.x, b.z)) continue;
      for (let i = 0; i < 200; i++) {
        const before = b.yaw;
        const along = alongTrack(course, b);
        const r = driveStep(course, segs, b, { throttle: true, steer: 0 }, DT);
        if (!onTrack(b.x, b.z)) assert.fail(`${id}: fuera de la pista en ${b.x.toFixed(2)}, ${b.z.toFixed(2)}`);
        if (!(speedOf(b) > 2.4)) assert.fail(`${id}: se queda parada`);
        // girando a mano sí se puede dar la vuelta; aquí solo se mira lo que hace el muro
        if (r.hit > 0 && along > 0 && !(alongTrack(course, b) > -0.5)) assert.fail(`${id}: rebota hacia atrás (${before} -> ${b.yaw})`);
      }
      for (const steer of [-1, 1]) for (let i = 0, c = { x: boost.x - dz * lat, z: boost.z + dx * lat, vx: Math.sin(yaw) * 8, vz: -Math.cos(yaw) * 8, yaw }; i < 120; i++) {
        driveStep(course, segs, c, { throttle: true, steer }, DT);
        if (!onTrack(c.x, c.z)) assert.fail(`${id}: fuera de la pista con el volante a tope`);
      }
    }
  }
});

test('sin tocar el volante la bola nunca se atasca: los muros la llevan hasta la meta', () => {
  for (const { id, course, segs } of tracks) {
    const b = start(course), lap = createLapTracker(course.race.center, { x: b.x, z: b.z });
    let i = 0;
    for (; i < 120 * 120 && !lap.finished; i++) { driveStep(course, segs, b, { throttle: true, steer: 0 }, DT); lap.update(b.x, b.z); }
    assert.ok(lap.finished, `${id}: se queda en el ${(lap.progress * 100).toFixed(0)} %`);
  }
});

test('conducir al azar no saca la bola de la pista', () => {
  for (const { id, course, segs, onTrack } of tracks) for (let k = 0; k < 6; k++) {
    const rng = seeded(100 + k), b = start(course);
    let input = COAST;
    for (let i = 0; i < 120 * 40; i++) {
      if (i % 30 === 0) input = { throttle: rng() > 0.1, steer: rng() * 2 - 1 };
      driveStep(course, segs, b, input, DT);
      assert.ok(onTrack(b.x, b.z) && Number.isFinite(b.yaw), `${id}: fuera en ${b.x}, ${b.z}`);
    }
  }
});

test('volante: centro muerto, tope que responde al volver, sensibilidad e inversión', () => {
  const w = grabWheel({ id: 1, width: 400 });
  assert.equal(wheelSteer(null), 0);
  turnWheel(w, 2);
  assert.equal(wheelSteer(w), 0);
  turnWheel(w, 5000);
  assert.equal(wheelSteer(w), 1);
  turnWheel(w, -w.range / 2);
  assert.ok(wheelSteer(w) > 0.2 && wheelSteer(w) < 0.6, 'al volver responde desde el tope');
  turnWheel(w, NaN);
  assert.ok(Number.isFinite(wheelSteer(w)));
  assert.ok(grabWheel({ id: 1, width: 400, aim: 2 }).range < w.range);
  const inv = grabWheel({ id: 1, width: 400, aim: -1 });
  turnWheel(inv, 5000);
  assert.equal(wheelSteer(inv), -1);
});

test('rivales: todos acaban en los dos circuitos, más despacio que el crucero y con ritmos distintos', () => {
  for (const { id, course, segs, onTrack } of tracks) {
    const times = [];
    for (let k = 0; k < 8; k++) {
      const bot = new RaceBot({ skill: 0.55 + k * 0.055 }, course, segs, seeded(1000 + k * 77));
      const lap = createLapTracker(course.race.center, { x: bot.ball.x, z: bot.ball.z });
      let i = 0;
      for (; i < 120 * 120 && !lap.finished; i++) {
        bot.tick(i * DT, DT);
        lap.update(bot.ball.x, bot.ball.z);
        assert.ok(onTrack(bot.ball.x, bot.ball.z));
      }
      assert.ok(lap.finished, `${id}, rival ${k}: ${(lap.progress * 100).toFixed(0)} %`);
      times.push(i * DT);
    }
    if (process.env.RACE_LOG) console.log(id, times.map((t) => t.toFixed(1)).join(' '));
    assert.ok(Math.min(...times) > course.race.length / 10 && Math.max(...times) < 60, `${id}: ${times}`);
    assert.ok(Math.max(...times) - Math.min(...times) > 2, 'todos van igual');
    // pulsar sin girar, rebotando en los muros, no gana a ninguno: hay que conducir
    const b = start(course), lazy = createLapTracker(course.race.center, { x: b.x, z: b.z });
    let i = 0;
    for (; i < 120 * 120 && !lazy.finished; i++) { driveStep(course, segs, b, { throttle: true, steer: 0 }, DT); lazy.update(b.x, b.z); }
    assert.ok(i * DT > Math.max(...times), `${id}: sin girar tarda ${i * DT} s`);
  }
});

test('amigos: descarta muestras inválidas, repetidas o de más', () => {
  const list = [];
  assert.equal(mergeSamples(list, [[0, 1, 2], [10, 1.5, 2]]), true);
  assert.equal(mergeSamples(list, [[10, 9, 9], [20, 2, 2]]), true);
  assert.deepEqual(list.map((s) => s.t), [0, 10, 20]);
  assert.equal(list[1].x, 1.5);
  for (const bad of [null, 'x', [[30, NaN, 1]], [[30, 1e9, 1]], [[-1, 1, 1]], [[30.5, 1, 1]], [null], Array(200).fill([99, 1, 1])]) assert.equal(mergeSamples(list, bad), false);
  assert.equal(list.length, 3);
});

test('amigos: la bola repite la vuelta seguida aunque los mensajes lleguen a tirones, y cruza la meta', () => {
  const { course, segs } = tracks[0];
  const bot = new RaceBot({ skill: 0.8 }, course, segs, seeded(5)), mine = createLapTracker(course.race.center, { x: bot.ball.x, z: bot.ball.z });
  const feed = { samples: [], ended: false }, ghost = new RaceGhost({}, course, segs, feed);
  const lap = createLapTracker(course.race.center, { x: ghost.ball.x, z: ghost.ball.z });
  const queue = [];
  let batch = [], finish = null, jump = 0, i = 0;
  const rng = seeded(9);
  for (; i < 120 * 90 && !lap.finished; i++) {
    if (finish == null) {
      if (i % SAMPLE_TICKS === 0) batch.push([i, bot.ball.x, bot.ball.z]);
      bot.tick(i * DT, DT);
      if (mine.update(bot.ball.x, bot.ball.z)) { finish = i; batch.push([i + 1, bot.ball.x, bot.ball.z], [i + 11, bot.ball.x + bot.ball.vx / 12, bot.ball.z + bot.ball.vz / 12]); }
      if (batch.length >= SAMPLE_BATCH || finish != null) { queue.push({ at: i + 6 + rng() * 40, s: batch, ended: finish != null }); batch = []; }
    }
    while (queue.length && queue[0].at <= i) { const m = queue.shift(); mergeSamples(feed.samples, m.s); feed.ended ||= m.ended; }
    const x = ghost.ball.x, z = ghost.ball.z;
    ghost.tick(i * DT, DT);
    jump = Math.max(jump, Math.hypot(ghost.ball.x - x, ghost.ball.z - z));
    lap.update(ghost.ball.x, ghost.ball.z);
  }
  assert.ok(lap.finished, `${(lap.progress * 100).toFixed(0)} %`);
  assert.ok(jump < 0.4, `da saltos de ${jump.toFixed(2)} m`);
  assert.ok(i - finish < 240, `llega ${((i - finish) * DT).toFixed(1)} s tarde`);
});
