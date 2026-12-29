import { LOOP_LANE, LOOP_LANE_HALF, WALL_HALF } from '../../physics.js';
import { SURF, rusticSurf } from './rustico.js';
import { add, beam, cross, dot, flatQuad, flatTri, mul, paint, shade, smoothTri, sub, unit } from './atraccionesKit.js';

// Tonel gigante alrededor del carril de un looping (theme.decor.loop.kind = 'barrel'). SOLO ASPECTO.
//
// - El carril es el de siempre (loopings.js): una cinta en espiral de 66 cm sobre un cilindro. El tonel es ese cilindro
//   visto por fuera: duelas de madera a lo ancho, forro de césped por dentro, un canto de tabla a cada lado, zunchos de
//   hierro con remaches cada 45° y cuatro caballetes.
// - Nada entra en el hueco de la bola: todo va por fuera del suelo del carril (v < 0) o a los lados.
// - Abajo el carril de entrada y el de salida se cruzan. Hasta `CLEAR` el tonel solo existe del lado de su propio carril,
//   cortado por el canto de ese carril: el otro queda abierto y la bola entra y sale por él.
// - Los travesaños del pie van donde están las paredes de choque de delante y de detrás (loopWalls, LOOP_GUARD).

/** Medio ancho del tonel (m): los dos carriles y su canto. */
export const BARREL_HALF = LOOP_LANE + LOOP_LANE_HALF + 0.05;
/** Radio del forro y de las duelas, por fuera del radio del carril (m). */
const LINING = 0.012, STAVE = 0.15, RIM = 0.175, STRAP = 0.192;
const RIM_W = 0.085; // ancho del canto de tabla
const CLEAR = Math.PI / 3; // hasta aquí (60°) el tonel deja libre el carril contrario
const GUARD = 0.3; // LOOP_GUARD de physics.js (no se exporta)
const SEGS = { low: 28, medium: 44, high: 60 }; // tramos de la parte entera
const LOW_SEGS = { low: 5, medium: 7, high: 9 }; // tramos de cada pie
const STAVE_W = 0.135; // ancho de una duela (m)
const STUD_SIDES = { low: 4, medium: 5, high: 6 };
const STRAP_HALF = 0.062; // medio ancho del zuncho (m, a lo largo de la vuelta)

/**
 * Escribe el tonel en `b` (DecorBuilder con aSurf de rustico.js). loop = el de courses.js; s = ficha; L = calidad.
 */
export function buildBarrel(b, loop, s, L) {
  const R = loop.radius, W = BARREL_HALF, surf = rusticSurf(b);
  const [dx, dz] = loop.dir, T = [dx, 0, dz], S = [-dz, 0, dx], UP = [0, 1, 0];
  const O = [loop.x, R, loop.z];
  // ejes de la vuelta en th: hacia fuera (n) y de avance (t)
  const out = (th) => add(mul(T, Math.sin(th)), UP, -Math.cos(th));
  const fwd = (th) => add(mul(T, Math.cos(th)), UP, Math.sin(th));
  const at = (r, th, side) => add(add(O, out(th), R + r), S, side);
  const wood = paint(s.hull), rim = paint(s.curb), iron = paint(s.frame), turf = shade(s.bed, 0.9);
  // veta: las duelas, a lo ancho del tonel; el canto, a lo largo de la vuelta
  const angle = (p) => {
    const q = sub(p, O), a = Math.atan2(dot(q, T), -q[1]);
    return a < 0 ? a + Math.PI * 2 : a;
  };
  const staveUv = (p) => [dot(sub(p, O), S), (angle(p) * (R + STAVE)) / STAVE_W];
  const rimUv = (p) => [angle(p) * R, 0.5];

  // de qué lado a qué lado llega el tonel en th: entero arriba; abajo, desde el canto de su propio carril
  const lane = (th) => LOOP_LANE * Math.cos(th / 2);
  const span = (th, part) => (part === 0 ? [lane(th) - LOOP_LANE_HALF, W] : part === 2 ? [-W, lane(th) + LOOP_LANE_HALF] : [-W, W]);
  // el forro toca el suelo aquí: por debajo todo queda enterrado
  const ground = Math.acos(R / (R + LINING));
  const parts = [[ground, CLEAR, LOW_SEGS[L]], [CLEAR, Math.PI * 2 - CLEAR, SEGS[L]], [Math.PI * 2 - CLEAR, Math.PI * 2 - ground, LOW_SEGS[L]]];

  parts.forEach(([t0, t1, n], part) => {
    for (let k = 0; k < n; k++) {
      const a = t0 + ((t1 - t0) * k) / n, c = t0 + ((t1 - t0) * (k + 1)) / n;
      const na = out(a), nc = out(c), [a0, a1] = span(a, part), [c0, c1] = span(c, part);
      // banda lisa entre dos lados, a un radio; sgn: hacia fuera (1) o hacia dentro (-1)
      const band = (r, sa0, sa1, sc0, sc1, sgn, color) => {
        const p = [at(r, a, sa0), at(r, a, sa1), at(r, c, sc0), at(r, c, sc1)], ma = mul(na, sgn), mc = mul(nc, sgn);
        smoothTri(b, p[0], p[1], p[2], ma, ma, mc, color);
        smoothTri(b, p[1], p[3], p[2], ma, mc, mc, color);
      };
      const cheek = (r0, r1, sa, sc, dir, color) => flatQuad(b, at(r0, a, sa), at(r1, a, sa), at(r1, c, sc), at(r0, c, sc), mul(S, dir), color);
      surf.as(SURF.turf, () => band(LINING, a0, a1, c0, c1, -1, turf), (p) => [angle(p) * R, dot(sub(p, O), S)]);
      surf.as(SURF.wood, () => band(STAVE, a0, a1, c0, c1, 1, wood), staveUv);
      for (const side of [-1, 1]) {
        // el lado cortado por el carril no lleva canto de tabla: solo se cierra
        const cut = (part === 0 && side < 0) || (part === 2 && side > 0);
        const ea = side < 0 ? a0 : a1, ec = side < 0 ? c0 : c1;
        surf.as(SURF.wood, () => {
          if (cut) return cheek(LINING, STAVE, ea, ec, side, shade(s.hull, 0.6));
          band(RIM, ea - side * RIM_W, ea, ec - side * RIM_W, ec, 1, rim);
          cheek(STAVE, RIM, ea - side * RIM_W, ec - side * RIM_W, -side, shade(s.curb, 0.6));
          cheek(LINING, RIM, ea, ec, side, rim);
        }, rimUv, 3);
      }
    }
  });
  // escalón a 60°: la testa de las duelas que se cortan para dejar pasar el carril contrario, con su pletina
  for (const [th, s0, s1, dir] of [[CLEAR, -W, span(CLEAR, 0)[0], -1], [Math.PI * 2 - CLEAR, span(Math.PI * 2 - CLEAR, 2)[1], W, 1]]) {
    surf.as(SURF.iron, () => flatQuad(b, at(LINING, th, s0), at(STRAP, th, s0), at(STRAP, th, s1), at(LINING, th, s1), mul(fwd(th), dir), shade(s.frame, 0.8)));
  }

  // zunchos: pletina a lo ancho cada 45°, doblada sobre los dos cantos, con sus remaches
  const stud = (o, n, r, h) => {
    const u = unit(cross(n, Math.abs(n[1]) > 0.9 ? T : UP)), v = cross(n, u), sides = STUD_SIDES[L], tip = add(o, n, h);
    const p = (j) => add(add(o, u, Math.cos((j / sides) * Math.PI * 2) * r), v, Math.sin((j / sides) * Math.PI * 2) * r);
    for (let j = 0; j < sides; j++) flatTri(b, p(j), p(j + 1), tip, add(sub(add(p(j), p(j + 1)), mul(o, 2)), n, r), paint(s.lip));
  };
  for (let k = 1; k < 8; k++) {
    const th = (k * Math.PI) / 4, part = th < CLEAR ? 0 : th > Math.PI * 2 - CLEAR ? 2 : 1;
    const [s0, s1] = span(th, part), t = fwd(th), n = out(th);
    // plano en el centro: a los lados sobresale lo que baja el arco en medio zuncho (2 mm)
    const P = (r, along, side) => add(at(r, th, side), t, along);
    const lo = part === 0 ? s0 : s0 - 0.014, hi = part === 2 ? s1 : s1 + 0.014;
    surf.as(SURF.iron, () => {
      flatQuad(b, P(STRAP, -STRAP_HALF, lo), P(STRAP, STRAP_HALF, lo), P(STRAP, STRAP_HALF, hi), P(STRAP, -STRAP_HALF, hi), n, iron);
      for (const d of [-1, 1]) flatQuad(b, P(STAVE - 0.01, d * STRAP_HALF, lo), P(STRAP, d * STRAP_HALF, lo), P(STRAP, d * STRAP_HALF, hi), P(STAVE - 0.01, d * STRAP_HALF, hi), mul(t, d), shade(s.frame, 0.7));
      for (const side of [-1, 1]) {
        if ((part === 0 && side < 0) || (part === 2 && side > 0)) continue;
        const e = side < 0 ? lo : hi, in0 = e - side * 0.02, low = 0.03;
        flatQuad(b, P(low, -STRAP_HALF, e), P(low, STRAP_HALF, e), P(STRAP, STRAP_HALF, e), P(STRAP, -STRAP_HALF, e), mul(S, side), iron);
        for (const d of [-1, 1]) flatQuad(b, P(low, d * STRAP_HALF, in0), P(low, d * STRAP_HALF, e), P(STRAP, d * STRAP_HALF, e), P(STRAP, d * STRAP_HALF, in0), mul(t, d), shade(s.frame, 0.7));
        flatQuad(b, P(low, -STRAP_HALF, in0), P(low, STRAP_HALF, in0), P(low, STRAP_HALF, e), P(low, -STRAP_HALF, e), mul(n, -1), shade(s.frame, 0.6));
        for (const r of [0.062, 0.145]) stud(P(r, 0, e), mul(S, side), 0.023, 0.016);
      }
      const count = part === 1 ? 5 : 3;
      for (let j = 0; j < count; j++) stud(P(STRAP, 0, lo + ((hi - lo) * (j + 0.5)) / count), n, 0.026, 0.018);
    });
  }

  // caballetes: en cada esquina dos patas que se juntan en el canto del tonel, con travesaño y zapata de hierro
  const legUv = (p) => [p[1] * 1.2, 0.5];
  for (const side of [-1, 1]) {
    for (const along of [-1, 1]) {
      const G = (a, y, u) => [loop.x + T[0] * along * a + S[0] * side * u, y, loop.z + T[2] * along * a + S[2] * side * u];
      const top = G(R * 1.06, R * 0.7, W + 0.05), feet = [G(R * 1.34, 0.05, W + 0.23), G(R * 0.76, 0.05, W + 0.23)];
      feet.forEach((f, j) => {
        surf.as(SURF.wood, () => beam(b, f, top, 0.052, 0.045, shade(s.spine, j ? 0.92 : 1.05), { side: S, caps: [false, true] }), legUv, 5 + j);
        surf.as(SURF.iron, () => beam(b, [f[0], 0, f[2]], [f[0], 0.085, f[2]], 0.085, 0.085, iron, { side: S, caps: [false, true] }));
      });
      const mid = (j, k) => add(mul(feet[j], 1 - k), top, k);
      surf.as(SURF.wood, () => beam(b, mid(0, 0.36), mid(1, 0.36), 0.03, 0.038, shade(s.spine, 0.85), { side: S, caps: [false, false] }), (p) => [dot(p, T), 0.5], 9);
    }
    // travesaño del pie, en la pared de choque del lado cerrado (detrás a la izquierda, delante a la derecha)
    const a = side * GUARD, u0 = BARREL_HALF + 0.02, u1 = Math.max(u0 + 0.05, loop.w / 2);
    const Q = (u) => [loop.x + T[0] * a + S[0] * side * u, 0.09, loop.z + T[2] * a + S[2] * side * u];
    surf.as(SURF.wood, () => beam(b, Q(u0), Q(u1), 0.09, WALL_HALF - 0.01, shade(s.spine, 0.8), { side: UP }), (p) => [dot(p, S), 0.5], 12);
  }
}
