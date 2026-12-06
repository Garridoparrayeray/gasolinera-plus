import { launch } from './cdp.mjs';

// Mapa base: el PMTiles propio de mapas.gasolineraplus.app si responde y, si no, las teselas de OpenStreetMap.
// El PMTiles se simula (uno mínimo y válido, sin teselas) para no depender de R2 ni de la red.
const s = await launch(Number(process.env.CDP_PORT || 9409));
const { ev, go, check, waitFor } = s;

const MAX_ZOOM = 14;
const BOUNDS = [-10, 35, 20, 52];

// PMTiles v3: cabecera de 127 bytes, directorio raíz vacío (un varint 0) y metadatos «{}», todo sin comprimir.
function tinyPmtiles() {
    const header = Buffer.alloc(127);
    header.write('PMTiles', 0, 'latin1');
    header[7] = 3;
    header.writeBigUInt64LE(127n, 8);
    header.writeBigUInt64LE(1n, 16);
    header.writeBigUInt64LE(128n, 24);
    header.writeBigUInt64LE(2n, 32);
    header.writeBigUInt64LE(130n, 40);
    header.writeBigUInt64LE(130n, 56);
    header[96] = 1;
    header[97] = 1;
    header[98] = 1;
    header[99] = 1;
    header[100] = 0;
    header[101] = MAX_ZOOM;
    BOUNDS.forEach((value, i) => header.writeInt32LE(value * 1e7, 102 + i * 4));
    return Buffer.concat([header, Buffer.from([0]), Buffer.from('{}')]);
}
const file = tinyPmtiles();

let down = false;
const asked = [];
s.onEvent = (message) => {
    if (message.method !== 'Fetch.requestPaused') {
        return;
    }
    const { requestId, request } = message.params;
    asked.push(request.headers.Range || request.headers.range || '');
    if (down) {
        s.send('Fetch.failRequest', { requestId, errorReason: 'TimedOut' });
        return;
    }
    let start = 0;
    let end = file.length - 1;
    const range = /bytes=(\d+)-(\d*)/.exec(request.headers.Range || request.headers.range || '');
    if (range) {
        start = Number(range[1]);
        if (range[2]) {
            end = Math.min(end, Number(range[2]));
        }
    }
    s.send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 206,
        responseHeaders: [
            { name: 'Content-Type', value: 'application/octet-stream' },
            { name: 'Content-Range', value: `bytes ${start}-${end}/${file.length}` },
            { name: 'ETag', value: '"prueba"' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
            { name: 'Access-Control-Expose-Headers', value: 'ETag, Content-Range' },
        ],
        body: file.subarray(start, end + 1).toString('base64'),
    });
};

await s.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await s.send('Network.enable');
await s.send('Network.setBypassServiceWorker', { bypass: true });
await s.send('Fetch.enable', { patterns: [{ urlPattern: '*mapas.gasolineraplus.app/*' }] });

s.where = 'mapa propio';
await go('/', 500);
await ev("localStorage.clear(); localStorage.setItem('gasolinera_fuel','gasoleo_a')");
await go('/', 2500);
check('la página de la web no trae protomaps de entrada', (await ev("fetch('/').then((r) => r.text()).then((t) => !t.includes('protomaps-leaflet'))")) === true);
check('el mapa usa el PMTiles propio', await waitFor("document.getElementById('map').dataset.basemap === 'propio'", 12000), await ev("document.getElementById('map').dataset.basemap || 'sin mapa'"));
check('primero lee solo la cabecera (127 bytes)', asked[0] === 'bytes=0-126', asked.join(' '));
check('protomaps se carga al crear el mapa', (await ev('typeof window.protomapsL')) === 'object');
check('no pide teselas a OpenStreetMap', (await ev("document.querySelectorAll('#map img[src*=\"tile.openstreetmap.org\"]').length")) === 0);

s.where = 'sin mapa propio';
down = true;
asked.length = 0;
await go('/', 2500);
check('si R2 no responde, cae a OpenStreetMap', await waitFor("document.getElementById('map').dataset.basemap === 'osm'", 12000), await ev("document.getElementById('map').dataset.basemap || 'sin mapa'"));
check('lo ha intentado antes', asked.length > 0);

s.finish('MAPA BASE');
