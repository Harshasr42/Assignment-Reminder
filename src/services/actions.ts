import { store } from '../data/store';
import { isDone, type Assignment } from '../types';

export function complete(task: Assignment, at = Date.now()): void {
  if (isDone(task)) return;
  store.edit(task.id, { status: 'Completed', completed_at: new Date(at).toISOString() }, 'complete');
}

export function reopen(task: Assignment): void {
  store.edit(task.id, { status: 'Pending', completed_at: null }, 'reopen');
}
