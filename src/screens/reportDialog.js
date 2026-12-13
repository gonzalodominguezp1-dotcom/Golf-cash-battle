// Diálogo «Reportar jugador» de la Sala: motivo (obligatorio) y texto opcional. Mismo patrón modal que inviteDialog
// (foco atrapado, Esc y clic fuera cierran, el foco vuelve a la tarjeta). Un solo diálogo a la vez por documento.
import { REPORT_NOTE_MAX, REPORT_REASONS, reportErrorKey, validateReport } from './salaRules.js';
import { esc } from './shared.js';
import { t } from './texts/index.js';
import './texts/common.js';
import './texts/sala.js';

const open = new WeakMap();
let seq = 0;

/**
 * openReportDialog({ scope, doc, name, send, returnTo }) -> { el, closed, close() }
 * send(reason, note): Promise (la RPC report_player). Si falla, el error se ve en el diálogo y se puede reintentar.
 */
export function openReportDialog({ scope, doc = scope.doc, name, send, returnTo = null }) {
  open.get(doc)?.close({ restoreFocus: false });
  const sc = scope.child();
  const id = `rp${++seq}`;
  let closed = false, busy = false, done = false, reason = '';
  const el = doc.createElement('div');
  el.className = 'overlay reason-overlay report-overlay';
  el.innerHTML = `<div class="reason-card report-card" role="dialog" aria-modal="true" aria-labelledby="${id}-t" aria-describedby="${id}-d">`
    + `<div class="reason-head"><h2 class="reason-title" id="${id}-t">${esc(t('room.reportTitle', { name }))}</h2></div>`
    + `<p class="reason-body" id="${id}-d">${esc(t('room.reportHint'))}</p>`
    + '<form class="report-form" data-report-form="1" novalidate>'
    + `<fieldset class="report-reasons"><legend>${esc(t('room.reportReasonLabel'))}</legend>`
    + REPORT_REASONS.map((r) => `<label class="report-reason"><input type="radio" name="${id}-reason" value="${esc(r)}" data-report-reason="${esc(r)}"><span>${esc(t(`room.reason_${r}`))}</span></label>`).join('')
    + '</fieldset>'
    + `<label class="report-note"><span>${esc(t('room.reportNoteLabel'))}</span><textarea data-report-note="1" maxlength="${REPORT_NOTE_MAX}" rows="3" aria-describedby="${id}-h"></textarea><small id="${id}-h">${esc(t('room.reportNoteHint', { max: REPORT_NOTE_MAX }))}</small></label>`
    + '<p class="report-msg" role="alert" data-report-msg="1"></p>'
    + '</form>'
    + `<div class="reason-actions"><button type="button" class="close reason-btn reason-btn-ghost" data-report-close="1">${esc(t('room.reportCancel'))}</button>`
    + `<button type="button" class="reason-btn reason-btn-primary" data-report-send="1">${esc(t('room.reportSend'))}</button></div></div>`;
  const card = el.querySelector('[role="dialog"]');
  const msg = el.querySelector('[data-report-msg]');
  const sendBtn = el.querySelector('[data-report-send]');
  const closeBtn = el.querySelector('[data-report-close]');
  const noteEl = el.querySelector('[data-report-note]');
  const handle = {
    el,
    get closed() { return closed; },
    close({ restoreFocus = true } = {}) {
      if (closed) return;
      closed = true;
      if (open.get(doc) === handle) open.delete(doc);
      el.remove();
      sc.dispose();
      try { if (restoreFocus) returnTo?.focus?.(); } catch { /* la tarjeta pudo desaparecer */ }
    },
  };

  for (const r of el.querySelectorAll('[data-report-reason]')) sc.on(r, 'change', () => { reason = r.dataset.reportReason; msg.textContent = ''; });

  async function submit() {
    if (busy || done || closed) return;
    const v = validateReport({ reason, note: noteEl.value });
    if (!v.ok) { msg.textContent = t(v.error === 'note' ? 'room.reportTooLong' : 'room.reportNeedReason'); return; }
    busy = true;
    sendBtn.disabled = true;
    msg.textContent = t('room.reportSending');
    try {
      await send(v.reason, v.note);
      if (closed) return;
      done = true;
      // confirmación dentro del diálogo; el foco pasa a «Hecho»
      card.querySelector('[data-report-form]').hidden = true;
      el.querySelector(`#${id}-d`).textContent = t('room.reportSent');
      msg.textContent = '';
      sendBtn.hidden = true;
      closeBtn.textContent = t('room.reportDone');
      closeBtn.focus?.();
    } catch (e) {
      if (closed) return;
      msg.textContent = t(reportErrorKey(e));
      sendBtn.disabled = false;
    }
    busy = false;
  }

  sc.on(sendBtn, 'click', submit);
  sc.on(el.querySelector('[data-report-form]'), 'submit', (e) => { e.preventDefault?.(); submit(); });
  sc.on(closeBtn, 'click', () => handle.close());
  sc.on(el, 'click', (e) => { if (e.target === el) handle.close(); });
  sc.on(el, 'keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault?.(); e.stopPropagation?.(); handle.close(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation?.(); return; } // no pulsa el «primario» global
    if (e.key !== 'Tab') return;
    const items = [...card.querySelectorAll('input, textarea, button')].filter((x) => !x.disabled && !x.hidden && !x.closest?.('[hidden]'));
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1], on = doc.activeElement;
    if (e.shiftKey && on === first) { e.preventDefault?.(); last.focus?.(); } else if (!e.shiftKey && on === last) { e.preventDefault?.(); first.focus?.(); }
    else if (!items.includes(on)) { e.preventDefault?.(); first.focus?.(); }
  });

  open.set(doc, handle);
  doc.body.append(el);
  el.querySelector('[data-report-reason]')?.focus?.({ preventScroll: true });
  return handle;
}
