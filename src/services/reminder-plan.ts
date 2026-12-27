import { addDays, format, isSameDay, set } from 'date-fns';
import type { Assignment } from '../types';

export interface ReminderSettings {
  summaryOn: boolean;
  summaryTime: string; // HH:mm, phone time
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = { summaryOn: true, summaryTime: '08:00' };

export type ReminderKind = 'deadline' | 'snooze' | 'summary' | 'test';

export interface PlannedReminder {
  id: number;
  kind: ReminderKind;
  assignmentId?: string;
  title: string;
  body: string;
  largeBody?: string;
  at: Date;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const OFFSETS = [
  { ms: 3 * DAY, text: 'Due in 3 days', dateFormat: 'EEE d MMM, h:mm a' },
  { ms: DAY, text: 'Due tomorrow', dateFormat: 'h:mm a' },
  { ms: 6 * HOUR, text: 'Due in 6 hours', dateFormat: 'h:mm a' },
  { ms: HOUR, text: 'Due in 1 hour', dateFormat: 'h:mm a' },
  { ms: 15 * MINUTE, text: 'Due in 15 minutes', dateFormat: 'h:mm a' },
  { ms: 0, text: 'Due now', dateFormat: 'h:mm a' },
];

// Summaries are prepared this far ahead because the app can't run by itself each morning
const SUMMARY_DAYS = 14;
const SUMMARY_LINES = 5;

// Android allows 500 alarms per app. The nearest ones matter most.
const MAX_SCHEDULED = 400;

// Android needs a positive 32-bit id. The same reminder always gets the same id,
// so scheduling it again replaces it instead of adding a second one.
export function reminderId(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  }
  return hash >>> 1 || 1;
}

export function reminderIdsFor(assignmentId: string): number[] {
  return [
    ...OFFSETS.map((offset) => reminderId(`${assignmentId}:${offset.ms}`)),
    reminderId(`${assignmentId}:snooze`),
  ];
}

export function snoozeReminder(assignment: Assignment, at: Date): PlannedReminder {
  const deadline = new Date(assignment.deadline);
  return {
    id: reminderId(`${assignment.id}:snooze`),
    kind: 'snooze',
    assignmentId: assignment.id,
    title: assignment.title,
    body: `${deadline < at ? 'Was due' : 'Due'} ${format(deadline, 'EEE d MMM, h:mm a')}`,
    at,
  };
}

function planDeadlines(assignment: Assignment, now: Date): PlannedReminder[] {
  const deadline = new Date(assignment.deadline);
  return OFFSETS.map((offset) => ({
    id: reminderId(`${assignment.id}:${offset.ms}`),
    kind: 'deadline' as const,
    assignmentId: assignment.id,
    title: assignment.title,
    body: `${offset.text}, ${format(deadline, offset.dateFormat)}`,
    at: new Date(deadline.getTime() - offset.ms),
  })).filter((reminder) => reminder.at > now);
}

function planSummaries(open: Assignment[], time: string, now: Date): PlannedReminder[] {
  const [hours, minutes] = time.split(':').map(Number);
  const byDeadline = [...open].sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime());
  const summaries: PlannedReminder[] = [];

  for (let day = 0; day < SUMMARY_DAYS; day++) {
    const at = set(addDays(now, day), { hours, minutes, seconds: 0, milliseconds: 0 });
    if (at <= now) continue;

    const overdue = byDeadline.filter((a) => new Date(a.deadline) < at);
    const dueToday = byDeadline.filter((a) => {
      const deadline = new Date(a.deadline);
      return deadline >= at && isSameDay(deadline, at);
    });
    const lines = [
      ...dueToday.map((a) => `${a.title}, ${format(new Date(a.deadline), 'h:mm a')}`),
      ...overdue.map((a) => `${a.title}, overdue`),
    ];
    if (lines.length === 0) continue;

    const shown = lines.slice(0, SUMMARY_LINES);
    if (lines.length > shown.length) shown.push(`and ${lines.length - shown.length} more`);
    summaries.push({
      id: reminderId(`summary:${format(at, 'yyyy-MM-dd')}`),
      kind: 'summary',
      title: [
        dueToday.length > 0 && `${dueToday.length} due today`,
        overdue.length > 0 && `${overdue.length} overdue`,
      ].filter(Boolean).join(', '),
      body: lines[0] + (lines.length > 1 ? ` and ${lines.length - 1} more` : ''),
      largeBody: shown.join('\n'),
      at,
    });
  }
  return summaries;
}

// Every reminder the phone should have scheduled for these assignments
export function planReminders(
  assignments: Assignment[],
  settings: ReminderSettings,
  now: Date = new Date()
): PlannedReminder[] {
  const open = assignments.filter(
    (a) => a.status !== 'Completed' && !Number.isNaN(new Date(a.deadline).getTime())
  );
  return [
    ...open.flatMap((assignment) => planDeadlines(assignment, now)),
    ...(settings.summaryOn ? planSummaries(open, settings.summaryTime, now) : []),
  ]
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_SCHEDULED);
}
