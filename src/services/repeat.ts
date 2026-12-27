import { addDays, addWeeks, format, getDaysInMonth, set } from 'date-fns';
import type { NewTask } from '../data/task-store';
import { isDone, type Assignment } from '../types';

// A repeating task is a series of ordinary tasks. Each one's id follows from the series
// and its place in it, so two devices that create the next one create the same record.

type Repeating = Omit<NewTask, 'repeat' | 'series_id'> & Required<Pick<NewTask, 'repeat' | 'series_id'>>;

const isRepeating = (task: NewTask): task is Repeating => !!task.repeat && !!task.series_id;
const place = (task: NewTask) => task.repeat?.n ?? 0;

function nextDeadline(task: Repeating): Date {
  const deadline = new Date(task.deadline);
  if (task.repeat.every === 'day') return addDays(deadline, 1);
  if (task.repeat.every === 'week') return addWeeks(deadline, 1);
  const month = set(deadline, { date: 1, month: deadline.getMonth() + 1 });
  return set(month, { date: Math.min(task.repeat.day ?? deadline.getDate(), getDaysInMonth(month)) });
}

export function nextTask(task: NewTask): Repeating | null {
  if (!isRepeating(task)) return null;
  const deadline = nextDeadline(task);
  const { until } = task.repeat;
  if (until && format(deadline, 'yyyy-MM-dd') > until) return null;
  const n = place(task) + 1;
  const { completed_at, focus_minutes, checklist, user_id, created_at, updated_at, ...kept } = task as NewTask & Partial<Assignment>;
  return {
    ...kept,
    id: `${task.series_id}-${n}`,
    deadline: deadline.toISOString(),
    status: 'Pending',
    repeat: { ...task.repeat, n },
    series_id: task.series_id,
    ...(checklist && { checklist: checklist.map((item) => ({ ...item, done: false })) }),
  };
}

const MAX_MISSED = 4;

// The tasks to create after `task`. Missed weekly and monthly ones are real work, so they
// come too. A missed day of a daily task is over.
export function tasksAfter(task: NewTask, now: number): Repeating[] {
  const result: Repeating[] = [];
  let next = nextTask(task);
  while (next && Date.parse(next.deadline) < now) {
    if (next.repeat.every !== 'day') result.push(next);
    next = nextTask(next);
  }
  if (next) result.push(next);
  return result.slice(-MAX_MISSED - 1);
}

// The last task of each series. Only that one leads to a next one.
function lastInSeries(tasks: Assignment[]): Assignment[] {
  const last = new Map<string, Assignment>();
  for (const task of tasks) {
    if (!isRepeating(task)) continue;
    const known = last.get(task.series_id);
    if (!known || place(task) > place(known)) last.set(task.series_id, task);
  }
  return [...last.values()];
}

export const isLast = (task: Assignment, tasks: Assignment[]) => lastInSeries(tasks).includes(task);

// Tasks to create because the deadline of the last one has passed
export const overdueSeries = (tasks: Assignment[], now: number): Repeating[] =>
  lastInSeries(tasks)
    .filter((task) => !isDone(task) && Date.parse(task.deadline) < now)
    .flatMap((task) => tasksAfter(task, now));

const AHEAD = 4;

// The next tasks of every open series, so their reminders come even if the app isn't opened
export function upcomingInSeries(tasks: Assignment[]): Assignment[] {
  return lastInSeries(tasks)
    .filter((task) => !isDone(task))
    .flatMap((task) => {
      const { user_id, created_at, updated_at } = task;
      const upcoming: Assignment[] = [];
      let next = nextTask(task);
      while (next && upcoming.length < AHEAD) {
        upcoming.push({ ...next, user_id, created_at, updated_at });
        next = nextTask(next);
      }
      return upcoming;
    });
}
