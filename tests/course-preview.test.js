import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSE_SLOTS } from '../src/game/courses.js';
import { ANTES as COURSES } from './helpers/catalog.js';
import { getCoursePreview, getCourseDistance, preloadCoursePreviews } from '../src/game/render/coursePreview.js';

test('cálculo de distancia tee-hoyo para todos los mapas', () => {
  // Hoyo 1: Zigzag (tee [-2, 8.5], cup [2, -8.5] => 17.5m)
  const d1 = getCourseDistance(COURSES[0]);
  assert.equal(d1, 17.5);

  // Verificar que todos los hoyos tienen distancias positivas y coherentes
  for (let i = 0; i < COURSES.length; i++) {
    const dist = getCourseDistance(COURSES[i]);
    assert.ok(typeof dist === 'number' && dist >= 4 && dist < 70, `distancia de hoyo ${i + 1} debe ser coherente: ${dist}m`);
  }
});

test('getCoursePreview maneja entradas nulas o indefinidas sin fallar', () => {
  assert.equal(getCoursePreview(null), '');
  assert.equal(getCoursePreview(undefined), '');
  assert.equal(getCourseDistance(null), 0);
  assert.equal(getCourseDistance({}), 0);
});

test('preloadCoursePreviews ejecuta sin errores en entornos seguros', () => {
  assert.doesNotThrow(() => {
    preloadCoursePreviews(null);
    preloadCoursePreviews([]);
    preloadCoursePreviews(COURSES);
  });
});

test('getCoursePreview devuelve rutas estáticas WebP para todos los hoyos (0 ms)', () => {
  for (const course of COURSES) {
    const n = COURSE_SLOTS.indexOf(course) + 1;
    if (!n) continue; // retirado: sin imagen
    assert.equal(getCoursePreview(course), `/courses/course-${n}.webp`, `${course.name} debe usar /courses/course-${n}.webp`);
  }
});
