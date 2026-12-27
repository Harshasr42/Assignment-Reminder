const CACHE_PREFIXES = ['cutie-tasks-', 'assignify-'];
const CACHE_NAME = 'assignify-v2';
const APP_SHELL = ['/', '/manifest.json'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map(url => new Request(url, { cache: 'reload' })));
    // Cache the scripts and styles this HTML needs, so an offline start is complete.
    const html = await (await cache.match('/')).text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1]);
    await cache.addAll(assets);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    const old = names.filter(name => name !== CACHE_NAME && CACHE_PREFIXES.some(prefix => name.startsWith(prefix)));
    await Promise.all(old.map(name => caches.delete(name)));
    await self.clients.claim();

    // The v1 worker could serve old HTML whose scripts no longer exist. That page
    // cannot repair itself, so reload any page it left open.
    if (old.includes('cutie-tasks-v1')) {
      const pages = await self.clients.matchAll({ type: 'window' });
      pages.forEach(page => { page.navigate(page.url).catch(() => {}); });
    }
  })());
});

async function networkFirstPage(event) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(event.request);
    if (response.ok && new URL(event.request.url).pathname === '/') {
      event.waitUntil(cache.put('/', response.clone()));
    }
    return response;
  } catch (error) {
    const cached = await cache.match('/');
    if (cached) return cached;
    throw error;
  }
}

// Built asset names contain a content hash, so a cached copy is never out of date.
async function cacheFirstAsset(event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(cache.put(event.request, response.clone()));
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(event));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirstAsset(event));
  } else if (url.pathname === '/manifest.json') {
    event.respondWith(fetch(request).catch(async error => {
      const cached = await caches.match(request);
      if (cached) return cached;
      throw error;
    }));
  }
});
