// Vuelca el trazado de La Galaxia Arcoíris (courses.js) a JSON para build_arcoiris.py: así el modelo de Blender sale
// de la misma geometría que usa la física.
// Uso: node 01-TOOLS/blender/arcoiris/export_layout.mjs [salida.json]
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSES } from '../../../src/game/courses.js';
import { wallSegmentsOf } from '../../../src/game/physics.js';

const here = dirname(fileURLToPath(import.meta.url));
const [out = join(here, 'layout.json')] = process.argv.slice(2);
const course = COURSES.find((c) => c.theme === 'rainbow');
if (!course) throw new Error('no hay hoyo con tema rainbow');
const data = { ...course, index: COURSES.indexOf(course), segments: wallSegmentsOf(course) };
writeFileSync(out, JSON.stringify(data, null, 1));
console.log(`${course.name} (índice ${data.index}) -> ${out}: ${data.segments.length} segmentos`);
