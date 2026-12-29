// Rejilla de alturas del suelo (groundHeight del juego) para comun.py. La llama build_mansion.py.
import { readFileSync, writeFileSync } from 'node:fs';
import { groundHeight } from '../../../src/game/render/terrain.js';
const at = (f) => new URL(f, import.meta.url);
const hoyo = JSON.parse(readFileSync(at('trazado.json')));
const x0 = -14, z0 = -26, paso = 0.1, h = [];
for (let i = 0; i <= 500; i++) h.push(Array.from({ length: 281 }, (_, j) => +groundHeight(hoyo, x0 + j * paso, z0 + i * paso).toFixed(4)));
writeFileSync(at('alturas.json'), JSON.stringify({ x0, z0, paso, h }));
