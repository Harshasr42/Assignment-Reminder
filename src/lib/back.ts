import { App } from '@capacitor/app';
import { useEffect, useRef } from 'react';
import { isAndroid } from './native';

// Whatever opened last closes first
const handlers: { current: () => void }[] = [];

export function goBack(): boolean {
  const top = handlers[handlers.length - 1];
  top?.current();
  return !!top;
}

export function useBack(handler: () => void, active = true): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    handlers.push(ref);
    return () => {
      handlers.splice(handlers.indexOf(ref), 1);
    };
  }, [active]);
}

export function listenForBack(): void {
  if (!isAndroid) return;
  App.addListener('backButton', () => {
    if (!goBack()) App.minimizeApp();
  });
}
