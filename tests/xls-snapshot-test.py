#!/usr/bin/env python3
"""Prueba scripts/xls-to-snapshot.py con un Excel de tres gasolineras: una emparejada, una nueva con identificador
provisional (municipio conocido) y una nueva en un municipio desconocido, que se deja fuera. Necesita xlrd."""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
failures = 0


def expect(label, ok, detail=''):
    global failures
    print(('OK   ' if ok else 'MAL  ') + label + ('' if ok else ' ' + str(detail)))
    if not ok:
        failures += 1


def run(db_path, out_path):
    result = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'xls-to-snapshot.py'),
                             os.path.join(ROOT, 'tests', 'fixtures', 'preciosEESS_es-prueba.xls'), db_path, out_path],
                            capture_output=True, text=True)
    return result, json.load(open(out_path, encoding='utf-8')) if result.returncode == 0 else None


with tempfile.TemporaryDirectory() as tmp:
    db_path = os.path.join(tmp, 'base.sqlite')
    db = sqlite3.connect(db_path)
    db.execute('CREATE TABLE stations (ideess TEXT PRIMARY KEY, lat REAL, lon REAL, direccion TEXT, provincia TEXT, municipio TEXT, municipio_id TEXT, provincia_id TEXT, ccaa_id TEXT)')
    db.execute("INSERT INTO stations VALUES ('4375', 39.211417, -1.539167, 'AVENIDA CASTILLA LA MANCHA, 26', 'ALBACETE', 'Abengibre', '52', '02', '07')")
    db.execute("INSERT INTO stations VALUES ('5122', 39.100389, -1.346083, 'CR CM-332, 46,4', 'ALBACETE', 'Alatoz', '53', '02', '07')")
    db.commit()

    result, data = run(db_path, os.path.join(tmp, 'salida1.json'))
    expect('el conversor termina bien', result.returncode == 0, result.stderr)
    stations = data['ListaEESSPrecio']
    ids = [s['IDEESS'] for s in stations]
    expect('entran dos de las tres (la del municipio desconocido se deja fuera)', len(stations) == 2, ids)
    expect('la emparejada conserva su identificador real', ids[0] == '4375' and stations[0]['IDMunicipio'] == '52')
    provisional = stations[1]
    expect('la nueva lleva identificador provisional x + 10 caracteres', provisional['IDEESS'][0] == 'x' and len(provisional['IDEESS']) == 11, provisional['IDEESS'])
    expect('la provisional toma municipio, provincia y comunidad de la base', (provisional['IDMunicipio'], provisional['IDProvincia'], provisional['IDCCAA']) == ('53', '02', '07'))
    expect('el municipio con su nombre de siempre, no en las mayúsculas del XLS', (stations[0]['Municipio'], provisional['Municipio']) == ('Abengibre', 'Alatoz'), (stations[0]['Municipio'], provisional['Municipio']))
    expect('los precios y la fecha pasan', provisional['Precio Gasoleo A'] == '1,689' and data['Fecha'] == '10/12/2026 07:00:00', (provisional.get('Precio Gasoleo A'), data['Fecha']))
    expect('el resumen cuenta la provisional', '1 con identificador provisional' in result.stderr and '1 sin emparejar' in result.stderr, result.stderr)

    result2, data2 = run(db_path, os.path.join(tmp, 'salida2.json'))
    expect('el identificador provisional es estable entre ejecuciones', data2['ListaEESSPrecio'][1]['IDEESS'] == provisional['IDEESS'])

    # Al día siguiente la base ya tiene la provisional: se vuelve a emparejar con ella en vez de crear otra.
    db = sqlite3.connect(db_path)
    db.execute("INSERT INTO stations VALUES (?, 39.100999, -1.346999, 'CALLE NUEVA, 3', 'ALBACETE', 'Alatoz', '53', '02', '07')", (provisional['IDEESS'],))
    db.commit()
    result3, data3 = run(db_path, os.path.join(tmp, 'salida3.json'))
    expect('con la provisional ya en la base se reutiliza su identificador', data3['ListaEESSPrecio'][1]['IDEESS'] == provisional['IDEESS'] and '0 con identificador provisional' in result3.stderr, result3.stderr)

    # Si luego llega la real en el mismo sitio, gana la real.
    db.execute("INSERT INTO stations VALUES ('9999', 39.100999, -1.346999, 'CALLE NUEVA, 3', 'ALBACETE', 'Alatoz', '53', '02', '07')")
    db.commit()
    result4, data4 = run(db_path, os.path.join(tmp, 'salida4.json'))
    expect('si hay una real y una provisional en el mismo sitio, gana la real', data4['ListaEESSPrecio'][1]['IDEESS'] == '9999', [s['IDEESS'] for s in data4['ListaEESSPrecio']])

print('RESULTADO xls-snapshot: ' + ('OK' if failures == 0 else 'FALLA (%d)' % failures))
sys.exit(0 if failures == 0 else 1)
