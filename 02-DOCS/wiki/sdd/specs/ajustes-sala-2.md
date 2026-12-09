---
title: Ajustes de sala 2 — pestaña Sala, sala con «+», «Volver a jugar» por pasos y fallo de «Listo»
status: implemented
date: 2026-12-08
approved_by: Chakets (en el chat, 2026-12-08: «Si, tienes permiso» para migración de 15 s y subida a main)
author: la-chaqueta-bionica
branch: chaqueta-a2-sala2
---

# Spec — Ajustes de sala 2

## Problem & why
Tras probar la sala en grupo, Chakets pidió ajustes visuales (pestaña Sala, sala más ancha y animada, nombres que se salían, sección de amigos sobrante), quitar el popup de «Volver a jugar» y corregir un fallo: con la pantalla Sala abierta, al completarse el grupo no se entraba en la partida.

## Cost of not building it
Los grupos se quedan bloqueados en la Sala al pulsar «Listo»; la experiencia de grupo no se puede probar.

## The cheapest alternative
Arreglar solo el fallo de «Listo». Descartada: Chakets pidió todo el lote para probarlo junto.

## Goals
- Entrar en la partida desde la Sala cuando el grupo se completa.
- Pestaña «Sala» a todo el ancho de JUGAR, borde fino verde oscuro.
- Sala con el ancho de matchmaking, nombres con elipsis, degradado de mesa, hueco «+» con popup de amigos conectados, móvil animado.
- «Volver a jugar» por pasos en el propio botón, «Buscando en X...», 15 s, una línea en móvil.
- Mesas sin «Tu grupo».

## Non-goals / out of scope
- Añadir o quitar amigos desde la Sala (queda en la pantalla Amigos).
- Botón explícito de rechazar «Volver a jugar» (se rechaza dejando caducar o yendo al Lobby).

## Users & context
Jugadores con cuenta que juegan en grupo, en escritorio y móvil.

## What the user can do
- Pulsar la pestaña «Sala» sobre JUGAR; JUGAR lleva a Mesas.
- Invitar a amigos conectados desde el «+» de la Sala.
- Ponerse Listo en la Sala y entrar en la partida.
- Votar «Volver a jugar» y ver quién se suma.

## What result they get
- El grupo entra en la partida aunque estén en la Sala.
- El botón de revancha muestra un icono por miembro que se enciende al aceptar y «Buscando en X...» con el plazo del servidor (15 s).

## What it must respect
- Sondeo del grupo con `release` idempotente; reintento de 45 s si falta mi plaza.
- Solo amigos conectados en el popup; nombres escapados.
- prefers-reduced-motion apaga las animaciones; táctil ≥44 px.
- Migración nueva (UPDATE de app_config), sin editar las aplicadas. Solo pnpm.

## How it proves it
- `pnpm test` 2362/2362 y `pnpm run build` en verde con origin/main fusionado.
- Revisiones Haiku de grupo, revancha y sala en el registro del orquestador.
- `db push --dry-run`: solo `20261208120000_volver_a_jugar_15s.sql`.

## Behaviour
Como describen las FTD `02-DOCS/wiki/ftd/ajustes-sala.md` y los informes de cada tarea.

## Acceptance criteria
- [x] Tests y build en verde en la integración.
- [x] Revisión de corrección sin bloqueantes en grupo y revancha.
- [x] Revisión de la sala sin bloqueantes.
- [x] Migración de 15 s aplicada y alineada (2026-12-08, valor 15 verificado).
- [x] Pruebas manuales de Chakets (2026-12-09: «todo funciona okey»). Implementada en main 50f298c.

## Points to clarify
- (review-after) Los iconos de revancha se encienden por orden (N de M), no por persona.

## Pendientes tras la revisión (no bloquean)
- Afinar `tests/party-watch.test.js:360` (acepta marcado hasta 48 s) y `tests/replay-button.test.js:114` (comprobar `nowrap` dentro de la regla de 560 px).
- El test de foco de la Sala acepta Listo o Buscar; fijar la prioridad.
- Sin test del cableado `hubWatch(id)` en `main.js` (el módulo sí está cubierto).
- Endurecer `isImageUrl` (avatar) con la regex del servidor; hoy no es explotable.
