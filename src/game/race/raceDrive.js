// Modo carrera: conducir la bola. Mientras se pulsa avanza sola y el volante (steer) la gira; al soltar rueda y se para.
//
// Es un paso propio, aparte de step() de physics.js (que comparte el servidor): la carrera es local y su pista solo tiene
// muros y turbos. La bola lleva su rumbo (ball.yaw, 0 = hacia -z) y va siempre hacia donde apunta.
import { BALL_R, WALL_HALF, nearWalls, onBoost } from '../physics.js';
import { nearestSample } from './raceRules.js';

/** Todo lo que se ajusta a ojo está aquí (metros, segundos, radianes). */
export const DRIVE = Object.freeze({
  cruise: 8.5, // velocidad pulsando, sin turbo
  accel: 6, // de parada a crucero en 1,4 s: lo que se pierde en un choque se nota
  overDrag: 1.3, // por encima del crucero (tras un turbo) vuelve a él poco a poco
  coastDecel: 2.2, // al soltar: rozamiento constante…
  coastDrag: 0.35, // …y proporcional: de crucero a parada, unos 2,4 s
  brake: 14, // tecla S
  boost: 15, // velocidad que da un turbo
  boostAccel: 45, // empuja seguido, sin salto
  boostFollow: 0.7, // mientras dura el impulso la bola sigue sola la curva (1 = del todo) y el volante corrige encima
  boostAlign: 2.5, // y si entró torcida, se endereza poco a poco (por segundo)
  turn: 3.4, // giro máximo con el volante a tope
  minRadius: 1.6, // despacio no gira sobre sí misma
  wallLoss: 1.1, // parte de la velocidad que quita un choque de frente (en proporción al ángulo: rozar quita poco)
  wallMin: 2.5, // un choque nunca la deja más lenta que esto: no se atasca
  wallExit: 0.1, // ángulo con el que se separa del muro al rozarlo…
  wallExitHard: 0.24, // …y lo que se le suma si choca de frente
  stop: 0.12,
});

const MAX_SPEED = 25; // 0,21 m por paso: menos que el grosor de pared + bola (0,28 m), no atraviesa muros
const REACH = BALL_R + WALL_HALF;
const HIT_GAP = 0.15; // s entre dos avisos de choque: rozando un muro curvo no suena a ametralladora
const BEND_AHEAD = 3; // muestras hacia delante y hacia atrás con las que se mide la curva de la pista
const LANE_WINDOW = 16; // muestras de la línea central que se miran a cada lado de la última

/** Sin pulsar: rueda y se para. */
export const COAST = Object.freeze({ throttle: false, steer: 0 });

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Sentido de la pista junto a la bola ([x, z] unitario). Guarda en ball.lane la muestra: no salta a otro tramo. */
export function trackDirection(course, ball) {
  const C = course.race.center, n = C.length;
  const from = ball.lane ?? nearestSample(C, ball.x, ball.z);
  let best = from, bd = Infinity;
  for (let k = from - LANE_WINDOW; k <= from + LANE_WINDOW; k++) {
    const c = C[((k % n) + n) % n];
    const d = (c[0] - ball.x) ** 2 + (c[1] - ball.z) ** 2;
    if (d < bd) [best, bd] = [k, d];
  }
  ball.lane = ((best % n) + n) % n;
  const a = C[(ball.lane + 1) % n], b = C[(ball.lane - 1 + n) % n];
  const dx = a[0] - b[0], dz = a[1] - b[1], l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

/** Cuánto gira la pista junto a la bola (radianes por metro, + = derecha). Usa ball.lane (trackDirection). */
function trackBend(course, lane) {
  const { center: C, length } = course.race, n = C.length;
  const heading = (k) => {
    const a = C[(k + 1 + n) % n], b = C[(k - 1 + n) % n];
    return Math.atan2(a[0] - b[0], -(a[1] - b[1]));
  };
  return wrap(heading(lane + BEND_AHEAD) - heading(lane - BEND_AHEAD)) / ((2 * BEND_AHEAD * length) / n);
}

/** El muro en el que más se ha metido la bola: { nx, nz, depth } o null. */
function deepestWall(segs, ball) {
  let hit = null;
  for (const [[ax, az], [bx, bz]] of nearWalls(segs, ball.x, ball.z)) {
    const vx = bx - ax, vz = bz - az;
    const u = clamp(((ball.x - ax) * vx + (ball.z - az) * vz) / (vx * vx + vz * vz || 1), 0, 1);
    const dx = ball.x - ax - vx * u, dz = ball.z - az - vz * u, d = Math.hypot(dx, dz);
    if (d < REACH && d > 1e-6 && (!hit || REACH - d > hit.depth)) hit = { nx: dx / d, nz: dz / d, depth: REACH - d };
  }
  return hit;
}

/**
 * Rebote suave: la bola sale casi pegada al muro y hacia delante, nunca reflejada hacia atrás. Solo si iba en sentido
 * contrario a propósito sigue por donde iba. [fx, fz]: sentido de la pista.
 */
function softBounce([fx, fz], ball, speed, { nx, nz }) {
  const hx = Math.sin(ball.yaw), hz = -Math.cos(ball.yaw);
  const into = -(hx * nx + hz * nz); // 0 = rozando, 1 = de frente
  if (into <= 0 || speed === 0) return { speed, hit: 0 };
  let tx = -nz, tz = nx;
  const [rx, rz] = hx * fx + hz * fz > -0.3 ? [fx, fz] : [hx, hz];
  if (tx * rx + tz * rz < 0) [tx, tz] = [-tx, -tz];
  const out = DRIVE.wallExit + DRIVE.wallExitHard * into;
  const c = Math.cos(out), s = Math.sin(out);
  ball.yaw = Math.atan2(tx * c + nx * s, -(tz * c + nz * s));
  return { speed: Math.max(Math.min(speed, DRIVE.wallMin), speed * Math.max(0, 1 - DRIVE.wallLoss * into)), hit: speed * into };
}

/**
 * Un paso de conducción. input: { throttle, brake, steer (-1..1, + = derecha), pace (1 = crucero entero; lo usan los rivales) }.
 * Devuelve lo mismo que step() para que el juego pinte los choques igual.
 */
export function driveStep(course, segs, ball, input, dt) {
  ball.yaw ??= course.aimYaw ?? 0;
  let speed = Math.hypot(ball.vx, ball.vz);
  const cruise = DRIVE.cruise * (input.pace ?? 1);
  if (input.brake) speed = Math.max(0, speed - DRIVE.brake * dt);
  else if (!input.throttle) speed = Math.max(0, speed - (DRIVE.coastDecel + DRIVE.coastDrag * speed) * dt);
  else if (speed < cruise) speed = Math.min(cruise, speed + DRIVE.accel * dt);
  else speed = Math.max(cruise, speed - DRIVE.overDrag * (speed - cruise) * dt);
  if ((input.throttle || input.brake) && input.steer) {
    ball.yaw += clamp(input.steer, -1, 1) * Math.min(DRIVE.turn, speed / DRIVE.minRadius) * dt;
  }
  // un turbo no arranca una bola parada antes de la salida
  if (speed > 0 && onBoost(course, ball.x, ball.z)) speed = Math.max(speed, Math.min(DRIVE.boost, speed + DRIVE.boostAccel * dt));
  // impulso que queda (1 = todo): mientras dura, la bola sigue la curva sola; así no la estampa contra el muro
  const rush = clamp((speed - DRIVE.cruise) / (DRIVE.boost - DRIVE.cruise), 0, 1);
  if (rush > 0) {
    const [fx, fz] = trackDirection(course, ball);
    const off = wrap(Math.atan2(fx, -fz) - ball.yaw);
    // si va cruzada o en sentido contrario a propósito, no se le quita el control
    if (Math.abs(off) < 1.2) ball.yaw += (trackBend(course, ball.lane) * speed * DRIVE.boostFollow + off * DRIVE.boostAlign) * Math.sqrt(rush) * dt;
  }
  speed = Math.min(MAX_SPEED, speed);
  if ((input.brake || !input.throttle) && speed < DRIVE.stop) speed = 0;
  ball.x += Math.sin(ball.yaw) * speed * dt;
  ball.z -= Math.cos(ball.yaw) * speed * dt;

  // en cada paso, no solo al chocar: así ball.lane no se queda atrás en una recta
  const ahead = trackDirection(course, ball);
  // de uno en uno y empezando por el más hundido: en la junta de dos tramos no rebota dos veces
  let hit = 0;
  for (let i = 0; i < 4; i++) {
    const wall = deepestWall(segs, ball);
    if (!wall) break;
    ball.x += wall.nx * wall.depth;
    ball.z += wall.nz * wall.depth;
    const r = softBounce(ahead, ball, speed, wall);
    speed = r.speed;
    hit = Math.max(hit, r.hit);
  }
  ball.yaw = wrap(ball.yaw);
  ball.vx = Math.sin(ball.yaw) * speed;
  ball.vz = -Math.cos(ball.yaw) * speed;

  ball.hitWait = Math.max(0, (ball.hitWait ?? 0) - dt);
  if (hit > 0) {
    if (ball.hitWait > 0) hit = 0;
    else ball.hitWait = HIT_GAP;
  }
  return { sunk: false, hit, bumper: -1, portal: -1 };
}
