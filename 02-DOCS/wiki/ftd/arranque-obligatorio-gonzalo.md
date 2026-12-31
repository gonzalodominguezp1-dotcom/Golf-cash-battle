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
- Fuera: CI en las ramas, editar por consola (la puerta solo para Edit y Write).

## Comprobado (repositorio de prueba con las ramas reales)

- [x] Sin preparar, la puerta deniega la edición (faltan 33 skills).
- [x] Al abrir: mezcla origin/main e instala las 33 skills; después la puerta deja editar.
- [x] Con el harness ya instalado y main avanzado, vuelve a mezclar.
- [x] Con cambios sin confirmar no mezcla ni los toca, y deniega editar.
- [x] En otra rama no hace nada.
- [ ] En una sesión real de Gonzalo (local o en la nube).

Verificación antes de confirmar (2026-12-22): `pnpm test` 2587 de 2587, `pnpm run build` y `pnpm audit --prod` sin fallos.

## Ampliación: rsc en la versión del proyecto (2026-12-23)

Pedido por su compañero: que a Gonzalo se le instale la última versión de rsc al entrar.

- El proyecto declara rsc 5.1.1 en `.rsc.json`. Al abrir sesión, si rsc falta o es anterior, se instala esa versión.
  Una más nueva se respeta: rsc se actualiza solo dentro de la misma versión mayor.
- Si Gonzalo abre en otra rama, se le reconoce por su nombre o correo de git, se instala rsc y se le recuerda su rama.
- Si `.rsc.json` solo cambia en la versión (por esa actualización), se descarta el cambio para poder mezclar `main`.
- La puerta no bloquea por una versión anterior, solo si faltan skills u origin/main.

Comprobado en copias limpias con un remoto de prueba:

- [x] Copia nueva en su rama: instala 5.1.1 y 33 skills; la puerta pasa de denegar a dejar editar.
- [x] Copia con 4.2.8 real: al bajar la rama y abrir, pasa a 5.1.1.
- [x] Gonzalo en otra rama: instala. Otra persona en otra rama: no hace nada.
- [x] rsc más nuevo y `main` avanzado: mezcla y no baja de versión.
- [x] Con trabajo a medias no mezcla ni lo toca.
- [ ] En una sesión real de Gonzalo.

## Siguiente paso

Llevarlo a `main` (sigue en 5.0.0 y con el arranque anterior). Hasta entonces, una copia nueva que se abra en `main` o una
que no baje su rama no recibe este arranque. En la nube, el entorno necesita red para `pnpm dlx`.

## Actualización a rsc 5.1.6 (2026-12-25)

A petición del usuario, `catalogVersion` pasa de 5.1.1 a 5.1.6 (`upgrade` y `sync`). Las menciones a 5.1.1 de arriba son el
historial. `.rsc/.version` queda en 5.1.6 y el único archivo versionado que cambia es `.rsc.json`.

## Actualización a rsc 5.1.8 (2026-12-31)

A petición del usuario, `catalogVersion` pasa de 5.1.6 a 5.1.8, la última publicada, también en `main`. `.rsc/.version` queda
en 5.1.8, `rsc doctor` da el harness por sano y pasan los 2978 tests. El único archivo de configuración que cambia es `.rsc.json`.
