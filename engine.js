// Pure scheduling logic: no DOM, no storage. Tested with node.
// All dates are 'YYYY-MM-DD' strings in the user's local time.

const DAY = 86400000;

export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fmtUTC(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The current day as 'YYYY-MM-DD'. dayStart ('HH:MM') moves the day boundary past midnight:
 * with '04:00', 01:30 on the 5th still counts as the 4th.
 */
export function todayStr(now = new Date(), dayStart = '00:00') {
  const [h, m] = String(dayStart || '00:00').split(':').map(Number);
  now = new Date(now.getTime() - ((h || 0) * 60 + (m || 0)) * 60000);
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// ── Parts of the day ────────────────────────────────────────────

export const PARTS = ['morning', 'midday', 'evening'];

/** The parts in use: midday can be turned off, leaving just morning and evening. */
export const partsOf = (settings = {}) => (settings.middayOn === false ? ['morning', 'evening'] : PARTS);

const minutesOf = (hhmm) => {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/**
 * Which part of the day it is: 'morning' | 'midday' | 'evening'.
 * Between evening start and morning start it's still evening (staying up late), unless the day
 * was started during this night (startedTs: woke up early and tapped “Start new day”), then morning.
 */
export function dayPart(now = new Date(), settings = {}, startedTs = null) {
  const m = now.getHours() * 60 + now.getMinutes();
  const morning = minutesOf(settings.morningStart || '06:00');
  const evening = minutesOf(settings.eveningStart || '18:00');
  // without a midday part, morning lasts until the evening
  const midday = settings.middayOn === false ? evening : minutesOf(settings.middayStart || '12:00');
  if (m >= morning && m < midday) return 'morning';
  if (m >= midday && m < evening) return 'midday';
  // Night: when did it begin (the latest evening start before now)?
  const nightStart = new Date(now);
  nightStart.setHours(Math.floor(evening / 60), evening % 60, 0, 0);
  if (m < evening) nightStart.setDate(nightStart.getDate() - 1);
  return startedTs && startedTs > nightStart.getTime() ? 'morning' : 'evening';
}

export function addDays(s, n) {
  return fmtUTC(parseDate(s) + n * DAY);
}

/** Days from a to b (b − a). */
export function diffDays(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / DAY);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(s) {
  return new Date(parseDate(s)).getUTCDay();
}

const mod = (a, n) => ((a % n) + n) % n;

export function isPaused(task, date) {
  return Boolean(task.pausedUntil) && date <= task.pausedUntil;
}

export function hasStarted(task, date) {
  return !task.startDate || date >= task.startDate;
}

/** ctx is the settings plus ctx.periods (for “only during period” tasks). */
function isLive(task, date, ctx) {
  if (task.enabled === false || isPaused(task, date) || !hasStarted(task, date)) return false;
  // midday turned off in Settings: its routine is off as a whole
  if (task.timeOfDay === 'midday' && ctx?.middayOn === false) return false;
  if (task.during === 'period' && !periodStatus(ctx?.periods, date, ctx).inPeriod) return false;
  return true;
}

function eventsOf(events, taskId) {
  return events.filter((e) => e.taskId === taskId);
}

export function hasEvent(events, taskId, date, type = 'done') {
  return events.some((e) => e.taskId === taskId && e.type === type && e.date === date);
}

/** Whether a daily/weekly task is on the schedule for this date (rules not applied). */
export function isScheduled(task, date, ctx) {
  if (!isLive(task, date, ctx)) return false;
  if (task.repeat === 'daily') return true;
  if (task.repeat === 'weekly') return (task.days || []).includes(weekday(date));
  return false;
}

/**
 * Whether a task is active on this day: done, or scheduled and neither skipped nor blocked.
 * depth guards against mutual rules (A not with B, B not with A).
 */
function isActiveOn(task, date, tasksById, events, depth, ctx) {
  if (hasEvent(events, task.id, date)) return true;
  if (!isScheduled(task, date, ctx)) return false;
  if (hasEvent(events, task.id, date, 'skip')) return false;
  if (depth > 4) return true;
  return !blockReason(task, date, tasksById, events, depth + 1, ctx);
}

/** Why the task can't be done on this date (“not on the same day as” / “not on the day after” rules), or null. */
export function blockReason(task, date, tasksById, events, depth = 0, ctx = undefined) {
  const rules = task.rules || {};
  for (const id of rules.notSameDay || []) {
    const other = tasksById[id];
    if (other && isActiveOn(other, date, tasksById, events, depth, ctx)) {
      return `not on the same day as “${other.name}”`;
    }
  }
  const yesterday = addDays(date, -1);
  for (const id of rules.notDayAfter || []) {
    const other = tasksById[id];
    if (other && hasEvent(events, id, yesterday)) {
      return `“${other.name}” was yesterday`;
    }
  }
  return null;
}

/**
 * Postponed (long press on a due task → “Postpone for…”): an event { type: 'postpone', date, until }.
 * From its date until the day before `until` the task is left out of the lists and the score,
 * then it comes back as it was. Days before the postponement keep their history.
 * Returns the date it comes back, or null.
 */
export function postponedUntil(events, taskId, date) {
  let until = null;
  for (const e of events) {
    if (e.taskId === taskId && e.type === 'postpone' && e.date <= date && date < e.until && (!until || e.until > until)) until = e.until;
  }
  return until;
}

/** How many days a task may be postponed at most: the slack in its interval (max − min), at least 1. */
export function postponeMax(info) {
  return Math.max(1, (info.max ?? 1) - (info.min ?? 0));
}

/** Interval bounds for a step, taking the phased plan into account (phases count from settings.planStart). */
export function stepBounds(task, stepIndex, date, settings) {
  const step = task.steps[stepIndex];
  if (task.phases && task.phases.length && settings && settings.planStart) {
    const day = diffDays(settings.planStart, date);
    let current = null;
    for (const ph of [...task.phases].sort((a, b) => a.fromDay - b.fromDay)) {
      if (day >= ph.fromDay) current = ph;
    }
    if (current) return { min: current.min, max: current.max, phase: current };
  }
  return { min: step.min, max: step.max, phase: null };
}

function classify(since, min, max) {
  if (since < min) return 'early';
  if (since < max) return 'window';
  if (since === max) return 'due';
  return 'overdue';
}

/**
 * Which step of an alternating task comes next after these check-offs (sorted by date, then time).
 * A check-off can say which step was actually done (e.step: done the regular wash instead of the
 * anti-dandruff one); then the turn goes on from that step, so the skipped one stays next.
 * Without e.step it's the step whose turn it was. task.nextStep ({ index, date, ts }, set in the editor)
 * says “from here on the next step is this one”.
 */
export function stepWalk(task, done) {
  const n = task.steps.length;
  const ov = task.nextStep;
  let cur = mod(task.stepOffset || 0, n);
  let applied = !ov;
  const lastByStep = {};
  const steps = [];
  for (const e of done) {
    if (!applied && (e.date > ov.date || (e.date === ov.date && e.ts > ov.ts))) { cur = mod(ov.index, n); applied = true; }
    const s = Number.isInteger(e.step) && e.step >= 0 && e.step < n ? e.step : cur;
    steps.push(s);
    lastByStep[s] = e.date;
    cur = (s + 1) % n;
  }
  if (!applied) cur = mod(ov.index, n);
  return { next: cur, lastByStep, steps };
}

/**
 * The step whose turn it is on a date: the next one in turn, unless a step with “at least every
 * N days” (step.maxGap) has gone that long without being done (anti-dandruff twice a week).
 */
function dueStep(task, walk, date) {
  let best = walk.next, worst = 0;
  task.steps.forEach((st, i) => {
    const last = walk.lastByStep[i];
    if (!st.maxGap || !last || i === walk.next) return;
    const over = diffDays(last, date) - st.maxGap;
    if (over >= 0 && over + 1 > worst) { worst = over + 1; best = i; }
  });
  return best;
}

/**
 * State of an “every N–M days” task on a date.
 * Computed from events BEFORE that date, so checking it off today doesn't move it out of its list.
 */
export function cycleInfo(task, events, date, settings) {
  const n = task.steps.length;
  const all = eventsOf(events, task.id)
    .filter((e) => e.type === 'done')
    .sort((a, b) => (a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1));
  const before = all.filter((e) => e.date < date);
  const today = all.filter((e) => e.date === date);

  const walkBefore = stepWalk(task, before);
  const stepIndex = dueStep(task, walkBefore, date);
  const walkAll = stepWalk(task, all);
  let last = task.lastDate || null;
  if (before.length) {
    const d = before[before.length - 1].date;
    if (!last || d > last) last = d;
  }
  const { min, max, phase } = stepBounds(task, stepIndex, date, settings);
  const since = last ? diffDays(last, date) : null;
  let status = last === null ? 'unknown' : classify(since, min, max);
  // “Change after being ill” (toothbrush): an illness that ended since the last time makes it due now
  const ill = task.afterIllness ? lastIllnessEnd(settings?.illnesses, date) : null;
  const afterIllness = Boolean(ill && (last === null || last < ill));
  if (afterIllness && status !== 'overdue') status = 'due';
  const doneTodayStepIndex = today.length ? walkAll.steps[walkAll.steps.length - 1] : null;

  return {
    stepIndex,
    step: task.steps[stepIndex],
    nextStepIndex: dueStep(task, walkAll, addDays(date, 1)),
    min,
    max,
    phase,
    last,
    since,
    status,
    daysLeft: status === 'early' ? min - since : 0,
    overBy: status === 'overdue' ? since - max : 0,
    doneToday: today.length > 0,
    doneTodayStep: today.length ? task.steps[doneTodayStepIndex] : null,
    doneTodayStepIndex,
    doneTodayEvent: today.length ? today[today.length - 1] : null,
    afterIllness,
  };
}

/** State of a usage-based task (towel, jeans): uses since the last change. */
export function usesInfo(task, events) {
  const evs = eventsOf(events, task.id).sort((a, b) => a.ts - b.ts);
  let lastDoneTs = -Infinity;
  let lastDoneDate = task.lastDate || null;
  for (const e of evs) {
    if (e.type === 'done') {
      lastDoneTs = e.ts;
      lastDoneDate = e.date;
    }
  }
  const count = (lastDoneTs === -Infinity ? task.seedUses || 0 : 0) +
    evs.filter((e) => e.type === 'use' && e.ts > lastDoneTs).length;
  return { count, lastDoneDate, status: classify(count, task.min, task.max) };
}

/** An “every N–M hours” task (pad): based on the time of the last check-off. */
export function hoursInfo(task, events, nowMs) {
  let last = null;
  for (const e of events) {
    if (e.taskId === task.id && e.type === 'done' && (last === null || e.ts > last)) last = e.ts;
  }
  if (last === null) return { last: null, sinceH: null, status: 'unknown' };
  const sinceH = (nowMs - last) / 3600000;
  const status = sinceH < task.minH ? 'early' : sinceH < task.maxH ? 'window' : 'overdue';
  return { last, sinceH, status, from: last + task.minH * 3600000, until: last + task.maxH * 3600000 };
}

// ── Menstrual cycle ─────────────────────────────────────────────
// periods: [{ start: 'YYYY-MM-DD', end?: 'YYYY-MM-DD' }]

export function periodStatus(periods, date, settings = {}) {
  const periodLength = settings.periodLength || 5;
  const past = (periods || []).filter((p) => p.start <= date).sort((a, b) => (a.start < b.start ? -1 : 1));
  if (!past.length) return { known: false, inPeriod: false };
  // average cycle length over the last 6 cycles; implausible values are dropped
  const lengths = [];
  for (let i = Math.max(1, past.length - 6); i < past.length; i++) {
    const L = diffDays(past[i - 1].start, past[i].start);
    if (L >= 15 && L <= 60) lengths.push(L);
  }
  const avg = lengths.length
    ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length)
    : settings.cycleLength || 28;
  const last = past[past.length - 1];
  const dayOfCycle = diffDays(last.start, date) + 1;
  // If no end is logged, assume it's ongoing, but no longer than the usual length + 3 days (in case it wasn't logged)
  const inPeriod = last.end ? date <= last.end : dayOfCycle <= periodLength + 3;
  const nextStart = addDays(last.start, avg);
  return {
    known: true, inPeriod, dayOfCycle, last, avg, nextStart,
    daysToNext: diffDays(date, nextStart),
    endOpen: !last.end && inPeriod,
  };
}

// ── Illness ─────────────────────────────────────────────────────
// illnesses: [{ start: 'YYYY-MM-DD', end?: 'YYYY-MM-DD' }]; no end = still ill

/** Whether the user is ill on this date, and since when. */
export function illnessStatus(illnesses, date) {
  // the end date is the day you felt better: from then on it's over (and the toothbrush is due)
  const cur = (illnesses || []).filter((x) => x.start <= date && (!x.end || x.end > date))
    .sort((a, b) => (a.start < b.start ? 1 : -1))[0];
  return cur ? { ill: true, current: cur, day: diffDays(cur.start, date) + 1, endOpen: !cur.end } : { ill: false };
}

/** The end date of the latest illness that is over by this date (end ≤ date), or null. */
export function lastIllnessEnd(illnesses, date) {
  let best = null;
  for (const x of illnesses || []) if (x.end && x.end <= date && (!best || x.end > best)) best = x.end;
  return best;
}

export function onceInfo(task, events) {
  return { done: eventsOf(events, task.id).some((e) => e.type === 'done') };
}

// ── Care score ──────────────────────────────────────────────────
// score = 70 × usual (average share done over the previous 7 days)
//       + 30 × today (share done today)
//       + ahead (+1 per day before the deadline for earlyBonus tasks, over 7 days, max +20)
//       − 10 per schedule violation in the last 7 days (and then no ahead bonus).

export const SCORE = { base: 70, today: 30, aheadMax: 20, violation: 10, window: 7 };

/** How much a task weighs in the score. Tasks without a level are “normal”. */
export const IMPORTANCE = { low: 0.5, normal: 1, high: 2 };
export const importanceOf = (t) => IMPORTANCE[t.importance] ?? 1;

/**
 * How much a late interval task (every N–M days, after N–M uses) costs while it isn't done:
 * nothing on its deadline, then it grows with how late it is compared to the interval, up to the cost
 * of one missed daily task. Bedding every 7–14 days: a day late ≈ 0.07, a week ≈ 0.5, two weeks or more 1.
 */
export function lateness(overBy, max) {
  if (!overBy || overBy <= 0) return 0;
  return Math.min(1, overBy / Math.max(1, max));
}
/** An illness-triggered change (toothbrush) costs this much until it's done. */
const AFTER_ILLNESS = 0.5;

/** Required tasks for a date and whether they're done. today=true also includes tasks never logged. */
export function dayRequired(tasks, events, date, settings, { today = false, nowMs = null } = {}) {
  const map = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const items = [];
  for (const t of tasks) {
    if (t.enabled === false) continue;
    if (t.repeat === 'daily' || t.repeat === 'weekly') {
      if (t.optional || !isScheduled(t, date, settings)) continue;
      const done = hasEvent(events, t.id, date);
      if (!done && (hasEvent(events, t.id, date, 'skip') || blockReason(t, date, map, events, 0, settings))) continue;
      items.push({ t, done, stake: 1 });
    } else if (t.repeat === 'hours') {
      if (!today || nowMs === null || !isLive(t, date, settings)) continue;
      const info = hoursInfo(t, events, nowMs);
      if (info.status === 'overdue' || info.status === 'unknown') items.push({ t, done: false, info, stake: 1 });
      else if (hasEvent(events, t.id, date)) items.push({ t, done: true, info, stake: 1 });
    } else if (t.repeat === 'cycle') {
      if (!isLive(t, date, settings)) continue;
      const info = cycleInfo(t, events, date, settings);
      if (!info.doneToday && postponedUntil(events, t.id, date)) continue; // postponed: no penalty
      if (info.status === 'due' || info.status === 'overdue' || (today && info.status === 'unknown')) {
        // never logged: listed so it gets a first date, but it costs nothing yet
        const stake = info.status === 'unknown' ? 0
          : Math.max(lateness(info.overBy, info.max), info.afterIllness ? AFTER_ILLNESS : 0);
        items.push({ t, done: info.doneToday, info, stake });
      }
    } else if (t.repeat === 'uses') {
      if (!isLive(t, date, settings)) continue;
      const before = events.filter((e) => e.taskId !== t.id || e.date < date || (e.date === date && e.type !== 'done'));
      const info = usesInfo(t, before);
      if (info.status === 'due' || info.status === 'overdue') {
        items.push({ t, done: hasEvent(events, t.id, date), stake: lateness(info.count - t.max, t.max) });
      }
    }
  }
  return items;
}

/**
 * Share of a day's tasks done, weighted: a done task counts its importance; one not done counts
 * its importance × how much it costs (a missed daily task in full, a late interval task by lateness).
 */
export function ratio(items) {
  let got = 0, of = 0;
  for (const x of items) {
    const w = importanceOf(x.t);
    if (x.done) { got += w; of += w; } else of += w * (x.stake ?? 1);
  }
  return of ? got / of : 1;
}

/**
 * How much of a past day's tasks got done (0–1, weighted like the score), or null when nothing was due.
 * cache (a Map) keeps the result per date, for the calendar, where every day's score looks back a week.
 */
export function dayRatio(tasks, events, date, settings, { area = null, cache = null } = {}) {
  const key = `${area || ''}|${date}`;
  if (cache?.has(key)) return cache.get(key);
  const r = ratio(dayRequired(tasks, events, date, settings).filter((x) => !area || x.t.area === area));
  cache?.set(key, r);
  return r;
}

/** “Done” check-offs in a range: which were ahead of schedule and which broke it. */
export function judgeEvents(tasks, events, from, to, settings) {
  const map = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const ahead = [], violations = [];
  const seen = new Set();
  for (const e of [...events].sort((a, b) => a.ts - b.ts)) {
    if (e.type !== 'done' || e.date < from || e.date > to) continue;
    const t = map[e.taskId];
    // a task that was turned off isn't judged: its old check-offs don't count against the schedule
    if (!t || t.enabled === false) continue;
    if (t.repeat === 'daily' || t.repeat === 'weekly') {
      const reason = !isScheduled(t, e.date, settings)
        ? (isPaused(t, e.date) ? 'paused' : 'off schedule')
        : blockReason(t, e.date, map, events, 0, settings);
      if (reason) violations.push({ t, date: e.date, reason });
    } else if (!t.earlyBonus) {
      continue;
    } else if (t.repeat === 'cycle') {
      const key = t.id + e.date;
      if (seen.has(key)) continue;
      seen.add(key);
      const info = cycleInfo(t, events, e.date, settings);
      if (info.status === 'early' || info.status === 'window') ahead.push({ t, date: e.date, days: info.max - info.since });
    } else if (t.repeat === 'uses') {
      const info = usesInfo(t, events.filter((x) => x.ts < e.ts));
      if (info.status === 'early' || info.status === 'window') ahead.push({ t, date: e.date, days: t.max - info.count });
    }
  }
  return { ahead, violations };
}

/** The score for all tasks, or for one area (area: its id); rules between tasks still see every task. */
export function careScore(tasks, events, date, settings, nowMs = null, { area = null, cache = null } = {}) {
  const mine = (x) => !area || x.t.area === area;
  const todayItems = dayRequired(tasks, events, date, settings, { today: true, nowMs }).filter(mine);
  const past = [];
  for (let i = 1; i <= SCORE.window; i++) {
    const d = addDays(date, -i);
    if (settings.startedAt && d < settings.startedAt) break;
    past.push(dayRatio(tasks, events, d, settings, { area, cache }));
  }
  const usual = past.length ? past.reduce((a, b) => a + b, 0) / past.length : 1;
  const judged = judgeEvents(tasks, events, addDays(date, -(SCORE.window - 1)), date, settings);
  const ahead = judged.ahead.filter(mine), violations = judged.violations.filter(mine);
  const base = SCORE.base * usual;
  const today = SCORE.today * ratio(todayItems);
  const bonus = violations.length ? 0 : Math.min(SCORE.aheadMax, ahead.reduce((s, a) => s + a.days, 0));
  const penalty = SCORE.violation * violations.length;
  return {
    score: Math.max(0, Math.round(base + today + bonus - penalty)),
    base: Math.round(base), today: Math.round(today), bonus, penalty,
    ahead, violations, todayItems, pastDays: past.length,
  };
}
