const OfflineEngine = (() => {
    let stationsCache = null;
    // Cuándo se generó la copia cargada (ms), o null si no consta. La copia solo vale si es reciente: la ficha de una
    // gasolinera siempre pide el precio al servidor y, si la lista sale de una copia de hace días, las dos cifras no coinciden.
    let snapshotAt = null;
    const MAX_AGE_MS = 6 * 60 * 60 * 1000;
    const REFRESH_WAIT_MS = 8000;
    const otherCountries = {};

    function setSnapshot(payload) {
        if (Array.isArray(payload)) {
            stationsCache = payload;
            snapshotAt = null;
            return;
        }
        stationsCache = payload.stations || [];
        const generated = Date.parse(payload.generatedAt);
        if (Number.isNaN(generated)) {
            snapshotAt = null;
        } else {
            snapshotAt = generated;
        }
    }

    async function loadCountry(country) {
        if (country === GPCountry.code) {
            const own = await loadFreshData();
            return own.map((station) => ({ ...station, pais: country }));
        }
        if (!otherCountries[country]) {
            otherCountries[country] = fetch(GPNative.apiBase() + GPCountry.liteUrlFor(country))
                .then((res) => {
                    if (!res.ok) {
                        throw new Error(String(res.status));
                    }
                    return res.json();
                })
                .then((payload) => (payload.stations || []).map((station) => ({ ...station, pais: country })))
                .catch(() => {
                    delete otherCountries[country];
                    return [];
                });
        }
        return otherCountries[country];
    }

    async function loadCountries(countries) {
        const lists = await Promise.all(countries.map(loadCountry));
        return [].concat(...lists);
    }

    async function loadData() {
        if (!stationsCache) {
            let payload = await GPNative.cachedOfflineStations();
            if (!payload) {
                let liteUrl = '/data/stations-lite.json';
                if (typeof GPCountry !== 'undefined' && GPCountry.liteUrl) {
                    liteUrl = GPCountry.liteUrl();
                }
                const res = await fetch(liteUrl);
                payload = await res.json();
            }
            // Mientras se leía esta copia puede haber llegado la recién descargada: esa manda.
            if (!stationsCache) {
                setSnapshot(payload);
            }
        }
        return stationsCache;
    }

    // ¿La copia es de hace menos de 6 horas? Sin fecha, o con una fecha futura (reloj del móvil mal), se da por vieja.
    async function isFresh() {
        await loadData();
        return snapshotAt !== null && Math.abs(Date.now() - snapshotAt) <= MAX_AGE_MS;
    }

    // Cambia la copia en memoria por otra recién descargada, sin esperar al siguiente arranque. Dice si es distinta.
    function replaceStations(payload) {
        const before = snapshotAt;
        setSnapshot(payload);
        return before !== snapshotAt;
    }

    // Para lo que solo sabe hacerse con la copia (las más baratas del país, las gasolineras de la ruta): en la app, si es
    // vieja se espera a la descarga, con un tope; si no llega, mejor la vieja que nada.
    async function loadFreshData() {
        await loadData();
        if (GPNative.isNative() && !(await isFresh())) {
            await Promise.race([
                GPNative.refreshOfflineData(),
                new Promise((resolve) => { setTimeout(resolve, REFRESH_WAIT_MS); }),
            ]);
        }
        return stationsCache;
    }

    const FUERA_DE_LA_PENINSULA = ['CEUTA', 'MELILLA', 'PALMAS (LAS)', 'SANTA CRUZ DE TENERIFE'];

    function haversine(lat1, lon1, lat2, lon2) {
        const p = 0.017453292519943295;
        const c = Math.cos;
        const a = 0.5 - c((lat2 - lat1) * p) / 2 + c(lat1 * p) * c(lat2 * p) * (1 - c((lon2 - lon1) * p)) / 2;
        return 12742 * Math.asin(Math.sqrt(a));
    }

    function normalize(text) {
        if (!text) {
            return '';
        }
        return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    }

    function isOpen24h(station) {
        return Number(station.is_24h) === 1 || station.is_24h === true;
    }

    function applyFilters(stations, fuel, open) {
        return stations.filter((s) => {
            if (fuel && s.precios[fuel] === undefined) {
                return false;
            }
            if (open === '24h' && !isOpen24h(s)) {
                return false;
            }
            return true;
        });
    }

    function priceOrMax(station, fuel) {
        const value = station.precios[fuel];
        if (value === undefined) {
            return 999;
        }
        return value;
    }

    const TREND_NAMES = { u: 'up', d: 'down', s: 'same' };
    const MAP_MAX_STATIONS = 4000;

    function trendsOf(station) {
        const trends = {};
        for (const [fuel, code] of Object.entries(station.t || {})) {
            trends[fuel] = TREND_NAMES[code];
        }
        return trends;
    }

    function capForMap(stations) {
        const total = stations.length;
        if (total <= MAP_MAX_STATIONS) {
            return { stations, total, truncated: false, offline: true };
        }
        const step = total / MAP_MAX_STATIONS;
        const sampled = [];
        for (let i = 0; i < MAP_MAX_STATIONS; i++) {
            sampled.push(stations[Math.floor(i * step)]);
        }
        return { stations: sampled, total, truncated: true, offline: true };
    }

    function listItem(station, distanciaKm) {
        return {
            ideess: String(station.ideess),
            rotulo: station.rotulo,
            direccion: station.direccion,
            municipio: station.municipio,
            lat: station.lat,
            lon: station.lon,
            is24h: isOpen24h(station),
            horarioRaw: station.horario_raw || '',
            distanciaKm,
            precios: station.precios,
            tendencias: trendsOf(station),
        };
    }

    function page(items, offset, limit) {
        return {
            stations: items.slice(offset, offset + limit),
            total: items.length,
            hasMore: offset + limit < items.length,
            geocodedFrom: null,
            offline: true,
        };
    }

    return {
        haversine,
        normalize,
        loadData,
        loadCountries,
        isFresh,
        replaceStations,
        near: async ({ lat, lon, radius = 10, sort = 'price', fuel = 'gasoleo_a', open, offset = 0, limit = 20 }) => {
            const data = applyFilters(await loadData(), fuel, open);
            const withDist = data
                .map((s) => ({ station: s, exactKm: haversine(lat, lon, s.lat, s.lon) }))
                .filter((entry) => entry.exactKm <= Number(radius))
                .map((entry) => ({ station: entry.station, distanciaKm: Math.round(entry.exactKm * 100) / 100 }));
            if (sort === 'distance') {
                withDist.sort((a, b) => a.distanciaKm - b.distanciaKm);
            } else {
                withDist.sort((a, b) => priceOrMax(a.station, fuel) - priceOrMax(b.station, fuel));
            }
            return page(withDist.map((entry) => listItem(entry.station, entry.distanciaKm)), offset, limit);
        },
        cheapest: async ({ fuel = 'gasoleo_a', open, offset = 0, limit = 20 }) => {
            // Sin ubicación, en España no se mezclan las de Canarias, Ceuta y Melilla: coparían la lista y desde la
            // península no se puede ir. Siguen saliendo al buscar allí o con la ubicación.
            const data = applyFilters(await loadFreshData(), fuel, open).filter((s) => !FUERA_DE_LA_PENINSULA.includes(s.provincia));
            const sorted = [...data].sort((a, b) => priceOrMax(a, fuel) - priceOrMax(b, fuel));
            return page(sorted.map((station) => listItem(station, null)), offset, limit);
        },
        bbox: async ({ north, south, east, west, fuel, open }) => {
            const data = applyFilters(await loadData(), fuel, open);
            const stations = data
                .filter((s) => s.lat <= north && s.lat >= south && s.lon <= east && s.lon >= west)
                .map((s) => {
                    let precio = null;
                    if (fuel && s.precios[fuel] !== undefined) {
                        precio = s.precios[fuel];
                    }
                    return { ideess: String(s.ideess), rotulo: s.rotulo, lat: s.lat, lon: s.lon, is24h: isOpen24h(s), precio };
                });
            return capForMap(stations);
        },
        search: async ({ q, lat, lon, radius, sort = 'price', fuel = 'gasoleo_a', open, offset = 0, limit = 20 }) => {
            const everything = await loadData();
            const data = applyFilters(everything, fuel, open);
            const nq = normalize(q);
            const rawQuery = (q || '').trim();
            const hasLocation = lat !== undefined && lat !== null && lon !== undefined && lon !== null;
            const compactQuery = nq.replace(/ /g, '');
            const tokens = nq.split(/\s+/).filter((token) => token !== '');
            const radiusKm = Number(radius);

            // El nombre de un municipio vale entero o por partes: «Pamplona/Iruña» es «pamplona» y es «iruna» (igual que el servidor)
            function nameMatches(name) {
                return name === nq || name.split('/').includes(nq);
            }
            // Si lo escrito es exactamente el nombre de un municipio (Irun), salen primero las de ese municipio y no las de otros
            // que solo lo contienen (Iruña, que sin la ñ es «iruna») ni las que lo llevan en la dirección (la carretera «Madrid-Irún»)
            const exactMunicipality = nq.length >= 2 && everything.some((s) => nameMatches(normalize(s.municipio)));

            function relevance(s) {
                const muni = normalize(s.municipio);
                const loc = normalize(s.localidad);
                const cp = String(s.cp || '');
                if (nameMatches(muni) || loc === nq || cp === rawQuery) {
                    return 0;
                }
                if (muni.startsWith(nq) || loc.startsWith(nq)) {
                    return 1;
                }
                if (rawQuery !== '' && cp.startsWith(rawQuery)) {
                    return 2;
                }
                if (muni.includes(nq) || loc.includes(nq)) {
                    return 3;
                }
                if (normalize(s.rotulo).includes(nq)) {
                    return 4;
                }
                if (tokens.length > 1 && tokens.some((token) => muni.includes(token) || loc.includes(token))) {
                    return 3;
                }
                return 5;
            }

            const matches = [];
            const apart = [];
            const apartMunicipalities = new Map();
            for (const s of data) {
                const hit = normalize(s.rotulo).includes(nq) || normalize(s.rotulo).replace(/ /g, '').includes(compactQuery) || normalize(s.municipio).includes(nq)
                    || normalize(s.localidad).includes(nq) || normalize(s.direccion).includes(nq)
                    || (rawQuery !== '' && String(s.cp || '').startsWith(rawQuery));
                let tokenHit = false;
                if (tokens.length > 1) {
                    const fields = [normalize(s.municipio), normalize(s.direccion), normalize(s.rotulo), normalize(s.localidad)];
                    tokenHit = tokens.every((token) => fields.some((field) => field.includes(token)) || String(s.cp || '').startsWith(token));
                }
                if (!hit && !tokenHit) {
                    continue;
                }
                let distanciaKm = null;
                if (hasLocation) {
                    distanciaKm = Math.round(haversine(lat, lon, s.lat, s.lon) * 100) / 100;
                }
                const rel = relevance(s);
                if (exactMunicipality && rel !== 0) {
                    apart.push({ station: s, relevance: rel, distanciaKm, beyondRadius: false });
                    if ((rel === 1 || rel === 3) && normalize(s.municipio).includes(nq)) {
                        apartMunicipalities.set(s.municipio, (apartMunicipalities.get(s.municipio) || 0) + 1);
                    }
                    continue;
                }
                const beyondRadius = hasLocation && radiusKm > 0 && rel > 3 && distanciaKm > radiusKm;
                matches.push({ station: s, relevance: rel, distanciaKm, beyondRadius });
            }
            let alsoMatches = [];
            if (exactMunicipality && matches.length === 0 && apart.length > 0) {
                // Con los filtros de ahora no queda ninguna del municipio: se enseña lo demás en vez de dejar la lista vacía
                matches.push(...apart);
            } else if (exactMunicipality) {
                alsoMatches = [...apartMunicipalities.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([municipio, count]) => ({ municipio, count }));
            }
            // Una búsqueda por nombre respeta el radio mientras haya coincidencias dentro; si no hay ninguna, se enseñan las de fuera.
            const withinRadius = matches.filter((entry) => !entry.beyondRadius);
            if (withinRadius.length > 0 && withinRadius.length < matches.length) {
                matches.splice(0, matches.length, ...withinRadius);
            }

            // Por precio, primero lo que cae dentro del radio elegido y después lo de fuera, de más barata a más cara.
            const outside = (entry) => hasLocation && radiusKm > 0 && entry.distanciaKm > radiusKm;
            matches.sort((a, b) => {
                if (hasLocation && sort === 'distance') {
                    if (a.relevance !== b.relevance) {
                        return a.relevance - b.relevance;
                    }
                    return a.distanciaKm - b.distanciaKm;
                }
                if (outside(a) !== outside(b)) {
                    return Number(outside(a)) - Number(outside(b));
                }
                return priceOrMax(a.station, fuel) - priceOrMax(b.station, fuel);
            });

            return { ...page(matches.map((entry) => listItem(entry.station, entry.distanciaKm)), offset, limit), alsoMatches };
        },
        station: async (ideess) => {
            const data = await loadData();
            const s = data.find((entry) => String(entry.ideess) === String(ideess));
            if (!s) {
                return null;
            }
            const combustibles = {};
            const trends = trendsOf(s);
            for (const [slug, precio] of Object.entries(s.precios || {})) {
                combustibles[slug] = { precio: Number(precio), tendencia: trends[slug] || null };
            }
            let texto = 'Horario no disponible';
            if (isOpen24h(s)) {
                texto = 'Abierto 24 horas';
            } else if (s.horario_raw) {
                texto = s.horario_raw;
            }
            return {
                ideess: String(s.ideess),
                rotulo: s.rotulo,
                direccion: s.direccion,
                localidad: s.localidad,
                municipio: s.municipio,
                provincia: s.provincia,
                cp: s.cp,
                lat: s.lat,
                lon: s.lon,
                is24h: isOpen24h(s),
                horario: { estado: 'desconocido', texto, raw: s.horario_raw || '' },
                combustibles,
                offline: true,
            };
        },
        suggestPlaces: async (q) => {
            const nq = normalize(q);
            if (!nq) {
                return [];
            }
            const data = await loadData();
            const municipios = new Map();
            const localidades = new Map();
            for (const s of data) {
                const muniNorm = normalize(s.municipio);
                if (s.municipio && muniNorm.startsWith(nq) && !municipios.has(muniNorm)) {
                    municipios.set(muniNorm, { label: s.municipio, sublabel: s.provincia });
                }
                const locNorm = normalize(s.localidad);
                if (s.localidad && locNorm.startsWith(nq) && locNorm !== muniNorm && !localidades.has(locNorm)) {
                    localidades.set(locNorm, { label: s.localidad, sublabel: `${s.municipio}, ${s.provincia}` });
                }
            }
            const byLabel = (a, b) => a.label.localeCompare(b.label, 'es');
            return [...municipios.values()].sort(byLabel)
                .concat([...localidades.values()].sort(byLabel))
                .slice(0, 8);
        },
    };
})();

const Api = (() => {
    const NATIVE_WAIT_MS = 10000;

    async function request(path, signal, country) {
        let response;
        try {
            response = await fetch(GPNative.apiBase() + '/api' + GPCountry.apiQuery(path, country), { credentials: 'same-origin', signal });
        } catch (e) {
            if (e.name === 'AbortError') {
                throw e;
            }
            const error = new Error('Sin conexión a internet');
            error.status = 0;
            throw error;
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            const error = new Error(data.error || 'Error ' + response.status);
            error.status = response.status;
            throw error;
        }
        return data;
    }

    function isOffline(error) {
        return error.status === 0;
    }

    function roundCoord(value) {
        return Number(value).toFixed(3);
    }

    // En la app la lista y el mapa salen de la copia de precios del móvil, pero solo si es reciente; si no, del servidor (y
    // de la copia, a falta de conexión).
    async function canUseLocal(params) {
        if (!GPNative.isNative() || params.open === 'now') {
            return false;
        }
        try {
            return await OfflineEngine.isFresh();
        } catch (e) {
            return false;
        }
    }

    // En la app hay copia de precios: ante cualquier fallo del servidor (no solo sin conexión) se usa, en vez de quedarse sin lista.
    function canFallBack(error) {
        if (error.name === 'AbortError') {
            return false;
        }
        return GPNative.isNative() || isOffline(error);
    }

    // Pide una lista de gasolineras. En la app no espera sin fin con mala cobertura: pasado el tope, falla y se usa la copia.
    async function requestStations(path, signal) {
        const pending = request(path, signal);
        let data;
        if (GPNative.isNative()) {
            let timer;
            const limit = new Promise((resolve, reject) => {
                timer = setTimeout(() => {
                    const error = new Error('El servidor tarda demasiado');
                    error.status = 0;
                    reject(error);
                }, NATIVE_WAIT_MS);
            });
            try {
                data = await Promise.race([pending, limit]);
            } finally {
                clearTimeout(timer);
            }
        } else {
            data = await pending;
        }
        // Un 200 que no es nuestro JSON (por ejemplo, la página de acceso de una wifi)
        if (!Array.isArray(data.stations)) {
            throw new Error('Respuesta no válida');
        }
        return data;
    }

    function localResult(data) {
        return { ...data, offline: false };
    }

    function exactDistances(stations, lat, lon, sort) {
        for (const station of stations) {
            station.distanciaKm = Math.round(OfflineEngine.haversine(lat, lon, station.lat, station.lon) * 100) / 100;
        }
        if (sort === 'distance') {
            stations.sort((a, b) => a.distanciaKm - b.distanciaKm);
        }
    }
    return {
        near: async (params) => {
            if (await canUseLocal(params)) {
                return localResult(await OfflineEngine.near(params));
            }
            const { lat, lon, radius, sort, fuel, open, offset, limit } = params;
            const p = new URLSearchParams({ lat: roundCoord(lat), lon: roundCoord(lon), radius, sort });
            if (fuel) p.set('fuel', fuel);
            if (open) p.set('open', open);
            if (offset) p.set('offset', offset);
            if (limit) p.set('limit', limit);
            try {
                const data = await requestStations('/stations/near?' + p);
                exactDistances(data.stations, lat, lon, sort);
                return data;
            } catch (e) {
                if (canFallBack(e)) {
                    return OfflineEngine.near(params);
                }
                throw e;
            }
        },
        // Gasolineras cercanas de un país vecino, para mezclarlas en la lista cuando estás cerca de la frontera
        nearCountry: async (country, { lat, lon, radius, sort, fuel, open, limit }) => {
            const p = new URLSearchParams({ lat: roundCoord(lat), lon: roundCoord(lon), radius, sort, limit });
            if (fuel) p.set('fuel', fuel);
            if (open) p.set('open', open);
            const data = await request('/stations/near?' + p, undefined, country);
            exactDistances(data.stations, lat, lon, sort);
            return { ...data, stations: data.stations.map((station) => ({ ...station, pais: country })) };
        },
        search: async (params) => {
            const { q, lat, lon, radius, sort, fuel, open, offset, limit } = params;
            const hasLocation = lat !== undefined && lat !== null && lon !== undefined && lon !== null;
            const p = new URLSearchParams({ q, sort });
            if (hasLocation && radius) {
                p.set('radius', radius);
            }
            if (hasLocation) {
                p.set('lat', roundCoord(lat));
                p.set('lon', roundCoord(lon));
            }
            if (fuel) p.set('fuel', fuel);
            if (open) p.set('open', open);
            if (offset) p.set('offset', offset);
            if (limit) p.set('limit', limit);
            try {
                const data = await request('/stations/search?' + p);
                if (hasLocation) {
                    exactDistances(data.stations, lat, lon, sort);
                }
                return data;
            } catch (e) {
                if (isOffline(e)) {
                    return OfflineEngine.search(params);
                }
                throw e;
            }
        },
        suggestPlaces: async (q) => {
            try {
                return await request('/stations/suggest-places?q=' + encodeURIComponent(q));
            } catch (e) {
                if (isOffline(e)) {
                    return { places: await OfflineEngine.suggestPlaces(q) };
                }
                throw e;
            }
        },
        bbox: async (params, signal) => {
            if (await canUseLocal(params)) {
                return localResult(await OfflineEngine.bbox(params));
            }
            const { fuel, open } = params;
            const p = new URLSearchParams(GPBboxGrid.snap(params));
            if (fuel) p.set('fuel', fuel);
            if (open) p.set('open', open);
            try {
                return await requestStations('/stations/bbox?' + p, signal);
            } catch (e) {
                if (canFallBack(e)) {
                    return OfflineEngine.bbox(params);
                }
                throw e;
            }
        },
        station: async (ideess, country) => {
            try {
                return await request('/stations/' + encodeURIComponent(ideess), undefined, country);
            } catch (e) {
                if (isOffline(e)) {
                    const station = await OfflineEngine.station(ideess);
                    if (!station) {
                        throw new Error('Gasolinera no encontrada en los datos sin conexión');
                    }
                    return station;
                }
                throw e;
            }
        },
        history: async (ideess, fuel, from, to, group = 'day', country = undefined) => {
            try {
                return await request('/stations/' + encodeURIComponent(ideess) + '/history?fuel=' + fuel + '&from=' + from + '&to=' + to + '&group=' + group, undefined, country);
            } catch (e) {
                if (isOffline(e)) {
                    return { serie: [], offline: true };
                }
                throw e;
            }
        },
        resolvePlace: async (q) => request('/places/resolve?q=' + encodeURIComponent(q)),
        zoneAverage: async ({ lat, lon, radius, fuel, date, country }) => request(`/stats/zone-average?lat=${lat}&lon=${lon}&radius=${radius}&fuel=${fuel}&date=${date}`, undefined, country),
        zoneComparison: async (ideess, fuel, country) => request('/stations/' + encodeURIComponent(ideess) + '/zone-comparison?fuel=' + fuel, undefined, country),
        nationalStats: async (fuel, from, to, group = 'day', country = undefined) => request('/stats/national?fuel=' + fuel + '&from=' + from + '&to=' + to + '&group=' + group, undefined, country),
        statsByFuel: async (from, to, group = 'day') => request('/stats/by-fuel?from=' + from + '&to=' + to + '&group=' + group),
        statsByProvince: async (fuel) => request('/stats/by-province?fuel=' + fuel),
        priceDistribution: async (fuel) => request('/stats/price-distribution?fuel=' + fuel),
    };
})();
