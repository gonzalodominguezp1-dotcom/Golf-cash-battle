// Vuelca el trazado de un hoyo (courses.js) a JSON para build_estanque.py: así el
// modelo de Blender sale de la misma geometría que usa la física.
// Uso: node 01-TOOLS/blender/estanque/export_layout.mjs ["<nombre del hoyo>" | índice] [salida.json]
// Sin hoyo: el que lleva model.url '/models/estanque-blender.glb' (o el último de COURSES).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSES } from '../../../src/game/courses.js';
import { wallSegmentsOf } from '../../../src/game/physics.js';
import { groundHeight } from '../../../src/game/render/terrain.js';

const here = dirname(fileURLToPath(import.meta.url));
const [which, out = join(here, 'layout.json')] = process.argv.slice(2);
const course = which === undefined
  ? COURSES.find((c) => c.model?.url?.includes('estanque-blender')) ?? COURSES.at(-1)
  : /^\d+$/.test(which) ? COURSES[Number(which)] : COURSES.find((c) => c.name === which);
if (!course) throw new Error(`no existe el hoyo ${which}`);

// contorno + zonas elevadas + paredes internas, en el orden en que las dibuja el motor
const segments = wallSegmentsOf(course);
const data = { ...course, index: COURSES.indexOf(course), segments, cupY: groundHeight(course, ...course.cup) };
writeFileSync(out, JSON.stringify(data, null, 1));
console.log(`${course.name} (índice ${data.index}) -> ${out}: ${segments.length} segmentos`);
