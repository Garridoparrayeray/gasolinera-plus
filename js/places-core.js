// Buscador de lugares: encuentra cualquier ciudad o pueblo del país aunque no tenga gasolineras (datos de GeoNames,
// licencia CC BY 4.0, en data/places-<país>.json). Es puro (sin DOM), por eso lo usan la página y los tests.
const GPPlacesCore = (() => {
    function normalize(text) {
        return String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    }

    // Fila: [nombre, latitud, longitud, población, provincia, otros nombres separados por «|»]
    function buildIndex(rows) {
        return rows.map((row) => {
            const names = [normalize(row[0])];
            if (row[5]) {
                for (const alias of row[5].split('|')) {
                    names.push(normalize(alias));
                }
            }
            return { row, names };
        });
    }

    // 0 nombre exacto · 1 empieza por · 2 alias exacto · 3 alias empieza por · 4 una palabra empieza por
    function score(entry, query) {
        const [main, ...aliases] = entry.names;
        if (main === query) {
            return 0;
        }
        if (main.startsWith(query)) {
            return 1;
        }
        if (aliases.includes(query)) {
            return 2;
        }
        if (aliases.some((alias) => alias.startsWith(query))) {
            return 3;
        }
        if (main.split(' ').some((word) => word.length > 2 && word.startsWith(query))) {
            return 4;
        }
        return -1;
    }

    function search(index, text, limit) {
        const query = normalize(text);
        if (query.length < 2) {
            return [];
        }
        const hits = [];
        for (const entry of index) {
            const found = score(entry, query);
            if (found >= 0) {
                hits.push({ found, entry });
            }
        }
        hits.sort((a, b) => a.found - b.found || b.entry.row[3] - a.entry.row[3] || a.entry.row[0].localeCompare(b.entry.row[0]));
        return hits.slice(0, limit).map(({ entry }) => ({ label: entry.row[0], sublabel: entry.row[4], lat: entry.row[1], lon: entry.row[2], population: entry.row[3] }));
    }

    // Un lugar cuyo nombre (o alias) es justo lo escrito: el más poblado si hay varios
    function exact(index, text) {
        const query = normalize(text);
        if (query.length < 2) {
            return null;
        }
        let best = null;
        for (const entry of index) {
            const found = score(entry, query);
            if ((found === 0 || found === 2) && (best === null || entry.row[3] > best.row[3])) {
                best = entry.row;
            }
        }
        if (best === null) {
            return null;
        }
        return { label: best[0], sublabel: best[4], lat: best[1], lon: best[2], population: best[3] };
    }

    // Primero los nombres que ya tienen gasolineras (como hasta ahora); después, los lugares de la lista que no
    // aparecían. Un nombre repetido sale una sola vez.
    function mergeSuggestions(stationPlaces, knownPlaces, limit) {
        const seen = new Set(stationPlaces.map((place) => normalize(place.label)));
        const merged = [...stationPlaces];
        for (const place of knownPlaces) {
            const key = normalize(place.label);
            if (!seen.has(key)) {
                seen.add(key);
                merged.push(place);
            }
        }
        return merged.slice(0, limit);
    }

    return { normalize, buildIndex, search, exact, mergeSuggestions };
})();

if (typeof module !== 'undefined') {
    module.exports = GPPlacesCore;
}
