#!/usr/bin/env bash
# Restaura en <base.sqlite> la copia de seguridad más reciente de un país (release backup-<país>).
# uso: scripts/restore-backup.sh <país> <base.sqlite> [carpeta-temporal]
set -u
C=$1
DB=$2
TMP=${3:-${RUNNER_TEMP:-/tmp}}
mkdir -p "$TMP/backup-$C"
NAME=$(gh release view "backup-$C" --json assets --jq '[.assets[].name | select(endswith(".sqlite.gz"))] | sort | last' 2>/dev/null)
if [ -z "$NAME" ] || [ "$NAME" = "null" ]; then
  echo "::warning::$C: no hay copias de seguridad que restaurar"
  exit 1
fi
rm -f "$TMP/backup-$C/$NAME"
gh release download "backup-$C" -p "$NAME" -D "$TMP/backup-$C" --clobber || exit 1
gunzip -c "$TMP/backup-$C/$NAME" > "$DB" || exit 1
echo "$C: restaurada la copia $NAME"
