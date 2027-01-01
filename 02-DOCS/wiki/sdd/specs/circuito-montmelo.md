---
type: spec
title: Spec — Circuito de Montmeló
description: Tercer circuito del modo carrera, con la silueta y las zonas del Circuit de Barcelona-Catalunya.
tags: [sdd, spec, mapas, carrera]
timestamp: 2027-01-01T16:00:00Z
topic: sdd
slug: circuito-montmelo
status: implemented
branch: la-chaqueta-bionica-montmelo
---

# Spec — Circuito de Montmeló (tercer mapa de carreras)

> Status: implemented (aprobada por Chakets y construida el 2027-01-01; el resto de fases, en piloto automático) · Created: 2027-01-01
> Inherits: [constitution](../constitution.md)
> Referencias: las cinco imágenes que dio Chakets en el chat, numeradas 1 a 5. Son de terceros y no van en el repo. [Plano medido](../../../attachments/montmelo/capturas/plano-medido.webp)

## Problem & why
El modo carrera tiene dos circuitos: Nürburgring corto y Ángel Burgueño. La persona quiere un tercero que reproduzca el Circuit de Barcelona-Catalunya y ha dado cinco imágenes del recinto. Un circuito real conocido aporta variedad: una recta larguísima, una zona técnica y un estadio de gradas.

## Cost of not building it
El modo carrera sigue con dos circuitos. Nada se rompe: el coste es solo menos variedad.

## The cheapest alternative
Reutilizar el entorno de Nürburgring con otro trazado. Daría una pista nueva, pero sin tribunas, estadio ni boxes nadie reconocería Montmeló, que es justo lo pedido.

## Goals
- Quien conozca el circuito lo reconoce por la silueta y por sus zonas.
- Se corre con las mismas reglas y la misma conducción que los otros dos.
- El nivel visual iguala o supera el de Nürburgring corto.

## Non-goals / out of scope
- Reglas nuevas: varias vueltas, parada en boxes, neumáticos, lluvia o banderas.
- Físicas nuevas: grava que frena, rampas, peralte o desniveles.
- Un hoyo de minigolf, torneos o clasificación en el servidor.
- Los accesos, los aparcamientos, las siete puertas y la estación de tren.
- Cambiar los dos circuitos que ya existen.
- Patrocinadores reales y logotipos de Fórmula 1.

## Users & context
Jugadores que abren Mapas para correr contra siete rivales controlados por el juego o con amigos en una sala, en móvil o en ordenador.

## What the user can do
Cualquier jugador puede elegir Montmeló en los mismos sitios donde hoy elige los otros circuitos, y correrlo solo o con amigos.

## What result they get
- **Silueta:** la variante de 16 curvas con chicane final, elegida por Chakets. La referencia del trazado es la imagen 1, el plano numerado. La imagen 5 solo sirve para situar las tribunas.
- **Chicane final (14 y 15):** exagerada para que se note. El salto lateral pasa de unos 4 m a unos 7 m, desplazando hacia fuera el tramo entre la 15 y la 16. Es la única deformación permitida.
- **Sentido:** el de la flecha de salida de la imagen 1.
- **Tamaño:** vuelta de unos 400 m en un recinto de unos 122 × 33 m, con pista de 3,2 m como las otras dos. Unos 47 s a velocidad de crucero, menos con turbos.

| Zona | Curvas | Qué se reconoce | Decisión del jugador |
|---|---|---|---|
| A. Recta y boxes | meta a 1 | Tribuna principal cubierta, edificio de boxes, parrilla, pórtico de salida | Elegir carril para encadenar turbos |
| B. Primera chicane | 1 a 3 | Tribunas de la curva 1, curva 3 larguísima | Cerrar la curva o salir ancho |
| C. Lomas verdes | 4 a 6 | Praderas con público, pinos, horquilla | Cuándo soltar antes de la 5 |
| D. Subida | 7 a 9 | Tribunas a la izquierda, curva rápida | Arriesgar por el turbo del interior |
| E. Estadio | 10 a 13 | Anfiteatro de gradas que envuelve la pista | Enlazar curvas lentas sin tocar muro |
| F. Chicane y última curva | 14 a 16 y meta | Zigzag lento entre pianos, gradas y entrada a la recta | Frenar para enlazar el zigzag o rozar el muro, y salir recto hacia la meta |

Las tribunas se colocan por número de curva según la imagen 5. Los puntos cardinales del texto pegado no coinciden con las imágenes y no se usan.

## What it must respect
- Una vuelta, límite de tres minutos, semáforo de tres segundos, ocho participantes y la conducción actual.
- Publicidad solo de Golf Cash Battle y nada pintado en el asfalto (`ftd/carreras-publi-propia.md`).
- Turbos separados: la persona ya pidió quitar los que estaban juntos en los otros dos circuitos.
- Identidad propia, sin copiar elementos distintivos de Nürburgring ni de Burgueño.
- Interfaz en español y fluidez y tiempo de carga de la constitución (P7.1 y P7.4).

## How it proves it
- El contorno generado superpuesto a la imagen de referencia, guardado como captura.
- Pruebas automáticas del trazado, los turbos, la parrilla y una carrera completa con rivales.
- Capturas de las seis zonas, revisadas antes de darlo por hecho.
- Lista de comprobaciones para que la persona lo pruebe jugando.

## Behaviour
- **Principal:** se elige el circuito, aparece la parrilla, semáforo, una vuelta y clasificación con récord propio de Montmeló.
- **Límite:** quien no termina en tres minutos queda como no clasificado, igual que hoy.
- **Borde:** en los tramos próximos entre sí, el juego no confunde en cuál está el jugador ni le cuenta avance que no ha hecho.
- **Error:** si el escenario no carga, pasa lo mismo que en los otros circuitos.

## Acceptance criteria
- Given la pantalla de Mapas, When se abre, Then Montmeló aparece con nombre, miniatura y botones de jugar solo y con amigos.
- Given una sala con amigos, When se elige circuito, Then Montmeló está entre las opciones y todos corren la misma pista.
- Given el trazado generado, When se superpone a la referencia ajustando solo escala, giro y posición, Then el eje no se aparta más de 1,6 m (media pista) en ningún punto entre la meta y la curva 13. Desde la 14 hasta la entrada en la recta se admiten hasta 4 m.
- Given la chicane final, When se mide, Then el salto lateral entre sus dos ejes está entre 6,5 y 8 m y ninguna línea recta la cruza entera sin tocar muro.
- Given el trazado generado, When se mide, Then la vuelta tiene entre 380 y 420 m y dos tramos no consecutivos nunca están a menos de 4,1 m entre ejes, el mínimo que ya funciona en Nürburgring.
- Given una carrera simulada con siete rivales, When termina, Then los siete completan la vuelta antes de tres minutos.
- Given el final de un turbo, When se mide hasta el siguiente, Then hay al menos 15 m.
- Given un participante junto a un tramo vecino, When avanza o choca, Then su progreso no salta al otro tramo.
- Given el escenario, When se revisan sus rótulos, Then no aparece ninguna marca real salvo el nombre del circuito.
- Given los otros dos circuitos, When se pasan sus pruebas, Then siguen en verde; solo cambian las listas que enumeran los circuitos del catálogo.

## Points to clarify
- **suposición tomada** — el salto de la chicane es de unos 7 m. *Base:* es algo más del doble del ancho de la pista, suficiente para obligar a girar. *Riesgo:* si al jugarla corta demasiado el ritmo, se reduce.
- **suposición tomada** — es un mapa del modo carrera, no un hoyo. *Base:* se pidió «mapa de carreras» y ese modo ya existe. *Riesgo:* si fuera un hoyo, cambia toda la spec.
- **suposición tomada** — vuelta de unos 400 m. *Base:* medida a mano sobre la imagen 1, con más separación entre tramos que Nürburgring (5,6 m frente a 4,1 m). *Riesgo:* es un 29 % más larga que Nürburgring (311 m).
- **suposición tomada** — el nombre visible es «Circuito de Montmeló». *Base:* así lo llama la persona. *Riesgo:* solo cambian textos.
- **suposición tomada** — grava y hierba son decorado, y los muros delimitan la pista. *Base:* los otros dos circuitos funcionan así. *Riesgo:* si debe frenar, hay que tocar la física.
- **decisión diferida** — desniveles reales del circuito; fuera de este ciclo.

## Revisions
- 2027-01-01, tras la aprobación y sin consultarla: «las pruebas de los otros circuitos no se modifican» pasó a «solo cambian las listas del catálogo». Además, `race-drive.test.js` descarta ahora las salidas de turbo en las que la bola no cabe junto al muro.
- 2027-01-01: la chicane salta 7,3 m (eran 7,0) para cumplir el criterio de la recta tal como se aprobó.
