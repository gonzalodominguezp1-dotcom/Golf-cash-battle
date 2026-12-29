#!/usr/bin/env node
// Arranque obligatorio de la rama de Gonzalo (la-yuinta-mangante). Hook del equipo, aparte de rsc.
//   inicio  (SessionStart): baja origin/main y lo mezcla, instala dependencias y deja rsc en la versión de .rsc.json.
//   puerta  (PreToolUse):   en la rama de Gonzalo no deja editar sin skills o sin origin/main.
// Si Gonzalo abre en otra rama (se le reconoce por su nombre o correo de git) solo se instala rsc. Para los demás no hace nada. Ficha: 02-DOCS/wiki/ftd/arranque-obligatorio-gonzalo.md
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const RAMA = 'la-yuinta-mangante';
const ES_GONZALO = /gonzalodominguezp1|yuinta/i;
const modo = process.argv[2];
const raiz = process.env.CLAUDE_PROJECT_DIR || process.cwd();

const git = (...args) => execFileSync('git', args, { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }).trim();
const intenta = (fn) => { try { fn(); return true; } catch { return false; } };
const alDia = () => intenta(() => git('merge-base', '--is-ancestor', 'origin/main', 'HEAD'));

function manifiesto() {
  try { return JSON.parse(readFileSync(join(raiz, '.rsc.json'), 'utf8')); } catch { return {}; }
}
function faltan() {
  return (manifiesto().skills || []).filter((id) => !existsSync(join(raiz, '.claude', 'skills', id, 'SKILL.md')));
}
function ordenSync() {
  const v = String(manifiesto().catalogVersion || '');
  return /^\d+\.\d+\.\d+$/.test(v) ? `pnpm dlx @ericrisco/rsc@${v} sync` : null;
}

function instalada() {
  try { return readFileSync(join(raiz, '.rsc', '.version'), 'utf8').trim(); } catch { return ''; }
}
/** ¿Está rsc sin instalar o por detrás de la versión que declara el proyecto? Una más nueva vale. */
function rscViejo() {
  const quiere = String(manifiesto().catalogVersion || '').split('.').map(Number), tiene = instalada().split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((tiene[i] || 0) !== (quiere[i] || 0)) return (tiene[i] || 0) < (quiere[i] || 0);
  }
  return false;
}
/** rsc se actualiza solo y anota su versión en .rsc.json: si es lo único cambiado, se descarta para poder mezclar. */
function descartaVersionSola() {
  if (git('diff', '--name-only', 'HEAD') !== '.rsc.json') return;
  const sinVersion = (texto) => JSON.stringify({ ...JSON.parse(texto), catalogVersion: null });
  if (sinVersion(git('show', 'HEAD:.rsc.json')) === sinVersion(readFileSync(join(raiz, '.rsc.json'), 'utf8'))) git('checkout', 'HEAD', '--', '.rsc.json');
}

function mezclaMain(avisos) {
  if (!intenta(() => git('fetch', '--quiet', 'origin', 'main'))) avisos.push('NO se pudo bajar origin/main (¿sin red?). Reinténtalo antes de cambiar nada.');
  if (!alDia()) {
    intenta(descartaVersionSola);
    // diff y no status: rsc sync reescribe archivos con otros finales de línea sin cambiar su contenido.
    if (!intenta(() => git('diff', '--quiet', 'HEAD'))) {
      avisos.push('Falta origin/main y hay cambios sin confirmar: confírmalos y ejecuta `git merge origin/main` antes de seguir.');
    } else if (intenta(() => { git('checkout', '--', '.'); git('merge', '--no-edit', 'origin/main'); })) {
      avisos.push('Se ha mezclado origin/main en la rama.');
    } else {
      intenta(() => git('merge', '--abort'));
      avisos.push('origin/main choca con esta rama: ejecuta `git merge origin/main` y resuelve los conflictos antes de seguir.');
    }
  }
}

function inicio(enSuRama) {
  const avisos = [];
  // rsc también se actualiza en segundo plano al abrir: se le dice que ya hay una instalación en marcha
  if (instalada() && rscViejo()) intenta(() => writeFileSync(join(raiz, '.rsc', 'auto-update.json'), `${JSON.stringify({ from: instalada(), to: manifiesto().catalogVersion, startedAt: new Date().toISOString(), reported: true }, null, 2)}\n`));
  if (enSuRama) mezclaMain(avisos);
  const lento = (orden) => intenta(() => execSync(orden, { cwd: raiz, stdio: 'ignore', timeout: 180000 }));
  if (!existsSync(join(raiz, 'node_modules')) && !lento('pnpm install --frozen-lockfile')) avisos.push('Falló `pnpm install`.');
  const orden = ordenSync();
  if ((faltan().length || rscViejo()) && orden) {
    lento(orden);
    avisos.push(!faltan().length && !rscViejo()
      ? `RSC ${instalada()} y las skills se acaban de instalar: lee \`.claude/skills/suggest/SKILL.md\` y usa las skills desde ya.`
      : `No se pudo instalar RSC. Ejecuta \`${orden}\` antes de cambiar nada.`);
  }
  if (!enSuRama) {
    process.stdout.write(`===== Gonzalo: arranque =====\n${avisos.join('\n') || `RSC ${instalada()} al día.`}\nSu rama de trabajo es ${RAMA}: cámbiate a ella antes de tocar nada (CLAUDE.md).\n`);
    return;
  }
  process.stdout.write(`===== Rama de Gonzalo: arranque obligatorio =====\n${avisos.join('\n') || `origin/main, RSC ${instalada()} y skills al día.`}\nSigue la sección «Antes de cambiar nada en la rama de Gonzalo» de CLAUDE.md.\n`);
}

function puerta() {
  const motivos = [];
  const sin = faltan();
  if (sin.length) motivos.push(`faltan ${sin.length} skills: ejecuta \`${ordenSync()}\``);
  if (!alDia()) motivos.push('la rama no tiene lo último de origin/main: ejecuta `git fetch origin main` y `git merge origin/main`');
  // Con una mezcla a medias hay que poder editar para resolver los conflictos.
  if (!motivos.length || existsSync(resolve(raiz, git('rev-parse', '--git-path', 'MERGE_HEAD')))) return;
  process.stdout.write(JSON.stringify({ hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: `Rama de Gonzalo sin preparar: ${motivos.join('; ')}.`,
  } }));
}

// Si algo falla aquí, no se bloquea la sesión.
intenta(() => {
  const enSuRama = git('rev-parse', '--abbrev-ref', 'HEAD') === RAMA;
  if (modo === 'puerta') {
    if (enSuRama) puerta();
    return;
  }
  const quien = ['user.name', 'user.email'].map((k) => { try { return git('config', k); } catch { return ''; } }).join(' ');
  if (enSuRama || ES_GONZALO.test(quien)) inicio(enSuRama);
});
