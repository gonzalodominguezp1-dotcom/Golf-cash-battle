import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(here, '..', rel), 'utf8');
const panel = read('src/screens/partyPanel.js');
const sala = read('src/screens/sala.js');
const texts = read('src/screens/texts/sala.js');

test('(crear) sin sala, la pantalla Sala ofrece «Crear sala» (solo con nombre y en modo sala)', () => {
  assert.match(panel, /stage \? `<button type="button" class="primary" data-party-create="1">/);
  assert.match(panel, /box\.querySelectorAll\('\[data-party-create\]'\)\.forEach\(\(b\) => sc\.on\(b, 'click', \(\) => apply\(\(\) => svc\.create\(\)\)\)\)/);
  assert.match(texts, /createParty: 'Crear sala'/);
});

test('(crear) «Buscar sala» sin resultados enlaza a Amigos y el enlace tiene listener tras repintar', () => {
  assert.match(sala, /data-go="friends"/);
  assert.match(sala, /for \(const b of el\.querySelectorAll\('\[data-go\]'\)\) bsc\.on\(b, 'click', \(\) => router\.push\(b\.dataset\.go\)\);/);
  assert.match(texts, /searchFriends: 'Ver amigos'/);
});
