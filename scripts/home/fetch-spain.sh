#!/usr/bin/env bash
# Copia de los precios de España hecha desde una conexión doméstica (plan D).
#
# El Ministerio a veces rechaza (503, o no contesta) a las máquinas de GitHub aunque desde una casa se descargue bien. Este script
# se ejecuta en un servidor de casa (ver README.md), baja el REST del Ministerio y el Excel del Geoportal y los sube a la release
# «home-es» del repositorio. rebuild-schedule.yml solo los usa si el REST y el Excel fallan desde GitHub y si la copia tiene menos de 8 horas.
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
TAG="${GP_TAG:-home-es}"
WORK="${GP_WORK:-$HOME/.cache/gasolinera-es}"
MIN_STATIONS="${GP_MIN_STATIONS:-8000}"
REST_NEW="${GP_REST_NEW:-https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/}"
REST_OLD="${GP_REST_OLD:-https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/}"
XLS_URL="${GP_XLS_URL:-https://geoportalgasolineras.es/resources/files/preciosEESS_es.xls}"
UA='Mozilla/5.0 (compatible; GasolineraPlus/1.0; +https://gasolineraplus.app)'
DRY_RUN="${GP_DRY_RUN:-0}"

mkdir -p "$WORK"
cd "$WORK"
rm -f rest.tmp xls.tmp

got_json=0
got_xls=0

# 1) REST del Ministerio (con identificadores reales). Se prueba la dirección nueva y la antigua.
for url in "$REST_NEW" "$REST_OLD"; do
  if curl -fsS --connect-timeout 15 --max-time 180 -A "$UA" -H 'Accept: application/json' -o rest.tmp "$url" 2>/dev/null; then
    if python3 - rest.tmp "$MIN_STATIONS" <<'PY'
import json, sys
data = json.load(open(sys.argv[1], encoding='utf-8'))
assert isinstance(data.get('ListaEESSPrecio'), list) and len(data['ListaEESSPrecio']) >= int(sys.argv[2]), 'pocas gasolineras'
assert data.get('Fecha'), 'sin fecha'
PY
    then
      mv rest.tmp home-snapshot-es.json
      got_json=1
      echo "REST ok: $url"
      break
    fi
  fi
  echo "REST sin datos válidos: $url"
  rm -f rest.tmp
done

# 2) Excel del Geoportal (sin identificadores; se empareja con la base de ayer). Contesta 503 a ratos: se reintenta.
if curl -fsS --connect-timeout 15 --max-time 300 --retry 5 --retry-delay 20 --retry-all-errors -A "$UA" -o xls.tmp "$XLS_URL" 2>/dev/null; then
  # Un .xls de verdad empieza por D0CF11E0 y pesa varios MB.
  if [ "$(head -c 4 xls.tmp | od -An -tx1 | tr -d ' \n')" = "d0cf11e0" ] && [ "$(wc -c < xls.tmp)" -gt 1000000 ]; then
    mv xls.tmp home-preciosEESS_es.xls
    got_xls=1
    echo "XLS ok"
  fi
fi
rm -f xls.tmp

if [ "$got_json" = 0 ] && [ "$got_xls" = 0 ]; then
  echo "No se pudo descargar ni el REST ni el Excel; no se sube nada." >&2
  exit 1
fi

# Si una de las dos falló, se borra la copia vieja de esa para que el flujo no use una caducada.
[ "$got_json" = 1 ] || rm -f home-snapshot-es.json
[ "$got_xls" = 1 ] || rm -f home-preciosEESS_es.xls

printf '{"fetched_at": "%s", "rest": %s, "xls": %s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  "$([ "$got_json" = 1 ] && echo true || echo false)" "$([ "$got_xls" = 1 ] && echo true || echo false)" > home-snapshot-es.meta.json

if [ "$DRY_RUN" = "1" ]; then
  echo "Modo de prueba (GP_DRY_RUN=1): no se sube nada. Ficheros en $WORK:"
  ls -la "$WORK"
  exit 0
fi

# 3) Subida a la release «home-es». Es una versión previa («prerelease») para que nunca pase a ser la «última»: la web enlaza a la última release.
if ! gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  gh release create "$TAG" --repo "$REPO" --prerelease --latest=false \
    --title "Copia de los precios de España hecha en casa" \
    --notes "Copia del REST del Ministerio y del Excel del Geoportal, hecha desde una conexión doméstica por scripts/home/fetch-spain.sh. Solo la usa rebuild-schedule.yml si fallan las descargas desde GitHub. No es una versión de la app."
fi
files=(home-snapshot-es.meta.json)
[ "$got_json" = 1 ] && files+=(home-snapshot-es.json)
[ "$got_xls" = 1 ] && files+=(home-preciosEESS_es.xls)
gh release upload "$TAG" --repo "$REPO" --clobber "${files[@]}"
# Lo que no se pudo bajar esta vez se quita de la release: una copia vieja no debe pasar por reciente.
[ "$got_json" = 1 ] || gh release delete-asset "$TAG" home-snapshot-es.json --repo "$REPO" --yes 2>/dev/null || true
[ "$got_xls" = 1 ] || gh release delete-asset "$TAG" home-preciosEESS_es.xls --repo "$REPO" --yes 2>/dev/null || true
echo "Subido a la release $TAG: ${files[*]}"
