---
type: verification
title: Verificación — Circuito de Montmeló — 2027-01-01
description: Pruebas, compilación y revisión visual del tercer circuito del modo carrera; falta medirlo y jugarlo en dispositivos reales.
tags: [sdd, verification, mapas, carrera]
topic: sdd
slug: circuito-montmelo
timestamp: 2027-01-01T17:30:00Z
source_state: 8c4b307f (limpio; el commit siguiente solo cambia esta ficha)
---

# Verificación — Circuito de Montmeló

[Spec](../specs/circuito-montmelo.md) · [Plan](../plans/circuito-montmelo.md)

![Plano medido: la línea roja es el plano original](../../../attachments/montmelo/capturas/plano-medido.webp)

## Controles
- Pruebas: `node --test` sobre los 281 ficheros, en cinco partes. 3.050 pasan, 0 fallos, 0 canceladas, sobre el modelo final.
- Compilación: `vite build` correcta.
- Seguridad: NO-APLICA. No hay entradas nuevas de usuario, permisos ni servidor.

## Criterios de aceptación
- [x] Aparece en Mapas y en la sala: `screen-maps.test.js`, `screen-sala.test.js`.
- [x] Silueta: 0,09 m de desvío máximo hasta la 13 y 3,91 m en la chicane (límites, 1,6 y 4 m).
- [x] Chicane: salto de 7,3 m. Desde 4 m antes hasta 4 m después no la cruza ninguna recta (49 combinaciones).
- [x] Longitud: 406,2 m. Separación entre tramos por encima de 4,1 m.
- [x] Siete rivales completan la vuelta entre 44,1 y 51,7 s en la simulación.
- [x] Turbos: 20,1 m libres como mínimo entre dos seguidos.
- [x] El progreso no salta de tramo, tampoco pegado a cualquiera de los dos muros.
- [x] Sin marcas reales: atlas y capturas revisados a ojo.
- [x] Los otros circuitos siguen en verde, con el cambio de prueba que se explica abajo.

## Revisión visual en el motor
Laboratorio `scripts/carrera-lab.html`, calidad alta y baja: general, cenital, doce puntos de la vuelta y los once turbos. Sin errores de consola. Tras juntar los cambios de la rama, que tocan el dibujo de los turbos, se volvieron a mirar los tres de la recta y la chicane. Se corrigió un defecto: el modelo ponía arbustos sobre el asfalto del paddock.

| Calidad alta | Montmeló | Nürburgring |
|---|---|---|
| Llamadas de dibujo, con siete rivales | 84 | 77 |
| Triángulos dibujados, con siete rivales | 212.460 | 204.126 |

GLB: 2,72 MB, 79.900 triángulos (48.059 en calidad baja).

## Cambio en una prueba compartida
`race-drive.test.js` probaba salidas de turbo con la bola metida en el muro, algo que ahora ocurre con los turbos de un solo carril. Se descartan las posiciones donde la bola no cabe. Antes se midieron 7.614 salidas posibles: ninguna acaba fuera.

## Capas no ejecutadas
- **SUSTITUIDA** — rendimiento: el navegador de prueba dibuja por software (1,2 fps en los dos circuitos). Se compararon llamadas y triángulos; eso no mide los FPS en un móvil (P7.1) ni el tiempo de carga (P7.4).
- **SUSTITUIDA** — carrera completa en pantalla: se simuló con la física real. No detecta problemas de cámara ni de tacto.
- **SUSTITUIDA** — parpadeo: pares de capturas con la cámara movida 2 cm, no vídeo.
- **HERRAMIENTA-AUSENTE** — carrera en sala con dos dispositivos: solo la cubren las pruebas.

## Vuelta atrás
Revertir el commit del circuito. No hay migraciones ni datos guardados, salvo el récord local.

## Veredicto
Los criterios automáticos se cumplen. El cierre completo queda PENDIENTE de la prueba de Chakets en móvil y en sala.
