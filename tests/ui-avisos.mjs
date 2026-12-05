import { launch, sleep } from './cdp.mjs';

// Avisos del proyecto: banner dentro de la web (js/notices.js). El fichero de GitHub se bloquea y se usa la copia guardada.
const s = await launch(Number(process.env.CDP_PORT || 9384));
const { ev, go, check, waitFor } = s;
s.ignoreHttp = /githubusercontent\.com|avisos/;

await s.send('Network.enable');
await s.send('Network.setBlockedURLs', { urls: ['*gasolinera-plus/avisos-feed/avisos.json*'] });
await s.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await go('/', 1200);

const feed = {
    version: 1,
    notices: [
        { id: 'prueba-aviso', level: 'warning', text: { es: 'Aviso de prueba', fr: 'Avis de test' } },
        { id: 'prueba-mantenimiento', level: 'maintenance', text: { es: 'Mantenimiento de prueba' } },
        { id: 'prueba-solo-italia', level: 'info', text: { es: 'Solo para Italia' }, countries: ['it'] },
        { id: 'prueba-caducado', level: 'info', text: { es: 'Caducado' }, until: '2020-01-01T00:00:00Z' },
    ],
};
await ev(`localStorage.clear(); localStorage.setItem('gasolinera_location_pref','off'); localStorage.setItem('gp_notices_feed', JSON.stringify({ savedAt: Date.now(), feed: ${JSON.stringify(feed)} }))`);
await go('/', 2000);

s.where = 'mostrar';
check('aparece el banner', await waitFor("document.querySelectorAll('#site-notice .site-notice').length > 0", 5000));
check('solo los avisos vigentes de este país (2 de 4)', (await ev("document.querySelectorAll('#site-notice .site-notice').length")) === 2);
check('el mantenimiento va primero', (await ev("document.querySelector('#site-notice .site-notice').classList.contains('site-notice--maintenance')")) === true);
check('el mantenimiento no se puede cerrar', (await ev("document.querySelector('#site-notice .site-notice--maintenance .site-notice__close')")) === null);
check('el texto sale tal cual, sin interpretarse como HTML', (await ev("document.querySelector('#site-notice .site-notice--warning p').textContent")) === 'Aviso de prueba');

s.where = 'cerrar';
await ev("document.querySelector('#site-notice .site-notice--warning .site-notice__close').click()");
check('cerrar quita el aviso', (await ev("document.querySelectorAll('#site-notice .site-notice').length")) === 1);
await go('/', 2000);
check('lo cerrado no vuelve al recargar', (await ev("document.querySelectorAll('#site-notice .site-notice--warning').length")) === 0);
check('el mantenimiento sigue', (await ev("document.querySelectorAll('#site-notice .site-notice--maintenance').length")) === 1);

s.where = 'idioma y país';
await ev("localStorage.removeItem('gp_notices_dismissed')");
await go('/?pais=fr&lang=fr', 2500);
check('en francés sale el texto en francés', (await ev("document.querySelector('#site-notice .site-notice--warning p') && document.querySelector('#site-notice .site-notice--warning p').textContent")) === 'Avis de test');
await go('/?pais=it', 2500);
check('el aviso solo para Italia sale en Italia', (await ev("[...document.querySelectorAll('#site-notice .site-notice p')].some((p) => p.textContent === 'Solo para Italia')")) === true);

s.where = 'sin avisos';
await ev("localStorage.setItem('gp_notices_feed', JSON.stringify({ savedAt: Date.now(), feed: { version: 1, notices: [] } }))");
await go('/', 2000);
check('sin avisos el banner está oculto', (await ev("document.getElementById('site-notice').hidden")) === true);

s.finish('AVISOS');
