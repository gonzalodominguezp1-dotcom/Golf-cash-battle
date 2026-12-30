---
type: spec
title: Spec — La Gran Operación
description: Mapa nuevo dentro de un paciente de quirófano. Se entra bajo la sábana por un asterisco que se abre y se cierra, y el hoyo está en el corazón.
tags: [sdd, spec, mapas]
timestamp: 2026-12-30T12:00:00Z
topic: sdd
slug: gran-operacion
status: implemented
branch: la-chaqueta-bionica-operacion
---

# Spec — La Gran Operación

> Inherits: [constitution](../constitution.md) · Trazado: `01-TOOLS/blender/operacion/trazado.py` · [Plano](../../../attachments/operacion/plano.png) · Referencias: `02-DOCS/attachments/operacion/`

Marcas: **[pedido]** lo pidió la persona; **[propuesta]** lo decide esta spec y se puede cambiar.

## Qué se pide
- Un mapa como un juego de mesa de operaciones, parecido a las dos imágenes. **[pedido]**
- Se empieza bajo la sábana, se entra por el ano, simulado con un asterisco, y se sigue por los intestinos hasta el hoyo, que es el corazón. **[pedido]**
- Cada toque de muro suena «pi». Caer en un foso suena el pitido largo del monitor. **[pedido]**
- Las setas son glóbulos rojos y las aspas son huesos. **[pedido]**

## Recorrido

| Zona | Decisión | Piezas del motor |
|---|---|---|
| 1 Cama y sábana | Subir la tela con fuerza y a tiempo: el asterisco está 3 s abierto y 1,2 s cerrado | `slopes`, `windmills` |
| 2 Bifurcación | Derecha, colon: empuja, con una úlcera. Izquierda, recto a la vía: puntería y una píldora de guardia | `boosts`, `pits`, `portals`, `movers` |
| 2b Intestino delgado | Donde se acaba al fallar la vía: más largo, con empujones | `boosts`, `movers` |
| 3 Estómago | Pasar entre el hueso y el ácido | `spinners`, `pits`, `sand` |
| 4 Pecho | Saltar el foso o rodear por el pulmón, entre glóbulos rojos | `ramps`, `pits`, `bumpers` |
| 5 Corazón | Tres entradas: punta y los dos lados | `cup` |

## Cómo se ve cada pieza [propuesta]
- **Asterisco** (cambio pedido al aprobar, 2026-12-30): de piel oscurecida, con ocho pliegues en asterisco y restos de heces. Al abrirse y cerrarse, el fondo se ve negro; al entrar la bola, la pantalla pasa de negro a la luz normal del mapa. **[pedido]** En tono de dibujo animado y asomando por la ventana de un paño quirúrgico, sin más anatomía alrededor. **[propuesta]**
- **Glóbulos rojos:** disco bicóncavo de radio igual a `r`. **Huesos:** dos cabezas y caña dentro de `len` y del medio grueso de choque.
- **Píldoras** (`movers`), **algodones** (`sand`), **depresor de madera** (rampa), **vía de suero** (tubo), **anillos que laten** (empujones).
- **Paciente original**, dormido, con gorro de quirófano. No copia el nombre, la cara ni el tablero del juego comercial.
- Canales hundidos en la piel con borde metálico: nada alto tapa la bola. La sábana va en `nocast_ceil_*`.

## Sonido
- Conjunto `operacion` en `SFX_SETS`: sustituye `wall` y `fall`.
- Hoy el motor solo suena con choques de más de 2 m/s. Este mapa baja ese umbral, con una pausa mínima entre pitidos para que rozar una curva no sea un zumbido.
- Pitido largo en ácido, úlcera, foso del pecho y salida fuera del cuerpo. Los aterrizajes de un salto no pitan.
- Ambiente: latido suave y monitor de fondo.

## Fuera de alcance
- Física nueva, sangre o heridas.
- Mesas con dinero: entra solo en Mapas (`mapsOnly: true`). Pasarlo a mesas exige aprobación, migración y publicar `submit-hole`.

## Criterios de aceptación
- [ ] AC1 El asterisco es la única entrada al cuerpo, y cerrado no deja pasar la bola.
- [ ] AC2 Todos los `bumpers` son glóbulos rojos y todos los `spinners`, huesos; lo visible coincide con lo que choca.
- [ ] AC3 Cada choque audible con un muro da un pitido corto, sin zumbido al rozar; cada foso, el pitido largo. El silencio del juego los calla.
- [ ] AC4 `difficulty-lab` (600 partidas, sin opciones): media entre 9 y 12, y como mucho un 5 % sin embocar.
- [ ] AC5 Vía y estómago los usa cada uno al menos un 25 % de las partidas.
- [ ] AC6 glb de 5 MB y 250.000 triángulos como mucho.
- [ ] AC7 El hoyo va detrás de La Ruleta, que conserva su índice.
- [ ] AC8 `pnpm test` y `pnpm run build` pasan.
- [ ] AC9 La persona lo juega y lo da por bueno junto a sus imágenes.

## Medido (2026-12-30)
`node scripts/difficulty-lab.mjs "La Gran Operación"`, 600 partidas sin opciones: media 8,94 (seis centésimas por debajo de AC4), mediana 8, p95 15, 1 % sin embocar. Por la vía, 37,8 % (media 8,2); por el salto del pecho, 55 % (media 9,2). El jugador simulado no mide el ritmo del asterisco.

El tanteo con rejilla gruesa engañó: daba un reparto igualado que la fina desmintió (84 % por la vía). Lo arregló dar más empuje al colon, no estrechar el tubo.
