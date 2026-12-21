# Respaldo de datos: qué pasa si una fuente cae

Cada país se descarga de una fuente oficial. Si falla, la publicación no se rompe: la app sigue sirviendo la última base buena, y el script prueba antes un respaldo cuando existe.

| País | Fuente principal | Respaldo | Si todo falla |
|---|---|---|---|
| España | REST del Ministerio (`energia.serviciosmin.gob.es`) | REST antiguo (`sedeaplicaciones.minetur.gob.es`); **copia de casa del REST** (plan D); **plan C: XLS del Geoportal**; **copia de casa del XLS** (plan D) | Se queda la base de ayer (y `rebuild-retry.yml` lo relanza a los 20 minutos, hasta 3 veces) |
| Francia | `data.economie.gouv.fr` (JSON) | **XML oficial de roulez-eco** (`donnees.roulez-eco.fr/opendata/instantane`) | Se queda la base de ayer |
| Portugal | DGEG (`PesquisarPostos`) | Ninguno público con precios (`ListarDadosPostos` no trae precios) | Se queda la base de ayer |
| Italia | MIMIT (dos CSV) | **Copia de casa de los dos CSV** (plan D, hasta 30 horas de antigüedad) | Se queda la base de ayer (y `rebuild-retry.yml` lo relanza) |

Cada base guarda en la tabla `meta` la clave `source_via` (`principal`, `xls`, `casa`, `casa-xls` o `xml`). El workflow la imprime y avisa con un `warning` cuando los datos de hoy vienen de un respaldo.

## Plan C de España (XLS)

`scripts/xls-to-snapshot.py` convierte el XLS del Geoportal al mismo JSON que da el REST. El XLS no trae identificadores (IDEESS, municipio, provincia, CCAA), así que se recuperan emparejando cada fila con la base anterior por coordenadas y dirección. En una prueba con el Excel del 10 de diciembre de 2026 se emparejaron 11.540 de 11.541.

**Gasolineras provisionales.** Las que no tienen pareja (altas de las últimas horas) entran con un identificador provisional `x` + 10 caracteres de un hash de coordenadas y dirección, que es estable de un día a otro (acumulan histórico), siempre que su municipio ya esté en la base (de ahí salen los códigos de municipio, provincia y comunidad); si no, se dejan fuera. Cuando vuelve una fuente con identificadores reales, `reconcileProvisionalStations()` (en `scripts/sources.php`, llamada desde `runDaily`) las sustituye por la real, empareja por coordenadas y dirección (o por coordenadas si hay una sola candidata) y pasa el histórico de la provisional a la real sin pisar lo que esta ya tenía. **Limitación:** un favorito guardado en un móvil con el identificador provisional dejará de encontrarse cuando se reconcilie; las provisionales duran lo que dure la caída del REST. Pruebas: `tests/xls-snapshot-test.py` (con `tests/fixtures/preciosEESS_es-prueba.xls`) y `tests/espana-fuentes-test.php`.

El Geoportal contesta 503 a ratos a las máquinas de GitHub, así que el Excel se descarga con 6 intentos y esperas de 20 a 100 segundos (unos 5 minutos).

## Plan D de España (copia de casa)

Un servidor doméstico ejecuta cada hora `scripts/home/fetch-spain.sh` (instrucciones en `scripts/home/README.md`), que baja el REST y el Excel del Ministerio y los sube a la release `home-es` (una *prerelease*, para que no pase a ser la «última» que enlaza la web) como `home-snapshot-es.json`, `home-preciosEESS_es.xls` y `home-snapshot-es.meta.json` (con `fetched_at`, `rest` y `xls`). El job de España los baja a la carpeta de `SPAIN_HOME_DIR`, y `scripts/sources.php` los usa solo si el REST y, después, el Excel descargado desde GitHub fallan, y solo si la copia tiene menos de 8 horas (`SPAIN_HOME_MAX_AGE_HOURS`). La copia del REST va antes que el Excel porque trae los identificadores reales. Lo que el servidor no consigue bajar se borra de la release para que una copia vieja no pase por reciente. El token del servidor es un token de GitHub de grano fino, solo con *Contents: Read and write* sobre este repositorio.

## Plan D de Italia (copia de casa)

MIMIT corta a ratos la conexión a las máquinas de GitHub («Connection reset by peer», «Empty reply»): el rebuild de Italia falló el 20 y el 21 de diciembre de 2026 y el 17 hubo que reintentar. `fetchItaly()` descarga cada CSV con 8 intentos y esperas crecientes (`italianCsv()`); si no hay manera, usa la copia de casa de ese fichero.

El servidor doméstico ejecuta cada 3 horas `scripts/home/fetch-italy.sh` (instrucciones en `scripts/home/README.md`), que baja los dos CSV, comprueba que son de verdad (línea «Estrazione del», cabecera `idImpianto`, al menos 15 000 gasolineras y 40 000 precios) y solo entonces los sube a la release `home-it` (*prerelease*) junto con `home-it-meta.json` (`fetched_at`, `extraction`). Si falla la validación no sube nada y la copia anterior sigue valiendo.

`rebuild-schedule.yml` descarga esa release solo para el país `it` y deja la carpeta en `ITALY_HOME_DIR`. `italianHomeCsv()` la ignora si falta, si el meta no se puede leer o si `fetched_at` tiene más de **30 horas** (`ITALY_HOME_MAX_AGE_HOURS`; MIMIT publica una vez al día con la extracción del día anterior, así que una copia más vieja sería de anteanteayer). Cuando se usa la copia, `source_via` queda en `casa` y el workflow avisa.

La prueba es `tests/italia-fuentes-test.php` (sin red).

## Respaldo de Francia (XML)

`fetchFranceXmlRecords()` lee el zip, y `frenchRecordsFromXml()` lo convierte a los registros del dataset principal, para reutilizar el mismo código (horarios, precios, etc.). El XML no trae los nombres de departamento y región: se toman de la base anterior por identificador o, en una gasolinera nueva, de otra del mismo departamento. Prueba: `tests/respaldo-fr-test.php`.

## Copias de seguridad

- **Una copia por día** de cada base en la release `backup-<país>` (`gasolinera-<país>-AAAA-MM-DD.sqlite.gz`); se guardan las 14 más recientes. Se hace después de publicar y nunca bloquea la publicación.
- **Comprobación** (`scripts/check-database.py`): integridad de SQLite, gasolineras por encima de `minStations`, precios para todas y fecha de la última foto. Se ejecuta sobre la base de ayer antes de importar, sobre la nueva antes de publicar y sobre la de la release antes de desplegar.
- **Restauración** (`scripts/restore-backup.sh <país> <base>`): si la base descargada no pasa la comprobación, se restaura la copia más reciente. Se puede ejecutar a mano con `gh` identificado.

## Lo que no cubre

El índice de precios históricos (`price-index*`) lo construye cada mes desde el histórico del Ministerio y de las otras fuentes: ya está guardado en sus propias releases, pero reconstruirlo depende de que esas fuentes respondan.
