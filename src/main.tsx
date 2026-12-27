import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {Capacitor} from '@capacitor/core';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The native app already ships its files in the APK. A service worker there can
// outlive an update and serve old HTML, so remove it and only its own caches.
async function removeNativeServiceWorker() {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map(registration => registration.unregister()));
  const names = await caches.keys();
  await Promise.all(
    names
      .filter(name => name.startsWith('cutie-tasks-') || name.startsWith('assignify-'))
      .map(name => caches.delete(name)),
  );
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (Capacitor.isNativePlatform()) {
      removeNativeServiceWorker().catch(err => {
        console.warn('ServiceWorker cleanup failed:', err);
      });
    } else {
      navigator.serviceWorker.register('/sw.js').catch(err => {
        console.warn('ServiceWorker registration failed:', err);
      });
    }
  });
}
