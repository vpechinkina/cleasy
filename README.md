# Afterglow

_Formerly Cleasy: data saved under the old name is picked up automatically, and old backups load as before._

A personal tracker for routines and habits in any area of life (it started with hygiene and skincare)
that answers one question: **what do I need to do today?**
It runs in the browser, installs on Android as an app (PWA) and works offline.
All data stays on the phone; there is no server. The repository holds only generic defaults:
personal setup (profile, products, intervals) lives in the app and in backup files.

## Care score (main screen)

`score = 70 × usual + 30 × today + ahead − violations`

- **usual**: average share of required tasks done over the previous 7 days;
- **today**: share of today's required tasks done so far;
- the shares are weighted by **importance** (set per task: nice to have ×0.5, normal ×1, important ×2),
  and a late interval task costs according to **how late** it is compared to its interval: nothing on the
  deadline, then growing up to the cost of one missed daily task. Bedding every 7–14 days: a day late ≈ 0.07,
  a week late 0.5, two weeks or more 1. A task never logged yet costs nothing;
- **ahead**: +1 for every day before the deadline on tasks with the early bonus
  (bedding, pillowcases, towels), over the last 7 days, max +20;
- **violation** (retinol on the wrong day, toner on a retinol evening, a paused mask):
  −10 each, and no ahead bonus for the week.

So 70 means "usually on track, today not started", 100 means "all done", up to 120 means "ahead of schedule".
With Today filtered to one area, the score is that area's.

## Features

- Areas of life: tasks belong to an area (Hygiene comes with the app; add Health, Home or anything else
  in Settings → Areas, with an emoji, and reorder or delete them; a deleted area's tasks move to the one above).
  Inside an area a task can have a group (Face, Teeth, Hair, …) that sorts All tasks. A task's area and group
  are set in its editor. Today shows all areas or one, picked with the chips above the lists.
- Every task has a time of day (morning, midday, evening or any time) and a repeat: every day, on weekdays,
  every N–M days, after N–M uses, every N–M hours, or once.
- Ready-made areas in Settings → Areas: Health (supplements and pills by time of day, check-ups, contact lenses,
  first-aid kit), Home (plants, kitchen sponge, fridge, kettle, water filter, cleaning, washing machine, smoke alarm)
  and Pets (feeding, water, litter, flea and worm treatment, vet). Tick the tasks you want; interval tasks count
  from the day they're added, so a dentist visit every 6 months isn't due right away.
- The phone's back button: closes a dialog, leaves a task or product editor, and on the main tabs
  gives a light buzz and “Tap back again to exit”; a second tap within 2 seconds closes the app.
- Daily and weekly tasks can say when to take them relative to food: on an empty stomach, before, with or after food.
- Parts of the day: morning, midday and evening routines. The current part is shown first; an earlier
  part stays open while something is left; later parts are folded until their time comes, so the evening
  routine doesn't show up in the morning. The start times are set in Settings on a 12-hour clock dial
  (hour, then minutes). After midnight it's still evening until you start a new day; a day started
  before morning time counts as morning. Midday can be turned off, leaving just morning and evening.
- Every task can have an emoji shown before its name (set in the task editor; defaults come with one).
  People emoji follow the skin tone and gender chosen in Settings → Look.
- Hair: wash, hairbrush and combs, haircut. Towels: face, hand and bath.
- Light, dark or phone theme, chosen in Settings.
- Teeth: brushing in the morning and in the evening routine (one task each), toothbrush change every 2–3 months.
- Evening and morning routine with rules: no acid toner on retinoid or mask evenings,
  no mask on a retinoid day or the day after.
- "Every N–M days" tasks with alternating steps: pillowcase (flip → change),
  hair (e.g. regular shampoo → anti-dandruff shampoo + conditioner).
  A checked-off step can be changed to the one actually done ("actually did: regular shampoo"):
  the turn goes on from it, so the skipped step stays next. A step can also have "at least every N days"
  (anti-dandruff twice a week: 4): when it has waited that long it comes up out of turn.
- Phased plans: the day T-shirt interval tightens week by week on its own.
- Bath towel: counted by the showers you check off; it joins the lists when it's time to change.
- Bra in the daily routine: check it off on days you wear it, put it in the laundry after 2–3 wears.
  In Settings: every day, some days (with "not today"), or not at all (hidden).
- Laundry guide in All tasks: how many wears jeans, sweaters, hoodies and different fabrics take.
  Anything can still be counted with an "After N–M uses" task.
- Pause a task (e.g. the mask when skin is irritated), skip for today, log on a past date.
- Days tab: a month calendar with each day's care score, coloured by how much of that day's tasks got done.
  Tap a day to see it and fix it: check tasks off or undo them, change which step was done,
  or log something else as done that day.
- Long press on a task in Due → "Postpone for…": from 1 day up to the slack in its interval (max − min,
  e.g. bedding every 7–14 days → up to 7). No penalty: it's off the lists and the score until then and
  waits in "Coming up" with "bring back". The days before the postponement keep their history.
- Did it earlier but forgot to check it off? Long press on a task in Due or "Can do today" → "Already done":
  yesterday, 2–3 days ago or any date since the last time. The schedule counts from that day.
- Profile: age, skin type (for combination skin: a type per zone — forehead, nose, chin, cheeks,
  under the eyes), allergies, notes,
  how often you wear a bra.
- Products library with types (cleanser, toner, moisturizer, retinoid, SPF, …) and the skin types they suit,
  kept in sync with the routine:
  a product's "Used in" and a task's "Products" are the same link; a new product is attached to the
  matching step by type, and a step that was off is turned on.
- Each task lists the product types it uses (a moisturizer step takes moisturizers, not toners;
  clothes take none), so only fitting products are offered on both sides.
- SPF can be skipped with a reason ("not sunny", "staying in"); the first "staying in" shows a one-time
  note about UVA through windows.
- "How to apply" per task: wet with water first, how many minutes to leave on, rinse off.
- A note on every task, plus product notes, behind the ⓘ button. Tasks are done top to bottom: checking
  off a task whose details are open folds them and opens the details of the next task still to do.
- Steps that use products have general names (Cleansing, Toning, Moisturizing, Sun protection, …);
  the attached products are shown in a line under the name. Changing a product's type moves it to the
  steps that take the new type.
- "How are you feeling?" on the Today screen, once a day: Fine (folds the card to the cycle line),
  Period started, or I'm ill. Being ill lasts until "Feeling better"; tasks marked "change after being
  ill" (the toothbrush, by default) then come up as due. Past illnesses can be added in Settings → Health.
- Cycle: log period start and end (also past periods with dates in Settings), cycle day,
  next period predicted from the real average or the approximate length you set.
  "Only during period" tasks: pad change every 4–6 hours (time-based), intimate wash.
- Shower as its own task. Tasks marked "do it in the shower" (hair wash) are listed with
  the shower when they're due; checking off a shower adds +1 to the bath towel by itself.
- Hair removal per area: legs, underarms, bikini area, arms, face (all off by default: turn on the ones
  you do and set your own interval).
- Settings are split into Info, Clothes, Timings, Health (cycle and illness), Look and App.
- Reminders (skeleton): a once-a-day "score and what's left" notification via Periodic Background Sync.
  Works only in the installed Android app; the phone picks the time.
  The service worker reads a copy of the data from Cache Storage (`afterglow-data/__state.json`).
- The day is closed by hand: "End day" shows a summary screen (score, what's done, go to sleep), and the
  next day starts only on "Start new day" — never by the clock. If the calendar has moved on, the app
  offers a new day after the "new day after" time (default 04:00) but doesn't switch on its own.
  No reminders are sent while the day is closed.
- Backup to a file and restore from it. Saved data picks up new default fields and renamed
  default wording on load, without touching what the user changed.
- Updates: the service worker revalidates files with the server and the app reloads once when a
  new version takes over; the version is shown in Settings → App.

Ideas for later are in [BACKLOG.md](BACKLOG.md).

## Development

```
npm start        # http://localhost:8080
npm test         # scheduling, score and data migration tests
```

Layout:

- `engine.js`: scheduling and score logic, no DOM (tested with `node --test`);
- `migrate.js`: brings saved data and backups from older versions up to date, no DOM (tested);
- `defaults.js`: starting settings, areas and tasks;
- `app.js`: the UI;
- `sw.js`: offline cache and daily reminder (bump `VERSION` when app files change).
