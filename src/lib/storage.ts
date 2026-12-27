import type { Storage } from '../data/task-store';
import { native } from './native';

// On Android, values live in the app's own files. They're written at once, so they
// survive the app being killed. WebView storage can lose the last few seconds.
// Browsers use localStorage.

const PREFIX = 'assignify:';
const values = new Map<string, unknown>();

function addEach(entries: Iterable<[string, string]>): void {
  for (const [key, json] of entries) {
    try {
      values.set(key, JSON.parse(json));
    } catch {
      console.warn('Skipped an unreadable saved value');
    }
  }
}

export function loadStorage(): void {
  if (!native) {
    addEach(Object.entries(localStorage).filter(([key]) => key.startsWith(PREFIX)).map(([key, json]) => [key.slice(PREFIX.length), json]));
    return;
  }
  const saved = globalThis.AssignifySaved;
  if (!saved) throw new Error('Saved values are not available');
  try {
    for (const [key, value] of Object.entries(JSON.parse(saved.load(false)))) values.set(key, value);
  } catch {
    // One damaged value must not hide the others
    addEach(Object.entries(JSON.parse(saved.load(true)) as Record<string, string>));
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
