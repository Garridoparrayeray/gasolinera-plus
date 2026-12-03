<?php

// El XML de roulez-eco (respaldo de Francia) se convierte a los mismos registros que el dataset principal.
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

$recent = date('Y-m-d H:i:s');
$xml = '<?xml version="1.0" encoding="UTF-8"?><pdv_liste>'
    . '<pdv id="1000001" latitude="4623000" longitude="520000" cp="01000" pop="R"><adresse>1 rue Test</adresse><ville>Bourg</ville>'
    . '<horaires automate-24-24="0"><jour id="1" nom="Lundi" ferme=""><horaire ouverture="08.00" fermeture="19.00"/></jour>'
    . '<jour id="2" nom="Mardi" ferme=""><horaire ouverture="08.00" fermeture="19.00"/></jour><jour id="7" nom="Dimanche" ferme="1"/></horaires>'
    . '<prix nom="Gazole" id="1" maj="' . $recent . '" valeur="1.999"/><prix nom="SP98" id="6" maj="' . $recent . '" valeur="2.101"/></pdv>'
    . '<pdv id="2000002" latitude="4300000" longitude="200000" cp="20000" pop="A"><adresse>Route</adresse><ville>Ajaccio</ville>'
    . '<horaires automate-24-24="1"/><prix nom="E10" id="5" maj="' . $recent . '" valeur="1.859"/></pdv></pdv_liste>';

$known = ['1000001' => ['provincia' => 'Ain', 'provincia_id' => '01', 'ccaa_id' => '84']];
$records = frenchRecordsFromXml($xml, $known, ['2A' => ['provincia' => 'Corse-du-Sud', 'provincia_id' => '2A', 'ccaa_id' => '94']]);

expect('dos gasolineras', count($records) === 2, (string)count($records));
expect('departamento de una gasolinera conocida', $records[0]['departement'] === 'Ain' && $records[0]['code_region'] === '84');
expect('departamento de una nueva por su código postal (Córcega)', $records[1]['code_departement'] === '2A' && $records[1]['departement'] === 'Corse-du-Sud');
expect('coordenadas en la misma escala que el dataset principal', $records[0]['latitude'] === '4623000');
expect('horario de lunes a martes', frenchHours($records[0]) === 'L-M: 08:00-19:00', frenchHours($records[0]));
expect('automate 24/24', frenchHours($records[1]) === 'L-D: 24H', frenchHours($records[1]));
$prices = json_decode($records[0]['prix'], true);
expect('precios con nombre, valor y fecha', count($prices) === 2 && $prices[0]['@nom'] === 'Gazole' && $prices[0]['@valeur'] === '1.999');
try {
    frenchRecordsFromXml('<html>no es xml de precios</html>', [], []);
    expect('un XML que no es el esperado se rechaza', false);
} catch (\RuntimeException $e) {
    expect('un XML que no es el esperado se rechaza', true);
}

exit($failures > 0 ? 1 : 0);
