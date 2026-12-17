---
type: spec
title: Spec — Harness rsc 4.2.8 para todo el equipo
description: WHAT y WHY de subir a main la configuración del harness rsc (versión 4.2.8) y sus cuatro ficheros versionados.
tags: [sdd, spec, harness, rsc]
timestamp: 2026-12-16T13:00:00Z
topic: sdd
slug: rsc-harness-4-2-8
status: approved
branch: rsc-harness-4-2-8
---

# Spec — Harness rsc 4.2.8 para todo el equipo

> Slug: `rsc-harness-4-2-8` · Status: approved (pedido por el usuario el 2026-12-16: «sube rsc harness si está actualizado y tiene los ficheros correctos») · Created: 2026-12-16

## Problem & why
`main` tiene rsc 4.0.5. La última versión publicada es 4.2.8. Sin este cambio, cada persona del equipo trabaja con
una versión distinta del harness y sin la skill `security-audit`.

## Cost of not building it
Dos versiones del harness en el equipo, con reglas distintas para permisos y hooks, y deriva entre lo que cada uno
ejecuta.

## The cheapest alternative
Dejar 4.0.5 en `main` y que cada persona se actualice sola. Se descarta: el usuario pide un harness común.

## Goals
- `main` queda con rsc 4.2.8 en `.rsc.json`, y con los hooks y permisos de esa versión.
- `npx @ericrisco/rsc doctor` da sano en la rama.

## Non-goals / out of scope
- Las skills y los comandos generados (`.claude/skills/*`, `.claude/commands/*`): son locales de cada máquina y
  quedan fuera de git. Solo `security-audit` y `rsc-ship` tienen enlace gestionado, y su `.gitignore` ya lo excluye.
- Ningún cambio de código de juego.

## Users & context
Las dos personas del equipo y cualquiera que clone el repositorio.

## What the user can do
- Clonar el repositorio y tener el harness 4.2.8 con sus hooks y permisos.

## What result they get
- `.rsc.json` con `catalogVersion` 4.2.8 y la lista de skills de esa versión.
- `.claude/rsc-bootstrap.mjs` y `.claude/settings.json` de 4.2.8.
- `.gitignore` con las dos líneas machine-local de rsc.

## What it must respect
- Solo se tocan `.claude/rsc-bootstrap.mjs`, `.claude/settings.json`, `.gitignore` y `.rsc.json`.
- Las líneas de `.gitignore` de `main` se conservan.

## How it proves it
- `node` valida que `.claude/settings.json` y `.rsc.json` son JSON válido.
- `npx @ericrisco/rsc doctor` da `healthy: true`.
- El panel de revisión (corrección, seguridad, tests) sobre el commit final.

## Behaviour
- Main path: al clonar, el harness 4.2.8 se activa con sus hooks; los permisos de git quedan como en `settings.json`.
- Edge cases: el cambio de `settings.json` amplía los permisos de git a PowerShell (`git commit`, `git push`,
  `gh pr create`), y mantiene los force-push en preguntar. Es lo que el usuario ha aceptado.
- Error paths: si un clon no tiene el harness, rsc lo instala con `npx @ericrisco/rsc@4.2.8 sync`; nada se rompe.

## Acceptance criteria
- Given un clon de `main`, When se ejecuta `doctor`, Then `healthy` es true.
- Given `.rsc.json`, Then `catalogVersion` es 4.2.8.
- Given `settings.json`, Then es JSON válido y los hooks PreToolUse usan `Bash|PowerShell`.

## Points to clarify
- **decidido** — Subir el harness 4.2.8 a `main` con los permisos PowerShell: pedido por el usuario el 2026-12-16,
  después de que se le explicara el cambio.

## Estado (2026-12-16)
Pendiente de subir: el control de spec y el panel de revisión.
