/* ============================================
 * Streams Web Push Service Worker
 * Handles push notification display and click navigation
 * ============================================ */

// Listen for push events
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = {
      title: 'Streams',
      body: event.data.text(),
      url: '/',
    };
  }

  const title = payload.title || 'Streams';
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/icon-192x192.png',
    badge: '/badge-72x72.png',
    tag: payload.tag || 'streams-notification',
    renotify: true,
    vibrate: [100, 50, 100],
    data: {
      url: payload.url || '/',
      ...payload.data,
    },
    actions: payload.actions || [],
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// Listen for notification click events
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const url = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // Check if there's already a window open — focus it
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.focus();
          client.navigate(url);
          return;
        }
      }
      // Otherwise open a new window
      if (clients.openWindow) {
        return clients.openWindow(url);
      }
    })
  );
});

// Listen for notification close (for analytics if needed)
self.addEventListener('notificationclose', (_event) => {
  // Notification dismissed by user
});

// Keep service worker alive with periodic sync (optional)
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'keep-alive') {
    event.waitUntil(Promise.resolve());
  }
});
