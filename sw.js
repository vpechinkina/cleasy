// Service worker (module): offline cache and a daily summary reminder.
// Bump VERSION whenever app files change.
import { careScore, todayStr } from './engine.js';
import { migrate } from './migrate.js';

const VERSION = 'afterglow-v22';
const DATA = 'afterglow-data';
// 'cleasy-daily': reminders turned on before the app was renamed (the app moves them on its next start)
const TAGS = ['afterglow-daily', 'cleasy-daily'];
const ASSETS = [
  './', './index.html', './style.css', './app.js', './engine.js', './defaults.js', './migrate.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache (GitHub Pages lets it keep files for 10 minutes)
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== DATA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Network first (so updates arrive right away), cache when offline.
// cache: 'no-cache' makes the browser revalidate with the server instead of reusing a stale copy.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./index.html'))),
  );
});

// ── Daily summary ───────────────────────────────────────────────
// The app puts a copy of its data in Cache Storage (localStorage isn't visible from here).

async function dailySummary() {
  const res = await caches.open(DATA).then((c) => c.match('./__state.json'));
  if (!res) return;
  // a copy saved by an older version is brought up to date first
  const state = migrate(await res.json());
  if (state.day?.ended) return; // day closed: she's asleep, no reminders
  const date = state.day?.current || todayStr(new Date(), state.settings?.dayStart);
  const sc = careScore(state.tasks, state.events, date, { ...state.settings, periods: state.periods || [], illnesses: state.illnesses || [] }, Date.now());
  const left = sc.todayItems.filter((x) => !x.done);
  if (!left.length) return; // all done: don't bother
  const names = left.slice(0, 3).map((x) => x.t.name).join(', ');
  await self.registration.showNotification(`Score ${sc.score} · ${left.length} left`, {
    body: names + (left.length > 3 ? '…' : ''),
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    tag: 'afterglow-daily',
  });
}

self.addEventListener('periodicsync', (e) => {
  if (TAGS.includes(e.tag)) e.waitUntil(dailySummary());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((list) => {
      const open = list.find((c) => 'focus' in c);
      return open ? open.focus() : self.clients.openWindow('./');
    }),
  );
});
