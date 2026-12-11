// Perfil de otro jugador: pantalla apilada #/jugador/:name (se abre desde el menú de la tarjeta en la Sala).
// Solo datos públicos que devuelve public_profile: nombre, avatar, marco y nivel. Nada de cuenta, monedero ni identificadores.
// El CSS (player.css) lo importa el arranque, no este módulo, para poder probarlo en Node.
import { frameById } from '../progress/prestige.js';
import { fromWire } from '../progress/avatar.js';
import { backFloatButton, bindBackFloat, bindHeader, header, listState } from './components.js';
import { avatarHtml, esc } from './shared.js';
import { t } from './texts/index.js';
import './texts/common.js';
import './texts/player.js';

const NET_TIMEOUT_MS = 8000; // una red que no responde no deja la pantalla colgada: error con Reintentar

/** HTML de la ficha pública. Todo dato del jugador pasa por esc(). */
export function profileHtml(p) {
  const name = String(p?.name ?? '');
  const frame = frameById(p?.frame);
  const level = Math.trunc(Number(p?.level));
  return `<section class="player-card" data-player-card="1">
    ${avatarHtml({ size: 'lg', frame, av: fromWire(p?.avatar), initial: name[0] ?? '?' })}
    <h2 class="player-name" data-player-name="1">${esc(name)}</h2>
    ${level > 0 ? `<p class="player-level">${esc(t('player.level', { n: level }))}</p>` : ''}
    ${frame ? `<p class="player-frame">${esc(t('player.frame', { name: frame.name }))}</p>` : ''}
  </section>`;
}

export async function mount(root, ctx, params = {}) {
  const scope = ctx.scope.child();
  const account = ctx.backend?.account;
  const name = String(params?.name ?? '');
  let gone = false, reads = 0, sc = null, cancelRead = () => {};

  root.innerHTML = `<main class="screen player">
    ${header({ title: t('player.title') })}
    <div class="player-body" data-player-body="1"></div>
    ${backFloatButton()}
  </main>`;
  bindHeader(root, { ...ctx, scope });
  bindBackFloat(root, { ...ctx, scope });
  const box = root.querySelector('[data-player-body]');

  async function load() {
    const my = ++reads;
    cancelRead();
    sc?.dispose();
    sc = scope.child();
    if (!account || !name) { listState(box, { state: 'error', errorText: t(account ? 'player.notFound' : 'player.offline'), onRetry: load, scope: sc }); return; }
    listState(box, { state: 'loading' });
    let p;
    try {
      const timed = new Promise((_, rej) => { cancelRead = sc.timeout(() => rej(new Error('timeout')), NET_TIMEOUT_MS); });
      p = await Promise.race([Promise.resolve(account.publicProfile(name)), timed]);
    } catch (e) {
      if (gone || my !== reads) return;
      listState(box, { state: 'error', errorText: t(e?.code === 'not_found' ? 'player.notFound' : 'player.loadError'), onRetry: load, scope: sc });
      return;
    }
    if (gone || my !== reads) return;
    cancelRead();
    box.dataset.state = 'ready';
    box.innerHTML = `${profileHtml(p)}<button type="button" class="primary player-back" data-player-back="1">${esc(t('player.back'))}</button>`;
    const back = box.querySelector('[data-player-back]');
    if (back) sc.on(back, 'click', () => { if (ctx.router.back() === 'root') ctx.router.reset(); });
  }
  load();
  return { title: t('player.title'), destroy() { gone = true; cancelRead(); scope.dispose(); } };
}
