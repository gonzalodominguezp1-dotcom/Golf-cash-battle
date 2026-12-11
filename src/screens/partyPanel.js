// Panel de grupo (movido de main.js, T030): lo monta la Sala. Hasta 4 amigos: el líder elige la mesa, cada
// uno pulsa «Listo» y el servidor los mete juntos en el mismo torneo. Se consulta cada pocos segundos mientras se ve.
import { TIERS } from '../config.js';
import { partyErrorText, readyLabel } from '../match/partyRules.js';
import { sortOnlineFirst } from '../account/friendRules.js';
import { frameById } from '../progress/prestige.js';
import { fromWire } from '../progress/avatar.js';
import { avatarHtml, coin, esc } from './shared.js';
import { t } from './texts/index.js';
import './texts/friends.js';
import './texts/sala.js';
import { canKick, memberActions, openSeats, roomStatus } from './salaRules.js';

/**
 * mountPartyPanel(box, ctx, opts) -> { destroy }
 * `onKick(member, button)`: si se da (solo la Sala), el líder ve «Expulsar» en cada otro miembro.
 * `onMember(member, button)`: si se da (solo la Sala), tocar la tarjeta de otro jugador (no la tuya ni los invitados) abre su menú.
 * `stage`: presentación de Sala (asientos alrededor de una mesa, entrada escalonada, destello al llegar alguien, halo si todos listos).
 *   En `stage` el último asiento libre es un «+» (si quedan plazas) que llama a `onAdd()`; la lista de amigos conectados no vive aquí.
 * `keepState`: no borra el estado del grupo al montar (lo usa la Sala).
 * `given`: lista de amigos ya leída (evita pedirla otra vez); setFriends(lista) la refresca tras cambiar los amigos.
 * ctx: { backend, partyWatch, router, scope, icon }. destroy() baja la suscripción, los clics y para el sondeo.
 */
export function mountPartyPanel(box, ctx, { friends: given, keepState = false, onKick = null, onAdd = null, onMember = null, stage = false } = {}) {
  const { backend, partyWatch, router } = ctx;
  const svc = backend.parties;
  const hasName = Boolean(backend.account?.profile?.username);
  const scope = ctx.scope.child();
  const icon = (n, o = {}) => ctx.icon(n, o);
  let friends = Array.isArray(given) ? given : null;
  let msg = '';
  let sc = null; // scope de lo pintado: se libera en cada repintado
  let release = null; // baja el uso del sondeo que sumó start()
  let gone = false;
  // entrada de miembros (solo `stage`): cuándo vi a cada uno por primera vez. El repintado reconstruye el HTML, así que la
  // animación se reanuda con un retardo negativo (tiempo ya transcurrido) y no se repite en cada sondeo.
  const ENTER_MS = 1400;
  const seen = new Map();
  let firstStage = true;
  // alegría (solo `stage`): quién acaba de ponerse «Listo» (rebote del asiento) y cuándo se completó la sala (celebración)
  const CHEER_MS = 1000, BURST_MS = 1900, BURST_N = 12;
  const wasReady = new Map(), cheerAt = new Map();
  let wasGo = null, goAt = 0, cheerParty = null;
  const calm = () => { try { return !!ctx.reducedMotion?.(); } catch { return false; } };
  const apply = (job, okMsg = '') => partyWatch.apply(job, okMsg);
  const alive = () => !gone && box.isConnected !== false;

  function paint(state) {
    if (!alive()) return;
    const openedBy = scope.doc?.activeElement?.dataset?.partyOpen; // la tarjeta con foco: el repintado se lo devuelve
    sc?.dispose();
    sc = scope.child();
    const p = state?.party ?? null;
    const invites = state?.invites ?? [];
    const inviteRows = invites.map((i) => `<li class="friend">
        <span class="friend-name"><b>${esc(i.from)}</b><small>${esc(t('friends.invitesYou'))}</small></span>
        <span class="friend-actions"><button class="chip-btn" data-join="${esc(i.party)}">${icon('check')}${esc(t('friends.join'))}</button><button class="chip-btn" data-no="${esc(i.party)}">${icon('close')}${esc(t('friends.no'))}</button></span>
      </li>`).join('');
    const inParty = new Set([...(p?.members ?? []).map((m) => m.name.toLowerCase()), ...(p?.invited ?? []).map((n) => n.toLowerCase())]);
    const room = p ? p.size - p.members.length - p.invited.length : 3;
    // solo los amigos conectados ahora (latido de presencia): sin conexión no se invita ni se forma grupo
    const candidates = sortOnlineFirst((friends ?? []).filter((f) => f.online === true && !inParty.has(f.name.toLowerCase()))).slice(0, 6);
    const friendRows = !stage && room > 0 && candidates.length
      ? `<ul class="friend-list">${candidates.map((f) => `<li class="friend">
          ${avatarHtml({ size: 'sm', frame: frameById(f.frame), av: fromWire(f.avatar), initial: f.name })}
          <span class="friend-name"><span class="friend-who">${f.online === true ? `<i class="online-dot" role="img" aria-label="${esc(t('friends.online'))}" title="${esc(t('friends.online'))}"></i>` : ''}<b>${esc(f.name)}</b></span><small>${esc(t('friends.level', { n: f.level }))}</small></span>
          <button class="chip-btn" data-invite="${esc(f.name)}">${icon('user-plus')}${esc(t('friends.invite'))}</button>
        </li>`).join('')}</ul>`
      : '';
    const tier = p?.tier_id ? TIERS.find((x) => x.id === p.tier_id) : null;
    let body;
    if (!hasName) {
      body = `<p class="sub">${esc(t('friends.needNameParty'))}</p><button class="chip-btn" data-go="account">${icon('user')}${esc(t('friends.goAccount'))}</button>`;
    } else if (!p) {
      wasReady.clear(); cheerAt.clear(); cheerParty = null;
      body = `
        ${inviteRows ? `<ul class="friend-list">${inviteRows}</ul>` : ''}
        <p class="sub">${esc(t('friends.partyInvite'))}</p>
        ${stage ? '' : friends === null ? `<p class="sub">${esc(t('friends.loadingFriends'))}</p>` : friendRows || (friends.length
          ? `<p class="sub" data-no-online="1">${esc(t('friends.noOnlineFriends'))}</p>`
          : `<p class="sub">${esc(t('friends.noFriendsHere'))}</p>`)}`;
    } else {
      // avatar y marco públicos; el tuyo, el equipado ahora mismo (aunque el servidor vaya por detrás)
      const memberAvatar = (m) => (m.me
        ? avatarHtml({ size: 'sm', frame: ctx.progress?.prestige?.frame ?? null, av: ctx.avatar?.get?.() ?? null, initial: m.name })
        : avatarHtml({ size: 'sm', frame: frameById(m.frame), av: fromWire(m.avatar), initial: m.name }));
      const nowMs = Date.now();
      const names = new Set(p.members.map((m) => m.name));
      for (const k of [...seen.keys()]) if (!names.has(k)) seen.delete(k);
      const enterOf = (m, i) => {
        if (!stage) return { cls: '', style: '' };
        if (!seen.has(m.name)) seen.set(m.name, { at: nowMs, join: !firstStage, i });
        const e = seen.get(m.name);
        const el = nowMs - e.at;
        if (calm()) return { cls: '', style: '' };
        const ch = nowMs - (cheerAt.get(m.name) ?? -Infinity);
        if (ch < CHEER_MS) return { cls: ' is-cheer', style: ` style="animation-delay:${-Math.round(ch)}ms"` }; // «Listo» recién puesto: manda sobre la entrada
        if (el >= ENTER_MS) return { cls: '', style: '' };
        return { cls: e.join ? ' is-new' : ' is-enter', style: ` style="animation-delay:${Math.round((e.join ? 0 : e.i * 90) - el)}ms"` };
      };
      if (stage) {
        if (p.id !== cheerParty) { wasReady.clear(); cheerAt.clear(); cheerParty = p.id; } // otra sala: el «Listo» de la anterior no cuenta
        for (const m of p.members) { if (m.ready && wasReady.get(m.name) === false) cheerAt.set(m.name, nowMs); wasReady.set(m.name, !!m.ready); }
        for (const k of [...wasReady.keys()]) if (!names.has(k)) { wasReady.delete(k); cheerAt.delete(k); }
      }
      const members = p.members.map((m, i) => { const en = enterOf(m, i); const menu = onMember && memberActions(p, m).length > 0; return `<li class="party-member ${m.ready ? 'ready' : ''}${m.leader ? ' is-leader' : ''}${menu ? ' has-menu' : ''}${en.cls}"${en.style}>
          ${menu ? `<button type="button" class="party-open" data-party-open="${esc(m.name)}" aria-haspopup="dialog" aria-label="${esc(t('room.memberOpen', { name: m.name }))}"></button>` : ''}
          ${m.leader && stage ? `<i class="party-crown" aria-hidden="true">♛</i>` : ''}
          ${memberAvatar(m)}
          <span><b>${m.me ? esc(t('friends.me')) : esc(m.name)}</b><small>${m.leader ? esc(t('friends.leader')) : ''}${esc(t(m.ready ? 'friends.ready' : 'friends.waiting'))}</small></span>
          ${onKick && canKick(p, m) ? `<button type="button" class="chip-btn party-kick" data-party-kick="${esc(m.name)}" aria-label="${esc(t('room.kickLabel', { name: m.name }))}">${icon('close')}${esc(t('room.kick'))}</button>` : ''}
        </li>`; }).join('');
      if (stage) firstStage = false;
      const addSeat = stage && onAdd && openSeats(p) > 0
        ? `<li class="party-seat-add"><button type="button" class="party-add" data-party-add="1" aria-label="${esc(t('room.seatAdd'))}"><span class="party-plus" aria-hidden="true">+</span><small>${esc(t('room.seatAddShort'))}</small></button></li>`
        : '';
      const invitedInfo = new Map((p.invited_players ?? []).map((x) => [x.name, x]));
      const invited = p.invited.map((n) => {
        const info = invitedInfo.get(n);
        return `<li class="party-member invited">${avatarHtml({ size: 'sm', frame: frameById(info?.frame), av: fromWire(info?.avatar), initial: n })}<span><b>${esc(n)}</b><small>${esc(t('friends.invited'))}</small></span></li>`;
      }).join('');
      const me = p.members.find((m) => m.me);
      const alone = p.members.length < 2;
      const go = stage && !alone && roomStatus(p) === 'ready';
      if (stage) { if (go && wasGo === false) goAt = nowMs; wasGo = go; }
      const burstEl = nowMs - goAt;
      const burst = stage && go && !calm() && goAt && burstEl < BURST_MS
        ? `<div class="sala-burst" aria-hidden="true">${Array.from({ length: BURST_N }, (_, i) => `<i style="--a:${Math.round((360 / BURST_N) * i)}deg;--d:${i % 3}; animation-delay:${-Math.round(burstEl)}ms"></i>`).join('')}</div>`
        : '';
      body = `
        <div class="party-table">${burst}<ul class="party-members${stage ? ' party-seats' : ''}${go ? ' is-go' : ''}">${members}${invited}${addSeat}</ul></div>
        <p class="sub">${tier ? t('friends.tableOf', { name: tier.name, fee: coin(tier.entryFee) }) : esc(t(p.leader ? 'friends.leaderChoose' : 'friends.leaderChoosing'))}</p>
        ${p.last_error ? `<p class="party-err">${esc(partyErrorText(p.last_error))}</p>` : ''}
        ${tier ? `<button class="primary party-ready" data-party-ready="1" ${alone && !me?.ready ? 'disabled' : ''}>${alone ? esc(t('friends.waitFriend')) : icon('check') + esc(readyLabel(p))}</button>` : ''}
        <p class="legal">${esc(t('friends.legal', { action: t(p.leader ? 'friends.actionLeader' : 'friends.actionMember') }))}</p>
        ${inviteRows ? `<ul class="friend-list">${inviteRows}</ul>` : ''}
        ${friendRows ? `<h3 class="friends-sub">${esc(t('friends.inviteMore'))}</h3>${friendRows}` : ''}`;
    }
    box.innerHTML = `
      <div class="party-card${stage ? ' sala-stage' : ''}${stage && tier ? ` tier--${tier.id}` : ''}${stage && calm() ? ' is-calm' : ''}">
        <div class="section-head party-head">
          <h2>${esc(p ? t('friends.yourParty', { n: p.members.length, size: p.size }) : t('friends.playWithFriends'))}</h2>
          ${p ? `<button class="chip-btn party-leave" data-party-leave="1">${icon('logout')}${esc(t('friends.leave'))}</button>` : ''}
        </div>
        ${msg ? `<p class="party-msg" role="status">${esc(msg)}</p>` : ''}
        ${body}
      </div>`;
    box.querySelectorAll('[data-go]').forEach((b) => sc.on(b, 'click', () => router.push(b.dataset.go)));
    box.querySelectorAll('[data-invite]').forEach((b) => sc.on(b, 'click', () => apply(() => svc.invite(b.dataset.invite), t('friends.inviteSent', { name: b.dataset.invite }))));
    box.querySelectorAll('[data-join]').forEach((b) => sc.on(b, 'click', () => apply(() => svc.respond(b.dataset.join, true))));
    box.querySelectorAll('[data-no]').forEach((b) => sc.on(b, 'click', () => apply(() => svc.respond(b.dataset.no, false))));
    for (const b of box.querySelectorAll('[data-party-kick]')) {
      sc.on(b, 'click', () => { const m = p?.members.find((x) => x.name === b.dataset.partyKick); if (m) onKick?.(m, b); });
    }
    for (const b of box.querySelectorAll('[data-party-open]')) {
      sc.on(b, 'click', () => { const m = p?.members.find((x) => x.name === b.dataset.partyOpen); if (m) onMember?.(m, b); });
    }
    if (openedBy) [...box.querySelectorAll('[data-party-open]')].find((b) => b.dataset.partyOpen === openedBy)?.focus?.({ preventScroll: true });
    const add = box.querySelector('[data-party-add]');
    if (add) sc.on(add, 'click', () => onAdd?.(add));
    const leave = box.querySelector('[data-party-leave]');
    if (leave) sc.on(leave, 'click', () => apply(() => svc.leave()));
    const ready = box.querySelector('[data-party-ready]');
    if (ready) sc.on(ready, 'click', () => apply(() => svc.ready(!p.members.find((m) => m.me)?.ready)));
  }

  if (hasName && !stage && friends === null) {
    backend.account.friends().then((d) => {
      if (gone) return;
      friends = d.friends;
      paint(partyWatch.state);
    }).catch(() => { friends = []; });
  }
  if (!keepState) partyWatch.state = null; // sin keepState arranca de cero; la Sala conserva el último estado conocido (sin parpadeo)
  paint(keepState ? partyWatch.state : null);
  if (hasName) {
    scope.sub(partyWatch.subscribe((state, info) => {
      if (!alive()) return;
      msg = info.msg;
      paint(state);
    }));
    release = partyWatch.start();
  }
  return {
    setFriends(list) {
      if (gone || !Array.isArray(list)) return;
      friends = list;
      paint(partyWatch.state);
    },
    destroy() {
      if (gone) return;
      gone = true;
      scope.dispose(); // baja la suscripción y los clics pintados
      release?.(); // solo resta quien sumó con start(), y no si un stop forzado lo anuló
    },
  };
}
