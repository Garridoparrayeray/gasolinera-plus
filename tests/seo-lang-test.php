<?php

require __DIR__ . '/../api/Core/Country.php';
require __DIR__ . '/../api/Services/Seo.php';

use Services\Seo;

$failures = 0;

function expectLang(string $label, string $country, ?string $lang, string $expected): void
{
    global $failures;
    $_GET = array('pais' => $country);
    if ($lang !== null) {
        $_GET['lang'] = $lang;
    }
    $actual = Seo::lang();
    if ($actual !== $expected) {
        $failures++;
        echo "MAL $label: esperaba «$expected» y salio «$actual»\n";
    }
}

expectLang('Francia sin idioma pedido sale en francés', 'fr', null, 'fr');
expectLang('Francia con ?lang=es sale en español', 'fr', 'es', 'es');
expectLang('Francia con ?lang=eu sale en euskera', 'fr', 'eu', 'eu');
expectLang('un idioma que no existe se ignora', 'fr', 'zz', 'fr');
expectLang('un valor raro se ignora', 'fr', '../../x', 'fr');

if ($failures > 0) {
    echo "seo-lang: $failures fallos\n";
    exit(1);
}
echo "seo-lang: OK\n";
