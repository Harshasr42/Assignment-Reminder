import { differenceInCalendarDays, format, isSameDay, isSameYear, parseISO } from 'date-fns';
import { isDone, isOver, isOverdue, type Assignment, type Repeat } from '../types';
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
  if (isDone(task) || isOver(task, now)) return 'done';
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
  const finished = (task: Assignment) => (isDone(task) ? completedAt(task) : Date.parse(task.deadline));
  groups.done.sort((a, b) => finished(b) - finished(a));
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

// "today" or "Friday", for use inside a sentence
export const dayInSentence = (time: number, now: number) =>
  formatDay(time, now).replace(/^(Today|Tomorrow|Yesterday)/, (word) => word.toLowerCase());

export const dueInSentence = (time: number, now: number) => `${dayInSentence(time, now)}, ${formatTime(time)}`;

// "in 3 days", "in 2 h 10 min" or "5 days late"
export function timeLeft(time: number, now: number): string {
  const late = time < now;
  const minutes = Math.floor(Math.abs(time - now) / 60_000);
  const days = Math.abs(differenceInCalendarDays(time, now));
  const say = (text: string) => (late ? `${text} late` : `in ${text}`);
  if (minutes < 1) return late ? 'just now' : 'now';
  if (minutes < 60) return say(`${minutes} min`);
  if (days === 0 || minutes < 12 * 60) return say(`${Math.floor(minutes / 60)} h${minutes < 180 && minutes % 60 ? ` ${minutes % 60} min` : ''}`);
  return say(days === 1 ? '1 day' : `${days} days`);
}

export function describeRepeat({ every, until }: Repeat): string {
  return `Every ${every}${until ? ` until ${format(parseISO(until), 'd MMM yyyy')}` : ''}`;
}

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Every word has to appear somewhere in the task. Open tasks come first, nearest to now.
export function searchTasks(tasks: Assignment[], query: string, now: number): Assignment[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const distance = (task: Assignment) => Math.abs(Date.parse(task.deadline) - now);
  return tasks
    .filter((task) => {
      const text = plain([task.title, task.subject, task.description, ...(task.checklist ?? []).map((item) => item.text)].join(' '));
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || distance(a) - distance(b));
}

export type Filter = 'all' | 'today' | 'pending' | 'done' | 'overdue';

// The tasks for one of the Classic look's buttons, with the same numbers as its cards
export function filterTasks(tasks: Assignment[], filter: Filter, now: number): Assignment[] {
  const byDeadline = (a: Assignment, b: Assignment) => Date.parse(a.deadline) - Date.parse(b.deadline);
  if (filter === 'all') return [...tasks].sort(byDeadline);
  if (filter === 'done') return tasks.filter((task) => isDone(task)).sort((a, b) => byDeadline(b, a));
  return tasks
    .filter((task) => !isDone(task))
    .filter((task) => filter === 'pending' || (filter === 'overdue' ? isOverdue(task, now) : isSameDay(Date.parse(task.deadline), now)))
    .sort(byDeadline);
}
