import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  defaultStyle, followUpTime, offsetsFor, planReminders, quietAround, reminderTimes,
  type EveningNote, type SummaryNote, type WeeklyNote,
} from '../src/services/reminder-plan';
import { DEFAULT_SETTINGS, type Settings } from '../src/services/settings';
import type { Assignment } from '../src/types';

// All in local time, so the rules must hold in every timezone
const at = (day: number, hour: number, minute = 0, month = 12) => new Date(2026, month - 1, day, hour, minute);
const NOW = at(10, 10);
const S = DEFAULT_SETTINGS;
let n = 0;
const task = (deadline: Date, extra: Partial<Assignment> = {}): Assignment => ({
  id: `t${++n}`, user_id: 'u', title: `Task ${n}`, description: '', subject: '', priority: 'Medium', status: 'Pending',
  deadline: deadline.toISOString(), created_at: at(1, 9).toISOString(), updated_at: at(1, 9).toISOString(), ...extra,
});
const times = (t: Assignment, now = NOW, settings: Settings = S) => reminderTimes(t, settings, now);
const same = (actual: Date[], expected: Date[], message?: string) => assert.deepEqual(actual.map(String), expected.map(String), message);

test('Light: 6 PM the day before, then 2 hours before', () => {
  same(times(task(at(20, 17), { priority: 'Low' })), [at(19, 18), at(20, 15)]);
});

test('Standard: 3 days, 1 day, 6 hours, 1 hour, 15 minutes and the deadline', () => {
  same(times(task(at(20, 17))), [at(17, 18), at(19, 18), at(20, 11), at(20, 16), at(20, 16, 45), at(20, 17)]);
});

test('Strong: ten reminders from a week ahead', () => {
  same(times(task(at(20, 17), { priority: 'High' })), [
    at(13, 18), at(17, 18), at(18, 18), at(19, 18), at(20, 11), at(20, 14), at(20, 16), at(20, 16, 30), at(20, 16, 45), at(20, 17),
  ]);
});

test('style follows priority, exams are Strong, and a chosen style or custom times win', () => {
  assert.equal(defaultStyle({ priority: 'Low' }), 'light');
  assert.equal(defaultStyle({ priority: 'Medium' }), 'standard');
  assert.equal(defaultStyle({ priority: 'High' }), 'strong');
  assert.equal(defaultStyle({ priority: 'Low', kind: 'exam' }), 'strong');
  assert.deepEqual(offsetsFor({ priority: 'High', reminder_style: 'light' }), [1440, 120]);
  same(times(task(at(20, 17), { reminder_style: [30, 2880, 30] })), [at(18, 18), at(20, 16, 30)]);
});

test('a day or more ahead means 6 PM on that day, whatever the time of the deadline', () => {
  for (const hour of [0, 9, 17, 23]) {
    const list = times(task(at(20, hour, 59)));
    assert.equal(String(list[0]), String(at(17, 18)));
    assert.equal(String(list[1]), String(at(19, 18)));
  }
});

test('in quiet hours, reminders 2 hours or more ahead come at the start of them', () => {
  // 6 hours before 8 AM is 2 AM
  same(times(task(at(20, 8))), [at(17, 18), at(19, 18), at(19, 22, 30), at(20, 7), at(20, 7, 45), at(20, 8)]);
  // 2 hours before 8:30 AM is 6:30 AM
  same(times(task(at(20, 8, 30), { priority: 'Low' })), [at(19, 18), at(19, 22, 30)]);
});

test('in the last hour, reminders come even in quiet hours', () => {
  same(times(task(at(20, 23, 59))), [at(17, 18), at(19, 18), at(20, 17, 59), at(20, 22, 59), at(20, 23, 44), at(20, 23, 59)]);
  same(times(task(at(20, 7, 30))).slice(-3), [at(20, 6, 30), at(20, 7, 15), at(20, 7, 30)]);
});

test('quiet hours start and end exactly on time', () => {
  assert.equal(quietAround(at(20, 22, 29), S), null);
  assert.equal(String(quietAround(at(20, 22, 30), S)?.end), String(at(21, 7)));
  assert.equal(String(quietAround(at(20, 6, 59), S)?.start), String(at(19, 22, 30)));
  assert.equal(quietAround(at(20, 7), S), null);
  const daytime = { ...S, quietStart: '13:00', quietEnd: '14:00' };
  assert.equal(String(quietAround(at(20, 13, 30), daytime)?.start), String(at(20, 13)));
  assert.equal(quietAround(at(20, 23), daytime), null);
  assert.equal(quietAround(at(20, 23), { ...S, quietOn: false }), null);
});

test('without quiet hours nothing moves', () => {
  assert.ok(times(task(at(20, 8)), NOW, { ...S, quietOn: false }).some((t) => String(t) === String(at(20, 2))));
});

test('reminders within 30 minutes of each other become one, the earlier', () => {
  // 6 hours and 3 hours before 8 AM both move to 10:30 PM
  const strong = times(task(at(20, 8), { priority: 'High' }));
  assert.equal(strong.filter((t) => String(t) === String(at(19, 22, 30))).length, 1);
  // Due just after midnight: 6 PM the day before, and 6 hours before is 6:30 PM
  same(times(task(at(20, 0, 30))).slice(1), [at(19, 18), at(19, 23, 30), at(20, 0, 15), at(20, 0, 30)]);
  // The last one is always kept
  same(times(task(at(20, 17), { reminder_style: [140, 120] })), [at(20, 14, 40), at(20, 15)]);
});

test('a task added late still gets its last reminder, in quiet hours if there is no other way', () => {
  const now = at(19, 23);
  const added = { updated_at: now.toISOString() };
  same(times(task(at(20, 8, 30), { priority: 'Low', ...added }), now), [at(20, 6, 30)]);
  same(times(task(at(20, 8), added), now), [at(20, 7), at(20, 7, 45), at(20, 8)]);
  // Already reminded at 10:30 PM, so no second one at 6:30 AM
  same(times(task(at(20, 8, 30), { priority: 'Low' }), now), []);
});

test('a task added after all of its reminders gets one 15 minutes before, or at the deadline', () => {
  const added = { priority: 'Low' as const, updated_at: NOW.toISOString() };
  same(times(task(at(10, 11), added)), [at(10, 10, 45)]);
  same(times(task(at(10, 10, 10), added)), [at(10, 10, 10)]);
  same(times(task(at(10, 11), { priority: 'Low' })), [], 'its 2-hour reminder was already sent');
});

test('leaves out what has passed, and plans nothing after the deadline', () => {
  same(times(task(at(10, 15))), [at(10, 14), at(10, 14, 45), at(10, 15)]);
  same(times(task(at(9, 15))), []);
});

test('one follow-up an hour after a missed deadline', () => {
  assert.equal(String(followUpTime(task(at(10, 17)), S, NOW)), String(at(10, 18)));
  assert.equal(followUpTime(task(at(10, 8)), S, NOW), null);
  // In quiet hours the morning summary covers it. Without a summary it waits for the morning.
  assert.equal(followUpTime(task(at(10, 23, 59)), S, NOW), null);
  assert.equal(String(followUpTime(task(at(10, 23, 59)), { ...S, summaryOn: false }, NOW)), String(at(11, 7)));
  assert.equal(followUpTime(task(at(10, 17), { kind: 'exam' }), S, NOW), null);
});

const summaries = (tasks: Assignment[], now = NOW, settings = S) =>
  planReminders('u', tasks, settings, now).notes.filter((note): note is SummaryNote => note.type === 'summary');

test('morning summary: what is due that day and what is overdue by then', () => {
  const [late, today, tonight, early] = [task(at(8, 9)), task(at(12, 9)), task(at(12, 23, 59)), task(at(12, 7))];
  const list = summaries([tonight, late, today, early]);
  const day = list.find((s) => s.at === '2026-12-12T08:00')!;
  assert.deepEqual(day.due, [today.id, tonight.id]);
  assert.deepEqual(day.late, [early.id, late.id], 'the latest miss first');
  assert.equal(day.until, '2026-12-12T14:00');
});

test('no summary on days with nothing to report, and none for a time that has passed', () => {
  assert.deepEqual(summaries([]), []);
  assert.equal(summaries([task(at(15, 17))])[0].at, '2026-12-15T08:00');
  assert.equal(summaries([task(at(10, 17))])[0].at, '2026-12-11T08:00');
  assert.equal(summaries([task(at(10, 17))], at(10, 7))[0].at, '2026-12-10T08:00');
});

test('summaries reach 14 days ahead and leave out exams and tasks over 30 days late', () => {
  const list = summaries([task(at(9, 17))]);
  assert.equal(list.length, 13); // today's 8 AM has passed
  assert.equal(list[12].at, '2026-12-23T08:00');
  assert.deepEqual(summaries([task(at(9, 17, 0, 3))]), []);
  assert.deepEqual(summaries([task(at(9, 17), { kind: 'exam' })]), []);
  assert.deepEqual(summaries([task(at(9, 17))], NOW, { ...S, summaryOn: false }), []);
});

test('a summary set inside quiet hours waits for them to end', () => {
  assert.equal(summaries([task(at(12, 17))], NOW, { ...S, summaryTime: '06:00' })[0].at, '2026-12-12T07:00');
});

// ---- Motivation ----
const notes = (tasks: Assignment[], now = NOW, settings = S) => planReminders('u', tasks, settings, now).notes;
const evenings = (tasks: Assignment[], now = NOW, settings = S) => notes(tasks, now, settings).filter((n): n is EveningNote => n.type === 'evening');
const weekly = (tasks: Assignment[], now = NOW, settings = S) => notes(tasks, now, settings).filter((n): n is WeeklyNote => n.type === 'weekly');
const finished = (deadline: Date, done: Date) => task(deadline, { status: 'Completed', completed_at: done.toISOString() });

test('evening check-in names the task that matters most', () => {
  const light = { priority: 'Low' as const };
  const first = (tasks: Assignment[]) => evenings(tasks)[0]?.title;
  assert.equal(first([task(at(10, 23, 59), { ...light, title: 'Essay' }), task(at(11, 17), light)]), 'Tonight: Essay, 11:59 PM');
  assert.equal(first([task(at(11, 17), { ...light, title: 'DSA record' }), task(at(13, 17), light)]), 'Tomorrow: DSA record, 5:00 PM');
  assert.equal(first([task(at(14, 17), { ...light, title: 'Lab' })]), 'Monday: Lab, 5:00 PM');
  assert.equal(first([task(at(12, 9), { kind: 'exam', reminder_style: 'light', title: 'Maths exam' }), task(at(11, 17), light)]), 'Saturday: Maths exam, 9:00 AM');
  assert.equal(first([task(at(8, 17), { ...light, title: 'Old lab' })]), 'Still open: Old lab');
  assert.equal(first([task(at(1, 17), light)]), undefined, 'nothing recent and nothing ahead');
  assert.equal(evenings([task(at(11, 17), light)])[0].at, '2026-12-10T19:30');
});

test('no evening check-in on a busy day, in quiet hours or when switched off', () => {
  const quiet = { priority: 'Low' as const };
  const busy = [task(at(10, 23, 59), { priority: 'High' })];
  assert.ok(!evenings(busy).some((n) => String(n.at).startsWith('2026-12-10')));
  assert.deepEqual(evenings([task(at(11, 17), quiet)], NOW, { ...S, eveningTime: '23:00' }), []);
  assert.deepEqual(evenings([task(at(11, 17), quiet)], NOW, { ...S, eveningOn: false }), []);
});

test('weekly review on Sunday at 6 PM, with what comes next', () => {
  const [review] = weekly([
    finished(at(9, 17), at(8, 12)), finished(at(8, 9), at(9, 12)), finished(at(1, 9), at(1, 8)),
    task(at(15, 17), { title: 'Maths' }), task(at(11, 17), { title: 'Before Sunday' }),
  ]);
  assert.equal(review.at, '2026-12-13T18:00');
  assert.deepEqual([review.done, review.onTime], [2, 1]);
  assert.equal(review.next[0].text, 'Maths, Tuesday');
  assert.deepEqual(weekly([]), []);
  assert.deepEqual(weekly([task(at(15, 17))], at(13, 19)), [], 'this Sunday has passed');
  assert.deepEqual(weekly([task(at(15, 17))], NOW, { ...S, weeklyOn: false }), []);
});

test('never more than two extra notifications a day', () => {
  let seed = 11;
  const random = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
  for (let i = 0; i < 300; i++) {
    const now = new Date(NOW.getTime() + random(20_000) * 60_000);
    const list = Array.from({ length: 1 + random(8) }, () =>
      task(new Date(now.getTime() + (random(20_000) - 4000) * 60_000), { priority: (['Low', 'Medium', 'High'] as const)[random(3)] }));
    const plan = planReminders('u', list, S, now);
    const perDay = new Map<string, number>();
    for (const note of plan.notes) perDay.set(String(note.at).slice(0, 10), (perDay.get(String(note.at).slice(0, 10)) ?? 0) + 1);
    assert.ok([...perDay.values()].every((n) => n <= 2));
    for (const note of plan.notes) {
      if (note.type !== 'evening') continue;
      const day = String(note.at).slice(0, 10);
      const reminders = plan.tasks.flatMap((t) => t.times).filter((t) => (typeof t === 'string' ? t : new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString()).startsWith(day));
      assert.ok(reminders.length < 3, 'not on a busy day');
    }
  }
});

test('the plan holds open tasks only, and marks times that belong to the clock on the wall', () => {
  const open = task(at(20, 17), { subject: 'DSA' });
  const plan = planReminders('u', [open, task(at(20, 17), { status: 'Completed' }), task(at(20, 17), { deadline: 'broken' })], S, NOW);
  assert.equal(plan.madeAt, NOW.getTime());
  assert.deepEqual(plan.tasks, [{
    id: open.id, title: open.title, subject: 'DSA', deadline: at(20, 17).getTime(), exam: false,
    times: ['2026-12-17T18:00', '2026-12-19T18:00', at(20, 11).getTime(), at(20, 16).getTime(), at(20, 16, 45).getTime(), at(20, 17).getTime()],
    followUp: at(20, 18).getTime(),
  }]);
});

test('300 open tasks are planned quickly', () => {
  const many = Array.from({ length: 300 }, (_, i) => task(new Date(at(10, 8).getTime() + i * 5 * 3_600_000), { priority: 'High' }));
  const start = performance.now();
  const plan = planReminders('u', many, S, NOW);
  assert.ok(performance.now() - start < 1000);
  assert.equal(plan.tasks.length, 300);
});

test('the rules hold for thousands of random tasks', () => {
  let seed = 7;
  const random = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
  const MIN = 60_000;
  for (let i = 0; i < 4000; i++) {
    const now = new Date(NOW.getTime() + random(20_000) * MIN);
    const deadline = new Date(now.getTime() + (random(16_000) - 500) * MIN);
    const style = [undefined, 'light', 'standard', 'strong', [180, 120], [4320], [90, 15]][random(7)] as Assignment['reminder_style'];
    const updated = new Date(now.getTime() - random(3) * random(5000) * MIN);
    const t = task(deadline, { reminder_style: style, updated_at: updated.toISOString() });
    const list = times(t, now).map((d) => d.getTime());
    const info = `${JSON.stringify(style)} due ${deadline} now ${now} updated ${updated} -> ${list.map((x) => new Date(x))}`;
    const end = deadline.getTime();

    assert.deepEqual(list, [...new Set(list)].sort((a, b) => a - b), `ordered, no repeats: ${info}`);
    assert.ok(list.every((x) => x > now.getTime() && x <= end), `between now and the deadline: ${info}`);

    const wanted = [...new Set(offsetsFor(t))].map((m) =>
      m >= 1440 ? new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate() - Math.round(m / 1440), 18).getTime() : end - m * MIN);
    const allowed = new Set(wanted.flatMap((w) => [w, quietAround(new Date(w), S)?.start.getTime() ?? w]));
    const fresh = wanted.every((w) => w <= updated.getTime() || (quietAround(new Date(w), S)?.start.getTime() ?? w) <= updated.getTime());
    assert.ok(list.every((x) => allowed.has(x) || (fresh && x >= end - 15 * MIN)), `only planned times or earlier: ${info}`);

    list.forEach((x, k) => {
      const inLastHour = end - x <= 60 * MIN;
      const isLast = k === list.length - 1;
      const quiet = quietAround(new Date(x), S);
      assert.ok(inLastHour || isLast || !quiet || x === quiet.start.getTime(), `not inside quiet hours: ${info}`);
      assert.ok(k === 0 || inLastHour || isLast || x - list[k - 1] > 30 * MIN, `not too close together: ${info}`);
    });
    // Whatever was added or changed just now, something still comes before or at the deadline
    if (updated.getTime() === now.getTime() && end > now.getTime()) assert.ok(list.length > 0, `at least one: ${info}`);
  }
});
