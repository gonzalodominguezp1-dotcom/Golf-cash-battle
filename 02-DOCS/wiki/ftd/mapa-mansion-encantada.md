---
author: Claude
branch: claude/relaxed-lovelace-13xg67
status: in-progress
---

# La Mansión Encantada (hoyo 29, índice 28)

## Intención

El usuario pidió (2026-12-27) un mapa de mansión encantada que se juegue fuera y dentro de la casa, de los más largos del
juego: 14-15 golpes de media, 10 el recorrido perfecto y 25 de máximo.

## Alcance

- Dentro: trazado y física, modelo de Blender, tema `mansion`, obstáculos propios, sonido, tests y miniatura. Solo en
  Mapas (`mapsOnly: true`, hasta el 2026-12-28). Par 14, `maxStrokes` 25.
- Fuera: mesas online (sin migración ni despliegue), reflejos reales en el espejo.

## Zonas

La física es plana: las plantas no se superponen, cada sala ocupa su sitio y la altura (`levels`, `slopes`) solo se ve.

| Zona | Dónde | Qué se decide |
|---|---|---|
| Verja y cementerio | fuera | por dónde pasar entre las lápidas (rebotes), o el atajo: acelerador, rampa y rebote en el árbol muerto, que manda la bola al jardín pasado el puente |
| Jardín muerto | fuera | con cuánta fuerza saltar el hueco del puente roto (rampa); si te quedas corto caes al foso y repites. Solo se evita con el atajo del árbol |
| Vestíbulo | dentro | medir el giro de la lámpara caída (aspa) |
| Biblioteca y escalera | dentro | camino largo: fantasmas que cruzan (bloques móviles) y cuesta |
| Espejo | dentro | portal estrecho y arriesgado: ahorra golpes, pero fallar deja mal colocado |
| Cripta | dentro | suelo con huecos y el hoyo entre velas |

## Decisiones

- El usuario eligió (2026-12-27) pasar entre las lápidas y el puente roto con salto, y dejó el resto a elección de
  Claude: lámpara que gira en el vestíbulo y, después, escalera larga o espejo arriesgado.
- `01-TOOLS/blender/mansion/trazado.py` define la pista una vez y escribe `trazado.json` y el bloque `<mansion>` de
  `src/game/courses.js`. No se edita a mano.
- Fosos apartados 5 cm del eje de los muros (`HOLGURA`), como en El Umbral Rúnico: si no, se ven muros cortados.
- Paredes altas de la casa: tienen que transparentarse al tapar la bola. Techo en nodos `nocast_ceil_*` con `ceilingY`.
- En calidad Baja no hay luces puntuales y en Media hay 3: velas y ventanas brillan por sí mismas.
- El espejo es un portal con aspecto de espejo.

## Lista

- [x] Trazado y física
- [x] Tema, obstáculos, portal y sonido
- [x] Modelo de Blender: 122.745 triángulos, 88 nodos, 4,51 MB
- [x] Tests, miniatura (desde el 2026-12-28, el campo entero desde arriba y sin techos, con `pnpm previews:capture`: `PREVIEW_SCENERY`) y copia del servidor
- [x] Suite completa (2751 de 2751), build y capturas revisadas en Baja y Alta
- [ ] Rendimiento en un móvil real y sonido de oído
- [ ] Prueba jugando (la hace el usuario)

## Cambios del usuario (2026-12-28)

- Aceleradores: antes de las dos primeras lápidas y al pie de la escalera de la biblioteca.
- Árbol de rebote en el panteón del norte (`trees`, `assets/arbolMuerto.js`), con su rampa. El panteón es una fosa
  abierta: quien se queda corto vuelve al sitio del golpe.
- Fuera tres bunkers: entrada del vestíbulo, delante del espejo y el del centro de la cripta.

Dificultad (`difficulty-lab --cell 1.5 --games 300`): media 13,33, mejor 8, peor 23. Antes de estos cambios, 15,27 / 11 / 23.
El objetivo era 10 / 14-15 / 25: ahora sale más fácil. Rivales: 12 de 12 embocan con cuatro semillas.

## Modelo

`01-TOOLS/blender/mansion/build_mansion.py` (módulo `bpy`) junta `exterior.py` y `casa.py` sobre lo común de `comun.py`, y
escribe `public/models/mansion-blender.glb`.

- Paredes hasta 2 m: nodos `vis_wall_NN` con `seg` y `h`. `courseModel.js` lee esas propiedades y las transparenta al tapar la bola.
- Lo que pasa de 2 m (techos, tejado, torres): `nocast_ceil_*`, se oculta en la vista aérea.
- La casa no tiene paredes exteriores al este, al oeste ni al norte: no se ven jugando, solo con una cámara libre.
- El árbol de rebote va fuera de la capa `decor` (`bounceTree`), así el modelo no lo oculta.
- Coste en Alta: unas 230 llamadas de dibujo y 330.000 triángulos por fotograma; en Baja, 103 y 135.000.

## Cambios del usuario, segunda ronda (2026-12-28)

- Hoyo en llano: fuera el montículo que lo rodeaba.
- Vida, solo dibujo (`src/game/render/assets/vidaMansion.js`): cuervos, murciélagos, espectros, manos en las fosas, bruma,
  el ojo de la fachada sigue a la bola, siluetas en las ventanas, libros, velas, arañas, péndulo, viento en los árboles y
  agua en la fuente. Los sitios los da el modelo (propiedad `vida`). Un test comprueba que nada baja de 2 m sobre la pista,
  salvo un cuervo al posarse. Con movimiento reducido, todo quieto.
- Casa sin muros bajos (`model.indoor`, `indoorAt` en `courseModelRules.js`): rodapié de madera donde choca la bola y
  tabiques de madera. Si el modelo falla, vuelven los muros del motor. Suelo de parqué en espiga en toda la casa.
- Espejo de entrada en una alcoba ancha con cortina; el de salida, con la pared lisa detrás y la arena apartada.
- Aceleradores negros con flecha verde.

Dificultad (`difficulty-lab --cell 1.5 --games 300`): media 14,36, mejor 9, peor 24. Tests: 2756 de 2756.

## Cambios del usuario, tercera ronda (2026-12-28)

- Parqué de un solo color en toda la casa: `PARQUE` en `casa.py`, sin luz pintada (las salas se la ponían cada una a la suya).
- Esquinas salientes: cada pared acaba en la cara de la otra. `Tramo` se aparta 5 cm (`FUERA`) y se alarga 6 cm en cada
  extremo; sin descontarlo, asomaban el papel, la moldura y el zócalo.
- Lápidas de rebote: ramo redondo y flores sueltas en lugar de velas (`graveFlowers` en `obstaculos.js`), en piezas cerradas.

## Mesas (2026-12-28)

Entra en el sorteo de las partidas locales y online: se quitó `mapsOnly` y la migración
`20261228120000_seis_mapas_online.sql` pone `course_count` 29 y 25 golpes de máximo en el índice 28.
Publicado en producción el 2026-12-28. Lo comprobado y lo que falta: [mesas-seis-mapas](mesas-seis-mapas.md).
