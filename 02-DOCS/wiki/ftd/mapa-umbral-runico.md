---
author: Chakets
branch: la-chaqueta-bionica-runas
status: in-progress
---

# El Umbral Rúnico (hoyo 26, índice 25)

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
| Este | runa de impulso, bloques que se deslizan y borde roto por dentro |
| Plataforma, rampa y plaza | bajar hasta el hoyo sorteando el brasero |

## Cómo está hecho

`01-TOOLS/blender/runas/trazado.py` define la pista una vez: escribe `trazado.json` y, con `--courses`, el hoyo en
`src/game/courses.js` entre las marcas `<runas>`. No se edita a mano. Un test comprueba que coinciden. El ambiente
`runas` se sintetiza en `src/game/audio.js`.

## Lista

- [x] Alta en `COURSE_SLOTS` (índice 25, `mapsOnly`; las partidas siguen con 23 hoyos) y copia del servidor
- [x] Sonido ambiente `runas` (escrito; **no se ha escuchado**)
- [x] Modelo `public/models/runas-blender.glb`: 148.352 triángulos, 4,67 MB
- [x] Miniatura `public/courses/course-26.webp`, hecha con la vista general del juego (`capture-course-previews` la
  sacaba clara y sin el fondo: si se regenera con ese guion, se pierde)
- [x] Capturas contra las referencias y correcciones: cámara, musgo, runa de impulso, niebla, árboles
- [ ] Prueba jugando (usuario y Gonzalo) y fluidez en un móvil real
- [ ] Añadirlo a las mesas, solo cuando lo pidan: quitar `mapsOnly`, migración y redespliegue de `submit-hole`

## Evidencia

Detalle en la [verificación](../sdd/verifications/umbral-runico-2026-12-25.md).

- Dificultad (`difficulty-lab`, 600 partidas): libre 8,06; oeste 8,05; este 11,01; sin embocar en 20, 0,0 %.
- Rivales: 200 de 200 embocan con habilidad 0,85 y con 0,6.
- Pilares bajos junto a la salida y la plaza: altos, tapaban la cámara (`01-TOOLS/blender/runas/camaras.py`).

## Correcciones tras jugarlo (2026-12-25)

- Muros cortados: el foso iba justo por el eje de los muros y `openEdges` ocultaba tramos según el redondeo (toda la
  barandilla este de la plaza y la rampa y casi todo el interior oeste). `trazado.py` lo aparta 5 cm (`HOLGURA`), como en
  El Gran Cañón, y solo llega al borde donde falta el muro.
- Muro fuera del mapa: los dos bordes rotos de fuera dibujaban su límite, flotando más allá del vacío. Ya no se dibuja.
- Las columnas caídas arrancan 15 cm dentro del borde: su poste asomaba por fuera.
- Musgo a rayas: la textura del muro (`runeWalls.js`) solo se repetía en un eje.
- La física no cambia: mismas caídas y rebotes. Los huecos de `ROTO_DENTRO` y `ROTO_FUERA` son a propósito.

### Muros en los límites (segunda ronda)

Seis capturas del móvil con huecos marcados. Eran de `main`, sin el arreglo de arriba: cuatro ya estaban resueltos en la
rama. En las otras dos quedaban zonas de caída que se leían como fallos, y ahora llevan muro:

- El borde este por fuera, junto al primer bloque (x 12,5, z de -4,6 a -3,3).
- Los dos lados de la rampa, en la plataforma (z -9,3).

Quedan cuatro zonas de caída, y en ellas la bola vuelve al punto del golpe: el este por dentro (x 9,5), la esquina del
sureste, el desagüe de la plaza y la escalera rota frente a la salida. Un test lo comprueba. Para abrir o cerrar una:
`ROTO_FUERA` y `ROTO_DENTRO` en `trazado.py`.

### En `malla.py`: falta reexportar el modelo

Cambios hechos sin Blender. **El juego sigue con el `.glb` anterior** hasta que se regenere con los comandos de
`01-TOOLS/blender/runas/README.md`.

- `malla.py` fallaba con el trazado corregido: al apartar el foso 5 cm quedaba una tira de suelo que unía los dos macizos.
  Ahora toma los fosos exactos de `trazado.py`.
- Césped a picos en los puentes: las losas sueltas no llegaban al tablero. Cada extremo lleva 40 cm de piedra de lado a
  lado y el borde con el césped se redondea.
- Dientes al pie del muro (sureste y otros tramos de fuera): el terreno bajaba al foso justo en el borde y asomaba la
  niebla. Ahora baja a mitad del macizo.
- [ ] Regenerar `runas-blender.glb`, pasar `comprobar.py` y mirarlo en el juego

## Siguiente

Prueba jugando. Si cambian el trazado o la física: `trazado.py --courses` y `pnpm run sync:functions`.

## Mesas (2026-12-28)

Entra en el sorteo de las partidas locales y online: se quitó `mapsOnly` y la migración
`20261228120000_seis_mapas_online.sql` pone `course_count` 29 y 20 golpes de máximo en el índice 25.
Lo que se ha comprobado y el estado en producción: [mesas-seis-mapas](mesas-seis-mapas.md).
