import * as store from './store.js';
import { todayISO } from './planner.js';
import { h, icon } from './ui.js';
import { ui } from './session.js';
import { WatchView } from './views/watch.js';
import { LineupView } from './views/lineup.js';
import { ShowView } from './views/show.js';
import { AddView } from './views/add.js';
import { SettingsView } from './views/settings.js';

const ROUTES = {
  watch: WatchView,
  lineup: LineupView,
  show: ShowView,
  add: AddView,
  settings: SettingsView,
};
const TABS = [
  { route: 'watch', label: 'Watch', icon: 'play' },
  { route: 'lineup', label: 'Lineup', icon: 'lineup' },
  { route: 'settings', label: 'Settings', icon: 'settings' },
];

function parseRoute() {
  const [name, id] = (location.hash.replace(/^#\/?/, '') || 'watch').split('/');
  return ROUTES[name] ? { name, params: { id } } : { name: 'watch', params: {} };
}

const main = document.getElementById('main');
const tabbar = document.getElementById('tabbar');
let lastRoute = null;

function renderTabs(active) {
  const current = active === 'show' || active === 'add' ? (lastTab || 'watch') : active;
  tabbar.replaceChildren(...TABS.map((t) => h('a', {
    class: `tab${t.route === current ? ' on' : ''}`, href: `#/${t.route}`, 'aria-current': t.route === current ? 'page' : null,
  }, icon(t.icon), h('span', null, t.label))));
}
let lastTab = 'watch';

export function render() {
  const route = parseRoute();
  if (TABS.some((t) => t.route === route.name)) lastTab = route.name;
  const key = `${route.name}/${route.params.id || ''}`;
  const changed = key !== lastRoute;
  if (changed && route.name !== 'watch') { ui.focusId = null; ui.focusMinutes = null; }
  const ctx = { state: store.getState(), today: todayISO(), params: route.params, rerender: render };
  let view;
  try {
    view = ROUTES[route.name](ctx);
  } catch (err) {
    console.error(err);
    view = h('div', { class: 'view' }, h('h1', null, 'Something went wrong'), h('p', { class: 'error' }, String(err.message || err)),
      h('a', { class: 'btn secondary', href: '#/watch' }, 'Go home'));
  }
  const y = window.scrollY;
  main.replaceChildren(view);
  renderTabs(route.name);
  if (changed) window.scrollTo(0, 0); else window.scrollTo(0, y);
  lastRoute = key;
}

store.subscribe(render);
window.addEventListener('hashchange', render);
window.addEventListener('rerender', render);
// Re-plan when the app comes back to the foreground (the day may have changed).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') render(); });
store.requestPersistence();
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
