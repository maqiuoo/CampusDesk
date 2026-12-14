const key = "campus-shell-1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(key)
      .then((cache) => cache.addAll(["/offline.html", "/campus.webp"])),
  ),
);
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode === "navigate")
    event.respondWith(
      fetch(request).catch(() => caches.match("/offline.html")),
    );
  if (request.url.startsWith(self.location.origin + "/_next/static/"))
    event.respondWith(
      caches.match(request).then(async (item) => {
        if (item) return item;
        const response = await fetch(request);
        if (response.ok)
          await (await caches.open(key)).put(request, response.clone());
        return response;
      }),
    );
});
