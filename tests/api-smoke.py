import json
import math
import os
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = os.environ.get('BASE_URL', 'http://localhost:8021').rstrip('/')
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
DB = sqlite3.connect(os.path.join(ROOT, 'data', 'gasolinera.sqlite'))
STALE_DAYS = 10
fails = []
skips = []
count = 0


def fetch(path, headers=None):
    global count
    count += 1
    request = urllib.request.Request(BASE + path, headers=headers or {})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.status, dict(response.headers), response.read().decode('utf-8')
    except urllib.error.HTTPError as error:
        return error.code, dict(error.headers), error.read().decode('utf-8')


def get(path, expect=200):
    try:
        code, headers, body = fetch(path)
    except Exception as error:
        fails.append(f'{path}: {error}')
        return None
    try:
        data = json.loads(body)
    except Exception:
        fails.append(f'{path}: respuesta no JSON ({code})')
        return None
    if code != expect:
        fails.append(f'{path}: esperaba {expect}, dio {code} {str(data)[:100]}')
    return data


def check(condition, message):
    if not condition:
        fails.append(message)


def haversine(lat1, lon1, lat2, lon2):
    p = math.pi / 180
    a = 0.5 - math.cos((lat2 - lat1) * p) / 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * (1 - math.cos((lon2 - lon1) * p)) / 2
    return 12742 * math.asin(math.sqrt(a))


BILBAO = (43.2630, -2.9350)

near = get(f'/api/stations/near?lat={BILBAO[0]}&lon={BILBAO[1]}&radius=5&sort=price&fuel=gasoleo_a&limit=30') or {}
stations = near.get('stations', [])
check(len(stations) > 0, 'near: sin estaciones en Bilbao')
prices = [s['precios'].get('gasoleo_a') for s in stations]
check(None not in prices, 'near: alguna estacion sin precio del combustible filtrado')
check(prices == sorted(prices), f'near: no ordenado por precio {prices[:6]}')
check(all(s['distanciaKm'] <= 5 for s in stations), 'near: estaciones fuera del radio')
check(near.get('total', 0) >= len(stations), 'near: total menor que la pagina')

by_distance = (get(f'/api/stations/near?lat={BILBAO[0]}&lon={BILBAO[1]}&radius=10&sort=distance&limit=30') or {}).get('stations', [])
distances = [s['distanciaKm'] for s in by_distance]
check(distances == sorted(distances), f'near distance: no ordenado {distances[:6]}')

get('/api/stations/near', expect=422)
get('/api/stations/near?lat=abc&lon=-2.9', expect=422)
get('/api/stations/near?lat=95&lon=-2.9', expect=422)
get('/api/stations/near?lat=43.2&lon=-2.9&fuel=queroseno', expect=422)

empty = get('/api/stations/search?q=') or {}
check(empty.get('stations') == [] and empty.get('total') == 0 and empty.get('hasMore') is False, f'search vacia: forma incorrecta {empty}')

plain = (get('/api/stations/search?q=bilbao&limit=5') or {}).get('stations', [])
check(len(plain) > 0, 'search bilbao: sin resultados')
check(all(s['distanciaKm'] is None for s in plain), 'search sin ubicacion: distanciaKm deberia ser null (no medida desde el pueblo)')

user = (43.3183, -1.9812)
located = (get(f'/api/stations/search?q=bilbao&lat={user[0]}&lon={user[1]}&limit=5') or {}).get('stations', [])
for s in located:
    expected = haversine(user[0], user[1], s['lat'], s['lon'])
    check(abs(expected - s['distanciaKm']) < 0.05, f"search con ubicacion: distancia {s['distanciaKm']} no medida desde el usuario ({expected:.2f})")

query = 'ca'
fuel = 'glp'
like = f'%{query}%'
expected_total = DB.execute(
    f'''SELECT COUNT(*) FROM stations s
        WHERE (municipio_normalizado LIKE ? OR direccion_normalizada LIKE ? OR rotulo_normalizado LIKE ? OR REPLACE(rotulo_normalizado, ' ', '') LIKE ? OR cp LIKE ? OR localidad_normalizada LIKE ?)
        AND last_seen_date >= date((SELECT MAX(last_seen_date) FROM stations), '-{STALE_DAYS} days')
        AND EXISTS (SELECT 1 FROM current_prices cp WHERE cp.ideess = s.ideess AND cp.carburante = ?)''',
    (like, like, like, like, query + '%', like, fuel)).fetchone()[0]
broad = get(f'/api/stations/search?q={query}&fuel={fuel}&limit=10') or {}
check(broad.get('total') == expected_total, f"search amplia: total {broad.get('total')} y la base tiene {expected_total} (truncado antes de filtrar)")

# Un pueblo sin gasolineras: la API no pregunta a ningún geocodificador y la app lo busca en su lista de lugares
village = get('/api/stations/search?q=Elantxobe&limit=5') or {}
check(village.get('total') == 0 and village.get('geocodedFrom') is None, f"pueblo sin gasolineras: total {village.get('total')}")
# Un municipio con gasolineras trae también las de alrededor, con el centro sacado de la base
town = get('/api/stations/search?q=Amorebieta&limit=50') or {}
own = DB.execute("SELECT COUNT(*) FROM stations WHERE municipio_normalizado LIKE 'amorebieta%'").fetchone()[0]
check(town.get('total', 0) > own, f"municipio: {town.get('total')} resultados y {own} propias, faltan las de alrededor")

# El nombre exacto de un municipio (Irun) pone primero a ese municipio; Iruña, que sin la ñ es «iruna», queda como sugerencia
if DB.execute("SELECT COUNT(*) FROM stations WHERE municipio_normalizado = 'irun'").fetchone()[0] > 0 and DB.execute("SELECT COUNT(*) FROM stations WHERE municipio_normalizado LIKE '%/iruna'").fetchone()[0] > 0:
    exact = get('/api/stations/search?q=irun&limit=30') or {}
    exact_rows = exact.get('stations', [])
    check(len(exact_rows) > 0 and all(s['municipio'] != 'Pamplona/Iruña' for s in exact_rows), 'search irun: salen gasolineras de Pamplona/Iruña entre las de Irun')
    check(any(s['municipio'] == 'Irun' for s in exact_rows), 'search irun: faltan las de Irun')
    check(any(m['municipio'] == 'Pamplona/Iruña' for m in exact.get('alsoMatches', [])), 'search irun: no ofrece Pamplona/Iruña como sugerencia')
    pamplona = get('/api/stations/search?q=pamplona&limit=5') or {}
    check(any(s['municipio'] == 'Pamplona/Iruña' for s in pamplona.get('stations', [])), 'search pamplona: el nombre en castellano deja de encontrar Pamplona/Iruña')
else:
    skips.append('search irun / Iruña (la base no tiene esos municipios)')

places = (get('/api/stations/suggest-places?q=bilb') or {}).get('places', [])
check(any(p['label'].lower().startswith('bilb') for p in places), 'suggest-places: no sugiere Bilbao')

get('/api/stations/bbox?north=43.3', expect=422)
box = (get('/api/stations/bbox?north=43.30&south=43.22&east=-2.88&west=-2.98&fuel=gasoleo_a') or {}).get('stations', [])
check(len(box) > 0 and all(s['precio'] is not None for s in box), 'bbox: sin estaciones o sin precio')
obsolete = DB.execute(
    "SELECT ideess, lat, lon FROM stations WHERE lat IS NOT NULL AND lon IS NOT NULL "
    "AND last_seen_date < date((SELECT MAX(last_seen_date) FROM stations), ?) ORDER BY ideess LIMIT 1",
    (f'-{STALE_DAYS} days',),
).fetchone()
if obsolete:
    stale = (get(f'/api/stations/bbox?north={obsolete[1] + 0.005}&south={obsolete[1] - 0.005}&east={obsolete[2] + 0.005}&west={obsolete[2] - 0.005}') or {}).get('stations', [])
    check(all(s['ideess'] != obsolete[0] for s in stale), f'bbox: incluye estaciones obsoletas ({obsolete[0]})')
else:
    skips.append('bbox: no hay estaciones obsoletas en los datos')
spain = get('/api/stations/bbox?north=44&south=36&east=4&west=-10') or {}
check(len(spain.get('stations', [])) <= 5000, f"bbox: sin limite de filas ({len(spain.get('stations', []))})")

if stations:
    ideess = stations[0]['ideess']
    detail = get(f'/api/stations/{ideess}') or {}
    for key in ('rotulo', 'direccion', 'horario', 'combustibles', 'lat', 'lon'):
        check(key in detail, f'station: falta {key}')
    check('texto' in (detail.get('horario') or {}), 'station: horario sin texto')
    history = get(f'/api/stations/{ideess}/history?fuel=gasoleo_a') or {}
    check(isinstance(history.get('serie'), list), 'history: sin serie')
    get(f'/api/stations/{ideess}/zone-comparison?fuel=gasoleo_a')
get('/api/stations/99999999', expect=404)

national = get('/api/stats/national?fuel=gasoleo_a') or {}
check(national.get('hoy') is not None, 'stats national: sin dato de hoy')
by_fuel = get('/api/stats/by-fuel') or {}
check('gasoleo_a' in by_fuel.get('series', {}), 'stats by-fuel: sin gasoleo_a')
provinces = (get('/api/stats/by-province?fuel=gasoleo_a') or {}).get('provincias', [])
check(len(provinces) > 40, f'stats by-province: solo {len(provinces)} provincias')
buckets = (get('/api/stats/price-distribution?fuel=gasoleo_a') or {}).get('buckets', [])
check(len(buckets) > 3, 'stats distribution: sin tramos')

get('/api/nope', expect=404)

code, headers, _ = fetch(f'/api/stations/near?lat={BILBAO[0]}&lon={BILBAO[1]}')
cache_control = headers.get('Cache-Control') or headers.get('cache-control') or ''
check('max-age' in cache_control, f'near: sin Cache-Control ({cache_control!r})')

code, headers, _ = fetch(f'/api/stations/near?lat={BILBAO[0]}&lon={BILBAO[1]}', {'Origin': 'https://localhost'})
allow_origin = headers.get('Access-Control-Allow-Origin') or headers.get('access-control-allow-origin') or ''
check(allow_origin in ('*', 'https://localhost'), f'CORS: la app nativa (https://localhost) no puede leer la API ({allow_origin!r})')

zone = get(f'/api/stats/zone-average?lat={BILBAO[0]}&lon={BILBAO[1]}&radius=10&fuel=gasoleo_a') or {}
check(zone.get('estaciones', 0) > 0, 'zone-average: sin estaciones en la zona de Bilbao')
check(zone.get('minimo', 0) <= zone.get('media', 0) <= zone.get('maximo', 0), 'zone-average: la media no esta entre el minimo y el maximo')
zone_rows = DB.execute(
    '''SELECT ideess, lat, lon FROM stations
       WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?
       AND last_seen_date >= date((SELECT MAX(last_seen_date) FROM stations), ?)''',
    (BILBAO[0] - 0.2, BILBAO[0] + 0.2, BILBAO[1] - 0.3, BILBAO[1] + 0.3, f'-{STALE_DAYS} days')).fetchall()
zone_ids = [row[0] for row in zone_rows if haversine(BILBAO[0], BILBAO[1], row[1], row[2]) <= 10]
zone_prices = [row[0] for row in DB.execute(
    f"SELECT precio FROM price_history WHERE fecha = ? AND carburante = 'gasoleo_a' AND ideess IN ({','.join('?' * len(zone_ids))})",
    [zone.get('fecha'), *zone_ids])]
check(bool(zone_prices) and abs(sum(zone_prices) / len(zone_prices) - zone.get('media', 0)) < 0.0002, 'zone-average: la media no coincide con la base de datos')
get(f'/api/stats/zone-average?lat={BILBAO[0]}&lon={BILBAO[1]}&fuel=nada', expect=422)
get('/api/stats/zone-average?fuel=gasoleo_a', expect=422)

code, headers, body = fetch('/robots.txt')
check(code == 200 and 'Sitemap:' in body and 'Disallow: /api/' in body, 'robots.txt: falta el sitemap o el bloqueo de /api/')
code, headers, body = fetch('/sitemap.xml')
check(code == 200 and '<sitemapindex' in body and '/sitemap-es.xml</loc>' in body, 'sitemap.xml: no es un indice con el sitemap de Espana')
code, headers, body = fetch('/sitemap-es.xml')
check(code == 200 and body.count('<url>') > 1000 and '/gasolineras/bizkaia</loc>' in body and '/stations/' not in body, f'sitemap-es.xml: pocas URLs ({body.count("<url>")})')
check(body.count('<url>') <= 50000, 'sitemap-es.xml: supera el maximo de 50.000 URLs')
code, headers, body = fetch('/sitemap-xx.xml')
check(code == 404, 'sitemap de un pais inexistente deberia dar 404')
code, headers, body = fetch('/llms.txt')
check(code == 200 and '/sitemap.xml' in body, 'llms.txt: sin mapa de sitio')
code, headers, body = fetch('/gasolineras')
check(code == 200 and '<h1>' in body and '/gasolineras/bizkaia' in body, 'indice de provincias: sin enlaces')
code, headers, body = fetch('/gasolineras/bizkaia')
check(code == 200 and 'rel="canonical" href="' in body and 'BreadcrumbList' in body and '<h1>Gasolineras baratas en Bizkaia</h1>' in body, 'pagina de provincia: falta canonical, migas o h1')
code, headers, body = fetch('/gasolineras/bizkaia/bilbao')
check(code == 200 and 'index, follow' in body and '/stations/' in body, 'pagina de municipio: sin gasolineras enlazadas')
code, headers, body = fetch('/gasolineras/no-existe')
check(code == 404 and 'noindex' in body, 'provincia inexistente: deberia dar 404 con noindex')
code, headers, body = fetch('/gasolineras/bizkaia/no-existe')
check(code == 404, 'municipio inexistente: deberia dar 404')
code, headers, body = fetch('/stations/155')
check(code == 200 and '"@type":"GasStation"' in body and 'rel="canonical" href="' in body and 'application/ld+json' in body, 'ficha de gasolinera: sin datos estructurados o canonical')
check('<meta name="robots" content="noindex, follow">' in body, 'ficha de gasolinera: deberia llevar noindex, follow (no se indexan)')
code, headers, body = fetch('/stations/155')
insight = body.split('id="modal-insight"', 1)[-1].split('</p>', 1)[0]
check('media de' in insight and ' hidden' not in insight.split('>', 1)[0], 'ficha de gasolinera: sin la frase propia con la media de la provincia')
check(body.count('<h1') == 1 and '<h1 class="modal-title">' in body and 'data-prerender="155"' in body and '<li><span>' in body.split('id="modal-fuels"', 1)[-1][:80] and 'href="/gasolineras/bizkaia"' in body, 'ficha de gasolinera: sin la ficha pintada en el HTML (un solo h1, precios y enlace a la provincia)')
code, headers, body = fetch('/stations/zzzz-no-existe-999')
check(code == 404 and 'noindex' in body, 'ficha inexistente: deberia dar 404 con noindex, no 200')
code, headers, body = fetch('/')
check(code == 200 and '"@type":"WebApplication"' in body and '<h1 class="sr-only">' in body and 'rel="canonical"' in body, 'portada: sin datos estructurados, h1 o canonical')
print(f'{count} peticiones, {len(fails)} fallos, {len(skips)} omitidas')
for skipped in skips:
    print(' SKIP', skipped)
for failure in fails:
    print(' -', failure)
if fails:
    sys.exit(1)
