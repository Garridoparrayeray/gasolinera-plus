const GPNative = (() => {
    const SITE_URL = 'https://gasolineraplus.app';
    const RELEASES_API = 'https://api.github.com/repos/Garridoparrayeray/gasolinera-plus/releases/latest';
    const APK_URL = 'https://github.com/Garridoparrayeray/gasolinera-plus/releases/latest';
    // Las actualizaciones van por Google Play: el APK de GitHub lleva otra firma y no se instala encima de la app de Play.
    const PLAY_UPDATE_URL = 'https://play.google.com/store/apps/details?id=app.vercel.gasolineraplus&referrer=utm_source%3Dapp%26utm_medium%3Dupdate';
    const OFFLINE_REFRESH_MS = 3 * 60 * 60 * 1000;
    const backHandlers = [];

    function isNative() {
        return Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    }

    function accentColor() {
        const value = getComputedStyle(document.documentElement).getPropertyValue('--accent-bg').trim();
        if (value) {
            return value;
        }
        return '#FF7A1A';
    }

    function platform() {
        if (window.Capacitor && window.Capacitor.getPlatform) {
            return window.Capacitor.getPlatform();
        }
        return 'web';
    }

    function plugin(name) {
        if (!isNative() || !window.Capacitor.Plugins) {
            return null;
        }
        return window.Capacitor.Plugins[name] || null;
    }

    function remoteBase() {
        if (window.GP_API_BASE) {
            return window.GP_API_BASE;
        }
        return SITE_URL;
    }

    function apiBase() {
        if (window.GP_API_BASE) {
            return window.GP_API_BASE;
        }
        if (isNative()) {
            return SITE_URL;
        }
        return '';
    }

    function publicUrl(path) {
        if (isNative()) {
            return SITE_URL + path;
        }
        return window.location.origin + path;
    }

    async function share({ title, text, path }) {
        const url = publicUrl(path);
        const Share = plugin('Share');
        if (Share) {
            await Share.share({ title, text, url, dialogTitle: 'Compartir gasolinera' });
            return true;
        }
        if (navigator.share) {
            await navigator.share({ title, text, url });
            return true;
        }
        return false;
    }

    function canShare() {
        return Boolean(plugin('Share') || navigator.share);
    }

    async function openExternal(url) {
        const AppLauncher = plugin('AppLauncher');
        if (AppLauncher) {
            try {
                await AppLauncher.openUrl({ url });
                return;
            } catch (e) {
                window.open(url, '_blank');
                return;
            }
        }
        window.open(url, '_blank', 'noopener');
    }

    function readPosition(options) {
        const Geolocation = plugin('Geolocation');
        if (Geolocation) {
            return Geolocation.getCurrentPosition({
                enableHighAccuracy: false,
                timeout: options.timeout,
                maximumAge: options.maximumAge,
            });
        }
        return new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, options);
        });
    }

    async function getPosition(options) {
        try {
            return await readPosition(options);
        } catch (error) {
            if (error && error.code === 1) {
                throw error;
            }
            return readPosition({ timeout: 5000, maximumAge: 30 * 60 * 1000 });
        }
    }

    async function locationPermission() {
        const Geolocation = plugin('Geolocation');
        if (Geolocation) {
            try {
                const status = await Geolocation.checkPermissions();
                return status.location;
            } catch (e) {
                return 'denied';
            }
        }
        if ('permissions' in navigator) {
            try {
                const status = await navigator.permissions.query({ name: 'geolocation' });
                return status.state;
            } catch (e) {
                return null;
            }
        }
        return null;
    }

    function hasGeolocation() {
        return Boolean(plugin('Geolocation')) || 'geolocation' in navigator;
    }

    function onBack(handler) {
        backHandlers.push(handler);
    }

    function handleBack() {
        for (let i = backHandlers.length - 1; i >= 0; i--) {
            if (backHandlers[i]()) {
                return true;
            }
        }
        return false;
    }

    function closeTopDialog() {
        const open = [...document.querySelectorAll('dialog[open]')];
        if (!open.length) {
            return false;
        }
        open[open.length - 1].close();
        return true;
    }

    function versionNumber(tag) {
        return String(tag || '').replace(/^v/, '').split('.').map((part) => Number(part) || 0);
    }

    function isNewer(remote, local) {
        const a = versionNumber(remote);
        const b = versionNumber(local);
        for (let i = 0; i < Math.max(a.length, b.length); i++) {
            const x = a[i] || 0;
            const y = b[i] || 0;
            if (x !== y) {
                return x > y;
            }
        }
        return false;
    }

    async function checkForUpdate(notify) {
        const App = plugin('App');
        if (!App || platform() !== 'android' || !navigator.onLine) {
            return;
        }
        try {
            const info = await App.getInfo();
            const response = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
            if (!response.ok) {
                return;
            }
            const release = await response.json();
            if (isNewer(release.tag_name, info.version)) {
                notify(release.tag_name.replace(/^v/, ''), PLAY_UPDATE_URL);
            }
        } catch (e) {
            return;
        }
    }

    async function downloadOfflineData() {
        if (!isNative() || !navigator.onLine) {
            return;
        }
        try {
            const last = await AlertsStore.get(GPCountry.storageKey('offlineStationsAt'));
            if (last && Date.now() - last < OFFLINE_REFRESH_MS) {
                return;
            }
            const response = await fetch(remoteBase() + GPCountry.liteUrl());
            if (!response.ok) {
                return;
            }
            const payload = await response.json();
            // Para esta misma sesión, y antes de guardar: si no cabe en el móvil, al menos vale para ahora.
            if (OfflineEngine.replaceStations(payload)) {
                document.dispatchEvent(new CustomEvent('gp:prices-updated'));
            }
            await AlertsStore.set(GPCountry.storageKey('offlineStations'), payload);
            await AlertsStore.set(GPCountry.storageKey('offlineStationsAt'), Date.now());
        } catch (e) {
            return;
        }
    }

    let offlineDownload = null;

    // Una sola descarga a la vez, aunque la pidan el arranque, la lista y la ruta.
    function refreshOfflineData() {
        if (!offlineDownload) {
            offlineDownload = downloadOfflineData().finally(() => {
                offlineDownload = null;
            });
        }
        return offlineDownload;
    }

    async function cachedOfflineStations() {
        if (!isNative()) {
            return null;
        }
        try {
            const payload = await AlertsStore.get(GPCountry.storageKey('offlineStations'));
            if (payload) {
                return payload;
            }
        } catch (e) {
            return null;
        }
        return null;
    }

    let installPrompt = null;

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        installPrompt = event;
    });

    function setupDesktopInstall(isMobile, androidLink) {
        if (isMobile) {
            return;
        }
        androidLink.hidden = true;
        document.getElementById('get-app-ios').hidden = true;
        const button = document.getElementById('get-app-desktop');
        const help = document.getElementById('get-app-desktop-help');
        button.hidden = false;
        button.addEventListener('click', async () => {
            if (!installPrompt) {
                help.hidden = !help.hidden;
                return;
            }
            try {
                await installPrompt.prompt();
                await installPrompt.userChoice;
                installPrompt = null;
            } catch (error) {
                help.hidden = false;
            }
        });
    }

    // En iPhone, Safari puede borrar los datos de una web que no está instalada tras una semana sin abrirla: el garaje avisa.
    function setupGarageIosNote() {
        const note = document.getElementById('garage-ios-note');
        if (!note) {
            return;
        }
        const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        const ua = navigator.userAgent;
        const isIos = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        note.hidden = isNative() || standalone || !isIos;
    }

    const PLAY_BANNER_KEY = 'gasolinera_play_banner_closed';
    const PLAY_BANNER_PAUSE_MS = 7 * 24 * 60 * 60 * 1000;

    function isIosDevice() {
        const ua = navigator.userAgent;
        return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    }

    function playBannerPaused() {
        try {
            const closedAt = Number(localStorage.getItem(PLAY_BANNER_KEY));
            return closedAt > 0 && Date.now() - closedAt < PLAY_BANNER_PAUSE_MS;
        } catch (error) {
            return false;
        }
    }

    // Aviso de Google Play en la pantalla principal: solo en la web (no en la app, ni instalada, ni en iPhone) y,
    // si se cierra, vuelve a los 7 días.
    function setupPlayBanner() {
        const banner = document.getElementById('play-banner');
        if (!banner) {
            return;
        }
        const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        if (isNative() || standalone || isIosDevice() || playBannerPaused()) {
            return;
        }
        banner.hidden = false;
        document.getElementById('play-banner-close').addEventListener('click', () => {
            banner.hidden = true;
            try {
                localStorage.setItem(PLAY_BANNER_KEY, String(Date.now()));
            } catch (error) {
                // Sin almacenamiento, el aviso solo se cierra esta vez
            }
        });
    }

    function setupGetApp() {
        const section = document.getElementById('get-app');
        if (!section) {
            return;
        }
        const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        if (isNative() || standalone) {
            section.hidden = true;
            return;
        }
        const ua = navigator.userAgent;
        const isIos = isIosDevice();
        const isAndroid = /Android/.test(ua);
        const androidLink = document.getElementById('get-app-android');
        const iosButton = document.getElementById('get-app-ios');
        const iosHelp = document.getElementById('get-app-ios-help');
        if (isIos) {
            androidLink.hidden = true;
        }
        if (isAndroid) {
            iosButton.hidden = true;
        }
        iosButton.addEventListener('click', () => {
            iosHelp.hidden = !iosHelp.hidden;
        });
        setupDesktopInstall(isIos || isAndroid, androidLink);
    }

    function handleOpenUrl(rawUrl) {
        let target;
        try {
            target = new URL(rawUrl);
        } catch (error) {
            return;
        }
        if (GPCountry.isStationPath(target.pathname)) {
            window.location.href = target.pathname;
            return;
        }
        const view = target.searchParams.get('view');
        if (view) {
            const request = { view, trip: target.searchParams.get('trip') === '1' };
            window.GP_PENDING_OPEN = request;
            document.dispatchEvent(new CustomEvent('gp:open-view', { detail: request }));
        }
    }

    function setupNativeShell() {
        if (!isNative()) {
            return;
        }
        document.documentElement.classList.add('is-native', 'is-' + platform());

        document.addEventListener('click', (event) => {
            const link = event.target.closest('a[href]');
            if (!link) {
                return;
            }
            const url = new URL(link.href, window.location.href);
            if (url.origin === window.location.origin) {
                return;
            }
            event.preventDefault();
            openExternal(url.href);
        }, true);

        const App = plugin('App');
        if (App) {
            App.addListener('backButton', () => {
                if (closeTopDialog()) {
                    return;
                }
                if (handleBack()) {
                    return;
                }
                if (window.history.length > 1 && window.location.pathname !== '/') {
                    window.history.back();
                    return;
                }
                App.minimizeApp();
            });
            App.addListener('appUrlOpen', (event) => handleOpenUrl(event.url));
            App.getLaunchUrl().then((launch) => {
                if (launch && launch.url) {
                    handleOpenUrl(launch.url);
                }
            }).catch(() => {});        }
    }

    setupNativeShell();
    document.addEventListener('DOMContentLoaded', setupGetApp);
    document.addEventListener('DOMContentLoaded', setupPlayBanner);
    document.addEventListener('DOMContentLoaded', setupGarageIosNote);

    return {
        SITE_URL,
        APK_URL,
        isNative,
        platform,
        accentColor,
        plugin,
        apiBase,
        publicUrl,
        share,
        canShare,
        getPosition,
        hasGeolocation,
        locationPermission,
        openExternal,
        onBack,
        checkForUpdate,
        refreshOfflineData,
        cachedOfflineStations,
    };
})();
