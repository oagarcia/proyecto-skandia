// Only shows notifications. It has no fetch handler, so it never caches pages or personal data.

// Same as `routes.harvest` in src/config/navigation.ts
const ALERTS_PATH = '/asegurar-ganancias';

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
    if (!client) return self.clients.openWindow(ALERTS_PATH);
    await client.focus();
    // Reloading the section would discard a form in progress
    if (new URL(client.url).pathname !== ALERTS_PATH) await client.navigate(ALERTS_PATH);
  })());
});
