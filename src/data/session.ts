import { useSyncExternalStore } from 'react';
import { App } from '@capacitor/app';
import { isAndroid } from '../lib/native';
import { storage } from '../lib/storage';
import { startReminders, stopReminders } from '../services/reminders';
import type { Account } from './firebase';
import { store, userStore } from './store';
import { errorCode } from './task-store';

// Who is signed in, and their tasks. The saved account opens the app at once.
// Firebase confirms it afterwards.

export const loadFirebase = () => import('./firebase');

interface Session {
  account: Account | null | undefined; // undefined while it isn't known
  ended: boolean; // signed out by the server, not by the user
  failed: boolean; // Firebase's code could not be loaded
}

const LOGGED_OUT = 'logged-out';

let session: Session = { account: undefined, ended: false, failed: false };
const listeners = new Set<() => void>();
let leaving = false;

function update(change: Partial<Session>) {
  session = { ...session, ...change };
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useSession = () => useSyncExternalStore(subscribe, () => session);

const afterNextPaint = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve));
    setTimeout(resolve, 1000); // nothing is painted while the app is in the background
  });

export async function startSession(): Promise<void> {
  const saved = storage.get<Account>('account');
  if (saved) {
    store.open(saved.uid);
    userStore.open(saved.uid);
    update({ account: saved });
    // Firebase is most of the app's code. Running it now would hold up the first screen.
    await afterNextPaint();
  }
  watchConnection();
  if (storage.get(LOGGED_OUT)) stopReminders(); // the app may have been closed half way
  startReminders();
  try {
    const { backend, signOut, watchAccount } = await loadFirebase();
    watchAccount((account) => {
      // Firebase's own record of a log-out reaches the disk seconds later. If the app
      // was closed before that, the old session is back and has to be ended again.
      if (account && storage.get(LOGGED_OUT)) return void signOut();
      if (account) {
        storage.set('account', account);
        store.attach(account.uid, backend);
        userStore.attach(account.uid, backend);
        update({ account, ended: false });
        if (!isAndroid) {
          import('../services/web-push')
            .then(({ startWebPush }) => startWebPush(account.uid))
            .catch((error) => console.warn('Web push is off:', errorCode(error)));
        }
      } else {
        const ended = !!session.account && !leaving;
        storage.set('account', null);
        store.close();
        userStore.close();
        update({ account: null, ended });
      }
      leaving = false;
    });
  } catch {
    update({ failed: true });
  }
}

export async function signIn(email: string, password: string, isNew: boolean): Promise<void> {
  const firebase = await loadFirebase();
  storage.set(LOGGED_OUT, null);
  await (isNew ? firebase.signUp : firebase.signIn)(email, password);
}

// Unsent changes stay on the phone and are sent after the next sign-in. A session that
// the server ends keeps its reminders. Only logging out removes them.
export async function logOut(): Promise<void> {
  const uid = session.account?.uid;
  const { signOut } = await loadFirebase();
  leaving = true;
  storage.set(LOGGED_OUT, true);
  await signOut(); // closes the task list, so no new reminders can follow
  await stopReminders();
  if (uid) store.forget(uid);
}

const AWAY_MS = 30_000;

// A connection can die without anyone noticing while the phone sleeps or changes
// networks, so start a new one instead of waiting for the old one to time out.
function watchConnection(): void {
  let leftAt = 0;
  const changed = (visible: boolean) => {
    if (!visible) {
      leftAt = Date.now();
      store.flush();
      return;
    }
    const { offline, error } = store.getState();
    if (offline || error || (leftAt && Date.now() - leftAt > AWAY_MS)) store.reconnect();
  };
  window.addEventListener('online', () => store.reconnect());
  window.addEventListener('pagehide', () => store.flush());
  if (isAndroid) App.addListener('appStateChange', ({ isActive }) => changed(isActive));
  else document.addEventListener('visibilitychange', () => changed(document.visibilityState === 'visible'));
}
