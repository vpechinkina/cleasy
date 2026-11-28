import {
  todayStr, addDays, diffDays, isScheduled, blockReason, hasEvent,
  cycleInfo, usesInfo, onceInfo, hoursInfo, periodStatus, careScore, SCORE,
} from './engine.js';
import { DEFAULT_SETTINGS, DEFAULT_TASKS, GROUPS, KINDS } from './defaults.js';

const KEY = 'cleasy:v1';
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LOCALE = 'en-GB';

// ── Storage ─────────────────────────────────────────────────────

function clone(x) {
  return JSON.parse(JSON.stringify(x));
}

function freshState() {
  return { version: 1, settings: clone(DEFAULT_SETTINGS), tasks: clone(DEFAULT_TASKS), events: [], periods: [], removedDefaults: [] };
}

function load() {
  let s = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) s = JSON.parse(raw);
  } catch (e) { /* empty or unavailable: start fresh */ }
  if (!s || !Array.isArray(s.tasks)) s = freshState();
  s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
  s.events = s.events || [];
  s.periods = s.periods || [];
  s.removedDefaults = s.removedDefaults || [];
  if (!s.settings.startedAt) s.settings.startedAt = todayStr();
  // Default tasks added in later app versions show up automatically (unless the user deleted them)
  const have = new Set(s.tasks.map((t) => t.id));
  for (const t of DEFAULT_TASKS) {
    if (!have.has(t.id) && !s.removedDefaults.includes(t.id)) s.tasks.push(clone(t));
  }
  return s;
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
    caches?.open('cleasy-data')
      .then((c) => c.put('./__state.json', new Response(JSON.stringify(state), { headers: { 'Content-Type': 'application/json' } })))
      .catch(() => {});
  } catch { /* no Cache Storage: reminders just won't work */ }
}

let state = load();
/** Settings + periods: the context schedules are evaluated in. */
const ctx = () => ({ ...state.settings, periods: state.periods });
const view = { tab: 'today', taskId: null, draft: null, notes: new Set() };

const byId = () => Object.fromEntries(state.tasks.map((t) => [t.id, t]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function addEvent(taskId, type, date = todayStr()) {
  state.events.push({ id: uid(), taskId, type, date, ts: Date.now() });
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
  return t.steps.length > 1 ? `${t.name}: ${lowerFirst(step.label)}` : t.name;
}

function scheduleSummary(t) {
  switch (t.kind) {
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

function noteBlock(t) {
  if (!t.note || !view.notes.has(t.id)) return '';
  return `<div class="note">${esc(t.note)}</div>`;
}
function infoBtn(t) {
  return t.note ? `<button class="icon" data-action="note" data-id="${t.id}" aria-label="Details">i</button>` : '';
}

function row({ t, title, sub, done, action = 'toggle', muted = false, extra = '' }) {
  const check = muted
    ? '<span class="check ghost" aria-hidden="true"></span>'
    : `<button class="check${done ? ' on' : ''}" data-action="${action}" data-id="${t.id}" aria-pressed="${done}" aria-label="${done ? 'Undo' : 'Done'}"></button>`;
  return `<li class="row${done ? ' done' : ''}${muted ? ' muted' : ''}">
    ${check}
    <div class="body"><div class="title">${esc(title)}</div>${sub ? `<div class="sub">${sub}</div>` : ''}${extra}${noteBlock(t)}</div>
    ${infoBtn(t)}
  </li>`;
}

function section(title, items, opts = {}) {
  if (!items.length) return '';
  const list = `<ul class="list">${items.join('')}</ul>`;
  if (opts.collapsed) return `<details class="section"><summary><h2>${title}</h2></summary>${list}</details>`;
  return `<section class="section"><h2>${title}</h2>${list}</section>`;
}

function renderToday() {
  const date = todayStr();
  const map = byId();
  const ev = state.events;
  const cx = ctx();
  const ps = periodStatus(state.periods, date, cx);
  const live = state.tasks.filter((t) => t.enabled !== false && (t.during !== 'period' || ps.inPeriod));

  // Daily and weekly tasks of one group (morning, evening, every day, ...)
  const routine = (group) => live
    .filter((t) => t.group === group && (t.kind === 'daily' || t.kind === 'weekly'))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .map((t) => {
      if (!isScheduled(t, date, cx)) return '';
      const isDone = hasEvent(ev, t.id, date);
      const skipped = hasEvent(ev, t.id, date, 'skip');
      const reason = isDone ? null : blockReason(t, date, map, ev, 0, cx);
      if (reason) return row({ t, title: t.name, sub: `not today: ${esc(reason)}`, muted: true });
      if (skipped) {
        return row({ t, title: t.name, muted: true,
          sub: `skipping today · <button class="link" data-action="unskip" data-id="${t.id}">bring back</button>` });
      }
      let sub = t.optional ? 'if you go out during the day' : '';
      if (t.kind === 'weekly' && !isDone) {
        sub += `${sub ? ' · ' : ''}<button class="link" data-action="skip" data-id="${t.id}">skip today</button>`;
      }
      return row({ t, title: t.name, sub, done: isDone });
    })
    .filter(Boolean);

  const now = [], may = [], soon = [], counters = [], periodRows = [];

  for (const t of live) {
    if (t.kind === 'cycle') {
      if (t.pausedUntil && date <= t.pausedUntil) continue;
      const info = cycleInfo(t, ev, date, state.settings);
      const step = info.doneToday ? info.doneTodayStep : info.step;
      const title = cycleTitle(t, step);
      const phase = info.phase ? ` · now every ${range(info.min, info.max)} days` : '';
      if (info.doneToday) {
        const early = t.earlyBonus && (info.status === 'window' || info.status === 'early');
        const ahead = info.max - info.since;
        (early ? may : now).push({ k: -1, html: row({ t, title, done: true,
          sub: early ? `done ${days(ahead)} ahead of schedule · +${ahead}` : 'done today' }) });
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
      else if (info.status === 'due') sub = `due today · ${days(info.since)} since last${phase}`;
      else sub = `due, whenever you can · ${days(info.since)} since last${phase}`;
      if (info.status === 'window') {
        may.push({ k: info.since, html: row({ t, title, sub }) });
      } else {
        now.push({ k: info.status === 'overdue' ? 100 + info.overBy : 50, html: row({ t, title, sub }) });
      }
    } else if (t.kind === 'uses') {
      const info = usesInfo(t, ev);
      const usedToday = hasEvent(ev, t.id, date, 'use');
      const changedToday = hasEvent(ev, t.id, date, 'done');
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
        <div class="body"><div class="title">${esc(t.name)}</div><div class="sub">${sub}</div>${extra}${noteBlock(t)}</div>${infoBtn(t)}</li>`);
    } else if (t.kind === 'hours') {
      const info = hoursInfo(t, ev, Date.now());
      const sub = info.status === 'unknown'
        ? `every ${range(t.minH, t.maxH)} h · tap “changed”`
        : `changed at ${clock(info.last)} · next ${info.status === 'early' ? `between ${clock(info.from)} and ${clock(info.until)}`
          : info.status === 'window' ? `by ${clock(info.until)}` : 'now'}`;
      const usedToday = hasEvent(ev, t.id, date);
      const hot = info.status === 'overdue' || info.status === 'unknown';
      periodRows.push(`<li class="row${hot ? ' hot' : ''}"><div class="body"><div class="title">${esc(t.name)}</div><div class="sub">${sub}</div>
        <div class="actions"><button class="btn small" data-action="change" data-id="${t.id}">changed</button>
        ${usedToday ? `<button class="link" data-action="unchange" data-id="${t.id}">undo</button>` : ''}</div>${noteBlock(t)}</div>${infoBtn(t)}</li>`);
    } else if (t.kind === 'once') {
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
    section(GROUPS.period, [...periodRows, ...routine('period')]),
    section(GROUPS.morning, routine('morning')),
    section(GROUPS.daily, routine('daily')),
    section(GROUPS.evening, routine('evening')),
    // daily/weekly tasks from other groups, if the user adds any
    ...['hair', 'bed', 'towels', 'clothes', 'body', 'health', 'other'].map((g) => section(GROUPS[g], routine(g))),
    section('Counters', counters),
    section('Can do today', sortK(may, true)),
    section('Coming up', sortK(soon, false), { collapsed: true }),
  ].join('');
  return [
    `<header class="top"><div><div class="date">${esc(humanDate(date))}</div>${week ? `<div class="sub">${week}</div>` : ''}</div></header>`,
    saveFailed ? '<p class="warn">Can’t save data in this browser. Your check-offs will be lost when you close it.</p>' : '',
    renderScore(date),
    renderPeriodCard(ps),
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
  const left = items.filter((x) => !x.done);
  if (!left.length) return null;
  const rank = (x) => (x.t.kind === 'hours' ? -1 : x.t.kind === 'cycle' || x.t.kind === 'uses' ? 0 : 1);
  const groupOrder = ['morning', 'daily', 'evening'];
  left.sort((a, b) => rank(a) - rank(b) ||
    (b.info?.since ?? 0) - (a.info?.since ?? 0) ||
    groupOrder.indexOf(a.t.group) - groupOrder.indexOf(b.t.group) ||
    (a.t.order ?? 99) - (b.t.order ?? 99));
  const x = left[0];
  return x.t.kind === 'cycle' ? cycleTitle(x.t, x.info.step) : x.t.name;
}

function renderPeriodCard(ps) {
  if (!ps.known) {
    return `<section class="cyclecard"><div><div class="g-head">Cycle</div><div class="sub">Log when your period starts and the app will start tracking.</div></div>
      <button class="btn small" data-action="period-start">Started today</button></section>`;
  }
  if (ps.inPeriod) {
    return `<section class="cyclecard on"><div><div class="g-head">Period · day ${ps.dayOfCycle}</div>
      <div class="sub">${ps.last.end ? `until ${shortDate(ps.last.end)}` : 'pads and washing are in the list below'}</div></div>
      ${ps.endOpen ? '<button class="btn small" data-action="period-end">Ended</button>' : ''}</section>`;
  }
  const when = ps.daysToNext > 0 ? `≈ ${shortDate(ps.nextStart)}, in ${days(ps.daysToNext)}`
    : ps.daysToNext === 0 ? 'expected today' : `was expected ${shortDate(ps.nextStart)}`;
  return `<section class="cyclecard"><div><div class="g-head">Cycle day ${ps.dayOfCycle}</div><div class="sub">Next period ${when}</div></div>
    ${ps.daysToNext <= 5 ? '<button class="btn small" data-action="period-start">Started today</button>' : ''}</section>`;
}

function renderScore(date) {
  const sc = careScore(state.tasks, state.events, date, ctx(), Date.now());
  const left = sc.todayItems.filter((x) => !x.done).length;
  const step = nextStep(sc.todayItems);
  let headline;
  if (sc.violations.length) headline = 'Schedule broken: no bonus this week';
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

// ── All tasks screen ────────────────────────────────────────────

function renderTasks() {
  const groups = Object.keys(GROUPS).map((g) => {
    const items = state.tasks.filter((t) => t.group === g)
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      .map((t) => `<li class="row link-row${t.enabled === false ? ' muted' : ''}" data-action="edit" data-id="${t.id}">
        <div class="body"><div class="title">${esc(t.name)}${t.enabled === false ? ' · off' : ''}${t.pausedUntil && t.pausedUntil >= todayStr() ? ' · paused' : ''}</div>
        <div class="sub">${esc(scheduleSummary(t))}</div></div><span class="chev">›</span></li>`);
    return items.length ? `<section class="section"><h2>${GROUPS[g]}</h2><ul class="list">${items.join('')}</ul></section>` : '';
  });
  return `<header class="top"><div class="date">All tasks</div>
    <button class="btn" data-action="new">+ Add</button></header>${groups.join('')}`;
}

// ── Task editor ─────────────────────────────────────────────────

const field = (label, html, hint = '') => `<label class="field"><span>${label}</span>${html}${hint ? `<small>${hint}</small>` : ''}</label>`;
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
    </div>`).join('');
  return `${lines}<button type="button" class="link" data-action="add-${kind}">+ ${isPhase ? 'phase' : 'step'}</button>`;
}

function renderEditor() {
  const t = view.draft;
  const isNew = !state.tasks.some((x) => x.id === t.id);
  const others = state.tasks.filter((x) => x.id !== t.id && (x.kind === 'daily' || x.kind === 'weekly'));
  const rules = t.rules || {};
  const ruleBox = (name, list) => others.map((o) => `<label class="chip"><input type="checkbox" name="${name}" value="${o.id}"${list?.includes(o.id) ? ' checked' : ''}> ${esc(o.name)}</label>`).join('');

  let specific = '';
  if (t.kind === 'daily') {
    specific = `<label class="chip"><input type="checkbox" name="optional"${t.optional ? ' checked' : ''}> optional (doesn’t count toward the score)</label>`;
  } else if (t.kind === 'weekly') {
    specific = field('Days', `<div class="chips">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="chip"><input type="checkbox" name="days" value="${d}"${(t.days || []).includes(d) ? ' checked' : ''}> ${WD[d]}</label>`).join('')}</div>`) +
      field('Start on', `<input type="date" name="startDate" value="${esc(t.startDate || '')}">`, 'Empty means right away.');
  } else if (t.kind === 'cycle') {
    specific = field('Steps (days since last time)', rowsEditor('step', t.steps),
      'Several steps take turns, e.g. flip → change.') +
      field('Phased plan', rowsEditor('phase', t.phases || []),
        `Optional. Days count from the routine start (${shortDate(state.settings.planStart)}) and replace the interval.`);
  } else if (t.kind === 'hours') {
    specific = `<div class="minirow"><label>min ${num('minH', t.minH, 1)} h</label><label>max ${num('maxH', t.maxH, 1)} h</label></div>`;
  } else if (t.kind === 'uses') {
    specific = `<div class="minirow"><label>min ${num('min', t.min, 1)}</label><label>max ${num('max', t.max, 1)}</label></div>` +
      field('+1 button label', `<input name="useLabel" value="${esc(t.useLabel || '')}" placeholder="e.g. shower">`);
  }

  const rulesHtml = (t.kind === 'daily' || t.kind === 'weekly') && others.length ? `
    <details class="field"><summary>Rules</summary>
      <span>Not on the same day as</span><div class="chips">${ruleBox('notSameDay', rules.notSameDay)}</div>
      <span>Not on the day after</span><div class="chips">${ruleBox('notDayAfter', rules.notDayAfter)}</div>
    </details>` : '';

  let status = '';
  if (!isNew) {
    const date = todayStr();
    const hist = state.events.filter((e) => e.taskId === t.id).sort((a, b) => b.ts - a.ts).slice(0, 15);
    const typeName = { done: t.kind === 'uses' ? 'changed' : 'done', use: '+1', skip: 'skipped' };
    const stepSel = t.kind === 'cycle' && t.steps.length > 1 ? (() => {
      const info = cycleInfo(t, state.events, addDays(date, 1), state.settings);
      return field('Next step', `<select name="nextStep" data-action="set-next">${t.steps.map((s, i) => `<option value="${i}"${i === info.nextStepIndex ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</select>`);
    })() : '';
    const paused = t.pausedUntil && t.pausedUntil >= date;
    status = `<section class="section"><h2>Log</h2>
      ${stepSel}
      <div class="minirow"><input type="date" name="markDate" value="${date}" max="${date}">
        <button type="button" class="btn small" data-action="mark-date">${t.kind === 'uses' ? 'Changed on this day' : 'Done on this day'}</button></div>
      <div class="minirow">${paused
        ? `<span>Paused until ${shortDate(t.pausedUntil)}</span><button type="button" class="btn small" data-action="unpause">Resume</button>`
        : `<input type="date" name="pauseDate" value="${addDays(date, 7)}" min="${date}"><button type="button" class="btn small quiet" data-action="pause">Pause until</button>`}</div>
      ${hist.length ? `<ul class="hist">${hist.map((e) => `<li>${shortDate(e.date)} · ${typeName[e.type] || e.type}<button type="button" class="icon" data-action="del-event" data-ev="${e.id}" aria-label="Delete">×</button></li>`).join('')}</ul>` : '<p class="sub">Nothing logged yet.</p>'}
    </section>`;
  }

  return `<header class="top"><button class="link" data-action="back">‹ Back</button><div class="date">${isNew ? 'New task' : 'Task'}</div><span></span></header>
  <form id="editor" class="form" autocomplete="off">
    ${field('Name', `<input name="name" value="${esc(t.name)}" required>`)}
    <div class="two">
      ${field('Group', `<select name="group">${Object.entries(GROUPS).map(([k, v]) => `<option value="${k}"${k === t.group ? ' selected' : ''}>${v}</option>`).join('')}</select>`)}
      ${field('How often', `<select name="kind" data-action="kind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}"${k === t.kind ? ' selected' : ''}>${v}</option>`).join('')}</select>`)}
    </div>
    ${specific}
    ${rulesHtml}
    ${field('Note: which product, how to do it', `<textarea name="note" rows="4">${esc(t.note || '')}</textarea>`)}
    ${t.kind === 'cycle' || t.kind === 'uses' ? `<label class="chip"><input type="checkbox" name="earlyBonus"${t.earlyBonus ? ' checked' : ''}> score bonus when done early (+1 per day)</label>` : ''}
    <label class="chip"><input type="checkbox" name="during"${t.during === 'period' ? ' checked' : ''}> only during period</label>
    <label class="chip"><input type="checkbox" name="enabled"${t.enabled !== false ? ' checked' : ''}> enabled</label>
    <div class="actions"><button class="btn primary" type="submit">Save</button>
      ${isNew ? '' : '<button type="button" class="btn danger quiet" data-action="delete">Delete</button>'}</div>
  </form>${status}`;
}

function collectForm() {
  const form = document.getElementById('editor');
  if (!form) return;
  const fd = new FormData(form);
  const t = view.draft;
  t.name = (fd.get('name') || '').trim() || 'Untitled';
  t.group = fd.get('group');
  t.note = fd.get('note') || '';
  t.enabled = fd.get('enabled') === 'on';
  if (fd.get('during') === 'on') t.during = 'period'; else delete t.during;
  if (t.kind === 'cycle' || t.kind === 'uses') t.earlyBonus = fd.get('earlyBonus') === 'on';
  const n = (k, d) => { const v = parseInt(fd.get(k), 10); return Number.isFinite(v) ? v : d; };
  if (t.kind === 'daily') t.optional = fd.get('optional') === 'on';
  if (t.kind === 'weekly') {
    t.days = fd.getAll('days').map(Number);
    t.startDate = fd.get('startDate') || undefined;
  }
  if (t.kind === 'daily' || t.kind === 'weekly') {
    t.rules = { notSameDay: fd.getAll('notSameDay'), notDayAfter: fd.getAll('notDayAfter') };
  }
  if (t.kind === 'cycle') {
    t.steps = t.steps.map((s, i) => {
      const min = Math.max(1, n(`step-min-${i}`, s.min));
      return { label: (fd.get(`step-label-${i}`) || '').trim() || 'Do it', min, max: Math.max(min, n(`step-max-${i}`, s.max)) };
    });
    t.phases = (t.phases || []).map((p, i) => {
      const min = Math.max(1, n(`phase-min-${i}`, p.min));
      return { fromDay: Math.max(0, n(`phase-from-${i}`, p.fromDay)), min, max: Math.max(min, n(`phase-max-${i}`, p.max)) };
    });
  }
  if (t.kind === 'hours') {
    t.minH = Math.max(1, n('minH', t.minH));
    t.maxH = Math.max(t.minH, n('maxH', t.maxH));
  }
  if (t.kind === 'uses') {
    t.min = Math.max(1, n('min', t.min));
    t.max = Math.max(t.min, n('max', t.max));
    t.useLabel = (fd.get('useLabel') || '').trim();
  }
}

function applyKindDefaults(t) {
  if (t.kind === 'weekly' && !t.days) t.days = [];
  if (t.kind === 'cycle' && !t.steps) t.steps = [{ label: 'Do it', min: 7, max: 7 }];
  if (t.kind === 'uses' && !t.min) { t.min = 3; t.max = 4; }
  if (t.kind === 'hours' && !t.minH) { t.minH = 4; t.maxH = 6; }
}

// ── Settings ────────────────────────────────────────────────────

function renderSettings() {
  const s = state.settings;
  return `<header class="top"><div class="date">Settings</div></header>
  <form id="settings" class="form">
    <div class="two">
      ${field('Age', num('age', s.age, 1))}
      ${field('Routine start', `<input type="date" name="planStart" value="${esc(s.planStart)}">`, 'Week-by-week plans count from this date.')}
    </div>
    ${field('Skin type', `<input name="skin" value="${esc(s.skin)}">`)}
    ${field('About my skin', `<textarea name="skinNotes" rows="3">${esc(s.skinNotes)}</textarea>`)}
    <div class="two">
      ${field('Cycle length, days', num('cycleLength', s.cycleLength, 15), 'Used until there’s enough of your own data.')}
      ${field('Period length, days', num('periodLength', s.periodLength, 1))}
    </div>
    <div class="actions"><button class="btn primary" type="submit">Save</button></div>
  </form>
  <section class="section"><h2>Periods</h2>
    ${state.periods.length ? `<ul class="hist">${[...state.periods].sort((a, b) => (a.start < b.start ? 1 : -1)).map((p) =>
      `<li>${shortDate(p.start)} – ${p.end ? shortDate(p.end) : '…'}<button type="button" class="icon" data-action="period-del" data-start="${p.start}" aria-label="Delete">×</button></li>`).join('')}</ul>`
      : '<p class="sub">Nothing logged yet.</p>'}
    <div class="minirow"><input type="date" name="periodPast" max="${todayStr()}"><button type="button" class="btn small" data-action="period-add">Add a start date</button></div>
  </section>
  ${renderReminders()}
  <section class="section"><h2>Data</h2>
    <p class="sub">Everything is stored only on this phone, in the browser. Save a backup now and then.</p>
    <div class="actions">
      <button class="btn" data-action="export">Save backup</button>
      <label class="btn">Load backup<input type="file" accept="application/json,.json" data-action="import" hidden></label>
    </div>
    <div class="actions"><button class="btn danger quiet" data-action="reset">Reset everything</button></div>
  </section>`;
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
  reminders.status = tags.includes('cleasy-daily') ? 'on' : 'off';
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
  return `<section class="section"><h2>Reminders</h2><p class="sub">${text}</p>
    <div class="actions">
      ${canEnable ? '<button class="btn" data-action="reminders-on">Turn on</button>' : ''}
      ${reminders.status === 'on' ? '<button class="btn quiet" data-action="reminders-off">Turn off</button>' : ''}
      ${['on', 'off', 'only-test'].includes(reminders.status) ? '<button class="btn quiet" data-action="reminders-test">Test</button>' : ''}
    </div></section>`;
}

async function enableReminders() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { await checkReminders(); return; }
  const reg = await navigator.serviceWorker.ready;
  if ('periodicSync' in reg) {
    try {
      await reg.periodicSync.register('cleasy-daily', { minInterval: 12 * 3600 * 1000 });
    } catch { /* Chrome only allows this for installed apps */ }
  }
  snapshotForReminders();
  await checkReminders();
}

// ── Rendering and events ────────────────────────────────────────

const app = document.getElementById('app');

function render() {
  let html;
  if (view.tab === 'edit' && view.draft) html = renderEditor();
  else if (view.tab === 'tasks') html = renderTasks();
  else if (view.tab === 'settings') html = renderSettings();
  else html = renderToday();
  app.innerHTML = html;
  animateScore();
  document.querySelectorAll('nav.tabs button').forEach((b) => {
    const tab = view.tab === 'edit' ? 'tasks' : view.tab;
    b.classList.toggle('active', b.dataset.tab === tab);
  });
}

function go(tab) {
  view.tab = tab;
  if (tab === 'settings') checkReminders().then(() => view.tab === 'settings' && render()).catch(() => {});
  if (tab !== 'edit') view.draft = null;
  render();
  window.scrollTo(0, 0);
}

function openEditor(task) {
  view.draft = clone(task);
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

const actions = {
  toggle(id) {
    const date = todayStr();
    if (!removeLastEvent(id, 'done', date)) addEvent(id, 'done', date);
  },
  skip(id) { addEvent(id, 'skip'); },
  unskip(id) { removeLastEvent(id, 'skip', todayStr()); },
  use(id) { addEvent(id, 'use'); },
  unuse(id) { removeLastEvent(id, 'use', todayStr()); },
  change(id) { addEvent(id, 'done'); },
  unchange(id) { removeLastEvent(id, 'done', todayStr()); },
  note(id) { view.notes.has(id) ? view.notes.delete(id) : view.notes.add(id); },
  edit(id) { openEditor(byId()[id]); return 'noop'; },
  new() {
    openEditor({ id: 'c-' + uid(), name: '', group: 'other', kind: 'cycle', steps: [{ label: 'Do it', min: 7, max: 7 }], note: '' });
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
    addEvent(view.draft.id, 'done', d);
  },
  pause() {
    const d = document.querySelector('[name=pauseDate]').value;
    collectForm(); view.draft.pausedUntil = d; commitDraft();
  },
  unpause() { collectForm(); delete view.draft.pausedUntil; commitDraft(); },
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
    a.download = `cleasy-${todayStr()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return 'noop';
  },
  'period-start'() {
    const d = todayStr();
    if (!state.periods.some((p) => p.start === d)) state.periods.push({ start: d });
    save();
  },
  'period-end'() {
    const ps = periodStatus(state.periods, todayStr(), ctx());
    const p = state.periods.find((x) => x.start === ps.last?.start);
    if (p) { p.end = todayStr(); save(); }
  },
  'period-add'() {
    const d = document.querySelector('[name=periodPast]').value;
    if (!d || state.periods.some((p) => p.start === d)) return 'noop';
    const len = state.settings.periodLength || 5;
    state.periods.push({ start: d, end: addDays(d, len - 1) < todayStr() ? addDays(d, len - 1) : undefined });
    save();
  },
  'period-del'(_, el) {
    state.periods = state.periods.filter((p) => p.start !== el.dataset.start);
    save();
  },
  'reminders-on'() { enableReminders().then(render); return 'noop'; },
  'reminders-off'() {
    navigator.serviceWorker.ready.then((r) => r.periodicSync?.unregister('cleasy-daily')).then(checkReminders).then(render);
    return 'noop';
  },
  'reminders-test'() {
    Notification.requestPermission().then((p) => {
      if (p !== 'granted') return;
      const sc = careScore(state.tasks, state.events, todayStr(), ctx(), Date.now());
      const left = sc.todayItems.filter((x) => !x.done).length;
      return navigator.serviceWorker.ready.then((r) => r.showNotification('Cleasy', {
        body: `Score ${sc.score}. ${left ? `${tasksWord(left)} left` : 'All done'}`,
        icon: 'icons/icon-192.png', tag: 'cleasy-daily',
      }));
    }).then(checkReminders).then(render);
    return 'noop';
  },
  reset() {
    if (!confirm('Erase everything logged and all settings, and start over?')) return 'noop';
    state = freshState();
    save();
  },
};

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  if (fn(el.dataset.id, el) !== 'noop') render();
});

app.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.action === 'kind') {
    collectForm();
    view.draft.kind = el.value;
    applyKindDefaults(view.draft);
    render();
  } else if (el.dataset.action === 'set-next') {
    // stepIndex = (offset + doneCount) mod n  →  solve for offset
    collectForm();
    const t = view.draft;
    const doneCount = state.events.filter((x) => x.taskId === t.id && x.type === 'done').length;
    const n = t.steps.length;
    t.stepOffset = (((+el.value - doneCount) % n) + n) % n;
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
        alert('This doesn’t look like a Cleasy backup.');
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
  } else if (e.target.id === 'settings') {
    const fd = new FormData(e.target);
    Object.assign(state.settings, {
      age: parseInt(fd.get('age'), 10) || state.settings.age,
      planStart: fd.get('planStart') || state.settings.planStart,
      skin: fd.get('skin'),
      skinNotes: fd.get('skinNotes'),
      cycleLength: parseInt(fd.get('cycleLength'), 10) || state.settings.cycleLength,
      periodLength: parseInt(fd.get('periodLength'), 10) || state.settings.periodLength,
    });
    save();
    go('today');
  }
});

document.querySelectorAll('nav.tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));

// A new day started while the app was in the background
let lastDay = todayStr();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && todayStr() !== lastDay) {
    lastDay = todayStr();
    if (view.tab === 'today') render();
  }
});

try { navigator.storage?.persist?.(); } catch { /* not critical */ }
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js', { type: 'module' })
    .then(() => checkReminders()).then(() => view.tab === 'settings' && render())
    .catch(() => { reminders.status = 'no-sw'; });
} else {
  reminders.status = 'no-sw';
}

render();
