<?php

declare(strict_types=1);

ini_set('memory_limit', '1024M');

require __DIR__ . '/../api/Core/Http.php';
require __DIR__ . '/../api/Services/OpeningHours.php';
require __DIR__ . '/../api/Models/Search.php';
require __DIR__ . '/sources.php';

use Core\Http;

// El Ministerio movió el servicio a energia.serviciosmin.gob.es (el dominio antiguo devuelve 503 desde el 3 de
// diciembre de 2026). Se prueba primero el nuevo y, si falla, el antiguo.
const SOURCE_BASE = 'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/';
const SOURCE_BASE_LEGACY = 'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/';
const SOURCE_CURRENT = SOURCE_BASE . 'EstacionesTerrestres/';
const SOURCE_CURRENT_LEGACY = SOURCE_BASE_LEGACY . 'EstacionesTerrestres/';
const SOURCE_HIST_PREFIX = SOURCE_BASE . 'EstacionesTerrestresHist/';
const SOURCE_HIST_PREFIX_LEGACY = SOURCE_BASE_LEGACY . 'EstacionesTerrestresHist/';
const PRICE_HISTORY_RETENTION_DAYS = 10;
const NATIONAL_AVERAGE_FRESH_DAYS = 10;

function fieldStr(array $row, string $key): string
{
    if (isset($row[$key])) {
        return (string)$row[$key];
    }
    return '';
}

function main(array $argv): void
{
    $opts = parseArgs($argv);
    $mode = $opts['mode'];
    if ($mode !== 'daily' && $mode !== 'backfill' && $mode !== 'lite') {
        fwrite(STDERR, "Error: --mode debe ser 'daily', 'backfill' o 'lite'\n");
        exit(1);
    }

    $countries = countriesConfig();
    $country = $opts['country'];
    if (!isset($countries[$country])) {
        fwrite(STDERR, "Error: --country debe ser uno de: " . implode(', ', array_keys($countries)) . "\n");
        exit(1);
    }
    $output = $opts['output'];
    if ($output === null) {
        $output = __DIR__ . '/../' . $countries[$country]['db'];
    }
    $liteName = basename($countries[$country]['lite']);

    if ($mode === 'lite') {
        generateLiteJson($output, $liteName);
        return;
    }

    echo "== Gasolinera+ database build (mode=$mode) ==\n";
    echo "Output: $output\n";

    $pdo = openDatabase($output);
    ensureSchema($pdo);

    if ($mode === 'daily') {
        runDaily($pdo, $opts['source'], $country, (int)$countries[$country]['minStations']);
        $pdo = null;
        generateLiteJson($output, $liteName);
    } else {
        $days = $opts['days'];
        if ($days === null || $days < 1) {
            fwrite(STDERR, "Error: --mode=backfill requiere --days=N (N >= 1)\n");
            exit(1);
        }
        if ($country !== 'es') {
            fwrite(STDERR, "Error: el histórico solo existe para España\n");
            exit(1);
        }
        runBackfill($pdo, $days);
    }

    $size = filesize($output);
    printf("\nDatabase written to: %s\nFile size: %.1f MB\n", $output, $size / 1024 / 1024);
}

function parseArgs(array $argv): array
{
    $opts = ['mode' => 'daily', 'source' => null, 'output' => null, 'days' => null, 'country' => 'es'];
    foreach ($argv as $arg) {
        if (str_starts_with($arg, '--mode=')) {
            $opts['mode'] = substr($arg, 7);
        } elseif (str_starts_with($arg, '--source=')) {
            $opts['source'] = substr($arg, 9);
        } elseif (str_starts_with($arg, '--output=')) {
            $opts['output'] = substr($arg, 9);
        } elseif (str_starts_with($arg, '--country=')) {
            $opts['country'] = substr($arg, 10);
        } elseif (str_starts_with($arg, '--days=')) {
            $opts['days'] = (int)substr($arg, 7);
        }
    }
    return $opts;
}

function openDatabase(string $path): \PDO
{
    $pdo = new \PDO('sqlite:' . $path);
    $pdo->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
    $pdo->exec('PRAGMA journal_mode = WAL');
    return $pdo;
}

function ensureSchema(\PDO $pdo): void
{
    $pdo->exec('
        CREATE TABLE IF NOT EXISTS stations (
            ideess TEXT PRIMARY KEY,
            rotulo TEXT NOT NULL,
            direccion TEXT NOT NULL,
            localidad TEXT NOT NULL,
            municipio TEXT NOT NULL,
            municipio_id TEXT NOT NULL,
            provincia TEXT NOT NULL,
            provincia_id TEXT NOT NULL,
            ccaa_id TEXT NOT NULL,
            cp TEXT NOT NULL,
            margen TEXT NOT NULL DEFAULT \'\',
            tipo_venta TEXT NOT NULL DEFAULT \'\',
            horario_raw TEXT NOT NULL DEFAULT \'\',
            is_24h INTEGER NOT NULL DEFAULT 0,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            municipio_normalizado TEXT NOT NULL,
            direccion_normalizada TEXT NOT NULL,
            rotulo_normalizado TEXT NOT NULL,
            localidad_normalizada TEXT NOT NULL DEFAULT \'\',
            last_seen_date TEXT NOT NULL
        )
    ');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_stations_lat ON stations (lat)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_stations_lon ON stations (lon)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_stations_municipio ON stations (municipio_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_stations_municipio_norm ON stations (municipio_normalizado)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_stations_rotulo_norm ON stations (rotulo_normalizado)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_stations_localidad_norm ON stations (localidad_normalizada)');

    $pdo->exec('
        CREATE TABLE IF NOT EXISTS current_prices (
            ideess TEXT NOT NULL,
            carburante TEXT NOT NULL,
            precio REAL NOT NULL,
            fecha TEXT NOT NULL,
            PRIMARY KEY (ideess, carburante)
        )
    ');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_current_prices_carburante ON current_prices (carburante, precio)');

    $pdo->exec('
        CREATE TABLE IF NOT EXISTS price_history (
            ideess TEXT NOT NULL,
            fecha TEXT NOT NULL,
            carburante TEXT NOT NULL,
            precio REAL NOT NULL,
            PRIMARY KEY (ideess, fecha, carburante)
        )
    ');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_history_station_fuel ON price_history (ideess, carburante, fecha DESC)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_history_zone_lookup ON price_history (fecha, carburante)');

    
    
    
    
    
    
    $pdo->exec('
        CREATE TABLE IF NOT EXISTS national_price_history (
            fecha TEXT NOT NULL,
            carburante TEXT NOT NULL,
            media REAL NOT NULL,
            estaciones INTEGER NOT NULL,
            PRIMARY KEY (fecha, carburante)
        )
    ');

    $pdo->exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
}

function parseSpanishDecimal(string $value): ?float
{
    $value = trim($value);
    if ($value === '') {
        return null;
    }
    return (float)str_replace(',', '.', $value);
}

function feedDateToIso(string $fecha): string
{
    $datePart = explode(' ', $fecha)[0];
    [$d, $m, $y] = explode('/', $datePart);
    return sprintf('%04d-%02d-%02d', (int)$y, (int)$m, (int)$d);
}

function isoDateToHistParam(string $isoDate): string
{
    [$y, $m, $d] = explode('-', $isoDate);
    return sprintf('%s-%s-%s', $d, $m, $y);
}

function fetchSnapshot(string $url): array
{
    // La dirección nueva del Ministerio a veces no llega a conectar desde GitHub y esperaba 60 s antes de pasar a la siguiente: 10 s de conexión bastan.
    $body = Http::get($url, 60, [], 10);
    $data = json_decode($body, true);
    if (!is_array($data) || !isset($data['ListaEESSPrecio']) || !is_array($data['ListaEESSPrecio'])) {
        throw new \RuntimeException("respuesta inesperada de $url (no es el JSON de precios esperado)");
    }
    $fecha = '';
    if (isset($data['Fecha'])) {
        $fecha = $data['Fecha'];
    }
    return ['fecha' => $fecha, 'estaciones' => $data['ListaEESSPrecio']];
}

/** Descarga el primer origen que responda; un error HTTP o de red pasa al siguiente. */
function fetchSnapshotFirst(array $urls): array
{
    $lastError = null;
    foreach ($urls as $url) {
        try {
            return fetchSnapshot($url);
        } catch (\RuntimeException $e) {
            $lastError = $e;
            fwrite(STDERR, "Aviso: $url no respondió ({$e->getMessage()}); se prueba el siguiente origen.\n");
        }
    }
    throw $lastError;
}

function loadFuelPrices(array $row): array
{
    if (isset($row['prices'])) {
        return $row['prices'];
    }
    static $fieldMap = null;
    if ($fieldMap === null) {
        $fieldMap = fuelSourceMap('es');
    }
    $prices = [];
    foreach ($row as $field => $value) {
        if (!str_starts_with($field, 'Precio ')) {
            continue;
        }
        $price = parseSpanishDecimal((string)$value);
        if ($price === null) {
            continue;
        }
        if (!isset($fieldMap[$field])) {
            fwrite(STDERR, "Aviso: campo de carburante no mapeado en config/fuels.json: \"$field\" (ignorado)\n");
            continue;
        }
        $prices[$fieldMap[$field]] = $price;
    }
    return $prices;
}

function detectIs24h(string $horario): bool
{
    return \Services\OpeningHours::isAlwaysOpen($horario);
}

function fetchCountrySnapshot(?string $source, string $country, \PDO $pdo): array
{
    if ($source !== null && is_file($source) && $country !== 'es') {
        return json_decode((string)file_get_contents($source), true);
    }
    if ($country === 'pt') {
        return fetchPortugal($pdo);
    }
    if ($country === 'fr') {
        return fetchFrance($pdo);
    }
    if ($country === 'it') {
        return fetchItaly();
    }
    if ($source === null) {
        try {
            return fetchSnapshotFirst([SOURCE_CURRENT, SOURCE_CURRENT_LEGACY]);
        } catch (\RuntimeException $e) {
            // Orden: REST (2 direcciones) → copia de casa del REST (con identificadores reales) → XLS del Geoportal → copia de casa del XLS.
            fwrite(STDERR, "Aviso: el REST del Ministerio no responde ({$e->getMessage()}); se prueba la copia de casa y el XLS del Geoportal.\n");
            $home = spainHomeJson();
            if ($home !== null) {
                return $home;
            }
            try {
                return fetchSpainXls($pdo, $e);
            } catch (\RuntimeException $xlsError) {
                $homeXls = spainHomeXls($pdo);
                if ($homeXls !== null) {
                    return $homeXls;
                }
                throw $xlsError;
            }
        }
    }
    return fetchLocalOrRemote($source);
}

function runDaily(\PDO $pdo, ?string $source, string $country, int $minStations): void
{
    echo "Descargando snapshot actual ($country)...\n";
    $snapshot = fetchCountrySnapshot($source, $country, $pdo);
    $fechaIso = feedDateToIso($snapshot['fecha']);
    $total = count($snapshot['estaciones']);
    echo "Fecha del snapshot: $fechaIso ($total estaciones)\n";
    if ($total < $minStations) {
        fwrite(STDERR, "Error: solo $total estaciones (mínimo $minStations). No se toca la base de datos.\n");
        exit(1);
    }

    applySnapshot($pdo, $snapshot['estaciones'], $fechaIso, true);
    if ($country === 'es' && !in_array($snapshot['via'] ?? 'principal', ['xls', 'casa-xls'], true)) {
        $reconciled = reconcileProvisionalStations($pdo);
        if ($reconciled > 0) {
            echo "$reconciled gasolineras provisionales (creadas desde el XLS) sustituidas por la real\n";
        }
    }

    $stmt = $pdo->prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    $stmt->execute(['last_snapshot_date', $fechaIso]);
    $stmt->execute(['source_updated_at', $snapshot['fecha']]);
    $stmt->execute(['source_via', $snapshot['via'] ?? 'principal']);

    updateNationalPriceHistory($pdo, $fechaIso);
    pruneOldPriceHistory($pdo, $fechaIso);
}

function updateNationalPriceHistory(\PDO $pdo, string $fechaIso): void
{
    // Una estacion que deja de salir en la fuente oficial conserva su ultimo precio en current_prices, pero deja de
    // contar en la media nacional pasados NATIONAL_AVERAGE_FRESH_DAYS dias sin verla: la misma regla que usan la
    // busqueda (stale_station_days) y las paginas SEO y los informes (Seo::freshClause).
    $stmtAverage = $pdo->prepare('
        SELECT p.carburante, ROUND(AVG(p.precio), 4) AS media, COUNT(*) AS estaciones
        FROM current_prices p JOIN stations s ON s.ideess = p.ideess
        WHERE s.last_seen_date >= date(?, ?)
        GROUP BY p.carburante
    ');
    $stmtAverage->execute([$fechaIso, '-' . NATIONAL_AVERAGE_FRESH_DAYS . ' days']);
    $rows = $stmtAverage->fetchAll();

    $stmt = $pdo->prepare('
        INSERT INTO national_price_history (fecha, carburante, media, estaciones) VALUES (?, ?, ?, ?)
        ON CONFLICT(fecha, carburante) DO UPDATE SET media = excluded.media, estaciones = excluded.estaciones
    ');
    foreach ($rows as $row) {
        $stmt->execute([$fechaIso, $row['carburante'], (float)$row['media'], (int)$row['estaciones']]);
    }
    echo '  media nacional guardada para ' . count($rows) . " carburantes ($fechaIso)\n";
}

function pruneOldPriceHistory(\PDO $pdo, string $snapshotDate): void
{
    $stmt = $pdo->prepare('DELETE FROM price_history WHERE fecha < date(?, ?)');
    $stmt->execute([$snapshotDate, '-' . PRICE_HISTORY_RETENTION_DAYS . ' days']);
    echo '  recortadas ' . $stmt->rowCount() . ' filas de price_history (fuera de los ' . PRICE_HISTORY_RETENTION_DAYS . " días de retención)\n";
    $pdo->exec('VACUUM');
}

function runBackfill(\PDO $pdo, int $days): void
{
    $today = new \DateTime('now', new \DateTimeZone('Europe/Madrid'));
    $lastCovered = '';

    for ($i = $days; $i >= 1; $i--) {
        $date = (clone $today)->modify("-$i day");
        $isoDate = $date->format('Y-m-d');
        $histParam = isoDateToHistParam($isoDate);
        $url = SOURCE_HIST_PREFIX . $histParam;
        $urlLegacy = SOURCE_HIST_PREFIX_LEGACY . $histParam;

        echo "Backfill $isoDate ($i de $days)...\n";
        try {
            $snapshot = fetchSnapshotFirst([$url, $urlLegacy]);
        } catch (\Throwable $e) {
            fwrite(STDERR, "Aviso: no se pudo descargar $isoDate ($url): {$e->getMessage()}. Se omite este día.\n");
            continue;
        }

        
        
        
        
        $realIso = feedDateToIso($snapshot['fecha']);
        applySnapshot($pdo, $snapshot['estaciones'], $realIso, false);
        $lastCovered = $realIso;

        
        
        usleep(300000);
    }

    if ($lastCovered !== '') {
        $stmt = $pdo->prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
        $stmt->execute(['backfill_completed_through', $lastCovered]);
    }
}

function applySnapshot(\PDO $pdo, array $estaciones, string $fechaIso, bool $updateCurrentAndStations): void
{
    $pdo->beginTransaction();

    if ($updateCurrentAndStations) {
        $upsertStation = $pdo->prepare('
            INSERT INTO stations (
                ideess, rotulo, direccion, localidad, municipio, municipio_id,
                provincia, provincia_id, ccaa_id, cp, margen, tipo_venta,
                horario_raw, is_24h, lat, lon,
                municipio_normalizado, direccion_normalizada, rotulo_normalizado,
                localidad_normalizada,
                last_seen_date
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(ideess) DO UPDATE SET
                rotulo = excluded.rotulo,
                direccion = excluded.direccion,
                localidad = excluded.localidad,
                municipio = excluded.municipio,
                municipio_id = excluded.municipio_id,
                provincia = excluded.provincia,
                provincia_id = excluded.provincia_id,
                ccaa_id = excluded.ccaa_id,
                cp = excluded.cp,
                margen = excluded.margen,
                tipo_venta = excluded.tipo_venta,
                horario_raw = excluded.horario_raw,
                is_24h = excluded.is_24h,
                lat = excluded.lat,
                lon = excluded.lon,
                municipio_normalizado = excluded.municipio_normalizado,
                direccion_normalizada = excluded.direccion_normalizada,
                rotulo_normalizado = excluded.rotulo_normalizado,
                localidad_normalizada = excluded.localidad_normalizada,
                last_seen_date = excluded.last_seen_date
        ');
    } else {
        $insertStationIfMissing = $pdo->prepare('
            INSERT OR IGNORE INTO stations (
                ideess, rotulo, direccion, localidad, municipio, municipio_id,
                provincia, provincia_id, ccaa_id, cp, margen, tipo_venta,
                horario_raw, is_24h, lat, lon,
                municipio_normalizado, direccion_normalizada, rotulo_normalizado,
                localidad_normalizada,
                last_seen_date
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ');
    }

    $deleteCurrentForStation = null;
    $insertCurrentPrice = null;
    if ($updateCurrentAndStations) {
        $deleteCurrentForStation = $pdo->prepare('DELETE FROM current_prices WHERE ideess = ?');
        $insertCurrentPrice = $pdo->prepare('INSERT INTO current_prices (ideess, carburante, precio, fecha) VALUES (?, ?, ?, ?)');
    }

    // En la importacion diaria el precio del dia se sobrescribe con el de cada ejecucion, para que el historial
    // guarde el ultimo del dia; en el relleno de dias pasados nunca se pisa lo que ya hay.
    $historyVerb = 'INSERT OR IGNORE';
    if ($updateCurrentAndStations) {
        $historyVerb = 'INSERT OR REPLACE';
    }
    $insertHistory = $pdo->prepare($historyVerb . ' INTO price_history (ideess, fecha, carburante, precio) VALUES (?, ?, ?, ?)');

    $count = 0;
    foreach ($estaciones as $row) {
        $ideess = trim(fieldStr($row, 'IDEESS'));
        if ($ideess === '') {
            continue;
        }

        $lat = parseSpanishDecimal(fieldStr($row, 'Latitud'));
        $lon = parseSpanishDecimal(fieldStr($row, 'Longitud (WGS84)'));
        if ($lat === null || $lon === null) {
            continue;
        }

        $rotulo = trim(fieldStr($row, 'Rótulo'));
        $direccion = trim(fieldStr($row, 'Dirección'));
        $localidad = trim(fieldStr($row, 'Localidad'));
        $municipio = trim(fieldStr($row, 'Municipio'));
        $horario = trim(fieldStr($row, 'Horario'));

        $is24h = 0;
        if (detectIs24h($horario)) {
            $is24h = 1;
        }

        if ($updateCurrentAndStations) {
            $upsertStation->execute([
                $ideess,
                $rotulo,
                $direccion,
                $localidad,
                $municipio,
                fieldStr($row, 'IDMunicipio'),
                trim(fieldStr($row, 'Provincia')),
                fieldStr($row, 'IDProvincia'),
                fieldStr($row, 'IDCCAA'),
                fieldStr($row, 'C.P.'),
                fieldStr($row, 'Margen'),
                fieldStr($row, 'Tipo Venta'),
                $horario,
                $is24h,
                $lat,
                $lon,
                \Models\Search::normalize($municipio),
                \Models\Search::normalize($direccion),
                \Models\Search::normalize($rotulo),
                \Models\Search::normalize($localidad),
                $fechaIso,
            ]);
        } else {
            $insertStationIfMissing->execute([
                $ideess,
                $rotulo,
                $direccion,
                $localidad,
                $municipio,
                fieldStr($row, 'IDMunicipio'),
                trim(fieldStr($row, 'Provincia')),
                fieldStr($row, 'IDProvincia'),
                fieldStr($row, 'IDCCAA'),
                fieldStr($row, 'C.P.'),
                fieldStr($row, 'Margen'),
                fieldStr($row, 'Tipo Venta'),
                $horario,
                $is24h,
                $lat,
                $lon,
                \Models\Search::normalize($municipio),
                \Models\Search::normalize($direccion),
                \Models\Search::normalize($rotulo),
                \Models\Search::normalize($localidad),
                $fechaIso,
            ]);
        }

        $prices = loadFuelPrices($row);

        if ($updateCurrentAndStations) {
            $deleteCurrentForStation->execute([$ideess]);
        }

        foreach ($prices as $slug => $precio) {
            if ($updateCurrentAndStations) {
                $insertCurrentPrice->execute([$ideess, $slug, $precio, $fechaIso]);
            }
            $insertHistory->execute([$ideess, $fechaIso, $slug, $precio]);
        }

        $count++;
        if ($count % 2000 === 0) {
            echo "  procesadas $count estaciones\n";
        }
    }

    $pdo->commit();
    echo "  $count estaciones procesadas para $fechaIso\n";
}

function fetchLocalOrRemote(string $source): array
{
    if (is_file($source)) {
        $body = file_get_contents($source);
        $data = json_decode((string)$body, true);
        if (!is_array($data) || !isset($data['ListaEESSPrecio'])) {
            fwrite(STDERR, "Error: $source no contiene el JSON de precios esperado\n");
            exit(1);
        }
        $fecha = '';
        if (isset($data['Fecha'])) {
            $fecha = $data['Fecha'];
        }
        return ['fecha' => $fecha, 'estaciones' => $data['ListaEESSPrecio']];
    }
    return fetchSnapshot($source);
}

function trendCodes(array $today, array $previous): array
{
    $codes = [];
    foreach ($previous as $fuel => $before) {
        if (!isset($today[$fuel])) {
            continue;
        }
        $code = 'd';
        if (abs($today[$fuel] - $before) < 0.0005) {
            $code = 's';
        } elseif ($today[$fuel] > $before) {
            $code = 'u';
        }
        $codes[$fuel] = $code;
    }
    return $codes;
}

function generateLiteJson(string $dbPath, string $liteName): void
{
    echo "Generando JSON offline con todos los datos de hoy...\n";
    $pdo = new PDO('sqlite:' . $dbPath);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $stations = $pdo->query("
        SELECT ideess, rotulo, direccion, localidad, municipio, municipio_id, provincia, provincia_id, ccaa_id,
               cp, margen, tipo_venta, horario_raw, is_24h, lat, lon
        FROM stations
        WHERE last_seen_date >= (SELECT date(MAX(last_seen_date), '-10 days') FROM stations)
    ")->fetchAll(PDO::FETCH_ASSOC);

    $pricesById = [];
    foreach ($pdo->query('SELECT ideess, carburante, precio FROM current_prices')->fetchAll(PDO::FETCH_ASSOC) as $price) {
        $pricesById[$price['ideess']][$price['carburante']] = (float)$price['precio'];
    }

    $previousById = [];
    $previousRows = $pdo->query('
        SELECT ideess, carburante, precio FROM (
            SELECT ideess, carburante, precio,
                   ROW_NUMBER() OVER (PARTITION BY ideess, carburante ORDER BY fecha DESC) AS rn
            FROM price_history
        ) WHERE rn = 2
    ')->fetchAll(PDO::FETCH_ASSOC);
    foreach ($previousRows as $row) {
        $previousById[$row['ideess']][$row['carburante']] = (float)$row['precio'];
    }

    foreach ($stations as &$station) {
        $station['precios'] = new stdClass();
        if (isset($pricesById[$station['ideess']])) {
            $station['precios'] = $pricesById[$station['ideess']];
        }
        $trends = [];
        if (isset($pricesById[$station['ideess']], $previousById[$station['ideess']])) {
            $trends = trendCodes($pricesById[$station['ideess']], $previousById[$station['ideess']]);
        }
        if ($trends) {
            $station['t'] = $trends;
        }
        $station['is_24h'] = (int)$station['is_24h'];
        $station['lat'] = round((float)$station['lat'], 5);
        $station['lon'] = round((float)$station['lon'], 5);
    }
    unset($station);

    $snapshotDate = (string)$pdo->query("SELECT value FROM meta WHERE key = 'last_snapshot_date'")->fetchColumn();
    $payload = [
        'generatedAt' => gmdate('c'),
        'snapshotDate' => $snapshotDate,
        'stations' => $stations,
    ];

    $outputPath = dirname($dbPath) . '/' . $liteName;
    file_put_contents($outputPath, json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    $mb = round(filesize($outputPath) / 1024 / 1024, 2);
    echo "JSON offline guardado: $outputPath ($mb MB sin comprimir, " . count($stations) . " estaciones)\n";
}

if (isset($argv[0]) && realpath($argv[0]) === realpath(__FILE__)) {
    main(array_slice($argv, 1));
}
