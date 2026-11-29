import * as P from '../planner.js';
import { h, icon, poster, fmtDate, SLOT_NAMES } from '../ui.js';
import * as A from '../actions.js';

const SLOT_HINT = {
  heavy: 'Dark, complex, demanding. One at a time.',
  medium: 'Story you follow, but lighter on the soul.',
  easy: 'Comfort shows. Fine while eating.',
};

function progressText(s) {
  const n = s.episodes.length, done = s.watchedThrough + 1;
  const next = s.episodes[done];
  return next ? `Next ${P.epLabel(next)} · ${done} of ${n}` : `All ${n} watched`;
}

function statusText(s, today) {
  if (P.isResting(s, today)) return h('span', { class: 'tag rest' }, icon('moon', 'sm'), ` Break until ${fmtDate(s.restUntil)}`);
  if (P.inFinale(s)) return h('span', { class: 'tag sprint' }, icon('flag', 'sm'), ' Finale sprint');
  if (!s.lastWatchedAt) return h('span', { class: 'muted' }, s.watchedThrough >= 0 ? 'In progress' : 'Not started yet');
  const d = P.daysBetween(s.lastWatchedAt, today);
  return h('span', { class: 'muted' }, d === 0 ? 'Watched today' : d === 1 ? 'Watched yesterday' : `Watched ${d} days ago`);
}

function showCard(s, today) {
  const pct = ((s.watchedThrough + 1) / Math.max(1, s.episodes.length)) * 100;
  return h('a', { class: 'show-card', href: `#/show/${s.id}` },
    poster(s.image, s.name),
    h('div', { class: 'show-card-meta' },
      h('div', { class: 'show-card-name' }, s.name),
      h('div', { class: 'show-card-sub mono' }, progressText(s)),
      h('div', { class: 'bar thin' }, h('span', { style: { width: `${pct}%` } })),
      h('div', { class: 'show-card-status' }, statusText(s, today), s.arc ? h('span', { class: 'tag arc' }, 'Arc map') : null)));
}

function queueRow(s, canStart) {
  return h('div', { class: 'queue-row' },
    h('a', { class: 'queue-link', href: `#/show/${s.id}` }, poster(s.image, s.name, 'poster sm'),
      h('div', null, h('div', { class: 'queue-name' }, s.name), h('div', { class: 'muted small' }, s.watchedThrough >= 0 ? progressText(s) : `${s.episodes.length} episodes`))),
    h('button', { class: `btn ${canStart ? 'secondary' : 'ghost'} sm`, onclick: () => A.startWatching(s.id) }, canStart ? 'Start' : 'Swap in'));
}

export function LineupView({ state, today }) {
  const { usage, queue } = P.slotUsage(state);
  const all = Object.values(state.shows);
  const paused = all.filter((s) => s.status === 'paused').sort((a, b) => (b.pausedAt || '').localeCompare(a.pausedAt || ''));
  const finished = all.filter((s) => s.status === 'finished').sort((a, b) => (b.finishedAt || '').localeCompare(a.finishedAt || ''));

  const root = h('div', { class: 'view lineup' },
    h('header', { class: 'top' }, h('h1', null, 'Lineup'), h('a', { class: 'icon-btn', href: '#/add', 'aria-label': 'Add a show' }, icon('plus'))));

  for (const slot of ['heavy', 'medium', 'easy']) {
    const cap = state.settings.slots[slot] ?? 1;
    const cur = usage[slot], q = queue[slot];
    if (!cap && !cur.length && !q.length) continue;
    const free = cap - cur.length;
    root.append(h('section', { class: `slot slot-${slot}` },
      h('div', { class: 'slot-head' },
        h('h2', null, h('span', { class: 'dot' }), SLOT_NAMES[slot]),
        h('span', { class: 'muted small' }, `${cur.length} of ${cap}`)),
      h('p', { class: 'slot-hint' }, SLOT_HINT[slot]),
      ...cur.map((s) => showCard(s, today)),
      free > 0 && !q.length ? h('a', { class: 'slot-empty', href: '#/add' }, icon('plus', 'sm'), slot === 'easy' ? 'Add something light for meals' : `Add a ${slot} show`) : null,
      q.length ? h('div', { class: 'queue' }, h('div', { class: 'queue-head' }, 'Up next'), ...q.map((s, i) => queueRow(s, i < free))) : null,
    ));
  }

  if (paused.length) {
    root.append(h('section', { class: 'shelf' }, h('h2', null, 'Paused'),
      h('p', { class: 'slot-hint' }, 'Your place is saved. Come back whenever you like.'),
      ...paused.map((s) => h('div', { class: 'queue-row' },
        h('a', { class: 'queue-link', href: `#/show/${s.id}` }, poster(s.image, s.name, 'poster sm'),
          h('div', null, h('div', { class: 'queue-name' }, s.name),
            h('div', { class: 'muted small' }, `${s.watchedThrough >= 0 ? `Stopped after ${P.epLabel(s.episodes[s.watchedThrough])}` : 'Not started'}${s.pausedAt ? ` · ${fmtDate(s.pausedAt)}` : ''}`))),
        h('button', { class: 'btn secondary sm', onclick: () => A.startWatching(s.id) }, 'Resume')))));
  }

  if (finished.length) {
    root.append(h('details', { class: 'shelf finished' },
      h('summary', null, h('h2', null, `Finished (${finished.length})`)),
      ...finished.map((s) => h('a', { class: 'queue-row queue-link', href: `#/show/${s.id}` }, poster(s.image, s.name, 'poster sm'),
        h('div', null, h('div', { class: 'queue-name' }, s.name), h('div', { class: 'muted small' }, s.finishedAt ? `Finished ${fmtDate(s.finishedAt)}` : 'Finished'))))));
  }

  if (!all.length) {
    root.append(h('div', { class: 'empty' }, h('p', null, 'No shows yet.'), h('a', { class: 'btn primary', href: '#/add' }, icon('plus'), 'Add a show')));
  }
  return root;
}
