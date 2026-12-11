const CACHE = "smart-dukaan-public-v1";

const PUBLIC_FILES = [
  "/sd-offline.html",
  "/sd-icon.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(PUBLIC_FILES))
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key =>
            key.startsWith("smart-dukaan-public-")
            && key !== CACHE
          )
          .map(key => caches.delete(key))
      )
    )
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (request.headers.has("Authorization")) return;

  if (PUBLIC_FILES.includes(url.pathname)) {
    event.respondWith(
      caches.match(url.pathname)
        .then(response => response || fetch(request))
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        return await caches.match("/sd-offline.html")
          || Response.error();
      })
    );
  }
});