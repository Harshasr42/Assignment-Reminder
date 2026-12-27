import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';

type Priority = 'Low' | 'Medium' | 'High';

interface AssignmentReminderInfo {
  id: string;
  title: string;
  deadline: string;
  priority: Priority;
}

const NOTIFICATION_MAP_KEY = 'assignify_notification_map';

export class NotificationService {
  // Local notifications, because push needs a paid Firebase plan
  async initialize(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    const permStatus = await LocalNotifications.checkPermissions();
    if (permStatus.display !== 'granted') await LocalNotifications.requestPermissions();
  }

  private loadNotificationMap(): Record<string, number[]> {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(NOTIFICATION_MAP_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  private saveNotificationMap(map: Record<string, number[]>): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(NOTIFICATION_MAP_KEY, JSON.stringify(map));
    } catch {
      // ignore storage errors
    }
  }

  async scheduleAssignmentReminders(info: AssignmentReminderInfo): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;

    const permStatus = await LocalNotifications.checkPermissions();
    if (permStatus.display !== 'granted') {
      const result = await LocalNotifications.requestPermissions();
      if (result.display !== 'granted') {
        console.warn('Local notification permission denied');
        return;
      }
    }

    const map = this.loadNotificationMap();
    const existingIds = map[info.id] || [];
    if (existingIds.length > 0) {
      await LocalNotifications.cancel({
        notifications: existingIds.map((id) => ({ id })),
      });
    }

    const notifications: { id: number; title: string; body: string; schedule: { at: Date } }[] = [];
    const now = Date.now();
    const deadline = new Date(info.deadline).getTime();

    const offsets = [
      3 * 24 * 60 * 60 * 1000, // 3 days
      24 * 60 * 60 * 1000,     // 1 day
      6 * 60 * 60 * 1000,      // 6 hours
      60 * 60 * 1000,          // 1 hour
      15 * 60 * 1000,          // 15 minutes
      0,                       // at deadline
    ];

    let baseId = Math.floor(Date.now() % 1000000000);
    const newIds: number[] = [];

    for (const offset of offsets) {
      const at = deadline - offset;
      if (at > now) {
        const id = baseId++;
        newIds.push(id);
        const when = new Date(at);
        const body =
          offset === 0
            ? 'Assignment is due now!'
            : offset >= 24 * 60 * 60 * 1000
            ? `Due in ${Math.round(offset / (24 * 60 * 60 * 1000))} day(s).`
            : offset >= 60 * 60 * 1000
            ? `Due in ${Math.round(offset / (60 * 60 * 1000))} hour(s).`
            : `Due in ${Math.round(offset / (60 * 1000))} minutes.`;

        notifications.push({
          id,
          title: info.title,
          body,
          schedule: { at: when },
        });
      }
    }

    if (notifications.length === 0) return;

    await LocalNotifications.schedule({ notifications });
    map[info.id] = newIds;
    this.saveNotificationMap(map);
  }

  async cancelAssignmentReminders(assignmentId: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    const map = this.loadNotificationMap();
    const ids = map[assignmentId] || [];
    if (ids.length > 0) {
      await LocalNotifications.cancel({
        notifications: ids.map((id) => ({ id })),
      });
    }
    delete map[assignmentId];
    this.saveNotificationMap(map);
  }
}

export const notificationService = new NotificationService();
