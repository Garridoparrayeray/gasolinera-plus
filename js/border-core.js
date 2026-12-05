// Lista cerca de la frontera: a menos de 25 km de un país vecino, «Cerca de ti» mezcla sus gasolineras con las tuyas.
// Es puro (sin DOM), por eso lo usan la página y los tests.
const GPBorderCore = (() => {
    const MARGIN_DEG = 0.4;

    // Cribado barato: ¿está la posición dentro de la caja del país vecino, con un margen de unos 40 km?
    function insideBox(box, lat, lon) {
        const [west, south, east, north] = box;
        return lat >= south - MARGIN_DEG && lat <= north + MARGIN_DEG && lon >= west - MARGIN_DEG && lon <= east + MARGIN_DEG;
    }

    function neighborsNear(countries, neighbors, lat, lon) {
        return neighbors.filter((code) => countries[code] && insideBox(countries[code].bbox, lat, lon));
    }

    function priceOf(station, fuel) {
        const price = station.precios && station.precios[fuel];
        if (price === undefined) {
            return Infinity;
        }
        return price;
    }

    // Junta tus gasolineras con las de los vecinos y devuelve la página pedida. Cada lista llega con sus primeros
    // «offset + limit» resultados y su total, ordenados por el servidor como pide el filtro.
    function mergeNearby({ own, others, fuel, sort, offset, limit }) {
        const all = [...own.stations];
        let total = own.total;
        for (const other of others) {
            all.push(...other.stations);
            total += other.total;
        }
        if (sort === 'distance') {
            all.sort((a, b) => a.distanciaKm - b.distanciaKm);
        } else {
            all.sort((a, b) => {
                const diff = priceOf(a, fuel) - priceOf(b, fuel);
                if (diff !== 0 && !Number.isNaN(diff)) {
                    return diff;
                }
                return a.distanciaKm - b.distanciaKm;
            });
        }
        return { stations: all.slice(offset, offset + limit), total };
    }

    // Identificador de una fila: el de tu país tal cual; el de otro país lleva delante su código para no chocar
    function rowKey(station, ownCountry) {
        if (station.pais && station.pais !== ownCountry) {
            return station.pais + ':' + station.ideess;
        }
        return String(station.ideess);
    }

    return { insideBox, neighborsNear, mergeNearby, rowKey };
})();

if (typeof module !== 'undefined') {
    module.exports = GPBorderCore;
}
