---
author: Chakets
branch: la-chaqueta-bionica
status: in-progress
---

# Conducción continua en el modo carrera

## Intención

Los muros devolvían la bola hacia atrás al salir de un turbo. Se cambia el tiro por conducción: mientras se mantiene
pulsado la bola avanza, y mover el ratón o el dedo a los lados la gira. La cámara va más cerca y gira con ella.

**Causa del fallo:** el muro refleja la bola como un espejo. A 20 m/s en una curva, el choque es casi de frente y sale
hacia atrás. En 273 rebotes hacia atrás medidos, 232 tocaban un solo tramo de muro: no son las juntas.

## Decisiones (las eligió el usuario)

- **Giro como un volante:** cuanto más lejos del punto donde se pulsó, más gira; al volver al centro, va recta.
- **Al soltar:** sigue rodando y frena sola. Sin pulsar no se gira.
- **Muros:** rebote suave, siempre hacia delante.
- **Duración:** 1 vuelta.

## Alcance

- Dentro: los dos circuitos, en local y con amigos; rivales, cámara, textos y clasificación (sin golpes).
- Fuera: el resto de modos. `physics.js` no se toca (la comparte el servidor y habría que volver a desplegar su función).

## Tareas

- [x] Física de conducción y rebote suave (`src/game/race/raceDrive.js`; todo lo ajustable está en `DRIVE`)
- [x] Volante y cámara cercana (`raceWheel.js`, `GolfGame.js`, `RACE_CAM`)
- [x] Rivales que conducen (`raceBots.js`) y amigos por posiciones (`raceGhost.js`, `LiveRoom.js`)
- [x] Textos, marcador y clasificación sin golpes
- [x] Suite completa (2555 pruebas, 0 fallos), build y revisión independiente sin bloqueantes
- [ ] Prueba en el juego (la hace la persona): ratón, móvil, horquillas, turbo en curva, muro de frente, sala con dos cuentas

## Evidencia (2026-12-26)

- Saliendo de los 16 turbos con ángulos de -60° a 60°: ningún muro devuelve la bola hacia atrás y nunca sale de la pista.
- Vuelta de los rivales: 27-30 s en el Burgueño y 32-35 s en Nürburgring. Pulsar sin girar tarda 33 s y 39 s: pierde contra
  todos. Por eso chocar quita velocidad según el ángulo (`wallLoss`).
- **No ejecutado:** nada en el navegador ni con dos cuentas reales. La cámara y el tacto están sin probar a mano.

- Seguridad: sin dependencias nuevas; las posiciones que llegan de la red se validan (`mergeSamples`, con prueba).
- Para deshacerlo: `git revert` del commit; no hay migraciones ni cambios en el servidor.

## Pruebas cambiadas y por qué

- `race.test.js` y `nurburgring.test.js`: los rivales son `RaceBot` (ya no tiran golpes). La vuelta de un rival pasa de
  «más de 60 s» a «entre 20 y 45 s», y se quita `lookahead`, que ya no existe.

## Ajustes tras la primera prueba (2026-12-26)

Lo que dijo la persona al jugarlo: gira demasiado, los turbos se sienten raros, falta WASD y la clasificación debe llevar
foto y marco. La cámara está bien y no se toca.

- [x] Giro: tope de 4,4 a 3,4 rad/s, más recorrido de ratón o dedo hasta el tope y más suave junto al centro.
- [x] Turbos: antes saltaban a 16 m/s casi de golpe y giraban la bola de un tirón hacia la flecha. Ahora empujan seguido
  hasta 15 m/s y, mientras dura el impulso, la bola sigue la curva en parte (`boostFollow`); el volante sigue mandando.
- [x] Teclado (`raceKeys.js`): W avanza, S frena, A y D giran; también las flechas.
- [x] Clasificación (`raceLooks.js`): foto y marco de cada uno, en carrera individual y en sala. Los rivales simulados
  llevan un icono distinto cada uno y un marco de nivel al azar.
- Chocar cuesta más (`wallLoss` 1,1) y los rivales van algo más rápidos: 27-30 s en el Burgueño y 32-35 s en Nürburgring.
  Sin girar se tarda 33 s y 37-38 s: sigue perdiendo contra todos.
- **No ejecutado:** el navegador. El tacto nuevo y la tabla con marcos están sin ver en pantalla.

## Control más suave (2026-12-26, segunda ronda)

La persona lo encontró muy difícil de controlar: chocar desviaba mucho la bola y costaba retomar el rumbo.

**Causa:** el volante giraba la bola sin límite en una pista de 3,2 m de ancho. Un conductor simulado con teclado y reflejos
de persona chocaba 58 veces por vuelta y tardaba 58 s en Nürburgring; sin tocar el volante se tardaban 37 s.

- [x] El volante ya no gira la bola sin más: la aparta del sentido de la pista, unos 34° como mucho en recta y 39° en curva (`maxAngle`).
- [x] Al soltarlo, la bola se endereza sola (`align`) y sigue una parte de la curva (`follow`); el resto lo pone la persona.
- [x] Choques: sale casi pegada al muro y se endereza enseguida. Quitan más velocidad (`wallLoss` 1,6) para que no girar
  siga siendo peor que conducir.
- Los valores se eligieron comparando 16 combinaciones con ese mismo conductor. Está en `race-drive.test.js` («se deja
  conducir»), y con el modelo anterior esa prueba falla.
- [x] Jugado en el navegador (Nürburgring, conductor automático): con teclas 31,4 s y primero; con ratón 33,6 s, un choque
  y tercero. La clasificación muestra tu foto y tu marco. No se ha probado con una persona, en móvil real ni en sala.
- [x] Botones «Otra carrera» (amarillo con cuadros) y «Mapas» (azul): solo cambia su aspecto; miden lo mismo que antes.
- Consecuencia: no se puede dar la vuelta y correr en sentido contrario.

## Límites conocidos

- Amigos: 2 mensajes por segundo y jugador. El plan gratuito de Supabase admite 100 por segundo de media en un minuto;
  varias salas llenas a la vez lo pasarían. No se ha comprobado qué plan tiene el proyecto.
- En una sala, quien tenga abierta la versión anterior verá quietas las bolas de los demás hasta que recargue.
- El límite de carrera baja de 7 a 3 minutos.
- Un turbo lanza la bola aunque se haya soltado: es a propósito.
- Si a un amigo se le corta la red, su bola puede cruzar un tramo en línea recta. Su tiempo no cambia: lo manda él.

## Siguiente paso

Probar en el juego y ajustar el tacto en `DRIVE` y `RACE_CAM`.
