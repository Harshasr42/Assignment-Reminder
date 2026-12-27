import { DEFAULT_SETTINGS, readSettings, type Settings } from '../services/settings';
import type { Storage } from './task-store';

// Everything about the user that isn't a task, in one record. It's saved on the phone
// first. The database may refuse it until its rules allow this record, and then the app
// simply goes on with the phone's copy.

export interface UserData {
  settings: Settings;
  badges: Record<string, string> | null; // when each was earned, or null before the first check
}

interface Saved {
  data: UserData;
  updated_at: string; // the newest copy wins
  changed: (keyof UserData)[]; // not in the database yet
}

export interface UserBackend {
  listenUser(uid: string, next: (record: Record<string, unknown> | null) => void, fail: () => void): () => void;
  writeUser(uid: string, record: Record<string, unknown>): Promise<void>;
}

const EMPTY: UserData = { settings: DEFAULT_SETTINGS, badges: null };
const NEVER = '';

function readBadges(value: unknown): UserData['badges'] {
  if (!value || typeof value !== 'object') return null;
  return Object.fromEntries(Object.entries(value).filter(([, date]) => typeof date === 'string'));
}

const read = (record: Record<string, unknown> | undefined): UserData => ({
  settings: readSettings(record?.settings),
  badges: readBadges(record?.badges),
});

const pick = (data: UserData, keys: (keyof UserData)[]): Partial<UserData> => Object.fromEntries(keys.map((key) => [key, data[key]]));

export class UserStore {
  private uid = '';
  private saved: Saved = { data: EMPTY, updated_at: NEVER, changed: [] };
  private backend: UserBackend | null = null;
  private stop: (() => void) | null = null;
  private listeners = new Set<() => void>();

  constructor(
    private storage: Storage,
    private now: () => number = Date.now
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.saved.data;

  open(uid: string): void {
    if (this.uid === uid) return;
    this.close();
    this.uid = uid;
    const saved = this.storage.get<Saved>(`user:${uid}`);
    if (saved) this.set({ ...saved, changed: saved.changed ?? [], data: read(saved.data as unknown as Record<string, unknown>) });
  }

  attach(uid: string, backend: UserBackend): void {
    this.open(uid);
    if (this.backend) return;
    this.backend = backend;
    this.stop = backend.listenUser(
      uid,
      (record) => {
        const theirs = typeof record?.updated_at === 'string' ? record.updated_at : NEVER;
        const { data, updated_at, changed } = this.saved;
        const server = read(record ?? undefined);
        // A badge that was earned on any device stays earned
        const badges = server.badges || data.badges ? { ...server.badges, ...data.badges } : null;
        if (theirs > updated_at) {
          this.set({ data: { ...server, badges }, updated_at: theirs, changed: [] });
        } else if (theirs < updated_at) {
          // Only what was changed here is newer. The rest may never have been on this phone.
          this.set({ data: { ...server, ...pick(data, changed), badges }, updated_at, changed });
          this.send();
        } else if (changed.length) {
          this.set({ data, updated_at, changed: [] });
        }
      },
      () => {} // not allowed, or not reachable
    );
  }

  close(): void {
    this.stop?.();
    this.stop = null;
    this.backend = null;
    this.uid = '';
    this.saved = { data: EMPTY, updated_at: NEVER, changed: [] };
    this.emit();
  }

  update(change: Partial<UserData>): void {
    if (!this.uid) return;
    const changed = [...new Set([...this.saved.changed, ...(Object.keys(change) as (keyof UserData)[])])];
    this.set({ data: { ...this.saved.data, ...change }, updated_at: new Date(this.now()).toISOString(), changed });
    this.send();
  }

  private send(): void {
    const { data, updated_at } = this.saved;
    this.backend?.writeUser(this.uid, { ...data, updated_at }).catch(() => {}); // tried again at the next start
  }

  private set(saved: Saved): void {
    this.saved = saved;
    this.storage.set(`user:${this.uid}`, saved);
    this.emit();
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }
}
