<?php

require __DIR__ . '/../api/Core/Country.php';
require __DIR__ . '/../api/Services/Seo.php';

use Services\Seo;

$failures = 0;

function expectTitle(string $label, string $input, string $expected): void
{
    global $failures;
    $actual = Seo::fitTitle($input);
    if ($actual !== $expected) {
        $failures++;
        echo "MAL $label: esperaba «$expected» y salio «$actual»\n";
    }
}

expectTitle('corto: se queda igual con la marca', 'Gasolineras en Bilbao: precios hoy | Gasolinera+', 'Gasolineras en Bilbao: precios hoy | Gasolinera+');
expectTitle('largo: pierde la marca', 'Informe de precios de los carburantes: diciembre de 2026 | Gasolinera+', 'Informe de precios de los carburantes: diciembre de 2026');
expectTitle('sin marca no se toca', 'Distributori a Santo Stefano Quisquina (Agrigento): prezzi di oggi', 'Distributori a Santo Stefano Quisquina (Agrigento): prezzi di oggi');

$long = Seo::fitTitle('Station Une Entreprise De Carburants Avec Un Nom Vraiment Tres Long · Commune Aussi Tres Longue Saint-Quelquechose: prix du jour | Gasolinera+');
if (mb_strlen($long) > 70 || !str_ends_with($long, '…')) {
    $failures++;
    echo "MAL recorte: «$long» (" . mb_strlen($long) . ")\n";
}
if (str_contains($long, 'Gasolinera+')) {
    $failures++;
    echo "MAL recorte: la marca no debia quedar en un titulo largo\n";
}

if ($failures > 0) {
    echo "seo-title: $failures fallos\n";
    exit(1);
}
echo "seo-title: OK\n";
