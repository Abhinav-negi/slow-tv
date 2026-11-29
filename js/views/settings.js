import * as store from '../store.js';
import * as P from '../planner.js';
import { h, segmented, toast, confirm } from '../ui.js';

const BREAKS = [
  { label: 'Short', value: 'short' },
  { label: 'Natural', value: 'natural' },
  { label: 'Long', value: 'long' },
];

function stepper(value, { min, max, step, fmt, onChange, label }) {
  return h('div', { class: 'stepper', role: 'group', 'aria-label': label },
    h('button', { class: 'step-btn', 'aria-label': `Less ${label}`, disabled: value <= min, onclick: () => onChange(Math.max(min, value - step)) }, '−'),
    h('span', { class: 'step-val' }, fmt(value)),
    h('button', { class: 'step-btn', 'aria-label': `More ${label}`, disabled: value >= max, onclick: () => onChange(Math.min(max, value + step)) }, '+'));
}

async function exportBackup() {
  const json = store.exportJSON();
  const name = `slow-tv-backup-${P.todayISO()}.json`;
  try {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Slow TV backup' }); return; }
  } catch (e) { if (e?.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function importBackup() {
  const input = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' } });
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    input.remove();
    if (!f) return;
    try {
      const data = store.parseBackup(await f.text());
      const n = Object.keys(data.shows).length;
      if (await confirm('Restore this backup?', `It has ${n} show${n === 1 ? '' : 's'}. Your current data on this device will be replaced.`, 'Restore')) {
        store.replaceAll(data);
        toast('Backup restored', { action: 'Undo', onAction: () => store.undo() });
      }
    } catch (e) {
      toast(e instanceof SyntaxError ? 'That file isn’t valid JSON.' : e.message);
    }
  });
  document.body.append(input);
  input.click();
}

export function SettingsView({ state }) {
  const s = state.settings;
  const set = (fn) => store.update((st) => fn(st.settings));
  const example = { short: 12, natural: 25, long: 45 }[s.breakStyle];

  return h('div', { class: 'view settings' },
    h('header', { class: 'top' }, h('h1', null, 'Settings')),

    h('section', { class: 'group' },
      h('div', { class: 'label' }, 'Weekly series budget'),
      stepper(s.weeklyBudgetMin, { min: 60, max: 1800, step: 30, fmt: P.fmtMinutes, label: 'budget', onChange: (v) => set((x) => { x.weeklyBudgetMin = v; }) }),
      h('p', { class: 'hint' }, 'Shared between your active shows. Movies and finale sprints don’t count. Going over is allowed: Slow TV only tells you.')),

    h('section', { class: 'group' },
      h('div', { class: 'label' }, 'Season breaks'),
      segmented(BREAKS, s.breakStyle, (v) => set((x) => { x.breakStyle = v; }), { label: 'Break length' }),
      h('p', { class: 'hint' }, `Where the original audience waited (summer hiatus, winter break), the show rests. Supernatural’s 5-month wait after Season 1 becomes ${example} days. Other shows fill the gap, and you can always skip a break.`)),

    h('section', { class: 'group' },
      h('div', { class: 'label' }, 'Lineup slots'),
      ...['heavy', 'medium', 'easy'].map((k) => h('div', { class: 'fact' },
        h('span', { class: `slot-label slot-${k}` }, h('span', { class: 'dot' }), k[0].toUpperCase() + k.slice(1)),
        stepper(s.slots[k], { min: 0, max: 3, step: 1, fmt: String, label: `${k} slots`, onChange: (v) => set((x) => { x.slots[k] = v; }) }))),
      h('p', { class: 'hint' }, 'How many shows of each weight can run at once. The default is one heavy, one medium and one easy.')),

    h('section', { class: 'group' },
      h('div', { class: 'label' }, 'Backup'),
      h('p', { class: 'hint' }, 'Everything is stored on this device only. Export a backup now and then (to Files or iCloud Drive) so you never lose your place.'),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn secondary', onclick: exportBackup }, 'Export backup'),
        h('button', { class: 'btn secondary', onclick: importBackup }, 'Import backup')),
      !store.lastSaveOk() ? h('p', { class: 'error' }, 'Saving failed on this device. Export a backup.') : null),

    h('section', { class: 'group danger' },
      h('button', { class: 'btn danger-ghost', onclick: async () => {
        if (await confirm('Erase everything?', 'All shows and progress on this device will be deleted. Export a backup first if unsure.', 'Erase', 'danger')) {
          store.resetAll(); toast('All data erased', { action: 'Undo', onAction: () => store.undo() });
        }
      } }, 'Erase all data')),

    h('p', { class: 'footer muted small' }, 'Slow TV · show data from ', h('a', { href: 'https://www.tvmaze.com', target: '_blank', rel: 'noopener' }, 'TVmaze'), ' (CC BY-SA).'));
}
