import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newBadges } from '../src/services/badges';
import { counts, onTimeRate, streak, wasMissed, wasOnTime, weekDays, weekStats } from '../src/services/stats';
import type { Assignment } from '../src/types';

// Local times, so these hold in any timezone
const at = (month: number, day: number, hour = 12, minute = 0) => new Date(2026, month - 1, day, hour, minute);
const NOW = at(12, 27, 20).getTime();
let n = 0;
const task = (deadline: Date, done?: Date, extra: Partial<Assignment> = {}): Assignment => ({
  id: String(++n), user_id: 'u', title: 't', description: '', subject: '', priority: 'Medium',
  deadline: deadline.toISOString(), status: done ? 'Completed' : 'Pending',
  created_at: at(1, 1).toISOString(), updated_at: (done ?? at(1, 1)).toISOString(),
  ...(done && { completed_at: done.toISOString() }), ...extra,
});

test('counts each day with something finished once', () => {
  const tasks = [
    task(at(12, 28), at(12, 25, 9)), task(at(12, 28), at(12, 25, 21)),
    task(at(12, 28), at(12, 26)), task(at(12, 28), at(12, 27)),
  ];
  assert.equal(streak(tasks, NOW), 3);
});

test('uses the phone\'s day, so finishing at 1 AM counts for the new day', () => {
  assert.equal(streak([task(at(12, 28), at(12, 26, 23, 30)), task(at(12, 28), at(12, 27, 1))], NOW), 2);
  assert.equal(streak([task(at(12, 28), at(12, 27, 1)), task(at(12, 28), at(12, 27, 19))], NOW), 1);
});

test('days with nothing due do not break it', () => {
  assert.equal(streak([task(at(12, 11), at(12, 10)), task(at(12, 30), at(12, 27))], NOW), 2);
  assert.equal(streak([task(at(11, 11), at(11, 10))], NOW), 1);
});

test('a missed deadline ends it, and finishing later starts a new one', () => {
  const before = [task(at(12, 21), at(12, 20)), task(at(12, 22), at(12, 21))];
  assert.equal(streak([...before, task(at(12, 23, 17))], NOW), 0);
  assert.equal(streak([...before, task(at(12, 23, 17), at(12, 24))], NOW), 1);
  assert.equal(streak([...before, task(at(12, 28))], NOW), 2, 'a deadline still ahead is not missed');
});

test('ticking a task off within an hour of its deadline is on time', () => {
  const late = task(at(12, 26, 23, 59), at(12, 27, 0, 40));
  assert.equal(wasMissed(late, NOW), false);
  assert.equal(wasOnTime(late), true);
  assert.equal(wasOnTime(task(at(12, 26, 22), at(12, 26, 23, 1))), false);
  assert.equal(wasMissed(task(at(12, 27, 19, 30)), NOW), false, 'still inside the hour');
});

test('exams and tasks added after their deadline are never missed', () => {
  assert.equal(wasMissed(task(at(12, 20), undefined, { kind: 'exam' }), NOW), false);
  assert.equal(wasMissed(task(at(12, 20), undefined, { created_at: at(12, 21).toISOString() }), NOW), false);
});

test('older records without completed_at use their last change', () => {
  const old = task(at(12, 20), at(12, 19));
  delete old.completed_at;
  assert.equal(streak([old], NOW), 1);
  assert.equal(wasOnTime(old), true);
});

test('counts what is due today and what is overdue', () => {
  const tasks = [
    task(at(12, 27, 23, 59)), task(at(12, 27, 9)), task(at(12, 26, 23, 59)), task(at(12, 28, 0, 0)),
    task(at(12, 27, 23), at(12, 27, 10)),
  ];
  assert.deepEqual(counts(tasks, NOW), { total: 5, done: 1, overdue: 2, dueToday: 2 });
});

test('this week starts on Monday', () => {
  // NOW is Sunday 27 December
  const tasks = [
    task(at(12, 28), at(12, 27, 9)), task(at(12, 28), at(12, 21, 0, 5)), task(at(12, 20, 9), at(12, 21, 8)),
    task(at(12, 28), at(12, 20, 23, 59)), task(at(12, 28)),
  ];
  tasks[4].focus_minutes = 50;
  assert.deepEqual(weekStats(tasks, NOW), { total: 4, done: 3, onTime: 2, focus: 50 });
  assert.deepEqual(weekDays(tasks, NOW).map((d) => d.done), [2, 0, 0, 0, 0, 0, 1]);
  assert.equal(weekDays(tasks, NOW)[0].date.getDate(), 21);
});

test('on-time rate counts met and missed deadlines, but not exams', () => {
  assert.equal(onTimeRate([task(at(12, 30))], NOW), null);
  assert.equal(onTimeRate([task(at(12, 20), at(12, 19)), task(at(12, 20)), task(at(12, 30)), task(at(12, 20), undefined, { kind: 'exam' })], NOW), 50);
});

test('badges are given once, when their number is reached', () => {
  assert.deepEqual(newBadges({}, 4, 2).map((b) => b.id), []);
  assert.deepEqual(newBadges({}, 5, 3).map((b) => b.id), ['tasks-5', 'streak-3']);
  assert.deepEqual(newBadges({ 'tasks-5': 'x', 'tasks-10': 'x' }, 26, 0).map((b) => b.id), ['tasks-25']);
  assert.equal(newBadges({}, 1000, 1000).length, 9);
});
