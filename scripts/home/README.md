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
