// App state: one versioned object in localStorage, with a single-step undo.
const KEY = 'slowtv.state.v1';
export const VERSION = 1;

export function defaultState() {
  return {
    v: VERSION,
    settings: { weeklyBudgetMin: 300, breakStyle: 'natural', slots: { heavy: 1, medium: 1, easy: 1 } },
    shows: {},
    log: [],
  };
}

export function migrate(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object' || !raw.shows) return base;
  return {
    ...base,
    ...raw,
    v: VERSION,
    settings: { ...base.settings, ...(raw.settings || {}), slots: { ...base.settings.slots, ...(raw.settings?.slots || {}) } },
    shows: raw.shows || {},
    log: Array.isArray(raw.log) ? raw.log : [],
  };
}

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? migrate(JSON.parse(raw)) : defaultState();
  } catch {
    return defaultState();
  }
}

const listeners = new Set();
let state = read();
let undoSnapshot = null;
let undoLabel = null;
let saveOk = true;

export const getState = () => state;
export const canUndo = () => undoSnapshot != null;
export const lastSaveOk = () => saveOk;
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveOk = true; } catch { saveOk = false; }
}
function emit() { listeners.forEach((fn) => fn(state)); }

// Mutate state through a function. `undoable` keeps a snapshot for one-step undo.
export function update(mutator, { undoable = false, label = null } = {}) {
  if (undoable) { undoSnapshot = JSON.stringify(state); undoLabel = label; }
  const draft = JSON.parse(JSON.stringify(state));
  mutator(draft);
  state = draft;
  persist();
  emit();
}

export function undo() {
  if (!undoSnapshot) return null;
  state = migrate(JSON.parse(undoSnapshot));
  const label = undoLabel;
  undoSnapshot = null; undoLabel = null;
  persist();
  emit();
  return label;
}

export function replaceAll(next) {
  undoSnapshot = JSON.stringify(state); undoLabel = 'import';
  state = migrate(next);
  persist();
  emit();
}

export function resetAll() {
  undoSnapshot = JSON.stringify(state); undoLabel = 'reset';
  state = defaultState();
  persist();
  emit();
}

export function exportJSON() {
  return JSON.stringify({ app: 'slow-tv', exportedAt: new Date().toISOString(), ...state });
}

export function parseBackup(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || !data.shows || typeof data.shows !== 'object') {
    throw new Error('This file isn’t a Slow TV backup.');
  }
  delete data.app; delete data.exportedAt;
  return migrate(data);
}

// Ask the browser not to evict our storage (best effort; iOS home-screen apps are already persistent).
export function requestPersistence() {
  try { navigator.storage?.persist?.(); } catch { /* ignore */ }
}
