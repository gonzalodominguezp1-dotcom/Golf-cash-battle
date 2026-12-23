// Banco de pruebas de un hoyo: lo juega solo y lista lo que falla, sin navegador.
//
// Uso: node scripts/playtest-hole.mjs "<hoyo>" [--shots N] [--bots N] [--skill 0.85] [--seed 7] [--json salida.json]
//
// 1. Revisión del trazado: bloques que se mueven y aprietan la bola contra un muro (la sacan del campo), setas fuera
//    del contorno, puntos de paso de los rivales en el vacío o el agua, placas de hielo sobre cuesta (se ven partidas),
//    agua sin nivel en un hoyo con relieve (se dibujaría a la altura del lago).
// 2. Golpes al azar desde cada punto de paso (dirección, fuerza y momento al azar): la bola que no para, se escapa del
//    contorno, se queda en un hueco o en el agua sin volver, dentro de un muro, parada en una rampa, o con velocidad
//    absurda.
// 3. Rivales que juegan el hoyo entero: golpes (media, mejor, peor), cuántos no terminan y dónde se atascan (puntos de
//    paso donde gastan 3 golpes o más).
//
// Sale con código 1 si hay fallos (no avisos). Todo es determinista con la misma semilla.
import { writeFileSync } from 'node:fs';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { Bot } from '../src/game/bots.js';
import { BALL_R, DT, inLava, inPit, insidePoly, isMoving, moverPos, onRamp, pathAt, segmentsOf, shotVelocity, step } from '../src/game/physics.js';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const name = args[0];
const course = COURSE_SLOTS.find((c) => c?.name === name);
if (!course) throw new Error(`no existe el hoyo «${name}»`);
const SHOTS = Number(opt('--shots', 24)), BOTS = Number(opt('--bots', 12)), SKILL = Number(opt('--skill', 0.85));
let seed = Number(opt('--seed', 7));
const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const segs = segmentsOf(course);
const fails = [], warns = [];
const f2 = (v) => Math.round(v * 100) / 100;
const fail = (kind, where, more = '') => fails.push({ kind, where: where.map(f2), more });
const warn = (kind, where, more = '') => warns.push({ kind, where: where.map(f2), more });

function segDist(x, z, [[ax, az], [bx, bz]]) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
  const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
  return Math.hypot(x - ax - dx * u, z - az - dz * u);
}
const wallDist = (x, z) => segs.reduce((m, s) => Math.min(m, segDist(x, z, s)), Infinity);

// ---------- 1. el trazado ----------
for (const [i, m] of (course.movers ?? []).entries()) {
  // en las dos puntas del recorrido: ¿queda entre el bloque y el muro un hueco donde no cabe la bola?
  const period = (2 * Math.PI) / Math.abs(m.speed || 1);
  for (let k = 0; k < 64; k++) {
    const p = moverPos(m, (period * k) / 64);
    const hw = m.w / 2, hd = m.d / 2;
    const edge = [];
    for (let j = 0; j <= 8; j++) {
      const f = j / 8;
      edge.push([p.x - hw + 2 * hw * f, p.z - hd], [p.x - hw + 2 * hw * f, p.z + hd], [p.x - hw, p.z - hd + 2 * hd * f], [p.x + hw, p.z - hd + 2 * hd * f]);
    }
    const gap = Math.min(...edge.map(([x, z]) => wallDist(x, z)));
    if (gap > 0.02 && gap < 2 * BALL_R + 0.02) {
      fail('bloque que aprieta la bola contra un muro', [p.x, p.z], `móvil ${i} (${m.look ?? 'bloque'}): hueco de ${f2(gap)} m`);
      break;
    }
  }
}
for (const b of course.bumpers ?? []) if (!insidePoly(course.outline, b.x, b.z)) warn('seta fuera del contorno', [b.x, b.z]);
for (const [i, w] of (course.waypoints ?? []).entries()) {
  if (inPit(course, ...w) || inLava(course, ...w)) fail('punto de paso en el vacío o el agua', w, `punto ${i}`);
  else if (wallDist(...w) < BALL_R + 0.02) fail('punto de paso pegado a un muro', w, `punto ${i}: ${f2(wallDist(...w))} m`);
}
if (course.path) {
  for (const r of course.ice ?? []) {
    const hs = [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => pathAt(course.path, r.x + (a * r.w) / 2.2, r.z + (b * r.d) / 2.2).h);
    if (Math.max(...hs) - Math.min(...hs) > 0.04) warn('placa de hielo sobre cuesta', [r.x, r.z], `desnivel ${f2(Math.max(...hs) - Math.min(...hs))} m`);
  }
  for (const l of course.lava ?? []) if (l.water && l.level === undefined) warn('agua sin nivel en un hoyo con relieve', l.poly[0]);
}

// ---------- 2. golpes al azar ----------
const starts = (course.waypoints ?? []).length ? course.waypoints : [course.tee];
let shots = 0;
for (const [i, w] of [[-1, course.tee], ...starts.map((p, k) => [k, p])]) {
  for (let s = 0; s < SHOTS; s++) {
    const ball = { x: w[0] + (rng() - 0.5) * 0.3, z: w[1] + (rng() - 0.5) * 0.3, vx: 0, vz: 0 };
    const start = [ball.x, ball.z];
    if (!insidePoly(course.outline, ball.x, ball.z) || inPit(course, ball.x, ball.z) || inLava(course, ball.x, ball.z)) continue;
    const v = shotVelocity(rng() * Math.PI * 2, 0.15 + rng() * 0.85);
    ball.vx = v.vx;
    ball.vz = v.vz;
    let t = rng() * 20, stopped = false, sunk = false, crazy = 0;
    shots++;
    for (let k = 0; k < 60 / DT; k++) {
      t += DT;
      const r = step(course, segs, ball, t, DT);
      if (!Number.isFinite(ball.x) || !Number.isFinite(ball.z)) break;
      crazy = Math.max(crazy, Math.hypot(ball.vx, ball.vz));
      if (r.sunk) { sunk = true; break; }
      if (!isMoving(ball) && !ball.air && !ball.track) { stopped = true; break; }
    }
    const at = [ball.x, ball.z], from = `desde el punto ${i}`;
    const back = Math.hypot(ball.x - start[0], ball.z - start[1]) < 1e-6; // volvió al sitio del golpe (agua o vacío)
    if (!Number.isFinite(ball.x) || !Number.isFinite(ball.z)) fail('posición NaN', w, from);
    else if (crazy > 40) fail('velocidad absurda', at, `${f2(crazy)} m/s ${from}`);
    else if (sunk) continue;
    else if (!stopped) fail('la bola no para en 60 s', at, from);
    else if (!insidePoly(course.outline, ...at)) fail('bola fuera del campo', at, from);
    else if (inPit(course, ...at) || inLava(course, ...at)) fail('bola parada en el vacío o el agua', at, from);
    else if (wallDist(...at) < BALL_R * 0.7) fail('bola metida en un muro', at, from);
    else if (onRamp(course, ...at) && !back) warn('bola parada en una rampa', at, from);
  }
}

// ---------- 3. rivales ----------
const strokes = [], stuck = new Map();
let unfinished = 0;
for (let i = 0; i < BOTS; i++) {
  const bot = new Bot({ id: 'b', skill: SKILL }, course, segs, rng);
  const per = new Map();
  const shoot = bot.shoot.bind(bot);
  bot.shoot = () => {
    per.set(bot.progress, (per.get(bot.progress) ?? 0) + 1);
    return shoot();
  };
  bot.finishInstantly(0);
  strokes.push(bot.strokes);
  if (!bot.sunk) unfinished++;
  for (const [p, n] of per) if (n >= 3) stuck.set(p, (stuck.get(p) ?? 0) + 1);
}
const avg = strokes.reduce((a, b) => a + b, 0) / Math.max(1, strokes.length);

// ---------- informe ----------
const group = (list) => {
  const m = new Map();
  for (const it of list) {
    const g = m.get(it.kind) ?? [];
    g.push(it);
    m.set(it.kind, g);
  }
  return m;
};
console.log(`Banco de pruebas: ${course.name}`);
console.log(`  golpes al azar: ${shots}; rivales: ${BOTS} (nivel ${SKILL})`);
console.log(`  rivales: media ${avg.toFixed(1)} golpes (par ${course.par}), mejor ${Math.min(...strokes)}, peor ${Math.max(...strokes)}, sin terminar ${unfinished}`);
if (stuck.size) {
  const wp = course.waypoints ?? [];
  console.log('  atascos (punto de paso: rivales que gastan 3 golpes o más ahí):');
  for (const [p, n] of [...stuck].sort((a, b) => a[0] - b[0])) console.log(`    punto ${p} ${JSON.stringify(wp[p] ?? course.cup)}: ${n}`);
}
for (const [title, list] of [['FALLOS', fails], ['avisos', warns]]) {
  console.log(`  ${title}: ${list.length}`);
  for (const [kind, g] of group(list)) console.log(`    ${kind} ×${g.length}: ${g.slice(0, 4).map((x) => `${JSON.stringify(x.where)} ${x.more}`).join(' | ')}`);
}
const out = opt('--json');
if (out) writeFileSync(out, JSON.stringify({ course: course.name, shots, bots: { strokes, avg, unfinished, stuck: Object.fromEntries(stuck) }, fails, warns }, null, 1));
process.exitCode = fails.length ? 1 : 0;
