/* Service worker do app do entregador: só recebe push e abre o app ao tocar. Sem cache de páginas. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = data.title || "Nova entrega";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "Toque para abrir o app.",
      tag: data.tag || "delivery",
      icon: "/entregador/icon-192.png",
      badge: "/entregador/icon-192.png",
      vibrate: [250, 120, 250, 120, 400],
      renotify: true,
      requireInteraction: true,
      data: { url: data.url || "/entregador" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/entregador";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.includes("/entregador") && "focus" in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
