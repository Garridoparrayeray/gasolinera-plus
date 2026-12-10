<?php

// Fuentes de respaldo de España: la copia de casa (plan D) y las gasolineras provisionales que crea el XLS (plan C).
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

// ---- Copia de casa ----
$dir = sys_get_temp_dir() . '/gp-home-test-' . getmypid();
mkdir($dir);
$json = json_encode(['Fecha' => '10/12/2026 9:00:03', 'ListaEESSPrecio' => [['IDEESS' => '4375', 'Latitud' => '39,211417']]]);

putenv('SPAIN_HOME_DIR');
expect('sin carpeta de casa no hay copia', spainHomeJson() === null);

putenv('SPAIN_HOME_DIR=' . $dir);
expect('carpeta vacía: no hay copia', spainHomeJson() === null);

file_put_contents($dir . '/home-snapshot-es.json', $json);
file_put_contents($dir . '/home-snapshot-es.meta.json', json_encode(['fetched_at' => gmdate('Y-m-d\TH:i:s\Z', time() - 3600), 'rest' => true, 'xls' => false]));
ob_start();
$home = spainHomeJson();
ob_end_clean();
expect('copia de hace 1 hora: se usa', $home !== null && $home['via'] === 'casa' && count($home['estaciones']) === 1 && $home['fecha'] === '10/12/2026 9:00:03');

file_put_contents($dir . '/home-snapshot-es.meta.json', json_encode(['fetched_at' => gmdate('Y-m-d\TH:i:s\Z', time() - 10 * 3600), 'rest' => true]));
expect('copia de hace 10 horas: se ignora', @spainHomeJson() === null);

file_put_contents($dir . '/home-snapshot-es.meta.json', json_encode(['otra_cosa' => 1]));
expect('metadatos sin fecha: se ignora', @spainHomeJson() === null);

file_put_contents($dir . '/home-snapshot-es.meta.json', json_encode(['fetched_at' => gmdate('Y-m-d\TH:i:s\Z', time() - 60), 'rest' => true]));
file_put_contents($dir . '/home-snapshot-es.json', '{"Fecha":"x"}');
expect('JSON sin gasolineras: se ignora', @spainHomeJson() === null);

file_put_contents($dir . '/home-snapshot-es.json', 'esto no es json');
expect('JSON roto: se ignora', @spainHomeJson() === null);

file_put_contents($dir . '/home-snapshot-es.json', $json);
file_put_contents($dir . '/home-snapshot-es.meta.json', json_encode(['fetched_at' => gmdate('Y-m-d\TH:i:s\Z', time() - 60), 'rest' => false, 'xls' => true]));
expect('metadatos que dicen que el REST no se bajó: se ignora el JSON viejo', @spainHomeJson() === null);
file_put_contents($dir . '/home-snapshot-es.json', 'esto no es json');
expect('JSON roto: se ignora', @spainHomeJson() === null);

foreach (glob($dir . '/*') as $file) {
    unlink($file);
}
rmdir($dir);
putenv('SPAIN_HOME_DIR');

// ---- Gasolineras provisionales ----
$pdo = new PDO('sqlite::memory:');
$pdo->exec('CREATE TABLE stations (ideess TEXT PRIMARY KEY, lat REAL, lon REAL, direccion_normalizada TEXT)');
$pdo->exec('CREATE TABLE current_prices (ideess TEXT, carburante TEXT, precio REAL, fecha TEXT, PRIMARY KEY (ideess, carburante))');
$pdo->exec('CREATE TABLE price_history (ideess TEXT, fecha TEXT, carburante TEXT, precio REAL, PRIMARY KEY (ideess, fecha, carburante))');
$insert = $pdo->prepare('INSERT INTO stations VALUES (?, ?, ?, ?)');
$insert->execute(['1111', 40.1, -3.1, 'calle mayor 1']);      // real
$insert->execute(['x0000000001', 40.1, -3.1, 'calle mayor 1']); // provisional que coincide por dirección
$insert->execute(['2222', 41.5, -2.5, 'calle uno 5']);         // real, única en sus coordenadas
$insert->execute(['x0000000002', 41.5, -2.5, 'c/ uno, 5']);    // provisional con otra grafía: coincide por coordenadas
$insert->execute(['3333', 42.5, -1.5, 'avenida a 1']);         // dos reales en las mismas coordenadas…
$insert->execute(['4444', 42.5, -1.5, 'avenida b 2']);
$insert->execute(['x0000000003', 42.5, -1.5, 'avenida c 3']);  // …y ninguna con su dirección: se queda
$insert->execute(['x0000000004', 43.5, -0.5, 'calle sola 9']); // sin real: se queda
$pdo->exec("INSERT INTO current_prices VALUES ('x0000000001', 'gasoleo_a', 1.5, '2026-12-10')");
$pdo->exec("INSERT INTO price_history VALUES ('x0000000001', '2026-12-09', 'gasoleo_a', 1.51), ('x0000000001', '2026-12-10', 'gasoleo_a', 1.5)");
$pdo->exec("INSERT INTO price_history VALUES ('1111', '2026-12-10', 'gasoleo_a', 1.49)"); // la real ya tiene el día 10

$done = reconcileProvisionalStations($pdo);
expect('se reconcilian dos provisionales', $done === 2, (string)$done);
$left = $pdo->query("SELECT ideess FROM stations WHERE ideess GLOB 'x*' ORDER BY ideess")->fetchAll(PDO::FETCH_COLUMN);
expect('quedan las que no tienen real', $left === ['x0000000003', 'x0000000004'], implode(',', $left));
expect('las reales siguen', (int)$pdo->query("SELECT COUNT(*) FROM stations WHERE ideess IN ('1111','2222','3333','4444')")->fetchColumn() === 4);
$history = $pdo->query("SELECT fecha, precio FROM price_history WHERE ideess = '1111' ORDER BY fecha")->fetchAll(PDO::FETCH_ASSOC);
expect('el histórico de la provisional pasa a la real sin pisar lo que ya tenía', count($history) === 2 && $history[0]['fecha'] === '2026-12-09' && (float)$history[1]['precio'] === 1.49, json_encode($history));
expect('no queda histórico ni precio de la provisional', (int)$pdo->query("SELECT COUNT(*) FROM price_history WHERE ideess = 'x0000000001'")->fetchColumn() === 0 && (int)$pdo->query("SELECT COUNT(*) FROM current_prices WHERE ideess = 'x0000000001'")->fetchColumn() === 0);
expect('segunda pasada: nada más que reconciliar', reconcileProvisionalStations($pdo) === 0);

echo $failures === 0 ? "RESULTADO espana-fuentes: OK\n" : "RESULTADO espana-fuentes: FALLA ($failures)\n";
exit($failures === 0 ? 0 : 1);
