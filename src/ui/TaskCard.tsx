import { BookOpen, CircleCheck, Clock, ListChecks, Repeat, RotateCcw, Star, Trash2 } from 'lucide-react';
import { cn } from '../lib/util';
import { formatDue, timeLeft } from '../services/task-groups';
import { isDone, isOver, isOverdue, type Assignment } from '../types';

interface Props {
  task: Assignment;
  now: number;
  onToggle: () => void;
  onOpen: () => void;
  onDelete?: () => void;
}

const BADGE = {
  Low: 'border-pink-200 bg-pink-50 text-soft',
  Medium: 'border-rose-200 bg-rose-100 text-rose-700',
  High: 'border-rose-500 bg-linear-to-br from-rose-500 to-pink-600 text-white shadow-md',
};
const SURFACE = { Low: 'border-line bg-white/90', Medium: 'border-pink-200 bg-pink-50', High: 'border-rose-200 bg-rose-100/50' };
const DAY = 86_400_000;

// A task in the Classic look. TaskRow is the one for Modern.
export function TaskCard({ task, now, onToggle, onOpen, onDelete }: Props) {
  const done = isDone(task);
  const overdue = isOverdue(task, now);
  const deadline = Date.parse(task.deadline);
  const soon = !done && !overdue && deadline - now < DAY && deadline > now;
  const steps = task.checklist;
  return (
    <li
      id={`task-${task.id}`}
      className={cn('relative rounded-[2rem] border shadow-sm', SURFACE[task.priority], overdue && 'glow-late border-red-200', soon && 'glow-soon border-orange-200')}
    >
      <div className="absolute right-3 top-3 z-1 flex">
        <button
          onClick={onToggle}
          aria-label={done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
          className={cn('grid size-12 place-items-center rounded-2xl active:bg-emerald-50', done ? 'text-emerald-600' : 'text-rose-400')}
        >
          {done ? <RotateCcw size={22} /> : <CircleCheck size={24} />}
        </button>
        {onDelete && (
          <button onClick={onDelete} aria-label={`Delete "${task.title}"`} className="grid size-12 place-items-center rounded-2xl text-rose-400 active:bg-red-50">
            <Trash2 size={22} />
          </button>
        )}
      </div>
      <button onClick={onOpen} className="block w-full rounded-[2rem] p-5 text-left active:bg-sunk/40">
        <span className={cn('flex min-h-8 flex-wrap items-center gap-2', onDelete ? 'pr-24' : 'pr-12')}>
          <span className={cn('inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[0.6875rem] font-bold uppercase tracking-wide', BADGE[task.priority])}>
            {task.priority === 'High' && <Star size={11} fill="currentColor" aria-hidden />} {task.priority} Priority
          </span>
          {task.kind === 'exam' && (
            <span className="rounded-full bg-ink px-3 py-1 text-[0.6875rem] font-bold text-white">{isOver(task, now) ? 'Exam' : `Exam ${timeLeft(deadline, now)}`}</span>
          )}
        </span>
        <span className={cn('mt-3 line-clamp-3 block text-xl font-bold leading-tight wrap-anywhere', done && 'line-through decoration-1 opacity-70')}>{task.title}</span>
        {task.subject && (
          <span className="mt-1.5 flex items-center gap-1.5 text-sm font-bold text-soft">
            <BookOpen size={14} aria-hidden className="shrink-0" /> <span className="wrap-anywhere">{task.subject}</span>
          </span>
        )}
        {task.description && <span className="mt-3 line-clamp-2 block text-sm italic text-soft wrap-anywhere">"{task.description}"</span>}
        <span className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-4 text-sm font-bold text-soft">
          <span className={cn('inline-flex items-center gap-1.5', overdue && 'text-danger')}>
            <Clock size={15} aria-hidden /> {formatDue(deadline, now)}
          </span>
          {steps && steps.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <ListChecks size={15} role="img" aria-label="Checklist" /> {steps.filter((step) => step.done).length}/{steps.length}
            </span>
          )}
          {task.repeat && <Repeat size={15} role="img" aria-label={`Repeats every ${task.repeat.every}`} />}
          <span
            className={cn(
              'ml-auto rounded-xl px-3 py-1.5 text-[0.6875rem] font-bold uppercase tracking-wider',
              done ? 'bg-emerald-50 text-emerald-800' : overdue ? 'bg-red-100 text-danger' : 'bg-rose-100 text-rose-700'
            )}
          >
            {done ? 'Completed' : overdue ? 'Overdue' : 'Pending'}
          </span>
        </span>
      </button>
    </li>
  );
}
