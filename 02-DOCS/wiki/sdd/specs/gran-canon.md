---
author: Chakets (compañero, rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-gran-canon
status: draft
---

# El Gran Cañón (mapa y tema nuevos)

Estado: **plano pendiente del visto bueno**. No se modela ni se toca el juego hasta tenerlo.

## Qué es

Mesas de roca roja sobre un cañón, con un tonel gigante (looping), molino de viento, torre de vigía, puentes de madera,
cactus y faroles. Referencias y plano: `02-DOCS/attachments/gran-canon/`. Tema nuevo `granCanon` (`canyon` ya es el de Bloques).

## Trazado

Sale de `01-TOOLS/blender/canon/trazado.py` → `trazado.json`; `plano.mjs` dibuja el plano con esos mismos números.
Física con piezas que ya existen: no se toca `physics.js`. Par 10, máximo 22 (provisional hasta la medición fina).

## Criterios de aceptación

1. Lo construido coincide con el plano aprobado; el modelo sale del mismo trazado que la física.
2. Hay tres caminos: molino, tonel con salto corto y torre sin saltos. Los rivales medios no pasan de par + 2,5.
3. Una caída al vacío devuelve la bola al sitio del golpe.
4. Se ve como las referencias: roca, muros, madera y metal con texturas propias, sin costuras ni piezas flotando.
5. Sale en la pantalla Mapas (`mapsOnly: true`) y no en las mesas, el desempate ni el servidor.
6. `pnpm test` y `pnpm build` en verde.

## Reparto

| Trabajo | Quién |
|---|---|
| Leer y localizar ficheros | Haiku |
| Trazado en `courses.js`, dificultad y tests del hoyo (primero: congela la geometría) | Opus 5.6, medium |
| Terreno, roca, césped, muros y puentes en Blender | Opus 5.6, medium |
| Tonel, vagoneta, balancín, tema, luz y ambiente en el motor | Opus 5.6, medium |
| Atrezo en Blender: cactus, faroles, torre, molino, matas | Sonnet 5.6, low |
| README, ficha, vista previa y sincronizado | Sonnet 5.6, low |
| Pasada visual en el navegador: uniones, texturas, luces, oclusión, materiales | Haiku |

## Fuera de alcance

Mesas online (migración y despliegue): solo tras el visto bueno de Chakets y Gonzalo.
