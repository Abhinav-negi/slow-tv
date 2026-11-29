// State-changing actions shared by the views.
import * as store from './store.js';
import * as P from './planner.js';
import { fetchShow } from './tvmaze.js';
import { ui } from './session.js';
import { toast, choose, SLOT_NAMES } from './ui.js';

const today = () => P.todayISO();
// Re-render after changing session-only UI state (store updates re-render on their own).
const refresh = () => window.dispatchEvent(new Event('rerender'));

function rangeLabel(show, from, to) {
  const a = show.episodes[from], b = show.episodes[to];
  if (from === to) return P.epLabel(a);
  return a.s === b.s ? `${P.epLabel(a)}–E${b.e}` : `${P.epLabel(a)}–${P.epLabel(b)}`;
}

export function markWatched(showId, through) {
  let result = null, label = '';
  store.update((st) => {
    const show = st.shows[showId];
    if (!show) return;
    label = rangeLabel(show, show.watchedThrough + 1, Math.min(through, show.episodes.length - 1));
    result = P.applyWatched(show, st.log, { through, today: today(), style: st.settings.breakStyle });
    st.log = P.pruneLog(st.log, today());
  }, { undoable: true, label: 'watch' });
  if (!result) return;
  ui.lastDone = { showId, result };
  ui.focusId = null; ui.focusMinutes = null;
  refresh();
  const name = store.getState().shows[showId]?.name || '';
  toast(result.finished ? `You finished ${name}.` : `${name}: ${label} watched`, {
    action: 'Undo',
    onAction: () => { ui.lastDone = null; store.undo(); toast('Undone'); },
  });
}

export function skipBreak(showId) {
  if (ui.lastDone?.showId === showId) ui.lastDone = null;
  store.update((st) => { if (st.shows[showId]) st.shows[showId].restUntil = null; }, { undoable: true });
  toast('Break skipped', { action: 'Undo', onAction: () => store.undo() });
}

export function setPosition(showId, watchedThrough) {
  store.update((st) => {
    const s = st.shows[showId];
    if (!s) return;
    s.watchedThrough = Math.max(-1, Math.min(watchedThrough, s.episodes.length - 1));
    s.restUntil = null;
    if (P.isFinished(s)) { s.status = 'finished'; s.finishedAt = s.finishedAt || today(); }
    else if (s.status === 'finished') s.status = 'paused';
  }, { undoable: true });
  const s = store.getState().shows[showId];
  toast(s.watchedThrough < 0 ? 'Set to not started' : `Watched up to ${P.epLabel(s.episodes[s.watchedThrough])}`, {
    action: 'Undo', onAction: () => store.undo(),
  });
}

// Ask what to do when a slot is full. Resolves to 'start' | 'queue' | 'swap:<id>' | null.
async function resolveFullSlot(st, slot, name) {
  const { usage } = P.slotUsage(st);
  const current = usage[slot];
  const options = [{ label: 'Add to Up next', value: 'queue', kind: 'primary' }];
  for (const c of current) options.push({ label: `Swap: pause ${c.name}`, value: `swap:${c.id}` });
  options.push({ label: 'Start anyway', value: 'start' });
  return choose({
    title: `${SLOT_NAMES[slot]} slot is full`,
    body: `${current.map((c) => c.name).join(', ')} ${current.length > 1 ? 'are' : 'is'} in the ${SLOT_NAMES[slot].toLowerCase()} slot. ${name} can wait in Up next, swap in, or run alongside.`,
    options,
  });
}

export async function startWatching(showId) {
  const st = store.getState();
  const show = st.shows[showId];
  if (!show) return;
  let decision = 'start';
  if (!P.hasRoom(st, show.slot)) decision = await resolveFullSlot(st, show.slot, show.name);
  if (!decision) return;
  store.update((d) => {
    const s = d.shows[showId];
    if (decision === 'queue') { s.status = 'queued'; s.queueOrder = Date.now(); return; }
    if (decision.startsWith('swap:')) {
      const other = d.shows[decision.slice(5)];
      if (other) { other.status = 'paused'; other.pausedAt = today(); }
    }
    s.status = 'watching';
    s.startedAt = s.startedAt || today();
    s.pausedAt = null;
  }, { undoable: true });
  toast(decision === 'queue' ? `${show.name} added to Up next` : `${show.name} is in your lineup`, { action: 'Undo', onAction: () => store.undo() });
}

export function setStatus(showId, status) {
  if (status === 'watching') return startWatching(showId);
  store.update((st) => {
    const s = st.shows[showId];
    s.status = status;
    if (status === 'paused') s.pausedAt = today();
    if (status === 'queued') s.queueOrder = Date.now();
    if (status === 'finished') { s.finishedAt = today(); s.restUntil = null; }
  }, { undoable: true });
  const name = store.getState().shows[showId].name;
  const msg = { paused: `${name} paused. Your place is saved`, queued: `${name} moved to Up next`, finished: `${name} marked finished` }[status];
  toast(msg, { action: 'Undo', onAction: () => store.undo() });
}

export function setSlot(showId, slot) {
  store.update((st) => { st.shows[showId].slot = slot; });
}

export function setEpisodeMinutes(showId, minutes) {
  store.update((st) => { st.shows[showId].episodeMinutes = minutes || null; });
}

export async function addShow(data, { watchedThrough = -1, slot, wantWatch = true }) {
  const st = store.getState();
  let decision = wantWatch ? 'start' : 'queue';
  if (wantWatch && !P.hasRoom(st, slot)) decision = await resolveFullSlot(st, slot, data.name);
  if (!decision) return false;
  store.update((d) => {
    if (decision.startsWith('swap:')) {
      const other = d.shows[decision.slice(5)];
      if (other) { other.status = 'paused'; other.pausedAt = today(); }
    }
    const status = decision === 'queue' ? 'queued' : 'watching';
    d.shows[data.id] = {
      ...data,
      slot,
      status,
      watchedThrough,
      restUntil: null,
      arc: null,
      addedAt: today(),
      startedAt: status === 'watching' ? today() : null,
      lastWatchedAt: null,
      queueOrder: Date.now(),
    };
  }, { undoable: true });
  toast(decision === 'queue' ? `${data.name} added to Up next` : `${data.name} added to your lineup`);
  return true;
}

export function removeShow(showId) {
  const name = store.getState().shows[showId]?.name;
  store.update((st) => { delete st.shows[showId]; st.log = st.log.filter((l) => String(l.showId) !== String(showId)); }, { undoable: true });
  toast(`${name} removed`, { action: 'Undo', onAction: () => store.undo() });
}

export function importArc(showId, arc) {
  store.update((st) => {
    st.shows[showId].arc = { ...arc, importedAt: today() };
  }, { undoable: true });
}

export function removeArc(showId) {
  store.update((st) => { st.shows[showId].arc = null; }, { undoable: true });
  toast('Story-arc mode turned off', { action: 'Undo', onAction: () => store.undo() });
}

// Re-fetch the episode list (new episodes, corrected data) while keeping your place.
export async function refreshEpisodes(showId) {
  const old = store.getState().shows[showId];
  const fresh = await fetchShow(old.id);
  const lastKey = old.watchedThrough >= 0 ? P.epKey(old.episodes[old.watchedThrough]) : null;
  const newIdx = lastKey ? fresh.episodes.findIndex((ep) => P.epKey(ep) === lastKey) : -1;
  const added = fresh.episodes.length - old.episodes.length;
  store.update((st) => {
    const s = st.shows[showId];
    Object.assign(s, { ...fresh, watchedThrough: lastKey ? (newIdx >= 0 ? newIdx : s.watchedThrough) : -1 });
    if (s.status === 'finished' && !P.isFinished(s)) s.status = 'paused';
  });
  return added;
}
