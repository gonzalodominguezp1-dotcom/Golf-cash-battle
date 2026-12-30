---
type: feature
title: La Plaza de Las Ventas
description: Hoyo 33, la plaza de toros de Madrid a escala, con datos del catastro. Del burladero a la Puerta Grande y hoyo fuera.
tags: [ftd, mapas, blender]
timestamp: 2026-12-30T15:00:00Z
topic: ftd
---

# La Plaza de Las Ventas

Hoyo 33 (índice 32 de `COURSE_SLOTS`), solo en Mapas. Par 9, máximo 22. [Spec](../sdd/specs/plaza-de-las-ventas.md) · [plano](../../attachments/ventas/plano.png) · [contrato](../../../01-TOOLS/blender/ventas/CONTRATO.md).

## De dónde salen las medidas
- **Catastro** (Dirección General del Catastro, servicio INSPIRE de edificios, consultado el 2026-12-30): planta de la plaza, ángulo de sus torres y los edificios de alrededor con sus plantas (`barrio.json`). Hay que citar la fuente.
- **Escala** 0,361: ruedo de 61 m a 22 m. El graderío va un 9 % más corto de fondo para que el túnel no sea eterno.
- **Alturas de la fachada**: estimadas sobre una foto con personas como escala. No son oficiales.
- **Fotos**: 13 con licencia libre en `02-DOCS/attachments/ventas/`. Las que aportó la persona (aéreas, plano de localidades y planta) no se guardan en el repo: no consta su licencia. Ninguna foto se usa como textura.

## Cómo se construye
1. `python 01-TOOLS/blender/ventas/trazado.py --courses` y `pnpm run sync:functions`, si cambia la pista.
2. `python 01-TOOLS/blender/ventas/build_ventas.py`: un minuto; cada módulo (`plaza`, `pista`, `barrio`) se guarda en caché.
3. `node 01-TOOLS/blender/ventas/plano.mjs` y `node scripts/capture-course-previews.mjs "La Plaza de Las Ventas"`.
4. Para mirarlo: `ANGLE=d3d11 QUALITY=high node scripts/hole-shots.mjs "La Plaza de Las Ventas" <carpeta>`.

## Lo que añadió al motor
- `render/aoPass.js`: oclusión ambiental en tiempo real (GTAO), con `theme.ao` y solo en Alto.
- `theme.skyEnv`: los reflejos salen del cielo del mapa y no de un estudio.
- `course.model.intro`: la entrada enseña primero un punto del modelo; aquí, la fachada.
- `makeHeights` (de la Fortaleza) se comparte y admite una distancia máxima.

## Trampas
- Con un hueco entre la rampa y el bordillo, la bola se encajaba: el labio es el bordillo.
- En los paños grandes la oclusión horneada manchaba la pared entera: pesa menos cuanto más largo es el triángulo.
- Lo que va en instancias de GPU no puede llamarse `vis_alto_*`: se desvanecería todo a la vez.
- Blender se cae con triángulos degenerados al fijar normales: `nodo()` los quita.

- Dos caras en el mismo plano parpadean: había 291 m². `separa()` las aparta 4 mm; las bases de los edificios se hunden y el suelo no se toca.
- Cada sector es un nodo por material. Se aclaran juntos por el extra `pieza`; por separado quedaban medio transparentes.
- Aclarar por cajas borraba la fachada desde el túnel: ahora se mira si hay un paño de verdad entre la cámara y la bola (`exact`).
- El modelo son láminas de una cara: el juego las pinta por las dos, con `forceSinglePass` para no duplicar llamadas.

## Cambios tras la primera prueba (2026-12-30)
Pedidos por Chakets: toros de una cabeza con patas articuladas, banderillas más grandes (3,3 y 2,9 m; grueso 0,26 m), muros de la explanada unidos a la fachada y revisión de uniones y transparencias.

Segunda ronda, el mismo día, con tres capturas suyas: muro de la salida sin cara por dentro, burladero hueco por los extremos y salto sin muros laterales. Los tres, rellenos.

`invisibles()` (en `comun.py`) lanza una bola de prueba contra cada muro, por cada lado donde se juega y contra cada extremo suelto; si alguna no da con una cara dibujada, el modelo no se construye. Con el generador anterior daba 128 fallos; ahora, 0. Los datos `seg` del glb no bastan: dicen que hay un muro, no que tenga cara por los dos lados.

## Medidas
| | Resultado |
|---|---|
| Dificultad (600 partidas) | media 9,2; medios 9,5; callejón 9,0; sin terminar 0 % |
| Modelo | 4,95 MB, 99.000 triángulos propios |
| Vista general, por fotograma | Alto 974 llamadas y 1,84 M triángulos; Medio 470 y 0,90 M; Bajo 343 y 0,53 M |

## Pendiente
- [ ] La persona lo juega entero, en móvil y en ordenador, y escucha la música y los efectos (AC7 y AC12).
- [ ] Medir la fluidez en un móvil de verdad: las cifras de arriba son de un ordenador con gráfica.
- [ ] Decidir dónde se cita el catastro dentro del juego antes de publicarlo.

## Miniatura (2026-12-30)
Pedido por Chakets: como en los primeros mapas, solo el terreno de juego. El hoyo ya no está en `PREVIEW_SCENERY` (`courseModelRules.js`), así que la captura no carga su modelo y sale la pista del motor.
