# Cleasy

A personal skincare and hygiene tracker that answers one question: **what do I need to do today?**
It runs in the browser, installs on Android as an app (PWA) and works offline.
All data stays on the phone; there is no server. The repository holds only generic defaults:
personal setup (profile, products, intervals) lives in the app and in backup files.

## Care score (main screen)

`score = 70 × usual + 30 × today + ahead − violations`

- **usual**: average share of required tasks done over the previous 7 days;
- **today**: share of today's required tasks done so far;
- **ahead**: +1 for every day before the deadline on tasks with the early bonus
  (bedding, pillowcases, towels), over the last 7 days, max +20;
- **violation** (retinol on the wrong day, toner on a retinol evening, a paused mask):
  −10 each, and no ahead bonus for the week.

So 70 means "usually on track, today not started", 100 means "all done", up to 120 means "ahead of schedule".

## Features

- Evening and morning routine with rules: no acid toner on retinoid or mask evenings,
  no mask on a retinoid day or the day after.
- "Every N–M days" tasks with alternating steps: pillowcase (flip → change),
  hair (e.g. regular shampoo → anti-dandruff shampoo + conditioner).
- Phased plans: the day T-shirt interval tightens week by week on its own.
- Usage counters: bath towel, bra, jeans.
- Pause a task (e.g. the mask when skin is irritated), skip for today, log on a past date.
- Intro on first launch (can be run again from Settings → Profile → Change): skin type on a drawn face —
  one type for the whole face, or paint zones (forehead, nose, chin, cheeks, under the eyes) with a colour
  or tap a zone to cycle its type; different zones make it combination skin. Then allergies (with common
  allergens to tap), age and "I don't wear a bra" (hides the bra counter). Skin notes stay in Settings.
- Products library with types (cleanser, toner, moisturizer, retinoid, SPF, …) and the skin types they suit,
  kept in sync with the routine:
  a product's "Used in" and a task's "Products" are the same link; a new product is attached to the
  matching step by type, and a step that was off is turned on.
- Each task lists the product types it uses (a moisturizer step takes moisturizers, not toners;
  clothes take none), so only fitting products are offered on both sides.
- SPF can be skipped with a reason ("not sunny", "staying in"); the first "staying in" shows a one-time
  note about UVA through windows.
- "How to apply" per task: wet with water first, how many minutes to leave on, rinse off.
- A note on every task, plus product notes, behind the ⓘ button.
- Cycle: log period start and end (also past periods with dates in Settings), cycle day,
  next period predicted from the real average or the approximate length you set.
  "Only during period" tasks: pad change every 4–6 hours (time-based), intimate wash.
- Shower as its own task. Tasks marked "do it in the shower" (hair wash, hair removal) are listed with
  the shower when they're due; checking off a shower adds +1 to the bath towel by itself.
- Hair removal (off by default: turn it on and set your own interval).
- Reminders (skeleton): a once-a-day "score and what's left" notification via Periodic Background Sync.
  Works only in the installed Android app; the phone picks the time.
  The service worker reads a copy of the data from Cache Storage (`cleasy-data/__state.json`).
- The day is closed by hand: "End day" shows a summary screen (score, what's done, go to sleep), and the
  next day starts only on "Start new day" — never by the clock. If the calendar has moved on, the app
  offers a new day after the "new day after" time (default 04:00) but doesn't switch on its own.
  No reminders are sent while the day is closed.
- Backup to a file and restore from it. Saved data picks up new default fields and renamed
  default wording on load, without touching what the user changed.
- Updates: the service worker revalidates files with the server and the app reloads once when a
  new version takes over; the version is shown at the bottom of Settings.

Ideas for later are in [BACKLOG.md](BACKLOG.md).

## Development

```
npm start        # http://localhost:8080
npm test         # scheduling and score logic tests
```

Layout:

- `engine.js`: scheduling and score logic, no DOM (tested with `node --test`);
- `defaults.js`: starting settings and tasks;
- `app.js`: the UI;
- `sw.js`: offline cache and daily reminder (bump `VERSION` when app files change).
