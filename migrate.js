// Bringing saved data (localStorage or a backup file) up to the current shape.
// No DOM here, so it can be tested and used by the service worker as well.
import { todayStr } from './engine.js';
import { DEFAULT_SETTINGS, DEFAULT_TASKS, DEFAULT_AREAS } from './defaults.js';

export const DATA_VERSION = 2;

const clone = (x) => JSON.parse(JSON.stringify(x));
const DEFAULT_BY_ID = Object.fromEntries(DEFAULT_TASKS.map((t) => [t.id, t]));

export function freshState() {
  return {
    version: DATA_VERSION, settings: clone(DEFAULT_SETTINGS), areas: clone(DEFAULT_AREAS), tasks: clone(DEFAULT_TASKS),
    events: [], periods: [], illnesses: [], products: [], seenWarnings: [], removedDefaults: [], day: null,
  };
}

// ── Version 1 → 2: `group` did two jobs (time of day and topic); `kind` became `repeat` ──

const OLD_TIMES = { morning: 'morning', midday: 'midday', evening: 'evening', daily: 'anytime' };
// Old topic groups: all of them were hygiene, apart from health and other
const OLD_TOPICS = { hair: 'Hair', bed: 'Bed', towels: 'Towels', clothes: 'Clothes', body: 'Body', period: 'Period' };
const OLD_AREAS = { health: { id: 'health', name: 'Health', icon: '💊' }, other: { id: 'other', name: 'Other', icon: '📌' } };

function taskToV2(t) {
  if ('kind' in t) {
    if (!t.repeat) t.repeat = t.kind;
    delete t.kind;
  }
  if (t.area) return;
  const old = t.group;
  delete t.group;
  const d = DEFAULT_BY_ID[t.id];
  t.timeOfDay = OLD_TIMES[old] || d?.timeOfDay || 'anytime';
  if (d) {
    // a default task keeps its place; only the time of day the user picked is carried over
    t.area = d.area;
    if (d.group) t.group = d.group;
  } else if (OLD_TOPICS[old]) {
    t.area = 'hygiene';
    t.group = OLD_TOPICS[old];
  } else if (OLD_TIMES[old]) {
    t.area = 'hygiene';
  } else {
    t.area = OLD_AREAS[old]?.id || 'other';
  }
}

/** Every area a task points to exists (e.g. a backup made before the area was deleted). */
function ensureAreas(s) {
  const have = new Set(s.areas.map((a) => a.id));
  for (const t of s.tasks) {
    if (!t.area) t.area = s.areas[0]?.id || 'other';
    if (have.has(t.area)) continue;
    const known = OLD_AREAS[t.area] || DEFAULT_AREAS.find((a) => a.id === t.area);
    s.areas.push(known ? clone(known) : { id: t.area, name: t.area[0].toUpperCase() + t.area.slice(1), icon: '' });
    have.add(t.area);
  }
  if (!s.areas.length) s.areas = clone(DEFAULT_AREAS);
}

/** Takes whatever was stored (or null) and returns a state the app can use. Changes `s` in place. */
export function migrate(s, now = new Date()) {
  if (!s || !Array.isArray(s.tasks)) s = freshState();
  // “I don't wear a bra” became one of three options
  if (s.settings && !s.settings.braMode && s.settings.noBra) s.settings.braMode = 'none';
  s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
  s.events = s.events || [];
  s.periods = s.periods || [];
  s.illnesses = s.illnesses || [];
  s.products = s.products || [];
  s.seenWarnings = s.seenWarnings || [];
  // The current day changes only when the user taps “Start new day” (after sleeping), never by the clock
  if (!s.day?.current) s.day = { current: todayStr(now, s.settings.dayStart), ended: false };
  s.removedDefaults = s.removedDefaults || [];
  if (!s.settings.startedAt) s.settings.startedAt = todayStr(now, s.settings.dayStart);
  if (!s.settings.planStart) s.settings.planStart = s.settings.startedAt;

  // Areas and time of day (version 2). Runs before default fields are filled in below,
  // so custom tasks get their area from their old group rather than nothing.
  if (!Array.isArray(s.areas)) s.areas = clone(DEFAULT_AREAS);
  for (const t of s.tasks) taskToV2(t);

  // Fields added to default tasks in later app versions (e.g. SPF skip reasons) are filled in.
  // Only missing keys are added, so anything the user changed stays as it is; cleared values are
  // stored as null/false rather than deleted, so they don't come back.
  for (const t of s.tasks) {
    const d = DEFAULT_BY_ID[t.id];
    if (!d) continue;
    for (const k of Object.keys(d)) if (!(k in t)) t[k] = clone(d[k]);
  }
  // Custom tasks from before per-task product types: infer them from the products already attached
  for (const t of s.tasks) {
    if (Array.isArray(t.productTypes)) continue;
    t.productTypes = [...new Set((t.products || [])
      .map((id) => s.products.find((p) => p.id === id)?.type).filter(Boolean))];
  }
  // Old default wording that was renamed later; changed only if the user still has the old text
  const RENAMES = {
    underwear: { name: ['Clean underwear', 'Change underwear'] },
    socks: { name: ['Clean socks', 'Change socks'] },
    sleeptee: { step: ['Change', 'Put in the laundry'] },
    daytee: { step: ['Change', 'Put in the laundry'] },
    bathtowel: {
      useLabel: ['shower', 'showers'],
      note: ['Counts +1 by itself when you check off a shower; tap +1 for extra uses.', DEFAULT_BY_ID.bathtowel.note],
    },
    bra: { useLabel: ['worn', 'wears'], note: ['Tap +1 when you put it on.', DEFAULT_BY_ID.bra.note] },
    mask: { icon: ['🧖‍♀️', '🎭'], name: ['Exfoliating mask', 'Exfoliation'] },
    cream: { icon: ['🧴', '💧'], name: ['Moisturizer', 'Moisturizing'] },
    // product-named steps got general names; the products are shown under the name
    wash: { name: ['Cleanse face', 'Cleansing'] },
    tonic: { name: ['Toner', 'Toning'] },
    retinol: { name: ['Retinoid', 'Retinoid treatment'] },
    spf: { name: ['SPF', 'Sun protection'] },
    toothbrush: { note: ['Every 2–3 months, or sooner if the bristles splay out or after being ill.', DEFAULT_BY_ID.toothbrush.note] },
    pillowcase: { icon: ['💤', '☁️'] },
    facetowel: { icon: ['🧽', '😌'] },
    hair: { icon: ['💇‍♀️', '👩'] },
    'depil-legs': { icon: ['🦵', '🪒🦵'] },
    'depil-underarms': { icon: ['🪒', '🪒👕'] },
    'depil-bikini': { icon: ['🪒', '🪒👙'] },
    'depil-arms': { icon: ['💪', '🪒💪'] },
    'depil-face': { icon: ['👄', '🪒👄'] },
  };
  for (const t of s.tasks) {
    const r = RENAMES[t.id];
    if (!r) continue;
    for (const k of ['name', 'note', 'useLabel', 'icon']) if (r[k] && t[k] === r[k][0]) t[k] = r[k][1];
    if (r.step && t.steps) for (const st of t.steps) if (st.label === r.step[0]) st.label = r.step[1];
  }
  // Jeans used to be a default counter; now they're covered by the laundry guide in All tasks
  if (!s.removedDefaults.includes('jeans')) {
    s.tasks = s.tasks.filter((t) => t.id !== 'jeans');
    s.removedDefaults.push('jeans');
  }
  // One “Hair removal” task became one per area. The old one goes if it was never used;
  // otherwise it stays, but no longer rides along with the shower.
  const depil = s.tasks.find((t) => t.id === 'depilation');
  if (depil) {
    if (depil.enabled === false && !s.events.some((e) => e.taskId === 'depilation')) {
      s.tasks = s.tasks.filter((t) => t !== depil);
    } else {
      depil.withShower = false;
    }
  }
  // Default tasks added in later app versions show up automatically (unless the user deleted them)
  const have = new Set(s.tasks.map((t) => t.id));
  for (const t of DEFAULT_TASKS) {
    if (!have.has(t.id) && !s.removedDefaults.includes(t.id)) s.tasks.push(clone(t));
  }
  ensureAreas(s);
  s.version = DATA_VERSION;
  return s;
}
