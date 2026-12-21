<?php

declare(strict_types=1);

// Italia: Ministero delle Imprese e del Made in Italy (MIMIT), Osservatorio Prezzi Carburanti.
// Dos ficheros CSV con separador "|": el registro de gasolineras y los precios de las 8:00.
const SOURCE_IT_STATIONS = 'https://www.mimit.gov.it/images/exportCSV/anagrafica_impianti_attivi.csv';
const SOURCE_IT_PRICES = 'https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv';
const SOURCE_IT_ATTEMPTS = 8;
// La copia hecha en casa (scripts/home/fetch-italy.sh) solo vale si es reciente. MIMIT publica el fichero una vez al día,
// con la extracción del día anterior, así que se admiten hasta 30 horas.
const ITALY_HOME_MAX_AGE_HOURS = 30;

const IT_PROVINCES = [
    'AG' => 'Agrigento', 'AL' => 'Alessandria', 'AN' => 'Ancona', 'AO' => 'Aosta', 'AP' => 'Ascoli Piceno',
    'AQ' => "L'Aquila", 'AR' => 'Arezzo', 'AT' => 'Asti', 'AV' => 'Avellino', 'BA' => 'Bari',
    'BG' => 'Bergamo', 'BI' => 'Biella', 'BL' => 'Belluno', 'BN' => 'Benevento', 'BO' => 'Bologna',
    'BR' => 'Brindisi', 'BS' => 'Brescia', 'BT' => 'Barletta-Andria-Trani', 'BZ' => 'Bolzano', 'CA' => 'Cagliari',
    'CB' => 'Campobasso', 'CE' => 'Caserta', 'CH' => 'Chieti', 'CL' => 'Caltanissetta', 'CN' => 'Cuneo',
    'CO' => 'Como', 'CR' => 'Cremona', 'CS' => 'Cosenza', 'CT' => 'Catania', 'CZ' => 'Catanzaro',
    'EN' => 'Enna', 'FC' => 'Forlì-Cesena', 'FE' => 'Ferrara', 'FG' => 'Foggia', 'FI' => 'Firenze',
    'FM' => 'Fermo', 'FR' => 'Frosinone', 'GE' => 'Genova', 'GO' => 'Gorizia', 'GR' => 'Grosseto',
    'IM' => 'Imperia', 'IS' => 'Isernia', 'KR' => 'Crotone', 'LC' => 'Lecco', 'LE' => 'Lecce',
    'LI' => 'Livorno', 'LO' => 'Lodi', 'LT' => 'Latina', 'LU' => 'Lucca', 'MB' => 'Monza e Brianza',
    'MC' => 'Macerata', 'ME' => 'Messina', 'MI' => 'Milano', 'MN' => 'Mantova', 'MO' => 'Modena',
    'MS' => 'Massa-Carrara', 'MT' => 'Matera', 'NA' => 'Napoli', 'NO' => 'Novara', 'NU' => 'Nuoro',
    'OR' => 'Oristano', 'PA' => 'Palermo', 'PC' => 'Piacenza', 'PD' => 'Padova', 'PE' => 'Pescara',
    'PG' => 'Perugia', 'PI' => 'Pisa', 'PN' => 'Pordenone', 'PO' => 'Prato', 'PR' => 'Parma',
    'PT' => 'Pistoia', 'PU' => 'Pesaro e Urbino', 'PV' => 'Pavia', 'PZ' => 'Potenza', 'RA' => 'Ravenna',
    'RC' => 'Reggio Calabria', 'RE' => "Reggio Emilia", 'RG' => 'Ragusa', 'RI' => 'Rieti', 'RM' => 'Roma',
    'RN' => 'Rimini', 'RO' => 'Rovigo', 'SA' => 'Salerno', 'SI' => 'Siena', 'SO' => 'Sondrio',
    'SP' => 'La Spezia', 'SR' => 'Siracusa', 'SS' => 'Sassari', 'SU' => 'Sud Sardegna', 'SV' => 'Savona',
    'TA' => 'Taranto', 'TE' => 'Teramo', 'TN' => 'Trento', 'TO' => 'Torino', 'TP' => 'Trapani',
    'TR' => 'Terni', 'TS' => 'Trieste', 'TV' => 'Treviso', 'UD' => 'Udine', 'VA' => 'Varese',
    'VB' => 'Verbano-Cusio-Ossola', 'VC' => 'Vercelli', 'VE' => 'Venezia', 'VI' => 'Vicenza', 'VR' => 'Verona',
    'VT' => 'Viterbo', 'VV' => 'Vibo Valentia',
];

function italianFuelSlug(string $name): ?string
{
    $n = mb_strtolower(trim($name));
    if ($n === '') {
        return null;
    }
    if (preg_match('/artico|alpin|gelo|igloo|invernal/u', $n)) {
        return null;
    }
    if (preg_match('/hvo|rehvo|bio ?diesel/u', $n)) {
        return 'diesel_renovable';
    }
    if ($n === 'gpl') {
        return 'glp';
    }
    if ($n === 'metano') {
        return 'gnc';
    }
    if ($n === 'gnl' || $n === 'l-gnc') {
        return 'gnl';
    }
    if ($n === 'benzina') {
        return 'gasolina_95_e5';
    }
    if ($n === 'gasolio') {
        return 'gasoleo_a';
    }
    if (preg_match('/benzina|blue super|hi-?q perform|v-?power|f-?101|verde speciale|energy 98|plus 98|ottani/u', $n)
        && !preg_match('/diesel|gasolio/u', $n)) {
        return 'gasolina_98_e5';
    }
    if (preg_match('/diesel|gasolio/u', $n)) {
        return 'gasoleo_premium';
    }
    return null;
}

function italianMinPrice(string $slug): float
{
    if ($slug === 'glp') {
        return 0.4;
    }
    if ($slug === 'gnc' || $slug === 'gnl') {
        return 0.8;
    }
    return 1.1;
}

/**
 * Si los datos de Italia vienen de la fuente principal o de la copia de casa ('principal' o 'casa'). Se acuerda al leer cada fichero.
 */
function italianVia(?string $set = null): string
{
    static $via = 'principal';
    if ($set !== null) {
        $via = $set;
    }
    return $via;
}

/**
 * Lee un fichero CSV de MIMIT ya descargado: separador «|», primera línea «Estrazione del AAAA-MM-DD» y después la cabecera.
 *
 * @return list<array<string, string>>
 */
function parseItalianCsv(string $body): array
{
    $lines = preg_split('/\r\n|\n|\r/', $body);
    array_shift($lines); // "Estrazione del AAAA-MM-DD"
    $header = array_map('trim', explode('|', (string)array_shift($lines)));
    $rows = [];
    foreach ($lines as $line) {
        if (trim($line) === '') {
            continue;
        }
        $cells = explode('|', $line);
        if (count($cells) < count($header)) {
            continue;
        }
        // Si un campo de texto lleva «|», el exceso se une al campo de la dirección.
        $cells = array_slice($cells, 0, count($header));
        $rows[] = array_combine($header, array_map('trim', $cells));
    }
    if (count($rows) < 1000) {
        throw new \RuntimeException('fichero italiano demasiado corto: ' . count($rows) . ' filas');
    }
    return $rows;
}

/**
 * La copia de casa de un fichero de MIMIT ($name: 'anagrafica' o 'prezzi'), o null si no hay, está caducada o no es válida.
 * El flujo la baja a la carpeta de ITALY_HOME_DIR (release home-it).
 *
 * @return list<array<string, string>>|null
 */
function italianHomeCsv(string $name): ?array
{
    $dir = getenv('ITALY_HOME_DIR');
    if ($dir === false || $dir === '' || !is_file($dir . '/home-it-meta.json') || !is_file($dir . '/home-it-' . $name . '.csv')) {
        return null;
    }
    $meta = json_decode((string)file_get_contents($dir . '/home-it-meta.json'), true);
    $fetched = null;
    if (is_array($meta) && isset($meta['fetched_at'])) {
        $fetched = strtotime((string)$meta['fetched_at']);
    }
    if (!$fetched) {
        fwrite(STDERR, "Aviso: la copia de casa de Italia no tiene fecha de descarga; se ignora.\n");
        return null;
    }
    $hours = (time() - $fetched) / 3600;
    if ($hours > ITALY_HOME_MAX_AGE_HOURS) {
        fwrite(STDERR, sprintf("Aviso: la copia de casa de Italia tiene %.1f horas (máximo %d); se ignora.\n", $hours, ITALY_HOME_MAX_AGE_HOURS));
        return null;
    }
    try {
        return parseItalianCsv((string)file_get_contents($dir . '/home-it-' . $name . '.csv'));
    } catch (\RuntimeException $e) {
        fwrite(STDERR, 'Aviso: la copia de casa de Italia (' . $name . ') no vale: ' . $e->getMessage() . "\n");
        return null;
    }
}

function italianCsv(string $url, string $homeName): array
{
    $lastError = null;
    for ($attempt = 1; $attempt <= SOURCE_IT_ATTEMPTS; $attempt++) {
        try {
            $body = \Core\Http::get($url, 120, ['User-Agent: Mozilla/5.0 (compatible; GasolineraPlus/1.0)']);
            return parseItalianCsv($body);
        } catch (\RuntimeException $e) {
            $lastError = $e;
            fwrite(STDERR, "Intento $attempt fallido: " . $e->getMessage() . "\n");
            sleep(min(30, 3 * $attempt));
        }
    }
    $home = italianHomeCsv($homeName);
    if ($home !== null) {
        fwrite(STDERR, "Aviso: MIMIT no responde ({$lastError->getMessage()}); se usa la copia de casa de «$homeName».\n");
        italianVia('casa');
        return $home;
    }
    throw $lastError;
}

function italianLabel(string $brand, string $name, string $town): string
{
    $brand = trim($brand);
    if ($brand !== '' && mb_strtolower($brand) !== 'pompe bianche') {
        return mb_strtoupper($brand);
    }
    if ($name === '') {
        $name = 'Stazione ' . $town;
    }
    return mb_strtoupper($name);
}

function fetchItaly(): array
{
    $osmHours = array_filter(osmData('it')['hours'], fn($hours) => $hours !== 'L-D: 24H');
    $stations = italianCsv(SOURCE_IT_STATIONS, 'anagrafica');
    $priceRows = italianCsv(SOURCE_IT_PRICES, 'prezzi');

    // Algunas filas traen el nombre del municipio en la columna de la provincia: se recupera
    // con la provincia que tienen las demás gasolineras de ese mismo municipio.
    $townProvince = [];
    foreach ($stations as $s) {
        if (isset(IT_PROVINCES[strtoupper($s['Provincia'] ?? '')])) {
            $townProvince[mb_strtoupper($s['Comune'])] = strtoupper($s['Provincia']);
        }
    }

    // Precio por gasolinera y carburante: autoservicio si existe; si no, el servido. Entre
    // varias marcas premium, la más barata. Descarta precios de más de 10 días.
    $limit = time() - SOURCE_MAX_PRICE_AGE_DAYS * 86400;
    $prices = [];
    foreach ($priceRows as $p) {
        $slug = italianFuelSlug($p['descCarburante'] ?? '');
        $price = (float)str_replace(',', '.', $p['prezzo'] ?? '0');
        if ($slug === null || $price < italianMinPrice($slug) || $price > 6 || abs($price - 1.0) < 0.0005) {
            continue; // sin carburante, fuera de rango o el 1,000 de relleno que algunos gestores ponen
        }
        $date = \DateTime::createFromFormat('d/m/Y H:i:s', $p['dtComu'] ?? '', new \DateTimeZone('Europe/Rome'));
        if ($date === false || $date->getTimestamp() < $limit) {
            continue;
        }
        $self = 1;
        if (($p['isSelf'] ?? '0') === '1') {
            $self = 0;
        }
        $id = $p['idImpianto'];
        $current = $prices[$id][$slug] ?? null;
        if ($current === null || $self < $current[0] || ($self === $current[0] && $price < $current[1])) {
            $prices[$id][$slug] = [$self, $price];
        }
    }

    $rows = [];
    foreach ($stations as $s) {
        $id = $s['idImpianto'];
        $lat = (float)$s['Latitudine'];
        $lon = (float)$s['Longitudine'];
        if ($lat < 35.0 || $lat > 48.0 || $lon < 6.0 || $lon > 19.0) {
            continue; // coordenadas ausentes o fuera de Italia
        }
        $town = trim($s['Comune']);
        $code = strtoupper($s['Provincia']);
        if (!isset(IT_PROVINCES[$code])) {
            $code = $townProvince[mb_strtoupper($town)] ?? '';
        }
        if ($code === '' || !isset($prices[$id])) {
            continue;
        }
        $rows[] = [
            'IDEESS' => (string)$id,
            'Rótulo' => italianLabel($s['Bandiera'] ?? '', $s['Nome Impianto'] ?? '', $town),
            'Dirección' => $s['Indirizzo'],
            'Localidad' => $town,
            'Municipio' => $town,
            'IDMunicipio' => mb_strtoupper($town),
            'Provincia' => IT_PROVINCES[$code],
            'IDProvincia' => $code,
            'IDCCAA' => '',
            'C.P.' => '',
            'Margen' => '',
            'Tipo Venta' => '',
            'Horario' => hoursOrOsm('', $osmHours, (string)$id),
            'Latitud' => (string)$lat,
            'Longitud (WGS84)' => (string)$lon,
            'prices' => array_map(fn($pair) => $pair[1], $prices[$id]),
        ];
    }
    return ['fecha' => snapshotNow(), 'estaciones' => $rows, 'via' => italianVia()];
}
