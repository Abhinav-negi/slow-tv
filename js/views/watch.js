import * as P from '../planner.js';
import { h, icon, poster, slotPill, fmtDate, sheet } from '../ui.js';
import { ui, savePrefs } from '../session.js';
import * as A from '../actions.js';

const TIME_CHOICES = [
  { label: '20m', value: 20 },
  { label: '45m', value: 45 },
  { label: '1.5h', value: 90 },
  { label: '2h+', value: 150 },
];

function chunkTitle(show, c) {
  const a = show.episodes[c.start], b = show.episodes[c.end];
  if (c.start === c.end) return `Season ${a.s} · Episode ${a.e}`;
  if (a.s === b.s) return `Season ${a.s} · Episodes ${a.e}–${b.e}`;
  return `${P.epLabel(a)} → ${P.epLabel(b)}`;
}

function stopLine(show, c, style) {
  const lines = [];
  if (c.over) {
    lines.push(h('div', { class: 'stop warn' }, icon('warn'), h('span', null, `Needs ${P.fmtMinutes(c.minutes)} to reach a good stop`)));
  } else {
    lines.push(h('div', { class: `stop q-${c.quality}` }, icon('stop'),
      h('span', null, P.QUALITY_TEXT[c.quality], c.src === 'guess' && !show.arc ? h('span', { class: 'est' }, ' · estimated') : null)));
  }
  if (c.hasLinked) lines.push(h('div', { class: 'stop note' }, icon('link'), h('span', null, 'Linked episodes. Watch them together')));
  const br = P.breakAfter(show, c.end, style);
  if (br && P.stopQuality(show, c.end) !== 'C') {
    lines.push(h('div', { class: 'stop note' }, icon('moon'),
      h('span', null, `${br.seasonEnd ? 'Season ends' : 'Mid-season break'} here. Rest ~${br.days} days after`)));
  }
  return lines;
}

function recCard(item, state, { primary = true } = {}) {
  const { show, chunk } = item;
  const style = state.settings.breakStyle;
  return h('article', { class: `card rec${primary ? ' primary' : ''}` },
    h('a', { class: 'rec-head', href: `#/show/${show.id}` },
      poster(show.image, show.name),
      h('div', { class: 'rec-meta' },
        h('div', { class: 'rec-name' }, show.name),
        h('div', { class: 'rec-chunk' }, chunkTitle(show, chunk)),
        h('div', { class: 'rec-sub' },
          `${chunk.episodes} episode${chunk.episodes > 1 ? 's' : ''} · ~${P.fmtMinutes(chunk.minutes)}`, ' ', slotPill(show.slot)),
      ),
    ),
    h('div', { class: 'rec-stops' }, stopLine(show, chunk, style)),
    h('div', { class: 'rec-actions' },
      h('button', { class: 'btn primary', onclick: () => A.markWatched(show.id, chunk.end) }, icon('check'), 'Watched'),
      chunk.episodes > 1 ? h('button', { class: 'btn secondary', onclick: () => partialSheet(show, chunk) }, 'Only some') : null,
    ),
  );
}

function partialSheet(show, chunk) {
  sheet((close) => [
    h('h3', { class: 'sheet-title' }, 'Which was the last one you finished?'),
    h('div', { class: 'sheet-list' },
      ...Array.from({ length: chunk.end - chunk.start + 1 }, (_, n) => {
        const i = chunk.start + n, ep = show.episodes[i];
        return h('button', { class: 'list-btn', onclick: () => { close(); A.markWatched(show.id, i); } },
          h('span', { class: 'mono' }, P.epLabel(ep)), h('span', { class: 'muted' }, ` ~${P.fmtMinutes(P.runtimeOf(show, i))}`));
      })),
    h('button', { class: 'btn ghost block', onclick: close }, 'Cancel'),
  ]);
}

function altRow(item) {
  const { show, chunk } = item;
  return h('button', { class: 'alt', onclick: () => { ui.focusId = show.id; ui.focusMinutes = null; window.dispatchEvent(new Event('rerender')); } },
    poster(show.image, show.name, 'poster sm'),
    h('div', { class: 'alt-meta' },
      h('div', { class: 'alt-name' }, show.name),
      h('div', { class: 'alt-sub' }, `${P.epLabel(show.episodes[chunk.start])}${chunk.end > chunk.start ? `–E${show.episodes[chunk.end].e}` : ''} · ~${P.fmtMinutes(chunk.minutes)}${chunk.over ? ' · runs long' : ''}`),
    ),
    slotPill(show.slot));
}

function afterDoneBanner(state, today) {
  const d = ui.lastDone;
  if (!d) return null;
  const show = state.shows[d.showId];
  if (!show) return null;
  const r = d.result;
  if (r.finished) {
    const days = show.startedAt ? P.daysBetween(show.startedAt, today) : null;
    const next = P.readyToStart(state).find((s) => s.slot === show.slot);
    return h('div', { class: 'banner done' },
      h('div', { class: 'banner-title' }, `That’s the end of ${show.name}.`),
      h('div', null, days ? `A ${P.fmtGap(Math.max(days, 1))} journey, taken slowly. ` : '', next ? `${next.name} is next in the ${show.slot} slot.` : 'The slot is free for something new.'),
      next ? h('div', { class: 'banner-actions' }, h('button', { class: 'btn primary sm', onclick: () => { ui.lastDone = null; A.startWatching(next.id); } }, `Start ${next.name}`)) : null);
  }
  if (r.rest) {
    return h('div', { class: 'banner rest' },
      h('div', { class: 'banner-title' }, icon('moon'), `${show.name} is on a break`),
      h('div', null, `${r.rest.fromYear ? `In ${r.rest.fromYear}, viewers` : 'The original audience'} waited ${P.fmtGap(r.rest.originalDays)} here. Your break: ${r.rest.days} days, until ${fmtDate(r.rest.until)}.`),
      h('div', { class: 'banner-actions' },
        h('button', { class: 'btn ghost sm', onclick: () => { ui.lastDone = null; window.dispatchEvent(new Event('rerender')); } }, 'OK'),
        h('button', { class: 'btn secondary sm', onclick: () => A.skipBreak(show.id) }, 'Skip break')));
  }
  if (show.status !== 'watching') return null;
  const next = P.nextSafeStop(show, { style: state.settings.breakStyle });
  if (!next) return null;
  const left = state.settings.weeklyBudgetMin - P.minutesThisWeek(state.log, today);
  return h('div', { class: 'banner nudge' },
    h('div', { class: 'banner-title' }, icon('stop'), 'Good place to stop.'),
    h('div', null, `If you keep going, the next good stop is ${next.episodes} episode${next.episodes > 1 ? 's' : ''} away (~${P.fmtMinutes(next.minutes)}). `,
      left > 0 ? `${P.fmtMinutes(left)} left in this week’s budget.` : 'You’re past this week’s budget. That’s fine, just so you know.'),
    h('div', { class: 'banner-actions' },
      h('button', { class: 'btn ghost sm', onclick: () => { ui.lastDone = null; window.dispatchEvent(new Event('rerender')); } }, 'I’m done'),
      h('button', { class: 'btn secondary sm', onclick: () => { ui.focusId = show.id; ui.focusMinutes = next.minutes; ui.lastDone = null; window.dispatchEvent(new Event('rerender')); } }, 'Keep going')));
}

function sprintCard(sp, state) {
  const { show, chunk } = sp;
  return h('article', { class: 'card sprint' },
    h('div', { class: 'sprint-flag' }, icon('flag'), 'Finale sprint unlocked'),
    h('a', { class: 'rec-head', href: `#/show/${show.id}` },
      poster(show.image, show.name),
      h('div', { class: 'rec-meta' },
        h('div', { class: 'rec-name' }, show.name),
        h('div', { class: 'rec-chunk' }, `${sp.remainingEpisodes} episode${sp.remainingEpisodes > 1 ? 's' : ''} left · ~${P.fmtMinutes(sp.remainingMinutes)}`),
        h('div', { class: 'rec-sub' }, 'Outside your weekly budget. Pick a free evening and sprint to the end.'))),
    chunk ? h('div', { class: 'rec-stops' }, h('div', { class: 'stop' }, icon('play'), h('span', null, `Tonight: ${chunkTitle(show, chunk)} (~${P.fmtMinutes(chunk.minutes)})`))) : null,
    h('div', { class: 'rec-actions' },
      chunk ? h('button', { class: 'btn primary', onclick: () => A.markWatched(show.id, chunk.end) }, icon('check'), 'Watched') : null,
      h('button', { class: 'btn secondary', onclick: () => A.markWatched(show.id, show.episodes.length - 1) }, 'Watched it all')),
  );
}

function weekSection(state, plan, today) {
  const budget = plan.budget;
  const pct = Math.min(100, (plan.usedWeek / budget) * 100);
  const over = plan.usedWeek > budget;
  const watching = Object.values(state.shows).filter((s) => s.status === 'watching');
  return h('section', { class: 'week' },
    h('div', { class: 'section-head' }, h('h2', null, 'This week'), h('span', { class: `muted${over ? ' over' : ''}` }, `${P.fmtMinutes(plan.usedWeek)} of ${P.fmtMinutes(budget)}`)),
    h('div', { class: `bar${over ? ' over' : ''}`, role: 'progressbar', 'aria-valuenow': Math.round(pct), 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('span', { style: { width: `${pct}%` } })),
    over ? h('p', { class: 'hint' }, 'Past your budget. Nothing’s locked. Maybe a good week for a movie instead.') : null,
    h('ul', { class: 'week-list' }, ...watching.map((s) => {
      let status;
      if (P.isResting(s, today)) status = h('span', null, icon('moon', 'sm'), ` On a break until ${fmtDate(s.restUntil)}`);
      else if (P.inFinale(s)) status = h('span', null, icon('flag', 'sm'), ' Finale sprint');
      else {
        const used = P.minutesThisWeek(state.log, today, s.id);
        status = h('span', null, `${P.fmtMinutes(used)} of ~${P.fmtMinutes(plan.share)} share`);
      }
      const next = s.episodes[s.watchedThrough + 1];
      return h('li', null, h('a', { href: `#/show/${s.id}` },
        h('span', { class: 'week-name' }, s.name),
        h('span', { class: 'week-next mono' }, next ? P.epLabel(next) : '·'),
        h('span', { class: 'week-status muted' }, status)));
    })),
  );
}

export function WatchView({ state, today, rerender }) {
  const shows = Object.values(state.shows);
  const root = h('div', { class: 'view watch' });
  root.append(h('header', { class: 'top' }, h('h1', null, 'Watch now'),
    h('a', { class: 'icon-btn', href: '#/add', 'aria-label': 'Add a show' }, icon('plus'))));

  if (!shows.length) {
    root.append(h('div', { class: 'empty' },
      h('div', { class: 'empty-art' }, icon('play', 'xl')),
      h('h2', null, 'Watch slowly. Stop at the good parts.'),
      h('p', null, 'Add the shows you’re watching. Slow TV paces them side by side, stops at story breaks instead of cliffhangers, and keeps it to about 5 hours a week.'),
      h('a', { class: 'btn primary', href: '#/add' }, icon('plus'), 'Add a show')));
    return root;
  }

  const controls = h('div', { class: 'controls' },
    h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Time available' },
      ...TIME_CHOICES.map((t) => h('button', {
        class: `chip${ui.minutes === t.value ? ' on' : ''}`, role: 'radio', 'aria-checked': String(ui.minutes === t.value),
        onclick: () => { ui.minutes = t.value; ui.focusMinutes = null; savePrefs(); rerender(); },
      }, t.label))),
    h('button', {
      class: `chip meal${ui.meal ? ' on' : ''}`, 'aria-pressed': String(ui.meal),
      onclick: () => { ui.meal = !ui.meal; savePrefs(); rerender(); },
    }, icon('meal', 'sm'), 'Eating'));
  root.append(controls);

  const plan = P.planWatchNow(state, today, ui.minutes, { meal: ui.meal });
  const banner = afterDoneBanner(state, today);
  if (banner) root.append(banner);

  for (const r of plan.ready) {
    root.append(h('div', { class: 'banner ready' },
      h('div', null, `The ${r.slot} slot is free. Start `, h('strong', null, r.name), '?'),
      h('div', { class: 'banner-actions' }, h('button', { class: 'btn secondary sm', onclick: () => A.startWatching(r.id) }, 'Start'))));
  }

  plan.sprints.forEach((sp) => root.append(sprintCard(sp, state)));

  // Main recommendation (or the show picked from the alternatives / "keep going").
  let items = plan.items;
  if (ui.focusId != null) {
    const show = state.shows[ui.focusId];
    if (show && show.status === 'watching' && !P.isFinished(show)) {
      const chunk = P.buildChunk(show, ui.focusMinutes || ui.minutes, { style: state.settings.breakStyle, sprint: P.inFinale(show) });
      if (chunk) items = [{ show, chunk }, ...items.filter((x) => x.show.id !== show.id)];
    }
  }

  if (items.length) {
    root.append(recCard(items[0], state));
    if (ui.meal && !['easy'].includes(items[0].show.slot) && !Object.values(state.shows).some((s) => s.slot === 'easy' && s.status === 'watching')) {
      root.append(h('p', { class: 'hint' }, 'Nothing in your Easy slot yet. A light show makes meal-time watching easier.'));
    }
    const alts = items.slice(1, 3);
    if (alts.length) root.append(h('section', { class: 'alts' }, h('h2', { class: 'small-head' }, 'Or'), ...alts.map(altRow)));
  } else if (!plan.sprints.length) {
    const resting = plan.resting.length;
    root.append(h('div', { class: 'card calm' },
      icon(resting ? 'moon' : 'film', 'lg'),
      h('h2', null, resting ? 'Everything’s on a break' : 'Nothing lined up'),
      h('p', null, resting
        ? `Your shows are resting between seasons, like they did on TV. A good day for a movie. Next back: ${plan.resting.map((s) => `${s.name} on ${fmtDate(s.restUntil)}`).join(', ')}.`
        : 'Start a show from your Lineup, or add a new one.'),
      h('a', { class: 'btn secondary', href: resting ? '#/lineup' : '#/add' }, resting ? 'See lineup' : 'Add a show')));
  }

  root.append(weekSection(state, plan, today));
  return root;
}
