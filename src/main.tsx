import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { startSession } from './data/session';
import { listenForBack } from './lib/back';
import { isAndroid } from './lib/native';
import { loadStorage } from './lib/storage';
import { matchSystemBars } from './lib/theme';
import { ErrorBoundary } from './ui/ErrorBoundary';
import './index.css';

// Android enlarges all text by the size chosen in its settings. The tab bar has a fixed
// height, so its labels need to know by how much.
function measureTextZoom() {
  const probe = document.body.appendChild(document.createElement('span'));
  probe.style.fontSize = '100px';
  const zoom = parseFloat(getComputedStyle(probe).fontSize) / 100;
  probe.remove();
  document.documentElement.style.setProperty('--text-zoom', String(zoom || 1));
}

function start() {
  measureTextZoom();
  matchSystemBars();
  try {
    loadStorage();
  } catch {
    // The server still has the tasks
    console.error('Saved data could not be read');
  }
  startSession();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
  listenForBack();
}

start();

// The Android app ships its files in the APK. A service worker there can outlive an
// update and serve old HTML, so remove it and only its own caches.
async function removeNativeServiceWorker() {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map((registration) => registration.unregister()));
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith('cutie-tasks-') || name.startsWith('assignify-'))
      .map((name) => caches.delete(name)),
  );
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (isAndroid) {
      removeNativeServiceWorker().catch((err) => {
        console.warn('ServiceWorker cleanup failed:', err);
      });
    } else {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('ServiceWorker registration failed:', err);
      });
    }
  });
}
