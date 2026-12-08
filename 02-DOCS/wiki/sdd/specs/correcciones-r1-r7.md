---
title: Lote de correcciones R1-R7, tutorial guiado y sala en grupo (integración a main)
status: approved
date: 2026-12-08
approved_by: Chakets (en el chat, 2026-12-08)
author: la-chaqueta-bionica
branch: chaqueta-correcciones-r1-r7
---

# Spec — Lote de correcciones R1-R7 + tutorial guiado + sala en grupo

Spec paraguas de la rama de integración `chaqueta-correcciones-r1-r7`. Reúne tareas ya especificadas, revisadas y fusionadas una a una (registro: `02-DOCS/raw/prompts-2026-12-04/registro-orquestador.md`). Specs de detalle: `tutorial-guiado.md` y `amigos-mesas-grupo-conectados.md`.

## Problem & why
El juego tenía fallos visibles (césped tras perder WebGL, iconos, ganador sin destacar), un reparto de premios solo para el 1.º, una revancha sin acuerdo de la sala, un tutorial que no enseñaba a jugar ni salía a cuentas nuevas, y no había pantalla de sala en grupo. Los testers no pueden probar nada de esto hasta que llegue a main.

## Cost of not building it
Las pruebas con jugadores reales siguen bloqueadas; las migraciones ya aplicadas en producción (08-12) quedan sin el cliente que las usa.

## The cheapest alternative
Subir solo R1-R3 (visuales). Descartada: R4, R5 y R6 ya están migrados en producción y el cliente debe acompañarlos.

## Goals
- Llevar a main R1-R7, el tutorial guiado y R5 con tests y build en verde.
- Que los testers puedan recorrer la tabla de 26 pruebas manuales.

## Non-goals / out of scope
- Antifraude de multicuentas en mesas de 4 (R6).
- Salas públicas de desconocidos en «Buscar sala».
- Despliegue de la función `submit-hole` cambiada por Gonzalo.

## Users & context
Jugadores con cuenta (nuevos y existentes) en escritorio y móvil; grupos de amigos conectados que juegan mesas con entrada.

## What the user can do
- R1: seguir jugando con el césped correcto tras perder y recuperar el contexto WebGL.
- R2: ver destacado al ganador en la tabla final.
- R3: instalar la app con iconos de fondo negro en iPhone y Android.
- R4: votar «Volver a jugar»; si todos aceptan en 10 s, nueva partida en la misma mesa.
- R5: entrar en una sala, invitar amigos conectados, buscar salas de amigos conectados, añadir o quitar amigos; el líder puede expulsar.
- R6: cobrar premio quedando 1.º, 2.º o 3.º.
- R7 y tutorial guiado: una cuenta nueva recibe un tutorial de interfaz (hub → Mapas) y de juego hasta embocar; puede saltarlo y repetirlo desde Ajustes.

## What result they get
- Premios: 3.º 0,9·E, 2.º 1,2·E, 1.º el resto, plataforma 10 %; con menos de 4 jugadores reales, todo el bote neto al 1.º. Texto «Gana hasta X monedas».
- Sala: «Buscar sala» enseña solo nombres de amigos y «+N jugadores». Veto de 10 min al expulsado. Con sala activa, JUGAR dice «Volver a sala» y lleva a ella.
- Tutorial: panel oculto en pausa, salida inmediata a Mapas, «Continuar» tras 15 s en pasos sin teclado (no en Tira ni Emboca), plazo reiniciado al salir de la pausa; se suspende si la sala toma la pantalla.

## What it must respect
- Economía y sala se deciden en el servidor (SECURITY DEFINER, `auth.uid()`, `search_path` vacío, grants mínimos, RLS).
- Invitaciones y búsqueda solo entre amigos conectados (latido de 90 s).
- Migraciones nuevas, nunca editar aplicadas. Solo pnpm. Textos en español.

## How it proves it
- `pnpm test` 2330/2330 y `pnpm run build` en verde con `origin/main` fusionado.
- Revisiones por tarea (código y seguridad) en el registro del orquestador.
- Producción: auditoría `supabase/audit/auth_security_audit.sql` limpia; migraciones aplicadas el 2026-12-08, `migration list` alineada, `db lint` sin errores; respaldo en `supabase/audit/respaldo-funciones-2026-12-08.sql`.

## Behaviour
Cada tarea se comporta como su spec o FTD de detalle; el cruce tutorial × sala suspende el tutorial cuando otra ruta toma la pantalla.

## Acceptance criteria
- [x] `pnpm test` sin fallos y `pnpm run build` en verde en la integración.
- [x] Las 5 migraciones aplicadas y alineadas en producción, `db lint` sin errores.
- [x] Revisión de código aprobada en cada tarea; revisión de seguridad aprobada en R4, R5, R6 y R7.
- [ ] Las 26 pruebas manuales de la tabla del 2026-12-08 pasan (las hace la persona tras el push).

## Points to clarify
- (review-after) R4, R6 y R7 entran en main por orden expresa de la persona sin la revisión humana previa que pedían sus reglas; se cubre con las pruebas manuales.
- (review-after) Salto de premios entre 3 y 4 jugadores reales (R6).
