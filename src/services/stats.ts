import { addDays, differenceInCalendarDays, format, startOfWeek } from 'date-fns';
import { isDone, isOverdue, type Assignment } from '../types';

const HOUR = 60 * 60 * 1000;

// Time to tick a task off after handing it in. The missed-deadline reminder comes
// at the end of it.
export const GRACE_MS = HOUR;

// Records from before completed_at existed only have the time of their last change
export const completedAt = (task: Assignment) =>
  isDone(task) ? Date.parse(task.completed_at ?? task.updated_at) : NaN;

// An exam takes place on its date, so it can't be missed the way a deadline can.
// A task written down after its deadline doesn't count either.
export function wasMissed(task: Assignment, now: number): boolean {
  const deadline = Date.parse(task.deadline);
  if (task.kind === 'exam' || Date.parse(task.created_at) >= deadline) return false;
  const limit = deadline + GRACE_MS;
  return isDone(task) ? completedAt(task) > limit : now > limit;
}

export const wasOnTime = (task: Assignment) => isDone(task) && !wasMissed(task, 0);

const dayKey = (time: number) => format(time, 'yyyy-MM-dd');

// Days on which something was finished since the last missed deadline. A day with
// nothing to finish doesn't end the streak.
export function streak(tasks: Assignment[], now: number): number {
  let lastMiss = -Infinity;
  for (const task of tasks) {
    if (wasMissed(task, now)) lastMiss = Math.max(lastMiss, Date.parse(task.deadline));
  }
  const days = new Set<string>();
  for (const task of tasks) {
    const time = completedAt(task);
    if (time > lastMiss && time <= now) days.add(dayKey(time));
  }
  return days.size;
}

export function counts(tasks: Assignment[], now: number) {
  const open = tasks.filter((task) => !isDone(task));
  return {
    total: tasks.length,
    done: tasks.length - open.length,
    overdue: open.filter((task) => isOverdue(task, now)).length,
    dueToday: open.filter((task) => differenceInCalendarDays(Date.parse(task.deadline), now) === 0).length,
  };
}

// Weeks start on Monday
export function weekStats(tasks: Assignment[], now: number) {
  const start = startOfWeek(now, { weekStartsOn: 1 }).getTime();
  const done = tasks.filter((task) => isDone(task));
  const thisWeek = done.filter((task) => completedAt(task) >= start && completedAt(task) <= now);
  const focus = tasks.reduce((sum, task) => sum + (task.focus_minutes ?? 0), 0);
  return { total: done.length, done: thisWeek.length, onTime: thisWeek.filter(wasOnTime).length, focus };
}

// How much was finished on each day of this week, from Monday
export function weekDays(tasks: Assignment[], now: number): { date: Date; done: number }[] {
  const monday = startOfWeek(now, { weekStartsOn: 1 });
  const perDay = new Map<string, number>();
  for (const task of tasks) {
    const time = completedAt(task);
    if (time <= now) perDay.set(dayKey(time), (perDay.get(dayKey(time)) ?? 0) + 1);
  }
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    return { date, done: perDay.get(dayKey(date.getTime())) ?? 0 };
  });
}

// Percent of finished or missed deadlines that were met, or null before the first one
export function onTimeRate(tasks: Assignment[], now: number): number | null {
  const decided = tasks.filter((task) => task.kind !== 'exam' && (isDone(task) || wasMissed(task, now)));
  return decided.length ? Math.round((100 * decided.filter(wasOnTime).length) / decided.length) : null;
}
