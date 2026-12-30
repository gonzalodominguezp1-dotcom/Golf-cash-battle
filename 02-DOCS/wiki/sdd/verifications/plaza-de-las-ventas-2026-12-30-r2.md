---
type: verification
title: Verificación — La Plaza de Las Ventas — 2026-12-30 (2)
description: Toros de una cabeza, banderillas más grandes, muros unidos y transparencias corregidas tras la primera prueba de la persona.
tags: [sdd, verification, mapas]
timestamp: 2026-12-30T17:00:00Z
topic: sdd
slug: plaza-de-las-ventas
source_state: 906d3fcd (con cambios; son los del commit que trae este fichero)
---

# Verificación — La Plaza de Las Ventas — 2026-12-30 (2)

## Pruebas
- Tests: 2.913 en cuatro tandas, 0 fallos. Después cambió la rejilla de la piel del toro: repetidos `ventas-*`, `obstaculos-*` y `determinism`, 0 fallos.
- `pnpm build`: pasa.
- `difficulty-lab`, 600 partidas: media 9,21, máximo 18, 0,0 % sin terminar. No se han vuelto a medir las dos rutas por separado.
- `hole-shots` en Alto (horizontal) y Bajo (390 x 844): sin errores. Vista general: 974 llamadas en Alto y 343 en Bajo.

## Lo pedido
- [x] Toros con una sola cabeza: test «todos con una cabeza y una cola».
- [x] Patas realistas: test de que la pezuña no resbala y los huesos no se estiran, y capturas.
- [x] Banderillas: de 2,8 y 2,4 m a 3,3 y 2,9 m; de 18 a 26 cm de grueso.
- [x] Muros de la explanada: el test «no hay muros invisibles» fallaba con el modelo anterior y pasa con este.
- [x] Transparencias: aclarado por piezas enteras y materiales a dos caras, vistos en capturas.
- [x] Caras montadas: de 291 a 18 m² (las que quedan, casi todas bajo el remate de la barrera).

## Capas no ejecutadas
- **HERRAMIENTA-AUSENTE** — `deno check`, y fluidez en un móvil real.
- **SUSTITUIDA** — movimiento de los toros: visto en capturas fijas y medido en tests, no en vídeo. No detecta si el trote resulta raro a la vista.
- Calidad Media: no capturada en esta ronda.

## Veredicto
Apto para que la persona lo vuelva a probar en Mapas. Siguen abiertos AC7, AC12, AC13 (minimapa) y `deno check`.
