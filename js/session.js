// Per-device UI state that isn't part of the backup (last chosen time, meal toggle, drafts).
const PREF_KEY = 'slowtv.prefs.v1';

function readPrefs() {
  try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; }
}
const prefs = readPrefs();

export const ui = {
  minutes: prefs.minutes || 45,
  meal: !!prefs.meal,
  lastDone: null,     // { showId, result } after marking a chunk watched
  focusId: null,      // show chosen from the alternatives / "keep going"
  focusMinutes: null, // minutes for the focused show's chunk (keep going)
  add: { query: '', results: null, loading: false, error: null, picked: null },
  arcDraft: {},       // showId -> pasted reply text
  arcOpen: {},        // showId -> setup panel expanded
  season: {},         // showId -> season shown in the episode list
};

export function savePrefs() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ minutes: ui.minutes, meal: ui.meal })); } catch { /* ignore */ }
}
