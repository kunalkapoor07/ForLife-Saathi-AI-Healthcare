// Shows an alert when an urgent message arrives. The push itself is empty, so the
// words are fixed here: never a name, a symptom or a clinic. It stores nothing.
self.addEventListener('push', (event) => {
  event.waitUntil(self.registration.showNotification('Urgent item in Saathi', {
    body: 'Open Saathi to see it.',
    icon: '/icon-192.png',
    tag: 'saathi-urgent',
    renotify: true,
    requireInteraction: true,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const clinic = tabs.find((tab) => new URL(tab.url).pathname.startsWith('/clinic'));
    if (!clinic) return self.clients.openWindow('/clinic?followup=urgent');
    clinic.postMessage('show-urgent');
    return clinic.focus();
  })());
});
