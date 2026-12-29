const db = require('../config/db');

// Handler para router.param('veiculoId'): toda rota com :veiculoId só segue se o
// veículo pertencer ao usuário do token. O veículo fica disponível em req.veiculo.
// Responde 404 (e não 403) para não revelar se o veículo existe e para não
// derrubar a sessão no frontend, que desloga em qualquer 401/403.
async function exigirDonoVeiculo(req, res, next, veiculoId) {
    try {
        const [rows] = await db.query('SELECT * FROM veiculos WHERE id = ? AND usuario_id = ?', [veiculoId, req.usuarioId]);
        if (rows.length === 0) return res.status(404).json({ erro: 'Veículo não encontrado.' });
        req.veiculo = rows[0];
        next();
    } catch (err) {
        next(err);
    }
}

module.exports = exigirDonoVeiculo;
