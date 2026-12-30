---
type: verification
title: Verificación — La Plaza de Las Ventas — 2026-12-30
description: Pruebas del hoyo 33 antes de que la persona lo juegue; faltan su visto bueno y deno check.
tags: [sdd, verification, mapas]
timestamp: 2026-12-30T16:00:00Z
topic: sdd
slug: plaza-de-las-ventas
source_state: b5423b0d (con cambios; son los del commit que trae este fichero)
---

# Verificación — La Plaza de Las Ventas — 2026-12-30

`origin/main` no tenía nada que la rama no tuviera: no hubo que unir.

## Pruebas
- Tests: 2.912 en cuatro tandas, 0 fallos. Después solo cambió `obstaculos-juego` (un test más), repetido solo: 10 de 10. `ventas-piezas` va aparte: 16 de 16.
- `pnpm build`: pasa. `pnpm audit --prod`: sin vulnerabilidades.
- `difficulty-lab`, 600 partidas: media 9,21, máximo 20, 0,0 % sin terminar.
- `hole-shots` en Alto (horizontal), Medio y Bajo (390 x 844): sin errores de consola.

## Criterios
- [x] AC1, AC2, AC5, AC9, AC10: `tests/ventas-trazado.test.js`. AC5, además, en captura.
- [x] AC3: `tests/ventas-piezas.test.js`. Nada sale de la caja, pero queda hueco: la bola se para a 6 cm de los costados y a 10 cm de cabeza y cola (4 cm en los demás mapas).
- [x] AC4 y AC6: vistos en capturas de cerca.
- [ ] AC7: la fachada y el ruedo se reconocen en captura; falta el visto bueno de la persona.
- [x] AC8: 0,0 % sin terminar. Medios 9,46 y callejón 9,01, medidos antes en el día con este mismo trazado.
- [x] AC11.
- [ ] AC12: en 12 paradas fijas nada tapa la bola, en vertical y en horizontal. Nadie lo ha jugado entero.
- [ ] AC13: solo en Mapas (test) y miniatura vista. El minimapa está activado, pero no se ha mirado.

## Vuelta atrás
`git revert` del commit. No hay migraciones y el mapa no entra en mesas.

## Capas no ejecutadas
- **HERRAMIENTA-AUSENTE** — `deno check`: deno no está en este equipo y nada lo sustituyó. En `supabase/functions` solo cambian las copias de `courses.js` y `version.js`.
- **HERRAMIENTA-AUSENTE** — lint y cobertura: el proyecto no los tiene.
- **HERRAMIENTA-AUSENTE** — sonido y fluidez en un móvil real: nadie los ha comprobado.

## Hallazgos descartados
- `ventas-trazado` y `obstaculos-juego` cortados a los 100 s: era el límite puesto a la orden con el equipo cargado. A solas pasan en 28 y 55 s.

## Veredicto
**No cerrado.** Faltan AC7, AC12, AC13 (minimapa) y `deno check`. Apto para probarlo en Mapas; no apto para desplegar el servidor.
