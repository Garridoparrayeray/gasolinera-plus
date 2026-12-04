// Fichero de avisos (avisos.json de la release «avisos»): publicar, retirar y activar el mantenimiento automático.
// La lógica es pura y se prueba en tests/avisos-feed.test.mjs; la acción de GitHub «Avisos» solo la llama.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LANGS = ['es', 'pt', 'fr', 'it', 'eu'];
const LEVELS = ['info', 'warning', 'maintenance'];
export const AUTO_ID = 'mantenimiento-auto';
export const AUTO_TEXT = {
    es: 'Estamos con problemas técnicos. Los datos guardados siguen disponibles y volveremos enseguida.',
    pt: 'Estamos com problemas técnicos. Os dados guardados continuam disponíveis e voltaremos em breve.',
    fr: 'Nous rencontrons des problèmes techniques. Les données enregistrées restent disponibles et nous revenons très vite.',
    it: 'Stiamo avendo problemi tecnici. I dati salvati restano disponibili e torneremo presto.',
    eu: 'Arazo teknikoak ditugu. Gordetako datuak eskuragarri jarraitzen dute eta laster itzuliko gara.',
};

export function emptyFeed() {
    return { version: 1, updatedAt: null, notices: [] };
}

export function normalizeText(text) {
    const out = {};
    for (const lang of LANGS) {
        if (text && typeof text[lang] === 'string' && text[lang].trim() !== '') {
            out[lang] = text[lang].trim();
        }
    }
    return out;
}

export function removeExpired(feed, now) {
    return { ...feed, notices: feed.notices.filter((notice) => !notice.until || Date.parse(notice.until) > now) };
}

export function publish(feed, params, now) {
    const text = normalizeText(params.text);
    if (!params.id || !/^[a-z0-9][a-z0-9-]{0,60}$/.test(params.id)) {
        throw new Error('El identificador solo admite minúsculas, números y guiones (máximo 61 caracteres)');
    }
    if (!text.es) {
        throw new Error('Hace falta al menos el texto en español');
    }
    if (!LEVELS.includes(params.level)) {
        throw new Error('Nivel no válido: ' + params.level);
    }
    const notice = { id: params.id, level: params.level, text };
    if (params.title) {
        notice.title = normalizeText(params.title);
    }
    if (Array.isArray(params.countries) && params.countries.length > 0) {
        notice.countries = params.countries;
    }
    if (params.hours && Number(params.hours) > 0) {
        notice.until = new Date(now + Number(params.hours) * 3600 * 1000).toISOString();
    }
    if (params.notify === true) {
        notice.notify = true;
    }
    const others = removeExpired(feed, now).notices.filter((existing) => existing.id !== notice.id);
    return { version: 1, updatedAt: new Date(now).toISOString(), notices: [...others, notice] };
}

export function clear(feed, id, now) {
    const kept = removeExpired(feed, now).notices.filter((notice) => id !== 'todos' && notice.id !== id);
    return { version: 1, updatedAt: new Date(now).toISOString(), notices: kept };
}

export function setAutoMaintenance(feed, on, now) {
    const active = feed.notices.some((notice) => notice.id === AUTO_ID);
    if (on && !active) {
        return publish(feed, { id: AUTO_ID, level: 'maintenance', text: AUTO_TEXT, notify: false }, now);
    }
    if (!on && active) {
        return clear(feed, AUTO_ID, now);
    }
    return feed;
}

function gh(args) {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

function readRemoteFeed(dir, repo) {
    try {
        gh(['release', 'download', 'avisos', '-p', 'avisos.json', '-D', dir, '--clobber', '-R', repo]);
        return JSON.parse(readFileSync(join(dir, 'avisos.json'), 'utf8'));
    } catch (error) {
        return emptyFeed();
    }
}

function writeRemoteFeed(dir, repo, feed) {
    const file = join(dir, 'avisos.json');
    writeFileSync(file, JSON.stringify(feed, null, 1) + '\n');
    try {
        gh(['release', 'view', 'avisos', '-R', repo]);
    } catch (error) {
        gh(['release', 'create', 'avisos', '-R', repo, '--title', 'Avisos de Gasolinera+', '--notes', 'Avisos que la app y la web leen: incidencias, mantenimiento y novedades. Los publica la acción «Avisos».', '--latest=false']);
    }
    gh(['release', 'upload', 'avisos', file, '--clobber', '-R', repo]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const repo = process.env.GITHUB_REPOSITORY;
    const dir = mkdtempSync(join(tmpdir(), 'avisos-'));
    const now = Date.now();
    const action = process.argv[2];
    const feed = readRemoteFeed(dir, repo);
    let next = feed;
    if (action === 'publish') {
        next = publish(feed, {
            id: process.env.NOTICE_ID,
            level: process.env.NOTICE_LEVEL,
            text: { es: process.env.NOTICE_ES, pt: process.env.NOTICE_PT, fr: process.env.NOTICE_FR, it: process.env.NOTICE_IT, eu: process.env.NOTICE_EU },
            countries: (process.env.NOTICE_COUNTRIES || '').split(',').map((code) => code.trim()).filter(Boolean),
            hours: process.env.NOTICE_HOURS,
            notify: process.env.NOTICE_NOTIFY === 'true',
        }, now);
    } else if (action === 'clear') {
        next = clear(feed, process.env.NOTICE_ID, now);
    } else if (action === 'maintenance-on') {
        next = setAutoMaintenance(feed, true, now);
    } else if (action === 'maintenance-off') {
        next = setAutoMaintenance(feed, false, now);
    } else {
        throw new Error('Acción desconocida: ' + action);
    }
    if (next !== feed) {
        writeRemoteFeed(dir, repo, next);
    }
    let note = '';
    if (next === feed) {
        note = ' (sin cambios)';
    }
    console.log(`avisos: ${action} → ${next.notices.length} aviso(s) publicados${note}`);
}
