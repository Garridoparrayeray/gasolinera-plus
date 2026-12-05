import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public');

try {
    execFileSync(process.execPath, [join(root, 'tools', 'graph', 'fetch-graph.mjs')], { stdio: 'inherit' });
} catch (error) {
    console.log('Sin grafo de carreteras publicado: la ruta no funcionará en este despliegue');
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const countries = JSON.parse(readFileSync(join(root, 'config', 'countries.json'), 'utf8'));

const copies = [
    'js',
    'vendor',
    'icons',
    'style.css',
    'sw.js',
    'manifest.json',
    'plusa-shortcuts.json',
    'favicon.ico',
    'privacidad.html',
    'mantenimiento.html',
    '.well-known',
    ...Object.values(countries).map((country) => country.lite),
    ...Object.keys(countries).map((code) => `data/places-${code}.json`),
    'data/road-graph',
    'docs/guia-usuario.pdf',
    'docs/guia-usuario-fr.pdf',
    'docs/guia-usuario-it.pdf',
    'docs/guia-usuario-pt.pdf',
    'docs/guia-usuario-eu.pdf',
];

for (const entry of copies) {
    const source = join(root, entry);
    if (!existsSync(source)) {
        continue;
    }
    const target = join(out, entry);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(source, target, { recursive: true });
}

console.log('public/ generado');
