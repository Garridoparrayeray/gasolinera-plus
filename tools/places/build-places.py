"""Genera data/places-<país>.json con las ciudades y pueblos de cada país (GeoNames, licencia CC BY 4.0).

Sirve para que el buscador encuentre cualquier lugar aunque no tenga gasolineras. Cada fila:
[nombre, latitud, longitud, población, provincia o departamento, otros nombres separados por «|»].
Uso: python3 tools/places/build-places.py [carpeta con cities500.txt y admin2Codes.txt]; si faltan, los descarga.
"""
import json
import re
import sys
import unicodedata
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COUNTRIES = json.loads((ROOT / 'config' / 'countries.json').read_text(encoding='utf-8'))
BASE = 'https://download.geonames.org/export/dump/'
LATIN = re.compile(r"^[A-Za-zÀ-ÖØ-öø-ÿĀ-ž'’ .\-]+$")


def normalize(text):
    text = unicodedata.normalize('NFD', text.lower())
    return ''.join(c for c in text if unicodedata.category(c) != 'Mn')


SUB_PREFIXES = ('Provincia de ', 'Provincia di ', 'Province of ', 'Città metropolitana di ', 'Citta metropolitana di ',
                'Libero consorzio comunale di ', 'Distrito de ', 'Distrito do ', 'Comunidad de ', 'Comunidad Foral de ')


def clean_sub(text):
    for prefix in SUB_PREFIXES:
        if text.startswith(prefix):
            return text[len(prefix):]
    return text


def fetch(folder, name):
    path = folder / name
    if path.exists():
        return path
    print('descargando', name)
    if name.endswith('.zip'):
        urllib.request.urlretrieve(BASE + name, folder / name)
        with zipfile.ZipFile(folder / name) as z:
            z.extractall(folder)
        return folder / name.replace('.zip', '.txt')
    urllib.request.urlretrieve(BASE + name, path)
    return path


def local_names(folder, code, lang, ids):
    """Nombre de cada lugar en el idioma del país (el marcado como preferido, si lo hay)."""
    upper = code.upper()
    zip_path = folder / f'alt{upper}.zip'
    txt = folder / f'alt{upper}' / f'{upper}.txt'
    if not txt.exists():
        print('descargando alternatenames', upper)
        urllib.request.urlretrieve(f'{BASE}alternatenames/{upper}.zip', zip_path)
        with zipfile.ZipFile(zip_path) as z:
            z.extract(f'{upper}.txt', folder / f'alt{upper}')
    best = {}
    for line in txt.read_text(encoding='utf-8').splitlines():
        f = line.split('\t')
        if len(f) < 8 or f[1] not in ids or f[2] != lang or f[6] == '1' or f[7] == '1':
            continue
        alt = f[3].strip()
        if not alt or not LATIN.match(alt) or not alt[0].isupper():
            continue
        rank = 0
        if f[4] == '1':
            rank = 1
        if f[1] not in best or rank > best[f[1]][0]:
            best[f[1]] = (rank, alt)
    return {gid: alt for gid, (rank, alt) in best.items()}


def main():
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('/tmp/geonames')
    folder.mkdir(parents=True, exist_ok=True)
    cities = fetch(folder, 'cities500.zip' if not (folder / 'cities500.txt').exists() else 'cities500.txt')
    admin2 = {}
    for line in fetch(folder, 'admin2Codes.txt').read_text(encoding='utf-8').splitlines():
        code, name, *_ = line.split('\t')
        admin2[code] = name
    admin1 = {}
    for line in fetch(folder, 'admin1CodesASCII.txt').read_text(encoding='utf-8').splitlines():
        code, name, *_ = line.split('\t')
        admin1[code] = name
    rows = {code: [] for code in COUNTRIES}
    wanted = {code: set() for code in COUNTRIES}
    lines = cities.read_text(encoding='utf-8').splitlines()
    for line in lines:
        f = line.split('\t')
        if f[8].lower() in wanted:
            wanted[f[8].lower()].add(f[0])
    local = {code: local_names(folder, code, COUNTRIES[code]['lang'], wanted[code]) for code in COUNTRIES}
    for line in lines:
        f = line.split('\t')
        country = f[8].lower()
        if country not in rows:
            continue
        name, ascii_name, alternates, lat, lon, population = f[1], f[2], f[3], float(f[4]), float(f[5]), int(f[14] or 0)
        # GeoNames guarda las grandes ciudades con su nombre en inglés («Lisbon», «Rome»): a partir de 100.000
        # habitantes se enseña el del idioma del país. En las pequeñas, su nombre ya es el oficial («Hondarribia»).
        shown = name
        if population >= 100000:
            shown = local[country].get(f[0], name)
        if shown != name:
            alternates = name + ',' + alternates
        sub = clean_sub(admin2.get(f'{f[8]}.{f[10]}.{f[11]}') or admin1.get(f'{f[8]}.{f[10]}') or '')
        name = shown
        seen = {normalize(name)}
        alts = []
        for alt in [ascii_name] + alternates.split(','):
            alt = alt.strip()
            key = normalize(alt)
            # Fuera códigos de aeropuerto («BIO») y transcripciones en minúscula («yi lun»): solo nombres reales
            if not alt or key in seen or len(alt) > 40 or not LATIN.match(alt) or not alt[0].isupper() or (alt.isupper() and len(alt) <= 4):
                continue
            seen.add(key)
            alts.append(alt)
            if len(alts) == 5:
                break
        rows[country].append([name, round(lat, 4), round(lon, 4), population, sub, '|'.join(alts)])
    out = ROOT / 'data'
    for country, items in rows.items():
        items.sort(key=lambda r: (-r[3], r[0]))
        path = out / f'places-{country}.json'
        path.write_text(json.dumps(items, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
        print(country, len(items), 'lugares', path.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
