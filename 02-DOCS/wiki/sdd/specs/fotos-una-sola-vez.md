---
type: spec
title: Spec — Las fotos de perfil viajan una sola vez
description: Las respuestas que se piden en bucle dejan de llevar las fotos enteras, sin quitar ninguna foto de la pantalla.
tags: [sdd, spec, rendimiento]
timestamp: 2026-12-29T19:00:00Z
topic: sdd
slug: fotos-una-sola-vez
status: approved
branch: la-chaqueta-bionica
---

# Spec — Las fotos de perfil viajan una sola vez

> Ficha de trabajo: [ftd/fotos-una-sola-vez](../../ftd/fotos-una-sola-vez.md)

## Problem & why
El plan gratuito de Supabase superó los 5 GB de tráfico. La lista de amigos pesaba 192 KB, casi todo
fotos, y se pide cada 5 segundos.

## Goals
Bajar el tráfico de las respuestas en bucle sin cambiar nada de lo que se ve.

## Users & context
Quien juega con sesión iniciada.

## Behaviour
La respuesta trae una etiqueta; el juego pide la foto que no tenga y la coloca antes de pintar.

## Cost of not building it
El proyecto puede quedar restringido (error 402) y nadie podría jugar.

## The cheapest alternative
Pasar a un plan de pago. No corrige el derroche.

## What the user can do
Ver las fotos igual que antes en amigos, sala, invitaciones, partida y resultados.

## What result they get
Cada foto se descarga una vez por sesión; las respuestas en bucle llevan una etiqueta de 38 caracteres.

## What it must respect
No se quita ninguna foto de ninguna pantalla. Solo un usuario con sesión puede pedir fotos. Se publica
el juego antes que la migración.

## How it proves it
Con los criterios de abajo: tests y comprobación en el juego.

## Acceptance criteria
- AC1: una misma foto se pide al servidor una sola vez por sesión (`tests/photo-cache.test.js`).
- AC2: las respuestas de `my_friends`, `my_party`, `party_find_rooms` y la partida no contienen fotos.
- AC3: si la descarga de una foto falla, la respuesta llega igual y se reintenta.
- AC4: en el juego publicado las fotos se ven en amigos, sala y partida.

## Points to clarify
Ninguna.

## Out of scope
Cambiar las frecuencias de consulta, mover las fotos a Storage y rediseñar pantallas.
