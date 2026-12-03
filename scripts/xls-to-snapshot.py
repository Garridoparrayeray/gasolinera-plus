#!/usr/bin/env python3
"""Plan C de España: convierte el XLS del Geoportal en el mismo JSON que sirve el REST del Ministerio.

El XLS no trae los identificadores (IDEESS, municipio, provincia, CCAA), que son la clave de todo el histórico.
Se recuperan emparejando cada fila con la base de datos anterior por coordenadas y dirección; las gasolineras que
no se pueden emparejar (altas nuevas de las últimas horas) se dejan fuera hasta que vuelva el REST.

uso: xls-to-snapshot.py <preciosEESS_es.xls> <base-anterior.sqlite> <salida.json>
"""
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

    known = {}
    db = sqlite3.connect(db_path)
    db.row_factory = sqlite3.Row
    for row in db.execute('SELECT * FROM stations'):
        key = (round(row['lat'], 4), round(row['lon'], 4))
        known.setdefault(key, []).append(row)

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
        if match is None:
            unmatched += 1
            continue
        item = {
            'IDEESS': match['ideess'], 'IDMunicipio': match['municipio_id'], 'IDProvincia': match['provincia_id'],
            'IDCCAA': match['ccaa_id'], 'C.P.': cell(r, 'codigo postal'), 'Dirección': cell(r, 'direccion'),
            'Horario': cell(r, 'horario'), 'Latitud': lat_text, 'Longitud (WGS84)': lon_text,
            'Localidad': cell(r, 'localidad'), 'Margen': cell(r, 'margen'), 'Municipio': cell(r, 'municipio'),
            'Provincia': cell(r, 'provincia'), 'Rótulo': cell(r, 'rotulo'), 'Tipo Venta': cell(r, 'tipo venta'),
        }
        for header, name in field_by_header.items():
            item[name] = cell(r, header)
        stations.append(item)

    print('XLS: %d gasolineras emparejadas, %d sin emparejar' % (len(stations), unmatched), file=sys.stderr)
    # La fecha del XLS es «dd/mm/aaaa hh:mm»; el REST la da con segundos.
    if len(stamp) == 16:
        stamp += ':00'
    json.dump({'Fecha': stamp, 'ListaEESSPrecio': stations}, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False)


if __name__ == '__main__':
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
