import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CUP_R, DT, insidePoly, inSand, isMoving, segmentsOf, shotVelocity, step } from '../src/game/physics.js';
import { THEMES } from '../src/game/themes.js';
import { COURSES } from '../src/game/courses.js';
import {
  R_CUP, R_FIELD, R_HUB, R_POCKET_IN, R_POCKET_OUT, ROULETTE_BASE, ROULETTE_THEME, WHEEL_ORDER, ZONES, cellCenter, colorOf, hitsZone, isPlenary,
  pocketAngle, rouletteCourse, spinNumber, teeOfZone, zoneOf,
} from '../src/game/roulette/rouletteCourse.js';

const numbers = Array.from({ length: 37 }, (_, n) => n);

test('ruleta: las franjas son 0, 1-12, 13-24 y 25-36 y cada número cae en una', () => {
  assert.deepEqual(ZONES.map((z) => z.label), ['0', '1-12', '13-24', '25-36']);
  assert.deepEqual(numbers.map(zoneOf).filter((z) => z === 0).length, 1);
  for (const n of numbers) {
    const z = ZONES[zoneOf(n)];
    assert.ok(n >= z.from && n <= z.to, `${n} en ${z.label}`);
  }
  assert.throws(() => zoneOf(37));
  assert.throws(() => zoneOf(-1));
  assert.throws(() => cellCenter(1.5));
});

test('ruleta: la rueda europea tiene los 37 números una vez y los colores de siempre', () => {
  assert.equal(WHEEL_ORDER.length, 37);
  assert.deepEqual([...WHEEL_ORDER].sort((a, b) => a - b), numbers);
  const counts = { green: 0, red: 0, black: 0 };
  for (const n of numbers) counts[colorOf(n)]++;
  assert.deepEqual(counts, { green: 1, red: 18, black: 18 });
  // en la rueda los colores alternan (salvo el 0 y el par 10-5 del lado de los negros... se comprueba el 0 y un tramo)
  assert.equal(colorOf(32), 'red');
  assert.equal(colorOf(15), 'black');
});

test('ruleta: el campo es circular y cada número tiene su bolsillo en el anillo, sin pisarse', () => {
  const c = rouletteCourse({ zone: 1, number: 1 });
  // contorno circular de radio R_FIELD (polígono de 36 lados)
  assert.equal(c.outline.length, 36);
  for (const [x, z] of c.outline) assert.ok(Math.abs(Math.hypot(x, z) - R_FIELD) < 0.01);
  const pocketW = (2 * Math.PI * R_CUP) / 37;
  for (const n of numbers) {
    const [x, z] = cellCenter(n);
    assert.ok(insidePoly(c.outline, x, z), `${n} dentro del contorno`);
    assert.ok(Math.abs(Math.hypot(x, z) - R_CUP) < 0.01, `${n} en el anillo`);
    assert.ok(R_CUP > R_POCKET_IN && R_CUP < R_POCKET_OUT);
  }
  // bolsillos contiguos, uno al lado del otro, a la misma distancia (la separación de la rueda real)
  for (let i = 0; i < 37; i++) {
    const a = cellCenter(WHEEL_ORDER[i]), b = cellCenter(WHEEL_ORDER[(i + 1) % 37]);
    assert.ok(Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1]) - pocketW) < 0.05, `bolsillos ${i}`);
  }
  // el 0 queda arriba (z+) a un bolsillo de la vertical, igual que en la pantalla del giro
  assert.ok(cellCenter(0)[1] > 10 && Math.abs(pocketAngle(0) - Math.PI / 37) < 1e-9);
});

test('ruleta: ningún obstáculo ni barandilla tapa el hoyo de ningún número', () => {
  const c = rouletteCourse({ zone: 2, number: 17 });
  const segs = segmentsOf(c);
  const dseg = ([[ax, az], [bx, bz]], px, pz) => {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
  };
  for (const n of numbers) {
    const [x, z] = cellCenter(n);
    for (const b of c.bumpers) assert.ok(Math.hypot(b.x - x, b.z - z) > b.r + CUP_R + 0.6, `ficha sobre el ${n}`);
    for (const s of c.spinners) assert.ok(Math.hypot(s.x - x, s.z - z) > s.len / 2 + CUP_R + 0.4, `rastrillo sobre el ${n}`);
    for (const m of c.movers) {
      const reachX = m.axis === 'x' ? m.range + m.w / 2 : m.w / 2, reachZ = m.axis === 'x' ? m.d / 2 : m.range + m.d / 2;
      assert.ok(Math.abs(x - m.x) > reachX + CUP_R + 0.4 || Math.abs(z - m.z) > reachZ + CUP_R + 0.4, `dado sobre el ${n}`);
    }
    for (const sd of c.sand) assert.ok(!inSand({ sand: [{ ...sd, w: sd.w + 0.6, d: sd.d + 0.6 }] }, x, z), `terciopelo sobre el ${n}`);
    for (const s of segs) assert.ok(dseg(s, x, z) > CUP_R + 0.8, `barandilla pegada al ${n}`);
  }
});

test('ruleta: la salida de cada franja está dentro y el 0 sale sobre su propio hoyo', () => {
  assert.deepEqual(teeOfZone(0), cellCenter(0));
  const c = rouletteCourse({ zone: 1, number: 5 });
  for (const z of ZONES) {
    const tee = teeOfZone(z.id);
    assert.ok(insidePoly(c.outline, ...tee), `salida de ${z.label}`);
    for (const n of numbers) {
      if (z.id === 0 && n === 0) continue;
      const cup = cellCenter(n);
      assert.ok(Math.hypot(tee[0] - cup[0], tee[1] - cup[1]) > CUP_R + 0.3, `salida ${z.label} encima del hoyo ${n}`);
    }
  }
  // las tres salidas del cuenco están en la mitad interior, lejos de la torreta y de los bolsillos
  for (const id of [1, 2, 3]) {
    const r = Math.hypot(...teeOfZone(id));
    assert.ok(r > R_HUB + 1.5 && r < R_POCKET_IN - 3, `salida ${id} a ${r} m del centro`);
  }
  assert.notDeepEqual(teeOfZone(1), teeOfZone(2));
  assert.throws(() => teeOfZone(4));
});

test('ruleta: solo el 0 elegido y sale el 0 gana sin golpes', () => {
  for (const z of [0, 1, 2, 3]) for (const n of numbers) assert.equal(isPlenary(z, n), z === 0 && n === 0);
  assert.ok(hitsZone(2, 17) && !hitsZone(2, 3) && hitsZone(0, 0) && !hitsZone(0, 1));
});

test('ruleta: el hoyo generado lleva la jugada, el tema casino y el modelo', () => {
  const c = rouletteCourse({ zone: 3, number: 36 });
  assert.deepEqual(c.cup, cellCenter(36));
  assert.deepEqual(c.tee, teeOfZone(3));
  assert.equal(c.theme, ROULETTE_THEME);
  assert.ok(THEMES[ROULETTE_THEME], 'el tema casino existe');
  assert.deepEqual(c.roulette, { zone: 3, number: 36, color: 'red', plenary: false, zoneOfNumber: 3 });
  assert.match(c.model.url, /casino-blender\.glb$/);
  // la jugada no pisa el hoyo base ni a otro hoyo
  assert.notEqual(ROULETTE_BASE.cup, c.cup);
  assert.ok(!COURSES.some((x) => x.name === c.name), 'no entra en COURSES (es local, el hoyo cambia en cada giro)');
  // el aim por defecto apunta a hoyo
  assert.ok(Math.abs(c.aimYaw) <= Math.PI);
});

test('ruleta: la entrada dentro del juego (cine) solo va al llegar del giro y marca el pleno', () => {
  assert.equal(rouletteCourse({ zone: 1, number: 5 }).cine, undefined);
  const c = rouletteCourse({ zone: 1, number: 5, cine: { text: { spinning: 'a' } } });
  assert.deepEqual({ number: c.cine.number, plenary: c.cine.plenary, text: c.cine.text.spinning }, { number: 5, plenary: false, text: 'a' });
  assert.equal(rouletteCourse({ zone: 0, number: 0, cine: {} }).cine.plenary, true);
  assert.equal(rouletteCourse({ zone: 0, number: 7, cine: {} }).cine.plenary, false);
});

test('ruleta: el número ganador es uniforme sobre 0-36 y respeta el generador', () => {
  assert.equal(spinNumber(() => 0), 0);
  assert.equal(spinNumber(() => 0.9999999), 36);
  const hist = new Array(37).fill(0);
  for (let i = 0; i < 37000; i++) hist[spinNumber()]++;
  assert.ok(hist.every((h) => h > 700 && h < 1300), `reparto raro: ${hist.join(',')}`);
});

// llega siempre: desde cada salida se puede alcanzar cada casilla a base de golpes rectos (la física de siempre)
test('ruleta: desde cada salida se llega a cada hoyo (búsqueda en haz con la física real)', () => {
  const YAWS = 40, POWERS = 8, BEAM = 14;
  for (const [zone, number] of [[3, 1], [0, 36], [1, 36], [3, 3], [2, 1]]) {
    const course = rouletteCourse({ zone, number });
    const segs = segmentsOf(course);
    const still = { ...course, spinners: [], movers: [], windmills: [] };
    const shoot = (from, yaw, power) => {
      const ball = { x: from.x, z: from.z, vx: 0, vz: 0, ...shotVelocity(yaw, power) };
      for (let t = 1; isMoving(ball) && t < 120 * 25; t++) if (step(still, segs, ball, 0, DT).sunk) return { sunk: true };
      return { x: ball.x, z: ball.z };
    };
    let frontier = [{ x: course.tee[0], z: course.tee[1] }], found = 0;
    for (let depth = 1; depth <= 5 && !found; depth++) {
      const next = [];
      for (const s of frontier) {
        for (let yi = 0; yi < YAWS && !found; yi++) {
          for (let pi = 1; pi <= POWERS; pi++) {
            const r = shoot(s, (yi / YAWS) * Math.PI * 2, pi / POWERS);
            if (r.sunk) { found = depth; break; }
            next.push({ ...r, g: Math.hypot(r.x - course.cup[0], r.z - course.cup[1]) });
          }
        }
      }
      frontier = next.sort((a, b) => a.g - b.g).slice(0, BEAM);
    }
    assert.ok(found > 0 && found <= 5, `${zone}→${number}: sin ruta en 5 golpes`);
  }
});

// ---------- giro ----------
const { POCKET_R, SPIN_SECONDS, TAU, finalState, pocketCenter, pocketUnderBall, spinPlan, spinState } = await import('../src/game/roulette/rouletteSpin.js');

test('giro: la bola acaba en el bolsillo del número que ha salido, sea cual sea el arranque', () => {
  let s = 99;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const n of numbers) {
    for (let k = 0; k < 6; k++) {
      const plan = spinPlan(n, { rand });
      assert.equal(pocketUnderBall(finalState(plan)), n, `el ${n} no cae en su bolsillo`);
      const end = finalState(plan);
      assert.equal(end.radius, POCKET_R);
      assert.ok(end.done);
      // el ángulo relativo cae justo en el centro del bolsillo
      const d = Math.abs((((end.rel - pocketCenter(n)) % TAU) + TAU * 1.5) % TAU - TAU / 2);
      assert.ok(d < 1e-6, `${n}: ${d}`);
    }
  }
});

test('giro: frena de forma continua (sin saltos) y la bola no sale de la pista', () => {
  const plan = spinPlan(17, { rand: () => 0.5 });
  let prev = spinState(plan, 0);
  assert.ok(!prev.done);
  for (let t = 0.02; t <= SPIN_SECONDS + 0.5; t += 0.02) {
    const st = spinState(plan, t);
    assert.ok(Math.abs(st.ball - prev.ball) < 0.6, `salto de la bola en t=${t.toFixed(2)}`);
    assert.ok(Math.abs(st.wheel - prev.wheel) < 0.3, 'salto de la rueda');
    assert.ok(st.radius >= POCKET_R - 0.04 && st.radius <= 0.96, `radio ${st.radius} fuera de pista`);
    prev = st;
  }
  assert.ok(prev.done);
  assert.throws(() => pocketCenter(40));
});

test('ruleta: los obstáculos no se tocan entre sí ni con los muros ni invaden los bolsillos', () => {
  const c = rouletteCourse({ zone: 1, number: 5 });
  const items = [];
  for (const [i, b] of c.bumpers.entries()) items.push({ n: `ficha${i}`, kind: 'c', x: b.x, z: b.z, r: b.r + 0.1 });
  for (const [i, s] of c.spinners.entries()) items.push({ n: `rastrillo${i}`, kind: 'c', x: s.x, z: s.z, r: s.len / 2 + 0.1 });
  for (const [i, m] of c.movers.entries()) items.push({ n: `dado${i}`, kind: 'r', x: m.x, z: m.z, hw: m.axis === 'x' ? m.range + m.w / 2 : m.w / 2, hd: m.axis === 'x' ? m.d / 2 : m.range + m.d / 2 });
  for (const [i, s] of c.sand.entries()) items.push({ n: `terciopelo${i}`, kind: 'r', x: s.x, z: s.z, hw: s.w / 2, hd: s.d / 2 });
  for (const z of [1, 2, 3]) { const t = teeOfZone(z); items.push({ n: `salida${z}`, kind: 'c', x: t[0], z: t[1], r: 0.7 }); }
  const segs = [];
  c.walls.forEach((w, i) => segs.push({ n: `muro${i}`, a: w[0], b: w[1] }));
  const dseg = (a, b, x, z) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
  };
  // distancia de un punto a un rectángulo
  const drect = (it, x, z) => Math.hypot(Math.max(Math.abs(x - it.x) - it.hw, 0), Math.max(Math.abs(z - it.z) - it.hd, 0));
  const gap = (a, b) => {
    if (a.kind === 'c' && b.kind === 'c') return Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r;
    if (a.kind === 'c') return drect(b, a.x, a.z) - a.r;
    if (b.kind === 'c') return drect(a, b.x, b.z) - b.r;
    return Math.hypot(Math.max(Math.abs(a.x - b.x) - a.hw - b.hw, 0), Math.max(Math.abs(a.z - b.z) - a.hd - b.hd, 0));
  };
  const problemas = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const g = gap(items[i], items[j]);
      if (g < 0.5) problemas.push(`${items[i].n} ~ ${items[j].n}: ${g.toFixed(2)}`);
    }
  }
  for (const it of items) {
    let m = 9, who = '';
    for (const s of segs) {
      let g;
      if (it.kind === 'c') g = dseg(s.a, s.b, it.x, it.z) - it.r;
      else {
        g = 9;
        for (let k = 0; k <= 20; k++) {
          const x = s.a[0] + (s.b[0] - s.a[0]) * k / 20, z = s.a[1] + (s.b[1] - s.a[1]) * k / 20;
          g = Math.min(g, drect(it, x, z));
        }
      }
      if (g < m) { m = g; who = s.n; }
    }
    if (m < 0.6) problemas.push(`${it.n} ~ ${who}: ${m.toFixed(2)}`);
    const far = it.kind === 'c' ? Math.hypot(it.x, it.z) + it.r : Math.hypot(Math.abs(it.x) + it.hw, Math.abs(it.z) + it.hd);
    if (far > 9.0) problemas.push(`${it.n} invade los bolsillos: ${far.toFixed(2)}`);
  }
  assert.deepEqual(problemas, []);
});

// ---------- secuencia de entrada ----------
const { cineTimes, wideDistance } = await import('../src/game/render/rouletteCine.js');

test('cine: dura lo que suman sus fases, el giro es el de siempre y con movimiento reducido es más corto', () => {
  const n = cineTimes(false), r = cineTimes(true);
  assert.equal(n.spin, SPIN_SECONDS);
  assert.ok(Math.abs(n.total - (n.spin + n.rest + n.morph + n.hold)) < 1e-9);
  assert.ok(n.total > 6 && n.total < 12, `duración rara: ${n.total}`);
  assert.ok(r.total < n.total / 2);
});

test('cine: la vista general abarca la rueda entera también en un móvil en vertical', () => {
  const tanV = Math.tan((55 * Math.PI) / 360);
  for (const aspect of [0.45, 0.56, 0.75, 1, 1.78]) {
    const d = wideDistance(aspect, 55);
    // el ancho visible a esa distancia (m) cubre el diámetro de la rueda con su borde
    assert.ok(2 * d * tanV * aspect >= 28.4 - 1e-6, `aspecto ${aspect}: solo ${(2 * d * tanV * aspect).toFixed(1)} m`);
  }
  assert.equal(wideDistance(1.78, 55), 25.8, 'en horizontal no cambia');
  assert.ok(wideDistance(0.45, 55) > wideDistance(0.75, 55));
});
