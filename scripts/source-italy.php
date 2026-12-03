<?php

declare(strict_types=1);

// Italia: Ministero delle Imprese e del Made in Italy (MIMIT), Osservatorio Prezzi Carburanti.
// Dos ficheros CSV con separador "|": el registro de gasolineras y los precios de las 8:00.
const SOURCE_IT_STATIONS = 'https://www.mimit.gov.it/images/exportCSV/anagrafica_impianti_attivi.csv';
const SOURCE_IT_PRICES = 'https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv';
const SOURCE_IT_ATTEMPTS = 8;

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

function italianCsv(string $url): array
{
    $lastError = null;
    for ($attempt = 1; $attempt <= SOURCE_IT_ATTEMPTS; $attempt++) {
        try {
            $body = \Core\Http::get($url, 120, ['User-Agent: Mozilla/5.0 (compatible; GasolineraPlus/1.0)']);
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
        } catch (\RuntimeException $e) {
            $lastError = $e;
            fwrite(STDERR, "Intento $attempt fallido: " . $e->getMessage() . "\n");
            sleep(min(30, 3 * $attempt));
        }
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
    $stations = italianCsv(SOURCE_IT_STATIONS);
    $priceRows = italianCsv(SOURCE_IT_PRICES);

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
    return ['fecha' => snapshotNow(), 'estaciones' => $rows];
}
