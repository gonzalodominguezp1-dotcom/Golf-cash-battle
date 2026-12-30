---
type: verification
title: Verificación — La Gran Operación — 2026-12-30
description: Comprobaciones del mapa ya unido con La Plaza de Las Ventas, antes de subirlo.
tags: [sdd, verification, mapas]
timestamp: 2026-12-30T17:30:00Z
topic: sdd
slug: gran-operacion
source_state: 2efb51eb unido con 7e7fcd49 (árbol de la unión, antes de su commit)
---

# Verificación — La Gran Operación — 2026-12-30

## Puerta general
- `node --test tests/*.test.js`, en cuatro partes → 2.976 bien, 0 fallos.
- `pnpm run build` → bien. `pnpm audit --prod` → sin vulnerabilidades conocidas.
- Construcción del modelo → 0 cruces entre 27 piezas, 0 muros de la física sin dibujar.
- Juego y servidor llevan el mismo catálogo (`sync:functions`, versión 702eb4994cbf). `physics.js` no cambia.

## Fuera de las mesas
- `mapsOnly: true`, índice 33. `MATCH_COURSE_COUNT` sigue en 32 y el desempate, en 17 mapas. Hay prueba en `tests/operacion-mapa.test.js`.
- Sin migraciones ni publicación de `submit-hole`.

## Juego real
- Capturas de los dos mapas nuevos sobre el código unido, consola limpia.

## Huecos conocidos
- Dificultad: media de 8,94 golpes; la spec pedía entre 9 y 12.
- **HERRAMIENTA-AUSENTE** — `deno check`: no está instalado. El código propio de `submit-hole` no cambia, solo su copia del catálogo.
- Sin ejecutar: sonido de oído y fluidez en un móvil real. Los prueba la persona.

## Vuelta atrás
- `git revert -m 1 <commit de la unión>` quita el mapa de la rama. No hay datos ni servidor que deshacer.

## Veredicto
Apto para la pantalla Mapas con esos huecos a la vista. No apto para mesas: falta aprobación, migración y publicación.
