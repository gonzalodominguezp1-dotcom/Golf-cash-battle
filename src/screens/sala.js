// Sala (R5): la pantalla del grupo. Tu sala (miembros, Listo, Salir, invitar a amigos conectados), la mesa del grupo,
// buscar sala entre amigos conectados y añadir o quitar amigos. Destino de goRoom() cuando «Volver a jugar» no sale.
// El CSS (sala.css) lo importa el arranque, no este módulo, para poder probarlo en Node.
import { TIERS } from '../config.js';
import { addedMessage, cleanFriendName, friendMessage, sortOnlineFirst } from '../account/friendRules.js';
import { createReplayController } from '../match/replayController.js';
import { inRoom } from '../match/replayRules.js';
import { mountReplayPanel } from '../ui/replayPanel.js';
import { avatarHtml, coin, esc } from './shared.js';
import { frameById } from '../progress/prestige.js';
import { fromWire } from '../progress/avatar.js';
import { backFloatButton, bindBackFloat, reasonDialog } from './components.js';
import { computeLocks } from './hubRules.js';
import { mountPartyPanel } from './partyPanel.js';
import { ROOM_SEARCH_POLL_MS, ROOM_SEARCH_SCOPE, joinableRooms, memberByName, newKick, removeFriendPlan, roomStatus, tableMode } from './salaRules.js';
import { t } from './texts/index.js';
import './texts/common.js';
import './texts/hub.js';
import './texts/friends.js';
import './texts/replay.js';
import './texts/sala.js';

const NET_TIMEOUT_MS = 8000;
const FRIENDS_POLL_MS = 30000;
let lastKickSeen = null; // instante de la última expulsión ya avisada (entre montajes: no repetir el aviso)

export async function mount(root, ctx) {
  const { router, backend } = ctx;
  const scope = ctx.scope.child();
  const icon = (n, o = {}) => ctx.icon(n, o);
  const account = backend?.account;
  const parties = backend?.parties;
  const watch = ctx.partyWatch;
  const hasName = Boolean(account?.profile?.username);
  let gone = false, sc = null, panel = null, replay = null, replayUi = null;
  let friendsData = null, friendsFailed = false, friendMsg = '', friendErr = false, rooms = null, roomsState = 'loading', roomsRun = 0, notice = '', sawPending = false;

  ctx.leavePlay?.(); // al entrar: cerrar final y sala en vivo, liberar la partida (como Mesas)

  const locked = computeLocks({ guest: !account || !!account.profile?.is_anonymous, hasBackend: !!account && !!parties, hasName }).friends;

  const timed = (promise) => new Promise((resolve, reject) => {
    const cancel = scope.timeout(() => reject(new Error('timeout')), NET_TIMEOUT_MS);
    Promise.resolve(promise).then((v) => { cancel(); resolve(v); }, (e) => { cancel(); reject(e); });
  });
  const dialog = ctx.reasonDialog ?? reasonDialog; // inyectable en pruebas
  const state = () => watch?.state ?? null;
  const party = () => state()?.party ?? null;

  const calmClass = (() => { try { return ctx.reducedMotion?.() ? ' is-calm' : ''; } catch { return ''; } })(); // movimiento reducido: sin animaciones

  function shell(inner) {
    sc?.dispose();
    sc = scope.child();
    root.innerHTML = `<main class="screen sala${calmClass}"><i class="sala-glow" aria-hidden="true"></i><div class="sala-body" data-sala-body="1">${inner}</div>${backFloatButton()}</main>`;
    bindBackFloat(root, { ...ctx, scope: sc });
    return root.querySelector('[data-sala-body]');
  }

  if (locked) {
    const body = shell(`<p class="sub" role="status" data-sala-locked="1">${esc(t(locked.reasonKey))}</p>${locked.actionKey ? `<button type="button" class="chip-btn" data-go="${locked.go}">${icon('user')}${esc(t(locked.actionKey))}</button>` : ''}`);
    for (const b of body.querySelectorAll('[data-go]')) sc.on(b, 'click', () => router.push(b.dataset.go));
    return { title: t('room.title'), destroy() { gone = true; scope.dispose(); } };
  }

  // el aviso se pinta de verdad (texto vacío = oculto por CSS :empty)
  function setNotice(text) {
    notice = text;
    const el = root.querySelector('[data-sala-notice]');
    if (el) el.textContent = text;
  }

  // ---------- partes pintadas ----------
  // Repinta una caja solo si su HTML cambió. Cada caja tiene su propio ámbito: al repintar se sueltan los listeners viejos
  // (no se acumulan) y se conservan lo escrito en el input y el foco del teclado.
  const painted = {};
  function repaint(key, box, html, bind, sig = html) {
    if (!box || gone) return;
    if (painted[key]?.sig === sig) return;
    const act = scope.doc?.activeElement;
    let focus = null;
    if (act && box.contains?.(act)) {
      const [k, v] = Object.entries(act.dataset ?? {})[0] ?? [];
      if (k) focus = { attr: `data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, k, v };
    }
    const typed = box.querySelector('[data-sala-input]')?.value ?? '';
    painted[key]?.sc.dispose();
    const boxSc = sc.child();
    painted[key] = { sig, sc: boxSc };
    box.innerHTML = html;
    bind?.(box, boxSc);
    const input = box.querySelector('[data-sala-input]');
    if (input && typed) { input.value = typed; input.setSelectionRange?.(typed.length, typed.length); }
    if (focus) [...box.querySelectorAll(`[${focus.attr}]`)].find((e) => e.dataset?.[focus.k] === focus.v)?.focus?.();
  }

  const section = (key, title, inner, extra = '') => `<section class="sala-card" data-sala="${key}"><div class="section-head"><h2>${esc(title)}</h2>${extra}</div>${inner}</section>`;

  function tablesHtml() {
    const p = party();
    const mode = tableMode(p);
    if (mode === 'none') return '';
    const chosen = TIERS.find((x) => x.id === p.tier_id);
    const chips = mode === 'view'
      ? ''
      : `<div class="sala-tiers" role="group" aria-label="${esc(t('room.tablesTitle'))}">${TIERS.filter((x) => x.entryFee > 0).map((x) => `<button type="button" class="chip-btn sala-tier${p.tier_id === x.id ? ' on' : ''}" data-sala-tier="${x.id}" aria-pressed="${p.tier_id === x.id}">${esc(x.name)} · ${coin(x.entryFee)}</button>`).join('')}</div>`;
    return section('tables', t('room.tablesTitle'), `<p class="sub" data-sala-table-note="1">${esc(t(`room.table${mode === 'set' ? 'Set' : mode === 'pick' ? 'Pick' : 'View'}`))}</p>${chosen ? `<p class="sub"><b>${esc(t('room.tableChosen'))}:</b> ${esc(t('room.tableFee', { name: chosen.name, fee: chosen.entryFee }))}</p>` : ''}${chips}`);
  }

  function statusText() {
    const st = roomStatus(party());
    return st === 'none' ? '' : t(st === 'alone' ? 'room.statusAlone' : st === 'waiting' ? 'room.statusWaiting' : 'room.statusReady');
  }

  function paintTables() {
    const box = root.querySelector('[data-sala-tables]');
    if (!box || gone) return;
    // la firma es lo que decide el pintado: el HTML de las monedas lleva ids únicos y nunca sale igual
    repaint('tables', box, tablesHtml(), (el, bsc) => {
      for (const b of el.querySelectorAll('[data-sala-tier]')) {
        const tier = TIERS.find((x) => x.id === b.dataset.salaTier);
        bsc.on(b, 'click', () => {
          const p = party();
          if (!p || !watch) return;
          // sola: solo fija la mesa; con gente, fija la mesa y queda listo (como «Jugar con el grupo» en Mesas)
          if (tableMode(p) === 'pick') watch.pickTier(tier);
          else watch.apply(() => parties.setTier(tier.id));
        });
      }
    }, `${tableMode(party())}|${party()?.tier_id ?? ''}`);
    const st = root.querySelector('[data-sala-status]');
    if (st) st.textContent = statusText();
  }

  // amigos por nombre; el resto de miembros solo como número («+2 jugadores», nunca «+0»)
  function withNames(r) {
    const n = Math.max(0, Math.trunc(Number(r.others) || 0));
    const names = (r.members ?? []).join(', ');
    const more = n > 0 ? t(n === 1 ? 'room.roomOthersOne' : 'room.roomOthers', { n }) : '';
    return [names, more].filter(Boolean).join(' ');
  }

  function roomsHtml() {
    const list = joinableRooms(rooms, party(), ROOM_SEARCH_SCOPE);
    if (roomsState === 'loading' && !rooms) return `<p class="scr-state" role="status">${esc(t('room.searching'))}</p>`;
    if (roomsState === 'error' && !rooms) return `<div class="scr-state scr-state-error" role="alert"><p>${esc(t('room.searchError'))}</p></div>`;
    if (!list.length) return `<p class="sub" data-sala-none="1">${esc(t('room.searchNone'))}</p>`;
    return `<ul class="friend-list">${list.map((r) => { // i18n-ok
      const tier = TIERS.find((x) => x.id === r.tier_id);
      return `<li class="friend sala-room">
        ${avatarHtml({ size: 'sm', frame: frameById(r.frame), av: fromWire(r.avatar), initial: r.friend })}
        <span class="friend-name"><span class="friend-who"><i class="online-dot" role="img" aria-label="${esc(t('friends.online'))}"></i><b>${esc(t('room.roomOf', { name: r.friend }))}</b></span><small>${esc(t('room.roomSeats', { n: r.size - r.free, size: r.size, free: r.free }))}${tier ? ` · ${esc(t('room.roomTable', { name: tier.name }))}` : ''}</small><small>${esc(t('room.roomWith', { names: withNames(r) }))}</small></span>
        <button type="button" class="chip-btn" data-sala-join="${esc(r.party)}" data-friend="${esc(r.friend)}">${icon('user-plus')}${esc(t('room.join'))}</button>
      </li>`;
    }).join('')}</ul>`;
  }

  function paintRooms() {
    const box = root.querySelector('[data-sala-rooms]');
    if (!box || gone) return;
    repaint('rooms', box, roomsHtml(), (el, bsc) => {
      for (const b of el.querySelectorAll('[data-sala-join]')) {
        bsc.on(b, 'click', () => {
          const id = b.dataset.salaJoin, name = b.dataset.friend;
          const join = () => watch?.apply(() => parties.joinFriend(id), t('room.joined', { name })).then(() => searchRooms());
          if (inRoom(state())) {
            dialog({
              title: t('room.switchTitle'), body: t('room.switchBody', { name }), closeLabel: t('room.switchCancel'),
              actions: [{ label: t('room.switchConfirm'), onClick: join }], returnTo: b, scope: sc,
            });
          } else join();
        });
      }
    });
  }

  async function searchRooms() {
    const my = ++roomsRun;
    if (!rooms) { roomsState = 'loading'; paintRooms(); }
    try {
      const list = await timed(parties.findRooms());
      if (my !== roomsRun || gone) return;
      rooms = Array.isArray(list) ? list : [];
      roomsState = 'ready';
    } catch {
      if (my !== roomsRun || gone) return;
      roomsState = 'error'; // la RPC puede no existir aún en el servidor: se queda la lista anterior si la había
    }
    paintRooms();
  }

  function friendsHtml() {
    const d = friendsData;
    if (!d && friendsFailed) return `<div class="scr-state scr-state-error" role="alert"><p>${esc(t('room.loadError'))}</p><button type="button" class="chip-btn" data-sala-retry="1">${icon('restart')}${esc(t('common.retry'))}</button></div>`;
    if (!d) return `<p class="sub" role="status">${esc(t('common.loading'))}</p>`;
    const n = d.incoming?.length ?? 0;
    const row = (f) => `<li class="friend">
      ${avatarHtml({ size: 'sm', frame: frameById(f.frame), av: fromWire(f.avatar), initial: f.name })}
      <span class="friend-name"><span class="friend-who">${f.online === true ? `<i class="online-dot" role="img" aria-label="${esc(t('friends.online'))}" title="${esc(t('friends.online'))}"></i>` : ''}<b>${esc(f.name)}</b></span><small>${esc(t('friends.level', { n: f.level }))}</small></span>
      <button type="button" class="chip-btn" data-sala-remove="${esc(f.name)}">${icon('trash')}${esc(t('friends.remove'))}</button>
    </li>`;
    return `<p class="sub">${esc(t('room.friendsHint'))}</p>
      <form class="friend-add form" data-sala-form="1"><div class="row"><input name="name" data-sala-input="1" maxlength="17" placeholder="${esc(t('friends.namePlaceholder'))}" aria-label="${esc(t('friends.namePlaceholder'))}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="primary" data-sala-submit="1">${icon('plus')}${esc(t('friends.add'))}</button></div>
      <p class="friend-msg ${friendErr ? 'err' : 'ok'}" role="status" data-sala-msg="1">${esc(friendMsg)}</p></form>
      ${n ? `<button type="button" class="chip-btn" data-go="friends">${esc(t(n === 1 ? 'room.requestsOne' : 'room.requests', { n }))} ${esc(t('room.seeRequests'))}</button>` : ''}
      ${d.friends.length ? `<ul class="friend-list">${sortOnlineFirst(d.friends).map(row).join('')}</ul>` : `<p class="sub">${esc(t('friends.none'))}</p>`}`;
  }

  function paintFriends() {
    const box = root.querySelector('[data-sala-friends]');
    if (!box || gone) return;
    repaint('friends', box, friendsHtml(), bindFriends);
  }

  function bindFriends(box, bsc) {
    const input = box.querySelector('[data-sala-input]');
    for (const b of box.querySelectorAll('[data-go]')) bsc.on(b, 'click', () => router.push(b.dataset.go));
    const retry = box.querySelector('[data-sala-retry]');
    if (retry) bsc.on(retry, 'click', () => { friendsFailed = false; paintFriends(); loadFriends(); });
    const form = box.querySelector('[data-sala-form]');
    if (form) {
      bsc.on(form, 'submit', async (e) => {
        e.preventDefault?.();
        const name = cleanFriendName(input.value);
        if (!name) { friendMsg = friendMessage('invalid_username'); friendErr = true; return paintFriends(); }
        box.querySelector('[data-sala-submit]').disabled = true;
        try {
          friendMsg = addedMessage(await timed(account.addFriend(name)), name);
          friendErr = false;
          input.value = ''; // añadido: el campo queda vacío
          await reloadFriends();
        } catch (err) {
          friendMsg = friendMessage(err.code);
          friendErr = true;
          painted.friends.sig = null; // el botón quedó desactivado: se reconstruye aunque el HTML sea el mismo
          paintFriends();
        }
      });
    }
    for (const b of box.querySelectorAll('[data-sala-remove]')) {
      bsc.on(b, 'click', () => {
        const name = b.dataset.salaRemove;
        const removeIt = async () => {
          try {
            await timed(account.removeFriend(name));
            friendMsg = t('room.removed', { name });
            friendErr = false;
            await reloadFriends();
          } catch (err) { friendMsg = friendMessage(err.code); friendErr = true; paintFriends(); }
        };
        const plan = removeFriendPlan(party(), name);
        const base = { closeLabel: t('room.removeKeep'), returnTo: b, scope: sc };
        if (plan === 'kick') {
          // soy líder y está en mi sala: puedo quitarlo y expulsarlo, o solo quitarlo
          const kickIt = () => { const m = memberByName(party(), name); if (m?.user) kickMember(m); };
          dialog({ ...base, title: t('room.removeKickTitle'), body: t('room.removeKickBody', { name }),
            actions: [{ label: t('room.removeKickBoth'), onClick: async () => { await removeIt(); kickIt(); } }, { label: t('room.removeOnly'), onClick: removeIt }] });
        } else if (plan === 'warn') {
          dialog({ ...base, title: t('room.removeTitle'), body: t('room.removeWarnBody', { name }), actions: [{ label: t('room.removeConfirm'), onClick: removeIt }] });
        } else {
          dialog({ ...base, title: t('room.removeTitle'), body: t('room.removeBody', { name }), actions: [{ label: t('room.removeConfirm'), onClick: removeIt }] });
        }
      });
    }
  }

  // el líder expulsa a un miembro: lo aplica el servidor (veto de 10 min) y partyWatch repinta
  function kickMember(m) {
    watch?.apply(() => parties.kick(m.user), t('room.kicked', { name: m.name }));
  }
  function askKick(m, from) {
    dialog({
      title: t('room.kickTitle'), body: t('room.kickBody', { name: m.name }), closeLabel: t('room.kickKeep'),
      actions: [{ label: t('room.kickConfirm'), onClick: () => kickMember(m) }], returnTo: from, scope: sc,
    });
  }

  async function reloadFriends() {
    const d = await timed(account.friends());
    if (gone) return;
    friendsData = d;
    friendsFailed = false;
    panel?.setFriends(d.friends);
    paintFriends();
  }
  // carga de amigos: si falla y aún no hay datos se pinta el error con reintento; con datos previos se queda lo que había
  function loadFriends() {
    return reloadFriends().catch(() => {
      if (gone || friendsData) return;
      friendsFailed = true;
      paintFriends();
    });
  }

  // ---------- votación de «Volver a jugar» ----------
  function ensureReplay() {
    if (replay || !parties) return;
    const mountUi = ctx.mountReplayPanel ?? mountReplayPanel;
    replayUi = mountUi(scope.doc?.body ?? root, {
      tierLabel: (id) => { const x = TIERS.find((q) => q.id === id); return x ? { name: x.name, fee: x.entryFee } : null; },
      onAccept: () => replay?.accept(),
      onDecline: () => replay?.decline(),
    });
    replay = createReplayController({
      parties,
      timers: ctx.timers ?? globalThis,
      onView: (v) => { if (v) sawPending = true; replayUi?.update(v); },
      onLaunch: () => { watch?.apply(() => parties.mine()); }, // el torneo ya existe: partyWatch lo abre como con «Listo»
      // ya estás en la sala: solo aviso, y solo de una votación que esta pantalla vio abierta (una ya resuelta al llegar desde el resultado no se repite)
      onRoom: (reason) => { if (sawPending) setNotice(t(`replay.reason_${reason}`)); },
    });
  }
  function syncReplay() {
    if (gone) return;
    if (inRoom(state())) { ensureReplay(); replay?.start(); } else replay?.stop();
  }

  // ---------- pintado inicial ----------
  const body = shell(`
    <p class="sala-notice" role="status" data-sala-notice="1"></p>
    ${section('room', t('room.title'), '<div class="party-box" data-sala-party="1"></div><p class="sub" role="status" data-sala-status="1"></p>')}
    <div data-sala-tables="1"></div>
    ${section('search', t('room.searchTitle'), `<p class="sub">${esc(t('room.searchHint'))}</p><div data-sala-rooms="1"></div>`, `<button type="button" class="chip-btn" data-sala-refresh="1">${icon('restart')}${esc(t('room.searchRefresh'))}</button>`)}
    ${section('friends', t('room.friendsTitle'), '<div class="friends-box" data-sala-friends="1"></div>')}`);
  const refresh = root.querySelector('[data-sala-refresh]');
  if (refresh) sc.on(refresh, 'click', () => searchRooms());

  panel = mountPartyPanel(root.querySelector('[data-sala-party]'), null, 0, { ...ctx, scope: sc }, { keepState: true, onKick: askKick, stage: true });
  paintTables();
  paintRooms();
  paintFriends();

  scope.sub(watch.subscribe((_, info) => {
    if (gone) return;
    paintTables();
    paintRooms();
    syncReplay();
    const kick = newKick(state(), lastKickSeen);
    if (kick) { lastKickSeen = kick.at; setNotice(t('room.kickedYou', { name: kick.by })); } else if (info?.msg) setNotice('');
  }));
  syncReplay();
  { const k = newKick(state(), lastKickSeen); if (k) { lastKickSeen = k.at; setNotice(t('room.kickedYou', { name: k.by })); } }

  // el sondeo del grupo lo cuenta partyWatch (start/stop por usuario): el panel de arriba suma y su destroy resta
  scope.interval(() => { searchRooms(); }, ROOM_SEARCH_POLL_MS);
  scope.interval(() => { loadFriends(); }, FRIENDS_POLL_MS);
  searchRooms();
  loadFriends();

  return {
    title: t('room.title'),
    destroy() {
      gone = true;
      roomsRun++;
      replay?.stop();
      replayUi?.close();
      replay = null;
      panel?.destroy(); // resta un usuario del sondeo del grupo (para solo si no queda ninguno)
      panel = null;
      scope.dispose();
    },
  };
}
