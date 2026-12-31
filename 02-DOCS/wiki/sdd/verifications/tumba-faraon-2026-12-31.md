---
type: verification
title: Verificación — La Tumba del Faraón
description: Los 18 criterios de la spec, uno a uno, con su prueba y lo que queda sin comprobar.
tags: [sdd, verificacion, mapas]
topic: sdd
slug: tumba-faraon
timestamp: 2026-12-31T19:00:00Z
---

# Verificación — La Tumba del Faraón (2026-12-31)

[Spec](../specs/tumba-faraon.md) · [Plan](../plans/tumba-faraon.md) · [Plano medido](../../../attachments/tumba-faraon/plano-medido.png) · [Medidas](../../../attachments/tumba-faraon/medidas.txt) · [Capturas](../../../attachments/tumba-faraon/capturas/)

PC de prueba: Windows 11, RTX 5070 Ti. Las partidas de dificultad son simuladas, no de personas.

| AC | Resultado | Prueba |
|---|---|---|
| 1 | **Cumplido** | Compilación en modo local: sale en Mapas con su miniatura, se abre y un golpe real cuenta uno. De principio a fin lo terminan los rivales simulados (`tumba-trazado`); nadie lo ha jugado entero a mano |
| 2 | **Cumplido** | `tumba-mapa`: índice 34, fuera de mesas y desempate, los 34 huecos anteriores iguales |
| 3 | **Cumplido** | 400 partidas: media 11,65 y 11,57; sin terminar 1,0 % y 2,0 % (en el límite). Con 1600: 11,38 y 1,1 % |
| 4 | **Cumplido** | 1600 partidas: recto 63 % / rodeo 37 %; cobra 50 % / puente 50 % |
| 5 | **Cumplido** | 1600 partidas, sorteo no usado para ajustar: el recto ahorra 0,57 (±0,19) y la cobra 1,00 (±0,17). Con 400, una de dos tandas dio 0,16 en el recto: esa muestra no basta |
| 6 | **Cumplido** | `tumba-trazado` (vuelve parada al sitio del golpe). El golpe se suma solo al tirar: leído en `GolfGame.js` |
| 7 | **Cumplido** | `tumba-trazado`: cada bloque cierra y abre, ciclo de 5,71 s, nunca dos cerrados a la vez |
| 8 | **Cumplido** | `tumba-corredor-*`: bolas paradas por todo el corredor y cuatro instantes, con contraejemplo |
| 9 | **Cumplido** | `tumba-trazado`: de 0,1 a 13 m/s, para siempre a 1,3 m del hoyo, sin embocar |
| 10 | **Cumplido en horizontal. No cumplido en móvil vertical** | 560 miradas al azar, medidas antes de los últimos fundidos de cámara y del cambio de rocas: 4 con la bola tapada (2 por la cobra, apuntando fuera de la pista; 2 por un bordillo con la bola pegada). En vertical, desde la entrada de la cámara el sarcófago no cabe en pantalla |
| 11 | **Cumplido, con restos lejanos** | Sin parpadeo: cámara movida 2 mm, cambia el 0,22 % de los píxeles o menos, en bordes. Defectos encontrados y corregidos, abajo. Quedan 16 rayos que ven caras por detrás en el borde de la pirámide, sin que se noten en las capturas |
| 12 | **Cumplido** | Capturas junto a su imagen. Está cada elemento de la tabla y ninguno de los descartados |
| 13 | **Cumplido** | `tumba-modelo`: menos de 5.000.000 bytes y de 250.000 triángulos |
| 14 | **Cumplido en PC. Móvil: no comprobado** | 132 imágenes por segundo a 1920x1080. Carga de 2,8 s desde Mapas, servido en local |
| 15 | **Cumplido** | `course-35.webp`, 1600x900, solo la pista |
| 16 | **Cumplido en la señal. De oído: no comprobado** | `tumba-audio`: cinco sonidos distintos, bucle sin silencio, nada suena con el sonido apagado |
| 17 | **Cumplido** | 3038 tests de 3038 y compilación en verde; `physics.js` sin cambios |
| 18 | **Cumplido** | [Captura](../../../attachments/tumba-faraon/capturas/hoyo-efecto.webp). `tumba-tema`: ningún otro mapa lo usa |

## Defectos encontrados y corregidos
Luz de mediodía dentro · abismo poco hondo · hilo dorado con quiebros · losas de la pirámide sin apoyo ni textura · placa suelta junto al tesoro · franjas de color enormes · bloque que tapaba la bola en la explanada · columna que tapaba la vista en la cámara · pirámide que tapaba la vista aérea desde el norte · rocas de la cobra lisas · una roca dentro de su boca · llamas y mancha negra en la miniatura · hoyo sin tarima. El banderín lleva el logo del juego, a petición de Chakets.

## No comprobado
- Móvil real: fluidez, carga y tacto.
- El sonido de oído y su equilibrio dentro del juego.
- Una partida entera jugada por una persona, y si las rutas se reparten como en la simulación.

## Notas
- `obstaculos-borde.test.js`: en los mapas con `cupRim.plain` ya no se suma el aro del hoyo al coste de ahora, porque el juego no lo dibuja. Afecta también a La Gran Operación, que ya pasaba antes.
- `obstaculos-juego.test.js`: en la tumba, la cámara de la prueba mira desde más arriba, porque sus bloques también se funden si tapan el aro o el césped de delante.
- `pnpm audit --prod`: sin avisos. `deno check` no se ha ejecutado aquí (no está instalado): lo pasa la integración continua al subir.

## Vuelta atrás
Revertir sus commits. Es la última entrada de la lista y solo sale en Mapas: no toca datos ni partidas. `submit-hole` no se ha publicado; su sello ya no coincide con el de la web y la consola lo avisa, sin efecto en las partidas.
