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
- [ ] Migración aplicada en producción (pide permiso)
- [ ] Prueba en navegador con dos cuentas (la hace la persona)

## Evidencia (2026-12-17)
- `pnpm test`: 2539 pasan, 0 fallan (incluye `tests/party-exit.test.js`; el SQL se comprueba solo como texto).
- `pnpm build`: correcto.
- Seguridad: la función solo actúa sobre la sala de `auth.uid()`; sin acceso anónimo.
- **No ejecutado:** la migración contra una base de datos y el cierre real de pestaña.

## Límite conocido
Si el móvil mata la app o el navegador se cuelga, no hay aviso de cierre: la sala sigue hasta que el dueño vuelva a entrar.

## Siguiente paso
Subir la rama (bloqueado: falta el panel de revisión de `la-ruleta-mesas`), aplicar la migración y probar.
