const CACHE = "a2m-v7";
const FILES = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];
const AVATAR_FILE = new URL("./avatars.png", self.registration.scope);
const AVATAR_URL = new URL("?v=2", AVATAR_FILE).href;
let avatarDownload;

async function downloadAvatars(cache) {
  for (const url of [AVATAR_URL, AVATAR_FILE.href]) {
    try {
      const response = await fetch(url, { cache: "reload" });
      if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) continue;
      if (!(await response.clone().blob()).size) continue;

      await cache.put(AVATAR_URL, response.clone()).catch(() => {});
      return response;
    } catch {
      // Try the other URL if the request failed.
    }
  }
  return Response.error();
}

async function loadAvatars() {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(AVATAR_URL);
  if (cached) return cached;

  avatarDownload ??= downloadAvatars(cache).finally(() => { avatarDownload = undefined; });
  return (await avatarDownload).clone();
}

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(c =>
      Promise.all([
        ...FILES.map(f => c.add(f).catch(() => {})),
        loadAvatars().catch(() => {})
      ])
    )
  );
});

self.addEventListener("activate", e =>
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => /^a2m-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === AVATAR_FILE.pathname) {
    e.respondWith(loadAvatars());
    return;
  }

  e.respondWith(
    fetch(e.request, { cache: "no-cache" })
      .then(r => {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return r;
      })
      .catch(() => caches.match(e.request).then(r => r || caches.match("./index.html")))
  );
});
