// Vuelca La Galaxia Arcoíris (courses.js) a layout.json para build_arcoiris.py: el modelo de Blender sale de la misma
// geometría que usa la física.
// Uso: node 01-TOOLS/blender/arcoiris/export_layout.mjs [salida.json]
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSES, GALAXIA_HOLES } from '../../../src/game/courses.js';
import { CUP_R, wallSegmentsOf } from '../../../src/game/physics.js';

const c = COURSES.find((h) => h.name === 'La Galaxia Arcoíris');
const out = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), 'layout.json');
const { tee, cup, outline, pits, levels, slopes, mounds, ramps, rods, portals, loops, boosts } = c;
writeFileSync(out, JSON.stringify({ tee, cup, cupR: CUP_R, outline, holes: GALAXIA_HOLES, walls: wallSegmentsOf(c), pits, levels, slopes, mounds, ramps, rods, portals, loops, boosts }) + '\n');
console.log(out);
