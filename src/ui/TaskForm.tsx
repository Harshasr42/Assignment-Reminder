import { addDays, format } from 'date-fns';
import { ChevronDown, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { useUserData } from '../data/store';
import type { NewTask, Patch } from '../data/task-store';
import { cn, newId } from '../lib/util';
import { defaultStyle, reminderTimes } from '../services/reminder-plan';
import { dueInSentence } from '../services/task-groups';
import type { Assignment } from '../types';
import { Confirm } from './Confirm';
import { deadlineOf, saveDraft, toFields, toPatch, withQuickAdd, type Draft, type FormValues } from './form-values';
import { Sheet } from './Sheet';

interface Props {
  task?: Assignment; // the task being edited
  start: FormValues; // read once, so live updates can't replace what is being typed
  draft?: Pick<Draft, 'values' | 'touched'>;
  extra?: { text: string; at: number } | null; // shared from another app while the form is open
  subjects: string[];
  onCreate: (task: NewTask) => void;
  onEdit: (patch: Patch) => void;
  onDelete: () => void;
  onClose: () => void;
}

const STYLE_NAMES = { light: 'Light', standard: 'Standard', strong: 'Strong' };
const CUSTOM: [number, string][] = [
  [10080, '1 week'], [4320, '3 days'], [2880, '2 days'], [1440, '1 day'], [360, '6 hours'], [180, '3 hours'],
  [120, '2 hours'], [60, '1 hour'], [30, '30 minutes'], [15, '15 minutes'], [0, 'At the deadline'],
];

export function TaskForm({ task, start: initial, draft, extra, subjects, onCreate, onEdit, onDelete, onClose }: Props) {
  const [start] = useState(initial);
  const [id] = useState(() => task?.id ?? newId());
  const [typed, setTyped] = useState(draft?.values ?? initial);
  const [touched, setTouched] = useState(() => new Set(draft?.touched));
  const [literal, setLiteral] = useState(false); // keep the title exactly as typed
  const [asking, setAsking] = useState(false);
  const saved = useRef(false);
  const { settings } = useUserData();

  const readsText = !task && !literal;
  const values = useMemo(
    () => (readsText ? withQuickAdd(typed, touched, subjects, new Date()) : typed),
    [typed, touched, subjects, readsText]
  );
  const dirty = JSON.stringify(typed) !== JSON.stringify(start);

  const type = (change: Partial<FormValues>) => setTyped((v) => ({ ...v, ...change }));
  const set = (change: Partial<FormValues>) => {
    type(change);
    setTouched((old) => new Set([...old, ...(Object.keys(change) as (keyof FormValues)[])]));
  };

  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => {
      if (!saved.current) saveDraft({ taskId: task?.id ?? null, start, values: typed, touched: [...touched] });
    }, 300);
    return () => clearTimeout(timer);
  }, [typed, touched]);

  useEffect(() => {
    if (extra) type({ description: [typed.description, extra.text].filter(Boolean).join('\n\n') });
  }, [extra?.at]);

  const clearDraft = () => {
    saved.current = true;
    saveDraft(null);
  };

  const submit = () => {
    if (!values.title.trim() || !values.date || !values.time) return false;
    clearDraft();
    if (task) {
      const patch = toPatch(start, values, task);
      if (Object.keys(patch).length) onEdit(patch);
    } else {
      onCreate({ id, status: 'Pending', ...toFields(values, id) });
    }
    return true;
  };

  const now = new Date();
  const deadline = deadlineOf(values);
  const valid = !Number.isNaN(deadline.getTime());
  const days = [
    ['Today', now],
    ['Tomorrow', addDays(now, 1)],
    [format(addDays(now, 2), 'EEEE'), addDays(now, 2)],
    ['In a week', addDays(now, 7)],
  ].map(([label, day]) => [label as string, format(day as Date, 'yyyy-MM-dd')]);
  const automatic = STYLE_NAMES[defaultStyle(values)];

  const reminderNote = () => {
    if (!valid) return '';
    if (deadline < now) return "This time has already passed, so there won't be any reminders.";
    const fields = toFields(values, id);
    const times = reminderTimes({ ...fields, id, status: 'Pending', user_id: '', created_at: '', updated_at: now.toISOString() }, settings, now);
    if (!times.length) return 'No reminder is left before this time.';
    return `${times.length === 1 ? '1 reminder' : `${times.length} reminders`}, first ${dueInSentence(times[0].getTime(), now.getTime())}.`;
  };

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
          onSubmit={(event) => {
            event.preventDefault();
            if (submit()) close();
          }}
        >
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-5 pt-1">
            <div>
              <label className="font-semibold">
                Task
                <input
                  className="field mt-1.5" name="title" required maxLength={200} data-autofocus={task ? undefined : ''} autoComplete="off"
                  enterKeyHint="done" placeholder={task ? '' : 'DSA record friday 5pm'}
                  value={typed.title} onChange={(e) => type({ title: e.target.value })}
                />
              </label>
              {readsText && values.title !== typed.title.trim() && (
                <p className="mt-1 flex items-center justify-between gap-3 pl-1 text-sm text-soft">
                  <span className="min-w-0 wrap-anywhere">Saved as <b className="text-ink">{values.title}</b></span>
                  <button type="button" className="min-h-12 shrink-0 font-bold text-brand-ink" onClick={() => setLiteral(true)}>Keep as typed</button>
                </p>
              )}
            </div>

            <fieldset>
              <legend className="font-semibold">Due</legend>
              <div className="field-pair mt-1.5">
                <input className="field" type="date" name="date" aria-label="Due date" required value={values.date} onChange={(e) => set({ date: e.target.value })} />
                <input className="field" type="time" name="time" aria-label="Due time" required value={values.time} onChange={(e) => set({ time: e.target.value })} />
              </div>
              <div className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
                {days.map(([label, date]) => (
                  <Chip key={label} on={values.date === date} onClick={() => set({ date })}>{label}</Chip>
                ))}
              </div>
            </fieldset>

            <Choice
              name="kind" label="Type" value={values.kind} onChange={(kind) => set({ kind })}
              options={[['assignment', 'Assignment'], ['exam', 'Exam']]}
            />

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

            <Choice
              name="priority" label="Priority" value={values.priority} onChange={(priority) => set({ priority })}
              options={[['Low', 'Low'], ['Medium', 'Medium'], ['High', 'High']]}
            />

            <div>
              <Select label="Reminders" name="reminders" value={values.reminders} onChange={(e) => set({ reminders: e.target.value as FormValues['reminders'] })}>
                <option value="auto">Automatic ({automatic})</option>
                <option value="light">Light: 1 day and 2 hours before</option>
                <option value="standard">Standard: from 3 days before</option>
                <option value="strong">Strong: from 1 week before</option>
                <option value="custom">Choose the times</option>
              </Select>
              {values.reminders === 'custom' && (
                <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Reminder times">
                  {CUSTOM.map(([minutes, label]) => {
                    const on = values.custom.includes(minutes);
                    return (
                      <Chip key={minutes} on={on} onClick={() => set({ custom: on ? values.custom.filter((m) => m !== minutes) : [...values.custom, minutes] })}>
                        {label}
                      </Chip>
                    );
                  })}
                </div>
              )}
              <p className="mt-2 pl-1 text-sm text-soft" aria-live="polite">{reminderNote()}</p>
            </div>

            <div>
              <Select label="Repeat" name="repeat" value={values.repeat} onChange={(e) => set({ repeat: e.target.value as FormValues['repeat'] })}>
                <option value="none">Doesn't repeat</option>
                <option value="day">Every day</option>
                <option value="week">Every week</option>
                <option value="month">Every month</option>
              </Select>
              {values.repeat !== 'none' && (
                <label className="mt-3 block font-semibold">
                  Last day (optional)
                  <input className="field mt-1.5" type="date" name="until" min={values.date} value={values.until} onChange={(e) => set({ until: e.target.value })} />
                </label>
              )}
            </div>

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
                  clearDraft();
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

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn('btn shrink-0 rounded-full px-4 text-sm', on ? 'bg-brand text-on-brand' : 'bg-sunk text-brand-ink')}
    >
      {children}
    </button>
  );
}

interface ChoiceProps<T extends string> {
  name: string;
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}

function Choice<T extends string>({ name, label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <fieldset>
      <legend className="font-semibold">{label}</legend>
      <div className="mt-1.5 grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-sunk p-1">
        {options.map(([option, text]) => (
          <label
            key={option}
            className={cn(
              'grid min-h-12 cursor-pointer place-items-center rounded-xl font-semibold text-soft has-focus-visible:outline-3 has-focus-visible:outline-brand',
              value === option && 'bg-card text-ink shadow-sm'
            )}
          >
            <input type="radio" name={name} className="sr-only" value={option} checked={value === option} onChange={() => onChange(option)} />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Select({ label, children, ...props }: { label: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className="block font-semibold">
      {label}
      <span className="relative mt-1.5 block">
        <select className="field appearance-none pr-11" {...props}>{children}</select>
        <ChevronDown size={20} aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-soft" />
      </span>
    </label>
  );
}
