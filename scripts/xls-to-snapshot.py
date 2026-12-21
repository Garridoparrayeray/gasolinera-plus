#!/usr/bin/env python3
"""Plan C de España: convierte el XLS del Geoportal en el mismo JSON que sirve el REST del Ministerio.

El XLS no trae los identificadores (IDEESS, municipio, provincia, CCAA), que son la clave de todo el histórico. Se recuperan emparejando cada fila con la base de datos anterior por coordenadas y dirección.

Las gasolineras que no se pueden emparejar (altas nuevas de las últimas horas) entran con un identificador provisional,
«x» + 10 caracteres de un hash de coordenadas y dirección (estable de un día a otro, para que acumulen histórico), siempre que
su municipio ya exista en la base (de ahí salen los códigos de municipio, provincia y comunidad). Cuando vuelve el REST,
scripts/sources.php (reconcileProvisionalStations) las sustituye por la gasolinera real. Si el municipio no está en la base, se dejan fuera.

El XLS escribe el municipio en mayúsculas («IRUN», «PAMPLONA/IRUÑA») y el REST no («Irun», «Pamplona/Iruña»); lo demás
(dirección, localidad, provincia, rótulo) viene igual en los dos. El nombre del municipio sale de config/municipios-es.json
(sacado de una base hecha con el REST), luego de la base anterior y, si no está en ninguna, del XLS.

uso: xls-to-snapshot.py <preciosEESS_es.xls> <base-anterior.sqlite> <salida.json>
"""
import hashlib
import json
import os
import re
import sqlite3
import sys
import unicodedata

import xlrd

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def norm(text):
    text = unicodedata.normalize('NFD', str(text))
    text = ''.join(c for c in text if unicodedata.category(c) != 'Mn')
    return re.sub(r'\s+', ' ', text).strip().lower()


def main(xls_path, db_path, out_path):
    fuels = json.load(open(os.path.join(ROOT, 'config', 'fuels.json'), encoding='utf-8'))
    field_by_header = {}
    for fuel in fuels:
        source = fuel['sources'].get('es')
        if source:
            field_by_header[norm(source)] = source
    field_by_header[norm('Precio BGNC')] = 'Precio Biogas Natural Comprimido'
    field_by_header[norm('Precio BGNL')] = 'Precio Biogas Natural Licuado'

    book = xlrd.open_workbook(xls_path)
    sheet = book.sheet_by_index(0)
    stamp = str(sheet.cell_value(0, 1)).strip()
    header_row = None
    for r in range(min(10, sheet.nrows)):
        if norm(sheet.cell_value(r, 0)) == 'provincia':
            header_row = r
            break
    if header_row is None:
        raise SystemExit('XLS sin fila de cabecera')
    headers = [norm(sheet.cell_value(header_row, c)) for c in range(sheet.ncols)]
    column = {name: i for i, name in enumerate(headers)}

    official_names = json.load(open(os.path.join(ROOT, 'config', 'municipios-es.json'), encoding='utf-8'))
    known = {}
    places = {}
    provinces = {}
    db = sqlite3.connect(db_path)
    db.row_factory = sqlite3.Row
    for row in db.execute('SELECT * FROM stations'):
        key = (round(row['lat'], 4), round(row['lon'], 4))
        known.setdefault(key, []).append(row)
        places.setdefault((norm(row['provincia']), norm(row['municipio'])), (row['municipio_id'], row['provincia_id'], row['ccaa_id'], row['municipio']))
        provinces.setdefault(norm(row['provincia']), (row['provincia_id'], row['ccaa_id']))
    # Si hay una real y una provisional en el mismo sitio, gana la real.
    for candidates in known.values():
        candidates.sort(key=lambda s: str(s['ideess'])[:1] == 'x')

    def cell(r, name):
        index = column.get(name)
        if index is None:
            return ''
        value = sheet.cell_value(r, index)
        if isinstance(value, float):
            value = ('%s' % value).replace('.', ',')
        return str(value).strip()

    stations = []
    unmatched = 0
    provisional = 0
    for r in range(header_row + 1, sheet.nrows):
        lat_text, lon_text = cell(r, 'latitud'), cell(r, 'longitud')
        try:
            lat = float(lat_text.replace(',', '.'))
            lon = float(lon_text.replace(',', '.'))
        except ValueError:
            continue
        candidates = known.get((round(lat, 4), round(lon, 4)), [])
        address = norm(cell(r, 'direccion'))
        match = None
        for candidate in candidates:
            if norm(candidate['direccion']) == address:
                match = candidate
                break
        if match is None and len(candidates) == 1:
            match = candidates[0]
        if match is not None:
            ids = (match['ideess'], match['municipio_id'], match['provincia_id'], match['ccaa_id'])
            known_name = match['municipio']
        else:
            place = places.get((norm(cell(r, 'provincia')), norm(cell(r, 'municipio'))))
            if place is None:
                unmatched += 1
                continue
            digest = hashlib.sha1(('%.4f|%.4f|%s' % (lat, lon, address)).encode('utf-8')).hexdigest()[:10]
            ids = ('x' + digest, place[0], place[1], place[2])
            known_name = place[3]
            provisional += 1
        municipio = official_names.get(str(ids[1])) or known_name or cell(r, 'municipio')
        item = {
            'IDEESS': ids[0], 'IDMunicipio': ids[1], 'IDProvincia': ids[2],
            'IDCCAA': ids[3], 'C.P.': cell(r, 'codigo postal'), 'Dirección': cell(r, 'direccion'),
            'Horario': cell(r, 'horario'), 'Latitud': lat_text, 'Longitud (WGS84)': lon_text,
            'Localidad': cell(r, 'localidad'), 'Margen': cell(r, 'margen'), 'Municipio': municipio,
            'Provincia': cell(r, 'provincia'), 'Rótulo': cell(r, 'rotulo'), 'Tipo Venta': cell(r, 'tipo venta'),
        }
        for header, name in field_by_header.items():
            item[name] = cell(r, header)
        stations.append(item)

    print('XLS: %d gasolineras emparejadas (%d con identificador provisional), %d sin emparejar' % (len(stations) - provisional, provisional, unmatched), file=sys.stderr)
    # La fecha del XLS es «dd/mm/aaaa hh:mm»; el REST la da con segundos.
    if len(stamp) == 16:
        stamp += ':00'
    json.dump({'Fecha': stamp, 'ListaEESSPrecio': stations}, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False)


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
