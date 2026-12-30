---
type: feature
title: La Gran Operación (hoyo 34, índice 33)
description: Mapa dentro de un paciente de quirófano. Se entra por un asterisco de piel bajo la sábana y el hoyo está en el corazón. Solo en Mapas.
tags: [ftd, mapas]
timestamp: 2026-12-30T18:00:00Z
topic: ftd
slug: mapa-gran-operacion
---

# La Gran Operación (hoyo 34, índice 33)

## Intención
Un mapa como un juego de mesa de operaciones, según dos imágenes de referencia. Plano aprobado el 2026-12-30, con un cambio: el asterisco es de piel oscurecida con restos de heces, fondo negro y vuelta a la luz al entrar.

- [Spec](../sdd/specs/gran-operacion.md) · [Plano](../../attachments/operacion/plano.png)

## Zonas
Cama y lengua de tela, asterisco, bifurcación (colon con empujones, vía de suero o intestino delgado), estómago con ácido y hueso, foso del pecho (salto o pulmón) y corazón.

## Decisiones
- Sin cambios de física. Par 10, máximo 22.
- Fuente única: `01-TOOLS/blender/operacion/trazado.py`. Tras tocarlo: `--courses`, `build_operacion.py` y `pnpm run sync:functions`.
- El asterisco (`render/assets/asterisco.js`) es un molino con otro cuerpo: cerrado justo cuando `windmillBlocks` cierra. Al cruzar, el paño se quita con la pantalla ya en negro, pero solo mientras tapa la bola (`asteriskHides`). Desde dentro se ve su otra cara: mucosa rosada con la misma malla, así que las dos caras se abren y se cierran a la vez.
- La vía (`viaSuero.js`) es un tubo de `portals`; el hoyo lleva `liftTracks` para que se dibuje a la altura del cuerpo.
- Familia de obstáculos `surgery`: glóbulos rojos, fémures y píldoras.
- Pitidos (`audio/operacionMonitor.js`): suenan desde 0,25 m/s, con 0,16 s mínimos entre dos. Un golpe nuevo corta el pitido largo. El aterrizaje de un salto no pita.
- Órganos (`organos.py`): relieves sobre su silueta anatómica, recortados por los canales. Pulmones con lóbulos, hígado y vesícula, páncreas, bazo, riñones con sus vasos, asas, apéndice, aorta y tronco pulmonar.
- Muros del salto: los dos de la rampa no tenían malla y los costados del foso eran más bajos que el vuelo de la bola. `campo.salto` los dibuja y `build_operacion.py` falla si algún muro de la física queda sin dibujar.
- Todos los muros son del mismo acero (`campo.MURO`), también en la cama, el corazón y el salto.
- Sin piezas metidas unas en otras: cada órgano deja su sitio al de al lado (huellas en `organos.py`), y `monta.py` busca cruces entre las 27 piezas con nombre. Si hay alguno que no esté en `UNIDAS`, la construcción falla.
- Hoyo (`assets/pulsoHoyo.js`, `decor.cupPulse`): un latido. Con cada pico del monitor sale del filo una onda, y detrás otra más floja; nace redonda, se abre en forma de corazón y enciende las venas del suelo. Sustituye a unos glóbulos que giraban: la persona los descartó por parecerse demasiado a La Fortaleza. Nada debe girar alrededor del hoyo.
- La salida es el círculo verde del motor, como en todos los mapas. El modelo no dibuja alfombrilla.
- Movimiento (`assets/vidaOperacion.js`): la bilis hierve (burbujas, gotas, ondas y vaho), corazón y vasos laten con el pico del monitor, los pulmones respiran, las asas se contraen y el suero gotea. Todo sale del tiempo del hoyo; con movimiento reducido se queda quieto.
- El suelo del modelo lleva `capa`. Las caras degeneradas cierran Blender: `mallas.nodo` las quita.
- Paciente original, sin copiar el del juego comercial.

## Medida y pruebas
- 600 partidas: media 8,94, 1 % sin embocar; vía 37,8 % y salto 55 %.
- Modelo: 3,46 MB y 227.326 triángulos (tope: 5 MB y 250.000). En pantalla, unas 131 llamadas y 417.000 triángulos por fotograma (antes, 118 y 244.000).
- Capturas del juego real (salida, asterisco cerrado, a medias y abierto, fundido de entrada y cada zona): `scripts/estadio-lab.html` con Chrome sin ventana.
- Dos revisiones visuales con Haiku en el navegador el 2026-12-30 y tiras de fotogramas del movimiento.
- Sin comprobar: sonido de oído, fluidez en un móvil real y `deno check` (no está instalado).

## Para llevarlo a las mesas
Aprobación, quitar `mapsOnly`, migración (`course_max_strokes` `{"33":22}`, `course_count` 34) y publicar `submit-hole`. Antes tiene delante, en el 33, La Plaza de Las Ventas.

## Miniatura (2026-12-30)
Pedido por Chakets: como en los primeros mapas, solo el terreno de juego. El hoyo ya no está en `PREVIEW_SCENERY` (`courseModelRules.js`), así que la captura no carga su modelo y sale la pista del motor. El paño azul se oculta aparte (`PREVIEW_HIDDEN`), porque sobresale de la pista.
- Controles (`verify`, 2026-12-30): tests, 2978 de 2978; `pnpm build` correcto; `pnpm audit --prod` sin avisos y sin claves en el cambio; trazabilidad, petición de Chakets. Las tres imágenes, miradas junto a la de El Santuario Celestial.
