---
author: Chakets
branch: la-chaqueta-bionica
status: in-progress
---

# El Estanque de las Luciérnagas (hoyo 27, índice 26)

## Intención

El usuario quiere un mapa con un tema de los que ya existen. El hoyo en uno es posible, pero muy remoto. La media es de
3 golpes y el máximo de 6. Las imágenes de referencia se generaron con Google Flow y están en
[attachments/estanque-luciernagas](../../attachments/estanque-luciernagas/).

## Alcance

- Dentro: trazado, física, modelo de Blender, tema `gardenNight` (ya existía), tests y miniatura. Solo en Mapas
  (`mapsOnly: true`).
- Fuera: mesas online. Sin migración y sin redesplegar `submit-hole`.

## Zonas

| Zona | Qué se decide |
|---|---|
| Salida | ir por la izquierda, por la derecha o buscar el rebote |
| Estanque | tapa la línea recta; está amurallado y la bola no cae al agua |
| Calle izquierda | esquivar la seta y girar hacia el hoyo |
| Calle derecha | acaba en la arena, frente al muro del green |
| Green | cuenco que recoge el último golpe |

## Cómo está hecho

El hoyo está en `src/game/courses.js`. El modelo sale de `01-TOOLS/blender/estanque/` y se publica en
`public/models/estanque-blender.glb`. El banderín con el logo lo pone el juego.

## Lista

- [x] Alta en `COURSE_SLOTS` (índice 26, `mapsOnly`; el sorteo de las partidas no cambia) y copia del servidor
- [x] Tests del mapa (`tests/estanque-luciernagas.test.js`)
- [x] Modelo `public/models/estanque-blender.glb`
- [x] Miniatura (solo el campo) `public/courses/course-27.webp`
- [x] Capturas contra las referencias
- [x] Test `obstaculos-borde`: la seta pasa de radio 0,45 a 0,40, el máximo de los demás mapas
- [ ] Prueba jugando (usuario y Gonzalo) y fluidez en un móvil real
- [ ] Añadirlo a las mesas, solo cuando lo pidan: quitar `mapsOnly`, migración y redespliegue de `submit-hole`

## Evidencia

- Dificultad (hoyo definitivo, `node scripts/difficulty-lab.mjs "El Estanque de las Luciérnagas"`, 600 partidas, semilla 1):
  media 3,18; mediana 3; p95 5; máximo 6; 4 hoyos en uno (0,7 %); sin embocar en 6 golpes, 0,3 %.
- Hoyo en uno: barriendo la salida, 21 golpes de 64.836 embocan de una vez. Un test repite uno (yaw -0,3176, potencia 0,84).
- Modelo: 88.285 triángulos, 3,0 MB. En calidad alta, con las plantas repetidas y las sombras: 254.000 triángulos y 80 llamadas.
- Banderín: visto en captura con el logo por las dos caras; lo pone el motor.

## Arreglos de paso

- `islas/kit.py` (`pack_glb`): las mallas de igual topología comparten índices al exportar y se soldaban varias veces; las
  carpas salían aplastadas. Ahora cada malla lleva los suyos.
- `scripts/course-preview-capture.html`: espera al modelo 45 s. Con la CPU ocupada no llegaba en 8 s y la miniatura salía sin él.

## Siguiente

Probarlo jugando, también en un móvil real.
