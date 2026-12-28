---
type: ftd
title: Los seis mapas de Mapas entran en las mesas
status: in-progress
---

# Los seis mapas de Mapas entran en las mesas

## Intención

La Galaxia Arcoíris (índice 23, 20 golpes), El Gran Cañón (24, 22), El Umbral Rúnico (25, 20), El Estanque de las
Luciérnagas (26, 6), Salón Arcade (27, 10) y La Mansión Encantada (28, 25) salen también en las partidas de mesa.
No cambian trazados, pares, máximos ni gráficos.

## Checklist

- [x] Sin `mapsOnly` en `courses.js`, en los generadores (arcade, cañón, mansión, runas) y en sus `trazado.json`.
      Los generadores no cambiaron ninguna otra cosa. `MATCH_COURSE_COUNT` = 29.
- [x] Migración `20261228120000_seis_mapas_online.sql` (no toca `retired_courses`).
- [x] Espejo del servidor sincronizado: `sim_version` `126cb0c3234b`.
- [x] `pnpm test` 2757/2757, `pnpm build` y `pnpm audit --prod` en verde.
- [x] Repetición en el servidor: 16 rondas de bots por mapa y habilidad (0,5 / 0,75 / 0,9), 288 en total, con los
      mismos golpes en `replayHole` del espejo que en el juego.
- [x] Dos mesas locales de práctica en el navegador: La Mansión hasta el resultado final (25 por tiempo) y El Gran
      Cañón (salida y primer golpe). Cada una de un solo hoyo, con un golpe propio. La Galaxia también carga en mesa con bots (sin tirar).
      La ruleta y el desempate solo están cubiertos por tests.
- [ ] `deno check` de `submit-hole`: no ejecutado (deno no está instalado); lo pasa la CI.
- [x] Revisión de 3 revisores (corrección, seguridad, tests) sobre `5af83643`: sin fallos serios.
- [x] Publicado el 2026-12-28: `main` en `5af83643`, `submit-hole` desplegada y web con `sim_version` `126cb0c3234b`.
- [x] Migración ejecutada sola y anotada con `migration repair`. Leído en la base de datos: `course_count` 29, los seis
      máximos, `retired_courses`, límite (30 s) y `play_minutes` sin cambios. `20261207120000` sigue sin anotar.
- [ ] Menor: ningún test fija qué mapa ocupa cada índice 23-28 (intercambiar dos con el mismo máximo pasa).
- [ ] Menor: el comentario de la migración dice que la función anterior no sabía repetir estos hoyos; sí los tenía.
- [ ] Jugar una mesa online con estos mapas.

## Margen de tiempo (no se ha cambiado)

El primer embocado deja 30 s a los demás (`hole_time_limit`). En las mesas largas, los bots embocan así (mediana):

| Mapa | Golpes | Segundos |
|---|---|---|
| Gran Estadio (ya en mesas) | 8-9 | 40-44 |
| Estación Orbital (ya en mesas) | 11-12 | 50-55 |
| Islas en las Nubes (ya en mesas) | 10-11 | 45-50 |
| Galaxia | 14-15 | 66-70 |
| Gran Cañón | 11-15 | 52-69 |
| Mansión | 12-15 | 54-64 |

Quien juegue bastante más despacio que el primero se queda con el máximo del hoyo. La partida entera tiene 20 min
(`play_minutes`).

## Valores de producción antes de publicar (para volver atrás)

- `course_count`: 23
- `course_max_strokes`: `{"15":20,"16":12,"18":12,"19":20,"20":30,"21":22,"22":20}`
- `retired_courses`: `[0,1,2,3,4,5,6,7,8,9,10,12,13,14,18]`

- `submit-hole` desplegada (2026-12-28): `sim_version` `7a3a90b4f7e0`, la de `a89c3b8e`. Iba por detrás de `main`
  (`9dacc2c33487`), sin efecto en mesas: los hoyos 0-22 y la física son iguales.

Vuelta atrás: restaurar los dos primeros en `app_config`, revertir el commit en `main` y redesplegar `submit-hole`.
Las partidas abiertas que ya tengan uno de estos mapas habría que anularlas y devolver la entrada.
