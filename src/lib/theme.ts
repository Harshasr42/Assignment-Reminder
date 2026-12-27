import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { useSyncExternalStore } from 'react';
import { isAndroid } from './native';

// Classic is the app's first look and always light. Modern follows the phone's dark
// theme. The choice belongs to this phone, so it needs no account and no connection.
export type Theme = 'classic' | 'modern';

const listeners = new Set<() => void>();

// index.html sets it before anything is drawn, with the same key
const current = (): Theme => (document.documentElement.dataset.theme === 'modern' ? 'modern' : 'classic');

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useTheme = () => useSyncExternalStore(subscribe, current);

// Dark icons on a light screen, even while the phone is in dark mode
export function matchSystemBars(): void {
  if (!isAndroid) return;
  SystemBars.setStyle({ style: current() === 'classic' ? SystemBarsStyle.Light : SystemBarsStyle.Default }).catch(() => {});
}

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('assignify-theme', theme);
  } catch {
    // It still applies until the app is closed
  }
  matchSystemBars();
  listeners.forEach((listener) => listener());
}
