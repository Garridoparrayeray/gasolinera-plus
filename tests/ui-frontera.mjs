import { launch, BASE } from './cdp.mjs';

// Cerca de la frontera (Hendaya, Francia): «Cerca de ti» mezcla las gasolineras de España y pone el país debajo.
// La API se simula para no depender de los datos del día.
const s = await launch(Number(process.env.CDP_PORT || 9385));
const { ev, go, check, waitFor } = s;
s.ignoreHttp = /github\.com|api\/stations\/(10|147|64)/;

const station = (ideess, rotulo, municipio, precio, km, lat, lon) => ({
    ideess, rotulo, direccion: 'CALLE PRUEBA 1', municipio, lat, lon, is24h: false, horarioRaw: '', distanciaKm: km,
    precios: { gasoleo_a: precio }, tendencias: { gasoleo_a: 'same' },
});
const lists = {
    fr: { stations: [station('64600007', 'TOTALENERGIES', 'Hendaye', 1.999, 1.2, 43.37, -1.77), station('64600008', 'STATION URRUGNE', 'Urrugne', 1.979, 8.2, 43.35, -1.69)], total: 2, hasMore: false },
    es: { stations: [station('147', 'ALCAMPO IRUN', 'Irun', 1.507, 6.9, 43.32, -1.83), station('10', 'REPSOL', 'Hondarribia', 1.529, 4.1, 43.36, -1.79)], total: 88, hasMore: true },
};
const requests = [];
s.onEvent = (message) => {
    if (message.method !== 'Fetch.requestPaused') {
        return;
    }
    const { requestId, request } = message.params;
    const url = new URL(request.url);
    const pais = url.searchParams.get('pais') || 'es';
    requests.push(url.pathname + url.search);
    if (url.pathname === '/api/stations/near') {
        const body = Buffer.from(JSON.stringify(lists[pais])).toString('base64');
        s.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body });
    } else {
        s.send('Fetch.continueRequest', { requestId });
    }
};

await s.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await s.send('Browser.grantPermissions', { origin: BASE, permissions: ['geolocation'] });
await s.send('Emulation.setGeolocationOverride', { latitude: 43.37, longitude: -1.78, accuracy: 20 });
await s.send('Network.enable');
await s.send('Network.setBypassServiceWorker', { bypass: true });
await s.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/stations/*' }] });
await go('/', 500);
await ev("localStorage.clear(); localStorage.setItem('gasolinera_location_pref','on'); localStorage.setItem('gasolinera_fuel','gasoleo_a')");

s.where = 'frontera';
await go('/?pais=fr&lang=es', 3500);
check('hay filas', await waitFor("document.querySelectorAll('#stations-list .station-card').length >= 4", 8000));
const names = await ev("[...document.querySelectorAll('#stations-list .station-card strong')].map((n) => n.textContent).join('|')");
check('mezcla las dos orillas, la más barata primero', names === 'ALCAMPO IRUN|REPSOL|STATION URRUGNE|TOTALENERGIES', names);
const countries = await ev("[...document.querySelectorAll('#stations-list .station-card__country')].map((n) => n.textContent).join('|')");
check('cada fila lleva su país debajo', countries === 'España|España|Francia|Francia', countries);
check('las filas de otro país no llevan favorita ni comparar', (await ev("document.querySelectorAll('#stations-list .station-card:nth-child(1) .row-action').length")) === 0);
check('las filas de tu país sí', (await ev("document.querySelectorAll('#stations-list .station-card:nth-child(3) .row-action').length")) === 2);
check('se pide también a España (sin parámetro de país: es el país base)', requests.some((r) => r.startsWith('/api/stations/near') && !r.includes('pais=')));

s.where = 'ficha';
await ev("document.querySelector('#stations-list .station-card:nth-child(1) .station-card__open').click()");
await new Promise((resolve) => setTimeout(resolve, 1500));
check('la ficha de una de España se pide a la API de España', requests.some((r) => r.startsWith('/api/stations/147') && !r.includes('pais=fr')), requests.join(' '));

s.where = 'lejos';
requests.length = 0;
await ev("localStorage.setItem('gasolinera_location_pref','on')");
await s.send('Emulation.setGeolocationOverride', { latitude: 45.76, longitude: 4.84, accuracy: 20 });
await go('/?pais=fr&lang=es', 3500);
await waitFor("document.querySelectorAll('#stations-list .station-card').length > 0", 8000);
check('lejos de la frontera no sale el país ni se pide a otro', (await ev("document.querySelectorAll('#stations-list .station-card__country').length")) === 0 && !requests.some((r) => r.startsWith('/api/stations/near') && !r.includes('pais=fr')));

s.finish('FRONTERA');
