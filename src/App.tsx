/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { format } from 'date-fns';
import { CalendarDays, ChartNoAxesColumn, ListChecks, Plus, Search, Settings2, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { Account } from './data/firebase';
import { logOut, useSession } from './data/session';
import { store, userStore, useTasks } from './data/store';
import { useBack } from './lib/back';
import { native } from './lib/native';
import { storage } from './lib/storage';
import { cn, useNow, useSettled } from './lib/util';
import { complete, completeAll, continueSeries, findOrCreate, remove, reopen, skip } from './services/actions';
import { newBadges } from './services/badges';
import { counts, streak, weekStats } from './services/stats';
import { searchTasks } from './services/task-groups';
import { isDone, type Assignment } from './types';
import { Celebration } from './ui/Celebration';
import { Confirm } from './ui/Confirm';
import { ErrorBoundary, SKIP_DRAFT } from './ui/ErrorBoundary';
import { newTaskValues, savedDraft, sharedValues, taskValues, type Draft, type FormValues } from './ui/form-values';
import { FocusBar } from './ui/FocusBar';
import { Notices } from './ui/Notices';
import { ReminderCheck } from './ui/ReminderCheck';
import { SignIn } from './ui/SignIn';
import { TaskForm } from './ui/TaskForm';
import { TaskView } from './ui/TaskView';
import { Toast, type ToastMessage } from './ui/Toast';
import { TaskList, Today, type Shown } from './ui/Today';
import { useReminderStatus } from './ui/useReminderStatus';

const loadScreens = {
  calendar: () => import('./ui/Calendar'),
  progress: () => import('./ui/Progress'),
  settings: () => import('./ui/Settings'),
  timetable: () => import('./ui/Timetable'),
  attendance: () => import('./ui/Attendance'),
};
const Calendar = lazy(loadScreens.calendar);
const Progress = lazy(loadScreens.progress);
const Settings = lazy(loadScreens.settings);
const Timetable = lazy(loadScreens.timetable);
const Attendance = lazy(loadScreens.attendance);

export default function App() {
  const { account, ended, failed } = useSession();
  if (account === undefined) return <Opening failed={failed} />;
  if (!account) return <SignIn ended={ended} />;
  return <Main key={account.uid} account={account} />;
}

function Opening({ failed }: { failed: boolean }) {
  const slow = useSettled(true, 8000);
  return (
    <div className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
      <p role="status" className="text-lg font-semibold">Opening Assignify</p>
      {(slow || failed) && (
        <>
          <p className="max-w-xs text-soft">Signing you in is taking longer than usual. Check your internet connection.</p>
          <button className="btn-main" onClick={() => window.location.reload()}>Try again</button>
        </>
      )}
    </div>
  );
}

type Tab = 'today' | 'calendar' | 'progress' | 'settings';
interface OpenForm {
  task?: Assignment;
  start: FormValues;
  draft?: Pick<Draft, 'values' | 'touched'>;
}

function reopenDraft(): OpenForm | null {
  if (storage.get(SKIP_DRAFT)) {
    storage.set(SKIP_DRAFT, null);
    return null;
  }
  const draft = savedDraft();
  if (!draft) return null;
  const task = draft.taskId ? store.get(draft.taskId) : undefined;
  return { task, start: draft.start, draft };
}

function Main({ account }: { account: Account }) {
  const state = useTasks();
  const now = useNow();
  const [tab, setTab] = useState<Tab>('today');
  const [query, setQuery] = useState<string | null>(null); // null while not searching
  const [form, setForm] = useState<OpenForm | null>(reopenDraft);
  const [viewing, setViewing] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]); // the first one is showing
  const [leaving, setLeaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [deleting, setDeleting] = useState<Assignment | null>(null); // a repeating task
  const [shown, setShown] = useState<Shown | null>(null);
  const [shared, setShared] = useState<{ text: string; at: number } | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const [planningWeek, setPlanningWeek] = useState(false);
  const [countingClasses, setCountingClasses] = useState(false);
  const reminders = useReminderStatus();

  const go = (next: Tab) => {
    setTab(next);
    setQuery(null);
    window.scrollTo(0, 0);
  };
  useBack(() => go('today'), tab !== 'today');
  useBack(() => setQuery(null), query !== null);

  useEffect(() => {
    // The other screens load once this one is up, so switching to them is instant
    const timer = setTimeout(() => Object.values(loadScreens).forEach((load) => load().catch(() => {})), 1500);
    return () => clearTimeout(timer);
  }, []);

  // From a notification, a shortcut on the app icon, or text shared by another app
  useEffect(() => {
    const listener = native?.addListener('open', ({ screen, id, text }) => {
      if (text) {
        setShared({ text, at: Date.now() });
      } else if (screen === 'new') {
        setForm((open) => open ?? { start: newTaskValues() });
      } else if (screen === 'progress') {
        setViewing(null);
        go('progress');
      } else {
        go('today');
        const task = id ? findOrCreate(id) : undefined;
        setShown(id ? { id, at: Date.now() } : null);
        setViewing(task?.id ?? null);
      }
    });
    return () => {
      listener?.then((handle) => handle.remove());
    };
  }, []);

  useEffect(() => {
    // Into the notes of a form that is already open, or else into a new one
    if (shared && !form) {
      setForm({ start: newTaskValues(), draft: { values: sharedValues(shared.text), touched: ['date', 'time', 'priority', 'kind'] } });
      setShared(null);
    }
  }, [shared]);

  useEffect(() => {
    continueSeries(now);
  }, [now, state.source, state.offline]);

  useEffect(() => {
    if (state.source === 'none') return;
    const { badges } = userStore.getState();
    const earned = newBadges(badges ?? {}, weekStats(state.tasks, Date.now()).total, streak(state.tasks, Date.now()));
    if (!earned.length && badges) return;
    const today = new Date().toISOString();
    userStore.update({ badges: { ...badges, ...Object.fromEntries(earned.map(({ id }) => [id, today])) } });
    // What was done before badges existed is no news
    if (badges) tell(`New badge: ${earned[earned.length - 1].name}`);
  }, [state.tasks, state.source]);

  const subjects = useMemo(
    () => [...new Set(state.tasks.map((task) => task.subject).filter(Boolean))].sort(),
    [state.tasks]
  );
  const viewed = viewing ? state.tasks.find((task) => task.id === viewing) : undefined;

  // The latest thing the user did takes the place of the one before. News waits its turn,
  // so it never covers an Undo.
  const say = (text: string, undo: () => void) =>
    setToasts((list) => [{ id: Date.now(), text, undo }, ...list.filter((toast) => !toast.undo)]);
  const tell = (text: string) => setToasts((list) => [...list, { id: Date.now(), text }]);

  const toggle = (task: Assignment) => {
    if (isDone(task)) return reopen(task);
    const before = counts(state.tasks, now).dueToday;
    const undo = complete(task);
    const finished = before > 0 && counts(store.getState().tasks, now).dueToday === 0;
    if (finished) setCelebrating(true);
    feel(finished);
    say(finished ? 'Everything due today is done' : 'Marked done', undo);
  };
  const finishAll = (tasks: Assignment[]) => say(`${tasks.length} marked done`, completeAll(tasks));
  const deleteTask = (task: Assignment) => {
    if (task.repeat && !isDone(task)) setDeleting(task);
    else say('Task deleted', remove(task));
  };

  const exportTasks = async () => {
    try {
      const { toCsv } = await import('./services/export');
      if (await saveFile(`assignify-${format(Date.now(), 'yyyy-MM-dd')}.csv`, toCsv(state.tasks))) tell('Your tasks were exported');
    } catch {
      tell("Couldn't save the file");
    }
  };

  const add = (date?: string) => setForm({ start: newTaskValues(date) });
  const view = (task: Assignment) => setViewing(task.id);
  const list = { now, onToggle: toggle, onOpen: view };

  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pb-[calc(var(--bottom)+8rem)] pt-[calc(var(--top)+0.75rem)]">
      {/* Keeps the clock readable while the list scrolls behind it */}
      <div aria-hidden className="fixed inset-x-0 top-0 z-10 h-[var(--top)] bg-paper" />

      {query === null ? (
        <header className="mb-4 flex min-h-14 items-center justify-between gap-2 pl-1">
          <div className="min-w-0">
            <h1 className="text-[1.625rem] font-bold leading-tight tracking-tight">{tab === 'today' ? headline(state.tasks, now) : TITLES[tab]}</h1>
            <p className="font-semibold text-soft">{format(now, 'EEEE, d MMMM')}</p>
          </div>
          {tab === 'today' && state.tasks.length > 0 && (
            <button onClick={() => setQuery('')} aria-label="Search" className="grid size-12 shrink-0 place-items-center rounded-full text-soft active:bg-sunk">
              <Search size={24} />
            </button>
          )}
        </header>
      ) : (
        <header className="mb-4 flex min-h-14 items-center gap-1">
          <input
            ref={focusField}
            className="field" type="search" enterKeyHint="search" aria-label="Search tasks" placeholder="Search tasks and notes"
            value={query} onChange={(e) => setQuery(e.target.value)}
          />
          <button onClick={() => setQuery(null)} aria-label="Close search" className="grid size-12 shrink-0 place-items-center rounded-full text-soft active:bg-sunk">
            <X size={24} />
          </button>
        </header>
      )}

      <main className="flex flex-col gap-5">
        <FocusBar onOpen={setViewing} />
        <Notices state={state} reminders={reminders.status} onAllow={reminders.allow} onCheck={() => setChecking(true)} />
        <ErrorBoundary key={tab} inline>
          <Suspense fallback={null}>
            {query !== null ? (
              <Results tasks={state.tasks} query={query} {...list} />
            ) : tab === 'today' ? (
              <Today state={state} shown={shown} onAdd={() => add()} onTimetable={() => setPlanningWeek(true)} onFinishAll={finishAll} {...list} />
            ) : tab === 'calendar' ? (
              <Calendar tasks={state.tasks} onAdd={add} {...list} />
            ) : tab === 'progress' ? (
              <Progress tasks={state.tasks} now={now} />
            ) : (
              <Settings email={account.email} reminders={reminders.status} onCheck={() => setChecking(true)} onTimetable={() => setPlanningWeek(true)} onAttendance={() => setCountingClasses(true)} onExport={exportTasks} onLogOut={() => setLeaving(true)} />
            )}
          </Suspense>
        </ErrorBoundary>
      </main>

      <nav aria-label="Main" className="hide-while-typing fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card pb-[var(--bottom)]">
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          <TabButton icon={ListChecks} label="Today" active={tab === 'today'} onClick={() => go('today')} />
          <TabButton icon={CalendarDays} label="Calendar" active={tab === 'calendar'} onClick={() => go('calendar')} />
          <button onClick={() => add()} aria-label="New task" className="mx-auto grid size-14 place-items-center rounded-full bg-brand text-on-brand transition-transform duration-150 active:scale-95">
            <Plus size={28} />
          </button>
          <TabButton icon={ChartNoAxesColumn} label="Progress" active={tab === 'progress'} onClick={() => go('progress')} />
          <TabButton icon={Settings2} label="Settings" active={tab === 'settings'} onClick={() => go('settings')} />
        </div>
      </nav>

      {celebrating && <Celebration onEnd={() => setCelebrating(false)} />}
      {toasts[0] && <Toast key={toasts[0].id} toast={toasts[0]} onClose={() => setToasts((list) => list.slice(1))} />}
      {viewed && (
        <TaskView
          task={viewed}
          now={now}
          onToggle={() => toggle(viewed)}
          onEdit={() => setForm({ task: viewed, start: taskValues(viewed) })}
          onClose={() => setViewing(null)}
        />
      )}
      {form && (
        <TaskForm
          task={form.task}
          start={form.start}
          draft={form.draft}
          extra={shared}
          subjects={subjects}
          onCreate={(task) => store.add(task)}
          onEdit={(patch) => store.edit(form.task!.id, patch)}
          onDelete={() => deleteTask(form.task!)}
          onClose={() => {
            setForm(null);
            setShared(null);
          }}
        />
      )}
      {deleting && (
        <Confirm
          title="This task repeats"
          text="Delete only this one and go on with the next, or stop repeating?"
          action="Delete only this one"
          onAction={() => say('Task deleted', skip(deleting))}
          second="Delete and stop repeating"
          onSecond={() => say('Task deleted', remove(deleting))}
          onClose={() => setDeleting(null)}
        />
      )}
      {planningWeek && (
        <Suspense fallback={null}>
          <Timetable subjects={subjects} onClose={() => setPlanningWeek(false)} />
        </Suspense>
      )}
      {countingClasses && (
        <Suspense fallback={null}>
          <Attendance onClose={() => setCountingClasses(false)} />
        </Suspense>
      )}
      {checking && reminders.status && (
        <ReminderCheck status={reminders.status} onAllow={reminders.allow} onRefresh={reminders.refresh} onClose={() => setChecking(false)} />
      )}
      {leaving && (
        <Confirm
          title="Log out?"
          text={`You're signed in as ${account.email}. Logging out also removes the reminders from this phone.${state.unsynced ? ` ${state.unsynced} unsynced ${state.unsynced === 1 ? 'change stays' : 'changes stay'} on this phone and will sync the next time you sign in.` : ''}`}
          action="Log out"
          onAction={logOut}
          onClose={() => setLeaving(false)}
        />
      )}
    </div>
  );
}

async function saveFile(name: string, text: string): Promise<boolean> {
  if (native) return (await native.saveFile({ name, type: 'text/csv', text })).saved;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

const focusField = (input: HTMLInputElement | null) => input?.focus();

// A short tap you can feel, a stronger one when the day is done
function feel(strong: boolean) {
  if (!native) return;
  import('@capacitor/haptics')
    .then(({ Haptics, ImpactStyle, NotificationType }) =>
      strong ? Haptics.notification({ type: NotificationType.Success }) : Haptics.impact({ style: ImpactStyle.Light })
    )
    .catch(() => {});
}

const TITLES = { calendar: 'Calendar', progress: 'Progress', settings: 'Settings' };

function headline(tasks: Assignment[], now: number): string {
  const { dueToday, overdue } = counts(tasks, now);
  if (dueToday) return `${dueToday} due today`;
  if (overdue) return `${overdue} overdue`;
  return 'Nothing due today';
}

function Results({ tasks, query, ...list }: { tasks: Assignment[]; query: string; now: number; onToggle: (task: Assignment) => void; onOpen: (task: Assignment) => void }) {
  const found = useMemo(() => searchTasks(tasks, query, list.now), [tasks, query, list.now]);
  if (!query.trim()) return <p className="px-1 text-soft">Finds words in titles, subjects, notes and checklists.</p>;
  if (!found.length) return <p className="px-1 text-soft">No task matches "{query.trim()}".</p>;
  return <TaskList tasks={found.slice(0, 50)} {...list} />;
}

function TabButton({ icon: Icon, label, active, onClick }: { icon: typeof Plus; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn('tab-label flex h-full min-w-0 flex-col items-center justify-center gap-0.5 font-bold', active ? 'text-brand-ink' : 'text-soft')}
    >
      <Icon size={24} strokeWidth={active ? 2.5 : 2} aria-hidden />
      {label}
    </button>
  );
}
