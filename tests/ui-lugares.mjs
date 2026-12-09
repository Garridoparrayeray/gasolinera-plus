import { launch } from './cdp.mjs';

// El buscador encuentra cualquier ciudad o pueblo del país aunque no tenga gasolineras (Hendaye en Francia).
// La API se simula y se desactiva el service worker; la lista de lugares (data/places-fr.json) es la real.
const s = await launch(Number(process.env.CDP_PORT || 9387));
const { ev, go, check, waitFor } = s;
s.ignoreHttp = /github\.com|stats\/national|stations\/bbox/;

const station = (ideess, rotulo, municipio, precio, km) => ({
    ideess, rotulo, direccion: 'CALLE PRUEBA 1', municipio, lat: 43.33, lon: -1.8, is24h: false, horarioRaw: '', distanciaKm: km,
    precios: { gasoleo_a: precio }, tendencias: { gasoleo_a: 'same' },
});
const lists = {
    fr: { stations: [station('64600008', 'STATION URRUGNE', 'Urrugne', 1.979, 5.1)], total: 1, hasMore: false },
    es: { stations: [station('147', 'ALCAMPO IRUN', 'Irun', 1.507, 6.9)], total: 40, hasMore: true },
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
    let body = null;
    if (url.pathname === '/api/stations/near') {
        body = lists[pais];
    } else if (url.pathname === '/api/stations/search') {
        body = { stations: [], total: 0, hasMore: false, geocodedFrom: url.searchParams.get('q') };
    } else if (url.pathname === '/api/stations/suggest-places') {
        body = { places: [] };
    }
    if (body === null) {
        s.send('Fetch.continueRequest', { requestId });
        return;
    }
    s.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(body)).toString('base64') });
};

await s.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await s.send('Network.enable');
await s.send('Network.setBypassServiceWorker', { bypass: true });
await s.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*' }] });
await go('/', 500);
await ev("localStorage.clear(); localStorage.setItem('gasolinera_location_pref','off'); localStorage.setItem('gasolinera_fuel','gasoleo_a')");
await go('/?pais=fr&lang=es', 2500);

async function type(text) {
    await ev(`(() => { const i = document.getElementById('search-input'); i.focus(); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
}

s.where = 'país en español';
check('con Francia e interfaz en español, la lista no dice «España»', (await waitFor("document.getElementById('stations-status').textContent.includes('Francia')", 8000)) && !(await ev("document.getElementById('stations-status').textContent")).includes('España'), await ev("document.getElementById('stations-status').textContent"));
await type('irun');
check('escribir Irun en Francia lo sugiere con su país, España', await waitFor("[...document.querySelectorAll('#search-suggestions button')].some((b) => b.textContent.startsWith('Irun') && b.textContent.includes('España'))", 8000), await ev("[...document.querySelectorAll('#search-suggestions button')].map((b) => b.textContent).join(' | ')"));
await ev("document.getElementById('search-input').value = ''; document.getElementById('search-input').dispatchEvent(new Event('input', { bubbles: true }))");

s.where = 'sugerencia';
await type('hendaye');
check('el desplegable sugiere Hendaye aunque no tenga gasolineras', await waitFor("[...document.querySelectorAll('#search-suggestions button')].some((b) => b.textContent.startsWith('Hendaye'))", 8000));
check('con su departamento', (await ev("[...document.querySelectorAll('#search-suggestions button')].find((b) => b.textContent.startsWith('Hendaye')).textContent")).includes('Pyrénées-Atlantiques'));
requests.length = 0;
await ev("[...document.querySelectorAll('#search-suggestions button')].find((b) => b.textContent.startsWith('Hendaye')).click()");
await new Promise((resolve) => setTimeout(resolve, 1200));
check('elegir una sugerencia solo rellena el buscador', (await ev("document.getElementById('search-input').value")) === 'Hendaye');
check('y no lanza la búsqueda: no se ha pedido ninguna lista', !requests.some((r) => r.startsWith('/api/stations/near') || r.startsWith('/api/stations/search')), requests.join(' '));
check('el desplegable se cierra', (await ev("document.getElementById('search-suggestions').hidden")) === true);
await ev("document.getElementById('stations-search-btn').click()");
check('al pulsar Buscar, enseña las gasolineras de alrededor de Hendaye', await waitFor("document.querySelectorAll('#stations-list .station-card').length >= 2", 8000));
check('se busca alrededor de sus coordenadas, a 20 km', requests.some((r) => r.startsWith('/api/stations/near') && r.includes('lat=43.358') && r.includes('lon=-1.774') && r.includes('radius=20')), requests.join(' '));
const countriesOfList = "[...document.querySelectorAll('#stations-list .station-card__country')].map((n) => n.textContent).sort().join('|')";
await waitFor(countriesOfList + " === 'España|Francia'", 8000);
check('mezcla las dos orillas con el país debajo', (await ev(countriesOfList)) === 'España|Francia', await ev(countriesOfList));
check('avisa de que no tiene gasolineras propias', (await ev("document.getElementById('stations-geocoded-note').hidden")) === false);

s.where = 'filtros sin buscar';
await type('biarritz');
await waitFor("[...document.querySelectorAll('#search-suggestions button')].some((b) => b.textContent.startsWith('Biarritz'))", 8000);
await ev("[...document.querySelectorAll('#search-suggestions button')].find((b) => b.textContent.startsWith('Biarritz')).click()");
requests.length = 0;
await ev("(() => { const r = document.getElementById('filter-radius'); r.value = '10'; r.dispatchEvent(new Event('change', { bubbles: true })); })()");
await new Promise((resolve) => setTimeout(resolve, 1200));
check('cambiar un filtro con un lugar elegido no lanza la búsqueda', !requests.some((r) => r.startsWith('/api/stations/near') || r.startsWith('/api/stations/search')), requests.join(' '));
await ev("document.getElementById('stations-search-btn').click()");
check('al pulsar Buscar se busca con ese filtro', await waitFor("document.getElementById('stations-geocoded-note').textContent.includes('20 km')", 8000));
await ev("(() => { const r = document.getElementById('filter-radius'); r.value = '5'; r.dispatchEvent(new Event('change', { bubbles: true })); })()");
await new Promise((resolve) => setTimeout(resolve, 1500));

s.where = 'toque largo';
await ev("document.getElementById('search-input').value = ''; document.getElementById('search-input').dispatchEvent(new Event('input', { bubbles: true }))");
await type('hendaye');
await waitFor("[...document.querySelectorAll('#search-suggestions button')].some((b) => b.textContent.startsWith('Hendaye'))", 8000);
const rect = await ev("(() => { const b = [...document.querySelectorAll('#search-suggestions button')].find((x) => x.textContent.startsWith('Hendaye')).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()");
await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y });
await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
await new Promise((resolve) => setTimeout(resolve, 300));
await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
await new Promise((resolve) => setTimeout(resolve, 600));
check('un toque que dura más de 150 ms también rellena el buscador', (await ev("document.getElementById('search-input').value")) === 'Hendaye');
requests.length = 0;
await ev("document.getElementById('stations-search-btn').click()");
check('y al pulsar Buscar usa las coordenadas del lugar', await waitFor("document.querySelectorAll('#stations-list .station-card').length >= 2", 8000) && requests.some((r) => r.startsWith('/api/stations/near') && r.includes('lat=43.358')), requests.join(' '));

s.where = 'alias y Enter';
await type('Hendaya');
await ev("document.getElementById('search-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }))");
requests.length = 0;
check('escribir Hendaya y pulsar Enter también lo encuentra', await waitFor("document.getElementById('stations-status').textContent.includes('Hendaya')", 8000));
await waitFor("document.querySelectorAll('#stations-list .station-card').length >= 2", 8000);
check('usa las coordenadas de la lista, no un geocodificador', requests.some((r) => r.startsWith('/api/stations/near') && r.includes('lat=43.358')), requests.join(' '));

s.where = 'radio 25';
await ev("(() => { const r = document.getElementById('filter-radius'); r.value = '25'; r.dispatchEvent(new Event('change', { bubbles: true })); })()");
await new Promise((resolve) => setTimeout(resolve, 1500));
await type('hendaye');
await waitFor("[...document.querySelectorAll('#search-suggestions button')].some((b) => b.textContent.startsWith('Hendaye'))", 8000);
await ev("[...document.querySelectorAll('#search-suggestions button')].find((b) => b.textContent.startsWith('Hendaye')).click()");
requests.length = 0;
await ev("document.getElementById('stations-search-btn').click()");
await waitFor("(document.getElementById('stations-geocoded-note').textContent || '').includes('25 km')", 8000);
check('con 25 km elegidos se busca a 25 km', requests.some((r) => r.startsWith('/api/stations/near') && r.includes('radius=25')), requests.join(' '));
check('y la nota dice 25 km, no 20', (await ev("document.getElementById('stations-geocoded-note').textContent")).includes('25 km'));

s.where = 'francés';
await ev("localStorage.setItem('gasolinera_location_pref','off'); localStorage.setItem('gasolinera_fuel','gasoleo_a')");
await go('/?pais=fr&lang=fr', 2500);
await ev("(() => { const r = document.getElementById('filter-radius'); r.value = '25'; r.dispatchEvent(new Event('change', { bubbles: true })); })()");
await type('hendaye');
await waitFor("[...document.querySelectorAll('#search-suggestions button')].some((b) => b.textContent.startsWith('Hendaye'))", 8000);
await ev("[...document.querySelectorAll('#search-suggestions button')].find((b) => b.textContent.startsWith('Hendaye')).click()");
await ev("document.getElementById('stations-search-btn').click()");
await waitFor("(document.getElementById('stations-geocoded-note').textContent || '').includes('25 km') && document.querySelectorAll('#stations-list .station-card__country').length >= 2", 8000);
const note = await ev("document.getElementById('stations-geocoded-note').textContent");
check('en francés la nota también dice 25 km y está traducida', note.includes('25 km') && note.includes('environs'), note);
check('en francés los países salen traducidos', (await ev("[...document.querySelectorAll('#stations-list .station-card__country')].map((n) => n.textContent).sort().join('|')")) === 'Espagne|France');

s.where = 'cambio de idioma';
await ev("document.querySelector('#stations-list').scrollIntoView()");
await ev("GPCountry.setLang('es')");
await new Promise((resolve) => setTimeout(resolve, 3500));
check('al cambiar de idioma se conserva el texto del buscador', (await ev("document.getElementById('search-input').value")) === 'Hendaye');
check('y vuelve a la misma búsqueda, ya en español', await waitFor("(document.getElementById('stations-geocoded-note').textContent || '').includes('alrededor') && document.querySelectorAll('#stations-list .station-card').length >= 2", 8000), await ev("document.getElementById('stations-geocoded-note').textContent"));
check('el radio elegido sigue siendo 25 km', (await ev("document.getElementById('stations-geocoded-note').textContent")).includes('25 km'));
await go('/?pais=fr&lang=fr', 2000);
check('al recargar sin cambiar de idioma no se restaura nada', (await ev("document.getElementById('search-input').value")) === '');

s.where = 'sin lugar';
await type('zzzzqq');
await new Promise((resolve) => setTimeout(resolve, 1500));
check('un texto que no es ningún lugar no sugiere nada', (await ev("document.getElementById('search-suggestions').hidden")) === true);

s.finish('LUGARES');
