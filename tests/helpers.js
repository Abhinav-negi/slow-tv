import { readFileSync } from 'node:fs';
import { normalizeShow, normalizeEpisodes } from '../js/tvmaze.js';

const fx = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

export function loadShow(id, extra = {}) {
  return {
    ...normalizeShow(fx(`show-${id}.json`)),
    episodes: normalizeEpisodes(fx(`episodes-${id}.json`)),
    slot: 'medium',
    status: 'watching',
    watchedThrough: -1,
    restUntil: null,
    arc: null,
    lastWatchedAt: null,
    ...extra,
  };
}

export const SUPERNATURAL = 19;
export const TWIN_PEAKS = 156;

// Index of an episode by season/number.
export const idx = (show, s, e) => show.episodes.findIndex((ep) => ep.s === s && ep.e === e);
