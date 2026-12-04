import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const Core = new Function(readFileSync(join(root, 'js', 'notices-core.js'), 'utf8') + '\nreturn GPNoticesCore;')();

const now = Date.parse('2026-12-04T12:00:00Z');
const feed = {
    version: 1,
    notices: [
        { id: 'incidencia', level: 'warning', text: { es: 'Estamos con problemas', fr: 'Nous avons des problèmes' }, notify: true },
        { id: 'mantenimiento', level: 'maintenance', text: { es: 'Servidor en mantenimiento' } },
        { id: 'novedad', text: { es: 'Ya está Italia', it: "C'è anche l'Italia" } },
        { id: 'futuro', text: { es: 'Mañana' }, from: '2026-12-05T00:00:00Z' },
        { id: 'caducado', text: { es: 'Ayer' }, until: '2026-12-03T00:00:00Z' },
        { id: 'solo-francia', text: { es: 'Solo Francia' }, countries: ['fr'] },
        { id: 'sin-texto', text: {} },
    ],
};

{
    const shown = Core.activeNotices(feed, { now, country: 'es', lang: 'es' });
    assert.deepEqual(shown.map((n) => n.id), ['mantenimiento', 'incidencia', 'novedad'], 'mantenimiento primero, luego aviso y luego novedad; sin futuros, caducados, de otro país ni sin texto');
    assert.equal(shown[0].closable, false, 'el mantenimiento no se puede cerrar');
    assert.equal(shown[1].closable, true);
}

{
    const fr = Core.activeNotices(feed, { now, country: 'fr', lang: 'fr' });
    assert.ok(fr.some((n) => n.id === 'solo-francia'), 'un aviso de un país solo sale en ese país');
    assert.equal(fr.find((n) => n.id === 'incidencia').text, 'Nous avons des problèmes', 'usa el idioma de la app');
    assert.equal(fr.find((n) => n.id === 'novedad').text, 'Ya está Italia', 'sin su idioma cae al español');
}

{
    const shown = Core.activeNotices(feed, { now, country: 'es', lang: 'es', dismissed: ['incidencia', 'mantenimiento'] });
    assert.deepEqual(shown.map((n) => n.id), ['mantenimiento', 'novedad'], 'lo cerrado no vuelve, salvo el mantenimiento');
}

{
    const shown = Core.activeNotices(feed, { now, country: 'es', lang: 'es' });
    assert.deepEqual(Core.pendingNotifications(shown, []).map((n) => n.id), ['incidencia'], 'solo notifica los avisos con notify');
    assert.deepEqual(Core.pendingNotifications(shown, ['incidencia']), [], 'no repite una notificación ya enviada');
    assert.deepEqual(Core.trimNotified(['incidencia', 'viejo'], feed), ['incidencia'], 'olvida los avisos que ya no están publicados');
}

assert.deepEqual(Core.activeNotices(null, {}), [], 'sin fichero no hay avisos');
assert.deepEqual(Core.activeNotices({ notices: 'mal' }, {}), [], 'un fichero mal formado no rompe nada');
assert.equal(Core.pickText({ es: 'a', pt: 'b' }, 'pt'), 'b');
assert.equal(Core.pickText('solo texto', 'fr'), 'solo texto');

{
    const feedOk = await Core.fetchFeed(async () => ({ ok: true, json: async () => feed }));
    assert.equal(feedOk.notices.length, 7);
    assert.equal(await Core.fetchFeed(async () => ({ ok: false })), null, 'un error HTTP no rompe');
    assert.equal(await Core.fetchFeed(async () => { throw new Error('sin red'); }), null, 'sin red no rompe');
    assert.equal(await Core.fetchFeed(async () => ({ ok: true, json: async () => ({ cosa: 1 }) })), null, 'un fichero sin avisos no se acepta');
}

console.log('notices: OK');
