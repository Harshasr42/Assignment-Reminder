import { differenceInCalendarDays, format, isSameYear } from 'date-fns';
import { isDone, isOverdue, type Assignment } from '../types';
import { completedAt } from './stats';

export type GroupId = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'done';

export const GROUP_TITLES: Record<GroupId, string> = {
  overdue: 'Overdue',
  today: 'Today',
  tomorrow: 'Tomorrow',
  week: 'This week',
  later: 'Later',
  done: 'Done',
};

export function groupOf(task: Assignment, now: number): GroupId {
  if (isDone(task)) return 'done';
  if (isOverdue(task, now)) return 'overdue';
  const days = differenceInCalendarDays(Date.parse(task.deadline), now);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  // Within 7 days, so each weekday name means one day
  return days < 7 ? 'week' : 'later';
}

const PRIORITY = { High: 0, Medium: 1, Low: 2 };

export function groupTasks(tasks: Assignment[], now: number): Record<GroupId, Assignment[]> {
  const groups: Record<GroupId, Assignment[]> = { overdue: [], today: [], tomorrow: [], week: [], later: [], done: [] };
  for (const task of tasks) groups[groupOf(task, now)].push(task);

  const byDeadline = (a: Assignment, b: Assignment) =>
    Date.parse(a.deadline) - Date.parse(b.deadline) ||
    PRIORITY[a.priority] - PRIORITY[b.priority] ||
    a.title.localeCompare(b.title);
  groups.today.sort(byDeadline);
  groups.tomorrow.sort(byDeadline);
  groups.week.sort(byDeadline);
  groups.later.sort(byDeadline);
  // The latest miss is the one that can still be rescued
  groups.overdue.sort((a, b) => byDeadline(b, a));
  groups.done.sort((a, b) => completedAt(b) - completedAt(a));
  return groups;
}

export const formatTime = (time: number) => format(time, 'h:mm a');

const formatDate = (time: number, now: number) =>
  format(time, isSameYear(time, now) || Math.abs(time - now) < 180 * 86_400_000 ? 'EEE d MMM' : 'd MMM yyyy');

// "Today", "Yesterday", "Friday" or "Fri 15 Jan"
export function formatDay(time: number, now: number): string {
  const days = differenceInCalendarDays(time, now);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 1 && days < 7 ? format(time, 'EEEE') : formatDate(time, now);
}

export function formatDue(time: number, now: number): string {
  return `${formatDay(time, now)}, ${formatTime(time)}`;
}
