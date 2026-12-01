import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TASKS, AREA_SETS, REPEATS, TIMES_OF_DAY, FOOD } from '../defaults.js';
import { migrate } from '../migrate.js';
import { careScore } from '../engine.js';

const NOW = new Date(2026, 11, 1, 12, 0);
const setTasks = AREA_SETS.flatMap((s) => s.tasks);

test('task ids are unique across the defaults and the ready-made sets', () => {
  const ids = [...DEFAULT_TASKS, ...setTasks].map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('set areas don’t clash with the default areas or each other', () => {
  const ids = AREA_SETS.map((s) => s.area.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes('hygiene'));
});

test('every task is well formed', () => {
  for (const t of [...DEFAULT_TASKS, ...setTasks]) {
    assert.ok(t.repeat in REPEATS, `${t.id}: repeat ${t.repeat}`);
    assert.ok(t.timeOfDay in TIMES_OF_DAY, `${t.id}: timeOfDay ${t.timeOfDay}`);
    if (t.food) assert.ok(t.food in FOOD, `${t.id}: food ${t.food}`);
    if (t.repeat === 'cycle') {
      assert.ok(t.steps?.length, `${t.id}: no steps`);
      for (const st of t.steps) assert.ok(st.min >= 1 && st.min <= st.max, `${t.id}: ${st.min}–${st.max}`);
    }
  }
});

test('a set added today: daily tasks are on today’s list, interval tasks aren’t due yet', () => {
  const s = migrate(null, NOW);
  // what “Add to …” does
  for (const set of AREA_SETS) {
    s.areas.push(set.area);
    for (const { pick, ...t } of set.tasks) {
      s.tasks.push({ ...t, area: set.area.id, ...(t.repeat === 'cycle' ? { lastDate: s.day.current } : {}) });
    }
  }
  const date = s.day.current;
  const sc = careScore(s.tasks, s.events, date, { ...s.settings, periods: [], illnesses: [] }, NOW.getTime());
  const today = sc.todayItems.map((x) => x.t.id);
  assert.ok(today.includes('health-pills-am'));
  assert.ok(today.includes('pets-feed-pm'));
  for (const t of setTasks.filter((x) => x.repeat === 'cycle')) assert.ok(!today.includes(t.id), `${t.id} is due already`);
  // and it survives a reload
  assert.deepEqual(migrate(JSON.parse(JSON.stringify(s)), NOW).areas.map((a) => a.id), ['hygiene', 'other', 'health', 'home', 'pets']);
});
