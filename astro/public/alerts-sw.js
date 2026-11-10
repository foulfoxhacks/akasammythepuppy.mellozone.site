// The service worker for go-live alerts (live-alerts.js turns them on). It only shows notifications:
// it has no fetch handler, so it never touches page loads or caching.
//
// Pushes arrive empty. The notification's words come from /api/alerts/latest, so nothing about the
// alert has to travel through the browser's push service.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let alert = {};
    try {
      const response = await fetch('/api/alerts/latest', { cache: 'no-store' });
      if (response.ok) alert = await response.json();
    } catch {
      // Offline or unreachable: the notification still says the stream started.
    }
    await self.registration.showNotification(alert.title || 'Sammy is live!', {
      body: alert.body || 'Streaming now on Twitch. Come hang out.',
      icon: '/assets/images/site-logo-192.webp',
      tag: 'sammy-live',
      renotify: true,
      data: { url: alert.url || '/live/' }
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only ever opens a page on this site.
  const target = new URL(event.notification.data?.url || '/live/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : new URL('/live/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => client.url === url);
    return open ? open.focus() : self.clients.openWindow(url);
  })());
});
