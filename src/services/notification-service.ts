import { PushNotifications } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';
import { requestNotificationPermission, onForegroundMessage } from '../../firebase-config';
import { doc, updateDoc, addDoc, collection, query, where, getDocs, Timestamp } from 'firebase/firestore';
import { db } from '../../firebase-config';

type Priority = 'Low' | 'Medium' | 'High';

interface AssignmentReminderInfo {
  id: string;
  title: string;
  deadline: string;
  priority: Priority;
}

const NOTIFICATION_MAP_KEY = 'assignify_notification_map';

export class NotificationService {
  private fcmToken: string | null = null;
  private foregroundUnsubscribe: (() => void) | null = null;

  async initialize(userId: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      // Native platform (iOS/Android)
      await this.initializeNative(userId);
    } else {
      // Web platform
      await this.initializeWeb(userId);
    }
  }

  private async initializeNative(userId: string): Promise<void> {
    // For native, we use local notifications instead of FCM to avoid paid plans.
    const permStatus = await LocalNotifications.checkPermissions();
    if (permStatus.display !== 'granted') {
      const result = await LocalNotifications.requestPermissions();
      if (result.display !== 'granted') {
        console.warn('Local notification permission denied');
      }
    }
  }

  private async initializeWeb(userId: string): Promise<void> {
    // Request permission and get token
    const token = await requestNotificationPermission();
    if (token) {
      this.fcmToken = token;
      await this.saveTokenToFirestore(userId, token);
    }

    // Listen for foreground messages
    this.foregroundUnsubscribe = onForegroundMessage((payload) => {
      this.showLocalNotification(
        payload.notification?.title || 'Assignment Reminder',
        payload.notification?.body || 'You have an assignment due soon!'
      );
    });
  }

  private async saveTokenToFirestore(userId: string, token: string): Promise<void> {
    try {
      // Save token to user's document in Firestore
      const userTokensRef = collection(db, 'user_tokens');
      const q = query(userTokensRef, where('user_id', '==', userId), where('token', '==', token));
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        await addDoc(userTokensRef, {
          user_id: userId,
          token: token,
          platform: Capacitor.getPlatform(),
          created_at: Timestamp.now(),
          updated_at: Timestamp.now()
        });
      } else {
        // Update existing token
        const tokenDoc = snapshot.docs[0];
        await updateDoc(doc(db, 'user_tokens', tokenDoc.id), {
          updated_at: Timestamp.now()
        });
      }
    } catch (error) {
      console.error('Error saving token to Firestore:', error);
    }
  }

  private showLocalNotification(title: string, body: string): void {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/icon.png',
        badge: '/icon.png',
        tag: 'assignment-reminder',
        requireInteraction: false
      });
    }
  }

  getToken(): string | null {
    return this.fcmToken;
  }

  cleanup(): void {
    if (this.foregroundUnsubscribe) {
      this.foregroundUnsubscribe();
      this.foregroundUnsubscribe = null;
    }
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
