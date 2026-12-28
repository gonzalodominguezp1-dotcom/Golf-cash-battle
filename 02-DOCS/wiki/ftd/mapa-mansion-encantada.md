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
  Mapas (`mapsOnly: true`). Par 14, `maxStrokes` 25.
- Fuera: mesas online (sin migración ni despliegue), reflejos reales en el espejo.

## Zonas

La física es plana: las plantas no se superponen, cada sala ocupa su sitio y la altura (`levels`, `slopes`) solo se ve.

| Zona | Dónde | Qué se decide |
|---|---|---|
| Verja y cementerio | fuera | por dónde pasar entre las lápidas (rebotes); sin camino que las rodee |
| Jardín muerto | fuera | con cuánta fuerza saltar el hueco del puente roto (rampa); si te quedas corto caes al foso y repites. Sin camino alternativo |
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

- [ ] Trazado, física y dificultad medida (perfecto 10, media 14-15, máximo 25)
- [ ] Tema, obstáculos, portal y sonido
- [ ] Modelo de Blender (150.000 triángulos y 5 MB como mucho)
- [ ] Tests, miniatura y copia del servidor
- [ ] Suite completa, build y capturas revisadas
- [ ] Prueba jugando (la hace el usuario)
