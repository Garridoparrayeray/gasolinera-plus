importScripts('/js/alerts-store.js');
importScripts('/js/notices-core.js');

const CACHE_VERSION = 'v44';
const CACHE_NAME = 'gasolinera-shell-' + CACHE_VERSION;
const API_CACHE_NAME = 'gasolinera-api-' + CACHE_VERSION;
const SHELL_FILES = [
    '/',
    '/style.css',
    '/js/i18n-data.js',
    '/js/country.js',
    '/js/native.js',
    '/js/splash.js',
    '/js/map-guard.js',
    '/js/offline-maps.js',
    '/vendor/protomaps-leaflet/protomaps-leaflet.js',
    '/js/background.js',
    '/js/bbox-grid.js',
    '/js/border-core.js',
    '/js/places-core.js',
    '/js/api.js',
    '/js/alerts-store.js',
    '/js/notices-core.js',
    '/js/notices.js',
    '/mantenimiento.html',
    '/js/app.js',
    '/js/price-index-core.js',
    '/js/price-index.js',
    '/js/fuel-math.js',
    '/js/garage-store.js',
    '/js/backup.js',
    '/js/recap.js',
    '/js/garage.js',
    '/js/trip-metrics.js',
    '/js/trips.js',
    '/js/history.js',
    '/js/router-core.js',
    '/js/router-worker.js',
    '/js/route.js',
    '/js/permissions.js',
    '/js/feedback.js',
    '/js/privacy.js',
    '/js/plusa-footer.js',
    '/privacidad.html',
    '/vendor/fonts/fonts.css',
    '/vendor/fonts/bricolage-grotesque-latin-standard-normal.woff2',
    '/vendor/fonts/bricolage-grotesque-latin-ext-standard-normal.woff2',
    '/vendor/leaflet/leaflet.css',
    '/vendor/leaflet/leaflet.js',
    '/vendor/markercluster/MarkerCluster.css',
    '/vendor/markercluster/MarkerCluster.Default.css',
    '/vendor/markercluster/leaflet.markercluster.js',
    '/vendor/leaflet-heat/leaflet-heat.js',
    '/vendor/chartjs/chart.umd.js',
    '/manifest.json',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/data/stations-lite.json'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES))
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((key) => key !== CACHE_NAME && key !== API_CACHE_NAME).map((key) => caches.delete(key)))
        )
    );
    self.clients.claim();
});

// Sin red, una página sin copia exacta (por ejemplo /?pais=es) sirve la portada guardada: la app elige el país con el JS.
async function offlineFallback(request) {
    const cached = await caches.match(request);
    if (cached) {
        return cached;
    }
    if (request.mode === 'navigate') {
        const shell = await caches.match('/');
        if (shell) {
            return shell;
        }
        const maintenance = await caches.match('/mantenimiento.html');
        if (maintenance) {
            return maintenance;
        }
    }
    return Response.error();
}

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    const isCDN = url.hostname.endsWith('tile.openstreetmap.org');

    if (event.request.method !== 'GET' || url.pathname.startsWith('/_vercel/')) {
        return;
    }

    if (url.pathname.startsWith('/api/')) {
        event.respondWith(
            fetch(event.request)
                .then((response) => {
                    if (response.ok) {
                        const clone = response.clone();
                        caches.open(API_CACHE_NAME).then((cache) => cache.put(event.request, clone));
                    }
                    return response;
                })
                .catch(() => caches.match(event.request))
        );
        return;
    }

    if (url.origin === self.location.origin || isCDN) {
        event.respondWith(
            fetch(event.request)
                .then(async (response) => {
                    if (response.ok) {
                        const clone = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                        return response;
                    }
                    // Con el servidor caído (5xx) una página de la app sirve la copia guardada o la de mantenimiento, no el error.
                    if (event.request.mode === 'navigate' && response.status >= 500) {
                        const fallback = await offlineFallback(event.request);
                        if (fallback.type !== 'error') {
                            return fallback;
                        }
                    }
                    return response;
                })
                .catch(() => offlineFallback(event.request))
        );
    }
});

async function notifyPriceDrops() {
    if (!(await AlertsStore.get('enabled'))) {
        return;
    }
    const drops = await AlertsStore.checkPrices();
    for (const drop of drops) {
        const notification = AlertsStore.notificationFor(drop);
        await self.registration.showNotification(notification.title, notification.options);
    }
}

// Avisos del proyecto con la app cerrada: se notifican una sola vez los que lo piden (notify) y siguen vigentes.
async function notifyNotices() {
    if (!(await AlertsStore.get('enabled'))) {
        return;
    }
    const feed = await GPNoticesCore.fetchFeed(fetch);
    if (!feed) {
        return;
    }
    const context = (await AlertsStore.get('noticeContext')) || { lang: 'es', country: 'es' };
    const notices = GPNoticesCore.activeNotices(feed, { lang: context.lang, country: context.country });
    const notified = (await AlertsStore.get('noticesNotified')) || [];
    const pending = GPNoticesCore.pendingNotifications(notices, notified);
    for (const notice of pending) {
        await self.registration.showNotification(notice.title || 'Gasolinera+', {
            body: notice.text,
            tag: 'notice-' + notice.id,
            data: { url: '/' },
            icon: '/icons/icon-192.png',
        });
    }
    await AlertsStore.set('noticesNotified', GPNoticesCore.trimNotified(notified, feed).concat(pending.map((notice) => notice.id)));
}

self.addEventListener('periodicsync', (event) => {
    if (event.tag === 'price-drop-check') {
        event.waitUntil(notifyPriceDrops());
    }
    if (event.tag === 'notices-check') {
        event.waitUntil(notifyNotices());
    }
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const data = event.notification.data || {};
    let url = '/';
    if (data.url) {
        url = data.url;
    } else if (data.ideess) {
        url = '/?station=' + encodeURIComponent(data.ideess);
    }
    event.waitUntil((async () => {
        const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of windows) {
            if ('navigate' in client) {
                await client.navigate(url);
                return client.focus();
            }
        }
        return clients.openWindow(url);
    })());
});
