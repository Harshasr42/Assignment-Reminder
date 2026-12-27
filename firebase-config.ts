import { initializeApp } from 'firebase/app';
import { Capacitor } from '@capacitor/core';
import { initializeAuth, browserLocalPersistence, indexedDBLocalPersistence } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager
} from 'firebase/firestore';

// Firebase configuration - Replace with your actual config
// Get this from Firebase Console > Project Settings > General > Your apps
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "your-api-key",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "your-project.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "your-project-id",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "your-project.appspot.com",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "123456789",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "your-app-id",
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-XXXXXXXXXX"
};

const SESSION_CHECK_MS = 1500;

// Before restoring a saved session, Auth asks the server about the user and waits up
// to 30 seconds for the answer. Until then Firestore can't even read its offline copy.
// Auth keeps the session after a network failure but signs the user out after any other
// error, so a slow or broken server has to look like a network failure here.
function limitSessionCheck(): () => void {
  const originalFetch = window.fetch;
  const offline = () => new TypeError('Session check gave up');
  const deadline = new Promise<never>((_, reject) => {
    setTimeout(() => reject(offline()), SESSION_CHECK_MS);
  });
  deadline.catch(() => {});

  window.fetch = (input, init) => {
    const request = originalFetch.call(window, input, init);
    const url = input instanceof Request ? input.url : String(input);
    if (!/(identitytoolkit|securetoken)\.googleapis\.com/.test(url)) return request;
    const answer = request.then((response) => {
      if (response.status >= 500 || response.status === 429) throw offline();
      return response;
    });
    return Promise.race([answer, deadline]);
  };
  return () => { window.fetch = originalFetch; };
}

// Initialize Firebase
export const app = initializeApp(firebaseConfig);

const sessionRestored = limitSessionCheck();

// getAuth() would also load Google's popup sign-in iframe, and on mobile it waits
// for that before restoring the session. This app only uses email and password.
// Both stores are listed so sessions saved by earlier versions are kept.
export const auth = initializeAuth(app, {
  persistence: [browserLocalPersistence, indexedDBLocalPersistence]
});

auth.authStateReady().finally(sessionRestored);

// Keep assignments and unsent changes on the device between launches. The native
// app has a single WebView, so it can safely take over the cache after being killed.
export const db = initializeFirestore(app, {
  ignoreUndefinedProperties: true,
  localCache: persistentLocalCache({
    tabManager: Capacitor.isNativePlatform()
      ? persistentSingleTabManager({ forceOwnership: true })
      : persistentMultipleTabManager()
  })
});
