/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { format } from 'date-fns';
import { CalendarDays, ListChecks, LogOut, Plus } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { logOut, store, useSession, useTasks } from './data/session';
import type { Account } from './data/firebase';
import { useBack } from './lib/back';
import { cn, newId, useNow, useSettled } from './lib/util';
import { notificationService } from './services/notification-service';
import { isDone, type Assignment } from './types';
import { Confirm } from './ui/Confirm';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Notices } from './ui/Notices';
import { SignIn } from './ui/SignIn';
import { newTaskValues, savedDraft, TaskForm, taskValues, type FormValues } from './ui/TaskForm';
import { Toast, type ToastMessage } from './ui/Toast';
import { Today } from './ui/Today';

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

const remind = (task: Assignment) => {
  notificationService.scheduleAssignmentReminders(task).catch(() => console.warn('Reminders could not be set'));
};
const stopReminding = (id: string) => {
  notificationService.cancelAssignmentReminders(id).catch(() => console.warn('Reminders could not be removed'));
};

function Main({ account }: { account: Account }) {
  const state = useTasks();
  const now = useNow();
  const [tab, setTab] = useState<Tab>('today');
  const [form, setForm] = useState<OpenForm | null>(reopenDraft);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [leaving, setLeaving] = useState(false);

  useBack(() => setTab('today'), tab !== 'today');

  useEffect(() => {
    notificationService.initialize().catch(() => console.warn('Notifications could not be set up'));
    // The other screens load once this one is up, so switching to them is instant
    const timer = setTimeout(() => loadCalendar().catch(() => {}), 1500);
    return () => clearTimeout(timer);
  }, []);

  const subjects = useMemo(
    () => [...new Set(state.tasks.map((task) => task.subject).filter(Boolean))].sort(),
    [state.tasks]
  );

  const say = (text: string, undo?: () => void) => setToast({ id: Date.now(), text, undo });

  const toggle = (task: Assignment) => {
    if (isDone(task)) {
      store.edit(task.id, { status: 'Pending', completed_at: null }, 'reopen');
      remind(task);
      return;
    }
    store.edit(task.id, { status: 'Completed', completed_at: new Date().toISOString() }, 'complete');
    stopReminding(task.id);
    say('Marked done', () => {
      store.edit(task.id, { status: 'Pending', completed_at: null }, 'reopen');
      remind(task);
    });
  };

  const remove = (task: Assignment) => {
    const latest = store.get(task.id) ?? task;
    store.remove(task.id);
    stopReminding(task.id);
    say('Task deleted', () => {
      store.restore(latest);
      if (!isDone(latest)) remind(latest);
    });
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
        <button onClick={() => setLeaving(true)} aria-label="Log out" className="grid size-12 place-items-center rounded-full text-soft active:bg-sunk">
          <LogOut size={22} />
        </button>
      </header>

      <main className="flex flex-col gap-5">
        <Notices state={state} />
        <ErrorBoundary key={tab} inline>
          {tab === 'today' ? (
            <Today state={state} now={now} onToggle={toggle} onOpen={open} onAdd={add} />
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
            const id = newId();
            store.add({ id, status: 'Pending', ...fields });
            remind(store.get(id)!);
          }}
          onEdit={(patch) => {
            store.edit(form.task!.id, patch);
            const task = store.get(form.task!.id);
            if (task && !isDone(task)) remind(task);
          }}
          onDelete={() => remove(form.task!)}
          onClose={() => setForm(null)}
        />
      )}
      {leaving && (
        <Confirm
          title="Log out?"
          text={`You're signed in as ${account.email}.${state.unsynced ? ` ${state.unsynced} unsynced ${state.unsynced === 1 ? 'change stays' : 'changes stay'} on this phone and will sync the next time you sign in.` : ''}`}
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
