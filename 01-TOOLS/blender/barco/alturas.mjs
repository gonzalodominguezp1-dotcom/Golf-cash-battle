// Rejilla de alturas del suelo (groundHeight del juego) para comun.py. La llama build_barco.py.
import { readFileSync, writeFileSync } from 'node:fs';
import { groundHeight } from '../../../src/game/render/terrain.js';
const at = (f) => new URL(f, import.meta.url);
const hoyo = JSON.parse(readFileSync(at('trazado.json')));
const x0 = -10, z0 = -30, paso = 0.1, h = [];
for (let i = 0; i <= 600; i++) h.push(Array.from({ length: 201 }, (_, j) => +groundHeight(hoyo, x0 + j * paso, z0 + i * paso).toFixed(4)));
writeFileSync(at('alturas.json'), JSON.stringify({ x0, z0, paso, h }));
