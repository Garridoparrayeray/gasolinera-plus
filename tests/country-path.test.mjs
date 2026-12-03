import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const GPRouter = new Function(readFileSync(join(root, 'js', 'router-core.js'), 'utf8') + '\nreturn GPRouter;')();

// Casillas de 1 grado: lon 0..1 es Francia, lon 1..2 es Italia, lon 2..3 es España.
const manifest = { tileDeg: 1, cells: { '45_0': 'fr', '45_1': 'it', '45_2': 'es' }, countries: ['es', 'fr', 'it'] };

const line = (from, to) => {
    const points = [];
    for (let lon = from; lon <= to; lon += 0.05) {
        points.push([45.5, lon]);
    }
    return points;
};

assert.deepEqual(GPRouter.countryPath(manifest, line(0.1, 1.9)), ['fr', 'it'], 'Francia → Italia');
assert.deepEqual(GPRouter.countryPath(manifest, line(0.1, 0.9)), ['fr'], 'una ruta dentro de un país no cruza nada');
assert.deepEqual(GPRouter.countryPath(manifest, line(0.1, 2.9)), ['fr', 'it', 'es'], 'tres países en orden');
assert.deepEqual(GPRouter.countryPath(manifest, line(1.97, 2.1)), ['es'], 'un roce de menos de 3 km con otra casilla no cuenta');
console.log('country-path: OK');
