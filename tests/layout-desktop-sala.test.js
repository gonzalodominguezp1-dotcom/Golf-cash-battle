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

test('(a) móvil: la regla de escritorio no aparece fuera de su @media min-width: 900px', () => {
  const withoutDesktop = css.replace(mediaBody(css, '@media (min-width: 900px)'), '');
  assert.doesNotMatch(withoutDesktop, /max-width:\s*none/);
});
