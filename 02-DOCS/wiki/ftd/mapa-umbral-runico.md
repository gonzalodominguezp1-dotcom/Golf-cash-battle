---
author: Claude
branch: la-chaqueta-bionica-runas
status: in-progress
---

# El Umbral Rúnico (hoyo 25, índice 24)

## Intención

El usuario quiere un mapa lúgubre y misterioso de ruinas rúnicas en un bosque, parecido a sus tres imágenes, con tema
propio. Spec aprobada: [umbral-runico](../sdd/specs/umbral-runico.md). [Plan](../sdd/plans/umbral-runico.md).

## Alcance

- Dentro: trazado, física (salida orientada del portal), modelo de Blender, tema `runas`, sonido, tests y miniatura.
  Solo en Mapas (`mapsOnly: true`).
- Fuera: mesas online (sin migración ni despliegue), portal de vuelta, enemigos y puzles.

## Zonas

| Zona | Qué se decide |
|---|---|
| Calle inferior | ir por el oeste, entrar en el portal o pasar junto a él hacia el este |
| Oeste | más largo, con muros |
| Portal | tiro preciso: sale en la plataforma, mirando a la rampa |
| Este | runa de impulso, bloques que se deslizan y borde roto |
| Plataforma, rampa y plaza | bajar hasta el hoyo sorteando el brasero |

## Cómo está hecho

`01-TOOLS/blender/runas/trazado.py` define la pista una vez: escribe `trazado.json` y, con `--courses`, el hoyo en
`src/game/courses.js` entre las marcas `<runas>`. No se edita a mano. Un test comprueba que coinciden. El ambiente
`runas` se sintetiza en `src/game/audio.js`.

## Lista

- [x] Alta en `COURSE_SLOTS` (índice 24, `mapsOnly`; las partidas siguen con 23 hoyos) y copia del servidor
- [x] Sonido ambiente `runas` (escrito; **no se ha escuchado**)
- [x] Tests del mapa y tablas con el tema nuevo (la suite completa aún tiene 4 fallos, abajo)
- [ ] Modelo `public/models/runas-blender.glb` (T2)
- [ ] Miniatura `public/courses/course-25.webp` y su alta en `coursePreviewStatic.js` (T5)
- [ ] Capturas contra las referencias (T6) y correcciones (T7)
- [ ] Mirarlo en el navegador y prueba jugando

## Evidencia

- `node --test tests/umbral-runico.test.js`: 6 de 6 en verde.
- `node --test tests/sim-sync.test.js` tras `pnpm run sync:functions` (sello `a0c2970981a4`): 6 de 6 en verde.
- Dificultad, `node scripts/difficulty-lab.mjs "El Umbral Rúnico" --cell 1.2 --games 300` (jugadores simulados): media
  8,13, mediana 8, sin embocar en 20 0,0 %, el 82,3 % pasa por el portal. Con `--no-portal 0`: media 8,37. Antes de
  este alta se había anotado 8,06 libre y 11,01 por el este; esa medida del este no la he reproducido.
- Suite completa (`pnpm test`, 2026-12-25): 2499 tests, 2495 en verde y 4 fallos:
  - `course-preview`: falta el alta en `coursePreviewStatic.js` y la miniatura `course-25.webp` (T5).
  - `specials-env`, dos de `deadtree`: el test busca el material del árbol volcánico y `runas`, sin lava, construye
    el árbol seco (`environment.js`, `natureTree`) (T3 o decisión sobre el test).
  - `water-env`: el agua de `runas` tiene 1575 triángulos en calidad Baja y el tope es 1500 (T3).
- Ningún test avisa de que falta el modelo glb.
- Sin mirar en el navegador.

## Siguiente

T5: unir modelo, tema y alta, y la miniatura. Si cambian el trazado o la física: `trazado.py --courses` y
`pnpm run sync:functions`.
