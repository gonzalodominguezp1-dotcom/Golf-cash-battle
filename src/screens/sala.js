// Sala (R5): la pantalla del grupo. Tu sala (asientos, Listo, Salir, el «+» que invita a amigos conectados), la mesa del grupo
// y buscar sala entre amigos conectados. Añadir y quitar amigos vive en Amigos, no aquí. Destino de goRoom() cuando «Volver a jugar» no sale.
// El CSS (sala.css) lo importa el arranque, no este módulo, para poder probarlo en Node.
import { TIERS } from '../config.js';
import { RaceRoom } from '../match/RaceRoom.js';
import { createReplayController } from '../match/replayController.js';
import { inRoom } from '../match/replayRules.js';
import { avatarHtml, coin, esc } from './shared.js';
import { frameById } from '../progress/prestige.js';
import { fromWire } from '../progress/avatar.js';
import { backFloatButton, bindBackFloat, reasonDialog } from './components.js';
import { computeLocks } from './hubRules.js';
import { openInviteDialog } from './inviteDialog.js';
import { openRaceTrackDialog } from './raceTrackDialog.js';
import { preselectedRaceTrack, preselectRaceTrack } from '../game/race/raceTracks.js';
import { openMemberMenu } from './memberMenu.js';
import { openReportDialog } from './reportDialog.js';
import { mountPartyPanel } from './partyPanel.js';
import { wipeChosen } from './tierWipe.js';
import { ROOM_SEARCH_POLL_MS, ROOM_SEARCH_SCOPE, joinableRooms, memberActions, newKick, roomStatus, tableMode } from './salaRules.js';
import { t } from './texts/index.js';
import './texts/common.js';
import './texts/hub.js';
import './texts/friends.js';
import './texts/replay.js';
import './texts/sala.js';
import './texts/race.js';

const NET_TIMEOUT_MS = 8000;
let lastKickSeen = null; // instante de la última expulsión ya avisada (entre montajes: no repetir el aviso)

export async function mount(root, ctx) {
  const { router, backend } = ctx;
  const scope = ctx.scope.child();
  const icon = (n, o = {}) => ctx.icon(n, o);
  const account = backend?.account;
  const parties = backend?.parties;
  const watch = ctx.partyWatch;
  const hasName = Boolean(account?.profile?.username);
  let gone = false, sc = null, panel = null, replay = null;
  let raceRoom = null, raceFor = null, raceDlg = null, invite = null, menu = null, menuSig = '', reportDlg = null, rooms = null, roomsState = 'loading', roomsRun = 0, notice = '', sawPending = false;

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
      : `<div class="sala-tiers" role="group" aria-label="${esc(t('room.tablesTitle'))}">${TIERS.filter((x) => x.entryFee > 0).map((x) => `<button type="button" class="chip-btn sala-tier tier--${esc(x.id)}${p.tier_id === x.id ? ' on' : ''}" data-sala-tier="${x.id}" aria-pressed="${p.tier_id === x.id}"><b>${esc(x.name)}</b><span>${coin(x.entryFee)}</span></button>`).join('')}</div>`;
    return section('tables', t('room.tablesTitle'), `<p class="sub" data-sala-table-note="1">${esc(t(`room.table${mode === 'set' ? 'Set' : mode === 'pick' ? 'Pick' : 'View'}`))}</p>${chosen ? `<p class="sala-chosen tier--${esc(chosen.id)}" data-sala-chosen="1"><small>${esc(t('room.tableChosen'))}</small><b>${esc(t('room.tableFee', { name: chosen.name, fee: chosen.entryFee }))}</b></p>` : ''}${chips}`);
  }

  function statusText() {
    const st = roomStatus(party());
    return st === 'none' ? '' : t(st === 'alone' ? 'room.statusAlone' : st === 'waiting' ? 'room.statusWaiting' : 'room.statusReady');
  }

  // mesa que muestra ahora el banner «Mesa elegida»: si cambia, el color anterior se retira en diagonal (tierWipe.js)
  let shownTier = null;
  const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let stopWipe = () => {};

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
    const now = party()?.tier_id ?? null;
    const banner = box.querySelector('[data-sala-chosen]');
    if (banner && shownTier && shownTier !== now) { stopWipe(); stopWipe = wipeChosen(banner, shownTier, { reduced: reducedMotion() }); }
    shownTier = now;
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
    if (!list.length) return `<p class="sub" data-sala-none="1">${esc(t('room.searchNone'))}</p><button type="button" class="chip-btn" data-go="friends">${esc(t('room.searchFriends'))}</button>`;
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
      for (const b of el.querySelectorAll('[data-go]')) bsc.on(b, 'click', () => router.push(b.dataset.go));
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

  // ---------- menú de la tarjeta de otro jugador ----------
  // La tarjeta se repinta con cada sondeo: el foco vuelve a la tarjeta vigente (por nombre), no al nodo que abrió el menú.
  const cardFocus = (name) => ({ focus: () => [...root.querySelectorAll('[data-party-open]')].find((b) => b.dataset.partyOpen === name)?.focus?.({ preventScroll: true }) });
  const sigOf = (m) => `${party()?.id ?? ''}|${memberActions(party(), m).join(',')}`;
  function closeMenu(opts) { menu?.close(opts); menu = null; menuSig = ''; }
  function closeReport(opts) { reportDlg?.close(opts); reportDlg = null; }
  function openReport(m) {
    reportDlg = (ctx.openReportDialog ?? openReportDialog)({
      scope: sc, doc: scope.doc, name: m.name, returnTo: cardFocus(m.name),
      send: (reason, note) => timed(account.reportPlayer(m.name, reason, note)),
    });
  }
  function openMember(m) {
    const actions = memberActions(party(), m);
    if (!actions.length) return;
    closeMenu({ restoreFocus: false });
    menuSig = sigOf(m);
    menu = (ctx.openMemberMenu ?? openMemberMenu)({
      scope: sc, doc: scope.doc, name: m.name, actions, icon, returnTo: cardFocus(m.name),
      onAction: (a) => {
        menu = null; menuSig = '';
        if (a === 'kick') askKick(m, cardFocus(m.name)); // el mismo flujo que el botón «Expulsar» de la tarjeta
        else if (a === 'profile') router.push('player', { name: m.name });
        else if (a === 'report') openReport(m);
      },
    });
    menu.member = m.name;
  }
  // cambia la sala (sale o entra gente, cambia el líder): el menú abierto ya no es válido
  function syncMenu() {
    if (!menu) return;
    const m = party()?.members?.find((x) => x.name === menu.member);
    if (!m || sigOf(m) !== menuSig) closeMenu({ restoreFocus: false });
  }

  // ---------- «Volver a jugar» ----------
  // La votación se ve y se responde en el resultado final (replayButton). Aquí solo se sigue su desenlace en segundo plano:
  // si sale adelante se abre el torneo, y si ya estás en la sala solo se avisa de por qué no.
  function ensureReplay() {
    if (replay || !parties) return;
    replay = createReplayController({
      parties,
      timers: ctx.timers ?? globalThis,
      onView: (v) => { if (v) sawPending = true; },
      onLaunch: () => { watch?.apply(() => parties.mine()); }, // el torneo ya existe: partyWatch lo abre como con «Listo»
      // ya estás en la sala: solo aviso, y solo de una votación que esta pantalla vio abierta (una ya resuelta al llegar desde el resultado no se repite)
      onRoom: (reason) => { if (sawPending) setNotice(t(`replay.reason_${reason}`)); },
    });
  }
  function syncReplay() {
    if (gone) return;
    if (inRoom(state())) { ensureReplay(); replay?.start(); } else replay?.stop();
  }

  // el «+» de los asientos: diálogo con los amigos conectados (la lista se pide al abrir). El foco vuelve al «+» vigente
  // (el panel repinta y el botón de origen puede ser otro nodo)
  function openInvite() {
    // si la invitación llena la sala el «+» ya no existe: el foco va a «Listo» o, sin mesa, a «Buscar», nunca al body
    const back = { focus: () => (root.querySelector('[data-party-add]') ?? root.querySelector('[data-party-ready]') ?? root.querySelector('[data-sala-refresh]'))?.focus?.({ preventScroll: true }) };
    invite = (ctx.openInviteDialog ?? openInviteDialog)({
      scope: sc, doc: scope.doc, returnTo: back, icon,
      loadFriends: async () => (await timed(account.friends())).friends,
      getParty: party,
      invite: (name) => watch.apply(() => parties.invite(name), t('friends.inviteSent', { name })),
    });
  }

  // ---------- carrera en sala ----------
  // un canal por sala; cualquiera pulsa «Empezar», elige mapa y todos arrancan la misma carrera (mismo circuito y semilla)
  function closeRaceDialog(opts) { raceDlg?.close(opts); raceDlg = null; }
  const startRace = (seed, order, track) => {
    const room = raceRoom;
    if (!room || !ctx.actions.playRaceRoom) return;
    closeRaceDialog({ restoreFocus: false }); // otro miembro pudo empezar con la ventana abierta
    raceRoom = null; raceFor = null; room.onStart = null; // el canal pasa a la carrera, que lo cierra al acabar
    preselectRaceTrack(track);
    ctx.actions.playRaceRoom({ room, seed, order, track, members: party()?.members ?? [] });
  };
  function pickRace() {
    // el foco vuelve al botón vigente (la caja se repinta); si quedó apagado o ya no está, a un elemento estable
    const back = { focus: () => (root.querySelector('[data-sala-race-go]:not([disabled])') ?? root.querySelector('[data-party-add]') ?? root.querySelector('[data-sala-refresh]'))?.focus?.({ preventScroll: true }) };
    raceDlg = (ctx.openRaceTrackDialog ?? openRaceTrackDialog)({
      scope: sc, doc: scope.doc, selected: preselectedRaceTrack(), calm: Boolean(calmClass), returnTo: back,
      onPick: (track) => {
        raceDlg = null;
        if (gone || !raceRoom || (party()?.members.length ?? 0) < 2) return;
        ctx.sfx?.tap?.();
        const seed = Date.now();
        const order = party().members.map((m) => m.name);
        raceRoom.start(seed, order, track);
        startRace(seed, order, track);
      },
    });
  }
  function syncRace() {
    const p = party();
    const box = root.querySelector('[data-sala-race]');
    if (!p || !backend?.db || !box || gone) { if (box) box.innerHTML = ''; closeRaceDialog(); return; }
    if (raceFor !== p.id) {
      closeRaceDialog(); // era de la sala anterior
      raceRoom?.close();
      const me = p.members.find((m) => m.me);
      raceFor = p.id;
      raceRoom = new RaceRoom(backend.db, p.id, me?.name ?? '', ctx.mySkin?.());
      raceRoom.onStart = ({ seed, order, track }) => { if (!gone) startRace(seed, order, track); };
    }
    const many = p.members.length >= 2;
    repaint('race', box, section('race', t('room.raceTitle'), `<p class="sub">${esc(t(many ? 'room.raceHint' : 'room.raceNeed'))}</p><ul class="sala-race-players">${p.members.map((m) => `<li>${avatarHtml({ size: 'sm', frame: frameById(m.frame), av: fromWire(m.avatar), initial: m.name })}<b>${esc(m.me ? t('race.you') : m.name)}</b></li>`).join('')}</ul><button type="button" class="primary" data-sala-race-go="1"${many ? '' : ' disabled'}>${esc(t('room.raceGo'))}</button>`), (el, bsc) => {
      const b = el.querySelector('[data-sala-race-go]');
      if (b) bsc.on(b, 'click', pickRace);
    }, `${p.id}|${p.members.map((m) => `${m.name}:${m.frame?.id ?? m.frame ?? ''}`).join(',')}`);
    if (!many) closeRaceDialog();
  }

  // ---------- pintado inicial ----------
  const body = shell(`
    <p class="sala-notice" role="status" data-sala-notice="1"></p>
    ${section('room', t('room.title'), '<div class="party-box" data-sala-party="1"></div><p class="sub" role="status" data-sala-status="1"></p>')}
    <div data-sala-race="1"></div>
    <div data-sala-tables="1"></div>
    ${section('search', t('room.searchTitle'), `<p class="sub">${esc(t('room.searchHint'))}</p><div data-sala-rooms="1"></div>`, `<button type="button" class="chip-btn" data-sala-refresh="1">${icon('restart')}${esc(t('room.searchRefresh'))}</button>`)}
`);
  const refresh = root.querySelector('[data-sala-refresh]');
  if (refresh) sc.on(refresh, 'click', () => searchRooms());

  panel = mountPartyPanel(root.querySelector('[data-sala-party]'), { ...ctx, scope: sc }, { keepState: true, onMember: openMember, onAdd: openInvite, stage: true });
  paintTables();
  paintRooms();
  syncRace();

  scope.sub(watch.subscribe((_, info) => {
    if (gone) return;
    paintTables();
    paintRooms();
    syncRace();
    syncReplay();
    syncMenu();
    const kick = newKick(state(), lastKickSeen);
    if (kick) { lastKickSeen = kick.at; setNotice(t('room.kickedYou', { name: kick.by })); } else if (info?.msg) setNotice('');
  }));
  syncReplay();
  { const k = newKick(state(), lastKickSeen); if (k) { lastKickSeen = k.at; setNotice(t('room.kickedYou', { name: k.by })); } }

  // el sondeo del grupo lo cuenta partyWatch (start/stop por usuario): el panel de arriba suma y su destroy resta
  scope.interval(() => { searchRooms(); }, ROOM_SEARCH_POLL_MS);
  searchRooms();

  return {
    title: t('room.title'),
    destroy() {
      gone = true;
      roomsRun++;
      raceRoom?.close();
      replay?.stop();
      invite?.close({ restoreFocus: false });
      closeRaceDialog({ restoreFocus: false });
      closeMenu({ restoreFocus: false });
      closeReport({ restoreFocus: false });
      replay = null;
      invite = null;
      panel?.destroy(); // resta un usuario del sondeo del grupo (para solo si no queda ninguno)
      panel = null;
      scope.dispose();
    },
  };
}
