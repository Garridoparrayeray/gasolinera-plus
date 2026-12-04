// Avisos dentro de la web: banner con las incidencias, el mantenimiento y las novedades, y notificación
// (una sola vez) si el aviso la pide y el usuario tiene las notificaciones activadas.
const GPNotices = (() => {
    const FEED_KEY = 'gp_notices_feed';
    const DISMISSED_KEY = 'gp_notices_dismissed';
    const REFRESH_MS = 10 * 60 * 1000;
    const FEED_MAX_AGE_MS = 24 * 60 * 60 * 1000;
    let timer = null;

    function readStorage(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (raw) {
                return JSON.parse(raw);
            }
        } catch (error) {
            return fallback;
        }
        return fallback;
    }

    function writeStorage(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (error) {
            return;
        }
    }

    async function loadFeed() {
        const fresh = await GPNoticesCore.fetchFeed(fetch.bind(window));
        if (fresh) {
            writeStorage(FEED_KEY, { savedAt: Date.now(), feed: fresh });
            return fresh;
        }
        const saved = readStorage(FEED_KEY, null);
        if (saved && saved.feed && Date.now() - saved.savedAt < FEED_MAX_AGE_MS) {
            return saved.feed;
        }
        return null;
    }

    function dismiss(id) {
        const dismissed = readStorage(DISMISSED_KEY, []);
        if (!dismissed.includes(id)) {
            dismissed.push(id);
            writeStorage(DISMISSED_KEY, dismissed);
        }
    }

    function render(notices) {
        const box = document.getElementById('site-notice');
        if (!box) {
            return;
        }
        box.innerHTML = '';
        for (const notice of notices) {
            const item = document.createElement('div');
            item.className = 'site-notice site-notice--' + notice.level;
            const body = document.createElement('p');
            if (notice.title) {
                const title = document.createElement('strong');
                title.textContent = notice.title + ' ';
                body.appendChild(title);
            }
            body.appendChild(document.createTextNode(notice.text));
            item.appendChild(body);
            if (notice.closable) {
                const close = document.createElement('button');
                close.type = 'button';
                close.className = 'site-notice__close';
                close.textContent = '×';
                close.setAttribute('aria-label', GPCountry.tr('Cerrar aviso'));
                close.addEventListener('click', () => {
                    dismiss(notice.id);
                    item.remove();
                    box.hidden = box.children.length === 0;
                });
                item.appendChild(close);
            }
            box.appendChild(item);
        }
        box.hidden = notices.length === 0;
    }

    async function notifyPending(feed, notices) {
        if (typeof AlertsStore === 'undefined' || !(await AlertsStore.get('enabled'))) {
            return;
        }
        const notified = (await AlertsStore.get('noticesNotified')) || [];
        const pending = GPNoticesCore.pendingNotifications(notices, notified);
        const kept = GPNoticesCore.trimNotified(notified, feed);
        for (const notice of pending) {
            const title = notice.title || 'Gasolinera+';
            let shown = false;
            if (GPNative.isNative()) {
                const LocalNotifications = GPNative.plugin('LocalNotifications');
                if (LocalNotifications) {
                    await LocalNotifications.schedule({ notifications: [{ id: 910000 + Math.floor(Math.random() * 80000), title, body: notice.text, schedule: { at: new Date(Date.now() + 1000) } }] });
                    shown = true;
                }
            } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
                const registration = await navigator.serviceWorker.ready;
                await registration.showNotification(title, { body: notice.text, tag: 'notice-' + notice.id, data: { url: '/' }, icon: '/icons/icon-192.png' });
                shown = true;
            }
            if (shown) {
                kept.push(notice.id);
            }
        }
        await AlertsStore.set('noticesNotified', kept);
    }

    async function refresh() {
        if (typeof AlertsStore !== 'undefined') {
            await AlertsStore.set('noticeContext', { lang: GPCountry.lang, country: GPCountry.code });
        }
        const feed = await loadFeed();
        const notices = GPNoticesCore.activeNotices(feed, {
            lang: GPCountry.lang,
            country: GPCountry.code,
            dismissed: readStorage(DISMISSED_KEY, []),
        });
        render(notices);
        if (feed) {
            try {
                await notifyPending(feed, notices);
            } catch (error) {
                return;
            }
        }
    }

    function start() {
        refresh();
        if (timer === null) {
            timer = setInterval(refresh, REFRESH_MS);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }

    return { refresh };
})();
