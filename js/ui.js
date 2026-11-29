// Tiny DOM helpers: h() element builder, toast, bottom sheet, icons.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function svg(markup, cls = 'icon') {
  const span = document.createElement('span');
  span.className = cls;
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = markup;
  return span;
}

const S = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICONS = {
  play: S('<rect x="3" y="5" width="18" height="13" rx="2.5"/><path d="M10 9.5v4l3.5-2z" fill="currentColor"/><path d="M8 21h8"/>'),
  lineup: S('<path d="M4 6h16M4 12h16M4 18h10"/>'),
  settings: S('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  plus: S('<path d="M12 5v14M5 12h14"/>'),
  back: S('<path d="M15 18l-6-6 6-6"/>'),
  check: S('<path d="M5 12.5l4.5 4.5L19 7"/>'),
  stop: S('<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>'),
  warn: S('<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5v.01"/>'),
  link: S('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>'),
  moon: S('<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>'),
  flag: S('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
  meal: S('<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1-3 3.5-3 7h3v11"/>'),
  copy: S('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'),
  paste: S('<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>'),
  film: S('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>'),
  search: S('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  spark: S('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>'),
};
export const icon = (name, cls) => svg(ICONS[name] || '', cls ? `icon ${cls}` : 'icon');

// ---------- toast ----------
let toastTimer = null;
export function toast(message, { action, onAction, ms = 4500 } = {}) {
  let el = document.getElementById('toast');
  if (!el) { el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(el); }
  el.replaceChildren(...[
    h('span', null, message),
    action ? h('button', { class: 'toast-action', onclick: () => { hide(); onAction?.(); } }, action) : null,
  ].filter(Boolean));
  el.classList.add('show');
  clearTimeout(toastTimer);
  const hide = () => el.classList.remove('show');
  toastTimer = setTimeout(hide, ms);
}

// ---------- bottom sheet ----------
export function sheet(build) {
  const close = () => {
    root.classList.remove('open');
    setTimeout(() => root.remove(), 220);
  };
  const panel = h('div', { class: 'sheet-panel', role: 'dialog', 'aria-modal': 'true' });
  const root = h('div', { class: 'sheet' }, h('div', { class: 'sheet-backdrop', onclick: close }), panel);
  panel.append(h('div', { class: 'sheet-grabber' }), ...[].concat(build(close)).filter(Boolean));
  document.body.append(root);
  requestAnimationFrame(() => root.classList.add('open'));
  return close;
}

// Choice sheet: resolves with the chosen option's value, or null.
export function choose({ title, body, options }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v, close) => { if (!done) { done = true; resolve(v); } close(); };
    sheet((close) => [
      h('h3', { class: 'sheet-title' }, title),
      body ? h('p', { class: 'sheet-body' }, body) : null,
      h('div', { class: 'sheet-actions' },
        ...options.map((o) => h('button', { class: `btn ${o.kind || 'secondary'} block`, onclick: () => finish(o.value, close) }, o.label)),
        h('button', { class: 'btn ghost block', onclick: () => finish(null, close) }, 'Cancel'),
      ),
    ]);
  });
}
export const confirm = (title, body, label = 'OK', kind = 'primary') =>
  choose({ title, body, options: [{ label, value: true, kind }] }).then(Boolean);

// Segmented control
export function segmented(options, value, onChange, { label } = {}) {
  return h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label || null },
    ...options.map((o) => h('button', {
      class: `seg-btn${o.value === value ? ' on' : ''}${o.cls ? ` ${o.cls}` : ''}`,
      role: 'radio',
      'aria-checked': String(o.value === value),
      onclick: () => { if (o.value !== value) onChange(o.value); },
    }, o.label)));
}

export function poster(src, alt, cls = 'poster') {
  return src
    ? h('img', { class: cls, src, alt: alt || '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' })
    : h('div', { class: `${cls} poster-empty`, 'aria-hidden': 'true' }, (alt || '?').slice(0, 1));
}

export const SLOT_NAMES = { heavy: 'Heavy', medium: 'Medium', easy: 'Easy' };
export const slotPill = (slot) => h('span', { class: `pill slot-${slot}` }, SLOT_NAMES[slot] || slot);

export function fmtDate(iso, { weekday = false } = {}) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const opts = { month: 'short', day: 'numeric' };
  if (weekday) opts.weekday = 'short';
  if (y !== new Date().getFullYear()) opts.year = 'numeric';
  return dt.toLocaleDateString(undefined, opts);
}
