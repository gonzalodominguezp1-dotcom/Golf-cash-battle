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

## Pendiente

- **Islas en las Nubes en las mesas:** falta desplegar `submit-hole` y aplicar la migración, en local. Avisa de ello al empezar y
  pregunta si se hace ahora; no toques producción sin un sí. Pasos: `02-DOCS/wiki/operacion/islas-en-mesas-pendiente.md`.

## Gestor de paquetes

Usa siempre **pnpm** (`pnpm install`, `pnpm test`, `pnpm exec`, `pnpm dlx`). Nunca `npm` ni `npx`; no crees `package-lock.json`. Detalle en `02-DOCS/wiki/harness/decisions.md`.

## Barrido de documentos (harness)

- El barrido automático de ingesta solo procesa `02-DOCS/inbox/` sin preguntar. Cualquier otro documento que encuentre fuera de ahí se enumera primero y se ingiere solo tras confirmación de la persona.
- No ingieras credenciales, claves ni `.env`, aunque tengan extensión de documento. `02-DOCS/.rscignore` las excluye.
