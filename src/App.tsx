/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { format } from 'date-fns';
import { Bell, CalendarDays, ListChecks, LogOut, Plus } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { logOut, useSession } from './data/session';
import { store, useTasks } from './data/store';
import type { Account } from './data/firebase';
import { useBack } from './lib/back';
import { native } from './lib/native';
import { cn, newId, useNow, useSettled } from './lib/util';
import { complete, reopen } from './services/actions';
import { isDone, type Assignment } from './types';
import { Confirm } from './ui/Confirm';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Notices } from './ui/Notices';
import { ReminderCheck } from './ui/ReminderCheck';
import { SignIn } from './ui/SignIn';
import { newTaskValues, savedDraft, TaskForm, taskValues, type FormValues } from './ui/TaskForm';
import { Toast, type ToastMessage } from './ui/Toast';
import { Today, type Shown } from './ui/Today';
import { useReminderStatus } from './ui/useReminderStatus';

const loadCalendar = () => import('./ui/Calendar');
const Calendar = lazy(loadCalendar);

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

type Tab = 'today' | 'calendar';
interface OpenForm { task?: Assignment; start: FormValues; draft?: FormValues }

function reopenDraft(): OpenForm | null {
  const draft = savedDraft();
  if (!draft) return null;
  const task = draft.taskId ? store.get(draft.taskId) : undefined;
  return { task, start: draft.start, draft: draft.values };
}

function Main({ account }: { account: Account }) {
  const state = useTasks();
  const now = useNow();
  const [tab, setTab] = useState<Tab>('today');
  const [form, setForm] = useState<OpenForm | null>(reopenDraft);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const reminders = useReminderStatus();

  useBack(() => setTab('today'), tab !== 'today');

  useEffect(() => {
    // The other screens load once this one is up, so switching to them is instant
    const timer = setTimeout(() => loadCalendar().catch(() => {}), 1500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const listener = native?.addListener('open', ({ id }) => {
      setTab('today');
      setForm(null);
      setShown(id ? { id, at: Date.now() } : null);
    });
    return () => {
      listener?.then((handle) => handle.remove());
    };
  }, []);

  const subjects = useMemo(
    () => [...new Set(state.tasks.map((task) => task.subject).filter(Boolean))].sort(),
    [state.tasks]
  );

  const say = (text: string, undo?: () => void) => setToast({ id: Date.now(), text, undo });

  const toggle = (task: Assignment) => {
    if (isDone(task)) return reopen(task);
    complete(task);
    say('Marked done', () => reopen(task));
  };

  const remove = (task: Assignment) => {
    const latest = store.get(task.id) ?? task;
    store.remove(task.id);
    say('Task deleted', () => store.restore(latest));
  };

  const add = (date?: string) => setForm({ start: newTaskValues(date) });
  const open = (task: Assignment) => setForm({ task, start: taskValues(task) });

  return (
    <div className="mx-auto min-h-dvh max-w-2xl px-4 pb-[calc(var(--bottom)+8rem)] pt-[calc(var(--top)+0.75rem)]">
      <header className="mb-4 flex min-h-14 items-center justify-between pl-1">
        <div>
          <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight">{tab === 'today' ? 'Your tasks' : 'Calendar'}</h1>
          <p className="font-semibold text-soft">{format(now, 'EEEE, d MMMM')}</p>
        </div>
        <div className="flex">
          {reminders.status && (
            <button onClick={() => setChecking(true)} aria-label="Reminder check" className="grid size-12 place-items-center rounded-full text-soft active:bg-sunk">
              <Bell size={22} />
            </button>
          )}
          <button onClick={() => setLeaving(true)} aria-label="Log out" className="grid size-12 place-items-center rounded-full text-soft active:bg-sunk">
            <LogOut size={22} />
          </button>
        </div>
      </header>

      <main className="flex flex-col gap-5">
        <Notices state={state} reminders={reminders.status} onAllow={reminders.allow} onCheck={() => setChecking(true)} />
        <ErrorBoundary key={tab} inline>
          {tab === 'today' ? (
            <Today state={state} now={now} shown={shown} onToggle={toggle} onOpen={open} onAdd={add} />
          ) : (
            <Suspense fallback={null}>
              <Calendar tasks={state.tasks} now={now} onToggle={toggle} onOpen={open} onAdd={add} />
            </Suspense>
          )}
        </ErrorBoundary>
      </main>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card pb-[var(--bottom)]">
        <div className="mx-auto grid h-16 max-w-md grid-cols-3 items-center">
          <TabButton icon={ListChecks} label="Tasks" active={tab === 'today'} onClick={() => setTab('today')} />
          <button onClick={() => add()} aria-label="New task" className="mx-auto grid size-14 place-items-center rounded-full bg-brand text-on-brand transition-transform duration-150 active:scale-95">
            <Plus size={28} />
          </button>
          <TabButton icon={CalendarDays} label="Calendar" active={tab === 'calendar'} onClick={() => setTab('calendar')} />
        </div>
      </nav>

      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
      {form && (
        <TaskForm
          task={form.task}
          start={form.start}
          draft={form.draft}
          subjects={subjects}
          onCreate={(fields) => {
            store.add({ id: newId(), status: 'Pending', ...fields });
          }}
          onEdit={(patch) => store.edit(form.task!.id, patch)}
          onDelete={() => remove(form.task!)}
          onClose={() => setForm(null)}
        />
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

function TabButton({ icon: Icon, label, active, onClick }: { icon: typeof Plus; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn('flex h-full flex-col items-center justify-center gap-0.5 text-xs font-bold', active ? 'text-brand-ink' : 'text-soft')}
    >
      <Icon size={24} strokeWidth={active ? 2.5 : 2} aria-hidden />
      {label}
    </button>
  );
}
