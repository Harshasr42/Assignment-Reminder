import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planReminders } from '../src/services/reminder-plan';
import { nextTask, overdueSeries, tasksAfter, upcomingInSeries } from '../src/services/repeat';
import { DEFAULT_SETTINGS } from '../src/services/settings';
import type { Assignment, Repeat } from '../src/types';

const at = (year: number, month: number, day: number, hour = 17) => new Date(year, month - 1, day, hour);
const task = (deadline: Date, repeat: Repeat, extra: Partial<Assignment> = {}): Assignment => ({
  id: 's', series_id: 's', user_id: 'u', title: 'Lab', description: 'n', subject: 'Physics', priority: 'High', status: 'Pending',
  deadline: deadline.toISOString(), created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', repeat, ...extra,
});
const dates = (tasks: { deadline: string }[]) => tasks.map((t) => String(new Date(t.deadline)));

test('the next task is a fresh copy with a fixed id', () => {
  const done = task(at(2026, 12, 28), { every: 'week' }, {
    status: 'Completed', completed_at: '2026-12-28T00:00:00.000Z', focus_minutes: 50, reminder_style: 'light',
    checklist: [{ id: 'c', text: 'Graph', done: true }],
  });
  assert.deepEqual(nextTask(done), {
    id: 's-1', series_id: 's', title: 'Lab', description: 'n', subject: 'Physics', priority: 'High', status: 'Pending',
    deadline: at(2027, 1, 4).toISOString(), repeat: { every: 'week', n: 1 }, reminder_style: 'light',
    checklist: [{ id: 'c', text: 'Graph', done: false }],
  });
  assert.equal(nextTask(nextTask(done)!)!.id, 's-2');
  assert.equal(nextTask({ ...done, repeat: undefined }), null);
});

test('daily, weekly and monthly keep the time of day', () => {
  assert.deepEqual(dates([nextTask(task(at(2026, 12, 31, 23), { every: 'day' }))!]), [String(at(2027, 1, 1, 23))]);
  assert.deepEqual(dates([nextTask(task(at(2026, 12, 31, 23), { every: 'month', day: 31 }))!]), [String(at(2027, 1, 31, 23))]);
  // Across a clock change in New York (8 March 2026)
  assert.deepEqual(dates([nextTask(task(at(2026, 3, 7), { every: 'day' }))!]), [String(at(2026, 3, 8))]);
});

test('the 31st comes back after shorter months', () => {
  let t = task(at(2027, 1, 31), { every: 'month', day: 31 });
  const seen = [];
  for (let i = 0; i < 4; i++) {
    t = { ...t, ...nextTask(t)! };
    seen.push(new Date(t.deadline).getDate());
  }
  assert.deepEqual(seen, [28, 31, 30, 31]);
});

test('stops after the last day', () => {
  const t = task(at(2026, 12, 28), { every: 'week', until: '2027-01-04' });
  assert.equal(nextTask(t)!.id, 's-1');
  assert.equal(nextTask(nextTask(t)!), null);
});

test('after a gap, missed weeks are kept but missed days are not', () => {
  const now = at(2027, 1, 20, 9).getTime();
  assert.deepEqual(dates(tasksAfter(task(at(2027, 1, 4), { every: 'week' }), now)), [String(at(2027, 1, 11)), String(at(2027, 1, 18)), String(at(2027, 1, 25))]);
  assert.deepEqual(dates(tasksAfter(task(at(2027, 1, 4), { every: 'day' }), now)), [String(at(2027, 1, 20))]);
  assert.equal(tasksAfter(task(at(2026, 6, 1), { every: 'week' }), now).length, 5);
  assert.deepEqual(tasksAfter(task(at(2027, 1, 25), { every: 'week' }), now).map((t) => t.id), ['s-1'], 'finished early: only the next one');
});

test('only the last task of a series leads on', () => {
  const now = at(2027, 1, 6).getTime();
  const first = task(at(2026, 12, 28), { every: 'week' });
  const second = task(at(2027, 1, 4), { every: 'week', n: 1 }, { id: 's-1' });
  assert.deepEqual(overdueSeries([first, second], now).map((t) => t.id), ['s-2']);
  assert.deepEqual(overdueSeries([first, { ...second, status: 'Completed' }], now), []);
  assert.deepEqual(overdueSeries([first, second, task(at(2027, 1, 11), { every: 'week', n: 2 }, { id: 's-2' })], now), []);
  assert.deepEqual(upcomingInSeries([first, second]).map((t) => t.id), ['s-2', 's-3', 's-4', 's-5']);
  assert.deepEqual(upcomingInSeries([second, first]).map((t) => t.id), ['s-2', 's-3', 's-4', 's-5'], 'in any order');
});

test('reminders are planned for the next four as well', () => {
  const now = at(2026, 12, 27, 10);
  const plan = planReminders('u', [task(at(2026, 12, 28), { every: 'week' })], DEFAULT_SETTINGS, now);
  assert.deepEqual(plan.tasks.map((t) => t.id), ['s', 's-1', 's-2', 's-3', 's-4']);
  assert.ok(plan.tasks[4].times.length > 5);
  assert.ok(plan.notes.some((note) => note.type === 'summary' && note.due.includes('s-1')));
});
