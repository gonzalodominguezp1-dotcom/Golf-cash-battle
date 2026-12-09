// Amigos y grupo (T030): el panel de amigos y el de grupo que vivían en main.js, ahora como pantalla del router.
// Los amigos se añaden por nombre de usuario y la otra persona acepta o rechaza. El CSS (friends.css) lo importa el arranque.
import { addedMessage, cleanFriendName, friendMessage, sortOnlineFirst } from '../account/friendRules.js';
import { frameById } from '../progress/prestige.js';
import { fromWire } from '../progress/avatar.js';
import { bindHeader, bindLobby, listState, lobbyButton } from './components.js';
import { computeLocks } from './hubRules.js';
import { avatarHtml, esc } from './shared.js';
import { t } from './texts/index.js';
import './texts/common.js';
import './texts/hub.js';
import './texts/friends.js';
import './texts/sala.js';

const NET_TIMEOUT_MS = 8000; // una red que no responde no deja la pantalla colgada: error con Reintentar

export async function mount(root, ctx) {
  const { router, backend } = ctx;
  const scope = ctx.scope.child(); // todo lo de la pantalla cuelga de aquí: destroy lo libera entero
  const icon = (n, o = {}) => ctx.icon(n, o);
  const account = backend?.account;
  let gone = false, run = 0, sc = null; // sc: scope de lo pintado
  let onGroupMsg = null, onGroupState = null; // avisos y cambios de grupo (partyWatch): los pinta la lista de amigos abierta

  // mismos requisitos y mensajes que el hub (accesos bloqueados): invitado, sin nombre de usuario o sin conexión
  const locked = computeLocks({
    guest: !account || !!account.profile?.is_anonymous,
    hasBackend: !!account,
    hasName: !!account?.profile?.username,
  }).friends;

  const timed = (promise) => new Promise((resolve, reject) => {
    const cancel = scope.timeout(() => reject(new Error('timeout')), NET_TIMEOUT_MS);
    Promise.resolve(promise).then((v) => { cancel(); resolve(v); }, (e) => { cancel(); reject(e); });
  });

  function shell(innerHtml) {
    sc?.dispose();
    sc = scope.child();
    root.innerHTML = `<main class="screen friends"><div class="friends-body" data-friends-body="1">${innerHtml}</div>${lobbyButton()}</main>`;
    bindHeader(root, { ...ctx, scope: sc });
    bindLobby(root, { ...ctx, scope: sc });
    return root.querySelector('[data-friends-body]');
  }

  function paintLocked() {
    const body = shell(`<div class="friends-locked"><p class="sub" role="status" data-friends-locked="1">${esc(t(locked.reasonKey))}</p>${locked.actionKey ? `<button type="button" class="chip-btn" data-go="${locked.go}">${icon('user')}${esc(t(locked.actionKey))}</button>` : ''}</div>`);
    for (const btn of body.querySelectorAll('[data-go]')) sc.on(btn, 'click', () => router.push(btn.dataset.go));
  }

  function paintState(state) {
    const body = shell('');
    listState(body, { state, errorText: t('friends.screenLoadError'), onRetry: load, scope: sc });
  }

  // amigos: se añaden por nombre de usuario y la otra persona acepta o rechaza
  function friendsPanel(box, badge, data0) {
    let psc = null, reads = 0; // reads: solo la última lectura pinta; una respuesta vieja tardía no pisa a la nueva
    let lastData = null, lastInvites = null; // última lectura y última lista de invitaciones pintada
    const paint = (data, msg = '', isErr = false) => {
      psc?.dispose();
      psc = sc.child();
      lastData = data;
      const inv = ctx.partyWatch?.state?.invites ?? [];
      lastInvites = JSON.stringify(inv);
      badge.textContent = `${data.friends.length} ${t(data.friends.length === 1 ? 'friends.one' : 'friends.many')}`;
      const row = (f) => `<li class="friend">
        ${avatarHtml({ size: 'sm', frame: frameById(f.frame), av: fromWire(f.avatar), initial: f.name })}
        <span class="friend-name"><span class="friend-who">${f.online === true ? `<i class="online-dot" role="img" aria-label="${esc(t('friends.online'))}" title="${esc(t('friends.online'))}"></i>` : ''}<b>${esc(f.name)}</b></span><small>${esc(t('friends.level', { n: f.level }))}</small></span>
        <span class="friend-actions"><button class="chip-btn" data-invite="${esc(f.name)}">${icon('user-plus')}${esc(t('friends.invite'))}</button><button class="chip-btn" data-remove="${esc(f.name)}">${icon('trash')}${esc(t('friends.remove'))}</button></span>
      </li>`;
      const asks = (list, buttons) => list.map((r) => `<li class="friend">
        <span class="friend-name"><b>${esc(r.name)}</b></span>${buttons(esc(r.name))}
      </li>`).join('');
      box.innerHTML = `
      <form class="friend-add form" data-friend-form="1">
        <div class="row"><input name="name" data-friend-input="1" maxlength="17" placeholder="${esc(t('friends.namePlaceholder'))}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="primary" data-friend-submit="1">${icon('plus')}${esc(t('friends.add'))}</button></div>
        <p class="friend-msg ${isErr ? 'err' : 'ok'}" role="status" data-friend-msg="1">${esc(msg)}</p>
      </form>
      ${inv.length ? `<h3 class="friends-sub">${esc(t('friends.invitesTitle'))}</h3><ul class="friend-list">${inv.map((i) => `<li class="friend">
        <span class="friend-name"><b>${esc(i.from)}</b><small>${esc(t('friends.invitesYou'))}</small></span>
        <span class="friend-actions"><button class="chip-btn btn-accept" data-join="${esc(i.party)}">${icon('check')}${esc(t('friends.join'))}</button><button class="chip-btn btn-decline" data-no="${esc(i.party)}">${icon('close')}${esc(t('friends.no'))}</button></span>
      </li>`).join('')}</ul>` : ''}
      ${data.incoming.length ?`<h3 class="friends-sub">${esc(t('friends.incoming'))}</h3><ul class="friend-list">${asks(data.incoming, (n) => `<span class="friend-actions"><button class="chip-btn" data-accept="${n}">${icon('check')}${esc(t('friends.accept'))}</button><button class="chip-btn" data-decline="${n}">${icon('close')}${esc(t('friends.decline'))}</button></span>`)}</ul>` : ''}
      ${data.friends.length ? `<ul class="friend-list">${sortOnlineFirst(data.friends).map(row).join('')}</ul>` : `<p class="sub">${esc(t('friends.none'))}</p>`}
      ${data.outgoing.length ? `<h3 class="friends-sub">${esc(t('friends.outgoing'))}</h3><ul class="friend-list">${asks(data.outgoing, (n) => `<button class="chip-btn" data-remove="${n}">${icon('close')}${esc(t('friends.cancel'))}</button>`)}</ul>` : ''}`;
      const act = (name, job, ok) => async () => {
        try {
          await timed(job(name));
          refresh(ok);
        } catch (err) {
          refresh(friendMessage(err.code), true);
        }
      };
      for (const b of box.querySelectorAll('[data-accept]')) psc.on(b, 'click', act(b.dataset.accept, (n) => account.respondFriend(n, true), t('friends.becameFriend', { name: b.dataset.accept })));
      for (const b of box.querySelectorAll('[data-decline]')) psc.on(b, 'click', act(b.dataset.decline, (n) => account.respondFriend(n, false), t('friends.declined')));
      for (const b of box.querySelectorAll('[data-remove]')) psc.on(b, 'click', act(b.dataset.remove, (n) => account.removeFriend(n), t('friends.done')));
      // invitar al grupo: el aviso llega por partyWatch (onGroupMsg) y se pinta en esta lista
      for (const b of box.querySelectorAll('[data-invite]')) psc.on(b, 'click', () => {
        const name = b.dataset.invite;
        ctx.partyWatch?.apply(() => backend.parties.invite(name), t('friends.inviteSent', { name }));
      });
      for (const b of box.querySelectorAll('[data-join]')) psc.on(b, 'click', () => ctx.partyWatch?.apply(() => backend.parties.respond(b.dataset.join, true)));
      for (const b of box.querySelectorAll('[data-no]')) psc.on(b, 'click', () => ctx.partyWatch?.apply(() => backend.parties.respond(b.dataset.no, false)));
      onGroupMsg = (m) => refresh(m);
      // invitaciones nuevas o retiradas: se repinta solo si cambia la lista, y se conserva lo escrito en el campo
      onGroupState = () => {
        const inv = JSON.stringify(ctx.partyWatch?.state?.invites ?? []);
        if (!lastData || inv === lastInvites) return;
        const keep = box.querySelector('[data-friend-input]')?.value ?? '';
        paint(lastData);
        const input = box.querySelector('[data-friend-input]');
        if (input) input.value = keep;
      };
      const input = box.querySelector('[data-friend-input]');
      psc.on(box.querySelector('[data-friend-form]'), 'submit', async (e) => {
        e.preventDefault?.();
        const name = cleanFriendName(input.value);
        if (!name) return void refresh(friendMessage('invalid_username'), true, input.value);
        box.querySelector('[data-friend-submit]').disabled = true;
        try {
          refresh(addedMessage(await timed(account.addFriend(name)), name));
        } catch (err) {
          refresh(friendMessage(err.code), true, name);
        }
      });
    };
    async function refresh(msg = '', isErr = false, keep = '') {
      let data;
      const my = ++reads;
      try {
        data = await timed(account.friends());
      } catch {
        if (gone || my !== reads) return;
        psc?.dispose();
        psc = sc.child();
        listState(box, { state: 'error', errorText: t('friends.loadError'), onRetry: () => refresh(), scope: psc });
        return;
      }
      if (gone || my !== reads) return;
      paint(data, msg, isErr);
      if (keep) box.querySelector('[data-friend-input]').value = keep;
    }
    paint(data0);
  }

  function paintReady(data) {
    const body = shell(`
      ${backend?.parties ? `<button type="button" class="notice room-link" data-go="room" data-room-link="1"><b>${esc(t('room.link'))}</b><small>${esc(t('room.linkHint'))}</small>${icon('next')}</button>` : ''}
      <section class="account-card-panel friends-panel">
        <div class="panel-head">
          <h2>${esc(t('friends.friendsTitle'))}</h2>
          <span class="panel-badge friends-count" data-friends-count="1"></span>
        </div>
        <div class="friends-box" data-friends-box="1"></div>
      </section>`);
    for (const btn of body.querySelectorAll('[data-go]')) sc.on(btn, 'click', () => router.push(btn.dataset.go));
    friendsPanel(body.querySelector('[data-friends-box]'), body.querySelector('[data-friends-count]'), data);
  }

  async function load() {
    const my = ++run;
    paintState('loading');
    let data;
    try {
      data = await timed(account.friends());
    } catch { if (my === run && !gone) paintState('error'); return; }
    if (my !== run || gone) return;
    paintReady(data);
  }

  // grupo (partyWatch): invitaciones que llegan o se retiran, y avisos de Invitar / Aceptar / Rechazar
  if (ctx.partyWatch) scope.sub(ctx.partyWatch.subscribe((_, info) => {
    if (gone) return;
    if (info?.msg) onGroupMsg?.(info.msg);
    else onGroupState?.();
  }));

  let watchStarted = false, releaseWatch = null;
  if (locked) paintLocked();
  else {
    releaseWatch = ctx.partyWatch?.start?.(); watchStarted = true; // sondea las invitaciones de grupo mientras esta pantalla está abierta
    load(); // sin esperar: el host serializa los montajes y una red lenta no debe bloquear «Atrás»
  }
  return {
    title: t('friends.title'),
    destroy() {
      gone = true;
      run++;
      if (watchStarted) releaseWatch?.(); // el sondeo cuenta usuarios: solo resta quien sumó (y no tras un stop forzado)
      scope.dispose();
    },
  };
}
