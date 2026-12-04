import assert from 'node:assert/strict';
import { AUTO_ID, clear, emptyFeed, publish, removeExpired, setAutoMaintenance } from '../scripts/avisos-feed.mjs';

const now = Date.parse('2026-12-04T12:00:00Z');
const texts = { es: 'Hola', fr: 'Salut', it: '  ' };

{
    const feed = publish(emptyFeed(), { id: 'novedad', level: 'info', text: texts, countries: ['fr'], hours: 24, notify: true }, now);
    assert.equal(feed.notices.length, 1);
    const [notice] = feed.notices;
    assert.deepEqual(notice.text, { es: 'Hola', fr: 'Salut' }, 'solo se guardan los idiomas con texto');
    assert.deepEqual(notice.countries, ['fr']);
    assert.equal(notice.until, '2026-12-05T12:00:00.000Z', 'caduca a las horas indicadas');
    assert.equal(notice.notify, true);
}

{
    const first = publish(emptyFeed(), { id: 'a', level: 'info', text: { es: 'uno' } }, now);
    const again = publish(first, { id: 'a', level: 'warning', text: { es: 'dos' } }, now);
    assert.equal(again.notices.length, 1, 'publicar con el mismo id lo reemplaza');
    assert.equal(again.notices[0].level, 'warning');
    assert.equal(again.notices[0].until, undefined, 'sin horas no caduca');
}

assert.throws(() => publish(emptyFeed(), { id: 'Mal Id', level: 'info', text: { es: 'x' } }, now), /identificador/);
assert.throws(() => publish(emptyFeed(), { id: 'ok', level: 'info', text: { fr: 'solo francés' } }, now), /español/);
assert.throws(() => publish(emptyFeed(), { id: 'ok', level: 'urgente', text: { es: 'x' } }, now), /Nivel/);

{
    const base = { version: 1, notices: [
        { id: 'viejo', level: 'info', text: { es: 'x' }, until: '2026-12-03T00:00:00Z' },
        { id: 'vigente', level: 'info', text: { es: 'y' }, until: '2026-12-09T00:00:00Z' },
        { id: 'sin-fin', level: 'info', text: { es: 'z' } },
    ] };
    assert.deepEqual(removeExpired(base, now).notices.map((n) => n.id), ['vigente', 'sin-fin'], 'los caducados se limpian');
    assert.deepEqual(clear(base, 'vigente', now).notices.map((n) => n.id), ['sin-fin']);
    assert.deepEqual(clear(base, 'todos', now).notices, [], '«todos» retira todos');
}

{
    const on = setAutoMaintenance(emptyFeed(), true, now);
    assert.equal(on.notices[0].id, AUTO_ID);
    assert.equal(on.notices[0].level, 'maintenance');
    assert.ok(on.notices[0].text.es && on.notices[0].text.fr && on.notices[0].text.pt && on.notices[0].text.it, 'el mantenimiento automático va en los cuatro idiomas');
    assert.equal(setAutoMaintenance(on, true, now), on, 'si ya está activo no cambia nada');
    assert.deepEqual(setAutoMaintenance(on, false, now).notices, [], 'al volver la web se retira');
    const empty = emptyFeed();
    assert.equal(setAutoMaintenance(empty, false, now), empty, 'retirarlo sin que esté no cambia nada');
}

console.log('avisos-feed: OK');
