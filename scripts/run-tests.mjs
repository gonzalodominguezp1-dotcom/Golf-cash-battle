// Pasa la suite (pnpm test). Hace lo mismo que `node --test tests/*.test.js`, un proceso por fichero, pero empieza por los
// ficheros que más tardaron la última vez: si uno largo arranca el último, los demás núcleos se quedan esperándolo.
// Los tiempos se guardan en node_modules/.cache; sin ellos (primera vez, CI) manda la lista HEAVY. El resultado es el mismo.
// Con argumentos pasa solo esos ficheros: `pnpm test tests/courses.test.js`.
import { availableParallelism } from 'node:os';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { run } from 'node:test';
import { spec as Spec } from 'node:test/reporters';

const root = resolve(import.meta.dirname, '..');
const cache = resolve(root, 'node_modules/.cache/test-times.json');
const only = process.argv.slice(2).filter((a) => a !== '--');
const files = only.length ? only.map((f) => resolve(f)) : readdirSync(resolve(root, 'tests')).filter((f) => f.endsWith('.test.js')).map((f) => resolve(root, 'tests', f));
const nameOf = (file) => file.split(/[\\/]/).pop();

let times = {};
try {
  times = JSON.parse(readFileSync(cache, 'utf8'));
} catch { /* primera vez: sin tiempos */ }
// los más largos, de más a menos (2027-01-01): solo cuentan cuando no hay tiempos guardados
const HEAVY = [
  'pista-juego', 'arboles-env', 'rock-env', 'decor-env', 'obstaculos-borde', 'courses-rivales-a', 'courses',
  'suelo-env', 'courses-rivales-b', 'specials', 'fortaleza-audio', 'obstaculos-juego', 'barco-audio',
  'entorno-sin-plantas', 'ventas-tema', 'tumba-trazado', 'map-music', 'arcade-audio', 'flower-env', 'replay-hoyos-b',
  'replay-hoyos-a', 'tumba-audio', 'molinos-loopings', 'ventas-piezas', 'arcade-obstacles', 'operacion-mapa',
  'nubes-decor', 'race-drive', 'caldera', 'ventas-trazado', 'grass', 'skin-fx-legendary',
];
// sin tiempo guardado: primero los de la lista y luego por tamaño; un fichero nuevo va delante, aún no se sabe si es largo
const cost = (file) => {
  const rank = HEAVY.indexOf(nameOf(file).replace('.test.js', ''));
  return times[nameOf(file)] ?? (rank >= 0 ? 1e9 - rank : 1e6 + statSync(file).size);
};
files.sort((a, b) => cost(b) - cost(a));

// un tercio más de procesos que hilos: varias pruebas de sonido pasan casi todo su tiempo esperando (16 en vez de 11: un 7 % menos)
if (!files.length) throw new Error('no hay pruebas que pasar');
const events = run({ files, concurrency: Math.ceil((availableParallelism() * 4) / 3) });
const dead = [], failed = new Set();
events.on('test:fail', (e) => {
  if (e.todo === undefined || e.todo === false) process.exitCode = 1;
  if (!nameOf(e.name).endsWith('.test.js')) return void failed.add(nameOf(e.file ?? ''));
  // un fichero que muere entero, sin ninguna prueba en rojo: su código de salida es la única pista
  const { exitCode, signal } = e.details.error ?? {};
  if (!failed.has(nameOf(e.name))) dead.push(`${nameOf(e.name)}: el proceso ha muerto sin decir por qué (código ${exitCode}, señal ${signal})`);
});
events.on('test:complete', (e) => {
  const name = nameOf(e.name);
  if (name.endsWith('.test.js')) times[name] = Math.round(e.details.duration_ms);
});
events.on('end', () => {
  // solo se guardan los ficheros que siguen existiendo
  if (!only.length) times = Object.fromEntries(files.map(nameOf).filter((n) => times[n]).map((n) => [n, times[n]]));
  try {
    mkdirSync(resolve(cache, '..'), { recursive: true });
    writeFileSync(cache, JSON.stringify(times));
  } catch { /* sin caché la próxima va por tamaño */ }
});
events.compose(new Spec()).pipe(process.stdout);
process.on('exit', () => dead.forEach((d) => console.error(d)));
