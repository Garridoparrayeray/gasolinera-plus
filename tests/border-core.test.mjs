import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const Core = new Function(readFileSync(join(root, 'js', 'border-core.js'), 'utf8') + '\nreturn GPBorderCore;')();
const countries = JSON.parse(readFileSync(join(root, 'config', 'countries.json'), 'utf8'));

// Vecinos de cada país en la configuración, y solo entre los que tenemos datos
for (const [code, config] of Object.entries(countries)) {
    assert.ok(Array.isArray(config.neighbors) && config.neighbors.length > 0, code + ' tiene vecinos');
    for (const neighbor of config.neighbors) {
        assert.ok(countries[neighbor], code + ' → ' + neighbor + ' existe');
        assert.ok(countries[neighbor].neighbors.includes(code), 'la frontera es de ida y vuelta: ' + code + ' ↔ ' + neighbor);
    }
}

// Hendaya (Francia): España queda cerca. Madrid: Francia no. Lisboa: España sí
assert.deepEqual(Core.neighborsNear(countries, countries.fr.neighbors, 43.37, -1.78), ['es']);
assert.deepEqual(Core.neighborsNear(countries, countries.es.neighbors, 40.42, -3.70), []);
assert.deepEqual(Core.neighborsNear(countries, countries.pt.neighbors, 38.72, -9.14), ['es']);
assert.ok(Core.neighborsNear(countries, countries.es.neighbors, 43.34, -1.79).includes('fr'), 'Irun ve Francia');

function st(ideess, precio, km, extra = {}) {
    const precios = {};
    if (precio !== null) {
        precios.gasoleo_a = precio;
    }
    return { ideess, precios, distanciaKm: km, ...extra };
}
const own = { stations: [st('1', 1.95, 2), st('2', 1.99, 3), st('3', 2.05, 1)], total: 7 };
const es = { stations: [st('9', 1.5, 9, { pais: 'es' }), st('8', 1.52, 11, { pais: 'es' })], total: 40 };

// Por precio: mezcla las dos orillas por precio y devuelve la página
let page = Core.mergeNearby({ own, others: [es], fuel: 'gasoleo_a', sort: 'price', offset: 0, limit: 4 });
assert.deepEqual(page.stations.map((s) => s.ideess), ['9', '8', '1', '2']);
assert.equal(page.total, 47, 'el total suma los dos países');

// Segunda página
page = Core.mergeNearby({ own, others: [es], fuel: 'gasoleo_a', sort: 'price', offset: 4, limit: 4 });
assert.deepEqual(page.stations.map((s) => s.ideess), ['3']);

// Por cercanía
page = Core.mergeNearby({ own, others: [es], fuel: 'gasoleo_a', sort: 'distance', offset: 0, limit: 3 });
assert.deepEqual(page.stations.map((s) => s.ideess), ['3', '1', '2']);

// Una gasolinera sin ese carburante va al final y no rompe el orden
const sin = { stations: [st('7', null, 1, { pais: 'es' })], total: 1 };
page = Core.mergeNearby({ own, others: [sin], fuel: 'gasoleo_a', sort: 'price', offset: 0, limit: 10 });
assert.deepEqual(page.stations.map((s) => s.ideess), ['1', '2', '3', '7']);

// Sin vecinos cerca, igual que antes
page = Core.mergeNearby({ own, others: [], fuel: 'gasoleo_a', sort: 'price', offset: 0, limit: 10 });
assert.equal(page.total, 7);
assert.equal(page.stations.length, 3);

// Identificador de fila: el de otro país no choca con uno propio
assert.equal(Core.rowKey(st('147', 1, 1), 'es'), '147');
assert.equal(Core.rowKey(st('147', 1, 1, { pais: 'es' }), 'es'), '147');
assert.equal(Core.rowKey(st('147', 1, 1, { pais: 'fr' }), 'es'), 'fr:147');
console.log('border-core: OK');
