import {
  todayStr, addDays, diffDays, isScheduled, blockReason, hasEvent,
  cycleInfo, usesInfo, onceInfo, hoursInfo, periodStatus, illnessStatus, postponedUntil, postponeMax, careScore, SCORE, dayPart, partsOf,
  dayRatio, dayRequired, weekday,
} from './engine.js';
import { DEFAULT_TASKS, TIMES_OF_DAY, REPEATS, FOOD, AREA_SETS, IMPORTANCE_LEVELS, SKIN_TYPES, SKIN_ZONES, PRODUCT_TYPES, PRODUCT_TASK } from './defaults.js';
import { migrate } from './migrate.js';

const KEY = 'afterglow:v1';
const OLD_KEY = 'cleasy:v1'; // the app used to be called Cleasy
const REMINDER_TAG = 'afterglow-daily';
const OLD_REMINDER_TAG = 'cleasy-daily';
const APP_VERSION = '2026-12-06.1'; // shown in Settings; bump together with VERSION in sw.js
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LOCALE = 'en-GB';
const BRA_MODES = { daily: 'I wear one every day', sometimes: 'Some days', none: 'I don’t wear one' };
const EMOJI_GENDERS = { neutral: '🧑 Person', female: '👩 Woman', male: '👨 Man' };
const SETTINGS_CATS = { info: 'Info', areas: 'Areas', clothes: 'Clothes', timings: 'Timings', cycle: 'Health', look: 'Look', app: 'App' };
const THEMES = { system: 'Like the phone', light: '☀ Light', dark: '☾ Dark' };

// ── Storage ─────────────────────────────────────────────────────

function clone(x) {
  return JSON.parse(JSON.stringify(x));
}

function load() {
  let s = null;
  try {
    // data saved under the old name is picked up once; the old copy stays as a fallback
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY);
    if (raw) s = JSON.parse(raw);
  } catch (e) { /* empty or unavailable: start fresh */ }
  return migrate(s);
}

let saveFailed = false;
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    saveFailed = false;
    snapshotForReminders();
  } catch (e) {
    saveFailed = true;
  }
}

// Copy of the data for background reminders: the service worker can't read localStorage, but it can read Cache Storage.
function snapshotForReminders() {
  try {
    caches?.open('afterglow-data')
      .then((c) => c.put('./__state.json', new Response(JSON.stringify(state), { headers: { 'Content-Type': 'application/json' } })))
      .catch(() => {});
  } catch { /* no Cache Storage: reminders just won't work */ }
}

let state = load();
// stored right away: data from before an update (or under the old name) moves to the current shape and key,
// and the background copy for reminders is refreshed
save();
/** Today's date, honouring the custom day start (e.g. 04:00 for late nights). */
function today() {
  return state?.day?.current || calendarDay();
}
/** The calendar date by the clock (with the day-start hour); only used to suggest a new day. */
function calendarDay() {
  return todayStr(new Date(), state?.settings?.dayStart);
}
/** Morning, midday or evening right now (by the clock and the times set in Settings). */
function currentPart() {
  return dayPart(new Date(), state.settings, state.day?.startedTs);
}
/** Settings + periods + illnesses: the context schedules are evaluated in. */
const ctx = () => ({ ...state.settings, periods: state.periods, illnesses: state.illnesses });
// Light/dark theme: “system” follows the phone, otherwise it's fixed
const themeMetas = [...document.querySelectorAll('meta[name=theme-color]')].map((m) => [m, m.content]);
function applyTheme() {
  const t = state.settings.theme;
  const root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t; else delete root.dataset.theme;
  for (const [m, content] of themeMetas) {
    m.content = t === 'light' ? '#f6f4ef' : t === 'dark' ? '#16181a' : content;
  }
}
const view = { tab: 'today', taskId: null, draft: null, product: null, notes: new Set(), open: new Set() };

const byId = () => Object.fromEntries(state.tasks.map((t) => [t.id, t]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function addEvent(taskId, type, date = today(), extra = {}) {
  state.events.push({ id: uid(), taskId, type, date, ts: Date.now(), ...extra });
  save();
}

function removeLastEvent(taskId, type, date) {
  for (let i = state.events.length - 1; i >= 0; i--) {
    const e = state.events[i];
    if (e.taskId === taskId && e.type === type && e.date === date) {
      state.events.splice(i, 1);
      save();
      return true;
    }
  }
  return false;
}

// ── Text ────────────────────────────────────────────────────────

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const plural = (n, one, many) => (n === 1 ? one : many);
const days = (n) => `${n} ${plural(n, 'day', 'days')}`;
const times = (n) => `${n} ${plural(n, 'time', 'times')}`;
const tasksWord = (n) => `${n} ${plural(n, 'task', 'tasks')}`;
const range = (a, b) => (a === b ? `${a}` : `${a}–${b}`);

function humanDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(y, m - 1, d));
}
function shortDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d));
}
function clock(ms) {
  return new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
}

function lowerFirst(s) {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

function cycleTitle(t, step) {
  return t.steps.length > 1 || t.showStep ? `${t.name}: ${lowerFirst(step.label)}` : t.name;
}

function scheduleSummary(t) {
  const when = (t.repeat === 'daily' || t.repeat === 'weekly') && t.timeOfDay && t.timeOfDay !== 'anytime'
    ? ` · ${lowerFirst(TIMES_OF_DAY[t.timeOfDay])}` : '';
  const weight = t.importance === 'high' ? ' · important' : t.importance === 'low' ? ' · nice to have' : '';
  return repeatSummary(t) + when + weight;
}
function repeatSummary(t) {
  switch (t.repeat) {
    case 'daily': return t.optional ? 'every day, optional' : 'every day';
    case 'weekly': {
      const d = (t.days || []).map((x) => WD[x]).join(', ') || 'no days picked';
      return t.startDate ? `${d} · from ${shortDate(t.startDate)}` : d;
    }
    case 'cycle':
      return t.steps.map((s) => `${t.steps.length > 1 ? lowerFirst(s.label) + ' ' : ''}after ${range(s.min, s.max)} days`).join(' → ') +
        (t.phases?.length ? ' · phased plan' : '');
    case 'uses': return `after ${range(t.min, t.max)} uses`;
    case 'hours': return `every ${range(t.minH, t.maxH)} h`;
    case 'once': return 'once';
  }
  return '';
}

// ── Today screen ────────────────────────────────────────────────

/** Whether a task can use products of this type (older custom tasks without a list accept any). */
const accepts = (t, type) => !Array.isArray(t.productTypes) || t.productTypes.includes(type);
const productsOf = (t) => (t.products || []).map((id) => state.products.find((p) => p.id === id)).filter(Boolean);

/** The products attached to a task, shown as a line under its general name (Moisturizing → CeraVe). */
function prodLine(t) {
  const prods = productsOf(t);
  return prods.length ? `<div class="prods">${esc(prods.map((p) => p.name).join(' · '))}</div>` : '';
}

/** Short “how to” line: water first, how long to leave on, rinse off. */
function howTo(t) {
  const parts = [];
  if (t.waterBefore) parts.push('wet with water first');
  if (t.leaveMin) parts.push(`leave on ${t.leaveMin} min`);
  if (t.rinseAfter && t.leaveMin) parts.push('then rinse');
  return parts.length ? esc(parts.join(' · ')) : '';
}

function hasDetails(t) {
  return Boolean(t.note) || productsOf(t).some((p) => p.note);
}

function noteBlock(t) {
  if (!view.notes.has(t.id) || !hasDetails(t)) return '';
  const prodNotes = productsOf(t).filter((p) => p.note)
    .map((p) => `<div><b>${esc(p.name)}</b> (${esc(PRODUCT_TYPES[p.type] || p.type)}): ${esc(p.note)}</div>`).join('');
  return `<div class="note">${t.note ? `<div>${esc(t.note)}</div>` : ''}${prodNotes}</div>`;
}
function infoBtn(t) {
  return hasDetails(t) ? `<button class="icon" data-action="note" data-id="${t.id}" aria-label="Details">i</button>` : '';
}
/** The task's emoji before its name, if it has one. */
const ico = (t) => (t.icon ? `<span class="emo" aria-hidden="true">${esc(personalEmoji(t.icon))}</span>` : '');

// People emoji follow the skin tone and gender chosen in Settings → Look
const TONES = ['', '🏻', '🏼', '🏽', '🏾', '🏿'];
const PERSON = { female: '👩', male: '👨', neutral: '🧑' };
const SIGN = { female: '‍♀️', male: '‍♂️', neutral: '' };
// activities that come in woman/man versions with a ♀/♂ sign: haircut, massage, sauna, …
const GENDERED = /^(?:💇|💆|🧖|🙆|🙅|🙋|🤷|🤦|🧏|🙇|🧘|🚶|🏃)/u;
function personalEmoji(icon) {
  const { emojiTone: tone } = state.settings;
  const g = state.settings.emojiGender || 'neutral';
  let s = icon;
  if (g && PERSON[g]) {
    s = s.replace(/^[🧑👩👨]/u, PERSON[g]);
    if (GENDERED.test(s)) s = s.replace(/‍[♀♂]️?/u, '') + SIGN[g];
  }
  // the tone goes right after the first character that takes one (before any ♀/♂ part)
  if (tone) s = s.replace(/\p{Emoji_Modifier_Base}(?!\p{Emoji_Modifier})/u, (c) => c + tone);
  return s;
}
/**
 * For an alternating task checked off on a date: links to say another step was actually done
 * (only the regular wash, not the anti-dandruff one); the skipped step then stays next.
 */
function stepSwitch(t, info, date) {
  if (!info.doneToday || t.steps.length < 2) return '';
  const others = t.steps.map((s, i) => [s, i]).filter(([, i]) => i !== info.doneTodayStepIndex);
  return `actually did: ${others.map(([s, i]) =>
    `<button class="link" data-action="set-step" data-id="${t.id}" data-step="${i}" data-date="${date}">${esc(lowerFirst(s.label))}</button>`).join(', ')}`;
}
/** How far back “Already done” goes from the long-press sheet (older dates: Log in the task). */
const PAST_DAYS = 60;
const joinSub = (...xs) => xs.filter(Boolean).join(' · ');

/**
 * A long press opens a sheet: hold — “Postpone for…” up to this many days (due tasks only);
 * past — “Already done” up to this many days back (cycle tasks not done today).
 */
function row({ t, title, sub, done, action = 'toggle', muted = false, extra = '', hold = 0, past = 0, date = null }) {
  const check = muted
    ? '<span class="check ghost" aria-hidden="true"></span>'
    : `<button class="check${done ? ' on' : ''}" data-action="${action}" data-id="${t.id}"${date ? ` data-date="${date}"` : ''} aria-pressed="${done}" aria-label="${done ? 'Undo' : 'Done'}"></button>`;
  return `<li class="row${done ? ' done' : ''}${muted ? ' muted' : ''}" data-row="${t.id}"${hold || past ? ` data-hold="${hold}" data-past="${past}"` : ''}>
    ${check}
    <div class="body"><div class="title">${ico(t)}${esc(title)}</div>${prodLine(t)}${sub ? `<div class="sub">${sub}</div>` : ''}${extra}${noteBlock(t)}</div>
    ${infoBtn(t)}
  </li>`;
}

function section(title, items, opts = {}) {
  if (!items.length) return '';
  const list = `<ul class="list">${items.join('')}</ul>`;
  if (opts.collapsed) {
    // stays open across re-renders (tapping ⓘ or a check-off inside it) once the user has opened it
    const key = opts.key || title;
    return `<details class="section" data-key="${esc(key)}"${view.open.has(key) ? ' open' : ''}><summary><h2>${title}</h2></summary>${list}</details>`;
  }
  return `<section class="section"><h2>${title}</h2>${list}</section>`;
}

function renderDayEnded(date) {
  const sc = careScore(state.tasks, state.events, date, ctx(), Date.now());
  const total = sc.todayItems.length;
  const done = sc.todayItems.filter((x) => x.done).length;
  let head, line;
  if (sc.score > 100) { head = 'You were ahead of schedule today'; line = 'That’s a superb day. Time to rest.'; }
  else if (total && done === total) { head = 'Everything done. Great job!'; line = 'You took care of yourself today. Go get some sleep.'; }
  else if (done >= total / 2) { head = 'Good day'; line = 'Most of it is done. Sleep well — tomorrow picks up from here.'; }
  else { head = 'Day closed'; line = 'Some days are like that. Rest now; tomorrow is a fresh start.'; }
  return `<section class="dayend">
    <div class="moon" aria-hidden="true">☾</div>
    <div class="date">${esc(humanDate(date))}</div>
    <h1>${head}</h1>
    <p>${line}</p>
    <div class="dayend-score"><strong>${sc.score}</strong><span>care score · ${done} of ${total} done</span></div>
    <button class="btn primary big" data-action="start-day">Start new day</button>
    <p class="sub">Tap it when you wake up.</p>
    <button class="link" data-action="reopen-day">Forgot something? Back to ${esc(shortDate(date))}</button>
  </section>`;
}

// ── Areas ───────────────────────────────────────────────────────

const AREA_KEY = 'afterglow:area';
const areaById = (id) => state.areas.find((a) => a.id === id);
const areaTitle = (a) => `${a.icon ? `${esc(personalEmoji(a.icon))} ` : ''}${esc(a.name)}`;
/** Areas that have something switched on: only these are offered as a filter on Today. */
const busyAreas = () => state.areas.filter((a) => state.tasks.some((t) => t.area === a.id && t.enabled !== false));
/** The area Today is filtered to (remembered on this phone), or null for all of them. */
function shownArea() {
  let id = null;
  try { id = localStorage.getItem(AREA_KEY); } catch { /* not remembered */ }
  return id && busyAreas().length > 1 && busyAreas().some((a) => a.id === id) ? id : null;
}
function areaChips() {
  const list = busyAreas();
  if (list.length < 2) return '';
  const cur = shownArea();
  const chip = (id, label) => `<button type="button" data-action="show-area" data-id="${id}"${id === (cur || '') ? ' class="active"' : ''}>${label}</button>`;
  return `<nav class="subtabs areas">${chip('', 'All')}${list.map((a) => chip(a.id, areaTitle(a))).join('')}</nav>`;
}

function renderToday() {
  const date = today();
  if (state.day?.ended) return renderDayEnded(date);
  const map = byId();
  const ev = state.events;
  const cx = ctx();
  const ps = periodStatus(state.periods, date, cx);
  const area = shownArea();
  const live = state.tasks.filter((t) => t.enabled !== false && (t.during !== 'period' || ps.inPeriod) &&
    (!area || t.area === area));

  // Daily and weekly tasks of one time of day (morning, evening, any time) as { html, open }:
  // open = still to do today (not done, skipped or blocked).
  // “Only during period” tasks for any time of day get their own section with the pads.
  const routine = (time, period = false) => live
    .filter((t) => (t.repeat === 'daily' || t.repeat === 'weekly') && (t.timeOfDay || 'anytime') === time &&
      (time !== 'anytime' || (t.during === 'period') === period))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .map((t) => {
      if (!isScheduled(t, date, cx)) return null;
      const isDone = hasEvent(ev, t.id, date);
      const skipped = hasEvent(ev, t.id, date, 'skip');
      const reason = isDone ? null : blockReason(t, date, map, ev, 0, cx);
      if (reason) return { html: row({ t, title: t.name, sub: `not today: ${esc(reason)}`, muted: true }) };
      if (skipped) {
        const ev1 = ev.find((e) => e.taskId === t.id && e.type === 'skip' && e.date === date);
        const why = (t.skipReasons || []).find((r) => r.id === ev1?.reason)?.label;
        return { html: row({ t, title: t.name, muted: true,
          sub: `skipping today${why ? `: ${esc(why)}` : ''} · <button class="link" data-action="unskip" data-id="${t.id}">bring back</button>` }) };
      }
      let sub = joinSub(t.food ? esc(FOOD[t.food]) : '', howTo(t), t.optional && !t.skipReasons ? 'if you go out during the day' : '');
      if (!isDone && t.skipReasons?.length) {
        sub += `${sub ? ' · ' : ''}skip: ${t.skipReasons.map((r) =>
          `<button class="link" data-action="skip" data-id="${t.id}" data-reason="${r.id}">${esc(r.label)}</button>`).join(', ')}`;
      } else if (t.repeat === 'weekly' && !isDone) {
        sub += `${sub ? ' · ' : ''}<button class="link" data-action="skip" data-id="${t.id}">skip today</button>`;
      }
      return { html: row({ t, title: t.name, sub, done: isDone }), open: !isDone && !t.optional };
    })
    .filter(Boolean);
  const html = (items) => items.map((x) => x.html);

  // Parts of the day: the current one is open; an earlier one stays open while something is left;
  // later ones (and finished earlier ones) are folded so the evening routine doesn't show in the morning
  const part = currentPart();
  const parts = partsOf(state.settings);
  const partNow = [], partLater = [];
  parts.forEach((g, i) => {
    const items = routine(g);
    const ci = parts.indexOf(part);
    const name = TIMES_OF_DAY[g];
    if (i === ci) partNow.push(section(`${name} · now`, html(items)));
    else if (i < ci && items.some((x) => x.open)) partNow.unshift(section(`${name} · still left`, html(items)));
    else partLater.push(section(i < ci ? name : `${name} · later`, html(items), { collapsed: true, key: g }));
  });

  const now = [], may = [], soon = [], counters = [], periodRows = [], wearRows = [];

  // Tasks to do together with the shower: due or doable today and not done yet
  const withShower = live.filter((t) => t.withShower && t.repeat === 'cycle' && t.id !== 'shower' &&
    !(t.pausedUntil && date <= t.pausedUntil)).map((t) => ({ t, info: cycleInfo(t, ev, date, cx) }))
    .filter(({ t, info }) => !info.doneToday && ['window', 'due', 'overdue'].includes(info.status) && !postponedUntil(ev, t.id, date))
    .map(({ t, info }) => cycleTitle(t, info.step));
  const companions = (t) => (t.id === 'shower' && withShower.length ? `with it: ${esc(withShower.join(', '))}` : '');

  for (const t of live) {
    if (t.repeat === 'cycle') {
      if (t.pausedUntil && date <= t.pausedUntil) continue;
      const info = cycleInfo(t, ev, date, cx);
      const step = info.doneToday ? info.doneTodayStep : info.step;
      const title = cycleTitle(t, step);
      const phase = info.phase ? ` · now every ${range(info.min, info.max)} days` : '';
      if (info.doneToday) {
        const early = t.earlyBonus && (info.status === 'window' || info.status === 'early');
        const ahead = info.max - info.since;
        (early ? may : now).push({ k: -1, html: row({ t, title, done: true,
          sub: joinSub(early ? `done ${days(ahead)} ahead of schedule · +${ahead}` : 'done today', stepSwitch(t, info, date)) }) });
        continue;
      }
      const back = postponedUntil(ev, t.id, date);
      if (back) {
        soon.push({ k: diffDays(date, back), html: row({ t, title, muted: true,
          sub: `postponed until ${shortDate(back)} · <button class="link" data-action="unpostpone" data-id="${t.id}">bring back</button>` }) });
        continue;
      }
      if (info.status === 'early') {
        soon.push({ k: info.daysLeft, html: row({ t, title, muted: true,
          sub: `in ${days(info.daysLeft)}${info.last ? ` · last time ${shortDate(info.last)}` : ''}` }) });
        continue;
      }
      let sub;
      if (info.status === 'unknown') sub = 'not logged yet';
      else if (info.status === 'window') sub = `can do today · ${days(info.since)} since last${phase}`;
      else if (info.afterIllness) sub = `after being ill${info.since !== null ? ` · ${days(info.since)} since last` : ''}`;
      else if (info.status === 'due') sub = `due today · ${days(info.since)} since last${phase}`;
      else sub = `due, whenever you can · ${days(info.since)} since last${phase}`;
      sub = joinSub(sub, howTo(t), companions(t));
      // done earlier but forgot to log: any day after the last time, up to yesterday
      const past = info.since === null ? PAST_DAYS : Math.min(PAST_DAYS, info.since - 1);
      if (info.status === 'window') {
        may.push({ k: info.since, html: row({ t, title, sub, past }) });
      } else {
        now.push({ k: info.status === 'overdue' ? 100 + info.overBy : 50, html: row({ t, title, sub, hold: postponeMax(info), past }) });
      }
    } else if (t.repeat === 'uses') {
      const info = usesInfo(t, ev);
      const usedToday = hasEvent(ev, t.id, date, 'use');
      const changedToday = hasEvent(ev, t.id, date, 'done');
      const of = `${info.count} of ${range(t.min, t.max)} ${t.useLabel || 'uses'}`;
      if (t.autoUse) {
        // Counted by another task (bath towel ← shower), so no counter: it joins the lists when it's time to change
        const title = `${t.name}: change`;
        const extraUse = `<button class="link" data-action="use" data-id="${t.id}">+1 extra use</button>`;
        if (changedToday) now.push({ k: -1, html: row({ t, title, done: true, sub: 'changed today' }) });
        else if (info.status === 'early') {
          soon.push({ k: t.min - info.count, html: row({ t, title, muted: true,
            sub: `${of} · change after ${t.min - info.count} more · ${extraUse}` }) });
        } else {
          const sub = `${of} · ${info.status === 'window' ? 'can change' : 'time to change'} · ${extraUse}`;
          (info.status === 'window' ? may : now).push({ k: info.status === 'window' ? 0 : 50, html: row({ t, title, sub }) });
        }
        continue;
      }
      if (t.wear) {
        // Worn clothes in the daily routine (bra): check it off on days you wear it
        const mode = state.settings.braMode;
        if (hasEvent(ev, t.id, date, 'skip') && !usedToday) {
          wearRows.push(row({ t, title: t.name, muted: true,
            sub: `not today · <button class="link" data-action="unskip" data-id="${t.id}">bring back</button>` }));
          continue;
        }
        const status = { early: '', window: ' · can wash', due: ' · time to wash', overdue: ' · time to wash' }[info.status];
        let sub = changedToday ? 'in the laundry; a fresh one next time' : `${of}${status}`;
        if (!usedToday && !changedToday && mode === 'sometimes') {
          sub += ` · <button class="link" data-action="skip" data-id="${t.id}">not today</button>`;
        }
        const laundry = changedToday
          ? `<button class="link" data-action="unchange" data-id="${t.id}">undo</button>`
          : info.status !== 'early' ? `<button class="btn small" data-action="change" data-id="${t.id}">put in the laundry</button>` : '';
        wearRows.push(row({ t, title: t.name, sub, done: usedToday, action: usedToday ? 'unuse' : 'use',
          extra: laundry ? `<div class="actions">${laundry}</div>` : '' }));
        continue;
      }
      const label = {
        early: '', window: ' · can change', due: ' · time to change', overdue: ' · time to change',
      }[info.status];
      const sub = changedToday ? 'changed today' : `${times(info.count)} of ${range(t.min, t.max)}${label}`;
      const extra = `<div class="actions">
        <button class="btn small" data-action="use" data-id="${t.id}">+1 ${esc(t.useLabel || '')}</button>
        ${usedToday ? `<button class="link" data-action="unuse" data-id="${t.id}">undo +1</button>` : ''}
        ${changedToday ? `<button class="link" data-action="unchange" data-id="${t.id}">undo change</button>`
          : `<button class="btn small${info.status === 'early' ? ' quiet' : ''}" data-action="change" data-id="${t.id}">changed</button>`}
      </div>`;
      counters.push(`<li class="row${info.status === 'due' || info.status === 'overdue' ? ' hot' : ''}">
        <div class="body"><div class="title">${ico(t)}${esc(t.name)}</div><div class="sub">${sub}</div>${extra}${noteBlock(t)}</div>${infoBtn(t)}</li>`);
    } else if (t.repeat === 'hours') {
      const info = hoursInfo(t, ev, Date.now());
      const sub = info.status === 'unknown'
        ? `every ${range(t.minH, t.maxH)} h · tap “changed”`
        : `changed at ${clock(info.last)} · next ${info.status === 'early' ? `between ${clock(info.from)} and ${clock(info.until)}`
          : info.status === 'window' ? `by ${clock(info.until)}` : 'now'}`;
      const usedToday = hasEvent(ev, t.id, date);
      const hot = info.status === 'overdue' || info.status === 'unknown';
      periodRows.push(`<li class="row${hot ? ' hot' : ''}"><div class="body"><div class="title">${ico(t)}${esc(t.name)}</div><div class="sub">${sub}</div>
        <div class="actions"><button class="btn small" data-action="change" data-id="${t.id}">changed</button>
        ${usedToday ? `<button class="link" data-action="unchange" data-id="${t.id}">undo</button>` : ''}</div>${noteBlock(t)}</div>${infoBtn(t)}</li>`);
    } else if (t.repeat === 'once') {
      const info = onceInfo(t, ev);
      const doneToday = hasEvent(ev, t.id, date);
      if (info.done && !doneToday) continue;
      now.push({ k: 10, html: row({ t, title: t.name, sub: doneToday ? 'done' : 'one-off', done: doneToday }) });
    }
  }

  const sortK = (arr, desc) => arr.sort((a, b) => (desc ? b.k - a.k : a.k - b.k)).map((x) => x.html);
  const planDay = diffDays(state.settings.planStart, date);
  const week = planDay >= 0 ? `week ${Math.floor(planDay / 7) + 1} of the new routine` : '';

  const body = [
    section('Due', sortK(now, true)),
    section('Period', [...periodRows, ...html(routine('anytime', true))]),
    ...partNow,
    section(TIMES_OF_DAY.anytime, [...html(routine('anytime')), ...wearRows]),
    section('Counters', counters),
    section('Can do today', sortK(may, true)),
    ...partLater,
    section('Coming up', sortK(soon, false), { collapsed: true }),
    '<div class="endday"><button class="btn big" data-action="end-day">☾ End day</button></div>',
  ].join('');
  // The clock has moved on but the day wasn't closed: offer, don't force
  const cal = calendarDay();
  const newDayBanner = cal > date
    ? `<section class="notice calm"><p>Already slept? Start ${esc(humanDate(cal))}.</p>
        <div class="actions"><button class="btn small" data-action="start-day">Start new day</button>
        <button class="link" data-action="end-day">End ${esc(shortDate(date))} first</button></div></section>`
    : '';
  return [
    `<header class="top"><div><div class="date">${esc(humanDate(date))}</div>${week ? `<div class="sub">${week}</div>` : ''}</div></header>`,
    saveFailed ? '<p class="warn">Can’t save data in this browser. Your check-offs will be lost when you close it.</p>' : '',
    newDayBanner,
    view.notice ? `<section class="notice"><p>${esc(view.notice)}</p><button class="btn small" data-action="dismiss-notice">Got it</button></section>` : '',
    areaChips(),
    renderScore(date),
    renderFeelingCard(ps, illnessStatus(state.illnesses, date)),
    body,
  ].join('');
}

// ── Care score (the main metric) ────────────────────────────────

const GAUGE_MAX = 120;
const ARC = 0.75; // 270° arc
const R = 52;
const CIRC = 2 * Math.PI * R;
const arcLen = (v) => CIRC * ARC * Math.min(v, GAUGE_MAX) / GAUGE_MAX;

function nextStep(items) {
  // tasks of a later part of the day aren't “next” yet
  const parts = partsOf(state.settings);
  const later = parts.slice(parts.indexOf(currentPart()) + 1);
  const left = items.filter((x) => !x.done && !later.includes(x.t.timeOfDay));
  if (!left.length) return null;
  const rank = (x) => (x.t.repeat === 'hours' ? -1 : x.t.repeat === 'cycle' || x.t.repeat === 'uses' ? 0 : 1);
  const timeOrder = ['morning', 'midday', 'anytime', 'evening'];
  left.sort((a, b) => rank(a) - rank(b) ||
    (b.info?.since ?? 0) - (a.info?.since ?? 0) ||
    timeOrder.indexOf(a.t.timeOfDay) - timeOrder.indexOf(b.t.timeOfDay) ||
    (a.t.order ?? 99) - (b.t.order ?? 99));
  const x = left[0];
  return x.t.repeat === 'cycle' ? cycleTitle(x.t, x.info.step) : x.t.name;
}

/**
 * “How are you feeling?”: period and illness in one card. Asked once a day until answered;
 * “Fine” folds it to the cycle line. While on a period or ill it shows that, with a way to end it.
 */
function renderFeelingCard(ps, is) {
  const rows = [];
  if (ps.inPeriod) {
    rows.push(`<div class="feelrow period"><div><div class="g-head">🩸 Period · day ${ps.dayOfCycle}</div>
      <div class="sub">${ps.last.end ? `until ${shortDate(ps.last.end)}` : 'pads and washing are in the list below'}</div></div>
      ${ps.endOpen ? '<button class="btn small" data-action="period-end">Ended</button>' : ''}</div>`);
  }
  if (is.ill) {
    rows.push(`<div class="feelrow ill"><div><div class="g-head">🤒 Ill · day ${is.day}</div>
      <div class="sub">Get well. Once you’re better, it’s time for a new toothbrush.</div></div>
      ${is.endOpen ? '<button class="btn small" data-action="ill-end">Feeling better</button>' : ''}</div>`);
  }
  const periodBtn = (cls) => `<button class="${cls}" data-action="period-start">🩸 Period started</button>`;
  const illBtn = (cls) => `<button class="${cls}" data-action="ill-start">🤒 I’m ill</button>`;
  if (rows.length) {
    const also = [!ps.inPeriod && periodBtn('link'), !is.ill && illBtn('link')].filter(Boolean);
    return `<section class="feelcard on">${rows.join('')}${also.length ? `<div class="actions also">also: ${also.join(' ')}</div>` : ''}</section>`;
  }
  let cycle = '';
  if (ps.known) {
    const when = ps.daysToNext > 0 ? `≈ ${shortDate(ps.nextStart)}, in ${days(ps.daysToNext)}`
      : ps.daysToNext === 0 ? 'expected today' : `was expected ${shortDate(ps.nextStart)}`;
    cycle = `Cycle day ${ps.dayOfCycle} · next period ${when}`;
  }
  // answered “Fine” today: folded to the cycle line, with small links in case that changes
  if (state.feelingFine === today()) {
    return `<section class="feelcard quiet"><div class="sub">${cycle ? `${esc(cycle)} · ` : ''}${periodBtn('link')} ${illBtn('link')}</div></section>`;
  }
  return `<section class="feelcard"><div class="g-head">How are you feeling?</div>
    ${cycle ? `<div class="sub">${esc(cycle)}</div>` : ''}
    <div class="actions"><button class="btn small" data-action="feel-fine">🙂 Fine</button>${periodBtn('btn small')}${illBtn('btn small')}</div>
  </section>`;
}

function renderScore(date) {
  // filtered to one area on Today: the score is that area's
  const area = shownArea();
  const sc = careScore(state.tasks, state.events, date, ctx(), Date.now(), { area });
  const left = sc.todayItems.filter((x) => !x.done).length;
  const step = nextStep(sc.todayItems);
  let headline;
  if (sc.violations.length) headline = sc.violations.length === 1
    ? 'One task was done off schedule'
    : 'A few tasks were done off schedule';
  else if (!left && sc.bonus) headline = 'You’re ahead of schedule';
  else if (!left) headline = 'All done for today';
  else headline = `${tasksWord(left)} left today`;

  const from = view.lastScore ?? sc.score;
  view.pendingScore = sc.score;
  const tick = (v) => {
    const a = (135 + 270 * v / GAUGE_MAX) * Math.PI / 180;
    return `<line x1="${60 + 45 * Math.cos(a)}" y1="${60 + 45 * Math.sin(a)}" x2="${60 + 59 * Math.cos(a)}" y2="${60 + 59 * Math.sin(a)}" class="g-tick"/>`;
  };
  const viol = sc.violations.map((v) => `<li>“${esc(v.t.name)}” ${shortDate(v.date)}: ${esc(v.reason)}</li>`).join('');

  return `<section class="score${sc.score > 100 ? ' over' : ''}">
    <div class="gauge">
      <svg viewBox="0 0 120 120" role="img" aria-label="Care score ${sc.score} of 100">
        <circle cx="60" cy="60" r="${R}" class="g-track" stroke-dasharray="${CIRC * ARC} ${CIRC}" transform="rotate(135 60 60)"/>
        <circle cx="60" cy="60" r="${R}" class="g-fill" data-len="${arcLen(sc.score)}" stroke-dasharray="${arcLen(from)} ${CIRC}" transform="rotate(135 60 60)"/>
        ${tick(70)}${tick(100)}
      </svg>
      <div class="g-num"><strong>${sc.score}</strong><span>of 100</span></div>
    </div>
    <div class="g-text">
      ${area ? `<div class="g-area">${areaTitle(areaById(area))}</div>` : ''}
      <div class="g-head">${headline}</div>
      ${step ? `<div class="g-next">Next: <b>${esc(step)}</b></div>` : ''}
      <div class="g-parts">
        <span title="How the last ${SCORE.window} days went">usual ${sc.base}/${SCORE.base}</span>
        <span title="Share of today’s tasks done">today ${sc.today}/${SCORE.today}</span>
        ${sc.bonus ? `<span class="plus" title="Done ahead of schedule in the last ${SCORE.window} days">ahead +${sc.bonus}</span>` : ''}
        ${sc.penalty ? `<span class="minus">violations −${sc.penalty}</span>` : ''}
      </div>
      ${viol ? `<ul class="g-viol">${viol}</ul>` : ''}
    </div>
  </section>`;
}

function animateScore() {
  const el = app.querySelector('.g-fill');
  if (!el) return;
  const target = el.dataset.len;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.strokeDasharray = `${target} ${CIRC}`;
  }));
  view.lastScore = view.pendingScore;
}

// ── Calendar: how the days went, and going back to one ─────────

const monthOf = (d) => d.slice(0, 7);
function monthTitle(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
}
function shiftMonth(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
/** How good a day was, from the share of its tasks done: 0 (nothing) … 4 (everything). */
function dayLevel(r) {
  if (r >= 0.999) return 4;
  if (r >= 0.75) return 3;
  if (r >= 0.5) return 2;
  if (r > 0) return 1;
  return 0;
}
const LEVEL_NAMES = ['nothing done', 'a little', 'half or more', 'most of it', 'everything'];

function renderCalendar() {
  if (view.day) return renderPastDay(view.day);
  const cur = today();
  const ym = view.month || monthOf(cur);
  const first = `${ym}-01`;
  const len = diffDays(first, `${shiftMonth(ym, 1)}-01`);
  const cx = ctx();
  const cache = new Map();
  const started = state.settings.startedAt;
  const lead = (weekday(first) + 6) % 7; // weeks start on Monday
  const cells = Array.from({ length: lead }, () => '<span class="cal-cell blank"></span>');
  const scores = [];
  let full = 0;
  for (let i = 0; i < len; i++) {
    const d = addDays(first, i);
    const n = i + 1;
    if (d > cur || (started && d < started)) {
      cells.push(`<span class="cal-cell off">${n}</span>`);
      continue;
    }
    const isToday = d === cur;
    const sc = careScore(state.tasks, state.events, d, cx, isToday ? Date.now() : null, { cache });
    const items = dayRequired(state.tasks, state.events, d, cx, isToday ? { today: true, nowMs: Date.now() } : {});
    const r = isToday ? sc.today / SCORE.today : dayRatio(state.tasks, state.events, d, cx, { cache });
    const lv = items.length ? dayLevel(r) : 'none';
    if (!isToday) { scores.push(sc.score); if (lv === 4) full++; }
    cells.push(`<button type="button" class="cal-cell lv${lv}${isToday ? ' today' : ''}" data-action="open-day" data-id="${d}"
      aria-label="${esc(humanDate(d))}: score ${sc.score}${items.length ? `, ${LEVEL_NAMES[lv]}` : ''}">
      <span class="cal-n">${n}</span><span class="cal-s">${sc.score}</span></button>`);
  }
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const canNext = ym < monthOf(cur);
  const canPrev = !started || ym > monthOf(started);
  return `<header class="top">
      <button class="link" data-action="month" data-id="-1"${canPrev ? '' : ' disabled'} aria-label="Previous month">‹</button>
      <div class="date">${esc(monthTitle(ym))}</div>
      <button class="link" data-action="month" data-id="1"${canNext ? '' : ' disabled'} aria-label="Next month">›</button>
    </header>
    <section class="cal">
      <div class="cal-grid">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => `<span class="cal-wd">${w}</span>`).join('')}${cells.join('')}</div>
      <div class="cal-legend">${[0, 1, 2, 3, 4].map((l) => `<span><i class="lv${l}"></i>${LEVEL_NAMES[l]}</span>`).join('')}</div>
      <p class="sub">The number is the day’s care score; the colour, how much of that day’s tasks got done.
        Tap a day to see it and fix the check-offs.</p>
      ${avg !== null ? `<p class="cal-sum">Average score <b>${avg}</b> · ${days(full)} with everything done</p>` : ''}
    </section>`;
}

/** A past day: its check-offs, which can be changed (done, undone, done as another step, something else done). */
function renderPastDay(date) {
  const cur = today();
  const cx = ctx();
  const ev = state.events;
  const map = byId();
  const sc = careScore(state.tasks, ev, date, cx, date === cur ? Date.now() : null);
  const required = sc.todayItems.filter((x) => x.stake > 0 || x.done);
  const doneN = required.filter((x) => x.done).length;
  const ps = periodStatus(state.periods, date, cx);
  const live = state.tasks.filter((t) => t.enabled !== false && (t.during !== 'period' || ps.inPeriod));
  const shown = new Set();
  const routine = [], interval = [];

  for (const t of live.filter((x) => x.repeat === 'daily' || x.repeat === 'weekly')
    .sort((a, b) => Object.keys(TIMES_OF_DAY).indexOf(a.timeOfDay) - Object.keys(TIMES_OF_DAY).indexOf(b.timeOfDay) || (a.order ?? 99) - (b.order ?? 99))) {
    const isDone = hasEvent(ev, t.id, date);
    if (!isScheduled(t, date, cx) && !isDone) continue;
    shown.add(t.id);
    const reason = isDone ? null : blockReason(t, date, map, ev, 0, cx);
    const skipped = !isDone && hasEvent(ev, t.id, date, 'skip');
    const time = TIMES_OF_DAY[t.timeOfDay || 'anytime'];
    if (reason || skipped) {
      routine.push(row({ t, title: t.name, muted: true, sub: joinSub(time, reason ? `not that day: ${esc(reason)}` : 'skipped') }));
    } else {
      routine.push(row({ t, title: t.name, done: isDone, date, sub: joinSub(time, t.optional ? 'optional' : '') }));
    }
  }
  for (const t of live) {
    if (t.repeat === 'cycle') {
      const info = cycleInfo(t, ev, date, cx);
      const step = info.doneToday ? info.doneTodayStep : info.step;
      if (info.doneToday) {
        interval.push(row({ t, title: cycleTitle(t, step), done: true, date, sub: stepSwitch(t, info, date) }));
      } else if (['window', 'due', 'overdue'].includes(info.status) && !postponedUntil(ev, t.id, date)) {
        const sub = info.status === 'window' ? `could do · ${days(info.since)} since last` : `was due · ${days(info.since)} since last`;
        interval.push(row({ t, title: cycleTitle(t, step), date, sub }));
      } else continue;
      shown.add(t.id);
    } else if ((t.repeat === 'uses' && !t.autoUse && !t.wear) || t.repeat === 'once') {
      if (!hasEvent(ev, t.id, date)) continue;
      shown.add(t.id);
      interval.push(row({ t, title: t.name, done: true, date, sub: t.repeat === 'uses' ? 'changed' : 'done' }));
    }
  }
  // anything else can be logged as done that day (it was done early, or isn't on the lists)
  const others = live.filter((t) => !shown.has(t.id) && t.repeat !== 'hours' && !t.autoUse && !t.wear &&
    !(t.repeat === 'once' && onceInfo(t, ev).done));
  const prev = addDays(date, -1), next = addDays(date, 1);
  const started = state.settings.startedAt;
  return `<header class="top">
      <button class="link" data-action="close-day">‹ Calendar</button>
      <div class="day-nav">
        <button class="link" data-action="open-day" data-id="${prev}"${started && prev < started ? ' disabled' : ''} aria-label="Day before">‹</button>
        <button class="link" data-action="open-day" data-id="${next}"${next > cur ? ' disabled' : ''} aria-label="Day after">›</button>
      </div>
    </header>
    <div class="date">${esc(humanDate(date))}${date === cur ? ' · today' : ''}</div>
    <section class="dayscore lv${required.length ? dayLevel(sc.today / SCORE.today) : 'none'}">
      <strong>${sc.score}</strong><span>care score · ${doneN} of ${required.length} required done</span>
    </section>
    ${section('Routine', routine)}
    ${section('Interval tasks', interval)}
    ${others.length ? `<section class="section"><h2>Also done that day</h2>
      <div class="minirow"><select name="otherTask" aria-label="Task">${others.map((t) =>
        `<option value="${t.id}">${t.icon ? `${esc(personalEmoji(t.icon))} ` : ''}${esc(t.name)}</option>`).join('')}</select>
      <button class="btn small" data-action="log-other" data-id="${date}">Done</button></div></section>` : ''}
    ${date === cur ? '<p class="sub">This is the current day: the Today tab shows it in full.</p>' : ''}`;
}

// ── All tasks screen ────────────────────────────────────────────

// How many wears clothes take before washing: a reference, not tracked
const LAUNDRY_GUIDE = `<details class="section guide"><summary><h2>🧺 How often to wash clothes</h2></summary>
  <div class="list guide-body">
    <p><b>Rule of thumb:</b> what touches the skin goes in the laundry after one wear; outer layers worn over a top
      can take several. Wash sooner after sweating, a smell or a stain, whatever the count.</p>
    <table>
      <tr><th>Item</th><th>Wears</th></tr>
      <tr><td>👖 Jeans, denim</td><td>4–6</td></tr>
      <tr><td>Trousers, skirts</td><td>2–4</td></tr>
      <tr><td>🧥 Hoodie, sweatshirt (over a top)</td><td>3–5</td></tr>
      <tr><td>🧶 Wool or cashmere sweater</td><td>5–10</td></tr>
      <tr><td>Cotton sweater</td><td>3–5</td></tr>
      <tr><td>Acrylic or polyester sweater</td><td>2–3</td></tr>
      <tr><td>Viscose top or dress</td><td>1–2</td></tr>
      <tr><td>Leggings, sportswear (elastane)</td><td>1</td></tr>
      <tr><td>👕 T-shirt, top, underwear, socks</td><td>1</td></tr>
      <tr><td>👙 Bra</td><td>2–3</td></tr>
    </table>
    <p><b>By fabric.</b> Wool resists smells: airing it overnight often does instead of a wash; wash cool, dry flat.
      Cotton is sturdy but stretches out and holds sweat. Acrylic and polyester keep odours, so they need washing sooner.
      Viscose is weak when wet: cool, gentle wash, no wringing. Elastane loses its stretch from heat: cold wash, no tumble dryer.</p>
    <p><b>Making it last.</b> Hang things up to air between wears and give an item a day off before wearing it again.</p>
    <p><b>Want the app to count?</b> Add a task with “+ Add” → “After N–M uses” (e.g. Jeans, 4–6) and tap +1 when you put it on.</p>
  </div>
</details>`;

function renderTasks() {
  const item = (t) => `<li class="row link-row${t.enabled === false ? ' muted' : ''}" data-action="edit" data-id="${t.id}">
        <div class="body"><div class="title">${ico(t)}${esc(t.name)}${t.enabled === false ? ' · off' : ''}${t.pausedUntil && t.pausedUntil >= today() ? ' · paused' : ''}</div>
        <div class="sub">${esc(scheduleSummary(t))}</div></div><span class="chev">›</span></li>`;
  // Within an area: tasks without a group first, then the groups in the order they first appear;
  // inside a group, on in front of off, then by time of day and order
  const times = Object.keys(TIMES_OF_DAY);
  const byTime = (t) => (t.repeat === 'daily' || t.repeat === 'weekly' ? times.indexOf(t.timeOfDay) : times.length);
  const sorted = (list) => [...list].sort((a, b) => (a.enabled === false) - (b.enabled === false) ||
    byTime(a) - byTime(b) || (a.order ?? 99) - (b.order ?? 99));
  const areas = state.areas.map((a) => {
    const tasks = state.tasks.filter((t) => t.area === a.id);
    const groups = [...new Set(tasks.map((t) => t.group || ''))].sort((x, y) => (x ? 1 : 0) - (y ? 1 : 0));
    const body = groups.map((g) => {
      const list = sorted(tasks.filter((t) => (t.group || '') === g)).map(item).join('');
      const sub = `${g ? `<h3>${esc(g)}</h3>` : ''}<ul class="list">${list}</ul>`;
      return a.id === 'hygiene' && g === 'Clothes' ? sub + LAUNDRY_GUIDE : sub;
    }).join('');
    return `<section class="section area"><h2>${areaTitle(a)}</h2>${body || '<p class="sub">No tasks yet.</p>'}</section>`;
  });
  return `<header class="top"><div class="date">All tasks</div>
    <button class="btn" data-action="new">+ Add</button></header>${areas.join('')}`;
}

// ── Task editor ─────────────────────────────────────────────────

// A field is a <label> unless it already contains labels (checkbox chips): labels must not nest.
const field = (label, html, hint = '') => {
  const tag = html.includes('<label') ? 'div' : 'label';
  return `<${tag} class="field"><span>${label}</span>${html}${hint ? `<small>${hint}</small>` : ''}</${tag}>`;
};
/** A time shown as a button that opens the clock dial; the value travels in a hidden input. */
const clockField = (name, label, value, hint = '') => `<div class="field"><span>${label}</span>
  <button type="button" class="timebtn" data-action="clock" data-name="${name}" data-label="${esc(label)}">${esc(value)}</button>
  <input type="hidden" name="${name}" value="${esc(value)}">${hint ? `<small>${hint}</small>` : ''}</div>`;
/** A row of radio buttons that looks like a segmented switch. */
const seg = (name, options, cur) => `<div class="seg">${Object.entries(options).map(([k, v]) =>
  `<label><input type="radio" name="${name}" value="${k}"${k === cur ? ' checked' : ''}><span>${v}</span></label>`).join('')}</div>`;
const num = (name, v, min = 0) => `<input type="number" inputmode="numeric" min="${min}" name="${name}" value="${esc(v)}">`;

function rowsEditor(kind, rows) {
  const isPhase = kind === 'phase';
  const lines = rows.map((r, i) => `<div class="minirow">
      ${isPhase
        ? `<label>from day ${num(`phase-from-${i}`, r.fromDay)}</label>`
        : `<input name="step-label-${i}" value="${esc(r.label)}" placeholder="What to do">`}
      <label>min ${num(`${kind}-min-${i}`, r.min, 1)}</label>
      <label>max ${num(`${kind}-max-${i}`, r.max, 1)}</label>
      ${rows.length > (isPhase ? 0 : 1) ? `<button type="button" class="icon" data-action="del-${kind}" data-i="${i}" aria-label="Remove">×</button>` : ''}
    </div>${!isPhase && rows.length > 1 ? `<div class="minirow gap"><label>at least every ${num(`step-gap-${i}`, r.maxGap || '', 0)} days</label></div>` : ''}`).join('');
  return `${lines}<button type="button" class="link" data-action="add-${kind}">+ ${isPhase ? 'phase' : 'step'}</button>`;
}

function renderEditor() {
  const t = view.draft;
  const isNew = !state.tasks.some((x) => x.id === t.id);
  const others = state.tasks.filter((x) => x.id !== t.id && (x.repeat === 'daily' || x.repeat === 'weekly'));
  const rules = t.rules || {};
  const ruleBox = (name, list) => others.map((o) => `<label class="chip"><input type="checkbox" name="${name}" value="${o.id}"${list?.includes(o.id) ? ' checked' : ''}> ${esc(o.name)}</label>`).join('');

  let specific = '';
  if (t.repeat === 'daily') {
    specific = `<label class="chip"><input type="checkbox" name="optional"${t.optional ? ' checked' : ''}> optional (doesn’t count toward the score)</label>`;
  } else if (t.repeat === 'weekly') {
    specific = field('Days', `<div class="chips">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="chip"><input type="checkbox" name="days" value="${d}"${(t.days || []).includes(d) ? ' checked' : ''}> ${WD[d]}</label>`).join('')}</div>`) +
      field('Start on', `<input type="date" name="startDate" value="${esc(t.startDate || '')}">`, 'Empty means right away.');
  } else if (t.repeat === 'cycle') {
    specific = field('Steps (days since last time)', rowsEditor('step', t.steps),
      'Several steps take turns, e.g. flip → change. “At least every N days” brings a step up out of turn when it has waited that long (anti-dandruff twice a week: 4). Empty: just in turn.') +
      field('Phased plan', rowsEditor('phase', t.phases || []),
        `Optional. Days count from the routine start (${shortDate(state.settings.planStart)}) and replace the interval.`);
  } else if (t.repeat === 'hours') {
    specific = `<div class="minirow"><label>min ${num('minH', t.minH, 1)} h</label><label>max ${num('maxH', t.maxH, 1)} h</label></div>`;
  } else if (t.repeat === 'uses') {
    specific = `<div class="minirow"><label>min ${num('min', t.min, 1)}</label><label>max ${num('max', t.max, 1)}</label></div>` +
      field('+1 button label', `<input name="useLabel" value="${esc(t.useLabel || '')}" placeholder="e.g. shower">`);
  }

  const rulesHtml = (t.repeat === 'daily' || t.repeat === 'weekly') && others.length ? `
    <details class="field"><summary>Rules</summary>
      <span>Not on the same day as</span><div class="chips">${ruleBox('notSameDay', rules.notSameDay)}</div>
      <span>Not on the day after</span><div class="chips">${ruleBox('notDayAfter', rules.notDayAfter)}</div>
    </details>` : '';

  let status = '';
  if (!isNew) {
    const date = today();
    const hist = state.events.filter((e) => e.taskId === t.id).sort((a, b) => b.ts - a.ts).slice(0, 15);
    const typeName = { done: t.repeat === 'uses' ? 'changed' : 'done', use: '+1', skip: 'skipped', postpone: 'postponed' };
    const stepSel = t.repeat === 'cycle' && t.steps.length > 1 ? (() => {
      const info = cycleInfo(t, state.events, addDays(date, 1), ctx());
      return field('Next step', `<select name="nextStep" data-action="set-next">${t.steps.map((s, i) => `<option value="${i}"${i === info.stepIndex ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</select>`);
    })() : '';
    const paused = t.pausedUntil && t.pausedUntil >= date;
    status = `<section class="section"><h2>Log</h2>
      ${stepSel}
      <div class="minirow"><input type="date" name="markDate" value="${date}" max="${date}">
        <button type="button" class="btn small" data-action="mark-date">${t.repeat === 'uses' ? 'Changed on this day' : 'Done on this day'}</button></div>
      <div class="minirow">${paused
        ? `<span>Paused until ${shortDate(t.pausedUntil)}</span><button type="button" class="btn small" data-action="unpause">Resume</button>`
        : `<input type="date" name="pauseDate" value="${addDays(date, 7)}" min="${date}"><button type="button" class="btn small quiet" data-action="pause">Pause until</button>`}</div>
      ${hist.length ? `<ul class="hist">${hist.map((e) => `<li>${shortDate(e.date)} · ${typeName[e.type] || e.type}${Number.isInteger(e.step) && t.steps?.[e.step] && t.steps.length > 1 ? `: ${esc(lowerFirst(t.steps[e.step].label))}` : ''}${e.until ? ` until ${shortDate(e.until)}` : ''}<button type="button" class="icon" data-action="del-event" data-ev="${e.id}" aria-label="Delete">×</button></li>`).join('')}</ul>` : '<p class="sub">Nothing logged yet.</p>'}
    </section>`;
  }

  return `<header class="top"><button class="link" data-action="back">‹ Back</button><div class="date">${isNew ? 'New task' : 'Task'}</div><span></span></header>
  <form id="editor" class="form" autocomplete="off">
    <div class="namerow">
      ${field('Icon', `<input name="icon" value="${esc(t.icon || '')}" maxlength="8" placeholder="🙂" aria-label="Emoji">`)}
      ${field('Name', `<input name="name" value="${esc(t.name)}" required>`)}
    </div>
    <div class="two">
      ${field('Area', `<select name="area" data-action="area">${state.areas.map((a) =>
        `<option value="${esc(a.id)}"${a.id === t.area ? ' selected' : ''}>${a.icon ? `${esc(a.icon)} ` : ''}${esc(a.name)}</option>`).join('')}</select>`)}
      ${field('Group', `<input name="group" value="${esc(t.group || '')}" list="area-groups" placeholder="optional">
        <datalist id="area-groups">${[...new Set(state.tasks.filter((x) => x.area === t.area && x.group).map((x) => x.group))]
          .map((g) => `<option value="${esc(g)}">`).join('')}</datalist>`)}
    </div>
    <div class="two">
      ${t.repeat === 'daily' || t.repeat === 'weekly' ? field('Time of day', `<select name="timeOfDay">${Object.entries(TIMES_OF_DAY)
        .filter(([k]) => k !== 'midday' || state.settings.middayOn !== false || t.timeOfDay === 'midday')
        .map(([k, v]) => `<option value="${k}"${k === (t.timeOfDay || 'anytime') ? ' selected' : ''}>${v}</option>`).join('')}</select>`) : ''}
      ${t.repeat === 'daily' || t.repeat === 'weekly' ? field('Food', `<select name="food"><option value="">—</option>${Object.entries(FOOD)
        .map(([k, v]) => `<option value="${k}"${k === t.food ? ' selected' : ''}>${v}</option>`).join('')}</select>`) : ''}
      ${field('How often', `<select name="repeat" data-action="repeat">${Object.entries(REPEATS).map(([k, v]) => `<option value="${k}"${k === t.repeat ? ' selected' : ''}>${v}</option>`).join('')}</select>`)}
    </div>
    ${specific}
    ${productSection(t)}
    ${rulesHtml}
    <div class="field"><span>Importance</span>${seg('importance', IMPORTANCE_LEVELS, t.importance || 'normal')}
      <small>How much skipping it lowers the score. Late interval tasks cost little at first and more the later they get.</small></div>
    ${field('Note: which product, how to do it', `<textarea name="note" rows="4">${esc(t.note || '')}</textarea>`)}
    ${t.repeat === 'cycle' || t.repeat === 'uses' ? `<label class="chip"><input type="checkbox" name="earlyBonus"${t.earlyBonus ? ' checked' : ''}> score bonus when done early (+1 per day)</label>` : ''}
    ${t.repeat === 'cycle' ? `<label class="chip"><input type="checkbox" name="afterIllness"${t.afterIllness ? ' checked' : ''}> change after being ill</label>` : ''}
    ${t.repeat === 'cycle' && t.id !== 'shower' ? `<label class="chip"><input type="checkbox" name="withShower"${t.withShower ? ' checked' : ''}> do it in the shower</label>` : ''}
    ${t.repeat === 'uses' ? `<label class="chip"><input type="checkbox" name="autoUse"${t.autoUse === 'shower' ? ' checked' : ''}> +1 by itself after a shower</label>` : ''}
    <label class="chip"><input type="checkbox" name="during"${t.during === 'period' ? ' checked' : ''}> only during period</label>
    <label class="chip"><input type="checkbox" name="enabled"${t.enabled !== false ? ' checked' : ''}> enabled</label>
    <div class="actions"><button class="btn primary" type="submit">Save</button>
      ${isNew ? '' : '<button type="button" class="btn danger quiet" data-action="delete">Delete</button>'}</div>
  </form>${status}`;
}

function productSection(t) {
  const types = Array.isArray(t.productTypes) ? t.productTypes : Object.keys(PRODUCT_TYPES);
  const typeChips = `<details class="field" data-key="ptypes"${view.open.has('ptypes') ? ' open' : ''}><summary>Product types it uses${types.length ? `: ${esc(types.map((k) => PRODUCT_TYPES[k]).join(', '))}` : ': none'}</summary>
    <div class="chips">${Object.entries(PRODUCT_TYPES).map(([k, v]) =>
      `<label class="chip"><input type="checkbox" name="productTypes" value="${k}" data-action="product-types"${types.includes(k) ? ' checked' : ''}> ${v}</label>`).join('')}</div>
    <small>Leave all unticked for tasks without products, like changing clothes.</small></details>`;
  if (!types.length) return typeChips;
  const fitting = state.products.filter((p) => types.includes(p.type));
  return `${typeChips}
    ${field('Products', fitting.length
      ? `<div class="chips">${fitting.map((p) => `<label class="chip"><input type="checkbox" name="products" value="${p.id}"${(t.products || []).includes(p.id) ? ' checked' : ''}> ${esc(p.name)}</label>`).join('')}</div>`
      : `<small>No products of these types yet — add them in the Products tab.</small>`)}
    <details class="field"${t.waterBefore || t.leaveMin || t.rinseAfter ? ' open' : ''}><summary>How to apply</summary>
      <label class="chip"><input type="checkbox" name="waterBefore"${t.waterBefore ? ' checked' : ''}> wet with water first</label>
      <div class="minirow"><label>leave on ${num('leaveMin', t.leaveMin || '', 0)} min</label></div>
      <label class="chip"><input type="checkbox" name="rinseAfter"${t.rinseAfter ? ' checked' : ''}> rinse off afterwards</label>
    </details>`;
}

function collectForm() {
  const form = document.getElementById('editor');
  if (!form) return;
  const fd = new FormData(form);
  const t = view.draft;
  t.name = (fd.get('name') || '').trim() || 'Untitled';
  t.icon = (fd.get('icon') || '').trim();
  t.area = fd.get('area') || t.area;
  t.group = (fd.get('group') || '').trim() || null;
  if (fd.has('timeOfDay')) t.timeOfDay = fd.get('timeOfDay');
  if (fd.has('food')) t.food = fd.get('food') || null;
  t.importance = fd.get('importance') || 'normal';
  if (!t.timeOfDay) t.timeOfDay = 'anytime';
  t.note = fd.get('note') || '';
  t.enabled = fd.get('enabled') === 'on';
  t.during = fd.get('during') === 'on' ? 'period' : null;
  if (t.repeat === 'cycle' || t.repeat === 'uses') t.earlyBonus = fd.get('earlyBonus') === 'on';
  const n = (k, d) => { const v = parseInt(fd.get(k), 10); return Number.isFinite(v) ? v : d; };
  t.productTypes = fd.getAll('productTypes');
  // keep only products of the allowed types
  t.products = fd.getAll('products').filter((id) => {
    const p = state.products.find((x) => x.id === id);
    return p && t.productTypes.includes(p.type);
  });
  if (t.repeat === 'cycle' && t.id !== 'shower') t.withShower = fd.get('withShower') === 'on';
  if (t.repeat === 'cycle') t.afterIllness = fd.get('afterIllness') === 'on';
  if (t.repeat === 'uses') t.autoUse = fd.get('autoUse') === 'on' ? 'shower' : null;
  t.waterBefore = fd.get('waterBefore') === 'on';
  t.rinseAfter = fd.get('rinseAfter') === 'on';
  t.leaveMin = Math.max(0, n('leaveMin', 0)) || null;
  if (t.repeat === 'daily') t.optional = fd.get('optional') === 'on';
  if (t.repeat === 'weekly') {
    t.days = fd.getAll('days').map(Number);
    t.startDate = fd.get('startDate') || null;
  }
  if (t.repeat === 'daily' || t.repeat === 'weekly') {
    t.rules = { notSameDay: fd.getAll('notSameDay'), notDayAfter: fd.getAll('notDayAfter') };
  }
  if (t.repeat === 'cycle') {
    t.steps = t.steps.map((s, i) => {
      const min = Math.max(1, n(`step-min-${i}`, s.min));
      const maxGap = Math.max(0, n(`step-gap-${i}`, 0)) || null;
      return { label: (fd.get(`step-label-${i}`) || '').trim() || 'Do it', min, max: Math.max(min, n(`step-max-${i}`, s.max)), ...(maxGap ? { maxGap } : {}) };
    });
    t.phases = (t.phases || []).map((p, i) => {
      const min = Math.max(1, n(`phase-min-${i}`, p.min));
      return { fromDay: Math.max(0, n(`phase-from-${i}`, p.fromDay)), min, max: Math.max(min, n(`phase-max-${i}`, p.max)) };
    });
  }
  if (t.repeat === 'hours') {
    t.minH = Math.max(1, n('minH', t.minH));
    t.maxH = Math.max(t.minH, n('maxH', t.maxH));
  }
  if (t.repeat === 'uses') {
    t.min = Math.max(1, n('min', t.min));
    t.max = Math.max(t.min, n('max', t.max));
    t.useLabel = (fd.get('useLabel') || '').trim();
  }
}

function applyRepeatDefaults(t) {
  if (t.repeat === 'weekly' && !t.days) t.days = [];
  if (t.repeat === 'cycle' && !t.steps) t.steps = [{ label: 'Do it', min: 7, max: 7 }];
  if (t.repeat === 'uses' && !t.min) { t.min = 3; t.max = 4; }
  if (t.repeat === 'hours' && !t.minH) { t.minH = 4; t.maxH = 6; }
}

// ── Settings ────────────────────────────────────────────────────

function renderSettings() {
  const s = state.settings;
  const opt = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${v}</option>`).join('');
  const periods = [...state.periods].sort((a, b) => (a.start < b.start ? 1 : -1));
  const illnesses = [...state.illnesses].sort((a, b) => (a.start < b.start ? 1 : -1));
  const cat = view.settingsCat || 'info';
  // Every category stays in the page (one form, one Save); the tabs only show one at a time
  const part = (key, title, html) => `<section class="section" data-cat="${key}"${key === cat ? '' : ' hidden'}><h2>${title}</h2>${html}</section>`;
  return `<header class="top"><div class="date">Settings</div></header>
  <nav class="subtabs">${Object.entries(SETTINGS_CATS).map(([k, v]) =>
    `<button type="button" data-action="settings-cat" data-id="${k}"${k === cat ? ' class="active"' : ''}>${v}</button>`).join('')}</nav>
  <form id="settings" class="form">
    ${part('info', 'Profile', `<div class="form">
        <div class="two">
          ${field('Age', num('age', s.age ?? '', 1))}
          ${field('Skin type', `<select name="skinType"><option value="">—</option>${opt(SKIN_TYPES, s.skinType)}</select>`)}
        </div>
        <div data-show="combination"${s.skinType === 'combination' ? '' : ' hidden'}>
          <div class="field"><span>Skin type by zone</span>
            <div class="zones">${Object.entries(SKIN_ZONES).map(([z, label]) => `<label class="zone"><span>${label}</span>
              <select name="zone-${z}"><option value="">—</option>${Object.entries(SKIN_TYPES).filter(([k]) => k !== 'combination')
                .map(([k, v]) => `<option value="${k}"${s.skinZones?.[z] === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`).join('')}
            </div>
          </div>
        </div>
        <label class="chip"><input type="checkbox" name="hasAllergies"${s.hasAllergies ? ' checked' : ''}> I have allergies</label>
        <div data-show="allergies"${s.hasAllergies ? '' : ' hidden'}>
          ${field('Allergic to', `<textarea name="allergies" rows="2">${esc(s.allergies)}</textarea>`)}
        </div>
        ${field('Other notes about my skin', `<textarea name="notes" rows="3" placeholder="what dried it out, what worked, …">${esc(s.notes)}</textarea>`)}
      </div>`)}
    ${part('clothes', 'Clothes', `<div class="form">
        ${field('Bra', `<select name="braMode">${opt(BRA_MODES, s.braMode)}</select>`, 'Every day: it’s in the daily routine. Some days: also there, with “not today”.')}
      </div>`)}
    ${part('timings', 'Time of day', `<div class="form">
        <p class="warn" data-settings-error hidden></p>
        <label class="chip"><input type="checkbox" name="middayOn"${s.middayOn !== false ? ' checked' : ''}> Midday</label>
        <div class="three${s.middayOn !== false ? '' : ' no-midday'}">
          ${clockField('morningStart', 'Morning from', s.morningStart)}
          <div data-show="midday"${s.middayOn !== false ? '' : ' hidden'}>${clockField('middayStart', 'Midday from', s.middayStart)}</div>
          ${clockField('eveningStart', 'Evening from', s.eveningStart)}
        </div>
        <small class="sub">The current part of the day is shown first; later ones stay folded until their time. After midnight it’s still evening until you start a new day.</small>
        <div class="two">
          ${clockField('dayStart', 'New day after', s.dayStart || '00:00', 'The day only changes when you tap “Start new day”. After this time the app offers it.')}
          ${field('Routine start', `<input type="date" name="planStart" value="${esc(s.planStart || '')}">`, 'Week-by-week plans count from this date.')}
        </div>
      </div>`)}
    ${part('cycle', 'Cycle', `<div class="form">
        <div class="two">
          ${field('Cycle length, approx. days', num('cycleLength', s.cycleLength, 15), 'Replaced by your real average once there are a few periods logged.')}
          ${field('Period length, days', num('periodLength', s.periodLength, 1))}
        </div>
      </div>`)}
    ${part('look', 'Look', `<div class="form">
        <div class="field"><span>Theme</span>
          ${seg('theme', THEMES, s.theme || 'system')}
        </div>
        <div class="field"><span>Emoji skin tone</span>
          ${seg('emojiTone', Object.fromEntries(TONES.map((t) => [t, `✋${t}`])), s.emojiTone || '')}
        </div>
        <div class="field"><span>People in emoji</span>
          ${seg('emojiGender', EMOJI_GENDERS, s.emojiGender || 'neutral')}
        </div>
      </div>`)}
    <div class="actions" data-cat="info clothes timings cycle look"${cat === 'app' || cat === 'areas' ? ' hidden' : ''}><button class="btn primary" type="submit">Save</button></div>
  </form>
  ${part('cycle', 'Past periods', `
    ${periods.length ? `<ul class="hist">${periods.map((p) =>
      `<li>${shortDate(p.start)} – ${p.end ? shortDate(p.end) : '…'}<button type="button" class="icon" data-action="period-del" data-start="${p.start}" aria-label="Delete">×</button></li>`).join('')}</ul>`
      : '<p class="sub">Nothing logged yet. Add a few past periods to get a better prediction.</p>'}
    <div class="minirow">
      <label>start <input type="date" name="periodPast" max="${today()}"></label>
      <label>end <input type="date" name="periodPastEnd" max="${today()}"></label>
    </div>
    <button type="button" class="btn small" data-action="period-add">Add period</button>`)}
  ${part('cycle', 'Being ill', `
    <p class="sub">Tap “I’m ill” on the Today screen, then “Feeling better”. Tasks marked “after being ill”
      (the toothbrush) come up as soon as you’re better.</p>
    ${illnesses.length ? `<ul class="hist">${illnesses.map((x) =>
      `<li>${shortDate(x.start)} – ${x.end ? shortDate(x.end) : '…'}<button type="button" class="icon" data-action="ill-del" data-start="${x.start}" aria-label="Delete">×</button></li>`).join('')}</ul>` : ''}
    <div class="minirow">
      <label>start <input type="date" name="illPast" max="${today()}"></label>
      <label>end <input type="date" name="illPastEnd" max="${today()}"></label>
    </div>
    <button type="button" class="btn small" data-action="ill-add">Add</button>`)}
  ${part('areas', 'Areas', renderAreas())}
  ${part('app', 'Reminders', renderReminders())}
  ${part('app', 'Data', `
    <p class="sub">Everything is stored only on this phone, in the browser. Save a backup now and then.</p>
    <div class="actions">
      <button class="btn" data-action="export">Save backup</button>
      <label class="btn">Load backup<input type="file" accept="application/json,.json" data-action="import" hidden></label>
    </div>
    <div class="actions"><button class="btn danger quiet" data-action="reset">Reset everything</button></div>
    <p class="sub version">Afterglow version ${APP_VERSION}</p>`)}`;
}

/** Settings → Areas: changes are saved right away, apart from the main Save button. */
function renderAreas() {
  const n = (id) => state.tasks.filter((t) => t.area === id).length;
  const last = state.areas.length - 1;
  const rows = state.areas.map((a, i) => `<li class="row arearow">
      <input name="area-icon" data-id="${esc(a.id)}" value="${esc(a.icon || '')}" maxlength="8" placeholder="🙂" aria-label="Emoji">
      <div class="body"><input name="area-name" data-id="${esc(a.id)}" value="${esc(a.name)}" aria-label="Name">
        <div class="sub">${tasksWord(n(a.id))}</div></div>
      <button type="button" class="icon" data-action="area-move" data-id="${esc(a.id)}" data-dir="-1" aria-label="Move up"${i ? '' : ' disabled'}>↑</button>
      <button type="button" class="icon" data-action="area-move" data-id="${esc(a.id)}" data-dir="1" aria-label="Move down"${i < last ? '' : ' disabled'}>↓</button>
      <button type="button" class="icon" data-action="area-del" data-id="${esc(a.id)}" aria-label="Delete"${last ? '' : ' disabled'}>×</button>
    </li>`).join('');
  return `<p class="sub">Areas of life your tasks belong to: hygiene, health, home, anything. Today can show one at a time.
      A task's area is changed in its editor.</p>
    <ul class="list">${rows}</ul>
    <div class="minirow"><input name="newArea" placeholder="New area, e.g. Home"><button type="button" class="btn small" data-action="area-add">Add</button></div>
    <h3 class="subhead">Ready-made</h3>
    <p class="sub">Tick what you need. Intervals count from today: if you last did something on another day,
      set it in the task with “Done on this day”. Intervals and notes can be changed in All tasks.</p>
    ${AREA_SETS.map(renderSet).join('')}`;
}

/** One ready-made area: the tasks not added yet, as ticks (the usual ones ticked to start with). */
function renderSet(set) {
  const have = new Set(state.tasks.map((t) => t.id));
  const left = set.tasks.filter((t) => !have.has(t.id));
  const a = areaById(set.area.id) || set.area;
  const key = `set-${set.area.id}`;
  const head = `${areaTitle(a)} · ${left.length ? `${tasksWord(left.length)} to add` : 'all added'}`;
  if (!left.length) return `<div class="setbox done"><div class="g-head">${head}</div></div>`;
  return `<details class="setbox" data-key="${key}"${view.open.has(key) ? ' open' : ''}><summary class="g-head">${head}</summary>
    <div class="chips">${left.map((t) => `<label class="chip"><input type="checkbox" name="${key}" value="${t.id}"${t.pick ? ' checked' : ''}>
      ${t.icon ? `${esc(personalEmoji(t.icon))} ` : ''}${esc(t.name)} <span class="sub">${esc(scheduleSummary(t))}</span></label>`).join('')}</div>
    <div class="actions"><button type="button" class="btn small primary" data-action="set-add" data-id="${set.area.id}">Add to ${esc(a.name)}</button></div>
  </details>`;
}

// ── Products ────────────────────────────────────────────────────

function renderProducts() {
  const used = (id) => state.tasks.filter((t) => (t.products || []).includes(id)).map((t) => t.name);
  const groups = Object.entries(PRODUCT_TYPES).map(([type, label]) => {
    const items = state.products.filter((p) => p.type === type).map((p) => {
      const u = used(p.id);
      return `<li class="row link-row" data-action="edit-product" data-id="${p.id}">
        <div class="body"><div class="title">${esc(p.name)}</div>
        <div class="sub">${u.length ? `in: ${esc(u.join(', '))}` : 'not used in any task'}</div></div><span class="chev">›</span></li>`;
    });
    return items.length ? `<section class="section"><h2>${label}</h2><ul class="list">${items.join('')}</ul></section>` : '';
  }).join('');
  return `<header class="top"><div class="date">Products</div>
    <button class="btn" data-action="new-product">+ Add</button></header>
    ${groups || '<p class="sub">No products yet. Add what you use, then attach products to tasks in All tasks.</p>'}`;
}

/** The routine steps a product of this type goes to by default (only ones that still take that type). */
function defaultUsedIn(type) {
  const map = byId();
  return [].concat(PRODUCT_TASK[type] || []).filter((id) => map[id] && accepts(map[id], type));
}

function renderProductEditor() {
  const p = view.product;
  const isNew = !state.products.some((x) => x.id === p.id);
  return `<header class="top"><button class="link" data-action="back-products">‹ Back</button><div class="date">${isNew ? 'New product' : 'Product'}</div><span></span></header>
  <form id="product" class="form" autocomplete="off">
    ${field('Name', `<input name="name" value="${esc(p.name)}" required placeholder="e.g. CeraVe gel-cream">`)}
    ${field('Type', `<select name="type">${Object.entries(PRODUCT_TYPES).map(([k, v]) => `<option value="${k}"${k === p.type ? ' selected' : ''}>${v}</option>`).join('')}</select>`)}
    ${field('Suits skin types', `<div class="chips"><label class="chip"><input type="checkbox" name="skinAll"${(p.skinTypes || []).length ? '' : ' checked'}> All</label>${Object.entries(SKIN_TYPES).map(([k, v]) =>
      `<label class="chip"><input type="checkbox" name="skinTypes" value="${k}"${(p.skinTypes || []).includes(k) ? ' checked' : ''}> ${v}</label>`).join('')}</div>`)}
    ${field('Note', `<textarea name="note" rows="4" placeholder="active ingredients, where to buy, how to use">${esc(p.note || '')}</textarea>`)}
    ${field('Used in', `<div class="chips">${state.tasks.filter((t) => t.repeat !== 'once' && accepts(t, p.type)).map((t) => {
      const on = (p.usedIn || []).includes(t.id);
      return `<label class="chip"><input type="checkbox" name="usedIn" value="${t.id}"${on ? ' checked' : ''}> ${esc(t.name)}${t.enabled === false ? ' (off)' : ''}</label>`;
    }).join('') || '<small>No task uses this type yet. Allow it in a task’s “Product types it uses”.</small>'}</div>`, 'A step that is off gets turned on when you attach a product to it.')}
    <div class="actions"><button class="btn primary" type="submit">Save</button>
      ${isNew ? '' : '<button type="button" class="btn danger quiet" data-action="delete-product">Delete</button>'}</div>
  </form>`;
}

// ── Reminders (skeleton) ────────────────────────────────────────
// Without a server, Android only offers Periodic Background Sync:
// it works in the installed app, roughly once a day, and the phone picks the exact time.

const reminders = { status: 'unknown' };

async function checkReminders() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) { reminders.status = 'unsupported'; return; }
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) { reminders.status = 'no-sw'; return; }
  if (Notification.permission === 'denied') { reminders.status = 'denied'; return; }
  if (!('periodicSync' in reg)) { reminders.status = Notification.permission === 'granted' ? 'only-test' : 'off'; return; }
  const tags = await reg.periodicSync.getTags().catch(() => []);
  if (tags.includes(OLD_REMINDER_TAG)) {
    // turned on before the app was renamed: move it to the new name
    await reg.periodicSync.unregister(OLD_REMINDER_TAG).catch(() => {});
    await reg.periodicSync.register(REMINDER_TAG, { minInterval: 12 * 3600 * 1000 }).catch(() => {});
    tags.push(REMINDER_TAG);
  }
  reminders.status = tags.includes(REMINDER_TAG) ? 'on' : 'off';
}

function renderReminders() {
  const text = {
    unknown: 'Checking…',
    unsupported: 'This browser doesn’t support notifications.',
    'no-sw': 'Available once the app is opened from its hosted address.',
    denied: 'Notifications are blocked in the browser settings for this site.',
    'only-test': 'Background reminders are unavailable: install the app to the home screen from Chrome.',
    off: 'Once a day the phone picks a moment and shows what’s left for today. Needs the app installed on the home screen.',
    on: 'On. The phone picks the time, roughly once a day.',
  }[reminders.status];
  const canEnable = ['off', 'only-test'].includes(reminders.status);
  return `<p class="sub">${text}</p>
    <div class="actions">
      ${canEnable ? '<button class="btn" data-action="reminders-on">Turn on</button>' : ''}
      ${reminders.status === 'on' ? '<button class="btn quiet" data-action="reminders-off">Turn off</button>' : ''}
      ${['on', 'off', 'only-test'].includes(reminders.status) ? '<button class="btn quiet" data-action="reminders-test">Test</button>' : ''}
    </div>`;
}

async function enableReminders() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { await checkReminders(); return; }
  const reg = await navigator.serviceWorker.ready;
  if ('periodicSync' in reg) {
    try {
      await reg.periodicSync.register(REMINDER_TAG, { minInterval: 12 * 3600 * 1000 });
    } catch { /* Chrome only allows this for installed apps */ }
  }
  snapshotForReminders();
  await checkReminders();
}

// ── Clock dial (12-hour face, like an alarm clock: hour first, then minutes) ──

function openClock(title, value, onPick) {
  let [h, m] = String(value || '00:00').split(':').map(Number);
  let mode = 'h';
  const C = 120, RAD = 92;
  const pos = (i, n) => {
    const a = (i / n) * 2 * Math.PI;
    return [C + RAD * Math.sin(a), C - RAD * Math.cos(a)];
  };
  const p2 = (n) => String(n).padStart(2, '0');
  const box = document.createElement('div');
  box.className = 'clock-overlay';
  box.innerHTML = `<div class="clock-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="clock-title">${esc(title)}</div>
    <div class="clock-read">
      <button type="button" data-k="h"></button><span>:</span><button type="button" data-k="m"></button>
      <div class="ampm"><button type="button" data-ap="am">AM</button><button type="button" data-ap="pm">PM</button></div>
    </div>
    <svg class="dial" viewBox="0 0 240 240"><circle cx="${C}" cy="${C}" r="116" class="d-face"/>
      <line x1="${C}" y1="${C}" class="d-hand"/><circle r="18" class="d-knob"/><circle cx="${C}" cy="${C}" r="3" class="d-pin"/>
      <g class="d-nums"></g></svg>
    <div class="actions clock-actions"><button type="button" class="btn quiet" data-k="cancel">Cancel</button>
      <button type="button" class="btn primary" data-k="ok">OK</button></div>
  </div>`;
  const svg = box.querySelector('svg');
  const draw = () => {
    const pm = h >= 12;
    box.querySelector('[data-k=h]').textContent = p2(h % 12 || 12);
    box.querySelector('[data-k=m]').textContent = p2(m);
    box.querySelector('[data-k=h]').classList.toggle('on', mode === 'h');
    box.querySelector('[data-k=m]').classList.toggle('on', mode === 'm');
    box.querySelector('[data-ap=am]').classList.toggle('on', !pm);
    box.querySelector('[data-ap=pm]').classList.toggle('on', pm);
    const sel = mode === 'h' ? h % 12 : m / 5;
    box.querySelector('.d-nums').innerHTML = Array.from({ length: 12 }, (_, i) => {
      const [x, y] = pos(i, 12);
      const label = mode === 'h' ? (i || 12) : p2(i * 5);
      return `<text x="${x}" y="${y}"${i === sel ? ' class="on"' : ''}>${label}</text>`;
    }).join('');
    const [x, y] = mode === 'h' ? pos(h % 12, 12) : pos(m, 60);
    const hand = box.querySelector('.d-hand');
    hand.setAttribute('x2', x); hand.setAttribute('y2', y);
    const knob = box.querySelector('.d-knob');
    knob.setAttribute('cx', x); knob.setAttribute('cy', y);
  };
  // angle from 12 o'clock, clockwise → nearest hour, or nearest 5 minutes
  const pick = (e) => {
    const r = svg.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const step = Math.round(((Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360) / 30) % 12;
    if (mode === 'h') h = step + (h >= 12 ? 12 : 0);
    else m = step * 5;
    draw();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  let dragging = false;
  svg.addEventListener('pointerdown', (e) => { dragging = true; svg.setPointerCapture(e.pointerId); pick(e); });
  svg.addEventListener('pointermove', (e) => { if (dragging) pick(e); });
  svg.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false;
    if (mode === 'h') { mode = 'm'; draw(); }
  });
  box.addEventListener('click', (e) => {
    if (e.target === box) return close();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ap) h = (h % 12) + (b.dataset.ap === 'pm' ? 12 : 0);
    else if (b.dataset.k === 'h' || b.dataset.k === 'm') mode = b.dataset.k;
    else if (b.dataset.k === 'cancel') return close();
    else if (b.dataset.k === 'ok') { onPick(`${p2(h)}:${p2(m)}`); return close(); }
    draw();
  });
  document.addEventListener('keydown', onKey);
  document.body.append(box);
  draw();
  box.querySelector('[data-k=ok]').focus();
}

// ── Rendering and events ────────────────────────────────────────

const app = document.getElementById('app');

function render() {
  let html;
  if (view.tab === 'edit' && view.draft) html = renderEditor();
  else if (view.tab === 'product' && view.product) html = renderProductEditor();
  else if (view.tab === 'products') html = renderProducts();
  else if (view.tab === 'tasks') html = renderTasks();
  else if (view.tab === 'settings') html = renderSettings();
  else if (view.tab === 'calendar') html = renderCalendar();
  else html = renderToday();
  app.innerHTML = html;
  animateScore();
  document.querySelectorAll('nav.tabs button').forEach((b) => {
    const tab = { edit: 'tasks', product: 'products' }[view.tab] || view.tab;
    b.classList.toggle('active', b.dataset.tab === tab);
  });
}

function go(tab) {
  view.tab = tab;
  if (tab === 'settings') checkReminders().then(() => view.tab === 'settings' && render()).catch(() => {});
  if (tab !== 'edit') view.draft = null;
  if (tab !== 'product') view.product = null;
  if (tab !== 'calendar') { view.day = null; view.month = null; }
  render();
  window.scrollTo(0, 0);
}

function openEditor(task) {
  view.draft = clone(task);
  view.open.delete('ptypes');
  view.tab = 'edit';
  render();
  window.scrollTo(0, 0);
}

function commitDraft() {
  const t = view.draft;
  const i = state.tasks.findIndex((x) => x.id === t.id);
  if (i >= 0) state.tasks[i] = clone(t); else state.tasks.push(clone(t));
  save();
}

/**
 * Tasks are done top to bottom: when a task whose details are open gets checked off, its details
 * fold and the next task still to do down the screen opens its details (if it has any).
 */
function advanceNotes(id, el) {
  if (!view.notes.has(id)) return;
  view.notes.delete(id);
  const rows = [...app.querySelectorAll('li.row[data-row]')];
  const i = rows.indexOf(el.closest('li.row'));
  const next = rows.slice(i + 1).find((r) => !r.classList.contains('done') && !r.classList.contains('muted'));
  const t = next && byId()[next.dataset.row];
  if (t && hasDetails(t) && !view.notes.has(t.id)) {
    view.notes.add(t.id);
    view.scrollTo = t.id;
  }
}

const actions = {
  toggle(id, el) {
    const date = el?.dataset.date || today();
    const linked = state.tasks.filter((t) => t.repeat === 'uses' && t.autoUse === id && t.enabled !== false);
    if (removeLastEvent(id, 'done', date)) {
      // undo the automatic +1 that came with it
      for (const t of linked) {
        const i = state.events.findLastIndex((e) => e.taskId === t.id && e.type === 'use' && e.date === date && e.via === id);
        if (i >= 0) state.events.splice(i, 1);
      }
      save();
    } else {
      markDone(id, date);
      advanceNotes(id, el);
    }
  },
  /** “Actually did: …”: which step of an alternating task this check-off was. */
  'set-step'(id, el) {
    const date = el.dataset.date || today();
    const e = state.events.findLast((x) => x.taskId === id && x.type === 'done' && x.date === date);
    if (!e) return 'noop';
    e.step = +el.dataset.step;
    save();
  },
  skip(id, el) {
    const reason = el.dataset.reason;
    addEvent(id, 'skip', today(), reason ? { reason } : {});
    // Some skip reasons come with a one-time explanation (e.g. SPF indoors)
    const r = (byId()[id]?.skipReasons || []).find((x) => x.id === reason);
    const key = `${id}:${reason}`;
    if (r?.warnOnce && !state.seenWarnings.includes(key)) {
      state.seenWarnings.push(key);
      view.notice = r.warnOnce;
      save();
      window.scrollTo(0, 0);
    }
  },
  'dismiss-notice'() { view.notice = null; },
  'open-day'(d) {
    if (!d || d > today()) return 'noop';
    view.day = d;
    view.month = monthOf(d);
    window.scrollTo(0, 0);
  },
  'close-day'() { view.day = null; },
  month(n) { view.month = shiftMonth(view.month || monthOf(today()), +n); },
  'log-other'(date) {
    const id = app.querySelector('[name=otherTask]')?.value;
    if (!id) return 'noop';
    markDone(id, date);
  },
  'show-area'(id) {
    try { if (id) localStorage.setItem(AREA_KEY, id); else localStorage.removeItem(AREA_KEY); } catch { /* just for now */ }
  },
  'settings-cat'(cat) {
    view.settingsCat = cat;
    app.querySelectorAll('[data-cat]').forEach((el) => { el.hidden = !el.dataset.cat.split(' ').includes(cat); });
    app.querySelectorAll('.subtabs button').forEach((b) => b.classList.toggle('active', b.dataset.id === cat));
    return 'noop';
  },
  clock(_, el) {
    const input = el.parentElement.querySelector(`input[name="${el.dataset.name}"]`);
    openClock(el.dataset.label, input.value, (v) => { input.value = v; el.textContent = v; });
    return 'noop';
  },
  'end-day'() {
    state.day.ended = true;
    save();
    window.scrollTo(0, 0);
  },
  'reopen-day'() {
    state.day.ended = false;
    save();
  },
  'start-day'() {
    // the next day, or today's calendar date if more days have passed (e.g. after a trip)
    const next = addDays(state.day.current, 1);
    const cal = calendarDay();
    state.day = { current: cal > next ? cal : next, ended: false, startedTs: Date.now() };
    view.lastScore = undefined;
    save();
    window.scrollTo(0, 0);
  },
  unskip(id) { removeLastEvent(id, 'skip', today()); },
  unpostpone(id) {
    const d = today();
    state.events = state.events.filter((e) => !(e.taskId === id && e.type === 'postpone' && e.date <= d && d < e.until));
    save();
  },
  use(id, el) {
    addEvent(id, 'use');
    if (byId()[id]?.wear) advanceNotes(id, el); // the bra row is checked off this way
  },
  unuse(id) { removeLastEvent(id, 'use', today()); },
  change(id) { addEvent(id, 'done'); },
  unchange(id) { removeLastEvent(id, 'done', today()); },
  note(id) { view.notes.has(id) ? view.notes.delete(id) : view.notes.add(id); },
  edit(id) { openEditor(byId()[id]); return 'noop'; },
  new() {
    const area = shownArea() || state.areas[0]?.id || 'other';
    openEditor({ id: 'c-' + uid(), name: '', area, group: null, timeOfDay: 'anytime', repeat: 'cycle', steps: [{ label: 'Do it', min: 7, max: 7 }], note: '', productTypes: [] });
    return 'noop';
  },
  back() { go('tasks'); return 'noop'; },
  'add-step'() { collectForm(); view.draft.steps.push({ label: 'Do it', min: 3, max: 4 }); },
  'del-step'(_, el) { collectForm(); view.draft.steps.splice(+el.dataset.i, 1); },
  'add-phase'() {
    collectForm();
    const p = view.draft.phases || (view.draft.phases = []);
    const last = p[p.length - 1];
    p.push({ fromDay: last ? last.fromDay + 14 : 0, min: 1, max: 2 });
  },
  'del-phase'(_, el) { collectForm(); view.draft.phases.splice(+el.dataset.i, 1); },
  'mark-date'() {
    const d = document.querySelector('[name=markDate]').value;
    if (!d) return 'noop';
    collectForm(); commitDraft();
    markDone(view.draft.id, d);
  },
  pause() {
    const d = document.querySelector('[name=pauseDate]').value;
    collectForm(); view.draft.pausedUntil = d; commitDraft();
  },
  unpause() { collectForm(); view.draft.pausedUntil = null; commitDraft(); },
  'del-event'(_, el) {
    state.events = state.events.filter((e) => e.id !== el.dataset.ev);
    save();
  },
  delete() {
    if (!confirm('Delete this task and everything logged for it?')) return 'noop';
    const id = view.draft.id;
    state.tasks = state.tasks.filter((t) => t.id !== id);
    state.events = state.events.filter((e) => e.taskId !== id);
    if (DEFAULT_TASKS.some((t) => t.id === id)) state.removedDefaults.push(id);
    save();
    go('tasks');
    return 'noop';
  },
  export() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `afterglow-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return 'noop';
  },
  'feel-fine'() {
    state.feelingFine = today();
    save();
  },
  'ill-start'() {
    const d = today();
    if (!illnessStatus(state.illnesses, d).ill) state.illnesses.push({ start: d });
    save();
  },
  'ill-end'() {
    const cur = illnessStatus(state.illnesses, today()).current;
    if (cur) { cur.end = today(); save(); }
  },
  'ill-add'() {
    const d = document.querySelector('[name=illPast]').value;
    let end = document.querySelector('[name=illPastEnd]').value;
    if (!d || state.illnesses.some((x) => x.start === d)) return 'noop';
    if (end && end < d) end = '';
    state.illnesses.push(end ? { start: d, end } : { start: d });
    save();
  },
  'ill-del'(_, el) {
    state.illnesses = state.illnesses.filter((x) => x.start !== el.dataset.start);
    save();
  },
  'period-start'() {
    const d = today();
    if (!state.periods.some((p) => p.start === d)) state.periods.push({ start: d });
    save();
  },
  'period-end'() {
    const ps = periodStatus(state.periods, today(), ctx());
    const p = state.periods.find((x) => x.start === ps.last?.start);
    if (p) { p.end = today(); save(); }
  },
  'period-add'() {
    const d = document.querySelector('[name=periodPast]').value;
    let end = document.querySelector('[name=periodPastEnd]').value;
    if (!d || state.periods.some((p) => p.start === d)) return 'noop';
    if (end && end < d) end = '';
    if (!end) {
      // no end given: assume the usual length (unless that's still in the future)
      const guess = addDays(d, (state.settings.periodLength || 5) - 1);
      end = guess < today() ? guess : '';
    }
    state.periods.push(end ? { start: d, end } : { start: d });
    save();
  },
  'new-product'() {
    view.product = { id: 'p-' + uid(), name: '', type: 'moisturizer', note: '' };
    view.product.usedIn = defaultUsedIn('moisturizer');
    view.tab = 'product';
  },
  'edit-product'(id) {
    view.product = clone(state.products.find((p) => p.id === id));
    // the editor works on a copy of the links; Save writes them back to the tasks
    view.product.usedIn = state.tasks.filter((t) => (t.products || []).includes(id)).map((t) => t.id);
    view.tab = 'product';
  },
  'back-products'() { go('products'); return 'noop'; },
  'delete-product'() {
    if (!confirm('Delete this product? Tasks that use it will just lose the link.')) return 'noop';
    const id = view.product.id;
    state.products = state.products.filter((p) => p.id !== id);
    for (const t of state.tasks) if (t.products) t.products = t.products.filter((x) => x !== id);
    save();
    go('products');
    return 'noop';
  },
  'period-del'(_, el) {
    state.periods = state.periods.filter((p) => p.start !== el.dataset.start);
    save();
  },
  'reminders-on'() { enableReminders().then(render); return 'noop'; },
  'reminders-off'() {
    navigator.serviceWorker.ready.then((r) => r.periodicSync?.unregister(REMINDER_TAG)).then(checkReminders).then(render);
    return 'noop';
  },
  'reminders-test'() {
    Notification.requestPermission().then((p) => {
      if (p !== 'granted') return;
      const sc = careScore(state.tasks, state.events, today(), ctx(), Date.now());
      const left = sc.todayItems.filter((x) => !x.done).length;
      return navigator.serviceWorker.ready.then((r) => r.showNotification('Afterglow', {
        body: `Score ${sc.score}. ${left ? `${tasksWord(left)} left` : 'All done'}`,
        icon: 'icons/icon-192.png', tag: REMINDER_TAG,
      }));
    }).then(checkReminders).then(render);
    return 'noop';
  },
  'area-add'() {
    const name = (app.querySelector('[name=newArea]')?.value || '').trim();
    if (!name) return 'noop';
    state.areas.push({ id: 'a-' + uid(), name, icon: '' });
    save();
  },
  'set-add'(id) {
    const set = AREA_SETS.find((x) => x.area.id === id);
    if (!set) return 'noop';
    const ids = [...app.querySelectorAll(`[name="set-${id}"]:checked`)].map((x) => x.value);
    const have = new Set(state.tasks.map((t) => t.id));
    const add = set.tasks.filter((t) => ids.includes(t.id) && !have.has(t.id));
    if (!add.length) return 'noop';
    if (!areaById(id)) state.areas.push(clone(set.area));
    for (const t of add) {
      const { pick, ...task } = clone(t);
      // a dentist visit every 6 months shouldn't be due the day it's added: count from today
      if (task.repeat === 'cycle') task.lastDate = today();
      state.tasks.push({ ...task, area: id });
    }
    save();
  },
  'area-move'(id, el) {
    const i = state.areas.findIndex((a) => a.id === id);
    const j = i + Number(el.dataset.dir);
    if (i < 0 || j < 0 || j >= state.areas.length) return 'noop';
    [state.areas[i], state.areas[j]] = [state.areas[j], state.areas[i]];
    save();
  },
  'area-del'(id) {
    const i = state.areas.findIndex((a) => a.id === id);
    if (i < 0 || state.areas.length < 2) return 'noop';
    const a = state.areas[i];
    const tasks = state.tasks.filter((t) => t.area === id);
    // its tasks go to the area above (or below, for the first one)
    const to = state.areas[i ? i - 1 : 1];
    const ask = tasks.length
      ? `Delete “${a.name}” and move its ${tasksWord(tasks.length)} to “${to.name}”?`
      : `Delete “${a.name}”?`;
    if (!confirm(ask)) return 'noop';
    for (const t of tasks) t.area = to.id;
    state.areas.splice(i, 1);
    save();
  },
  reset() {
    if (!confirm('Erase everything logged and all settings, and start over?')) return 'noop';
    state = migrate(null);
    save();
  },
};

// ── Long press on a task: “Already done” and “Postpone for…” ───

/** Check a task off on an earlier day, with the automatic +1 it brings (shower → towel). */
function markDone(id, date) {
  const task = byId()[id];
  // an alternating task remembers which step this was (the one whose turn it is; changeable afterwards)
  const extra = task?.repeat === 'cycle' && task.steps.length > 1
    ? { step: cycleInfo(task, state.events, date, ctx()).stepIndex } : {};
  addEvent(id, 'done', date, extra);
  for (const t of state.tasks) {
    if (t.repeat === 'uses' && t.autoUse === id && t.enabled !== false) addEvent(t.id, 'use', date, { via: id });
  }
}

function openPostpone(id, maxDays, pastDays = 0) {
  const t = byId()[id];
  if (!t) return;
  const d = today();
  // up to 10 days every day is offered; for longer intervals, a sensible spread plus the maximum
  const opts = maxDays <= 10
    ? Array.from({ length: maxDays }, (_, i) => i + 1)
    : [...new Set([1, 2, 3, 5, 7, 10, 14, 21, 30, 45, 60].filter((n) => n < maxDays).concat(maxDays))];
  const ago = (n) => (n === 1 ? 'yesterday' : `${days(n)} ago`);
  const quick = Array.from({ length: Math.min(pastDays, 3) }, (_, i) => i + 1);
  const pastBlock = pastDays ? `<div class="clock-title">Already done</div>
    <div class="postpone-opts">${quick.map((n) => `<button type="button" class="btn" data-ago="${n}">${ago(n)}</button>`).join('')}</div>
    ${pastDays > quick.length ? `<div class="minirow past-date"><input type="date" name="pastDate" value="${addDays(d, -quick.length - 1)}"
      min="${addDays(d, -pastDays)}" max="${addDays(d, -1)}" aria-label="Done on"><button type="button" class="btn small" data-k="past">Done on this day</button></div>` : ''}` : '';
  const postponeBlock = maxDays ? `<div class="clock-title">Postpone for…</div>
    <div class="postpone-opts">${opts.map((n) => `<button type="button" class="btn" data-days="${n}">${days(n)}</button>`).join('')}</div>
    <p class="sub">No penalty: it’s off the list and the score until then. Up to ${days(maxDays)} for this task.</p>` : '';
  const box = document.createElement('div');
  box.className = 'clock-overlay';
  box.innerHTML = `<div class="clock-sheet postpone" role="dialog" aria-modal="true" aria-label="${maxDays ? 'Postpone or log' : 'Log'}">
    <div class="postpone-task">${ico(t)}${esc(t.name)}</div>
    ${pastBlock}
    ${postponeBlock}
    <div class="actions clock-actions"><button type="button" class="btn quiet" data-k="cancel">Cancel</button></div>
  </div>`;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  box.addEventListener('click', (e) => {
    if (e.target === box) return close();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.days) {
      addEvent(id, 'postpone', d, { until: addDays(d, +b.dataset.days) });
      view.notes.delete(id);
      render();
    } else if (b.dataset.ago || b.dataset.k === 'past') {
      const on = b.dataset.ago ? addDays(d, -b.dataset.ago) : box.querySelector('[name=pastDate]').value;
      const input = box.querySelector('[name=pastDate]');
      if (!on || (input && !b.dataset.ago && !input.checkValidity())) return input?.reportValidity();
      markDone(id, on);
      view.notes.delete(id);
      render();
    }
    close();
  });
  document.addEventListener('keydown', onKey);
  document.body.append(box);
  box.querySelector('[data-ago], [data-days]').focus();
}

const press = { timer: null, x: 0, y: 0, fired: false };
app.addEventListener('pointerdown', (e) => {
  const li = e.target.closest('li.row[data-hold]');
  if (!li || e.button > 0) return;
  press.fired = false;
  press.x = e.clientX; press.y = e.clientY;
  clearTimeout(press.timer);
  press.timer = setTimeout(() => {
    press.fired = true;
    navigator.vibrate?.(15);
    openPostpone(li.dataset.row, +li.dataset.hold, +li.dataset.past || 0);
  }, 550);
});
const cancelPress = () => clearTimeout(press.timer);
app.addEventListener('pointerup', cancelPress);
// the click that follows a pointerup comes before any timer; if none comes, don't swallow a later tap
document.addEventListener('pointerup', () => { if (press.fired) setTimeout(() => { press.fired = false; }, 300); }, true);
app.addEventListener('pointercancel', cancelPress);
app.addEventListener('pointermove', (e) => {
  if (Math.abs(e.clientX - press.x) > 10 || Math.abs(e.clientY - press.y) > 10) cancelPress(); // scrolling
});
// no browser menu on a long press over a postponable task
app.addEventListener('contextmenu', (e) => { if (e.target.closest('li.row[data-hold]')) e.preventDefault(); });

// The tap that ends a long press shouldn't check the task off or close the sheet that just opened
document.addEventListener('click', (e) => {
  if (!press.fired) return;
  press.fired = false;
  e.preventDefault();
  e.stopPropagation();
}, true);

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  if (fn(el.dataset.id, el) !== 'noop') render();
  // bring the task whose details just opened into view
  if (view.scrollTo) {
    app.querySelector(`li.row[data-row="${CSS.escape(view.scrollTo)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    view.scrollTo = null;
  }
});

// Remember which folded sections are open; 'toggle' doesn't bubble, so listen in the capture phase
app.addEventListener('toggle', (e) => {
  const key = e.target.dataset?.key;
  if (!key) return;
  if (e.target.open) view.open.add(key); else view.open.delete(key);
}, true);

app.addEventListener('change', (e) => {
  const el = e.target;
  if (el.form?.id === 'product' && el.name === 'type') {
    const fd = new FormData(el.form);
    const p = view.product;
    Object.assign(p, { name: fd.get('name') || '', type: el.value, note: fd.get('note') || '', skinTypes: fd.getAll('skinTypes') });
    // Products follow their type: keep the ticked steps that take the new type, otherwise go to its usual step
    const keep = fd.getAll('usedIn').filter((id) => { const t = byId()[id]; return t && accepts(t, el.value); });
    p.usedIn = keep.length ? keep : defaultUsedIn(el.value);
    render();
    return;
  }
  if (el.dataset.action === 'product-types') {
    collectForm();
    render();
    return;
  }
  if (el.form?.id === 'product' && (el.name === 'skinAll' || el.name === 'skinTypes')) {
    const all = el.form.querySelector('[name=skinAll]');
    const specific = [...el.form.querySelectorAll('[name=skinTypes]')];
    if (el.name === 'skinAll' && el.checked) specific.forEach((x) => { x.checked = false; });
    if (el.name === 'skinTypes' && el.checked) all.checked = false;
    if (!specific.some((x) => x.checked)) all.checked = true;
    return;
  }
  if (el.name === 'skinType' || el.name === 'hasAllergies') {
    const show = el.name === 'skinType' ? el.value === 'combination' : el.checked;
    const box = app.querySelector(`[data-show="${el.name === 'skinType' ? 'combination' : 'allergies'}"]`);
    if (box) box.hidden = !show;
    return;
  }
  if (el.name === 'middayOn') {
    app.querySelector('[data-show="midday"]').hidden = !el.checked;
    el.closest('.form').querySelector('.three').classList.toggle('no-midday', !el.checked);
    return;
  }
  if (el.name === 'area-name' || el.name === 'area-icon') {
    const a = areaById(el.dataset.id);
    if (!a) return;
    if (el.name === 'area-name') {
      a.name = el.value.trim() || a.name;
      el.value = a.name; // an emptied name goes back to the old one
    } else a.icon = el.value.trim();
    save();
    return;
  }
  if (el.dataset.action === 'area') {
    // the group suggestions follow the area
    collectForm();
    render();
  } else if (el.dataset.action === 'repeat') {
    collectForm();
    view.draft.repeat = el.value;
    applyRepeatDefaults(view.draft);
    render();
  } else if (el.dataset.action === 'set-next') {
    // from now on the next step is this one (check-offs before it keep their steps)
    collectForm();
    view.draft.nextStep = { index: +el.value, date: today(), ts: Date.now() };
    commitDraft();
    render();
  } else if (el.dataset.action === 'import' && el.files[0]) {
    el.files[0].text().then((txt) => {
      try {
        const s = JSON.parse(txt);
        if (!Array.isArray(s.tasks) || !Array.isArray(s.events)) throw new Error('bad');
        if (!confirm('Replace the current data with this backup?')) return;
        localStorage.setItem(KEY, txt);
        state = load();
        save();
        go('today');
      } catch {
        alert('This doesn’t look like an Afterglow (or Cleasy) backup.');
      }
    });
  }
});

app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'editor') {
    collectForm();
    commitDraft();
    go('tasks');
  } else if (e.target.id === 'product') {
    const fd = new FormData(e.target);
    const p = view.product;
    p.name = (fd.get('name') || '').trim() || 'Untitled';
    p.type = fd.get('type');
    p.note = fd.get('note') || '';
    p.skinTypes = fd.getAll('skinTypes');
    // Keep products and routine in sync: the product's “Used in” is the tasks' product lists
    const usedIn = new Set(fd.getAll('usedIn'));
    for (const t of state.tasks) {
      const has = (t.products || []).includes(p.id);
      if (usedIn.has(t.id) && !has) {
        t.products = [...(t.products || []), p.id];
        if (t.enabled === false && t.id !== 'bra') t.enabled = true;
      } else if (!usedIn.has(t.id) && has) {
        t.products = t.products.filter((x) => x !== p.id);
      }
    }
    delete p.usedIn;
    const i = state.products.findIndex((x) => x.id === p.id);
    if (i >= 0) state.products[i] = clone(p); else state.products.push(clone(p));
    save();
    go('products');
  } else if (e.target.id === 'settings') {
    const fd = new FormData(e.target);
    const braMode = fd.get('braMode') || 'sometimes';
    const middayOn = fd.get('middayOn') === 'on';
    const parts = ['morningStart', 'middayStart', 'eveningStart'].map((k) => fd.get(k) || state.settings[k]);
    const ordered = middayOn ? parts[0] < parts[1] && parts[1] < parts[2] : parts[0] < parts[2];
    if (!ordered) {
      // shown in place, so the rest of the unsaved form stays as it is
      const warn = app.querySelector('[data-settings-error]');
      warn.textContent = middayOn
        ? 'Morning, midday and evening should start in that order during the day.'
        : 'Morning should start before evening.';
      warn.hidden = false;
      warn.scrollIntoView({ block: 'center' });
      return;
    }
    Object.assign(state.settings, {
      age: parseInt(fd.get('age'), 10) || null,
      skinType: fd.get('skinType') || '',
      skinZones: Object.fromEntries(Object.keys(SKIN_ZONES).map((z) => [z, fd.get(`zone-${z}`) || '']).filter(([, v]) => v)),
      hasAllergies: fd.get('hasAllergies') === 'on',
      allergies: fd.get('allergies') || '',
      notes: fd.get('notes') || '',
      braMode,
      planStart: fd.get('planStart') || state.settings.planStart,
      dayStart: fd.get('dayStart') || '00:00',
      middayOn,
      morningStart: parts[0],
      middayStart: parts[1],
      eveningStart: parts[2],
      theme: fd.get('theme') || 'system',
      emojiTone: fd.get('emojiTone') || '',
      emojiGender: fd.get('emojiGender') || 'neutral',
      cycleLength: parseInt(fd.get('cycleLength'), 10) || state.settings.cycleLength,
      periodLength: parseInt(fd.get('periodLength'), 10) || state.settings.periodLength,
    });
    const bra = state.tasks.find((t) => t.id === 'bra');
    if (bra) bra.enabled = braMode !== 'none';
    save();
    applyTheme();
    go('today');
  }
});

document.querySelectorAll('nav.tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));

// Coming back to the app: refresh Today (e.g. to offer a new day). The day itself never changes by the clock.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && view.tab === 'today') render();
});
// While the app stays open: refold Today when morning turns into midday, and so on
let shownPart = currentPart();
setInterval(() => {
  const p = currentPart();
  if (p === shownPart) return;
  shownPart = p;
  if (view.tab === 'today' && document.visibilityState === 'visible') render();
}, 60000);

try { navigator.storage?.persist?.(); } catch { /* not critical */ }
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // When a new version takes over, reload once so the new files are actually used
  let reloading = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js', { type: 'module', updateViaCache: 'none' })
    .then(() => checkReminders()).then(() => view.tab === 'settings' && render())
    .catch(() => { reminders.status = 'no-sw'; });
} else {
  reminders.status = 'no-sw';
}

// ── Back button ─────────────────────────────────────────────────
// The app keeps one extra history entry, so the phone's back button lands here instead of closing it.
// Back closes a dialog, leaves an editor, and on the main tabs asks for a second tap within 2 s
// (with a light buzz); that second tap finds no entry left and the phone closes the app as usual.
const EXIT_WINDOW = 2000;
const back = { guarded: false, timer: null };
function guardBack() {
  if (back.guarded) return;
  history.pushState({ afterglow: 'guard' }, '');
  back.guarded = true;
}
window.addEventListener('popstate', () => {
  back.guarded = false;
  clearTimeout(back.timer);
  if (document.querySelector('.clock-overlay')) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  } else if (view.tab === 'calendar' && view.day) {
    view.day = null;
    render();
  } else if (view.tab === 'edit') {
    go('tasks');
  } else if (view.tab === 'product') {
    go('products');
  } else {
    navigator.vibrate?.(20);
    toast('Tap back again to exit', EXIT_WINDOW);
    back.timer = setTimeout(guardBack, EXIT_WINDOW); // no second tap: back to normal
    return;
  }
  guardBack();
});
// Chrome skips history entries added before the user has touched the page, so the guard is set on the first touch
document.addEventListener('pointerdown', guardBack, { once: true, capture: true });

/** A short message over the tab bar that goes away by itself. */
function toast(text, ms = 2000) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(el.hideTimer);
  el.hideTimer = setTimeout(() => el.classList.remove('on'), ms);
}

applyTheme();
render();
