import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, DATA_VERSION } from '../migrate.js';
import { DEFAULT_TASKS } from '../defaults.js';

const NOW = new Date(2026, 10, 30, 12, 0);
const clone = (x) => JSON.parse(JSON.stringify(x));

// Saved data as version 1 wrote it: `group` for both time of day and topic, `kind` for how often
const v1 = () => ({
  version: 1,
  settings: { dayStart: '04:00', startedAt: '2026-11-01', planStart: '2026-11-01' },
  tasks: [
    { id: 'wash', name: 'Cleansing', group: 'evening', kind: 'daily', productTypes: ['cleanser'] },
    // a default task the user moved to the morning
    { id: 'cream', name: 'Moisturizing', group: 'morning', kind: 'daily', productTypes: ['moisturizer'] },
    { id: 'toothbrush', name: 'Toothbrush', group: 'health', kind: 'cycle', steps: [{ label: 'Change', min: 60, max: 90 }] },
    // custom tasks in each kind of old group
    { id: 'c-lunch', name: 'Floss', group: 'midday', kind: 'daily' },
    { id: 'c-any', name: 'Lip balm', group: 'daily', kind: 'daily' },
    { id: 'c-hair', name: 'Hair oil', group: 'hair', kind: 'cycle', steps: [{ label: 'Do it', min: 7, max: 7 }] },
    { id: 'c-pill', name: 'Vitamin D', group: 'health', kind: 'daily' },
    { id: 'c-misc', name: 'Water plants', group: 'other', kind: 'cycle', steps: [{ label: 'Do it', min: 3, max: 4 }] },
  ],
  events: [{ id: 'e1', taskId: 'c-pill', type: 'done', date: '2026-11-29', ts: 1 }],
  removedDefaults: [],
});
const find = (s, id) => s.tasks.find((t) => t.id === id);

test('v1 → v2: kind becomes repeat, group splits into area, group and time of day', () => {
  const s = migrate(v1(), NOW);
  assert.equal(s.version, DATA_VERSION);
  for (const t of s.tasks) {
    assert.ok(!('kind' in t), `${t.id} still has kind`);
    assert.ok(t.repeat, `${t.id} has no repeat`);
    assert.ok(s.areas.some((a) => a.id === t.area), `${t.id}: area ${t.area} missing`);
  }
  assert.deepEqual(
    ['wash', 'cream', 'toothbrush'].map((id) => { const t = find(s, id); return [t.area, t.group, t.timeOfDay]; }),
    [['hygiene', 'Face', 'evening'], ['hygiene', 'Face', 'morning'], ['hygiene', 'Teeth', 'anytime']],
  );
  const pick = (id) => { const t = find(s, id); return [t.area, t.group ?? null, t.timeOfDay]; };
  assert.deepEqual(pick('c-lunch'), ['hygiene', null, 'midday']);
  assert.deepEqual(pick('c-any'), ['hygiene', null, 'anytime']);
  assert.deepEqual(pick('c-hair'), ['hygiene', 'Hair', 'anytime']);
  assert.deepEqual(pick('c-pill'), ['health', null, 'anytime']);
  assert.deepEqual(pick('c-misc'), ['other', null, 'anytime']);
  // the user's choices and history stay
  assert.equal(find(s, 'c-pill').repeat, 'daily');
  assert.equal(s.events.length, 1);
});

test('v1 → v2: the areas in use exist, in a sensible order', () => {
  const s = migrate(v1(), NOW);
  assert.deepEqual(s.areas.map((a) => a.id), ['hygiene', 'other', 'health']);
  assert.equal(s.areas.find((a) => a.id === 'health').name, 'Health');
});

test('migrating twice changes nothing', () => {
  const once = migrate(v1(), NOW);
  const twice = migrate(clone(once), NOW);
  assert.deepEqual(twice, once);
});

test('a fresh start gets the default areas and tasks', () => {
  const s = migrate(null, NOW);
  assert.equal(s.version, DATA_VERSION);
  assert.equal(s.tasks.length, DEFAULT_TASKS.length);
  assert.ok(s.tasks.every((t) => t.area === 'hygiene' && t.repeat && t.timeOfDay));
  assert.equal(s.day.current, '2026-11-30');
});

test('v2 data is kept as it is: custom areas, renamed groups, moved tasks', () => {
  const s = migrate(null, NOW);
  s.areas.push({ id: 'a-home', name: 'Home', icon: '🏠' });
  find(s, 'bedding').area = 'a-home';
  find(s, 'bedding').group = 'Laundry';
  find(s, 'wash').group = null;
  const again = migrate(clone(s), NOW);
  assert.equal(find(again, 'bedding').area, 'a-home');
  assert.equal(find(again, 'bedding').group, 'Laundry');
  assert.equal(find(again, 'wash').group, null);
  assert.ok(again.areas.some((a) => a.id === 'a-home'));
});

test('a task pointing to an area that no longer exists brings it back', () => {
  const s = migrate(null, NOW);
  s.tasks.push({ id: 'c-x', name: 'Feed the cat', area: 'pets', repeat: 'daily', timeOfDay: 'morning' });
  const m = migrate(s, NOW);
  assert.equal(m.areas.find((a) => a.id === 'pets')?.name, 'Pets');
});
