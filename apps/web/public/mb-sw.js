const CACHE = "mana-business-public-offline-v1";

const PUBLIC_FILES = [
  "/mb-offline.html",
  "/mb-app-icon.svg",
  "/manifest.webmanifest"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      cache.addAll(PUBLIC_FILES)
    )
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key =>
            key.startsWith("mana-business-public-offline-") &&
            key !== CACHE
          )
          .map(key => caches.delete(key))
      )
    )
  );
});

self.addEventListener("fetch", event => {

  const request = event.request;
  const url = new URL(request.url);

  // Never cache APIs, authenticated responses,
  // payment requests or customer information.
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    request.headers.has("Authorization")
  ) return;

  if (request.mode === "navigate") {

    event.respondWith(
      fetch(request).catch(async () => {
        const fallback = await caches.match(
          "/mb-offline.html"
        );

        return fallback || new Response(
          "Mana Business is offline. Reconnect to continue.",
          {
            status: 503,
            headers: {
              "Content-Type": "text/plain"
            }
          }
        );
      })
    );

    return;
  }

  if (PUBLIC_FILES.includes(url.pathname)) {

    event.respondWith(
      caches.match(request).then(cached =>
        cached || fetch(request)
      )
    );
  }
});