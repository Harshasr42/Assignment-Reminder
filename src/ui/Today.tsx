import { ChevronDown, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { store, useUserData } from '../data/store';
import type { StoreState } from '../data/task-store';
import { afterFirstPaint } from '../lib/paint';
import { storage } from '../lib/storage';
import { useTheme } from '../lib/theme';
import { cn, useSettled } from '../lib/util';
import { STALE_DAYS } from '../services/reminder-plan';
import { dueInSentence, filterTasks, formatDue, GROUP_TITLES, groupTasks, timeLeft, type Filter, type GroupId } from '../services/task-groups';
import { nextClass } from '../services/timetable';
import { isDone, type Assignment } from '../types';
import { Dashboard } from './Dashboard';
import { Sheet } from './Sheet';
import { TaskCard } from './TaskCard';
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
  onDelete: (task: Assignment) => void;
  onAdd: () => void;
  onTimetable: () => void;
  onFinishAll: (tasks: Assignment[]) => void;
}

const OPEN: GroupId[] = ['overdue', 'today', 'tomorrow', 'week', 'later'];
const DONE_STEP = 30;
const FIRST_ROWS = 15;
const MORE_ROWS = 40;
const DAY = 86_400_000;
// Enough height below the dashboard to scroll down to even a short list
const ROOM = 'min-h-[calc(100dvh-var(--top)-var(--bottom)-18rem)]';

export function Today({ state, now, shown, onToggle, onOpen, onDelete, onAdd, onTimetable, onFinishAll }: Props) {
  const classic = useTheme() === 'classic';
  const [picked, setFilter] = useState<Filter>('all');
  const filter = classic ? picked : 'all';
  const [doneShown, setDoneShown] = useState(0);
  // A long list grows while scrolling, so the first screen doesn't wait for the rest
  const [limit, setLimit] = useState(FIRST_ROWS);
  const target = state.tasks.find((task) => task.id === shown?.id);

  useEffect(() => {
    if (!target) return; // it may still be on its way from the server
    if (isDone(target)) setDoneShown((n) => n || DONE_STEP);
    setLimit(Infinity);
    setFilter('all');
    const timer = setTimeout(() => {
      const row = document.getElementById(`task-${target.id}`);
      row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      row?.classList.add('highlight');
      setTimeout(() => row?.classList.remove('highlight'), 2500);
    }, 50);
    return () => clearTimeout(timer);
  }, [target?.id, shown?.at]);

  const groups = groupTasks(state.tasks, now);
  const openCount = state.tasks.length - groups.done.length;

  // Tasks from long ago would push today's off the first screen, so they have their own place
  const [tidyLater, setTidyLater] = useState(() => storage.get<number>(TIDY_LATER) ?? 0);
  const [oldShown, setOldShown] = useState(false);
  const old = groups.overdue.filter((task) => now - Date.parse(task.deadline) > STALE_DAYS * DAY);
  const tidying = old.length > 0 && now > tidyLater;
  if (!oldShown) groups.overdue = groups.overdue.slice(0, groups.overdue.length - old.length);

  let room = limit;
  const first = Object.fromEntries(
    OPEN.map((id) => {
      const tasks = groups[id].slice(0, room);
      room -= tasks.length;
      return [id, tasks];
    })
  ) as Record<GroupId, Assignment[]>;

  if (state.source === 'none') return <NotLoaded state={state} />;

  const list = { now, onToggle, onOpen, onDelete };
  const dashboard = classic && (
    <Dashboard
      tasks={state.tasks}
      now={now}
      filter={filter}
      onFilter={(next) => {
        setFilter(next);
        setLimit(FIRST_ROWS);
      }}
      onAdd={onAdd}
    />
  );
  if (filter !== 'all') {
    const found = filterTasks(state.tasks, filter, now);
    return (
      <div className="flex flex-col gap-6">
        {dashboard}
        <div className={ROOM}>
          {found.length ? <TaskList tasks={found.slice(0, limit)} {...list} /> : <p className="rounded-3xl bg-card px-6 py-10 text-center font-bold">Nothing here right now ✨</p>}
          {found.length > limit && <More onNear={() => setLimit((n) => n + MORE_ROWS)} />}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {dashboard}
      <div className={cn('flex flex-col gap-6', classic && ROOM)}>
        <NextClass now={now} onOpen={onTimetable} />
        <NextExam tasks={[...groups.today, ...groups.tomorrow, ...groups.week, ...groups.later]} now={now} onOpen={onOpen} />
        {tidying && (
          <TidyUp
            tasks={old}
            {...list}
            onFinishAll={onFinishAll}
            onLater={() => {
              const until = now + 7 * DAY;
              storage.set(TIDY_LATER, until);
              setTidyLater(until);
            }}
          />
        )}
        {openCount === 0 && (
          <div className="rounded-3xl bg-card px-6 py-10 text-center">
            <h2 className="text-xl font-bold">{state.tasks.length ? "You're all caught up" : 'Add your first task'}</h2>
            <p className="mx-auto mt-1 max-w-64 text-soft">
              {state.tasks.length ? 'Nothing is due. Enjoy the free time.' : "Write down what's due and when. Assignify will remind you in time."}
            </p>
            <button className="btn-main mt-5" onClick={() => onAdd()}><Plus size={20} aria-hidden /> New task</button>
          </div>
        )}
        {OPEN.map((id) => first[id].length > 0 && (
          <section key={id} aria-labelledby={`group-${id}`}>
            <h2 id={`group-${id}`} className={cn('mb-2 flex items-baseline gap-2 px-1 text-lg font-bold', id === 'overdue' && 'text-danger')}>
              {GROUP_TITLES[id]} <span className="text-base font-semibold text-soft">{groups[id].length}</span>
            </h2>
            <TaskList tasks={first[id]} timeOnly={id === 'today' || id === 'tomorrow'} {...list} />
          </section>
        ))}
        {room <= 0 && <More onNear={() => setLimit((n) => n + MORE_ROWS)} />}
        {old.length > 0 && !tidying && (
          <button className="btn -mt-3 self-start px-1 text-brand-ink" aria-expanded={oldShown} onClick={() => setOldShown(!oldShown)}>
            {oldShown ? 'Hide' : 'Show'} {old.length} from more than a month ago
          </button>
        )}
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
            {doneShown > 0 && <TaskList tasks={groups.done.slice(0, doneShown)} {...list} />}
            {doneShown > 0 && doneShown < groups.done.length && (
              <button className="btn mt-2 w-full text-brand-ink" onClick={() => setDoneShown(doneShown + DONE_STEP)}>Show more</button>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

// Asks for more rows before the end of the list comes into view
function More({ onNear }: { onNear: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && onNear(), { rootMargin: '1500px' });
    let active = true;
    afterFirstPaint().then(() => active && observer.observe(ref.current!));
    return () => {
      active = false;
      observer.disconnect();
    };
  });
  return <div ref={ref} className="h-px" />;
}

interface ListProps {
  tasks: Assignment[];
  now: number;
  timeOnly?: boolean;
  onToggle: (task: Assignment) => void;
  onOpen: (task: Assignment) => void;
  onDelete?: (task: Assignment) => void;
}

export function TaskList({ tasks, now, timeOnly, onToggle, onOpen, onDelete }: ListProps) {
  if (useTheme() === 'classic') {
    return (
      <ul className="flex flex-col gap-4">
        {tasks.map((task) => (
          <TaskCard key={task.id} task={task} now={now} onToggle={() => onToggle(task)} onOpen={() => onOpen(task)} onDelete={onDelete && (() => onDelete(task))} />
        ))}
      </ul>
    );
  }
  return (
    <ul className="overflow-hidden rounded-2xl bg-card">
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} now={now} timeOnly={timeOnly} onToggle={() => onToggle(task)} onOpen={() => onOpen(task)} />
      ))}
    </ul>
  );
}

function NextClass({ now, onOpen }: { now: number; onOpen: () => void }) {
  const { timetable } = useUserData();
  const next = nextClass(timetable, now);
  if (!next) return null;
  const start = next.start.getTime();
  return (
    <button onClick={onOpen} className="flex items-center gap-4 rounded-2xl bg-card p-3 pr-4 text-left active:bg-sunk/60">
      <span className="shrink-0 rounded-xl bg-sunk px-3 py-2.5 font-bold text-brand-ink">{timeLeft(start, now)}</span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-bold wrap-anywhere">{next.slot.subject}</span>
        <span className="block text-sm font-semibold text-soft wrap-anywhere">
          Class {dueInSentence(start, now).replace(/^today, /, 'at ')}{next.slot.room && `, ${next.slot.room}`}
        </span>
      </span>
    </button>
  );
}

function NextExam({ tasks, now, onOpen }: { tasks: Assignment[]; now: number; onOpen: (task: Assignment) => void }) {
  const exam = tasks.find((task) => task.kind === 'exam');
  if (!exam || Date.parse(exam.deadline) - now > 30 * DAY) return null;
  const time = Date.parse(exam.deadline);
  return (
    <button onClick={() => onOpen(exam)} className="flex items-center gap-4 rounded-2xl bg-card p-3 pr-4 text-left active:bg-sunk/60">
      <span className="shrink-0 rounded-xl bg-sunk px-3 py-2.5 font-bold text-brand-ink">{timeLeft(time, now)}</span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-bold wrap-anywhere">{exam.title}</span>
        <span className="block text-sm font-semibold text-soft">Exam, {formatDue(time, now)}</span>
      </span>
    </button>
  );
}

const TIDY_LATER = 'tidy-up-later';

// Tasks from long ago. They're never changed without asking.
function TidyUp({ tasks, onFinishAll, onLater, ...list }: ListProps & { onFinishAll: (tasks: Assignment[]) => void; onLater: () => void }) {
  const [reviewing, setReviewing] = useState(false);
  return (
    <>
      <section aria-labelledby="tidy-title" className="rounded-2xl bg-sunk p-4">
        <h2 id="tidy-title" className="font-bold">{tasks.length === 1 ? '1 task is' : `${tasks.length} tasks are`} more than a month late</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-main px-4 text-sm" onClick={() => onFinishAll(tasks)}>Mark {tasks.length === 1 ? 'it' : 'all'} done</button>
          <button className="btn bg-card px-4 text-sm text-brand-ink" onClick={() => setReviewing(true)}>Review</button>
          <button className="btn px-4 text-sm text-brand-ink" onClick={onLater}>Later</button>
        </div>
      </section>
      {reviewing && (
        <Sheet title="Old tasks" onClose={() => setReviewing(false)}>
          {() => (
            <div className="overflow-y-auto overscroll-contain px-5 pb-[calc(var(--bottom)+1.25rem)]">
              <p className="mb-3 text-soft">Tick off what's finished. Tap a task to change its date or delete it.</p>
              <TaskList tasks={tasks} {...list} />
            </div>
          )}
        </Sheet>
      )}
    </>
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
