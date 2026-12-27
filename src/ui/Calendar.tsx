import { addMonths, eachDayOfInterval, endOfMonth, format, isSameDay, isSameMonth, startOfMonth } from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cn } from '../lib/util';
import { formatDay } from '../services/task-groups';
import { isDone, isOverdue, type Assignment } from '../types';
import { TaskRow } from './TaskRow';

interface Props {
  tasks: Assignment[];
  now: number;
  onToggle: (task: Assignment) => void;
  onOpen: (task: Assignment) => void;
  onAdd: (date: string) => void;
}

const key = (day: Date | number) => format(day, 'yyyy-MM-dd');
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Calendar({ tasks, now, onToggle, onOpen, onAdd }: Props) {
  const [month, setMonth] = useState(() => startOfMonth(now));
  const [selected, setSelected] = useState(() => new Date(now));

  const byDay = useMemo(() => {
    const map = new Map<string, Assignment[]>();
    for (const task of tasks) {
      const day = key(Date.parse(task.deadline));
      map.set(day, [...(map.get(day) ?? []), task]);
    }
    for (const list of map.values()) list.sort((a, b) => Date.parse(a.deadline) - Date.parse(b.deadline));
    return map;
  }, [tasks]);

  const go = (months: number) => {
    const next = addMonths(month, months);
    setMonth(next);
    setSelected(isSameMonth(now, next) ? new Date(now) : next);
  };

  const days = eachDayOfInterval({ start: month, end: endOfMonth(month) });
  const blanks = (month.getDay() + 6) % 7; // weeks start on Monday
  const shown = byDay.get(key(selected)) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Month" className="rounded-3xl bg-card p-3">
        <div className="flex items-center justify-between">
          <button aria-label="Previous month" onClick={() => go(-1)} className="grid size-12 place-items-center rounded-full text-brand-ink active:bg-sunk">
            <ChevronLeft size={24} />
          </button>
          <h2 className="text-lg font-bold" aria-live="polite">{format(month, 'MMMM yyyy')}</h2>
          <button aria-label="Next month" onClick={() => go(1)} className="grid size-12 place-items-center rounded-full text-brand-ink active:bg-sunk">
            <ChevronRight size={24} />
          </button>
        </div>
        <div className="mt-1 grid grid-cols-7 text-center text-xs font-semibold text-soft" aria-hidden>
          {WEEKDAYS.map((day) => <span key={day} className="py-1">{day}</span>)}
        </div>
        <div className="grid grid-cols-7">
          {Array.from({ length: blanks }, (_, i) => <span key={i} />)}
          {days.map((day) => {
            const list = byDay.get(key(day)) ?? [];
            const open = list.filter((task) => !isDone(task));
            const isSelected = isSameDay(day, selected);
            const isToday = isSameDay(day, now);
            const late = open.some((task) => isOverdue(task, now));
            return (
              <button
                key={day.getDate()}
                aria-pressed={isSelected}
                aria-current={isToday ? 'date' : undefined}
                aria-label={`${format(day, 'EEEE d MMMM')}, ${open.length ? `${open.length} to do` : list.length ? 'all done' : 'nothing due'}`}
                onClick={() => setSelected(day)}
                className="group grid min-h-12 place-items-center"
              >
                <span
                  className={cn(
                    'flex size-11 flex-col items-center justify-center rounded-full leading-none group-active:bg-sunk',
                    isToday && 'font-bold text-brand-ink ring-2 ring-brand ring-inset',
                    isSelected && 'bg-brand font-bold text-on-brand group-active:bg-brand'
                  )}
                >
                  {day.getDate()}
                  <span
                    className={cn(
                      'mt-1 h-1.5 rounded-full',
                      open.length > 1 ? 'w-3.5' : 'w-1.5',
                      isSelected ? (list.length ? 'bg-on-brand' : '') : late ? 'bg-danger' : open.length ? 'bg-brand' : list.length ? 'bg-good' : ''
                    )}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="day-title">
        <div className="mb-2 flex items-center justify-between gap-3 pl-1">
          <h2 id="day-title" className="text-lg font-bold">{formatDay(selected.getTime(), now)}</h2>
          <button className="btn text-brand-ink" onClick={() => onAdd(key(selected))}>
            <Plus size={20} aria-hidden /> Add task
          </button>
        </div>
        {shown.length ? (
          <ul className="overflow-hidden rounded-2xl bg-card">
            {shown.map((task) => (
              <TaskRow key={task.id} task={task} now={now} timeOnly onToggle={() => onToggle(task)} onOpen={() => onOpen(task)} />
            ))}
          </ul>
        ) : (
          <p className="px-1 text-soft">Nothing due this day.</p>
        )}
      </section>
    </div>
  );
}
