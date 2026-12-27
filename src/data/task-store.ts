import type { Assignment } from '../types';

// The task list, kept on the phone and in step with the server.
//
// What the user sees is `base` (the last known server copy) with `ops` (changes the
// server hasn't confirmed) applied on top. Both are saved on the phone, so the list
// opens without waiting for Firebase and a change survives the app being killed.

// 'next' is the next task of a repeating one. Two devices can create the same one, so
// it's only sent if the server doesn't have it yet.
export type OpKind = 'add' | 'next' | 'edit' | 'complete' | 'reopen' | 'delete' | 'restore';

export type NewTask = Omit<Assignment, 'user_id' | 'created_at' | 'updated_at'>;

// null removes a field
export type Patch = { [K in keyof Assignment]?: Assignment[K] | null };

export interface Op {
  id: string;
  taskId: string;
  kind: OpKind;
  at: string; // becomes the task's updated_at, which shows whether the change arrived
  // An op with both changes the task if it still exists, or else creates it whole
  set?: Assignment;
  patch?: Patch;
  before?: Assignment;
}

// Whether the server has to be asked first if the task exists
const asksFirst = (op: Op) => op.kind === 'next' || (!!op.set && !!op.patch);

export interface Refusal {
  taskId: string;
  title: string;
  reason: string; // error code
  ops: Op[];
}

export interface Backend {
  listen(
    uid: string,
    next: (tasks: Assignment[], fromCache: boolean) => void,
    fail: (error: unknown) => void
  ): () => void;
  write(op: Op): Promise<void>; // settles once the server has answered
  settled(): Promise<void>; // earlier writes, including those from before a restart, were answered
  reconnect(): Promise<void>;
}

export interface Storage {
  get<T>(key: string): T | undefined;
  set(key: string, value: unknown): void;
}

export interface StoreState {
  tasks: Assignment[];
  source: 'none' | 'phone' | 'server'; // 'none' means it isn't known whether there are tasks
  offline: boolean;
  error: string; // code of the error that stopped the live list
  unsynced: number;
  refusals: Refusal[];
}

const EMPTY: StoreState = { tasks: [], source: 'none', offline: false, error: '', unsynced: 0, refusals: [] };
const SAVE_DELAY_MS = 400;
const RETRY_DELAY_MS = 2000;

export function errorCode(error: unknown): string {
  const e = error as { code?: string; name?: string } | null;
  return e?.code || e?.name || 'unknown';
}

export function applyOp(tasks: Map<string, Assignment>, op: Op): void {
  if (op.kind === 'delete') {
    tasks.delete(op.taskId);
  } else if (op.set && !(op.patch && tasks.has(op.taskId))) {
    tasks.set(op.taskId, { ...op.set, updated_at: op.at });
  } else {
    const task = tasks.get(op.taskId);
    if (!task) return;
    const next: Record<string, unknown> = { ...task, updated_at: op.at };
    for (const [key, value] of Object.entries(op.patch ?? {})) {
      if (value === null) delete next[key];
      else next[key] = value;
    }
    tasks.set(op.taskId, next as unknown as Assignment);
  }
}

// A server copy that is as new as the change either contains it or replaced it
function hasArrived(op: Op, server: Assignment | undefined): boolean {
  return op.kind === 'delete' ? !server : !!server && server.updated_at >= op.at;
}

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(++counter).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export class TaskStore {
  private uid = '';
  private base = new Map<string, Assignment>();
  private ops: Op[] = [];
  private state: StoreState = EMPTY;
  private listeners = new Set<() => void>();

  private backend: Backend | null = null; // set while syncing
  private stopListening: (() => void) | null = null;
  private session = 0; // changes with every account, so late answers are ignored
  private sending = new Set<string>();
  // Tasks with changes from an earlier run. Whether those arrived isn't known yet,
  // so newer changes to the same task wait behind them.
  private unchecked = new Set<string>();
  private earlierWritesSettled = false;
  private newOps = new Set<string>(); // made in this run
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private storage: Storage,
    private now: () => number = Date.now
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;
  getUid = () => this.uid;

  // Tasks deleted on this phone. Anything else missing from the list may just be unknown.
  readonly removed = new Set<string>();

  // Shows what is saved on the phone. Needs neither Firebase nor a connection.
  open(uid: string): void {
    if (this.uid === uid) return;
    this.close();
    this.uid = uid;
    const saved = this.storage.get<Assignment[]>(`tasks:${uid}`);
    this.base = new Map((saved ?? []).map((task) => [task.id, task]));
    this.ops = this.storage.get<Op[]>(`ops:${uid}`) ?? [];
    this.unchecked = new Set(this.ops.map((op) => op.taskId));
    this.ops.forEach((op) => this.noteRemoval(op));
    this.update({
      source: saved || this.ops.length ? 'phone' : 'none',
      refusals: this.storage.get<Refusal[]>(`refused:${uid}`) ?? [],
    });
  }

  // Starts syncing. Call once Firebase has the signed-in user.
  attach(uid: string, backend: Backend): void {
    this.open(uid);
    if (this.backend) return;
    this.backend = backend;
    this.listen();
    this.waitForEarlierWrites(backend);
    this.send();
  }

  private waitForEarlierWrites(backend: Backend): void {
    const session = this.session;
    backend.settled().then(
      () => {
        if (session !== this.session) return;
        this.earlierWritesSettled = true;
        // A server answer that arrives after this point includes those writes
        if (this.unchecked.size) this.listen();
      },
      () => {
        // Firestore cancels the wait when it switches accounts, as it does at startup
        setTimeout(() => session === this.session && this.waitForEarlierWrites(backend), RETRY_DELAY_MS);
      }
    );
  }

  close(): void {
    this.flush();
    this.session++;
    this.stopListening?.();
    this.stopListening = null;
    this.backend = null;
    this.earlierWritesSettled = false;
    this.uid = '';
    this.base = new Map();
    this.ops = [];
    this.sending.clear();
    this.unchecked.clear();
    this.newOps.clear();
    this.removed.clear();
    this.state = EMPTY;
    this.emit();
  }

  // Removes the readable copy. Unsent changes stay for the next sign-in.
  forget(uid: string): void {
    this.storage.set(`tasks:${uid}`, null);
  }

  private listen(): void {
    if (!this.backend) return;
    this.stopListening?.();
    const session = this.session;
    let current = true;
    const checksEarlierOps = this.earlierWritesSettled;
    const stop = this.backend.listen(
      this.uid,
      (tasks, fromCache) => {
        if (!current || session !== this.session) return;
        this.receive(tasks, fromCache, checksEarlierOps);
      },
      (error) => {
        if (!current || session !== this.session) return;
        this.stopListening = null;
        this.update({ error: errorCode(error) });
      }
    );
    this.stopListening = () => {
      current = false;
      stop();
    };
  }

  private receive(tasks: Assignment[], fromCache: boolean, checksEarlierOps: boolean): void {
    if (fromCache) {
      // The cache can be empty or incomplete, so it may add and update but never remove
      for (const task of tasks) {
        const known = this.base.get(task.id);
        if (!known || task.updated_at >= known.updated_at) this.base.set(task.id, task);
      }
      const known = this.state.source === 'server' || this.base.size > 0;
      this.update({
        offline: true,
        error: '',
        source: this.state.source === 'server' ? 'server' : known ? 'phone' : this.state.source,
      });
    } else {
      this.base = new Map(tasks.map((task) => [task.id, task]));
      if (checksEarlierOps) this.checkEarlierOps();
      this.update({ offline: false, error: '', source: 'server' });
      this.send();
    }
    this.save();
  }

  // Changes left over from an earlier run: drop those that arrived, resend the rest
  private checkEarlierOps(): void {
    for (const taskId of this.unchecked) {
      const last = this.ops.filter((op) => op.taskId === taskId && !this.newOps.has(op.id)).pop();
      if (last && hasArrived(last, this.base.get(taskId))) {
        this.ops = this.ops.filter((op) => op.taskId !== taskId || this.newOps.has(op.id));
      }
    }
    this.unchecked.clear();
    this.saveOps();
  }

  private send(): void {
    if (!this.backend) return;
    const waiting = new Set(this.unchecked);
    const confirmed = this.state.source === 'server' && !this.state.offline;
    for (const op of this.ops) {
      const blocked = waiting.has(op.taskId);
      // Later changes to this task wait until it's certain that it exists
      if (asksFirst(op)) waiting.add(op.taskId);
      if (blocked || this.sending.has(op.id) || (asksFirst(op) && !confirmed)) continue;
      this.sending.add(op.id);
      const session = this.session;
      this.backend.write(op).then(
        () => session === this.session && this.finish(op),
        (error) => {
          if (session !== this.session) return;
          // Went offline before the server could say whether the task exists. The next
          // complete list from the server tries again.
          if (asksFirst(op) && errorCode(error) === 'unavailable') this.sending.delete(op.id);
          else this.refuse(op, errorCode(error));
        }
      );
    }
  }

  private finish(op: Op): void {
    // The live list normally has this already. It doesn't if it stopped with an error.
    if (!hasArrived(op, this.base.get(op.taskId))) applyOp(this.base, op);
    this.drop(op);
  }

  private drop(op: Op): void {
    this.sending.delete(op.id);
    this.newOps.delete(op.id);
    this.ops = this.ops.filter((other) => other.id !== op.id);
    this.saveOps();
    this.save();
    this.update({});
    if (asksFirst(op)) this.send(); // changes to it can go now
  }

  private refuse(op: Op, reason: string): void {
    const held = this.base.get(op.taskId);
    // Security rules answer "denied" for a record that no longer exists
    if (op.kind === 'delete' && !held) return this.finish(op);
    const refusals = [...this.state.refusals];
    const index = refusals.findIndex((refusal) => refusal.taskId === op.taskId);
    // The live list may still hold the refused change. Go back past any others too.
    if (held && held.updated_at === op.at) {
      let previous = op.before;
      for (const earlier of index >= 0 ? [...refusals[index].ops].reverse() : []) {
        if (previous?.updated_at === earlier.at) previous = earlier.before;
      }
      if (previous) this.base.set(op.taskId, previous);
      else this.base.delete(op.taskId);
    }
    const title = op.set?.title || op.patch?.title || op.before?.title || 'a task';
    if (index >= 0) refusals[index] = { ...refusals[index], title, reason, ops: [...refusals[index].ops, op] };
    else refusals.push({ taskId: op.taskId, title, reason, ops: [op] });
    this.saveRefusals(refusals);
    this.drop(op);
  }

  dismissRefusal(taskId: string): void {
    this.saveRefusals(this.state.refusals.filter((refusal) => refusal.taskId !== taskId));
  }

  retryRefusal(taskId: string): void {
    const refusal = this.state.refusals.find((r) => r.taskId === taskId);
    if (!refusal) return;
    this.dismissRefusal(taskId);
    for (const op of refusal.ops) {
      if (op.kind === 'delete') this.remove(taskId);
      else if (op.set) this.push({ kind: op.kind, taskId, set: op.set, patch: op.patch });
      else if (op.before) {
        // The task may be gone from the server, which this phone may not have heard yet
        const tasks = new Map([[taskId, op.before]]);
        applyOp(tasks, op);
        this.push({ kind: op.kind, taskId, patch: op.patch, set: tasks.get(taskId) });
      }
    }
  }

  get(id: string): Assignment | undefined {
    return this.state.tasks.find((task) => task.id === id);
  }

  add(task: NewTask, kind: 'add' | 'next' = 'add'): void {
    const at = new Date(this.now()).toISOString();
    this.push({ kind, taskId: task.id, set: { ...task, user_id: this.uid, created_at: at, updated_at: at } });
  }

  edit(id: string, patch: Patch, kind: 'edit' | 'complete' | 'reopen' = 'edit'): void {
    this.push({ kind, taskId: id, patch });
  }

  remove(id: string): void {
    this.push({ kind: 'delete', taskId: id });
  }

  restore(task: Assignment): void {
    this.push({ kind: 'restore', taskId: task.id, set: task });
  }

  private push(change: Omit<Op, 'id' | 'at' | 'before'>): void {
    if (!this.uid) return;
    const before = this.get(change.taskId);
    // Two changes to a task in the same millisecond still need a clear order
    const at = Math.max(this.now(), before ? Date.parse(before.updated_at) + 1 || 0 : 0);
    const op: Op = { ...change, id: newId(), at: new Date(at).toISOString(), before };
    this.newOps.add(op.id);
    this.ops = [...this.ops, op];
    this.noteRemoval(op);
    this.saveOps();
    this.update({ source: this.state.source === 'none' ? 'phone' : this.state.source });
    this.send();
  }

  private noteRemoval(op: Op): void {
    if (op.kind === 'delete') this.removed.add(op.taskId);
    else this.removed.delete(op.taskId);
  }

  // For Retry, and when the phone comes back online or the app is reopened
  reconnect(): void {
    if (!this.backend) return;
    this.update({ error: '' });
    const session = this.session;
    if (!this.stopListening) this.listen();
    this.backend.reconnect().catch((error) => {
      if (session === this.session) this.update({ error: errorCode(error) });
    });
  }

  private update(change: Partial<StoreState>): void {
    const tasks = new Map(this.base);
    for (const op of this.ops) applyOp(tasks, op);
    this.state = { ...this.state, ...change, tasks: [...tasks.values()], unsynced: this.ops.length };
    this.emit();
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }

  // The unsent changes are the only copy of what the user just did, so save at once
  private saveOps(): void {
    if (this.uid) this.storage.set(`ops:${this.uid}`, this.ops.length ? this.ops : null);
  }

  private saveRefusals(refusals: Refusal[]): void {
    this.storage.set(`refused:${this.uid}`, refusals.length ? refusals : null);
    this.update({ refusals });
  }

  private save(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
  }

  flush(): void {
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    if (this.uid && this.state.source !== 'none') this.storage.set(`tasks:${this.uid}`, [...this.base.values()]);
  }
}
