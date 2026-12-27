import { addDays, format } from 'date-fns';
import type { NewTask, Patch } from '../data/task-store';
import { storage } from '../lib/storage';
import { parseQuickAdd, parseShared } from '../services/quick-add';
import type { Assignment, Kind, Priority, Repeat, ReminderStyle } from '../types';

export interface FormValues {
  title: string;
  kind: Kind;
  subject: string;
  priority: Priority;
  date: string; // yyyy-MM-dd
  time: string; // HH:mm
  reminders: 'auto' | 'light' | 'standard' | 'strong' | 'custom';
  custom: number[]; // minutes before
  repeat: 'none' | Repeat['every'];
  until: string; // yyyy-MM-dd or empty
  description: string;
}

// A form being filled in. It's kept in case Android closes the app while the user is
// copying details from somewhere else.
export interface Draft {
  taskId: string | null;
  start: FormValues; // before typing, so saving still sends only what was changed
  values: FormValues;
  touched: (keyof FormValues)[]; // set by hand, so quick add leaves them alone
}

const DRAFT = 'draft';

export function savedDraft(): Draft | undefined {
  const draft = storage.get<Draft>(DRAFT);
  // A draft from an earlier version can lack newer fields
  return draft && { ...draft, start: { ...newTaskValues(), ...draft.start }, values: { ...newTaskValues(), ...draft.values }, touched: draft.touched ?? [] };
}

export const saveDraft = (draft: Draft | null) => storage.set(DRAFT, draft);

const dateKey = (date: Date) => format(date, 'yyyy-MM-dd');

export function newTaskValues(date = dateKey(addDays(new Date(), 1))): FormValues {
  return {
    title: '', kind: 'assignment', subject: '', priority: 'Medium', date, time: '23:59',
    reminders: 'auto', custom: [], repeat: 'none', until: '', description: '',
  };
}

export function sharedValues(text: string): FormValues {
  const { title, description, date, time, priority, kind } = parseShared(text);
  const base = newTaskValues(date);
  return { ...base, title, description, time: time ?? base.time, priority: priority ?? base.priority, kind: kind ?? base.kind };
}

export function taskValues(task: Assignment): FormValues {
  const deadline = new Date(task.deadline);
  const style = task.reminder_style;
  return {
    title: task.title,
    kind: task.kind ?? 'assignment',
    subject: task.subject,
    priority: task.priority,
    date: dateKey(deadline),
    time: format(deadline, 'HH:mm'),
    reminders: Array.isArray(style) ? 'custom' : (style ?? 'auto'),
    custom: Array.isArray(style) ? style : [],
    repeat: task.repeat?.every ?? 'none',
    until: task.repeat?.until ?? '',
    description: task.description,
  };
}

// What the typed text says, for fields the user hasn't set by hand
export function withQuickAdd(values: FormValues, touched: Set<keyof FormValues>, subjects: string[], now: Date): FormValues {
  const read = parseQuickAdd(values.title, now);
  const subject = subjects.find((name) => new RegExp(`(?<!\\w)${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'i').test(read.title));
  const found: Partial<FormValues> = {
    ...(read.date && { date: read.date }),
    ...(read.time && { time: read.time }),
    ...(read.priority && { priority: read.priority }),
    ...(read.kind && { kind: read.kind }),
    ...(subject && { subject }),
  };
  for (const key of touched) delete found[key];
  return { ...values, ...found, title: read.title || values.title.trim() };
}

export const deadlineOf = (values: FormValues) => new Date(`${values.date}T${values.time}`);

type Fields = Omit<NewTask, 'id' | 'status'>;

export function toFields(values: FormValues, taskId: string, task?: Assignment): Fields {
  const deadline = deadlineOf(values);
  const style: ReminderStyle | undefined =
    values.reminders === 'custom' ? [...values.custom].sort((a, b) => b - a) : values.reminders === 'auto' ? undefined : values.reminders;
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    subject: values.subject.trim(),
    priority: values.priority,
    deadline: deadline.toISOString(),
    ...(values.kind === 'exam' && { kind: 'exam' }),
    ...(style && (!Array.isArray(style) || style.length > 0) && { reminder_style: style }),
    ...(values.repeat !== 'none' && {
      series_id: task?.series_id ?? taskId,
      repeat: {
        every: values.repeat,
        ...(values.until && { until: values.until }),
        ...(values.repeat === 'month' && { day: deadline.getDate() }),
        ...(task?.repeat?.n !== undefined && { n: task.repeat.n }),
      },
    }),
  };
}

// Only what changed, so an edit to something else on another device survives
export function toPatch(before: FormValues, after: FormValues, task: Assignment): Patch {
  const old = toFields(before, task.id, task) as Record<string, unknown>;
  const now = toFields(after, task.id, task) as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(old), ...Object.keys(now)])) {
    if (key === 'series_id' && !(key in now)) continue; // an ended series keeps its id
    if (JSON.stringify(old[key]) !== JSON.stringify(now[key])) patch[key] = now[key] ?? null;
  }
  return patch as Patch;
}
