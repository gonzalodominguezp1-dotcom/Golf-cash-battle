---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica
status: in-progress
---
# Efectos de las bolas legendarias

## Intent
Cada legendaria cambia tres momentos: el avance (estela o rastro, nunca los dos), el choque y el hoyo, con un objeto 3D
propio. Golpe, reposo y aura se quedan como están. Solo imagen: ni física, ni azar de la simulación, ni tiempo de juego.
Diseño: `02-DOCS/attachments/efectos-bolas/blueprint-legendarias.md`.

## Fases
- [x] 1. Pieza común `HoleProp`, Dragón Carmesí y Rey del Mes. **Falta el visto bueno en el juego.**
- [ ] 2. Las demás legendarias.

## Cómo funciona (`src/game/render/skins/`)
- `holeProp.js`: un objeto por bola en `HOLE_PROPS`. Nace al embocar, dura 1,8 s como mucho (se recorta) y se libera al
  acabar, en `reset`, en `dispose` y al cambiar de calidad. No existe en Baja. Una o dos llamadas de dibujo.
  `HolePrimer` calcula antes las mallas y compila sus shaders, para que embocar no dé un tirón.
- `meshKit.js`: piezas para modelar en código (caras, tubos, púas, bolas).
- Dragón Carmesí: `dragonRibbon.js` (estela: cuerpo, cresta, garras y llamas), marca `claws` y `holeDragon.js`.
- Rey del Mes: `GROUND_LOOKS.rank_mensual_oro` con rollo (`roll`, misma llamada de dibujo), marca `shield`, que se ajusta
  a la cara del muro, y `holeCrown.js`. Sin estela en ninguna calidad (`CARPET_FX` en `skins.js`).
- Con la bola ya en el hoyo se ocultan aura y capa de las bolas con objeto: así cabe en el presupuesto. Vuelven en `reset`.

## Añadir otra legendaria
1. Un archivo `holeX.js` que exporte `{ life, face?, solid, fx?, uniforms, pose }` (contrato en la cabecera de
   `holeProp.js`) y su línea en `HOLE_PROPS`.
2. En `SIG` de `skinFx.js`: `ribbonLook` o `ground`, `stamps`, `calm` y `quietSink`.
3. Añadir su id a `READY` en `tests/skin-fx-legendary.test.js`.

## Llamadas de dibujo persistentes (máximo medido: avance / choque / hoyo)
| Bola | Baja | Media | Alta |
|---|---|---|---|
| Dragón Carmesí | 2 / 2 / 2 | 3 / 4 / 5 | 4 / 5 / 5 |
| Rey del Mes | 1 / 2 / 2 | 2 / 4 / 5 | 3 / 5 / 5 |

## Comprobado
- `tests/skin-fx-legendary.test.js`: presupuesto, memoria, Baja sin objeto, 1,8 s, Rey sin estela, reducir movimiento.
- Capturas de los efectos reales en un Chromium sin ventana, fuera del juego: sin errores de shader; las míticas, igual.
- Categorías nuevas, marcador al cargar y evolución apagada: `tests/skins-categorias.test.js` y `skins-catalog.test.js`.
- `pnpm test` en verde (2026-12-27). Build, Deno y navegador: no ejecutados (lo prueba el compañero).
- Falta: verlo en partida y medir en un móvil real.
