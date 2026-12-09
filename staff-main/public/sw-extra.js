/* Galaxy STAFF Service — Service Worker Background Sync & Native Phone Push Extension */

self.addEventListener('sync', (event) => {
  if (event.tag === 'galaxy-offline-sync') {
    event.waitUntil(
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((clients) => {
          for (const client of clients) {
            client.postMessage({ type: 'TRIGGER_OFFLINE_SYNC', tag: event.tag });
          }
        })
        .catch(() => {})
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Galaxy STAFF Service',
    body: 'มีการอัปเดตใหม่ในระบบ',
    url: '/',
    targetView: 'home',
    tag: 'galaxy-push',
    image: '/pwa-512x512.png',
    urgent: false,
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || parsed.message || payload.body,
        url: parsed.url || '/',
        targetView: parsed.targetView || 'home',
        tag: parsed.tag || parsed.id || 'galaxy-push',
        image: parsed.image || parsed.imageUrl || '/pwa-512x512.png',
        urgent: parsed.priority === 'urgent' || Boolean(parsed.urgent),
      };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      image: payload.image,
      vibrate: payload.urgent ? [220, 90, 220, 90, 250] : [150, 75, 150],
      tag: payload.tag,
      renotify: true,
      requireInteraction: payload.urgent,
      data: { url: payload.url, targetView: payload.targetView },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetView = typeof data.targetView === 'string' ? data.targetView : 'home';
  const targetUrl = typeof data.url === 'string' ? data.url : '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ('focus' in client) {
            client.postMessage({
              type: 'OPEN_NOTIFICATION_VIEW',
              targetView,
              url: targetUrl,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          const dest = targetView && targetView !== 'home' ? `/#view=${encodeURIComponent(targetView)}` : targetUrl;
          return self.clients.openWindow(dest);
        }
        return undefined;
      })
      .catch(() => {})
  );
});
