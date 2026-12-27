import type { Assignment } from '../types';
import { onTimeRate, streak, weekStats } from '../services/stats';

export default function Progress({ tasks, now }: { tasks: Assignment[]; now: number }) {
  const week = weekStats(tasks, now);
  const rate = onTimeRate(tasks, now);
  const days = streak(tasks, now);
  return (
    <dl className="grid grid-cols-2 gap-3">
      <Figure name="Streak" value={days === 1 ? '1 day' : `${days} days`} />
      <Figure name="Done this week" value={String(week.done)} />
      <Figure name="On time" value={rate === null ? 'No data yet' : `${rate}%`} />
      <Figure name="Done in total" value={String(week.total)} />
    </dl>
  );
}

function Figure({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex flex-col-reverse rounded-2xl bg-card p-4">
      <dt className="text-sm font-semibold text-soft">{name}</dt>
      <dd className="text-2xl font-bold">{value}</dd>
    </div>
  );
}
