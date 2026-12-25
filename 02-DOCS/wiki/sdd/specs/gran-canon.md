---
author: Chakets (compañero, rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-gran-canon
status: approved
---

# El Gran Cañón (mapa y tema nuevos)

Estado: **plano aprobado por Chakets el 2026-12-24**. Construido, solo en Mapas; falta que Chakets y Gonzalo lo prueben para pasarlo a las mesas.

## Qué es

Mesas de roca roja sobre un cañón, con un tonel gigante (looping), molino de viento, torre de vigía, puentes de madera,
cactus y faroles. Referencias y plano: `02-DOCS/attachments/gran-canon/`. Tema nuevo `granCanon` (`canyon` ya es el de Bloques).

## Trazado

Sale de `01-TOOLS/blender/canon/trazado.py` → `trazado.json`; `plano.mjs` dibuja el plano con esos mismos números.
Física con piezas que ya existen: no se toca `physics.js`. Par 10, máximo 22.

- 2026-12-25: el tonel pasa de `w` 2,4 a 1,6. El barril mide 0,74 m por lado y sus muros de guarda y travesaños llegaban a 1,2 m: jugando se veía y se notaba demasiado ancho. El modelo de Blender no cambia (el tonel lo pinta el motor). Entre el tonel y el muro de x = 5,1 queda un paso de 14 cm para el centro de la bola: es el atajo de la derecha y se deja abierto a propósito.

## Criterios de aceptación

1. Lo construido coincide con el plano aprobado; el modelo sale del mismo trazado que la física.
2. Hay tres caminos: molino, tonel con salto corto y torre sin saltos. Los rivales medios no pasan de par + 2,5.
3. Una caída al vacío devuelve la bola al sitio del golpe.
4. Se ve como las referencias: roca, muros, madera y metal con texturas propias, sin costuras ni piezas flotando.
5. Sale en la pantalla Mapas (`mapsOnly: true`) y no en las mesas, el desempate ni el servidor.
6. `pnpm test` y `pnpm build` en verde.

## Evidencia

Medido el 2026-12-24 con `scripts/difficulty-lab.mjs` (jugador simulado con ruido 1, semilla 1):

| Camino | Partidas | Media | Mediana | p95 | Sin embocar en 22 |
|---|---|---|---|---|---|
| Libre (opciones por defecto) | 600 | 8,93 | 9 | 13 | 0 % |
| Tonel y salto corto | 200 | 9,22 | 9 | 13 | 0 % |
| Molino y salto grande | 200 | 10,85 | 10 | 16 | 0,5 % |
| Torre, sin saltos | 200 | 12,66 | 12 | 18 | 1,5 % |

- Las rutas se fuerzan prohibiendo las otras rampas o el puente de la torre, con `--cell 1.5`. Jugando libre, el 83 % va por el salto corto y el 17 % por el grande.
- El trazado del plano original, medido igual (200 partidas, `--cell 1.5`), da 9,16: el 11,2 que ponía el plano no se reproduce con estas opciones.
- Mínimo jugando perfecto: 4 golpes (`scripts/route-planner.mjs`).
- Rivales: nivel 0,85, 12,0 en las 12 partidas de `courses.test.js` (tope 12,5) y 11,7 en otras 60; nivel 0,7, 13,2 en 40. Todos embocan por debajo de 22.
- El par se queda en 10: con 9, los rivales pasarían de par + 2,5.

Modelo: `public/models/canon-blender.glb` (topes: 4 MB y 160.000 triángulos), hecho con `01-TOOLS/blender/canon/` desde `layout.json`.

Pasada visual (Haiku, en el navegador y a 844x390; revisada a mano): sin fallos graves ni errores de consola. Se retocaron
las aspas y la veleta del molino, el verde de los cactus, la testa de un muro del motor que asomaba bajo el green (tapada con roca, `tapon()`) y las
juntas de la albardilla. Solo se miraron capturas fijas: el parpadeo en movimiento queda por comprobar jugando.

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
