// Transición de «Mesa elegida»: la geometría de la capa que se retira en diagonal (tierWipe.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { easeInOutCubic, wipeClipPath, wipeMaskImage, wipeRegion, WIPE_FEATHER, WIPE_MS } from '../src/screens/tierWipe.js';

const area = (pts) => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(s) / 2;
};

test('en progreso 0 la capa cubre toda la mesa; en 1 ya no cubre nada', () => {
  assert.equal(area(wipeRegion(300, 100, 0)), 300 * 100);
  assert.equal(wipeRegion(300, 100, 400).length < 3 ? 0 : area(wipeRegion(300, 100, 400)), 0);
});

test('el frente es diagonal (x + y = c) y avanza de arriba-izquierda a abajo-derecha', () => {
  const w = 200, h = 100;
  const half = area(wipeRegion(w, h, (w + h) / 2));
  const total = w * h;
  // la parte que queda con el color anterior es el triángulo de la esquina inferior-derecha: más de la mitad al 50%
  assert.ok(half > 0 && half < total);
  for (const [x, y] of wipeRegion(w, h, 120)) assert.ok(x + y >= 120 - 1e-9, `vértice fuera del semiplano: ${x},${y}`);
});

test('área que queda con el color anterior decrece de forma monótona', () => {
  let prev = Infinity;
  for (let i = 0; i <= 20; i++) {
    const a = area(wipeRegion(240, 90, (240 + 90) * (i / 20)).length >= 3 ? wipeRegion(240, 90, (240 + 90) * (i / 20)) : []);
    assert.ok(a <= prev + 1e-6);
    prev = a;
  }
  assert.equal(prev, 0);
});

test('easing: 0 → 0, 1 → 1, y simétrico alrededor de 0,5', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(Math.abs(easeInOutCubic(0.5) - 0.5) < 1e-12);
  assert.ok(Math.abs(easeInOutCubic(0.2) + easeInOutCubic(0.8) - 1) < 1e-12);
});

// máscara del borde suave: [transparente %, opaco %] de linear-gradient(135deg, transparent A%, #000 B%)
const stops = (s) => {
  const m = s.match(/^linear-gradient\(135deg, transparent (-?[\d.]+)%, #000 (-?[\d.]+)%\)$/);
  assert.ok(m, `máscara inesperada: ${s}`);
  return [Number(m[1]), Number(m[2])];
};

test('máscara: en 0 la capa del color anterior es opaca entera; en 1 ya es transparente entera', () => {
  const [a0, b0] = stops(wipeMaskImage(0));
  assert.ok(b0 <= 0, `en 0 el tramo opaco debe empezar en la esquina superior-izquierda: ${b0}`);
  assert.ok(a0 < b0);
  const [a1] = stops(wipeMaskImage(1));
  assert.ok(a1 >= 100, `en 1 el tramo transparente debe llegar a la esquina inferior-derecha: ${a1}`);
});

test('máscara: el color anterior se funde en una banda del ancho del difuminado y avanza en diagonal', () => {
  let prev = -Infinity;
  for (let i = 0; i <= 20; i++) {
    const [a, b] = stops(wipeMaskImage(i / 20));
    assert.ok(Math.abs(b - a - WIPE_FEATHER) < 0.011, `banda de ${b - a}% en vez de ${WIPE_FEATHER}%`);
    assert.ok(a >= prev - 1e-9, 'la banda no retrocede');
    prev = a;
  }
  assert.ok(WIPE_FEATHER >= 14 && WIPE_FEATHER <= 18);
  const [a, b] = stops(wipeMaskImage(0.5, 10));
  assert.ok(Math.abs(b - a - 10) < 0.011);
});

test('máscara: el progreso fuera de rango se acota a 0..1', () => {
  assert.equal(wipeMaskImage(-0.5), wipeMaskImage(0));
  assert.equal(wipeMaskImage(1.7), wipeMaskImage(1));
});

test('clip-path válido en todo el recorrido y duración razonable', () => {
  for (const p of [0, 0.25, 0.5, 0.75, 1]) assert.match(wipeClipPath(320, 120, p), /^polygon\(/);
  assert.ok(WIPE_MS >= 400 && WIPE_MS <= 800);
});
