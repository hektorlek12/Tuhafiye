// Basit PWA servis çalışanı.
// Sayfa kabuğunu önbelleğe alır (çevrimdışı açılış sayfası), veri/API isteklerine ASLA dokunmaz.
const CACHE = "shell-v3";
// Site kök adreste ya da alt adreste (/depo-adi/) olabilir; yol, servis çalışanının kapsamından alınır.
const BASE = new URL(self.registration.scope).pathname; // "/" veya "/depo-adi/"
const BASE_NO_SLASH = BASE.replace(/\/+$/, "");
const appUrl = (u) => (u && u.startsWith("/") && !u.startsWith("//") ? BASE_NO_SLASH + u : (u || BASE));
const SHELL = [BASE, BASE + "manifest.webmanifest", BASE + "icon-192.png", BASE + "icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase, görseller vb. doğrudan ağdan
  if (url.pathname.startsWith(BASE + "api/")) return;
  // Sayfa gezintisi: önce ağ, olmazsa önbellekteki ana sayfa
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match(BASE)));
    return;
  }
  // Derlenmiş statik dosyalar (/assets/xxx-hash.js): önce önbellek
  if (url.pathname.startsWith(BASE + "assets/") || /\.(png|svg|ico|woff2?)$/.test(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
});

// Sunucudan gelen Web Push: tarayıcı kapalıyken de cihaza bildirim düşer.
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (_) { d = { body: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(d.title || "Bildirim", {
    body: d.body || "",
    icon: BASE + "icon-192.png",
    badge: BASE + "icon-192.png",
    tag: d.tag || undefined,
    data: { url: appUrl(d.url) },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || BASE;
  const external = /^https?:\/\//i.test(targetUrl) && !targetUrl.startsWith(self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      if (!external) {
        for (const client of clients) {
          if ("focus" in client) {
            client.focus();
            if ("navigate" in client) return client.navigate(targetUrl);
            return client;
          }
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
