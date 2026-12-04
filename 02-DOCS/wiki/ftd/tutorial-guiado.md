---
author: la-chaqueta-bionica
branch: chaqueta-tutorial-guiado
status: in-progress
spec: 02-DOCS/wiki/sdd/specs/tutorial-guiado.md
replaces: 02-DOCS/wiki/ftd/tutorial-bienvenida.md
---

# Tutorial guiado (interfaz + juego interactivo)

## Intent
Sustituir el tutorial de tarjetas por dos tutoriales encadenados. Parte 1: focos sobre los botones reales del hub, que acaba eligiendo un mapa en Mapas. Parte 2: un hoyo de práctica con pasos que solo avanzan cuando el jugador hace la acción, hasta embocar.

## Scope
- Dentro:
  - Reglas puras: `src/screens/guidedTourRules.js` (fases `welcome → ui → maps → game → done`, pasos, cumplimiento por eventos, saltar, guardar/retomar, elementos del hoyo, geometría del foco y del bocadillo, teclado, envoltura de los avisos del juego).
  - Vistas: `src/ui/guidedTour.js` (bienvenida, Parte 1, Mapas, confirmación de saltar, orquestación), `src/ui/guidedPlay.js` (panel de la Parte 2, iconos de gesto, final), `src/ui/spotlight.js` (foco) y `src/ui/tutorial.css`.
  - Entrada: `src/ui/tutorial.js` (`openTutorial`, `resumeTutorial`, `closeTutorial`, `playHooks`, `blocksNav`, `onRoute`).
  - Textos: `src/screens/texts/tutorial.js`.
  - `src/main.js`: `tutorialOpts`, `resumeTutorialSoon`, suscripción al router, `backGuard`, `playFreePlay` y `playScreen` (parámetro `tutorial`).
  - `src/screens/tutorialRules.js`: se quita el tour por pasos viejo (`STEP_IDS`, `startTour`, `nextStep`, `prevStep`, `toggleDevice`, `tourView`); siguen las reglas de cuándo sale el popup y su teclado.
- Fuera: física, hoyos (`physics.js`, `courses.js`, `replay.js`), economía y premios, tutorial de partidas en vivo, vídeos y voces.

## Comportamiento
- **Cuándo sale:** igual que antes (`welcomeFlow`, reclamo `claim_welcome_tutorial`). «Ver tutorial» en Ajustes lo repite entero desde la bienvenida.
- **Bienvenida:** popup rediseñado con las dos partes numeradas, «Empezar» y «Saltar tutorial».
- **Parte 1 (13 focos como mucho):** Jugar, Mesas (apunta a JUGAR, que abre Mesas), Práctica, Mapas, Amigos, Ranking, Skins, Logros, Cuenta, Monedero, Ajustes, Novedades + pantalla completa y «Ahora, a jugar». Un botón que no está se omite; uno bloqueado se enseña con su motivo. Bocadillo con flecha, «n/N», barra, Atrás/Siguiente y «Saltar tutorial». `#app` inert; Tab atrapado en el bocadillo; ←/→ atrás y siguiente; Esc pide confirmar.
- **Mapas:** el tutorial navega solo. El foco enmarca la rejilla; bocadillo fijo abajo. Lobby (`[data-lobby]`) inert y apagado; teclas 1-6 y atajos bloqueados; «atrás» del navegador no navega (`backGuard`). El desempate se oculta: no tiene hoyo.
- **Parte 2 (9 pasos):** Mira alrededor (≥ 90°), Acerca y aleja (los dos sentidos), Vista general (abrir y volver), Botones de la partida (foco en cada botón visible del HUD, «Siguiente»), Apunta (cargar y cambiar de dirección), Intensidad (más del 50 % y soltar), Tira (`onStroke`), Elementos del hoyo (el más cercano, con diana sobre él; «Entendido» o tocarlo con la bola; sin elementos, texto de agua y fuera del campo) y Emboca (`onSunk`). Panel arriba bajo el HUD (a la izquierda en horizontal), icono de gesto de dedo o de ratón, barra de pasos, ✓ «¡Hecho!» al cumplir. Agua, lava, fuera o agujero: aviso breve y el paso sigue.
- **Final:** confeti, «¡Ya sabes jugar!», «Seguir practicando» (sale el resultado del hoyo, que el tutorial retenía) e «Ir al inicio». Se marca visto y se borra el progreso.
- **Retomar:** `gcb.tutorialProgress.<uid>` en cada cambio de fase o paso. Al volver al hub (o al recargar) con el hub libre, sigue donde estaba; la partida a medias se retoma desde Mapas.
- **Partida en vivo:** se suspende (sin perder el progreso) y se retoma al volver al hub.
- **Sin dinero ni tiempo:** es Modo Libre (`timeLimit: null`, sin límite de golpes).
- Decisiones y desviaciones: `02-DOCS/wiki/sdd/decisions.md` (2026-12-04).

## Checklist
- [x] Reglas puras con TDD: `tests/guided-tour-rules.test.js`. Falló sin el módulo y pasa con él: 40 pruebas (una añadida en revisión, RED antes del arreglo: la bienvenida sobre Ajustes saltaba al último foco). Cada paso de juego se prueba con su evento y con todos los demás (no avanza).
- [x] Textos: `tests/tutorial-texts.test.js` reescrito para el tutorial nuevo (7 pruebas). Comprueba que cada paso, botón del HUD, elemento y aviso tiene texto; que los gestos de móvil y ordenador son distintos, y que Mesas no da importes.
- [x] `tests/tutorial-rules.test.js`: se quitan las 5 pruebas del tour por pasos viejo (lo sustituye la spec) y una prueba nueva comprueba que ya no existe.
- [x] Enganches con `main.js` y la vista: `tests/guided-tour-source.test.js` (7 pruebas de código fuente, como `play-screens-source`). Se escribieron después del código: fijan los enganches, no salieron de un RED.
- [x] `play-screens-source`, `screen-settings`, `welcome-tutorial` y `auth-signup-tutorial` siguen en verde sin cambios.
- [x] `pnpm run build` en verde.
- [x] `pnpm test` en verde (ver Evidence).
- [ ] Checklist manual (la hace una persona).

### Checklist manual — escritorio (1280×800 y 1920×1080)
- [ ] Cuenta nueva verificada: sale la bienvenida con rayos, monedas y las dos partes. «Empezar» lleva al primer foco (JUGAR).
- [ ] El hueco se desliza de un botón a otro sin saltos; el bocadillo nunca se sale de la pantalla y su flecha apunta al botón.
- [ ] «n/N» y la barra avanzan. «Atrás» no aparece en el primero. ←/→ avanzan y retroceden. Tab no sale del bocadillo. 1-6 y M no hacen nada.
- [ ] Cuenta de invitado: Amigos sale con «Ahora está bloqueado: requiere cuenta».
- [ ] Esc abre «¿Seguro…?»; «Seguir» vuelve; «Saltar» cierra y no vuelve a salir al recargar.
- [ ] Último paso «Ir a Mapas»: se abre Mapas, el Lobby está apagado y no responde; 1-6, Esc y «atrás» del navegador no salen. El desempate no está.
- [ ] Elegir un hoyo: panel arriba sin tapar la bola. Icono de ratón animado.
- [ ] Mira: clic derecho y arrastrar; ✓ «¡Hecho!» al girar un cuarto de vuelta. Mover el ratón sin pulsar no cuenta.
- [ ] Zoom: hace falta rueda en los dos sentidos.
- [ ] Vista general: Espacio dos veces (o «Ver mapa»).
- [ ] Botones: el oscuro tapa el HUD, el foco pasa por Ver mapa, Ajustes (Esc), Reiniciar, Mapas… con «Siguiente» o Enter. El ratón queda libre.
- [ ] Apunta: mantener clic y mover a los lados. Intensidad: pasar de la mitad y soltar (el golpe sale y cumple también «Tira»).
- [ ] Elementos: en un hoyo con rampa, molino, looping, portal, agua, arena o lava sale la diana sobre el más cercano y su texto. «Entendido» o Enter avanzan; pasar la bola por encima también. Si queda fuera de la vista, dice cómo verlo. Hoyo sin elementos: texto de agua y fuera del campo.
- [ ] Bola al agua o fuera: aviso azul breve; el paso sigue.
- [ ] Embocar antes de «Tira» (difícil): aviso y la bola vuelve a la salida.
- [ ] Emboca: confeti, «¡Ya sabes jugar!». «Seguir practicando» enseña el resultado del hoyo; «Ir al inicio» vuelve al hub.
- [ ] Sin cuenta atrás en ningún momento.
- [ ] Recargar en la Parte 1 (paso 5): al volver al hub sigue en el paso 5. Recargar en la Parte 2 (paso «Apunta»): al volver, abre Mapas con «Seguimos donde lo dejaste»; al elegir hoyo sigue en «Apunta».
- [ ] «Mapas» del HUD o Reiniciar (R) a medias: sigue en el mismo paso.
- [ ] Ajustes → «Ver tutorial» con una cuenta antigua: empieza en la bienvenida (sin «Cuenta verificada») y vuelve al hub.
- [ ] Con el tutorial abierto y una búsqueda en segundo plano: al arrancar la sala, el tutorial se quita y la sala se ve; al volver al hub, sigue donde estaba.
- [ ] Rendimiento: con el foco de la Parte 1 y el panel de la Parte 2, la partida sigue a 60 FPS (panel de FPS o `?perf`), también en un móvil de gama media.
- [ ] Movimiento reducido (SO o DevTools): sin rayos, monedas, confeti, latidos ni deslizamientos; los textos y pasos son los mismos.

### Checklist manual — móvil (375×812 vertical y 812×375 horizontal)
- [ ] Sin scroll horizontal en ninguna fase. Botones de 44 px o más.
- [ ] El bocadillo cabe en vertical; en horizontal va al lado del botón cuando arriba y abajo no cabe.
- [ ] Al girar el móvil el hueco sigue al botón.
- [ ] Mapas: el bocadillo abajo no tapa la última tarjeta (se puede desplazar).
- [ ] Parte 2: icono de dedo animado. Mira con un dedo fuera de la bola; pellizco en los dos sentidos; «Ver mapa» dos veces.
- [ ] En horizontal el panel va a la izquierda y no tapa la bola.
- [ ] Apunta: dedo en la bola, hacia atrás y a los lados. Intensidad: arrastre largo y soltar.
- [ ] Vibra al cumplir un paso si está activado en Ajustes.
- [ ] Lector de pantalla: el paso nuevo se anuncia (aria-live).

## Evidence
- RED: `node --test tests/guided-tour-rules.test.js` sin el módulo: `✖ tests\guided-tour-rules.test.js 'test failed'`.
- GREEN: `node --test tests/guided-tour-rules.test.js`: `ℹ pass 39 · ℹ fail 0`.
- Revisión: prueba nueva «bienvenida sobre otra pantalla» RED (`pass 39 · fail 1`), GREEN tras guardar siempre `UI_STEPS[0]` al salir de la bienvenida (`pass 40 · fail 0`).
- Tutorial completo: `node --test tests/guided-tour-rules.test.js tests/guided-tour-source.test.js tests/tutorial-texts.test.js tests/tutorial-rules.test.js`: `ℹ pass 62 · ℹ fail 0`.
- Enganches viejos: `play-screens-source`, `screen-settings`, `welcome-tutorial`, `auth-signup-tutorial` y el nuevo de fuente: `ℹ pass 56` antes de arreglar 3 del nuevo; después, todo en verde.
- `pnpm test` final: `ℹ tests 2207 · pass 2207 · fail 0` (base 2164).
- `pnpm run build` final: `✓ built in 2.15s`. Chunks del tutorial bajo demanda: `tutorial-*.css` 15,2 kB y `tutorial-*.js` 27,4 kB + 6,2 kB.
- Base antes del cambio: `pnpm test` `ℹ pass 2164 · fail 0`; `pnpm run build` en verde.

## Next
- Comportamiento a conocer: salir al inicio desde la pausa a mitad de la Parte 2 vuelve a Mapas (Lobby bloqueado) al cabo de ~1 s; es «continúa donde estaba», y se sale con «Saltar tutorial».
- La espera para retomar al llegar al hub dura 20 s; si el hub sigue ocupado (splash largo, recompensa), se retoma en la siguiente llegada al hub.
- Recorrer las checklists manuales.
- Revisión de un segundo agente (riesgo: vista sin tests de DOM; solo reglas y fuente).
- Si se quiere Esc para saltar también en partida, decidir qué hace con la pausa del juego.
