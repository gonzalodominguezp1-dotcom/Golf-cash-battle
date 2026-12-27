import { BALL_R, WALL_HALF } from '../../physics.js';

// Encaje de las marcas de choque en el muro golpeado (puro, sin three): cara, normal exacta y cuánto muro queda a cada
// lado, para que ningún efecto sobresalga de él.

/** Alto y fondo con los que se dibujan los muros (WALL_BODY_H_NEW, wallsCommon.js). */
export const WALL_VIEW_H = 0.37;
export const WALL_VIEW_D = WALL_HALF * 2;
const SAME = 1e-3;
const near = (p, q) => Math.abs(p[0] - q[0]) < SAME && Math.abs(p[1] - q[1]) < SAME;

/** Largo de muro casi recto que sigue a partir del extremo `p` del tramo `i`, en el sentido (dx, dz). */
function reach(segs, i, p, dx, dz) {
  let len = 0;
  for (let hop = 0; hop < 3; hop++) {
    let found = -1, q = null;
    for (let j = 0; j < segs.length; j++) {
      if (j === i) continue;
      const [a, b] = segs[j];
      const o = near(a, p) ? b : near(b, p) ? a : null;
      if (!o) continue;
      const vx = o[0] - p[0], vz = o[1] - p[1], l = Math.sqrt(vx * vx + vz * vz) || 1;
      if ((vx * dx + vz * dz) / l > 0.9) { found = j; q = o; len += vx * dx + vz * dz; break; }
    }
    if (found < 0) break;
    i = found;
    p = q;
  }
  return len;
}

/**
 * Muro que toca una bola en (x, z) con normal aproximada (nx, nz). Rellena `out` { x, z, nx, nz, left, right }: punto de
 * la cara, normal hacia la bola y muro libre a izquierda y derecha (mirando desde el muro, a lo largo de (nz, -nx)).
 * Devuelve false si no es un muro fijo (aspa, bloque móvil, molino): ahí no se pega nada.
 */
export function fitWall(segs, x, z, nx, nz, out) {
  let best = (WALL_HALF + BALL_R + 0.08) ** 2, bi = -1, bt = 0;
  for (let i = 0; i < segs.length; i++) {
    const [[ax, az], [bx, bz]] = segs[i];
    const vx = bx - ax, vz = bz - az, ll = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / ll));
    const dx = x - ax - vx * t, dz = z - az - vz * t, d = dx * dx + dz * dz;
    // la normal del choque tiene que apuntar desde este muro
    if (d < best && dx * nx + dz * nz > 0) { best = d; bi = i; bt = t; }
  }
  if (bi < 0) return false;
  const [a, b] = segs[bi];
  const vx = b[0] - a[0], vz = b[1] - a[1], l = Math.sqrt(vx * vx + vz * vz) || 1;
  const ux = vx / l, uz = vz / l;
  const cx = a[0] + vx * bt, cz = a[1] + vz * bt;
  let mx = -uz, mz = ux;
  if ((x - cx) * mx + (z - cz) * mz < 0) { mx = -mx; mz = -mz; }
  // choque contra la punta del muro: la cara es el canto
  if (Math.abs(mx * nx + mz * nz) < 0.5) {
    const s = nx * ux + nz * uz > 0 ? 1 : -1;
    out.nx = ux * s; out.nz = uz * s;
    out.x = cx + out.nx * WALL_HALF; out.z = cz + out.nz * WALL_HALF;
    out.left = out.right = WALL_HALF;
    return true;
  }
  out.nx = mx; out.nz = mz;
  out.x = cx + mx * WALL_HALF; out.z = cz + mz * WALL_HALF;
  const toA = l * bt + WALL_HALF + reach(segs, bi, a, -ux, -uz), toB = l * (1 - bt) + WALL_HALF + reach(segs, bi, b, ux, uz);
  // la derecha de la marca es (nz, -nx)
  const bIsRight = ux * mz - uz * mx > 0;
  out.right = bIsRight ? toB : toA;
  out.left = bIsRight ? toA : toB;
  return true;
}
