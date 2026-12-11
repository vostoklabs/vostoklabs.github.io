// The offline copy of one app on the website: a service worker, written into the app's folder by
// scripts/site-install.mjs when the site is deployed. LIST, above this line in the written file,
// names every file it keeps, each with the hash of the bytes that deploy wrote.
//
// - Installing saves every file of the app and every font the app uses. The app's own files must
//   all arrive or it does not install, and the browser tries again on the next visit. A font that
//   fails is fetched and saved the first time the app asks for it.
// - A file is saved under its hash, so a new deploy downloads only what changed, and a file that
//   arrives with other bytes than the deploy wrote (a cache still holding the old one) is refused.
// - A new version waits until every window of the old one is closed (no skipWaiting): an open page
//   keeps loading its own version's files, and the next launch opens the new version.

/* global LIST */
const SCOPE = self.registration.scope;
const APP_CACHE = `vl-app:${LIST.route}`;
// Every app on the site shares this one, so a font any of them saved is there for all of them.
const FONT_CACHE = 'vl-fonts';

const abs = (url) => new URL(url, SCOPE).href;

/** Every file this worker answers for, by its address without a query. */
const ENTRIES = new Map();
for (const [list, cache] of [[LIST.files, APP_CACHE], [LIST.fonts, FONT_CACHE]]) {
  for (const [url, rev] of list) ENTRIES.set(abs(url), { cache, url: abs(url), key: `${abs(url)}?rev=${rev}`, rev });
}
const INDEX = ENTRIES.get(abs('index.html'));
const inCache = (cache) => [...ENTRIES.values()].filter((e) => e.cache === cache);

async function hashOf(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Fetches one file and saves it, if it holds the bytes this version was built with. */
async function save(cache, entry) {
  for (const mode of ['no-cache', 'reload']) {
    const res = await fetch(entry.url, { cache: mode });
    if (!res.ok) throw new Error(`${entry.url}: ${res.status}`);
    const bytes = await res.arrayBuffer();
    if ((await hashOf(bytes)) !== entry.rev) continue;
    const type = res.headers.get('Content-Type');
    // A font is kept in one version only. An app's old files stay until its old version is gone.
    if (entry.cache === FONT_CACHE) await cache.delete(entry.url, { ignoreSearch: true });
    await cache.put(entry.key, new Response(bytes, { headers: type ? { 'Content-Type': type } : {} }));
    return;
  }
  throw new Error(`${entry.url}: not the file this version was built with`);
}

/** Saves every entry not saved yet, six at a time. `strict`: one failure fails the whole. */
async function fill(name, strict) {
  const cache = await caches.open(name);
  const have = new Set((await cache.keys()).map((req) => req.url));
  const todo = inCache(name).filter((e) => !have.has(e.key));
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < todo.length) {
      const entry = todo[next++];
      try {
        await save(cache, entry);
      } catch (err) {
        if (strict) throw err;
      }
    }
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(fill(APP_CACHE, true).then(() => fill(FONT_CACHE, false)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    const keep = new Set(inCache(APP_CACHE).map((e) => e.key));
    for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
    // The page that installed it is answered from the saved files from now on, not after a reload.
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const at = url.origin + url.pathname;
  // The app's own address, with or without a share link's query, opens its saved page.
  const entry = ENTRIES.get(at) ?? (req.mode === 'navigate' && at === SCOPE ? INDEX : undefined);
  if (!entry) return; // not one of this app's files: the network, as if there were no worker
  event.respondWith(answer(entry, req));
});

async function answer(entry, req) {
  const cache = await caches.open(entry.cache);
  const hit = await cache.match(entry.key);
  if (hit) return hit;
  // Not saved yet (a font that failed at install): fetch it now, and keep it if it is the right one.
  try {
    await save(cache, entry);
    const saved = await cache.match(entry.key);
    if (saved) return saved;
  } catch {
    // offline, or a newer deploy is live: fall through to the network as it is
  }
  return fetch(req);
}
