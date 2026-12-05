import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const Core = new Function(readFileSync(join(root, 'js', 'places-core.js'), 'utf8') + '\nreturn GPPlacesCore;')();
const countries = JSON.parse(readFileSync(join(root, 'config', 'countries.json'), 'utf8'));

const load = (code) => Core.buildIndex(JSON.parse(readFileSync(join(root, 'data', `places-${code}.json`), 'utf8')));
const index = {};
for (const code of Object.keys(countries)) {
    assert.ok(existsSync(join(root, 'data', `places-${code}.json`)), `falta data/places-${code}.json`);
    index[code] = load(code);
    assert.ok(index[code].length > 500, `${code} tiene lugares`);
}

// Acentos, mayúsculas y signos no importan
assert.equal(Core.normalize('  Saint-Jean-de-Luz '), 'saint jean de luz');
assert.equal(Core.normalize('Bilbo/Bilbao'), 'bilbo bilbao');
assert.equal(Core.normalize('Pyrénées'), 'pyrenees');

// Hendaye no tiene gasolineras en los datos, pero sí existe como lugar, también con sus otros nombres
for (const text of ['hendaye', 'Hendaya', 'hendaia', 'HENDAYE']) {
    const hit = Core.exact(index.fr, text);
    assert.ok(hit && hit.label === 'Hendaye', text);
    assert.ok(Math.abs(hit.lat - 43.358) < 0.01 && Math.abs(hit.lon + 1.774) < 0.01, 'coordenadas de Hendaye');
}
assert.equal(Core.search(index.fr, 'hend', 5)[0].label, 'Hendaye');

// Prefijo: lo más poblado primero
const bil = Core.search(index.es, 'bil', 5);
assert.equal(bil[0].label, 'Bilbao');
// Nombre alternativo (Fuenterrabía es Hondarribia)
assert.equal(Core.exact(index.es, 'Fuenterrabía').label, 'Hondarribia');
// Una palabra suelta dentro del nombre
assert.ok(Core.search(index.es, 'sebastian', 8).some((p) => p.label.includes('Sebasti')));
// Menos de dos letras o sin coincidencias: nada
assert.deepEqual(Core.search(index.es, 'b', 5), []);
assert.equal(Core.exact(index.es, 'zzzzzz'), null);

// Cada país trae sus ciudades principales
for (const [code, name] of [['pt', 'Lisboa'], ['it', 'Roma'], ['fr', 'Paris'], ['es', 'Madrid']]) {
    const hit = Core.search(index[code], name, 3)[0];
    assert.ok(hit, `${code}: ${name}`);
}
// Sugerencias: primero los nombres con gasolineras, después los lugares que faltaban, sin repetir
const withStations = [{ label: 'Bilbao', sublabel: 'Bizkaia' }, { label: 'Bilbao Centro', sublabel: 'Bizkaia' }];
const known = Core.search(index.es, 'bilbao', 8);
const merged = Core.mergeSuggestions(withStations, known, 8);
assert.deepEqual(merged.slice(0, 2).map((p) => p.label), ['Bilbao', 'Bilbao Centro']);
assert.equal(merged.filter((p) => Core.normalize(p.label) === 'bilbao').length, 1, 'Bilbao no se repite');
const extra = Core.mergeSuggestions([], Core.search(index.fr, 'hendaye', 3), 8);
assert.equal(extra[0].label, 'Hendaye');
assert.ok(typeof extra[0].lat === 'number', 'el lugar nuevo trae coordenadas');
assert.equal(Core.mergeSuggestions(withStations, known, 1).length, 1, 'respeta el límite');
console.log('places-core: OK');
