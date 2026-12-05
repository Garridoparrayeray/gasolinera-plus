// Avisos del proyecto (incidencias, mantenimiento, novedades). Se publican en un fichero que no depende del
// servidor de la web: si la web cae, el aviso se sigue pudiendo leer. Lo usan la página, el service worker y
// los tests, por eso no toca el DOM ni nada propio del navegador.
const GPNoticesCore = (() => {
    const FEED_URL = 'https://raw.githubusercontent.com/Garridoparrayeray/gasolinera-plus/avisos-feed/avisos.json';
    const LEVELS = ['info', 'warning', 'maintenance'];

    function pickText(texts, lang) {
        if (!texts) {
            return '';
        }
        if (typeof texts === 'string') {
            return texts;
        }
        if (texts[lang]) {
            return texts[lang];
        }
        if (texts.es) {
            return texts.es;
        }
        const first = Object.values(texts).find((value) => typeof value === 'string' && value !== '');
        if (first) {
            return first;
        }
        return '';
    }

    function level(notice) {
        if (LEVELS.includes(notice.level)) {
            return notice.level;
        }
        return 'info';
    }

    function isActive(notice, options) {
        if (!notice || !notice.id || !pickText(notice.text, options.lang)) {
            return false;
        }
        const now = options.now;
        if (notice.from && Date.parse(notice.from) > now) {
            return false;
        }
        if (notice.until && Date.parse(notice.until) <= now) {
            return false;
        }
        if (Array.isArray(notice.countries) && notice.countries.length > 0 && !notice.countries.includes(options.country)) {
            return false;
        }
        return true;
    }

    // Avisos que hay que enseñar ahora: los de mantenimiento no se pueden cerrar; el resto, mientras no se hayan cerrado.
    function activeNotices(feed, options) {
        const settings = { now: Date.now(), lang: 'es', country: 'es', dismissed: [], ...options };
        if (!feed || !Array.isArray(feed.notices)) {
            return [];
        }
        const out = [];
        for (const notice of feed.notices) {
            if (!isActive(notice, settings)) {
                continue;
            }
            const noticeLevel = level(notice);
            if (noticeLevel !== 'maintenance' && settings.dismissed.includes(notice.id)) {
                continue;
            }
            out.push({
                id: notice.id,
                level: noticeLevel,
                text: pickText(notice.text, settings.lang),
                title: pickText(notice.title, settings.lang),
                notify: notice.notify === true,
                closable: noticeLevel !== 'maintenance',
            });
        }
        const rank = { maintenance: 0, warning: 1, info: 2 };
        out.sort((a, b) => rank[a.level] - rank[b.level]);
        return out;
    }

    // Avisos que piden notificación y todavía no se han notificado en este dispositivo.
    function pendingNotifications(notices, notified) {
        return notices.filter((notice) => notice.notify && !notified.includes(notice.id));
    }

    // Lo guardado crece solo con avisos que siguen publicados: se olvida lo que ya no está en el fichero.
    function trimNotified(notified, feed) {
        const live = new Set(((feed && feed.notices) || []).map((notice) => notice.id));
        return notified.filter((id) => live.has(id));
    }

    async function fetchFeed(fetchFn, timeoutMs) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs || 5000);
        try {
            const response = await fetchFn(FEED_URL + '?t=' + Math.floor(Date.now() / 60000), { cache: 'no-store', signal: controller.signal });
            if (!response.ok) {
                return null;
            }
            const feed = await response.json();
            if (!feed || !Array.isArray(feed.notices)) {
                return null;
            }
            return feed;
        } catch (error) {
            return null;
        } finally {
            clearTimeout(timer);
        }
    }

    return { FEED_URL, pickText, activeNotices, pendingNotifications, trimNotified, fetchFeed };
})();

if (typeof module !== 'undefined') {
    module.exports = GPNoticesCore;
}
