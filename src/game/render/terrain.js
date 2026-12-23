import { BALL_R, GRAVITY, LOOP_LANE, LOOP_PAD, insidePoly, loopTable, pathAt, rampHeight, sampleAt, tubeTable } from '../physics.js';
import { bridgeHeight, bridgesOf } from './courseModelRules.js';

// Relieve que se ve: la física es plana (x, z) y aquí se saca la altura del
// césped a partir de las pendientes y montículos del hoyo, para levantar la
// plataforma, las paredes y la bola. La altura sale de la misma aceleración
// que usa la física (accel = g · inclinación), así lo que se ve cuesta lo que
// la bola nota. Los loopings y tubos son carriles con su propia altura.

/** ¿El hoyo tiene cuestas que se tienen que ver en el suelo? */
export function hasRelief(course) {
  return (course.slopes ?? []).length > 0 || (course.mounds ?? []).length > 0 || (course.levels ?? []).length > 0 || !!course.path;
}

// integral de easeFactor de 0 a b en una cuesta de largo len (la subida acumulada)
function easedRise(b, len) {
  const e = Math.min(0.6, len / 4);
  const part = (t) => e * (t * t * t - (t * t * t * t) / 2); // ∫ smoothstep
  if (b <= 0) return 0;
  if (b <= e) return part(b / e);
  if (b <= len - e) return e / 2 + (b - e);
  if (b >= len) return len - e;
  return len - e - part((len - b) / e);
}

// distancia de (x, z) al borde del polígono
function distToPoly(poly, x, z) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    const vx = bx - ax, vz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
    best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
  }
  return best;
}

/**
 * Altura de las zonas elevadas (tiers) en (x, z). Con margen cuenta también lo
 * que está justo en el borde (las paredes y los postes de su contorno).
 */
export function tierHeight(course, x, z, margin = 0.05) {
  let h = 0;
  for (const t of course.tiers ?? []) if (t.h > h && (insidePoly(t.poly, x, z) || distToPoly(t.poly, x, z) < margin)) h = t.h;
  return h;
}

/**
 * Altura del terreno a niveles (course.levels: [{ poly, h }]): la del primer nivel que contiene (x, z), o 0. Solo se
 * ve: la física es plana y los niveles se unen con cuestas locales (slopes con `base`), que son las que frenan la bola.
 */
export function levelHeight(course, x, z) {
  for (const l of course.levels ?? []) if (insidePoly(l.poly, x, z)) return l.h;
  return 0;
}

/**
 * Altura de una cuesta local (slope con `base`: la altura de su pie) en (x, z), o null si (x, z) no está en ella. Solo
 * sube dentro de su rectángulo (con margen a los lados para las paredes): de base, abajo, a base + subida, arriba.
 */
function localSlopeHeight(s, x, z) {
  const alongX = s.dir[0] !== 0;
  const len = alongX ? s.w : s.d;
  const across = alongX ? Math.abs(z - s.z) <= s.d / 2 + 0.16 : Math.abs(x - s.x) <= s.w / 2 + 0.16;
  if (!across) return null;
  const b = len / 2 - ((x - s.x) * s.dir[0] + (z - s.z) * s.dir[1]);
  if (b < -1e-6 || b > len + 1e-6) return null; // el redondeo no puede dejar fuera la línea donde toca su nivel
  return s.base + (s.accel / GRAVITY) * easedRise(b, len);
}

/** Lo que sube en total una cuesta de largo len con aceleración accel (de su pie a su labio). */
export const slopeRise = (accel, len) => (accel / GRAVITY) * easedRise(len, len);

/**
 * Altura del césped. Cada pendiente sube su lado de arriba (todo lo que queda
 * cuesta arriba dentro de su anchura) y los montículos son conos con la cima llana.
 * Con niveles (course.levels) manda la cuesta local que contiene el punto; si no hay, el nivel.
 */
export function groundHeight(course, x, z) {
  let h = course.tiers ? tierHeight(course, x, z) : 0;
  let local = null;
  for (const s of course.slopes ?? []) {
    if (s.base !== undefined) {
      if (local === null) local = localSlopeHeight(s, x, z);
      continue;
    }
    const alongX = s.dir[0] !== 0;
    const len = alongX ? s.w : s.d;
    // un poco de margen para que el escalón lateral quede bajo la pared
    const across = alongX ? Math.abs(z - s.z) <= s.d / 2 + 0.14 : Math.abs(x - s.x) <= s.w / 2 + 0.14;
    if (!across) continue;
    // b: distancia desde el borde de abajo subiendo por la cuesta
    const b = len / 2 - ((x - s.x) * s.dir[0] + (z - s.z) * s.dir[1]);
    h += (s.accel / GRAVITY) * easedRise(b, len);
  }
  if (local !== null) h += local;
  else if (course.levels) h += levelHeight(course, x, z);
  // relieve de verdad (course.path): la misma altura que usa la física
  if (course.path) h += pathAt(course.path, x, z).h;
  for (const m of course.mounds ?? []) {
    const d = Math.hypot(x - m.x, z - m.z);
    h += (m.accel / GRAVITY) * easedRise(m.base - d, m.base - m.top);
  }
  return h;
}

const TWO_PI = Math.PI * 2;
/**
 * Desplazamiento lateral, respecto al eje del looping, de un punto del carril a
 * lat del centro del carril: a la derecha en la entrada, a la izquierda en la
 * salida y en espiral en la vuelta (como en la física).
 */
export function loopLateral(th, lat) {
  return lat + LOOP_LANE * Math.cos(th / 2);
}

/**
 * Punto del carril del looping a s metros de la entrada (sin el radio de la
 * bola), con la normal hacia dentro de la vuelta.
 */
export function loopPoint(l, s, lateral = 0) {
  const table = loopTable(l);
  const q = sampleAt(table, s);
  const a = table.pts[q.k], b = table.pts[q.k + 1];
  const ta = b.along - a.along, ty = b.y - a.y, tl = Math.hypot(ta, ty) || 1;
  const side = loopLateral(q.th, lateral);
  const [dx, dz] = l.dir, sx = -dz, sz = dx;
  const along = q.along - LOOP_PAD;
  return {
    x: l.x + dx * along + sx * side,
    y: q.y,
    z: l.z + dz * along + sz * side,
    // normal hacia el centro de la vuelta, en el plano (along, y)
    nAlong: -ty / tl,
    nY: ta / tl,
    dx,
    dz,
    s,
    th: q.th,
    side,
  };
}

/**
 * Punto de la bola que cae dentro de la vuelta. El giro lateral y la normal se
 * toman del anillo a esa misma altura en la mitad por la que entró, así al
 * despegarse y al volver a tocar el carril no hay saltos.
 */
function loopFlightPoint(l, tr) {
  const { a, y } = tr.fly;
  const R = l.radius;
  const c = Math.min(1, Math.max(-1, 1 - y / R));
  const sn = Math.sqrt(1 - c * c) * (tr.from > 0 ? 1 : -1);
  const th = sn >= 0 ? Math.acos(c) : TWO_PI - Math.acos(c);
  const side = loopLateral(th, tr.lat);
  const [dx, dz] = l.dir, sx = -dz, sz = dx;
  const along = a - LOOP_PAD;
  return { x: l.x + dx * along + sx * side, y, z: l.z + dz * along + sz * side, nAlong: -sn, nY: c, dx, dz };
}

// puentes válidos de cada hoyo (una sola validación por hoyo, no por fotograma)
const bridgeCache = new WeakMap();
function bridgesOfCached(course) {
  if (!bridgeCache.has(course)) bridgeCache.set(course, bridgesOf(course));
  return bridgeCache.get(course);
}

/** Dónde se dibuja el centro de la bola (también dentro de un looping o un tubo, y sobre un puente: solo visual). */
export function ballPose(course, ball) {
  const tr = ball.track;
  // course.liftTracks: el looping y los tubos se dibujan a la altura del terreno en el que están (solo visual)
  const loopBase = tr?.kind === 'loop' && course.liftTracks ? groundHeight(course, course.loops[tr.i].x, course.loops[tr.i].z) : 0;
  if (tr?.kind === 'loop' && tr.fly) {
    const q = loopFlightPoint(course.loops[tr.i], tr);
    return { x: q.x + q.dx * q.nAlong * BALL_R, y: loopBase + q.y + q.nY * BALL_R, z: q.z + q.dz * q.nAlong * BALL_R, ground: loopBase, onTrack: true };
  }
  if (tr?.kind === 'loop') {
    const q = loopPoint(course.loops[tr.i], tr.s, tr.lat);
    return { x: q.x + q.dx * q.nAlong * BALL_R, y: loopBase + q.y + q.nY * BALL_R, z: q.z + q.dz * q.nAlong * BALL_R, ground: loopBase, onTrack: true };
  }
  if (tr?.kind === 'tube' && course.portals[tr.i].hidden) {
    // túnel por dentro de la montaña (portal `hidden`): no se ve; la bola espera en la boca de salida
    const [bx, bz] = course.portals[tr.i].b, g = groundHeight(course, bx, bz);
    return { x: bx, y: g + BALL_R, z: bz, ground: g, onTrack: true, hidden: true };
  }
  if (tr?.kind === 'tube') {
    const p = course.portals[tr.i], table = tubeTable(p);
    const q = sampleAt(table, tr.s);
    let lift = 0;
    if (course.liftTracks) {
      // de la altura de la boca a la de la salida, según lo recorrido
      const a = groundHeight(course, ...p.a), b = groundHeight(course, ...p.b);
      lift = a + (b - a) * Math.min(1, Math.max(0, tr.s / table.length));
    }
    return { x: q.x, y: q.y + lift, z: q.z, ground: groundHeight(course, q.x, q.z), onTrack: true };
  }
  // terreno a niveles: en el aire la bola va de la altura del sitio del salto (air.lx, air.lz) a la del sitio donde
  // caerá (se calcula con su vuelo), poco a poco según lo recorrido; si no, al saltar a otro nivel daría un tirón
  if (ball.air && (course.levels || course.path) && ball.air.lx !== undefined) return { ...airPose(course, ball), onTrack: false };
  // las rampas son una cuña encima del césped; en el aire la bola va por encima. Los puentes del modelo glTF
  // (course.model.bridges) la suben solo a la vista: la física sigue plana
  const g = groundHeight(course, ball.x, ball.z) + (course.ramps ? rampHeight(course, ball.x, ball.z) : 0)
    + (course.model?.bridges ? bridgeHeight(bridgesOfCached(course), ball.x, ball.z) : 0);
  // en un hoyo con borde la bola baja dentro de la boca (cup.y < 0) o bota sobre ella
  return { x: ball.x, y: g + BALL_R + (ball.air?.y ?? 0) + (ball.cup?.y ?? 0), z: ball.z, ground: g, onTrack: false };
}

/** La bola en el aire sobre un terreno a niveles: la base pasa de la del salto a la de la caída según lo recorrido. */
function airPose(course, ball) {
  const a = ball.air;
  const tRem = (a.vy + Math.sqrt(Math.max(0, a.vy * a.vy + 2 * GRAVITY * a.y))) / GRAVITY;
  const xl = ball.x + ball.vx * tRem, zl = ball.z + ball.vz * tRem;
  const done = Math.hypot(ball.x - a.lx, ball.z - a.lz), left = Math.hypot(xl - ball.x, zl - ball.z);
  const f = done + left > 1e-6 ? done / (done + left) : 1;
  const g0 = groundHeight(course, a.lx, a.lz), g1 = groundHeight(course, xl, zl);
  const here = groundHeight(course, ball.x, ball.z);
  const g = g0 + (g1 - g0) * f;
  return { x: ball.x, y: Math.max(g + a.y, here) + BALL_R, z: ball.z, ground: here };
}
