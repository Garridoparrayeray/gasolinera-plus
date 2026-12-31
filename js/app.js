(function () {
    'use strict';

    function applyChartTheme() {
        if (!window.Chart) {
            return;
        }
        const styles = getComputedStyle(document.documentElement);
        Chart.defaults.font.family = "'Bricolage Grotesque', system-ui, sans-serif";
        Chart.defaults.font.size = 12;
        Chart.defaults.color = styles.getPropertyValue('--text').trim();
        Chart.defaults.borderColor = styles.getPropertyValue('--border').trim();
    }

    applyChartTheme();
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyChartTheme);

    const fuelLabel = AlertsStore.labelFor;
    const HEART_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20.5S3.5 15.4 3.5 9.5c0-3 2.3-5 5-5 1.6 0 2.8.8 3.5 2 .7-1.2 1.9-2 3.5-2 2.7 0 5 2 5 5 0 5.9-8.5 11-8.5 11z"/></svg>';
    const COMPARE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="10" width="6" height="11"/><rect x="15" y="4" width="6" height="17"/></svg>';
    const priceText = AlertsStore.priceText;

    const TREND_SYMBOL = { up: '▲', down: '▼', same: '=' };

    const HEADLINE_SECOND = GPCountry.config.headline[1];
    const PAGE_SIZE = 10;
    const FUEL_PREF_KEY = 'gasolinera_fuel';

    function isDesktop() {
        return document.documentElement.classList.contains('desktop');
    }

    function fitChartCanvas(canvas, desktopHeight) {
        if (!isDesktop()) {
            return;
        }
        canvas.width = canvas.parentNode.clientWidth || 800;
        canvas.height = desktopHeight;
    }

    function localIso(date) {
        const pad = (value) => String(value).padStart(2, '0');
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }

    function todayIso() {
        return localIso(new Date());
    }

    function daysAgoIso(n) {
        const d = new Date();
        d.setDate(d.getDate() - n);
        return localIso(d);
    }

    const el = {
        searchForm: document.getElementById('search-form'),
        searchInput: document.getElementById('search-input'),
        searchSuggestions: document.getElementById('search-suggestions'),
        backToNearby: document.getElementById('back-to-nearby'),
        filterFuel: document.getElementById('filter-fuel'),
        filterRadius: document.getElementById('filter-radius'),
        filterSort: document.getElementById('filter-sort'),
        filterOpen: document.getElementById('filter-open'),
        viewList: document.getElementById('view-list'),
        viewMap: document.getElementById('view-map'),
        stationsStatus: document.getElementById('stations-status'),
        stationsProgress: document.getElementById('stations-progress'),
        stationsSearchBtn: document.getElementById('stations-search-btn'),
        mapShowAll: document.getElementById('map-show-all'),
        mapToggle: document.getElementById('map-toggle'),
        stationsList: document.getElementById('stations-list'),
        stationsHeadPrimary: document.getElementById('stations-head-primary'),
        searchNearby: document.getElementById('search-nearby'),
        nationalLine: document.getElementById('national-line'),
        modalRoute: document.getElementById('modal-route'),
        stationsEmpty: document.getElementById('stations-empty'),
        stationsGeocodedNote: document.getElementById('stations-geocoded-note'),
        stationsAlsoNote: document.getElementById('stations-also-note'),
        supportNote: document.getElementById('support-note'),
        paginationNav: document.getElementById('stations-pagination'),
        paginationPrev: document.getElementById('pagination-prev'),
        paginationNext: document.getElementById('pagination-next'),
        paginationStatus: document.getElementById('pagination-status'),
        geoAsk: document.getElementById('geo-ask'),
        geoAllow: document.getElementById('geo-allow'),
        geoSkip: document.getElementById('geo-skip'),
        geoToggle: document.getElementById('geo-toggle'),
        geoFallback: document.getElementById('geo-fallback'),
        geoRetry: document.getElementById('geo-retry'),
        legalOpen: document.getElementById('legal-open'),
        legalPanel: document.getElementById('legal-panel'),
        legalClose: document.getElementById('legal-close'),
        heatmapToggle: document.getElementById('heatmap-toggle'),
        locateMe: document.getElementById('locate-me'),
        map: document.getElementById('map'),
        mapNote: document.getElementById('map-note'),
        stationModal: document.getElementById('station-modal'),
        modalClose: document.getElementById('modal-close'),
        modalRotulo: document.getElementById('modal-rotulo'),
        modalTitleTown: document.getElementById('modal-title-town'),
        modalDireccion: document.getElementById('modal-direccion'),
        modalMunicipio: document.getElementById('modal-municipio'),
        modalInsight: document.getElementById('modal-insight'),
        modalHorario: document.getElementById('modal-horario'),
        modalHorarioWeek: document.getElementById('modal-horario-week'),
        modalFuels: document.getElementById('modal-fuels'),
        modalUpdated: document.getElementById('modal-updated'),
        modalNearby: document.getElementById('modal-nearby'),
        modalZoneComparison: document.getElementById('modal-zone-comparison'),
        modalChart: document.getElementById('modal-chart'),
        modalDirections: document.getElementById('modal-directions'),
        modalCompareToggle: document.getElementById('modal-compare-toggle'),
        modalFavoriteToggle: document.getElementById('modal-favorite-toggle'),
        modalRefuel: document.getElementById('modal-refuel'),
        compareOpen: document.getElementById('compare-open'),
        compareCount: document.getElementById('compare-count'),
        comparePanel: document.getElementById('compare-panel'),
        compareClose: document.getElementById('compare-close'),
        compareEmpty: document.getElementById('compare-empty'),
        compareTable: document.getElementById('compare-table'),
        favoritesOpen: document.getElementById('favorites-open'),
        favoritesCount: document.getElementById('favorites-count'),
        favoritesPanel: document.getElementById('favorites-panel'),
        favoritesClose: document.getElementById('favorites-close'),
        favoritesEmpty: document.getElementById('favorites-empty'),
        favoritesList: document.getElementById('favorites-list'),
        toast: document.getElementById('toast'),
        nationalToggle: document.getElementById('national-stats-toggle'),
        nationalDetail: document.getElementById('national-stats-detail'),
        nationalGasoleoA: document.getElementById('national-gasoleo-a'),
        nationalGasolina95: document.getElementById('national-gasolina-95'),
        nationalDate: document.getElementById('national-date'),
        nationalChart: document.getElementById('national-chart'),
        nationalNote: document.getElementById('national-stats-note'),
        statsFuel: document.getElementById('stats-fuel'),
        statsGroupToggle: document.getElementById('stats-group-toggle'),
        statsFrom: document.getElementById('stats-from'),
        statsTo: document.getElementById('stats-to'),
        statsRangeNote: document.getElementById('stats-range-note'),
        statsNationalVariation: document.getElementById('stats-national-variation'),
        statsNationalChart: document.getElementById('stats-national-chart'),
        statsByFuelChart: document.getElementById('stats-by-fuel-chart'),
        statsProvinceChart: document.getElementById('stats-province-chart'),
        statsProvinceChartWrap: document.getElementById('stats-province-chart-wrap'),
        statsDistributionChart: document.getElementById('stats-distribution-chart'),
        statsDistributionNote: document.getElementById('stats-distribution-note'),
        statsStationSearch: document.getElementById('stats-station-search'),
        statsStationResults: document.getElementById('stats-station-results'),
        statsStationDetail: document.getElementById('stats-station-detail'),
        statsStationName: document.getElementById('stats-station-name'),
        statsStationVariation: document.getElementById('stats-station-variation'),
        statsStationChart: document.getElementById('stats-station-chart'),
    };

    const state = {
        userLat: null,
        userLon: null,
        currentStations: [],
        stationsMode: null,
        placeCenter: null,
        stationsQuery: '',
        stationsPage: 1,
        stationsPendingPage: null,
        stationsLoadingKey: '',
        modalLoadingId: '',
        modalStation: null,
        stationsTotal: 0,
        stationsLoading: false,
        currentView: 'list',
        mapReady: false,
        mapCentered: false,
        bboxTimer: null,
        bboxController: null,
        map: null,
        markerLayer: null,
        selectedLayer: null,
        mapHidden: readMapHidden(),
        selectedId: null,
        heatLayer: null,
        heatVisible: false,
        userMarker: null,
        chart: null,
        nationalChart: null,
        nationalSeries: {},
        statsAvailable: null,
        statsGroup: 'day',
        statsNationalChart: null,
        statsByFuelChart: null,
        statsProvinceChart: null,
        statsDistributionChart: null,
        statsStationChart: null,
        statsSelectedIdeess: null,
        statsSearchTimer: null,
        compareList: loadCompareList(),
        favoritesList: loadFavorites(),
        toastTimer: null,
        searchSuggestTimer: null,
    };

    

    function loadCompareList() {
        try {
            const raw = localStorage.getItem(GPCountry.storageKey('gasolinera_compare'));
            let parsed = [];
            if (raw) {
                parsed = JSON.parse(raw);
            }
            if (Array.isArray(parsed)) {
                return parsed;
            }
            return [];
        } catch (e) {
            return [];
        }
    }

    function saveCompareList() {
        try {
            localStorage.setItem(GPCountry.storageKey('gasolinera_compare'), JSON.stringify(state.compareList));
        } catch (e) {
            
            
        }
        updateCompareCount();
    }

    function isInCompareList(ideess) {
        return state.compareList.some((s) => s.ideess === ideess);
    }

    function compareToggleLabel(ideess) {
        if (isInCompareList(ideess)) {
            return 'Quitar de comparar';
        }
        return 'Añadir a comparar';
    }

    function addToCompare(ideess, rotulo, direccion) {
        if (isInCompareList(ideess) || state.compareList.length >= 5) {
            return;
        }
        state.compareList.push({ ideess, rotulo, direccion });
        saveCompareList();
    }

    function removeFromCompare(ideess) {
        state.compareList = state.compareList.filter((s) => s.ideess !== ideess);
        saveCompareList();
    }

    function updateCompareCount() {
        const count = state.compareList.length;
        el.compareCount.textContent = String(count);
        el.compareCount.hidden = count === 0;
        syncRowActions();
    }

    

    function loadFavorites() {
        try {
            const raw = localStorage.getItem(GPCountry.storageKey('gasolinera_favorites'));
            let parsed = [];
            if (raw) {
                parsed = JSON.parse(raw);
            }
            if (Array.isArray(parsed)) {
                return parsed;
            }
            return [];
        } catch (e) {
            return [];
        }
    }

    function allFavorites() {
        const all = [];
        for (const country of Object.keys(GPCountry.countries)) {
            if (country === GPCountry.code) {
                state.favoritesList.forEach((favorite) => all.push({ ...favorite, pais: country }));
                continue;
            }
            let key = 'gasolinera_favorites';
            if (country !== 'es') {
                key += '_' + country;
            }
            try {
                const list = JSON.parse(localStorage.getItem(key) || '[]');
                list.forEach((favorite) => all.push({ ...favorite, pais: country }));
            } catch (e) {
                continue;
            }
        }
        return all;
    }

    function saveFavorites() {
        try {
            localStorage.setItem(GPCountry.storageKey('gasolinera_favorites'), JSON.stringify(state.favoritesList));
        } catch (e) {
            
            
        }
        updateFavoritesCount();
        AlertsStore.set('favorites', allFavorites()).catch(() => {});
        GPBackground.syncAlerts(allFavorites(), null).catch(() => {});
    }

    function isFavorite(ideess) {
        return state.favoritesList.some((s) => s.ideess === ideess);
    }

    function favoriteToggleLabel(ideess) {
        if (isFavorite(ideess)) {
            return 'Quitar de favoritas';
        }
        return 'Añadir a favoritas';
    }

    function addToFavorites(ideess, rotulo, direccion, municipio) {
        if (isFavorite(ideess)) {
            return;
        }
        state.favoritesList.push({ ideess, rotulo, direccion, municipio, pais: GPCountry.code });
        saveFavorites();
    }

    function removeFromFavorites(ideess) {
        state.favoritesList = state.favoritesList.filter((s) => s.ideess !== ideess);
        saveFavorites();
    }

    function updateFavoritesCount() {
        const count = state.favoritesList.length;
        el.favoritesCount.textContent = String(count);
        el.favoritesCount.hidden = count === 0;
        syncRowActions();
    }

    function syncRowActions() {
        if (!el.stationsList) {
            return;
        }
        for (const card of el.stationsList.children) {
            const ideess = card.dataset.ideess;
            const favorite = card.querySelector('[data-action="favorite"]');
            const compare = card.querySelector('[data-action="compare"]');
            if (favorite) {
                favorite.setAttribute('aria-pressed', String(isFavorite(ideess)));
                favorite.setAttribute('aria-label', favoriteToggleLabel(ideess));
            }
            if (compare) {
                compare.setAttribute('aria-pressed', String(isInCompareList(ideess)));
                compare.setAttribute('aria-label', compareToggleLabel(ideess));
            }
        }
    }

    function toggleRowFavorite(station) {
        if (isFavorite(station.ideess)) {
            removeFromFavorites(station.ideess);
            return;
        }
        addToFavorites(station.ideess, station.rotulo, station.direccion, station.municipio);
        showToast(`${station.rotulo} añadida a favoritas`);
    }

    function toggleRowCompare(station) {
        if (isInCompareList(station.ideess)) {
            removeFromCompare(station.ideess);
            return;
        }
        if (state.compareList.length >= 5) {
            showToast('Ya hay 5 gasolineras en el comparador');
            return;
        }
        addToCompare(station.ideess, station.rotulo, station.direccion);
        showToast(`${station.rotulo} añadida a comparar`);
    }

    function openFavoritesPanel() {
        renderFavoritesPanel();
        el.favoritesPanel.showModal();
    }

    function renderFavoritesPanel() {
        el.favoritesEmpty.hidden = state.favoritesList.length > 0;
        el.favoritesList.innerHTML = '';
        for (const entry of state.favoritesList) {
            const li = document.createElement('li');
            const openBtn = document.createElement('button');
            openBtn.type = 'button';
            openBtn.className = 'favorites-item-open';
            openBtn.innerHTML = `<strong>${escapeHtml(entry.rotulo)}</strong><small>${escapeHtml(entry.direccion)}, ${escapeHtml(entry.municipio || '')}</small>`;
            openBtn.addEventListener('click', () => {
                el.favoritesPanel.close();
                openStationModal(entry.ideess);
            });
            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'favorites-item-remove';
            removeBtn.textContent = 'Quitar';
            removeBtn.addEventListener('click', () => {
                removeFromFavorites(entry.ideess);
                renderFavoritesPanel();
            });
            li.appendChild(openBtn);
            const prices = document.createElement('div');
            prices.className = 'favorites-item-prices';
            li.appendChild(prices);
            li.appendChild(removeBtn);
            el.favoritesList.appendChild(li);
            if (isDesktop()) {
                fillFavoritePrices(entry.ideess, prices);
            }
        }
    }

    async function fillFavoritePrices(ideess, container) {
        let station;
        try {
            station = await Api.station(ideess);
        } catch (e) {
            return;
        }
        const slugs = ['gasoleo_a', HEADLINE_SECOND, 'adblue'].filter((slug) => station.combustibles[slug]);
        for (const slug of slugs) {
            const tile = document.createElement('span');
            const label = document.createElement('small');
            const value = document.createElement('strong');
            label.textContent = GPCountry.fuelShort(slug);
            value.textContent = priceText(station.combustibles[slug].precio, slug);
            tile.append(label, value);
            container.append(tile);
        }
    }

    

    function showToast(message) {
        clearTimeout(state.toastTimer);
        el.toast.textContent = message;
        el.toast.hidden = false;
        el.toast.style.opacity = '1';
        state.toastTimer = setTimeout(() => {
            el.toast.style.opacity = '0';
            setTimeout(() => { el.toast.hidden = true; }, 200);
        }, 1600);
    }

    

    function closeGeoAsk() {
        if (el.geoAsk.open) {
            el.geoAsk.close();
        }
    }

    function requestGeolocation() {
        if (!GPNative.hasGeolocation()) {
            el.geoFallback.hidden = false;
            showSearchPrompt();
            return;
        }
        if (state.stationsMode === null) {
            showSearchPrompt();
        }
        GPNative.getPosition({ timeout: 10000, maximumAge: 5 * 60 * 1000 }).then(
            async (position) => {
                if (!(await insideCountry(position.coords.latitude, position.coords.longitude))) {
                    closeGeoAsk();
                    updateGeoToggle();
                    showToast(GPCountry.tr('Estás fuera de {pais}: te enseño las gasolineras más baratas del país.', { pais: GPCountry.countryName(GPCountry.code) }));
                    showSearchPrompt();
                    return;
                }
                state.userLat = position.coords.latitude;
                state.userLon = position.coords.longitude;
                document.dispatchEvent(new CustomEvent('gp:location', { detail: { lat: state.userLat, lon: state.userLon } }));
                saveLocationPref('on');
                closeGeoAsk();
                el.geoFallback.hidden = true;
                updateGeoToggle();
                if (state.stationsMode === 'search' && state.stationsQuery.length >= 2) {
                    performSearch(state.stationsQuery);
                } else {
                    loadNearby();
                }
                if (state.currentView === 'map') {
                    locateOnMap();
                }
            },
            () => {
                closeGeoAsk();
                el.geoFallback.hidden = false;
                updateGeoToggle();
                if (state.stationsMode !== 'search' || state.stationsQuery.length < 2) {
                    showSearchPrompt();
                }
            }
        );
    }

    async function insideCountry(lat, lon) {
        try {
            const stations = await OfflineEngine.loadData();
            return stations.some((station) => OfflineEngine.haversine(lat, lon, station.lat, station.lon) < 25);
        } catch (e) {
            return true;
        }
    }

    function showSearchPrompt() {
        state.stationsMode = 'cheapest';
        state.stationsQuery = '';
        state.stationsPage = 1;
        el.backToNearby.hidden = true;
        el.stationsGeocodedNote.hidden = true;
        el.stationsAlsoNote.hidden = true;
        loadStationsPage(1);
    }

    
    
    
    
    async function initGeolocationFlow() {
        if (!GPNative.hasGeolocation()) {
            el.geoFallback.hidden = false;
            return;
        }

        
        
        
        
        const pref = loadLocationPref();
        if (pref === 'off') {
            updateGeoToggle();
            if (state.stationsMode !== 'search') {
                showSearchPrompt();
            }
            return;
        }
        if (pref === 'on') {
            requestGeolocation();
            return;
        }

        const permission = await Promise.race([
            GPNative.locationPermission(),
            new Promise((resolve) => setTimeout(() => resolve(null), 2000)),
        ]);
        if (permission === 'granted') {
            requestGeolocation();
            return;
        }
        if (permission === 'denied') {
            el.geoFallback.hidden = false;
            updateGeoToggle();
            if (state.stationsMode !== 'search') {
                showSearchPrompt();
            }
            return;
        }
        if (state.stationsMode === null) {
            showSearchPrompt();
        }
        if (isDesktop()) {
            updateGeoToggle();
            return;
        }
        GPSplash.whenHidden().then(() => {
            if (!el.geoAsk.open) {
                el.geoAsk.showModal();
            }
        });
    }

    function loadLocationPref() {
        try {
            return localStorage.getItem('gasolinera_location_pref');
        } catch (e) {
            return null;
        }
    }

    function saveLocationPref(value) {
        try {
            localStorage.setItem('gasolinera_location_pref', value);
        } catch (e) {
            
            
        }
    }

    
    
    function updateGeoToggle() {
        el.geoToggle.hidden = false;
        const active = state.userLat !== null;
        el.geoToggle.setAttribute('aria-pressed', String(active));
        let label = 'Ubicación desactivada · pulsa para activar';
        if (active) {
            label = 'Ubicación activada · pulsa para desactivar';
        }
        el.geoToggle.setAttribute('aria-label', label);
    }

    function toggleLocation() {
        if (state.userLat !== null) {
            state.userLat = null;
            state.userLon = null;
            if (state.stationsMode !== 'search') {
                showSearchPrompt();
            }
            if (state.userMarker && state.map) {
                state.map.removeLayer(state.userMarker);
                state.userMarker = null;
            }
            saveLocationPref('off');
            updateGeoToggle();
        } else {
            requestGeolocation();
        }
    }

    

    function showPriceDate(fecha) {
        if (!fecha || !el.nationalDate) {
            return;
        }
        const parts = fecha.split('-').map(Number);
        const label = new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString(GPCountry.uiLocale, { day: 'numeric', month: 'long' });
        el.nationalDate.classList.remove('is-stale');
        let text = `Precios de hoy, ${label}`;
        if (fecha !== todayIso()) {
            if (fecha === daysAgoIso(1)) {
                text = `Precios de ayer, ${label}. Los de hoy se publican por la mañana.`;
            } else {
                text = `Precios del ${label}. Aún no hay datos más recientes.`;
                el.nationalDate.classList.add('is-stale');
            }
        }
        el.nationalDate.textContent = text;
        el.nationalDate.hidden = false;
    }

    function seriesDelta(data) {
        if (!data || !data.serie || data.serie.length < 2) {
            return null;
        }
        const last = data.serie[data.serie.length - 1].media;
        const previous = data.serie[data.serie.length - 2].media;
        return last - previous;
    }

    function deltaElement(delta, suffix) {
        const span = document.createElement('span');
        span.className = 'national-line__delta';
        if (delta === null) {
            return span;
        }
        const tail = GPCountry.tr(suffix.trim());
        if (Math.abs(delta) < 0.0005) {
            span.textContent = GPCountry.tr('sin cambios') + ' ' + tail;
            return span;
        }
        let arrow = '▲';
        if (delta < 0) {
            arrow = '▼';
            span.classList.add('is-down');
        } else {
            span.classList.add('is-up');
        }
        span.textContent = `${arrow} ${Math.abs(delta).toFixed(3)} ${tail}`;
        return span;
    }

    function priceDayLabel(fecha) {
        const parts = fecha.split('-').map(Number);
        const label = new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString(GPCountry.uiLocale, { day: 'numeric', month: 'long' });
        if (fecha === todayIso()) {
            return { text: `Hoy, ${label}`, stale: false };
        }
        if (fecha === daysAgoIso(1)) {
            return { text: `Ayer, ${label}`, stale: false };
        }
        return { text: `Precios del ${label}`, stale: true };
    }

    function nationalKpi(label, value, note) {
        const item = document.createElement('div');
        item.className = 'national-kpi';
        const small = document.createElement('small');
        const strong = document.createElement('strong');
        small.textContent = label;
        strong.textContent = value;
        item.append(small, strong, note);
        return item;
    }

    function renderNationalLine(gasoleoA, gasolina95) {
        if (!gasoleoA || !gasoleoA.hoy) {
            return;
        }
        const line = el.nationalLine;
        line.textContent = '';
        const day = document.createElement('div');
        const dayLabel = priceDayLabel(gasoleoA.hoy.fecha);
        day.className = 'national-line__day';
        day.classList.toggle('is-stale', dayLabel.stale);
        const caption = document.createElement('small');
        const title = document.createElement('strong');
        caption.textContent = 'Precios medios en España';
        title.textContent = dayLabel.text;
        day.append(caption, title);
        line.append(day);
        for (const [name, data] of [[GPCountry.fuelShort('gasoleo_a'), gasoleoA], [GPCountry.fuelShort(HEADLINE_SECOND), gasolina95]]) {
            if (!data || !data.hoy) {
                continue;
            }
            line.append(nationalKpi(name, `${data.hoy.media.toFixed(3)} €`, deltaElement(seriesDelta(data), ' desde ayer')));
        }
        const source = document.createElement('span');
        source.className = 'national-line__delta';
        source.textContent = 'datos del Ministerio';
        line.append(nationalKpi('Gasolineras con precio', gasoleoA.hoy.estaciones.toLocaleString(GPCountry.uiLocale), source));
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'national-line__stats';
        link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="6" y1="20" x2="6" y2="12"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="18" y1="20" x2="18" y2="9"/></svg>Ver estadísticas';
        link.addEventListener('click', () => switchView('stats'));
        line.append(link);
        line.hidden = false;
    }

    function setStatsKpi(id, value, note, delta) {
        const strong = document.getElementById(id);
        let suffix = '-delta';
        if (delta === undefined) {
            suffix = '-name';
        }
        const small = document.getElementById(id + suffix);
        strong.textContent = value;
        small.textContent = '';
        small.className = '';
        if (delta === undefined) {
            small.textContent = note;
            return;
        }
        const span = deltaElement(delta, ' € desde ayer');
        small.textContent = span.textContent;
        small.className = span.className.replace('national-line__delta', '').trim();
    }

    function renderStatsNationalKpis() {
        const gasoleoA = state.nationalSeries.gasoleo_a;
        const gasolina95 = state.nationalSeries[HEADLINE_SECOND];
        if (gasoleoA && gasoleoA.hoy) {
            setStatsKpi('stats-kpi-a', `${gasoleoA.hoy.media.toFixed(3)} €`, '', seriesDelta(gasoleoA));
        }
        if (gasolina95 && gasolina95.hoy) {
            setStatsKpi('stats-kpi-95', `${gasolina95.hoy.media.toFixed(3)} €`, '', seriesDelta(gasolina95));
        }
    }

    const LOWER_WORDS = ['de', 'del', 'la', 'las', 'los', 'el', 'y', 'i'];

    function provinceName(raw) {
        const words = raw.toLowerCase().split(/(\s+|\(|\)|\/)/);
        return words.map((word, index) => {
            if (!word || (index > 0 && LOWER_WORDS.includes(word) && words[index - 1] !== '(')) {
                return word;
            }
            return word.charAt(0).toUpperCase() + word.slice(1);
        }).join('');
    }

    function rankItem(position, province) {
        const li = document.createElement('li');
        const rank = document.createElement('span');
        const name = document.createElement('span');
        const price = document.createElement('strong');
        rank.textContent = String(position);
        name.textContent = provinceName(province.provincia);
        price.textContent = `${province.media.toFixed(3)} €`;
        li.append(rank, name, price);
        return li;
    }

    function renderProvinceRanks(provinces, fuel) {
        const cheapList = document.getElementById('stats-province-cheap');
        const dearList = document.getElementById('stats-province-dear');
        const total = provinces.length;
        cheapList.textContent = '';
        dearList.textContent = '';
        provinces.slice(0, 5).forEach((province, index) => cheapList.append(rankItem(index + 1, province)));
        provinces.slice(-5).reverse().forEach((province, index) => dearList.append(rankItem(total - index, province)));
        const cheapest = provinces[0];
        const priciest = provinces[total - 1];
        setStatsKpi('stats-kpi-cheap', `${cheapest.media.toFixed(3)} €`, `${provinceName(cheapest.provincia)} · ${fuelLabel(fuel)}`);
        setStatsKpi('stats-kpi-dear', `${priciest.media.toFixed(3)} €`, `${provinceName(priciest.provincia)} · ${fuelLabel(fuel)}`);
        const toggle = document.getElementById('stats-province-all');
        if (toggle.getAttribute('aria-expanded') !== 'true') {
            toggle.textContent = `Ver las ${total} provincias`;
        }
    }

    function toggleProvinceChart() {
        const block = document.getElementById('stats-province-block');
        const toggle = document.getElementById('stats-province-all');
        const expanded = block.classList.toggle('is-expanded');
        toggle.setAttribute('aria-expanded', String(expanded));
        if (expanded) {
            toggle.textContent = 'Ocultar el gráfico de provincias';
        } else {
            toggle.textContent = 'Ver todas las provincias';
        }
        if (expanded && state.statsProvinceChart) {
            state.statsProvinceChart.resize();
        }
    }

    async function loadNationalHeadline() {
        const [gasoleoA, gasolina95] = await Promise.all([
            Api.nationalStats('gasoleo_a', daysAgoIso(14), todayIso()).catch(() => null),
            Api.nationalStats(HEADLINE_SECOND, daysAgoIso(14), todayIso()).catch(() => null),
        ]);
        if (gasoleoA) {
            state.nationalSeries.gasoleo_a = gasoleoA;
            if (gasoleoA.hoy) {
                el.nationalGasoleoA.textContent = `${gasoleoA.hoy.media.toFixed(3)} €`;
            } else {
                el.nationalGasoleoA.textContent = 'Sin datos';
            }
        }
        if (gasolina95) {
            state.nationalSeries[HEADLINE_SECOND] = gasolina95;
            if (gasolina95.hoy) {
                showPriceDate(gasolina95.hoy.fecha);
                el.nationalGasolina95.textContent = `${gasolina95.hoy.media.toFixed(3)} €`;
            } else {
                el.nationalGasolina95.textContent = 'Sin datos';
            }
        }
        renderNationalLine(gasoleoA, gasolina95);
        renderStatsNationalKpis();
    }

    async function toggleNationalDetail() {
        const isOpen = el.nationalToggle.getAttribute('aria-expanded') === 'true';
        el.nationalToggle.setAttribute('aria-expanded', String(!isOpen));
        el.nationalDetail.hidden = isOpen;
        if (isOpen) {
            return;
        }
        
        
        if (!state.nationalChart) {
            await renderNationalChart();
        }
    }

    async function renderNationalChart() {
        const fuel = el.filterFuel.value || 'gasoleo_a';
        let data = state.nationalSeries[fuel];
        if (!data) {
            data = await Api.nationalStats(fuel, daysAgoIso(14), todayIso()).catch(() => null);
        }
        if (!data || !data.serie.length || typeof Chart === 'undefined') {
            return;
        }
        if (state.nationalChart) {
            state.nationalChart.destroy();
            state.nationalChart = null;
        }
        state.nationalChart = new Chart(el.nationalChart, {
            type: 'line',
            data: {
                labels: data.serie.map((p) => p.fecha.slice(5)),
                datasets: [{
                    label: `Media nacional · ${fuelLabel(fuel)}`,
                    data: data.serie.map((p) => p.media),
                    borderColor: '#E8710A',
                    backgroundColor: 'rgba(232, 113, 10, 0.14)',
                    tension: 0.15,
                    fill: true,
                }],
            },
            options: {
                responsive: true,
                plugins: { legend: { display: false } },
                scales: { y: { ticks: { callback: (v) => v.toFixed(2) + ' €' } } },
            },
        });
        const last = data.serie[data.serie.length - 1];
        el.nationalNote.textContent = `Media de ${last.estaciones.toLocaleString(GPCountry.uiLocale)} gasolineras el ${last.fecha}. Datos: ${GPCountry.config.source}.`;
    }

    

    function currentFilters() {
        return {
            fuel: el.filterFuel.value,
            radius: el.filterRadius.value,
            sort: el.filterSort.value,
            open: el.filterOpen.value || undefined,
        };
    }

    function selectedText(select) {
        return select.options[select.selectedIndex].text;
    }

    function filterSummary() {
        const parts = [selectedText(el.filterFuel)];
        if (state.stationsMode !== 'cheapest') {
            parts.push(selectedText(el.filterRadius));
        }
        parts.push(selectedText(el.filterSort));
        if (el.filterOpen.value) {
            parts.push(selectedText(el.filterOpen));
        }
        return parts.join(' · ');
    }

    function placeSummary() {
        if (state.stationsMode === 'search') {
            return `«${state.stationsQuery}»`;
        }
        if (state.stationsMode === 'cheapest') {
            if (GPCountry.code === 'es') {
                return 'Las más baratas de la península y Baleares';
            }
            return 'Las más baratas de España';
        }
        return 'Cerca de ti';
    }

    function flashStatus() {
        el.stationsStatus.classList.remove('is-flash');
        void el.stationsStatus.offsetWidth;
        el.stationsStatus.classList.add('is-flash');
    }

    function setStationsStatus(kind) {
        const loading = kind === 'loading';
        el.stationsProgress.hidden = !loading;
        el.stationsStatus.classList.toggle('is-loading', loading);
        el.stationsSearchBtn.disabled = loading;
        if (loading) {
            el.stationsSearchBtn.textContent = 'Buscando…';
        } else {
            el.stationsSearchBtn.textContent = 'Buscar gasolineras';
            if (isDesktop()) {
                el.stationsSearchBtn.textContent = 'Buscar';
            }
        }
        el.stationsList.classList.toggle('is-loading', loading);
        if (loading) {
            el.stationsStatus.textContent = `Buscando gasolineras… ${filterSummary()}`;
            return;
        }
        if (kind === 'needs-location') {
            el.stationsStatus.textContent = 'Activa tu ubicación, o escribe un municipio y pulsa buscar, para ver gasolineras.';
        } else if (kind === 'error') {
            el.stationsStatus.textContent = 'No se pudo actualizar la lista. Inténtalo de nuevo.';
        } else if (state.stationsTotal === 0) {
            el.stationsStatus.textContent = `${placeSummary()}: no hay gasolineras con estos filtros. Prueba con más kilómetros u otro carburante.`;
        } else {
            el.stationsStatus.textContent = `${placeSummary()}: ${state.stationsTotal.toLocaleString(GPCountry.uiLocale)} gasolineras · ${filterSummary()}`;
            if (state.stationsMode === 'cheapest') {
                el.stationsStatus.textContent += GPCountry.tr('. Activa tu ubicación para ver las de tu zona.');
            }
        }
        flashStatus();
    }

    async function loadNearby() {
        if (state.userLat === null || state.userLon === null) {
            showSearchPrompt();
            return;
        }
        state.stationsMode = 'nearby';
        el.backToNearby.hidden = true;
        await loadStationsPage(1);
    }

    async function backToNearby() {
        el.searchInput.value = '';
        el.stationsGeocodedNote.hidden = true;
        el.stationsAlsoNote.hidden = true;
        if (state.userLat === null) {
            showSearchPrompt();
            return;
        }
        await loadNearby();
    }

    async function performSearch(query) {
        // El centro de un lugar elegido solo vale mientras el texto siga siendo ese lugar
        if (state.placeCenter && state.placeCenter.query !== query) {
            state.placeCenter = null;
        }
        if (query.trim().length < 2) {
            showSearchPrompt();
            return;
        }
        state.stationsMode = 'search';
        state.stationsQuery = query;
        el.backToNearby.hidden = state.userLat === null;
        await loadStationsPage(1);
    }

    

    function hideSearchSuggestions() {
        el.searchSuggestions.hidden = true;
        el.searchSuggestions.innerHTML = '';
    }

    async function fetchSearchSuggestions(query) {
        let stationPlaces = [];
        let knownPlaces = [];
        try {
            [stationPlaces, knownPlaces] = await Promise.all([
                Api.suggestPlaces(query).then((data) => data.places, () => []),
                findPlaces(query, 8, false).catch(() => []),
            ]);
        } catch (e) {
            return;
        }
        if (el.searchInput.value.trim() !== query) {
            return;
        }
        renderSearchSuggestions(GPPlacesCore.mergeSuggestions(stationPlaces, knownPlaces, 8));
    }

    function renderSearchSuggestions(places) {
        el.searchSuggestions.innerHTML = '';
        if (!places.length) {
            hideSearchSuggestions();
            return;
        }
        for (const place of places) {
            const li = document.createElement('li');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.innerHTML = `${escapeHtml(place.label)}<small>${escapeHtml(place.sublabel)}</small>`;
            btn.addEventListener('click', () => {
                // Elegir una sugerencia solo rellena el buscador: la búsqueda empieza al pulsar «Buscar»,
                // para poder ajustar antes los filtros
                el.searchInput.value = place.label;
                hideSearchSuggestions();
                // Un lugar de la lista de ciudades llega con sus coordenadas: la búsqueda usará esas coordenadas
                if (place.lat !== undefined) {
                    state.placeCenter = { lat: place.lat, lon: place.lon, query: place.label };
                } else {
                    state.placeCenter = null;
                }
                el.searchInput.blur();
            });
            li.appendChild(btn);
            el.searchSuggestions.appendChild(li);
        }
        el.searchSuggestions.hidden = false;
    }

    
    
    
    
    
    
    function stationsRequestKey(pageNumber) {
        return JSON.stringify([state.stationsMode, state.stationsQuery, state.userLat, state.userLon, state.placeCenter, currentFilters(), pageNumber]);
    }

    // Cerca de la frontera: si hay un país vecino a 25 km como máximo, sus gasolineras se mezclan con las tuyas.
    // Lejos de la frontera sale la lista de siempre. Si falla la consulta al vecino, se ignora.
    const noNeighbor = {};
    state.listMixed = false;

    function neighborMissKey(neighbor, filters, center) {
        return [neighbor, filters.fuel, Math.round(center.lat * 10), Math.round(center.lon * 10)].join('|');
    }

    // El centro es tu posición o, al buscar un lugar sin gasolineras, el propio lugar
    async function nearbyWithNeighbors(filters, page, center, radius) {
        const ownParams = { lat: center.lat, lon: center.lon, ...filters, radius };
        const neighbors = GPBorderCore.neighborsNear(window.GP_COUNTRIES, GPCountry.config.neighbors || [], center.lat, center.lon)
            .filter((neighbor) => !(noNeighbor[neighborMissKey(neighbor, filters, center)] >= Number(radius)));
        if (neighbors.length === 0) {
            state.listMixed = false;
            return Api.near({ ...ownParams, ...page });
        }
        const want = page.offset + page.limit;
        const ownRequest = Api.near({ ...ownParams, offset: 0, limit: want });
        const otherRequests = neighbors.map(async (neighbor) => {
            try {
                const data = await Api.nearCountry(neighbor, { ...ownParams, limit: want });
                if (data.total === 0) {
                    noNeighbor[neighborMissKey(neighbor, filters, center)] = Number(radius);
                }
                return data;
            } catch (e) {
                return null;
            }
        });
        const own = await ownRequest;
        const others = (await Promise.all(otherRequests)).filter((data) => data !== null && data.total > 0);
        state.listMixed = others.length > 0;
        if (others.length === 0) {
            return { ...own, stations: own.stations.slice(page.offset, want) };
        }
        const merged = GPBorderCore.mergeNearby({ own, others, fuel: filters.fuel, sort: filters.sort, offset: page.offset, limit: page.limit });
        return { ...own, stations: merged.stations, total: merged.total };
    }

    // Lugares (ciudades y pueblos de GeoNames, data/places-<país>.json): se encuentran aunque no tengan gasolineras
    const PLACE_RADIUS_KM = 20;
    const placeIndexes = {};

    function loadPlaceIndex(code) {
        if (!placeIndexes[code]) {
            placeIndexes[code] = fetch(GPNative.apiBase() + '/data/places-' + code + '.json')
                .then((response) => {
                    if (!response.ok) {
                        throw new Error('places');
                    }
                    return response.json();
                })
                .then((rows) => GPPlacesCore.buildIndex(rows))
                .catch(() => {
                    delete placeIndexes[code];
                    return null;
                });
        }
        return placeIndexes[code];
    }

    // Primero tu país; si casi no hay coincidencias, también los vecinos (escribir «Irun» en Francia)
    async function findPlaces(query, limit, onlyExact) {
        const codes = [GPCountry.code];
        let found = [];
        for (let i = 0; i < codes.length; i++) {
            const code = codes[i];
            const index = await loadPlaceIndex(code);
            if (index !== null) {
                let hits = [];
                if (onlyExact) {
                    const hit = GPPlacesCore.exact(index, query);
                    if (hit !== null) {
                        hits = [hit];
                    }
                } else {
                    hits = GPPlacesCore.search(index, query, limit);
                }
                if (code !== GPCountry.code) {
                    hits = hits.map((place) => ({ ...place, sublabel: `${place.sublabel}, ${GPCountry.countryName(code)}` }));
                }
                found = found.concat(hits);
            }
            if (i === 0 && found.length < 3) {
                codes.push(...(GPCountry.config.neighbors || []));
            }
        }
        return found.slice(0, limit);
    }

    // Búsqueda por nombre. Si no hay gasolineras con ese nombre y es un lugar conocido, se enseñan las de alrededor
    async function searchOrPlace(filters, page) {
        if (!state.placeCenter) {
            const data = await Api.search({ q: state.stationsQuery, lat: state.userLat, lon: state.userLon, ...filters, ...page });
            if (!data.geocodedFrom && data.total > 0) {
                return data;
            }
            const [hit] = await findPlaces(state.stationsQuery, 1, true);
            if (!hit) {
                return data;
            }
            state.placeCenter = { lat: hit.lat, lon: hit.lon, query: state.stationsQuery };
        }
        // Como mínimo 20 km alrededor del lugar; si eliges un radio mayor, el que elijas
        const radius = Math.max(PLACE_RADIUS_KM, Number(filters.radius));
        const data = await nearbyWithNeighbors(filters, page, state.placeCenter, radius);
        return { ...data, geocodedFrom: state.stationsQuery, geocodedKm: radius };
    }

    // «¿Querías decir…?»: al escribir el nombre exacto de un municipio (Irun) salen primero sus gasolineras, y los municipios
    // que solo lo contienen (Pamplona/Iruña) se ofrecen aquí. Solo en la primera página.
    function renderAlsoMatches(matches, pageNumber) {
        const note = el.stationsAlsoNote;
        note.textContent = '';
        if (!Array.isArray(matches) || matches.length === 0 || pageNumber > 1) {
            note.hidden = true;
            return;
        }
        const label = document.createElement('span');
        label.textContent = '¿Querías decir:';
        note.appendChild(label);
        matches.forEach((match) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'pill';
            button.textContent = match.municipio;
            button.addEventListener('click', () => {
                el.searchInput.value = match.municipio;
                performSearch(match.municipio);
            });
            note.appendChild(button);
        });
        note.hidden = false;
    }

    async function loadStationsPage(pageNumber) {
        const requestKey = stationsRequestKey(pageNumber);
        if (state.stationsLoading) {
            if (requestKey !== state.stationsLoadingKey) {
                state.stationsPendingPage = pageNumber;
            }
            return;
        }
        state.stationsLoading = true;
        state.stationsLoadingKey = requestKey;
        state.stationsPendingPage = null;
        updatePaginationControls();
        setStationsStatus('loading');

        const filters = currentFilters();
        const page = { offset: (pageNumber - 1) * PAGE_SIZE, limit: PAGE_SIZE };
        let data;
        try {
            if (state.stationsMode === 'search') {
                data = await searchOrPlace(filters, page);
            } else if (state.stationsMode === 'cheapest') {
                data = await OfflineEngine.cheapest({ ...filters, ...page });
            } else {
                data = await nearbyWithNeighbors(filters, page, { lat: state.userLat, lon: state.userLon }, filters.radius);
            }
        } catch (e) {
            state.stationsLoading = false;
            updatePaginationControls();
            setStationsStatus('error');
            showToast('No se pudieron cargar las gasolineras: ' + e.message);
            return;
        }

        state.currentStations = data.stations || [];
        state.stationsPage = pageNumber;
        state.stationsTotal = data.total || 0;
        state.stationsLoading = false;

        if (data.geocodedFrom) {
            el.stationsGeocodedNote.textContent = `${data.geocodedFrom} no tiene gasolineras propias registradas: se muestran las de alrededor (hasta ${data.geocodedKm || PLACE_RADIUS_KM} km).`;
            el.stationsGeocodedNote.hidden = false;
        } else {
            el.stationsGeocodedNote.hidden = true;
            el.stationsAlsoNote.hidden = true;
        }
        renderAlsoMatches(data.alsoMatches, pageNumber);
        if (el.supportNote) {
            el.supportNote.hidden = !(state.currentStations.length > 0);
        }

        renderList(state.currentStations);
        updatePaginationControls();
        setStationsStatus('done');
        if (state.currentView === 'list') {
            refreshMapMarkers();
        }

        if (state.stationsPendingPage !== null) {
            const nextPage = state.stationsPendingPage;
            state.stationsPendingPage = null;
            loadStationsPage(nextPage);
        }
    }

    function updatePaginationControls() {
        const totalPages = Math.max(1, Math.ceil(state.stationsTotal / PAGE_SIZE));
        el.paginationNav.hidden = state.stationsTotal <= PAGE_SIZE;
        el.paginationPrev.disabled = state.stationsLoading || state.stationsPage <= 1;
        el.paginationNext.disabled = state.stationsLoading || state.stationsPage >= totalPages;
        if (state.stationsLoading) {
            el.paginationStatus.textContent = 'Cargando…';
        } else {
            el.paginationStatus.textContent = `Página ${state.stationsPage} de ${totalPages}`;
            if (isDesktop() && state.stationsTotal > 0) {
                const first = (state.stationsPage - 1) * PAGE_SIZE + 1;
                const last = Math.min(state.stationsPage * PAGE_SIZE, state.stationsTotal);
                el.paginationStatus.textContent = `${first}–${last} de ${state.stationsTotal.toLocaleString(GPCountry.uiLocale)}`;
            }
        }
    }

    function fuelPriceLabel(station, fuelSlug) {
        const price = station.precios[fuelSlug];
        if (price === undefined) {
            return null;
        }
        let trend = null;
        if (station.tendencias) {
            trend = station.tendencias[fuelSlug];
        }
        let symbol = '';
        if (trend && TREND_SYMBOL[trend]) {
            symbol = TREND_SYMBOL[trend];
        }
        let label = priceText(price, fuelSlug);
        if (symbol) {
            label += ' ' + symbol;
        }
        return label;
    }

    function readMapHidden() {
        try {
            return localStorage.getItem('gp_map_hidden') === '1';
        } catch (e) {
            return false;
        }
    }

    function applyMapVisibility() {
        el.viewMap.classList.toggle('is-map-hidden', state.mapHidden);
        el.mapToggle.setAttribute('aria-pressed', String(state.mapHidden));
        if (state.mapHidden) {
            el.mapToggle.textContent = 'Mostrar mapa';
            return;
        }
        el.mapToggle.textContent = 'Ocultar mapa';
        if (state.currentView === 'list') {
            refreshMapMarkers();
        }
    }

    function toggleMap() {
        state.mapHidden = !state.mapHidden;
        let stored = '0';
        if (state.mapHidden) {
            stored = '1';
        }
        try {
            localStorage.setItem('gp_map_hidden', stored);
        } catch (e) {
        }
        applyMapVisibility();
    }

    function markSelectedCard() {
        for (const card of el.stationsList.children) {
            card.classList.toggle('is-selected', card.dataset.ideess === state.selectedId);
        }
    }

    function resetSelection() {
        state.selectedId = null;
        el.mapShowAll.hidden = true;
        if (state.selectedLayer) {
            state.selectedLayer.clearLayers();
        }
        if (state.map && state.markerLayer && !state.map.hasLayer(state.markerLayer)) {
            state.map.addLayer(state.markerLayer);
        }
        markSelectedCard();
    }

    function clearSelection() {
        if (state.selectedId === null) {
            return;
        }
        if (isDesktop() && el.stationModal.open) {
            el.stationModal.close();
        }
        resetSelection();
        loadBboxForMap();
    }

    function selectStation(station) {
        const key = GPBorderCore.rowKey(station, GPCountry.code);
        if (state.selectedId === key) {
            clearSelection();
            return;
        }
        ensureMap();
        state.selectedId = key;
        markSelectedCard();
        if (!state.selectedLayer) {
            state.selectedLayer = L.layerGroup().addTo(state.map);
        }
        state.selectedLayer.clearLayers();
        state.map.removeLayer(state.markerLayer);
        const marker = L.circleMarker([station.lat, station.lon], {
            radius: 11,
            color: '#0B0D0A',
            fillColor: GPNative.accentColor(),
            fillOpacity: 1,
            weight: 3,
        });
        bindStationPopup(marker, station, fuelPriceLabel(station, el.filterFuel.value) || 'Sin dato');
        marker.addTo(state.selectedLayer);
        state.map.flyTo([station.lat, station.lon], 16);
        if (isDesktop()) {
            openStationModal(station.ideess, station.pais);
        } else {
            marker.openPopup();
        }
        el.mapShowAll.hidden = false;
    }

    function bindStationPopup(marker, station, priceLabel) {
        let open24hText = '';
        if (station.is24h) {
            open24hText = ' · 24h';
        }
        marker.bindPopup(`
            <strong>${escapeHtml(station.rotulo)}</strong><br>
            ${priceLabel}${open24hText}<br>
            <button class="popup-view-btn" data-ideess="${station.ideess}">Ver ficha</button>
        `);
        marker.on('popupopen', (e) => {
            const btn = e.popup.getElement().querySelector('.popup-view-btn');
            if (btn) {
                btn.addEventListener('click', () => openStationModal(station.ideess, station.pais));
            }
        });
    }

    function renderList(stations) {
        resetSelection();
        el.stationsList.innerHTML = '';
        el.stationsEmpty.textContent = 'No hay gasolineras que coincidan con la búsqueda.';
        el.stationsEmpty.hidden = stations.length > 0;
        if (stations.length === 0 && state.userLat !== null) {
            el.stationsEmpty.textContent = `No hay gasolineras a ${el.filterRadius.value} km de ti. Prueba con más radio o escribe otra ubicación en el buscador.`;
        }

        const filterFuel = el.filterFuel.value;
        el.stationsHeadPrimary.textContent = GPCountry.fuelShort(filterFuel);
        for (const station of stations) {
            const li = document.createElement('li');
            li.className = 'station-card';

            let distance = '';
            if (station.distanciaKm !== null) {
                distance = `${station.distanciaKm} km`;
            }
            let badge24hHtml = '';
            if (station.is24h) {
                badge24hHtml = '<span class="badge badge--24h">24h</span>';
            }
            let distanceHtml = '';
            if (distance) {
                distanceHtml = `<span class="station-card__distance">${distance}</span>`;
            }
            // En la lista mezclada de la frontera, cada fila dice de qué país es
            const foreign = Boolean(station.pais) && station.pais !== GPCountry.code;
            let countryHtml = '';
            if (state.listMixed) {
                countryHtml = `<span class="station-card__country">${escapeHtml(GPCountry.countryName(station.pais || GPCountry.code))}</span>`;
            }
            let actionsHtml = `
                    <button type="button" class="row-action" data-action="favorite" aria-pressed="false" aria-label="Añadir a favoritas">${HEART_ICON}</button>
                    <button type="button" class="row-action" data-action="compare" aria-pressed="false" aria-label="Añadir a comparar">${COMPARE_ICON}</button>`;
            if (foreign) {
                actionsHtml = '';
            }
            // La ficha enseña solo el carburante elegido; el resto de precios están en la ficha completa.
            let pricesHtml = '';
            const text = fuelPriceLabel(station, filterFuel);
            if (text) {
                pricesHtml = `<span class="price is-primary"><span class="price__label">${escapeHtml(GPCountry.fuelShort(filterFuel))}: </span>${text}</span>`;
            } else {
                pricesHtml = '<span class="price is-primary price--empty">—</span>';
            }

            li.innerHTML = `
                <div class="station-card__main">
                    <strong>${escapeHtml(station.rotulo)}</strong>
                    ${badge24hHtml}
                    <span class="station-card__address">${escapeHtml(station.direccion)}, ${escapeHtml(station.municipio)}</span>
                    ${distanceHtml}
                    ${countryHtml}
                </div>
                <div class="station-card__prices">
                    ${pricesHtml}
                </div>
                <div class="station-card__actions">${actionsHtml}
                </div>
                <button type="button" class="station-card__open pill">Ver ficha</button>
            `;
            if (!foreign) {
                li.querySelector('[data-action="favorite"]').addEventListener('click', (event) => {
                    event.stopPropagation();
                    toggleRowFavorite(station);
                });
                li.querySelector('[data-action="compare"]').addEventListener('click', (event) => {
                    event.stopPropagation();
                    toggleRowCompare(station);
                });
            }
            li.dataset.ideess = GPBorderCore.rowKey(station, GPCountry.code);
            li.addEventListener('click', () => selectStation(station));
            li.querySelector('.station-card__open').addEventListener('click', (event) => {
                event.stopPropagation();
                openStationModal(station.ideess, station.pais);
            });
            el.stationsList.appendChild(li);
        }
        syncRowActions();
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text || '';
        return div.innerHTML;
    }

    function stationHeaderCell(d) {
        if (d) {
            return `<th><strong>${escapeHtml(d.rotulo)}</strong><small>${escapeHtml(d.direccion)}, ${escapeHtml(d.municipio)}</small></th>`;
        }
        return '<th>—</th>';
    }

    

    function ensureMap() {
        if (state.mapReady) {
            return;
        }
        let initialLat = GPCountry.config.center[0];
        let initialLon = GPCountry.config.center[1];
        let initialZoom = GPCountry.config.zoom;
        if (state.userLat !== null) {
            initialLat = state.userLat;
            initialLon = state.userLon;
            initialZoom = 13;
            state.mapCentered = true;
        }

        state.map = L.map(el.map).setView([initialLat, initialLon], initialZoom);
        GPMaps.addBaseLayers(state.map);

        state.markerLayer = L.markerClusterGroup({ chunkedLoading: true });
        if ('ResizeObserver' in window) {
            new ResizeObserver(() => state.map.invalidateSize()).observe(el.map);
        }
        state.map.addLayer(state.markerLayer);

        if (state.userLat !== null) {
            state.userMarker = L.circleMarker([state.userLat, state.userLon], {
                radius: 8,
                color: '#1D4E89',
                fillColor: '#4A90D9',
                fillOpacity: 1,
                weight: 2,
            }).addTo(state.map);
        }

        state.map.on('moveend', scheduleBboxLoad);
        state.mapReady = true;
    }

    function scheduleBboxLoad() {
        clearTimeout(state.bboxTimer);
        state.bboxTimer = setTimeout(loadBboxForMap, 300);
    }

    function priceColor(precio, min, max) {
        if (precio === null || min === max) {
            return '#8A8A8A';
        }
        const ratio = (precio - min) / (max - min);
        
        const hue = 120 - ratio * 120;
        return `hsl(${hue}, 70%, 42%)`;
    }

    async function loadBboxForMap() {
        if (!state.mapReady) {
            return;
        }
        if (state.bboxController) {
            state.bboxController.abort();
        }
        const controller = new AbortController();
        state.bboxController = controller;
        const bounds = state.map.getBounds();
        const filters = currentFilters();
        let data;
        try {
            data = await Api.bbox({
                north: bounds.getNorth(),
                south: bounds.getSouth(),
                east: bounds.getEast(),
                west: bounds.getWest(),
                fuel: filters.fuel,
                open: filters.open,
            }, controller.signal);
        } catch (e) {
            if (e.name !== 'AbortError') {
                showToast('No se pudieron cargar las gasolineras del mapa');
            }
            return;
        }
        if (state.bboxController !== controller) {
            return;
        }
        state.bboxController = null;
        renderMapStations(data.stations);
        if (data.truncated) {
            el.mapNote.textContent = `Se muestran ${data.stations.length.toLocaleString(GPCountry.uiLocale)} de ${data.total.toLocaleString(GPCountry.uiLocale)} gasolineras. Acerca el mapa para verlas todas.`;
            el.mapNote.hidden = false;
        } else {
            el.mapNote.hidden = true;
        }
    }

    function renderMapStations(stations) {
        state.markerLayer.clearLayers();
        const withPrice = stations.filter((s) => s.precio !== null);
        const prices = withPrice.map((s) => s.precio);
        let min = 0;
        let max = 0;
        if (prices.length) {
            min = Math.min(...prices);
            max = Math.max(...prices);
        }

        const markers = [];
        for (const station of stations) {
            const color = priceColor(station.precio, min, max);
            const marker = L.circleMarker([station.lat, station.lon], {
                radius: 7,
                color,
                fillColor: color,
                fillOpacity: 0.85,
                weight: 18,
                opacity: 0,
            });
            let popupPrice = 'Sin dato';
            if (station.precio !== null) {
                popupPrice = priceText(station.precio, el.filterFuel.value);
            }
            bindStationPopup(marker, station, popupPrice);
            markers.push(marker);
        }
        state.markerLayer.addLayers(markers);

        if (state.heatVisible) {
            renderHeatLayer(withPrice, min, max);
        }
    }

    function renderHeatLayer(stationsWithPrice, min, max) {
        if (state.heatLayer) {
            state.map.removeLayer(state.heatLayer);
            state.heatLayer = null;
        }
        if (!stationsWithPrice.length) {
            return;
        }
        const points = stationsWithPrice.map((s) => {
            
            let ratio = 0.5;
            if (max !== min) {
                ratio = 1 - (s.precio - min) / (max - min);
            }
            return [s.lat, s.lon, 0.3 + ratio * 0.7];
        });
        state.heatLayer = L.heatLayer(points, { radius: 30, blur: 20, maxZoom: 15 }).addTo(state.map);
    }

    function refreshMapMarkers() {
        if (state.mapHidden) {
            return;
        }
        ensureMap();
        state.map.invalidateSize();
        if (state.userLat !== null && !state.mapCentered) {
            state.mapCentered = true;
            state.map.setView([state.userLat, state.userLon], 13);
        }
        loadBboxForMap();
    }

    function toggleHeatmap() {
        state.heatVisible = !state.heatVisible;
        el.heatmapToggle.setAttribute('aria-pressed', String(state.heatVisible));
        if (state.heatVisible) {
            loadBboxForMap();
        } else if (state.heatLayer) {
            state.map.removeLayer(state.heatLayer);
            state.heatLayer = null;
        }
    }

    function locateOnMap() {
        if (state.userLat === null || state.userLon === null) {
            requestGeolocation();
            return;
        }
        ensureMap();
        state.map.setView([state.userLat, state.userLon], 14);
        if (state.userMarker) {
            state.map.removeLayer(state.userMarker);
        }
        state.userMarker = L.circleMarker([state.userLat, state.userLon], {
            radius: 8,
            color: '#1D4E89',
            fillColor: '#4A90D9',
            fillOpacity: 1,
            weight: 2,
        }).addTo(state.map);
    }

    const VIEWS = ['list', 'map', 'route', 'garage', 'stats', 'about'];

    const PRICE_VIEWS = ['list', 'map'];

    function visibleViews(view) {
        if (PRICE_VIEWS.includes(view)) {
            return PRICE_VIEWS;
        }
        return [view];
    }

    function switchView(view) {
        if (view === 'map' || !VIEWS.includes(view) || !document.getElementById('view-' + view)) {
            view = 'list';
        }
        state.currentView = view;
        document.documentElement.dataset.view = view;
        const shown = visibleViews(view);
        for (const name of VIEWS) {
            const section = document.getElementById('view-' + name);
            const button = document.getElementById('view-' + name + '-btn');
            if (section) {
                section.hidden = !shown.includes(name);
            }
            if (button) {
                button.setAttribute('aria-selected', String(name === view));
            }
        }
        document.dispatchEvent(new CustomEvent('gp:view', { detail: view }));
        if (shown.includes('map')) {
            refreshMapMarkers();
        }
        if (view === 'stats' && !state.statsNationalChart) {
            renderStatsNationalChart();
            renderStatsByFuelChart();
            renderStatsProvinceChart();
            renderStatsDistributionChart();
        }
    }

    

    const MONTH_LABELS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

    function periodLabel(periodo, group = state.statsGroup) {
        if (group === 'month') {
            const [year, month] = periodo.split('-');
            return `${MONTH_LABELS[Number(month) - 1]} ${year}`;
        }
        return periodo.slice(5);
    }

    function variationText(serie, valueKey, group = state.statsGroup) {
        if (serie.length < 2) {
            return 'Aún no hay suficiente histórico para calcular una variación.';
        }
        const first = serie[0][valueKey];
        const last = serie[serie.length - 1][valueKey];
        const diff = last - first;
        let pct = 0;
        if (first !== 0) {
            pct = (diff / first) * 100;
        }
        let sign = '';
        if (diff > 0) {
            sign = '+';
        }
        let periodWord = 'días';
        if (group === 'month') {
            periodWord = 'meses';
        }
        return `<strong>${sign}${pct.toFixed(1)}%</strong> (${sign}${diff.toFixed(3)} €) entre ${periodLabel(serie[0].fecha, group)} y ${periodLabel(serie[serie.length - 1].fecha, group)} · ${serie.length} ${periodWord} con dato.`;
    }

    function renderStatsNationalChart() {
        return GPSectionLoading.track('stats', renderStatsNationalChartNow());
    }

    async function renderStatsNationalChartNow() {
        const fuel = el.statsFuel.value;
        await loadStatsAvailability(fuel);
        let data;
        try {
            data = await Api.nationalStats(fuel, el.statsFrom.value, el.statsTo.value, state.statsGroup);
        } catch (e) {
            return;
        }
        updateStatsRangeNote(data.from, data.to);
        el.statsNationalVariation.innerHTML = variationText(data.serie, 'media');
        if (!data.serie.length || typeof Chart === 'undefined') {
            return;
        }
        if (state.statsNationalChart) {
            state.statsNationalChart.destroy();
            state.statsNationalChart = null;
        }
        fitChartCanvas(el.statsNationalChart, 300);
        state.statsNationalChart = new Chart(el.statsNationalChart, {
            type: 'line',
            data: {
                labels: data.serie.map((p) => periodLabel(p.fecha)),
                datasets: [{
                    label: `Media nacional · ${fuelLabel(fuel)}`,
                    data: data.serie.map((p) => p.media),
                    borderColor: '#E8710A',
                    backgroundColor: 'rgba(232, 113, 10, 0.14)',
                    tension: 0.15,
                    fill: true,
                }],
            },
            options: {
                responsive: true,
                plugins: { legend: { display: false } },
                scales: { y: { ticks: { callback: (v) => v.toFixed(2) + ' €' } } },
            },
        });
    }

    async function searchStatsStation(query) {
        el.statsStationResults.innerHTML = '';
        if (query.trim().length < 2) {
            return;
        }
        let sort = 'price';
        if (state.userLat !== null) {
            sort = 'distance';
        }
        let data;
        try {
            data = await Api.search({ q: query.trim(), lat: state.userLat, lon: state.userLon, sort: sort, limit: 8 });
        } catch (e) {
            return;
        }
        for (const station of data.stations) {
            const li = document.createElement('li');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.innerHTML = `${escapeHtml(station.rotulo)}<small>${escapeHtml(station.direccion)}, ${escapeHtml(station.municipio)}</small>`;
            btn.addEventListener('click', () => selectStatsStation(station.ideess, station.rotulo));
            li.appendChild(btn);
            el.statsStationResults.appendChild(li);
        }
    }

    function selectStatsStation(ideess, rotulo) {
        state.statsSelectedIdeess = ideess;
        el.statsStationResults.innerHTML = '';
        el.statsStationSearch.value = rotulo;
        el.statsStationDetail.hidden = false;
        el.statsStationName.textContent = rotulo;
        renderStatsStationChart();
    }

    function renderStatsStationChart() {
        return GPSectionLoading.track('stats', renderStatsStationChartNow());
    }

    async function renderStatsStationChartNow() {
        if (!state.statsSelectedIdeess) {
            return;
        }
        const fuel = el.statsFuel.value;
        let data;
        try {
            data = await Api.history(state.statsSelectedIdeess, fuel, el.statsFrom.value, el.statsTo.value, 'day');
        } catch (e) {
            showToast('No se pudo cargar el histórico de la gasolinera');
            return;
        }
        let retention = 10;
        if (data.retentionDays) {
            retention = data.retentionDays;
        }
        el.statsStationVariation.innerHTML = variationText(data.serie, 'precio', 'day')
            + `<br><small>El histórico por gasolinera guarda los últimos ${retention} días.</small>`;
        if (!data.serie.length || typeof Chart === 'undefined') {
            return;
        }
        if (state.statsStationChart) {
            state.statsStationChart.destroy();
            state.statsStationChart = null;
        }
        fitChartCanvas(el.statsStationChart, 260);
        state.statsStationChart = new Chart(el.statsStationChart, {
            type: 'line',
            data: {
                labels: data.serie.map((p) => periodLabel(p.fecha, 'day')),
                datasets: [{
                    label: fuelLabel(fuel),
                    data: data.serie.map((p) => p.precio),
                    borderColor: '#E8710A',
                    backgroundColor: 'rgba(232, 113, 10, 0.14)',
                    tension: 0.15,
                    fill: true,
                }],
            },
            options: {
                responsive: true,
                plugins: { legend: { display: false } },
                scales: { y: { ticks: { callback: (v) => v.toFixed(2) + ' €' } } },
            },
        });
    }

    function isoToEs(iso) {
        const [year, month, day] = iso.split('-');
        return `${day}/${month}/${year}`;
    }

    async function loadStatsAvailability(fuel) {
        if (state.statsAvailable) {
            return;
        }
        let data;
        try {
            data = await Api.nationalStats(fuel, '2000-01-01', todayIso(), 'day');
        } catch (e) {
            return;
        }
        if (!data.serie.length) {
            return;
        }
        state.statsAvailable = { from: data.from, to: data.to };
        el.statsFrom.min = data.from;
        el.statsTo.min = data.from;
        el.statsFrom.max = data.to;
        el.statsTo.max = data.to;
        if (el.statsFrom.value < data.from) {
            el.statsFrom.value = data.from;
        }
        if (el.statsTo.value > data.to) {
            el.statsTo.value = data.to;
        }
    }

    function updateStatsRangeNote(effectiveFrom, effectiveTo) {
        let note = '';
        if (state.statsAvailable) {
            note = `Hay datos de ${isoToEs(state.statsAvailable.from)} a ${isoToEs(state.statsAvailable.to)}. El histórico se amplía cada día.`;
        }
        if (effectiveFrom !== el.statsFrom.value || effectiveTo !== el.statsTo.value) {
            note += ` Rango ajustado a los datos disponibles: ${isoToEs(effectiveFrom)} a ${isoToEs(effectiveTo)}.`;
        }
        el.statsRangeNote.textContent = note.trim();
    }


    function renderStatsByFuelChart() {
        return GPSectionLoading.track('stats', renderStatsByFuelChartNow());
    }

    async function renderStatsByFuelChartNow() {
        let data;
        try {
            data = await Api.statsByFuel(el.statsFrom.value, el.statsTo.value, state.statsGroup);
        } catch (e) {
            return;
        }
        if (typeof Chart === 'undefined') {
            return;
        }
        const allPeriods = new Set();
        Object.values(data.series).forEach((serie) => serie.forEach((p) => allPeriods.add(p.fecha)));
        const labels = Array.from(allPeriods).sort();

        const datasets = Object.keys(data.series)
            .filter((slug) => data.series[slug].length > 0)
            .map((slug) => {
                const bySeriesFecha = {};
                data.series[slug].forEach((p) => { bySeriesFecha[p.fecha] = p.media; });
                return {
                    label: fuelLabel(slug),
                    data: labels.map((fecha) => {
                        if (fecha in bySeriesFecha) {
                            return bySeriesFecha[fecha];
                        }
                        return null;
                    }),
                    borderColor: GPCountry.fuelColor(slug),
                    backgroundColor: 'transparent',
                    tension: 0.15,
                    spanGaps: true,
                };
            });

        if (state.statsByFuelChart) {
            state.statsByFuelChart.destroy();
            state.statsByFuelChart = null;
        }
        fitChartCanvas(el.statsByFuelChart, 320);
        state.statsByFuelChart = new Chart(el.statsByFuelChart, {
            type: 'line',
            data: { labels: labels.map(periodLabel), datasets },
            options: {
                responsive: true,
                plugins: { legend: { display: true, position: 'bottom', labels: { boxWidth: 12, font: { size: 12 } } } },
                scales: { y: { ticks: { callback: (v) => v.toFixed(2) + ' €' } } },
            },
        });
    }

    function renderStatsProvinceChart() {
        return GPSectionLoading.track('stats', renderStatsProvinceChartNow());
    }

    async function renderStatsProvinceChartNow() {
        const fuel = el.statsFuel.value;
        let data;
        try {
            data = await Api.statsByProvince(fuel);
        } catch (e) {
            return;
        }
        if (!data.provincias.length) {
            return;
        }
        renderProvinceRanks(data.provincias, fuel);
        if (typeof Chart === 'undefined') {
            return;
        }
        if (state.statsProvinceChart) {
            state.statsProvinceChart.destroy();
            state.statsProvinceChart = null;
        }
        el.statsProvinceChartWrap.style.height = (data.provincias.length * 18) + 'px';
        const cheapest = data.provincias[0];
        const priciest = data.provincias[data.provincias.length - 1];
        state.statsProvinceChart = new Chart(el.statsProvinceChart, {
            type: 'bar',
            data: {
                labels: data.provincias.map((p) => p.provincia),
                datasets: [{
                    label: `Media hoy · ${fuelLabel(fuel)}`,
                    data: data.provincias.map((p) => p.media),
                    backgroundColor: data.provincias.map((p) => {
                        if (p.provincia === cheapest.provincia) {
                            return '#5B8C5A';
                        }
                        if (p.provincia === priciest.provincia) {
                            return '#B3261E';
                        }
                        return '#E8710A';
                    }),
                }],
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { ticks: { callback: (v) => v.toFixed(2) + ' €' } },
                    y: { ticks: { autoSkip: false, font: { size: 11 } } },
                },
            },
        });
    }

    function renderStatsDistributionChart() {
        return GPSectionLoading.track('stats', renderStatsDistributionChartNow());
    }

    async function renderStatsDistributionChartNow() {
        const fuel = el.statsFuel.value;
        let data;
        try {
            data = await Api.priceDistribution(fuel);
        } catch (e) {
            return;
        }
        if (!data.buckets.length || typeof Chart === 'undefined') {
            return;
        }
        const total = data.buckets.reduce((sum, b) => sum + b.estaciones, 0);
        el.statsDistributionNote.textContent = `${total.toLocaleString(GPCountry.uiLocale)} gasolineras con precio de ${fuelLabel(fuel)} hoy.`;
        if (state.statsDistributionChart) {
            state.statsDistributionChart.destroy();
            state.statsDistributionChart = null;
        }
        fitChartCanvas(el.statsDistributionChart, 280);
        state.statsDistributionChart = new Chart(el.statsDistributionChart, {
            type: 'bar',
            data: {
                labels: data.buckets.map((b) => `${b.desde.toFixed(2)}-${b.hasta.toFixed(2)}`),
                datasets: [{
                    label: 'Gasolineras',
                    data: data.buckets.map((b) => b.estaciones),
                    backgroundColor: '#E8710A',
                }],
            },
            options: {
                responsive: true,
                plugins: { legend: { display: false } },
                scales: { x: { title: { display: true, text: '€/' + AlertsStore.unitFor(fuel), font: { size: 12 } } } },
            },
        });
    }

    function setStatsGroup(group) {
        state.statsGroup = group;
        el.statsGroupToggle.querySelectorAll('button').forEach((btn) => {
            btn.setAttribute('aria-pressed', String(btn.dataset.group === group));
        });
        renderStatsNationalChart();
        renderStatsByFuelChart();
        if (state.statsSelectedIdeess) {
            renderStatsStationChart();
        }
    }

    

    const statusHome = { parent: el.stationsStatus.parentNode, next: el.stationsStatus.nextSibling };

    function placeStationsStatus() {
        if (isDesktop()) {
            if (el.stationsStatus.parentNode !== el.viewList) {
                el.viewList.prepend(el.stationsStatus);
            }
        } else if (el.stationsStatus.parentNode !== statusHome.parent) {
            statusHome.parent.insertBefore(el.stationsStatus, statusHome.next);
        }
    }

    function placeStationModal() {
        let target = document.body;
        if (isDesktop()) {
            target = el.viewMap;
        }
        if (el.stationModal.parentNode === target) {
            return;
        }
        if (el.stationModal.open) {
            el.stationModal.close();
        }
        target.appendChild(el.stationModal);
    }

    function renderWeekHours(raw) {
        const lines = GPCountry.weeklyHours(raw);
        el.modalHorarioWeek.innerHTML = '';
        el.modalHorarioWeek.hidden = lines.length === 0;
        for (const line of lines) {
            const item = document.createElement('li');
            const day = document.createElement('span');
            day.textContent = line.label;
            const hours = document.createElement('strong');
            hours.textContent = line.value;
            item.append(day, hours);
            el.modalHorarioWeek.appendChild(item);
        }
    }

    async function openStationModal(ideess, country) {
        if (state.modalLoadingId === String(ideess)) {
            return;
        }
        state.modalLoadingId = String(ideess);
        state.modalCountry = GPCountry.code;
        if (country) {
            state.modalCountry = country;
        }
        const wasOpen = el.stationModal.open;
        let station;
        try {
            station = await GPSectionLoading.track('modal', Api.station(ideess, state.modalCountry));
        } catch (e) {
            state.modalLoadingId = '';
            showToast('No se pudo abrir la gasolinera: ' + e.message);
            return;
        }

        el.modalRotulo.textContent = station.rotulo;
        el.modalDireccion.textContent = station.direccion;
        let localidadPrefix = '';
        if (station.localidad) {
            localidadPrefix = station.localidad + ', ';
        }
        el.modalMunicipio.textContent = `${localidadPrefix}${station.municipio} (${station.provincia})`;
        // Lo que pinta el servidor solo para la gasolinera de la dirección (el municipio del título, la frase, la fecha de
        // los precios y los enlaces a otras del municipio); con otra del listado, o de otro país con el mismo id, fuera.
        for (const own of [el.modalTitleTown, el.modalInsight, el.modalUpdated, el.modalNearby]) {
            own.hidden = own.textContent.trim() === '' || own.dataset.ideess !== String(ideess) || state.modalCountry !== el.stationModal.dataset.country;
        }
        el.modalHorario.textContent = station.horario.texto;
        renderWeekHours(station.horario.raw);

        el.modalFuels.innerHTML = '';
        const fuelSlugs = Object.keys(station.combustibles);
        let defaultFuel = fuelSlugs[0];
        if (fuelSlugs.includes('gasoleo_a')) {
            defaultFuel = 'gasoleo_a';
        }
        for (const slug of fuelSlugs) {
            const info = station.combustibles[slug];
            const li = document.createElement('li');
            let symbol = '';
            if (info.tendencia && TREND_SYMBOL[info.tendencia]) {
                symbol = TREND_SYMBOL[info.tendencia];
            }
            li.innerHTML = `<span>${escapeHtml(fuelLabel(slug))}</span><span>${priceText(info.precio, slug)} ${symbol}</span>`;
            el.modalFuels.appendChild(li);
        }

        el.modalDirections.href = `https://www.google.com/maps/dir/?api=1&destination=${station.lat},${station.lon}`;

        el.modalFavoriteToggle.hidden = state.modalCountry !== GPCountry.code;
        el.modalFavoriteToggle.setAttribute('aria-pressed', String(isFavorite(ideess)));
        el.modalFavoriteToggle.setAttribute('aria-label', favoriteToggleLabel(ideess));
        el.modalFavoriteToggle.onclick = () => {
            if (isFavorite(ideess)) {
                removeFromFavorites(ideess);
                el.modalFavoriteToggle.setAttribute('aria-pressed', 'false');
                el.modalFavoriteToggle.setAttribute('aria-label', favoriteToggleLabel(ideess));
            } else {
                addToFavorites(ideess, station.rotulo, station.direccion, station.municipio);
                el.modalFavoriteToggle.setAttribute('aria-pressed', 'true');
                el.modalFavoriteToggle.setAttribute('aria-label', favoriteToggleLabel(ideess));
                showToast(`${station.rotulo} añadida a favoritas`);
                if (!isDesktop()) {
                    setTimeout(() => el.stationModal.close(), 900);
                }
            }
        };

        el.modalRefuel.onclick = () => {
            el.stationModal.close();
            document.dispatchEvent(new CustomEvent('gp:refuel-here', { detail: station }));
        };

        el.modalCompareToggle.textContent = compareToggleLabel(ideess);
        el.modalCompareToggle.onclick = () => {
            if (isInCompareList(ideess)) {
                removeFromCompare(ideess);
                el.modalCompareToggle.textContent = compareToggleLabel(ideess);
            } else {
                addToCompare(ideess, station.rotulo, station.direccion);
                el.modalCompareToggle.textContent = compareToggleLabel(ideess);
                showToast(`${station.rotulo} añadida a comparar`);
                if (!isDesktop()) {
                    setTimeout(() => el.stationModal.close(), 900);
                }
            }
        };

        await GPSectionLoading.track('modal', Promise.all([
            Promise.resolve(loadZoneComparison(ideess, defaultFuel)).catch(() => {}),
            Promise.resolve(loadHistoryChart(ideess, defaultFuel)).catch(() => {}),
        ]));
        state.modalLoadingId = '';
        // Ya estaba abierta (la que llega pintada del servidor, o otra) y se ha cerrado mientras cargaba: no se reabre.
        if (wasOpen && !el.stationModal.open) {
            return;
        }

        if (isDesktop()) {
            if (state.currentView !== 'list') {
                switchView('list');
            }
            placeStationModal();
            if (!el.stationModal.open) {
                el.stationModal.show();
            }
        } else if (!el.stationModal.open) {
            el.stationModal.showModal();
        }
        state.modalStation = station;

        const stationUrl = GPCountry.stationPath(ideess, state.modalCountry);
        if (isDesktop() && history.state && history.state.modal) {
            history.replaceState({ modal: ideess }, '', stationUrl);
        } else if (window.location.pathname.replace(/\/$/, '') !== stationUrl) {
            history.pushState({ modal: ideess }, '', stationUrl);
        } else if (!history.state || !history.state.modal) {
            history.replaceState({ modal: ideess }, '', window.location.href);
        }
    }

    async function loadZoneComparison(ideess, fuel) {
        el.modalZoneComparison.textContent = '';
        let data;
        try {
            data = await Api.zoneComparison(ideess, fuel, state.modalCountry);
        } catch (e) {
            return;
        }
        const diff = data.precioPropio - data.mediaZona;
        let diffText;
        if (diff <= 0) {
            diffText = `${Math.abs(diff).toFixed(3)} € por debajo de la media`;
        } else {
            diffText = `${diff.toFixed(3)} € por encima de la media`;
        }
        el.modalZoneComparison.textContent = `Media de la zona (${data.estacionesEnMedia} gasolineras): ${data.mediaZona.toFixed(3)} € · ${diffText}`;
    }

    async function loadHistoryChart(ideess, fuel) {
        let data;
        try {
            data = await Api.history(ideess, fuel, daysAgoIso(14), todayIso(), 'day', state.modalCountry);
        } catch (e) {
            return;
        }
        if (state.chart) {
            state.chart.destroy();
            state.chart = null;
        }
        if (!data.serie.length || typeof Chart === 'undefined') {
            return;
        }
        fitChartCanvas(el.modalChart, 200);
        state.chart = new Chart(el.modalChart, {
            type: 'line',
            data: {
                labels: data.serie.map((p) => p.fecha.slice(5)),
                datasets: [{
                    label: fuelLabel(fuel),
                    data: data.serie.map((p) => p.precio),
                    borderColor: '#E8710A',
                    backgroundColor: 'rgba(232, 113, 10, 0.14)',
                    tension: 0.15,
                    fill: true,
                }],
            },
            options: {
                responsive: true,
                plugins: { legend: { display: false } },
                scales: { y: { ticks: { callback: (v) => v.toFixed(2) + ' €' } } },
            },
        });
    }

    

    function openComparePanel() {
        renderComparePanel();
        el.comparePanel.showModal();
    }

    async function renderComparePanel() {
        el.compareEmpty.hidden = state.compareList.length > 0;
        el.compareTable.innerHTML = '';
        if (!state.compareList.length) {
            return;
        }

        const details = await Promise.all(
            state.compareList.map((entry) => Api.station(entry.ideess).catch(() => null))
        );

        const table = document.createElement('table');
        const headRow = document.createElement('tr');
        headRow.innerHTML = '<th>Carburante</th>' + details.map(stationHeaderCell).join('');
        table.appendChild(headRow);

        const allFuelSlugs = new Set();
        details.forEach((d) => {
            if (d) Object.keys(d.combustibles).forEach((slug) => allFuelSlugs.add(slug));
        });

        for (const slug of allFuelSlugs) {
            const row = document.createElement('tr');
            let cells = `<td>${escapeHtml(fuelLabel(slug))}</td>`;
            const values = details.map((d) => d && d.combustibles[slug] && d.combustibles[slug].precio).filter((v) => typeof v === 'number');
            const lowest = Math.min(...values);
            for (const d of details) {
                const info = d && d.combustibles[slug];
                let cellText = '—';
                let cellClass = '';
                if (info) {
                    cellText = priceText(info.precio, slug);
                    if (values.length > 1 && info.precio === lowest) {
                        cellClass = ' class="is-best"';
                    }
                }
                cells += `<td${cellClass}>${cellText}</td>`;
            }
            row.innerHTML = cells;
            table.appendChild(row);
        }

        const removeRow = document.createElement('tr');
        removeRow.appendChild(document.createElement('td'));
        for (const entry of state.compareList) {
            const cell = document.createElement('td');
            const button = document.createElement('button');
            button.className = 'pill compare-remove-btn';
            button.dataset.ideess = entry.ideess;
            button.textContent = 'Quitar';
            cell.appendChild(button);
            removeRow.appendChild(cell);
        }
        table.appendChild(removeRow);

        el.compareTable.appendChild(table);
        el.compareTable.querySelectorAll('.compare-remove-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                removeFromCompare(btn.dataset.ideess);
                renderComparePanel();
            });
        });
    }

    

    el.paginationPrev.addEventListener('click', async () => {
        if (state.stationsPage > 1) {
            await loadStationsPage(state.stationsPage - 1);
            el.viewList.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });
    el.paginationNext.addEventListener('click', async () => {
        const totalPages = Math.max(1, Math.ceil(state.stationsTotal / PAGE_SIZE));
        if (state.stationsPage < totalPages) {
            await loadStationsPage(state.stationsPage + 1);
            el.viewList.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });

    el.searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        hideSearchSuggestions();
        const query = el.searchInput.value.trim();
        if (query.length === 0 && state.stationsMode === 'search') {
            backToNearby();
            return;
        }
        if (query.length < 2) {
            return;
        }
        performSearch(query);
    });

    el.searchInput.addEventListener('input', () => {
        const query = el.searchInput.value.trim();
        if (query.length === 0 && state.stationsMode === 'search') {
            backToNearby();
        }
        clearTimeout(state.searchSuggestTimer);
        if (query.length < 2) {
            hideSearchSuggestions();
            return;
        }
        state.searchSuggestTimer = setTimeout(() => fetchSearchSuggestions(query), 250);
    });

    
    
    el.searchInput.addEventListener('blur', () => {
        setTimeout(hideSearchSuggestions, 150);
    });
    // Pulsar una sugerencia no le quita el foco a la caja: si no, el desplegable desaparecía a los 150 ms y un toque
    // algo largo se perdía sin rellenar el buscador
    el.searchSuggestions.addEventListener('mousedown', (event) => {
        event.preventDefault();
    });

    el.backToNearby.addEventListener('click', backToNearby);

    [el.filterFuel, el.filterRadius, el.filterSort, el.filterOpen].forEach((input) => {
        input.addEventListener('change', () => {
            saveFilterPreferences();
            const typed = el.searchInput.value.trim();
            if (typed.length >= 2) {
                // Un texto escrito o elegido que aún no se ha buscado no se busca solo: se busca al pulsar «Buscar»
                if (state.stationsMode === 'search' && state.stationsQuery === typed) {
                    performSearch(typed);
                }
            } else {
                loadNearby();
            }
            if (state.currentView === 'map') {
                loadBboxForMap();
            }
        });
    });

    el.filterFuel.addEventListener('change', () => {
        try {
            localStorage.setItem(GPCountry.storageKey(FUEL_PREF_KEY), el.filterFuel.value);
        } catch (e) {
            showToast('No se pudo guardar el carburante elegido');
        }
        if (!el.nationalDetail.hidden) {
            renderNationalChart();
        }
    });

    el.nationalToggle.addEventListener('click', toggleNationalDetail);

    el.geoAllow.addEventListener('click', () => {
        closeGeoAsk();
        requestGeolocation();
    });
    el.geoSkip.addEventListener('click', () => {
        closeGeoAsk();
        saveLocationPref('off');
        updateGeoToggle();
        showSearchPrompt();
    });
    el.geoToggle.addEventListener('click', toggleLocation);
    el.geoAsk.addEventListener('cancel', () => {
        if (state.stationsMode === null) {
            showSearchPrompt();
        }
    });
    el.geoAsk.addEventListener('close', updateGeoToggle);
    el.geoRetry.addEventListener('click', requestGeolocation);
    el.legalOpen.addEventListener('click', () => el.legalPanel.showModal());
    el.legalClose.addEventListener('click', () => el.legalPanel.close());
    el.legalPanel.addEventListener('click', (e) => {
        if (e.target === el.legalPanel) el.legalPanel.close();
    });
    // Apóyame (solo web): abre el diálogo con las dos formas de pago; sin JavaScript el enlace va a Ko-fi.
    const supportPanel = document.getElementById('support-panel');
    if (supportPanel) {
        document.querySelectorAll('[data-support]').forEach((link) => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                supportPanel.showModal();
            });
        });
        document.getElementById('support-close').addEventListener('click', () => supportPanel.close());
        supportPanel.addEventListener('click', (e) => {
            if (e.target === supportPanel) supportPanel.close();
        });
    }
    for (const name of VIEWS) {
        const button = document.getElementById('view-' + name + '-btn');
        if (button) {
            button.addEventListener('click', () => switchView(name));
        }
    }
    el.mapShowAll.addEventListener('click', clearSelection);
    document.getElementById('stats-province-all').addEventListener('click', toggleProvinceChart);
    document.querySelectorAll('.site-footer [data-view]').forEach((button) => {
        button.addEventListener('click', () => {
            switchView(button.dataset.view);
            const target = document.getElementById(button.dataset.target || '');
            if (target) {
                target.scrollIntoView({ block: 'center' });
                target.focus({ preventScroll: true });
            } else {
                window.scrollTo(0, 0);
            }
        });
    });
    document.querySelectorAll('.site-footer [data-legal]').forEach((button) => {
        button.addEventListener('click', () => el.legalPanel.showModal());
    });
    el.searchNearby.addEventListener('click', () => {
        el.searchInput.value = '';
        el.stationsGeocodedNote.hidden = true;
        el.stationsAlsoNote.hidden = true;
        if (state.userLat === null) {
            requestGeolocation();
        } else {
            loadNearby();
        }
    });
    el.modalRoute.addEventListener('click', () => {
        const station = state.modalStation;
        if (!station) {
            return;
        }
        el.stationModal.close();
        switchView('route');
        document.dispatchEvent(new CustomEvent('gp:route-to', {
            detail: { lat: station.lat, lon: station.lon, label: `${station.rotulo}, ${station.municipio}` },
        }));
    });
    placeStationsStatus();
    // Los estilos del mapa llegan sin bloquear la primera pantalla: cuando llegan, el mapa recalcula su tamaño
    document.addEventListener('gp:map-css', () => {
        if (state.map) {
            state.map.invalidateSize();
        }
    });
    document.addEventListener('gp:layout', () => {
        placeStationsStatus();
        placeStationModal();
        updatePaginationControls();
        if (state.map) {
            state.map.invalidateSize();
        }
    });
    el.stationsSearchBtn.addEventListener('click', () => {
        const query = el.searchInput.value.trim();
        if (query.length >= 2) {
            performSearch(query);
        } else {
            loadNearby();
        }
    });
    el.mapToggle.addEventListener('click', toggleMap);
    applyMapVisibility();
    el.heatmapToggle.addEventListener('click', toggleHeatmap);
    el.locateMe.addEventListener('click', locateOnMap);

    el.statsFuel.addEventListener('change', () => {
        renderStatsNationalChart();
        renderStatsProvinceChart();
        renderStatsDistributionChart();
        if (state.statsSelectedIdeess) {
            renderStatsStationChart();
        }
    });
    el.statsGroupToggle.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => setStatsGroup(btn.dataset.group));
    });
    [el.statsFrom, el.statsTo].forEach((input) => {
        input.addEventListener('change', () => {
            renderStatsNationalChart();
            renderStatsByFuelChart();
            if (state.statsSelectedIdeess) {
                renderStatsStationChart();
            }
        });
    });
    el.statsStationSearch.addEventListener('input', () => {
        clearTimeout(state.statsSearchTimer);
        const query = el.statsStationSearch.value;
        state.statsSearchTimer = setTimeout(() => searchStatsStation(query), 300);
    });

    el.modalClose.addEventListener('click', () => {
        if (history.state && history.state.modal) {
            history.back();
        } else {
            el.stationModal.close();
        }
    });

    const btnShare = document.getElementById('modal-share');
    if (GPNative.canShare()) {
        btnShare.hidden = false;
        btnShare.addEventListener('click', () => {
            GPNative.share({
                title: el.modalRotulo.textContent,
                text: `Mira los precios en ${el.modalRotulo.textContent}`,
                path: window.location.pathname,
            }).catch(() => {});
        });
    }

    el.stationModal.addEventListener('click', (e) => {
        if (e.target === el.stationModal && el.stationModal.matches(':modal')) {
            if (history.state && history.state.modal) {
                history.back();
            } else {
                el.stationModal.close();
            }
        }
    });

    el.compareOpen.addEventListener('click', openComparePanel);
    el.compareClose.addEventListener('click', () => el.comparePanel.close());
    el.comparePanel.addEventListener('click', (e) => {
        if (e.target === el.comparePanel) el.comparePanel.close();
    });

    el.favoritesOpen.addEventListener('click', openFavoritesPanel);
    el.favoritesClose.addEventListener('click', () => el.favoritesPanel.close());
    el.favoritesPanel.addEventListener('click', (e) => {
        if (e.target === el.favoritesPanel) el.favoritesPanel.close();
    });

    el.statsTo.value = todayIso();
    el.statsFrom.value = daysAgoIso(30);
    el.statsTo.max = todayIso();
    el.statsFrom.max = todayIso();

    const offlineBanner = document.getElementById('offline-banner');
    function syncOfflineBanner() {
        offlineBanner.hidden = navigator.onLine;
        document.documentElement.classList.toggle('is-offline', !navigator.onLine);
    }
    window.addEventListener('online', () => {
        syncOfflineBanner();
        showToast('Conexión recuperada');
    });
    window.addEventListener('offline', syncOfflineBanner);
    syncOfflineBanner();

    const alertsToggle = document.getElementById('alerts-toggle');
    const BROWSER_ALERTS_WARNING = 'Activados, pero en este navegador puede que las notificaciones no funcionen con la web cerrada: comprobaremos las bajadas de precio cada vez que abras Gasolinera+. Para recibir avisos en segundo plano, instala la app.';
    let alertsWarning = '';
    const alertsNote = document.getElementById('alerts-note');

    function showAlertsNote(message) {
        alertsNote.textContent = message;
        alertsNote.hidden = message === '';
    }

    async function enableNativeAlerts() {
        const LocalNotifications = GPNative.plugin('LocalNotifications');
        if (!LocalNotifications) {
            return 'Esta versión de la app no puede mostrar notificaciones.';
        }
        const permission = await LocalNotifications.requestPermissions();
        if (permission.display !== 'granted') {
            return 'Has bloqueado las notificaciones de Gasolinera+. Actívalas en los ajustes del móvil.';
        }
        await AlertsStore.set('favorites', allFavorites());
        await AlertsStore.set('enabled', true);
        await GPBackground.syncAlerts(allFavorites(), true);
        await checkAndNotifyDrops();
        return '';
    }

    async function enableAlerts() {
        if (GPNative.isNative()) {
            return enableNativeAlerts();
        }
        if (!('Notification' in window) || !('serviceWorker' in navigator)) {
            return 'Este navegador no admite notificaciones.';
        }
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
            return 'Has bloqueado las notificaciones. Actívalas en los ajustes del navegador para recibir avisos.';
        }
        const registration = await navigator.serviceWorker.ready;
        alertsWarning = '';
        if (!('periodicSync' in registration)) {
            alertsWarning = BROWSER_ALERTS_WARNING;
        } else {
            try {
                await registration.periodicSync.register('price-drop-check', { minInterval: 12 * 60 * 60 * 1000 });
                await registration.periodicSync.register('notices-check', { minInterval: 12 * 60 * 60 * 1000 });
            } catch (e) {
                alertsWarning = BROWSER_ALERTS_WARNING;
            }
        }
        await AlertsStore.set('favorites', allFavorites());
        await AlertsStore.set('enabled', true);
        await checkAndNotifyDrops();
        return '';
    }

    async function checkAndNotifyDrops() {
        if (await GPBackground.checkNow()) {
            return;
        }
        const drops = await AlertsStore.checkPrices(GPNative.apiBase());
        if (!drops.length) {
            return;
        }
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
            return;
        }
        const registration = await navigator.serviceWorker.ready;
        for (const drop of drops) {
            const notification = AlertsStore.notificationFor(drop);
            await registration.showNotification(notification.title, notification.options);
        }
    }

    async function disableAlerts() {
        await AlertsStore.set('enabled', false);
        if (GPNative.isNative()) {
            await GPBackground.syncAlerts(allFavorites(), false);
            return;
        }
        try {
            const registration = await navigator.serviceWorker.ready;
            if ('periodicSync' in registration) {
                await registration.periodicSync.unregister('price-drop-check');
                await registration.periodicSync.unregister('notices-check');
            }
        } catch (e) {
            return;
        }
    }

    async function changeAlerts(enabled) {
        showAlertsNote('');
        if (!enabled) {
            await disableAlerts();
            return '';
        }
        const problem = await enableAlerts();
        if (problem !== '') {
            alertsToggle.checked = false;
            showAlertsNote(problem);
            return problem;
        }
        if (alertsWarning !== '') {
            showAlertsNote(alertsWarning);
            return alertsWarning;
        }
        showAlertsNote(alertsSummary());
        return '';
    }

    const alertsOptions = document.getElementById('alerts-options');
    const alertsThreshold = document.getElementById('alerts-threshold');
    const alertsRises = document.getElementById('alerts-rises');

    function alertsSummary() {
        const cents = Math.round(Number(alertsThreshold.value) * 100);
        let unit = 'céntimos';
        if (cents === 1) {
            unit = 'céntimo';
        }
        let what = 'baje';
        if (alertsRises.checked) {
            what = 'cambie';
        }
        return `Te avisaremos, como mucho una vez al día, cuando el precio de tus favoritas ${what} ${cents} ${unit} o más.`;
    }

    async function loadAlertOptions() {
        const settings = await AlertsStore.getSettings();
        const wanted = settings.threshold.toFixed(2);
        if ([...alertsThreshold.options].some((option) => option.value === wanted)) {
            alertsThreshold.value = wanted;
        }
        alertsRises.checked = settings.rises;
    }

    async function saveAlertOptions() {
        await AlertsStore.set('alertThreshold', Number(alertsThreshold.value));
        await AlertsStore.set('alertRises', alertsRises.checked);
        if (GPNative.isNative()) {
            await GPBackground.syncAlerts(allFavorites(), null);
        }
        showAlertsNote(alertsSummary());
    }

    function showAlertOptions() {
        alertsOptions.hidden = !alertsToggle.checked;
    }

    alertsToggle.addEventListener('change', async () => {
        await changeAlerts(alertsToggle.checked);
        showAlertOptions();
    });
    alertsThreshold.addEventListener('change', () => saveAlertOptions().catch(() => {}));
    alertsRises.addEventListener('change', () => saveAlertOptions().catch(() => {}));
    loadAlertOptions().catch(() => {});

    AlertsStore.set('favorites', allFavorites()).catch(() => {});
    AlertsStore.get('enabled').then((enabled) => {
        let permitted = typeof Notification !== 'undefined' && Notification.permission === 'granted';
        if (GPNative.isNative()) {
            permitted = true;
        }
        alertsToggle.checked = enabled === true && permitted;
        showAlertOptions();
        if (alertsToggle.checked) {
            checkAndNotifyDrops().catch(() => {});
        }
    }).catch(() => {});

    // Radio, orden y apertura se recuerdan por país, igual que el carburante: al volver a abrir la app
    // la búsqueda cercana ya usa los criterios de la última vez.
    const FILTER_PREFS_KEY = 'gasolinera_filters';

    function saveFilterPreferences() {
        try {
            localStorage.setItem(GPCountry.storageKey(FILTER_PREFS_KEY), JSON.stringify({
                radius: el.filterRadius.value,
                sort: el.filterSort.value,
                open: el.filterOpen.value,
            }));
        } catch (e) {
            // sin almacenamiento local: la elección sigue valiendo durante esta sesión
        }
    }

    function restoreFilterPreferences() {
        let saved = null;
        try {
            saved = JSON.parse(localStorage.getItem(GPCountry.storageKey(FILTER_PREFS_KEY)) || 'null');
        } catch (e) {
            saved = null;
        }
        if (!saved || typeof saved !== 'object') {
            return;
        }
        for (const [select, value] of [[el.filterRadius, saved.radius], [el.filterSort, saved.sort], [el.filterOpen, saved.open]]) {
            if (typeof value === 'string' && [...select.options].some((option) => option.value === value)) {
                select.value = value;
            }
        }
    }

    function restoreFuelPreference() {
        restoreFilterPreferences();
        let saved = null;
        try {
            saved = localStorage.getItem(GPCountry.storageKey(FUEL_PREF_KEY));
        } catch (e) {
            saved = null;
        }
        if (!saved) {
            return;
        }
        if ([...el.filterFuel.options].some((option) => option.value === saved)) {
            el.filterFuel.value = saved;
        }
        if ([...el.statsFuel.options].some((option) => option.value === saved)) {
            el.statsFuel.value = saved;
        }
    }

    // Al cambiar de idioma la página se recarga: se conserva lo que el usuario tenía a medias
    window.GP_SNAPSHOT = () => ({
        country: GPCountry.code,
        at: Date.now(),
        view: state.currentView,
        text: el.searchInput.value,
        searched: state.stationsMode === 'search' && state.stationsQuery === el.searchInput.value.trim(),
        placeCenter: state.placeCenter,
        scrollY: window.scrollY,
    });

    function restoreAfterLanguageChange() {
        let saved = null;
        try {
            saved = JSON.parse(sessionStorage.getItem('gp_lang_state') || 'null');
            sessionStorage.removeItem('gp_lang_state');
        } catch (e) {
            saved = null;
        }
        if (!saved || saved.country !== GPCountry.code || Date.now() - saved.at > 30000) {
            return false;
        }
        if (VIEWS.includes(saved.view)) {
            switchView(saved.view);
        }
        const text = String(saved.text || '');
        if (text.trim().length >= 2) {
            el.searchInput.value = text;
            if (saved.placeCenter && saved.placeCenter.query === text.trim()) {
                state.placeCenter = saved.placeCenter;
            }
            if (saved.searched) {
                performSearch(text.trim()).then(() => window.scrollTo(0, Number(saved.scrollY) || 0));
            }
        }
        return true;
    }

    function handleDeepLink() {
        const params = new URLSearchParams(location.search);
        const stationId = params.get('station');
        if (stationId) openStationModal(stationId);
        const view = params.get('view');
        if (view && VIEWS.includes(view)) {
            switchView(view);
        }
        if (params.get('panel') === 'favorites') openFavoritesPanel();
        const query = (params.get('q') || '').trim();
        if (query.length >= 2) {
            el.searchInput.value = query;
            performSearch(query);
        }
    }

    window.addEventListener('popstate', (e) => {
        if (el.stationModal.open && (!e.state || !e.state.modal)) {
            el.stationModal.close();
        } else if (e.state && e.state.modal) {
            openStationModal(e.state.modal);
        }
    });

    el.stationModal.addEventListener('close', () => {
        // Un cierre seguido de reapertura en el mismo instante (al moverla de sitio) no cuenta: sigue abierta.
        if (el.stationModal.open) {
            return;
        }
        if (GPCountry.isStationPath(window.location.pathname)) {
            history.replaceState(null, '', GPCountry.homePath());
        }
    });

    const UPDATE_DISMISSED_KEY = 'gasolinera_update_dismissed';

    function showUpdateBanner(version, url) {
        let dismissed = null;
        try {
            dismissed = localStorage.getItem(UPDATE_DISMISSED_KEY);
        } catch (e) {
            dismissed = null;
        }
        if (dismissed === version) {
            return;
        }
        const banner = document.getElementById('update-banner');
        document.getElementById('update-version').textContent = version;
        document.getElementById('update-link').href = url;
        document.getElementById('update-close').onclick = () => {
            banner.hidden = true;
            try {
                localStorage.setItem(UPDATE_DISMISSED_KEY, version);
            } catch (e) {
                return;
            }
        };
        banner.hidden = false;
    }

    function useVehicleFuel(fuel) {
        if (![...el.filterFuel.options].some((option) => option.value === fuel) || el.filterFuel.value === fuel) {
            return;
        }
        el.filterFuel.value = fuel;
        el.filterFuel.dispatchEvent(new Event('change', { bubbles: true }));
    }

    document.addEventListener('gp:vehicle-active', (event) => useVehicleFuel(event.detail.fuel));

    window.GP = {
        showToast,
        switchView,
        currentView: () => state.currentView,
        openStationModal,
        userPosition: () => {
            if (state.userLat === null) {
                return null;
            }
            return { lat: state.userLat, lon: state.userLon };
        },
        ensureMap: () => {
            ensureMap();
            return state.map;
        },
        locationActive: () => state.userLat !== null,
        toggleLocation,
        alertsOn: () => alertsToggle.checked,
        setAlerts: (enabled) => {
            alertsToggle.checked = enabled;
            return changeAlerts(enabled);
        },
        showMap: () => {
            switchView('list');
            if (state.mapHidden) {
                toggleMap();
            }
            ensureMap();
            setTimeout(() => {
                el.viewMap.scrollIntoView({ behavior: 'smooth', block: 'start' });
                if (state.map) {
                    state.map.invalidateSize();
                }
            }, 150);
        },
    };

    function applyOpenRequest(request) {
        if (!request || !VIEWS.includes(request.view)) {
            return;
        }
        window.GP_PENDING_OPEN = null;
        switchView(request.view);
        if (request.trip) {
            window.GP_PENDING_TRIP = true;
            document.dispatchEvent(new CustomEvent('gp:show-trip'));
        }
    }

    document.addEventListener('gp:open-view', (event) => applyOpenRequest(event.detail));

    // Ha llegado una copia de precios más nueva: se repinta la lista y el mapa que ya estaban puestos con la anterior.
    document.addEventListener('gp:prices-updated', () => {
        const fromCopy = state.stationsMode === 'nearby' || state.stationsMode === 'cheapest';
        if (fromCopy && !state.stationsLoading) {
            loadStationsPage(state.stationsPage);
        }
        if (state.mapReady) {
            scheduleBboxLoad();
        }
    });

    restoreFuelPreference();
    GPNative.refreshOfflineData();
    GPNative.checkForUpdate(showUpdateBanner);
    initGeolocationFlow();
    handleDeepLink();
    switchView(state.currentView);
    restoreAfterLanguageChange();
    updateCompareCount();
    updateFavoritesCount();
    loadNationalHeadline();
    applyOpenRequest(window.GP_PENDING_OPEN);

    // En /stations/<id> la ficha llega ya pintada y abierta en el HTML (para quien no ejecuta JS). Se reutiliza el mismo
    // diálogo: se abre como la abre la app (modal en el móvil, en el panel del mapa en escritorio) y openStationModal
    // la rellena encima con la API. Si la app va con otro país guardado, se cierra y queda como siempre.
    function adoptPrerenderedModal() {
        if (!el.stationModal.hasAttribute('data-prerender')) {
            return;
        }
        el.stationModal.removeAttribute('data-prerender');
        el.stationModal.removeAttribute('open');
        if (el.stationModal.dataset.country !== GPCountry.code) {
            return;
        }
        if (isDesktop()) {
            if (state.currentView !== 'list') {
                switchView('list');
            }
            placeStationModal();
            el.stationModal.show();
        } else {
            el.stationModal.showModal();
        }
    }

    // Los enlaces a otras gasolineras del municipio abren su ficha en la app, sin recargar la página.
    el.modalNearby.addEventListener('click', (event) => {
        const link = event.target.closest('a[data-station]');
        if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
            return;
        }
        event.preventDefault();
        openStationModal(link.dataset.station);
    });

    // El prefijo de país va entero en el grupo: /fr/stations/<id> y /pt/stations/<id> también abren su ficha.
    const pathMatch = window.location.pathname.match(new RegExp('^/(?:(?:' + Object.keys(window.GP_COUNTRIES).join('|') + ')/)*stations/([^/]+)'));
    adoptPrerenderedModal();
    if (pathMatch) {
        openStationModal(decodeURIComponent(pathMatch[1]));
    }
})();
