import { DEFAULT_SETTINGS, readSettings, type Settings } from '../services/settings';
import type { Storage } from './task-store';

// Everything about the user that isn't a task, in one record. It's saved on the phone
// first. The database may refuse it until its rules allow this record, and then the app
// simply goes on with the phone's copy.

export interface UserData {
  settings: Settings;
}

interface Saved {
  data: UserData;
  updated_at: string; // the newest copy wins
  sent: boolean;
}

export interface UserBackend {
  listenUser(uid: string, next: (record: Record<string, unknown> | null) => void, fail: () => void): () => void;
  writeUser(uid: string, record: Record<string, unknown>): Promise<void>;
}

const EMPTY: UserData = { settings: DEFAULT_SETTINGS };
const NEVER = '';

const read = (record: Record<string, unknown> | undefined): UserData => ({ settings: readSettings(record?.settings) });

export class UserStore {
  private uid = '';
  private saved: Saved = { data: EMPTY, updated_at: NEVER, sent: true };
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
    if (saved) this.set({ ...saved, data: read(saved.data as unknown as Record<string, unknown>) });
  }

  attach(uid: string, backend: UserBackend): void {
    this.open(uid);
    if (this.backend) return;
    this.backend = backend;
    this.stop = backend.listenUser(
      uid,
      (record) => {
        const theirs = typeof record?.updated_at === 'string' ? record.updated_at : NEVER;
        if (theirs > this.saved.updated_at) {
          this.set({ data: read(record!), updated_at: theirs, sent: true });
        } else if (theirs < this.saved.updated_at) {
          this.send();
        } else if (!this.saved.sent) {
          this.set({ ...this.saved, sent: true });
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
    this.saved = { data: EMPTY, updated_at: NEVER, sent: true };
    this.emit();
  }

  update(change: Partial<UserData>): void {
    if (!this.uid) return;
    this.set({ data: { ...this.saved.data, ...change }, updated_at: new Date(this.now()).toISOString(), sent: false });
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
