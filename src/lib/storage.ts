import type { Storage } from '../data/task-store';
import { native } from './native';

// On Android, values live in the app's own files. They're written at once, so they
// survive the app being killed. WebView storage can lose the last few seconds.
// Browsers use localStorage.

const PREFIX = 'assignify:';
const values = new Map<string, unknown>();

export async function loadStorage(): Promise<void> {
  const entries: [string, string][] = [];
  if (native) {
    entries.push(...Object.entries((await native.storeLoad()).entries));
  } else {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (key.startsWith(PREFIX)) entries.push([key.slice(PREFIX.length), localStorage.getItem(key)!]);
    }
  }
  for (const [key, json] of entries) {
    try {
      values.set(key, JSON.parse(json));
    } catch {
      console.warn('Skipped an unreadable saved value');
    }
  }
}

export const storage: Storage = {
  get: <T,>(key: string) => values.get(key) as T | undefined,

  // null removes the value
  set(key, value) {
    if (value === null) values.delete(key);
    else values.set(key, value);
    const json = value === null ? null : JSON.stringify(value);
    if (native) {
      native.storeSet({ key, value: json }).catch(() => console.error('Saving on the phone failed'));
      return;
    }
    try {
      if (json === null) localStorage.removeItem(PREFIX + key);
      else localStorage.setItem(PREFIX + key, json);
    } catch {
      console.error('Saving in the browser failed');
    }
  },
};
