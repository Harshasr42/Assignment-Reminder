export type Priority = 'Low' | 'Medium' | 'High';
export type Status = 'Pending' | 'Completed';
export type Kind = 'assignment' | 'exam';

// A named style, or minutes before the deadline
export type ReminderStyle = 'light' | 'standard' | 'strong' | number[];

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Repeat {
  every: 'day' | 'week' | 'month';
  until?: string; // yyyy-MM-dd, the last day a task may fall on
  day?: number; // day of the month, so the 31st comes back after February
  n?: number; // which one in the series this is, starting at 0
}

// All times are ISO strings. Older records only have the fields up to updated_at.
export interface Assignment {
  id: string;
  user_id: string;
  title: string;
  description: string;
  subject: string;
  priority: Priority;
  deadline: string;
  status: Status;
  created_at: string;
  updated_at: string;
  kind?: Kind;
  completed_at?: string;
  reminder_style?: ReminderStyle;
  checklist?: ChecklistItem[];
  repeat?: Repeat;
  series_id?: string;
  focus_minutes?: number;
}

export const isDone = (task: Pick<Assignment, 'status'>) => task.status === 'Completed';

// An exam that has taken place needs no ticking off
export const isOver = (task: Pick<Assignment, 'kind' | 'deadline'>, now: number) =>
  task.kind === 'exam' && Date.parse(task.deadline) < now;

export const isOverdue = (task: Pick<Assignment, 'status' | 'deadline' | 'kind'>, now: number) =>
  !isDone(task) && task.kind !== 'exam' && Date.parse(task.deadline) < now;
