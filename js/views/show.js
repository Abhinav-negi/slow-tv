import * as P from '../planner.js';
import { buildPrompt, parseReply } from '../arcmap.js';
import { h, icon, poster, segmented, sheet, confirm, toast, fmtDate } from '../ui.js';
import { ui } from '../session.js';
import * as A from '../actions.js';

const STATUS_OPTS = [
  { label: 'Watching', value: 'watching' },
  { label: 'Up next', value: 'queued' },
  { label: 'Paused', value: 'paused' },
  { label: 'Finished', value: 'finished' },
];
const SLOT_OPTS = [
  { label: 'Heavy', value: 'heavy', cls: 'slot-heavy' },
  { label: 'Medium', value: 'medium', cls: 'slot-medium' },
  { label: 'Easy', value: 'easy', cls: 'slot-easy' },
];

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

function arcSection(show, rerender) {
  const box = h('section', { class: 'card arc' });
  const add = (...els) => box.append(...els.flat().filter(Boolean));
  add(h('div', { class: 'section-head' }, h('h2', null, icon('spark', 'sm'), ' Story-arc mode'),
    show.arc ? h('span', { class: 'tag arc' }, 'On') : h('span', { class: 'muted small' }, 'Off')));

  if (show.arc && !ui.arcOpen[show.id]) {
    const total = show.episodes.length;
    const mapped = show.episodes.filter((ep) => { const c = show.arc.end?.[P.epKey(ep)]; return c && c !== '?'; }).length;
    add(
      h('p', null, `Claude’s spoiler-free map is guiding the stops for ${mapped} of ${total} episodes${mapped < total ? '. The rest are estimated' : ''}.`),
      show.arc.weight && show.arc.weight !== show.slot
        ? h('p', { class: 'hint' }, `Claude rates this show “${show.arc.weight}”. `, h('button', { class: 'link', onclick: () => A.setSlot(show.id, show.arc.weight) }, `Move to ${show.arc.weight} slot`))
        : null,
      h('p', { class: 'muted small' }, `Imported ${fmtDate(show.arc.importedAt)}.`),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn secondary sm', onclick: () => { ui.arcOpen[show.id] = true; rerender(); } }, 'Redo'),
        h('button', { class: 'btn ghost sm', onclick: () => A.removeArc(show.id) }, 'Turn off')));
    return box;
  }

  if (!ui.arcOpen[show.id]) {
    add(
      h('p', null, 'Get exact stopping points from Claude: where story arcs end, which episodes are cliffhangers, which are easygoing. No spoilers, no API key. It’s just copy and paste.'),
      h('button', { class: 'btn secondary', onclick: () => { ui.arcOpen[show.id] = true; rerender(); } }, 'Set up'));
    return box;
  }

  const prompt = buildPrompt(show);
  const area = h('textarea', {
    class: 'reply', rows: 5, placeholder: 'Paste Claude’s reply here (the code block starting with SLOWTV v1)',
    autocapitalize: 'off', autocomplete: 'off', spellcheck: false,
    oninput: (e) => { ui.arcDraft[show.id] = e.target.value; },
  });
  area.value = ui.arcDraft[show.id] || '';
  const result = h('div', { class: 'arc-result' });

  const doImport = () => {
    const r = parseReply(area.value, show);
    if (!r.ok) { result.replaceChildren(h('p', { class: 'error' }, r.error)); return; }
    A.importArc(show.id, r.arc);
    ui.arcOpen[show.id] = false;
    ui.arcDraft[show.id] = '';
    const s = r.summary;
    toast(`Arc map imported: ${s.matched}/${s.total} episodes${s.unsure ? ` · ${s.unsure} unsure` : ''}`);
    if (r.warnings.length) setTimeout(() => toast(r.warnings.join(' '), { ms: 7000 }), 4600);
  };

  add(
    h('ol', { class: 'steps' },
      h('li', null, h('div', null, h('strong', null, 'Copy the prompt.'), ' It lists every episode so Claude’s numbering matches.'),
        h('div', { class: 'row-actions' },
          h('button', { class: 'btn primary sm', onclick: async () => {
            if (await copyText(prompt)) toast('Prompt copied');
            else {
              sheet((close) => {
                const ta = h('textarea', { class: 'reply tall', readonly: true }, prompt);
                setTimeout(() => { ta.focus(); ta.select(); }, 250);
                return [h('h3', { class: 'sheet-title' }, 'Copy this prompt'), h('p', { class: 'sheet-body' }, 'Select all and copy.'), ta, h('button', { class: 'btn ghost block', onclick: close }, 'Done')];
              });
            }
          } }, icon('copy', 'sm'), 'Copy prompt'),
          h('a', { class: 'btn secondary sm', href: 'https://claude.ai/new', target: '_blank', rel: 'noopener' }, 'Open Claude'))),
      h('li', null, h('div', null, h('strong', null, 'Paste it into Claude,'), ' then copy the code block it replies with. No need to read it: it’s only letters.')),
      h('li', null, h('div', null, h('strong', null, 'Paste the reply here.')),
        h('div', { class: 'row-actions' },
          h('button', { class: 'btn secondary sm', onclick: async () => {
            try {
              const t = await navigator.clipboard.readText();
              if (t) { area.value = t; ui.arcDraft[show.id] = t; doImport(); }
            } catch { area.focus(); toast('Tap the box and paste'); }
          } }, icon('paste', 'sm'), 'Paste reply')),
        area,
        result,
        h('div', { class: 'row-actions' },
          h('button', { class: 'btn primary sm', onclick: doImport }, 'Import'),
          h('button', { class: 'btn ghost sm', onclick: () => { ui.arcOpen[show.id] = false; rerender(); } }, 'Cancel')))),
  );
  return box;
}

function positionSheet(show, i) {
  const ep = show.episodes[i];
  sheet((close) => [
    h('h3', { class: 'sheet-title' }, `${P.epLabel(ep)} · ${ep.name}`),
    h('div', { class: 'sheet-actions' },
      h('button', { class: 'btn primary block', onclick: () => { close(); A.setPosition(show.id, i); } }, `I’ve watched up to ${P.epLabel(ep)}`),
      h('button', { class: 'btn secondary block', onclick: () => { close(); A.setPosition(show.id, i - 1); } }, `${P.epLabel(ep)} is my next episode`),
      h('button', { class: 'btn ghost block', onclick: close }, 'Cancel')),
  ]);
}

function lengthSheet(show) {
  const typical = P.typicalRuntime({ ...show, episodeMinutes: null });
  sheet((close) => {
    const input = h('input', { type: 'number', inputmode: 'numeric', min: 5, max: 180, value: show.episodeMinutes || typical, class: 'num' });
    return [
      h('h3', { class: 'sheet-title' }, 'Typical episode length'),
      h('p', { class: 'sheet-body' }, `TVmaze lists broadcast slot lengths; Slow TV estimates ~${typical} min without ads. Fix it if your streaming version differs. Longer episodes scale with it.`),
      h('label', { class: 'field' }, input, h('span', null, 'minutes')),
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn primary block', onclick: () => { const v = Math.round(Number(input.value)); close(); A.setEpisodeMinutes(show.id, v && v !== typical ? v : null); } }, 'Save'),
        show.episodeMinutes ? h('button', { class: 'btn secondary block', onclick: () => { close(); A.setEpisodeMinutes(show.id, null); } }, 'Use estimate') : null,
        h('button', { class: 'btn ghost block', onclick: close }, 'Cancel')),
    ];
  });
}

export function ShowView({ state, today, params, rerender }) {
  const show = state.shows[params.id];
  const root = h('div', { class: 'view show' });
  root.append(h('header', { class: 'top' },
    h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/lineup')) }, icon('back')),
    h('h1', { class: 'top-title' }, show ? show.name : 'Not found')));
  if (!show) { root.append(h('p', null, 'This show isn’t in your lineup.')); return root; }

  const eps = show.episodes;
  const nextIdx = show.watchedThrough + 1;
  const next = eps[nextIdx];
  const years = [show.premiered?.slice(0, 4), show.ended ? show.endedOn?.slice(0, 4) : 'now'].filter(Boolean).join('–');
  const left = P.remainingMinutes(show);

  root.append(h('section', { class: 'hero' },
    poster(show.image, show.name, 'poster lg'),
    h('div', { class: 'hero-meta' },
      h('div', { class: 'muted small' }, [years, show.network].filter(Boolean).join(' · ')),
      h('div', { class: 'muted small' }, show.genres.join(', ')),
      h('div', { class: 'hero-next' }, next ? h('span', null, 'Next up ', h('strong', { class: 'mono' }, P.epLabel(next))) : h('strong', null, 'All watched')),
      h('div', { class: 'bar' }, h('span', { style: { width: `${(nextIdx / Math.max(1, eps.length)) * 100}%` } })),
      h('div', { class: 'muted small' }, `${nextIdx} of ${eps.length} episodes${left ? ` · ~${P.fmtMinutes(left)} to go` : ''}`))));

  if (P.isResting(show, today)) {
    root.append(h('div', { class: 'banner rest' },
      h('div', { class: 'banner-title' }, icon('moon'), `On a break until ${fmtDate(show.restUntil)}`),
      h('div', null, 'Between seasons, like the original audience had.'),
      h('div', { class: 'banner-actions' }, h('button', { class: 'btn secondary sm', onclick: () => A.skipBreak(show.id) }, 'Skip break'))));
  }

  root.append(h('section', { class: 'group' },
    h('div', { class: 'label' }, 'Status'),
    segmented(STATUS_OPTS, show.status, (v) => A.setStatus(show.id, v), { label: 'Status' }),
    h('div', { class: 'label' }, 'Lineup slot'),
    segmented(SLOT_OPTS, show.slot, (v) => A.setSlot(show.id, v), { label: 'Slot' })));

  const fIdx = P.finaleStartIndex(show);
  const typical = P.typicalRuntime(show);
  root.append(h('section', { class: 'group facts' },
    h('div', { class: 'fact' }, h('span', null, 'Episode length'),
      h('button', { class: 'link', onclick: () => lengthSheet(show) }, `~${show.episodeMinutes || typical} min`, show.episodeMinutes ? ' (yours)' : ' (estimated)')),
    fIdx != null ? h('div', { class: 'fact' }, h('span', null, 'Finale sprint'),
      h('span', { class: 'muted' }, `last ${eps.length - fIdx} episodes${show.arc?.finale ? ' · arc map' : ''}`)) : null,
    h('div', { class: 'fact' }, h('span', null, 'Break length'), h('a', { class: 'link', href: '#/settings' }, state.settings.breakStyle))));

  root.append(arcSection(show, rerender));

  // Episodes: season chips + list (no stop codes shown: they'd be spoilers)
  const seasons = [...new Set(eps.map((e) => e.s))];
  const curSeason = ui.season[show.id] ?? (next ? next.s : seasons[seasons.length - 1]);
  const list = h('section', { class: 'episodes' },
    h('div', { class: 'section-head' }, h('h2', null, 'Episodes'), h('span', { class: 'muted small' }, 'Tap to set your place')),
    h('div', { class: 'chips scroll' }, ...seasons.map((s) => h('button', {
      class: `chip${s === curSeason ? ' on' : ''}`,
      onclick: () => { ui.season[show.id] = s; rerender(); },
    }, `S${s}`))),
    h('ul', { class: 'ep-list' }, ...eps.map((ep, i) => (ep.s !== curSeason ? null : h('li', null,
      h('button', { class: `ep${i <= show.watchedThrough ? ' seen' : ''}${i === nextIdx ? ' next' : ''}`, onclick: () => positionSheet(show, i) },
        h('span', { class: 'ep-num mono' }, `E${ep.e}`),
        h('span', { class: 'ep-name' }, ep.name),
        h('span', { class: 'ep-mark' }, i <= show.watchedThrough ? icon('check', 'sm') : i === nextIdx ? 'next' : ''))))).filter(Boolean)),
    show.watchedThrough >= 0 ? h('button', { class: 'btn ghost sm', onclick: () => A.setPosition(show.id, -1) }, 'Reset to not started') : null);
  root.append(list);

  root.append(h('section', { class: 'group danger' },
    h('button', { class: 'btn secondary', onclick: async (e) => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Refreshing…';
      try {
        const added = await A.refreshEpisodes(show.id);
        toast(added > 0 ? `${added} new episode${added > 1 ? 's' : ''} added` : 'Episode list is up to date');
      } catch (err) { toast(`Couldn’t refresh: ${err.message}`); btn.disabled = false; btn.textContent = 'Refresh episode list'; }
    } }, 'Refresh episode list'),
    h('button', { class: 'btn danger-ghost', onclick: async () => {
      if (await confirm(`Remove ${show.name}?`, 'Your place in this show will be forgotten.', 'Remove', 'danger')) {
        A.removeShow(show.id); location.hash = '#/lineup';
      }
    } }, 'Remove show')));
  return root;
}
