# Copia de los precios de España desde casa (plan D)

El Ministerio de España tiene a veces su API caída y su Excel del Geoportal contesta 503 a las máquinas de GitHub, aunque desde una casa se descarguen bien. Este script se ejecuta en un servidor de casa, baja las dos cosas y las sube a la release `home-es` de este repositorio. `rebuild-schedule.yml` las usa solo si las descargas desde GitHub fallan y si la copia tiene menos de 8 horas.

Orden de las fuentes de España:

1. REST del Ministerio, dirección nueva y antigua (desde GitHub).
2. Copia de casa del REST (`via = casa`): tiene los identificadores reales.
3. Excel del Geoportal, descargado desde GitHub (`via = xls`).
4. Copia de casa del Excel (`via = casa-xls`).

## Qué hace falta

- Un servidor Linux de casa, encendido siempre, con `bash`, `curl`, `python3` y la CLI de GitHub (`gh`, https://cli.github.com).
- Un token de GitHub **solo para este repositorio**.

## Instalación

1. **Crea el token** (lo haces tú, en tu cuenta; no lo pegues nunca en un chat ni en un fichero del repositorio):
   GitHub → *Settings* → *Developer settings* → *Personal access tokens* → *Fine-grained tokens* → *Generate new token*.
   - *Resource owner*: tu usuario. *Repository access*: *Only select repositories* → `gasolinera-plus`.
   - *Repository permissions*: **Contents: Read and write**. Nada más.
   - Caducidad: la máxima que te deje (un año). Apunta la fecha: cuando caduque, la copia dejará de subirse (el resto sigue funcionando).
2. **Guarda el token en el servidor**, en un fichero que solo pueda leer tu usuario:
   ```bash
   mkdir -p ~/.config/gasolinera
   printf 'GH_TOKEN=%s\n' 'PEGA_AQUI_EL_TOKEN' > ~/.config/gasolinera/env
   chmod 600 ~/.config/gasolinera/env
   ```
3. **Copia el script** a algún sitio fijo, por ejemplo `~/gasolinera/fetch-spain.sh`, y dale permiso de ejecución (`chmod +x`).
4. **Prueba sin subir nada**:
   ```bash
   GP_DRY_RUN=1 ~/gasolinera/fetch-spain.sh
   ```
   Debe decir `REST ok` (si la API está viva) y/o `XLS ok`, y listar los ficheros en `~/.cache/gasolinera-es`.
5. **Primera subida de verdad**: `~/gasolinera/fetch-spain.sh`. Crea la release `home-es` (una *prerelease*, para que no pase a ser la «última» versión que enlaza la web) y sube los ficheros.
6. **Prográmalo cada hora.** El Excel del Ministerio parece regenerarse cada hora.
   - Con `cron` (`crontab -e`):
     ```
     20 * * * * $HOME/gasolinera/fetch-spain.sh >> $HOME/.cache/gasolinera-es/log.txt 2>&1
     ```
   - O con `systemd` (ver `gasolinera-es.service` y `gasolinera-es.timer` en esta carpeta; para un servicio de usuario, `systemctl --user enable --now gasolinera-es.timer`).

## Cómo comprobar que funciona

- En GitHub → *Releases* → `home-es`: deben verse `home-snapshot-es.meta.json` y, según lo que haya contestado, `home-snapshot-es.json` y `home-preciosEESS_es.xls`. El `meta` lleva la hora de la descarga.
- En un rebuild de España que use la copia, el registro dice `Precios de España tomados de la copia de casa` y un aviso `hoy los precios vienen del respaldo (casa…)`.
- Si el REST y el Excel funcionan desde GitHub, la copia ni se mira: es solo un seguro.

## Ajustes (variables de entorno, todas opcionales)

| Variable | Para qué | Por defecto |
|---|---|---|
| `GP_ENV_FILE` | Fichero con `GH_TOKEN` | `~/.config/gasolinera/env` |
| `GP_REPO` | Repositorio | `Garridoparrayeray/gasolinera-plus` |
| `GP_TAG` | Release donde se sube | `home-es` |
| `GP_WORK` | Carpeta de trabajo | `~/.cache/gasolinera-es` |
| `GP_MIN_STATIONS` | Mínimo de gasolineras para dar por buena la descarga del REST | `8000` |
| `GP_DRY_RUN` | `1` = descarga y valida, pero no sube | `0` |
| `GP_REST_NEW`, `GP_REST_OLD`, `GP_XLS_URL` | Direcciones de descarga | las del Ministerio |

## Seguridad

- El token solo tiene permiso sobre este repositorio. Si lo pierdes o sospechas, bórralo en GitHub (*Settings* → *Personal access tokens*) y crea otro.
- Los ficheros que se suben son los datos abiertos del Ministerio y el repositorio es público: no hay nada privado en ellos.
- El script no escribe el token en ningún sitio ni lo muestra.

---

# Copia de los precios de Italia desde casa

El servidor de MIMIT (Italia) a veces corta la conexión a las máquinas de GitHub («Connection reset by peer») o entrega un fichero vacío: pasó el 17, el 20 y el 21 de diciembre de 2026. Cuando eso ocurre, el rebuild de Italia falla y la web sigue con los precios del rebuild anterior. `fetch-italy.sh` hace en tu servidor de casa lo mismo que `fetch-spain.sh`: baja los dos CSV de MIMIT, comprueba que son de verdad y los sube a la release `home-it`. `rebuild-schedule.yml` solo los usa si MIMIT no contesta desde GitHub y si la copia tiene menos de **30 horas** (MIMIT publica una vez al día, con la extracción del día anterior).

**Antes de montarlo, comprueba que desde tu casa llega** (si tampoco llega, no ganas nada):
```bash
curl -s -o /dev/null -w 'HTTP %{http_code} %{size_download} bytes\n' --max-time 60 https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv
```
Debe dar `HTTP 200` y unos 4 MB.

## Instalación (si ya hiciste lo de España, es casi igual)

El token, `gh`, `curl` y `python3` son los mismos de España (ver más arriba): el token de `~/.config/gasolinera/env` vale para las dos copias.

1. **Copia el script** a algún sitio fijo, por ejemplo `~/gasolinera/fetch-italy.sh`, y dale permiso de ejecución (`chmod +x`).
2. **Prueba sin subir nada**:
   ```bash
   GP_DRY_RUN=1 ~/gasolinera/fetch-italy.sh
   ```
   Debe decir `Descargados: registro … líneas, precios … líneas, extracción del AAAA-MM-DD` y listar los ficheros en `~/.cache/gasolinera-it`.
3. **Primera subida de verdad**: `~/gasolinera/fetch-italy.sh`. Crea la release `home-it` (una *prerelease*, para que no pase a ser la «última» versión) y sube `home-it-anagrafica.csv`, `home-it-prezzi.csv` y `home-it-meta.json`.
4. **Prográmalo cada 3 horas** (cada descarga son unos 8 MB de subida):
   ```
   35 */3 * * * $HOME/gasolinera/fetch-italy.sh >> $HOME/.cache/gasolinera-it/log.txt 2>&1
   ```

## Cómo comprobar que funciona

- En GitHub → *Releases* → `home-it`: deben verse los tres ficheros. El `home-it-meta.json` lleva la hora de la copia (`fetched_at`) y la fecha de extracción de MIMIT (`extraction`).
- En un rebuild de Italia que use la copia, el registro dice `MIMIT no responde (…); se usa la copia de casa` y un aviso `hoy los precios vienen del respaldo (casa)`.
- Si MIMIT funciona desde GitHub, la copia ni se mira: es solo un seguro.

## Ajustes (variables de entorno, todas opcionales)

| Variable | Para qué | Por defecto |
|---|---|---|
| `GP_ENV_FILE` | Fichero con `GH_TOKEN` | `~/.config/gasolinera/env` |
| `GP_REPO` | Repositorio | `Garridoparrayeray/gasolinera-plus` |
| `GP_TAG` | Release donde se sube | `home-it` |
| `GP_WORK` | Carpeta de trabajo | `~/.cache/gasolinera-it` |
| `GP_MIN_STATIONS`, `GP_MIN_PRICES` | Mínimo de filas para dar por bueno cada CSV | `15000` y `40000` |
| `GP_DRY_RUN` | `1` = descarga y valida, pero no sube | `0` |
| `GP_URL_STATIONS`, `GP_URL_PRICES` | Direcciones de descarga | las de MIMIT |

Si un día no se pueden bajar los dos ficheros, no se sube nada: la copia que ya está en la release sigue valiendo hasta que cumpla las 30 horas.

