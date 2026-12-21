#!/usr/bin/env bash
# Copia de los precios de Italia hecha desde una conexión doméstica (respaldo del rebuild).
#
# El servidor de MIMIT (Ministero delle Imprese e del Made in Italy) a veces corta la conexión a las máquinas de GitHub («Connection
# reset by peer») o entrega un fichero vacío. Este script se ejecuta en un servidor de casa (ver README.md), baja los dos CSV de
# MIMIT y los sube a la release «home-it» del repositorio. rebuild-schedule.yml solo los usa si la descarga desde GitHub falla y si la
# copia tiene menos de 30 horas (MIMIT publica una vez al día, con la extracción del día anterior).
#
# Necesita: bash, curl, python3 y la CLI de GitHub (gh). El token va en ~/.config/gasolinera/env (GH_TOKEN=...), nunca en este fichero.
set -euo pipefail

ENV_FILE="${GP_ENV_FILE:-$HOME/.config/gasolinera/env}"
if [ -f "$ENV_FILE" ]; then
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  export GH_TOKEN
fi

REPO="${GP_REPO:-Garridoparrayeray/gasolinera-plus}"
TAG="${GP_TAG:-home-it}"
WORK="${GP_WORK:-$HOME/.cache/gasolinera-it}"
MIN_STATIONS="${GP_MIN_STATIONS:-15000}"
MIN_PRICES="${GP_MIN_PRICES:-40000}"
URL_STATIONS="${GP_URL_STATIONS:-https://www.mimit.gov.it/images/exportCSV/anagrafica_impianti_attivi.csv}"
URL_PRICES="${GP_URL_PRICES:-https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv}"
UA='Mozilla/5.0 (compatible; GasolineraPlus/1.0; +https://gasolineraplus.app)'
DRY_RUN="${GP_DRY_RUN:-0}"

mkdir -p "$WORK"
cd "$WORK"
rm -f anagrafica.tmp prezzi.tmp

# Baja un CSV y comprueba que es de verdad: primera línea «Estrazione del AAAA-MM-DD», cabecera con idImpianto y las filas mínimas.
download() {
  local url="$1" out="$2" min="$3"
  curl -fsS --connect-timeout 20 --max-time 300 --retry 5 --retry-delay 20 --retry-all-errors -A "$UA" -o "$out.tmp" "$url" 2>/dev/null || return 1
  python3 - "$out.tmp" "$min" <<'PY' 2>/dev/null || return 1
import sys
lines = open(sys.argv[1], encoding='utf-8', errors='replace').read().splitlines()
assert lines and lines[0].startswith('Estrazione del'), 'sin la línea «Estrazione del»'
assert len(lines) > 1 and 'idImpianto' in lines[1], 'sin cabecera idImpianto'
assert len(lines) - 2 >= int(sys.argv[2]), 'pocas filas: %d' % (len(lines) - 2)
PY
  mv "$out.tmp" "$out"
}

ok=1
download "$URL_STATIONS" home-it-anagrafica.csv "$MIN_STATIONS" || { echo "Registro de gasolineras: sin datos válidos" >&2; ok=0; }
download "$URL_PRICES" home-it-prezzi.csv "$MIN_PRICES" || { echo "Precios: sin datos válidos" >&2; ok=0; }
rm -f ./*.tmp

if [ "$ok" = 0 ]; then
  # Si una falla, no se sube nada: la copia que ya hay en la release sigue valiendo (es de otro día, pero entera) y envejece sola.
  echo "No se pudieron descargar los dos ficheros; no se sube nada." >&2
  exit 1
fi

extraction="$(head -1 home-it-prezzi.csv | sed -E 's/^Estrazione del //; s/[^0-9-]//g')"
printf '{"fetched_at": "%s", "extraction": "%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$extraction" > home-it-meta.json
echo "Descargados: registro $(wc -l < home-it-anagrafica.csv) líneas, precios $(wc -l < home-it-prezzi.csv) líneas, extracción del $extraction"

if [ "$DRY_RUN" = "1" ]; then
  echo "Modo de prueba (GP_DRY_RUN=1): no se sube nada. Ficheros en $WORK:"
  ls -la "$WORK"
  exit 0
fi

# Subida a la release «home-it». Es una versión previa («prerelease») para que nunca pase a ser la «última»: la web enlaza a la última release.
if ! gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  gh release create "$TAG" --repo "$REPO" --prerelease --latest=false \
    --title "Copia de los precios de Italia hecha en casa" \
    --notes "Copia de los dos CSV de MIMIT, hecha desde una conexión doméstica por scripts/home/fetch-italy.sh. Solo la usa rebuild-schedule.yml cuando MIMIT no contesta a GitHub."
fi
gh release upload "$TAG" --repo "$REPO" --clobber home-it-meta.json home-it-anagrafica.csv home-it-prezzi.csv
echo "Subido a la release $TAG."
