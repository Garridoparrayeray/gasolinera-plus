import { launch } from './cdp.mjs';

// El garaje avisa en el Safari de iPhone (sin instalar) de que Safari puede borrar los datos; en el resto de navegadores no sale.
const s = await launch(Number(process.env.CDP_PORT || 9390));
const { ev, go, check, waitFor } = s;
s.ignoreHttp = /zone-comparison|stats\/national|stations\/bbox/;

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
await s.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await go('/', 1000);
await ev("localStorage.clear(); localStorage.setItem('gasolinera_location_pref','off')");

s.where = 'navegador normal';
await go('/', 2000);
await ev("document.getElementById('view-garage-btn').click()");
check('en un navegador normal el aviso no sale', (await ev("document.getElementById('garage-ios-note').hidden")) === true);

s.where = 'Safari de iPhone';
await s.send('Emulation.setUserAgentOverride', { userAgent: IPHONE });
await go('/', 2000);
await ev("document.getElementById('view-garage-btn').click()");
check('en Safari de iPhone el aviso sale en el garaje', (await ev("document.getElementById('garage-ios-note').hidden")) === false);
check('y explica cómo evitarlo', (await ev("document.getElementById('garage-ios-note').textContent")).includes('Añadir a pantalla de inicio'));
check('en Safari de iPhone no sale el aviso de Google Play', (await ev("document.getElementById('play-banner').hidden")) === true);

s.where = 'francés';
await go('/?pais=fr&lang=fr', 2500);
await ev("document.getElementById('view-garage-btn').click()");
check('el aviso está traducido', await waitFor("document.getElementById('garage-ios-note').textContent.includes('Sur iPhone')", 6000), await ev("document.getElementById('garage-ios-note').textContent.slice(0, 80)"));

s.finish('IOS');
