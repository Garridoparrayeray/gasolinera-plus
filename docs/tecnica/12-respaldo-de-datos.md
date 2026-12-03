# Respaldo de datos: qué pasa si una fuente cae

Cada país se descarga de una fuente oficial. Si falla, la publicación no se rompe: la app sigue sirviendo la última base buena, y el script prueba antes un respaldo cuando existe.

| País | Fuente principal | Respaldo | Si todo falla |
|---|---|---|---|
| España | REST del Ministerio (`energia.serviciosmin.gob.es`) | REST antiguo (`sedeaplicaciones.minetur.gob.es`) y, si tampoco, **plan C: XLS del Geoportal** | Se queda la base de ayer |
| Francia | `data.economie.gouv.fr` (JSON) | **XML oficial de roulez-eco** (`donnees.roulez-eco.fr/opendata/instantane`) | Se queda la base de ayer |
| Portugal | DGEG (`PesquisarPostos`) | Ninguno público con precios (`ListarDadosPostos` no trae precios) | Se queda la base de ayer |
| Italia | MIMIT (dos CSV) | Ninguno público | Se queda la base de ayer |

Cada base guarda en la tabla `meta` la clave `source_via` (`principal`, `xls` o `xml`). El workflow la imprime y avisa con un `warning` cuando los datos de hoy vienen de un respaldo.

## Plan C de España (XLS)

`scripts/xls-to-snapshot.py` convierte el XLS del Geoportal al mismo JSON que da el REST. El XLS no trae identificadores (IDEESS, municipio, provincia, CCAA), así que se recuperan emparejando cada fila con la base anterior por coordenadas y dirección. Las gasolineras sin pareja (altas de las últimas horas) quedan fuera hasta que vuelva el REST. En una prueba se emparejaron 11.488 de 11.566 y los precios coincidían con los del REST. Necesita `python3` con `xlrd` (el workflow lo instala).

## Respaldo de Francia (XML)

`fetchFranceXmlRecords()` lee el zip, y `frenchRecordsFromXml()` lo convierte a los registros del dataset principal, para reutilizar el mismo código (horarios, precios, etc.). El XML no trae los nombres de departamento y región: se toman de la base anterior por identificador o, en una gasolinera nueva, de otra del mismo departamento. Prueba: `tests/respaldo-fr-test.php`.

## Copias de seguridad

- **Una copia por día** de cada base en la release `backup-<país>` (`gasolinera-<país>-AAAA-MM-DD.sqlite.gz`); se guardan las 14 más recientes. Se hace después de publicar y nunca bloquea la publicación.
- **Comprobación** (`scripts/check-database.py`): integridad de SQLite, gasolineras por encima de `minStations`, precios para todas y fecha de la última foto. Se ejecuta sobre la base de ayer antes de importar, sobre la nueva antes de publicar y sobre la de la release antes de desplegar.
- **Restauración** (`scripts/restore-backup.sh <país> <base>`): si la base descargada no pasa la comprobación, se restaura la copia más reciente. Se puede ejecutar a mano con `gh` identificado.

## Lo que no cubre

El índice de precios históricos (`price-index*`) lo construye cada mes desde el histórico del Ministerio y de las otras fuentes: ya está guardado en sus propias releases, pero reconstruirlo depende de que esas fuentes respondan.
