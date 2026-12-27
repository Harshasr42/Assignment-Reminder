import { useEffect, useState, useSyncExternalStore } from 'react';
import { native, type FocusState } from '../lib/native';

// The timer runs in Android, so it goes on while the app is closed

let focus: FocusState | null = null;
const listeners = new Set<() => void>();

function set(next: FocusState | null) {
  if (JSON.stringify(next) === JSON.stringify(focus)) return;
  focus = next;
  listeners.forEach((listener) => listener());
}

export async function refreshFocus(): Promise<void> {
  if (native) set((await native.focusState()).focus ?? null);
}

export async function startFocus(taskId: string): Promise<void> {
  if (native) set((await native.startFocus({ taskId })).focus ?? null);
}

export async function stopFocus(): Promise<void> {
  if (native) set((await native.stopFocus()).focus ?? null);
}

export const useFocus = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => focus);

// Seconds left, counted from the end time so it's right after a pause
export function useCountdown(end: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [end]);
  return Math.max(0, Math.ceil((end - now) / 1000));
}

export const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function focusTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${minutes} min`;
}
