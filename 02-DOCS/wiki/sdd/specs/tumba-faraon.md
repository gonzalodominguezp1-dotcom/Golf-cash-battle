---
type: spec
title: Spec — La Tumba del Faraón
description: Mapa nuevo dentro de una pirámide, del patio al sarcófago, con seis zonas, dos decisiones de ruta (arenas movedizas y atajo de la cobra) y tema propio.
tags: [sdd, spec, mapas]
timestamp: 2026-12-31T14:40:00Z
topic: sdd
slug: tumba-faraon
status: implemented
branch: la-chaqueta-bionica-tumba
---

# Spec — La Tumba del Faraón

> Slug: `tumba-faraon` · Status: implemented (aprobada por Chakets y construida en la rama `la-chaqueta-bionica-tumba`, commits `bf3eafc5` a `4d88b36c` y siguientes, 2026-12-31) · Created: 2026-12-31
> Inherits: [constitution](../constitution.md)
> Referencias: [README y 12 imágenes](../../../attachments/tumba-faraon/README.md)

![Vista maestra](../../../attachments/tumba-faraon/01-maestra.webp)

## Problem & why
Chakets quiere un mapa nuevo del nivel de los más recientes y ha elegido este tema entre cinco propuestas. El juego no tiene nada egipcio: ni escenario, ni obstáculos, ni sonido. Además, en los últimos mapas los defectos visuales se descubrieron jugando, ronda tras ronda; esta spec los convierte en criterios que se comprueban antes de entregar.

## Cost of not building it
No se rompe nada: hay 19 mapas sin contar carreras. Se pierde variedad y quedan sin usar las imágenes ya hechas. Es un mapa por gusto, no una urgencia.

## The cheapest alternative
Vestir un mapa existente con piedra y colores egipcios. Costaría mucho menos, pero la bola haría el mismo recorrido y ninguna de las decisiones del tema (arenas, trampas, cobra) existiría. Chakets pide un mapa «lo más top posible», y eso lo descarta.

## Goals
- Un recorrido que se entiende sin explicación: entrar en la pirámide, cruzar sus trampas y embocar ante el sarcófago.
- Una decisión propia en cada zona.
- Dos elecciones de ruta en las que ninguna opción sea siempre la mejor.
- Un sitio reconocible como el de las imágenes, con aspecto, sonido y hoyo propios.

## Non-goals / out of scope
- Entrar en el sorteo de partidas, las mesas o el desempate.
- Cambiar la física, el servidor, la base de datos o el orden de los mapas existentes.
- Fases que se abren por tiempo, llaves, palancas, monedas que se recogen o premios por pasar por el tesoro. El oro es decorado: se pasa a su lado y no da nada.
- Momias, enemigos o personajes que se muevan.
- Texto legible en jeroglífico o mensajes ocultos.
- Arreglar otros mapas, aunque se vea algo de paso: se apunta y se avisa.

## Users & context
Quien abre la pantalla Mapas y juega un hoyo, solo o contra rivales del juego, en móvil o en ordenador. Puede no haber visto nunca el mapa.

## What the user can do
Cualquier jugador puede elegir «La Tumba del Faraón» en Mapas y jugarla entera. No hay que desbloquear nada.

El sentido y los lados son los del plano: se sale arriba a la izquierda, se avanza hacia la derecha, se baja por las arenas y se vuelve hacia la izquierda.

![Plano](../../../attachments/tumba-faraon/02-plano.webp)

| Zona | Qué hay | Qué decide el jugador |
|---|---|---|
| **A. Patio** | Exterior al atardecer. Salida entre dos chacales, hacia la puerta de la pirámide | Con cuánta fuerza entrar: un golpe bien medido cruza la puerta y llega a la galería |
| **B. Galería** | Pasillo estrecho que baja, con dos columnas en medio de la pista | Por qué lado pasar cada columna, con la cuesta acelerando la bola |
| **C. Arenas** | Sala ancha con dos caminos que se separan a la entrada y se unen a la salida | Paso recto, corto y estrecho entre arenas movedizas, o rodeo largo y ancho por el borde derecho del plano (la izquierda según se avanza) |
| **D. Trampas** | Corredor con tres bloques de cara de escarabajo que salen de los muros y vuelven a entrar | Cuándo golpear y si arriesgar a pasar varios de una vez |
| **E. Abismo** | Puente sin pretil sobre un foso. A la izquierda según se avanza, la boca de la cobra | Cruzar el puente, o jugársela a embocar la cobra para salir por el tesoro |
| **F. Cámara** | Sala circular con el hoyo en una tarima baja, ante el sarcófago y bajo un rayo de sol | Desde dónde atacar el hoyo: se llega por el puente o por la calle del tesoro |

Reglas de cada peligro:

- **Arena normal** (con ondas): frena la bola, como en los demás mapas.
- **Arenas movedizas** (remolinos oscuros): se tragan la bola. Vuelve al sitio del golpe y el golpe cuenta. Se distinguen a simple vista de la arena normal, y no solo por el color.
- **Foso:** la bola que cae del puente vuelve al sitio del golpe y el golpe cuenta.
- **Cobra:** la boca se abre junto al arranque del puente, a su izquierda según se avanza, y se apunta a ella desde la explanada anterior. Quien falla cae al foso o rebota. La bola que entra sale al otro lado, en la calle del tesoro. Solo funciona en ese sentido.
- **Calle del tesoro:** pista verde corta que cruza la sala del tesoro entre montones de oro y sube hasta la cámara por su lado inferior en el plano. La sala del tesoro está ahí y solo ahí. La bola sale rodando hacia la cámara, pero no emboca sola.

## What result they get
Un mapa que se reconoce como el de las 12 imágenes. Si dos imágenes se contradicen, el orden es:

1. Lo que dice esta spec.
2. El plano (02), para orden, sentido y lados.
3. La imagen de la zona (03 a 08), para el aspecto y lo que hay en ella.
4. La maestra (01), para color, luz y alturas.
5. Las láminas (09 a 12), para la forma de las piezas y los materiales.

Las contradicciones detectadas y su solución están en el [README](../../../attachments/tumba-faraon/README.md).

Lo que hace único al mapa:

- **Luz:** patio cálido de atardecer; dentro, penumbra azulada con antorchas de bronce, y un rayo de sol en la cámara final.
- **Materiales:** arenisca, lapislázuli, turquesa y oro. La pista es verde, con bordillo de arenisca e hilo dorado, y es lo que mejor se lee en todo momento.
- **Emblema:** el escarabajo alado, igual en la puerta y los bloques. El banderín del hoyo es el del logo del juego, como en los demás mapas.
- **Hoyo:** al embocar, un efecto propio con el escarabajo y la luz del sol, distinto del de cualquier otro mapa.
- **Sonido:** música y ambiente propios, y un sonido reconocible para los bloques, la arena que traga, la caída al foso y la cobra.

La referencia que se aprueba antes de construir el escenario es un **plano medido**: el recorrido dibujado con los mismos datos que se han jugado y medido.

## What it must respect
- **Sin física nueva.** Todo se consigue con lo que el juego ya sabe hacer. Si algo no saliera, se para y se pregunta.
- **Alturas solo a la vista.** La bola juega en un único plano, como se decidió en La Fortaleza de los Espectros. La galería empuja cuesta abajo y el escenario se ve descender, pero no hay pisos superpuestos en los que la bola pueda estar.
- **Los mapas van al final y no se reordenan** (constitución, Q2.3). Los retirados no se reutilizan: este es el hoyo 35.
- **Solo en Mapas.** Va detrás de La Plaza de Las Ventas y La Gran Operación, que ya quedan fuera del sorteo; por esa posición no puede entrar en él.
- **La cuesta de la galería** usa las pendientes que ya tiene el juego.
- **La copia del servidor va al día** (Q2.2): el listado de mapas se sincroniza en el repositorio. Publicarlo en el servidor es un paso aparte que solo se da si Chakets lo pide; el mapa no lo necesita, porque no sale en partidas. Por lo mismo no cambia la cuenta de mapas del servidor (Q2.3).
- **Rendimiento:** 60 imágenes por segundo y carga de 5 s como mucho (P7.1, P7.4). La constitución lo pide en un móvil de gama media.
- **Nada parpadea más de tres veces por segundo** (U6.6), antorchas incluidas.
- **Textos en español** (K3.3) y pantallas utilizables en vertical y en horizontal (U6.7).
- **Los demás mapas se ven y se juegan igual que antes.**

## How it proves it
- Medida de dificultad con partidas simuladas, del mapa y de cada ruta, guardada junto al plano.
- Tests propios del mapa y la batería completa en verde.
- Capturas del mapa construido, una por zona, desde la cámara de juego y puestas al lado de su imagen de referencia.
- Informe fechado de verificación con cada criterio: cumplido, no cumplido o **no comprobado**. El móvil real y el sonido los comprueba Chakets.

## Behaviour
- **Camino principal:** se sale del patio, se baja la galería, se elige camino en las arenas, se pasan los tres bloques, se cruza el puente y se emboca en la cámara.
- **Variantes:** paso recto en las arenas; cobra en vez de puente. Son independientes: se puede tomar una, las dos o ninguna.
- **Bola parada en el recorrido de un bloque:** el bloque la empuja. Nunca la aplasta, la atraviesa ni la saca de la pista.
- **Bola que falla la cobra:** rebota en la cabeza o cae al foso; nunca se queda atascada en la boca.
- **Bola lenta en la boca de la cobra:** entra igual que una rápida y sale con impulso suficiente para llegar a la cámara.
- **Bola que salta fuera de la pista:** vuelve al sitio del golpe.
- **Golpes agotados:** el hoyo termina como en los demás mapas.

## Acceptance criteria
- **AC1.** Given la pantalla Mapas, When se abre, Then aparece «La Tumba del Faraón» con su miniatura y se puede jugar de principio a fin.
- **AC2.** Given una partida, una mesa o un desempate, When se sortea mapa, Then este no sale nunca, y el resto conserva su posición.
- **AC3.** Given 400 partidas simuladas, When se miden, Then la media queda entre 9 y 12 golpes, con par 10 y máximo de 22, y como mucho el 2 % se queda sin terminar.
- **AC4.** Given esas partidas, When se cuentan las rutas, Then en las arenas y en el abismo cada opción se usa entre el 25 % y el 75 % de las veces.
- **AC5.** Given las dos rutas de cada decisión, When se comparan sus medias en 1600 partidas o más, Then la arriesgada ahorra entre 0,3 y 1,5 golpes a quien la completa sin caer.
- **AC6.** Given una bola en arenas movedizas o en el foso, When cae, Then vuelve parada al sitio del golpe, y ese golpe cuenta una sola vez.
- **AC7.** Given cada bloque trampa, When completa un ciclo, Then hay un momento en que una bola no puede pasar y otro en que sí, el ciclo dura 6 s como mucho, y los tres bloques no cierran en el mismo instante.
- **AC8.** Given una bola parada en cualquier punto del corredor de las trampas, When pasan 30 s, Then sigue dentro de la pista y se puede golpear.
- **AC9.** Given una bola que entra en la cobra a cualquier velocidad, When sale, Then aparece en la calle del tesoro, se para dentro de la cámara y no emboca sola.
- **AC10.** Given cualquier punto donde la bola pueda pararse, When se apunta, Then ni columnas, ni muros, ni techos tapan la bola ni los 3 m de pista que tiene delante. Desde la entrada de la cámara se ven a la vez el hoyo, el banderín y el sarcófago.
- **AC11.** Given un recorrido de cámara por las seis zonas, When se revisa, Then no hay suelos que parpadeen, muros invisibles por un lado, huecos entre piezas por los que se vea el fondo, ni objetos sin apoyo. Cada defecto encontrado se lista con su captura.
- **AC12.** Given las capturas de las seis zonas, When se comparan con sus imágenes, Then está presente cada elemento de la tabla de zonas y ninguno de los descartados en el README.
- **AC13.** Given el modelo del mapa, When se mide, Then pesa 5 MB como mucho y tiene 250.000 triángulos como mucho.
- **AC14.** Given el escenario cargado en ordenador, When se juega, Then va a 60 imágenes por segundo y carga en 5 s como mucho; la medida queda anotada. En móvil de gama media se mide con Chakets o consta como «no comprobado».
- **AC15.** Given la miniatura, When se mira, Then enseña solo el terreno de juego, sin interfaz.
- **AC16.** Given una partida con sonido, When actúan bloque, arena movediza, foso, cobra y hoyo, Then cada uno lanza su propio sonido, distinto de los otros cuatro, y la música se repite sin silencio en la unión. Con el sonido apagado no suena nada.
- **AC17.** Given la batería completa y la compilación, When se ejecutan, Then pasan, y las reglas de física del juego no han cambiado.
- **AC18.** Given una bola que emboca, When cae en el hoyo, Then se ve el efecto del escarabajo y la luz, y ningún otro mapa lo usa. Queda una captura.

## Points to clarify
- **pregunta resuelta** — El recorrido de seis zonas vale tal como está en la tabla: Chakets aprobó la spec el 2026-12-31.
- **suposición tomada** — El mapa se queda solo en la pantalla Mapas. *Base:* los dos últimos mapas van así, y detrás de ellos no puede entrar en el sorteo. *Riesgo:* si se quiere en las mesas, hay que cambiar cómo se elige el sorteo y tocar el servidor; sería otra spec.
- **suposición tomada** — «Movedizas» significa que tragan la bola y la devuelven al sitio del golpe. *Base:* es la regla de los fosos de otros mapas y no pide física nueva. *Riesgo:* si se quería que la bola se hundiera poco a poco y se pudiera rescatar, hace falta física nueva.
- **suposición tomada** — Par 10 y 22 golpes de máximo. *Base:* los mismos valores que La Gran Operación y El Gran Cañón. *Riesgo:* si la medida pide otra cosa, se propone con el plano.
- **suposición tomada** — La cobra sale por la calle del tesoro. *Base:* en el plano, la pista de la cámara baja hacia la sala del tesoro, y en la imagen 07 el césped entra en la boca y llega al tesoro. *Riesgo:* ninguna imagen enseña el tramo entero; se confirma en el plano medido.
- **suposición tomada** — Música y sonidos propios. *Base:* La Plaza de Las Ventas y La Gran Operación los llevan. *Riesgo:* alarga el trabajo; se puede separar.
- **decisión diferida** — Entrar en partidas y mesas.
- **área no formulable** — Cómo se portará en un móvil de gama media: no se ha medido en ningún mapa reciente.

## Clarifications
- 2026-12-31 · ¿Vale el recorrido de seis zonas? → Sí. Chakets aprueba la spec entera.
- 2026-12-31 · ¿Qué ruta cuenta si una partida pisa los dos caminos? → La última que completa sin caer. Es la que lleva a la salida; medir de otro modo contaría dos veces la misma partida.
- 2026-12-31 · ¿Las columnas pueden ser `trees`? → No: en el juego solo frenan bolas en vuelo. Serán muro. No cambia lo que ve el jugador.
- Suposiciones validadas al aprobar la spec: solo en Mapas, arenas que tragan, música y sonidos propios. Pendientes del plano medido: par 10, máximo 22 y salida de la cobra.
- Sigue aplazado: entrar en partidas y mesas. Sin medir: móvil de gama media.
- 2026-12-31 · Plano medido → Aprobado por Chakets, con par 10, máximo 22 y la salida de la cobra por el tesoro. El ahorro de AC5 se mide con 1600 partidas o más: con 400 varía unos 0,4 golpes por azar.
- 2026-12-31 · Entrega → Chakets pide subirlo a su rama y a `main`, en la pantalla Mapas, para verlo con Gonzalo. Sigue sin publicarse `submit-hole`.
- 2026-12-31 · Banderín del hoyo → el del logo del juego, como en el resto de mapas (Chakets). Sustituye al del escarabajo.
- 2027-01-01 · Chakets retira el efecto del hoyo (escarabajo y rayo de sol): AC18 queda sin efecto. Cambia los dos búnkeres del rodeo por aceleradores. [Ajustes](../../ftd/mapa-tumba-faraon-ajustes.md).
