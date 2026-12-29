// Dónde está la bola en La Fortaleza de los Espectros, para el sonido: a cubierto, junto al agua o subiendo a la cima.
// Medidas de 01-TOOLS/blender/fortaleza/trazado.py (ZONAS); tests/fortaleza-audio.test.js avisa si el trazado se mueve.

/** Interiores [x0, z0, x1, z1, cuánto tapan]: galería, mazmorra, sala (con su paso) y hueco de la torre. */
export const INTERIORES = [[-10.2, -13, -7.8, 7.6, 1], [6.2, -13, 10.8, 7.6, 1], [-10.2, -19.6, 11, -12.4, 0.9], [-4.5, -12.4, 4.5, -6.6, 0.8]];
export const MAZMORRA = INTERIORES[1];
const CIMA = { x: 4.6, desde: -12, hasta: 0.6, fin: 8.6 };
const BORDE = 1.6; // m en los que el exterior se apaga al entrar

const suave = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
const dentro = ([x0, z0, x1, z1], x, z) => suave(1 - Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)) / BORDE);

/** { interior, agua } de 0 a 1, escrito en `out` (se llama en cada fotograma: no crea objetos). */
export function lugar(x, z, out) {
  let k = 0;
  for (const r of INTERIORES) k = Math.max(k, dentro(r, x, z) * r[4]);
  out.interior = k;
  out.agua = dentro(MAZMORRA, x, z);
  return out;
}

/** Cuánto suena la segunda capa de la música: crece desde el pie de la torre y está entera en la cima. */
export const cercaDeLaCima = (x, z) => (Math.abs(x) > CIMA.x || z > CIMA.fin ? 0 : suave((z - CIMA.desde) / (CIMA.hasta - CIMA.desde)));
