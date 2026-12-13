---
title: Tutorial guiado (interfaz + juego interactivo)
status: approved
date: 2026-12-04
author: la-chaqueta-bionica
replaces: 02-DOCS/wiki/ftd/tutorial-bienvenida.md (el popup por pasos actual)
---

# Tutorial guiado

## Problema
El tutorial actual es una tarjeta con texto por pasos. La persona lo probó y no le gusta: no enseña la interfaz real ni a jugar. Un jugador nuevo debe salir del tutorial sabiendo qué hace cada botón y habiendo jugado un hoyo de verdad.

## Objetivo
Dos tutoriales encadenados, con diseño cuidado y profesional:
1. **Interfaz**: focos sobre los botones reales del hub, explicando cada botón y la pantalla que abre. Termina en **Mapas**, donde el jugador **debe** elegir un mapa.
2. **Juego**: dentro de la partida de práctica de ese mapa, pasos **interactivos** que solo avanzan cuando el jugador hace la acción. Termina al **embocar**.

## Quién lo ve y cuándo
- Cuenta nueva, una vez, en el mismo momento que hoy (`welcomeFlow`, reclamo `claim_welcome_tutorial`, ya arreglado en R7).
- «Ver tutorial» en Ajustes lo repite entero.
- **Saltar con confirmación**: un botón discreto «Saltar tutorial» en ambos tutoriales abre «¿Seguro? Puedes repetirlo desde Ajustes» (Saltar / Seguir). Esc abre la misma confirmación.
- **Se retoma**: el progreso (fase y paso) se guarda por usuario en `localStorage` (`gcb.tutorialProgress.<uid>`). Si recarga o sale a medias, al volver al hub continúa donde estaba. Al terminar o saltar se borra y se marca visto.

## Parte 1 — Tutorial de interfaz (hub → Mapas)
Capa de **foco (spotlight)**: oscurece la pantalla, recorta un hueco animado alrededor del botón real, y una tarjeta (bocadillo) con flecha explica. Botones «Atrás» / «Siguiente», indicador de progreso (p. ej. 3/12) y «Saltar tutorial».

Orden (se omite el paso si el botón no existe en esa vista o está bloqueado; el texto lo dice si está bloqueado):
1. Bienvenida (popup actual, rediseñado) → «Empezar».
2. **Jugar**: partidas en vivo de 8 jugadores con entrada; el que menos golpes hace gana.
3. **Mesas**: niveles de entrada (Práctica → Esmeralda), bote y premios por puesto.
4. **Mapas**: practicar cualquier hoyo gratis.
5. **Amigos / sala**: invitar amigos y jugar en grupo.
6. **Ranking**.
7. **Skins**: bolas y efectos.
8. **Logros**.
9. **Cuenta** (avatar y anillo de nivel).
10. **Monedero**: créditos demo, sin valor real.
11. **Ajustes**: controles, calidad, sonido; aquí se repite el tutorial.
12. **Novedades** y **pantalla completa**.
13. «Ahora, a jugar»: el tutorial **navega a Mapas** solo.

En **Mapas**: foco sobre la rejilla, texto «Elige el mapa que quieras para tu primer hoyo». El botón «Lobby» y los atajos de navegación quedan **bloqueados** hasta elegir (sigue disponible «Saltar tutorial»). Al pulsar «Practicar hoyo» empieza la Parte 2.

## Parte 2 — Tutorial de juego (interactivo)
Panel compacto anclado arriba (no tapa la bola ni la zona de tiro), con icono animado del gesto (ratón o dedo según dispositivo), texto corto, barra de pasos y «Saltar tutorial». Cada paso se marca ✓ con una microcelebración y pasa solo al siguiente. Mientras dura, el contador de 30 s y cualquier cosa que penalice queda **en pausa o desactivada** (es práctica).

Pasos (cada uno se cumple con un evento real del juego):
1. **Mira alrededor**: girar la cámara (arrastrar / un dedo fuera de la bola). Se cumple al girar ≥ 90° acumulados.
2. **Acerca y aleja**: rueda o pellizco. Se cumple al cambiar el zoom en los dos sentidos.
3. **Vista general**: abrir y cerrar la vista del hoyo (botón o tecla). Se cumple al volver a la vista normal.
4. **Botones de la partida**: focos sobre cada botón del HUD (pausa, vista general, ajustes, marcador, etc.) con su explicación; avanza con «Siguiente».
5. **Apunta**: arrastrar desde la bola y mover la dirección. Se cumple con `onAim` y un cambio de dirección.
6. **Intensidad**: explicar la barra de fuerza (más lejos = más fuerte); se cumple al cargar por encima del 50 % y soltar/cancelar.
7. **Tira**: dar un golpe. Se cumple con `onStroke`.
8. **Elementos del hoyo**: si el mapa elegido tiene rampas, acelerador, molino, looping, portal, agua, arena o lava, un foco sobre el más cercano explica qué hace. Avanza con «Entendido» o al tocarlo con la bola. Si el mapa no tiene ninguno, se explican agua/fuera de límites con texto.
9. **Emboca**: llevar la bola al hoyo. Se cumple con `onSunk`.
10. **Fin**: celebración, «¡Ya sabes jugar!», y dos botones: «Seguir practicando» / «Ir al inicio». Se marca el tutorial como visto.

Si la bola cae al agua o sale, el paso actual sigue y un aviso breve explica lo que pasó.

## Lo que debe respetar
- Constitución: textos en español sencillo (U6.2); objetivos táctiles ≥ 44 px (U6.4); contraste AA y nada solo con color (U6.5); `prefers-reduced-motion` → sin animaciones, mismo contenido; nada que parpadee > 3/s (U6.6); vertical y horizontal sin scroll horizontal (U6.7); transiciones ≤ 1 s y 60 FPS (U6.1/P7.1): el foco es CSS/DOM, no cambia el render 3D.
- La física no cambia (C1.4/Q2.4): los pasos escuchan eventos, no tocan `physics.js`.
- Teclado: foco atrapado en la tarjeta en la Parte 1; en la Parte 2 las teclas del juego siguen funcionando.
- Móvil y escritorio: textos e iconos de gesto distintos (ya existe `toggleDevice`).
- Sin dinero: la partida es de práctica (`playFreePlay`).
- Una sola fuente de verdad del estado en reglas puras con tests.

## Cómo se prueba
- Reglas puras con TDD: máquina de estados (fases, pasos, condiciones de cumplimiento, saltar, retomar, omitir botones ausentes).
- Tests de que cada paso de juego se cumple con su evento y no con otro.
- `pnpm test` y `pnpm run build` en verde.
- La persona lo prueba a mano en móvil y escritorio (checklist en el FTD de implementación).

## Fuera de alcance
- Tutorial para partidas en vivo o torneos.
- Vídeos o voces.
- Cambiar la física o los hoyos.

## Preguntas abiertas
Ninguna bloqueante. Decisiones de la persona (2026-12-04): saltar con confirmación; foco en el hub; pasos y orden a criterio del agente, terminando al embocar; en paralelo con R4.
