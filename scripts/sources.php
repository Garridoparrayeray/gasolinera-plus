<?php

declare(strict_types=1);

use Core\Http;

const SOURCE_PT = 'https://precoscombustiveis.dgeg.gov.pt/api/PrecoComb/PesquisarPostos?idsTiposComb=&idMarca=&idTipoPosto=&idDistrito=&idsMunicipios=&qtdPorPagina=%d&pagina=%d';
const SOURCE_PT_STATION = 'https://precoscombustiveis.dgeg.gov.pt/api/PrecoComb/GetDadosPosto?id=%s';
const PT_HOURS_REFRESH_DAYS = 7;
const SOURCE_FR = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/exports/json';
const SOURCE_FR_XML = 'https://donnees.roulez-eco.fr/opendata/instantane';
const SOURCE_FR_FIELDS = 'id,latitude,longitude,cp,ville,adresse,pop,departement,code_departement,region,code_region,horaires,horaires_automate_24_24,prix';
const SOURCE_MAX_PRICE_AGE_DAYS = 10;
const SOURCE_ES_XLS = 'https://geoportalgasolineras.es/resources/files/preciosEESS_es.xls';

require_once __DIR__ . '/source-italy.php';

function countriesConfig(): array
{
    return json_decode((string)file_get_contents(__DIR__ . '/../config/countries.json'), true);
}

function fuelSourceMap(string $country): array
{
    $map = [];
    foreach (json_decode((string)file_get_contents(__DIR__ . '/../config/fuels.json'), true) as $fuel) {
        if (isset($fuel['sources'][$country])) {
            $map[$fuel['sources'][$country]] = $fuel['slug'];
        }
    }
    return $map;
}

function httpGetWithRetries(string $url, int $timeout, int $attempts = 3, int $firstWait = 5): string
{
    $lastError = null;
    for ($attempt = 1; $attempt <= $attempts; $attempt++) {
        try {
            return Http::get($url, $timeout);
        } catch (\RuntimeException $e) {
            $lastError = $e;
            fwrite(STDERR, "Intento $attempt fallido: " . $e->getMessage() . "\n");
            if ($attempt < $attempts) {
                sleep($firstWait * $attempt);
            }
        }
    }
    throw $lastError;
}

const SPAIN_HOME_MAX_AGE_HOURS = 8;

/**
 * Convierte un XLS del Geoportal en el mismo JSON que sirve el REST del Ministerio (scripts/xls-to-snapshot.py).
 * El XLS no trae identificadores: se recuperan emparejando con la base de datos anterior, y las gasolineras nuevas
 * entran con un identificador provisional («x…») hasta que vuelva el REST (ver reconcileProvisionalStations).
 */
function convertSpainXls(\PDO $pdo, string $xls, string $via): array
{
    $json = tempnam(sys_get_temp_dir(), 'gp-json-');
    try {
        $dbPath = (string)$pdo->query('PRAGMA database_list')->fetch(\PDO::FETCH_ASSOC)['file'];
        $command = 'python3 ' . escapeshellarg(__DIR__ . '/xls-to-snapshot.py') . ' ' . escapeshellarg($xls) . ' ' . escapeshellarg($dbPath) . ' ' . escapeshellarg($json) . ' 2>&1';
        exec($command, $output, $status);
        echo implode("\n", $output) . "\n";
        if ($status !== 0) {
            throw new \RuntimeException('no se pudo convertir el XLS (¿falta python3 con xlrd?)');
        }
        $data = json_decode((string)file_get_contents($json), true);
        if (!is_array($data) || empty($data['ListaEESSPrecio'])) {
            throw new \RuntimeException('el XLS convertido no trae gasolineras');
        }
        return ['fecha' => (string)$data['Fecha'], 'estaciones' => $data['ListaEESSPrecio'], 'via' => $via];
    } finally {
        @unlink($json);
    }
}

/**
 * Plan C de España: el XLS del Geoportal. Si tampoco hay XLS (o no hay Python con xlrd), se vuelve a lanzar el error
 * del REST: la base de ayer se queda como está y la publicación no se hace.
 */
function fetchSpainXls(\PDO $pdo, \Throwable $restError): array
{
    $xls = tempnam(sys_get_temp_dir(), 'gp-xls-');
    try {
        // El Geoportal contesta 503 a ratos (también a las máquinas de GitHub) aunque el mismo fichero se descargue bien a mano, y es
        // lo único que queda si el REST del Ministerio está caído: se insiste unos 5 minutos (6 intentos, esperas de 20 a 100 s).
        file_put_contents($xls, httpGetWithRetries(SOURCE_ES_XLS, 180, 6, 20));
        return convertSpainXls($pdo, $xls, 'xls');
    } catch (\Throwable $e) {
        throw new \RuntimeException('REST: ' . $restError->getMessage() . ' | XLS: ' . $e->getMessage());
    } finally {
        @unlink($xls);
    }
}

/**
 * Plan D de España: la copia que hace un servidor de casa (scripts/home/fetch-spain.sh) y sube a la release «home-es».
 * El flujo la baja a la carpeta de SPAIN_HOME_DIR; solo vale si es reciente (SPAIN_HOME_MAX_AGE_HOURS). Devuelve la carpeta
 * y los metadatos, o null si no hay copia o está caducada.
 */
function spainHomeCopy(): ?array
{
    $dir = getenv('SPAIN_HOME_DIR');
    if ($dir === false || $dir === '' || !is_file($dir . '/home-snapshot-es.meta.json')) {
        return null;
    }
    $meta = json_decode((string)file_get_contents($dir . '/home-snapshot-es.meta.json'), true);
    $fetched = null;
    if (is_array($meta) && isset($meta['fetched_at'])) {
        $fetched = strtotime((string)$meta['fetched_at']);
    }
    if (!$fetched) {
        fwrite(STDERR, "Aviso: la copia de casa no tiene fecha de descarga; se ignora.\n");
        return null;
    }
    $hours = (time() - $fetched) / 3600;
    if ($hours > SPAIN_HOME_MAX_AGE_HOURS) {
        fwrite(STDERR, sprintf("Aviso: la copia de casa tiene %.1f horas (máximo %d); se ignora.\n", $hours, SPAIN_HOME_MAX_AGE_HOURS));
        return null;
    }
    return ['dir' => $dir, 'meta' => $meta];
}

/** La copia de casa del REST (con identificadores reales), o null. */
function spainHomeJson(): ?array
{
    $copy = spainHomeCopy();
    if ($copy === null || empty($copy['meta']['rest']) || !is_file($copy['dir'] . '/home-snapshot-es.json')) {
        return null;
    }
    $data = json_decode((string)file_get_contents($copy['dir'] . '/home-snapshot-es.json'), true);
    if (!is_array($data) || empty($data['ListaEESSPrecio']) || !isset($data['Fecha'])) {
        fwrite(STDERR, "Aviso: la copia de casa del REST no tiene el formato esperado; se ignora.\n");
        return null;
    }
    echo 'Precios de España tomados de la copia de casa (REST), hecha el ' . $copy['meta']['fetched_at'] . ".\n";
    return ['fecha' => (string)$data['Fecha'], 'estaciones' => $data['ListaEESSPrecio'], 'via' => 'casa'];
}

/** La copia de casa del XLS del Geoportal, convertida, o null. */
function spainHomeXls(\PDO $pdo): ?array
{
    $copy = spainHomeCopy();
    if ($copy === null || empty($copy['meta']['xls']) || !is_file($copy['dir'] . '/home-preciosEESS_es.xls')) {
        return null;
    }
    try {
        $snapshot = convertSpainXls($pdo, $copy['dir'] . '/home-preciosEESS_es.xls', 'casa-xls');
    } catch (\RuntimeException $e) {
        fwrite(STDERR, 'Aviso: no se pudo usar el XLS de la copia de casa (' . $e->getMessage() . ").\n");
        return null;
    }
    echo 'Precios de España tomados de la copia de casa (XLS), hecha el ' . $copy['meta']['fetched_at'] . ".\n";
    return $snapshot;
}

/**
 * Cuando vuelve una fuente con identificadores reales, las gasolineras provisionales («x…», creadas desde el XLS) se
 * sustituyen por la real: se empareja por coordenadas y dirección (o por coordenadas si solo hay una candidata), el
 * histórico de la provisional pasa a la real y la provisional desaparece. Devuelve cuántas se reconciliaron.
 */
function reconcileProvisionalStations(\PDO $pdo): int
{
    $provisional = $pdo->query("SELECT ideess, lat, lon, direccion_normalizada FROM stations WHERE ideess GLOB 'x*'")->fetchAll(\PDO::FETCH_ASSOC);
    if ($provisional === []) {
        return 0;
    }
    $candidates = $pdo->prepare("SELECT ideess, direccion_normalizada FROM stations WHERE ideess NOT GLOB 'x*' AND ROUND(lat, 4) = ROUND(?, 4) AND ROUND(lon, 4) = ROUND(?, 4)");
    $moveHistory = $pdo->prepare('UPDATE OR IGNORE price_history SET ideess = ? WHERE ideess = ?');
    $deleteHistory = $pdo->prepare('DELETE FROM price_history WHERE ideess = ?');
    $deleteCurrent = $pdo->prepare('DELETE FROM current_prices WHERE ideess = ?');
    $deleteStation = $pdo->prepare('DELETE FROM stations WHERE ideess = ?');
    $done = 0;
    $pdo->beginTransaction();
    foreach ($provisional as $row) {
        $candidates->execute([$row['lat'], $row['lon']]);
        $found = $candidates->fetchAll(\PDO::FETCH_ASSOC);
        $real = null;
        foreach ($found as $candidate) {
            if ($candidate['direccion_normalizada'] === $row['direccion_normalizada']) {
                $real = $candidate['ideess'];
                break;
            }
        }
        if ($real === null && count($found) === 1) {
            $real = $found[0]['ideess'];
        }
        if ($real === null) {
            continue;
        }
        $moveHistory->execute([$real, $row['ideess']]);
        $deleteHistory->execute([$row['ideess']]);
        $deleteCurrent->execute([$row['ideess']]);
        $deleteStation->execute([$row['ideess']]);
        $done++;
    }
    $pdo->commit();
    return $done;
}

function snapshotNow(): string
{
    $now = new \DateTime('now', new \DateTimeZone('Europe/Madrid'));
    return $now->format('d/m/Y H:i:s');
}

function isRecentPrice(string $updatedAt): bool
{
    $time = strtotime($updatedAt);
    if ($time === false) {
        return false;
    }
    return $time >= time() - SOURCE_MAX_PRICE_AGE_DAYS * 86400;
}

function portugueseRange(?string $text): string
{
    $text = trim((string)$text);
    if ($text === '' || stripos($text, 'fechado') !== false) {
        return '';
    }
    if (stripos($text, '24') !== false && stripos($text, 'hora') !== false) {
        return '00:00-23:59';
    }
    if (!preg_match_all('/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/', $text, $matches, PREG_SET_ORDER)) {
        return '';
    }
    $ranges = [];
    foreach ($matches as $m) {
        $end = sprintf('%02d:%s', (int)$m[3], $m[4]);
        if ($end === '00:00' || $end === '24:00') {
            $end = '23:59';
        }
        $ranges[] = sprintf('%02d:%s', (int)$m[1], $m[2]) . '-' . $end;
    }
    return implode(' Y ', $ranges);
}

function portugueseHours(array $schedule): string
{
    $weekdays = portugueseRange(fieldStr($schedule, 'DiasUteis'));
    $saturday = portugueseRange(fieldStr($schedule, 'Sabado'));
    $sunday = portugueseRange(fieldStr($schedule, 'Domingo'));
    if ($weekdays === '' && $saturday === '' && $sunday === '') {
        return '';
    }
    if ($weekdays === '00:00-23:59' && $saturday === $weekdays && $sunday === $weekdays) {
        return 'L-D: 24H';
    }
    if ($weekdays !== '' && $saturday === $weekdays && $sunday === $weekdays) {
        return 'L-D: ' . $weekdays;
    }
    $blocks = [];
    if ($weekdays !== '') {
        $blocks[] = 'L-V: ' . $weekdays;
    }
    if ($saturday !== '') {
        $blocks[] = 'S: ' . $saturday;
    }
    if ($sunday !== '') {
        $blocks[] = 'D: ' . $sunday;
    }
    return implode('; ', $blocks);
}

function portugueseObservationsHours(string $obs): string
{
    $obs = trim($obs);
    if ($obs === '' || $obs === '-') {
        return '';
    }
    if (preg_match('/24\s*hora/i', $obs) || preg_match('/\b24\s*h\b/i', $obs)) {
        return 'L-D: 24H';
    }
    if (preg_match('/(?:das\s*)?(\d{1,2})(?:[hH:]|\.|\s*h\s*)(\d{2})?\s*(?:às|as|a|-|ate|\/)\s*(\d{1,2})(?:[hH:]|\.|\s*h\s*)(\d{2})?/iu', $obs, $m)) {
        $startH = (int)$m[1];
        $startM = '00';
        if (isset($m[2]) && $m[2] !== '') {
            $startM = $m[2];
        }
        $endH = (int)$m[3];
        $endM = '00';
        if (isset($m[4]) && $m[4] !== '') {
            $endM = $m[4];
        }
        $end = sprintf('%02d:%s', $endH, $endM);
        if ($end === '00:00' || $end === '24:00') {
            $end = '23:59';
        }
        return sprintf('L-D: %02d:%s-%s', $startH, $startM, $end);
    }
    return '';
}

function previousHours(?\PDO $pdo): array
{
    if ($pdo === null) {
        return [];
    }
    try {
        $rows = $pdo->query('SELECT ideess, horario_raw FROM stations')->fetchAll(\PDO::FETCH_KEY_PAIR);
    } catch (\Throwable $e) {
        return [];
    }
    return $rows;
}

function fetchPortugueseHoursOnce(array $ids, int $parallel): array
{
    $hours = [];
    $failed = [];
    foreach (array_chunk($ids, $parallel) as $batch) {
        $multi = curl_multi_init();
        $handles = [];
        foreach ($batch as $id) {
            $handle = curl_init(sprintf(SOURCE_PT_STATION, rawurlencode((string)$id)));
            curl_setopt_array($handle, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_ENCODING => '']);
            curl_multi_add_handle($multi, $handle);
            $handles[$id] = $handle;
        }
        do {
            $status = curl_multi_exec($multi, $running);
            if ($running) {
                curl_multi_select($multi, 1.0);
            }
        } while ($running && $status === CURLM_OK);
        foreach ($handles as $id => $handle) {
            $data = json_decode((string)curl_multi_getcontent($handle), true);
            curl_multi_remove_handle($multi, $handle);
            curl_close($handle);
            if (!is_array($data) || !isset($data['resultado']) || !is_array($data['resultado'])) {
                $failed[] = $id;
                continue;
            }
            $h = '';
            if (isset($data['resultado']['HorarioPosto']) && is_array($data['resultado']['HorarioPosto'])) {
                $h = portugueseHours($data['resultado']['HorarioPosto']);
            }
            if ($h === '' && isset($data['resultado']['Observacoes'])) {
                $h = portugueseObservationsHours(fieldStr($data['resultado'], 'Observacoes'));
            }
            $hours[$id] = $h;
        }
        curl_multi_close($multi);
    }
    return ['hours' => $hours, 'failed' => $failed];
}

function fetchPortugueseHours(array $ids): array
{
    $hours = [];
    $pending = $ids;
    $parallel = 6;
    for ($round = 1; $round <= 4 && $pending !== []; $round++) {
        $result = fetchPortugueseHoursOnce($pending, $parallel);
        foreach ($result['hours'] as $id => $h) {
            $hours[$id] = $h;
        }
        $pending = $result['failed'];
        if ($pending !== []) {
            fwrite(STDERR, 'Horarios de Portugal: ' . count($pending) . " fichas sin respuesta en la ronda $round\n");
            $parallel = max(1, intdiv($parallel, 2));
            sleep(3 * $round);
        }
    }
    foreach ($hours as $id => $h) {
        if ($h === '') {
            unset($hours[$id]);
        }
    }
    return ['hours' => $hours, 'missing' => $pending];
}

function fetchPortugal(?\PDO $pdo = null): array
{
    $map = fuelSourceMap('pt');
    $rows = [];
    $page = 1;
    $total = null;
    $seen = 0;
    while ($total === null || $seen < $total) {
        $data = json_decode(httpGetWithRetries(sprintf(SOURCE_PT, 2000, $page), 90), true);
        if (!is_array($data) || !isset($data['resultado']) || !is_array($data['resultado'])) {
            throw new \RuntimeException('respuesta inesperada de la DGEG en la página ' . $page);
        }
        if (!$data['resultado']) {
            break;
        }
        foreach ($data['resultado'] as $item) {
            $seen++;
            $total = (int)$item['Quantidade'];
            $id = (string)$item['Id'];
            if (!isset($rows[$id])) {
                $brand = trim((string)$item['Marca']);
                if ($brand === '' || strcasecmp($brand, 'Genérico') === 0) {
                    $brand = trim((string)$item['Nome']);
                }
                $rows[$id] = [
                    'IDEESS' => $id,
                    'Rótulo' => mb_strtoupper($brand),
                    'Dirección' => trim((string)$item['Morada']),
                    'Localidad' => trim((string)$item['Localidade']),
                    'Municipio' => trim((string)$item['Municipio']),
                    'IDMunicipio' => trim((string)$item['Municipio']),
                    'Provincia' => trim((string)$item['Distrito']),
                    'IDProvincia' => trim((string)$item['Distrito']),
                    'IDCCAA' => '',
                    'C.P.' => trim((string)$item['CodPostal']),
                    'Margen' => '',
                    'Tipo Venta' => trim((string)$item['TipoPosto']),
                    'Horario' => '',
                    'Latitud' => (string)$item['Latitude'],
                    'Longitud (WGS84)' => (string)$item['Longitude'],
                    'prices' => [],
                ];
            }
            $fuel = (string)$item['Combustivel'];
            if (!isset($map[$fuel]) || !isRecentPrice((string)$item['DataAtualizacao'])) {
                continue;
            }
            $price = (float)str_replace(',', '.', preg_replace('/[^0-9,.]/', '', (string)$item['Preco']));
            if ($price > 0) {
                $rows[$id]['prices'][$map[$fuel]] = $price;
            }
        }
        $page++;
    }
    $osm = osmData('pt');
    $previous = previousHours($pdo);
    $day = (int)date('z') % PT_HOURS_REFRESH_DAYS;
    $refresh = [];
    foreach ($rows as $id => $row) {
        $keep = isset($previous[$id]) && $previous[$id] !== '';
        if ($keep && isset($osm['hours'][$id]) && $osm['hours'][$id] === $previous[$id]) {
            $keep = false;
        }
        if ($keep && $previous[$id] === 'L-D: 24H' && strcasecmp($row['Tipo Venta'], 'Auto-estrada') === 0) {
            $keep = false;
        }
        if ($keep) {
            $rows[$id]['Horario'] = $previous[$id];
            if ((int)$id % PT_HOURS_REFRESH_DAYS !== $day) {
                continue;
            }
        }
        $refresh[] = $id;
    }
    echo 'Horarios de Portugal: ' . count($refresh) . " fichas a consultar\n";
    $fetched = fetchPortugueseHours($refresh);
    foreach ($fetched['hours'] as $id => $hours) {
        $rows[$id]['Horario'] = $hours;
    }
    echo 'Horarios de Portugal: ' . count($fetched['hours']) . ' con horario, ' . count($fetched['missing']) . " sin poder descargar\n";
    foreach ($rows as $id => $row) {
        $rows[$id]['Horario'] = hoursOrOsm($rows[$id]['Horario'], $osm['hours'], (string)$id);
    }
    return ['fecha' => snapshotNow(), 'estaciones' => array_values($rows)];
}

function frenchLabel(array $brands, string $id, string $town): string
{
    if (isset($brands[$id]) && trim((string)$brands[$id]) !== '') {
        return mb_strtoupper(trim((string)$brands[$id]));
    }
    return mb_strtoupper('Station ' . $town);
}

function frenchHours(array $record): string
{
    if (fieldStr($record, 'horaires_automate_24_24') === 'Oui') {
        return 'L-D: 24H';
    }
    $hours = json_decode(fieldStr($record, 'horaires'), true);
    if (!is_array($hours) || !isset($hours['jour']) || !is_array($hours['jour'])) {
        return '';
    }
    $perDay = array_fill(1, 7, '');
    foreach ($hours['jour'] as $day) {
        $number = (int)fieldStr($day, '@id');
        if ($number < 1 || $number > 7 || fieldStr($day, '@ferme') === '1' || !isset($day['horaire'])) {
            continue;
        }
        $spans = $day['horaire'];
        if (isset($spans['@ouverture'])) {
            $spans = [$spans];
        }
        $parts = [];
        foreach ($spans as $span) {
            $from = str_replace('.', ':', fieldStr($span, '@ouverture'));
            $to = str_replace('.', ':', fieldStr($span, '@fermeture'));
            if (preg_match('/^\d{1,2}:\d{2}$/', $from) && preg_match('/^\d{1,2}:\d{2}$/', $to)) {
                $start = sprintf('%02d:%s', (int)$from, substr($from, -2));
                $end = sprintf('%02d:%s', (int)$to, substr($to, -2));
                if ($start !== $end) {
                    $parts[] = $start . '-' . $end;
                }
            }
        }
        $perDay[$number] = implode(' Y ', $parts);
    }
    return groupedHours($perDay);
}

function groupedHours(array $perDay): string
{
    $codes = [1 => 'L', 2 => 'M', 3 => 'X', 4 => 'J', 5 => 'V', 6 => 'S', 7 => 'D'];
    $blocks = [];
    $day = 1;
    while ($day <= 7) {
        if ($perDay[$day] === '') {
            $day++;
            continue;
        }
        $last = $day;
        while ($last < 7 && $perDay[$last + 1] === $perDay[$day]) {
            $last++;
        }
        $name = $codes[$day];
        if ($last > $day) {
            $name = $codes[$day] . '-' . $codes[$last];
        }
        $blocks[] = $name . ': ' . $perDay[$day];
        $day = $last + 1;
    }
    return implode('; ', $blocks);
}

function osmData(string $country): array
{
    $empty = ['brands' => [], 'hours' => []];
    $path = __DIR__ . '/../data/osm-' . $country . '.json';
    if (!is_file($path)) {
        return $empty;
    }
    $data = json_decode((string)file_get_contents($path), true);
    if (!is_array($data)) {
        return $empty;
    }
    foreach (['brands', 'hours'] as $key) {
        if (!isset($data[$key]) || !is_array($data[$key])) {
            $data[$key] = [];
        }
    }
    return $data;
}

function hoursOrOsm(string $official, array $osmHours, string $id): string
{
    if ($official !== '') {
        return $official;
    }
    if (isset($osmHours[$id]) && is_string($osmHours[$id])) {
        return $osmHours[$id];
    }
    return '';
}

/**
 * Respaldo de Francia: el mismo flujo instantáneo oficial en XML (donnees.roulez-eco.fr). Se convierte a los
 * registros del dataset principal para usar el mismo código. El XML no trae los nombres de departamento y región:
 * se toman de la base de datos anterior (por identificador) o, si es una gasolinera nueva, de otra del mismo departamento.
 */
function fetchFranceXmlRecords(?\PDO $pdo): array
{
    $zip = httpGetWithRetries(SOURCE_FR_XML, 180);
    $path = tempnam(sys_get_temp_dir(), 'gp-fr-');
    file_put_contents($path, $zip);
    try {
        $xml = '';
        if (class_exists('ZipArchive')) {
            $archive = new \ZipArchive();
            if ($archive->open($path) === true) {
                $xml = (string)$archive->getFromIndex(0);
                $archive->close();
            }
        } else {
            $xml = (string)shell_exec('unzip -p ' . escapeshellarg($path) . ' 2>/dev/null');
        }
    } finally {
        @unlink($path);
    }
    if ($xml === '') {
        throw new \RuntimeException('el zip de roulez-eco no se pudo abrir');
    }
    $known = [];
    $byDepartment = [];
    if ($pdo !== null) {
        foreach ($pdo->query('SELECT ideess, provincia, provincia_id, ccaa_id FROM stations') as $row) {
            $known[$row['ideess']] = $row;
            $byDepartment[$row['provincia_id']] = $row;
        }
    }
    return frenchRecordsFromXml($xml, $known, $byDepartment);
}

/** XML de roulez-eco -> registros con la forma del dataset principal. $known y $byDepartment vienen de la base anterior. */
function frenchRecordsFromXml(string $xml, array $known, array $byDepartment): array
{
    $document = simplexml_load_string($xml);
    if ($document === false || !isset($document->pdv)) {
        throw new \RuntimeException('el XML de roulez-eco no es válido');
    }
    $records = [];
    foreach ($document->pdv as $pdv) {
        $id = (string)$pdv['id'];
        $zip = (string)$pdv['cp'];
        $meta = $known[$id] ?? null;
        if ($meta === null) {
            $code = substr($zip, 0, 2);
            if ($code === '20') {
                $code = '2A';
            }
            $meta = $byDepartment[$code] ?? ['provincia' => $code, 'provincia_id' => $code, 'ccaa_id' => ''];
        }
        $days = [];
        foreach ($pdv->horaires->jour ?? [] as $day) {
            $spans = [];
            foreach ($day->horaire as $span) {
                $spans[] = ['@ouverture' => (string)$span['ouverture'], '@fermeture' => (string)$span['fermeture']];
            }
            $entry = ['@id' => (string)$day['id'], '@ferme' => (string)$day['ferme']];
            if ($spans) {
                $entry['horaire'] = $spans;
            }
            $days[] = $entry;
        }
        $prices = [];
        foreach ($pdv->prix as $price) {
            $prices[] = ['@nom' => (string)$price['nom'], '@valeur' => (string)$price['valeur'], '@maj' => (string)$price['maj']];
        }
        $automate = 'Non';
        if ((string)$pdv->horaires['automate-24-24'] === '1') {
            $automate = 'Oui';
        }
        $records[] = [
            'id' => $id,
            'latitude' => (string)$pdv['latitude'],
            'longitude' => (string)$pdv['longitude'],
            'cp' => $zip,
            'pop' => (string)$pdv['pop'],
            'adresse' => (string)$pdv->adresse,
            'ville' => (string)$pdv->ville,
            'departement' => $meta['provincia'],
            'code_departement' => $meta['provincia_id'],
            'code_region' => $meta['ccaa_id'],
            'horaires_automate_24_24' => $automate,
            'horaires' => json_encode(['jour' => $days]),
            'prix' => json_encode($prices),
        ];
    }
    return $records;
}

function fetchFrance(?\PDO $pdo = null): array
{
    $map = fuelSourceMap('fr');
    $osm = osmData('fr');
    $brands = $osm['brands'];
    $osmHours = array_filter($osm['hours'], fn($hours) => $hours !== 'L-D: 24H');
    $via = 'principal';
    try {
        $records = json_decode(httpGetWithRetries(SOURCE_FR . '?select=' . SOURCE_FR_FIELDS, 180), true);
        if (!is_array($records) || count($records) < 1000) {
            throw new \RuntimeException('respuesta inesperada de data.economie.gouv.fr');
        }
    } catch (\RuntimeException $e) {
        fwrite(STDERR, "Aviso: data.economie.gouv.fr no responde ({$e->getMessage()}); respaldo: XML de roulez-eco.\n");
        $records = fetchFranceXmlRecords($pdo);
        $via = 'xml';
    }
    $rows = [];
    foreach ($records as $record) {
        if (!isset($record['id'], $record['latitude'], $record['longitude'])) {
            continue;
        }
        $prices = [];
        $list = json_decode(fieldStr($record, 'prix'), true);
        if (is_array($list) && isset($list['@nom'])) {
            $list = [$list];
        }
        foreach ((array)$list as $item) {
            $key = strtolower(fieldStr($item, '@nom'));
            if (!isset($map[$key]) || !isRecentPrice(fieldStr($item, '@maj'))) {
                continue;
            }
            $price = (float)fieldStr($item, '@valeur');
            if ($price > 0) {
                $prices[$map[$key]] = $price;
            }
        }
        $town = trim(fieldStr($record, 'ville'));
        $margin = '';
        if (fieldStr($record, 'pop') === 'A') {
            $margin = 'A';
        }
        $rows[] = [
            'IDEESS' => (string)$record['id'],
            'Rótulo' => frenchLabel($brands, (string)$record['id'], $town),
            'Dirección' => trim(fieldStr($record, 'adresse')),
            'Localidad' => $town,
            'Municipio' => $town,
            'IDMunicipio' => fieldStr($record, 'cp'),
            'Provincia' => trim(fieldStr($record, 'departement')),
            'IDProvincia' => fieldStr($record, 'code_departement'),
            'IDCCAA' => fieldStr($record, 'code_region'),
            'C.P.' => fieldStr($record, 'cp'),
            'Margen' => $margin,
            'Tipo Venta' => '',
            'Horario' => hoursOrOsm(frenchHours($record), $osmHours, (string)$record['id']),
            'Latitud' => (string)((float)$record['latitude'] / 100000),
            'Longitud (WGS84)' => (string)((float)$record['longitude'] / 100000),
            'prices' => $prices,
        ];
    }
    return ['fecha' => snapshotNow(), 'estaciones' => $rows, 'via' => $via];
}
