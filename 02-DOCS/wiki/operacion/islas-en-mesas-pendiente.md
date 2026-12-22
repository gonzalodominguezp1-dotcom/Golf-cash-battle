# Pendiente: Islas en las Nubes en las mesas

**Estado: sin hacer.** El hoyo 23 (índice 22) está solo en Mapas (`mapsOnly: true`) y las mesas sortean 22 hoyos. La
migración se hará en local, con la CLI de Supabase y una cuenta con acceso al proyecto (`oyawgvqbmvtmlnyqwgdf`).

Para el agente: al empezar, avisa de que esto está pendiente y pregunta si se hace ahora. No despliegues ni apliques nada en
producción sin un sí.

El código ya está escrito y probado en el commit `318aad1` (quita `mapsOnly`, añade la migración y ajusta los tests);
`284b96d` lo deshizo a la espera de este paso. El `.sql` no está en `supabase/migrations/` a propósito: así nadie lo aplica
antes de tiempo.

## Pasos, en este orden

1. **Comprobar que nada ha cambiado.** Si otro hoyo ha entrado antes, el índice 22 y el total 23 ya no valen: hay que
   cambiarlos en la migración y en los tests. Mirar también los valores actuales:
   `select key, value from public.app_config where key in ('course_count', 'course_max_strokes');`
   Se espera `course_count` 22.
2. **Recuperar el código:** `git cherry-pick -n 318aad1`. Si choca `simVersion.js` o `game/version.js`, da igual qué lado se
   elija: los regenera `pnpm run sync:functions`. Si la fecha de la migración ya no es la última, renombrarla (y en
   `tests/maps-only.test.js`).
3. **Probar:** `pnpm run sync:functions`, `pnpm test` y `pnpm run build`.
4. **Desplegar `submit-hole`** desde ese código:
   `pnpm dlx supabase functions deploy submit-hole --project-ref oyawgvqbmvtmlnyqwgdf`. Antes, mirar en el panel si la
   función verifica el JWT y conservar ese ajuste. Después, comprobar que el `sim_version` de su respuesta es el de
   `src/game/simVersion.js`.
5. **Subir a `main`** y esperar a que Vercel despliegue la web.
6. **Aplicar la migración**, la última. Al revés, el servidor sortearía un hoyo que no sabe repetir:

   ```sql
   update public.app_config set value = value || '{"22":20}'::jsonb where key = 'course_max_strokes';
   update public.app_config set value = '23'::jsonb where key = 'course_count';
   ```

7. **Comprobar** una partida de mesa que incluya el hoyo. Para volver atrás, `course_count` a 22.
8. **Cerrar:** borrar esta página, su línea en `index.md` y el aviso de `CLAUDE.md`.
