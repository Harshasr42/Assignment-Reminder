import { store } from '../data/store';
import { newId } from '../lib/util';
import { isDone, type Assignment } from '../types';
import { isLast, nextTask, overdueSeries, tasksAfter, upcomingInSeries } from './repeat';

// What the user can do with a task. Each returns a function that undoes it.

type Undo = () => void;

const createNext = (tasks: ReturnType<typeof tasksAfter>) => {
  const missing = tasks.filter((task) => !store.get(task.id));
  missing.forEach((task) => store.add(task, 'next'));
  return missing.map((task) => task.id);
};

const following = (task: Assignment, now: number) => (isLast(task, store.getState().tasks) ? tasksAfter(task, now) : []);

export function complete(task: Assignment, at = Date.now()): Undo {
  if (isDone(task)) return () => {};
  const next = following(task, at);
  store.edit(task.id, { status: 'Completed', completed_at: new Date(at).toISOString() }, 'complete');
  createNext(next);
  return () => reopen(task);
}

export function reopen(task: Assignment): void {
  store.edit(task.id, { status: 'Pending', completed_at: null }, 'reopen');
  // The next one only exists because this one was done. Keep it if it was used already.
  const fresh = nextTask(task);
  const next = fresh && store.get(fresh.id);
  const unchanged = next && Object.entries(fresh).every(([key, value]) => JSON.stringify(next[key as keyof Assignment]) === JSON.stringify(value));
  if (unchanged) store.remove(next.id);
}

export function remove(task: Assignment): Undo {
  const latest = store.get(task.id) ?? task;
  store.remove(task.id);
  return () => store.restore(latest);
}

// Deletes this one and goes on with the next
export function skip(task: Assignment): Undo {
  const created = createNext(following(task, Date.now()));
  const undoRemove = remove(task);
  return () => {
    undoRemove();
    created.forEach((id) => store.remove(id));
  };
}

export function completeAll(tasks: Assignment[]): Undo {
  const undo = tasks.map((task) => complete(task));
  return () => undo.forEach((run) => run());
}

// A reminder can come for a repeating task that isn't in the list yet
export function findOrCreate(id: string): Assignment | undefined {
  const known = store.get(id);
  if (known) return known;
  const upcoming = upcomingInSeries(store.getState().tasks).find((task) => task.id === id);
  if (upcoming) store.add(upcoming, 'next');
  return store.get(id);
}

// When the deadline of a repeating task has passed, the next one appears next to it
export function continueSeries(now: number): void {
  const { tasks, source, offline } = store.getState();
  if (source === 'server' && !offline) createNext(overdueSeries(tasks, now));
}

export function addChecklistItem(task: Assignment, text: string): void {
  store.edit(task.id, { checklist: [...(task.checklist ?? []), { id: newId().slice(0, 8), text, done: false }] });
}

export function toggleChecklistItem(task: Assignment, itemId: string): void {
  const checklist = task.checklist?.map((item) => (item.id === itemId ? { ...item, done: !item.done } : item));
  if (checklist) store.edit(task.id, { checklist });
}

export function removeChecklistItem(task: Assignment, itemId: string): void {
  const checklist = task.checklist?.filter((item) => item.id !== itemId) ?? [];
  store.edit(task.id, { checklist: checklist.length ? checklist : null });
}
