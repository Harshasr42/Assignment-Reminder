import { format } from 'date-fns';
import { isDone, type Assignment } from '../types';
import { describeRepeat } from './task-groups';

const COLUMNS = ['Task', 'Type', 'Subject', 'Due', 'Status', 'Completed', 'Priority', 'Repeats', 'Checklist', 'Focus minutes', 'Notes'];

const time = (iso?: string) => (iso ? format(new Date(iso), 'yyyy-MM-dd HH:mm') : '');

function cell(value: string | number): string {
  let text = String(value);
  // A spreadsheet would run text that starts like a formula
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(tasks: Assignment[]): string {
  const rows = [...tasks]
    .sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline))
    .map((task) => [
      task.title,
      task.kind === 'exam' ? 'Exam' : 'Assignment',
      task.subject,
      time(task.deadline),
      isDone(task) ? 'Done' : 'Open',
      isDone(task) ? time(task.completed_at ?? task.updated_at) : '',
      task.priority,
      task.repeat ? describeRepeat(task.repeat) : '',
      (task.checklist ?? []).map((item) => `[${item.done ? 'x' : ' '}] ${item.text}`).join('\n'),
      task.focus_minutes ?? '',
      task.description,
    ]);
  // The mark at the start tells Excel that this is UTF-8
  return `\ufeff${[COLUMNS, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
