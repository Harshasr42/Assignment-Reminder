import type { Assignment, ChecklistItem, Priority, Repeat, ReminderStyle } from '../types';

// Reads a database record. Anything missing or malformed gets a safe value, because
// one bad record must not hide the others.

type Data = Record<string, any>;

const EPOCH = '1970-01-01T00:00:00.000Z';

function iso(value: any): string | undefined {
  const date = value?.toDate ? value.toDate() : value === null || value === undefined ? undefined : new Date(value);
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const oneOf = <T,>(value: unknown, allowed: readonly T[]) => (allowed.includes(value as T) ? (value as T) : undefined);

const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];

function reminderStyle(value: unknown): ReminderStyle | undefined {
  if (Array.isArray(value)) {
    const minutes = value.filter((m) => Number.isFinite(m) && m >= 0);
    return minutes.length ? minutes : undefined;
  }
  return oneOf(value, ['light', 'standard', 'strong'] as const);
}

function checklist(value: unknown): ChecklistItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .filter((item) => item && typeof item.text === 'string')
    .map((item, i) => ({ id: text(item.id) || String(i), text: item.text, done: item.done === true }));
  return items.length ? items : undefined;
}

function repeat(value: any): Repeat | undefined {
  const every = oneOf(value?.every, ['day', 'week', 'month'] as const);
  if (!every) return undefined;
  const result: Repeat = { every };
  if (/^\d{4}-\d\d-\d\d$/.test(value.until)) result.until = value.until;
  if (Number.isInteger(value.day) && value.day >= 1 && value.day <= 31) result.day = value.day;
  if (Number.isInteger(value.n) && value.n >= 0) result.n = value.n;
  return result;
}

export function fromRecord(id: string, data: Data): Assignment {
  const createdAt = iso(data.created_at) ?? EPOCH;
  const task: Assignment = {
    id,
    user_id: text(data.user_id),
    title: text(data.title) || 'Untitled task',
    description: text(data.description),
    subject: text(data.subject),
    priority: oneOf(data.priority, PRIORITIES) ?? 'Medium',
    deadline: iso(data.deadline) ?? createdAt,
    status: data.status === 'Completed' ? 'Completed' : 'Pending',
    created_at: createdAt,
    updated_at: iso(data.updated_at) ?? createdAt,
  };
  const optional: Partial<Assignment> = {
    kind: oneOf(data.kind, ['assignment', 'exam'] as const),
    completed_at: iso(data.completed_at),
    reminder_style: reminderStyle(data.reminder_style),
    checklist: checklist(data.checklist),
    repeat: repeat(data.repeat),
    series_id: text(data.series_id) || undefined,
    focus_minutes: Number.isFinite(data.focus_minutes) && data.focus_minutes > 0 ? data.focus_minutes : undefined,
  };
  for (const [key, value] of Object.entries(optional)) {
    if (value !== undefined) (task as Data)[key] = value;
  }
  return task;
}

const TIME_FIELDS = new Set(['deadline', 'created_at', 'updated_at', 'completed_at']);

// `time` makes a database timestamp, and `remove` marks a field for deletion
export function toRecord(fields: object, time: (date: Date) => unknown, remove?: () => unknown): Data {
  const record: Data = {};
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'id' || value === undefined) continue;
    if (value === null) record[key] = remove ? remove() : null;
    else record[key] = TIME_FIELDS.has(key) ? time(new Date(value)) : value;
  }
  return record;
}
