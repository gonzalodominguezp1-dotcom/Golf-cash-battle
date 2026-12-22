# Arranque obligatorio de la rama de Gonzalo (2026-12-22)

## Intención

Que toda sesión en `la-yuinta-mangante` empiece con origin/main mezclado y con RSC y sus skills instaladas. Pedido por
su compañero: lo que sale de esa rama no se parece a lo que sale de `la-chaqueta-bionica`.

## Por qué

- La configuración de RSC en git es la misma en las dos ramas (solo difería `CLAUDE.md`). Las skills y `.rsc/` no viajan
  por git: en una copia recién clonada hay que instalarlas.
- Indicio de que en las sesiones de los mapas del 17-12 no estaban: tres commits sin gitmoji (`c3f39f7`, `f486393`,
  `b38812f`), que el guardián de RSC habría parado. Es un indicio, no una prueba.
- Esos tres commits también llevan `Co-Authored-By`, aunque `.claude/settings.json` ya pedía no ponerlo en su punto de
  partida (`10216fa`). Puede que aquellas sesiones no leyeran la configuración del proyecto; en ese caso tampoco
  correrán estos hooks, y solo queda la regla de `CLAUDE.md`. Falta confirmarlo en una sesión suya.
- `rsc doctor` da «healthy» con los dos hooks puestos. `rsc repair` los conserva.
- La rama no estaba atrasada al crear los mapas (partía de `10216fa`, con main recién mezclado) y sus pruebas pasan
  (2554 de 2554 en `55b6823`).

## Alcance

- `.claude/equipo-arranque.mjs` y dos hooks en `.claude/settings.json` (van los primeros: es el orden que deja
  `rsc sync`; en otro orden el archivo queda modificado y bloquea la mezcla).
- Sección nueva en `CLAUDE.md`.
- Fuera: RSC 5.0.0 (se sigue en 4.2.8), CI en las ramas, editar por consola (la puerta solo para Edit y Write).

## Comprobado (repositorio de prueba con las ramas reales)

- [x] Sin preparar, la puerta deniega la edición (faltan 33 skills).
- [x] Al abrir: mezcla origin/main e instala las 33 skills; después la puerta deja editar.
- [x] Con el harness ya instalado y main avanzado, vuelve a mezclar.
- [x] Con cambios sin confirmar no mezcla ni los toca, y deniega editar.
- [x] En otra rama no hace nada.
- [ ] En una sesión real de Gonzalo (local o en la nube).

Verificación antes de confirmar (2026-12-22): `pnpm test` 2587 de 2587, `pnpm run build` y `pnpm audit --prod` sin fallos.

## Siguiente paso

Publicar en `main` y avanzar `la-yuinta-mangante` (avance directo). Preguntar a Gonzalo dónde abre sus sesiones: en la
nube, el entorno necesita red para `pnpm dlx`.
