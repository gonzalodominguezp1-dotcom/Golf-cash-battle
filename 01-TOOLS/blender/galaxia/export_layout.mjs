// Alturas de La Galaxia Arcoíris: muestrea groundHeight (la que usa el motor para poner la bola) en una lista de puntos.
// Lo llama malla.py. Solo lee: nunca escribe layout.json, que es de trazado.py.
//   node 01-TOOLS/blender/galaxia/export_layout.mjs puntos.json salida.json   puntos.json: [[x, z], ...]
//   node 01-TOOLS/blender/galaxia/export_layout.mjs                           solo comprueba los empalmes de altura
// salida.json: { alturas: [[h, dh/dx, dh/dz], ...], muros: [[[x, z], [x, z]], ...], hoyo: { tee, cup, ramps, ... } }
import { readFileSync, writeFileSync } from 'node:fs';
import { COURSES } from '../../../src/game/courses.js';
import { insidePoly } from '../../../src/game/physics.js';
import { groundHeight } from '../../../src/game/render/terrain.js';

const course = COURSES.find((c) => c.model?.url?.includes('galaxia-blender'));
if (!course) throw new Error('no hay ningún hoyo con el modelo galaxia-blender');
const layout = JSON.parse(readFileSync(new URL('./layout.json', import.meta.url), 'utf8'));
const h = (x, z) => groundHeight(course, x, z);
const D = 0.02;

/** Pares de puntos a 2 cm con más de 5 cm de desnivel, en todo el suelo pisable, agrupados por sitio. */
function escalones() {
  const voids = [...layout.bordes, layout.hueco, layout.labio];
  const dentro = (x, z) => insidePoly(layout.suelo, x, z) && !voids.some((p) => insidePoly(p, x, z));
  const xs = layout.suelo.map((p) => p[0]), zs = layout.suelo.map((p) => p[1]);
  const sitios = [];
  for (let x = Math.min(...xs); x < Math.max(...xs); x += D) {
    for (let z = Math.min(...zs); z < Math.max(...zs); z += D) {
      const a = h(x, z);
      for (const [dx, dz] of [[D, 0], [0, D]]) {
        const b = h(x + dx, z + dz);
        if (Math.abs(a - b) < 0.05 || !dentro(x, z) || !dentro(x + dx, z + dz)) continue;
        let s = sitios.find((q) => Math.hypot(q.x - x, q.z - z) < 1);
        if (!s) sitios.push((s = { x, z, de: a, a: b, n: 0 }));
        s.n++;
        if (Math.abs(a - b) > Math.abs(s.de - s.a)) Object.assign(s, { x, z, de: a, a: b });
      }
    }
  }
  return sitios.map((s) => ({ x: +s.x.toFixed(2), z: +s.z.toFixed(2), de: +s.de.toFixed(3), a: +s.a.toFixed(3), n: s.n }));
}

const [entrada, salida] = process.argv.slice(2);
if (entrada) {
  const alturas = JSON.parse(readFileSync(entrada, 'utf8')).map(([x, z]) => {
    // junto a un borde de nivel la diferencia central no vale: normal hacia arriba
    const g = (a, b) => (Math.abs(a - b) > 0.06 ? 0 : (a - b) / (2 * D));
    return [h(x, z), g(h(x + D, z), h(x - D, z)), g(h(x, z + D), h(x, z - D))].map((v) => +v.toFixed(5));
  });
  const { tee, cup, ramps, loops, boosts, bumpers, spinners, movers, sand, walls } = course;
  writeFileSync(salida, JSON.stringify({ alturas, muros: walls, hoyo: { tee, cup, ramps, loops, boosts, bumpers, spinners, movers, sand } }));
  console.log(`${alturas.length} alturas -> ${salida}`);
} else {
  const e = escalones();
  console.log(e.length ? 'ESCALONES en el suelo pisable:' : 'suelo sin escalones');
  for (const s of e) console.log(`  x ${s.x}, z ${s.z}: ${s.de} -> ${s.a} (${s.n} pares)`);
  process.exitCode = e.length ? 1 : 0;
}
