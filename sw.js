const CACHE = "a2m-v27";
// Bibliotecas externas ficam em cache próprio, mantido entre versões do app.
// Mantenha as URLs iguais às usadas no index.html.
const LIB_CACHE = "a2m-libs-v1";
const LIBS = [
  "https://cdn.tailwindcss.com/3.4.17",
  "https://unpkg.com/lucide@0.460.0/dist/umd/lucide.min.js",
  "https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2",
  "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js",
  "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
];
const FONT_HOST = "https://fonts.gstatic.com";

async function saveLib(request) {
  const response = await fetch(request);
  if (response.ok || response.type === "opaque") {
    const copy = response.clone();
    await caches.open(LIB_CACHE).then(c => c.put(request, copy)).catch(() => {});
  }
  return response;
}

async function precacheLib(url) {
  const cache = await caches.open(LIB_CACHE);
  if (await cache.match(url)) return;
  let response = await fetch(url, { mode: "cors" }).catch(() => null);
  if (!response) response = await fetch(url, { mode: "no-cors" });
  if (response.ok || response.type === "opaque") await cache.put(url, response);
}
const FILES = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png", "./marcas/park.svg", "./marcas/exclusive.svg", "./marcas/premium.svg", "./marcas/beach.svg", "./marcas/porto-alto.svg", "./marcas/porto-2-life.svg", "./marcas/pyreneus.svg", "./marcas/gran-valley.svg", "./marcas/jeriquia-lagoa.svg"];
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
        loadAvatars().catch(() => {}),
        ...LIBS.map(url => precacheLib(url).catch(() => {}))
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
  if (e.request.method !== "GET") return;
  if (LIBS.includes(url.href) || url.origin === FONT_HOST) {
    // Abre pelo cache e atualiza em segundo plano.
    const update = saveLib(e.request);
    e.waitUntil(update.catch(() => {}));
    e.respondWith(caches.match(e.request, { cacheName: LIB_CACHE, ignoreVary: true })
      .catch(() => null).then(cached => cached || update));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname === AVATAR_FILE.pathname) {
    e.respondWith(loadAvatars());
    return;
  }

  const cache = caches.open(CACHE).catch(() => null);
  const network = fetch(e.request, { cache: "no-cache" });
  e.waitUntil(network.then(async response => {
    if (!response.ok || response.status === 206) return;
    const copy = response.clone();
    await (await cache)?.put(e.request, copy);
  }).catch(() => {}));
  e.respondWith(network.then(async response => {
    if (response.status < 500) return response;
    return (await (await cache)?.match(e.request).catch(() => null)) || response;
  }).catch(async () => {
    const store = await cache;
    const cached = await store?.match(e.request);
    if (cached) return cached;
    if (e.request.mode === "navigate") return (await store?.match("./index.html")) || Response.error();
    return Response.error();
  }));
});


// Mensagem genérica: nenhum valor, nome de cliente ou indicador individual.
self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data?.json() || {}; } catch {}
  const titles = ["CSAT atualizado","Produtividade atualizada","Metas atualizadas","Manual atualizado","Novo comunicado"];
  const title = titles.includes(payload.title) ? payload.title : "Manual A2M";
  event.waitUntil(self.registration.showNotification(title, {
    body: "Abra o Manual A2M para consultar a atualização.",
    icon: new URL("./icon-192.png", self.registration.scope).href,
    tag: typeof payload.tag === "string" ? payload.tag.slice(0,100) : "a2m-update",
    data: { type: "A2M_PUSH_OPEN" }
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    const pages = await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const page = pages.find(c => c.url.startsWith(scope));
    if (page) { await page.focus(); page.postMessage({type:"A2M_PUSH_OPEN"}); return; }
    await self.clients.openWindow(new URL("./index.html?a2m_notice=1",scope).href);
  })());
});
