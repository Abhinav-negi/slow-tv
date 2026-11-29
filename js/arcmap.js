// Story-arc map via copy & paste with Claude. Pure functions: build the prompt, parse the reply.
import { epKey } from './planner.js';

const pad2 = (n) => String(n).padStart(2, '0');
export const code = (ep) => `${ep.s}x${pad2(ep.e)}`;

export function buildPrompt(show) {
  const years = [show.premiered?.slice(0, 4), show.endedOn?.slice(0, 4)].filter(Boolean).join('–');
  const list = show.episodes.map((ep) => `${code(ep)} ${ep.name || ''}`.trim()).join('\n');
  const first = show.episodes[0] ? code(show.episodes[0]) : '1x01';
  const second = show.episodes[1] ? code(show.episodes[1]) : '1x02';
  return `I use an app called Slow TV that paces my TV watching so I stop at natural story breaks instead of binge-watching. I have NOT seen "${show.name}"${years ? ` (${years})` : ''}.

STRICT RULES
- No spoilers at all. Do not mention any plot, character, death, twist or event, not even as a hint.
- Reply with ONLY one code block in the format below. No text before or after it.

For EVERY episode in the list below, give two letters.

1) How the episode ENDS:
A = a story arc wraps up here. Great place for a longer break.
S = safe stop. The episode's own story resolves.
H = light hook. Fine to stop, small tease of what's next.
C = cliffhanger, or the story continues straight into the next episode. Don't stop here.
? = not sure

2) How much attention it needs:
E = easygoing or standalone. Fine to watch while eating.
M = main story. Needs full attention.
? = not sure

Header values:
weight = how intense the show feels overall: heavy, medium or easy
finale = code of the episode where the show's final story arc begins (like ${first}), or none

FORMAT (inside one code block; the first line is the header, then one line per episode, same codes and order as the list):
SLOWTV v1 tvmaze=${show.id} weight=medium finale=none
${first} S E
${second} C M

EPISODE LIST (${show.episodes.length} episodes):
${list}`;
}

const END_CODES = new Set(['A', 'S', 'H', 'C', '?']);
const FOCUS_CODES = new Set(['E', 'M', '?']);

// Returns { ok, error?, arc, summary: { total, matched, unsure, missing, extra }, warnings: [] }
export function parseReply(text, show) {
  const warnings = [];
  const result = { ok: false, arc: null, warnings, summary: null };
  if (!text || !text.trim()) return { ...result, error: 'The reply is empty.' };
  if (/STRICT RULES|EPISODE LIST \(/.test(text)) {
    return { ...result, error: 'That’s the prompt, not Claude’s reply. Paste the prompt into Claude, then copy Claude’s code block back here.' };
  }

  const kv = {};
  const header = text.match(/SLOWTV\s+v\d+([^\n]*)/i);
  if (header) for (const m of header[1].matchAll(/([a-z]+)\s*=\s*([^\s`]+)/gi)) kv[m[1].toLowerCase()] = m[2];
  if (kv.tvmaze && Number(kv.tvmaze) !== Number(show.id)) {
    return { ...result, error: `This reply is for a different show (TVmaze id ${kv.tvmaze}). Copy the prompt for “${show.name}” again.` };
  }

  const known = new Set(show.episodes.map(epKey));
  const end = {}, focus = {};
  let extra = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/`/g, '').trim();
    const m = line.match(/^(?:[-*•]\s*)?(?:S(?:eason)?\s*)?(\d{1,2})\s*[xXeE]\s*(\d{1,3})\b(.*)$/);
    if (!m) continue;
    const key = `${+m[1]}x${+m[2]}`;
    const tokens = m[3].trim().split(/[\s,|/:;\-–]+/).filter(Boolean).map((t) => t.toUpperCase());
    // Codes are read from the end of the line, so a title in between is harmless.
    let e = null, f = null;
    const last = tokens[tokens.length - 1], prev = tokens[tokens.length - 2];
    if (tokens.length >= 2 && END_CODES.has(prev) && FOCUS_CODES.has(last)) { e = prev; f = last; }
    else if (tokens.length >= 1 && END_CODES.has(last)) { e = last; }
    if (!e) continue;
    if (!known.has(key)) { extra++; continue; }
    end[key] = e;
    if (f) focus[key] = f;
  }

  const total = show.episodes.length;
  const matched = Object.keys(end).length;
  if (!matched) return { ...result, error: 'Couldn’t find any episode lines like “1x01 S E”. Copy the whole code block from Claude’s reply.' };
  const unsure = Object.values(end).filter((c) => c === '?').length;
  const missing = total - matched;
  if (missing) warnings.push(`${missing} episode${missing > 1 ? 's' : ''} missing. Slow TV will estimate those.`);
  if (extra) warnings.push(`${extra} line${extra > 1 ? 's' : ''} didn’t match this show’s episode list and ${extra > 1 ? 'were' : 'was'} ignored.`);

  let finale = null;
  if (kv.finale && !/^(none|null|-|\?)$/i.test(kv.finale)) {
    const fm = kv.finale.match(/^(\d+)\s*x\s*(\d+)$/i);
    const fk = fm && `${+fm[1]}x${+fm[2]}`;
    if (fk && known.has(fk)) finale = fk;
    else warnings.push('The finale episode code wasn’t recognised; Slow TV will estimate the finale.');
  }
  const weight = /^(heavy|medium|easy)$/i.test(kv.weight || '') ? kv.weight.toLowerCase() : null;

  return {
    ok: true,
    warnings,
    summary: { total, matched, unsure, missing, extra },
    arc: { end, focus, finale, weight },
  };
}
