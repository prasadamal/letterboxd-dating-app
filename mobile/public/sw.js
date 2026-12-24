/*
 * TwoTickets web (ariyoo.app/twotickets): the offline helper that makes the Home Screen app open at once.
 *
 * It keeps a copy of the app's own files: the page, the code, the fonts and icons. Nothing personal is
 * stored here: the TwoTickets API, Google and photos are on other sites and never pass through it, and
 * nothing the app shows (films, people, chats) is kept.
 *
 * - Every address inside the app (/twotickets/, /twotickets/settings, /twotickets/chat/…) opens the saved page, so the app
 *   starts without waiting for the network, and links with an id work without help from the host.
 * - Code, fonts and pictures: the saved copy first; their names change with their content. A page of its own
 *   (google-callback.html) comes from the server, so its script needs an address that changes with its content too.
 * - A new version (scripts/build-web.mjs fills in VERSION and PRECACHE for each build) downloads in the
 *   background and takes over at once; open pages keep running until the next start or reload.
 *   The version before stays stored, for a page still open on it.
 */
const VERSION = 'dev'; // filled in by the build
const PRECACHE = []; // filled in by the build
const PREFIX = 'twotickets-app-';
const CACHE = PREFIX + VERSION;
const SCOPE = new URL(self.registration.scope).pathname; // "/twotickets/"
const SHELL = SCOPE + 'index.html';
// Names with a content hash (entry-<md5>.js, Inter_400Regular.<md5>.woff2) never change content.
const hashed = path => /[.-][0-9a-f]{20,}\.[a-z0-9]+$/.test(path);
// This version's copy, and only without one the version before's, for a page that is still open on it.
// (caches.match() by itself searches the oldest version first, so it kept opening the version before.)
const saved = request =>
  caches
    .open(CACHE)
    .then(cache => cache.match(request))
    .then(hit => hit || caches.match(request));

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(cache => cache.addAll([SHELL, ...PRECACHE].map(url => new Request(url, { cache: hashed(url) ? 'default' : 'no-cache' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => {
        const older = keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).sort();
        // Keep the newest older version (names start with the build time); remove the rest.
        return Promise.all(older.slice(0, -1).map(k => caches.delete(k)));
      })
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;

  if (req.mode === 'navigate') {
    // Pages of their own (google-callback.html): the server's copy, the saved one offline.
    if (url.pathname.endsWith('.html') && url.pathname !== SHELL) {
      event.respondWith(fetch(req).catch(() => saved(url.pathname).then(hit => hit || Response.error())));
      return;
    }
    // Any other address is a screen of the app.
    event.respondWith(saved(SHELL).then(hit => hit || fetch(req)));
    return;
  }

  // This helper and its loader are always checked with the server by the browser itself.
  if (url.pathname === SCOPE + 'sw.js') return;

  event.respondWith(
    saved(req).then(
      hit =>
        hit ||
        fetch(req).then(res => {
          if (res.ok && res.type === 'basic' && hashed(url.pathname)) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
