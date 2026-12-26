---
type: verification
title: Verification — retirar-mapas-simples — 2026-12-26
description: Evidencia de la retirada de los ocho mapas sencillos.
tags: [sdd, verification]
timestamp: 2026-12-26T00:00:00Z
topic: sdd
slug: retirar-mapas-simples
source_state: 2781630 (dirty; lo verificado es lo que entra en el commit siguiente)
---

# Verification — retirar-mapas-simples — 2026-12-26

## Stack gate
- `pnpm test` → 2562 pass, 0 fail.
- `pnpm build` → correcto.

## Acceptance criteria
- [x] Mapas muestra 11, ninguno de los ocho: `tests/freeplay.test.js`.
- [x] `retired_courses` coincide con los `null`: `tests/tiebreak.test.js`.
- [x] La suite pasa y el juego compila.

## Revisión (tres revisores)
Sin bloqueos. Hueco de test en el array de devolución: cubierto.

## Rollback plan
`git revert` del commit, migración nueva que deje `retired_courses` en `[1,3,4,6,7,8,18]` y redesplegar `submit-hole`. Las devoluciones de mesas anuladas no se deshacen.

## Capas no ejecutadas
- **HERRAMIENTA-AUSENTE** — la migración no se probó en una base de datos antes de producción.
- **SUSTITUIDA** — navegador: lo comprueba Chakets; los tests no ven fallos visuales.

## Hallazgos descartados
- Entradas devueltas sin `left_at`: mismo patrón que `20261221120000_retirar_hoyos.sql`; toda devolución exige `status = 'open'`.

## Verdict: PASS, con la comprobación en navegador pendiente de Chakets.
