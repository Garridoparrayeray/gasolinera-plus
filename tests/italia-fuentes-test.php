<?php

// Fuentes de respaldo de Italia: la copia hecha en casa (scripts/home/fetch-italy.sh) y el análisis de los CSV de MIMIT.
require __DIR__ . '/../api/Core/Http.php';

function fieldStr(array $row, string $key): string
{
    if (isset($row[$key])) {
        return (string)$row[$key];
    }
    return '';
}

require __DIR__ . '/../scripts/sources.php';

$failures = 0;
function expect(string $label, bool $ok, string $detail = ''): void
{
    global $failures;
    echo ($ok ? 'OK   ' : 'MAL  ') . $label . ($ok ? '' : ' ' . $detail) . "\n";
    if (!$ok) {
        $failures++;
    }
}

function itCsv(int $rows): string
{
    $out = "Estrazione del 2026-12-20\nidImpianto|Gestore|Bandiera|Nome Impianto|Comune\n";
    for ($i = 1; $i <= $rows; $i++) {
        $out .= $i . "|Gestore $i|Bandiera|Impianto $i|Roma\n";
    }
    return $out;
}

// ---- Análisis del CSV ----
$parsed = parseItalianCsv(itCsv(1200));
expect('un CSV de 1.200 filas se lee entero', count($parsed) === 1200 && $parsed[0]['idImpianto'] === '1' && $parsed[1199]['Comune'] === 'Roma');
$short = false;
try {
    parseItalianCsv(itCsv(10));
} catch (\RuntimeException $e) {
    $short = true;
}
expect('un CSV con pocas filas se rechaza', $short);
$pipes = parseItalianCsv("Estrazione del 2026-12-20\nid|Indirizzo|Comune\n" . str_repeat("1|Via A|Roma\n", 1000) . "2|Via B | con barra|Roma|sobra\n");
expect('las filas con más celdas que la cabecera no rompen el análisis', count($pipes) === 1001);

// ---- Copia de casa ----
$dir = sys_get_temp_dir() . '/gp-home-it-test-' . getmypid();
mkdir($dir);
putenv('ITALY_HOME_DIR');
expect('sin carpeta de casa no hay copia', italianHomeCsv('prezzi') === null);

putenv('ITALY_HOME_DIR=' . $dir);
expect('carpeta vacía: no hay copia', italianHomeCsv('prezzi') === null);

file_put_contents($dir . '/home-it-prezzi.csv', itCsv(1200));
file_put_contents($dir . '/home-it-anagrafica.csv', itCsv(1500));
file_put_contents($dir . '/home-it-meta.json', json_encode(['fetched_at' => gmdate('Y-m-d\TH:i:s\Z', time() - 3600)]));
ob_start();
$prezzi = italianHomeCsv('prezzi');
$anagrafica = italianHomeCsv('anagrafica');
ob_end_clean();
expect('copia de hace 1 hora: se usa', $prezzi !== null && count($prezzi) === 1200 && $anagrafica !== null && count($anagrafica) === 1500);

file_put_contents($dir . '/home-it-meta.json', json_encode(['fetched_at' => gmdate('Y-m-d\TH:i:s\Z', time() - 20 * 3600)]));
expect('copia de hace 20 horas: se usa (MIMIT publica una vez al día)', @italianHomeCsv('prezzi') !== null);

file_put_contents($dir . '/home-it-meta.json', json_encode(['fetched_at' => gmdate('Y-m-d\TH:i:s\Z', time() - 40 * 3600)]));
expect('copia de hace 40 horas: se ignora', @italianHomeCsv('prezzi') === null);

file_put_contents($dir . '/home-it-meta.json', json_encode(['otra_cosa' => 1]));
expect('metadatos sin fecha: se ignora', @italianHomeCsv('prezzi') === null);

file_put_contents($dir . '/home-it-meta.json', json_encode(['fetched_at' => gmdate('Y-m-d\TH:i:s\Z', time() - 60)]));
file_put_contents($dir . '/home-it-prezzi.csv', itCsv(10));
expect('CSV demasiado corto: se ignora', @italianHomeCsv('prezzi') === null);

file_put_contents($dir . '/home-it-prezzi.csv', 'esto no es un csv');
expect('fichero roto: se ignora', @italianHomeCsv('prezzi') === null);

expect('el origen de los datos es «principal» hasta que se usa la copia', italianVia() === 'principal');
italianVia('casa');
expect('y pasa a «casa» al usarla', italianVia() === 'casa');
italianVia('principal');

foreach (glob($dir . '/*') as $file) {
    unlink($file);
}
rmdir($dir);
putenv('ITALY_HOME_DIR');

echo $failures === 0 ? "RESULTADO italia-fuentes: OK\n" : "RESULTADO italia-fuentes: FALLA ($failures)\n";
exit($failures === 0 ? 0 : 1);
