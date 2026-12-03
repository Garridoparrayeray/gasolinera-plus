import { launch, sleep } from './cdp.mjs';

// Mejoras de uso: filtros recordados, ficha con un solo carburante y coches con icono y color.
const s = await launch(Number(process.env.CDP_PORT || 9381));
const { ev, go, check, waitFor } = s;
s.ignoreHttp = /zone-comparison/;

async function setSelect(id, value) {
    await ev(`(()=>{const i=document.getElementById('${id}');i.value=${JSON.stringify(value)};i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(250);
}

async function fillForm(values) {
    for (const [id, value] of Object.entries(values)) {
        await ev(`(()=>{const i=document.getElementById('${id}');i.value=${JSON.stringify(String(value))};i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    }
}

await s.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await go('/', 1200);
await ev("localStorage.clear(); localStorage.setItem('gasolinera_location_pref','off'); indexedDB.deleteDatabase('gasolinera-garage')");
await go('/', 2000);

s.where = 'filtros recordados';
await setSelect('filter-radius', '10');
await setSelect('filter-sort', 'distance');
await setSelect('filter-open', 'now');
await go('/', 2000);
check('el radio se recuerda', (await ev("document.getElementById('filter-radius').value")) === '10');
check('el orden se recuerda', (await ev("document.getElementById('filter-sort').value")) === 'distance');
check('«abierto ahora» se recuerda', (await ev("document.getElementById('filter-open').value")) === 'now');
await ev("localStorage.setItem('gasolinera_filters','{\"radius\":\"999\",\"sort\":\"x\",\"open\":\"y\"}')");
await go('/', 2000);
check('un valor guardado que ya no existe no rompe nada', (await ev("document.getElementById('filter-radius').value")) !== '999');
await ev("localStorage.setItem('gasolinera_filters','no es json')");
await go('/', 2000);
check('un valor guardado corrupto se ignora', (await ev("document.getElementById('filter-radius').options.length")) > 0);
await ev("localStorage.removeItem('gasolinera_filters')");
await go('/', 2000);

s.where = 'ficha';
await setSelect('filter-fuel', 'gasolina_95_e5');
await waitFor("document.querySelectorAll('#stations-list .station-card').length > 0", 8000);
const cards = await ev("(()=>{const c=[...document.querySelectorAll('#stations-list .station-card')];return {n:c.length, prices:c.map(x=>x.querySelectorAll('.station-card__prices .price').length), labels:[...new Set(c.map(x=>x.querySelector('.price__label')?.textContent||''))]}})()");
check('hay fichas', cards.n > 0);
check('cada ficha enseña un solo precio', cards.prices.every((n) => n === 1));
check('el precio de la ficha es el carburante elegido', cards.labels.length === 1 && /95/.test(cards.labels[0]));
check('la cabecera de la lista ya no tiene segunda columna', (await ev("document.getElementById('stations-head-secondary')")) === null);
await setSelect('filter-fuel', 'gasoleo_a');
await waitFor("(document.querySelector('#stations-list .price__label')||{}).textContent && document.querySelector('#stations-list .price__label').textContent.indexOf('Gasóleo A')>=0", 6000);
check('al cambiar de carburante, la ficha cambia', (await ev("document.querySelector('#stations-list .price__label').textContent")).indexOf('Gasóleo A') >= 0);

s.where = 'coches';
check('con ningun coche no hay selector', (await ev("document.getElementById('vehicle-picker').hidden")) === true);
await ev("document.getElementById('view-garage-btn').click()");
await waitFor("!document.getElementById('garage-empty').hidden", 4000);
await ev("document.getElementById('garage-add-first').click()");
await waitFor("document.getElementById('vehicle-dialog').open", 3000);
check('en el garaje no se ve el selector de la lista', (await ev("getComputedStyle(document.getElementById('vehicle-picker')).display")) === 'none');
check('el formulario ofrece iconos', (await ev("document.querySelectorAll('#vehicle-icons .vehicle-choice').length")) === 6);
check('el formulario ofrece colores', (await ev("document.querySelectorAll('#vehicle-colors .vehicle-choice').length")) === 8);
await fillForm({ 'vehicle-name': 'Arkana', 'vehicle-fuel': 'gasolina_95_e5', 'vehicle-tank': 50, 'vehicle-homologated': 6, 'vehicle-odometer': 1000 });
await ev("document.querySelector('#vehicle-icons [data-icon=\"van\"]').click()");
await ev("document.querySelector('#vehicle-colors [data-color=\"#4F8CFF\"]').click()");
check('el icono elegido queda marcado', (await ev("document.querySelector('#vehicle-icons [data-icon=\"van\"]').getAttribute('aria-checked')")) === 'true');
await ev("document.getElementById('vehicle-form').requestSubmit()");
await waitFor("!document.getElementById('vehicle-dialog').open", 4000);
await sleep(500);
const saved = await ev("(async()=>{const v=await GarageStore.vehicles.list();return v.map(x=>({name:x.name,icon:x.icon,color:x.color}))})()");
check('el coche guarda icono y color', saved.length === 1 && saved[0].icon === 'van' && saved[0].color === '#4F8CFF');
check('con un solo coche no hay selector', (await ev("document.getElementById('vehicle-picker').hidden")) === true);

await ev("document.getElementById('garage-add-vehicle').click()");
await waitFor("document.getElementById('vehicle-dialog').open", 3000);
await fillForm({ 'vehicle-name': 'Tractor', 'vehicle-fuel': 'gasoleo_a', 'vehicle-tank': 100, 'vehicle-homologated': 10, 'vehicle-odometer': 500 });
await ev("document.querySelector('#vehicle-icons [data-icon=\"tractor\"]').click()");
await ev("document.getElementById('vehicle-form').requestSubmit()");
await waitFor("!document.getElementById('vehicle-dialog').open", 4000);
await sleep(500);
check('con dos coches aparece el selector', (await ev("document.getElementById('vehicle-picker').hidden")) === false);
check('el selector lista los dos coches', (await ev("document.querySelectorAll('#vehicle-picker .vehicle-chip').length")) === 2);
check('el selector lleva el icono de cada coche', (await ev("document.querySelectorAll('#vehicle-picker .vehicle-badge svg').length")) === 2);
await ev("document.getElementById('view-list-btn') ? document.getElementById('view-list-btn').click() : 0");
await ev("[...document.querySelectorAll('#vehicle-picker .vehicle-chip')].find(b=>b.textContent.indexOf('Arkana')>=0).click()");
check('elegir un coche fija su carburante', await waitFor("document.getElementById('filter-fuel').value === 'gasolina_95_e5'", 5000));
await ev("[...document.querySelectorAll('#vehicle-picker .vehicle-chip')].find(b=>b.textContent.indexOf('Tractor')>=0).click()");
check('elegir el otro coche cambia el carburante', await waitFor("document.getElementById('filter-fuel').value === 'gasoleo_a'", 5000));
await go('/', 2500);
check('al reabrir sigue el ultimo coche elegido', (await ev("document.getElementById('filter-fuel').value")) === 'gasoleo_a');

s.where = 'copias';
const roundTrip = await ev(`(async()=>{
  const copy = await GarageStore.exportAll(false, {});
  const ok = copy.vehicles.some(v => v.icon === 'tractor' && v.color);
  return ok;
})()`);
check('la copia exportada lleva icono y color', roundTrip === true);
const legacy = await ev(`(async()=>{
  const now = new Date().toISOString();
  const old = { format: (await GarageStore.exportAll(false, {})).format, schema: 1, vehicles: [{ id: 'viejo1', name: 'Coche antiguo', fuel: 'gasoleo_a', tankCapacity: 45, homologated: 5, odometer: 1, odometerAt: now, createdAt: now, updatedAt: now }], refuels: [], trips: [], settings: [] };
  const hostile = { ...old, vehicles: [{ ...old.vehicles[0], id: 'hostil1', name: 'Hostil', icon: '<img src=x onerror=alert(1)>', color: 'url(javascript:1)' }] };
  const a = await GarageStore.importAll(old);
  const b = await GarageStore.importAll(hostile);
  const list = await GarageStore.vehicles.list();
  const v1 = list.find(v => v.id === 'viejo1');
  const v2 = list.find(v => v.id === 'hostil1');
  return { a: a.vehicles, b: b.vehicles, v1icon: v1 && v1.icon, v1color: v1 && v1.color, v2icon: v2 && v2.icon, v2color: v2 && v2.color };
})()`);
check('una copia antigua sin icono ni color se importa', legacy.a === 1 && legacy.v1icon === undefined && legacy.v1color === undefined);
check('un icono o color ajeno se descarta en la importacion', legacy.b === 1 && legacy.v2icon === undefined && legacy.v2color === undefined);
await go('/', 2000);
await ev("document.getElementById('view-garage-btn').click()");
check('el garaje pinta un coche antiguo con el icono por defecto', await waitFor("document.querySelectorAll('#garage-vehicles .vehicle-badge').length >= 3", 4000));

s.finish('USO');
