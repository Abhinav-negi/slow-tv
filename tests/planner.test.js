import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/planner.js';
import { defaultState } from '../js/store.js';
import { loadShow, idx, SUPERNATURAL, TWIN_PEAKS } from './helpers.js';

const TODAY = '2026-11-29'; // a Sunday

test('dates: week starts on Monday, day math is calendar-based', () => {
  assert.equal(P.weekStart('2026-11-29'), '2026-11-23');
  assert.equal(P.weekStart('2026-11-23'), '2026-11-23');
  assert.equal(P.addDays('2026-11-29', 3), '2026-12-02');
  assert.equal(P.daysBetween('2026-03-28', '2026-03-30'), 2); // across a DST change
});

test('two-parters are linked, long "Part N" runs are not', () => {
  const spn = loadShow(SUPERNATURAL);
  assert.equal(P.stopQuality(spn, idx(spn, 2, 21)), 'C', 'All Hell Breaks Loose: Part One continues');
  assert.notEqual(P.stopQuality(spn, idx(spn, 2, 22)), 'C');
  assert.notEqual(P.stopQuality(spn, idx(spn, 7, 18)), 'C', '"Party On, Garth" is not a part');

  const tp = loadShow(TWIN_PEAKS);
  for (let e = 1; e <= 17; e++) {
    assert.notEqual(P.stopQuality(tp, idx(tp, 3, e)), 'C', `The Return, Part ${e} is plain numbering`);
  }
});

test('a chunk never ends on a cliffhanger and never splits a two-parter', () => {
  const spn = loadShow(SUPERNATURAL, { watchedThrough: idx(spn0(), 2, 20) });
  const chunk = P.buildChunk(spn, 45);
  assert.equal(chunk.start, idx(spn, 2, 21));
  assert.equal(chunk.end, idx(spn, 2, 22), 'must include Part Two');
  assert.equal(chunk.over, true, 'needs more than 45 min to reach a good stop');
  assert.equal(chunk.hasLinked, true);

  // Arc map marking every episode a cliffhanger except 1x05 forces a long chunk to 1x05.
  const s = loadShow(SUPERNATURAL);
  s.arc = { end: { '1x1': 'C', '1x2': 'C', '1x3': 'C', '1x4': 'C', '1x5': 'S' }, focus: {} };
  const c = P.buildChunk(s, 60);
  assert.equal(s.episodes[c.end].e, 5);
  for (let k = c.start; k <= c.end; k++) if (k !== c.end) assert.equal(P.stopQuality(s, k), 'C');
});
function spn0() { return loadShow(SUPERNATURAL); }

test('chunk prefers better stops and fills the time', () => {
  const s = loadShow(SUPERNATURAL);
  s.arc = { end: { '1x1': 'H', '1x2': 'S', '1x3': 'C', '1x4': 'A' }, focus: {} };
  // 1x01 + 1x02 = ~2 episodes; 90 min fits two 42-min episodes, ending at S beats ending at H
  const c90 = P.buildChunk(s, 90);
  assert.equal(c90.end, 1);
  assert.equal(c90.quality, 'S');
  assert.equal(c90.src, 'arc');
  // 200 min: 1x03 is a cliffhanger so the chunk runs to the arc end at 1x04
  const c200 = P.buildChunk(s, 200);
  assert.equal(c200.end, 3);
  assert.equal(c200.quality, 'A');
});

test('chunks stop at the season break instead of planning across it', () => {
  const s = loadShow(SUPERNATURAL, { watchedThrough: idx(spn0(), 1, 20) });
  const c = P.buildChunk(s, 600);
  assert.equal(s.episodes[c.end].s, 1);
  assert.equal(s.episodes[c.end].e, 22);
});

test('break lengths follow the original air dates', () => {
  const spn = loadShow(SUPERNATURAL);
  const br = P.breakAfter(spn, idx(spn, 1, 22), 'natural');
  assert.equal(br.originalDays, 147);
  assert.equal(br.days, 25);
  assert.equal(br.seasonEnd, true);
  assert.equal(P.breakAfter(spn, idx(spn, 1, 22), 'short').days, 12);
  assert.equal(P.breakAfter(spn, idx(spn, 1, 22), 'long').days, 45);
  assert.equal(P.breakAfter(spn, idx(spn, 1, 10), 'natural').days, 8); // 49-day winter break
  assert.equal(P.breakAfter(spn, idx(spn, 1, 3), 'natural'), null); // weekly episode

  const tp = loadShow(TWIN_PEAKS);
  const big = P.breakAfter(tp, idx(tp, 2, 22), 'natural');
  assert.ok(big.originalDays > 9000);
  assert.equal(big.days, P.MAX_BREAK_DAYS);
});

test('applyWatched starts a break at a season end, but never on a cliffhanger', () => {
  const s = loadShow(SUPERNATURAL, { watchedThrough: idx(spn0(), 1, 20) });
  const log = [];
  const r = P.applyWatched(s, log, { through: idx(s, 1, 22), today: TODAY });
  assert.equal(r.rest.days, 25);
  assert.equal(s.restUntil, '2026-12-24');
  assert.ok(P.isResting(s, TODAY));
  assert.equal(log.length, 1);
  assert.equal(log[0].minutes, P.minutesBetween(s, idx(s, 1, 21), idx(s, 1, 22)));

  const t = loadShow(TWIN_PEAKS, { watchedThrough: idx(loadShow(TWIN_PEAKS), 1, 7) });
  t.arc = { end: { '1x8': 'C' }, focus: {} };
  const r2 = P.applyWatched(t, [], { through: idx(t, 1, 8), today: TODAY });
  assert.equal(r2.rest, null, 'season finale cliffhanger: no forced break');
  assert.equal(t.restUntil, null);
});

test('finishing a show marks it finished', () => {
  const tp = loadShow(TWIN_PEAKS, { watchedThrough: 45 });
  const r = P.applyWatched(tp, [], { through: 47, today: TODAY });
  assert.equal(r.finished, true);
  assert.equal(tp.status, 'finished');
});

test('finale sprint: from the arc map, or the last episodes of an ended show', () => {
  const spn = loadShow(SUPERNATURAL);
  // Season 15 has 20 episodes -> ceil(2) -> min 3 episodes
  assert.equal(P.finaleStartIndex(spn), spn.episodes.length - 3);
  spn.arc = { end: {}, focus: {}, finale: '15x13' };
  assert.equal(P.finaleStartIndex(spn), idx(spn, 15, 13));

  spn.watchedThrough = idx(spn, 15, 11);
  assert.equal(P.inFinale(spn), false);
  spn.watchedThrough = idx(spn, 15, 12);
  assert.equal(P.inFinale(spn), true);

  // Outside a sprint, a chunk stops before the finale; in a sprint it may run to the end.
  const s2 = loadShow(SUPERNATURAL, { watchedThrough: idx(spn, 15, 10) });
  s2.arc = { end: {}, focus: {}, finale: '15x13' };
  const c = P.buildChunk(s2, 600);
  assert.ok(c.end < idx(s2, 15, 13));
  s2.watchedThrough = idx(s2, 15, 12);
  const sprint = P.buildChunk(s2, 10000, { sprint: true });
  assert.equal(sprint.end, s2.episodes.length - 1);

  // Finale minutes don't count against the weekly budget.
  const log = [];
  P.applyWatched(s2, log, { through: idx(s2, 15, 14), today: TODAY });
  assert.equal(log[0].sprint, true);
  assert.equal(P.minutesThisWeek(log, TODAY), 0);

  const airing = loadShow(SUPERNATURAL, { ended: false });
  assert.equal(P.finaleStartIndex(airing), null);
});

test('weekly budget counts Monday..today only', () => {
  const log = [
    { date: '2026-11-22', showId: 1, minutes: 100 }, // last Sunday
    { date: '2026-11-23', showId: 1, minutes: 40 },
    { date: '2026-11-29', showId: 2, minutes: 60 },
  ];
  assert.equal(P.minutesThisWeek(log, TODAY), 100);
  assert.equal(P.minutesThisWeek(log, TODAY, 1), 40);
});

function stateWith(...shows) {
  const st = defaultState();
  for (const s of shows) st.shows[s.id] = s;
  return st;
}

test('Watch now ranks shows behind their weekly share higher', () => {
  const spn = loadShow(SUPERNATURAL, { slot: 'medium' });
  const tp = loadShow(TWIN_PEAKS, { slot: 'heavy' });
  const st = stateWith(spn, tp);
  st.log.push({ date: '2026-11-28', showId: TWIN_PEAKS, minutes: 150 });
  const plan = P.planWatchNow(st, TODAY, 90);
  assert.equal(plan.share, 150);
  assert.equal(plan.items[0].show.id, SUPERNATURAL);
  assert.equal(plan.usedWeek, 150);
});

test('meal mode prefers easy shows and easygoing episodes', () => {
  const spn = loadShow(SUPERNATURAL, { slot: 'medium' });
  const tp = loadShow(TWIN_PEAKS, { slot: 'heavy' });
  const st = stateWith(spn, tp);
  st.log.push({ date: '2026-11-28', showId: SUPERNATURAL, minutes: 80 });
  const sitDown = P.planWatchNow(st, TODAY, 90); // the Twin Peaks pilot is feature-length
  assert.equal(sitDown.items[0].show.id, TWIN_PEAKS);
  const meal = P.planWatchNow(st, TODAY, 45, { meal: true });
  assert.equal(meal.items[0].show.id, SUPERNATURAL);

  // An "E" next episode beats an "M" one when eating.
  const a = loadShow(SUPERNATURAL, { slot: 'medium' });
  a.arc = { end: {}, focus: { '1x1': 'M' } };
  const b = { ...loadShow(SUPERNATURAL, { slot: 'medium' }), id: 999, arc: { end: {}, focus: { '1x1': 'E' } } };
  const st2 = stateWith(a, b);
  assert.equal(P.planWatchNow(st2, TODAY, 45, { meal: true }).items[0].show.id, 999);
});

test('resting and sprinting shows are separated from regular suggestions', () => {
  const spn = loadShow(SUPERNATURAL, { restUntil: '2026-12-05' });
  const tp = loadShow(TWIN_PEAKS, { watchedThrough: 45 });
  const plan = P.planWatchNow(stateWith(spn, tp), TODAY, 60);
  assert.equal(plan.items.length, 0);
  assert.equal(plan.resting[0].id, SUPERNATURAL);
  assert.equal(plan.sprints[0].show.id, TWIN_PEAKS);
  assert.equal(plan.sprints[0].remainingEpisodes, 2);
});

test('lineup: slots and queue', () => {
  const spn = loadShow(SUPERNATURAL, { slot: 'medium' });
  const tp = loadShow(TWIN_PEAKS, { slot: 'heavy', status: 'queued', queueOrder: 1 });
  const st = stateWith(spn, tp);
  assert.equal(P.hasRoom(st, 'medium'), false);
  assert.equal(P.hasRoom(st, 'heavy'), true);
  assert.deepEqual(P.readyToStart(st).map((s) => s.id), [TWIN_PEAKS]);
});

test('slot suggestions from genres', () => {
  assert.equal(P.suggestSlot(['Crime', 'Mystery', 'Supernatural']), 'heavy');
  assert.equal(P.suggestSlot(['Drama', 'Action', 'Supernatural']), 'medium');
  assert.equal(P.suggestSlot(['Comedy', 'Romance']), 'easy');
});

test('formatting', () => {
  assert.equal(P.fmtMinutes(42), '42 min');
  assert.equal(P.fmtMinutes(84), '1h 24m');
  assert.equal(P.fmtMinutes(120), '2h');
  assert.equal(P.fmtGap(147), '5 months');
  assert.equal(P.fmtGap(9477), '26 years');
  assert.equal(P.fmtGap(49), '7 weeks');
});

test('runtimes: broadcast slot lengths are trimmed to ad-free length; user override rescales', () => {
  assert.equal(P.adFree(60), 44);
  assert.equal(P.adFree(30), 22);
  assert.equal(P.adFree(61), 61); // HBO-style real runtime is kept
  const tp = loadShow(TWIN_PEAKS);
  assert.equal(P.typicalRuntime(tp), 44);
  assert.equal(P.runtimeOf(tp, 0), 66); // 90-minute pilot
  tp.episodeMinutes = 48;
  assert.equal(P.runtimeOf(tp, 1), 48);
  assert.equal(P.runtimeOf(tp, 0), 72); // pilot stays ~1.5x
});
