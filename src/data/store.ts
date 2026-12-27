import { useSyncExternalStore } from 'react';
import { storage } from '../lib/storage';
import { TaskStore } from './task-store';
import { UserStore } from './user-data';

export const store = new TaskStore(storage);
export const useTasks = () => useSyncExternalStore(store.subscribe, store.getState);

export const userStore = new UserStore(storage);
export const useUserData = () => useSyncExternalStore(userStore.subscribe, userStore.getState);
