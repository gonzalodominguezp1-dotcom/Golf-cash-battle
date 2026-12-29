// Alturas de El Umbral Rúnico según el motor (groundHeight), para contrastar las de malla.py. Solo lee.
//   node 01-TOOLS/blender/runas/altura_motor.mjs puntos.json salida.json      puntos.json: [[x, z], ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { groundHeight } from '../../../src/game/render/terrain.js';

const hoyo = JSON.parse(readFileSync(new URL('./trazado.json', import.meta.url), 'utf8'));
const [entrada, salida] = process.argv.slice(2);
writeFileSync(salida, JSON.stringify(JSON.parse(readFileSync(entrada, 'utf8')).map(([x, z]) => groundHeight(hoyo, x, z))));
