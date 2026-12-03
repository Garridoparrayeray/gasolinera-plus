#!/usr/bin/env python3
"""Comprueba que una base de datos de gasolineras sirve: íntegra, con tablas y con gasolineras suficientes.

uso: check-database.py <base.sqlite> <minimo-de-gasolineras>
Sale con 0 si está bien y con 1 si no (el motivo va a la salida estándar).
"""
import sqlite3
import sys


def main(path, minimum):
    try:
        db = sqlite3.connect('file:' + path + '?mode=ro', uri=True)
        if db.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
            return 'quick_check no devuelve ok'
        stations = db.execute('SELECT COUNT(*) FROM stations').fetchone()[0]
        if stations < minimum:
            return 'solo %d gasolineras (mínimo %d)' % (stations, minimum)
        prices = db.execute('SELECT COUNT(*) FROM current_prices').fetchone()[0]
        if prices < stations:
            return 'solo %d precios para %d gasolineras' % (prices, stations)
        if db.execute("SELECT value FROM meta WHERE key = 'last_snapshot_date'").fetchone() is None:
            return 'sin fecha de la última foto'
    except Exception as error:
        return 'no se puede abrir: %s' % error
    return None


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    problem = main(sys.argv[1], int(sys.argv[2]))
    if problem:
        print(problem)
        sys.exit(1)
    print('base correcta')
