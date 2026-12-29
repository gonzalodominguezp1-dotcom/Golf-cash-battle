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
- Dentro: `_tournament_json`, `my_party`, `party_find_rooms`, `my_friends` devuelven `photo:<md5>`;
  RPC `avatar_images`; el cliente sustituye la etiqueta por la foto en `db.rpc` y `submit-hole`.
- Fuera: cambiar frecuencias de sondeo, tocar pantallas, mover fotos a Storage, `my_profile` y
  `public_profile` (se piden una vez por visita).
- Orden de publicación: **primero el juego, después la migración**. Al revés, las pestañas con la
  versión vieja mostrarían el avatar por defecto hasta recargar.

## Checklist
- [ ] Cliente resuelve etiquetas y cachea — `tests/photo-cache.test.js`
- [ ] Migración con las cuatro funciones y `avatar_images` — mismo test (texto SQL)
- [ ] `pnpm test` y `pnpm build` en verde
- [ ] Revisión según `rsc risk`
- [ ] Publicado (juego, luego migración), con permiso
- [ ] Las fotos se ven en amigos, sala y partida (lo mira la persona)

## Evidence

## Next
Escribir el código.
