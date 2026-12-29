---
author: Chakets
branch: la-chaqueta-bionica
status: in-progress
---
# Las fotos de perfil viajan una sola vez

## Intent
El tráfico de Supabase superó los 5 GB del plan gratuito (29/12/2026). `my_friends` pesaba 192 KB
por respuesta, casi todo fotos en línea, y se pide cada 5 s. Las fotos deben seguir viéndose en
todos los sitios, pero descargarse una vez.

## Scope
- Ampliado el 29/12: `public_profile` también con etiqueta; la latencia se mide con una sola petición y
  no se mide con la pestaña oculta; test que impide nuevas fotos en crudo.
- Dentro: `_tournament_json`, `my_party`, `party_find_rooms`, `my_friends` devuelven `photo:<md5>`;
  RPC `avatar_images`; el cliente sustituye la etiqueta por la foto en `db.rpc` y `submit-hole`.
- Fuera: cambiar frecuencias de sondeo, tocar pantallas, mover fotos a Storage, `my_profile` y
  (se pide una vez por carga; si fallara, se perdería la foto propia).
- Orden de publicación: **primero el juego, después la migración**. Al revés, las pestañas con la
  versión vieja mostrarían el avatar por defecto hasta recargar.

## Checklist
- [x] Cliente resuelve etiquetas y cachea — `tests/photo-cache.test.js`
- [x] Migración con las cuatro funciones y `avatar_images` — mismo test (texto SQL)
- [x] `pnpm test` y `pnpm build` en verde
- [x] Revisión según `rsc risk`
- [x] Publicado (juego, luego migración), con permiso
- [ ] Las fotos se ven en amigos, sala y partida (lo mira la persona)

## Evidence
- `pnpm test`: 2814 pasan, 0 fallan. `pnpm build`: correcto (29/12/2026).
- Riesgo 2 (migración). Spec: [sdd/specs/fotos-una-sola-vez](../sdd/specs/fotos-una-sola-vez.md), `spec gate` PASS; falta que la apruebe Chakets.
- Tres revisores: corregidos el tope de 50 fotos y la descarga colgada. Sin fallos de seguridad.
- Publicado el 29/12/2026: versión `0bebc026` en Vercel y migración aplicada con autocomprobación.
  `my_friends` de una cuenta con 2 amigos: de 192.126 a 297 bytes, 2 fotos resueltas.
- Límite conocido del test vigilante: no ve una foto envuelta en `coalesce(...)`, columna entre comillas
  ni vistas. Hoy no hay ninguna así.
- Al publicar NO usar `db push --include-all`: aplicaría la antigua `20261207120000`, que pondría `course_count` a 19.

## Next
Chakets mira en el juego que las fotos salgan en amigos, sala y partida.
