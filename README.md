# Cleasy

A personal skincare and hygiene tracker that answers one question: **what do I need to do today?**
It runs in the browser, installs on Android as an app (PWA) and works offline.
All data stays on the phone; there is no server.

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

- Evening and morning routine with rules: no toner on retinol or mask evenings,
  no mask on a retinol day or the day after.
- "Every N–M days" tasks with alternating steps: pillowcase (flip → change),
  hair (regular shampoo → shampoo + Mycoseb + conditioner).
- Phased plans: the day T-shirt interval tightens week by week on its own.
- Usage counters: bath towel, bra, jeans.
- Pause a task (e.g. the mask when skin is irritated), skip for today, log on a past date.
- A note on every task: which product it is and how to use it.
- Cycle: log period start and end, cycle day, next period predicted from the average length.
  "Only during period" tasks: pad change every 4–6 hours (time-based), intimate wash.
- Hair removal (off by default: turn it on and set your own interval).
- Reminders (skeleton): a once-a-day "score and what's left" notification via Periodic Background Sync.
  Works only in the installed Android app; the phone picks the time.
  The service worker reads a copy of the data from Cache Storage (`cleasy-data/__state.json`).
- Backup to a file and restore from it.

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
