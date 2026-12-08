---
author: Chakets (compañero, rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-cielo
status: in-progress
---

# El Santuario Celestial (hoyo 20, índice 19)

## Intención

Mapa angelical hecho con Blender. Isla flotante de piedra estilo «Avatar» sobre un mar de nubes.
El primer golpe entra por un aro dorado de luz. El resto tiene muros estrechos, formas redondas,
espiral, looping, saltos, rebotes y un atajo con un árbol que rebota, como en El Viejo Roble.
Media de unos 12 golpes. Perfecto en 4.

## Alcance

- Física con piezas que ya existen (`courses.js`). No se toca `physics.js`.
- Tema nuevo `heaven` (`themes.js`, `themeDecor.js`).
- Modelo de Blender en `01-TOOLS/blender/cielo/` → `public/models/cielo-blender.glb`.
- Lo que lleva un hoyo nuevo: espejo del servidor, tests, vista previa.
- Fuera: activar el hoyo online (migración `course_count`) y desplegar. Se pide permiso aparte.

## Checklist

- [ ] Trazado en `courses.js` — prueba: plano desde arriba revisado.
- [ ] Perfecto = 4 — prueba: `scripts/route-planner.mjs`.
- [ ] Media de unos 12 golpes — prueba: simulación con tiros imperfectos.
- [ ] Tema `heaven` — prueba: tests de temas en verde.
- [ ] Modelo glb ≤ 3 MB y ≤ 60k triángulos — prueba: salida del script de Blender.
- [ ] Renders de Blender enviados al usuario.
- [ ] `pnpm test` en verde.
- [ ] Espejo del servidor sincronizado (`scripts/sync-functions.mjs`).

## Evidencia

(pendiente)

## Siguiente

Validar el trazado con el planificador de rutas.
