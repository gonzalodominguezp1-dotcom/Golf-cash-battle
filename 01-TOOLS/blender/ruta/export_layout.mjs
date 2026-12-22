// Vuelca La Ruta de las Cascadas (courses.js) a layout.json para build_ruta.py: el modelo de Blender sale de la misma
// geometría que usa la física.
// Uso: node 01-TOOLS/blender/ruta/export_layout.mjs [salida.json]
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSES } from '../../../src/game/courses.js';

const out = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), 'layout.json');
const course = COURSES.find((c) => c.name === 'La Ruta de las Cascadas');
const { name, outline, walls, lava, levels, mounds, cup, tee, movers, windmills, portals, ramps } = course;
writeFileSync(out, JSON.stringify({ name, outline, walls, water: lava.map((l) => l.poly), levels, mounds, cup, tee, movers, windmills, portals, ramps }));
console.log(`${name} -> ${out}: ${walls.length} muros, ${lava.length} polígonos de agua`);
