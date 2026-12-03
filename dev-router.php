<?php

$uri = urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
$gpCountries = array_keys(json_decode((string)file_get_contents(__DIR__ . '/config/countries.json'), true));
$gpCodes = implode('|', $gpCountries);
$gpPrefixes = implode('|', array_filter($gpCountries, fn($code) => $code !== 'es'));
$gpSections = '/gasolineras';
preg_match_all("/'(\\w+)' => \\['section' => '([^']+)'/", (string)file_get_contents(__DIR__ . '/api/Services/Seo.php'), $gpMatches, PREG_SET_ORDER);
if ($gpMatches !== []) {
    $gpSections = implode('|', array_map(fn($m) => ($m[1] === 'es' ? '' : '/' . $m[1]) . '/' . $m[2], $gpMatches));
}

if ($uri === '/api/shell.php' || preg_match('#\.(sqlite|sqlite3|db|env|log)$#i', $uri) || str_contains($uri, '/.')) {
    http_response_code(404);
    echo 'Not found';
    return true;
}

if (preg_match('#^/data/[\w./-]+\.(json|bin|gz)$#', $uri) && !str_contains($uri, '..') && is_file(__DIR__ . $uri)) {
    header('Access-Control-Allow-Origin: *');
    if (str_ends_with($uri, '.json')) {
        header('Content-Type: application/json; charset=utf-8');
    } else {
        header('Content-Type: application/octet-stream');
    }
    readfile(__DIR__ . $uri);
    return true;
}

if ($uri !== '/' && is_file(__DIR__ . $uri)) {
    return false;
}

if (str_starts_with($uri, '/api/')) {
    require __DIR__ . '/api/index.php';
    return true;
}
if ($uri === '/robots.txt' || $uri === '/sitemap.xml' || $uri === '/llms.txt' || preg_match('#^/sitemap-(' . $gpCodes . ')\.xml$#', $uri) || preg_match('#^(' . $gpSections . ')(/|$)#', $uri)) {
    require __DIR__ . '/api/seo.php';
    return true;
}
if ($uri === '/' || preg_match('#^(/(' . $gpPrefixes . '))?/stations/#', $uri) || preg_match('#^/(' . $gpPrefixes . ')/?$#', $uri)) {
    require __DIR__ . '/api/shell.php';
    return true;
}

http_response_code(404);
echo 'Not found';
