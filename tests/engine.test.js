import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  todayStr, addDays, diffDays, weekday, isScheduled, blockReason, cycleInfo, usesInfo,
  careScore, dayRequired, periodStatus, hoursInfo, dayPart, illnessStatus, lastIllnessEnd, postponedUntil, postponeMax, lateness,
} from '../engine.js';
import { DEFAULT_TASKS, DEFAULT_SETTINGS } from '../defaults.js';

// Test setup: the generic defaults with a typical routine switched on.
const SETTINGS = { ...DEFAULT_SETTINGS, planStart: '2026-11-28' };
const overrides = {
  mask: { enabled: true },
  tonic: { enabled: true },
  retinol: { enabled: true, startDate: '2026-12-22' },
  hair: { steps: [{ label: 'Regular shampoo', min: 2, max: 3 }, { label: 'Anti-dandruff shampoo + conditioner', min: 2, max: 3 }] },
  pillowcase: { lastDate: '2026-11-28' },
  daytee: {
    steps: [{ label: 'Change', min: 2, max: 3 }],
    phases: [{ fromDay: 0, min: 2, max: 3 }, { fromDay: 14, min: 1, max: 2 }, { fromDay: 28, min: 1, max: 1 }],
  },
};
const tasks = JSON.parse(JSON.stringify(DEFAULT_TASKS)).map((t) => ({ ...t, ...overrides[t.id] }));
const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
let ts = 0;
const ev = (taskId, date, type = 'done') => ({ id: String(++ts), taskId, date, type, ts });

// ── Dates ───────────────────────────────────────────────────────

test('date helpers', () => {
  assert.equal(addDays('2026-11-28', 4), '2026-12-02');
  assert.equal(diffDays('2026-11-28', '2026-12-05'), 7);
  assert.equal(weekday('2026-11-28'), 6); // Saturday
  assert.equal(addDays('2027-03-27', 2), '2027-03-29'); // DST switch doesn't break it
});

test('custom day start: late night still counts as the previous day', () => {
  const lateNight = new Date(2026, 11, 5, 1, 30); // 5 Dec, 01:30 local time
  assert.equal(todayStr(lateNight), '2026-12-05');
  assert.equal(todayStr(lateNight, '04:00'), '2026-12-04');
  assert.equal(todayStr(new Date(2026, 11, 5, 4, 0), '04:00'), '2026-12-05');
  assert.equal(todayStr(new Date(2026, 0, 1, 2, 0), '03:30'), '2025-12-31'); // across a year boundary
});

// ── Evening routine rules ───────────────────────────────────────

test('retinol: Tue and Fri, only from its start date', () => {
  assert.equal(isScheduled(byId.retinol, '2026-12-15'), false); // Tuesday before start
  assert.equal(isScheduled(byId.retinol, '2026-12-22'), true); // Tuesday
  assert.equal(isScheduled(byId.retinol, '2026-12-23'), false); // Wednesday
  assert.equal(isScheduled(byId.retinol, '2026-12-25'), true); // Friday
});

test('toner is off on retinol evenings', () => {
  assert.match(blockReason(byId.tonic, '2026-12-22', byId, []), /Retinoid/);
  assert.equal(blockReason(byId.tonic, '2026-12-23', byId, []), null);
  // retinol skipped → toner is fine
  assert.equal(blockReason(byId.tonic, '2026-12-22', byId, [ev('retinol', '2026-12-22', 'skip')]), null);
});

test('toner is off on mask evenings (Sunday)', () => {
  assert.match(blockReason(byId.tonic, '2026-11-29', byId, []), /Exfoliation/);
});

test('mask: not on a retinol day and not the day after', () => {
  const mask = { ...byId.mask, days: [3] }; // moved to Wednesday
  const map = { ...byId, mask };
  assert.match(blockReason(mask, '2026-12-23', map, [ev('retinol', '2026-12-22')]), /yesterday/);
  assert.equal(blockReason(mask, '2026-12-23', map, []), null); // no retinol yesterday
  const maskTue = { ...byId.mask, days: [2] };
  assert.match(blockReason(maskTue, '2026-12-22', { ...byId, mask: maskTue }, []), /same day/);
});

// ── Every N–M days ──────────────────────────────────────────────

test('hair alternates and the order survives a late wash', () => {
  const hair = byId.hair;
  let events = [ev('hair', '2026-11-28')];
  let info = cycleInfo(hair, events, '2026-11-29', SETTINGS);
  assert.equal(info.status, 'early');
  assert.equal(info.step.label, 'Anti-dandruff shampoo + conditioner');
  assert.equal(cycleInfo(hair, events, '2026-11-30', SETTINGS).status, 'window');
  assert.equal(cycleInfo(hair, events, '2026-12-01', SETTINGS).status, 'due');
  info = cycleInfo(hair, events, '2026-12-04', SETTINGS);
  assert.equal(info.status, 'overdue');
  assert.equal(info.step.label, 'Anti-dandruff shampoo + conditioner');
  events = [...events, ev('hair', '2026-12-04')];
  info = cycleInfo(hair, events, '2026-12-05', SETTINGS);
  assert.equal(info.step.label, 'Regular shampoo');
});

test('checking off today keeps the task in its list', () => {
  const events = [ev('hair', '2026-11-28'), ev('hair', '2026-12-01')];
  const info = cycleInfo(byId.hair, events, '2026-12-01', SETTINGS);
  assert.equal(info.doneToday, true);
  assert.equal(info.status, 'due');
  assert.equal(info.doneTodayStep.label, 'Anti-dandruff shampoo + conditioner');
});

test('hair: a wash logged as another step keeps the skipped step next', () => {
  const hair = byId.hair;
  // the anti-dandruff wash was due, but only the regular shampoo was done
  const events = [ev('hair', '2026-11-28'), { ...ev('hair', '2026-12-01'), step: 0 }];
  let info = cycleInfo(hair, events, '2026-12-01', SETTINGS);
  assert.equal(info.doneTodayStep.label, 'Regular shampoo');
  info = cycleInfo(hair, events, '2026-12-03', SETTINGS);
  assert.equal(info.step.label, 'Anti-dandruff shampoo + conditioner');
});

test('hair: a step with “at least every N days” comes up when it has waited that long', () => {
  const hair = { ...byId.hair, steps: [byId.hair.steps[0], { ...byId.hair.steps[1], maxGap: 4 }] };
  // anti-dandruff on the 1st: by turn the regular wash is next
  let events = [{ ...ev('hair', '2026-12-01'), step: 1 }];
  assert.equal(cycleInfo(hair, events, '2026-12-03', SETTINGS).step.label, 'Regular shampoo');
  // the anti-dandruff turn was done as regular twice: 4 days after the 1st it's anti-dandruff
  events = [...events, { ...ev('hair', '2026-12-03'), step: 0 }, { ...ev('hair', '2026-12-04'), step: 0 }];
  assert.equal(cycleInfo(hair, events, '2026-12-05', SETTINGS).step.label, 'Anti-dandruff shampoo + conditioner');
  // by turn it's the regular wash, but 4 days have passed since the anti-dandruff one: it wins
  events = [{ ...ev('hair', '2026-12-01'), step: 1 }];
  assert.equal(cycleInfo(hair, events, '2026-12-05', SETTINGS).step.label, 'Anti-dandruff shampoo + conditioner');
});

test('next step picked in the editor applies from then on', () => {
  const hair = { ...byId.hair, nextStep: { index: 0, date: '2026-12-02', ts: 1e15 } };
  const events = [{ ...ev('hair', '2026-12-01'), step: 1 }, { ...ev('hair', '2026-11-28'), step: 0 }];
  assert.equal(cycleInfo(hair, events, '2026-12-03', SETTINGS).step.label, 'Regular shampoo');
});

test('pillowcase: flip, then change', () => {
  const p = byId.pillowcase;
  let info = cycleInfo(p, [], '2026-12-01', SETTINGS);
  assert.equal(info.step.label, 'Flip');
  assert.equal(info.status, 'window');
  info = cycleInfo(p, [ev('pillowcase', '2026-12-01')], '2026-12-05', SETTINGS);
  assert.equal(info.step.label, 'Change');
  assert.equal(info.status, 'due');
});

test('next step can be picked manually via stepOffset', () => {
  const p = { ...byId.pillowcase, stepOffset: 1 };
  assert.equal(cycleInfo(p, [], '2026-12-01', SETTINGS).step.label, 'Change');
});

test('day T-shirt moves to the next phase of the plan', () => {
  const t = byId.daytee;
  const w1 = cycleInfo(t, [ev('daytee', '2026-12-09')], '2026-12-10', SETTINGS); // day 12
  assert.deepEqual([w1.min, w1.max], [2, 3]);
  const w3 = cycleInfo(t, [ev('daytee', '2026-12-14')], '2026-12-15', SETTINGS); // day 17 → weeks 3–4
  assert.deepEqual([w3.min, w3.max, w3.status], [1, 2, 'window']);
  const w5 = cycleInfo(t, [ev('daytee', '2026-12-28')], '2026-12-29', SETTINGS); // day 31
  assert.deepEqual([w5.min, w5.max, w5.status], [1, 1, 'due']);
});

test('unknown last date', () => {
  assert.equal(cycleInfo(byId.facetowel, [], '2026-11-28', SETTINGS).status, 'unknown');
});

// ── After N–M uses ──────────────────────────────────────────────

test('bath towel: use count resets on change', () => {
  const t = byId.bathtowel;
  let events = [ev('bathtowel', '2026-11-28', 'use'), ev('bathtowel', '2026-11-30', 'use'), ev('bathtowel', '2026-12-01', 'use')];
  assert.deepEqual(usesInfo(t, events), { count: 3, lastDoneDate: null, status: 'window' });
  events = [...events, ev('bathtowel', '2026-12-02', 'use')];
  assert.equal(usesInfo(t, events).status, 'due');
  events = [...events, ev('bathtowel', '2026-12-02', 'done')];
  assert.equal(usesInfo(t, events).count, 0);
  assert.equal(usesInfo(t, events).status, 'early');
});

// ── Care score ──────────────────────────────────────────────────

const S = { ...SETTINGS, startedAt: '2026-11-28' };
// Minimal set: daily face wash + bedding every 7–14 days + retinol Tue/Fri
const mini = [
  { id: 'wash', name: 'Wash', repeat: 'daily', timeOfDay: 'evening' },
  { id: 'bedding', name: 'Bedding', repeat: 'cycle', earlyBonus: true, lastDate: '2026-11-28', steps: [{ label: 'Change', min: 7, max: 14 }] },
  { id: 'retinol', name: 'Retinol', repeat: 'weekly', days: [2, 5], timeOfDay: 'evening' },
];
const washDays = (from, n) => Array.from({ length: n }, (_, i) => ev('wash', addDays(from, i)));

test('score: a clean week, nothing done yet today → 70', () => {
  // washed 28.11–04.12; retinol on Tue 01.12 and Fri 04.12
  const events = [...washDays('2026-11-28', 7), ev('retinol', '2026-12-01'), ev('retinol', '2026-12-04')];
  const sc = careScore(mini, events, '2026-12-05', S);
  assert.equal(sc.score, 70);
  assert.equal(sc.todayItems.length, 1);
});

test('score: everything done today → 100', () => {
  const events = [...washDays('2026-11-28', 8), ev('retinol', '2026-12-01'), ev('retinol', '2026-12-04')];
  assert.equal(careScore(mini, events, '2026-12-05', S).score, 100);
});

test('score: bedding changed early → above 100', () => {
  const events = [...washDays('2026-11-28', 8), ev('retinol', '2026-12-01'), ev('retinol', '2026-12-04'), ev('bedding', '2026-12-05')];
  const sc = careScore(mini, events, '2026-12-05', S);
  assert.equal(sc.bonus, 7); // day 7 of 7–14 → 7 days before the deadline
  assert.equal(sc.score, 107);
});

test('score: retinol on the wrong day → violation, no bonus', () => {
  const events = [...washDays('2026-11-28', 8), ev('retinol', '2026-12-01'), ev('retinol', '2026-12-03'), ev('bedding', '2026-12-05')];
  const sc = careScore(mini, events, '2026-12-05', S);
  assert.equal(sc.violations.length, 1);
  assert.equal(sc.bonus, 0);
  assert.ok(sc.score < 100);
});

test('score: a task turned off is no longer judged for past check-offs', () => {
  const events = [...washDays('2026-11-28', 8), ev('retinol', '2026-12-01'), ev('retinol', '2026-12-03')];
  const off = mini.map((t) => (t.id === 'retinol' ? { ...t, enabled: false } : t));
  const sc = careScore(off, events, '2026-12-05', S);
  assert.equal(sc.violations.length, 0);
  assert.equal(sc.penalty, 0);
});

test('score: a missed Tuesday retinol lowers “usual”', () => {
  const events = [...washDays('2026-11-28', 7), ev('retinol', '2026-12-04')];
  const sc = careScore(mini, events, '2026-12-05', S);
  assert.ok(sc.base < 70 && sc.base > 60, String(sc.base));
});

test('score: days before the app was first used are ignored', () => {
  const sc = careScore(mini, [], '2026-11-28', S);
  assert.equal(sc.pastDays, 0);
  assert.equal(sc.score, 70);
});

test('overdue bedding becomes required', () => {
  const items = dayRequired(mini, [], '2026-12-12', S); // 14 days
  assert.ok(items.some((x) => x.t.id === 'bedding'));
});

// ── Cycle and pads ──────────────────────────────────────────────

test('cycle: day number and prediction from the average length', () => {
  const periods = [{ start: '2026-10-01', end: '2026-10-05' }, { start: '2026-10-31', end: '2026-11-04' }];
  const ps = periodStatus(periods, '2026-11-28', { cycleLength: 28, periodLength: 5 });
  assert.equal(ps.dayOfCycle, 29);
  assert.equal(ps.avg, 30);
  assert.equal(ps.nextStart, '2026-11-30');
  assert.equal(ps.daysToNext, 2);
  assert.equal(ps.inPeriod, false);
});

test('cycle: with no end logged, a period lasts at most the usual length + 3 days', () => {
  const periods = [{ start: '2026-11-20' }];
  assert.equal(periodStatus(periods, '2026-11-27', { periodLength: 5 }).inPeriod, true); // day 8
  assert.equal(periodStatus(periods, '2026-11-28', { periodLength: 5 }).inPeriod, false); // day 9
});

test('“only during period” tasks and hourly pads', () => {
  const pad = byId.pad;
  const ctxOn = { ...SETTINGS, periods: [{ start: '2026-11-27' }] };
  const ctxOff = { ...SETTINGS, periods: [] };
  assert.equal(isScheduled(byId.intimate, '2026-11-28', ctxOn), true);
  assert.equal(isScheduled(byId.intimate, '2026-11-28', ctxOff), false);
  const t0 = Date.parse('2026-11-28T08:00:00');
  const events = [{ id: 'x', taskId: 'pad', date: '2026-11-28', type: 'done', ts: t0 }];
  assert.equal(hoursInfo(pad, events, t0 + 3 * 3600000).status, 'early');
  assert.equal(hoursInfo(pad, events, t0 + 5 * 3600000).status, 'window');
  assert.equal(hoursInfo(pad, events, t0 + 7 * 3600000).status, 'overdue');
  const due = careScore(tasks, events, '2026-11-28', ctxOn, t0 + 7 * 3600000).todayItems.some((x) => x.t.id === 'pad');
  const notDue = careScore(tasks, events, '2026-11-28', ctxOff, t0 + 7 * 3600000).todayItems.some((x) => x.t.id === 'pad');
  assert.deepEqual([due, notDue], [true, false]);
});

// ── Parts of the day ────────────────────────────────────────────

test('dayPart: morning, midday, evening by the clock', () => {
  const at = (h, m = 0) => new Date(2026, 10, 29, h, m);
  const s = { morningStart: '06:00', middayStart: '12:00', eveningStart: '18:00' };
  assert.equal(dayPart(at(6), s), 'morning');
  assert.equal(dayPart(at(11, 59), s), 'morning');
  assert.equal(dayPart(at(12), s), 'midday');
  assert.equal(dayPart(at(18), s), 'evening');
  assert.equal(dayPart(at(23, 30), s), 'evening');
  // after midnight it's still the evening of a day that wasn't closed
  assert.equal(dayPart(at(1), s), 'evening');
});

test('dayPart: a day started before morning time counts as morning', () => {
  const s = { morningStart: '07:00', middayStart: '12:00', eveningStart: '18:00' };
  const woke = new Date(2026, 10, 29, 5, 10).getTime();
  assert.equal(dayPart(new Date(2026, 10, 29, 5, 30), s, woke), 'morning');
  // a start from the previous morning doesn't count
  const yesterday = new Date(2026, 10, 28, 7, 0).getTime();
  assert.equal(dayPart(new Date(2026, 10, 29, 5, 30), s, yesterday), 'evening');
  assert.equal(dayPart(new Date(2026, 10, 28, 23, 0), s, yesterday), 'evening');
});

test('dayPart: without midday, morning lasts until evening', () => {
  const s = { morningStart: '06:00', middayStart: '12:00', eveningStart: '18:00', middayOn: false };
  assert.equal(dayPart(new Date(2026, 10, 29, 14), s), 'morning');
  assert.equal(dayPart(new Date(2026, 10, 29, 19), s), 'evening');
});

test('midday turned off: its tasks are not required', () => {
  const lunch = { id: 'lunch-teeth', name: 'Brush teeth', timeOfDay: 'midday', repeat: 'daily' };
  const on = dayRequired([lunch], [], '2026-12-01', { ...SETTINGS, middayOn: true });
  const off = dayRequired([lunch], [], '2026-12-01', { ...SETTINGS, middayOn: false });
  assert.equal(on.length, 1);
  assert.equal(off.length, 0);
});

// ── Illness ─────────────────────────────────────────────────────

test('illness: ongoing until marked better', () => {
  const ill = [{ start: '2026-12-01' }];
  assert.deepEqual(illnessStatus(ill, '2026-11-30'), { ill: false });
  const st = illnessStatus(ill, '2026-12-03');
  assert.equal(st.ill, true);
  assert.equal(st.day, 3);
  assert.equal(st.endOpen, true);
  assert.equal(illnessStatus([{ start: '2026-12-01', end: '2026-12-04' }], '2026-12-03').ill, true);
  assert.equal(illnessStatus([{ start: '2026-12-01', end: '2026-12-04' }], '2026-12-04').ill, false); // felt better that day
  assert.equal(lastIllnessEnd([{ start: '2026-12-01' }], '2026-12-05'), null);
  assert.equal(lastIllnessEnd([{ start: '2026-11-01', end: '2026-11-05' }, { start: '2026-12-01', end: '2026-12-04' }], '2026-12-10'), '2026-12-04');
});

test('toothbrush is due after being ill, until it is changed', () => {
  const t = { ...byId.toothbrush, lastDate: '2026-11-20' };
  const ctx = { ...SETTINGS, illnesses: [{ start: '2026-11-25', end: '2026-11-29' }] };
  assert.equal(cycleInfo(t, [], '2026-11-28', ctx).status, 'early'); // still ill: not yet
  const info = cycleInfo(t, [], '2026-11-29', ctx);
  assert.equal(info.status, 'due');
  assert.equal(info.afterIllness, true);
  assert.ok(dayRequired([t], [], '2026-11-29', ctx).some((x) => x.t.id === 'toothbrush'));
  // changed after recovering: back to the usual interval
  const evs = [ev('toothbrush', '2026-11-30')];
  assert.equal(cycleInfo(t, evs, '2026-12-01', ctx).status, 'early');
  // tasks without the flag don't care
  assert.equal(cycleInfo({ ...t, afterIllness: false }, [], '2026-11-29', ctx).status, 'early');
});

// ── Postpone ────────────────────────────────────────────────────

test('postponed due task: out of the score until it comes back, history kept', () => {
  const t = { ...byId.bedding, lastDate: '2026-11-01' }; // 7–14 days: overdue
  const p = { id: 'p', taskId: 'bedding', type: 'postpone', date: '2026-11-29', until: '2026-12-02', ts: 1 };
  assert.equal(postponeMax(cycleInfo(t, [], '2026-11-29', SETTINGS)), 7);
  assert.equal(postponedUntil([p], 'bedding', '2026-11-28'), null);
  assert.equal(postponedUntil([p], 'bedding', '2026-12-01'), '2026-12-02');
  assert.equal(postponedUntil([p], 'bedding', '2026-12-02'), null);
  const req = (d) => dayRequired([t], [p], d, SETTINGS).some((x) => x.t.id === 'bedding');
  assert.equal(req('2026-11-28'), true); // before the postponement: still counted as missed
  assert.equal(req('2026-11-29'), false);
  assert.equal(req('2026-12-01'), false);
  assert.equal(req('2026-12-02'), true); // back again
});

// ── Importance and lateness ─────────────────────────────────────

// A daily task done every day, and bedding every 7–14 days changed on 1 Nov: it's due on 15 Nov
const calm = (extra = {}) => [
  { id: 'teeth', name: 'Teeth', repeat: 'daily', timeOfDay: 'evening' },
  { id: 'bedding', name: 'Bedding', repeat: 'cycle', lastDate: '2026-11-01', steps: [{ label: 'Change', min: 7, max: 14 }], ...extra },
];
const LS = { ...SETTINGS, startedAt: '2026-10-01' };
const teethUntil = (date) => Array.from({ length: 30 }, (_, i) => addDays(date, -i)).map((d) => ev('teeth', d));
const lateScore = (date, tasks = calm()) => careScore(tasks, teethUntil(date), date, LS).score;

test('lateness: nothing on the deadline, growing with the interval, capped', () => {
  assert.equal(lateness(0, 14), 0);
  assert.ok(lateness(1, 14) < 0.1);
  assert.equal(lateness(7, 14), 0.5);
  assert.equal(lateness(14, 14), 1);
  assert.equal(lateness(40, 14), 1);
});

test('late bedding: a day costs almost nothing, a week more, two weeks more still, but not everything', () => {
  const onTime = lateScore('2026-11-15'); // the deadline itself
  const day = lateScore('2026-11-16');
  const week = lateScore('2026-11-22');
  const twoWeeks = lateScore('2026-11-29');
  const month = lateScore('2026-12-20');
  assert.equal(onTime, 100);
  assert.ok(day >= 97, `a day late: ${day}`);
  assert.ok(day > week && week > twoWeeks && twoWeeks >= month, `${day} ${week} ${twoWeeks} ${month}`);
  // even a month late, with everything else done, the score stays at half or more
  assert.ok(month >= 50, `a month late: ${month}`);
});

test('an important late task costs more than a minor one', () => {
  const high = lateScore('2026-11-22', calm({ importance: 'high' }));
  const low = lateScore('2026-11-22', calm({ importance: 'low' }));
  assert.ok(high < lateScore('2026-11-22') && lateScore('2026-11-22') < low, `${high} ${low}`);
});

test('importance: skipping an important daily task costs more than a nice-to-have one', () => {
  const tasks = [
    { id: 'pill', name: 'Pill', repeat: 'daily', timeOfDay: 'morning', importance: 'high' },
    { id: 'balm', name: 'Lip balm', repeat: 'daily', timeOfDay: 'morning', importance: 'low' },
  ];
  const days = (id) => Array.from({ length: 8 }, (_, i) => ev(id, addDays('2026-11-30', -i)));
  const skippedPill = careScore(tasks, days('balm'), '2026-11-30', LS).score;
  const skippedBalm = careScore(tasks, days('pill'), '2026-11-30', LS).score;
  // weights: important 2, nice to have 0.5 → every day 2 of 2.5 done (80%) or 0.5 of 2.5 (20%)
  assert.equal(skippedBalm, 80);
  assert.equal(skippedPill, 20);
});

test('a task never logged is listed but costs nothing', () => {
  const tasks = [...calm(), { id: 'new', name: 'Descale kettle', repeat: 'cycle', steps: [{ label: 'Do it', min: 30, max: 60 }] }];
  const sc = careScore(tasks, teethUntil('2026-11-10'), '2026-11-10', LS);
  assert.ok(sc.todayItems.some((x) => x.t.id === 'new'));
  assert.equal(sc.score, 100);
});

test('score for one area only counts that area’s tasks', () => {
  const tasks = [
    { id: 'teeth', name: 'Teeth', repeat: 'daily', timeOfDay: 'evening', area: 'hygiene' },
    { id: 'pill', name: 'Pill', repeat: 'daily', timeOfDay: 'morning', area: 'health' },
  ];
  const events = teethUntil('2026-11-30'); // pills never taken
  assert.equal(careScore(tasks, events, '2026-11-30', LS, null, { area: 'hygiene' }).score, 100);
  assert.equal(careScore(tasks, events, '2026-11-30', LS, null, { area: 'health' }).score, 0);
  const all = careScore(tasks, events, '2026-11-30', LS).score;
  assert.ok(all > 0 && all < 100);
});
