import { CircleAlert, CircleCheck, Clock, LayoutDashboard, Plus, Sparkles, type LucideIcon } from 'lucide-react';
import { useRef } from 'react';
import { cn } from '../lib/util';
import { counts } from '../services/stats';
import type { Filter } from '../services/task-groups';
import type { Assignment } from '../types';

interface Props {
  tasks: Assignment[];
  now: number;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  onAdd: () => void;
}

const CHIPS: [Filter, string][] = [
  ['all', 'All Tasks ✨'],
  ['today', 'Due Today ⏰'],
  ['pending', 'Pending 🎀'],
  ['done', 'Completed 💖'],
  ['overdue', 'Overdue 🚨'],
];

// The top of Today in the Classic look
export function Dashboard({ tasks, now, filter, onFilter, onAdd }: Props) {
  const { total, dueToday, overdue, done } = counts(tasks, now);
  const chips = useRef<HTMLDivElement>(null);
  // Shows those tasks and goes down to them, once the new list is on the page
  const jump = (id: Filter) => {
    onFilter(id);
    requestAnimationFrame(() => chips.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  const card = (id: Filter, title: string, value: number, icon: LucideIcon, color: string) => (
    <Stat title={title} value={value} icon={icon} color={color} active={filter === id} onClick={() => jump(id)} />
  );
  return (
    <>
      <div>
        <h1 className="text-3xl font-bold tracking-tight">My Dashboard 🎀</h1>
        <p className="mt-1.5 text-soft">
          Welcome back, cutie! You have {dueToday} {dueToday === 1 ? 'task' : 'tasks'} due today. You got this! ✨
        </p>
        <button onClick={onAdd} className="btn-main mt-4 w-full rounded-[2rem] py-3.5 text-lg"><Plus size={24} aria-hidden /> New Task</button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {card('all', 'Total Tasks', total, LayoutDashboard, 'bg-rose-400')}
        {card('today', 'Due Today', dueToday, Clock, 'bg-orange-400')}
        {card('overdue', 'Overdue', overdue, CircleAlert, 'bg-rose-600')}
        {card('done', 'Completed', done, CircleCheck, 'bg-emerald-400')}
      </div>
      <div ref={chips} role="group" aria-label="Show" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {CHIPS.map(([id, label]) => (
          <button
            key={id}
            aria-pressed={filter === id}
            onClick={() => onFilter(id)}
            className={cn(
              'min-h-12 shrink-0 rounded-2xl border-2 px-4 text-sm font-bold whitespace-nowrap',
              filter === id ? 'border-ink bg-ink text-white' : 'border-line bg-white text-soft'
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

interface StatProps {
  title: string;
  value: number;
  icon: LucideIcon;
  color: string;
  active: boolean;
  onClick: () => void;
}

function Stat({ title, value, icon: Icon, color, active, onClick }: StatProps) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn('min-w-0 rounded-3xl border bg-white/80 p-4 text-left shadow-sm', active ? 'border-rose-400 ring-2 ring-rose-100' : 'border-line')}
    >
      <span className="mb-3 flex items-center justify-between">
        <span className={cn('rounded-xl p-2.5 text-white shadow-sm', color)}><Icon size={20} aria-hidden /></span>
        {active && <Sparkles size={16} aria-hidden className="text-rose-400" />}
      </span>
      <span className="block text-xs font-bold uppercase tracking-wider text-soft">{title}</span>
      <span className="block text-3xl font-bold">{value}</span>
    </button>
  );
}
