// End-to-end smoke test: iPhone emulation, TVmaze mocked with real saved responses.
// Usage: python3 -m http.server 8765 (in repo root), then: node tests/e2e.mjs [screenshotDir]
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8765/';
const OUT = process.argv[2] || './e2e-shots';
mkdirSync(OUT, { recursive: true });
const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

async function mockTvmaze(ctx) {
  await ctx.route('https://api.tvmaze.com/**', (route) => {
    const url = new URL(route.request().url());
    let body = null;
    if (url.pathname === '/search/shows') body = /twin/i.test(url.searchParams.get('q')) ? fx('search-twin-peaks.json') : fx('search-supernatural.json');
    const m = url.pathname.match(/^\/shows\/(\d+)(\/episodes)?$/);
    if (m) body = fx(m[2] ? `episodes-${m[1]}.json` : `show-${m[1]}.json`);
    return body ? route.fulfill({ status: 200, contentType: 'application/json', body, headers: { 'access-control-allow-origin': '*' } }) : route.fulfill({ status: 404, body: '[]' });
  });
  // Posters: a flat placeholder so the test doesn't depend on the network.
  await ctx.route('https://static.tvmaze.com/**', (route) => route.fulfill({
    status: 200, contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="210" height="295"><rect width="210" height="295" fill="#3b3346"/></svg>',
  }));
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const errors = [];

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15'], serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
await mockTvmaze(ctx);
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// 1. Empty state
await page.goto(BASE);
await page.getByText('Watch slowly. Stop at the good parts.').waitFor();
await shot(page, '01-empty');

// 2. Add Supernatural (not started)
await page.getByRole('link', { name: 'Add a show' }).last().click();
await page.getByRole('searchbox', { name: 'Search shows' }).fill('supernatural');
await page.locator('.result', { hasText: 'Supernatural' }).first().waitFor();
await shot(page, '02-search');
await page.locator('.result').first().click();
await page.getByText('327 episodes').waitFor();
assert.equal(await page.locator('.seg-btn.on', { hasText: 'Medium' }).count(), 1, 'Supernatural suggested Medium');
await shot(page, '03-add-config');
await page.getByRole('button', { name: 'Start watching' }).click();
await page.locator('.top-title', { hasText: 'Supernatural' }).waitFor();

// 3. Add Twin Peaks, already on S1E2 -> heavy slot suggested
await page.goto(`${BASE}#/add`);
await page.getByRole('searchbox', { name: 'Search shows' }).fill('twin peaks');
await page.locator('.result', { hasText: 'Twin Peaks' }).first().click();
await page.getByText('48 episodes').waitFor();
assert.equal(await page.locator('.seg-btn.on', { hasText: 'Heavy' }).count(), 1, 'Twin Peaks suggested Heavy');
await page.getByRole('radio', { name: 'Started already' }).click();
await page.locator('.pickers select').nth(1).selectOption({ label: 'E2 · Traces to Nowhere' });
await page.getByRole('button', { name: 'Start watching' }).click();
await page.locator('.hero-next', { hasText: 'S1E3' }).waitFor();
await shot(page, '04-show-page');

// 4. Watch now
await page.getByRole('link', { name: 'Watch' }).click();
await page.getByRole('radio', { name: '1.5h' }).click();
await page.locator('.card.rec.primary').waitFor();
await shot(page, '05-watch-now');
const firstName = await page.locator('.card.rec.primary .rec-name').innerText();
const firstChunk = await page.locator('.card.rec.primary .rec-chunk').innerText();
console.log('Suggestion:', firstName, '·', firstChunk);

// 5. Watched -> nudge, then Undo
await page.locator('.card.rec.primary').getByRole('button', { name: 'Watched' }).click();
await page.locator('.banner.nudge').waitFor();
await shot(page, '06-after-watched');
await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
await page.locator('.banner.nudge').waitFor({ state: 'detached' });
assert.equal(await page.locator('.card.rec.primary .rec-chunk').innerText(), firstChunk, 'undo restores the suggestion');

// 6. Meal mode
await page.getByRole('radio', { name: '45m' }).click();
await page.getByRole('button', { name: 'Eating' }).click();
await shot(page, '07-meal-mode');
await page.getByRole('button', { name: 'Eating' }).click();

// 7. Story-arc mode for Twin Peaks: copy prompt, import a fake reply
await page.goto(`${BASE}#/show/156`);
await page.locator('.arc').getByRole('button', { name: 'Set up' }).click();
await page.getByRole('button', { name: 'Copy prompt' }).click();
const clip = await page.evaluate(() => navigator.clipboard.readText());
assert.match(clip, /SLOWTV v1 tvmaze=156/);
assert.match(clip, /EPISODE LIST \(48 episodes\)/);
await shot(page, '08-arc-setup');
const eps = JSON.parse(fx('episodes-156.json'));
const reply = ['```', 'SLOWTV v1 tvmaze=156 weight=heavy finale=3x15',
  ...eps.map((e, i) => `${e.season}x${String(e.number).padStart(2, '0')} ${i === 2 ? 'C' : i === 3 ? 'A' : 'S'} ${i % 2 ? 'M' : 'E'}`), '```'].join('\n');
await page.locator('textarea.reply').fill(reply);
await page.locator('.arc').getByRole('button', { name: 'Import' }).click();
await page.getByText('Arc map imported: 48/48 episodes').waitFor();
await page.locator('.arc .tag.arc', { hasText: 'On' }).waitFor();
await shot(page, '09-arc-on');

// 8. Arc map shapes the chunk: S1E3 is a cliffhanger so the plan runs to the arc end at S1E4
await page.getByRole('link', { name: 'Watch' }).click();
await page.getByRole('radio', { name: '20m' }).click();
const tpAlt = page.locator('.alt', { hasText: 'Twin Peaks' });
if (await tpAlt.count()) await tpAlt.click();
const tpCard = page.locator('.card.rec.primary', { hasText: 'Twin Peaks' });
await tpCard.waitFor();
assert.match(await tpCard.locator('.rec-chunk').innerText(), /Episodes 3–4/);
assert.match(await tpCard.innerText(), /Needs .* to reach a good stop/);
await shot(page, '10-arc-chunk');

// 9. Season break: put Supernatural at S1E20, watch to the season finale
await page.goto(`${BASE}#/show/19`);
await page.locator('.ep', { hasText: 'Faith' }).waitFor();
await page.locator('.ep-list .ep').nth(19).click(); // S1E20
await page.getByRole('button', { name: /I’ve watched up to S1E20/ }).click();
await page.locator('.hero-next', { hasText: 'S1E21' }).waitFor();
await page.getByRole('link', { name: 'Watch' }).click();
await page.getByRole('radio', { name: '1.5h' }).click();
const spnAlt = page.locator('.alt', { hasText: 'Supernatural' });
if (await spnAlt.count()) await spnAlt.click();
const spnCard = page.locator('.card.rec.primary', { hasText: 'Supernatural' });
await spnCard.waitFor();
assert.match(await spnCard.locator('.rec-chunk').innerText(), /Episodes 21–22/);
assert.match(await spnCard.innerText(), /Season ends here/);
await spnCard.getByRole('button', { name: 'Watched' }).click();
await page.locator('.banner.rest').waitFor();
assert.match(await page.locator('.banner.rest').innerText(), /viewers waited 5 months.*25 days/s);
await shot(page, '11-season-break');

// 10. Lineup
await page.getByRole('link', { name: 'Lineup' }).click();
await page.locator('.slot-heavy .show-card', { hasText: 'Twin Peaks' }).waitFor();
await page.locator('.slot-medium .show-card', { hasText: 'Supernatural' }).waitFor();
await shot(page, '12-lineup');

// 11. Pause + resume
await page.goto(`${BASE}#/show/156`);
await page.getByRole('radio', { name: 'Paused' }).click();
await page.goto(`${BASE}#/lineup`);
await page.locator('.shelf', { hasText: 'Paused' }).getByRole('button', { name: 'Resume' }).click();
await page.locator('.slot-heavy .show-card', { hasText: 'Twin Peaks' }).waitFor();

// 12. Settings + backup export/import
await page.getByRole('link', { name: 'Settings' }).click();
await shot(page, '13-settings');
const backup = await page.evaluate(() => localStorage.getItem('slowtv.state.v1'));
const parsed = JSON.parse(backup);
assert.equal(Object.keys(parsed.shows).length, 2);
writeFileSync(`${OUT}/backup.json`, backup);
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}#/watch`);
await page.reload();
await page.getByText('Watch slowly. Stop at the good parts.').waitFor();
await page.goto(`${BASE}#/settings`);
const chooser = page.waitForEvent('filechooser');
await page.getByRole('button', { name: 'Import backup' }).click();
await (await chooser).setFiles(`${OUT}/backup.json`);
await page.getByRole('button', { name: 'Restore' }).click();
await page.getByText('Backup restored').waitFor();
await page.goto(`${BASE}#/lineup`);
await page.locator('.show-card', { hasText: 'Supernatural' }).waitFor();

await ctx.close();

// 13. Offline: service worker serves the app shell
const ctx2 = await browser.newContext({ ...devices['iPhone 15'] });
const page2 = await ctx2.newPage();
page2.on('pageerror', (e) => errors.push(`[offline] ${e.message}`));
await page2.goto(BASE);
await page2.evaluate(() => navigator.serviceWorker.ready.then(() => true));
await page2.reload();
await page2.waitForFunction(() => !!navigator.serviceWorker.controller);
await ctx2.setOffline(true);
await page2.reload();
await page2.getByText('Watch slowly. Stop at the good parts.').waitFor();
await shot(page2, '14-offline');
await ctx2.close();

await browser.close();
assert.deepEqual(errors, [], `page errors: ${errors.join('\n')}`);
console.log('E2E OK');
