# Slow TV

A small iPhone web app for watching several shows side by side at a slow pace:
it stops at natural story breaks instead of cliffhangers, rests between seasons the way the original audience did,
and keeps series watching to a weekly budget (5 hours by default).

**▶ Open it now: [abhinav-negi.github.io/slow-tv](https://abhinav-negi.github.io/slow-tv/)**

<img src="docs/watch-now.png" alt="Watch now screen" width="260"> &nbsp; <img src="docs/lineup.png" alt="Lineup screen" width="260">

## Install on iPhone
1. Open the link above in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open Slow TV from the home screen. It runs full-screen and works offline.

Your data stays on the phone (no account, no server). Use **Settings → Export backup** now and then.

## How it works
- **Watch now.** Pick how much time you have (and whether you're eating). Slow TV picks a show and tells you exactly
  which episodes to watch and where to stop. A chunk never ends on a cliffhanger or in the middle of a two-parter.
- **Lineup.** There are Heavy, Medium and Easy slots, each with an "Up next" queue. Pause a show any time; your place is saved.
- **Season breaks.** Where the original audience waited (a summer hiatus, a winter break), the show rests for a
  compressed version of that wait. For example, Supernatural's 5 months after Season 1 becomes 25 days. Other shows fill the gap, and you
  can always skip a break.
- **Weekly budget.** It's split between the active shows. Going over is allowed: the app only tells you.
- **Finale sprint.** The final stretch of a show is outside the budget, so you can sprint to the end.
- **Story-arc mode (optional, per show).** Copy a prompt into Claude and paste Claude's coded reply back.
  This gives a spoiler-free map of every episode (arc ends, safe stops, cliffhangers, easygoing episodes). No API key is needed.

Show data comes from [TVmaze](https://www.tvmaze.com) (CC BY-SA). Broadcast slot lengths (60/30 min) are trimmed to an
estimated ad-free length; you can set the real length per show.

## Development
No build step and no dependencies: plain ES modules served as static files.

```bash
python3 -m http.server 8765        # then open http://localhost:8765
node --test tests/*.test.js        # planner + arc-map unit tests
node tests/e2e.mjs ./e2e-shots     # Playwright smoke test (needs the server running)
```

After changing app files, bump `VERSION` in `sw.js` so installed copies pick up the update.
