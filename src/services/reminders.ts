import { App } from '@capacitor/app';
import { store, userStore } from '../data/store';
import { errorCode } from '../data/task-store';
import { native } from '../lib/native';
import { storage } from '../lib/storage';
import { complete, findOrCreate, reopen } from './actions';
import { planReminders } from './reminder-plan';
import { isDone } from '../types';
import { refreshFocus } from './focus';

// Keeps the reminders on the phone in step with the tasks

let lastSent = '';
let timer: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<unknown> = Promise.resolve();

const warn = (what: string) => (error: unknown) => console.warn(what, errorCode(error));

// One at a time, so an older plan can never replace a newer one
function inOrder(job: () => Promise<void>): Promise<void> {
  const next = queue.then(job);
  queue = next.catch(() => {});
  return next;
}

async function send(): Promise<void> {
  const uid = store.getUid();
  const { tasks, source } = store.getState();
  if (!native || !uid || source === 'none') return;
  const { settings, timetable } = userStore.getState();
  const plan = planReminders(uid, tasks, settings, new Date(), timetable);
  const message = { plan, complete: source === 'server', known: [...tasks.map((task) => task.id), ...store.removed] };
  const signature = JSON.stringify({ ...message, plan: { ...plan, madeAt: 0 } });
  if (signature === lastSent) return;
  await native.setReminders(message);
  lastSent = signature;
  await removeOldReminders();
}

function changed(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = undefined;
    inOrder(send).catch(warn('Reminders could not be set:'));
  }, 50);
}

// Saves what was done from notifications while the app was closed
async function saveActions(): Promise<void> {
  if (!native) return;
  const { actions } = await native.takeActions();
  if (!actions.length) return;
  const ids: string[] = [];
  // If the app was closed between saving and acknowledging, an action comes twice
  const handled = new Set(storage.get<string[]>(HANDLED));
  for (const action of actions) {
    if (action.uid === store.getUid() && !handled.has(action.id)) {
      const task = findOrCreate(action.taskId);
      // Not here yet? It may still arrive, so keep the action until the list is complete.
      if (!task && store.getState().source !== 'server') continue;
      if (task && action.type === 'done') complete(task, action.at);
      if (task && action.type === 'undo' && isDone(task)) reopen(task);
      if (task && action.type === 'focus') store.edit(task.id, { focus_minutes: (task.focus_minutes ?? 0) + (action.minutes ?? 0) });
      handled.add(action.id);
      storage.set(HANDLED, [...handled].slice(-50));
    }
    ids.push(action.id);
  }
  // Android stops holding a finished task back once it's acknowledged, so its reminders
  // must have left the plan by then.
  await send();
  await native.finishActions({ ids });
}

const HANDLED = 'handled-actions';
const OLD_MAP = 'assignify_notification_map';

// Up to version 1.1, reminders were set by a plugin whose alarms don't wake the phone
async function removeOldReminders(): Promise<void> {
  if (storage.get('old-reminders-removed')) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const { notifications } = await LocalNotifications.getPending();
  const ids = new Set(notifications.map(({ id }) => id));
  try {
    const map: Record<string, number[]> = JSON.parse(localStorage.getItem(OLD_MAP) ?? '{}');
    for (const list of Object.values(map)) list.forEach((id) => ids.add(id));
  } catch {
    // The list from the plugin is enough
  }
  if (ids.size) await LocalNotifications.cancel({ notifications: [...ids].map((id) => ({ id })) });
  localStorage.removeItem(OLD_MAP);
  storage.set('old-reminders-removed', true);
}

export function startReminders(): void {
  if (!native) return;
  const save = () => {
    inOrder(saveActions).catch(warn('Actions could not be saved:'));
    refreshFocus().catch(warn('Focus timer:'));
  };
  let source = store.getState().source;
  save();
  // Working out the plan can take a moment with many tasks, so let the list appear first
  setTimeout(changed, 500);
  store.subscribe(() => {
    changed();
    // The first complete list settles actions for tasks that weren't here before
    if (source !== store.getState().source) {
      source = store.getState().source;
      save();
    }
  });
  userStore.subscribe(changed);
  native.addListener('actions', save);
  App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) return;
    lastSent = ''; // set the alarms again, in case the phone dropped them
    save();
    changed();
  });
}

export async function stopReminders(): Promise<void> {
  if (!native) return;
  await inOrder(async () => {
    lastSent = '';
    await native!.clearReminders();
  }).catch(warn('Reminders could not be removed:'));
}
