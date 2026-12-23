---
author: Claude
branch: la-yuinta-mangante
status: in-progress
---

# El Valle de los Molinos Perdidos (hoyo 26, índice 25)

## Intención

Gonzalo pidió (2026-12-23) un mapa original y muy largo: un solo hoyo de unos 400 m que baja del mirador de la cima al
templo de una isla en un lago, en diez zonas con su propio paisaje, una decisión en cada una, atajos con riesgo,
mecánicas nuevas (corrientes, viento, corriente de aire, plataformas, anillos giratorios), sobrevuelo de entrada y
celebración al embocar. En su rama, sin romper lo que ya hay.

## Alcance

- Dentro: trazado y física nueva, modelo de Blender, tema `valle`, efectos, cámara de sobrevuelo, rivales, tests.
  Solo en Mapas (`mapsOnly: true`), al final de `COURSE_SLOTS` (el índice 24 queda reservado para La Ruleta).
- Fuera: mesas online (sin migración ni despliegue de `submit-hole`; la copia del servidor está sincronizada).

## Zonas

| Zona | Qué se decide |
|---|---|
| 1. Mirador | la curva peraltada de 120° o el canal estrecho entre dos rocas, con precipicio a los lados |
| 2. Bosque de los Gigantes | dos troncos péndulo; el camino largo con bordes o la raíz-puente estrecha sobre el barranco |
| 3. Río de los Rápidos | el puente de madera curvo o el canal: corrientes, remolino, rocas, remanso y rampa natural al vado |
| 4. Molinos del Viento | por dentro del primer molino; salto del barranco con viento a ráfagas; entre las aspas del segundo |
| 5. Gran Salto de la Cascada | rampa sobre el cañón con tres sitios donde caer; el alto lleva al túnel de detrás de la cascada |
| 6. Mina de los Cristales | vagoneta que cruza; espiral alrededor del cristal gigante; grieta secreta entre cristales |
| 7. Puentes del Abismo | los puentes del sur, esperar a la balsa, o la rampa con la corriente de aire que sube |
| 8. Descenso del Dragón | tobogán con aceleradores, ese, horquilla, espiral en la torre y la boca del dragón |
| 9. Jardín del Templo | senda de precisión entre estanques con puertas de piedra, o el salto por encima |
| 10. Templo del Valle | dos anillos de piedra que giran en sentidos contrarios alrededor del hoyo |

## Cómo está hecho

- `01-TOOLS/blender/valle/trazado.py` dibuja las líneas centrales y saca de ellas el contorno, muros, huecos, agua, lo que
  se mueve y los puntos de paso (bloque `<valle>` de `courses.js` y `layout.json`). Ver el README de esa carpeta.
- Física nueva en `src/game/physics.js`, solo activa si el hoyo la declara (los demás hoyos no cambian):
  `path` (relieve con cuesta, peralte y agarre), `currents`, `winds` (ráfagas con el reloj del hoyo; en el suelo nunca
  impiden parar), `updrafts`, `platforms` (llevan la bola), `rings` y portales `hidden` (túneles).
- Rivales (`src/game/bots.js`): `routeSearch` puntúa por avance en la ruta y, junto a los anillos, esperan una abertura.
- Render: `src/game/render/valleFx.js` (anillos, balsa, péndulos, vagoneta, puertas, espuma, viento, hojas, bocas de
  túnel, celebración dorada); sobrevuelo de 10 s en `GolfGame.js` (se salta con un toque; en vivo no hay).

## Lista

- [x] Trazado de las diez zonas y física nueva
- [x] Modelo de Blender y tema `valle`
- [x] Efectos, sobrevuelo y celebración
- [x] Rivales: todos terminan (media 27-31 golpes según la tanda); par 30, máximo 40 (el tope del servidor)
- [x] Tests del mapa (`tests/valle-molinos.test.js`, 14) y suite completa (2490 de 2490, 2026-12-23)
- [ ] Prueba jugando (la hace Gonzalo)

## Evidencia

- Rivales (12 con nivel 0,85, semilla 777): 12 de 12 embocan, media 27 golpes; en el test de todos los hoyos, media 31,2 (par 30).
- Capturas del juego real con `scripts/hole-shots.mjs` (Chromium sin ventana): cada zona se ve con su decorado.
- Límites honestos: la física es plana, así que los cruces por encima o por debajo van por túneles; los ascensores son
  decorado; el par sale alto porque el recorrido es unas 15 veces más largo que un hoyo normal.
- `difficulty-lab.mjs` no termina en un tiempo razonable con un hoyo de este tamaño (más de una hora con `--cell 1.5`):
  la dificultad se midió con los rivales. Imagen de Mapas: `public/courses/course-26.webp` (vista del valle).
