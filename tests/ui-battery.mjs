import { launch, sleep } from './cdp.mjs';

const s = await launch(Number(process.env.CDP_PORT || 9372));
const { ev, go, check, waitFor } = s;

const sizes = [{ n: 'movil', w: 390, h: 844, m: true }, { n: 'pc', w: 1366, h: 800, m: false }];
let sizeFilter = null;
if (process.env.SIZES) {
    sizeFilter = process.env.SIZES.split(',');
}

async function search(query) {
    await ev(`(()=>{const i=document.getElementById('search-input');i.value=${JSON.stringify(query)};i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('search-form').requestSubmit();})()`);
    await sleep(300);
    return waitFor("document.querySelectorAll('#stations-list li').length > 0 && !document.getElementById('pagination-status').textContent.includes('Cargando')", 10000);
}

async function openFirstStation() {
    await ev("document.querySelector('#stations-list li .station-card__open').click()");
    return waitFor("document.getElementById('station-modal').open && document.querySelectorAll('#modal-fuels li').length > 0", 8000);
}

async function closeModal() {
    await ev("document.getElementById('modal-close').click()");
    await waitFor("!document.getElementById('station-modal').open", 3000);
}

for (const size of sizes.filter((x) => !sizeFilter || sizeFilter.includes(x.n))) {
    await s.send('Emulation.setDeviceMetricsOverride', { width: size.w, height: size.h, deviceScaleFactor: 1, mobile: size.m });
    const tag = size.n;
    s.where = `${tag}/cerca`;
    await s.setGeolocation(43.2630, -2.9350);
    await go('/', 1500);
    await ev('localStorage.clear()');
    await go('/', 1500);
    check(`${tag} carga la lista de cercanas con ubicacion`, await waitFor("document.querySelectorAll('#stations-list li').length > 0", 12000), await ev("document.getElementById('stations-status').textContent + ' | dialogo=' + document.getElementById('geo-ask').open + ' | pref=' + localStorage.getItem('gasolinera_location_pref')"));
    check(`${tag} sin scroll horizontal`, (await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth')) <= 0);
    check(`${tag} paginador sin NaN`, !(await ev("document.getElementById('pagination-status').textContent")).includes('NaN'));
    check(`${tag} fecha de los precios visible`, await waitFor("!document.getElementById('national-date').hidden && /^Precios/.test(document.getElementById('national-date').textContent)", 6000));
    check(`${tag} media nacional cargada`, await waitFor("/\\d/.test(document.getElementById('national-gasoleo-a').textContent)", 6000));
    check(`${tag} sin librerias de CDN`, (await ev("[...document.scripts, ...document.querySelectorAll('link[rel=stylesheet]')].every(n => !/unpkg|jsdelivr|googleapis/.test(n.src || n.href))")) === true);
    await waitFor("!document.getElementById('get-app-desktop').hidden", 4000);
    check(`${tag} seccion para instalar la app`, (await ev("!document.getElementById('get-app').hidden && !document.getElementById('get-app-desktop').hidden && document.getElementById('get-app-android').hidden && document.getElementById('get-app-ios').hidden")) === true, await ev("['get-app','get-app-desktop','get-app-android','get-app-ios'].map((id) => id + '=' + document.getElementById(id).hidden).join(' ') + ' ' + navigator.userAgent + ' ' + navigator.platform + ' ' + navigator.maxTouchPoints"));
    await ev("document.getElementById('get-app-desktop').click()");
    check(`${tag} instrucciones de instalacion al pulsar`, (await ev("!document.getElementById('get-app-desktop-help').hidden")) === true);
    check(`${tag} aviso de Google Play en la pantalla principal`, (await ev("(() => { const banner = document.getElementById('play-banner'); return banner.hidden === false && banner.querySelector('a').href.startsWith('https://play.google.com/store/apps/details?id=app.vercel.gasolineraplus'); })()")) === true);
    await ev("document.getElementById('play-banner-close').click()");
    check(`${tag} el aviso de Google Play se cierra y queda anotado`, (await ev("document.getElementById('play-banner').hidden === true && Number(localStorage.getItem('gasolinera_play_banner_closed')) > 0")) === true);

    s.where = `${tag}/buscar`;
    // El nombre exacto de un municipio (Irun) enseña primero sus gasolineras y ofrece Iruña (Pamplona) aparte
    await search('irun');
    check(`${tag} buscar "irun" no empieza por Pamplona y ofrece «Pamplona/Iruña»`, (await ev("(() => { const note = document.getElementById('stations-also-note'); return note.hidden === false && note.textContent.includes('Pamplona/Iruña') && !document.querySelector('#stations-list li').textContent.includes('Pamplona'); })()")) === true);
    check(`${tag} buscar "bilbao" da resultados`, await search('bilbao'));
    check(`${tag} buscar "bilbao" no ofrece otro municipio`, (await ev("document.getElementById('stations-also-note').hidden")) === true);
    check(`${tag} Apóyame: línea bajo los resultados y las dos formas de pago en Info`, (await ev("(() => { const note = document.getElementById('support-note'); const links = Array.from(document.querySelectorAll('#support-card a')).map((a) => a.href); return note.hidden === false && note.querySelector('a').href.startsWith('https://ko-fi.com/') && links.length === 2 && links[0].startsWith('https://buy.stripe.com/') && links[1].startsWith('https://ko-fi.com/'); })()")) === true);
    await ev("document.querySelector('#support-note a').click()");
    check(`${tag} Apóyame abre su ventana con Stripe y Ko-fi`, (await ev("(() => { const panel = document.getElementById('support-panel'); return panel.open && panel.querySelectorAll('.support-options a').length === 2; })()")) === true);
    await ev("document.getElementById('support-close').click()");
    check(`${tag} la ventana de Apóyame se cierra`, (await ev("document.getElementById('support-panel').open")) === false);
    check(`${tag} abre la ficha de una gasolinera`, await openFirstStation());
    check(`${tag} la ficha cambia la URL`, (await ev('location.pathname')).startsWith('/stations/'));
    check(`${tag} la ficha tiene horario`, (await ev("document.getElementById('modal-horario').textContent.length")) > 3);
    await ev("document.getElementById('modal-compare-toggle').click()");
    await sleep(1200);
    check(`${tag} anadir a comparar`, (await ev("document.getElementById('compare-count').textContent")) === '1');
    await openFirstStation();
    await ev("document.getElementById('modal-favorite-toggle').click()");
    await sleep(1200);
    check(`${tag} anadir a favoritas`, (await ev("document.getElementById('favorites-count').textContent")) === '1');
    if (await ev("document.getElementById('station-modal').open")) {
        await closeModal();
    }
    await ev("document.getElementById('compare-open').click()");
    check(`${tag} comparador muestra tabla`, await waitFor("document.querySelectorAll('#compare-table tr').length > 2", 6000));
    await ev("document.getElementById('compare-close').click()");
    await ev("document.getElementById('favorites-open').click()");
    check(`${tag} panel de favoritas lista 1`, await waitFor("document.querySelectorAll('#favorites-list li').length === 1", 3000));
    await ev("document.getElementById('favorites-close').click()");

    s.where = `${tag}/filtro`;
    await ev("(()=>{const f=document.getElementById('filter-fuel');f.value='glp';f.dispatchEvent(new Event('change',{bubbles:true}));})()");
    await sleep(300);
    check(`${tag} filtro GLP muestra precios de GLP`, await waitFor("[...document.querySelectorAll('#stations-list li')].length > 0 && [...document.querySelectorAll('#stations-list li')].every(li => li.textContent.includes('GLP'))", 10000));
    await ev("(()=>{const f=document.getElementById('filter-fuel');f.value='gasoleo_a';f.dispatchEvent(new Event('change',{bubbles:true}));})()");

    s.where = `${tag}/mapa`;
    await ev("document.getElementById('view-list-btn').click()");
    check(`${tag} el mapa pinta gasolineras`, await waitFor("document.querySelectorAll('#map .leaflet-interactive, #map .marker-cluster').length > 0", 12000));
    await ev("document.querySelector('#stations-list li').click()");
    check(`${tag} elegir una gasolinera la marca en el mapa`, await waitFor("document.querySelector('#stations-list li').classList.contains('is-selected') && !document.getElementById('map-show-all').hidden", 6000));
    await ev("document.getElementById('map-show-all').click()");
    check(`${tag} ver todas devuelve todas las gasolineras`, await waitFor("!document.querySelector('#stations-list li.is-selected') && document.getElementById('map-show-all').hidden", 6000));

    s.where = `${tag}/estadisticas`;
    await ev("document.getElementById('view-stats-btn').click()");
    check(`${tag} estadisticas dibujan la media nacional`, await waitFor("typeof Chart !== 'undefined' && !!Chart.getChart(document.getElementById('stats-national-chart'))", 10000));
    check(`${tag} estadisticas por provincia`, await waitFor("!!Chart.getChart(document.getElementById('stats-province-chart'))", 10000));
    await ev("document.getElementById('view-list-btn').click()");

    s.where = `${tag}/legal`;
    await ev("document.getElementById('legal-open').click()");
    check(`${tag} aviso legal abre`, (await ev("document.getElementById('legal-panel').open")) === true);
    await ev("document.getElementById('legal-close').click()");
    await ev("document.getElementById('view-about-btn').click()");
    check(`${tag} permisos: lista ubicacion y avisos`, await waitFor("document.querySelectorAll('#permissions-list li').length >= 2", 5000));
    await ev("(()=>{const m=document.getElementById('feedback-message');m.value='Prueba de mensaje de error';m.dispatchEvent(new Event('input',{bubbles:true}));})()");
    const mail = await ev("GPFeedback.build().then((m) => m.subject + ' | ' + m.body)");
    check(`${tag} sugerencias: prepara el correo con datos tecnicos`, typeof mail === 'string' && mail.startsWith('Gasolinera+ · Sugerencia') && mail.includes('Versión: web') && !mail.toLowerCase().includes('lat'), String(mail).slice(0, 80));
    await ev("document.getElementById('legal-close').click()");
}

s.where = 'sin-ubicacion';
await s.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await s.send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'prompt', origin: s.base });
await s.send('Emulation.clearGeolocationOverride');
await ev('localStorage.clear()');
await go('/', 1500);
check('sin ubicacion: aparece el dialogo', await waitFor("document.getElementById('geo-ask').open", 5000));
await ev("document.getElementById('geo-skip').click()");
await sleep(1500);
check('sin ubicacion: paginador sin NaN', !(await ev("document.getElementById('pagination-status').textContent")).includes('NaN'));
check('sin ubicacion: muestra las mas baratas de Espana', await waitFor("document.querySelectorAll('#stations-list li').length > 0 && document.getElementById('stations-status').textContent.includes('más baratas')", 8000));
check('sin ubicacion: se puede buscar', await search('valladolid'));

s.where = 'enlace-directo';
const firstId = await ev("fetch('/api/stations/search?q=bilbao&limit=1').then(r=>r.json()).then(d=>d.stations[0].ideess)");
check('enlace directo: la ficha llega pintada en el HTML', await ev(`fetch('/stations/${firstId}').then(r=>r.text()).then(t=>t.includes('data-prerender') && (t.match(/<h1[\\s>]/g) || []).length === 1)`));
await go(`/stations/${firstId}`, 1500);
check('enlace directo abre la ficha', await waitFor("document.getElementById('station-modal').matches(':modal') && !document.getElementById('station-modal').hasAttribute('data-prerender') && document.querySelectorAll('#modal-fuels li').length > 0", 8000));
check('enlace directo: un solo h1, el de la ficha', (await ev("[...document.querySelectorAll('h1')].map((h) => h.closest('#station-modal') !== null).join()")) === 'true');

s.where = 'offline';
await ev('navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister())))');
await ev("localStorage.setItem('gasolinera_location_pref','off')");
await go('/', 2000);
s.offline = true;
s.allowHttpErrors = true;
await s.send('Network.setBlockedURLs', { urls: ['*/api/*'] });
check('offline: buscar usa los datos locales', await search('bilbao'));
check('offline: abre la ficha', await openFirstStation());
check('offline: la ficha tiene precios', (await ev("document.querySelectorAll('#modal-fuels li').length")) > 0);
await s.send('Network.setBlockedURLs', { urls: [] });
s.offline = false;
s.allowHttpErrors = false;

s.finish('UI');
