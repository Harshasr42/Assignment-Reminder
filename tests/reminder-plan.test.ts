import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_REMINDER_SETTINGS,
  planReminders,
  reminderId,
  reminderIdsFor,
  snoozeReminder,
} from '../src/services/reminder-plan';
import type { Assignment, Status } from '../src/types';

const now = new Date(2026, 11, 27, 10, 0);
const noSummary = { ...DEFAULT_REMINDER_SETTINGS, summaryOn: false };
const assignment = (id: string, deadline: Date, status: Status = 'Pending'): Assignment => ({
  id, user_id: 'u', title: `Task ${id}`, description: '', subject: '', priority: 'Medium',
  deadline: deadline.toISOString(), status, created_at: now.toISOString(), updated_at: now.toISOString(),
});

test('plans all six reminders at the right times', () => {
  const plan = planReminders([assignment('a', new Date(2026, 11, 31, 17, 0))], noSummary, now);
  assert.deepEqual(plan.map((r) => r.at), [
    new Date(2026, 11, 28, 17, 0), new Date(2026, 11, 30, 17, 0), new Date(2026, 11, 31, 11, 0),
    new Date(2026, 11, 31, 16, 0), new Date(2026, 11, 31, 16, 45), new Date(2026, 11, 31, 17, 0),
  ]);
  assert.equal(plan[0].body, 'Due in 3 days, Thu 31 Dec, 5:00 PM');
  assert.equal(plan[1].body, 'Due tomorrow, 5:00 PM');
});

test('leaves out times that have already passed', () => {
  const plan = planReminders([assignment('a', new Date(2026, 11, 27, 11, 30))], noSummary, now);
  assert.deepEqual(plan.map((r) => r.body), [
    'Due in 1 hour, 11:30 AM', 'Due in 15 minutes, 11:30 AM', 'Due now, 11:30 AM',
  ]);
});

test('plans nothing for completed or unreadable assignments', () => {
  const broken = { ...assignment('b', now), deadline: 'not a date' };
  assert.deepEqual(
    planReminders([assignment('a', new Date(2026, 11, 31), 'Completed'), broken], DEFAULT_REMINDER_SETTINGS, now),
    []
  );
});

test('gives the same reminder the same id, so an edited deadline replaces it', () => {
  const before = planReminders([assignment('a', new Date(2026, 11, 31, 17, 0))], noSummary, now);
  const after = planReminders([assignment('a', new Date(2027, 0, 2, 9, 0))], noSummary, now);
  assert.deepEqual(before.map((r) => r.id), after.map((r) => r.id));
  assert.ok(before.every((r) => reminderIdsFor('a').includes(r.id)));
});

test('makes ids Android accepts, without clashes across many assignments', () => {
  const ids = Array.from({ length: 200 }, (_, i) => reminderIdsFor(`assignment-${i}`)).flat();
  assert.ok(ids.every((id) => Number.isInteger(id) && id > 0 && id <= 0x7fffffff));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(reminderId('x'), reminderId('x'));
});

test('summarises what is due that day and what is overdue by then', () => {
  const plan = planReminders([
    assignment('late', new Date(2026, 11, 20, 9, 0)),
    assignment('b', new Date(2026, 11, 28, 23, 59)),
    assignment('a', new Date(2026, 11, 28, 9, 0)),
    assignment('early', new Date(2026, 11, 28, 7, 0)),
  ], DEFAULT_REMINDER_SETTINGS, now).filter((r) => r.kind === 'summary');
  assert.equal(plan.length, 13); // today's 8:00 has passed
  assert.deepEqual(plan[0].at, new Date(2026, 11, 28, 8, 0));
  assert.equal(plan[0].title, '2 due today, 2 overdue');
  assert.equal(plan[0].body, 'Task a, 9:00 AM and 3 more');
  assert.equal(plan[0].largeBody, 'Task a, 9:00 AM\nTask b, 11:59 PM\nTask late, overdue\nTask early, overdue');
  assert.equal(plan[1].title, '4 overdue');
});

test('skips the summary on days with nothing to report', () => {
  const plan = planReminders([assignment('a', new Date(2026, 11, 30, 17, 0))], DEFAULT_REMINDER_SETTINGS, now)
    .filter((r) => r.kind === 'summary');
  assert.deepEqual(plan[0].at, new Date(2026, 11, 30, 8, 0));
});

test('keeps the nearest reminders when there are too many for Android', () => {
  const many = Array.from({ length: 120 }, (_, i) => assignment(`t${i}`, new Date(2027, 0, 5 + i, 17, 0)));
  const plan = planReminders(many, DEFAULT_REMINDER_SETTINGS, now);
  assert.equal(plan.length, 400);
  assert.deepEqual(plan[0].at, new Date(2027, 0, 2, 17, 0));
});

test('describes a snoozed reminder by its deadline', () => {
  const a = assignment('a', new Date(2026, 11, 27, 10, 30));
  assert.equal(snoozeReminder(a, new Date(2026, 11, 27, 10, 15)).body, 'Due Sun 27 Dec, 10:30 AM');
  assert.equal(snoozeReminder(a, new Date(2026, 11, 27, 11, 0)).body, 'Was due Sun 27 Dec, 10:30 AM');
});
