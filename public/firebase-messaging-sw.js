// Firebase's Web Push subscription uses this custom service worker.
// No fetch handler; activate updates promptly so installed PWAs get the new receiver.
const DIAGNOSTIC_CACHE = "tsurilogue-growth-push-diagnostic-v1";
const DIAGNOSTIC_PATH = "/__tsurilogue-local-push-diagnostic";
self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function storeGrowthDiagnostic(record) {
  // Local-only, no token, user ID, title/body, or backend call.
  try {
    const cache = await caches.open(DIAGNOSTIC_CACHE);
    await cache.put(new URL(DIAGNOSTIC_PATH, self.location.origin).href, new Response(JSON.stringify(record), { headers: { "Content-Type": "application/json" } }));
  } catch { /* diagnostic storage must never prevent showing a notification */ }
  try {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) client.postMessage({ type: "TSURILOGUE_GROWTH_PUSH_DIAGNOSTIC", record });
  } catch { /* the app may be closed */ }
}

function safeLocalPath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  try {
    const parsed = new URL(value, self.location.origin);
    return parsed.origin === self.location.origin ? parsed.pathname + parsed.search + parsed.hash : "/";
  } catch { return "/"; }
}
self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { /* fallback still gives a user-visible notification */ }
  const notification = payload?.notification || {};
  const data = payload?.data || {};
  const title = notification.title || data.title || "TSURILOGUE";
  const growth = data.category === "growthMarketing";
  const timestamp = new Date().toISOString();
  const options = {
    body: notification.body || data.body || "",
    icon: "/icons/tsurilog-icon.png",
    badge: "/icons/tsurilog-icon.png",
    data: { url: safeLocalPath(data.url) }
  };
  event.waitUntil((async () => {
    // A visible notification must be attempted on every incoming Push, even in foreground.
    let status = "shown";
    try { await self.registration.showNotification(title, options); }
    catch {
      // Some browsers may reject optional icon/badge settings. Try the minimal visible notification.
      try { await self.registration.showNotification(title, { body: options.body, data: options.data }); }
      catch { status = "displayFailed"; }
    }
    if (growth) await storeGrowthDiagnostic({ at: timestamp, status });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = safeLocalPath(event.notification.data?.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const target = new URL(url, self.location.origin).href;
      for (const client of clients) {
        if (client.url === target && "focus" in client) return client.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});
