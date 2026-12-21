const GPMaps = (() => {
    const RELEASE = 'https://github.com/Garridoparrayeray/gasolinera-plus/releases/download/offline-maps/';
    const FOLDER = 'maps';
    const STORAGE_KEY = 'gp_offline_maps';
    const MIN_ZOOM = 12;
    const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>';
    // Mapa base con conexión: un PMTiles propio en R2 (Cloudflare), leído a trozos. Si no responde a tiempo
    // (sin red, o una IP de Cloudflare bloqueada durante el fútbol), se usan las teselas de OpenStreetMap.
    const WEB_MAP = 'https://mapas.gasolineraplus.app/mapa-2026-12.pmtiles';
    const WEB_MAP_TIMEOUT_MS = 3000;
    const MAX_ZOOM = 19;
    const PROTOMAPS_SRC = '/vendor/protomaps-leaflet/protomaps-leaflet.js';
    // Color del agua del estilo «light» de Protomaps. En el fichero de mapas faltan las teselas de mar abierto
    // (por ejemplo la del Atlántico al noroeste de España a zoom 6) y protomaps-leaflet las pinta con el color de
    // fondo del estilo, un gris que parece un hueco en el mapa. Con el color del agua, el mar sigue siendo mar.
    const SEA_COLOR = '#80deea';
    // Idiomas en los que el mapa trae los nombres de ciudades y países. El euskera no está: allí saldría el nombre
    // local (con otro alfabeto en el norte de África), así que se queda el español.
    const MAP_LANGUAGES = ['es', 'pt', 'fr', 'it'];

    const state = {
        installed: readRegistry(),
        maps: new Map(),
        index: null,
        busy: {},
        webMap: null,
    };

    function readRegistry() {
        try {
            const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            if (parsed && typeof parsed === 'object') {
                return parsed;
            }
        } catch (e) {
            return {};
        }
        return {};
    }

    function saveRegistry() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state.installed));
        } catch (e) {
            return;
        }
    }

    function filesystem() {
        return GPNative.plugin('Filesystem');
    }

    function directory() {
        if (GPNative.platform() === 'ios') {
            return 'CACHE';
        }
        return 'DATA';
    }

    function available() {
        return Boolean(GPNative.isNative() && filesystem() && window.protomapsL);
    }

    async function fileUrl(file) {
        const result = await filesystem().getUri({ path: FOLDER + '/' + file, directory: directory() });
        return window.Capacitor.convertFileSrc(result.uri);
    }

    async function canReadRanges(url) {
        const controller = new AbortController();
        try {
            const response = await fetch(url, { headers: { Range: 'bytes=0-6' }, signal: controller.signal });
            if (response.status !== 206) {
                controller.abort();
                return false;
            }
            const text = new TextDecoder().decode(await response.arrayBuffer());
            return text === 'PMTiles';
        } catch (e) {
            return false;
        }
    }

    function regionBounds(entry) {
        return L.latLngBounds([entry.bbox[1], entry.bbox[0]], [entry.bbox[3], entry.bbox[2]]);
    }

    // Los nombres del mapa van en el idioma de la app, no siempre en español.
    function mapLanguage() {
        if (typeof GPCountry !== 'undefined' && MAP_LANGUAGES.includes(GPCountry.lang)) {
            return GPCountry.lang;
        }
        return 'es';
    }

    async function layerFor(entry) {
        const url = await fileUrl(entry.file);
        const layer = window.protomapsL.leafletLayer({
            url,
            flavor: 'light',
            lang: mapLanguage(),
            maxDataZoom: entry.maxzoom,
            bounds: regionBounds(entry),
            attribution: ATTRIBUTION + ' · Protomaps',
        });
        layer.backgroundColor = SEA_COLOR;
        return layer;
    }

    async function addRegionLayers(map, layers) {
        for (const id of Object.keys(state.installed)) {
            if (layers[id]) {
                continue;
            }
            try {
                const layer = await layerFor(state.installed[id]);
                layer.addTo(map);
                layers[id] = layer;
            } catch (e) {
                continue;
            }
        }
    }

    // En la web protomaps-leaflet no va en la primera carga: se pide al crear el primer mapa.
    function loadProtomaps() {
        if (window.protomapsL) {
            return Promise.resolve(true);
        }
        return new Promise((resolve) => {
            const script = document.createElement('script');
            script.src = PROTOMAPS_SRC;
            script.onload = () => resolve(Boolean(window.protomapsL));
            script.onerror = () => resolve(false);
            document.head.appendChild(script);
        });
    }

    // Cabecera del PMTiles (127 bytes, versión 3): zoom máximo y límites del mapa, o null si no se puede leer.
    async function readWebMapHeader() {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), WEB_MAP_TIMEOUT_MS);
        try {
            const response = await fetch(WEB_MAP, { headers: { Range: 'bytes=0-126' }, signal: controller.signal });
            if (response.status !== 206) {
                return null;
            }
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (bytes.length < 127 || new TextDecoder().decode(bytes.subarray(0, 7)) !== 'PMTiles' || bytes[7] !== 3) {
                return null;
            }
            const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
            return {
                maxzoom: bytes[101],
                bounds: L.latLngBounds(
                    [view.getInt32(106, true) / 1e7, view.getInt32(102, true) / 1e7],
                    [view.getInt32(114, true) / 1e7, view.getInt32(110, true) / 1e7]
                ),
            };
        } catch (e) {
            return null;
        } finally {
            clearTimeout(timer);
        }
    }

    // Una sola comprobación por carga de página, compartida por todos los mapas.
    function webMap() {
        if (!state.webMap) {
            state.webMap = Promise.all([readWebMapHeader(), loadProtomaps()]).then(([header, loaded]) => {
                if (!loaded) {
                    return null;
                }
                return header;
            });
        }
        return state.webMap;
    }

    async function addOnlineLayer(map) {
        const header = await webMap();
        let layer = null;
        if (header) {
            layer = window.protomapsL.leafletLayer({
                url: WEB_MAP,
                flavor: 'light',
                lang: mapLanguage(),
                maxDataZoom: header.maxzoom,
                bounds: header.bounds,
                maxZoom: MAX_ZOOM,
                attribution: ATTRIBUTION + ' · Protomaps',
            });
            layer.backgroundColor = SEA_COLOR;
            map.getContainer().dataset.basemap = 'propio';
        } else {
            layer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: ATTRIBUTION,
                maxZoom: MAX_ZOOM,
            });
            map.getContainer().dataset.basemap = 'osm';
        }
        layer.addTo(map);
        // Debajo de los mapas sin conexión, que pueden haberse puesto mientras se comprobaba.
        layer.bringToBack();
    }

    function addBaseLayers(map) {
        GPMapGuard.install(map);
        // La capa base llega cuando acaba la comprobación; el zoom máximo hace falta ya (los grupos de marcadores lo piden).
        map.setMaxZoom(MAX_ZOOM);
        addOnlineLayer(map).catch(() => {});
        if (!available()) {
            return;
        }
        const layers = {};
        state.maps.set(map, layers);
        map.on('unload', () => state.maps.delete(map));
        addRegionLayers(map, layers);
    }

    function refreshMaps() {
        for (const [map, layers] of state.maps) {
            for (const id of Object.keys(layers)) {
                if (!state.installed[id]) {
                    map.removeLayer(layers[id]);
                    delete layers[id];
                }
            }
            addRegionLayers(map, layers);
        }
    }

    async function exists(file) {
        try {
            const info = await filesystem().stat({ path: FOLDER + '/' + file, directory: directory() });
            return Number(info.size) > 0;
        } catch (e) {
            return false;
        }
    }

    async function verifyInstalled() {
        let changed = false;
        for (const id of Object.keys(state.installed)) {
            if (!(await exists(state.installed[id].file))) {
                delete state.installed[id];
                changed = true;
            }
        }
        if (changed) {
            saveRegistry();
        }
    }

    // En Android downloadFile no crea las carpetas que faltan aunque se pida «recursive»,
    // así que la carpeta se crea antes de descargar.
    async function ensureFolder() {
        try {
            await filesystem().mkdir({ path: FOLDER, directory: directory(), recursive: true });
        } catch (e) {
            return;
        }
    }

    async function loadIndex() {
        const Filesystem = filesystem();
        const path = FOLDER + '/index.json';
        await ensureFolder();
        try {
            await Filesystem.downloadFile({ url: RELEASE + 'index.json', path, directory: directory(), recursive: true });
        } catch (e) {
            if (!state.index) {
                state.index = null;
            }
        }
        try {
            const file = await Filesystem.readFile({ path, directory: directory(), encoding: 'utf8' });
            state.index = JSON.parse(file.data);
        } catch (e) {
            state.index = null;
        }
        return state.index;
    }

    async function removeFile(file) {
        try {
            await filesystem().deleteFile({ path: FOLDER + '/' + file, directory: directory() });
        } catch (e) {
            return;
        }
    }

    async function install(entry, onProgress) {
        const Filesystem = filesystem();
        const handle = await Filesystem.addListener('progress', (event) => {
            if (event.url === RELEASE + entry.file && onProgress) {
                onProgress(event.bytes, event.contentLength || entry.bytes);
            }
        });
        await ensureFolder();
        try {
            await Filesystem.downloadFile({
                url: RELEASE + entry.file,
                path: FOLDER + '/' + entry.file,
                directory: directory(),
                recursive: true,
                progress: true,
            });
        } finally {
            handle.remove();
        }
        if (!(await exists(entry.file))) {
            throw new Error('La descarga no se completó');
        }
        const readable = await canReadRanges(await fileUrl(entry.file));
        if (!readable) {
            await removeFile(entry.file);
            throw new Error('Este dispositivo no permite leer el mapa descargado');
        }
        const previous = state.installed[entry.id];
        state.installed[entry.id] = entry;
        saveRegistry();
        if (previous && previous.file !== entry.file) {
            await removeFile(previous.file);
        }
        refreshMaps();
    }

    async function uninstall(entry) {
        const known = state.installed[entry.id];
        delete state.installed[entry.id];
        saveRegistry();
        if (known) {
            await removeFile(known.file);
        }
        refreshMaps();
    }

    function megabytes(bytes) {
        const mb = bytes / 1048576;
        if (mb >= 1024) {
            return (mb / 1024).toFixed(1).replace('.', ',') + ' GB';
        }
        return Math.round(mb) + ' MB';
    }

    function initCard() {
        const card = document.getElementById('offline-maps-card');
        if (!card) {
            return;
        }
        if (!available()) {
            card.hidden = true;
            return;
        }
        card.hidden = false;
        const list = document.getElementById('offline-maps-list');
        const note = document.getElementById('offline-maps-note');

        const COUNTRY_NAMES = Object.fromEntries(Object.entries(window.GP_COUNTRIES).map(([code, country]) => [code, country.name.es]));

        function say(text) {
            note.textContent = text;
            note.hidden = text === '';
        }

        function render() {
            list.innerHTML = '';
            if (!state.index) {
                say('No se pudo cargar la lista de mapas. Comprueba la conexión e inténtalo de nuevo.');
                return;
            }
            let lastCountry = '';
            for (const entry of state.index.regions) {
                let country = 'es';
                if (entry.country) {
                    country = entry.country;
                }
                if (country !== lastCountry) {
                    const heading = document.createElement('li');
                    heading.className = 'offline-maps-country';
                    heading.textContent = COUNTRY_NAMES[country];
                    list.appendChild(heading);
                    lastCountry = country;
                }
                const installed = state.installed[entry.id];
                const outdated = installed && installed.file !== entry.file;
                const item = document.createElement('li');
                const name = document.createElement('span');
                name.textContent = entry.name + ' · ' + megabytes(entry.bytes);
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'pill';
                if (installed && !outdated) {
                    button.textContent = 'Borrar';
                } else if (outdated) {
                    button.textContent = 'Actualizar';
                } else {
                    button.textContent = 'Descargar';
                }
                button.addEventListener('click', () => act(entry, installed && !outdated, button));
                item.appendChild(name);
                item.appendChild(button);
                list.appendChild(item);
            }
        }

        async function act(entry, isInstalled, button) {
            if (state.busy[entry.id]) {
                return;
            }
            if (isInstalled) {
                await uninstall(entry);
                render();
                return;
            }
            const ok = window.confirm('Se van a descargar ' + megabytes(entry.bytes) + ' de ' + entry.name + '. Usa Wi-Fi si puedes. ¿Continuar?');
            if (!ok) {
                return;
            }
            state.busy[entry.id] = true;
            button.disabled = true;
            say('');
            try {
                await install(entry, (bytes, total) => {
                    button.textContent = Math.min(99, Math.round((bytes / total) * 100)) + '%';
                });
                say('Mapa de ' + entry.name + ' listo. Se ve sin conexión a partir del zoom ' + MIN_ZOOM + '.');
            } catch (error) {
                say('No se pudo descargar: ' + error.message);
            }
            state.busy[entry.id] = false;
            render();
        }

        document.addEventListener('gp:view', async (event) => {
            if (event.detail === 'garage') {
                await verifyInstalled();
                await loadIndex();
                render();
            }
        });
    }

    async function firstRunHint() {
        if (!available()) {
            return;
        }
        let seen = false;
        try {
            seen = localStorage.getItem('gp_maps_hint') === '1';
        } catch (e) {
            seen = true;
        }
        const connection = navigator.connection;
        if (seen || !connection || connection.type !== 'wifi') {
            return;
        }
        await verifyInstalled();
        if (Object.keys(state.installed).length > 0) {
            return;
        }
        try {
            localStorage.setItem('gp_maps_hint', '1');
        } catch (e) {
            return;
        }
        await GPSplash.whenHidden();
        const ok = window.confirm('Estás con Wi-Fi. ¿Quieres descargar ahora el mapa de tu zona para usarlo sin conexión? Ocupa desde decenas hasta varios cientos de MB.');
        if (ok) {
            GP.switchView('garage');
            const card = document.getElementById('offline-maps-card');
            if (card) {
                card.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        initCard();
        setTimeout(() => firstRunHint().catch(() => {}), 3000);
    });

    return { addBaseLayers, available };
})();
