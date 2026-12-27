import { Check, Flag, ListChecks, Repeat } from 'lucide-react';
import { cn } from '../lib/util';
import { formatDue, formatTime, timeLeft } from '../services/task-groups';
import { isDone, isOver, isOverdue, type Assignment } from '../types';

interface Props {
  task: Assignment;
  now: number;
  timeOnly?: boolean; // when a heading already says which day it is
  onToggle: () => void;
  onOpen: () => void;
}

export function TaskRow({ task, now, timeOnly, onToggle, onOpen }: Props) {
  const done = isDone(task);
  const overdue = isOverdue(task, now);
  const deadline = Date.parse(task.deadline);
  const steps = task.checklist;
  const exam = task.kind === 'exam';
  return (
    <li id={`task-${task.id}`} className="flex items-stretch border-line [contain-intrinsic-size:auto_4.5rem] [content-visibility:auto] not-last:border-b">
      <button
        onClick={onToggle}
        aria-label={done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
        className="group grid w-14 shrink-0 place-items-center"
      >
        <span
          className={cn(
            'grid size-7 place-items-center rounded-full border-2 transition-[transform,background-color] duration-150 group-active:scale-90',
            done ? 'border-good bg-good text-card' : overdue ? 'border-danger' : 'border-brand'
          )}
        >
          <Check size={16} strokeWidth={3.5} aria-hidden className={done ? '' : 'opacity-0 group-active:opacity-40'} />
        </span>
      </button>
      <button onClick={onOpen} className="min-w-0 flex-1 py-3.5 pr-4 text-left active:bg-sunk/60">
        <span className="flex items-start gap-2">
          <span className={cn('line-clamp-3 min-w-0 flex-1 text-[1.0625rem] font-bold leading-snug wrap-anywhere', done && 'text-soft line-through decoration-1')}>
            {task.title}
          </span>
          {task.priority === 'High' && !done && (
            <Flag size={18} className="mt-0.5 shrink-0 text-brand" fill="currentColor" role="img" aria-label="High priority" />
          )}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-sm font-semibold text-soft">
          <span className={cn(overdue && 'text-danger')}>
            {timeOnly ? formatTime(deadline) : formatDue(deadline, now)}
            {overdue && timeOnly && `, ${timeLeft(deadline, now)}`}
          </span>
          {exam && <span className="rounded-md bg-sunk px-1.5 text-brand-ink">{isOver(task, now) ? 'Exam' : `Exam ${timeLeft(deadline, now)}`}</span>}
          {task.subject && <span className="wrap-anywhere">{task.subject}</span>}
          {steps && (
            <span className="inline-flex items-center gap-1">
              <ListChecks size={15} role="img" aria-label="Checklist" /> {steps.filter((step) => step.done).length}/{steps.length}
            </span>
          )}
          {task.repeat && <Repeat size={14} role="img" aria-label={`Repeats every ${task.repeat.every}`} />}
        </span>
      </button>
    </li>
  );
}
