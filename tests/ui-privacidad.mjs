import { launch, sleep } from './cdp.mjs';

// La política de privacidad se abre en una hoja dentro de la app (js/privacy.js) y se cierra de cuatro formas.
const s = await launch(Number(process.env.CDP_PORT || 9382));
const { ev, go, check, waitFor } = s;
s.ignoreHttp = /zone-comparison/;

await s.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await go('/', 1200);
await ev("localStorage.clear(); localStorage.setItem('gasolinera_location_pref','off')");
await go('/', 2000);

async function openFromLegal() {
    await ev("document.getElementById('legal-open').click()");
    await waitFor("document.getElementById('legal-panel').open", 4000);
    await ev("document.querySelector('#legal-panel a[href=\"/privacidad.html\"]').click()");
    return waitFor("document.getElementById('privacy-panel').open", 4000);
}

s.where = 'abrir';
check('el enlace abre la hoja de privacidad dentro de la app', await openFromLegal());
check('no se sale a otra página', (await ev('location.pathname')) === '/');
check('carga el texto de privacidad.html', await waitFor("document.getElementById('privacy-body').textContent.length > 500", 6000));
check('el título sale de la propia página', (await ev("document.getElementById('privacy-title').textContent")).toLowerCase().includes('privacidad'));
check('se apunta en el historial para el botón atrás', (await ev("history.state && history.state.gpPrivacy === true")) === true);

s.where = 'cerrar';
await ev("document.getElementById('privacy-close').click()");
check('«Cerrar» cierra la hoja', await waitFor("!document.getElementById('privacy-panel').open", 4000));

await ev("document.getElementById('legal-panel').open && document.getElementById('legal-panel').close()");
check('Escape cierra la hoja', (await openFromLegal()) && (await (async () => {
    await s.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    return waitFor("!document.getElementById('privacy-panel').open", 4000);
})()));

await ev("document.getElementById('legal-panel').open && document.getElementById('legal-panel').close()");
check('el botón atrás del navegador cierra la hoja y se queda en la app', (await openFromLegal()) && (await (async () => {
    await ev('history.back()');
    return waitFor("!document.getElementById('privacy-panel').open", 4000);
})()) && (await ev('location.pathname')) === '/');

s.where = 'página suelta';
await go('/privacidad.html', 800);
check('la página suelta lleva «Volver a Gasolinera+»', (await ev("document.getElementById('back-to-app') !== null && document.getElementById('back-to-app').getAttribute('href') === '/'")) === true);

s.finish('PRIVACIDAD');
