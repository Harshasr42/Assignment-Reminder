import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { ReminderPlan } from '../services/reminder-plan';

// A button used on a notification, waiting to be saved to the database
export interface ReminderAction {
  id: string;
  uid: string;
  taskId: string;
  type: 'done' | 'undo' | 'focus';
  at: number;
  minutes?: number; // for focus
}

export interface FocusState {
  taskId: string;
  title: string;
  phase: 'focus' | 'break';
  start: number;
  end: number;
}

export interface ReminderStatus {
  notifications: boolean;
  canAsk: boolean; // Android will still show its question
  exact: boolean;
  background: boolean;
  next: number; // the next alarm, or 0
  maker: string;
}

export interface OpenRequest {
  screen: 'task' | 'today' | 'new' | 'progress';
  id?: string;
  text?: string; // shared from another app
}

// The Java side of the app: android/app/src/main/java/com/assignify/app
export interface AssignifyPlugin {
  storeLoad(): Promise<{ entries: Record<string, string> }>;
  storeSet(options: { key: string; value: string | null }): Promise<void>;

  // `complete` is false when only the tasks saved on the phone are known. Then tasks
  // that are in neither the plan nor `known` keep their reminders.
  setReminders(options: { plan: ReminderPlan; complete: boolean; known: string[] }): Promise<void>;
  clearReminders(): Promise<void>;
  takeActions(): Promise<{ actions: ReminderAction[] }>;
  finishActions(options: { ids: string[] }): Promise<void>;
  testReminder(): Promise<void>; // arrives after 10 seconds

  startFocus(options: { taskId: string }): Promise<{ focus?: FocusState }>;
  stopFocus(): Promise<{ focus?: FocusState }>;
  focusState(): Promise<{ focus?: FocusState }>;

  addWidget(): Promise<{ asked: boolean }>; // false if this phone's home screen can't

  reminderStatus(): Promise<ReminderStatus>;
  askForNotifications(): Promise<ReminderStatus>;
  openSettings(options: { screen: 'notifications' | 'exact' | 'background' | 'app' }): Promise<void>;

  // Something was done from a notification, or the focus timer moved on
  addListener(event: 'actions', listener: () => void): Promise<PluginListenerHandle>;
  addListener(event: 'open', listener: (request: OpenRequest) => void): Promise<PluginListenerHandle>;
}

export const isAndroid = Capacitor.getPlatform() === 'android';

export const native = isAndroid ? registerPlugin<AssignifyPlugin>('Assignify') : null;
