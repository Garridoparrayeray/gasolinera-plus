<?php

declare(strict_types=1);

// La ficha que pinta el servidor en /stations/<id>: los textos de la app con los datos de la base, lo propio de cada
// ficha (municipio del título, fecha de los precios, vecinas del municipio con su distancia) y nada inventado.

date_default_timezone_set('Europe/Madrid');
require __DIR__ . '/../scripts/build-database.php';
require_once __DIR__ . '/../api/Core/Country.php';
require_once __DIR__ . '/../api/Services/Seo.php';
require_once __DIR__ . '/../api/Models/Station.php';

use Services\OpeningHours;
use Services\Seo;

$failures = [];
$pdo = new \PDO('sqlite::memory:');
$pdo->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(\PDO::ATTR_DEFAULT_FETCH_MODE, \PDO::FETCH_ASSOC);
ensureSchema($pdo);

function addStation(\PDO $pdo, string $id, string $municipio, float $lat, float $lon, string $hours, array $prices, string $date = '2026-11-20'): void
{
    $pdo->prepare('INSERT INTO stations (ideess, rotulo, direccion, localidad, municipio, municipio_id, provincia, provincia_id, ccaa_id, cp, horario_raw, is_24h, lat, lon, municipio_normalizado, direccion_normalizada, rotulo_normalizado, last_seen_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        ->execute([$id, 'MARCA ' . $id, 'CALLE ' . $id . ',', 'BILBAO', $municipio, $municipio, 'BIZKAIA', '48', '16', '48001', $hours, (int)OpeningHours::isAlwaysOpen($hours), $lat, $lon, strtolower($municipio), 'calle', 'marca', $date]);
    foreach ($prices as $fuel => $price) {
        $pdo->prepare('INSERT INTO current_prices (ideess, carburante, precio, fecha) VALUES (?, ?, ?, ?)')->execute([$id, $fuel, $price, $date]);
    }
}

// Lo mismo que hace api/shell.php con la gasolinera de la dirección.
function card(\PDO $pdo, string $id): array
{
    $stmt = $pdo->prepare('SELECT * FROM stations WHERE ideess = ?');
    $stmt->execute([$id]);
    $station = $stmt->fetch();
    $stmt = $pdo->prepare('SELECT carburante, precio, fecha FROM current_prices WHERE ideess = ?');
    $stmt->execute([$id]);
    $prices = [];
    $date = '';
    foreach ($stmt->fetchAll() as $row) {
        $prices[$row['carburante']] = (float)$row['precio'];
        if ($row['fecha'] > $date) {
            $date = $row['fecha'];
        }
    }
    return Seo::stationCard($pdo, $station, (new \Models\Station($pdo))->find($id), $prices, $date);
}

function expect(string $name, mixed $expected, mixed $actual): void
{
    global $failures;
    if ($expected !== $actual) {
        $failures[] = "$name: esperaba " . json_encode($expected, JSON_UNESCAPED_UNICODE) . ', salió ' . json_encode($actual, JSON_UNESCAPED_UNICODE);
    }
}

// La 1, abierta 24 horas; a su alrededor en Bilbao, de la más cercana a la más lejana: 2, 3, 4, 5, 6 y 7.
addStation($pdo, '1', 'Bilbao', 43.2630, -2.9350, 'L-D: 24H', ['gasoleo_a' => 1.500, 'gasolina_95_e5' => 1.600, 'gnc' => 1.234]);
$pdo->exec("INSERT INTO price_history (ideess, fecha, carburante, precio) VALUES ('1', '2026-11-19', 'gasoleo_a', 1.520), ('1', '2026-11-20', 'gasoleo_a', 1.500), ('1', '2026-11-19', 'gasolina_95_e5', 1.600), ('1', '2026-11-20', 'gasolina_95_e5', 1.600)");
addStation($pdo, '2', 'Bilbao', 43.2640, -2.9350, 'L-V: 07:00-21:00', ['gasoleo_a' => 1.700]);
addStation($pdo, '3', 'Bilbao', 43.2730, -2.9350, '', ['gasoleo_a' => 1.450]);
addStation($pdo, '4', 'Bilbao', 43.2830, -2.9350, '', ['gasoleo_a' => 1.450]);
addStation($pdo, '5', 'Bilbao', 43.2930, -2.9350, 'SEGÚN TEMPORADA', ['gasoleo_a' => 1.600]);
addStation($pdo, '6', 'Bilbao', 43.3030, -2.9350, '', ['gasoleo_a' => 1.400]);
addStation($pdo, '7', 'Bilbao', 43.3630, -2.9350, '', ['gasoleo_a' => 1.300]);
// Fuera de la lista: una que ya no sale en la fuente, una de otro municipio y una sin gasóleo A.
addStation($pdo, '8', 'Bilbao', 43.2631, -2.9350, '', ['gasoleo_a' => 1.000], '2026-10-01');
addStation($pdo, '9', 'Barakaldo', 43.2632, -2.9350, '', ['gasoleo_a' => 1.000]);
addStation($pdo, '10', 'Bilbao', 43.2633, -2.9350, '', ['gasolina_95_e5' => 1.000]);
// Sola en su municipio y sin horario ni precios.
addStation($pdo, '20', 'Getxo', 43.3500, -3.0100, '', []);

$one = card($pdo, '1');
expect('rótulo como lo pinta la app', 'MARCA 1', $one['rotulo']);
expect('municipio del título', ' · Bilbao', $one['town']);
expect('lugar como lo pinta la app', 'BILBAO, Bilbao (BIZKAIA)', $one['place']);
expect('24 horas', 'Abierto 24 horas', $one['hours']);
expect('24 horas sin semana', [], $one['week']);
expect('precios con etiqueta, unidad y tendencia', [
    ['label' => 'Gasóleo A', 'price' => '1.500 € ▼'],
    ['label' => 'Gasolina 95', 'price' => '1.600 € ='],
    ['label' => 'Gas Natural Comprimido', 'price' => '1.234 €/kg '],
], $one['fuels']);
expect('fecha de los precios', 'Precios del 20 de noviembre de 2026', $one['updated']);
expect('cómo llegar', 'https://www.google.com/maps/dir/?api=1&destination=43.263,-2.935', $one['directions']);
expect('título de las vecinas', 'Gasóleo A en otras gasolineras cercanas de Bilbao', $one['othersTitle']);
expect('las 5 más cercanas del municipio, de la más barata a la más cara', ['6', '3', '4', '5', '2'], array_column($one['others'], 'id'));
expect('enlace a una vecina', '/stations/6', $one['others'][0]['href']);
expect('dirección y distancia de una vecina', 'CALLE 3 · 1.1 km', $one['others'][1]['address']);
expect('precio de una vecina', '1.700 €', $one['others'][4]['price']);
expect('enlaces al municipio y a la provincia', [
    ['href' => '/gasolineras/bizkaia/bilbao', 'text' => 'Todas las gasolineras de Bilbao'],
    ['href' => '/gasolineras/bizkaia', 'text' => 'Más gasolineras en Bizkaia'],
], $one['links']);

$two = card($pdo, '2');
expect('horario de la semana', [['label' => 'Lunes a viernes', 'value' => '07:00–21:00'], ['label' => 'Sábado y domingo', 'value' => 'cerrado']], $two['week']);
expect('el estado de ahora no se pinta (la página se guarda en la CDN)', '', $two['hours']);
expect('horario ilegible tal cual', 'SEGÚN TEMPORADA', card($pdo, '5')['hours']);

$alone = card($pdo, '20');
expect('sin precios no hay lista', [], $alone['fuels']);
expect('sin precios no hay fecha', '', $alone['updated']);
expect('sin horario no se dice nada', '', $alone['hours']);
expect('sin horario no hay semana', [], $alone['week']);
expect('sola en su municipio', [], $alone['others']);
expect('sin vecinas solo enlaza a la provincia', ['/gasolineras/bizkaia'], array_column($alone['links'], 'href'));

$_GET['pais'] = 'fr';
$french = card($pdo, '1');
expect('fr: 24 horas', 'Ouvert 24 h/24', $french['hours']);
expect('fr: fecha', 'Prix du 20 novembre 2026', $french['updated']);
expect('fr: carburante', 'Gazole', $french['fuels'][0]['label']);
expect('fr: título de las vecinas', "Gazole dans d'autres stations proches à Bilbao", $french['othersTitle']);
expect('fr: enlace a una vecina', '/fr/stations/6', $french['others'][0]['href']);
expect('fr: enlace al municipio', '/fr/stations-service/bizkaia/bilbao', $french['links'][0]['href']);
unset($_GET['pais']);

if ($failures !== []) {
    echo "station-card: " . count($failures) . " fallos\n" . implode("\n", $failures) . "\n";
    exit(1);
}
echo "station-card: OK\n";
