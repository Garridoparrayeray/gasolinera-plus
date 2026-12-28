<?php
require_once __DIR__ . '/Core/Country.php';
require_once __DIR__ . '/Services/Seo.php';

$isNative = getenv('GP_NATIVE') === '1';
$playStoreUrl = 'https://play.google.com/store/apps/details?id=app.vercel.gasolineraplus';
$siteUrl = \Services\Seo::siteUrl();
$pageLang = \Services\Seo::lang();
$ogTitle = \Services\Seo::t('seo.home.title');
$ogDescription = \Services\Seo::t('seo.home.desc');
$pageHeading = \Services\Seo::t('seo.home.h1');
$ogUrl = \Services\Seo::base() . '/';
$alternateLinks = '';
$canonicalUrl = $ogUrl;
$robotsContent = 'index, follow';
$structuredData = '';
$provinceLinks = array();
$reportMonths = array();
$headline = array();
$stationInsight = '';
$stationInsightId = '';
$stationCard = null;

$requestUri = $_SERVER['REQUEST_URI'] ?? '/';
$path = parse_url($requestUri, PHP_URL_PATH);

if (!$isNative) {
    // La portada y las fichas solo cambian cuando se despliegan precios nuevos (cada pocas horas, y cada despliegue empieza con la caché vacía):
    // la CDN las guarda 6 horas y la función no se ejecuta cada vez que un buscador vuelve a pasar por la misma página.
    header('Cache-Control: public, max-age=300, s-maxage=21600, stale-while-revalidate=86400');
    require_once __DIR__ . '/Core/Config.php';
    require_once __DIR__ . '/Core/Database.php';
    try {
        $pdo = \Core\Database::connection();
        $provinceLinks = \Services\Seo::provinces($pdo);
        $reportMonths = \Services\Seo::archiveMonths($pdo);
        $headline = \Services\Seo::nationalHeadline($pdo);

        if (preg_match('#^/(?:(?:' . \Core\Country::pattern() . ')/)?stations/([^/]+)/?$#', $path, $matches)) {
            $ideess = urldecode($matches[1]);
            $stmt = $pdo->prepare('SELECT * FROM stations WHERE ideess = ?');
            $stmt->execute([$ideess]);
            $station = $stmt->fetch();

            if ($station) {
                $provinceName = \Services\Seo::display($station['provincia']);
                $stationName = \Services\Seo::display($station['rotulo']);
                $townName = \Services\Seo::display($station['municipio']);
                $ogTitle = \Services\Seo::t('seo.station.title', array('name' => $stationName, 'town' => $townName));
                $pageHeading = $stationName . ' · ' . $townName;

                $priceStmt = $pdo->prepare('SELECT carburante, precio, fecha FROM current_prices WHERE ideess = ?');
                $priceStmt->execute([$ideess]);
                $prices = array();
                $pricesDate = '';
                foreach ($priceStmt->fetchAll() as $p) {
                    $prices[$p['carburante']] = (float)$p['precio'];
                    if ((string)$p['fecha'] > $pricesDate) {
                        $pricesDate = (string)$p['fecha'];
                    }
                }

                $priceText = array();
                foreach (\Services\Seo::profile()['headline'] as $key) {
                    if (isset($prices[$key])) {
                        $priceText[] = \Services\Seo::fuelLabel($key) . ' ' . \Services\Seo::price($prices[$key]) . ' €';
                    }
                }
                $todayText = '';
                if (!empty($priceText)) {
                    $todayText = ' ' . \Services\Seo::t('seo.station.today', array('list' => implode(', ', $priceText)));
                }
                $ogDescription = \Services\Seo::trim(\Services\Seo::t('seo.station.desc', array(
                    'name' => $stationName,
                    'address' => \Services\Seo::display($station['direccion']),
                    'town' => $townName,
                    'prov' => $provinceName,
                    'today' => $todayText,
                )), 160);
                $ogUrl = $siteUrl . \Services\Seo::stationPath($ideess);
                $canonicalUrl = $ogUrl;
                // Desde diciembre de 2026 las fichas no se indexan: Search Console las agrupaba como duplicadas («Google eligió otra
                // canónica distinta de la del usuario»), porque ~95 % del texto es la aplicación y solo ~5 % es de la gasolinera.
                // Siguen funcionando para quien llega por un enlace, y los municipios y provincias (que sí tienen contenido propio) se indexan.
                $robotsContent = 'noindex, follow';
                $stationInsight = \Services\Seo::stationInsight($pdo, $station, $prices);
                $stationInsightId = (string)$ideess;

                $updated = \Services\Seo::lastUpdate($pdo);
                $provinceUrl = $siteUrl . \Services\Seo::sectionUrl() . '/' . \Services\Seo::slug($provinceName);
                $structuredData = \Services\Seo::jsonLd(\Services\Seo::stationJsonLd($station, $prices, $updated, $provinceName));
                $structuredData .= \Services\Seo::jsonLd(\Services\Seo::breadcrumb(array(
                    array('Gasolinera+', \Services\Seo::base() . '/'),
                    array(\Services\Seo::t('seo.section'), $siteUrl . \Services\Seo::sectionUrl()),
                    array($provinceName, $provinceUrl),
                    array($stationName, $ogUrl),
                )));

                // La ficha va ya pintada y abierta en el HTML (el mismo diálogo que rellena la app): así cada ficha tiene
                // contenido propio a la vista de los buscadores. Al arrancar, js/app.js la reutiliza y la rellena con la API.
                require_once __DIR__ . '/Models/Station.php';
                $stationDetail = (new \Models\Station($pdo))->find((string)$ideess);
                if ($stationDetail !== null) {
                    $stationCard = \Services\Seo::stationCard($pdo, $station, $stationDetail, $prices, $pricesDate);
                }
            } else {
                // Una ficha que no existe da 404 (como las provincias y los municipios), no 200 con noindex: en Search Console es un soft 404.
                http_response_code(404);
                $robotsContent = 'noindex, follow';
            }
        } elseif (preg_match('#^(/(' . \Core\Country::pattern() . '))?/?$#', (string)$path)) {
            foreach (\Core\Country::withData() as $altCode) {
                $altProfile = \Services\Seo::profile($altCode);
                $altUrl = $siteUrl . \Core\Country::prefix($altCode) . '/';
                $alternateLinks .= '    <link rel="alternate" hreflang="' . $altProfile['lang'] . '-' . $altProfile['iso'] . '" href="' . htmlspecialchars($altUrl) . '">' . "\n";
                if ($altCode === \Core\Country::DEFAULT) {
                    $alternateLinks .= '    <link rel="alternate" hreflang="x-default" href="' . htmlspecialchars($altUrl) . '">' . "\n";
                }
            }
            $structuredData = \Services\Seo::jsonLd(array(
                '@context' => 'https://schema.org',
                '@type' => 'WebSite',
                'name' => 'Gasolinera+',
                'alternateName' => array('Gasolinera Plus', 'GasolineraPlus'),
                'url' => $ogUrl,
                'inLanguage' => $pageLang,
                'description' => $ogDescription,
                'publisher' => \Services\Seo::organization(),
            ));
            $structuredData .= \Services\Seo::jsonLd(array(
                '@context' => 'https://schema.org',
                '@type' => 'WebApplication',
                'name' => 'Gasolinera+',
                'alternateName' => array('Gasolinera Plus', 'GasolineraPlus'),
                'url' => $ogUrl,
                'applicationCategory' => 'TravelApplication',
                'operatingSystem' => 'Web, Android, iOS',
                'inLanguage' => $pageLang,
                'description' => $ogDescription,
                'offers' => array('@type' => 'Offer', 'price' => '0', 'priceCurrency' => 'EUR'),
                'author' => \Services\Seo::author(),
                'publisher' => \Services\Seo::organization(),
            ));
        }
    } catch (\Throwable $t) {
        error_log('Gasolinera+ shell SEO: ' . $t->getMessage());
    }
}
$verificationToken = \Services\Seo::verificationToken();

$headlineDay = null;
$headlineDate = '';
$headlineStale = false;
$headlineStaleClass = '';
if (isset($headline['gasoleo_a'])) {
    $madrid = new \DateTimeZone('Europe/Madrid');
    $fecha = $headline['gasoleo_a']['fecha'];
    $label = preg_replace('/ (de )?\d{4}$/', '', \Services\Seo::date($fecha));
    $today = (new \DateTime('now', $madrid))->format('Y-m-d');
    $yesterday = (new \DateTime('yesterday', $madrid))->format('Y-m-d');
    if ($fecha === $today) {
        $headlineDay = \Services\Seo::t('seo.headline.today', array('d' => $label));
        $headlineDate = \Services\Seo::t('seo.headline.todayFull', array('d' => $label));
    } elseif ($fecha === $yesterday) {
        $headlineDay = \Services\Seo::t('seo.headline.yesterday', array('d' => $label));
        $headlineDate = \Services\Seo::t('seo.headline.yesterdayFull', array('d' => $label));
    } else {
        $headlineDay = \Services\Seo::t('seo.headline.old', array('d' => $label));
        $headlineDate = \Services\Seo::t('seo.headline.oldFull', array('d' => $label));
        $headlineStale = true;
        $headlineStaleClass = ' is-stale';
    }
}

function headlinePrice(array $headline, string $fuel): string
{
    if (!isset($headline[$fuel])) {
        return '—';
    }
    return number_format($headline[$fuel]['media'], 3, '.', '') . ' €';
}

function headlineDelta(array $headline, string $fuel): string
{
    $delta = $headline[$fuel]['delta'] ?? null;
    if ($delta === null) {
        return '<span class="national-line__delta"></span>';
    }
    if (abs($delta) < 0.0005) {
        return '<span class="national-line__delta">' . htmlspecialchars(\Services\Seo::t('seo.headline.same')) . '</span>';
    }
    $class = 'is-up';
    $arrow = '▲';
    if ($delta < 0) {
        $class = 'is-down';
        $arrow = '▼';
    }
    return '<span class="national-line__delta ' . $class . '">' . $arrow . ' ' . number_format(abs($delta), 3, '.', '') . ' ' . htmlspecialchars(\Services\Seo::t('seo.headline.since')) . '</span>';
}
?>
<!DOCTYPE html>
<html lang="<?= $pageLang ?>" class="is-loading">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="apple-mobile-web-app-title" content="Gasolinera+">
    <title><?= htmlspecialchars(\Services\Seo::fitTitle($ogTitle)) ?></title>
    <meta name="description" content="<?= htmlspecialchars($ogDescription) ?>">
    <meta property="og:title" content="<?= htmlspecialchars($ogTitle) ?>">
    <meta property="og:description" content="<?= htmlspecialchars($ogDescription) ?>">
    <meta property="og:url" content="<?= htmlspecialchars($ogUrl) ?>">
    <meta property="og:image" content="<?= htmlspecialchars($siteUrl) ?>/icons/og-image.png">
    <meta property="og:image:type" content="image/png">
    <meta property="og:image:width" content="1024">
    <meta property="og:image:height" content="1024">
    <meta property="og:image:alt" content="<?= htmlspecialchars(\Services\Seo::t('seo.og.alt')) ?>">
    <meta property="og:locale" content="<?= \Services\Seo::profile()['locale'] ?>">
    <meta property="og:site_name" content="Gasolinera+">
    <meta property="og:type" content="website">
    <meta name="twitter:card" content="summary">
    <meta name="twitter:image" content="<?= htmlspecialchars($siteUrl) ?>/icons/og-image.png">
    <meta name="twitter:title" content="<?= htmlspecialchars($ogTitle) ?>">
    <meta name="twitter:description" content="<?= htmlspecialchars($ogDescription) ?>">
    <meta name="robots" content="<?= htmlspecialchars($robotsContent) ?>">
    <link rel="canonical" href="<?= htmlspecialchars($canonicalUrl) ?>">
<?= $alternateLinks ?>
<?php if (is_string($verificationToken) && $verificationToken !== ''): ?>
    <meta name="google-site-verification" content="<?= htmlspecialchars($verificationToken) ?>">
<?php endif; ?>
<?php if (!$isNative): ?>
    <script>
        (function () {
            var wide = window.matchMedia('(min-width: 1024px)');
            function apply() {
                document.documentElement.classList.toggle('desktop', wide.matches && !window.Capacitor);
            }
            apply();
            wide.addEventListener('change', function () {
                apply();
                document.dispatchEvent(new CustomEvent('gp:layout'));
            });
        })();
    </script>
<?php endif; ?>
    <link rel="preload" href="/vendor/fonts/bricolage-grotesque-latin-standard-normal.woff2" as="font" type="font/woff2" crossorigin>
<?= $structuredData ?>
    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#111111">
    <link rel="apple-touch-icon" href="/icons/icon-maskable-192.png">
    <link rel="icon" href="/favicon.ico" sizes="48x48">
    <link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png">
    <link rel="icon" type="image/png" sizes="96x96" href="/icons/favicon-96.png">
    <link rel="icon" type="image/png" sizes="192x192" href="/icons/favicon-192.png">
    <link rel="stylesheet" href="/vendor/fonts/fonts.css">
    <!-- Los estilos del mapa no hacen falta para pintar la primera pantalla: se cargan sin bloquear y el mapa se recoloca al llegar -->
    <link rel="stylesheet" href="/vendor/leaflet/leaflet.css" media="print" onload="this.media='all';document.dispatchEvent(new Event('gp:map-css'))">
    <link rel="stylesheet" href="/vendor/markercluster/MarkerCluster.css" media="print" onload="this.media='all'">
    <link rel="stylesheet" href="/vendor/markercluster/MarkerCluster.Default.css" media="print" onload="this.media='all'">
    <noscript>
        <link rel="stylesheet" href="/vendor/leaflet/leaflet.css">
        <link rel="stylesheet" href="/vendor/markercluster/MarkerCluster.css">
        <link rel="stylesheet" href="/vendor/markercluster/MarkerCluster.Default.css">
    </noscript>
    <link rel="stylesheet" href="/style.css">
<?php
$gpJsonFlags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP;
$gpConfigDir = __DIR__ . '/../config/';
$gpLanguages = json_decode((string)file_get_contents($gpConfigDir . 'languages.json'), true);
?>
    <script>
        window.GP_COUNTRIES = <?= json_encode(json_decode((string)file_get_contents($gpConfigDir . 'countries.json'), true), $gpJsonFlags) ?>;
        window.GP_FUELS = <?= json_encode(json_decode((string)file_get_contents($gpConfigDir . 'fuels.json'), true), $gpJsonFlags) ?>;
        window.GP_LANGUAGES = <?= json_encode($gpLanguages, $gpJsonFlags) ?>;
    </script>
<?php if (!$isNative): ?>
    <script>
      window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    </script>
    <script defer src="/_vercel/insights/script.js"></script>
<?php endif; ?>
</head>
<body>

    <div class="splash" aria-hidden="true"><span class="splash__word">GASOLINERA<span class="splash__plus">+</span></span></div>

    <main class="app-container">

        <div id="site-notice" class="site-notices" role="region" aria-label="Avisos" hidden></div>

<?php if ($stationCard === null): ?>
        <h1 class="sr-only"><?= htmlspecialchars($pageHeading) ?></h1>
<?php endif; ?>
        <h2 class="sr-only"><?= htmlspecialchars(\Services\Seo::t('seo.home.h2')) ?></h2>

        <header>
            <div class="home-link-wrap">
                <button id="home-link" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="country-switcher" aria-label="Cambiar de país o idioma" data-i18n-attr="aria-label:header.switch">
                    <span id="app-logomark" aria-hidden="true">
                        <svg class="logo-gasolinera" viewBox="0 0 512 512">
                        <rect width="512" height="512" rx="116" fill="#FF7A1A"/>
                        <g transform="translate(112,112) scale(4.5)">
                            <path d="M32 3c1.6 11.6 10.4 16.2 15.6 24.6 5.6 9.1 2.4 22.3-7.3 27.7-2.7 1.6-5.5 2.3-8.3 2.4 5.5-4.6 7.1-11 3.7-16.3-2.1-3.2-5.6-5.1-5.8-10-3.3 3.3-4.6 7.3-3.9 11.5-4.4-2.7-6.4-6.9-6.5-11.8-4.2 4.6-5.6 10-4.2 15.9C10.8 41.5 10.2 33.8 13.5 26.5 17.4 18 30 14.7 32 3z" fill="#111111"/>
                        </g>
                    </svg>
                    </span>
                    <span class="lockup-text">
                        <strong id="app-title">GASOLINERA<span class="plus">+</span></strong>
                        <span id="app-title-country"></span>
                        <span id="app-subtitle" data-i18n="header.subtitle">Precios reales de gasolineras</span>
                    </span>
                    <svg class="lockup-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                </button>
                <nav id="country-switcher" aria-label="Elegir país" data-i18n-attr="aria-label:switcher.label">
                    <?php foreach (\Core\Country::all() as $gpCode => $gpCountry): ?>
                    <a class="country-card" data-country="<?= $gpCode ?>" href="/?pais=<?= $gpCode ?>">
                        <span class="country-card__logo"><svg class="logo-gasolinera" aria-hidden="true" viewBox="0 0 512 512">
                        <rect width="512" height="512" rx="116" fill="#FF7A1A"/>
                        <g transform="translate(112,112) scale(4.5)">
                            <path d="M32 3c1.6 11.6 10.4 16.2 15.6 24.6 5.6 9.1 2.4 22.3-7.3 27.7-2.7 1.6-5.5 2.3-8.3 2.4 5.5-4.6 7.1-11 3.7-16.3-2.1-3.2-5.6-5.1-5.8-10-3.3 3.3-4.6 7.3-3.9 11.5-4.4-2.7-6.4-6.9-6.5-11.8-4.2 4.6-5.6 10-4.2 15.9C10.8 41.5 10.2 33.8 13.5 26.5 17.4 18 30 14.7 32 3z" fill="#111111"/>
                        </g>
                    </svg></span>
                        <span class="country-card__text">
                            <strong>GASOLINERA<span class="plus">+</span><?php if ($gpCode !== \Core\Country::DEFAULT): ?> <span class="country-card__place"><?= htmlspecialchars(mb_strtoupper($gpCountry['native'])) ?></span><?php endif; ?></strong>
                            <span data-i18n="switcher.<?= $gpCode ?>"><?= htmlspecialchars('Precios de gasolineras en ' . $gpCountry['name']['es']) ?></span>
                        </span>
                    </a>
<?php endforeach; ?>
                    <div class="switcher-langs">
                        <span data-i18n="switcher.lang">Idioma</span>
<?php foreach ($gpLanguages as $gpLangCode => $gpLanguage): ?>
                        <button type="button" data-lang="<?= $gpLangCode ?>" lang="<?= $gpLangCode ?>"><?= htmlspecialchars($gpLanguage['name']) ?></button>
<?php endforeach; ?>
                    </div>
                </nav>
            </div>
            <nav id="view-toggle" role="tablist" aria-label="Secciones">
                <button id="view-list-btn" type="button" role="tab" aria-selected="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>
                    <span class="tab-long">Listado/Mapa</span><span class="tab-short">Listado</span><span class="tab-desktop">Buscar</span>
                </button>
                <button id="view-route-btn" type="button" role="tab" aria-selected="false">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H16"/></svg>
                    <span>Ruta</span>
                </button>
                <button id="view-garage-btn" type="button" role="tab" aria-selected="false">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 17h14v-5l-2-5H7l-2 5v5z"/><line x1="5" y1="12" x2="19" y2="12"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/></svg>
                    <span>Coche</span>
                </button>
                <button id="view-stats-btn" type="button" role="tab" aria-selected="false">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="20" x2="6" y2="12"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="18" y1="20" x2="18" y2="9"/></svg>
                    <span class="tab-long">Estadísticas</span><span class="tab-short">Estad.</span>
                </button>
                <button id="view-about-btn" type="button" role="tab" aria-selected="false">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                    <span class="tab-mobile">Info</span><span class="tab-desktop">Información</span>
                </button>
            </nav>
            <span class="header-actions">
                <button id="geo-toggle" class="btn-icon" type="button" aria-label="Activar ubicación" aria-pressed="false" hidden>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21.5C12 21.5 5 15.2 5 9.8C5 5.9 8.1 2.5 12 2.5C15.9 2.5 19 5.9 19 9.8C19 15.2 12 21.5 12 21.5Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
                </button>
                <button id="favorites-open" class="btn-icon" type="button" aria-label="Ver favoritas">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20.5C12 20.5 3.5 15.4 3.5 9.5C3.5 6.5 5.8 4.5 8.5 4.5C10.1 4.5 11.3 5.3 12 6.5C12.7 5.3 13.9 4.5 15.5 4.5C18.2 4.5 20.5 6.5 20.5 9.5C20.5 15.4 12 20.5 12 20.5Z"/></svg>
                    <span class="btn-label">Favoritas</span>
                    <span id="favorites-count" class="count-badge" hidden>0</span>
                </button>
                <button id="compare-open" class="btn-icon" type="button" aria-label="Ver comparador">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="10" width="6" height="11"/><rect x="15" y="4" width="6" height="17"/></svg>
                    <span class="btn-label">Comparar</span>
                    <span id="compare-count" class="count-badge" hidden>0</span>
                </button>
<?php if (!$isNative): ?>
                <a id="support-link" class="btn-icon desktop-only" href="https://ko-fi.com/ygarrido" target="_blank" rel="noopener noreferrer" data-support aria-label="Apóyame">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8z"/><path d="M16 10h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M8 3v2M12 3v2"/></svg>
                    <span class="btn-label">Apóyame</span>
                </a>
<?php endif; ?>
            </span>
<?php if (!$isNative): ?>
            <p class="sidebar-note">Viajes, avisos y mapas sin conexión, en la <a href="<?= $playStoreUrl ?>&amp;referrer=utm_source%3Dweb%26utm_medium%3Dsidebar" target="_blank" rel="noopener">app para Android</a>.</p>
<?php endif; ?>
        </header>

<?php if (!$isNative): ?>
        <div id="play-banner" role="region" aria-label="Gasolinera+ en Google Play" data-nosnippet hidden>
            <p><strong>Gasolinera+ ya está en Google Play.</strong> Rutas, tu garaje, avisos y mapas sin conexión.</p>
            <a id="play-banner-link" class="pill pill--primary" href="<?= $playStoreUrl ?>&amp;referrer=utm_source%3Dweb%26utm_medium%3Dbanner" target="_blank" rel="noopener">Descargar en Google Play</a>
            <button id="play-banner-close" type="button" aria-label="Cerrar aviso">&times;</button>
        </div>
<?php endif; ?>

        <p id="update-banner" role="status" hidden>
            <span>Hay un parche nuevo de Gasolinera+ (<span id="update-version"></span>). <a id="update-link" href="#" target="_blank" rel="noopener">Actualizar en Google Play</a></span>
            <button id="update-close" type="button" aria-label="Cerrar aviso">&times;</button>
        </p>

        <p id="offline-banner" role="status" hidden>Sin conexión: usas los datos guardados en tu móvil. El histórico y las estadísticas no están disponibles hasta que vuelvas a conectarte.</p>

        <dialog id="geo-ask">
            <span id="geo-ask-logomark" aria-hidden="true">
                <svg class="logo-gasolinera" viewBox="0 0 512 512">
                    <rect width="512" height="512" rx="116" fill="#FF7A1A"/>
                    <g transform="translate(112,112) scale(4.5)">
                        <path d="M32 3c1.6 11.6 10.4 16.2 15.6 24.6 5.6 9.1 2.4 22.3-7.3 27.7-2.7 1.6-5.5 2.3-8.3 2.4 5.5-4.6 7.1-11 3.7-16.3-2.1-3.2-5.6-5.1-5.8-10-3.3 3.3-4.6 7.3-3.9 11.5-4.4-2.7-6.4-6.9-6.5-11.8-4.2 4.6-5.6 10-4.2 15.9C10.8 41.5 10.2 33.8 13.5 26.5 17.4 18 30 14.7 32 3z" fill="#111111"/>
                    </g>
                </svg>
            </span>
            <h3>¿Nos dejas tu ubicación?</h3>
            <p>Para enseñarte las gasolineras más cercanas necesitamos tu ubicación. No se guarda en ningún servidor, solo se usa en tu navegador para calcular distancias.</p>
            <div id="geo-ask-actions">
                <button id="geo-allow" type="button" class="pill">Activar ubicación</button>
                <button id="geo-skip" type="button">Buscar sin ubicación</button>
            </div>
        </dialog>

        <section id="national-stats">
            <button id="national-stats-toggle" type="button" aria-expanded="false">
                <span class="national-stats__figures">
<?php $headlineFuels = \Services\Seo::profile()['headline']; ?>
                    <span><small><?= htmlspecialchars(\Services\Seo::t('seo.headline.fuelToday', array('fuel' => \Services\Seo::fuelLabel($headlineFuels[0])))) ?></small><strong id="national-gasoleo-a"><?= htmlspecialchars(headlinePrice($headline, $headlineFuels[0])) ?></strong></span>
                    <span><small><?= htmlspecialchars(\Services\Seo::t('seo.headline.fuelToday', array('fuel' => \Services\Seo::fuelLabel($headlineFuels[1])))) ?></small><strong id="national-gasolina-95"><?= htmlspecialchars(headlinePrice($headline, $headlineFuels[1])) ?></strong></span>
                </span>
                <svg id="national-stats-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
<?php if ($headlineDay !== null): ?>
            <p id="national-date" class="national-date<?= $headlineStaleClass ?>"><?= htmlspecialchars($headlineDate) ?></p>
            <div id="national-line" class="national-line">
                <div class="national-line__day<?= $headlineStaleClass ?>"><small><?= htmlspecialchars(\Services\Seo::t('seo.headline.averages')) ?></small><strong><?= htmlspecialchars($headlineDay) ?></strong></div>
<?php foreach ($headlineFuels as $fuelKey): ?>
<?php $fuelName = htmlspecialchars(\Services\Seo::fuelLabel($fuelKey)); ?>
<?php if (isset($headline[$fuelKey])): ?>
                <div class="national-kpi"><small><?= $fuelName ?></small><strong><?= htmlspecialchars(headlinePrice($headline, $fuelKey)) ?></strong><?= headlineDelta($headline, $fuelKey) ?></div>
<?php endif; ?>
<?php endforeach; ?>
                <div class="national-kpi"><small>Gasolineras con precio</small><strong><?= number_format($headline['gasoleo_a']['estaciones'], 0, ',', '.') ?></strong><span class="national-line__delta">datos del Ministerio</span></div>
                <button type="button" class="national-line__stats"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="6" y1="20" x2="6" y2="12"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="18" y1="20" x2="18" y2="9"/></svg>Ver estadísticas</button>
            </div>
<?php else: ?>
            <p id="national-date" class="national-date" hidden></p>
            <div id="national-line" class="national-line" hidden></div>
<?php endif; ?>
            <div id="national-stats-detail" hidden>
                <canvas id="national-chart" height="120"></canvas>
                <p id="national-stats-note"></p>
            </div>
        </section>

        <div id="search-panel">
        <form id="search-form" autocomplete="off">
            <label for="search-input" class="field-label">Dónde</label>
            <input id="search-input" type="search" placeholder="Municipio, calle o marca" aria-label="Buscar gasolinera" autocomplete="off">
            <ul id="search-suggestions" hidden></ul>
        </form>
        <button id="back-to-nearby" type="button" hidden>« Volver a gasolineras cerca de mí</button>

        <div id="vehicle-picker" role="group" aria-label="Coche" hidden></div>

        <div id="filters-bar">
            <label class="filter-field"><span class="field-label">Carburante</span>
            <select id="filter-fuel" aria-label="Carburante">
                <option value="gasoleo_a">Gasóleo A</option>
                <option value="gasolina_95_e5">Gasolina 95 E5</option>
                <option value="gasoleo_premium">Gasóleo Premium</option>
                <option value="gasolina_98_e5">Gasolina 98 E5</option>
                <option value="adblue">AdBlue</option>
                <option value="glp">GLP</option>
                <optgroup label="Otras gasolinas y gasóleos">
                    <option value="gasolina_95_e5_premium">Gasolina 95 Premium</option>
                    <option value="gasoleo_b">Gasóleo B</option>
                    <option value="gasolina_95_e10">Gasolina 95 E10</option>
                    <option value="gasolina_98_e10">Gasolina 98 E10</option>
                    <option value="gasolina_95_e85">Gasolina 95 E85</option>
                </optgroup>
                <optgroup label="Alternativos y renovables">
                    <option value="diesel_renovable">Diésel Renovable</option>
                    <option value="gasolina_renovable">Gasolina Renovable</option>
                    <option value="biodiesel">Biodiésel</option>
                    <option value="bioetanol">Bioetanol</option>
                    <option value="gnc">Gas Natural Comprimido</option>
                    <option value="gnl">Gas Natural Licuado</option>
                    <option value="biogas_natural_comprimido">Biogás Natural Comprimido</option>
                    <option value="biogas_natural_licuado">Biogás Natural Licuado</option>
                    <option value="hidrogeno">Hidrógeno</option>
                </optgroup>
            </select>
            </label>
            <label class="filter-field"><span class="field-label">Radio</span>
            <select id="filter-radius" aria-label="Radio de búsqueda">
                <option value="1">1 km</option>
                <option value="3">3 km</option>
                <option value="5" selected>5 km</option>
                <option value="10">10 km</option>
                <option value="25">25 km</option>
            </select>
            </label>
            <label class="filter-field"><span class="field-label">Orden</span>
            <select id="filter-sort" aria-label="Ordenar por">
                <option value="price">Más barata</option>
                <option value="distance">Más cercana</option>
            </select>
            </label>
            <label class="filter-field"><span class="field-label">Horario</span>
            <select id="filter-open" aria-label="Apertura">
                <option value="">Cualquier horario</option>
                <option value="now">Abierto ahora</option>
                <option value="24h">Abierto 24h</option>
            </select>
            </label>
        </div>
        <button id="stations-search-btn" type="button">Buscar gasolineras</button>
        <button id="search-nearby" type="button" class="desktop-only">Cerca de mí</button>
        </div>
        <div id="stations-progress" hidden><span></span></div>
        <p id="stations-status" role="status" aria-live="polite"></p>


        <p id="geo-fallback" hidden>
            No hemos podido acceder a tu ubicación. Puedes buscar por municipio o dirección arriba, o
            <button id="geo-retry" type="button">reintentar la ubicación</button>.
        </p>

        <section id="view-list">
            <p id="stations-geocoded-note" hidden></p>
            <p id="stations-also-note" hidden></p>
            <div id="stations-head" class="desktop-only" aria-hidden="true">
                <span>Gasolinera</span>
                <span id="stations-head-primary">Gasóleo A</span>
                <span></span>
            </div>
            <ul id="stations-list"></ul>
            <p id="stations-empty" hidden>No hay gasolineras que coincidan con la búsqueda.</p>
            <nav id="stations-pagination" hidden aria-label="Paginación de resultados">
                <button id="pagination-prev" type="button" class="pill">« Anterior</button>
                <span id="pagination-status"></span>
                <button id="pagination-next" type="button" class="pill">Siguiente »</button>
            </nav>
<?php if (!$isNative): ?>
            <p id="support-note" data-nosnippet hidden>¿Te ha ahorrado dinero? <a href="https://ko-fi.com/ygarrido" target="_blank" rel="noopener noreferrer" data-support>Apóyame</a></p>
<?php endif; ?>
        </section>

        <section id="view-map">
            <div id="map-controls">
                <button id="map-toggle" type="button" class="pill" aria-pressed="false">Ocultar mapa</button>
                <button id="heatmap-toggle" type="button" class="pill" aria-pressed="false">Mapa de calor de precio</button>
                <button id="locate-me" type="button" class="pill">Mi ubicación</button>
                <button id="map-show-all" type="button" class="pill" hidden>Ver todas</button>
            </div>
            <div id="map-wrap">
                <div id="map"></div>
                <div id="map-legend">
                    <span>Barata</span>
                    <span id="map-legend-gradient"></span>
                    <span>Cara</span>
                </div>
            </div>
            <p id="map-note" hidden></p>
        </section>

        <section id="view-route" hidden>
            <p class="offline-only offline-block" role="status">Sin conexión: la ruta usa los datos guardados. Si un lugar no aparece, necesitará conexión para encontrarlo.</p>
            <div class="garage-card" id="route-form-card">
                <h3>¿A dónde vas?</h3>
                <form id="route-form" autocomplete="off">
                    <div class="route-field">
                        <label for="route-from">Desde</label>
                        <div class="route-input">
                            <input id="route-from" type="search" placeholder="Tu ubicación, pueblo o calle" autocomplete="off">
                            <button id="route-from-here" type="button" class="pill">Mi ubicación</button>
                        </div>
                        <ul id="route-from-suggestions" class="route-suggestions" hidden></ul>
                    </div>
                    <div class="route-field">
                        <div class="route-label-row">
                            <label for="route-to">Destino</label>
                            <button id="route-swap" type="button" class="btn-icon" aria-label="Intercambiar origen y destino">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="7 4 7 20"/><polyline points="3 8 7 4 11 8"/><polyline points="17 20 17 4"/><polyline points="13 16 17 20 21 16"/></svg>
                            </button>
                        </div>
                        <div class="route-input">
                            <input id="route-to" type="search" placeholder="Pueblo, ciudad o calle" autocomplete="off">
                        </div>
                        <ul id="route-to-suggestions" class="route-suggestions" hidden></ul>
                    </div>
                    <label class="garage-check"><input type="checkbox" id="route-avoid-tolls"> Evitar peajes</label>
                    <details id="route-settings">
                    <summary>Ajustes: desvío y orden</summary>
                    <div class="route-options">
                        <label>Desvío máximo
                            <select id="route-detour">
                                <option value="1">1 km</option>
                                <option value="2" selected>2 km</option>
                                <option value="5">5 km</option>
                            </select>
                        </label>
                        <label>Ordenar
                            <select id="route-sort">
                                <option value="along">Por el camino</option>
                                <option value="price">Más barata</option>
                            </select>
                        </label>
                        <label>Mostrar
                            <select id="route-show">
                                <option value="mix">Las más baratas de cada tramo</option>
                                <option value="all">Todas las del camino</option>
                            </select>
                        </label>
                    </div>
                    </details>
                    <button id="route-submit" type="submit" class="pill pill--primary">Calcular ruta</button>
                    <p id="route-status" class="garage-note" role="status"></p>
                    <div id="route-progress" hidden><span id="route-progress-bar"></span></div>
                </form>
            </div>

            <div id="route-map-wrap">
                <div id="route-map"></div>
                <p class="garage-note">Toca el mapa para elegir el destino. Rutas calculadas en tu dispositivo con datos de © OpenStreetMap, sin tráfico en tiempo real.</p>
            </div>

            <div id="route-result" hidden>
                <div class="garage-card">
                    <div class="garage-tiles">
                        <div><small>Distancia</small><strong id="route-distance">—</strong></div>
                        <div><small>Tiempo estimado</small><strong id="route-duration">—</strong></div>
                        <div><small>Coste estimado</small><strong id="route-cost">—</strong><small id="route-cost-note"></small></div>
                        <div><small>Gasolineras en ruta</small><strong id="route-count">—</strong></div>
                    </div>
                    <p id="route-toll" class="garage-note" hidden>La ruta incluye tramos de peaje.</p>
                    <p id="route-border" class="garage-note" hidden></p>
                    <div class="garage-actions">
                        <button id="route-navigate" type="button" class="pill pill--primary">Iniciar en Google Maps</button>
                        <button id="route-clear-stop" type="button" class="pill" hidden>Quitar la parada</button>
                    </div>
                </div>

                <div class="garage-card" id="route-refuel-card">
                    <h3>Dónde repostar</h3>
                    <div id="route-tank-row">
                        <label for="route-tank">Depósito ahora: <strong id="route-tank-value">50 %</strong></label>
                        <input id="route-tank" type="range" min="0" max="100" step="5" value="50">
                    </div>
                    <p id="route-refuel-advice"></p>
                    <button id="route-refuel-go" type="button" class="pill pill--primary" hidden>Parar en esta gasolinera</button>
                </div>

                <div class="garage-card">
                    <h3>Gasolineras del camino</h3>
                    <ul id="route-stations"></ul>
                    <button id="route-more" type="button" class="pill" hidden>Ver más</button>
                    <p id="route-stations-empty" class="garage-note" hidden>No hay gasolineras con ese carburante a esa distancia de la ruta. Prueba con un desvío mayor.</p>
                </div>
            </div>
        </section>

        <section id="view-garage" hidden>
            <div id="garage-ios-note" class="garage-card" hidden>
                <h3>En iPhone, instálala para no perder tus datos</h3>
                <p>Si abres la web en Safari y pasas una semana sin usarla, Safari puede borrar tus coches y repostajes. Para evitarlo, pulsa «Compartir» y «Añadir a pantalla de inicio», o guarda una copia con «Exportar copia».</p>
            </div>
            <div id="garage-empty" class="garage-card">
                <h3>Tu garaje</h3>
                <p>Empieza con un coche nuevo o recupera tus datos importando una copia de seguridad. Así conocerás tu consumo real, cuánto gastas al mes y hasta dónde llegas con lo que queda en el depósito. Todo se guarda solo en este dispositivo.</p>
                <div class="garage-actions">
                    <button id="garage-add-first" type="button" class="pill pill--primary">Coche nuevo desde cero</button>
                    <button id="garage-import-first" type="button" class="pill">Importar una copia</button>
                </div>
            </div>
            <div id="garage-main" hidden>
                <div id="garage-vehicles" role="tablist" aria-label="Tus coches"></div>
                <div class="garage-card" id="garage-vehicle-card">
                    <div class="garage-vehicle-head">
                        <div>
                            <strong id="garage-vehicle-name"></strong>
                            <small id="garage-vehicle-fuel"></small>
                        </div>
                        <button id="garage-edit" type="button" class="pill">Editar</button>
                    </div>
                    <div id="garage-tank">
                        <div id="garage-tank-bar"><span id="garage-tank-fill"></span></div>
                        <p id="garage-tank-text"></p>
                    </div>
                    <div class="garage-tiles">
                        <div><small>Consumo medio</small><strong id="garage-consumption">—</strong><small id="garage-consumption-source"></small></div>
                        <div><small>Coste por km</small><strong id="garage-cost-km">—</strong></div>
                        <div><small>Gasto este mes</small><strong id="garage-month-spend">—</strong></div>
                        <div><small>Cuentakilómetros</small><strong id="garage-odometer-value">—</strong></div>
                    </div>
                    <div class="garage-actions">
                        <button id="garage-refuel" type="button" class="pill pill--primary">Anotar repostaje</button>
                        <button id="garage-odometer" type="button" class="pill">Actualizar km</button>
                    </div>
                </div>
                <div class="garage-col garage-col--main">
                <div class="garage-card">
                    <h3>Consumo real</h3>
                    <canvas id="garage-consumption-chart" height="160"></canvas>
                    <p id="garage-consumption-note" class="garage-note"></p>
                </div>
                <div class="garage-card">
                    <h3>Gasto por mes</h3>
                    <canvas id="garage-spend-chart" height="160"></canvas>
                </div>
                <div class="garage-card">
                    <h3>Lo que pagas frente a la media</h3>
                    <div class="garage-segment" role="group" aria-label="Periodo de la comparación">
                        <button id="garage-compare-day" type="button" class="pill" aria-pressed="true">Por repostaje</button>
                        <button id="garage-compare-week" type="button" class="pill" aria-pressed="false">Por semana</button>
                        <button id="garage-compare-month" type="button" class="pill" aria-pressed="false">Por mes</button>
                    </div>
                    <p id="garage-compare-empty" class="garage-note" hidden>Todavía no hay nada anotado. A la espera de tu primer repostaje.</p>
                    <canvas id="garage-price-chart" height="160"></canvas>
                    <p id="garage-savings" class="garage-note"></p>
                    <p id="garage-savings-zone" class="garage-note"></p>
                    <ul id="garage-compare-list"></ul>
                </div>
                <div class="garage-card">
                    <h3>Repostajes</h3>
                    <p id="garage-refuels-empty" class="garage-note">Todavía no has anotado ningún repostaje. Anota los llenos con los km del cuentakilómetros para calcular tu consumo real.</p>
                    <ul id="garage-refuels"></ul>
                    <button id="refuel-history-open" type="button" class="pill history-open" hidden>Ver todo el historial</button>
                </div>
                </div>
                <div class="garage-col garage-col--side">
                <div class="garage-card" id="garage-trips-card">
                    <h3>Viajes</h3>
                    <p class="garage-note desktop-only">Los viajes se graban con la app del móvil. Aquí ves los que traigas con una copia de seguridad.</p>
                    <div id="trip-live" hidden>
                        <div class="garage-tiles">
                            <div><small>Distancia</small><strong id="trip-live-distance">0,0 km</strong></div>
                            <div><small>Velocidad</small><strong id="trip-live-speed">0 km/h</strong></div>
                            <div><small>Tiempo</small><strong id="trip-live-time">0:00</strong></div>
                            <div><small>Media</small><strong id="trip-live-max">0 km/h</strong></div>
                        </div>
                    </div>
                    <div class="garage-actions">
                        <button id="trip-start" type="button" class="pill pill--primary">Empezar viaje</button>
                        <button id="trip-pause" type="button" class="pill" hidden>Pausar</button>
                        <button id="trip-stop" type="button" class="pill pill--danger" hidden>Terminar viaje</button>
                    </div>
                    <p id="trip-note" class="garage-note"></p>
                    <label class="garage-check" id="trip-auto-wrap" hidden><input type="checkbox" id="trip-auto"> Detectar mis viajes en coche automáticamente</label>
                    <div id="trip-bt-wrap" hidden>
                        <label class="garage-check"><input type="checkbox" id="trip-bt"> Empezar al conectarme al Bluetooth de mi coche</label>
                        <div id="trip-bt-picker" hidden>
                            <ul id="trip-bt-cars" class="trip-bt-cars" hidden></ul>
                            <div class="trip-bt-add">
                                <label>Añadir un dispositivo <select id="trip-bt-device"></select></label>
                                <button id="trip-bt-add" type="button" class="pill">Añadir</button>
                            </div>
                            <p class="garage-note" id="trip-bt-help"></p>
                        </div>
                    </div>
                    <div id="trip-permissions" hidden>
                        <p class="garage-note" id="trip-permissions-text"></p>
                        <div class="garage-actions">
                            <button id="trip-permissions-fix" type="button" class="pill">Dar permisos</button>
                            <button id="trip-battery" type="button" class="pill">Abrir ajustes de batería</button>
                        </div>
                    </div>
                    <ul id="trip-list"></ul>
                    <p id="trip-empty" class="garage-note">Todavía no hay viajes grabados.</p>
                    <button id="trip-history-open" type="button" class="pill history-open" hidden>Ver todo el historial</button>
                </div>
                <div class="garage-card" id="offline-maps-card" hidden>
                    <h3>Mapas sin conexión</h3>
                    <p class="garage-note">Descarga tu comunidad para ver el mapa sin datos. Se ven a partir del zoom 12; con conexión se sigue usando el mapa normal.</p>
                    <ul id="offline-maps-list"></ul>
                    <p id="offline-maps-note" class="garage-note" hidden></p>
                </div>
                <div class="garage-card">
                    <h3>Tu resumen</h3>
                    <p class="garage-note">Guarda en este dispositivo tu gasto, litros, consumo y dónde repostas más como imagen o PDF, o compártelo.</p>
                    <div class="garage-segment" role="group" aria-label="Periodo del resumen">
                        <button id="recap-month" type="button" class="pill" aria-pressed="true">Este mes</button>
                        <button id="recap-year" type="button" class="pill" aria-pressed="false">Este año</button>
                        <button id="recap-all" type="button" class="pill" aria-pressed="false">Todo</button>
                    </div>
                    <div class="garage-actions">
                        <button id="recap-image" type="button" class="pill pill--primary">Guardar imagen</button>
                        <button id="recap-pdf" type="button" class="pill">Guardar PDF</button>
                        <button id="recap-share" type="button" class="pill">Compartir imagen</button>
                    </div>
                    <p id="recap-note" class="form-error" hidden></p>
                </div>
                <div class="garage-card">
                    <h3>Copia de seguridad</h3>
                    <p class="garage-note">Tus coches, repostajes y viajes solo existen en este dispositivo. Guarda una copia de vez en cuando por si cambias de móvil.</p>
                    <label class="garage-check"><input type="checkbox" id="backup-include-trips" checked> Incluir los recorridos de los viajes</label>
                    <div class="garage-actions">
                        <button id="backup-export" type="button" class="pill">Exportar copia</button>
                        <button id="backup-import-btn" type="button" class="pill">Importar copia</button>
                        <input id="backup-import" type="file" accept="application/json,.json" hidden>
                    </div>
                    <p id="backup-note" class="garage-note" hidden></p>
                </div>
                </div>
            </div>
        </section>

        <section id="view-stats" hidden>
            <p class="offline-only offline-block" role="status">Las estadísticas necesitan conexión. Cuando vuelvas a tener internet se activarán solas.</p>
            <div class="stats-block" id="stats-filters">
                <h2 class="desktop-only stats-title">Estadísticas</h2>
                <h3>Filtros</h3>
                <div class="stats-controls">
                    <select id="stats-fuel" aria-label="Carburante para las estadísticas">
                        <option value="gasoleo_a">Gasóleo A</option>
                        <option value="gasolina_95_e5">Gasolina 95 E5</option>
                        <option value="gasoleo_premium">Gasóleo Premium</option>
                        <option value="gasolina_98_e5">Gasolina 98 E5</option>
                        <option value="adblue">AdBlue</option>
                        <option value="glp">GLP</option>
                        <optgroup label="Otras gasolinas y gasóleos">
                            <option value="gasolina_95_e5_premium">Gasolina 95 Premium</option>
                            <option value="gasoleo_b">Gasóleo B</option>
                            <option value="gasolina_95_e10">Gasolina 95 E10</option>
                            <option value="gasolina_98_e10">Gasolina 98 E10</option>
                            <option value="gasolina_95_e85">Gasolina 95 E85</option>
                        </optgroup>
                        <optgroup label="Alternativos y renovables">
                            <option value="diesel_renovable">Diésel Renovable</option>
                            <option value="gasolina_renovable">Gasolina Renovable</option>
                            <option value="biodiesel">Biodiésel</option>
                            <option value="bioetanol">Bioetanol</option>
                            <option value="gnc">Gas Natural Comprimido</option>
                            <option value="gnl">Gas Natural Licuado</option>
                            <option value="biogas_natural_comprimido">Biogás Natural Comprimido</option>
                            <option value="biogas_natural_licuado">Biogás Natural Licuado</option>
                            <option value="hidrogeno">Hidrógeno</option>
                        </optgroup>
                    </select>
                    <div id="stats-group-toggle" role="tablist">
                        <button type="button" class="pill" data-group="day" aria-pressed="true">Diario</button>
                        <button type="button" class="pill" data-group="month" aria-pressed="false">Mensual</button>
                    </div>
                </div>
                <div class="stats-date-range">
                    <label>Desde <input id="stats-from" type="date"></label>
                    <label>Hasta <input id="stats-to" type="date"></label>
                </div>
                <p id="stats-range-note"></p>
            </div>

            <div id="stats-kpis" class="desktop-only">
                <div class="stats-kpi"><small>Gasóleo A hoy</small><strong id="stats-kpi-a">—</strong><small id="stats-kpi-a-delta"></small></div>
                <div class="stats-kpi"><small>Gasolina 95 hoy</small><strong id="stats-kpi-95">—</strong><small id="stats-kpi-95-delta"></small></div>
                <div class="stats-kpi"><small>Provincia más barata</small><strong id="stats-kpi-cheap">—</strong><small id="stats-kpi-cheap-name"></small></div>
                <div class="stats-kpi"><small>Provincia más cara</small><strong id="stats-kpi-dear">—</strong><small id="stats-kpi-dear-name"></small></div>
            </div>

            <div class="stats-block" id="stats-national-block">
                <h3>Media nacional</h3>
                <p id="stats-national-variation"></p>
                <canvas id="stats-national-chart" height="180"></canvas>
            </div>

            <div class="stats-block">
                <h3>Comparativa entre carburantes</h3>
                <canvas id="stats-by-fuel-chart" height="220"></canvas>
            </div>

            <div class="stats-block" id="stats-province-block">
                <h3>Precio medio por provincia hoy</h3>
                <div id="stats-province-ranks" class="desktop-only">
                    <div>
                        <h4>Provincias más baratas</h4>
                        <ol id="stats-province-cheap"></ol>
                    </div>
                    <div>
                        <h4>Provincias más caras</h4>
                        <ol id="stats-province-dear"></ol>
                    </div>
                </div>
                <button id="stats-province-all" type="button" class="desktop-only link-button" aria-expanded="false">Ver las provincias</button>
                <div id="stats-province-chart-wrap">
                    <canvas id="stats-province-chart"></canvas>
                </div>
            </div>

            <div class="stats-block" id="stats-distribution-block">
                <h3>Distribución de precios hoy</h3>
                <p id="stats-distribution-note"></p>
                <canvas id="stats-distribution-chart" height="200"></canvas>
            </div>

            <div class="stats-block">
                <h3>Por gasolinera</h3>
                <div id="stats-station-search-wrap">
                    <input id="stats-station-search" type="search" placeholder="Buscar una gasolinera…" aria-label="Buscar gasolinera para sus estadísticas" autocomplete="off">
                    <ul id="stats-station-results"></ul>
                </div>
                <div id="stats-station-detail" hidden>
                    <p id="stats-station-name"></p>
                    <p id="stats-station-variation"></p>
                    <canvas id="stats-station-chart" height="180"></canvas>
                </div>
            </div>
        </section>

        <section id="view-about" hidden>
<?php if (!$isNative): ?>
            <div class="garage-card mobile-features-card desktop-only" id="mobile-features" data-nosnippet>
                <h3>Gasolinera+ en tu móvil</h3>
                <p class="garage-note">Estas funciones necesitan llevar el móvil encima, por eso no están en la web del ordenador:</p>
                <ul class="mobile-features">
                    <li><strong>Grabar viajes</strong> a mano o de forma automática al subir al coche, con su recorrido, distancia y velocidad.</li>
                    <li><strong>Repostar aquí</strong> desde la ficha de la gasolinera y <strong>actualizar los kilómetros</strong> en el surtidor.</li>
                    <li><strong>Avisos de bajada de precio</strong> de tus favoritas, aunque la app esté cerrada.</li>
                    <li><strong>Mapas sin conexión</strong> de tu comunidad para usar el mapa sin datos.</li>
                    <li><strong>Compartir tu resumen</strong> como imagen directamente desde el móvil.</li>
                </ul>
                <div class="store-blocks">
                    <div class="store-block">
                        <h4>Android</h4>
                        <p>La app completa, con todas las funciones de la lista.</p>
                        <a class="pill pill--primary" href="<?= $playStoreUrl ?>&amp;referrer=utm_source%3Dweb%26utm_medium%3Dinfo" target="_blank" rel="noopener">Descargar para Android</a>
                    </div>
                    <div class="store-block" id="store-iphone">
                        <h4>iPhone</h4>
                        <p>Ábrela en Safari, pulsa <strong>Compartir</strong> y después <strong>Añadir a pantalla de inicio</strong>. Se abre como una app. Los viajes automáticos, los avisos con la app cerrada y los mapas sin conexión son de la app de Android.</p>
                    </div>
                </div>
                <p class="garage-note">Tus repostajes y viajes del móvil se pueden ver aquí: exporta una copia en el móvil e impórtala en Coche.</p>
            </div>
<?php endif; ?>
<?php if (!$isNative && !empty($provinceLinks)):
    $reportBase = \Services\Seo::sectionUrl() . '/' . \Services\Seo::profile()['report'];
    $currentMonth = date('Y-m');
    $closedMonths = array_slice(array_values(array_filter($reportMonths, static fn(string $m): bool => $m < $currentMonth)), 0, 3);
?>
            <div class="garage-card reports-card">
                <h3><?= htmlspecialchars(\Services\Seo::t('seo.reports.card')) ?></h3>
                <p class="garage-note"><?= htmlspecialchars(\Services\Seo::t('seo.reports.intro')) ?></p>
                <ul class="reports-links">
                    <li><a href="<?= htmlspecialchars($reportBase) ?>"><?= htmlspecialchars(\Services\Seo::t('seo.reports.live')) ?></a></li>
<?php foreach ($closedMonths as $month): ?>
                    <li><a href="<?= htmlspecialchars($reportBase . '/' . $month) ?>"><?= htmlspecialchars(\Services\Seo::t('seo.archive.item', ['month' => \Services\Seo::monthYear($month . '-01')])) ?></a></li>
<?php endforeach; ?>
                    <li><a href="<?= htmlspecialchars($reportBase . '/' . \Services\Seo::profile()['archive']) ?>"><?= htmlspecialchars(\Services\Seo::t('seo.archive.link')) ?></a></li>
                </ul>
            </div>
<?php endif; ?>
<?php if (!$isNative && !empty($provinceLinks)): ?>
            <div class="garage-card province-card">
                <h3><?= htmlspecialchars(\Services\Seo::t('seo.areaIndex')) ?></h3>
                <ul class="province-links">
<?php foreach ($provinceLinks as $item): ?>
                    <li><a href="<?= htmlspecialchars(\Services\Seo::sectionUrl()) ?>/<?= htmlspecialchars($item['slug']) ?>"><?= htmlspecialchars($item['name']) ?></a></li>
<?php endforeach; ?>
                </ul>
            </div>
<?php endif; ?>
<?php if (!$isNative): ?>
            <div class="garage-card support-card" id="support-card" data-nosnippet>
                <h3>Gasolinera+ es gratis y sin anuncios</h3>
                <p>Si te ahorra dinero en cada depósito, puedes ayudarme a mantenerla.</p>
                <div class="support-options">
                    <a class="pill pill--primary" href="https://buy.stripe.com/28E3cv7ou1F04S0ekI9IQ00?client_reference_id=gasolinera-plus" target="_blank" rel="noopener noreferrer">Invítame a un café</a>
                    <a class="pill" href="https://ko-fi.com/ygarrido" target="_blank" rel="noopener noreferrer">Prefiero Ko-fi</a>
                </div>
                <p class="support-hint">Tú eliges cuánto. Con tarjeta, sin registrarte.</p>
            </div>
<?php endif; ?>
            <div class="garage-card about-card">
                <h3>Sobre el proyecto</h3>
                <p>Gasolinera+ es un proyecto independiente y sin ánimo de lucro. Los precios salen de los datos abiertos del Ministerio para la Transición Ecológica y los mapas son de OpenStreetMap.</p>
                <p><strong>Hecho por Yeray Garrido</strong></p>
                <div class="about-links">
                    <a class="pill" href="https://plusa.es/" target="_blank" rel="noopener">Plusa</a>
                    <a class="pill" href="https://www.linkedin.com/in/yeray-garrido" target="_blank" rel="noopener noreferrer">LinkedIn</a>
                    <a class="pill" href="https://www.yeraygarrido.dev/" target="_blank" rel="noopener noreferrer">Portfolio</a>
                    <a class="pill" href="https://github.com/Garridoparrayeray" target="_blank" rel="noopener noreferrer">GitHub</a>
                </div>
<?php if ($isNative): ?>
                <div class="about-links">
                    <a class="pill" href="https://buy.stripe.com/28E3cv7ou1F04S0ekI9IQ00?client_reference_id=gasolinera-plus-android" target="_blank" rel="noopener noreferrer">Invítame a un café</a>
                </div>
                <div class="about-links">
                    <a class="pill" href="https://ko-fi.com/ygarrido" target="_blank" rel="noopener noreferrer">Prefiero Ko-fi</a>
                </div>
<?php endif; ?>
                <div class="about-links">
                    <button id="legal-open" type="button" class="pill">Aviso legal y privacidad</button>
                </div>
            </div>
            <div class="garage-card permissions-card">
                <h3>Permisos y privacidad</h3>
                <p class="garage-note">Aquí ves qué permisos usa la app y puedes activarlos o desactivarlos. Los permisos del sistema solo se retiran desde los ajustes del móvil: te llevamos con el botón «Abrir ajustes».</p>
                <ul id="permissions-list"></ul>
                <p id="permissions-note" class="garage-note" hidden></p>
            </div>
            <div class="garage-card feedback-card">
                <h3>Sugerencias y errores</h3>
                <p class="garage-note">¿Algo no funciona o se te ocurre una mejora? Cuéntanoslo y lo revisaremos.</p>
                <div class="feedback-kinds" role="group" aria-label="Tipo de mensaje">
                    <button type="button" class="feedback-kind" data-kind="suggestion" aria-pressed="true">Sugerencia</button>
                    <button type="button" class="feedback-kind" data-kind="bug" aria-pressed="false">Error</button>
                    <button type="button" class="feedback-kind" data-kind="other" aria-pressed="false">Otro</button>
                </div>
                <select id="feedback-kind" hidden>
                    <option value="suggestion">Sugerencia</option>
                    <option value="bug">Error o algo que no funciona</option>
                    <option value="other">Otro comentario</option>
                </select>
                <div class="feedback-field">
                    <textarea id="feedback-message" rows="5" maxlength="1500" aria-label="Mensaje" placeholder="Cuéntanos qué ha pasado o qué te gustaría, y en qué pantalla."></textarea>
                    <span id="feedback-count" class="feedback-count">0 / 1500</span>
                </div>
                <label class="feedback-email" for="feedback-email">Tu correo <small>(opcional, solo si quieres respuesta)</small></label>
                <input type="email" id="feedback-email" class="feedback-email-input" maxlength="190" autocomplete="email" inputmode="email" placeholder="nombre@correo.com">
                <label class="feedback-tech-row"><input type="checkbox" id="feedback-tech" checked><span>Incluir datos técnicos <small>Versión, sistema y pantalla. Nunca tu ubicación ni tus datos.</small></span></label>
                <div class="feedback-actions">
                    <button id="feedback-send" type="button" class="pill pill--primary">Enviar</button>
                    <button id="feedback-copy" type="button" class="pill">Copiar mensaje</button>
                </div>
                <p id="feedback-note" class="feedback-note" hidden></p>
            </div>
            <div class="garage-card guide-card">
                <h3>Guía de uso</h3>
                <p class="garage-note">Lo esencial de cada pantalla. La guía completa, con imágenes y ejemplos, está en PDF.</p>
                <details>
                    <summary>Buscar gasolineras</summary>
                    <p>En Listado elige carburante, radio, orden y horario y pulsa «Buscar gasolineras». Puedes buscar por pueblo, calle, código postal o marca, incluso juntando palabras («repsol amorebieta»). Con tu ubicación activada, las marcas y calles solo salen dentro del radio elegido.</p>
                </details>
                <details>
                    <summary>La ficha, favoritas y comparador</summary>
                    <p>«Ver ficha» muestra todos los precios con su tendencia, el horario, la media de la zona y el gráfico de 14 días. Desde ahí la guardas en favoritas (con avisos de bajada de precio), la añades al comparador (hasta 5) o abres «Cómo llegar».</p>
                </details>
                <details>
                    <summary>Planificar una ruta</summary>
                    <p>En Ruta indica origen y destino, elige cuánto puedes desviarte y pulsa «Calcular ruta». Verás las gasolineras del camino, la más barata resaltada, y podrás recalcular pasando por una. Con tu coche añadido, la app te dice dónde parar según tu depósito.</p>
                </details>
                <details>
                    <summary>Tu coche y tus repostajes</summary>
                    <p>En Coche añade tu coche y anota cada repostaje con el asistente de seis pasos: gasolinera, fecha y precio, total, litros, kilómetros y comprobación. Puedes cancelar en cualquier paso. La app calcula tu consumo real, tu coste por kilómetro y lo que te queda en el depósito.</p>
                </details>
                <details>
                    <summary>Comparar con la media y tu resumen</summary>
                    <p>Compara lo que pagas con la media de España y de tu zona por repostaje, por semana o por mes. La tarjeta «Tu resumen» genera una imagen o un PDF con tu gasto, consumo y dónde repostas más.</p>
                </details>
                <details>
                    <summary>Permisos, viajes, sin conexión y copia de seguridad</summary>
                    <p>Graba viajes a mano o de forma automática. Sin conexión, la app usa los datos guardados. En «Permisos y privacidad» (arriba) activas o desactivas la ubicación y los avisos. Exporta una copia de seguridad de vez en cuando: tus datos solo están en tu dispositivo.</p>
                </details>
                <div class="about-links">
                    <a class="pill" href="https://gasolineraplus.app/docs/guia-usuario.pdf" target="_blank" rel="noopener noreferrer">Descargar la guía en PDF</a>
                </div>
            </div>
<?php if (!$isNative): ?>
        <section id="get-app" aria-labelledby="get-app-title" data-nosnippet>
            <h3 id="get-app-title">Gasolinera+ como app</h3>
            <p>Instálala para usarla sin navegador, con rutas, tu garaje y tus viajes.</p>
            <div id="get-app-actions">
                <a id="get-app-android" class="pill" href="<?= $playStoreUrl ?>&amp;referrer=utm_source%3Dweb%26utm_medium%3Dget-app" target="_blank" rel="noopener">Descargar para Android</a>
                <button id="get-app-ios" type="button" class="pill">Instalar en iPhone</button>
                <button id="get-app-desktop" type="button" class="pill" hidden>Instalar en el ordenador</button>
            </div>
            <p id="get-app-desktop-help" hidden>En Chrome o Edge, abre el menú del navegador y elige <strong>Instalar Gasolinera+</strong> (en Edge: <strong>Aplicaciones</strong> y después <strong>Instalar este sitio como una aplicación</strong>). Se abrirá en su propia ventana, con acceso directo en el menú Inicio.</p>
            <p id="get-app-ios-help" hidden>En Safari, pulsa <strong>Compartir</strong> y después <strong>Añadir a pantalla de inicio</strong>. Se abrirá como una app, a pantalla completa.</p>
        </section>
<?php endif; ?>
            <plusa-footer app="Gasolinera+" sector="energy" privacy="/privacidad.html" help="https://gasolineraplus.app/docs/guia-usuario.pdf" placement="app" extra-href="https://plusa.es/es/transparencia" extra-label="Gardentasuna / Transparencia"></plusa-footer>

        </section>

    </main>
<?php if (!$isNative): ?>

    <footer class="site-footer desktop-only">
        <div class="site-footer__cols">
            <div class="site-footer__brand">
                <span class="site-footer__name">GASOLINERA<span>+</span></span>
                <p>Precios de gasolina y diésel de toda España, actualizados cada día. Proyecto independiente y sin ánimo de lucro, hecho por Yeray Garrido.</p>
            </div>
            <nav aria-label="Secciones">
                <h2>Secciones</h2>
                <button type="button" data-view="list">Buscar gasolineras</button>
                <button type="button" data-view="route">Planificar una ruta</button>
                <button type="button" data-view="garage">Tu coche</button>
                <button type="button" data-view="stats">Estadísticas</button>
            </nav>
            <nav aria-label="La app">
                <h2>La app</h2>
                <a href="<?= $playStoreUrl ?>&amp;referrer=utm_source%3Dweb%26utm_medium%3Dmenu" target="_blank" rel="noopener">Descargar para Android</a>
                <button type="button" data-view="about" data-target="store-iphone">Instalar en iPhone</button>
                <a href="/docs/guia-usuario.pdf" target="_blank" rel="noopener">Guía de uso en PDF</a>
                <button type="button" data-view="about" data-target="feedback-message">Sugerencias y errores</button>
            </nav>
            <nav aria-label="Proyecto">
                <h2>Proyecto</h2>
                <a href="https://plusa.es/" target="_blank" rel="noopener">Plusa</a>
                <a href="https://www.linkedin.com/in/yeray-garrido" target="_blank" rel="noopener noreferrer">LinkedIn</a>
                <a href="https://www.yeraygarrido.dev/" target="_blank" rel="noopener noreferrer">Portfolio</a>
                <a href="https://github.com/Garridoparrayeray" target="_blank" rel="noopener noreferrer">GitHub</a>
                <a href="https://ko-fi.com/ygarrido" target="_blank" rel="noopener noreferrer" data-support>Apóyame</a>
                <button type="button" data-legal>Aviso legal y privacidad</button>
            </nav>
        </div>
        <div class="site-footer__bottom">
            <span>Precios: Ministerio para la Transición Ecológica · Mapas: © OpenStreetMap</span>
            <span>© 2026 Yeray Garrido</span>
        </div>
    </footer>
    <plusa-footer app="Gasolinera+" sector="energy" privacy="/privacidad.html" help="/docs/guia-usuario.pdf" placement="web" extra-href="https://plusa.es/es/transparencia" extra-label="Gardentasuna / Transparencia"></plusa-footer>
<?php endif; ?>

<?php if (!$isNative): ?>
    <dialog id="support-panel" aria-labelledby="support-title">
        <button id="support-close" class="btn-icon" type="button" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
        <h3 id="support-title">Apóyame</h3>
        <p>Gasolinera+ es gratis y sin anuncios. Si te ahorra dinero, puedes ayudarme a mantenerla.</p>
        <div class="support-options">
            <a class="pill pill--primary" href="https://buy.stripe.com/28E3cv7ou1F04S0ekI9IQ00?client_reference_id=gasolinera-plus" target="_blank" rel="noopener noreferrer">Invítame a un café</a>
            <a class="pill" href="https://ko-fi.com/ygarrido" target="_blank" rel="noopener noreferrer">Prefiero Ko-fi</a>
        </div>
        <p class="support-hint">Tú eliges cuánto. Con tarjeta, sin registrarte.</p>
    </dialog>
<?php endif; ?>

    <dialog id="legal-panel">
        <button id="legal-close" class="btn-icon" type="button" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
        <h3>Aviso Legal, Privacidad y Cookies</h3>
        <p>En estricto cumplimiento del <strong>Artículo 18 de la Constitución Española</strong> (derecho a la intimidad), el <strong>Reglamento General de Protección de Datos (RGPD)</strong>, la <strong>LSSI-CE</strong> y la <strong>Ley 37/2007 de reutilización de la información del sector público</strong>, informamos de lo siguiente:</p>
        <p><strong>Identidad del responsable:</strong> Proyecto independiente desarrollado sin ánimo de lucro por Yeray Garrido. Gasolinera+ no está afiliado ni respaldado por el Ministerio para la Transición Ecológica ni por ninguna marca de estaciones de servicio.</p>
        <p><strong>Privacidad y ubicación:</strong> Gasolinera+ <strong>no tiene cuentas ni guarda datos personales en ningún servidor</strong>. Si activas la ubicación, tus coordenadas se envían de forma puntual a nuestro servidor solo para buscar las gasolineras cercanas, sin guardarse; sin conexión, el cálculo se hace en tu dispositivo.</p>
        <p><strong>Garaje, viajes y rutas:</strong> tus coches, repostajes y viajes se guardan solo en tu dispositivo. En la app de Android, los viajes se graban con el GPS aunque bloquees el móvil (con una notificación mientras graba) y, si activas la detección automática, con los permisos de actividad física y ubicación «todo el tiempo»; esos recorridos nunca salen del móvil. Las rutas se calculan en tu dispositivo; solo las direcciones que no están en la lista de pueblos se buscan en Nominatim a través de nuestro servidor.</p>
        <p><strong>Analíticas:</strong> solo en la web usamos Vercel Web Analytics, sin cookies y con estadísticas agregadas y anónimas (<a href="https://vercel.com/docs/analytics/privacy-policy" target="_blank" rel="noopener noreferrer">política de Vercel</a>). La app no lleva analíticas. El servicio se aloja en Vercel, que procesa direcciones IP temporalmente por motivos técnicos y de seguridad.</p>
        <p><strong>Cookies y almacenamiento local:</strong> no usamos cookies de terceros ni de rastreo. El almacenamiento local (<code>localStorage</code> e <code>IndexedDB</code>) solo guarda lo que tú creas: favoritas, comparador, carburante elegido, avisos, garaje y viajes. Es técnicamente necesario (Art. 22.2 LSSI). Si borras los datos sin haber exportado una copia, se pierden.</p>
        <p><strong>Modo sin conexión:</strong> sin internet siguen funcionando la búsqueda con la última copia de precios, el garaje, los viajes y las rutas; el histórico, las tendencias y la comparación con la zona necesitan conexión.</p>
        <p><strong>Fuentes de datos y exención de responsabilidad:</strong> los precios se publican tal cual los facilita el Ministerio para la Transición Ecológica, con actualización diaria. Mapa, carreteras y pueblos: © OpenStreetMap contributors, licencia ODbL. Nombres de ciudades y pueblos del buscador: GeoNames, licencia CC BY 4.0. Las rutas, tiempos, consumos y costes son estimaciones sin tráfico en tiempo real, y las métricas de los viajes salen del GPS del móvil, no del coche. No garantizamos la exactitud ni la disponibilidad continua de estos datos, que pueden no coincidir con el precio real al repostar: la app es informativa y su uso es responsabilidad de quien la utiliza. <a href="/privacidad.html" target="_blank" rel="noopener">Política de privacidad completa</a>.</p>
        <p><strong>Contacto.</strong> <a href="https://www.yeraygarrido.dev/" target="_blank" rel="noopener noreferrer">yeraygarrido.dev</a></p>
    </dialog>

<?php
// En /stations/<id> la ficha sale rellena y abierta (el único h1 de la página es su título); en el resto, vacía y cerrada.
$card = array('id' => '', 'rotulo' => '', 'town' => '', 'address' => '', 'place' => '', 'hours' => '', 'week' => array(), 'fuels' => array(), 'updated' => '', 'directions' => '', 'othersTitle' => '', 'others' => array(), 'links' => array());
$cardTitleTag = 'div';
if ($stationCard !== null) {
    $card = $stationCard;
    $cardTitleTag = 'h1';
}
?>
    <dialog id="station-modal" data-country="<?= \Core\Country::code() ?>"<?php if ($stationCard !== null): ?> open data-prerender="<?= htmlspecialchars($card['id']) ?>"<?php endif; ?>>
        <div id="modal-top-actions">
            <button id="modal-close" class="btn-icon" type="button" aria-label="Cerrar">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
            </button>
            <button id="modal-share" class="btn-icon" type="button" aria-label="Compartir" hidden>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
            </button>
            <button id="modal-favorite-toggle" class="btn-icon" type="button" aria-label="Añadir a favoritas" aria-pressed="false">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20.5C12 20.5 3.5 15.4 3.5 9.5C3.5 6.5 5.8 4.5 8.5 4.5C10.1 4.5 11.3 5.3 12 6.5C12.7 5.3 13.9 4.5 15.5 4.5C18.2 4.5 20.5 6.5 20.5 9.5C20.5 15.4 12 20.5 12 20.5Z"/></svg>
            </button>
        </div>
        <<?= $cardTitleTag ?> class="modal-title"><span id="modal-rotulo" class="badge"><?= htmlspecialchars($card['rotulo']) ?></span><span id="modal-title-town" data-ideess="<?= htmlspecialchars($card['id']) ?>"<?php if ($card['town'] === ''): ?> hidden<?php endif; ?>><?= htmlspecialchars($card['town']) ?></span></<?= $cardTitleTag ?>>
        <p id="modal-direccion" class="modal-address"><?= htmlspecialchars($card['address']) ?></p>
        <p id="modal-municipio"><?= htmlspecialchars($card['place']) ?></p>
        <p id="modal-insight" class="modal-insight" data-ideess="<?= htmlspecialchars($stationInsightId) ?>"<?php if ($stationInsight === ''): ?> hidden<?php endif; ?>><?= htmlspecialchars($stationInsight) ?></p>
        <p id="modal-horario"><?= htmlspecialchars($card['hours']) ?></p>
        <ul id="modal-horario-week" class="hours-week"<?php if ($card['week'] === array()): ?> hidden<?php endif; ?>><?php foreach ($card['week'] as $cardLine): ?><li><span><?= htmlspecialchars($cardLine['label']) ?></span><strong><?= htmlspecialchars($cardLine['value']) ?></strong></li><?php endforeach; ?></ul>
        <ul id="modal-fuels"><?php foreach ($card['fuels'] as $cardFuel): ?><li><span><?= htmlspecialchars($cardFuel['label']) ?></span><span><?= htmlspecialchars($cardFuel['price']) ?></span></li><?php endforeach; ?></ul>
        <p id="modal-updated" data-ideess="<?= htmlspecialchars($card['id']) ?>"<?php if ($card['updated'] === ''): ?> hidden<?php endif; ?>><?= htmlspecialchars($card['updated']) ?></p>
        <p class="offline-only garage-note" role="status">Sin conexión: el histórico de precios y la comparación con la zona no están disponibles.</p>
        <div id="modal-zone-comparison"></div>
        <canvas id="modal-chart" height="140"></canvas>
        <div id="modal-actions">
            <button id="modal-route" type="button" class="pill pill--primary desktop-only">Ruta hasta aquí</button>
            <a id="modal-directions" class="pill" target="_blank" rel="noopener"<?php if ($card['directions'] !== ''): ?> href="<?= htmlspecialchars($card['directions']) ?>"<?php endif; ?>><span class="tab-mobile">Cómo llegar</span><span class="tab-desktop">Abrir en Google Maps</span></a>
            <button id="modal-compare-toggle" type="button" class="pill">Añadir a comparar</button>
            <button id="modal-refuel" type="button" class="pill">Repostar aquí</button>
        </div>
        <nav id="modal-nearby" data-ideess="<?= htmlspecialchars($card['id']) ?>"<?php if ($card['others'] !== array()): ?> aria-labelledby="modal-nearby-title"<?php endif; ?><?php if ($card['links'] === array()): ?> hidden<?php endif; ?>>
<?php if ($card['others'] !== array()): ?>
            <h2 id="modal-nearby-title"><?= htmlspecialchars($card['othersTitle']) ?></h2>
            <ul>
<?php foreach ($card['others'] as $cardOther): ?>
                <li><a href="<?= htmlspecialchars($cardOther['href']) ?>" data-station="<?= htmlspecialchars($cardOther['id']) ?>"><strong><?= htmlspecialchars($cardOther['name']) ?></strong><small><?= htmlspecialchars($cardOther['address']) ?></small></a><span><?= htmlspecialchars($cardOther['price']) ?></span></li>
<?php endforeach; ?>
            </ul>
<?php endif; ?>
<?php if ($card['links'] !== array()): ?>
            <p><?php foreach ($card['links'] as $cardIndex => $cardLink): ?><?php if ($cardIndex > 0): ?> · <?php endif; ?><a href="<?= htmlspecialchars($cardLink['href']) ?>"><?= htmlspecialchars($cardLink['text']) ?></a><?php endforeach; ?></p>
<?php endif; ?>
        </nav>
    </dialog>

    <dialog id="vehicle-dialog">
        <form id="vehicle-form" method="dialog">
            <h3 id="vehicle-dialog-title">Tu coche</h3>
            <label>Nombre <input id="vehicle-name" type="text" maxlength="40" required placeholder="Por ejemplo, el Golf de casa"></label>
            <label>Carburante <select id="vehicle-fuel" required></select></label>
            <label><span id="vehicle-tank-label">Capacidad del depósito (L)</span> <input id="vehicle-tank" type="number" min="5" max="300" step="1" required></label>
            <label><span id="vehicle-homologated-label">Consumo homologado (L/100 km)</span> <input id="vehicle-homologated" type="number" min="1" max="40" step="0.1" required></label>
            <fieldset class="vehicle-look">
                <legend>Icono y color</legend>
                <div id="vehicle-icons" class="vehicle-choices" role="radiogroup" aria-label="Icono"></div>
                <div id="vehicle-colors" class="vehicle-choices" role="radiogroup" aria-label="Color"></div>
            </fieldset>
            <label>Kilómetros actuales <input id="vehicle-odometer" type="number" min="0" step="1" required></label>
            <label>Combustible en el depósito ahora
                <select id="vehicle-level">
                    <option value="">Sin indicar</option>
                    <option value="100">Lleno</option>
                    <option value="75">Tres cuartos</option>
                    <option value="50">Medio</option>
                    <option value="25">Un cuarto</option>
                    <option value="10">Reserva</option>
                </select>
            </label>
            <p class="garage-note">Es tu punto de partida para calcular cuánto te queda. Puedes dejarlo sin indicar; se ajusta solo cuando llenes el depósito.</p>
            <p id="vehicle-error" class="form-error" hidden></p>
            <div class="dialog-actions">
                <button id="vehicle-delete" type="button" class="pill pill--danger" hidden>Borrar coche</button>
                <button id="vehicle-cancel" type="button" class="pill">Cancelar</button>
                <button id="vehicle-save" type="submit" class="pill pill--primary">Guardar</button>
            </div>
        </form>
    </dialog>

    <dialog id="refuel-dialog">
        <form id="refuel-form" method="dialog">
            <h3 id="refuel-title">Anotar repostaje</h3>
            <p id="refuel-progress" class="garage-note"></p>

            <section class="refuel-step" data-step="1">
                <h4>1. Buscar gasolinera</h4>
                <p id="refuel-station" class="garage-note" hidden></p>
                <div id="refuel-picker">
                    <ul id="refuel-station-results" class="route-suggestions" hidden></ul>
                    <label>Gasolinera <input id="refuel-station-search" type="search" placeholder="Busca por nombre, calle o municipio" autocomplete="off"></label>
                    <div class="refuel-inline">
                        <button id="refuel-station-clear" type="button" class="pill" hidden>Quitar la gasolinera</button>
                    </div>
                    <p class="garage-note">Si no te acuerdas, puedes seguir sin nombre. Con el nombre, tu resumen dirá dónde repostas más y a qué precio.</p>
                </div>
            </section>

            <section class="refuel-step" data-step="2">
                <h4>2. Fecha y hora</h4>
                <label>Fecha y hora <input id="refuel-date" type="datetime-local" required></label>
                <label><span id="refuel-price-label">Precio (€/L)</span> <input id="refuel-price" type="number" min="0.1" step="0.001" required></label>
                <p id="refuel-price-note" class="garage-note"></p>
            </section>

            <section class="refuel-step" data-step="3">
                <h4>3. Total pagado</h4>
                <label>Total pagado (€) <input id="refuel-total" type="number" min="0.1" step="0.01" required></label>
            </section>

            <section class="refuel-step" data-step="4">
                <h4>4. Litros</h4>
                <p id="refuel-liters-ask" class="refuel-confirm refuel-ask"></p>
                <div class="refuel-inline refuel-confirm">
                    <button id="refuel-liters-yes" type="button" class="pill pill--primary">Sí, es correcto</button>
                    <button id="refuel-liters-edit" type="button" class="pill">No, editar</button>
                </div>
            </section>

            <section class="refuel-step" data-step="4.5">
                <h4>Editar <span id="refuel-liters-title">litros</span></h4>
                <label><span id="refuel-liters-label">Litros</span> <input id="refuel-liters" type="number" min="0.1" step="0.01" required></label>
                <div class="refuel-inline refuel-confirm">
                    <button id="refuel-liters-ok" type="button" class="pill pill--primary">OK</button>
                    <button id="refuel-liters-back" type="button" class="pill">Atrás</button>
                </div>
            </section>

            <section class="refuel-step" data-step="5">
                <h4>5. Kilómetros</h4>
                <label>Kilómetros del cuentakilómetros <input id="refuel-odometer" type="number" min="0" step="1" required></label>
                <p id="refuel-odometer-note" class="garage-note"></p>
            </section>

            <section class="refuel-step" data-step="5.5">
                <h4>Revisa los kilómetros</h4>
                <p id="refuel-km-warning" class="refuel-ask"></p>
                <div class="refuel-inline refuel-confirm">
                    <button id="refuel-km-yes" type="button" class="pill pill--primary">Sí, son correctos</button>
                    <button id="refuel-km-fix" type="button" class="pill">Corregir</button>
                </div>
            </section>

            <section class="refuel-step" data-step="6">
                <h4>6. Comprueba que todo es correcto</h4>
                <ul id="refuel-review" class="refuel-review"></ul>
                <label class="garage-check"><input id="refuel-full" type="checkbox" checked> He llenado el depósito</label>
                <p id="refuel-full-hint" class="garage-note" hidden></p>
                <label id="refuel-missed-row" class="garage-check"><input id="refuel-missed" type="checkbox"> <span id="refuel-missed-text">Me salté anotar algún repostaje antes de este</span></label>
            </section>

            <section class="refuel-step refuel-done" data-step="7">
                <h4>¡Repostaje guardado!</h4>
                <p id="refuel-done-text" class="garage-note"></p>
                <button id="refuel-done-close" type="button" class="pill pill--primary">Cerrar</button>
            </section>

            <p id="refuel-error" class="form-error" hidden></p>
            <div class="dialog-actions" id="refuel-actions">
                <button id="refuel-save" type="submit" class="pill pill--primary">Guardar</button>
                <button id="refuel-next" type="button" class="pill pill--primary">Siguiente</button>
                <button id="refuel-back" type="button" class="pill">Atrás</button>
                <button id="refuel-delete" type="button" class="pill pill--danger" hidden>Borrar</button>
                <button id="refuel-cancel" type="button" class="pill">Cancelar</button>
            </div>
        </form>
    </dialog>

    <button id="trip-rec-chip" type="button" hidden aria-label="Volver al viaje en curso">
        <span id="trip-rec-dot"></span>
        <span id="trip-rec-chip-text">EN CURSO</span>
    </button>

    <div id="trip-drive" role="dialog" aria-label="Viaje en curso" hidden>
        <div id="trip-drive-top">
            <span id="trip-drive-status"><span id="trip-drive-dot"></span><span id="trip-drive-label">GRABANDO</span></span>
            <button id="trip-drive-min" type="button">Minimizar</button>
        </div>
        <div id="trip-drive-main">
            <div id="trip-drive-speed">0</div>
            <div id="trip-drive-unit">km/h</div>
            <div id="trip-drive-bar" aria-hidden="true"><span id="trip-drive-bar-fill"></span></div>
        </div>
        <div id="trip-drive-stats">
            <div><small>Distancia</small><strong id="trip-drive-distance">0,0</strong><em>km</em></div>
            <div><small>Tiempo</small><strong id="trip-drive-time">0:00</strong></div>
            <div><small>Media</small><strong id="trip-drive-max">0</strong><em>km/h</em></div>
        </div>
        <p id="trip-drive-hint"></p>
        <div id="trip-drive-actions">
            <button id="trip-drive-pause" type="button">Pausar</button>
            <button id="trip-drive-stop" type="button">Terminar viaje</button>
        </div>
    </div>

    <dialog id="trip-summary">
        <h3 id="trip-summary-title">Viaje guardado</h3>
        <div class="garage-tiles" id="trip-summary-tiles"></div>
        <div id="trip-summary-cars-wrap" hidden>
            <h4>¿Con qué coche ibas?</h4>
            <div id="trip-summary-cars"></div>
        </div>
        <div class="dialog-actions">
            <button id="trip-summary-close" type="button" class="pill pill--primary">Listo</button>
        </div>
    </dialog>

    <dialog id="trip-dialog">
        <button id="trip-dialog-close" class="btn-icon" type="button" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
        <h3 id="trip-dialog-title">Viaje</h3>
        <p id="trip-dialog-subtitle" class="garage-note"></p>
        <div id="trip-map"></div>
        <div id="trip-legend"><span>Lento</span><span id="trip-legend-gradient"></span><span>Rápido</span></div>
        <div class="garage-tiles" id="trip-metrics"></div>
        <h4>Velocidad</h4>
        <canvas id="trip-speed-chart" height="150"></canvas>
        <h4>Tiempo por tramos de velocidad</h4>
        <canvas id="trip-bands-chart" height="140"></canvas>
        <p id="trip-quality" class="garage-note"></p>
        <div class="dialog-actions">
            <button id="trip-delete" type="button" class="pill pill--danger">Borrar viaje</button>
        </div>
    </dialog>

    <dialog id="history-dialog" aria-labelledby="history-title">
        <button id="history-close" class="btn-icon" type="button" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
        <h3 id="history-title">Historial</h3>
        <div class="garage-segment" role="group" aria-label="Qué quieres ver">
            <button type="button" class="pill" data-history-kind="trips" aria-pressed="true">Viajes</button>
            <button type="button" class="pill" data-history-kind="refuels" aria-pressed="false">Repostajes</button>
        </div>
        <div class="history-range">
            <label>Desde <input id="history-from" type="date"></label>
            <label>Hasta <input id="history-to" type="date"></label>
        </div>
        <div class="history-presets" role="group" aria-label="Periodos rápidos">
            <button type="button" class="pill" data-history-days="30">30 días</button>
            <button type="button" class="pill" data-history-days="90">3 meses</button>
            <button type="button" class="pill" data-history-days="365">1 año</button>
            <button type="button" class="pill" data-history-days="0">Todo</button>
        </div>
        <p id="history-summary" class="garage-note" role="status"></p>
        <ul id="history-list"></ul>
        <button id="history-more" type="button" class="pill" hidden>Cargar más</button>
    </dialog>

    <dialog id="odometer-dialog">
        <form id="odometer-form" method="dialog">
            <h3>Kilómetros actuales</h3>
            <p class="garage-note">Mira el cuentakilómetros del coche. Sirve para estimar cuánto queda en el depósito.</p>
            <label>Kilómetros <input id="odometer-value" type="number" min="0" step="1" required></label>
            <p id="odometer-error" class="form-error" hidden></p>
            <div class="dialog-actions">
                <button id="odometer-cancel" type="button" class="pill">Cancelar</button>
                <button type="submit" class="pill pill--primary">Guardar</button>
            </div>
        </form>
    </dialog>

    <dialog id="favorites-panel">
        <button id="favorites-close" class="btn-icon" type="button" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
        <h3>Gasolineras favoritas</h3>
        <p id="favorites-empty">Añade gasolineras desde su ficha para tenerlas siempre a mano aquí.</p>
        <ul id="favorites-list"></ul>
        <label id="alerts-toggle-wrap"><input type="checkbox" id="alerts-toggle"> Avisarme cuando bajen de precio</label>
        <div id="alerts-options" hidden>
            <label id="alerts-threshold-wrap">Avisar si cambia al menos
                <select id="alerts-threshold" aria-label="Variación mínima del precio para avisar">
                    <option value="0.01">1 céntimo</option>
                    <option value="0.02">2 céntimos</option>
                    <option value="0.03" selected>3 céntimos</option>
                    <option value="0.05">5 céntimos</option>
                    <option value="0.10">10 céntimos</option>
                </select>
            </label>
            <label id="alerts-rises-wrap"><input type="checkbox" id="alerts-rises"> Avisarme también cuando suban</label>
        </div>
        <p id="alerts-note" hidden></p>
        <p class="drawer-note desktop-only">Los avisos cuando bajan de precio están en la app del móvil.</p>
    </dialog>

    <dialog id="compare-panel">
        <button id="compare-close" class="btn-icon" type="button" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
        </button>
        <h3>Comparar gasolineras</h3>
        <p class="drawer-subtitle desktop-only">El precio más bajo de cada carburante va resaltado.</p>
        <p id="compare-empty">Añade gasolineras desde su ficha o desde la lista para compararlas aquí, una junto a otra.</p>
        <div id="compare-table"></div>
    </dialog>

    <dialog id="privacy-panel" aria-labelledby="privacy-title">
        <div class="privacy-head">
            <h3 id="privacy-title">Privacidad</h3>
            <button id="privacy-close" type="button" class="pill">Cerrar</button>
        </div>
        <div id="privacy-body"></div>
    </dialog>

    <p id="toast" hidden></p>

    <script defer src="/vendor/leaflet/leaflet.js"></script>
    <script defer src="/vendor/markercluster/leaflet.markercluster.js"></script>
    <script defer src="/vendor/leaflet-heat/leaflet-heat.js"></script>
    <script defer src="/vendor/chartjs/chart.umd.js"></script>
<?php if ($isNative): ?>
    <script defer src="/vendor/protomaps-leaflet/protomaps-leaflet.js"></script>
<?php endif; ?>
    <script defer src="/js/i18n-data.js"></script>
    <script defer src="/js/country.js"></script>
    <script defer src="/js/native.js"></script>
    <script defer src="/js/splash.js"></script>
    <script defer src="/js/map-guard.js"></script>
    <script defer src="/js/offline-maps.js"></script>
    <script defer src="/js/background.js"></script>
    <script defer src="/js/alerts-store.js"></script>
    <script defer src="/js/notices-core.js"></script>
    <script defer src="/js/notices.js"></script>
    <script defer src="/js/bbox-grid.js"></script>
    <script defer src="/js/border-core.js"></script>
    <script defer src="/js/places-core.js"></script>
    <script defer src="/js/api.js"></script>
    <script defer src="/js/privacy.js"></script>
    <script defer src="/js/app.js"></script>
    <script defer src="/js/price-index-core.js"></script>
    <script defer src="/js/price-index.js"></script>
    <script defer src="/js/fuel-math.js"></script>
    <script defer src="/js/garage-store.js"></script>
    <script defer src="/js/backup.js"></script>
    <script defer src="/js/trip-metrics.js"></script>
    <script defer src="/js/recap.js"></script>
    <script defer src="/js/garage.js"></script>
    <script defer src="/js/trips.js"></script>
    <script defer src="/js/history.js"></script>
    <script defer src="/js/router-core.js"></script>
    <script defer src="/js/route.js"></script>
    <script defer src="/js/permissions.js"></script>
    <script defer src="/js/feedback.js"></script>
    <script type="module" src="/js/plusa-footer.js"></script>
<?php if (!$isNative): ?>
    <script>
        if ('serviceWorker' in navigator && !window.Capacitor) {
            window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js'));
        }
    </script>
<?php endif; ?>
</body>
</html>
