---
type: ftd
title: Salón Arcade — tema neón unificado y mapa nuevo
description: Unifica neon y neonPink en un tema de máquina recreativa, con piezas, sonido y música propios, y un mapa con ciudad arcade de Blender.
tags: [ftd, mapas, temas, audio]
timestamp: 2026-12-26T00:00:00Z
author: Chakets
branch: la-chaqueta-bionica-neon
status: in-progress
---
# Salón Arcade

Referencias del usuario: `02-DOCS/attachments/salon-arcade/`. 1 isométrica, 2 planta (manda en el trazado), 3 alzado
(alturas), 4 salida, 5 entorno (manda en el estilo), 6 hoja de piezas, 7 salida con entorno, 8 planta del entorno, 9 pinball.

## Intent
Un solo tema neón con aspecto de recreativa retro, y un mapa que lo estrena: un pinball flotando sobre una ciudad arcade.

## Scope
Dentro:
- `neon` absorbe a `neonPink`, que desaparece. Ningún hoyo usaba ninguno de los dos.
- Muros de metal oscuro con tubo de neón encima, también en curva, con ciclo de color continuo.
- Rebotes, aceleradores, bloque móvil, borde del hoyo y motas de recreativa.
- Efectos, ambiente y música propios del tema.
- Mapa «Salón Arcade» con escenario de Blender. Objetivo: 4 golpes perfecto, 6 de media, 10 de máximo.

Fuera:
- `cyber2078` y su hoyo: se ven y suenan igual que hoy.
- Mesas online (`mapsOnly`), migraciones y despliegue.
- Flippers que golpeen: son muros fijos con forma de flipper.

## Decisiones
- **Ciclo de color:** una vuelta lenta del espectro (unos 12 s), desfasada a lo largo del muro. Sin parpadeos bruscos.
- **Curvas:** el muro es una sola pieza barrida por toda la cadena de tramos, sin postes en los empalmes suaves.
- **Contrato del tema:** `THEMES.neon` lleva `sound: 'arcade'`, `sfxSet: 'arcade'`, `music: 'arcade'`;
  `THEME_DECOR.neon` lleva `walls.kind`, `obstacles.kind`, `boost.kind` y `cupRim.kind` = `'arcade'`.
- **Música:** compuesta por código (WebAudio). Sin descargas ni licencias.
- **Puente (usuario, 2026-12-26):** sin bordes, para que el atajo tenga riesgo: la bola puede caer a los dos lados. Solo
  líneas de luz ámbar a ras de suelo. Sin acelerador nuevo en la zona de bumpers.
- **Túnel (usuario, 2026-12-26):** la ruta de los bumpers se premia con un portal detrás de ellos. Sale al fondo del green,
  detrás del hoyo y de cara a él. Descartado por medición: abrir las esquinas de la mesa (solo la usa el 1 %) y además
  frenar el puente (media 7,2).

- **Sin fondos continuos (usuario, 2026-12-26):** fuera el ruido y los zumbidos del ambiente en todos los temas (viento, olas,
  grillos, runas, recreativa, casino, espacio). Quedan los sonidos sueltos, la música y la rodada con la bola en marcha.
  La grada sigue con sus cánticos grabados.
- **Silencio al acabar (usuario, 2026-12-26):** música, ambiente, rodada y carga se apagan al embocar, con el tiempo agotado
  y en cualquier otro final, en todos los modos (`endHoleAudio`). Los efectos sueltos del resultado siguen.

## Checklist
- [x] T1 Tema unificado y muros con curva y ciclo de color — tests en verde; visto en el juego
- [x] T2 Rebotes, aceleradores y bloque móvil — tests en verde; rebotes vistos en el laboratorio
- [x] T3 Efectos, ambiente y música — escuchados por el usuario; quitado el fondo continuo
- [x] T4 Trazado del mapa — tests propios en verde; los rivales lo terminan
- [x] T5 Ciudad arcade en Blender — 95.077 triángulos, 3,74 MB; `comprobar.py` «todo bien»
- [x] T6 Dificultad — media 5,65; las dos rutas se usan (78 % túnel, 22 % puente)
- [ ] T7 Cierre — tests, build, copia del servidor y `rsc risk` (nivel 1) hechos; falta el revisor

## Evidence
Estado, 2026-12-26, con el túnel:
- `pnpm test` (repartido en partes): 2643 tests, 2643 bien, 0 mal (ya unido con `main`; es el hoyo 28).
- `vite build`: correcto.
- Dificultad (1500 partidas simuladas por nivel):

  | Jugador | Media | Sin embocar | Por el túnel | Por el puente |
  |---|---|---|---|---|
  | Medio | 5,65 | 0,9 % | 78 % | 22 % |
  | Bueno (mitad de error) | 4,98 | 0,1 % | 68 % | 35 % |
  | Flojo (error x1,5) | 6,49 | 4,5 % | 87 % | 12 % |

  Antes del túnel: media 6,3 y 99,6 % por el puente. El 24 % de las partidas de nivel medio acaba en 4 golpes o menos.
- Visto en el juego, en calidad alta y con la salida del túnel aún a la entrada del green: ciudad, bloque, túnel y green
  bien; sin el poste suelto.
- `cyber2078`: mismas huellas antes y después del cambio de tema (tema, muros, esquina y hoyo).
- Rendimiento en este PC (informe del agente, antes del túnel): unos 144 FPS, el tope; 74 llamadas de dibujo.
- Nothing Phone 2a, calidad media: sonido y rendimiento correctos (usuario).

Arreglado: miniatura y tarjeta de Mapas; poste suelto del green (un muro sin dibujar cortaba la unión,
`arcadeRuns`); el bloque móvil salía en mitad del vacío en las vistas quietas.

## Falta
1. El usuario prueba el mapa: túnel con la salida nueva, caída por los dos lados del puente, minimapa y calidad baja.
2. Revisor de código (nivel 1 pide uno) y auditoría de seguridad: no ejecutados.
3. Diferencias con las imágenes: suelo y chevrones más violetas, arena marrón, estrellas por delante del sol. El tubo
   recorre el espectro en vez de un color por zona, como pidió el usuario.

## Next
Jugar el mapa: `VITE_BACKEND=local pnpm dev`, abrir `/#hoyo28` y pulsar PRÁCTICA.

## Mesas (2026-12-28)

Entra en el sorteo de las partidas locales y online: se quitó `mapsOnly` y la migración
`20261228120000_seis_mapas_online.sql` pone `course_count` 29 y 10 golpes de máximo en el índice 27.
Publicado en producción el 2026-12-28. Lo comprobado y lo que falta: [mesas-seis-mapas](mesas-seis-mapas.md).
