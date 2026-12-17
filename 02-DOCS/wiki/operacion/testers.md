# Entorno de testers

Sistema para que los testers encuentren errores y los manden desde el propio juego. Los reportes llegan al panel
`/admin.html`, pestaña **Testers**.

## Qué hay

- **Botón 🐞 BETA** (arriba a la izquierda): abre «Reportar un error». Sale siempre en las vistas previas de Vercel
  (ramas y PR) y, en producción, solo en los dispositivos abiertos una vez con `?tester=1` (se quita con `?tester=0`).
- **Ajustes → Reportar un error**: la misma ventana, para cualquier jugador.
- **El reporte lleva**: tipo, descripción, cómo repetirlo, captura del hoyo (automática) y hasta 2 capturas en total
  (también de la galería), versión y canal de la build, rama, pantalla, dispositivo (navegador, pantalla, GPU, red),
  estado del hoyo (hoyo, golpes, posición de la bola, calidad) y las últimas 80 líneas de avisos/errores de consola.
  Antes de enviarse se quitan emails, tokens y claves (`scrub` en `src/ui/bugReportRules.js`).
- **Errores automáticos**: todo error sin capturar o promesa rechazada se manda solo (`log_client_error`), agrupado
  por huella y build; `count` suma las repeticiones. Un error marcado como arreglado que vuelve en la misma build se
  reabre solo.
- **Sin servidor** (modo local, `VITE_BACKEND=local`): el botón copia el informe al portapapeles.

## Código

| Pieza | Dónde |
|---|---|
| Reglas puras (canal, huella, limpieza, payload) | `src/ui/bugReportRules.js` · `tests/bug-report-rules.test.js` |
| Registro de consola y errores | `src/ui/errorLog.js` (lo instala `main.js` al arrancar) |
| Botón y ventana | `src/ui/bugReport.js`, `src/ui/bugReport.css` |
| Foto y estado del hoyo | `GolfGame#snapshot()`, `GolfGame#debugState()` |
| Canal y rama de la build | `vite.config.js` (`__APP_CHANNEL__`, `__APP_BRANCH__` desde `VERCEL_ENV` y `VERCEL_GIT_COMMIT_REF`) |
| Base de datos | `supabase/migrations/20261203120000_tester_reports.sql` |
| Panel | pestaña Testers en `src/admin/admin.js` |

## Base de datos

- Tablas `bug_reports`, `bug_report_shots`, `client_errors`, `tester_quota`, con RLS y sin políticas: solo se
  escribe con las funciones y solo el admin lee.
- Cupos diarios: 30 reportes por usuario; 200 errores automáticos por usuario o por IP (la IP solo se guarda como
  hash en `tester_quota`).
- Los reportes necesitan sesión (vale la de invitado). Los errores automáticos no (pantalla de entrada).

## Versión beta para testers

Cada rama y cada PR tiene su vista previa en Vercel, y ahí el botón sale solo. Para usarla con testers:

1. Vercel → proyecto → Settings → Deployment Protection: quitar «Vercel Authentication» de las vistas previas
   (si no, los testers tienen que entrar con una cuenta de Vercel).
2. Supabase → Authentication → URL Configuration → Redirect URLs: añadir `https://*.vercel.app/**` para que los
   enlaces de los correos vuelvan a la vista previa y no a producción.
3. Opcional: una rama fija `beta` para tener siempre la misma URL de testers.

Las vistas previas usan la misma base de datos que producción (créditos demo, sin dinero real).

## Trabajo con los reportes

En el panel: **Visto** → **Arreglado** / **Repetido** / **No se arregla**. **Copiar** deja el reporte en JSON para
pegarlo en el chat con Claude y que lo arregle.
