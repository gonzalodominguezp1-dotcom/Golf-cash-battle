// DOM mínimo para probar componentes que pintan con innerHTML (sin dependencias). Soporta lo que usan
// pauseMenu.js y resultScreen.js: parseo de HTML, selectores sencillos, eventos con burbujeo y foco.
const VOID = new Set(['img', 'input', 'br', 'hr', 'meta', 'link']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#\d+|\w+);/g, (m, k) => (k[0] === '#' ? String.fromCharCode(+k.slice(1)) : ENT[k] ?? m));

class Target {
  constructor() { this._ls = new Map(); }
  addEventListener(type, fn, opts) {
    const capture = opts === true || !!opts?.capture;
    if (!this._ls.has(type)) this._ls.set(type, []);
    const list = this._ls.get(type);
    if (!list.some((l) => l.fn === fn && l.capture === capture)) list.push({ fn, capture });
  }
  removeEventListener(type, fn, opts) { // como en el navegador: la fase tiene que coincidir
    const capture = opts === true || !!opts?.capture;
    const list = this._ls.get(type);
    const i = list ? list.findIndex((l) => l.fn === fn && l.capture === capture) : -1;
    if (i >= 0) list.splice(i, 1);
  }
  listenerCount(type) { return type ? this._ls.get(type)?.length ?? 0 : [...this._ls.values()].reduce((n, s) => n + s.length, 0); }
  _fire(ev, capture) {
    const list = this._ls.get(ev.type) ?? [];
    for (const l of list.filter((x) => x.capture === capture)) {
      if (ev.stoppedNow) return;
      if (list.includes(l)) l.fn(ev);
    }
  }
}

/** Reparte el evento como el navegador: captura de fuera adentro y burbuja de dentro afuera (incluye document y window). */
function route(ev, path) {
  for (const n of [...path].reverse()) { if (ev.cancelBubble) return; n._fire(ev, true); }
  for (const n of path) { if (ev.cancelBubble) return; n._fire(ev, false); }
}

function makeEvent(type, init = {}) {
  const ev = { type, target: null, defaultPrevented: false, cancelBubble: false, ...init };
  ev.preventDefault = () => { ev.defaultPrevented = true; };
  ev.stopPropagation = () => { ev.cancelBubble = true; ev.stopped = true; };
  ev.stopImmediatePropagation = () => { ev.stopPropagation(); ev.stoppedNow = true; };
  return ev;
}

// MutationObserver mínimo: avisa en una microtarea cuando cambian nodos o clases (no da los registros)
const observers = new Set();
const mutated = () => { for (const o of observers) o._queue(); };
class MiniObserver {
  constructor(fn) { this.fn = fn; this.queued = false; }
  observe() { observers.add(this); }
  disconnect() { observers.delete(this); }
  _queue() {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => { this.queued = false; if (observers.has(this)) this.fn([], this); });
  }
}

export class Node_ extends Target {
  constructor(tag = 'div', doc = null) {
    super();
    this.tagName = tag.toUpperCase();
    this.localName = tag.toLowerCase();
    this.ownerDocument = doc;
    this.parentNode = null;
    this.childNodes = [];
    this._attrs = new Map();
    this._text = '';
    this.style = { setProperty() {}, removeProperty() {} };
    this._classes = new Set();
    const self = this;
    this.classList = {
      add: (...c) => { c.forEach((x) => self._classes.add(x)); self._syncClass(); },
      remove: (...c) => { c.forEach((x) => self._classes.delete(x)); self._syncClass(); },
      toggle: (c, force) => { const on = force ?? !self._classes.has(c); on ? self._classes.add(c) : self._classes.delete(c); self._syncClass(); return on; },
      contains: (c) => self._classes.has(c),
    };
    this.dataset = new Proxy({}, {
      get: (_, k) => self._attrs.get(`data-${String(k).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`),
      set: (_, k, v) => { self.setAttribute(`data-${String(k).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`, v); return true; },
    });
  }
  _syncClass() { this._attrs.set('class', [...this._classes].join(' ')); mutated(); }
  get children() { return this.childNodes.filter((n) => n instanceof Node_); }
  get firstElementChild() { return this.children[0] ?? null; }
  get id() { return this._attrs.get('id') ?? ''; }
  get className() { return this._attrs.get('class') ?? ''; }
  set className(v) { this.setAttribute('class', v); }
  get hidden() { return this._attrs.has('hidden'); }
  set hidden(v) { v ? this.setAttribute('hidden', '') : this.removeAttribute('hidden'); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument?.documentElement || n === this.ownerDocument; }
  get disabled() { return this._attrs.has('disabled'); }
  set disabled(v) { v ? this.setAttribute('disabled', '') : this.removeAttribute('disabled'); }
  setAttribute(k, v) {
    this._attrs.set(k, String(v));
    if (k !== 'class') return;
    this._classes = new Set(String(v).split(/\s+/).filter(Boolean));
    mutated();
  }
  getAttribute(k) { return this._attrs.get(k) ?? null; }
  hasAttribute(k) { return this._attrs.has(k); }
  removeAttribute(k) { this._attrs.delete(k); if (k === 'class') this._classes.clear(); }
  get textContent() { return this.childNodes.map((n) => (typeof n === 'string' ? n : n.textContent)).join('') + this._text; }
  set textContent(v) { this.childNodes = []; this._text = String(v); }
  get innerHTML() { return this.childNodes.map((n) => (typeof n === 'string' ? n : n.outerHTML)).join('') + this._text; }
  set innerHTML(html) {
    this.childNodes.forEach((c) => { if (c instanceof Node_) c.parentNode = null; });
    this.childNodes = [];
    this._text = '';
    parseInto(this, String(html), this.ownerDocument);
    mutated();
  }
  get outerHTML() {
    const attrs = [...this._attrs].map(([k, v]) => ` ${k}="${v}"`).join('');
    return `<${this.localName}${attrs}>${this.innerHTML}</${this.localName}>`;
  }
  append(...nodes) { for (const n of nodes) this.appendChild(n); }
  appendChild(n) {
    if (typeof n === 'string') { this.childNodes.push(n); return n; }
    n.remove();
    n.parentNode = this;
    this.childNodes.push(n);
    mutated();
    return n;
  }
  remove() {
    if (!this.parentNode) return;
    mutated();
    this.parentNode.childNodes = this.parentNode.childNodes.filter((c) => c !== this);
    this.parentNode = null;
    if (this.ownerDocument?.activeElement && (this.ownerDocument.activeElement === this || this.contains(this.ownerDocument.activeElement))) this.ownerDocument.activeElement = this.ownerDocument.body;
  }
  replaceWith(n) {
    const p = this.parentNode;
    if (!p) return;
    const i = p.childNodes.indexOf(this);
    n.remove?.();
    n.parentNode = p;
    p.childNodes.splice(i, 1, n);
    this.parentNode = null;
  }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  closest(sel) { for (let x = this; x instanceof Node_; x = x.parentNode) if (matchesSel(x, sel)) return x; return null; }
  matches(sel) { return matchesSel(this, sel); }
  querySelectorAll(sel) { const out = []; walk(this, (n) => { if (n !== this && matchesSel(n, sel)) out.push(n); }); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  click() { this.dispatchEvent(makeEvent('click')); }
  dispatchEvent(ev) {
    ev.target ??= this;
    route(ev, this._path());
    return !ev.defaultPrevented;
  }
  _path() {
    const path = [];
    for (let n = this; n; n = n.parentNode) path.push(n);
    if (this.isConnected && this.ownerDocument?.defaultView) path.push(this.ownerDocument, this.ownerDocument.defaultView);
    return path;
  }
  getBoundingClientRect() { return { width: 0, height: 0, top: 0, left: 0 }; }
  get offsetWidth() { return 0; }
  // <template>
  get content() {
    const frag = new Node_('#frag', this.ownerDocument);
    for (const c of this.children) { c.parentNode = frag; frag.childNodes.push(c); }
    return frag;
  }
}

function walk(node, fn) { for (const c of node.children) { fn(c); walk(c, fn); } }

// ---------- selectores ----------
function parseCompound(s) {
  const c = { tag: null, ids: [], classes: [], attrs: [], nots: [] };
  let rest = s.replace(/:not\(([^)]*)\)/g, (_, inner) => { c.nots.push(parseCompound(inner.trim())); return ''; });
  rest = rest.replace(/\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g, (_, k, a, b, d) => { c.attrs.push([k, a ?? b ?? d ?? null]); return ''; });
  rest = rest.replace(/#([\w-]+)/g, (_, i) => { c.ids.push(i); return ''; });
  rest = rest.replace(/\.([\w-]+)/g, (_, k) => { c.classes.push(k); return ''; });
  if (rest && rest !== '*') c.tag = rest.toLowerCase();
  return c;
}
function parseSel(sel) {
  // devuelve [{compound, comb}] de izquierda a derecha; comb = relación con el anterior (' ' o '>')
  const toks = sel.replace(/\s*>\s*/g, ' > ').trim().split(/\s+/);
  const out = [];
  let comb = ' ';
  for (const t of toks) {
    if (t === '>') { comb = '>'; continue; }
    out.push({ c: parseCompound(t), comb });
    comb = ' ';
  }
  return out;
}
function matchCompound(n, c) {
  if (!(n instanceof Node_) || n.localName === '#frag') return false;
  if (c.tag && n.localName !== c.tag) return false;
  if (c.ids.some((i) => n.id !== i)) return false;
  if (c.classes.some((k) => !n._classes.has(k))) return false;
  for (const [k, v] of c.attrs) {
    if (!n.hasAttribute(k)) return false;
    if (v != null && n.getAttribute(k) !== v) return false;
  }
  if (c.nots.some((x) => matchCompound(n, x))) return false;
  return true;
}
function matchesSel(n, selector) {
  return selector.split(',').some((part) => {
    const chain = parseSel(part.trim());
    const test = (node, i) => {
      if (!matchCompound(node, chain[i].c)) return false;
      if (i === 0) return true;
      if (chain[i].comb === '>') return !!node.parentNode && test(node.parentNode, i - 1);
      for (let p = node.parentNode; p; p = p.parentNode) if (test(p, i - 1)) return true;
      return false;
    };
    return test(n, chain.length - 1);
  });
}

// ---------- parser ----------
function parseInto(parent, html, doc) {
  const re = /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g;
  const stack = [parent];
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[1]) {
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].localName === m[1].toLowerCase()) { stack.length = i; break; }
    } else if (m[2]) {
      const el = new Node_(m[2], doc);
      for (const a of m[3].matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) el.setAttribute(a[1], decode(a[2] ?? a[3] ?? a[4] ?? ''));
      el.parentNode = top;
      top.childNodes.push(el);
      if (!m[4] && !VOID.has(el.localName)) stack.push(el);
    } else if (m[5] != null) {
      top.childNodes.push(decode(m[5]));
    }
  }
}

export function installMiniDom({ matchMedia = () => false } = {}) {
  const win = new Target();
  const doc = new Target();
  const docEl = new Node_('html', doc);
  const body = new Node_('body', doc);
  docEl.appendChild(body);
  Object.assign(doc, {
    documentElement: docEl, defaultView: win, body, activeElement: body, hidden: false, fullscreenElement: null,
    createElement: (tag) => new Node_(tag, doc),
    querySelector: (s) => docEl.querySelector(s),
    querySelectorAll: (s) => docEl.querySelectorAll(s),
    getElementById: (id) => docEl.querySelector(`#${id}`),
  });
  docEl.ownerDocument = doc;
  body.ownerDocument = doc;
  // las fábricas necesitan el documento; el elemento raíz cuenta como conectado
  Object.defineProperty(docEl, 'isConnected', { get: () => true });
  Object.assign(globalThis, {
    MutationObserver: MiniObserver,
    document: doc,
    window: Object.assign(win, { addEventListener: win.addEventListener.bind(win), matchMedia }),
    matchMedia,
  });
  doc.dispatchKey = (type, init) => {
    const target = init?.target ?? (doc.activeElement.isConnected ? doc.activeElement : body);
    const ev = makeEvent(type, { ...init, target });
    route(ev, target === win ? [win] : target._path());
    return ev;
  };
  /** Pulsación como la del usuario: si nadie hace preventDefault, Enter y Espacio pulsan el botón con foco (también al repetirse Enter). */
  doc.pressKey = (code, init = {}) => {
    const ev = doc.dispatchKey('keydown', { code, ...init });
    const button = ev.target.localName === 'button' && !ev.target.disabled;
    if (!ev.defaultPrevented && button && (code === 'Enter' || (code === 'Space' && !init.repeat))) ev.target.click();
    return ev;
  };
  return { win, doc, body, event: makeEvent, observerCount: () => observers.size };
}
