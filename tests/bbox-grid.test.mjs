import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const Grid = new Function(readFileSync(join(root, 'js', 'bbox-grid.js'), 'utf8') + '\nreturn GPBboxGrid;')();

// La cuadrícula depende de lo lejos que se mire
assert.equal(Grid.step(43.35, 43.2, -2.85, -3.1), 0.01, 'una ciudad: cuadrícula fina');
assert.equal(Grid.step(43.7, 43.0, -2.4, -3.2), 0.05, 'una provincia: cuadrícula media');
assert.equal(Grid.step(43.9, 40.1, -1.0, -5.5), 0.1, 'varias provincias: cuadrícula gruesa');

// Dos personas que miran casi lo mismo piden exactamente la misma caja
const one = Grid.snap({ north: 43.7123, south: 43.0411, east: -2.4102, west: -3.2133 });
const two = Grid.snap({ north: 43.7388, south: 43.0102, east: -2.4399, west: -3.2461 });
assert.deepEqual(one, two, 'cajas casi iguales dan la misma consulta');
assert.deepEqual(one, { north: '43.75', south: '43.00', east: '-2.40', west: '-3.25' });

// Los valores justos no se pasan de largo por culpa de los decimales (43.2 / 0.01 no es exacto)
assert.deepEqual(Grid.snap({ north: 43.4, south: 43.2, east: -2.8, west: -3.1 }), { north: '43.40', south: '43.20', east: '-2.80', west: '-3.10' });
assert.deepEqual(Grid.snap({ north: 0.07, south: 0.03, east: 0.15, west: 0.11 }), { north: '0.07', south: '0.03', east: '0.15', west: '0.11' });

// La caja solo crece: nunca deja fuera nada de lo que se ve, y nunca crece más de un paso por lado
let seed = 7;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
for (let i = 0; i < 5000; i++) {
    const south = 36 + random() * 8;
    const west = -9 + random() * 12;
    const box = { south, west, north: south + 0.01 + random() * 4, east: west + 0.01 + random() * 4 };
    const out = Grid.snap(box);
    const size = Grid.step(box.north, box.south, box.east, box.west);
    assert.ok(Number(out.north) >= box.north - 1e-9 && Number(out.north) - box.north < size + 1e-9, 'norte');
    assert.ok(Number(out.south) <= box.south + 1e-9 && box.south - Number(out.south) < size + 1e-9, 'sur');
    assert.ok(Number(out.east) >= box.east - 1e-9 && Number(out.east) - box.east < size + 1e-9, 'este');
    assert.ok(Number(out.west) <= box.west + 1e-9 && box.west - Number(out.west) < size + 1e-9, 'oeste');
    assert.match(out.north + out.south + out.east + out.west, /^(-?\d+\.\d\d){4}$/);
}
console.log('bbox-grid: OK');
