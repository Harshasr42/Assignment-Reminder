import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyOp, TaskStore, type Backend, type Op, type Storage } from '../src/data/task-store';
import type { Assignment } from '../src/types';

// Stands in for the database. Rules can be switched off to refuse everything.
class Server {
  docs = new Map<string, Assignment>();
  allow = true;
  writes: string[] = [];

  commit(op: Op): void {
    const missing = !op.set && !this.docs.has(op.taskId);
    if (!this.allow || missing) throw Object.assign(new Error('refused'), { code: 'permission-denied' });
    applyOp(this.docs, op);
    this.writes.push(`${op.kind} ${op.taskId}`);
  }
}

interface Queued { op: Op; resolve: () => void; reject: (error: unknown) => void }

// Behaves like Firestore on one device: writes show locally at once, wait while
// offline, and are answered in order. `queue` survives a restart, its promises don't.
class Device implements Backend {
  online = true; // as far as Firestore knows
  reachable = true;
  persistsWrites = true;
  queue: Queued[] = [];
  cache = new Map<string, Assignment>();
  private listeners = new Set<{ next: (t: Assignment[], c: boolean) => void; fail: (e: unknown) => void }>();
  private waiting: (() => void)[] = [];

  constructor(private server: Server) {}

  private view(from: Map<string, Assignment>) {
    const tasks = new Map(from);
    for (const { op } of this.queue) applyOp(tasks, op);
    return [...tasks.values()].map((task) => ({ ...task }));
  }

  emit(): void {
    if (this.online && this.server.allow) this.cache = new Map(this.server.docs);
    for (const listener of [...this.listeners]) {
      if (this.online && !this.server.allow) {
        this.listeners.delete(listener);
        listener.fail(Object.assign(new Error('refused'), { code: 'permission-denied' }));
      } else listener.next(this.view(this.cache), !this.online);
    }
  }

  listen(_uid: string, next: (t: Assignment[], c: boolean) => void, fail: (e: unknown) => void) {
    const listener = { next, fail };
    this.listeners.add(listener);
    queueMicrotask(() => {
      if (!this.listeners.has(listener)) return;
      const cached = this.view(this.cache);
      if (cached.length || !this.online) next(cached, true);
      if (this.online) this.emit();
    });
    return () => this.listeners.delete(listener);
  }

  async write(op: Op) {
    if (op.kind === 'next' || (op.set && op.patch)) {
      await null; // asks the server first
      if (!this.reachable) throw Object.assign(new Error('offline'), { code: 'unavailable' });
      const exists = this.server.docs.has(op.taskId);
      if (op.kind === 'next' && exists) return;
      if (op.patch) op = exists ? { ...op, set: undefined } : { ...op, patch: undefined };
    }
    return new Promise<void>((resolve, reject) => {
      this.queue.push({ op, resolve, reject });
      for (const listener of this.listeners) listener.next(this.view(this.cache), !this.online);
      queueMicrotask(() => this.sync());
    });
  }

  sync(): void {
    if (!this.online) return;
    while (this.queue.length) {
      const { op, resolve, reject } = this.queue.shift()!;
      try {
        this.server.commit(op);
        resolve();
      } catch (error) {
        reject(error);
      }
    }
    this.emit();
    this.waiting.splice(0).forEach((done) => done());
  }

  settled() {
    return new Promise<void>((resolve) => {
      if (!this.queue.length) resolve();
      else this.waiting.push(resolve);
    });
  }

  async reconnect() { this.goOnline(); }
  goOnline() { this.reachable = true; this.online = true; this.sync(); }
  goOffline() { this.online = false; this.emit(); }

  // What is left after the app is killed
  restart(): Device {
    const next = new Device(this.server);
    next.online = this.online;
    next.cache = this.cache;
    if (this.persistsWrites) next.queue = this.queue.map(({ op }) => ({ op, resolve() {}, reject() {} }));
    this.listeners.clear();
    this.queue = [];
    this.online = false;
    queueMicrotask(() => next.sync());
    return next;
  }
}

class Phone implements Storage {
  values = new Map<string, string>();
  get<T>(key: string) { const v = this.values.get(key); return v === undefined ? undefined : (JSON.parse(v) as T); }
  set(key: string, value: unknown) {
    if (value === null) this.values.delete(key);
    else this.values.set(key, JSON.stringify(value));
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const task = (id: string, fields: Partial<Assignment> = {}): Assignment => ({
  id, user_id: 'u', title: `Task ${id}`, description: '', subject: '', priority: 'Medium', status: 'Pending',
  deadline: '2027-01-05T11:30:00.000Z', created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z',
  ...fields,
});
const draft = (id: string) => {
  const { user_id, created_at, updated_at, ...rest } = task(id);
  return rest;
};

function setup(...tasks: Assignment[]) {
  const server = new Server();
  tasks.forEach((t) => server.docs.set(t.id, t));
  const phone = new Phone();
  const device = new Device(server);
  return { server, phone, device, store: new TaskStore(phone) };
}
const titles = (store: TaskStore) => store.getState().tasks.map((t) => t.title).sort().join(', ');

test('shows the saved list before Firebase is ready', async () => {
  const { server, phone, device, store } = setup(task('a'), task('b'));
  store.attach('u', device);
  await settle();
  store.close();

  const next = new TaskStore(phone);
  next.open('u'); // not attached
  assert.equal(titles(next), 'Task a, Task b');
  assert.equal(next.getState().source, 'phone');
  assert.equal(device.queue.length, 0);
});

test('says it does not know yet when there is nothing saved and no connection', async () => {
  const { device, store } = setup(task('a'));
  device.online = false;
  store.attach('u', device);
  await settle();
  assert.equal(store.getState().source, 'none');
  device.goOnline();
  await settle();
  assert.equal(store.getState().source, 'server');
  assert.equal(titles(store), 'Task a');
});

test('an empty or partial offline copy never removes tasks from the screen', async () => {
  const { server, phone, device, store } = setup(task('a'), task('b'));
  store.attach('u', device);
  await settle();
  store.close();

  const emptied = new Device(server); // as if Firestore lost its cache
  emptied.online = false;
  const next = new TaskStore(phone);
  next.attach('u', emptied);
  await settle();
  assert.equal(titles(next), 'Task a, Task b');
  emptied.cache.set('a', task('a'));
  emptied.emit();
  assert.equal(titles(next), 'Task a, Task b');

  server.docs.clear(); // the server's own answer does count
  emptied.goOnline();
  await settle();
  assert.equal(titles(next), '');
  assert.equal(next.getState().source, 'server');
});

test('add, edit, complete, delete and undo show at once offline and reach the server later', async () => {
  const { server, device, store } = setup(task('a'), task('b'), task('c'));
  store.attach('u', device);
  await settle();
  device.goOffline();

  store.add(draft('new'));
  store.edit('a', { title: 'Edited' });
  store.edit('b', { status: 'Completed', completed_at: '2026-12-27T10:00:00.000Z' }, 'complete');
  const removed = store.get('c')!;
  store.remove('c');
  assert.deepEqual([...store.removed], ['c']);
  assert.equal(titles(store), 'Edited, Task b, Task new');
  assert.equal(store.get('b')!.status, 'Completed');
  assert.equal(store.getState().unsynced, 4);

  store.restore(removed);
  store.edit('b', { status: 'Pending', completed_at: null }, 'reopen');
  assert.equal(titles(store), 'Edited, Task b, Task c, Task new');
  assert.equal('completed_at' in store.get('b')!, false);
  assert.equal(store.removed.size, 0);
  await settle();
  assert.equal(server.docs.get('a')!.title, 'Task a');

  device.goOnline();
  await settle();
  assert.equal(store.getState().unsynced, 0);
  assert.deepEqual([...server.docs.values()].map((t) => t.title).sort(), ['Edited', 'Task b', 'Task c', 'Task new']);
  const { updated_at, ...restored } = server.docs.get('c')!;
  const { updated_at: _, ...original } = removed;
  assert.deepEqual(restored, original); // same id, every field
  assert.equal(server.docs.get('b')!.status, 'Pending');
});

test('a change made before Firebase is ready is sent once it is', async () => {
  const { server, device, store } = setup(task('a'));
  store.open('u');
  store.add(draft('early'));
  assert.equal(titles(store), 'Task early');
  await settle();
  assert.equal(server.docs.has('early'), false);
  store.attach('u', device);
  await settle();
  assert.equal(server.docs.has('early'), true);
  assert.equal(titles(store), 'Task a, Task early');
});

test('a change survives the app being killed, even if Firestore never stored it', async () => {
  for (const persists of [true, false]) {
    const { server, phone, device, store } = setup(task('a'));
    store.attach('u', device);
    await settle();
    device.goOffline();
    device.persistsWrites = persists;
    store.add(draft('kept'));
    store.edit('a', { title: 'Edited' });

    const after = device.restart();
    const next = new TaskStore(phone);
    next.attach('u', after);
    await settle();
    assert.equal(titles(next), 'Edited, Task kept');
    after.goOnline();
    await settle();
    assert.equal(server.docs.get('a')!.title, 'Edited');
    assert.ok(server.docs.has('kept'));
    assert.equal(next.getState().unsynced, 0);
    assert.equal(server.writes.length, 2, 'each change is written once');
  }
});

test('a change that had arrived before a restart does not overwrite a newer one', async () => {
  const { server, phone, store } = setup(task('a'), task('gone'));
  store.open('u');
  store.edit('a', { title: 'From this phone' }); // nothing to edit yet, only recorded
  const at = '2026-12-27T10:00:00.000Z';
  phone.set('ops:u', [
    { id: '1', taskId: 'a', kind: 'edit', at, patch: { title: 'From this phone' }, before: task('a') },
    { id: '2', taskId: 'gone', kind: 'edit', at, patch: { title: 'x' }, before: task('gone') },
    { id: '3', taskId: 'gone', kind: 'delete', at, before: task('gone') },
  ]);
  server.docs.set('a', task('a', { title: 'Newer, from the laptop', updated_at: '2026-12-27T11:00:00.000Z' }));
  server.docs.delete('gone');
  const next = new TaskStore(phone);
  next.attach('u', new Device(server));
  await settle();
  assert.equal(titles(next), 'Newer, from the laptop');
  assert.equal(next.getState().unsynced, 0);
  assert.deepEqual(server.writes, []);
  assert.deepEqual(next.getState().refusals, []);
});

test('newer changes wait behind older ones that still have to be checked', async () => {
  const { server, phone, device, store } = setup(task('a'));
  store.attach('u', device);
  await settle();
  device.goOffline();
  device.persistsWrites = false;
  store.edit('a', { title: 'First' });
  const after = device.restart();
  const next = new TaskStore(phone);
  next.attach('u', after);
  next.edit('a', { subject: 'Second' });
  await settle();
  after.goOnline();
  await settle();
  assert.equal(server.docs.get('a')!.title, 'First');
  assert.equal(server.docs.get('a')!.subject, 'Second');
  assert.equal(server.writes.length, 2);
});

test('a refused change is undone, explained, and can be tried again', async () => {
  const { server, phone, device, store } = setup(task('a'));
  store.attach('u', device);
  await settle();
  server.allow = false;
  store.add(draft('new'));
  store.edit('a', { title: 'Edited' });
  assert.equal(titles(store), 'Edited, Task new');
  await settle();
  assert.equal(titles(store), 'Task a');
  assert.deepEqual(store.getState().refusals.map((r) => [r.title, r.reason]), [
    ['Task new', 'permission-denied'], ['Edited', 'permission-denied'],
  ]);
  assert.equal(store.getState().error, 'permission-denied');

  // Still there after a restart
  const after = device.restart();
  const next = new TaskStore(phone);
  next.open('u');
  assert.equal(next.getState().refusals.length, 2);

  server.allow = true;
  next.attach('u', after);
  await settle();
  next.retryRefusal('new');
  next.retryRefusal('a');
  await settle();
  assert.equal(titles(next), 'Edited, Task new');
  assert.equal(server.docs.get('new')!.title, 'Task new');
  assert.deepEqual(next.getState().refusals, []);
});

test('a change refused while the app was closed is not lost silently', async () => {
  const { server, phone, device, store } = setup(task('a'));
  store.attach('u', device);
  await settle();
  device.goOffline();
  store.add(draft('new'));
  server.allow = false;
  const after = device.restart();
  after.goOnline(); // refused with nobody listening
  await settle();
  server.allow = true;
  const blocked = server.commit.bind(server);
  server.commit = (op) => { if (op.taskId === 'new') throw Object.assign(new Error(), { code: 'permission-denied' }); blocked(op); };
  const next = new TaskStore(phone);
  next.attach('u', after);
  await settle();
  assert.equal(titles(next), 'Task a');
  assert.equal(next.getState().refusals[0].title, 'Task new');
});

test('two refused changes to one task go back to the original', async () => {
  const { server, device, store } = setup(task('a'));
  store.attach('u', device);
  await settle();
  device.goOffline();
  store.edit('a', { title: 'One' });
  store.edit('a', { title: 'Two' });
  await settle();
  server.allow = false;
  device.goOnline(); // the live list stops here, so nothing corrects the screen
  await settle();
  assert.equal(titles(store), 'Task a');
  assert.equal(store.getState().refusals.length, 1);
  store.dismissRefusal('a');
  assert.deepEqual(store.getState().refusals, []);
});

test('deleting a task that another device already deleted is not an error', async () => {
  const { server, store, device } = setup(task('a'), task('b'));
  store.attach('u', device);
  await settle();
  device.goOffline();
  store.remove('a');
  server.docs.delete('a');
  device.goOnline();
  await settle();
  assert.equal(titles(store), 'Task b');
  assert.deepEqual(store.getState().refusals, []);
});

test('an edit to a task that another device deleted can be saved as a whole task', async () => {
  const { server, store, device } = setup(task('a', { subject: 'Maths' }));
  store.attach('u', device);
  await settle();
  device.goOffline();
  store.edit('a', { title: 'Edited' });
  server.docs.delete('a');
  device.goOnline();
  await settle();
  assert.equal(titles(store), '');
  store.retryRefusal('a');
  await settle();
  assert.equal(server.docs.get('a')!.title, 'Edited');
  assert.equal(server.docs.get('a')!.subject, 'Maths');
});

test('trying again works even before the phone has heard that the task was deleted', async () => {
  const { server, store, device } = setup(task('a', { subject: 'Maths' }), task('b'));
  store.attach('u', device);
  await settle();
  const list = (device as unknown as { emit: () => void }).emit;
  device.emit = () => {}; // nothing new from the server from here
  server.docs.delete('a');
  store.edit('a', { title: 'Edited' });
  await settle();
  assert.equal(store.getState().refusals.length, 1);
  assert.equal(store.get('a')!.title, 'Task a', 'still on the screen');
  store.retryRefusal('a');
  await settle();
  assert.equal(server.docs.get('a')!.title, 'Edited');
  assert.equal(server.docs.get('a')!.subject, 'Maths');
  device.emit = list;
  // If it does exist, only the change is sent
  server.allow = false;
  store.edit('b', { title: 'Mine' });
  await settle();
  server.allow = true;
  server.docs.set('b', { ...server.docs.get('b')!, subject: 'From the laptop' });
  store.reconnect();
  await settle();
  store.retryRefusal('b');
  await settle();
  assert.deepEqual([server.docs.get('b')!.title, server.docs.get('b')!.subject], ['Mine', 'From the laptop']);
  assert.deepEqual(store.getState().refusals, []);
});

test('the live list can be restarted after an error', async () => {
  const { server, device, store } = setup(task('a'));
  server.allow = false;
  store.attach('u', device);
  await settle();
  assert.equal(store.getState().error, 'permission-denied');
  server.allow = true;
  store.reconnect();
  await settle();
  assert.equal(store.getState().error, '');
  assert.equal(titles(store), 'Task a');
});

test('accounts never see each other, and unsent changes wait for their owner', async () => {
  const { phone, device, store } = setup(task('a'));
  store.attach('u', device);
  await settle();
  device.goOffline();
  store.add(draft('mine'));
  store.close();
  store.forget('u');
  assert.equal(phone.values.has('tasks:u'), false);

  store.open('someone-else');
  assert.equal(titles(store), '');
  assert.equal(store.getState().unsynced, 0);
  store.open('u');
  assert.equal(titles(store), 'Task mine');
});

test('two devices that create the same next task keep the version that came first', async () => {
  const { server, phone, device, store } = setup(task('s'));
  store.attach('u', device);
  await settle();
  device.goOffline();
  store.edit('s', { status: 'Completed' }, 'complete');
  store.add(draft('s-1'), 'next');
  store.edit('s-1', { subject: 'Edited offline' });
  assert.equal(titles(store), 'Task s, Task s-1');
  await settle();
  assert.equal(device.queue.length, 1, 'only the completion was handed to Firestore');

  // Meanwhile the laptop created it too, and finished it
  server.docs.set('s-1', task('s-1', { status: 'Completed', updated_at: '2026-12-02T00:00:00.000Z' }));
  const after = device.restart();
  const next = new TaskStore(phone);
  next.attach('u', after);
  after.goOnline();
  await settle();
  assert.equal(server.docs.get('s-1')!.status, 'Completed');
  assert.equal(server.docs.get('s-1')!.subject, 'Edited offline');
  assert.equal(next.getState().unsynced, 0);
});

test('a next task created just after the connection drops does not overwrite the laptop\'s', async () => {
  const { server, device, store } = setup(task('s'));
  store.attach('u', device);
  await settle();
  device.reachable = false; // but Firestore still believes it's online
  store.add(draft('s-1'), 'next');
  store.edit('s-1', { subject: 'Edited here' });
  server.docs.set('s-1', task('s-1', { status: 'Completed' }));
  await settle();
  assert.equal(titles(store), 'Task s, Task s-1');
  assert.deepEqual(store.getState().refusals, []);
  device.goOffline();
  device.goOnline();
  await settle();
  assert.equal(server.docs.get('s-1')!.status, 'Completed');
  assert.equal(server.docs.get('s-1')!.subject, 'Edited here');
  assert.equal(store.getState().unsynced, 0);
});

test('a change made right after the next task was created waits for it', async () => {
  const { server, device, store } = setup(task('s'));
  store.attach('u', device);
  await settle();
  store.add(draft('s-1'), 'next');
  store.edit('s-1', { status: 'Completed' }, 'complete');
  await settle();
  assert.equal(server.docs.get('s-1')!.status, 'Completed');
  assert.deepEqual(store.getState().refusals, []);
  // The same when both were made offline
  device.goOffline();
  store.add(draft('s-2'), 'next');
  store.edit('s-2', { status: 'Completed' }, 'complete');
  await settle();
  device.goOnline();
  await settle();
  assert.equal(server.docs.get('s-2')!.status, 'Completed');
  assert.deepEqual(store.getState().refusals, []);
});

test('the next task is sent once the server is known not to have it', async () => {
  const { server, device, store } = setup(task('s'));
  store.attach('u', device);
  await settle();
  device.goOffline();
  store.add(draft('s-1'), 'next');
  await settle();
  device.goOnline();
  await settle();
  assert.ok(server.docs.has('s-1'));
  store.add(draft('s-2'), 'next');
  await settle();
  assert.ok(server.docs.has('s-2'), 'at once when online');
  assert.equal(store.getState().unsynced, 0);
});

test('changes to one task in the same millisecond keep their order', () => {
  const { store } = setup();
  const fixed = new TaskStore(new Phone(), () => Date.parse('2026-12-27T10:00:00Z'));
  fixed.open('u');
  fixed.add(draft('a'));
  fixed.edit('a', { title: 'Second' });
  fixed.edit('a', { title: 'Third' });
  assert.equal(fixed.get('a')!.title, 'Third');
  assert.equal(fixed.get('a')!.updated_at, '2026-12-27T10:00:00.002Z');
  assert.equal(titles(store), '');
});
