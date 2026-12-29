---
type: verification
title: Verificación — El Umbral Rúnico — 2026-12-25
description: Pruebas del mapa antes de subirlo a main solo en Mapas.
tags: [sdd, verification, mapas]
timestamp: 2026-12-25T02:00:00Z
topic: sdd
slug: umbral-runico
source_state: unión de e56b452 con origin/main 1ef42c7
---

# Verificación — El Umbral Rúnico — 2026-12-25

## Pruebas
- Tests específicos sobre la unión: 188 de 188 (mapa, tema, portal, física del servidor, catálogo, El Gran Cañón y piezas compartidas).
- `pnpm build`: correcto.
- Suite completa: 2499 de 2499 antes de las últimas correcciones visuales y de la unión. No se repitió después, por decisión del usuario.
- Capturas del juego de los dos mapas tras la unión: se dibujan bien.

## Criterios
- [x] AC1: rutas y rivales; 200 de 200 embocan (habilidad 0,85 y 0,6).
- [x] AC2: media 8,06 y 0,0 % sin embocar en 20 (600 partidas).
- [x] AC3: el este se juega sin portal; media 11,01.
- [x] AC4: 948 entradas al portal simuladas, ninguna rebota ni vuelve a entrar.
- [x] AC5: 127.022 puntos, 0 escalones.
- [x] AC6: 148.352 triángulos y 4,67 MB; Baja sin hiedra, niebla baja ni sombras.
- [x] AC7: bola, hoyo y bordes legibles en capturas (Alta, Media, Baja y vertical).
- [x] AC8: tests de portales anteriores sin cambios.

## Marcha atrás
`git revert -m 1 <merge en main>`. Sin migración ni despliegue de funciones.

## Capas no ejecutadas
- **HERRAMIENTA-AUSENTE** — móvil físico, fluidez real y escucha del sonido: lo prueba el usuario con Gonzalo.
- **SUSTITUIDA** — suite completa sobre la unión: tests específicos; no detectan un fallo en módulos no tocados.
- `submit-hole` no se ha redesplegado: solo hace falta al pasar el mapa a las mesas. Mientras, la consola avisa de versión distinta.

## Conocido
- Con el zoom al máximo, dos posiciones junto a (5, -1) dejan la cámara a 0,52 m de la piedra.

## Veredicto
Apto para probarlo en Mapas. Falta el visto bueno jugando.
