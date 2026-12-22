// En la app de Android, la lista y el mapa solo salen de la copia de precios del móvil si es reciente; si no, del servidor.
// Si no, la lista enseñaba precios de hace días (en una instalación nueva, los de la copia que viene dentro de la app) mientras
// la ficha, que siempre pide el precio al servidor, enseñaba los de hoy.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(root, 'js', 'api.js'), 'utf8') + '\nreturn { OfflineEngine, Api };';

const HOUR = 60 * 60 * 1000;
const station = { ideess: '1', rotulo: 'PRUEBA', direccion: 'CALLE 1', municipio: 'Bilbao', localidad: 'Bilbao', provincia: 'BIZKAIA', lat: 43.263, lon: -2.935, is_24h: 1, precios: { gasoleo_a: 1.999 } };

function payload(hoursOld, price = 1.999) {
    return { generatedAt: new Date(Date.now() - hoursOld * HOUR).toISOString(), snapshotDate: '2026-01-01', stations: [{ ...station, precios: { gasoleo_a: price } }] };
}

// Un «móvil» con la copia dada y un servidor que anota lo que le piden y contesta con el precio de hoy.
function phone(cached, native, options = {}) {
    const requests = [];
    let engine = null;
    const GPNative = {
        isNative: () => native,
        apiBase: () => 'https://servidor.test',
        cachedOfflineStations: async () => cached,
        refreshOfflineData: async () => {
            if (options.download) {
                engine.OfflineEngine.replaceStations(options.download());
            }
        },
    };
    const GPCountry = {
        code: 'es',
        liteUrl: () => '/data/stations-lite.json',
        liteUrlFor: () => '/data/stations-lite.json',
        apiQuery: (path) => path,
    };
    const GPBboxGrid = { snap: (params) => params };
    const fetchStub = async (url) => {
        requests.push(String(url));
        if (options.answer) {
            return options.answer();
        }
        if (String(url).includes('/api/stations/')) {
            return { ok: true, status: 200, json: async () => ({ stations: [{ ideess: '1', precio: 1.5, precios: { gasoleo_a: 1.5 } }], offline: false, fromServer: true }) };
        }
        return { ok: true, status: 200, json: async () => payload(0) };
    };
    engine = new Function('GPNative', 'GPCountry', 'GPBboxGrid', 'fetch', source)(GPNative, GPCountry, GPBboxGrid, fetchStub);
    return { ...engine, requests };
}

const near = { lat: 43.263, lon: -2.935, radius: 10, sort: 'price', fuel: 'gasoleo_a', open: '', offset: 0, limit: 20 };
const box = { north: 43.4, south: 43.2, east: -2.8, west: -3.1, fuel: 'gasoleo_a', open: '' };

// 1. Copia de hace tres días: la lista va al servidor.
{
    const { Api, requests } = phone(payload(72), true);
    const result = await Api.near(near);
    assert.equal(result.fromServer, true, 'con la copia vieja, la lista sale del servidor');
    assert.ok(requests.some((url) => url.includes('/api/stations/near')));
}

// 2. Copia de hace dos horas: se usa, sin tocar el servidor.
{
    const { Api, requests } = phone(payload(2), true);
    const result = await Api.near(near);
    assert.equal(result.fromServer, undefined);
    assert.equal(result.stations[0].precios.gasoleo_a, 1.999);
    assert.equal(requests.length, 0, 'con la copia reciente no hace falta el servidor');
}

// 3. Lo mismo para el mapa.
{
    const old = phone(payload(72), true);
    assert.equal((await old.Api.bbox(box)).fromServer, true);
    const fresh = phone(payload(1), true);
    assert.equal((await fresh.Api.bbox(box)).fromServer, undefined);
    assert.equal(fresh.requests.length, 0);
}

// 4. Una copia sin fecha se da por vieja.
{
    const { Api } = phone([station], true);
    assert.equal((await Api.near(near)).fromServer, true);
}

// 5. Al llegar una copia nueva (la descarga del arranque), la misma sesión la usa.
{
    const { OfflineEngine, Api, requests } = phone(payload(72), true);
    assert.equal((await Api.near(near)).fromServer, true);
    OfflineEngine.replaceStations(payload(0));
    const before = requests.length;
    const result = await Api.near(near);
    assert.equal(result.fromServer, undefined, 'con la copia nueva, vuelve a la copia local');
    assert.equal(requests.length, before);
}

// 6. En la web no cambia nada: siempre el servidor.
{
    const { Api } = phone(payload(0), false);
    assert.equal((await Api.near(near)).fromServer, true);
}

// 7. Si el servidor no da la lista (sin conexión, error 503 o una respuesta que no es la nuestra), la app usa la copia vieja.
const failures = {
    'sin conexión': async () => { throw new TypeError('Failed to fetch'); },
    'error 503': async () => ({ ok: false, status: 503, json: async () => ({ error: 'No disponible' }) }),
    'wifi con portal': async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('<html>'); } }),
};
for (const [name, answer] of Object.entries(failures)) {
    const app = phone(payload(72), true, { answer });
    const list = await app.Api.near(near);
    assert.equal(list.offline, true, name);
    assert.equal(list.stations[0].precios.gasoleo_a, 1.999, name);
    assert.equal((await app.Api.bbox(box)).stations[0].precio, 1.999, name + ' (mapa)');
    // La web no tiene copia que valga para tapar un error del servidor: lo sigue enseñando.
    if (name === 'error 503') {
        await assert.rejects(phone(payload(0), false, { answer }).Api.near(near), /No disponible/);
    }
}

// 8. Un mapa cancelado (se ha movido otra vez) se queda cancelado: no cae a la copia.
{
    const abort = async () => { throw Object.assign(new Error('cancelado'), { name: 'AbortError' }); };
    await assert.rejects(phone(payload(72), true, { answer: abort }).Api.bbox(box), { name: 'AbortError' });
}

// 9. Las más baratas y la ruta solo salen de la copia: con la vieja, esperan a la descarga.
{
    const app = phone(payload(72), true, { download: () => payload(0, 1.5) });
    assert.equal((await app.OfflineEngine.cheapest({ fuel: 'gasoleo_a' })).stations[0].precios.gasoleo_a, 1.5);
    const route = phone(payload(72), true, { download: () => payload(0, 1.5) });
    assert.equal((await route.OfflineEngine.loadCountries(['es']))[0].precios.gasoleo_a, 1.5);
    const offline = phone(payload(72), true);
    assert.equal((await offline.OfflineEngine.cheapest({ fuel: 'gasoleo_a' })).stations[0].precios.gasoleo_a, 1.999, 'sin descarga, la vieja');
}

// 10. Una lectura lenta de la copia vieja no pisa la recién descargada.
{
    let finish;
    const slow = new Promise((resolve) => { finish = resolve; });
    const app = phone(slow, true);
    const reading = app.OfflineEngine.loadData();
    app.OfflineEngine.replaceStations(payload(0, 1.5));
    finish(payload(72));
    assert.equal((await reading)[0].precios.gasoleo_a, 1.5);
}

// 11. Una fecha futura (reloj del móvil mal) no cuenta como reciente.
assert.equal(await phone(payload(-48), true).OfflineEngine.isFresh(), false);

console.log('offline-fresca: OK');
