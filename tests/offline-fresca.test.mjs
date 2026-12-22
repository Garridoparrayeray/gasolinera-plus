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

function payload(hoursOld) {
    return { generatedAt: new Date(Date.now() - hoursOld * HOUR).toISOString(), snapshotDate: '2026-01-01', stations: [station] };
}

// Un «móvil» con la copia dada y un servidor que anota lo que le piden y contesta con el precio de hoy.
function phone(cached, native) {
    const requests = [];
    const GPNative = {
        isNative: () => native,
        apiBase: () => 'https://servidor.test',
        cachedOfflineStations: async () => cached,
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
        if (String(url).includes('/api/stations/')) {
            return { ok: true, status: 200, json: async () => ({ stations: [{ ideess: '1', precio: 1.5, precios: { gasoleo_a: 1.5 } }], offline: false, fromServer: true }) };
        }
        return { ok: true, status: 200, json: async () => payload(0) };
    };
    const engine = new Function('GPNative', 'GPCountry', 'GPBboxGrid', 'fetch', source)(GPNative, GPCountry, GPBboxGrid, fetchStub);
    return { ...engine, requests };
}

const near = { lat: 43.263, lon: -2.935, radius: 10, sort: 'price', fuel: 'gasoleo_a', open: '', offset: 0, limit: 20 };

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
    const bbox = { north: 43.4, south: 43.2, east: -2.8, west: -3.1, fuel: 'gasoleo_a', open: '' };
    assert.equal((await old.Api.bbox(bbox)).fromServer, true);
    const fresh = phone(payload(1), true);
    assert.equal((await fresh.Api.bbox(bbox)).fromServer, undefined);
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

// 7. Sin conexión y con la copia vieja, la lista sale de la copia (mejor vieja que nada).
{
    const engine = phone(payload(72), true);
    const failing = new Function('GPNative', 'GPCountry', 'GPBboxGrid', 'fetch', source)(
        { isNative: () => true, apiBase: () => 'https://servidor.test', cachedOfflineStations: async () => payload(72) },
        { code: 'es', liteUrl: () => '/x', liteUrlFor: () => '/x', apiQuery: (path) => path },
        { snap: (params) => params },
        async () => { throw new TypeError('Failed to fetch'); },
    );
    const result = await failing.Api.near(near);
    assert.equal(result.offline, true);
    assert.equal(result.stations[0].precios.gasoleo_a, 1.999);
    assert.ok(engine);
}

console.log('offline-fresca: OK');
