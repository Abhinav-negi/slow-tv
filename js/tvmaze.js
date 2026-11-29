// TVmaze API client (free, no key, CORS-enabled). https://www.tvmaze.com/api
export const API = 'https://api.tvmaze.com';

async function getJSON(url) {
  const res = await fetch(url);
  if (res.status === 429) throw new Error('TVmaze is busy right now. Try again in a few seconds.');
  if (!res.ok) throw new Error(`TVmaze error ${res.status}`);
  return res.json();
}

export function normalizeShow(s) {
  return {
    id: s.id,
    name: s.name,
    image: s.image?.medium || null,
    premiered: s.premiered || null,
    endedOn: s.ended || null,
    ended: s.status === 'Ended',
    tvStatus: s.status || null,
    genres: s.genres || [],
    runtime: s.averageRuntime || s.runtime || null,
    network: s.network?.name || s.webChannel?.name || null,
  };
}

export function normalizeEpisodes(list) {
  return list
    .filter((e) => (!e.type || e.type === 'regular') && e.season != null && e.number != null)
    .sort((a, b) => a.season - b.season || a.number - b.number)
    .map((e) => ({ s: e.season, e: e.number, name: e.name || '', airdate: e.airdate || null, runtime: e.runtime || null }));
}

export async function searchShows(query) {
  const data = await getJSON(`${API}/search/shows?q=${encodeURIComponent(query)}`);
  return data.map((r) => normalizeShow(r.show));
}

export async function fetchShow(id) {
  const [show, eps] = await Promise.all([getJSON(`${API}/shows/${id}`), getJSON(`${API}/shows/${id}/episodes`)]);
  return { ...normalizeShow(show), episodes: normalizeEpisodes(eps) };
}
