// Vuelca el trazado de La Ruleta (src/game/roulette/rouletteCourse.js) a JSON para build_casino.py: así el modelo de
// Blender sale de la misma geometría que usa la física (casillas, barandillas, obstáculos y salidas).
// Uso: node 01-TOOLS/blender/casino/export_layout.mjs [salida.json]
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wallSegmentsOf } from '../../../src/game/physics.js';
import {
  CELL_X, CELL_Z, WHEEL_ORDER, ZERO_DEPTH, ZONES, cellCenter, colorOf, rouletteCourse, teeOfZone,
} from '../../../src/game/roulette/rouletteCourse.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? join(here, 'layout.json');
const course = rouletteCourse({ zone: 1, number: 1 });
const cells = Array.from({ length: 37 }, (_, n) => ({ n, c: cellCenter(n), color: colorOf(n) }));
const data = {
  name: course.name,
  theme: course.theme,
  cell: [CELL_X, CELL_Z],
  zeroDepth: ZERO_DEPTH,
  outline: course.outline,
  segments: wallSegmentsOf(course),
  bumpers: course.bumpers,
  sand: course.sand,
  spinners: course.spinners,
  movers: course.movers,
  zones: ZONES.map((z) => ({ ...z, tee: teeOfZone(z.id) })),
  wheelOrder: WHEEL_ORDER,
  cells,
};
writeFileSync(out, JSON.stringify(data, null, 1));
console.log(`${data.name} -> ${out}: ${cells.length} casillas, ${data.segments.length} segmentos`);
