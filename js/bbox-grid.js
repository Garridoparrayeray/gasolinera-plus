// Cuadrícula de las consultas del mapa. Dos personas que miran casi lo mismo piden exactamente la misma caja,
// así la CDN responde la segunda sin llegar al servidor. Cuanto más lejos el zoom, más gruesa la cuadrícula.
// Es puro (sin DOM), por eso lo usan la página y los tests.
const GPBboxGrid = (() => {
    function step(north, south, east, west) {
        const span = Math.max(Math.abs(north - south), Math.abs(east - west));
        if (span > 1) {
            return 0.1;
        }
        if (span > 0.3) {
            return 0.05;
        }
        return 0.01;
    }

    // La caja solo crece (norte y este hacia arriba, sur y oeste hacia abajo): nunca deja gasolineras fuera.
    function down(value, size) {
        return (Math.floor(Number(value) / size + 1e-9) * size).toFixed(2);
    }

    function up(value, size) {
        return (Math.ceil(Number(value) / size - 1e-9) * size).toFixed(2);
    }

    function snap({ north, south, east, west }) {
        const size = step(Number(north), Number(south), Number(east), Number(west));
        return { north: up(north, size), south: down(south, size), east: up(east, size), west: down(west, size) };
    }

    return { step, snap };
})();

if (typeof module !== 'undefined') {
    module.exports = GPBboxGrid;
}
