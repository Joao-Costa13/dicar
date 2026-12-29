const db = require('./config/db');

// Sobe o km_atual do veículo quando um abastecimento ou uma manutenção registra
// uma quilometragem maior. Nunca diminui: corrigir para baixo só pela rota de KM.
async function registrarKm(veiculoId, km) {
    if (km === null || km === undefined) return;
    await db.query(
        'UPDATE veiculos SET km_atual = ? WHERE id = ? AND (km_atual IS NULL OR km_atual < ?)',
        [km, veiculoId, km]
    );
}

module.exports = { registrarKm };
