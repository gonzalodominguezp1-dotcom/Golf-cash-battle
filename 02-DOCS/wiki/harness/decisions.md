# Harness decisions

- Accepted plan `9d1e62f165192059c1c17c917cd81486179b6eb8f19a653029f8a02f8821c66a`.
- Project kind: software.
- SDD: selected.

## Gestor de paquetes: pnpm, nunca npm

- Decisión del usuario (2026-11-06): en este proyecto se usa **siempre pnpm**. No se ejecuta `npm` ni `npx` para nada.
- Instalar: `pnpm install`. Tests: `pnpm test`. Binarios (Supabase CLI, vite): `pnpm exec <bin>` o `pnpm dlx <paquete>`.
- El único lockfile válido es `pnpm-lock.yaml`. No se crea ni se commitea `package-lock.json`.
- Motivo: `npm install` generó un `package-lock.json` redundante junto al `pnpm-lock.yaml` ya versionado.
- Versión (2026-12-31, a petición del usuario): pnpm pasa de 11.24.0 a **12.31.0** en `packageManager` y en `vercel.json`; las dos deben ir iguales. pnpm 12 añade a `pnpm-lock.yaml` un primer bloque con sus propias huellas: es normal y se commitea. Probado en una copia limpia: instalación con `--frozen-lockfile`, 2978 tests, compilación y `pnpm audit --prod`. `deno check` no se ejecutó en local (no hay Deno); lo pasa el CI.

## Decorado: obstáculos y bordes del hoyo, en el juego

- Decisión del usuario (2026-12-01): acepta los obstáculos y los bordes del hoyo por tema y pide integrarlos. Lo siguiente, por el orden que
  ya había aprobado, son las montañas lejanas.
- Detalle, medidas y pendientes: [Rediseño 1 a 1 de los assets de entorno](../ftd/assets-entorno-1a1.md), «Tercer bloque».

## 2026-12-08 — Sala de grupo, ajustes 2
- Sin «Ahora no» en «Volver a jugar»: se rechaza dejando caducar (15 s) o yendo al Lobby.
- La Sala ya no gestiona amistades; solo invita a conectados desde el «+». Añadir/quitar amigos, en Amigos.
- La partida del grupo se abre también desde el hub (sondeo `hubWatch`).

## 2026-12-10 — Capas planas del suelo en modelos de Blender
- Decisión del usuario: el parpadeo de dibujos planos (alfombras, filetes de oro) ocurre siempre y se arregla mal de primeras; se documenta la receta para aplicarla desde el principio: [Capas planas que parpadean](capas-planas-parpadeo.md).
- Regla corta: un nodo `nocast_floor_<capa>` por capa, el suelo base como `nocast_floor_field`, 1-2 cm entre capas.

## 2026-12-24 — El Umbral Rúnico
- Salida orientada de portal: campo opcional `face` en `portals`; conserva la rapidez y orienta la salida. Sin el campo, nada cambia.
- El hoyo va en el índice 25 (miniatura `course-26.webp`): El Gran Cañón llegó antes a `main` con el 24.
- Solo en Mapas hasta que el usuario y Gonzalo lo prueben; pasarlo a las mesas espera su aviso.
- La ruta este queda como rescate más difícil para quien falla el arco (media 11,01 frente a 8,06 libre, medida previa al alta; ver evidencia en [la ficha](../ftd/mapa-umbral-runico.md)).

## 2026-12-28 — El Barco del Kraken
- Un obstáculo nuevo que abre y cierra el paso se hace como `windmills` con otro dibujo (`decor.mill.kind`), no con física nueva. Campo opcional `half` para el grueso de la puerta.
- Modelo de Blender sin `bpy` instalado: mallas con Python y shapely, y Blender solo monta y exporta (`01-TOOLS/blender/barco/monta.py`).

## Fotos y datos pesados en respuestas (29/12/2026)

- Ninguna respuesta del servidor lleva una foto entera: se usa `public._avatar_ref(...)` y el juego la resuelve
  (`src/backend/photoCache.js`). Lo vigila `tests/avatar-egress.test.js`. Única excepción: `my_profile`.
- Vale igual para cualquier dato grande nuevo: etiqueta por contenido y descarga única, nunca en una consulta en bucle.
- **Por qué:** las fotos en la lista de amigos (192 KB cada 5 s) agotaron los 5 GB de tráfico del plan.

## Dependencias al día, salvo Three.js (2026-12-31)

- A petición del usuario: Vite 5.4.21 → **8.4.6**, `@supabase/supabase-js` 2.118.0 → **2.121.0** y sharp 0.35.5 → **0.35.6**.
- Motivo: `pnpm audit` daba 10 avisos en Vite y esbuild, uno crítico (GHSA-p4f5-76q4-ffq7: ejecución de código con el servidor de desarrollo abierto a la red, como hace `pnpm dev`). Con la subida queda a cero.
- `build.target` queda fijado en `vite.config.js` con los navegadores de Vite 5. Sin eso, Vite 8 deja fuera los iPhone anteriores a iOS 16.4.
- Vite 8 no compila ficheros que no sean UTF-8 válido: se corrigió un comentario de `src/ui/tiebreakRoulette.css`.
- **Three.js se queda en 0.169.0.** Con la 0.188.0 no compila (falta `GTAOPass.js`), fallan 2 tests y 45 ficheros modifican sus materiales por dentro. Subirlo es una tarea aparte, con revisión visual.

## Suite de tests con lanzador propio (2027-01-01)

- `pnpm test` usa `scripts/run-tests.mjs`: un proceso por fichero, primero los que más tardaron la última vez.
- Una prueba del decorado que no mire árboles, rocas o suelo los quita con `{ plants, rocks, ground }`. La guardia es `tests/entorno-sin-plantas.test.js`.
- **Por qué:** la suite tardaba 188 s; ahora, unos 29. Detalle en [suite-rapida](../ftd/suite-rapida.md).
