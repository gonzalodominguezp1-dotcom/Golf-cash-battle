import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, '..', 'src/screens/sala.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// Cuerpo del primer bloque @media cuyo encabezado contiene `head` (balanceo de llaves).
function mediaBody(src, head) {
  const start = src.indexOf(head);
  if (start < 0) return null;
  const open = src.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(open + 1, i); }
  }
  return null;
}

test('(a) escritorio: la sala ocupa todo el ancho y alto de la ventana (≥900 px)', () => {
  const body = mediaBody(css, '@media (min-width: 900px)');
  assert.ok(body, 'falta un bloque @media (min-width: 900px) en sala.css');
  assert.match(body, /\.screen\.sala\s*\{[^}]*max-width:\s*none/);
  assert.match(body, /\.screen\.sala\s*\{[^}]*width:\s*100%/);
  assert.match(body, /\.screen\.sala\s*\{[^}]*min-height:\s*100dvh/);
  assert.match(body, /\.screen\.sala\s*\{[^}]*padding:\s*24px\s+32px/);
  assert.match(body, /\.sala \.sala-body\s*\{[^}]*padding-left:\s*0/);
});

test('(a) escritorio: rejilla con zonas explícitas (sin escalonado) y envoltorios vacíos ocultos', () => {
  const body = mediaBody(css, '@media (min-width: 900px)');
  assert.match(body, /\.sala \.sala-body\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+360px/);
  assert.match(body, /grid-template-areas:\s*"notice notice"\s*"room search"\s*"race search"\s*"tables search"/);
  assert.match(body, /\.sala \.sala-body > \.sala-notice\s*\{[^}]*grid-area:\s*notice/);
  assert.match(body, /\.sala \.sala-body > section\[data-sala="room"\]\s*\{[^}]*grid-area:\s*room/);
  assert.match(body, /\.sala \.sala-body > \[data-sala-race\]\s*\{[^}]*grid-area:\s*race/);
  assert.match(body, /\.sala \.sala-body > \[data-sala-tables\]\s*\{[^}]*grid-area:\s*tables/);
  assert.match(body, /\.sala \.sala-body > section\[data-sala="search"\]\s*\{[^}]*grid-area:\s*search/);
  assert.match(body, /\[data-sala-race\]:empty,\s*\[data-sala-tables\]:empty\s*\{[^}]*display:\s*none/);
});

test('(a) móvil: la regla de escritorio no aparece fuera de su @media min-width: 900px', () => {
  const withoutDesktop = css.replace(mediaBody(css, '@media (min-width: 900px)'), '');
  assert.doesNotMatch(withoutDesktop, /max-width:\s*none/);
});
