<?php

require __DIR__ . '/../api/Services/OpeningHours.php';

use Services\OpeningHours;

$failures = 0;

function at(string $isoDateTime): \DateTime
{
    return new \DateTime($isoDateTime, new \DateTimeZone('Europe/Madrid'));
}

function expectSame(string $name, mixed $expected, mixed $actual): void
{
    global $failures;
    if ($expected !== $actual) {
        $failures++;
        echo "MAL $name: esperaba " . var_export($expected, true) . ', obtuvo ' . var_export($actual, true) . "\n";
    }
}

$monday = '2026-09-28';
$friday = '2026-10-02';
$saturday = '2026-10-03';
$sunday = '2026-10-04';

expectSame('abre mañana', 'Cerrado, abre mañana a las 06:00', OpeningHours::describe('L-D: 06:00-22:00', at("$monday 23:00"))['texto']);
expectSame('abre hoy', 'Cerrado, abre a las 06:00', OpeningHours::describe('L-D: 06:00-22:00', at("$monday 05:00"))['texto']);
expectSame('abre el lunes', 'Cerrado, abre el lunes a las 07:00', OpeningHours::describe('L-V: 07:00-21:00', at("$saturday 10:00"))['texto']);
expectSame('abierto cierra', 'Abierto, cierra a las 22:00', OpeningHours::describe('L-D: 06:00-22:00', at("$monday 12:00"))['texto']);
expectSame('nocturno viernes noche', true, OpeningHours::isOpenAt('V-S: 20:00-02:00', at("$friday 23:30")));
expectSame('nocturno madrugada del sabado', true, OpeningHours::isOpenAt('V-S: 20:00-02:00', at("$saturday 01:00")));
expectSame('nocturno madrugada del domingo', true, OpeningHours::isOpenAt('V-S: 20:00-02:00', at("$sunday 01:00")));
expectSame('nocturno madrugada del viernes cerrado', false, OpeningHours::isOpenAt('V-S: 20:00-02:00', at("$friday 01:00")));
expectSame('nocturno cierra a las 02', 'Abierto, cierra a las 02:00', OpeningHours::describe('V-S: 20:00-02:00', at("$saturday 01:00"))['texto']);
expectSame('partido tarde', true, OpeningHours::isOpenAt('L-V: 08:00-14:00 Y 16:00-20:00', at("$monday 17:00")));
expectSame('partido mediodia', false, OpeningHours::isOpenAt('L-V: 08:00-14:00 Y 16:00-20:00', at("$monday 15:00")));
expectSame('24h texto', true, OpeningHours::isAlwaysOpen('L-D: 24H'));
expectSame('24h rango', true, OpeningHours::isAlwaysOpen('L-D: 00:00-24:00'));
expectSame('24h por bloques', true, OpeningHours::isAlwaysOpen('L-V: 00:00-23:59; S-D: 00:00-24:00'));
expectSame('24h solo entre semana', false, OpeningHours::isAlwaysOpen('L-V: 00:00-24:00; S: 08:00-14:00'));
expectSame('vacio', null, OpeningHours::isOpenAt('', at("$monday 12:00")));
expectSame('ilegible', 'desconocido', OpeningHours::describe('SEGÚN TEMPORADA', at("$monday 12:00"))['estado']);

$spec = OpeningHours::specification('L-V: 07:00-21:00; S: 08:00-14:00 Y 16:00-20:00');
expectSame('especificacion bloques', 3, count($spec));
expectSame('especificacion dias', ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], $spec[0]['dayOfWeek']);
expectSame('especificacion abre', '07:00', $spec[0]['opens']);
expectSame('especificacion cierra', '21:00', $spec[0]['closes']);
expectSame('especificacion sabado tarde', '16:00', $spec[2]['opens']);
expectSame('especificacion 24h', 7, count(OpeningHours::specification('L-D: 24H')[0]['dayOfWeek']));
expectSame('especificacion 24h cierra', '23:59', OpeningHours::specification('L-D: 24H')[0]['closes']);
expectSame('especificacion ilegible', [], OpeningHours::specification('SEGÚN TEMPORADA'));
expectSame('especificacion vacio', [], OpeningHours::specification(''));

// La semana por líneas que pinta el servidor en la ficha: lo mismo que GPCountry.weeklyHours en el navegador.
expectSame('semana por bloques', [
    ['label' => 'Lunes a viernes', 'value' => '07:00–21:00'],
    ['label' => 'Sábado', 'value' => '08:00–14:00 y 16:00–20:00'],
    ['label' => 'Domingo', 'value' => 'cerrado'],
], OpeningHours::weekly('L-V: 07:00-21:00; S: 08:00-14:00 Y 16:00-20:00', 'es'));
expectSame('semana todos los dias', [['label' => 'Todos los días', 'value' => '06:00–22:00']], OpeningHours::weekly('L-D: 06:00-22:00', 'es'));
expectSame('semana 24h todos los dias sin lineas', [], OpeningHours::weekly('L-D: 24H', 'es'));
expectSame('semana 24h un dia y hora sin cero', [
    ['label' => 'Lundi au samedi', 'value' => '07:00–22:00'],
    ['label' => 'Dimanche', 'value' => '24 h/24'],
], OpeningHours::weekly('L-S: 7:00-22:00; D: 24 H', 'fr'));
expectSame('semana fin de semana', [
    ['label' => 'Lunedì alle venerdì', 'value' => 'chiuso'],
    ['label' => 'Sabato e domenica', 'value' => '09:00–14:00'],
], OpeningHours::weekly('S-D: 09:00-14:00', 'it'));
expectSame('semana en euskera', [['label' => 'Astelehena–ostirala', 'value' => '07:00–21:00'], ['label' => 'Larunbata eta igandea', 'value' => 'itxita']], OpeningHours::weekly('L-V: 07:00-21:00', 'eu'));
expectSame('semana ilegible', [], OpeningHours::weekly('SEGÚN TEMPORADA', 'es'));
expectSame('semana vacia', [], OpeningHours::weekly('', 'pt'));

if ($failures > 0) {
    echo "horarios: $failures fallos\n";
    exit(1);
}
echo "horarios: OK\n";
