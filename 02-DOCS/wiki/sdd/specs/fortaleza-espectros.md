---
type: spec
title: Spec — La Fortaleza de los Espectros
description: Mapa nuevo de una fortaleza prisión gótica sobre una roca en un océano helado, con siete zonas, dos rutas y tema propio.
tags: [sdd, spec, mapas]
timestamp: 2026-12-29T12:00:00Z
topic: sdd
slug: fortaleza-espectros
status: approved
branch: la-chaqueta-bionica-fortaleza
---

# Spec — La Fortaleza de los Espectros

> Slug: `fortaleza-espectros` · Status: approved (Chakets, 2026-12-29: «Apruebo el plano, procede a hacer el mapa completo, deja ese 6% de veces que no se termina») · Created: 2026-12-29
> Inherits: [constitution](../constitution.md)
> Referencias: [README y 17 imágenes](../../../attachments/fortaleza/README.md) (mandan 01, 04 y 05)

![Plano del recorrido](../../../attachments/fortaleza/plano-recorrido.png)

El plano sale de los mismos datos que se han medido: [borrador-trazado.json](../../../attachments/fortaleza/borrador-trazado.json).

## Problem & why
Chakets quiere un mapa de fortaleza prisión que iguale o supere a El Barco del Kraken y La Mansión Encantada. Debe
reconocerse en sus referencias y jugarse bien, no solo parecerse.

## Cost of not building it
Ninguno técnico. El juego se queda sin un mapa de este ambiente: el mar de tormenta ya está en el Barco y el interior
oscuro en la Mansión, pero nada une las dos cosas.

## The cheapest alternative
Un tema nuevo sobre el trazado de la Mansión. Se descarta: no daría calzada, mazmorra, puente roto ni cima.

## What the user can do
- Elegir La Fortaleza de los Espectros en Mapas y jugarla entera, en vertical u horizontal.
- Elegir en cada zona:

| Zona | Medidas | Decisión | Cómo se resuelve |
|---|---|---|---|
| 1 Calzada y portón (06) | 3,4 x 9 m | Pasar el rastrillo a tiempo o esperar; a la derecha el pretil está roto | `windmills` con `half`: 3,0 s abierto, 1,2 s cerrado |
| 2 Patio (07, 08) | 21 x 12 m | Galería a la izquierda, o mazmorra a la derecha pasando junto a la bola con cadena | charcos helados (`ice`), desagüe que atrae (`mounds`), escombros (`sand`), torno (muros), `spinners` |
| 3a Galería (10) | 2,4 x 22 m | Por qué lado pasar cada reja: siempre hay uno libre | dos `movers`; hielo delante del espectro |
| 3b Mazmorra (13) | 4,6 x 22 m, pasarelas de 2,6 m | Tirar largo junto al agua o asegurar la esquina | agua (`lava` con `water`), baja y sube 0,9 m con `slopes` |
| 4 Gran sala (12) | 21 x 6,6 m | Cruzar bajo el péndulo o rodearlo entre pilares | dos `movers` que oscilan, cuatro `bumpers`, altar |
| 5 Hueco de la torre (11) | 9 x 7 m | Cuesta con fuerza (+1,3 m) o jaula con puntería junto al foso | `slopes`, `portals` (jaula montacargas) y `pits` |
| 6 Puente roto (09) | 7,4 x 5,6 m | Saltar 2,1 m con rampa o rodear por una pasarela de 1,3 m | `ramps` con `maxV` y agua |
| 7 Cima (14) | 9 x 8 m | Entrar cuando no cruza el espectro | un `mover`. Llana y con la misma losa hasta el filo del hoyo, sin aro ni círculo (lo pidió Chakets el 2026-12-29) |

## What result they get
Todo cabe en un solo hoyo, sin fundir ninguna zona. El recorrido es una espiral: se entra por el sur, se rodea la fortaleza
por un lado o por el otro y se acaba en la torre central, visible desde la salida.

Medido con la física real sobre el borrador (`difficulty-lab --json`, jugador imperfecto calibrado):

| Medida | Partidas | Media | Sin embocar en 26 | Caídas por partida |
|---|---|---|---|---|
| Ruta libre | 300 | 15,7 (mejor 8, mediana 15) | 6,3 % | 0,85 |
| Solo galería | 100 | 15,5 | 2 % | 0,84 |
| Solo mazmorra | 100 | 16,7 | 3 % | 1,20 |
| Puente solo por la pasarela (por la galería) | 80 | 16,0 | 1,3 % | 1,24 |
| Puente solo por el salto (por la galería) | 80 | 16,2 | 3,8 % | 0,51 |

Todas las rutas se completan. El 6,3 % sin terminar se acepta. Queda un ajuste para la versión jugable:

- La mazmorra todavía no compensa: cuesta 1,2 golpes más que la galería y casi nadie la elige. Debe quedar igual o algo
  mejor para quien apunta bien.

Las rutas forzadas se midieron con una rejilla más gruesa que la libre, así que valen para comparar, no como cifra final.

El medidor golpea en un momento al azar: no comprueba si los tiempos de los obstáculos se leen bien. Eso se mira jugando.

La referencia visual aprobada son las 17 imágenes. Cada elemento de las dos descripciones tiene sitio:

| Exterior (texto del usuario) | Dónde |
|---|---|
| Fortaleza gótica sobre roca negra volcánica y afilada | Isla entera; 13-15 m de acantilado hasta el mar |
| Océano embravecido y gélido, olas grises y espuma que rompen con violencia | Mar propio con espuma y rociones al pie del acantilado |
| Torre monolítica y laberíntica, piedra desgastada y húmeda | Torre central (zonas 5 a 7) y trazado en espiral |
| Salitre y musgo oscuro | Materiales de muro y acantilado (16) |
| Muros altísimos, arbotantes macizos | Murallas exteriores y arbotantes de la torre |
| Ventanas muy estrechas con barrotes oxidados | Murallas, torreones y torre |
| Ni playas ni vegetación | Acantilado vertical; solo musgo |
| Bruma constante de agua helada | Al pie del acantilado y en la calzada |
| Tormenta perpetua, nubes densas gris plomizo, sin sol | Cielo del tema `fortaleza` |
| Niebla antinatural en la base y en los niveles altos | Dos bancos de niebla |
| Decenas de siluetas encapuchadas con túnicas a jirones al viento | Al menos 24 en las almenas altas, más las que rodean el hoyo |
| Aura de frío glacial que congela el aire | Vaho alrededor de cada espectro cercano |
| Paleta azul acero, gris carbón y negro; luz lúgubre | Todo el tema |
| Pocas antorchas o ventanucos de destello pálido | Portón, patio, murallas y braseros de la cima |
| Vista aérea desde ángulo bajo, escala monumental | Presentación del hoyo y miniatura |

| Interior (texto del usuario) | Dónde |
|---|---|
| Pasillo interminable, estrecho y claustrofóbico | Galería: 2,4 m de paso, bóveda baja, 22 m rectos |
| Bloques irregulares de roca rugosa | Muros de todos los interiores |
| Condensación, salitre blanco y placas de escarcha brillante | Muros de galería, sala y mazmorra |
| Losas desgastadas, mojadas, sucias, con charcos helados | Suelos interiores; el charco de juego es la zona de hielo |
| Celdas diminutas y oscuras a ambos lados | Ocho por lado en la galería |
| Barrotes gruesos y oxidados, sin cerraduras complejas | Celdas y rejas correderas |
| Camastro de piedra o paja podrida | Uno u otro en cada celda |
| Luz gris por rendijas verticales altas | Galería, sala y torre |
| Ráfagas de viento marino y bruma que entran | Bruma animada bajo las rendijas y sonido |
| Ni fuego ni calor | Ninguna antorcha en las zonas 3a, 3b, 4 y 5 |
| Al fondo, figura alta y esquelética que levita, capucha profunda, rostro oculto | Final de la galería, sobre la pared norte de la sala |
| Neblina baja que congela el aire y el aliento | Alrededor de la figura |
| Paredes cercanas cubiertas de hielo | Último tramo de la galería |
| Perspectiva de un punto; azul hielo, gris pizarra, óxido, negro | Encuadre desde la entrada de la galería |

Los once objetos de la lámina 17 aparecen: rastrillo (1), puerta (3a), jaula (5), bola con cadena y torno (2), péndulo (4),
antorcha (1, 2), rejilla (2), pináculo, gárgola y almena (torre y murallas).

## Goals
- Que se reconozcan las referencias 01, 04 y 05 al ver el mapa entero.
- Que las dos rutas sirvan: ninguna gana siempre.
- Que sea oscuro y se lea: bola, bordes, huecos, peligros y hoyo se distinguen con brillo medio.

## Non-goals / out of scope
- ~~Mesas online~~: Chakets pidió incluirlo el 2026-12-29, ya con el mapa aprobado.
- Push y fusión con otras ramas.
- Física nueva: ni viento que mueva la bola, ni hielo de otro tipo, ni dos pisos superpuestos.
- Que los espectros persigan o castiguen al jugador; el que cruza la cima es un obstáculo con ritmo fijo.
- Cambiar el aspecto o la dificultad de otros mapas.

## Users & context
Jugadores en móvil y escritorio, y los rivales automáticos.

## What it must respect
- Índice 30, detrás de El Barco del Kraken (29, confirmado). No se reordena nada.
- Física determinista. No cambia `physics.js`, pero añadir el hoyo cambia el sello `SIM_VERSION`: hay que ejecutar
  `pnpm run sync:functions`, y al llevarlo a producción tocará redesplegar `submit-hole`. Eso lo decide Chakets.
- `physics.js`, `replay.js` y `courses.js` sin Three.js ni DOM.
- Constitución: 60 FPS (P7.1), carga en 5 s (P7.4), sin parpadeos de más de 3 por segundo (U6.6), vertical y horizontal (U6.7).
- [Capas planas sin parpadeo](../../harness/capas-planas-parpadeo.md): suelos en nodos `nocast_floor_*`.
- Diseño original: sin nombres, textos ni parecidos reconocibles con obras ajenas.

## How it proves it
- `difficulty-lab` con el nombre final, libre y forzando cada ruta; las cifras quedan en la ficha.
- Tests propios de trazado, rutas, obstáculos y tema; `pnpm test` y `pnpm build` en verde.
- Recorrido en navegador de un agente Haiku, en calidad Alta y Baja y en vertical y horizontal, con capturas.
- Una captura por cada fila de las dos tablas de arriba.
- Dos capturas con la cámara quieta, idénticas en los suelos, para descartar parpadeo.
- Triángulos, peso, carga y FPS anotados con el equipo usado. Lo que no se mida en un móvil real se dice.

## Behaviour
- Principal: salida, portón, patio, una de las dos rutas, sala, torre, puente y cima.
- Caer al agua o al foso devuelve la bola al sitio del golpe; el golpe cuenta.
- Quedarse corto en una cuesta hace rodar la bola hacia atrás. Quedarse corto en el puente es agua.
- Los techos se ocultan con la cámara por encima y los muros que tapan la bola se vuelven translúcidos.
- En calidad Baja hay menos espectros y bruma, y el recorrido se ve igual de claro.

## Acceptance criteria
- **AC1** Dado el hoyo final, cuando se mide con 600 partidas, entonces la media está entre 12 y 16 golpes y no más del
  8 % se queda sin embocar dentro de `maxStrokes` (Chakets acepta en torno al 6 %: es un mapa largo y complejo).
- **AC2** Dada cada ruta forzada (galería, mazmorra, cuesta, jaula, salto y rodeo), cuando se mide, entonces emboca, y la
  mazmorra no cuesta más que la galería
  (margen de 0,5 golpes).
- **AC3** Dado un golpe desde cualquier celda alcanzable, cuando la bola se para, entonces existe camino al hoyo, y ningún
  golpe salta de una zona a otra que no sea la siguiente.
- **AC4** Dado un golpe por el centro de la rampa a cualquier fuerza, entonces la bola no entra sola en el hoyo.
- **AC5** Dado cualquier obstáculo móvil, entonces en cada ciclo deja al menos 1,5 s seguidos con un paso de 0,6 m o más.
- **AC6** Dado `fortaleza-blender.glb`, entonces tiene como mucho 250.000 triángulos y 5 MB, sin Draco y con texturas WebP.
- **AC7** Dadas las dos tablas de elementos, entonces cada fila tiene su captura.
- **AC8** Dado el sorteo de mesas, entonces `MATCH_COURSE_COUNT` es 31 y el hoyo sale (cambiado el 2026-12-29: Chakets pidió meterlo en las mesas).
- **AC9** Dada la partida con rivales, entonces todos terminan el hoyo siguiendo sus puntos de paso.
- **AC10** Dadas calidad Baja, vertical y horizontal, entonces bola, bordes, agua, foso y hoyo se distinguen en las capturas.
- **AC11** Dado el hoyo con la cámara quieta, entonces los suelos no parpadean.

## Points to clarify
- **suposición tomada** — la cima es el tejado de la torre central, no el torreón aislado de la imagen 09. *Base:* la bola
  juega en un solo plano y no puede pasar por debajo de otra zona; la imagen 14 es la torre. *Riesgo:* el puente cruza una
  grieta interior con el mar al fondo (imagen 08), no el mar abierto.
- **suposición tomada** — hueco de la torre y cima van uno detrás del otro, no uno encima del otro. *Base:* la misma. La
  altura de juego sube 2,2 m desde la mazmorra; la sensación de altura la da el acantilado.
- **suposición tomada** — el espectro se aparta de la imagen 15, que recuerda a criaturas de una saga conocida. Conserva
  capucha, rostro oculto, jirones y frío, y añade lo suyo: grilletes rotos, cadenas que arrastra y un collar de barrotes.
  Son presos de la fortaleza. *Base:* el encargo pide diseño original. *Riesgo:* se aleja un poco de la lámina.
- **suposición tomada** — hielo por zonas incluido. *Base:* el motor ya lo admite por rectángulos (El Glaciar): coste cero.
- **suposición tomada** — `model.indoor` admite un solo rectángulo y aquí los interiores rodean la torre. Se ampliará a una
  lista de rectángulos; solo cambia el dibujo, no la física. *Riesgo:* bajo, con test para la Mansión.
- **suposición tomada** — `par` 15 y `maxStrokes` 26, que se ajustan con la medida final.
- **resuelta el 2026-12-29** — entra en las mesas online, a petición de Chakets.

## Clarifications
- 2026-12-29 · ¿Hay que bajar del 6 % las partidas sin terminar? → No. *Por qué:* Chakets lo ve bien en un mapa largo y complejo.
- 2026-12-29 · Torre y cima seguidas, espectro como preso encadenado e hielo por zonas → aprobados con el plano.
