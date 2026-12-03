// ScoreSync Service Worker v19
const CACHE_STATIC = 'scoresync-static-v19';
const CACHE_FONTS  = 'scoresync-fonts-v8';

const STATIC_ASSETS = [
  '/tailwind.css',
  '/fa.embedded.css',
  '/manifest.json',
  '/scoresync-logo.png',
  '/icon.png',
];

self.addEventListener('install', function(e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_STATIC)
      .then(function(c) { return c.addAll(STATIC_ASSETS); })
      .catch(function() {})
  );
});

self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys()
      .then(function(keys) {
        return Promise.all(
          keys.filter(function(k) { return k !== CACHE_STATIC && k !== CACHE_FONTS; })
              .map(function(k) { return caches.delete(k); })
        );
      })
      .then(function() { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e) {
  if (e.request.method !== 'GET') return;

  var url = new URL(e.request.url);

  // Never intercept /api/ routes
  if (url.pathname.startsWith('/api/')) return;

  // Google Fonts - cache on first load
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.open(CACHE_FONTS).then(function(cache) {
        return cache.match(e.request).then(function(cached) {
          if (cached) return cached;
          return fetch(e.request).then(function(res) {
            if (res.ok) cache.put(e.request, res.clone());
            return res;
          }).catch(function() { return new Response('', { status: 503 }); });
        });
      })
    );
    return;
  }

  // Tailwind CDN - cache on first load
  if (url.hostname === 'cdn.tailwindcss.com') {
    e.respondWith(
      caches.open(CACHE_STATIC).then(function(cache) {
        return cache.match(e.request).then(function(cached) {
          if (cached) return cached;
          return fetch(e.request).then(function(res) {
            if (res.ok) cache.put(e.request, res.clone());
            return res;
          }).catch(function() { return new Response('', { status: 503 }); });
        });
      })
    );
    return;
  }

  // Local static assets - cache first
  var isStatic = STATIC_ASSETS.some(function(s) { return url.pathname === s; })
    || url.pathname.startsWith('/webfonts/');

  if (isStatic) {
    e.respondWith(
      caches.match(e.request).then(function(cached) {
        if (cached) return cached;
        return fetch(e.request).then(function(res) {
          if (res.ok) {
            var resClone = res.clone();
            caches.open(CACHE_STATIC).then(function(c) { c.put(e.request, resClone); });
          }
          return res;
        }).catch(function() { return new Response('', { status: 503 }); });
      })
    );
    return;
  }

  // Everything else - network only
});

// Web Push
self.addEventListener('push', function(e) {
  var data = e.data ? e.data.json() : {};
  var title = data.title || 'ScoreSync';
  var options = {
    body: data.body || '',
    icon: data.icon || '/icon.png',
    badge: data.badge || '/icon.png',
    data: { url: data.url || '/' },
    vibrate: [200, 100, 200],
    tag: 'scoresync-notif',
    renotify: true,
  };
  e.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function(e) {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window' }).then(function(clientList) {
      var url = (e.notification.data && e.notification.data.url) || '/dashboard';
      for (var i = 0; i < clientList.length; i++) {
        if (clientList[i].url.includes(url) && 'focus' in clientList[i]) {
          return clientList[i].focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
