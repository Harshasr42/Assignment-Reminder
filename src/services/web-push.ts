// Push notifications for browsers. The Android app never loads this file.
import { addDoc, collection, doc, getDocs, query, Timestamp, updateDoc, where } from 'firebase/firestore';
import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import { app, db } from '../../firebase-config';

export async function startWebPush(userId: string): Promise<void> {
  if (!('serviceWorker' in navigator) || !('Notification' in window)) return;
  const messaging = getMessaging(app);
  if ((await Notification.requestPermission()) !== 'granted') return;

  const token = await getToken(messaging, { vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY || '' });
  if (token) await saveToken(userId, token);

  onMessage(messaging, (payload) => {
    new Notification(payload.notification?.title || 'Assignment reminder', {
      body: payload.notification?.body || 'You have an assignment due soon.',
      tag: 'assignment-reminder',
    });
  });
}

async function saveToken(userId: string, token: string): Promise<void> {
  const tokens = collection(db, 'user_tokens');
  const known = await getDocs(query(tokens, where('user_id', '==', userId), where('token', '==', token)));
  const now = Timestamp.now();
  if (known.empty) await addDoc(tokens, { user_id: userId, token, platform: 'web', created_at: now, updated_at: now });
  else await updateDoc(doc(tokens, known.docs[0].id), { updated_at: now });
}
