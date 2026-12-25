---
author: Claude
branch: claude/epic-hawking-0rlzy1
status: in-progress
---

# Islas en las Nubes (hoyo 23, índice 22)

## Intención

Anillo de islas flotantes con ruinas, unidas por puentes sobre un mar de nubes, en una mañana dorada (tema
`skyIsles`). Par 9, máximo 20 golpes. Está en Mapas y en el sorteo de las mesas.

## Zonas

Coordenadas del juego (x, z); -z es hacia delante.

| Zona | Dónde | Qué hay |
|---|---|---|
| Salida | isla del portal, abajo a la izquierda (salida -12,5; 13,8) | portal y aro de runas |
| Inicial | cuesta e isla de las ruinas | templete, arco, muro caído, arena |
| Central | isla del cristal | fuente con cristal (muro octogonal), tambores de columna, viga giratoria |
| Avanzada | isla de las cascadas, cornisa y puente del norte; islote del mirador | muro caído, arena, cuestas, rampa |
| Hoyo | isla del arco, arriba a la derecha (copa 13; -14,8) | sillar que patrulla la entrada, tambores, arena |

## Rutas

Desde la isla del cristal hay tres caminos:

- **Seguro:** puente con barandilla a las cascadas, cornisa en cuesta (con precipicio a la izquierda) y puente del
  norte. Es el que siguen los `waypoints` de los bots.
- **Atajo del salto:** la rampa (hacia el este) cruza el vacío hasta el final de la cornisa. Si se le da flojo, la
  bola cae (el comentario del código pide unos tres cuartos de potencia).
- **Puente roto:** tabla estrecha, sin barandilla y cuesta arriba, hasta el mirador; de ahí, el puente del mirador
  llega a la isla del arco.

## Alturas

Tres niveles (`levels`): salida a 0 m, islas de ruinas, cristal y cascadas a 1 m, y mirador, cornisa alta e isla del
arco a 2,4 m. Los niveles **solo se ven**: la física es plana. Las que frenan la bola son las tres cuestas
(`slopes` con `base`): ruinas (0 → 1 m), cornisa (1 → 2,4 m) y puente roto (1 → 2,4 m). En el aire, la bola se
dibuja interpolando entre la altura del salto y la de la caída (`ballPose` en `terrain.js`).

## Vacío y reaparición

El centro del anillo y el otro lado del puente roto son huecos (`pits`) con `open: true`: el motor no dibuja pozo y
se ve el mar de nubes. Si la bola entra en un hueco, o aterriza fuera del contorno, vuelve parada al sitio del golpe
(`burn` en `physics.js`). El borde del vacío son muros salvo donde el camino no lleva barandilla.

## Componentes nuevos o ampliados

| Pieza | Dónde |
|---|---|
| Trazado, `levels`, huecos abiertos, `model.decks` | `src/game/courses.js` |
| Modelo de islas | `01-TOOLS/blender/islas/` (ver su README) → `public/models/islas-blender.glb` |
| Tema `skyIsles` y sus obstáculos, copa, rampa y arena | `themes.js`, `themeDecor.js` |
| Muros de piedra del tema | familia `stone` (`course.js`, `wallCorners.js`) |
| Mar de nubes (`theme.cloudSea`) | `render/assets/marNubes.js`, desde `environment.js` |
| Plantas del motor en los sitios del modelo, `lod1_` | `render/assets/floraModelo.js`, `courseModel.js` |
| Llamas de las antorchas de piedra (`fires` del modelo) | `render/assets/fuegoModelo.js`, `courseModel.js` |
| Pilares girados y ensanchados para tapar las puntas de los muros oblicuos (`cornerFit`), solo en hoyos con `model.decks` | `wallCorners.js`, `course.js` |
| Puentes del modelo (`decksOf`, `deckAt`): con el modelo cargado se ocultan los muros del motor sobre ellos | `courseModelRules.js`, `course.js` |
| Terreno a niveles y huecos abiertos | `terrain.js`, `course.js` |
| `ball.air` guarda el punto del salto (`lx`, `lz`), solo para dibujar | `physics.js` |

## Minimapa

`src/game/render/minimap.js`; se activa con `course.minimap: true` (vale para cualquier hoyo). Es una foto cenital
ortográfica de la escena real, hecha una vez al montar el hoyo o su modelo, sin copas de árboles ni nubes. Encima se
pintan la salida, el hoyo, los puentes, la ruta de los `waypoints` con flechas, la bola con su dirección y los rivales con
su color. Un toque o la tecla N lo amplía; se oculta en la vista completa del mapa.

También lo llevan los demás mapas grandes: [minimapas-mapas-grandes](minimapas-mapas-grandes.md).

## Rendimiento

El modelo va cuantizado y soldado, las plantas son instancias y las llamadas de dibujo se parten por cuadrantes. En calidad
baja no hay enredaderas ni sombras. Los árboles a menos de unos 3 m de la cámara se deshacen en punteado para no tapar el tiro.

## Mesas online

Entra en el sorteo con la migración `20261222120000_islas_nubes_online.sql` (`course_count` 23 y 20 golpes de máximo en el
índice 22). Orden obligatorio: primero desplegar `submit-hole` con su espejo al día y comprobar `sim_version`; después la
migración. Al revés, el servidor sortearía un hoyo que no sabe repetir.

Aplicado en producción el 2026-12-22: `submit-hole` desplegada (sim_version `03755847fd2e`, igual que la web), `course_count` 23.
La migración se ejecutó sola y se anotó con `migration repair`. **Falta** jugar una mesa en la que salga el hoyo.
**Ojo:** `20261207120000_roble_selva_online` no consta como aplicada en remoto y dejaría `course_count` en 19. No usar
`db push --include-all`.
