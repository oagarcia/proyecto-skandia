// Only shows notifications. It has no fetch handler, so it never caches pages or personal data.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let message = {};
  try {
    message = event.data?.json() ?? {};
  } catch {
    // Safari cancels the permission of sites that receive a push and show nothing
  }
  event.waitUntil(self.registration.showNotification(message.title ?? 'Skandia Intelligence', {
    body: message.body ?? 'Abre la app para ver tus alertas.',
    icon: '/icon-192.png',
    tag: 'harvest-alert',
    renotify: true,
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const [client] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    return client ? client.focus() : self.clients.openWindow('/');
  })());
});
