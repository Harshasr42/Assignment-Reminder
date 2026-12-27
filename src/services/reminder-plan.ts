import { addDays, format, set, startOfDay } from 'date-fns';
import { isDone, type Assignment, type ReminderStyle } from '../types';
import { upcomingInSeries } from './repeat';
import type { Settings } from './settings';

// Works out when to remind. Android stores the result, sets the alarms and writes the
// text when a reminder is shown, so the text is right even if it arrives late.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY_MINUTES = 24 * 60;

// Minutes before the deadline
export const STYLES: Record<Exclude<ReminderStyle, number[]>, number[]> = {
  light: [DAY_MINUTES, 120],
  standard: [3 * DAY_MINUTES, DAY_MINUTES, 360, 60, 15, 0],
  strong: [7 * DAY_MINUTES, 3 * DAY_MINUTES, 2 * DAY_MINUTES, DAY_MINUTES, 360, 180, 60, 30, 15, 0],
};

export function defaultStyle(task: Pick<Assignment, 'kind' | 'priority'>): Exclude<ReminderStyle, number[]> {
  if (task.kind === 'exam' || task.priority === 'High') return 'strong';
  return task.priority === 'Low' ? 'light' : 'standard';
}

export function offsetsFor(task: Pick<Assignment, 'kind' | 'priority' | 'reminder_style'>): number[] {
  const style = task.reminder_style ?? defaultStyle(task);
  return Array.isArray(style) ? style : STYLES[style];
}

const AHEAD_HOUR = 18; // reminders a day or more ahead come at 6 PM, when there's time to act
const MERGE_MS = 30 * MINUTE;
const LAST_HOUR = HOUR;
const FOLLOW_UP_MS = HOUR;

const SUMMARY_DAYS = 14;
const SUMMARY_LATE_MS = 6 * HOUR; // after this, a summary the phone missed is no longer useful
// Older ones are for the tidy-up card. Naming them every morning would only annoy.
export const STALE_DAYS = 30;

export const timeOn = (day: Date, time: string): Date => {
  const [hours, minutes] = time.split(':').map(Number);
  return set(day, { hours, minutes, seconds: 0, milliseconds: 0 });
};

// The quiet period that contains `at`, if there is one
export function quietAround(at: Date, settings: Settings): { start: Date; end: Date } | null {
  if (!settings.quietOn || settings.quietStart === settings.quietEnd) return null;
  const overnight = settings.quietStart > settings.quietEnd;
  for (const day of [addDays(at, -1), at]) {
    const start = timeOn(day, settings.quietStart);
    const end = timeOn(overnight ? addDays(day, 1) : day, settings.quietEnd);
    if (at >= start && at < end) return { start, end };
  }
  return null;
}

// Reminders before the deadline, earliest first
export function reminderTimes(task: Assignment, settings: Settings, now: Date): Date[] {
  const deadline = new Date(task.deadline);
  // Reminders from before the task got its present form were never sent
  const since = new Date(Math.min(Date.parse(task.updated_at), now.getTime()));
  const offsets = [...new Set(offsetsFor(task))].sort((a, b) => b - a);

  const times: { at: Date; last: boolean }[] = [];
  offsets.forEach((offset, i) => {
    const last = i === offsets.length - 1;
    const planned =
      offset >= DAY_MINUTES
        ? set(startOfDay(addDays(deadline, -Math.round(offset / DAY_MINUTES))), { hours: AHEAD_HOUR })
        : new Date(deadline.getTime() - offset * MINUTE);
    const quiet = deadline.getTime() - planned.getTime() > LAST_HOUR ? quietAround(planned, settings) : null;
    // Earlier, never later. The last one stays where it is if that moment has gone.
    const at = quiet && (quiet.start > since || !last) ? quiet.start : planned;
    if (at > since) times.push({ at, last });
  });
  // Added so late that all of its reminders had passed
  if (!times.length) {
    const at = [15, 0].map((m) => new Date(deadline.getTime() - m * MINUTE)).find((time) => time > since);
    if (at) times.push({ at, last: true });
  }

  const kept: Date[] = [];
  for (const { at, last } of times.sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const previous = kept[kept.length - 1];
    const gap = previous ? at.getTime() - previous.getTime() : Infinity;
    const inLastHour = deadline.getTime() - at.getTime() <= LAST_HOUR;
    if (gap > MERGE_MS || (gap > 0 && (inLastHour || last))) kept.push(at);
  }
  return kept.filter((at) => at > now);
}

// One nudge after a missed deadline. In quiet hours the morning summary covers it.
export function followUpTime(task: Assignment, settings: Settings, now: Date): Date | null {
  if (task.kind === 'exam') return null; // it would ring during the exam
  const at = new Date(Date.parse(task.deadline) + FOLLOW_UP_MS);
  const quiet = quietAround(at, settings);
  if (quiet && settings.summaryOn) return null;
  const time = quiet ? quiet.end : at;
  return time > now ? time : null;
}

// Milliseconds, or local time like 2026-12-28T08:00 for moments tied to the clock on
// the wall. Android works those out again if the phone changes timezone.
export type PlanTime = number | string;

const onTheClock = (at: Date) => format(at, "yyyy-MM-dd'T'HH:mm");

export interface PlannedTask {
  id: string;
  title: string;
  subject: string;
  deadline: number;
  exam: boolean;
  times: PlanTime[];
  followUp: PlanTime | null;
}

export interface PlannedNote {
  id: string;
  type: 'summary';
  at: PlanTime;
  until: PlanTime; // not worth showing after this
  due: string[]; // task ids
  late: string[];
}

export interface ReminderPlan {
  uid: string;
  madeAt: number;
  tasks: PlannedTask[];
  notes: PlannedNote[];
}

function planSummaries(open: Assignment[], settings: Settings, now: Date): PlannedNote[] {
  if (!settings.summaryOn) return [];
  const byDeadline = open
    .map(({ id, kind, deadline }) => ({ id, exam: kind === 'exam', time: Date.parse(deadline) }))
    .sort((a, b) => a.time - b.time);
  const notes: PlannedNote[] = [];
  for (let i = 0; i < SUMMARY_DAYS; i++) {
    const wanted = timeOn(addDays(now, i), settings.summaryTime);
    const at = quietAround(wanted, settings)?.end ?? wanted;
    if (at <= now) continue;
    const start = at.getTime();
    const midnight = startOfDay(addDays(at, 1)).getTime();
    const tooOld = addDays(at, -STALE_DAYS).getTime();
    const due = byDeadline.filter(({ time }) => time >= start && time < midnight);
    const late = byDeadline.filter(({ time, exam }) => !exam && time < start && time > tooOld);
    if (!due.length && !late.length) continue;
    notes.push({
      id: `summary:${format(at, 'yyyy-MM-dd')}`,
      type: 'summary',
      at: onTheClock(at),
      until: onTheClock(new Date(at.getTime() + SUMMARY_LATE_MS)),
      due: due.map((task) => task.id),
      late: late.reverse().map((task) => task.id), // latest miss first
    });
  }
  return notes;
}

export function planReminders(uid: string, tasks: Assignment[], settings: Settings, now: Date = new Date()): ReminderPlan {
  const valid = tasks.filter((task) => !Number.isNaN(Date.parse(task.deadline)));
  const open = [...valid.filter((task) => !isDone(task)), ...upcomingInSeries(valid)];
  return {
    uid,
    madeAt: now.getTime(),
    tasks: open.map((task) => {
      const deadline = Date.parse(task.deadline);
      const followUp = followUpTime(task, settings, now);
      return {
        id: task.id,
        title: task.title,
        subject: task.subject,
        deadline,
        exam: task.kind === 'exam',
        // Within a few hours of the deadline the distance to it counts, not the clock
        times: reminderTimes(task, settings, now).map((at) => {
          const minutesBefore = (deadline - at.getTime()) / MINUTE;
          return offsetsFor(task).includes(minutesBefore) && minutesBefore < DAY_MINUTES ? at.getTime() : onTheClock(at);
        }),
        followUp: followUp && (followUp.getTime() === deadline + FOLLOW_UP_MS ? followUp.getTime() : onTheClock(followUp)),
      };
    }),
    notes: planSummaries(open, settings, now),
  };
}
