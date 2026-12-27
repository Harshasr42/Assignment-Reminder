import { format, isSameDay } from 'date-fns';
import { Check, Flame, Trophy } from 'lucide-react';
import { useUserData } from '../data/store';
import { cn } from '../lib/util';
import { BADGES } from '../services/badges';
import { focusTime } from '../services/focus';
import { onTimeRate, streak, weekDays, weekStats } from '../services/stats';
import type { Assignment } from '../types';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function Progress({ tasks, now }: { tasks: Assignment[]; now: number }) {
  const { badges } = useUserData();
  const days = streak(tasks, now);
  const week = weekStats(tasks, now);
  const rate = onTimeRate(tasks, now);

  return (
    <div className="flex flex-col gap-7">
      <section aria-labelledby="streak-title" className="rounded-3xl bg-card p-5">
        <h2 id="streak-title" className="flex items-center gap-3 text-2xl font-bold tracking-tight">
          <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', days ? 'bg-brand text-on-brand' : 'bg-sunk text-soft')}>
            <Flame size={26} aria-hidden />
          </span>
          {days ? `${days} day streak` : 'No streak yet'}
        </h2>
        <p className="mt-3 text-soft">
          {days
            ? 'Days with something finished since your last missed deadline. Free days never end it.'
            : 'Finish something today to start one. Only a missed deadline ends it, never a free day.'}
        </p>
        <ol className="mt-5 grid grid-cols-7 text-center" aria-label="This week">
          {weekDays(tasks, now).map(({ date, done }) => {
            const today = isSameDay(date, now);
            return (
              <li key={date.getTime()} aria-label={`${format(date, 'EEEE')}: ${plural(done, 'task')} done`} className="flex flex-col items-center gap-1.5">
                <span aria-hidden className={cn('tab-label font-semibold', today ? 'text-brand-ink' : 'text-soft')}>{format(date, 'EEE')}</span>
                <span
                  aria-hidden
                  className={cn(
                    'grid size-9 place-items-center rounded-full text-sm font-bold',
                    done ? 'bg-brand text-on-brand' : 'bg-sunk',
                    today && !done && 'ring-2 ring-brand ring-inset'
                  )}
                >
                  {done > 1 ? done : done === 1 ? <Check size={18} strokeWidth={3} /> : ''}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <ul className="flex flex-col gap-2 px-1 text-lg">
        <li><b>{plural(week.done, 'task')}</b> done this week{week.done > 0 && `, ${week.onTime === week.done ? 'all' : week.onTime} on time`}</li>
        {rate !== null && <li><b>{rate}%</b> of your deadlines met so far</li>}
        <li><b>{plural(week.total, 'task')}</b> done in total</li>
        {week.focus > 0 && <li><b>{focusTime(week.focus)}</b> of focus time</li>}
      </ul>

      <section aria-labelledby="badges-title">
        <h2 id="badges-title" className="mb-3 px-1 text-lg font-bold">Badges</h2>
        <ul className="grid grid-cols-3 gap-x-2 gap-y-5">
          {BADGES.map(({ id, of, need, name }) => {
            const earned = badges?.[id];
            const have = of === 'tasks' ? week.total : days;
            return (
              <li key={id} className="flex flex-col items-center text-center">
                <span className={cn('grid size-16 place-items-center rounded-full', earned ? 'bg-brand text-on-brand' : 'border-2 border-dashed border-line text-soft')}>
                  {of === 'tasks' ? <Trophy size={26} aria-hidden /> : <Flame size={26} aria-hidden />}
                </span>
                <span className="mt-2 text-sm font-bold leading-tight">{name}</span>
                <span className="text-sm text-soft">{earned ? format(new Date(earned), 'd MMM yyyy') : `${Math.min(have, need)} of ${need}`}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
