// Mide la dificultad de un hoyo simulando muchas partidas de un jugador imperfecto con la física real
// (src/game/physics.js, con aspas, bloques y molinos en marcha a un momento al azar en cada golpe).
//
// Uso: node scripts/difficulty-lab.mjs "<nombre del hoyo>" [opciones]
//   --games N        partidas (600)
//   --seed N         semilla (1); misma semilla y mismo hoyo = mismo resultado, con cualquier --workers
//   --noise k        escala el ruido del jugador (1 = calibrado); 0.5 = bueno, 1.5 = flojo
//   --avoid x0,z0,x1,z1   zona prohibida (repetible): la bola que la toca cuenta como caída (vuelve al sitio)
//   --no-ramp i      prohíbe la rampa i de course.ramps (repetible)
//   --no-portal i    prohíbe el portal i (repetible)
//   --no-loop i      prohíbe el looping i (repetible)
//   --zones "nombre:x0,z0,x1,z1;..."   zonas para el reparto de golpes (si no, por punto de paso más cercano)
//   --tag "nombre:x0,z0,x1,z1"   anota (sin prohibir nada) que la bola pasa por ese rectángulo. Repetible; varios
//                    rectángulos con el mismo nombre son un solo sitio. No cambia las partidas. Si está dentro de dos
//                    rectángulos cuenta el primero de la línea de órdenes. En un tubo, un looping o en el aire no anota.
//   --fork "nombre:arriesgada,segura[@x0,z0,x1,z1]"   compara dos rutas (nombres de --tag); tras @, el rectángulo del
//                    tramo. Repetible. Ver «Rutas» más abajo.
//   --cell m         tamaño de la celda de posiciones (según el área, 0.8 a 1.3). 1.5 = tanteo rápido
//   --yaws N / --powers N   direcciones (64) y potencias (12) que prueba desde cada celda
//   --workers N      hilos (nº de núcleos)
//   --json fichero   hoyo suelto en JSON (prototipo) en vez de buscarlo en COURSES
//   --no-cache       no usar la caché de tiros
// Para FORZAR un atajo o una ruta, prohíbe las otras (como en scripts/route-planner.mjs).
//
// Rutas (--fork). Se marca con --tag el medio de cada ruta, con sus fosos, sin que se pisen y sin llegar a la salida
// común (una bola que rebota después y vuelve a entrar en la marca cambiaría la cuenta):
//   ruta de una partida = el último sitio de los dos por el que pasa en un golpe que no se pierde (la última que
//     completa: es la que la lleva a la salida).
//   caída en una ruta = golpe perdido cuyo último sitio marcado, antes de caer, es de esa ruta (la haya elegido o no).
//   total = golpes de toda la partida. «Limpia» = partidas de esa ruta sin ninguna caída en ella.
//   tramo = golpes que se dan desde dentro del rectángulo de después de @, caídas incluidas.
//   ahorro = media de TODAS las de la segura menos media de las limpias de la arriesgada (total y tramo), con su error
//     típico (e.t.): con pocas partidas por ruta, una diferencia menor que 2 e.t. no dice nada.
//
// Cómo juega:
// 1) Tabla de tiros: desde cada celda alcanzable prueba yaws x powers golpes. Se guarda en caché (carpeta temporal,
//    con clave del hoyo, la física y las prohibiciones), así cambiar --noise, --games o --seed es rápido.
// 2) Con esa tabla y SU ruido calcula los golpes que espera dar desde cada celda (iteración de valor): conoce el
//    hoyo y no arriesga donde su puntería no llega.
// 3) En cada partida, desde la posición real, prueba sus mejores golpes (con su ruido), elige uno (softmax: no
//    siempre el mejor, así alterna rutas) y lo ejecuta con error de dirección y fuerza; a veces con un fallo gordo.
//
// Ruido elegido (con --noise 1) y calibración:
//   dirección N(0, 0.085 rad ≈ 4.9°), fuerza x(1 + N(0, 0.16)); 10 % de golpes con el triple de ruido
//   (fallo gordo); elección softmax con temperatura 0.3 golpes.
//   Referencia: «El Gran Estadio», cuya media ronda 10 (comentario de courses.js).
//   Medido (600 partidas, semilla 1): media 9.88, mediana 10, p95 14, mínimo 5, 0 % llega a 30. No hizo falta
//   retocar el ruido. Ojo: es una sola referencia y un comentario, no datos de partidas de personas.
//
// Tiempo (4 hilos): hoyo pequeño ~30 s; uno grande como El Gran Estadio ~3 min de CPU real sin más carga (medido
// ~10 min con la máquina a carga 10). La primera vez casi la mitad es la tabla; con la caché solo se juega.
// Tanteo rápido: --cell 1.5 --games 200 (menos fino: confirma las cifras finales sin esas opciones).
//
// Limitaciones: el jugador no mide el ritmo de las aspas y bloques (golpea en un momento al azar), no hay límite
// de tiempo ni rivales, y planifica mejor que una persona que ve el hoyo por primera vez (conoce rebotes). El
// «mínimo» de la salida es el de las partidas, NO el mínimo jugando perfecto (para eso, route-planner.mjs).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { COURSES } from '../src/game/courses.js';
import { DT, isMoving, segmentsOf, shotVelocity, step } from '../src/game/physics.js';
import { maxStrokesOf } from '../src/config.js';

const SIGMA_YAW = 0.085;
const SIGMA_POWER = 0.16;
const BLUNDER_P = 0.1;
const BLUNDER_K = 3;
const TAU = 0.3;
const V_CAP = 40;
const TWO_PI = Math.PI * 2;
const MIN_POWER = 0.05;

// ---------- utilidades ----------
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rngFor = (seed, i) => mulberry32((Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(i + 7, 0x85ebca6b)) | 0);
const gauss = (rng) => Math.sqrt(-2 * Math.log(rng() || 1e-12)) * Math.cos(TWO_PI * rng());

// ---------- un golpe ----------
function makeSim(course, rules) {
  const segs = segmentsOf(course);
  const { avoid, noRamp, noPortal, noLoop, tags = [] } = rules;
  const stats = { lost: false, used: [], tags: [] };
  const inAvoid = (x, z) => {
    for (const [x0, z0, x1, z1] of avoid) if (x > x0 && x < x1 && z > z0 && z < z1) return true;
    return false;
  };
  /** Apunta el sitio (--tag) por el que pasa la bola, si cambia. Solo mira: no toca la bola ni el azar. */
  const mark = (x, z) => {
    for (const { name, rect: [x0, z0, x1, z1] } of tags) {
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (stats.tags[stats.tags.length - 1] !== name) stats.tags.push(name);
      return;
    }
  };
  /** Tira desde (x, z) en el momento t. Devuelve la bola parada; .sunk, y en stats si se ha perdido y por dónde pasó. */
  const shoot = (x, z, yaw, power, t) => {
    const v = shotVelocity(yaw, power);
    const ball = { x, z, vx: v.vx, vz: v.vz };
    stats.lost = false;
    stats.used.length = 0;
    stats.tags.length = 0;
    let banned = false;
    for (let i = 0; i < 120 * 25 && isMoving(ball); i++) {
      const r = step(course, segs, ball, t + i * DT, DT);
      if (r.sunk) return { x: ball.x, z: ball.z, sunk: true };
      if (r.lava) stats.lost = true;
      // al caer, r.lava es el sitio de la caída (la bola ya ha vuelto al del golpe)
      if (tags.length && !ball.track && !ball.air) r.lava ? mark(r.lava[0], r.lava[1]) : mark(ball.x, ball.z);
      if (r.launch) {
        stats.used.push(`rampa ${r.ramp}`);
        if (noRamp.includes(r.ramp)) banned = true;
      }
      if (r.portal >= 0) {
        stats.used.push(`portal ${r.portal}`);
        if (noPortal.includes(r.portal)) banned = true;
      }
      if (r.track === 'loop' && r.trackExit === false && ball.track) {
        const tag = `looping ${ball.track.i}`;
        if (!stats.used.includes(tag)) stats.used.push(tag);
        if (noLoop.includes(ball.track.i)) banned = true;
      }
      if (avoid.length && inAvoid(ball.x, ball.z)) banned = true;
      if (banned || r.lava) break;
    }
    if (banned) stats.lost = true;
    // caída o zona prohibida: vuelve parada al sitio del golpe (si el juego la manda a otro sitio, allí)
    if (banned) return { x, z, sunk: false };
    return { x: ball.x, z: ball.z, sunk: false };
  };
  return { shoot, stats, segs };
}

const powerAt = (i, n) => MIN_POWER + ((1 - MIN_POWER) * i) / (n - 1);

// ---------- hilo de trabajo ----------
if (!isMainThread) {
  const { course, rules, seed, yaws, powers } = workerData;
  const sim = makeSim(course, rules);
  let table = null;
  parentPort.on('message', (msg) => {
    if (msg.type === 'expand') {
      const n = msg.ids.length, A = yaws * powers;
      const out = new Float32Array(n * A * 3);
      for (let k = 0; k < n; k++) {
        const rng = rngFor(seed, msg.ids[k]);
        const x = msg.xs[k], z = msg.zs[k];
        for (let y = 0; y < yaws; y++) {
          for (let p = 0; p < powers; p++) {
            const r = sim.shoot(x, z, (y / yaws) * TWO_PI, powerAt(p, powers), rng() * 120);
            const o = (k * A + y * powers + p) * 3;
            out[o] = r.x;
            out[o + 1] = r.z;
            out[o + 2] = r.sunk ? 1 : 0;
          }
        }
      }
      parentPort.postMessage({ job: msg.job, out }, [out.buffer]);
    } else if (msg.type === 'table') {
      table = new Table(course, sim.segs, msg.data);
    } else if (msg.type === 'play') {
      const games = msg.games.map((g) => playGame(course, sim, table, g, msg.opt));
      parentPort.postMessage({ job: msg.job, games });
    }
  });
}

// ---------- celdas de posiciones ----------
function crosses(ax, az, bx, bz, segs) {
  for (const [[cx, cz], [dx, dz]] of segs) {
    const o1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), o2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
    if (o1 * o2 >= 0) continue;
    const o3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx), o4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
    if (o3 * o4 < 0) return true;
  }
  return false;
}

/** Posiciones representativas: una por celda (o más si un muro parte la celda). */
class Cells {
  constructor(cell, segs) {
    Object.assign(this, { cell, segs, xs: [], zs: [], map: new Map() });
  }

  key(i, j) {
    return i * 100003 + j;
  }

  add(x, z) {
    const k = this.key(Math.round(x / this.cell), Math.round(z / this.cell));
    let list = this.map.get(k);
    if (!list) this.map.set(k, (list = []));
    for (const id of list) if (!crosses(x, z, this.xs[id], this.zs[id], this.segs)) return id;
    const id = this.xs.length;
    this.xs.push(x);
    this.zs.push(z);
    list.push(id);
    return id;
  }

  /** Celda ya conocida de (x, z), o la más cercana a la vista; -1 si no hay ninguna cerca. */
  find(x, z) {
    const ci = Math.round(x / this.cell), cj = Math.round(z / this.cell);
    for (let r = 0; r <= 2; r++) {
      let best = -1, bd = Infinity;
      for (let i = ci - r; i <= ci + r; i++) {
        for (let j = cj - r; j <= cj + r; j++) {
          for (const id of this.map.get(this.key(i, j)) ?? []) {
            const d = (x - this.xs[id]) ** 2 + (z - this.zs[id]) ** 2;
            if (d < bd && !crosses(x, z, this.xs[id], this.zs[id], this.segs)) [best, bd] = [id, d];
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }
}

class Table {
  constructor(course, segs, { cell, xs, zs, V, top, yaws, powers }) {
    this.cells = new Cells(cell, segs);
    for (let i = 0; i < xs.length; i++) {
      const k = this.cells.key(Math.round(xs[i] / cell), Math.round(zs[i] / cell));
      if (!this.cells.map.has(k)) this.cells.map.set(k, []);
      this.cells.map.get(k).push(i);
    }
    this.cells.xs = xs;
    this.cells.zs = zs;
    Object.assign(this, { V, top, yaws, powers, memo: new Map() });
  }
}

// ---------- una partida ----------
// puntos [dirección, fuerza, peso] (en desviaciones) para probar un golpe candidato con su ruido
const SAMPLES = [[0, 0, 4], [-1.22, 0, 1], [1.22, 0, 1], [0, -1.22, 1], [0, 1.22, 1]];

/** Golpes candidatos desde (x, z), cada uno con lo que espera tardar (con su ruido). */
function score(course, sim, table, x, z, here, opt, sy, sp) {
  const { cells, V, top, yaws, powers } = table;
  // momentos de las aspas fijados por la posición: el resultado no depende del orden de las partidas
  const rng = rngFor(opt.seed, Math.round(x * 1009) * 7919 + Math.round(z * 1013));
  const cands = [];
  const seen = new Set();
  const push = (yaw, power) => {
    const k = `${Math.round(yaw * 25)},${Math.round(power * 25)}`;
    if (!seen.has(k)) {
      seen.add(k);
      cands.push([yaw, power]);
    }
  };
  // los mejores golpes de su celda y de las vecinas
  const ci = Math.round(x / cells.cell), cj = Math.round(z / cells.cell);
  const near = [here];
  for (let i = ci - 1; i <= ci + 1; i++) {
    for (let j = cj - 1; j <= cj + 1; j++) {
      for (const id of cells.map.get(cells.key(i, j)) ?? []) {
        if (id !== here && !crosses(x, z, cells.xs[id], cells.zs[id], sim.segs)) near.push(id);
      }
    }
  }
  const dist = (id) => (x - cells.xs[id]) ** 2 + (z - cells.zs[id]) ** 2;
  near.sort((a, b) => dist(a) - dist(b));
  near.slice(0, 3).forEach((id, n) => {
    for (const a of top[id].slice(0, n === 0 ? 12 : 3)) push((Math.floor(a / powers) / yaws) * TWO_PI, powerAt(a % powers, powers));
  });
  // y los tiros directos al hoyo si está cerca y a la vista
  const hx = course.cup[0] - x, hz = course.cup[1] - z, hd = Math.sqrt(hx * hx + hz * hz);
  if (hd < 6 && !crosses(x, z, course.cup[0], course.cup[1], sim.segs)) {
    const yaw = Math.atan2(hx, -hz);
    for (const power of [0.08, 0.13, 0.19, 0.26, 0.35, 0.47]) push(yaw, power);
  }
  const vHere = V[here];
  return cands.map(([yaw, power]) => {
    let sum = 0, n = 0;
    for (const [a, b, w] of SAMPLES) {
      const r = sim.shoot(x, z, yaw + a * sy, Math.min(1, Math.max(MIN_POWER, power * (1 + b * sp))), rng() * 120);
      let v = 0;
      if (!r.sunk) {
        const id = cells.find(r.x, r.z);
        v = id < 0 ? vHere + 1 : V[id];
      }
      sum += w * v;
      n += w;
    }
    return { yaw, power, q: 1 + sum / n };
  });
}

function playGame(course, sim, table, game, opt) {
  const rng = rngFor(opt.seed ^ 0x5eed, game);
  const { cells } = table;
  const sy = SIGMA_YAW * opt.noise, sp = SIGMA_POWER * opt.noise;
  const max = maxStrokesOf(course);
  let x = course.tee[0], z = course.tee[1], strokes = 0, lost = 0, sunk = false;
  const path = [], used = new Set();
  let here = cells.find(x, z);
  while (strokes < max && !sunk) {
    if (here < 0) here = 0;
    // misma posición (la salida, o tras una caída) = mismos candidatos ya valorados
    const memoKey = `${x},${z}`;
    let scored = table.memo.get(memoKey);
    if (!scored) {
      scored = score(course, sim, table, x, z, here, opt, sy, sp);
      if (table.memo.size < 20000) table.memo.set(memoKey, scored);
    }
    let qMin = Infinity;
    for (const s of scored) qMin = Math.min(qMin, s.q);
    let total = 0;
    const weights = scored.map((s) => Math.exp(-(s.q - qMin) / TAU));
    for (const w of weights) total += w;
    let pick = rng() * total, shot = scored[scored.length - 1];
    for (let i = 0; i < scored.length; i++) {
      pick -= weights[i];
      if (pick <= 0) {
        shot = scored[i];
        break;
      }
    }
    const k = rng() < BLUNDER_P ? BLUNDER_K : 1;
    const yaw = shot.yaw + gauss(rng) * sy * k;
    const power = Math.min(1, Math.max(MIN_POWER, shot.power * (1 + gauss(rng) * sp * k)));
    const r = sim.shoot(x, z, yaw, power, rng() * 120);
    strokes++;
    path.push([x, z, sim.stats.lost ? 1 : 0, [...sim.stats.tags]]);
    if (sim.stats.lost) lost++;
    else for (const u of sim.stats.used) used.add(u);
    sunk = r.sunk;
    x = r.x;
    z = r.z;
    const id = cells.find(x, z);
    if (id >= 0) here = id;
  }
  return { strokes, sunk, lost, path, used: [...used] };
}

// ---------- hilo principal ----------
function parseArgs(argv) {
  const o = { games: 600, seed: 1, noise: 1, avoid: [], noRamp: [], noPortal: [], noLoop: [], tags: [], forks: [], zones: null, cell: 0, yaws: 64, powers: 12, workers: os.availableParallelism?.() ?? os.cpus().length, json: null, cache: true, name: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--avoid') o.avoid.push(argv[++i].split(',').map(Number));
    else if (a === '--no-ramp') o.noRamp.push(Number(argv[++i]));
    else if (a === '--no-portal') o.noPortal.push(Number(argv[++i]));
    else if (a === '--no-loop') o.noLoop.push(Number(argv[++i]));
    else if (a === '--tag') {
      const [name, rect] = argv[++i].split(':');
      const [x0, z0, x1, z1] = (rect ?? '').split(',').map(Number);
      if (![x0, z0, x1, z1].every(Number.isFinite)) throw new Error(`--tag mal escrito: ${argv[i]}`);
      o.tags.push({ name, rect: [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)] });
    } else if (a === '--fork') {
      const [name, routes] = argv[++i].split(':');
      const [pair, leg] = (routes ?? '').split('@'), [risky, safe] = pair.split(',');
      if (!risky || !safe || risky === safe) throw new Error(`--fork mal escrito: ${argv[i]}`);
      const rect = leg?.split(',').map(Number) ?? null;
      if (rect && !(rect.length === 4 && rect.every(Number.isFinite))) throw new Error(`--fork mal escrito: ${argv[i]}`);
      o.forks.push({ name, risky, safe, leg: rect });
    } else if (a === '--no-cache') o.cache = false;
    else if (a === '--zones') {
      o.zones = argv[++i].split(';').filter(Boolean).map((s) => {
        const [name, rect] = s.split(':');
        return { name, rect: rect.split(',').map(Number) };
      });
    } else if (a === '--json') o.json = argv[++i];
    else if (['--games', '--seed', '--noise', '--cell', '--yaws', '--powers', '--workers'].includes(a)) o[a.slice(2)] = Number(argv[++i]);
    else if (a.startsWith('--')) throw new Error(`opción desconocida: ${a}`);
    else o.name = a;
  }
  for (const f of o.forks) for (const k of [f.risky, f.safe]) if (!o.tags.some((t) => t.name === k)) throw new Error(`--fork ${f.name}: falta --tag "${k}:..."`);
  return o;
}

class Pool {
  constructor(n, data) {
    this.workers = Array.from({ length: n }, () => new Worker(new URL(import.meta.url), { workerData: data }));
  }

  /** Reparte los trabajos entre los hilos; devuelve las respuestas en el orden de los trabajos. */
  run(jobs) {
    return new Promise((resolve, reject) => {
      const res = new Array(jobs.length);
      let next = 0, done = 0;
      if (!jobs.length) return resolve(res);
      const give = (w) => {
        if (next >= jobs.length) return;
        const job = next++;
        w.once('message', (m) => {
          res[m.job] = m;
          if (++done === jobs.length) {
            for (const x of this.workers) x.removeAllListeners('error');
            resolve(res);
          } else give(w);
        });
        w.postMessage({ ...jobs[job], job });
      };
      for (const w of this.workers) {
        w.once('error', reject);
        give(w);
      }
    });
  }

  broadcast(msg) {
    for (const w of this.workers) w.postMessage(msg);
  }

  close() {
    for (const w of this.workers) w.terminate();
  }
}

/** Tabla de tiros: BFS desde la salida. out[s] = Int32Array(yaws*powers) con la celda de destino (-1 = hoyo). */
async function buildTable(pool, course, segs, o) {
  const cells = new Cells(o.cell, segs);
  cells.add(course.tee[0], course.tee[1]);
  const out = [], A = o.yaws * o.powers, MAX_CELLS = 9000;
  let done = 0, last = Date.now();
  while (done < cells.xs.length) {
    const end = Math.min(cells.xs.length, done + 16 * pool.workers.length);
    const jobs = [];
    for (let s = done; s < end; s += 4) {
      const ids = [];
      for (let k = s; k < Math.min(end, s + 4); k++) ids.push(k);
      jobs.push({ type: 'expand', ids, xs: ids.map((i) => cells.xs[i]), zs: ids.map((i) => cells.zs[i]) });
    }
    const res = await pool.run(jobs);
    res.forEach((r, j) => {
      jobs[j].ids.forEach((id, k) => {
        const row = new Int32Array(A);
        for (let a = 0; a < A; a++) {
          const b = (k * A + a) * 3;
          if (r.out[b + 2]) row[a] = -1;
          else if (cells.xs.length < MAX_CELLS) row[a] = cells.add(r.out[b], r.out[b + 1]);
          else row[a] = Math.max(0, cells.find(r.out[b], r.out[b + 1]));
        }
        out[id] = row;
      });
    });
    done = end;
    if (Date.now() - last > 15000) {
      last = Date.now();
      console.error(`  tabla de tiros: ${done}/${cells.xs.length} celdas`);
    }
  }
  return { xs: cells.xs, zs: cells.zs, out };
}

/** Núcleo gaussiano (desplazamientos en índices de la rejilla) de desviación s índices, con los fallos gordos. */
function kernel(s) {
  const R = Math.max(1, Math.ceil(2 * s * BLUNDER_K));
  const w = [];
  const add = (sig, share) => {
    const g = [];
    let t = 0;
    for (let d = -R; d <= R; d++) {
      const v = Math.exp(-0.5 * (d / Math.max(0.25, sig)) ** 2);
      g.push(v);
      t += v;
    }
    g.forEach((v, i) => (w[i] = (w[i] ?? 0) + (share * v) / t));
  };
  add(s, 1 - BLUNDER_P);
  add(s * BLUNDER_K, BLUNDER_P);
  return { R, w: Float64Array.from(w) };
}

/** Golpes esperados desde cada celda para este jugador, y sus mejores golpes (top). */
function solve({ xs, out }, o) {
  const N = xs.length, { yaws, powers } = o, A = yaws * powers;
  const dYaw = TWO_PI / yaws, dPow = (1 - MIN_POWER) / (powers - 1);
  const ky = kernel((SIGMA_YAW * o.noise) / dYaw);
  const kp = Array.from({ length: powers }, (_, p) => kernel((powerAt(p, powers) * SIGMA_POWER * o.noise) / dPow));
  const V = new Float64Array(N).fill(V_CAP);
  const E = new Float64Array(A), F = new Float64Array(A), Q = new Float64Array(A);
  const expected = (s) => {
    const row = out[s];
    for (let a = 0; a < A; a++) E[a] = row[a] < 0 ? 0 : V[row[a]];
    for (let y = 0; y < yaws; y++) {
      const base = y * powers;
      for (let p = 0; p < powers; p++) {
        const { R, w } = kp[p];
        let t = 0;
        for (let d = -R; d <= R; d++) {
          const q = p + d < 0 ? 0 : p + d >= powers ? powers - 1 : p + d;
          t += w[d + R] * E[base + q];
        }
        F[base + p] = t;
      }
    }
    Q.fill(1);
    for (let d = -ky.R; d <= ky.R; d++) {
      const w = ky.w[d + ky.R], shift = (((d % yaws) + yaws) % yaws) * powers;
      for (let a = 0; a < A; a++) Q[a] += w * F[a + shift >= A ? a + shift - A : a + shift];
    }
  };
  for (let it = 0; it < 120; it++) {
    let delta = 0;
    // barrido desde las últimas celdas (suelen ser las cercanas al hoyo): converge antes
    for (let s = N - 1; s >= 0; s--) {
      expected(s);
      let best = V_CAP;
      for (let a = 0; a < A; a++) if (Q[a] < best) best = Q[a];
      delta = Math.max(delta, Math.abs(V[s] - best));
      V[s] = best;
    }
    if (delta < 0.03) break;
  }
  const top = [];
  for (let s = 0; s < N; s++) {
    expected(s);
    const order = Array.from({ length: A }, (_, a) => a).sort((a, b) => Q[a] - Q[b]);
    const pick = [];
    for (const a of order) {
      const y = Math.floor(a / powers), p = a % powers;
      // golpes distintos entre sí (para que haya rutas donde elegir)
      if (pick.some((b) => Math.min((y - Math.floor(b / powers) + yaws) % yaws, (Math.floor(b / powers) - y + yaws) % yaws) <= 2 && Math.abs(p - (b % powers)) <= 1)) continue;
      pick.push(a);
      if (pick.length >= 14) break;
    }
    top.push(pick);
  }
  return { V, top };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const course = o.json ? JSON.parse(readFileSync(o.json, 'utf8')) : COURSES.find((c) => c.name === o.name);
  if (!course) throw new Error(`no existe el hoyo «${o.name}». Hoyos: ${COURSES.map((c) => c.name).join(', ')}`);
  const t0 = Date.now();
  if (!o.cell) {
    const area = Math.abs(course.outline.reduce((a, [x, z], i) => a + x * course.outline[(i + 1) % course.outline.length][1] - course.outline[(i + 1) % course.outline.length][0] * z, 0)) / 2;
    o.cell = Math.round(Math.min(1.3, Math.max(0.8, Math.sqrt(area / 800))) * 100) / 100;
  }
  const rules = { avoid: o.avoid, noRamp: o.noRamp, noPortal: o.noPortal, noLoop: o.noLoop };
  const segs = segmentsOf(course);
  const pool = new Pool(Math.max(1, o.workers), { course, rules: { ...rules, tags: o.tags }, seed: o.seed, yaws: o.yaws, powers: o.powers });

  const dir = path.join(os.tmpdir(), 'difficulty-lab');
  // solo lo que mueve la bola: cambiar el decorado, el tema o los waypoints no invalida la caché
  const skip = new Set(['name', 'tip', 'theme', 'model', 'view', 'aimYaw', 'waypoints', 'par', 'maxStrokes', 'levels', 'mapsOnly', 'tint']);
  const hash = createHash('sha1')
    .update(JSON.stringify(course, (k, v) => (skip.has(k) ? undefined : v)))
    .update(readFileSync(new URL('../src/game/physics.js', import.meta.url)))
    .update(JSON.stringify([rules, o.cell, o.yaws, o.powers, 1]))
    .digest('hex')
    .slice(0, 16);
  const file = path.join(dir, `${hash}.bin`);
  const A = o.yaws * o.powers;
  let table;
  if (o.cache && existsSync(file)) {
    const buf = readFileSync(file);
    const n = buf.readUInt32LE(0);
    const ab = buf.buffer.slice(buf.byteOffset + 8, buf.byteOffset + buf.byteLength);
    const pos = new Float64Array(ab, 0, 2 * n), rows = new Int32Array(ab, 16 * n);
    table = { xs: Array.from(pos.subarray(0, n)), zs: Array.from(pos.subarray(n)), out: Array.from({ length: n }, (_, i) => rows.subarray(i * A, (i + 1) * A)) };
    console.error(`tabla de tiros de la caché: ${n} celdas`);
  } else {
    table = await buildTable(pool, course, segs, o);
    const n = table.xs.length;
    const head = Buffer.alloc(8);
    head.writeUInt32LE(n, 0);
    const rows = new Int32Array(n * A);
    table.out.forEach((r, i) => rows.set(r, i * A));
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}`;
    writeFileSync(tmp, Buffer.concat([head, Buffer.from(Float64Array.from([...table.xs, ...table.zs]).buffer), Buffer.from(rows.buffer)]));
    renameSync(tmp, file);
    console.error(`tabla de tiros: ${n} celdas, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  const { V, top } = solve(table, o);
  console.error(`plan listo (${((Date.now() - t0) / 1000).toFixed(0)} s): desde la salida espera ${V[0].toFixed(1)} golpes`);
  if (V[0] >= V_CAP - 1) console.error('AVISO: no encuentra camino al hoyo desde la salida');

  pool.broadcast({ type: 'table', data: { cell: o.cell, xs: table.xs, zs: table.zs, V, top, yaws: o.yaws, powers: o.powers } });
  const jobs = [];
  for (let g = 0; g < o.games; g += 10) jobs.push({ type: 'play', opt: { seed: o.seed, noise: o.noise }, games: Array.from({ length: Math.min(10, o.games - g) }, (_, i) => g + i) });
  const games = (await pool.run(jobs)).flatMap((r) => r.games);
  pool.close();
  report(course, o, games, V[0], (Date.now() - t0) / 1000);
}

function zoneOf(course, o, x, z) {
  if (o.zones) return o.zones.find(({ rect: [x0, z0, x1, z1] }) => x >= x0 && x <= x1 && z >= z0 && z <= z1)?.name ?? '(fuera)';
  const pts = [['salida', course.tee], ...(course.waypoints ?? []).map((p, i) => [`punto ${i} (${p[0]}, ${p[1]})`, p]), ['hoyo', course.cup]];
  let best = '', bd = Infinity;
  for (const [name, [px, pz]] of pts) {
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) [best, bd] = [name, d];
  }
  return best;
}

/** Una partida en una bifurcación: ruta que la lleva a la salida, caídas por ruta y golpes del tramo. */
function forkOf(f, g) {
  const falls = { [f.risky]: 0, [f.safe]: 0 };
  let route = null, leg = 0;
  g.path.forEach(([x, z, lost, tags]) => {
    if (f.leg && x >= f.leg[0] && x <= f.leg[2] && z >= f.leg[1] && z <= f.leg[3]) leg++;
    const mine = tags.filter((t) => t === f.risky || t === f.safe);
    if (!mine.length) return;
    if (lost) falls[mine[mine.length - 1]]++;
    else route = mine[mine.length - 1];
  });
  return { route, falls, leg, strokes: g.strokes };
}

function reportFork(f, games) {
  const all = games.map((g) => forkOf(f, g)), done = all.filter((g) => g.route);
  const stat = (list, k) => {
    const m = list.reduce((a, g) => a + g[k], 0) / list.length;
    return { m, se2: list.reduce((a, g) => a + (g[k] - m) ** 2, 0) / Math.max(1, list.length - 1) / list.length };
  };
  const line = (label, list) => (list.length ? `${label.padEnd(20)} total ${stat(list, 'strokes').m.toFixed(2)}${f.leg ? `  tramo ${stat(list, 'leg').m.toFixed(2)}` : ''}  (${list.length} partidas)` : `${label.padEnd(20)} (0 partidas)`);
  console.log(`  bifurcación «${f.name}»: ${done.length} de ${games.length} partidas la superan`);
  for (const k of [f.risky, f.safe]) {
    const mine = done.filter((g) => g.route === k), clean = mine.filter((g) => !g.falls[k]);
    console.log(`    ${k}: ${((100 * mine.length) / Math.max(1, done.length)).toFixed(1)} %   caídas por partida ${(all.reduce((a, g) => a + g.falls[k], 0) / games.length).toFixed(2)}   partidas con alguna caída aquí ${((100 * all.filter((g) => g.falls[k]).length) / games.length).toFixed(1)} %`);
    console.log(`      ${line('todas', mine)}`);
    console.log(`      ${line('limpias (sin caer)', clean)}`);
  }
  const safe = done.filter((g) => g.route === f.safe), clean = done.filter((g) => g.route === f.risky && !g.falls[f.risky]);
  if (!safe.length || !clean.length) return;
  const save = (k) => {
    const a = stat(safe, k), b = stat(clean, k);
    return `${(a.m - b.m).toFixed(2)} (e.t. ${Math.sqrt(a.se2 + b.se2).toFixed(2)})`;
  };
  console.log(`    ahorro de «${f.risky}» limpia frente a «${f.safe}»: ${save('strokes')} golpes en total${f.leg ? `, ${save('leg')} en el tramo` : ''}`);
}

function report(course, o, games, expected, secs) {
  const n = games.length, max = maxStrokesOf(course);
  const s = games.map((g) => g.strokes).sort((a, b) => a - b);
  const q = (f) => s[Math.min(n - 1, Math.ceil(f * n) - 1)];
  const mean = s.reduce((a, b) => a + b, 0) / n;
  const pct = (k) => `${((100 * k) / n).toFixed(1)} %`;
  const failed = games.filter((g) => !g.sunk).length;
  const rules = [...o.avoid.map((r) => `--avoid ${r}`), ...o.noRamp.map((r) => `--no-ramp ${r}`), ...o.noPortal.map((r) => `--no-portal ${r}`), ...o.noLoop.map((r) => `--no-loop ${r}`)].join(' ');
  console.log(`«${course.name}» — ${n} partidas, semilla ${o.seed}, ruido x${o.noise}${rules ? `, ${rules}` : ''} (${secs.toFixed(0)} s)`);
  console.log(`  mínimo ${s[0]} (el de estas partidas)  media ${mean.toFixed(2)}  mediana ${q(0.5)}  p95 ${q(0.95)}  máximo ${s[n - 1]}`);
  console.log(`  sin embocar en ${max} golpes: ${pct(failed)}   llegan a ${max} golpes: ${pct(s.filter((v) => v >= max).length)}   bolas perdidas por partida: ${(games.reduce((a, g) => a + g.lost, 0) / n).toFixed(2)}`);
  const hist = new Map();
  for (const v of s) hist.set(v, (hist.get(v) ?? 0) + 1);
  console.log(`  reparto: ${[...hist].map(([v, c]) => `${v}:${c}`).join(' ')}`);
  const used = new Map();
  for (const g of games) for (const u of g.used) used.set(u, [...(used.get(u) ?? []), g.strokes]);
  if (used.size) {
    console.log('  partidas que pasan por (sin caída) y su media:');
    for (const [u, list] of [...used].sort()) console.log(`    ${u.padEnd(10)} ${pct(list.length).padStart(7)}  media ${(list.reduce((a, b) => a + b, 0) / list.length).toFixed(2)}`);
  }
  for (const f of o.forks) reportFork(f, games);
  const zones = new Map();
  for (const g of games) {
    for (const [x, z, lost] of g.path) {
      const k = zoneOf(course, o, x, z);
      const v = zones.get(k) ?? { n: 0, lost: 0 };
      v.n++;
      v.lost += lost;
      zones.set(k, v);
    }
  }
  console.log('  golpes por partida según dónde se dan (y caídas):');
  const order = o.zones ? o.zones.map((z) => z.name) : ['salida', ...(course.waypoints ?? []).map((p, i) => `punto ${i} (${p[0]}, ${p[1]})`), 'hoyo'];
  for (const k of [...order, '(fuera)']) {
    const v = zones.get(k);
    if (v) console.log(`    ${k.padEnd(24)} ${(v.n / n).toFixed(2)}  (caídas ${(v.lost / n).toFixed(2)})`);
  }
}

if (isMainThread) await main();
