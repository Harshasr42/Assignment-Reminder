import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { store } from '../src/data/store';
import type { Backend } from '../src/data/task-store';
import { complete, completeAll, continueSeries, findOrCreate, remove, reopen, skip } from '../src/services/actions';
import type { Assignment } from '../src/types';

console.error = () => {}; // there is no browser storage here
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const silent: Backend = {
  listen: (_uid, next) => { queueMicrotask(() => next([], false)); return () => {}; },
  write: () => new Promise(() => {}), settled: async () => {}, reconnect: async () => {},
};
const list = () => store.getState().tasks.map((t) => `${t.id}${t.status === 'Completed' ? '*' : ''}`).sort().join(' ');
const add = (id: string, deadline: string, extra: Partial<Assignment> = {}) => {
  store.add({ id, title: id, description: '', subject: '', priority: 'Medium', status: 'Pending', deadline, ...extra });
  return store.get(id)!;
};
const weekly = (deadline: string) => add('s', deadline, { series_id: 's', repeat: { every: 'week' } });

let account = 0; // unsent changes stay with their account, so each test needs its own
beforeEach(async () => {
  store.close();
  store.attach(`u${++account}`, silent);
  await new Promise((resolve) => setTimeout(resolve));
});

test('finishing a repeating task creates the next one, and undo takes it back', () => {
  const undo = complete(weekly(inDays(2)));
  assert.equal(list(), 's* s-1');
  undo();
  assert.equal(list(), 's');
  complete(store.get('s')!);
  complete(store.get('s-1')!);
  assert.equal(list(), 's* s-1* s-2');
});

test('undo keeps the next one if it was already changed', () => {
  const undo = complete(weekly(inDays(2)));
  store.edit('s-1', { description: 'My notes' });
  undo();
  assert.equal(list(), 's s-1');
});

test('doing the same thing twice changes nothing', () => {
  const task = weekly(inDays(2));
  complete(task);
  const before = store.getState().unsynced;
  complete(store.get('s')!);
  assert.equal(store.getState().unsynced, before);
});

test('finishing an old one does not create a second next one', () => {
  const task = weekly(inDays(-10));
  continueSeries(Date.now());
  assert.equal(list(), 's s-1 s-2');
  continueSeries(Date.now());
  assert.equal(list(), 's s-1 s-2');
  complete(task);
  assert.equal(list(), 's* s-1 s-2');
});

test('skipping one goes on with the next, and undo puts everything back', () => {
  const undo = skip(weekly(inDays(2)));
  assert.equal(list(), 's-1');
  undo();
  assert.equal(list(), 's');
  remove(store.get('s')!);
  assert.equal(list(), '');
});

test('a reminder for a task that is not in the list yet creates it', () => {
  weekly(inDays(2));
  assert.equal(findOrCreate('s-2')?.id, 's-2');
  assert.equal(findOrCreate('unknown'), undefined);
  assert.equal(list(), 's s-2');
});

test('finishing many at once can be undone at once', () => {
  const tasks = [add('a', inDays(-40)), add('b', inDays(-50))];
  const undo = completeAll(tasks);
  assert.equal(list(), 'a* b*');
  undo();
  assert.equal(list(), 'a b');
  reopen(store.get('a')!);
  assert.equal(store.get('a')!.completed_at, undefined);
});
