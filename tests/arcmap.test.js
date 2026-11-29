import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, parseReply, code } from '../js/arcmap.js';
import { loadShow, SUPERNATURAL, TWIN_PEAKS } from './helpers.js';

test('prompt contains the full episode list and the reply format', () => {
  const tp = loadShow(TWIN_PEAKS);
  const p = buildPrompt(tp);
  assert.match(p, /I have NOT seen "Twin Peaks" \(1990–2017\)/);
  assert.match(p, /SLOWTV v1 tvmaze=156/);
  assert.match(p, /EPISODE LIST \(48 episodes\)/);
  assert.match(p, /^1x01 Pilot$/m);
  assert.match(p, /^3x18 The Return, Part 18$/m);
});

function fakeReply(show, fn = () => 'S E', header = `SLOWTV v1 tvmaze=${show.id} weight=heavy finale=3x15`) {
  return ['Here you go:', '```', header, ...show.episodes.map((ep, i) => `${code(ep)} ${fn(ep, i)}`), '```'].join('\n');
}

test('parses a complete reply in a code fence', () => {
  const tp = loadShow(TWIN_PEAKS);
  const r = parseReply(fakeReply(tp, (ep, i) => (i % 3 === 0 ? 'C M' : 'S E')), tp);
  assert.equal(r.ok, true);
  assert.deepEqual(r.summary, { total: 48, matched: 48, unsure: 0, missing: 0, extra: 0 });
  assert.equal(r.arc.end['1x1'], 'C');
  assert.equal(r.arc.focus['1x2'], 'E');
  assert.equal(r.arc.finale, '3x15');
  assert.equal(r.arc.weight, 'heavy');
  assert.deepEqual(r.warnings, []);
});

test('tolerates titles, bullets, lowercase, S01E01 codes and question marks', () => {
  const tp = loadShow(TWIN_PEAKS);
  const text = [
    'SLOWTV v1 tvmaze=156 weight=medium finale=none',
    '- 1x01 Pilot S M',
    '* 1x02 c m',
    'S01E03 H E',
    '1x04 ? ?',
    '1x05 S ?',
    '1x06 A',
    '9x99 S E',
  ].join('\n');
  const r = parseReply(text, tp);
  assert.equal(r.ok, true);
  assert.equal(r.arc.end['1x1'], 'S');
  assert.equal(r.arc.focus['1x1'], 'M');
  assert.equal(r.arc.end['1x2'], 'C');
  assert.equal(r.arc.end['1x3'], 'H');
  assert.equal(r.arc.end['1x4'], '?');
  assert.equal(r.arc.end['1x5'], 'S');
  assert.equal(r.arc.focus['1x5'], '?');
  assert.equal(r.arc.end['1x6'], 'A');
  assert.equal(r.arc.finale, null);
  assert.equal(r.summary.matched, 6);
  assert.equal(r.summary.unsure, 1);
  assert.equal(r.summary.missing, 42);
  assert.equal(r.summary.extra, 1);
  assert.equal(r.warnings.length, 2);
});

test('rejects replies for another show, empty replies and the prompt itself', () => {
  const tp = loadShow(TWIN_PEAKS);
  const spn = loadShow(SUPERNATURAL);
  assert.equal(parseReply(fakeReply(spn), tp).ok, false);
  assert.match(parseReply(fakeReply(spn), tp).error, /different show/);
  assert.equal(parseReply('', tp).ok, false);
  assert.equal(parseReply('Sure! I can help with that.', tp).ok, false);
  const prompt = parseReply(buildPrompt(tp), tp);
  assert.equal(prompt.ok, false);
  assert.match(prompt.error, /prompt/);
});

test('a prompt built from a show round-trips through a reply for every episode', () => {
  const spn = loadShow(SUPERNATURAL);
  const prompt = buildPrompt(spn);
  const lines = prompt.split('\n').filter((l) => /^\d+x\d{2} /.test(l));
  const eps = lines.slice(2); // skip the two format example lines
  assert.equal(eps.length, 327);
  const reply = ['SLOWTV v1 tvmaze=19 weight=medium finale=15x13', ...eps.map((l) => `${l.split(' ')[0]} S E`)].join('\n');
  const r = parseReply(reply, spn);
  assert.equal(r.summary.matched, 327);
  assert.equal(r.arc.finale, '15x13');
});
