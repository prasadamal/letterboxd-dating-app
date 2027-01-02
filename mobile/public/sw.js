/*
 * TwoTickets web (ariyoo.app/twotickets): the offline helper that makes the Home Screen app open at once.
 *
 * It keeps a copy of the app's own files: the page, the code, the fonts and icons. Nothing personal is
 * stored here: the TwoTickets API, Google and photos are on other sites and never pass through it, and
 * nothing the app shows (films, people, chats) is kept.
 *
 * It also shows notifications, for someone who switched them on (lib/webPush.web.ts), and opens what they are about.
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

// Every push must show something: Safari takes the permission away from an app that stays silent.
self.addEventListener('push', event => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // Unreadable: it still says that something is new.
  }
  const data = message.data || {};
  const show = self.registration.showNotification(message.title || 'TwoTickets', {
    body: message.body || 'Something new is waiting for you.',
    icon: SCOPE + 'icons/icon-192.png',
    badge: SCOPE + 'icons/badge-96.png',
    // A second message from the same person takes the place of the first, and makes itself heard again.
    tag: [data.event || 'news', data.fromUserId || data.peerId || ''].join(':'),
    renotify: true,
    data,
  });
  event.waitUntil(show.then(countOnIcon, countOnIcon));
});

// The number on the Home Screen icon. The app takes it away when someone looks (lib/webPush.web.ts).
async function countOnIcon() {
  if (!self.navigator.setAppBadge) return;
  const waiting = await self.registration.getNotifications();
  await self.navigator.setAppBadge(waiting.length || 1).catch(() => undefined);
}

// The screen it is about; the same list as lib/notificationTarget.ts.
function targetOf(data) {
  if (data.event === 'new_message' && typeof data.fromUserId === 'string') return 'chat/' + encodeURIComponent(data.fromUserId);
  if (data.event === 'new_match') return 'messages';
  if (data.event === 'challenge_answered' && data.kind === 'three') return 'friend-challenge';
  if (data.event === 'friend_request' || data.event === 'friend_accepted') return 'friends';
  if (data.event === 'list_film_out') return typeof data.code === 'string' ? 'list/?code=' + encodeURIComponent(data.code) : 'dating';
  if (data.event === 'daily_game') return 'home';
  return '';
}

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(openFrom(event.notification.data || {}));
});

async function openFrom(data) {
  const address = new URL(SCOPE + targetOf(data), self.location.origin).href;
  const pages = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(page => new URL(page.url).pathname.startsWith(SCOPE));
  const page = pages.find(p => p.focused) || pages.find(p => p.visibilityState === 'visible') || pages[0];
  if (!page) return self.clients.openWindow(address);
  await page.focus().catch(() => undefined);
  if (await told(page, data)) return;
  // The page didn't answer (still starting, or signed out): it opens at the address itself.
  return page.navigate(address).catch(() => self.clients.openWindow(address));
}

/** Asks the open app to go there, which keeps what is on screen. False without an answer. */
function told(page, data) {
  return new Promise(resolve => {
    const line = new MessageChannel();
    line.port1.onmessage = () => resolve(true);
    setTimeout(() => resolve(false), 1500);
    page.postMessage({ type: 'twotickets-open', data }, [line.port2]);
  });
}
