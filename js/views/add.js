import * as P from '../planner.js';
import { searchShows, fetchShow } from '../tvmaze.js';
import { h, icon, poster, segmented, SLOT_NAMES } from '../ui.js';
import { ui } from '../session.js';
import * as A from '../actions.js';

let timer = null;
let seq = 0;

function resultRow(s, state, onPick) {
  const have = state.shows[s.id];
  const year = s.premiered?.slice(0, 4);
  return h('button', { class: 'result', onclick: () => (have ? (location.hash = `#/show/${s.id}`) : onPick(s)) },
    poster(s.image, s.name, 'poster sm'),
    h('div', { class: 'result-meta' },
      h('div', { class: 'result-name' }, s.name),
      h('div', { class: 'muted small' }, [year, s.network, s.tvStatus === 'Ended' ? 'Ended' : s.tvStatus].filter(Boolean).join(' · ')),
      have ? h('div', { class: 'tag arc' }, 'In your lineup') : null));
}

function configPanel(state, rerender) {
  const p = ui.add.picked;
  if (p.loading) return h('div', { class: 'card' }, h('p', null, `Loading ${p.show.name}…`));
  if (p.error) return h('div', { class: 'card' }, h('p', { class: 'error' }, p.error), h('button', { class: 'btn ghost', onclick: () => { ui.add.picked = null; rerender(); } }, 'Back'));
  const data = p.data;
  const eps = data.episodes;
  if (!eps.length) return h('div', { class: 'card' }, h('p', null, 'TVmaze has no episodes listed for this show yet.'), h('button', { class: 'btn ghost', onclick: () => { ui.add.picked = null; rerender(); } }, 'Back'));
  const seasons = [...new Set(eps.map((e) => e.s))];
  p.slot = p.slot || P.suggestSlot(data.genres);
  p.started = p.started ?? false;
  p.season = p.season ?? seasons[0];
  p.through = p.through ?? eps.findIndex((e) => e.s === p.season);

  const seasonSel = h('select', { class: 'select', onchange: (e) => { p.season = Number(e.target.value); p.through = eps.findIndex((x) => x.s === p.season); rerender(); } },
    ...seasons.map((s) => h('option', { value: s, selected: s === p.season }, `Season ${s}`)));
  const epSel = h('select', { class: 'select', onchange: (e) => { p.through = Number(e.target.value); } },
    ...eps.map((ep, i) => (ep.s === p.season ? h('option', { value: i, selected: i === p.through }, `E${ep.e} · ${ep.name}`) : null)).filter(Boolean));

  const room = P.hasRoom(state, p.slot);
  const { usage } = P.slotUsage(state);
  const add = (wantWatch) => A.addShow(data, { watchedThrough: p.started ? p.through : -1, slot: p.slot, wantWatch }).then((ok) => {
    if (ok) { ui.add = { query: '', results: null, picked: null }; location.hash = `#/show/${data.id}`; }
  });
  const total = P.minutesBetween(data, 0, eps.length - 1);

  return h('div', { class: 'card config' },
    h('div', { class: 'rec-head' }, poster(data.image, data.name),
      h('div', { class: 'rec-meta' },
        h('div', { class: 'rec-name' }, data.name),
        h('div', { class: 'muted small' }, [data.premiered?.slice(0, 4), data.network].filter(Boolean).join(' · ')),
        h('div', { class: 'muted small' }, `${eps.length} episodes · ${seasons.length} season${seasons.length > 1 ? 's' : ''} · ~${P.fmtMinutes(total)} total`))),
    h('div', { class: 'label' }, 'Where are you?'),
    segmented([{ label: 'Not started', value: false }, { label: 'Started already', value: true }], p.started, (v) => { p.started = v; rerender(); }),
    p.started ? h('div', { class: 'pickers' }, h('div', { class: 'muted small' }, 'Last episode I watched'), seasonSel, epSel) : null,
    h('div', { class: 'label' }, 'Lineup slot'),
    segmented([{ label: 'Heavy', value: 'heavy', cls: 'slot-heavy' }, { label: 'Medium', value: 'medium', cls: 'slot-medium' }, { label: 'Easy', value: 'easy', cls: 'slot-easy' }], p.slot, (v) => { p.slot = v; rerender(); }),
    h('p', { class: 'hint' }, data.genres.length ? `Suggested from genres: ${data.genres.join(', ')}. Your call.` : 'Pick how demanding this show feels.'),
    h('div', { class: 'sheet-actions' },
      room
        ? h('button', { class: 'btn primary block', onclick: () => add(true) }, 'Start watching')
        : h('p', { class: 'hint' }, `${SLOT_NAMES[p.slot]} slot is taken by ${usage[p.slot].map((s) => s.name).join(', ')}.`),
      h('button', { class: `btn ${room ? 'secondary' : 'primary'} block`, onclick: () => add(false) }, 'Add to Up next'),
      !room ? h('button', { class: 'btn secondary block', onclick: () => add(true) }, 'Start now…') : null,
      h('button', { class: 'btn ghost block', onclick: () => { ui.add.picked = null; rerender(); } }, 'Back to search')));
}

export function AddView({ state, rerender }) {
  const st = ui.add;
  const root = h('div', { class: 'view add' },
    h('header', { class: 'top' },
      h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/watch')) }, icon('back')),
      h('h1', { class: 'top-title' }, 'Add a show')));

  if (st.picked) { root.append(configPanel(state, rerender)); return root; }

  const results = h('div', { class: 'results' });
  const renderResults = () => {
    if (st.loading) results.replaceChildren(h('p', { class: 'muted' }, 'Searching…'));
    else if (st.error) results.replaceChildren(h('p', { class: 'error' }, st.error));
    else if (st.results && !st.results.length) results.replaceChildren(h('p', { class: 'muted' }, 'No shows found.'));
    else if (st.results) results.replaceChildren(...st.results.map((s) => resultRow(s, state, pick)));
    else results.replaceChildren(h('p', { class: 'muted small' }, 'Show data comes from TVmaze.'));
  };
  const pick = async (s) => {
    st.picked = { show: s, loading: true };
    rerender();
    try {
      const data = await fetchShow(s.id);
      if (st.picked?.show.id !== s.id) return;
      st.picked = { show: s, data };
    } catch (e) {
      st.picked = { show: s, error: navigator.onLine === false ? 'You’re offline. Connect to add shows.' : `Couldn’t load the show: ${e.message}` };
    }
    rerender();
  };
  const run = async (q) => {
    const my = ++seq;
    if (!q.trim()) { st.results = null; st.loading = false; st.error = null; renderResults(); return; }
    st.loading = true; st.error = null; renderResults();
    try {
      const r = await searchShows(q.trim());
      if (my !== seq) return;
      st.results = r; st.loading = false;
    } catch (e) {
      if (my !== seq) return;
      st.loading = false;
      st.error = navigator.onLine === false ? 'You’re offline. Connect to search.' : `Search failed: ${e.message}`;
    }
    renderResults();
  };

  const input = h('input', {
    class: 'search', type: 'search', placeholder: 'Search shows (e.g. Supernatural)', value: st.query,
    autocomplete: 'off', autocorrect: 'off', enterkeyhint: 'search', 'aria-label': 'Search shows',
    oninput: (e) => { st.query = e.target.value; clearTimeout(timer); timer = setTimeout(() => run(st.query), 350); },
    onkeydown: (e) => { if (e.key === 'Enter') { clearTimeout(timer); run(st.query); e.target.blur(); } },
  });
  root.append(h('label', { class: 'search-wrap' }, icon('search', 'sm'), input), results);
  renderResults();
  if (!st.query) setTimeout(() => input.focus(), 50);
  return root;
}
