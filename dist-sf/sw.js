/* Ink Studio offline shell. Navigations are network-first so every deploy
   reaches the phone on the next reload; hashed assets are cache-first. */
const CACHE = 'ink-studio-lab-v1';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.url.startsWith('chrome-extension://')) return;
  // The shell cache only owns same-origin assets. Cross-origin requests
  // (icon SVGs, fonts, APIs) go straight to the network: caching opaque
  // responses here would poison later CORS fetches with ERR_FAILED.
  try {
    if (new URL(req.url).origin !== self.location.origin) return;
  } catch (err) {
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'reload' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() =>
          caches
            .open(CACHE)
            .then((c) => c.match('./index.html'))
            .then((hit) => hit || Response.error())
        )
    );
    return;
  }
  const p = new URL(req.url).pathname;
  const isHashed = /\/assets\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(p);
  if (!isHashed) {
    // Unhashed app files (block pages, agent, harness) must never come from a
    // stale cache: network-first with cache fallback only when offline.
    e.respondWith(
      fetch(req, { cache: 'reload' })
        .then((res) => {
          if (res && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true })).then((hit) => hit || Response.error()))
    );
    return;
  }
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && (res.status === 200 || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      } catch (err) {
        throw err;
      }
    })
  );
});
