import { ChevronDown, Plus } from 'lucide-react';
import { startTransition, useEffect, useState } from 'react';
import type { StoreState } from '../data/task-store';
import { store } from '../data/store';
import { cn, useSettled } from '../lib/util';
import { GROUP_TITLES, groupTasks, type GroupId } from '../services/task-groups';
import { isDone, type Assignment } from '../types';
import { TaskRow } from './TaskRow';

// A task to bring into view and highlight, for example after tapping its reminder
export interface Shown {
  id: string;
  at: number;
}

interface Props {
  state: StoreState;
  now: number;
  shown: Shown | null;
  onToggle: (task: Assignment) => void;
  onOpen: (task: Assignment) => void;
  onAdd: () => void;
}

const OPEN: GroupId[] = ['overdue', 'today', 'tomorrow', 'week', 'later'];
const DONE_STEP = 30;
const FIRST_ROWS = 15;

export function Today({ state, now, shown, onToggle, onOpen, onAdd }: Props) {
  const [doneShown, setDoneShown] = useState(0);
  // A long list is drawn in two steps, so the first screen doesn't wait for the rest
  const [all, setAll] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => startTransition(() => setAll(true)), 300);
    return () => clearTimeout(timer);
  }, []);
  const target = state.tasks.find((task) => task.id === shown?.id);

  useEffect(() => {
    if (!target) return; // it may still be on its way from the server
    if (isDone(target)) setDoneShown((n) => n || DONE_STEP);
    const timer = setTimeout(() => {
      const row = document.getElementById(`task-${target.id}`);
      row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      row?.classList.add('highlight');
      setTimeout(() => row?.classList.remove('highlight'), 2500);
    }, 50);
    return () => clearTimeout(timer);
  }, [target?.id, shown?.at, all]);

  const groups = groupTasks(state.tasks, now);
  const openCount = state.tasks.length - groups.done.length;

  let room = all ? Infinity : FIRST_ROWS;
  const first = Object.fromEntries(
    OPEN.map((id) => {
      const tasks = groups[id].slice(0, room);
      room -= tasks.length;
      return [id, tasks];
    })
  ) as Record<GroupId, Assignment[]>;

  const rows = (tasks: Assignment[], timeOnly: boolean) => (
    <ul className="overflow-hidden rounded-2xl bg-card">
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} now={now} timeOnly={timeOnly} onToggle={() => onToggle(task)} onOpen={() => onOpen(task)} />
      ))}
    </ul>
  );

  if (state.source === 'none') return <NotLoaded state={state} />;

  return (
    <div className="flex flex-col gap-6">
      {openCount === 0 && (
        <div className="rounded-3xl bg-card px-6 py-10 text-center">
          <h2 className="text-xl font-bold">{state.tasks.length ? "You're all caught up" : 'Add your first task'}</h2>
          <p className="mx-auto mt-1 max-w-64 text-soft">
            {state.tasks.length ? 'Nothing is due. Enjoy the free time.' : "Write down what's due and when. Assignify will remind you in time."}
          </p>
          <button className="btn-main mt-5" onClick={onAdd}><Plus size={20} aria-hidden /> New task</button>
        </div>
      )}
      {OPEN.map((id) => first[id].length > 0 && (
        <section key={id} aria-labelledby={`group-${id}`}>
          <h2 id={`group-${id}`} className={cn('mb-2 flex items-baseline gap-2 px-1 text-lg font-bold', id === 'overdue' && 'text-danger')}>
            {GROUP_TITLES[id]} <span className="text-base font-semibold text-soft">{groups[id].length}</span>
          </h2>
          {rows(first[id], id === 'today' || id === 'tomorrow')}
        </section>
      ))}
      {groups.done.length > 0 && (
        <section aria-labelledby="group-done">
          <h2>
            <button
              id="group-done"
              aria-expanded={doneShown > 0}
              onClick={() => setDoneShown(doneShown ? 0 : DONE_STEP)}
              className="flex min-h-12 w-full items-center gap-2 px-1 text-left text-lg font-bold"
            >
              Done <span className="text-base font-semibold text-soft">{groups.done.length}</span>
              <ChevronDown size={20} aria-hidden className={cn('ml-auto text-soft transition-transform duration-200', doneShown > 0 && 'rotate-180')} />
            </button>
          </h2>
          {doneShown > 0 && rows(groups.done.slice(0, doneShown), false)}
          {doneShown > 0 && doneShown < groups.done.length && (
            <button className="btn mt-2 w-full text-brand-ink" onClick={() => setDoneShown(doneShown + DONE_STEP)}>Show more</button>
          )}
        </section>
      )}
    </div>
  );
}

// Nothing saved here yet and no answer from the server, so don't claim the list is empty
function NotLoaded({ state }: { state: StoreState }) {
  const slow = useSettled(!state.error, 8000);
  if (state.error) return null; // the notice above explains it
  return (
    <div className="px-6 py-16 text-center" role="status">
      <h2 className="text-xl font-bold">{slow ? "Can't reach the server yet" : 'Getting your tasks'}</h2>
      {slow && (
        <>
          <p className="mx-auto mt-1 max-w-64 text-soft">Your tasks will appear when the connection is back. You can already add new ones.</p>
          <button className="btn-quiet mt-5" onClick={() => store.reconnect()}>Try again</button>
        </>
      )}
    </div>
  );
}
