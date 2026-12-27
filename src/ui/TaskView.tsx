import { Bell, CalendarClock, CalendarPlus, Check, Flag, Pencil, Plus, Repeat, Timer, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useUserData } from '../data/store';
import { native } from '../lib/native';
import { cn } from '../lib/util';
import { addChecklistItem, removeChecklistItem, toggleChecklistItem } from '../services/actions';
import { clockText, focusTime, startFocus, stopFocus, useCountdown, useFocus } from '../services/focus';
import { reminderTimes } from '../services/reminder-plan';
import { describeRepeat, dueInSentence, formatDue, timeLeft } from '../services/task-groups';
import { isDone, isOverdue, type Assignment } from '../types';
import { Sheet } from './Sheet';

interface Props {
  task: Assignment;
  now: number;
  onToggle: () => void;
  onEdit: () => void;
  onClose: () => void;
}

export function TaskView({ task, now, onToggle, onEdit, onClose }: Props) {
  const { settings } = useUserData();
  const done = isDone(task);
  const deadline = Date.parse(task.deadline);
  const next = done ? undefined : reminderTimes(task, settings, new Date(now))[0];

  return (
    <Sheet title={task.kind === 'exam' ? 'Exam' : 'Task'} onClose={onClose}>
      {(close) => (
        <>
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-6">
            <div>
              <h3 className={cn('text-2xl font-bold leading-tight tracking-tight wrap-anywhere', done && 'text-soft line-through decoration-2')}>{task.title}</h3>
              {task.subject && <p className="mt-1 font-semibold text-soft wrap-anywhere">{task.subject}</p>}
            </div>

            <ul className="flex flex-col gap-2.5">
              <Fact icon={<CalendarClock size={20} />} strong={isOverdue(task, now)}>
                {formatDue(deadline, now)}{!done && ` (${timeLeft(deadline, now)})`}
              </Fact>
              {next && <Fact icon={<Bell size={20} />}>Next reminder {dueInSentence(next.getTime(), now)}</Fact>}
              {task.repeat && <Fact icon={<Repeat size={20} />}>{describeRepeat(task.repeat)}</Fact>}
              {task.priority === 'High' && <Fact icon={<Flag size={20} />}>High priority</Fact>}
              {task.focus_minutes && <Fact icon={<Timer size={20} />}>{focusTime(task.focus_minutes)} of focus so far</Fact>}
            </ul>

            {native && !done && (
              <div className="flex flex-col gap-2">
                <FocusButton taskId={task.id} />
                {deadline > now && (
                  <button className="btn text-brand-ink" onClick={() => native?.addToCalendar({ title: task.title, time: deadline, notes: task.description })}>
                    <CalendarPlus size={20} aria-hidden /> Add to phone calendar
                  </button>
                )}
              </div>
            )}

            {task.description && <p className="rounded-2xl bg-card p-4 whitespace-pre-wrap wrap-anywhere">{withLinks(task.description)}</p>}

            <Checklist task={task} />
          </div>
          <div className="flex gap-2 border-t border-line px-5 pb-[calc(var(--bottom)+0.75rem)] pt-3">
            <button className="btn-quiet" onClick={onEdit}><Pencil size={18} aria-hidden /> Edit</button>
            <button
              className="btn-main flex-1"
              onClick={() => {
                close();
                onToggle();
              }}
            >
              {!done && <Check size={20} strokeWidth={3} aria-hidden />} {done ? 'Not done yet' : 'Mark done'}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function FocusButton({ taskId }: { taskId: string }) {
  const focus = useFocus();
  const running = focus?.phase === 'focus' && focus.taskId === taskId;
  const left = useCountdown(running ? focus.end : 0);
  return (
    <button className="btn-quiet" onClick={() => (running ? stopFocus() : startFocus(taskId))}>
      <Timer size={20} aria-hidden />
      {running ? <span>Stop focus, <span className="tabular-nums">{clockText(left)}</span> left</span> : 'Focus for 25 minutes'}
    </button>
  );
}

function Fact({ icon, strong, children }: { icon: ReactNode; strong?: boolean; children: ReactNode }) {
  return (
    <li className={cn('flex items-start gap-3 font-semibold', strong && 'text-danger')}>
      <span aria-hidden className={cn('flex h-[1lh] items-center', !strong && 'text-soft')}>{icon}</span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

function Checklist({ task }: { task: Assignment }) {
  const [text, setText] = useState('');
  const items = task.checklist ?? [];
  return (
    <section aria-labelledby="checklist-title">
      <h4 id="checklist-title" className="mb-2 flex items-baseline gap-2 font-bold">
        Checklist
        {items.length > 0 && <span className="font-semibold text-soft">{items.filter((item) => item.done).length} of {items.length}</span>}
      </h4>
      <div className="overflow-hidden rounded-2xl bg-card">
        <ul>
          {items.map((item) => (
            <li key={item.id} className="flex items-stretch border-b border-line">
              <button
                role="checkbox"
                aria-checked={item.done}
                onClick={() => toggleChecklistItem(task, item.id)}
                className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left"
              >
                <span className={cn('grid size-6 shrink-0 place-items-center rounded-lg border-2', item.done ? 'border-good bg-good text-card' : 'border-brand')}>
                  {item.done && <Check size={14} strokeWidth={4} aria-hidden />}
                </span>
                <span className={cn('min-w-0 wrap-anywhere', item.done && 'text-soft line-through')}>{item.text}</span>
              </button>
              <button aria-label={`Remove "${item.text}"`} onClick={() => removeChecklistItem(task, item.id)} className="grid w-12 shrink-0 place-items-center text-soft">
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex items-center"
          onSubmit={(event) => {
            event.preventDefault();
            if (!text.trim()) return;
            addChecklistItem(task, text.trim());
            setText('');
          }}
        >
          <input
            aria-label="New step" placeholder="Add a step" enterKeyHint="done" maxLength={200} autoComplete="off"
            className="min-h-12 min-w-0 flex-1 bg-transparent pl-4 outline-none"
            value={text} onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" aria-label="Add step" disabled={!text.trim()} className="grid size-12 shrink-0 place-items-center text-brand-ink disabled:opacity-40">
            <Plus size={22} />
          </button>
        </form>
      </div>
    </section>
  );
}

const LINK = /(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)/i;

function withLinks(text: string): ReactNode[] {
  return text.split(LINK).map((part, i) => {
    if (i % 2 === 0) return part;
    // Punctuation after a link belongs to the sentence
    const link = part.replace(/[.,;:!?)\]]+$/, '');
    return (
      <span key={i}>
        <a href={/^http/i.test(link) ? link : `https://${link}`} target="_blank" rel="noreferrer" className="font-semibold text-brand-ink underline underline-offset-2">
          {link}
        </a>
        {part.slice(link.length)}
      </span>
    );
  });
}
