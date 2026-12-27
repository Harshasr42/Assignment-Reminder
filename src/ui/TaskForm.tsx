import { addDays, format } from 'date-fns';
import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Patch } from '../data/task-store';
import { storage } from '../lib/storage';
import { cn } from '../lib/util';
import type { Assignment, Priority } from '../types';
import { Confirm } from './Confirm';
import { Sheet } from './Sheet';

export interface FormValues {
  title: string;
  subject: string;
  priority: Priority;
  date: string; // yyyy-MM-dd
  time: string; // HH:mm
  description: string;
}

// Text being typed, kept in case Android closes the app while the user is copying
// details from somewhere else
export interface Draft {
  taskId: string | null;
  start: FormValues; // before typing, so saving still sends only what was changed
  values: FormValues;
}

const DRAFT = 'draft';
export const savedDraft = () => storage.get<Draft>(DRAFT);

export function newTaskValues(date = format(addDays(new Date(), 1), 'yyyy-MM-dd')): FormValues {
  return { title: '', subject: '', priority: 'Medium', date, time: '23:59', description: '' };
}

export function taskValues(task: Assignment): FormValues {
  const { title, subject, priority, description } = task;
  const deadline = new Date(task.deadline);
  return { title, subject, priority, date: format(deadline, 'yyyy-MM-dd'), time: format(deadline, 'HH:mm'), description };
}

function toFields(values: FormValues) {
  return {
    title: values.title.trim(),
    subject: values.subject.trim(),
    priority: values.priority,
    deadline: new Date(`${values.date}T${values.time}`).toISOString(),
    description: values.description.trim(),
  };
}

export type TaskFields = ReturnType<typeof toFields>;

interface Props {
  task?: Assignment; // the task being edited
  start: FormValues; // read once, so live updates can't replace what is being typed
  draft?: FormValues;
  subjects: string[];
  onCreate: (fields: TaskFields) => void;
  onEdit: (patch: Patch) => void;
  onDelete: () => void;
  onClose: () => void;
}

const PRIORITIES: Priority[] = ['Low', 'Medium', 'High'];

export function TaskForm({ task, start: initial, draft, subjects, onCreate, onEdit, onDelete, onClose }: Props) {
  const [start] = useState(initial);
  const [values, setValues] = useState(draft ?? initial);
  const [asking, setAsking] = useState(false);
  const saved = useRef(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(start);
  const set = (change: Partial<FormValues>) => setValues((v) => ({ ...v, ...change }));

  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => {
      if (!saved.current) storage.set(DRAFT, { taskId: task?.id ?? null, start, values } satisfies Draft);
    }, 300);
    return () => clearTimeout(timer);
  }, [values]);

  const clearDraft = () => {
    saved.current = true;
    storage.set(DRAFT, null);
  };

  const today = new Date();
  const days = [
    ['Today', today],
    ['Tomorrow', addDays(today, 1)],
    [format(addDays(today, 2), 'EEEE'), addDays(today, 2)],
    ['In a week', addDays(today, 7)],
  ].map(([label, day]) => [label as string, format(day as Date, 'yyyy-MM-dd')]);
  const past = values.date && values.time && new Date(`${values.date}T${values.time}`) < today;

  return (
    <Sheet
      title={task ? 'Edit task' : 'New task'}
      onClose={() => {
        clearDraft();
        onClose();
      }}
      onLeave={() => {
        if (dirty) setAsking(true);
        return !dirty;
      }}
    >
      {(close) => (
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            const fields = toFields(values);
            if (!fields.title) return;
            clearDraft();
            if (task) {
              // Only what changed, so an edit from another device to something else survives
              const before = toFields(start);
              const patch = Object.fromEntries(
                Object.entries(fields).filter(([key, value]) => value !== before[key as keyof TaskFields])
              );
              if (Object.keys(patch).length) onEdit(patch);
            } else {
              onCreate(fields);
            }
            close();
          }}
        >
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-5 pt-1">
            <label className="font-semibold">
              Task
              <input
                className="field mt-1.5" name="title" required maxLength={200} data-autofocus={task ? undefined : ''} autoComplete="off"
                enterKeyHint="done" placeholder="Maths worksheet 4"
                value={values.title} onChange={(e) => set({ title: e.target.value })}
              />
            </label>

            <fieldset>
              <legend className="font-semibold">Due</legend>
              <div className="mt-1.5 grid grid-cols-[3fr_2fr] gap-2">
                <input className="field" type="date" name="date" aria-label="Due date" required value={values.date} onChange={(e) => set({ date: e.target.value })} />
                <input className="field" type="time" name="time" aria-label="Due time" required value={values.time} onChange={(e) => set({ time: e.target.value })} />
              </div>
              <div className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
                {days.map(([label, date]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={values.date === date}
                    onClick={() => set({ date })}
                    className={cn('btn min-h-12 shrink-0 rounded-full px-4 text-sm', values.date === date ? 'bg-brand text-on-brand' : 'bg-sunk text-brand-ink')}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {past && <p className="mt-2 text-sm font-semibold text-warn">This time has already passed, so there won't be any reminders.</p>}
            </fieldset>

            <label className="font-semibold">
              Subject
              <input
                className="field mt-1.5" name="subject" maxLength={80} list="subjects" autoComplete="off" placeholder="Maths"
                value={values.subject} onChange={(e) => set({ subject: e.target.value })}
              />
              <datalist id="subjects">
                {subjects.map((subject) => <option key={subject} value={subject} />)}
              </datalist>
            </label>

            <fieldset>
              <legend className="font-semibold">Priority</legend>
              <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-2xl bg-sunk p-1">
                {PRIORITIES.map((priority) => (
                  <label
                    key={priority}
                    className={cn(
                      'grid min-h-12 cursor-pointer place-items-center rounded-xl font-semibold text-soft has-focus-visible:outline-3 has-focus-visible:outline-brand',
                      values.priority === priority && 'bg-card text-ink shadow-sm'
                    )}
                  >
                    <input
                      type="radio" name="priority" className="sr-only" value={priority}
                      checked={values.priority === priority} onChange={() => set({ priority })}
                    />
                    {priority}
                  </label>
                ))}
              </div>
            </fieldset>

            <label className="font-semibold">
              Notes
              <textarea
                className="field mt-1.5 max-h-60 resize-none [field-sizing:content]" name="notes" rows={3} placeholder="Pages, links or anything to remember"
                value={values.description} onChange={(e) => set({ description: e.target.value })}
              />
            </label>

            {task && (
              <button
                type="button"
                className="btn self-start px-0 text-danger"
                onClick={() => {
                  close();
                  onDelete();
                }}
              >
                <Trash2 size={20} aria-hidden /> Delete task
              </button>
            )}
          </div>
          <div className="border-t border-line px-5 pb-[calc(var(--bottom)+0.75rem)] pt-3">
            <button type="submit" className="btn-main w-full">{task ? 'Save changes' : 'Add task'}</button>
          </div>
          {asking && (
            <Confirm
              title="Discard your changes?"
              text="What you typed here hasn't been saved."
              action="Discard"
              danger
              onAction={close}
              onClose={() => setAsking(false)}
            />
          )}
        </form>
      )}
    </Sheet>
  );
}
