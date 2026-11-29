// Slow TV planning logic. Pure functions only: no DOM, no storage, no network.
// Episode index `i` always refers to show.episodes[i] (regular episodes, in airing order).

export const DEFAULT_RUNTIME = 42;
export const LONG_GAP_DAYS = 21;
export const BREAK_DIVISOR = { short: 12, natural: 6, long: 3 };
export const MIN_BREAK_DAYS = 3;
export const MAX_BREAK_DAYS = 45;

// Stop qualities. N = "neutral" (no information, fine to stop on).
export const QUALITY_RANK = { A: 4, S: 3, N: 2, H: 1 };

// ---------- dates (local calendar days as 'YYYY-MM-DD') ----------
const pad = (n) => String(n).padStart(2, '0');
export function toISO(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function todayISO() { return toISO(new Date()); }
export function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
export function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
export function weekStart(iso) {
  const d = parseISO(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return toISO(d);
}
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// ---------- episodes ----------
export function epKey(ep) { return `${ep.s}x${ep.e}`; }
export function epLabel(ep) { return `S${ep.s}E${ep.e}`; }
export function indexOfKey(show, key) {
  if (!key) return -1;
  const m = String(key).trim().match(/^(\d+)\s*x\s*(\d+)$/i);
  if (!m) return -1;
  const k = `${+m[1]}x${+m[2]}`;
  return show.episodes.findIndex((ep) => epKey(ep) === k);
}
// TVmaze runtimes are usually broadcast slot lengths (60 for an hour-long network show,
// 30 for a sitcom) which include ads. Exact slot lengths are trimmed to ad-free length.
export const AD_FREE_FACTOR = 0.73;
export function adFree(raw) { return raw % 30 === 0 ? Math.round(raw * AD_FREE_FACTOR) : raw; }
const typicalCache = new WeakMap();
function rawRuntime(show, i) { return show.episodes[i]?.runtime || show.runtime || 60; }
export function typicalRuntime(show) {
  // median ad-free runtime, before any user override
  const list = show.episodes.map((_, i) => adFree(rawRuntime(show, i))).sort((a, b) => a - b);
  return list.length ? list[Math.floor(list.length / 2)] : DEFAULT_RUNTIME;
}
// Minutes for episode i. A user-set typical length (show.episodeMinutes) rescales every episode,
// so double-length episodes stay double-length.
export function runtimeOf(show, i) {
  const base = adFree(rawRuntime(show, i));
  if (show.episodeMinutes) {
    let typical = typicalCache.get(show.episodes);
    if (!typical) { typical = typicalRuntime(show); typicalCache.set(show.episodes, typical); }
    return Math.max(1, Math.round((base * show.episodeMinutes) / typical));
  }
  return base;
}
export function minutesBetween(show, from, to) {
  let t = 0;
  for (let i = from; i <= to; i++) t += runtimeOf(show, i);
  return t;
}
export function remainingMinutes(show) {
  const start = show.watchedThrough + 1;
  return start >= show.episodes.length ? 0 : minutesBetween(show, start, show.episodes.length - 1);
}
export function isFinished(show) { return show.watchedThrough >= show.episodes.length - 1; }

// ---------- multi-part detection (heuristic) ----------
const PART_WORD = { one: 1, two: 2, three: 3, four: 4, i: 1, ii: 2, iii: 3, iv: 4 };
function partInfo(name) {
  if (!name) return null;
  let m = name.match(/^(.*?)[\s,:;\-–—(]*\bpart\s+(\d+|one|two|three|four|iv|iii|ii|i)\b\)?\s*$/i)
    || name.match(/^(.*?)[\s,:;\-–—]*\bpt\.?\s*(\d+)\)?\s*$/i)
    || name.match(/^(.*?)\s*\((\d)\)\s*$/);
  if (!m) return null;
  const raw = m[2].toLowerCase();
  const n = /^\d+$/.test(raw) ? Number(raw) : PART_WORD[raw];
  const base = m[1].trim().toLowerCase();
  return n ? { base, n } : null;
}

const cliffCache = new WeakMap();
// Indexes the title heuristics consider "continues directly": all but the last of a short
// run (2-3 episodes) of "X: Part One / X: Part Two". Long runs ("The Return, Part 1..18")
// are just episode numbering and are ignored.
export function heuristicCliffs(show) {
  const eps = show.episodes;
  if (cliffCache.has(eps)) return cliffCache.get(eps);
  const cliffs = new Set();
  const infos = eps.map((ep) => partInfo(ep.name));
  let i = 0;
  while (i < eps.length) {
    const info = infos[i];
    if (!info) { i++; continue; }
    let j = i;
    while (j + 1 < eps.length && infos[j + 1] && infos[j + 1].base === info.base && infos[j + 1].n === infos[j].n + 1) j++;
    const len = j - i + 1;
    if (len >= 2 && len <= 3) for (let k = i; k < j; k++) cliffs.add(k);
    i = j + 1;
  }
  eps.forEach((ep, k) => { if (/to be continued/i.test(ep.name || '')) cliffs.add(k); });
  cliffCache.set(eps, cliffs);
  return cliffs;
}

// ---------- airing gaps & breaks ----------
export function originalGapAfter(show, i) {
  const eps = show.episodes;
  if (i < 0 || i >= eps.length - 1) return 0;
  const a = eps[i].airdate, b = eps[i + 1].airdate;
  if (a && b) return Math.max(0, daysBetween(a, b));
  return eps[i + 1].s !== eps[i].s ? 120 : 0; // unknown dates: assume a normal season break
}

// The rest period that follows episode i, if the original audience had a long wait there.
export function breakAfter(show, i, style = 'natural') {
  const gap = originalGapAfter(show, i);
  if (gap <= LONG_GAP_DAYS) return null;
  const divisor = BREAK_DIVISOR[style] || BREAK_DIVISOR.natural;
  return {
    originalDays: gap,
    days: clamp(Math.round(gap / divisor), MIN_BREAK_DAYS, MAX_BREAK_DAYS),
    seasonEnd: show.episodes[i + 1].s !== show.episodes[i].s,
    fromYear: (show.episodes[i].airdate || '').slice(0, 4) || null,
  };
}

// ---------- how an episode ends ----------
// Returns { q: 'A'|'S'|'N'|'H'|'C', src: 'arc'|'guess' }
export function stopInfo(show, i) {
  const ep = show.episodes[i];
  const code = show.arc?.end?.[epKey(ep)];
  if (code && code !== '?') return { q: code, src: 'arc' };
  if (i === show.episodes.length - 1) return { q: 'A', src: 'guess' };
  if (heuristicCliffs(show).has(i)) return { q: 'C', src: 'guess' };
  if (originalGapAfter(show, i) > LONG_GAP_DAYS) return { q: 'S', src: 'guess' };
  return { q: 'N', src: 'guess' };
}
export const stopQuality = (show, i) => stopInfo(show, i).q;

export function focusOf(show, i) {
  const ep = show.episodes[i];
  const f = ep && show.arc?.focus?.[epKey(ep)];
  return f && f !== '?' ? f : null;
}

// ---------- finale sprint ----------
export function finaleStartIndex(show) {
  const eps = show.episodes;
  if (!eps.length) return null;
  if (show.arc?.finale) {
    const idx = indexOfKey(show, show.arc.finale);
    if (idx >= 0) return idx;
  }
  if (!show.ended) return null; // still airing: no known finale
  const lastSeason = eps[eps.length - 1].s;
  const inLast = eps.filter((ep) => ep.s === lastSeason).length;
  const n = Math.min(eps.length, Math.max(3, Math.ceil(inLast * 0.1)));
  return eps.length - n;
}
export function inFinale(show) {
  const f = finaleStartIndex(show);
  return f != null && !isFinished(show) && show.watchedThrough + 1 >= f;
}

// ---------- rest ----------
export function isResting(show, today) { return !!show.restUntil && show.restUntil > today; }

// ---------- chunk builder ----------
// Plans the next sitting for a show: consecutive episodes from the next unwatched one,
// ending at the best stop that fits in `minutes`. Never ends on a cliffhanger, never
// plans across a season/hiatus break, and (outside a sprint) stops before the finale arc.
export function buildChunk(show, minutes, { style = 'natural', sprint = false } = {}) {
  const eps = show.episodes;
  const start = show.watchedThrough + 1;
  if (start >= eps.length) return null;
  const limit = Math.max(minutes, 1) * 1.15;
  const finaleIdx = finaleStartIndex(show);
  const capAtFinale = !sprint && finaleIdx != null && start < finaleIdx;

  const scan = (respectFinale) => {
    let best = null, firstSafe = null, total = 0;
    for (let k = start; k < eps.length; k++) {
      if (respectFinale && k >= finaleIdx) break;
      total += runtimeOf(show, k);
      const { q, src } = stopInfo(show, k);
      if (q !== 'C') {
        const cand = { showId: show.id, start, end: k, minutes: total, quality: q, src };
        if (!firstSafe) firstSafe = cand;
        if (total <= limit) {
          const score = QUALITY_RANK[q] * 10 + Math.min(total / minutes, 1.15) * 12;
          if (!best || score > best.score) best = { ...cand, score };
        }
        if (!sprint && breakAfter(show, k, style)) break; // the original audience paused here
      }
      if (total > limit && firstSafe) break;
    }
    return { best, firstSafe };
  };

  let { best, firstSafe } = scan(capAtFinale);
  if (!firstSafe && capAtFinale) ({ best, firstSafe } = scan(false));
  if (!firstSafe) return null;
  const chunk = best || { ...firstSafe, over: true };
  chunk.episodes = chunk.end - chunk.start + 1;
  chunk.hasLinked = false;
  for (let k = chunk.start; k < chunk.end; k++) if (stopQuality(show, k) === 'C') { chunk.hasLinked = true; break; }
  delete chunk.score;
  return chunk;
}

// Smallest chunk that reaches the next good stop (used for the "one more?" nudge).
export function nextSafeStop(show, opts = {}) { return buildChunk(show, 1, opts); }

// ---------- weekly budget ----------
export function minutesThisWeek(log, today, showId = null) {
  const ws = weekStart(today);
  let t = 0;
  for (const l of log) {
    if (l.sprint) continue; // finale sprints don't count against the budget
    if (l.date >= ws && l.date <= today && (showId == null || l.showId === showId)) t += l.minutes;
  }
  return t;
}

// ---------- slot suggestion ----------
const HEAVY_GENRES = ['Crime', 'Thriller', 'War', 'History', 'Espionage', 'Mystery'];
export function suggestSlot(genres = []) {
  const g = new Set(genres);
  if (g.has('Comedy') && !HEAVY_GENRES.some((x) => g.has(x)) && !g.has('Drama')) return 'easy';
  if (HEAVY_GENRES.some((x) => g.has(x))) return 'heavy';
  if (g.has('Comedy')) return 'easy';
  return 'medium';
}

// ---------- lineup ----------
export function slotUsage(state) {
  const usage = { heavy: [], medium: [], easy: [] };
  const queue = { heavy: [], medium: [], easy: [] };
  for (const s of Object.values(state.shows)) {
    if (s.status === 'watching') usage[s.slot]?.push(s);
    if (s.status === 'queued') queue[s.slot]?.push(s);
  }
  for (const k of Object.keys(queue)) queue[k].sort((a, b) => (a.queueOrder || 0) - (b.queueOrder || 0));
  return { usage, queue };
}
export function hasRoom(state, slot) {
  return slotUsage(state).usage[slot].length < (state.settings.slots?.[slot] ?? 1);
}
// Queued shows that can start because their slot has a free place.
export function readyToStart(state) {
  const { usage, queue } = slotUsage(state);
  const out = [];
  for (const slot of ['heavy', 'medium', 'easy']) {
    const free = (state.settings.slots?.[slot] ?? 1) - usage[slot].length;
    if (free > 0) out.push(...queue[slot].slice(0, free));
  }
  return out;
}

// ---------- Watch now ----------
export function planWatchNow(state, today, minutes, { meal = false, style } = {}) {
  style = style || state.settings.breakStyle || 'natural';
  const budget = state.settings.weeklyBudgetMin || 300;
  const watching = Object.values(state.shows).filter((s) => s.status === 'watching' && !isFinished(s));
  const resting = watching.filter((s) => isResting(s, today));
  const awake = watching.filter((s) => !isResting(s, today));
  const sprinting = awake.filter(inFinale);
  const regular = awake.filter((s) => !inFinale(s));
  const share = budget / Math.max(1, regular.length);
  const usedWeek = minutesThisWeek(state.log, today);

  const items = regular.map((show) => {
    const chunk = buildChunk(show, minutes, { style });
    const used = minutesThisWeek(state.log, today, show.id);
    let score = ((share - used) / share) * 3; // behind its share -> higher
    const daysSince = show.lastWatchedAt ? daysBetween(show.lastWatchedAt, today) : 5;
    score += Math.min(daysSince, 7) * 0.3;
    const focus = chunk ? focusOf(show, chunk.start) : null;
    if (meal) {
      score += { easy: 3, medium: 1, heavy: -2 }[show.slot] ?? 0;
      if (focus === 'E') score += 2;
      if (focus === 'M') score -= 1.5;
    } else if (show.slot === 'heavy' || show.slot === 'medium') {
      score += 0.5;
    }
    if (show.slot === 'heavy' && show.lastWatchedAt === today) score -= 3;
    if (!chunk || chunk.over) score -= 2;
    return { show, chunk, score, used, share, focus };
  }).filter((x) => x.chunk).sort((a, b) => b.score - a.score);

  const sprints = sprinting.map((show) => ({
    show,
    chunk: buildChunk(show, minutes, { style, sprint: true }),
    remainingEpisodes: show.episodes.length - 1 - show.watchedThrough,
    remainingMinutes: remainingMinutes(show),
  }));

  return { items, sprints, resting, share, usedWeek, budget, ready: readyToStart(state) };
}

// ---------- applying a watch ----------
// Returns a description of what happened; mutates `show` and `log`.
export function applyWatched(show, log, { through, today, style = 'natural', minutes = null }) {
  const from = show.watchedThrough + 1;
  through = Math.min(through, show.episodes.length - 1);
  if (through < from) return null;
  const sprint = inFinale(show);
  const mins = minutes ?? minutesBetween(show, from, through);
  show.watchedThrough = through;
  show.lastWatchedAt = today;
  log.push({ date: today, showId: show.id, minutes: mins, ...(sprint ? { sprint: true } : {}) });
  const result = { from, through, minutes: mins, finished: false, rest: null };
  if (isFinished(show)) {
    show.status = 'finished';
    show.finishedAt = today;
    show.restUntil = null;
    result.finished = true;
    return result;
  }
  if (!sprint && stopQuality(show, through) !== 'C') {
    const br = breakAfter(show, through, style);
    if (br) {
      show.restUntil = addDays(today, br.days);
      result.rest = { ...br, until: show.restUntil };
    }
  }
  return result;
}

// Keep only the last ~120 days of log entries (enough for weekly budgets).
export function pruneLog(log, today) {
  const cutoff = addDays(today, -120);
  return log.filter((l) => l.date >= cutoff);
}

// ---------- formatting helpers (pure) ----------
export function fmtMinutes(m) {
  m = Math.round(m);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}
export function fmtGap(days) {
  if (days >= 365 * 1.5) return `${Math.round(days / 365)} years`;
  if (days >= 60) return `${Math.round(days / 30)} months`;
  if (days >= 14) return `${Math.round(days / 7)} weeks`;
  return `${days} days`;
}
export const QUALITY_TEXT = {
  A: 'Ends a story arc. Great place for a break',
  S: 'Ends at a safe stop',
  N: 'Fine place to stop',
  H: 'Ends on a light hook',
};
