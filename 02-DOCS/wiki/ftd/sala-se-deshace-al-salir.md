---
type: feature
title: La sala se deshace al salir del juego
description: Cerrar la pestaña o volver a entrar deshace la sala del dueño.
tags: [ftd, sala]
timestamp: 2026-12-17
---

# La sala se deshace al salir del juego

**Intención:** cada entrada al juego empieza sin sala. Si el dueño cierra la pestaña, la sala se deshace para todos.

**Alcance:** líder → se borra la sala; miembro → solo sale él. No toca torneos ya pagados (se retoman pulsando la mesa). Recargar (F5) o abrir otra pestaña cuenta como volver a entrar.

## Tareas
- [x] Función `party_close()` en el servidor (migración `20261217120000_party_close.sql`)
- [x] Al entrar se cierra la sala anterior, antes de sondear el grupo
- [x] Al cerrar la pestaña, petición `keepalive`
- [x] Migración aplicada en producción y código en `main` (`9531312`; CI y Vercel en verde)
- [ ] Prueba en navegador con dos cuentas (la hace la persona)

## Evidencia (2026-12-17)
- `pnpm test`: 2544 pasan, 0 fallan (incluye `tests/party-exit.test.js`; el SQL se comprueba solo como texto).
- `pnpm build`: correcto.
- Seguridad: la función solo actúa sobre la sala de `auth.uid()`; sin acceso anónimo.
- **No ejecutado:** el cierre real de pestaña en el navegador.

## Revisión (panel de 3, 2026-12-17)
- Corregido: ir a otra web y volver con «Atrás» ya no deshace la sala.
- Añadidas pruebas del token, del `pagehide`, del orden de arranque y de la espera de 4 s.
- **Orden de publicación:** primero la migración, después el código. Sin ella, al entrar solo se sale de la sala (a propósito) y el mando pasa a otro.
- Aceptado: el arranque espera a `party_close` (4 s como mucho).

## Límite conocido
Si el móvil mata la app o el navegador se cuelga, no hay aviso de cierre: la sala sigue hasta que el dueño vuelva a entrar.

## Siguiente paso
Probar en el juego con dos cuentas.
