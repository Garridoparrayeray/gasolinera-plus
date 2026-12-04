const SITE_URL = 'https://gasolineraplus.app';
const DEFAULT_THRESHOLD = 0.03;
const KG_FUELS = ['gnc', 'gnl', 'hidrogeno', 'biogas_natural_comprimido', 'biogas_natural_licuado'];
const LABELS = {
    gasoleo_a: 'Gasóleo A',
    gasolina_95_e5: 'Gasolina 95',
    gasoleo_premium: 'Gasóleo Premium',
    gasolina_98_e5: 'Gasolina 98',
    adblue: 'AdBlue',
    glp: 'GLP',
    gasoleo_b: 'Gasóleo B',
    gasolina_95_e5_premium: 'Gasolina 95 Premium',
};

function readJson(key, fallback) {
    const stored = CapacitorKV.get(key);
    if (!stored || !stored.value) {
        return fallback;
    }
    try {
        return JSON.parse(stored.value);
    } catch (e) {
        return fallback;
    }
}

function writeJson(key, value) {
    CapacitorKV.set(key, JSON.stringify(value));
}

function priceText(value, slug) {
    let text = value.toFixed(3).replace('.', ',') + ' €';
    if (KG_FUELS.indexOf(slug) !== -1) {
        text += '/kg';
    }
    if (slug === 'gnc_m3') {
        text += '/m³';
    }
    return text;
}

function labelFor(slug) {
    const translated = readJson('labels', {});
    if (translated[slug]) {
        return translated[slug];
    }
    if (LABELS[slug]) {
        return LABELS[slug];
    }
    return slug;
}

async function checkPrices() {
    if (readJson('enabled', false) !== true) {
        return 0;
    }
    const favorites = readJson('favorites', []);
    const last = readJson('lastPrices', {});
    let threshold = Number(readJson('threshold', DEFAULT_THRESHOLD));
    if (!(threshold > 0 && threshold <= 1)) {
        threshold = DEFAULT_THRESHOLD;
    }
    const notifyRises = readJson('rises', false) === true;
    const next = {};
    const notifications = [];

    for (let i = 0; i < favorites.length; i++) {
        const favorite = favorites[i];
        let key = favorite.ideess;
        let query = '';
        if (favorite.pais && favorite.pais !== 'es') {
            key = favorite.pais + ':' + favorite.ideess;
            query = '?pais=' + favorite.pais;
        }
        let station = null;
        try {
            const response = await fetch(SITE_URL + '/api/stations/' + encodeURIComponent(favorite.ideess) + query);
            if (response.ok) {
                station = await response.json();
            }
        } catch (e) {
            station = null;
        }
        if (!station || !station.combustibles) {
            if (last[key]) {
                next[key] = last[key];
            }
            continue;
        }
        const previous = last[key] || {};
        const prices = {};
        const drops = [];
        const rises = [];
        const slugs = Object.keys(station.combustibles);
        for (let j = 0; j < slugs.length; j++) {
            const slug = slugs[j];
            const price = station.combustibles[slug].precio;
            prices[slug] = price;
            if (typeof previous[slug] !== 'number') {
                continue;
            }
            const diff = price - previous[slug];
            if (Math.abs(diff) + 1e-9 < threshold) {
                prices[slug] = previous[slug];
            } else if (diff < 0) {
                drops.push(labelFor(slug) + ': ' + priceText(previous[slug], slug) + ' → ' + priceText(price, slug));
            } else if (notifyRises) {
                rises.push(labelFor(slug) + ': ' + priceText(previous[slug], slug) + ' → ' + priceText(price, slug));
            }
        }
        next[key] = prices;
        const lines = drops.concat(rises).slice(0, 3);
        if (lines.length > 0) {
            const texts = readJson('texts', {});
            let phrase = texts.changed || 'ha cambiado de precio';
            if (rises.length === 0) {
                phrase = texts.down || 'ha bajado de precio';
            } else if (drops.length === 0) {
                phrase = texts.up || 'ha subido de precio';
            }
            const title = favorite.rotulo + ' ' + phrase;
            notifications.push({
                id: 1000 + (i % 900),
                title: title,
                body: lines.join('\n'),
                scheduleAt: new Date(Date.now() + 1000),
            });
        }
    }

    writeJson('lastPrices', next);
    if (notifications.length > 0) {
        CapacitorNotifications.schedule(notifications);
    }
    return notifications.length;
}

// Avisos del proyecto (incidencias, mantenimiento, novedades): se notifica una sola vez cada aviso que lo pide.
const NOTICES_URL = 'https://github.com/Garridoparrayeray/gasolinera-plus/releases/download/avisos/avisos.json';

function noticeText(texts, lang) {
    if (!texts) {
        return '';
    }
    if (typeof texts === 'string') {
        return texts;
    }
    return texts[lang] || texts.es || '';
}

function noticeNumber(id) {
    let hash = 0;
    for (let i = 0; i < id.length; i++) {
        hash = (hash * 31 + id.charCodeAt(i)) % 80000;
    }
    return 910000 + hash;
}

async function checkNotices() {
    if (readJson('enabled', false) !== true) {
        return 0;
    }
    let feed = null;
    try {
        const response = await fetch(NOTICES_URL + '?t=' + Math.floor(Date.now() / 60000));
        if (response.ok) {
            feed = await response.json();
        }
    } catch (e) {
        return 0;
    }
    if (!feed || !Array.isArray(feed.notices)) {
        return 0;
    }
    const context = readJson('noticeContext', { lang: 'es', country: 'es' });
    const notified = readJson('noticesNotified', []);
    const now = Date.now();
    const notifications = [];
    const live = [];
    for (let i = 0; i < feed.notices.length; i++) {
        const notice = feed.notices[i];
        if (!notice.id) {
            continue;
        }
        live.push(notice.id);
        const text = noticeText(notice.text, context.lang);
        const notStarted = notice.from && Date.parse(notice.from) > now;
        const expired = notice.until && Date.parse(notice.until) <= now;
        const otherCountry = Array.isArray(notice.countries) && notice.countries.length > 0 && notice.countries.indexOf(context.country) === -1;
        if (notice.notify !== true || !text || notStarted || expired || otherCountry || notified.indexOf(notice.id) !== -1) {
            continue;
        }
        notifications.push({
            id: noticeNumber(notice.id),
            title: noticeText(notice.title, context.lang) || 'Gasolinera+',
            body: text,
            scheduleAt: new Date(now + 1000),
        });
        notified.push(notice.id);
    }
    writeJson('noticesNotified', notified.filter((id) => live.indexOf(id) !== -1));
    if (notifications.length > 0) {
        CapacitorNotifications.schedule(notifications);
    }
    return notifications.length;
}

addEventListener('syncFavorites', (resolve, reject, args) => {
    try {
        if (args && args.favorites) {
            writeJson('favorites', args.favorites);
        }
        if (args && typeof args.enabled === 'boolean') {
            writeJson('enabled', args.enabled);
        }
        if (args && typeof args.threshold === 'number') {
            writeJson('threshold', args.threshold);
        }
        if (args && typeof args.rises === 'boolean') {
            writeJson('rises', args.rises);
        }
        if (args && args.labels) {
            writeJson('labels', args.labels);
        }
        if (args && args.texts) {
            writeJson('texts', args.texts);
        }
        if (args && args.noticeContext) {
            writeJson('noticeContext', args.noticeContext);
        }
        resolve();
    } catch (e) {
        reject(e);
    }
});

addEventListener('checkPrices', async (resolve, reject) => {
    try {
        const sent = await checkPrices();
        const notices = await checkNotices();
        resolve({ sent, notices });
    } catch (e) {
        reject(e);
    }
});
