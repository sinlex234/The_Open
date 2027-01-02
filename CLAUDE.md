# The Open One: notes for Claude

Alex's market-news website for traders: https://the-open-one.vercel.app (repo sinlex234/The_Open, branch main).
A push to main goes live on Vercel within about a minute. Never mention Crema (Alex's other app) anywhere on this site.

## The twice-daily bug check (Jan 2, 2027: Alex asked for "a bug check like there is in Ecce")
Runs at 7:31 AM and 5:31 PM New York time as a scheduled task. It does the work itself, it doesn't only read reports:
1. Start the look on GitHub: `gh api -X POST repos/sinlex234/The_Open/actions/workflows/look.yml/dispatches -f ref=main`.
   It opens every page with today's real data on an iPhone (390), a small Android (360), a laptop (1366) and Safari's
   engine, scrolls through each page, opens every tab, taps the buttons that open something, and keeps contact sheets
   (artifact "look": `look/<screen>/<screen>/sheet-NN.jpg`, reports `look/<screen>-report.txt`, `look/speed.txt`,
   `look/health.txt`). About 20 to 40 minutes. Download with `gh api repos/sinlex234/The_Open/actions/artifacts/<id>/zip > look.zip`.
2. While it runs: read the hourly monitor's issue ("Site monitor: problems found") and run `node --test tests/*.test.js`.
3. LOOK at every contact sheet yourself, the way Alex looks at his phone: words squeezed or broken, labels sitting right on
   the text under them, anything underlined, overlapping or cut text, text touching box edges, uneven space in a box,
   stretched or empty boxes, boxes inside boxes, a lean without a direction or risk tag, the word "AI" in the site's own
   labels, error boxes, "undefined"/"NaN", stale or made-up numbers, things that didn't load. The rules are a guide;
   the pictures are the job.
4. Fix real problems on a branch `monitor-fix-<date>` from the latest main; push; wait for the four "tests" jobs
   (rules, layout, layout-extra, layout-safari). Rerun a job once if it failed only installing something.
5. When all pass: merge to main (no force-push), wait for Vercel's status to be success, confirm the live file changed.
   Alex approved (Dec 13, 2026) that the bug check publishes its own glitch fixes. Hold back (leave on the branch and say
   why) anything that changes the design, features or wording direction, or conflicts with main.
6. Add a dated line under "Bug check log" below, commit it with the fix.
7. Tell Alex in a few short plain sentences what was broken, what is now live, and anything left.

## The command center (terminal look) (Jan 2, 2027)
Alex asked for the whole site as a Bloomberg-style trading terminal (videos of terminal trading sites; "the trader needs to
know the news and impact"), then: "scrap the old site's design and add this one". The terminal is the only design now:
`terminal.css` loads after app.css on every page, `globe.js` draws the globe, and Today is a desk of windows (tiles,
headlines, globe, world markets, briefing, chart, live read, calendar, developing stories, risk, NQ movers, sessions).
Market pages are windows in a 12-column grid (.front3). Keep new work in this look: windows with title bars, dense tables
with thin row lines, monospace figures, blue accent, no boxes inside windows.

## Tools
- `tests/harness/server.mjs <repo> <port>`: the site with sample data. `LIVE_DATA=https://the-open-one.vercel.app` uses today's
  real data; `LIVE_LOCAL=explain,bg,rhyme` keeps those (paid write-ups) on sample data; `LIVE_COLD=1` forces fresh builds.
- `tests/layout.check.mjs`: the layout rules on every page and tab (`LAYOUT_SET=main|extra|safari`, `LAYOUT_PAGES`,
  `LAYOUT_WIDTHS`, `LAYOUT_PORT`). Run it on a copy of the repo (`cp -r . /tmp/lc/repo`). The rules live in `tests/audit.mjs`.
- `tests/look.mjs`: pictures + rules + load times (`OUT`, `LOOK_SCREENS`, `LOOK_PAGES`, `DEEP=1`).
- `tests/speed.mjs`: how long each page takes to show and fill, and the slowest data (`SPEED_PAGES`, `SPEED_CPU=4`).
- `tests/coldbuild.mjs "<fn&query>"`: what one data answer waits for when nothing is cached.
- `node --check app.js` is not enough: always load the page in the harness and watch for script errors.
- Leftover harness servers block ports: `pkill -f tests/harness/server.mjs`.
- The cloud workspace can't open vercel.app; GitHub Actions can (the look, speed and monitor workflows run there).

## Standing rules (Alex)
- Dark, sleek, one blue accent; Geist font. Outlined boxes with even spacing; nothing stuck to a box edge; no boxes
  inside boxes; no stretched or empty boxes. Thin lines are allowed inside tables only (Jan 2, 2027).
- Nothing is ever underlined (Jan 2, 2027). Labels always have room under them.
- The site never says "AI" in its own buttons, labels or notes (market topics like "Tech and AI" are fine).
- One "Write my…" button per page. Every lean shows one direction (higher or lower) with a High or Low risk tag, never
  "mixed", "no direction" or "paused".
- Simple words. Education, not financial advice.
- Smooth, flowing motion: pages fade out then rise in, buttons press in; plain fades when reduced motion is on.
- Must fit 360 to 2560 px, phones held sideways, zoomed browsers, 130% text, and Safari.
- Publishing: Alex (Jan 2, 2027): "Stop asking me if u can publish just publish." Publish finished work once every check passes;
  don't ask first. Never touch keys, billing or accounts; never paste secrets.
- The site must load fast: the page shows within about 2 seconds; slow boxes fill in on their own.

## Bug check log
- 2027-01-02: the command center went live behind /?terminal=1; tests/names.test.js catches a name declared twice (breaks the page but passes node --check).
- 2027-01-02: look, speed and cold-build tools added; underlines removed site-wide; cramped labels fixed; loading screen
  no longer waits for every section; last visit's data kept on the device; functions reuse the cached wire and calendar.
- 2027-01-02: every page moved into windows: market pages get their own tile rows; the live chart fills its window (the chart sits in a .chart-shell wrapper, which must flex too); closed briefings show the last session recap; Markets, Heatmaps, Calendar and Glossary are windows; Markets price tables stretch to equal heights; Levels lists go two columns on wide screens; even rows for tiles (even counts), releases and cards.
- 2027-01-02 (7:31 AM check): "Most likely" timing pill and "+2 more" no longer break onto two lines on phones; the last glossary term keeps room under its name and above the window edge (a global dl rule zeroed it); alerts card spacing evened; the status bar says "Crypto open · the rest closed" instead of "Markets open" on weekends; speed check waits for the first visit's background loading before timing the return visit (the one-process test server's queue made Today look 7-10 s slow). Left: News list can show "High risk" for a story the opened story calls "Low risk" (list drawn before the track record arrives).
