// Física 2D del minigolf sobre el plano (x, z). Sin dependencias de Three.js:
// el servidor la usa para repetir cada golpe y validar el resultado.
//
// Tiene que dar exactamente los mismos números en cualquier navegador y en el
// servidor, así que solo usa + - * / y Math.sqrt (exactos según IEEE 754).
// Nada de Math.sin, Math.cos o Math.hypot, que cambian según el motor.
export const BALL_R = 0.13;
export const CUP_R = 0.24;
export const WALL_HALF = 0.15;
export const MAX_SHOT_SPEED = 13;
const ROLL_DRAG = 0.42; // proporcional a la velocidad
const ROLL_DECEL = 1.1; // constante
const SAND_FACTOR = 6.5;
// en el hielo la bola apenas frena: resbala y llega mucho más lejos
const ICE_FACTOR = 0.3;
const RESTITUTION = 0.72;
const STOP_SPEED = 0.06;
const BOOST_ACCEL = 40;
// modo carrera (course.race): el turbo es un empujón de verdad. Fija la velocidad al menos a RACE_BOOST_SPEED
// (por encima del golpe máximo, MAX_SHOT_SPEED) casi de golpe. 20 m/s son 0,17 m por paso, menos que el grosor
// de pared + bola (0,28 m): no atraviesa muros.
const RACE_BOOST_SPEED = 20;
const RACE_BOOST_ACCEL = 500;
// en una pendiente más fuerte que el rozamiento la bola nunca se queda quieta:
// rueda hasta llano (las pendientes siempre acaban en llano, nunca en pared)
export const MIN_SLOPE_ACCEL = 1.5;

export const DT = 1 / 120; // paso fijo de la simulación

const HALF_PI = 1.5707963267948966;
const hyp = (x, z) => Math.sqrt(x * x + z * z);

// seno y coseno deterministas: reducción a [-π/4, π/4] y polinomio de Taylor
function sinPoly(r) {
  const r2 = r * r;
  return r * (1 + r2 * (-1 / 6 + r2 * (1 / 120 + r2 * (-1 / 5040 + r2 * (1 / 362880 + r2 * (-1 / 39916800 + r2 * (1 / 6227020800 + r2 * (-1 / 1307674368000))))))));
}
function cosPoly(r) {
  const r2 = r * r;
  return 1 + r2 * (-1 / 2 + r2 * (1 / 24 + r2 * (-1 / 720 + r2 * (1 / 40320 + r2 * (-1 / 3628800 + r2 * (1 / 479001600 + r2 * (-1 / 87178291200 + r2 / 20922789888000)))))));
}
export function dsin(x) {
  const k = Math.round(x / HALF_PI);
  const r = x - k * HALF_PI;
  const q = ((k % 4) + 4) % 4;
  return q === 0 ? sinPoly(r) : q === 1 ? cosPoly(r) : q === 2 ? -sinPoly(r) : -cosPoly(r);
}
export const dcos = (x) => dsin(x + HALF_PI);

/**
 * Un golpe: dirección (yaw, 0 = hacia -z) y potencia 0..1. Se redondean para
 * que el servidor reciba exactamente lo mismo que se jugó.
 */
export function quantizeShot(yaw, power) {
  return { yaw: Math.round(yaw * 1e4) / 1e4, power: Math.round(Math.min(1, Math.max(0, power)) * 1e3) / 1e3 };
}

export function shotVelocity(yaw, power) {
  const speed = power * MAX_SHOT_SPEED;
  return { vx: dsin(yaw) * speed, vz: -dcos(yaw) * speed };
}

/** Paredes que se dibujan: el contorno, las zonas elevadas y las paredes del hoyo. */
export function wallSegmentsOf(course) {
  const segs = [];
  // el contorno y las zonas elevadas aparte (tiers), cada una cerrada por paredes
  for (const o of [course.outline, ...(course.tiers ?? []).map((t) => t.poly)]) {
    for (let i = 0; i < o.length; i++) segs.push([o[i], o[(i + 1) % o.length]]);
  }
  return segs.concat(course.walls);
}

/**
 * Todo contra lo que choca la bola: las paredes, la estructura de los loopings (que ya dibuja su carril) y las
 * paredes invisibles (`hitWalls`: la heatbox de las porterías, que ya llevan sus palos y su red en el modelo).
 */
export function segmentsOf(course) {
  return wallSegmentsOf(course).concat(course.hitWalls ?? [], (course.loops ?? []).flatMap(loopWalls));
}

// Con muchas paredes (el circuito de carrera tiene ~480) probar la bola contra todas en cada paso era lo que más CPU
// gastaba (8 bolas x 120 pasos/s x 480 paredes: un móvil Android medio no llegaba y se veían tirones). Con 64 o más
// paredes se indexan en una rejilla de celdas de 4 m (cada pared en las celdas que toca su caja ampliada 1,2 m, de sobra
// para el grosor de la pared más el empuje de un paso) y solo se prueban las de la celda de la bola, en su orden de
// siempre: el resultado es el mismo que con todas, porque las lejanas no tocan. Con menos paredes no cambia nada.
export const WALL_GRID_MIN = 64;
const WALL_GRID_CELL = 4;
const WALL_GRID_PAD = 1.2;
const NO_SEGS = [];
const wallGrids = new WeakMap();
const gridKey = (cx, cz) => cx * 65536 + cz;

function wallGridOf(segs) {
  let grid = wallGrids.get(segs);
  if (grid) return grid;
  grid = new Map();
  for (const seg of segs) {
    const [[ax, az], [bx, bz]] = seg;
    const x0 = Math.floor((Math.min(ax, bx) - WALL_GRID_PAD) / WALL_GRID_CELL), x1 = Math.floor((Math.max(ax, bx) + WALL_GRID_PAD) / WALL_GRID_CELL);
    const z0 = Math.floor((Math.min(az, bz) - WALL_GRID_PAD) / WALL_GRID_CELL), z1 = Math.floor((Math.max(az, bz) + WALL_GRID_PAD) / WALL_GRID_CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = gridKey(cx, cz);
        const list = grid.get(k);
        if (list) list.push(seg);
        else grid.set(k, [seg]);
      }
    }
  }
  wallGrids.set(segs, grid);
  return grid;
}

/** Paredes que pueden tocar una bola en (x, z): todas si son pocas; si no, las de su celda (en su orden). */
export function nearWalls(segs, x, z) {
  if (segs.length < WALL_GRID_MIN) return segs;
  return wallGridOf(segs).get(gridKey(Math.floor(x / WALL_GRID_CELL), Math.floor(z / WALL_GRID_CELL))) ?? NO_SEGS;
}

export function spinnerSegment(sp, t) {
  const a = sp.speed * t;
  const dx = (dcos(a) * sp.len) / 2;
  const dz = (dsin(a) * sp.len) / 2;
  return [[sp.x - dx, sp.z - dz], [sp.x + dx, sp.z + dz]];
}

function closestOnSegment(px, pz, [[ax, az], [bx, bz]]) {
  const vx = bx - ax, vz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
  return [ax + vx * t, az + vz * t];
}

function bounce(ball, nx, nz, overlap, surfVx = 0, surfVz = 0, rest = RESTITUTION) {
  ball.x += nx * overlap;
  ball.z += nz * overlap;
  const rvx = ball.vx - surfVx, rvz = ball.vz - surfVz;
  const vn = rvx * nx + rvz * nz;
  if (vn < 0) {
    ball.vx -= (1 + rest) * vn * nx;
    ball.vz -= (1 + rest) * vn * nz;
    return Math.abs(vn);
  }
  return 0;
}

function collideSegment(ball, seg, surfVx, surfVz, rest, half = WALL_HALF) {
  // el punto más cercano de closestOnSegment, con las mismas cuentas pero sin crear arrays (se llama miles de veces por
  // segundo: el recolector de basura metía tirones en el móvil)
  const a = seg[0], b = seg[1];
  const ax = a[0], az = a[1], vx = b[0] - ax, vz = b[1] - az;
  const u = Math.max(0, Math.min(1, ((ball.x - ax) * vx + (ball.z - az) * vz) / (vx * vx + vz * vz)));
  const cx = ax + vx * u, cz = az + vz * u;
  const dx = ball.x - cx, dz = ball.z - cz;
  const d = hyp(dx, dz);
  const minD = BALL_R + half;
  if (d < minD && d > 1e-6) return bounce(ball, dx / d, dz / d, minD - d, surfVx, surfVz, rest);
  return 0;
}

/** Lo que queda de la aceleración (ax, az) quitando lo que empuja contra los muros que toca la bola. */
function heldAccel(segs, ball, ax, az) {
  for (const seg of nearWalls(segs, ball.x, ball.z)) {
    const a = seg[0], b = seg[1];
    const vx = b[0] - a[0], vz = b[1] - a[1];
    const u = Math.max(0, Math.min(1, ((ball.x - a[0]) * vx + (ball.z - a[1]) * vz) / (vx * vx + vz * vz)));
    const dx = ball.x - (a[0] + vx * u), dz = ball.z - (a[1] + vz * u);
    const d = hyp(dx, dz);
    if (d < 1e-6 || d > BALL_R + WALL_HALF + 0.01) continue;
    const dot = (ax * dx + az * dz) / d;
    if (dot < 0) {
      ax -= (dot * dx) / d;
      az -= (dot * dz) / d;
    }
  }
  return hyp(ax, az);
}

export function moverPos(m, t) {
  const o = dsin(t * m.speed + (m.phase ?? 0)) * m.range;
  const v = dcos(t * m.speed + (m.phase ?? 0)) * m.range * m.speed;
  return m.axis === 'x' ? { x: m.x + o, z: m.z, vx: v, vz: 0 } : { x: m.x, z: m.z + o, vx: 0, vz: v };
}

function collideBox(ball, cx, cz, hw, hd, svx, svz) {
  const px = Math.max(cx - hw, Math.min(ball.x, cx + hw));
  const pz = Math.max(cz - hd, Math.min(ball.z, cz + hd));
  let dx = ball.x - px, dz = ball.z - pz;
  let d = hyp(dx, dz);
  if (d < 1e-6) {
    // centro dentro de la caja: sale por el lado más cercano
    const ox = hw - Math.abs(ball.x - cx), oz = hd - Math.abs(ball.z - cz);
    if (ox < oz) return bounce(ball, Math.sign(ball.x - cx) || 1, 0, ox + BALL_R, svx, svz);
    return bounce(ball, 0, Math.sign(ball.z - cz) || 1, oz + BALL_R, svx, svz);
  }
  if (d < BALL_R) return bounce(ball, dx / d, dz / d, BALL_R - d, svx, svz);
  return 0;
}

const inRect = (r, x, z) => Math.abs(x - r.x) < r.w / 2 && Math.abs(z - r.z) < r.d / 2;
// (bucles simples en lugar de find/some: se llaman en cada paso de cada bola y no deben crear cierres)
/** Punto dentro de un cuadrilátero convexo `poly` ([[x, z] x 4], cualquier sentido de giro; el borde cuenta como dentro). */
const inConvex = (poly, x, z) => {
  let pos = false, neg = false;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[i === poly.length - 1 ? 0 : i + 1];
    const c = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (c > 0) pos = true;
    else if (c < 0) neg = true;
    if (pos && neg) return false;
  }
  return true;
};
// Los aceleradores curvos (modo carrera) llevan `pieces`: cuadriláteros convexos {p, dir, speed} que siguen la pista, cada
// uno con su propia dirección de empuje, y `r`, el radio de un círculo centrado en (x, z) que los contiene (descarte rápido).
// Devuelve el acelerador, o la pieza si lo tiene por piezas (ambos tienen dir y speed).
export function onBoost(course, x, z) {
  const list = course.boosts;
  if (list) {
    for (let i = 0; i < list.length; i++) {
      const b = list[i], ps = b.pieces;
      if (ps) {
        const dx = x - b.x, dz = z - b.z;
        if (dx * dx + dz * dz > b.r * b.r) continue;
        for (let k = 0; k < ps.length; k++) if (inConvex(ps[k].p, x, z)) return ps[k];
      } else if (inRect(b, x, z)) return b;
    }
  }
  return undefined;
}

export function inSand(course, x, z) {
  const list = course.sand;
  for (let i = 0; i < list.length; i++) if (inRect(list[i], x, z)) return true;
  return false;
}

/** Placas de hielo: rectángulos como la arena, pero casi sin rozamiento. */
export function onIce(course, x, z) {
  const list = course.ice;
  if (list) for (let i = 0; i < list.length; i++) if (inRect(list[i], x, z)) return true;
  return false;
}

// cuánto frena el suelo: la arena mucho, el hielo casi nada
const grip = (course, x, z) => (inSand(course, x, z) ? SAND_FACTOR : course.ice && onIce(course, x, z) ? ICE_FACTOR : 1);

/** Pendientes: rectángulos que empujan la bola cuesta abajo (dir) con aceleración accel. */
export function onSlope(course, x, z) {
  const list = course.slopes;
  if (list) for (let i = 0; i < list.length; i++) if (inRect(list[i], x, z)) return list[i];
  return undefined;
}

// Las cuestas no empiezan de golpe: en los bordes (EASE metros) la inclinación
// sube suave, como un césped de verdad. smooth es el smoothstep de 0 a 1.
const EASE = 0.6;
const smooth = (t) => (t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t));
/** Qué parte de la inclinación máxima hay a distancia a del borde de arriba en una cuesta de largo len. */
export function easeFactor(a, len) {
  const e = Math.min(EASE, len / 4);
  return smooth(a / e) * smooth((len - a) / e);
}
const slopeLen = (s) => (s.dir[0] !== 0 ? s.w : s.d);
/** Aceleración de la pendiente en (x, z), ya suavizada en los bordes. */
export function slopeAccel(s, x, z) {
  const len = slopeLen(s);
  const a = (x - s.x) * s.dir[0] + (z - s.z) * s.dir[1] + len / 2;
  return s.accel * easeFactor(a, len);
}

/**
 * Montículos (el volcán): ladera circular entre top y base que echa la bola
 * hacia fuera con accel. Dentro de top (la cima) y fuera de base es llano.
 */
export function onMound(course, x, z) {
  for (const m of course.mounds ?? []) {
    const dx = x - m.x, dz = z - m.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > m.top * m.top && d2 < m.base * m.base) return m;
  }
  return null;
}
/** Aceleración hacia fuera del montículo a distancia d del centro, suavizada al pie y en la cima. */
export const moundAccel = (m, d) => m.accel * easeFactor(m.base - d, m.base - m.top);

/**
 * Molinos: las aspas tapan la puerta (de ancho w, a lo largo de x) cuando una
 * pasa por abajo. Solo usa + - * / y Math.floor para que sea igual en todas partes.
 */
export const BLADE_HALF = 0.3;
const TWO_PI = 6.283185307179586;
export function windmillBlocks(wm, t) {
  const period = TWO_PI / wm.blades;
  const a = wm.speed * t + (wm.phase ?? 0);
  const ph = a - Math.floor(a / period) * period;
  return ph < BLADE_HALF || ph > period - BLADE_HALF;
}
export const WINDMILL_GATE_HALF = 0.08;

// ---------- lava y rampas ----------
//
// La lava son polígonos: la bola que la toca (con el centro dentro) se quema
// y vuelve, parada, al sitio desde el que se golpeó (ball.from). El golpe
// cuenta: esa es la penalización.
// Una rampa es un rectángulo que sube h a lo largo de dir (como una pendiente
// pero hacia arriba). Si la bola pasa por el labio de arriba sale volando con
// el ángulo del labio (lift, la tangente; más empinado que la cuña):
// ball.air = { y, vy } mientras está en el aire, sin rozamiento y por encima
// de la lava y las aspas (las setas solo si va
// más alta que su sombrero). Al caer bota una vez y sigue rodando.

// altura (de la parte de abajo de la bola) a la que pasa por encima de una pared
export const WALL_TOP = 0.36;
const LAND_KEEP = 0.8; // velocidad que conserva al tocar el suelo tras un salto
const HOP_KEEP = 0.3; // el bote: parte de la velocidad vertical que devuelve el suelo
const HOP_MIN = 1.6; // por debajo de esta velocidad de caída ya no bota
// la bola en el aire que choca con una pared baja casi no rebota: cae junto a
// ella en vez de salir disparada hacia atrás (y volver rampa abajo)
const AIR_WALL_RESTITUTION = 0.12;
/** Altura del sombrero de una seta: la bola que vuela más baja choca con ella. */
export const bumperTop = (b) => 0.3 + 0.75 * b.r;
// Árboles (trees): troncos fuera del campo con los que choca la bola que salta
// por encima del contorno. Paran la bola por debajo de su copa (h) y la
// madera devuelve menos que una seta.
const TREE_RESTITUTION = 0.6;

// Tubos 3D (rods): el aro de luz y sus alas del Santuario Celestial. { a: [x, z, h], b: [x, z, h], r }.
// La bola los choca con su esfera (BALL_R + r): rebota en el tubo con su vector completo, no solo en el plano.
const RODS_RESTITUTION = 0.55;

/** Choca la bola en el aire con los tubos (rods): devuelve la altura y la velocidad vertical corregidas. */
function collideRods(course, ball, y, vy) {
  let hit = 0;
  for (const rd of course.rods ?? []) {
    const [ax, az, ay] = rd.a, [bx, bz, by] = rd.b;
    const ex = bx - ax, ez = bz - az, ey = by - ay;
    const L2 = ex * ex + ez * ez + ey * ey;
    const t = L2 ? Math.max(0, Math.min(1, ((ball.x - ax) * ex + (ball.z - az) * ez + (y - ay) * ey) / L2)) : 0;
    const dx = ball.x - (ax + ex * t), dz = ball.z - (az + ez * t), dy = y - (ay + ey * t);
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const minD = BALL_R + rd.r;
    if (d >= minD || d < 1e-6) continue;
    const nx = dx / d, ny = dy / d, nz = dz / d;
    const pen = minD - d;
    ball.x += nx * pen;
    ball.z += nz * pen;
    y += ny * pen;
    const vn = ball.vx * nx + vy * ny + ball.vz * nz;
    if (vn < 0) {
      const k = (1 + RODS_RESTITUTION) * vn;
      ball.vx -= k * nx;
      vy -= k * ny;
      ball.vz -= k * nz;
      hit = Math.max(hit, -vn);
    }
  }
  return { hit, y, vy };
}

/** Choca la bola con los troncos (solo si va más baja que h); el índice del tronco tocado o -1. */
function collideTrees(course, ball, y) {
  const ts = course.trees;
  if (!ts) return { hit: 0, tree: -1 };
  let hit = 0, tree = -1;
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    if (y >= t.h) continue;
    const dx = ball.x - t.x, dz = ball.z - t.z;
    const d = hyp(dx, dz);
    const minD = BALL_R + t.r;
    if (d < minD && d > 1e-6) {
      const h = bounce(ball, dx / d, dz / d, minD - d, 0, 0, TREE_RESTITUTION);
      if (h > 0) tree = i;
      hit = Math.max(hit, h);
    }
  }
  return { hit, tree };
}

/** ¿Está (x, z) dentro del polígono? (regla par-impar, solo + - * /). */
export function insidePoly(poly, x, z) {
  let ok = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ok = !ok;
  }
  return ok;
}

/** La lava en la que está el centro de la bola (o undefined). */
export const inLava = (course, x, z) => (course.lava ?? []).find((l) => insidePoly(l.poly, x, z));
/**
 * Agujeros (pits): polígonos sin suelo. Para la física son como la lava (la
 * bola que cae vuelve parada al sitio del golpe); solo se dibujan distinto.
 */
export const inPit = (course, x, z) => (course.pits ?? []).find((p) => insidePoly(p.poly, x, z));
const hasHazards = (course) => !!(course.lava || course.pits);

export function onRamp(course, x, z) {
  const list = course.ramps;
  if (list) for (let i = 0; i < list.length; i++) if (inRect(list[i], x, z)) return list[i];
  return undefined;
}
const rampLen = (r) => (r.dir[0] !== 0 ? r.w : r.d);
/** Lo recorrido desde el pie de la rampa (0) hasta el labio (su largo). */
export const rampAlong = (r, x, z) => (x - r.x) * r.dir[0] + (z - r.z) * r.dir[1] + rampLen(r) / 2;
/** Altura de la rampa en (x, z) (0 fuera). */
export function rampHeight(course, x, z) {
  const r = onRamp(course, x, z);
  return r ? (r.h * rampAlong(r, x, z)) / rampLen(r) : 0;
}
/** Lo que frena la rampa al subirla: g · inclinación. */
export const rampAccel = (r) => (GRAVITY * r.h) / rampLen(r);

/** ¿Ha pasado la bola (de p a ball) por el labio de una rampa hacia delante? */
function rampLaunch(course, ball, px, pz) {
  const ramps = course.ramps ?? [];
  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    const len = rampLen(r);
    const lat = (px - r.x) * r.dir[1] - (pz - r.z) * r.dir[0];
    const across = r.dir[0] !== 0 ? r.d : r.w;
    if (lat > across / 2 || lat < -across / 2) continue;
    const u = ball.vx * r.dir[0] + ball.vz * r.dir[1];
    if (u > 0 && rampAlong(r, px, pz) < len && rampAlong(r, ball.x, ball.z) >= len) {
      // el labio levanta la bola con la pendiente lift (tangente del ángulo de salida)
      const lift = r.lift ?? r.h / len;
      const k = 1 / Math.sqrt(1 + lift * lift);
      // maxV: rampa que frena (barro, tablas); el salto no pasa de cierto largo
      const v = Math.sqrt(ball.vx * ball.vx + ball.vz * ball.vz) * k;
      const cap = r.maxV && v > r.maxV ? r.maxV / v : 1;
      ball.vx *= k * cap;
      ball.vz *= k * cap;
      return { y: r.h, vy: u * lift * k * cap, ramp: i };
    }
  }
  return null;
}

/**
 * Cara de atrás de las rampas: el labio visto desde detrás es una pared vertical de h. La bola que llega por detrás
 * (su centro venía del otro lado del labio) choca como contra una pared y no entra en la cuña. Solo la cara de atrás:
 * los lados ya llevan sus paredes (courses.js, ramp) y por el pie se entra. En el aire solo choca si va más baja que
 * la rampa (y < h); por encima la salta. El salto hacia delante (rampLaunch) no pasa por aquí.
 */
function rampBack(course, ball, px, pz, y = 0) {
  let hit = 0;
  const ramps = course.ramps ?? [];
  for (let i = 0; i < ramps.length; i++) {
    const r = ramps[i];
    if (y >= r.h) continue;
    const len = rampLen(r);
    if (rampAlong(r, px, pz) < len) continue; // venía por la cubierta o por el pie
    const lat = (ball.x - r.x) * r.dir[1] - (ball.z - r.z) * r.dir[0];
    const across = r.dir[0] !== 0 ? r.d : r.w;
    if (lat > across / 2 || lat < -across / 2) continue; // por fuera: lo cubren las paredes laterales y sus extremos
    const pen = len + BALL_R - rampAlong(r, ball.x, ball.z);
    if (pen > 0) hit = Math.max(hit, bounce(ball, r.dir[0], r.dir[1], pen));
  }
  return hit;
}

/** La bola cae en la lava: vuelve parada al sitio del golpe. */
function burn(course, ball) {
  const at = [ball.x, ball.z];
  const [x, z] = ball.from ?? course.tee;
  Object.assign(ball, { x, z, vx: 0, vz: 0, air: null, from: null, ride: null });
  return at;
}

// ---------- relieve de verdad, agua que arrastra, viento, balsas y anillos (El Valle de los Molinos Perdidos) ----------
//
// Todo es opcional y solo actúa en los hoyos que lo traen: los demás no cambian.
//
// course.path: el relieve sale de unas líneas centrales con altura. { lines: [{ pts: [[x, z, h, bank, w], ...] }] }:
// h es la altura del césped en el eje, bank cuánto sube por metro hacia la izquierda del sentido de la línea (peralte)
// y w el medio ancho del tramo. La altura de un punto es la de la línea más cercana (en medios anchos, w), así dos
// tramos juntos de anchos distintos no se roban el relieve. La bola nota la cuesta de verdad: g · pendiente, a lo
// largo y a lo ancho (en una curva peraltada el peralte la empuja hacia dentro). Lo mismo dibuja terrain.js.
const PATH_CELL = 4;
const PATH_PAD = 4.5;
const pathIndex = new WeakMap();

function pathSegs(path) {
  let idx = pathIndex.get(path);
  if (idx) return idx;
  const segs = [];
  for (const line of path.lines) {
    const p = line.pts;
    const grip = line.grip ?? 1;
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[i], b = p[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const L = Math.sqrt(dx * dx + dz * dz);
      if (L < 1e-9) continue;
      // first/last: los extremos de la línea (pasado el final, el suelo no sigue bajando)
      segs.push({ a, b, dx, dz, L, tx: dx / L, tz: dz / L, grip, first: i === 0, last: i + 2 === p.length });
    }
  }
  const grid = new Map();
  for (const s of segs) {
    const x0 = Math.floor((Math.min(s.a[0], s.b[0]) - PATH_PAD) / PATH_CELL), x1 = Math.floor((Math.max(s.a[0], s.b[0]) + PATH_PAD) / PATH_CELL);
    const z0 = Math.floor((Math.min(s.a[1], s.b[1]) - PATH_PAD) / PATH_CELL), z1 = Math.floor((Math.max(s.a[1], s.b[1]) + PATH_PAD) / PATH_CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = gridKey(cx, cz);
        const list = grid.get(k);
        if (list) list.push(s);
        else grid.set(k, [s]);
      }
    }
  }
  idx = { segs, grid };
  pathIndex.set(path, idx);
  return idx;
}

/**
 * Relieve en (x, z): { h, gx, gz, grip } (altura, pendiente: lo que sube por metro hacia +x y hacia +z, y el agarre del
 * suelo de esa línea: 1 el césped; menos, los toboganes de piedra pulida, que casi no frenan). Determinista: solo
 * + - * / y Math.sqrt, y siempre las mismas líneas candidatas en el mismo orden.
 */
export function pathAt(path, x, z) {
  const idx = pathSegs(path);
  const near = idx.grid.get(gridKey(Math.floor(x / PATH_CELL), Math.floor(z / PATH_CELL))) ?? idx.segs;
  let best = null, bestScore = Infinity, bu = 0;
  for (let i = 0; i < near.length; i++) {
    const s = near[i];
    const u = Math.max(0, Math.min(1, ((x - s.a[0]) * s.dx + (z - s.a[1]) * s.dz) / (s.L * s.L)));
    const cx = s.a[0] + s.dx * u, cz = s.a[1] + s.dz * u;
    const ex = x - cx, ez = z - cz;
    const w = s.a[4] + (s.b[4] - s.a[4]) * u;
    const score = Math.sqrt(ex * ex + ez * ez) / w;
    if (score < bestScore) { bestScore = score; best = s; bu = u; }
  }
  if (!best) return { h: 0, gx: 0, gz: 0, grip: 1 };
  const s = best, a = s.a, b = s.b;
  // a la izquierda del sentido de la línea: (tz, -tx) con -z hacia delante
  const lat = (x - a[0]) * s.tz - (z - a[1]) * s.tx;
  const bank = a[3] + (b[3] - a[3]) * bu;
  const h = a[2] + (b[2] - a[2]) * bu + bank * lat;
  // la pendiente del tramo también fuera de sus extremos (en la cara de fuera de una curva manda el vértice), salvo
  // pasado el principio o el final de la línea: ahí es llano (si no, empujaría la bola contra el muro del fondo)
  const along = (bu === 0 && s.first) || (bu === 1 && s.last) ? 0 : (b[2] - a[2]) / s.L;
  return { h, gx: along * s.tx + bank * s.tz, gz: along * s.tz - bank * s.tx, grip: s.grip };
}

/** La cuesta del relieve en (x, z): la aceleración que nota la bola (cuesta abajo), su tamaño y el agarre del suelo. */
export function pathAccel(path, x, z) {
  const { gx, gz, grip } = pathAt(path, x, z);
  const k = -GRAVITY / Math.sqrt(1 + gx * gx + gz * gz);
  const ax = gx * k, az = gz * k;
  return { ax, az, a: Math.sqrt(ax * ax + az * az), grip };
}

// Zonas: un cuadrilátero convexo (p) o un círculo (x, z, r)
const inZone = (zn, x, z) => (zn.p ? inConvex(zn.p, x, z) : (x - zn.x) * (x - zn.x) + (z - zn.z) * (z - zn.z) < zn.r * zn.r);

// course.currents: agua poco honda que arrastra la bola. { p | x,z,r, flow: [vx, vz], pull, swirl?, out? }: la
// velocidad de la bola tiende a la del agua (flow) con fuerza pull (1/s). Con swirl es un remolino: el agua gira
// alrededor del centro a swirl m/s y empuja hacia fuera a out m/s (nunca atrapa). flow [0, 0] es agua quieta: frena
// mucho y deja parar la bola.
export function currentAt(course, x, z) {
  const list = course.currents;
  if (list) for (let i = 0; i < list.length; i++) if (inZone(list[i], x, z)) return list[i];
  return undefined;
}
/** Velocidad del agua en (x, z) dentro de la corriente c. */
export function flowOf(c, x, z) {
  if (!c.swirl) return c.flow;
  const dx = x - c.x, dz = z - c.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d < 1e-6) return [0, 0];
  const f = d / c.r; // el borde gira más que el ojo, como un remolino de río
  return [(-dz / d) * c.swirl * f + (dx / d) * (c.out ?? 0.4), (dx / d) * c.swirl * f + (dz / d) * (c.out ?? 0.4)];
}

// course.winds: viento que sopla por zonas. { p, dir: [x, z] (unitario), a (m/s²), gust: { a, period, phase, on } }:
// la ráfaga sube y baja suave (seno al cuadrado) durante la fracción on de cada periodo; es predecible: sale del reloj
// compartido del hoyo (t), igual para todos. En el aire empuja entero; en el suelo solo WIND_GROUND y solo a la bola
// que rueda deprisa, así nunca impide que se pare donde se tira.
const WIND_GROUND = 0.12;
const WIND_GROUND_MIN = 0.6;
export function windStrength(w, t) {
  const g = w.gust;
  if (!g) return w.a;
  const ph = (t + (g.phase ?? 0)) / g.period;
  const f = ph - Math.floor(ph);
  const on = g.on ?? 0.4;
  if (f >= on) return w.a;
  const s = dsin((HALF_TURN_RAD * f) / on);
  return w.a + g.a * s * s;
}
const HALF_TURN_RAD = 3.141592653589793;
export function windAt(course, x, z, t) {
  const list = course.winds;
  if (!list) return null;
  let ax = 0, az = 0, any = false;
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (!inZone(w, x, z)) continue;
    const s = windStrength(w, t);
    ax += w.dir[0] * s;
    az += w.dir[1] * s;
    any = true;
  }
  return any ? { ax, az } : null;
}

// course.updrafts: corrientes de aire que suben (x, z, r, lift en m/s²): la bola que vuela por encima cae mucho más
// despacio y llega más lejos. A la que rueda no le hacen nada (suelen estar sobre el vacío).
export function updraftAt(course, x, z) {
  const list = course.updrafts;
  if (list) for (let i = 0; i < list.length; i++) if (inZone(list[i], x, z)) return list[i];
  return undefined;
}

// course.platforms: balsas que van y vienen sobre un hueco (como los bloques: { x, z, w, d, axis, range, speed, phase }).
// Sobre ellas no se cae al vacío: la bola que está encima viaja con la balsa (ball.ride) y, al pisar tierra, se queda
// con la velocidad de la balsa. En sus extremos la balsa tapa del todo el muelle, así nunca deja la bola en el aire.
export function platformAt(course, x, z, t) {
  const list = course.platforms;
  if (list) {
    for (let i = 0; i < list.length; i++) {
      const m = list[i], p = moverPos(m, t);
      if (Math.abs(x - p.x) < m.w / 2 && Math.abs(z - p.z) < m.d / 2) return i;
    }
  }
  return -1;
}

// course.rings: anillos de piedra que giran con aberturas. { x, z, r, speed (rad/s), n, gaps: [[desde, hasta], ...] }:
// n tramos de muro alrededor del centro; faltan los que caen en una abertura (ángulos en radianes, en el sistema del
// anillo, antes de girar). Las esquinas van precalculadas con dsin/dcos.
const ringCache = new WeakMap();
function ringLocal(rg) {
  let c = ringCache.get(rg);
  if (c) return c;
  const pts = [], solid = [];
  const TWO = 6.283185307179586;
  for (let k = 0; k <= rg.n; k++) pts.push([dcos((TWO * k) / rg.n) * rg.r, dsin((TWO * k) / rg.n) * rg.r]);
  for (let k = 0; k < rg.n; k++) {
    const mid = (TWO * (k + 0.5)) / rg.n;
    solid.push(!(rg.gaps ?? []).some(([a, b]) => mid >= a && mid <= b));
  }
  c = { pts, solid };
  ringCache.set(rg, c);
  return c;
}
/** Tramos de muro del anillo en el tiempo t (para la física y para dibujarlo). */
export function ringSegments(rg, t) {
  const { pts, solid } = ringLocal(rg);
  const a = rg.speed * t + (rg.phase ?? 0);
  const ca = dcos(a), sa = dsin(a);
  const out = [];
  for (let k = 0; k < rg.n; k++) {
    if (!solid[k]) continue;
    const p = pts[k], q = pts[k + 1];
    out.push([[rg.x + p[0] * ca - p[1] * sa, rg.z + p[0] * sa + p[1] * ca], [rg.x + q[0] * ca - q[1] * sa, rg.z + q[0] * sa + q[1] * ca]]);
  }
  return out;
}
const RING_HALF = 0.12;
function collideRings(course, ball, t, rest = RESTITUTION) {
  let hit = 0;
  for (const rg of course.rings) {
    const dx = ball.x - rg.x, dz = ball.z - rg.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < rg.r - 0.6 || d > rg.r + 0.6) continue;
    for (const seg of ringSegments(rg, t)) {
      // velocidad de la piedra en el punto de contacto (gira con el anillo)
      const svx = -rg.speed * (ball.z - rg.z), svz = rg.speed * (ball.x - rg.x);
      hit = Math.max(hit, collideSegment(ball, seg, svx, svz, rest, RING_HALF));
    }
  }
  return hit;
}

/**
 * Un paso en el aire: vuelo parabólico. Las paredes solo paran la bola si va
 * más baja que su remate (WALL_TOP); por encima las salta, y si cae fuera
 * del campo vuelve al sitio del golpe, como en el agua.
 */
function airStep(course, segs, ball, dt, t = 0) {
  const a = ball.air;
  let vy = a.vy - GRAVITY * dt;
  // corriente de aire que sube: la bola cae más despacio (no sube más de lo que salió)
  const up = course.updrafts ? updraftAt(course, ball.x, ball.z) : undefined;
  if (up) vy += up.lift * dt;
  // el viento empuja entera a la bola que vuela
  const wind = course.winds ? windAt(course, ball.x, ball.z, t) : null;
  if (wind) {
    ball.vx += wind.ax * dt;
    ball.vz += wind.az * dt;
  }
  let y = a.y + vy * dt;
  const px = ball.x, pz = ball.z;
  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;
  let hit = 0;
  if (y < WALL_TOP) for (const seg of nearWalls(segs, ball.x, ball.z)) hit = Math.max(hit, collideSegment(ball, seg, 0, 0, AIR_WALL_RESTITUTION));
  if (course.rings && y < WALL_TOP) hit = Math.max(hit, collideRings(course, ball, t, AIR_WALL_RESTITUTION));
  if (course.ramps) hit = Math.max(hit, rampBack(course, ball, px, pz, Math.max(0, y)));
  // las setas también paran la bola que vuela más baja que su sombrero
  let bumper = -1;
  const bs = course.bumpers ?? [];
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i];
    if (y >= bumperTop(b)) continue;
    const dx = ball.x - b.x, dz = ball.z - b.z;
    const d = hyp(dx, dz);
    const minD = BALL_R + b.r;
    if (d < minD && d > 1e-6) {
      const h = bounce(ball, dx / d, dz / d, minD - d);
      if (h > 0) bumper = i;
      hit = Math.max(hit, h);
    }
  }
  const tr = collideTrees(course, ball, y);
  hit = Math.max(hit, tr.hit);
  // aros y alas (rods): tubos en 3D; la bola que los toca en el aire rebota en cualquier dirección
  const rd = collideRods(course, ball, y, vy);
  y = rd.y;
  vy = rd.vy;
  hit = Math.max(hit, rd.hit);
  const out = { sunk: false, hit, bumper, portal: -1, air: true, landed: false, tree: tr.tree };
  if (y > 0) {
    // lx, lz: de dónde salió el salto (solo para dibujarla sobre un terreno a niveles: no cambia la física)
    ball.air = { y, vy, lx: a.lx, lz: a.lz };
    return out;
  }
  // toca el suelo: si cae en lava se quema; si no, bota o se queda rodando
  out.landed = true;
  out.impact = -vy;
  if (!insidePoly(course.outline, ball.x, ball.z)) {
    out.outside = true;
    out.lava = burn(course, ball);
    return out;
  }
  // sobre una balsa no hay vacío: cae en ella
  const pit = inPit(course, ball.x, ball.z) && !(course.platforms && platformAt(course, ball.x, ball.z, t) >= 0);
  const lava = pit ? null : inLava(course, ball.x, ball.z);
  if (pit || lava) {
    out.pit = !!pit;
    out.water = !!lava?.water;
    out.lava = burn(course, ball);
    return out;
  }
  ball.vx *= LAND_KEEP;
  ball.vz *= LAND_KEEP;
  ball.air = -vy > HOP_MIN ? { y: 0, vy: -vy * HOP_KEEP, lx: ball.x, lz: ball.z } : null;
  return out;
}

// ---------- loopings y tubos: tramos en los que la bola va por un carril ----------
//
// Mientras la bola va por un carril lleva ball.track = { kind, i, s, u, lat }:
// s es lo recorrido por el carril, u la velocidad a lo largo de él y lat la
// posición lateral. ball.x/z siguen la proyección en el suelo para la cámara.
// El objeto track se sustituye en cada paso (nunca se modifica), así una copia
// de la bola ({ ...ball }) no comparte estado con la original.

export const GRAVITY = 9.8;
const LOOP_SAMPLES = 160;
const PAD_SAMPLES = 8;
const TUBE_SAMPLES = 64;
const TUBE_MIN_SPEED = 4;
const TRACK_DRAG = 0.3; // el carril es liso: frena menos que el césped
// al caerse dentro de la vuelta: velocidad que conserva al tocar el carril,
// rozamiento hasta la boca y velocidad mínima para que siempre salga
const FELL_KEEP = 0.3;
const FELL_DRAG = 1.2;
const FELL_MIN_SPEED = 0.9;
const FLY_MAX_TIME = 2;
const TRACK_MIN_SPEED = 0.4;
const FLY_KEEP_ALONG = 0.35;
const HALF_TURN = 3.141592653589793;
const tables = new WeakMap();
// El carril del looping va en espiral: entra por delante a la derecha (lado
// +LOOP_LANE del eje lateral), da la vuelta y sale por detrás a la izquierda.
// Solo entra la bola que llega centrada en el carril de entrada; el resto
// choca con los bordillos o con la parte baja del carril de salida.
export const LOOP_LANE = 0.36; // del eje del looping al centro de cada carril
export const LOOP_LANE_HALF = 0.33; // media anchura del carril con sus bordillos
export const LOOP_PAD = 0.9; // tramo recto en el suelo antes y después de la vuelta
export const LOOP_CAPTURE = LOOP_LANE_HALF - BALL_R; // la bola cabe entre los bordillos
const LOOP_GUARD = 0.3; // dónde choca, delante y detrás del centro, la bola que va por fuera

/**
 * Perfil del looping: un tramo recto de LOOP_PAD, un anillo vertical de radio
 * radius que apoya en el suelo en el centro del looping (la bola entra por
 * abajo, da la vuelta por dentro y sale por el mismo punto hacia delante) y
 * otro tramo recto de LOOP_PAD. along se mide desde la boca de entrada.
 * Muestras { s, along, y, th, kap, ny }:
 * s = longitud de carril, kap la curvatura y ny la componente vertical de la
 * normal hacia dentro de la vuelta.
 */
export function loopTable(loop) {
  let t = tables.get(loop);
  if (t) return t;
  const R = loop.radius, pad = LOOP_PAD;
  const pts = [];
  let s = 0;
  const push = (along, y, th, kap, ny) => {
    const o = pts[pts.length - 1];
    if (o) s += hyp(along - o.along, y - o.y);
    pts.push({ s, along, y, th, kap, ny });
  };
  for (let j = 0; j < PAD_SAMPLES; j++) push((pad * j) / PAD_SAMPLES, 0, 0, 0, 1);
  for (let j = 0; j <= LOOP_SAMPLES; j++) {
    const th = (TWO_PI * j) / LOOP_SAMPLES;
    const c = dcos(th);
    push(pad + R * dsin(th), R * (1 - c), th, 1 / R, c);
  }
  for (let j = 1; j <= PAD_SAMPLES; j++) push(pad + (pad * j) / PAD_SAMPLES, 0, TWO_PI, 0, 1);
  t = { pts, length: s };
  tables.set(loop, t);
  return t;
}

/**
 * Recorrido de un tubo: baja por la boca, sube por el aire y cae en b saliendo
 * hacia out. Curva de Bézier cúbica muestreada; muestras { s, x, y, z }.
 */
export function tubeTable(p) {
  let t = tables.get(p);
  if (t) return t;
  const [ax, az] = p.a, [bx, bz] = p.b, [ox, oz] = p.out;
  const dx = bx - ax, dz = bz - az;
  const H = 1.2 + hyp(dx, dz) * 0.12;
  // los tubos de caída (drop: altura de la boca) cruzan la roca casi en llano y
  // bajan por un tobogán hasta b
  const c = p.drop
    ? [
        [ax, p.drop - 0.3, az],
        [ax + dx * 0.55, p.drop + 0.1, az + dz * 0.55],
        [bx - ox * 1.4, 0.15, bz - oz * 1.4],
        [bx, BALL_R, bz],
      ]
    : [
        [ax, -0.35, az],
        [ax, H * 1.4, az],
        [bx - ox * 1.6, H * 1.4, bz - oz * 1.6],
        [bx, BALL_R, bz],
      ];
  const pts = [];
  let s = 0;
  for (let k = 0; k <= TUBE_SAMPLES; k++) {
    const u = k / TUBE_SAMPLES, v = 1 - u;
    const w0 = v * v * v, w1 = 3 * v * v * u, w2 = 3 * v * u * u, w3 = u * u * u;
    const q = [0, 1, 2].map((j) => w0 * c[0][j] + w1 * c[1][j] + w2 * c[2][j] + w3 * c[3][j]);
    if (k > 0) {
      const o = pts[k - 1];
      s += Math.sqrt((q[0] - o.x) * (q[0] - o.x) + (q[1] - o.y) * (q[1] - o.y) + (q[2] - o.z) * (q[2] - o.z));
    }
    pts.push({ s, x: q[0], y: q[1], z: q[2] });
  }
  t = { pts, length: s };
  tables.set(p, t);
  return t;
}

/** Muestra del carril en s (interpolada entre las dos más cercanas). */
export function sampleAt(table, s) {
  const pts = table.pts;
  let lo = 0, hi = pts.length - 1;
  if (s <= 0) return { ...pts[0], k: 0, f: 0 };
  if (s >= table.length) return { ...pts[hi], k: hi - 1, f: 1 };
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = pts[lo], b = pts[hi];
  const f = (s - a.s) / (b.s - a.s);
  const out = { k: lo, f };
  for (const key in a) out[key] = a[key] + (b[key] - a[key]) * f;
  return out;
}

// eje lateral del looping: dir girado 90°
const loopSide = (l) => [-l.dir[1], l.dir[0]];
/** Boca de entrada del looping (donde empieza el carril, en el suelo). */
const loopEntry = (l) => [l.x - l.dir[0] * LOOP_PAD, l.z - l.dir[1] * LOOP_PAD];

/**
 * Paredes de la estructura del looping, para la bola que no va por el carril:
 * los bordillos de los dos tramos rectos y, junto al centro, la parte baja del
 * carril de salida (por delante) y la del de entrada (por detrás).
 */
export function loopWalls(l) {
  const [sx, sz] = loopSide(l), [dx, dz] = l.dir;
  const p = (a, b) => [l.x + dx * a + sx * b, l.z + dz * a + sz * b];
  // las paredes tienen grosor (WALL_HALF): su eje queda por fuera del bordillo
  const inner = LOOP_LANE - LOOP_LANE_HALF - WALL_HALF, outer = LOOP_LANE + LOOP_LANE_HALF + WALL_HALF, side = l.w / 2;
  return [
    [p(-LOOP_PAD, inner), p(-LOOP_GUARD, inner)],
    [p(-LOOP_PAD, outer), p(-LOOP_GUARD, outer)],
    [p(-LOOP_GUARD, -side), p(-LOOP_GUARD, inner)],
    [p(LOOP_GUARD, -inner), p(LOOP_PAD, -inner)],
    [p(LOOP_GUARD, -outer), p(LOOP_PAD, -outer)],
    [p(LOOP_GUARD, -inner), p(LOOP_GUARD, side)],
  ];
}

/**
 * ¿Ha cruzado la bola (de p a ball) la boca de un looping centrada en su
 * carril? Devuelve el carril nuevo (lat: desvío respecto al centro del carril) o null.
 */
function enterLoop(course, ball, px, pz) {
  const loops = course.loops ?? [];
  for (let i = 0; i < loops.length; i++) {
    const l = loops[i];
    const [ex, ez] = loopEntry(l), [sx, sz] = loopSide(l);
    const off = (ball.x - ex) * sx + (ball.z - ez) * sz;
    const before = (px - ex) * l.dir[0] + (pz - ez) * l.dir[1];
    const after = (ball.x - ex) * l.dir[0] + (ball.z - ez) * l.dir[1];
    const u = ball.vx * l.dir[0] + ball.vz * l.dir[1];
    const len = loopTable(l).length, end = 2 * LOOP_PAD;
    // por la entrada (a la derecha) hacia delante o por la salida (a la izquierda) marcha atrás
    const inLat = off - LOOP_LANE, outLat = off + LOOP_LANE;
    if (before < 0 && after >= 0 && u > 0 && Math.abs(inLat) <= LOOP_CAPTURE) return { kind: 'loop', i, s: after, u, lat: inLat, from: 1 };
    if (before > end && after <= end && u < 0 && Math.abs(outLat) <= LOOP_CAPTURE) return { kind: 'loop', i, s: len - (end - after), u, lat: outLat, from: -1 };
  }
  return null;
}

/** Desvío lateral del carril respecto al eje del looping: +LOOP_LANE al entrar, −LOOP_LANE al salir. */
const loopLaneOffset = (th) => LOOP_LANE * dcos(th / 2);

/** Coloca ball.x/z/vx/vz según el carril (proyección en el suelo). */
function placeOnTrack(course, ball, loop) {
  const tr = ball.track;
  if (tr.kind === 'loop') {
    const l = loop ?? course.loops[tr.i];
    const q = tr.fly ? null : sampleAt(loopTable(l), tr.s);
    const along = q ? q.along : tr.fly.a, lat = tr.lat + (q ? loopLaneOffset(q.th) : 0);
    const [ex, ez] = loopEntry(l), [sx, sz] = loopSide(l);
    ball.x = ex + l.dir[0] * along + sx * lat;
    ball.z = ez + l.dir[1] * along + sz * lat;
    const u = tr.fly ? tr.fly.va : tr.u;
    ball.vx = l.dir[0] * u;
    ball.vz = l.dir[1] * u;
  } else {
    const q = sampleAt(tubeTable(course.portals[tr.i]), tr.s);
    const p = course.portals[tr.i];
    ball.x = q.x;
    ball.z = q.z;
    ball.vx = p.out[0] * tr.u;
    ball.vz = p.out[1] * tr.u;
  }
}

/**
 * Un paso por el carril. En el looping manda la gravedad: si en la mitad de
 * arriba la bola va más despacio de lo que pide la vuelta, se cae y vuelve
 * hacia atrás. En el tubo va a velocidad constante. Devuelve 'exit' al salir.
 */
function trackStep(course, ball, dt) {
  const tr = ball.track;
  if (tr.kind === 'tube') {
    const p = course.portals[tr.i];
    const table = tubeTable(p);
    let v = Math.max(tr.u, TUBE_MIN_SPEED);
    if (p.drop) {
      // al caer gana velocidad: v² = u² + 2·g·(lo que ha bajado desde la boca)
      const fall = table.pts[0].y - sampleAt(table, tr.s).y;
      if (fall > 0) v = Math.sqrt(v * v + 2 * GRAVITY * fall);
    }
    const s = tr.s + v * dt;
    if (s >= table.length) {
      // el tobogán suelta la bola siempre igual (exit) para que se sepa dónde para
      const out = p.exit ?? tr.u;
      ball.track = null;
      ball.x = p.b[0] + p.out[0] * 0.01;
      ball.z = p.b[1] + p.out[1] * 0.01;
      ball.vx = p.out[0] * out;
      ball.vz = p.out[1] * out;
      return 'exit';
    }
    ball.track = { ...tr, s };
    placeOnTrack(course, ball);
    return null;
  }
  const l = course.loops[tr.i];
  const table = loopTable(l);
  if (tr.fly) return flyStep(l, table, ball, dt);
  const q = sampleAt(table, tr.s);
  const a = table.pts[q.k], b = table.pts[q.k + 1];
  const grade = (b.y - a.y) / (b.s - a.s); // seno de la inclinación del carril
  let u = tr.u - GRAVITY * grade * dt;
  // rozamiento proporcional a la velocidad: nunca deja la bola quieta en el carril
  u -= (tr.fell ? FELL_DRAG : TRACK_DRAG) * u * dt;
  // después de caerse siempre vuelve por donde entró, y nunca se queda quieta
  if (tr.fell && u * tr.from > -FELL_MIN_SPEED) u = -tr.from * FELL_MIN_SPEED;
  // en los tramos rectos tampoco se queda parada: sigue hacia donde iba
  else if (grade === 0 && u < TRACK_MIN_SPEED && u > -TRACK_MIN_SPEED) u = (u > 0 || (u === 0 && tr.from > 0) ? 1 : -1) * TRACK_MIN_SPEED;
  // arriba el carril solo sujeta la bola si va rápida: si la gravedad tira hacia
  // dentro de la vuelta más de lo que pide la curva (u²·kap < −g·ny), se despega
  if (!tr.fell && q.ny < 0 && u * tr.from > 0 && u * u * q.kap + GRAVITY * q.ny < 0) {
    // cae casi en vertical: lo que avanzaba a lo largo del looping se pierde
    const ta = b.along - a.along, ty = b.y - a.y, tl = hyp(ta, ty);
    ball.track = { ...tr, u, fell: true, fly: { a: q.along, y: q.y, va: (FLY_KEEP_ALONG * u * ta) / tl, vy: (u * ty) / tl, t: 0, k0: q.k } };
    placeOnTrack(course, ball);
    return null;
  }
  const s = tr.s + u * dt;
  if (s >= table.length || s <= 0) return leaveLoop(l, ball, s >= table.length, tr.lat, u);
  ball.track = { ...tr, s, u };
  placeOnTrack(course, ball);
  return null;
}

/** Sale del looping al suelo por la salida (forward) o por la entrada. */
function leaveLoop(l, ball, forward, lat, u) {
  const [ex, ez] = loopEntry(l), [sx, sz] = loopSide(l);
  const along = forward ? 2 * LOOP_PAD + 0.001 : -0.001;
  const side = lat + (forward ? -LOOP_LANE : LOOP_LANE);
  ball.track = null;
  ball.x = ex + l.dir[0] * along + sx * side;
  ball.z = ez + l.dir[1] * along + sz * side;
  ball.vx = l.dir[0] * u;
  ball.vz = l.dir[1] * u;
  return 'exit';
}

/**
 * La bola despegada vuela dentro de la vuelta (tiro parabólico en el plano del
 * looping) hasta que vuelve a tocar el carril. Al caer pierde casi toda la
 * velocidad y sigue por el carril hacia la boca por la que entró.
 */
function flyStep(l, table, ball, dt) {
  const tr = ball.track, f = tr.fly;
  const vy = f.vy - GRAVITY * dt;
  const na = f.a + f.va * dt, ny = f.y + vy * dt;
  const pts = table.pts;
  let hit = -1, hitF = 0, best = 2;
  for (let k = 0; k < pts.length - 1; k++) {
    const p = pts[k], q = pts[k + 1];
    // solo cae en la mitad por la que entró (así siempre vuelve por esa boca),
    // y al despegarse no choca con el carril que acaba de dejar
    if ((tr.from > 0 ? p.th > HALF_TURN : q.th < HALF_TURN) || (f.t < 0.1 && k > f.k0 - 4 && k < f.k0 + 4)) continue;
    const ta = q.along - p.along, ty = q.y - p.y;
    // solo cuenta si la bola va hacia el carril (contra la normal hacia dentro)
    if (-ty * f.va + ta * vy >= 0) continue;
    // corte del vuelo (f → n) con el tramo (p → q)
    const da = na - f.a, dy = ny - f.y;
    const den = da * ty - dy * ta;
    if (den === 0) continue;
    const wa = p.along - f.a, wy = p.y - f.y;
    const tt = (wa * ty - wy * ta) / den; // a lo largo del vuelo
    const ss = (wa * dy - wy * da) / den; // a lo largo del tramo
    if (tt >= 0 && tt <= 1 && ss >= 0 && ss <= 1 && tt < best) {
      best = tt;
      hit = k;
      hitF = ss;
    }
  }
  if (hit >= 0) {
    const p = pts[hit], q = pts[hit + 1];
    const ta = q.along - p.along, ty = q.y - p.y, tl = hyp(ta, ty);
    const ut = (f.va * ta + vy * ty) / tl;
    const s = p.s + (q.s - p.s) * hitF;
    ball.track = { ...tr, s, u: ut * FELL_KEEP, fly: null };
    placeOnTrack(null, ball, l);
    return null;
  }
  if (f.t > FLY_MAX_TIME) return leaveLoop(l, ball, tr.from < 0, tr.lat, -tr.from * FELL_MIN_SPEED);
  ball.track = { ...tr, fly: { a: na, y: ny, va: f.va, vy, t: f.t + dt } };
  placeOnTrack(null, ball, l);
  return null;
}

/**
 * Portales de un solo sentido: la bola que entra en a sale por b con la misma
 * velocidad. Los tubos (portales con out) llevan la bola por dentro hasta b y
 * la sueltan hacia out.
 */
export function portalAt(course, x, z) {
  const ps = course.portals ?? [];
  for (let i = 0; i < ps.length; i++) {
    const dx = x - ps[i].a[0], dz = z - ps[i].a[1];
    if (dx * dx + dz * dz < ps[i].r * ps[i].r) return i;
  }
  return -1;
}

/**
 * Avanza la simulación dt segundos. Devuelve { sunk, hit, bumper, portal }: hit
 * es la velocidad del choque más fuerte, bumper el índice de la seta golpeada
 * y portal el del portal cruzado (o -1).
 */
export function step(course, segs, ball, t, dt) {
  let hit = 0;
  let bumper = -1;
  let portal = -1;
  // de dónde sale el golpe: allí vuelve la bola si cae en la lava
  if (!ball.from && hasHazards(course) && (ball.vx !== 0 || ball.vz !== 0)) ball.from = [ball.x, ball.z];
  if (ball.air) return airStep(course, segs, ball, dt, t);
  if (ball.track) {
    const ev = trackStep(course, ball, dt);
    return { sunk: false, hit, bumper, portal, track: ball.track?.kind ?? null, trackExit: ev === 'exit' };
  }
  const speed = hyp(ball.vx, ball.vz);
  // relieve de verdad (course.path): cuesta, peralte y agarre del suelo donde está la bola
  const pa = course.path ? pathAccel(course.path, ball.x, ball.z) : null;
  const surf = pa ? grip(course, ball.x, ball.z) * pa.grip : 0;
  if (speed > 0) {
    const g = pa ? surf : grip(course, ball.x, ball.z);
    const newSpeed = Math.max(0, speed - (ROLL_DECEL * g + ROLL_DRAG * g * speed) * dt);
    const k = newSpeed / speed;
    ball.vx *= k;
    ball.vz *= k;
  }
  // agua poco honda: la bola va tomando la velocidad del agua
  const cur = course.currents ? currentAt(course, ball.x, ball.z) : undefined;
  if (cur) {
    const f = flowOf(cur, ball.x, ball.z);
    const k = Math.min(1, cur.pull * dt);
    ball.vx += (f[0] - ball.vx) * k;
    ball.vz += (f[1] - ball.vz) * k;
  }
  // el viento, en el suelo, solo se nota en la bola que rueda deprisa (nunca impide que se pare)
  if (course.winds && speed > WIND_GROUND_MIN) {
    const w = windAt(course, ball.x, ball.z, t);
    if (w) {
      ball.vx += w.ax * WIND_GROUND * dt;
      ball.vz += w.az * WIND_GROUND * dt;
    }
  }
  const boost = onBoost(course, ball.x, ball.z);
  if (boost) {
    // los aceleradores empujan la bola hasta su velocidad en su dirección
    const along = ball.vx * boost.dir[0] + ball.vz * boost.dir[1];
    const target = course.race ? Math.max(boost.speed, RACE_BOOST_SPEED) : boost.speed;
    if (along < target) {
      const a = Math.min((course.race ? RACE_BOOST_ACCEL : BOOST_ACCEL) * dt, target - along);
      ball.vx += boost.dir[0] * a;
      ball.vz += boost.dir[1] * a;
    }
  }
  const slope = onSlope(course, ball.x, ball.z);
  let incline = 0;
  if (slope) {
    incline = slopeAccel(slope, ball.x, ball.z);
    ball.vx += slope.dir[0] * incline * dt;
    ball.vz += slope.dir[1] * incline * dt;
  }
  // relieve de verdad: cuesta a lo largo y peralte a lo ancho (en un embudo manda el embudo: si no, la cuesta la
  // sujetaría en su borde sin dejarla caer ni pararse)
  // nax, naz: la suma de lo que tira cuesta abajo (solo con relieve de verdad: decide si la bola puede pararse)
  let nax = 0, naz = 0;
  if (pa && !(course.mounds && onMound(course, ball.x, ball.z))) {
    ball.vx += pa.ax * dt;
    ball.vz += pa.az * dt;
    if (pa.a > incline) incline = pa.a;
    nax = pa.ax;
    naz = pa.az;
  }
  const mound = slope ? null : onMound(course, ball.x, ball.z);
  if (mound) {
    const dx = ball.x - mound.x, dz = ball.z - mound.z;
    const d = hyp(dx, dz);
    incline = moundAccel(mound, d);
    ball.vx += (dx / d) * incline * dt;
    ball.vz += (dz / d) * incline * dt;
    nax += (dx / d) * incline;
    naz += (dz / d) * incline;
  }
  const ramp = slope || mound ? null : onRamp(course, ball.x, ball.z);
  if (ramp) {
    // subir la rampa frena (y sin fuerza la bola vuelve rodando hacia abajo)
    incline = rampAccel(ramp);
    ball.vx -= ramp.dir[0] * incline * dt;
    ball.vz -= ramp.dir[1] * incline * dt;
    nax -= ramp.dir[0] * incline;
    naz -= ramp.dir[1] * incline;
  }
  const px = ball.x, pz = ball.z;
  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;

  // balsas: la bola que está sobre una (encima del vacío) viaja con ella; al pisar tierra se queda su velocidad
  let riding = false;
  if (course.platforms) {
    const overPit = !!(course.pits && inPit(course, ball.x, ball.z));
    const pi = overPit ? platformAt(course, ball.x, ball.z, t) : -1;
    if (pi >= 0) {
      const m = course.platforms[pi], p1 = moverPos(m, t), p0 = moverPos(m, t - dt);
      ball.x += p1.x - p0.x;
      ball.z += p1.z - p0.z;
      ball.ride = { i: pi, vx: p1.vx, vz: p1.vz };
      riding = true;
    } else if (ball.ride) {
      if (!overPit) {
        ball.vx += ball.ride.vx;
        ball.vz += ball.ride.vz;
      }
      ball.ride = null;
    }
  }
  const air = ramp ? rampLaunch(course, ball, px, pz) : null;
  if (air) {
    ball.air = { y: air.y, vy: air.vy, lx: px, lz: pz };
    return { sunk: false, hit, bumper, portal, launch: true, ramp: air.ramp };
  }

  // por detrás, la rampa es una pared (su labio): ni se atraviesa ni se entra en la cuña
  if (course.ramps) hit = Math.max(hit, rampBack(course, ball, px, pz));

  const loop = course.loops ? enterLoop(course, ball, px, pz) : null;
  if (loop) {
    ball.track = loop;
    placeOnTrack(course, ball);
    return { sunk: false, hit, bumper, portal, track: 'loop', trackExit: false };
  }

  for (const seg of nearWalls(segs, ball.x, ball.z)) hit = Math.max(hit, collideSegment(ball, seg, 0, 0));
  for (const sp of course.spinners) {
    const seg = spinnerSegment(sp, t);
    // velocidad de la superficie del aspa en el punto de contacto
    const [cx, cz] = closestOnSegment(ball.x, ball.z, seg);
    const svx = -sp.speed * (cz - sp.z), svz = sp.speed * (cx - sp.x);
    // medio grueso de la barra: el de las paredes salvo que el aspa traiga el suyo (`half`: la barra de futbolín)
    hit = Math.max(hit, collideSegment(ball, seg, svx, svz, RESTITUTION, sp.half));
  }
  for (const m of course.movers ?? []) {
    const p = moverPos(m, t);
    hit = Math.max(hit, collideBox(ball, p.x, p.z, m.w / 2, m.d / 2, p.vx, p.vz));
  }
  for (const wm of course.windmills ?? []) {
    if (windmillBlocks(wm, t)) hit = Math.max(hit, collideBox(ball, wm.x, wm.gateZ, wm.w / 2, WINDMILL_GATE_HALF, 0, 0));
  }
  if (course.rings) hit = Math.max(hit, collideRings(course, ball, t));
  course.bumpers.forEach((b, i) => {
    const dx = ball.x - b.x, dz = ball.z - b.z;
    const d = hyp(dx, dz);
    const minD = BALL_R + b.r;
    if (d < minD && d > 1e-6) {
      const h = bounce(ball, dx / d, dz / d, minD - d);
      if (h > 0) bumper = i;
      hit = Math.max(hit, h);
    }
  });

  const pi = portalAt(course, ball.x, ball.z);
  if (pi >= 0) {
    portal = pi;
    const p = course.portals[pi];
    if (p.out) {
      // el tubo se traga la bola y la lleva por dentro con la velocidad que traía
      ball.track = { kind: 'tube', i: pi, s: 0, u: hyp(ball.vx, ball.vz), lat: 0 };
      placeOnTrack(course, ball);
      return { sunk: false, hit, bumper, portal, track: 'tube', trackExit: false };
    }
    ball.x = p.b[0];
    ball.z = p.b[1];
  }

  const lava = course.lava ? inLava(course, ball.x, ball.z) : null;
  if (lava) return { sunk: false, hit, bumper, portal, lava: burn(course, ball), water: !!lava.water };
  if (course.pits && !riding && inPit(course, ball.x, ball.z)) return { sunk: false, hit, bumper, portal, pit: true, lava: burn(course, ball) };

  // el hoyo tiene boca y canto: la bola cae al pasar por encima y, si va rápida, choca con el borde
  // (el modo carrera no tiene hoyo: se acaba al cruzar la meta, src/game/race/raceRules.js)
  if (!course.race) {
    const cup = cupStep(course, ball, dt);
    if (cup) return { sunk: cup.sunk, hit, bumper, portal, lip: cup.lip };
  }
  const v = hyp(ball.vx, ball.vz);
  // en cuesta (también la de un embudo, que tira hacia dentro: incline < 0) no se para
  let rolls = Math.abs(incline) > ROLL_DECEL * (pa ? surf : grip(course, ball.x, ball.z));
  // relieve de verdad: apoyada en un muro, la parte de la cuesta que empuja contra él no cuenta (si no, temblaría
  // contra el muro para siempre)
  if (pa && rolls && v < STOP_SPEED) rolls = heldAccel(segs, ball, nax, naz) > ROLL_DECEL * surf;
  if (v < STOP_SPEED && !rolls) ball.vx = ball.vz = 0;
  if (ball.from && ball.vx === 0 && ball.vz === 0 && !ball.ride) ball.from = null;
  return { sunk: false, hit, bumper, portal };
}

export function isMoving(ball) {
  return ball.vx !== 0 || ball.vz !== 0 || !!ball.track || !!ball.air || !!ball.cup || !!ball.ride;
}

// ---------- el hoyo: boca y canto ----------
//
// La bola no entra solo por ir despacio: cuando su centro pasa por encima de
// la boca pierde el suelo y empieza a caer (ball.cup = { y, vy }, y es cuánto
// ha bajado respecto a rodar por el césped). Si baja hasta tener el centro a
// la altura del borde (CUP_DEPTH) ya no sale: embocada.
// Si antes toca el canto de la boca, choca con él como con una esquina: la
// normal va del canto al centro de la bola, en el plano (radial, altura).
// - Lenta: ha caído mucho y choca de frente con el canto de enfrente; rebota
//   hacia dentro y entra.
// - Rápida por el centro: apenas ha caído, choca por debajo con el labio de
//   enfrente, sale botando y frenada (y si queda lenta puede volver a entrar).
// - Rozando el borde: se apoya en el canto, que tira de ella hacia dentro y la
//   frena de lado; gira alrededor de la boca y sale torcida (lip-out).
// - Por el filo (centro fuera de la boca): sigue apoyada en el césped.
// Cerca del hoyo el paso se parte en trozos de CUP_SUBSTEP metros, así ni a
// toda velocidad la bola atraviesa el canto sin tocarlo.
// Como el resto de la física, solo usa + - * / y Math.sqrt.

const CUP_DEPTH = BALL_R;
const RIM_RESTITUTION = 0.3;
const RIM_FRICTION = 0.15; // rozamiento del canto: frena lo que va a lo largo del borde
const RIM_HOP_MAX = 1.3; // el bote al salir del hoyo, como mucho (m/s hacia arriba)
const RIM_KEEP = 0.85; // velocidad que conserva al salir botando del borde
const RIM_HOP_MIN = 0.35; // por debajo de esta velocidad hacia arriba no despega del césped
const CUP_SUBSTEP = 0.01;

/** ¿Pasa el centro de la bola por encima de la boca entre (ax, az) y (bx, bz)? */
function crossesMouth(ax, az, bx, bz, hx, hz) {
  const [cx, cz] = closestOnSegment(hx, hz, [[ax, az], [bx, bz]]);
  return (cx - hx) * (cx - hx) + (cz - hz) * (cz - hz) < CUP_R * CUP_R;
}

/** Un paso de la bola sobre el hoyo, en sub-pasos; null si no ha pasado por la boca. */
function cupStep(course, ball, dt) {
  const [hx, hz] = course.cup;
  // de dónde viene en este paso (en línea recta hasta donde está ahora)
  const sx = ball.x - ball.vx * dt, sz = ball.z - ball.vz * dt;
  // una bola quieta fuera de la boca no tiene nada que ver con el hoyo
  const still = sx === ball.x && sz === ball.z;
  if (!ball.cup && (still || !crossesMouth(sx, sz, ball.x, ball.z, hx, hz))) return null;
  const n = Math.max(1, Math.ceil((hyp(ball.vx, ball.vz) * dt) / CUP_SUBSTEP));
  const h = dt / n;
  ball.x = sx;
  ball.z = sz;
  let lip = false, touched = false;
  for (let i = 0; i < n; i++) {
    ball.x += ball.vx * h;
    ball.z += ball.vz * h;
    // si el canto la ha hecho botar, el resto del paso va por el aire
    if (ball.air) continue;
    const r = cupSubstep(course, ball, h, hx, hz);
    if (!r) continue;
    touched = true;
    lip ||= r.lip;
    if (r.sunk) return { sunk: true, lip };
  }
  return touched ? { sunk: false, lip } : null;
}

function cupSubstep(course, ball, dt, hx, hz) {
  const dx = ball.x - hx, dz = ball.z - hz;
  const d = hyp(dx, dz);
  const c = ball.cup;
  if (!c && d >= CUP_R) return null;
  let y = c ? c.y : 0, vy = c ? c.vy : 0;
  // sobre la boca no hay suelo: cae
  if (d < CUP_R) {
    vy -= GRAVITY * dt;
    y += vy * dt;
  }
  if (y <= -CUP_DEPTH) {
    // embocada: se queda quieta en el fondo
    Object.assign(ball, { x: hx, z: hz, vx: 0, vz: 0, cup: null });
    return { sunk: true, lip: false };
  }
  let lip = false;
  if (d > 1e-6) {
    const rx = dx / d, rz = dz / d;
    // del canto (a CUP_R del centro, a ras de suelo) al centro de la bola
    const ex = d - CUP_R, ey = BALL_R + y;
    const el = hyp(ex, ey);
    if (el < BALL_R && el > 1e-9) {
      const nh = ex / el, ny = ey / el;
      const push = BALL_R - el;
      ball.x += rx * nh * push;
      ball.z += rz * nh * push;
      y += ny * push;
      const vr = ball.vx * rx + ball.vz * rz;
      const vn = vr * nh + vy * ny;
      if (vn < 0) {
        const j = -(1 + RIM_RESTITUTION) * vn;
        ball.vx += rx * nh * j;
        ball.vz += rz * nh * j;
        vy += ny * j;
        // rozamiento con el canto: frena lo que va a lo largo del borde
        const vt = ball.vx * -rz + ball.vz * rx;
        const f = Math.min(vt < 0 ? -vt : vt, RIM_FRICTION * j);
        const ft = vt > 0 ? f : -f;
        ball.vx += rz * ft;
        ball.vz -= rx * ft;
        if (vy > RIM_HOP_MAX) vy = RIM_HOP_MAX;
        // un golpe de verdad contra el canto (no rodar por encima al entrar)
        lip = j > 0.6;
      }
    }
  }
  const dOut = hyp(ball.x - hx, ball.z - hz) - CUP_R;
  const out = dOut >= 0;
  // ya pasado el canto (sin tocarlo) vuelve a tener césped debajo
  if (out && y < 0 && dOut * dOut + (BALL_R + y) * (BALL_R + y) >= BALL_R * BALL_R) y = 0;
  if (out && y >= 0) {
    // fuera de la boca otra vez: rueda o sale botando
    ball.cup = null;
    // solo bota si el canto la ha levantado de verdad; si no, sigue rodando
    if (vy > RIM_HOP_MIN) {
      ball.vx *= RIM_KEEP;
      ball.vz *= RIM_KEEP;
      ball.air = { y, vy };
    }
    return { sunk: false, lip };
  }
  // sobre la boca, o tocando el canto por debajo del césped
  ball.cup = { y, vy };
  return { sunk: false, lip };
}
