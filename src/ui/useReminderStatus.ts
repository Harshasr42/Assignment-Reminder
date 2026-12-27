import { App } from '@capacitor/app';
import { useCallback, useEffect, useState } from 'react';
import { native, type ReminderStatus } from '../lib/native';
import { storage } from '../lib/storage';

const ASKED = 'asked-for-notifications';

// What Android allows, checked again whenever the user comes back from its settings.
// Asks for permission once. After a refusal, the app shows a banner instead.
export function useReminderStatus() {
  const [status, setStatus] = useState<ReminderStatus | null>(null);

  const refresh = useCallback(async () => {
    if (native) setStatus(await native.reminderStatus());
  }, []);

  useEffect(() => {
    if (!native) return;
    const { reminderStatus, askForNotifications } = native;
    (async () => {
      const first = await reminderStatus();
      if (first.notifications || !first.canAsk || storage.get(ASKED)) return setStatus(first);
      storage.set(ASKED, true);
      setStatus(await askForNotifications());
    })().catch(() => console.warn('Reminder status is not available'));
    const listener = App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) refresh().catch(() => {});
    });
    return () => {
      listener.then((handle) => handle.remove());
    };
  }, [refresh]);

  const allow = async () => {
    if (!native || !status) return;
    if (status.canAsk) setStatus(await native.askForNotifications());
    else await native.openSettings({ screen: 'notifications' });
  };

  return { status, refresh, allow };
}
