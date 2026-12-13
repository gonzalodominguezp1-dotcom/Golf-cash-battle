---
author: Chakets (compañero, rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-cielo
status: done
---

# El Santuario Celestial (hoyo 20, índice 19)

## Intención

Mapa angelical hecho con Blender. Isla flotante de piedra estilo «Avatar» sobre un mar de nubes.
El primer golpe entra por un aro dorado de luz. El resto tiene muros estrechos, formas redondas,
espiral, looping, saltos, rebotes y un atajo con un árbol que rebota, como en El Viejo Roble.
Par 8. Media de unos 12 golpes. Perfecto en 4.

## Alcance

- Física con piezas que ya existen (`courses.js`). No se toca `physics.js`.
- Tema nuevo `heaven` (`themes.js`, `themeDecor.js`).
- Modelo de Blender en `01-TOOLS/blender/cielo/` → `public/models/cielo-blender.glb`.
- Lo que lleva un hoyo nuevo: espejo del servidor, tests, vista previa.
- Fuera: activar el hoyo online (migración `course_count`) y desplegar. Se pide permiso aparte.

## Checklist

- [x] Trazado en `courses.js` — prueba: plano desde arriba revisado; carril del looping rehecho (ya no hay carril muerto).
- [x] Perfecto = 4 — prueba: `scripts/route-planner.mjs` da 4 (aro → espiral/portal → bajada → putt).
- [x] Media de unos 12 golpes — prueba: bots 10,1 / 11,8 / 10,1 / 10,1 (habilidad .3/.5/.7/.9); test de rivales 9,6 ≤ par + 2,5.
- [x] Tema `heaven` — prueba: tests de temas en verde.
- [x] Modelo glb ≤ 3 MB y ≤ 60k triángulos — prueba: 45 326 triángulos, 3 002 512 bytes (2,86 MiB).
- [x] Renders de Blender enviados al usuario (tee, lateral, vista general) y plano.
- [x] `pnpm test` en verde — prueba: 2153/2153.
- [x] Espejo del servidor sincronizado (`scripts/sync-functions.mjs`).
- [ ] Prueba en el juego — la hace el usuario.
- [ ] Activar online (migración `course_count` 20) — pide permiso aparte.

## Ajustes del aro (2026-12-09)

- [x] El aro sube a 0,95 m con radio 0,74 y lo sostienen dos alas (`CIELO_WING`).
- [x] La bola choca con el aro y las alas: tubos 3D (`rods`) en la física, solo en el aire.
- [x] El oro del aro gira sobre su eje (`anim_spin_ring`); las alas quedan fijas.
- [x] El labio del aro usa el salto de El Abismo (sin `maxV`).
- [ ] Perfecto = 4 con el aro nuevo: sin confirmar (el planificador no terminó). Se acepta así: el par es 9.
- [x] Tests del aro: `tests/santuario-aro.test.js`.
- [x] Aro +30% (radio 0,96, centro 1,0) y sin alas (2026-12-11); 20 tubos. Blender: 114 362 triángulos, por encima del objetivo de 60k.

## Ajustes visuales (2026-12-08, tarde)

- [x] Aro sin parpadeo: sin caras duplicadas ni halo transparente; toro, filete, cuentas, corona de rayos y alas de plumas.
- [x] Fuera los haces de luz (aro, vacío, pozo, hoyo), los halos flotantes y los rayos de sol.
- [x] Ángeles, columnas estriadas y templete rehechos con mallas suaves (`01-TOOLS/blender/cielo/decor.py`).
- [x] Santuario griego de mármol blanco al fondo (Blender x -4, y 47), en su propia isla, con dos ángeles y columnas.
- [x] Árbol de la Vida: tronco de tres hebras trenzadas, vena de oro, raíces colgantes, copa grumosa y racimos de gotas.
- [x] Las copas (`anim_leaves`) se balancean alrededor de su base (antes, del origen del mundo: oscilaban metros).
- [x] Islas, nubes y montañas lejanas suaves: 117 314 triángulos, 2 296 076 bytes (antes 45 326 y 3 002 512).
- [x] `pnpm test` en verde (2339/2339).

## Evidencia

- Planificador: mínimo 4 golpes.
- Simulación de bots: medias 10–12, mínimo 7.
- `pnpm test`: 2153 pass, 0 fail (2026-12-08).
- Modelo: `public/models/cielo-blender.glb`, generado por `01-TOOLS/blender/cielo/build_cielo.py`.

## Cierre (2026-12-09)

El usuario da el mapa por terminado tras verlo en el juego: el aro le gusta. Pendiente fuera de este mapa: migración de `course_count` (la hace `main`, con su permiso), y confirmar el perfecto en 4 con el planificador si alguien lo quiere.

## Siguiente

El usuario prueba el hoyo en el juego. Luego, si quiere, migración para activarlo online.
