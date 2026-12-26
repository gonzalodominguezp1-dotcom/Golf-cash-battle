---
type: feature
title: Banderín con el logo en todos los mapas
branch: la-chaqueta-bionica
status: done
---

# Banderín con el logo en todos los mapas

## Intent
Todos los hoyos llevan el banderín con el logo del juego, sin excepciones.

## Scope
- Se quitan `flagPlain` (Islas en las Nubes, Gran Cañón, Galaxia, Umbral Rúnico) y `flagCheck` (tela a cuadros y mástil a franjas del Umbral Rúnico).
- Las fotos de Mapas salían con la tela roja lisa: la captura espera al logo y se regeneran.
- Fuera: carreras (sin hoyo ni banderín) y la marca de hoyo del minimapa.

## Checklist
- [x] Ningún tema cambia la tela: `tests/banderin-logo.test.js`.
- [x] Fotos regeneradas con `pnpm previews:capture`.
- [ ] Visual en partida (la hace la persona): que se distinga el banderín en el espacio y entre las ruinas.

## Miniaturas: solo el terreno de juego (2026-12-26)
La regeneración dejó entorno en algunas tarjetas de Mapas. Ahora el modelo de Blender solo se carga en la captura si el hoyo tiene lista en `PREVIEW_SCENERY` (Galaxia, Gran Cañón, Umbral Rúnico), que oculta su entorno; el resto sale con la pista del motor. Carreras y La Ruleta no se tocan. En el Gran Cañón, el puente roto suelto se recorta de la foto (`PREVIEW_CUT`), porque comparte malla con los puentes de juego.

