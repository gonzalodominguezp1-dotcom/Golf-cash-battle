// Copia la física, los hoyos y el antibots del juego a la función submit-hole,
// para que el servidor repita los golpes con exactamente el mismo código.
//
// Además genera el sello de versión de la física (SIM_VERSION): un hash de los
// archivos compartidos. Se guarda en src/game/simVersion.js (lo lee el cliente) y en
// la función (game/version.js, que la devuelve en cada respuesta). Así, si la función
// desplegada es de otra versión que el juego, se nota: tests/sim-sync.test.js
// comprueba que las copias y el sello estén al día.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

// [origen en src/, destino en la función]
export const SHARED = [
  ['game/physics.js', 'game/physics.js'],
  ['game/replay.js', 'game/replay.js'],
  ['game/courses.js', 'game/courses.js'],
  ['game/roulette/rouletteCourse.js', 'game/roulette/rouletteCourse.js'],
  ['antibot/risk.js', 'antibot/risk.js'],
];
const root = new URL('../', import.meta.url);
const dest = new URL('supabase/functions/submit-hole/', root);

/**
 * Hash corto de los archivos compartidos tal y como están en src/ (el mismo cálculo sirven los tests).
 * Se normalizan los saltos de línea a LF: en Windows (core.autocrlf) los archivos llegan con CRLF
 * y, sin esto, el hash sería distinto del de CI (Linux) y el test fallaría allí.
 */
export function simVersion(srcRoot = root) {
  const h = createHash('sha256');
  for (const [from] of SHARED) {
    const text = readFileSync(new URL(`src/${from}`, srcRoot), 'utf8').replace(/\r\n/g, '\n');
    h.update(`${from}\n`).update(text);
  }
  return h.digest('hex').slice(0, 12);
}

const stamp = (v) => `// Generado por scripts/sync-functions.mjs: no editar a mano.\nexport const SIM_VERSION = '${v}';\n`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [from, to] of SHARED) {
    mkdirSync(new URL(to.replace(/[^/]+$/, ''), dest), { recursive: true });
    copyFileSync(new URL(`src/${from}`, root), new URL(to, dest));
  }
  const v = simVersion();
  writeFileSync(new URL('game/version.js', dest), stamp(v));
  writeFileSync(new URL('src/game/simVersion.js', root), stamp(v));
  console.log(`Física y antibots copiados a supabase/functions/submit-hole (versión ${v})`);
}
