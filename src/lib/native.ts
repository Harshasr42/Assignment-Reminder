import { Capacitor, registerPlugin } from '@capacitor/core';

// The Java side of the app: android/app/src/main/java/com/assignify/app
export interface AssignifyPlugin {
  storeLoad(): Promise<{ entries: Record<string, string> }>;
  storeSet(options: { key: string; value: string | null }): Promise<void>;
}

export const isAndroid = Capacitor.getPlatform() === 'android';

export const native = isAndroid ? registerPlugin<AssignifyPlugin>('Assignify') : null;
