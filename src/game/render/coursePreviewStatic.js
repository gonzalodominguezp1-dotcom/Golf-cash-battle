// Parte ligera (sin three.js) de las vistas previas de mapas: el catálogo de WebP
// pre-renderizados de /public/courses y la distancia tee-hoyo. coursePreview.js la reexporta.

/**
 * Catálogo de imágenes estáticas 3D pre-renderizadas en formato WebP para carga instantánea (0 ms).
 * Cada asset se sirve directamente desde /public/courses/.
 */
export const STATIC_COURSE_PREVIEWS = {
  'Dentro del Volcán': '/courses/course-12.webp',
  'El Templo de la Selva': '/courses/course-16.webp',
  'El Glaciar': '/courses/course-17.webp',
  'El Viejo Roble': '/courses/course-18.webp',
  'El Santuario Celestial': '/courses/course-20.webp',
  'El Gran Estadio': '/courses/course-21.webp',
  'La Estación Orbital': '/courses/course-22.webp',
  'Islas en las Nubes': '/courses/course-23.webp',
  'La Galaxia Arcoíris': '/courses/course-24.webp',
  'El Gran Cañón': '/courses/course-25.webp',
  'El Umbral Rúnico': '/courses/course-26.webp',
  'El Estanque de las Luciérnagas': '/courses/course-27.webp',
  'Salón Arcade': '/courses/course-28.webp',
  'La Mansión Encantada': '/courses/course-29.webp',
  'El Barco del Kraken': '/courses/course-30.webp',
  'La Fortaleza de los Espectros': '/courses/course-31.webp',
  'La Gran Operación': '/courses/course-34.webp',
  'La Tumba del Faraón': '/courses/course-35.webp',
  'La Ruleta': '/courses/ruleta-casino.webp',
  'La Plaza de Las Ventas': '/courses/course-33.webp',
};

/** URL de la imagen estática de un mapa, o null si no tiene (hay que renderizarla con coursePreview.js). */
export function staticCoursePreview(course) {
  if (!course) return null;
  return course.previewUrl || STATIC_COURSE_PREVIEWS[course.name] || null;
}

/**
 * Calcula la distancia aproximada de tiro recto en metros entre el Tee y el Hoyo.
 *
 * @param {object} course Definición del mapa
 * @returns {number} Distancia en metros redondeada a un decimal
 */
export function getCourseDistance(course) {
  if (!course || !course.tee || !course.cup) return 0;
  const dx = course.cup[0] - course.tee[0];
  const dz = course.cup[1] - course.tee[1];
  return Math.round(Math.hypot(dx, dz) * 10) / 10;
}
