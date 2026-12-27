import { useSyncExternalStore } from 'react';
import { storage } from '../lib/storage';
import { TaskStore } from './task-store';

export const store = new TaskStore(storage);
export const useTasks = () => useSyncExternalStore(store.subscribe, store.getState);
