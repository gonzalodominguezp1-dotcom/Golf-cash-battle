# Golf Cash Battle

## Ramas de trabajo

Cada persona trabaja en su propia rama y desde ahí se sube a `main`:

| Persona | Rama |
|---|---|
| Gonzalo (GitHub `gonzalodominguezp1-dotcom`) | `la-yuinta-mangante` |
| Su compañero | `la-chaqueta-bionica` |

- Al empezar, identifica quién te habla y trabaja solo en su rama. Si no está claro quién es, pregunta antes de tocar nada.
- Antes de cambiar nada, ponte en esa rama y baja sus últimos cambios: `git fetch origin <rama> && git checkout <rama> && git pull origin <rama>`.
- Haz los commits y pushes en esa rama (`git push -u origin <rama>`).
- No hagas push a la rama del otro ni a `main` salvo que se pida expresamente.

## Antes de cambiar nada en la rama de Gonzalo

Obligatorio en `la-yuinta-mangante`. El hook `.claude/equipo-arranque.mjs` lo prepara al abrir sesión y bloquea las ediciones si faltan las skills o origin/main. Si la sesión empezó en otra rama, hazlo tú:

1. **Al día:** `git fetch origin main` y `git merge origin/main`.
2. **Harness:** si falta `.claude/skills/suggest/SKILL.md`, o `.rsc/.version` es menor que `catalogVersion` de `.rsc.json`, `pnpm dlx @ericrisco/rsc@<catalogVersion de .rsc.json> sync`.
3. **Skills:** usa la que toque en cada tarea (`ftd` o `asdd` para construir, `design` y `ux` para pantallas, `verify` antes de dar algo por hecho). Todo cambio lleva su ficha en `02-DOCS/wiki/`.

Para un mapa, además:

- Copia el nivel de los más recientes de `origin/main` (La Galaxia Arcoíris y La Ruta de las Cascadas en `src/game/courses.js`): zonas con forma propia, una decisión en cada una, escenario de Blender (`01-TOOLS/blender/`) y tema propio (`src/game/themes.js`).
- Mide la dificultad con `node scripts/difficulty-lab.mjs "<nombre>"`.
- Añade sus tests, pasa `pnpm test` y míralo jugando en el navegador antes de darlo por terminado.

## Preferencias de trabajo del compañero (`la-chaqueta-bionica`)

- Navegar, leer y visualizar ficheros SIEMPRE con agentes Haiku (`Agent` con `model: "haiku"`, tipo `Explore`). El modelo principal decide, escribe y revisa; no explora por su cuenta.

## Gestor de paquetes

Usa siempre **pnpm** (`pnpm install`, `pnpm test`, `pnpm exec`, `pnpm dlx`). Nunca `npm` ni `npx`; no crees `package-lock.json`. Detalle en `02-DOCS/wiki/harness/decisions.md`.

## Barrido de documentos (harness)

- El barrido automático de ingesta solo procesa `02-DOCS/inbox/` sin preguntar. Cualquier otro documento que encuentre fuera de ahí se enumera primero y se ingiere solo tras confirmación de la persona.
- No ingieras credenciales, claves ni `.env`, aunque tengan extensión de documento. `02-DOCS/.rscignore` las excluye.
