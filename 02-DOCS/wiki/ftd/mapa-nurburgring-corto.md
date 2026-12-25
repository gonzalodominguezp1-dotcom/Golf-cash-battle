---
author: Chakets
branch: claude/youthful-cori-02x22k
status: in-progress
---

# Nürburgring corto (modo carrera)

## Intención

Segundo circuito del modo carrera, sobre el plano numerado que dio el usuario: un turbo en cada número, el mismo tema
que el Ángel Burgueño (`goldenHour`), un entorno mucho más lleno y sin empeorar el rendimiento.

## Decisiones

- **Plano:** llegaron dos y no son el mismo trazado. El primero (9 curvas) venía negro sobre transparente, ilegible; se usa
  el segundo, con las 15 curvas numeradas. El eje sale de los píxeles del plano, no de un calco a mano.
- **Medidas:** 311 m, 3,2 m de ancho, radio mínimo 2,24 m. Para que quepa ese ancho se abrieron las horquillas 1 y 13-14 y
  se separaron hasta 0,8 m los dos tramos entre las curvas 6-7 y 7-8.
- **Turbos:** 9. Había 15, uno por número, y el usuario pidió separar o quitar los muy juntos: se quitaron 2, 4, 6, 9, 10 y 14
  (a 4-12 m de su vecino) sin mover el resto. Quedan a 21 m o más por la pista, con carteles del 1 al 9. Van en el punto de la pista más cercano a cada número (a 2-3 m del rótulo; el 1, a 5 m). Mismo tamaño y
  velocidad que en el Burgueño (`BOOST_SPEED`).
- **Catálogo:** `src/game/race/raceTracks.js` manda en el orden de Mapas y de la ventana de la sala. `raceCourse({ slot, track })`.
- **Sala:** «Empezar carrera» abre `raceTrackDialog.js`; el circuito viaja en el `start` de `RaceRoom`. Sin circuito (versión
  anterior) se corre el Burgueño.
- **Récord:** por circuito (`course.race.id`).

Modelo, contenido del entorno y medidas de dibujo: `01-TOOLS/blender/nurburgring/README.md`.

## Comprobado

- [x] Suite completa: 2536 pruebas, 0 fallos (`tests/nurburgring.test.js` es la del circuito)
- [x] 200 de 200 rivales acaban la vuelta, entre 1:15 y 2:29 (mediana 1:38; límite 7:00)
- [x] Navegador, modo local: `#carrera`, Mapas, ventana de la sala (backend falso), tiro con ratón y turbo (3 a 21,9 m/s)
- [x] Los turbos no se veían desde lejos ni en «Ver mapa»: el asfalto no era la segunda capa del suelo y los tapaba.
  Arreglado en el modelo; lo vigila `tests/race-capas-turbo.test.js`

## Pendiente

- [ ] Fps en un móvil de verdad (solo hay llamadas y triángulos por fotograma)
- [ ] Carrera en sala con dos jugadores reales. Si uno tiene la versión anterior abierta y se elige Nürburgring, correrá el
  Burgueño hasta que recargue
